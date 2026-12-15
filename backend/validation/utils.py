import csv
import io
import json
import os
import re
import time
from collections import Counter, defaultdict
from contextlib import contextmanager
from datetime import date, datetime, timedelta

import openpyxl
import pymysql
from fastapi import HTTPException
from openpyxl.cell import WriteOnlyCell
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter
from pydantic import BaseModel, ConfigDict, Field
from pymysql.cursors import DictCursor
from rapidfuzz.distance import Levenshtein

from fastapi import Depends

from admin_management.utils import can, current_user, db_cursor, require
from business_setup.utils import (find_version, load_catalog, read_cot_settings, read_tree, saved_gpo_mapping, summary, validate_tree,
                                  version_out)

validation_viewer = require("Validation", "View")
validation_runner = require("Validation", "Run")
admin_viewer = require("Admin", "View")


def validation_editor(user=Depends(current_user)):
    """Changing a record's Class of Trade or Outcome needs Run or Review/Approve in Validation."""
    if not (can(user, "Validation", "Run") or can(user, "Validation", "Review/Approve")):
        raise HTTPException(403, "Your role can't change records. It needs Run or Review/Approve in Validation.")
    return user

MAX_FILE_BYTES = 20 * 1024 * 1024
MAX_ROWS = 50000
CHUNK = 500
AREA_LIMIT = 500
STEP_LIMIT = 60
SAVE_EVERY = 200
SOURCE_RETRIES = 3
FILE_COT = "cot"
IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")
EMPTY = {"t": "empty"}

# Model N keeps a member's identifiers in MN_ORGANIZATION_ID: identifier type -> the source whose ID it is.
MN_MEMBERS, MN_IDENTIFIERS, MN_ELIGIBILITY = "MN_MEMBER", "MN_ORGANIZATION_ID", "MN_CF_ELIGIBLE_CUSTOMER"
MN_ID_TYPES = {"HIN": "hin", "DEA": "dea", "340B": "b340"}


# ---------- Request bodies ----------

class Body(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="ignore")


class MappingIn(Body):
    mapping: dict[str, str] = Field(default_factory=dict)


class RowEditIn(Body):
    cot: str | None = Field(default=None, max_length=100)
    outcome: str | None = Field(default=None, max_length=20)


class CommentIn(Body):
    text: str = Field(min_length=1, max_length=2000)


class TestRecordIn(Body):
    version: str = "active"
    record: dict[str, str | int | float | None] = Field(default_factory=dict)


# ---------- Text clean-up ----------

def norm(v):
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", str(v or "").lower())).strip()


def compact(v):
    return norm(v).replace(" ", "")


def apply_aliases(v, words):
    return " ".join(w for w in (words.get(x, x) for x in norm(v).split()) if w)


def similarity(a, b):
    if not a and not b:
        return 100.0
    if not a or not b:
        return 0.0
    return round(Levenshtein.normalized_similarity(a, b) * 100, 1)


def zip5(v):
    s = re.sub(r"^(\d+)\.0+$", r"\1", str(v or "").strip())
    digits = re.sub(r"\D", "", re.split(r"[-\s]", s)[0])
    if len(digits) == 9:
        digits = digits[:5]
    return digits.zfill(5) if 3 <= len(digits) <= 5 else ""


DATE_FORMATS = ("%Y-%m-%d", "%m/%d/%Y", "%m/%d/%y", "%Y/%m/%d", "%m-%d-%Y", "%d-%b-%Y")


def to_date(v):
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, date):
        return v
    s = re.split(r"[ T]", str(v or "").strip())[0]
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return None


def to_number(v):
    try:
        return float(str(v).replace(",", "").strip())
    except ValueError:
        return None


def cell_text(v):
    if v is None:
        return ""
    if isinstance(v, datetime):
        return v.date().isoformat() if v.time() == datetime.min.time() else v.isoformat(sep=" ")
    if isinstance(v, date):
        return v.isoformat()
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v).strip()


def clean_value(v, how="trim"):
    if how == "none":
        return "" if v is None else str(v)
    s = re.sub(r"\s+", " ", cell_text(v)).strip()
    if how == "upper":
        return s.upper()
    if how == "zip5":
        return zip5(s)
    if how == "date":
        d = to_date(s)
        return d.isoformat() if d else s
    return s


# ---------- Operators (one function per operator in bs_operators) ----------

def op_eq(a, b, pct, words):
    return bool(a.strip()) and compact(a) == compact(b), None


def op_ne(a, b, pct, words):
    return compact(a) != compact(b), None


def op_sim(a, b, pct, words):
    score = similarity(apply_aliases(a, words), apply_aliases(b, words)) if a.strip() and b.strip() else 0.0
    return score >= pct, score


def op_addr(a, b, pct, words):
    return op_sim(a, b, pct, words)


def op_contains(a, b, pct, words):
    return bool(norm(b)) and norm(b) in norm(a), None


def op_starts(a, b, pct, words):
    return bool(norm(b)) and norm(a).startswith(norm(b)), None


def op_in(a, b, pct, words):
    return bool(compact(a)) and compact(a) in {compact(x) for x in b.split(",") if compact(x)}, None


def op_empty(a, b, pct, words):
    return not a.strip(), None


def op_notempty(a, b, pct, words):
    return bool(a.strip()), None


def op_gt(a, b, pct, words):
    x, y = to_number(a), to_number(b)
    return x is not None and y is not None and x > y, None


def op_lt(a, b, pct, words):
    x, y = to_number(a), to_number(b)
    return x is not None and y is not None and x < y, None


def op_before(a, b, pct, words):
    x, y = to_date(a), to_date(b)
    return bool(x and y) and x < y, None


def op_after(a, b, pct, words):
    x, y = to_date(a), to_date(b)
    return bool(x and y) and x > y, None


OPS = {"eq": op_eq, "ne": op_ne, "sim": op_sim, "addr": op_addr, "contains": op_contains, "starts": op_starts, "in": op_in,
       "empty": op_empty, "notempty": op_notempty, "gt": op_gt, "lt": op_lt, "before": op_before, "after": op_after}


# ---------- Rules of a version ----------

def file_fields(cur, include_removed=False):
    """MemCOT fields a file can be mapped to. include_removed keeps removed added fields, so older batches still export them."""
    cur.execute(f"SELECT * FROM bs_file_fields {'' if include_removed else 'WHERE is_active = 1'} ORDER BY sort_order, field_key")
    return {r["field_key"]: {"label": r["label"], "requirement": r.get("requirement") or "optional", "cleanup": r.get("cleanup") or "trim",
                             "headers": [h.strip() for h in (r.get("headers") or "").split(",") if h.strip()]}
            for r in cur.fetchall()}


def load_aliases(cur):
    cur.execute("SELECT alias_type, from_word, to_word FROM cfg_aliases")
    aliases = {"name": {}, "address": {}, "city": {}}
    for r in cur.fetchall():
        kind = "name" if r["alias_type"] in ("Name", "Entity suffix") else r["alias_type"].lower()
        if norm(r["from_word"]):
            aliases[kind][norm(r["from_word"])] = norm(r["to_word"])
    return aliases


def load_rules(cur, version):
    cat = load_catalog(cur)
    cur.execute("SELECT source_key, field_key, db_column FROM bs_source_fields")
    cat["columns"] = defaultdict(dict)
    for r in cur.fetchall():
        cat["columns"][r["source_key"]][r["field_key"]] = r["db_column"]
    cat["fields"] = file_fields(cur)
    cat["classes"] = {compact(c): c for c in cat["cot_classes"]}
    match = read_tree(cur, version["version_id"], "match")
    if not match:
        raise HTTPException(409, "This rules version has no decision tree.")
    settings = read_cot_settings(cur, version["version_id"])
    return {"version": version, "cat": cat, "aliases": load_aliases(cur), "match": match, "cot": read_tree(cur, version["version_id"], "cot"),
            "cot_map": {(m["src"], compact(m["from"])): m["to"] for m in settings["map"]}}


def outcome_map(tree):
    return {o["id"]: {"id": o["id"], "name": o["name"], "color": o["color"], "kind": o["kind"]} for o in (tree or {}).get("outcomes", [])}


def outcome_ref(outs, key):
    if not key:
        return None
    return outs.get(key) or {"id": key, "name": key, "color": "neutral", "kind": None}


# ---------- Reference data (read only) ----------

@contextmanager
def source_cursor():
    conn = None
    for attempt in range(SOURCE_RETRIES):
        try:
            conn = pymysql.connect(host=os.getenv("SOURCE_DB_HOST"), port=int(os.getenv("SOURCE_DB_PORT", "3306")),
                                   user=os.getenv("SOURCE_DB_USER"), password=os.getenv("SOURCE_DB_PASSWORD", ""),
                                   database=os.getenv("SOURCE_DB_NAME"), charset="utf8mb4", cursorclass=DictCursor,
                                   connect_timeout=10, read_timeout=300)
            break
        except pymysql.MySQLError:
            if attempt < SOURCE_RETRIES - 1:
                time.sleep(attempt + 1)
    if conn is None:
        raise HTTPException(503, "Can't reach the reference database. Check the SOURCE_DB settings in .env.")
    try:
        with conn.cursor() as cur:
            cur.execute("SET SESSION TRANSACTION READ ONLY")
            yield cur
    finally:
        conn.close()


def ident(name):
    if not name or not IDENT_RE.match(name):
        raise ValueError(f"{name!r} is not a valid table or column name.")
    return f"`{name}`"


def select_in(scur, sql, expr, values, where="", params=()):
    values, rows = sorted(values), []
    for i in range(0, len(values), CHUNK):
        part = values[i:i + CHUNK]
        marks = ", ".join("(" + ", ".join(["%s"] * len(v)) + ")" if isinstance(v, tuple) else "%s" for v in part)
        flat = [x for v in part for x in (v if isinstance(v, tuple) else (v,))]
        scur.execute(f"{sql} WHERE {where + ' AND ' if where else ''}{expr} IN ({marks})", [*params, *flat])
        rows.extend(scur.fetchall())
    return rows


def fetch_registry(scur, cat, src, wanted, areas):
    source, cols = cat["sources"][src], {f: c for f, c in cat["columns"].get(src, {}).items() if c}
    if not source.get("table_name") or "id" not in cols:
        return []
    sql = f"SELECT {', '.join(f'{ident(c)} AS {ident(f)}' for f, c in cols.items())} FROM {ident(source['table_name'])}"
    rows = select_in(scur, sql, ident(cols["id"]), wanted.get("id", set()))
    if "zip" in cols and wanted.get("zip"):
        zips = {z for v in wanted["zip"] for z in (v, v.lstrip("0")) if z}
        rows += select_in(scur, sql, f"LEFT(TRIM({ident(cols['zip'])}), 5)", zips)
    if "state" in cols and "city" in cols and areas:
        rows += select_in(scur, sql, f"(UPPER(TRIM({ident(cols['state'])})), UPPER(TRIM({ident(cols['city'])})))", areas)
    fields = cat["fields"]
    return [{f: clean_value(r.get(f), fields.get(f, {}).get("cleanup", "trim")) for f in {*source["fields"], *cols}} for r in rows]


def fetch_modeln(scur, cat, wanted):
    ids = set()
    if wanted.get("id"):
        ids |= {r["MEMBER_ID"] for r in select_in(scur, f"SELECT MEMBER_ID FROM {MN_MEMBERS}", "MEMBER_NAME", wanted["id"])}
    for id_type, key in MN_ID_TYPES.items():
        if wanted.get(key):
            ids |= {r["MEMBER_ID"] for r in select_in(scur, f"SELECT MEMBER_ID FROM {MN_IDENTIFIERS}", "IDENTIFIER", wanted[key],
                                                      where="UPPER(TYPE) = %s", params=(id_type,))}
    if not ids:
        return []
    members = select_in(scur, f"SELECT MEMBER_ID, MEMBER_NAME, MEMBER_GRP_NAME FROM {MN_MEMBERS}", "MEMBER_ID", ids)
    idents, elig = defaultdict(list), defaultdict(list)
    for r in select_in(scur, f"SELECT MEMBER_ID, TYPE, IDENTIFIER, PRIMARY_FLAG FROM {MN_IDENTIFIERS}", "MEMBER_ID", ids):
        idents[r["MEMBER_ID"]].append(r)
    for r in select_in(scur, f"SELECT MEMBER_ID, START_DATE, END_DATE, IS_LATEST_ELIGIBILITY FROM {MN_ELIGIBILITY}", "MEMBER_ID", ids):
        elig[r["MEMBER_ID"]].append(r)
    today, out = date.today(), []
    for m in members:
        rec = {f: "" for f in cat["sources"]["rodb"]["fields"]}
        rec.update(id=clean_value(m["MEMBER_NAME"]), name=clean_value(m["MEMBER_GRP_NAME"]))
        mine = sorted(idents[m["MEMBER_ID"]], key=lambda x: -int(x["PRIMARY_FLAG"] or 0))
        for id_type, key in MN_ID_TYPES.items():
            rec[key] = clean_value(next((x["IDENTIFIER"] for x in mine if str(x["TYPE"]).upper() == id_type), ""), "upper")
        latest = sorted(elig[m["MEMBER_ID"]], key=lambda x: (int(x["IS_LATEST_ELIGIBILITY"] or 0), str(x["END_DATE"] or "")), reverse=True)
        if latest:
            start, end = to_date(latest[0]["START_DATE"]), to_date(latest[0]["END_DATE"])
            rec["start"], rec["end"] = (start.isoformat() if start else ""), (end.isoformat() if end else "")
            rec["status"] = "Active" if (not start or start <= today) and (not end or end >= today) else "Inactive"
        out.append(rec)
    return out


class Lookup:
    """Candidate records per source, fetched once per run and searched in memory."""

    def __init__(self, rules):
        self.cat, self.records, self.index, self.keys = rules["cat"], {}, {}, {}
        sources = self.cat["sources"]
        for src in needed_sources(rules):
            own = [("id", sources[src].get("file_field"))]
            if src == "rodb":
                extra = [(key, sources[key].get("file_field")) for key in MN_ID_TYPES.values() if key in sources]
            else:
                extra = [("zip", "zip")]
            self.keys[src] = [(rf, ff) for rf, ff in own + extra if ff]
            self.records[src], self.index[src] = [], defaultdict(list)

    def prefetch(self, scur, rows):
        for src, keys in self.keys.items():
            wanted = {rf: {r.get(ff, "") for r in rows} - {""} for rf, ff in keys}
            if src == "rodb":
                recs = fetch_modeln(scur, self.cat, wanted)
            else:
                areas = {(r["state"].upper(), r["city"].upper()) for r in rows if not r.get("zip") and r.get("state") and r.get("city")}
                recs = fetch_registry(scur, self.cat, src, wanted, areas)
            seen = set()
            for rec in recs:
                sig = tuple(sorted(rec.items()))
                if sig in seen:
                    continue
                seen.add(sig)
                pos = len(self.records[src])
                self.records[src].append(rec)
                for rf, _ in keys:
                    if compact(rec.get(rf)):
                        self.index[src][(rf, compact(rec.get(rf)))].append(pos)
                if compact(rec.get("state")) and compact(rec.get("city")):
                    self.index[src][("area", compact(rec["state"]) + "|" + compact(rec["city"]))].append(pos)

    def find(self, src, ctx, ids_only=False):
        if src not in self.keys:
            return []
        out, seen, nearby = [], set(), 0
        lookups = [(rf, file_value(ctx, ff)) for rf, ff in self.keys[src] if not (ids_only and rf == "zip")]
        if not ids_only and src != "rodb" and not file_value(ctx, "zip"):
            lookups.append(("area", compact(file_value(ctx, "state")) + "|" + compact(file_value(ctx, "city"))))
        for rf, value in lookups:
            key = value if rf == "area" else compact(value)
            for pos in self.index[src].get((rf, key), []) if key and key != "|" else []:
                if pos in seen:
                    continue
                if rf in ("zip", "area"):
                    if nearby >= AREA_LIMIT:
                        break
                    nearby += 1
                seen.add(pos)
                out.append(self.records[src][pos])
        return out

    def by_id(self, src, ctx):
        found = self.find(src, ctx, ids_only=True)
        return found[0] if len(found) == 1 else None


def needed_sources(rules):
    cat = rules["cat"]
    srcs = {n["src"] for n in rules["match"]["nodes"].values() if n["type"] == "rule" and n.get("src")}
    if rules["cot"]:
        srcs |= {c.get("source_key") for c in cat["cot_values"].values() if c["is_source"] and c.get("source_key")}
    return sorted(s for s in srcs if s in cat["sources"] and cat["sources"][s]["is_active"])


# ---------- Engine: walk a decision tree for one record ----------

def new_ctx(record):
    return {"input": record, "changes": {}, "matched": {}, "notes": [], "found": 0, "cot": {}}


def file_value(ctx, field):
    value = ctx["changes"][field] if field in ctx["changes"] else ctx["input"].get(field, "")
    return str(value or "")


def side_value(ctx, side, cand):
    if not side:
        return ""
    s, f = side["s"], side.get("f") or ""
    if s == "value":
        return str(side.get("v") or "")
    if s == "cot":
        return str(ctx["cot"].get(f, ""))
    if s == "file":
        return file_value(ctx, f)
    if s == "rec" and f == "_n":
        return str(ctx["found"])
    rec = cand if s == "rec" else ctx["matched"].get(s[2:])
    return str((rec or {}).get(f) or "")


def two_sided(op, cat):
    return cat["operators"].get(op, {}).get("operands", 2) == 2


def alias_words(c, aliases):
    if c["op"] == "addr":
        return aliases["address"]
    fields = {c["l"].get("f"), (c.get("r") or {}).get("f")}
    return aliases["city"] if fields & {"city", "st_city"} else aliases["name"]


def uses_rec(branch, cat):
    return any((c["l"]["s"] == "rec" and c["l"].get("f") != "_n") or (two_sided(c["op"], cat) and (c.get("r") or {}).get("s") == "rec")
               for c in branch.get("conds", []))


def check_branch(ctx, branch, cand, rules):
    results = []
    for c in branch.get("conds", []):
        two = two_sided(c["op"], rules["cat"])
        a, b = side_value(ctx, c["l"], cand), side_value(ctx, c.get("r"), cand) if two else ""
        fn = OPS.get(c["op"])
        pct = float(c["pct"]) if c.get("pct") is not None else 100.0
        ok, score = fn(a, b, pct, alias_words(c, rules["aliases"])) if fn else (False, None)
        results.append({"l": c["l"], "op": c["op"], "pct": c.get("pct"), "r": c.get("r") if two else None, "a": a, "b": b, "ok": ok, "score": score})
    if not results:
        return False, results
    return (any if branch.get("logic") == "any" else all)(x["ok"] for x in results), results


def tried_out(branch, ok, results, cand, hits):
    return {"branch": branch["id"], "name": branch.get("name"), "ok": ok, "hits": hits, "record": (cand or {}).get("id"), "conds": results}


def run_rule_node(ctx, node, rules, lookup):
    src = node.get("src") or ""
    cands = lookup.find(src, ctx) if src else []
    ctx["found"] = len(cands)
    tried, chosen, cand, hits = [], None, None, 0
    for b in node.get("branches", []):
        if src and uses_rec(b, rules["cat"]):
            passed, best, best_ok = [], None, -1
            for c in cands:
                ok, results = check_branch(ctx, b, c, rules)
                if ok:
                    passed.append((c, results))
                elif sum(x["ok"] for x in results) > best_ok:
                    best, best_ok = (c, results), sum(x["ok"] for x in results)
            if passed:
                cand, hits = passed[0][0], len(passed)
                tried.append(tried_out(b, True, passed[0][1], cand, hits))
                chosen = b
                break
            tried.append(tried_out(b, False, best[1] if best else [], best[0] if best else None, 0))
        else:
            ok, results = check_branch(ctx, b, None, rules)
            tried.append(tried_out(b, ok, results, None, 0))
            if ok:
                chosen = b
                break
    chosen = chosen or node.get("other") or {"id": "other", "name": "Otherwise", "to": EMPTY}
    if cand is not None:
        ctx["matched"][src] = cand
    to, branch_id, branch_name, multi = chosen.get("to") or EMPTY, chosen["id"], chosen.get("name"), False
    several = node.get("multi") or "first"
    if hits > 1 and several.startswith("out:"):
        to, branch_id, branch_name, multi = {"t": "out", "id": several[4:]}, "multi", "Several records", True
    return {"node": node["id"], "name": node["name"], "type": "rule", "src": src or None, "found": len(cands), "branch": branch_id,
            "branch_name": branch_name, "hits": hits, "multi": multi, "record": (cand or {}).get("id"), "to": to, "tried": tried}, to


def run_action_node(ctx, node):
    changes = []
    for a in node.get("acts", []):
        if not a.get("f"):
            continue
        old, value = file_value(ctx, a["f"]), side_value(ctx, a["from"], None)
        skipped = a["from"]["s"] != "value" and not value.strip()
        if not skipped:
            ctx["changes"][a["f"]] = value
        changes.append({"field": a["f"], "old": old, "new": value, "skipped": skipped})
    note = (node.get("note") or "").strip()
    if note:
        ctx["notes"].append(note)
    to = (node.get("then") or {}).get("to") or EMPTY
    return {"node": node["id"], "name": node["name"], "type": "action", "changes": changes, "note": note or None, "to": to}, to


def walk_tree(tree, ctx, rules, lookup):
    steps, outcome = [], None
    to = {"t": "node", "id": tree["root"]} if tree.get("root") else EMPTY
    for _ in range(STEP_LIMIT):
        if to["t"] == "out":
            outcome = to.get("id")
            break
        node = tree["nodes"].get(to.get("id")) if to["t"] in ("node", "jump") else None
        if not node:
            break
        step, to = run_action_node(ctx, node) if node["type"] == "action" else run_rule_node(ctx, node, rules, lookup)
        steps.append(step)
    return outcome, steps


# ---------- Class of Trade ----------

def map_cot(rules, key, raw):
    raw = str(raw or "").strip()
    if not raw:
        return ""
    value = rules["cot_map"].get((key, compact(raw))) or raw
    return rules["cat"]["classes"].get(compact(value), value)


def cot_values(ctx, rules, lookup):
    cat, values, sources = rules["cat"], {}, {}
    ranked = sorted((k for k, c in cat["cot_values"].items() if c["is_source"]), key=lambda k: (cat["cot_values"][k].get("tie_rank") or 99, k))
    for key in ranked:
        src = cat["cot_values"][key].get("source_key")
        if not src:
            raw, origin = ctx["input"].get(FILE_COT, ""), "file"
        else:
            rec, origin = ctx["matched"].get(src), "matched"
            if rec is None:
                rec, origin = lookup.by_id(src, ctx), "id"
            raw = (rec or {}).get("cot", "")
        values[key] = map_cot(rules, key, raw)
        sources[key] = {"value": raw or "", "mapped": values[key], "from": origin if raw else None}
    filled = [values[k] for k in ranked if values[k]]
    counts = Counter(compact(v) for v in filled)
    top_n = max(counts.values(), default=0)
    tied = {k for k, n in counts.items() if n == top_n}
    top = next((v for v in filled if compact(v) in tied), "")
    return {**values, "top": top, "agree": str(top_n), "count": str(len(filled)), "tie": "Yes" if len(tied) > 1 else "No"}, sources


def evaluate(record, rules, lookup):
    ctx = new_ctx(record)
    outcome, steps = walk_tree(rules["match"], ctx, rules, lookup)
    result = {"match_outcome": outcome, "match_steps": steps, "matched": ctx["matched"], "changes": dict(ctx["changes"]),
              "record": {**record, **ctx["changes"]}, "notes": list(ctx["notes"]), "cot_outcome": None,
              "cot_value": ctx["changes"].get(FILE_COT, ""), "cot": None}
    if rules["cot"] and ctx["matched"]:
        values, sources = cot_values(ctx, rules, lookup)
        cot_ctx = new_ctx({})
        cot_ctx["cot"] = values
        cot_outcome, cot_steps = walk_tree(rules["cot"], cot_ctx, rules, lookup)
        result.update(cot_outcome=cot_outcome, cot_value=cot_ctx["changes"].get(FILE_COT, ""),
                      cot={"values": values, "sources": sources, "steps": cot_steps})
        result["notes"] += cot_ctx["notes"]
    return result


# ---------- File upload and column mapping ----------

def decode(content):
    for enc in ("utf-8-sig", "cp1252"):
        try:
            return content.decode(enc)
        except UnicodeDecodeError:
            continue
    raise HTTPException(422, "The CSV file's text encoding isn't supported. Save it as UTF-8.")


def unique_headers(cells):
    cells = list(cells)
    while cells and not cells[-1]:
        cells.pop()
    out = []
    for i, c in enumerate(cells, start=1):
        h, n = c or f"Column {i}", 2
        while h in out:
            h, n = f"{c or f'Column {i}'} ({n})", n + 1
        out.append(h)
    return out


def parse_upload(name, content):
    ext, wb = os.path.splitext(name or "")[1].lower(), None
    if ext in (".xlsx", ".xlsm"):
        try:
            wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
            table = ([cell_text(v) for v in row] for row in wb.worksheets[0].iter_rows(values_only=True))
        except Exception:
            raise HTTPException(422, "The Excel file can't be read. Save it as .xlsx and try again.")
    elif ext in (".csv", ".txt"):
        text = decode(content)
        try:
            dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t|")
        except csv.Error:
            dialect = csv.excel
        table = ([c.strip() for c in row] for row in csv.reader(io.StringIO(text), dialect))
    else:
        raise HTTPException(422, "Upload an Excel (.xlsx) or CSV file.")
    headers, rows = None, []
    try:
        for cells in table:
            if not any(cells):
                continue
            if headers is None:
                headers = unique_headers(cells)
                continue
            if len(rows) >= MAX_ROWS:
                raise HTTPException(422, f"The file has more than {MAX_ROWS:,} records. Split it and upload each part.")
            rows.append({h: cells[i] if i < len(cells) else "" for i, h in enumerate(headers)})
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(422, "The file can't be read. Check it opens correctly and try again.")
    finally:
        if wb:
            wb.close()
    if not headers:
        raise HTTPException(422, "The file is empty.")
    if not rows:
        raise HTTPException(422, "The file has a header row but no records.")
    return headers, rows


def suggest_mapping(headers, fields, previous=None):
    """previous is { field: column } from the GPO's saved mapping or last batch; its column names match ignoring case and spaces."""
    by_name, mapping, used = {compact(h): h for h in headers}, {}, set()
    for key, col in (previous or {}).items():
        col = by_name.get(compact(col)) if col else None
        if key in fields and col and col not in used:
            mapping[key] = col
            used.add(col)
    for key, f in fields.items():
        if key in mapping:
            continue
        for name in (key, f["label"], *f["headers"]):
            col = by_name.get(compact(name))
            if col and col not in used:
                mapping[key] = col
                used.add(col)
                break
    return mapping


def skip_reason(record, fields):
    reasons = []
    missing = [f["label"] for k, f in fields.items() if f["requirement"] == "required" and not record.get(k)]
    if missing:
        reasons.append("Missing " + ", ".join(missing))
    ids = [k for k, f in fields.items() if f["requirement"] == "id"]
    if ids and not any(record.get(k) for k in ids):
        reasons.append("No " + " or ".join(fields[k]["label"] for k in ids))
    return "; ".join(reasons) or None


def mapping_errors(mapping, headers, fields):
    errors = [f"Unknown MemCOT field {k}." for k in mapping if k not in fields]
    errors += [f"The file has no column called {c}." for c in set(mapping.values()) if c not in headers]
    errors += [f"Column {c} is mapped to more than one field." for c, n in Counter(mapping.values()).items() if n > 1]
    errors += [f"Map a column to {f['label']}." for k, f in fields.items() if f["requirement"] == "required" and k not in mapping]
    ids = [k for k, f in fields.items() if f["requirement"] == "id"]
    if ids and not any(k in mapping for k in ids):
        errors.append("Map at least one of " + ", ".join(fields[k]["label"] for k in ids) + ".")
    return errors


def map_row(raw, mapping, fields):
    return {k: clean_value(raw.get(col, ""), fields[k]["cleanup"]) for k, col in mapping.items() if k in fields}


# ---------- Runs ----------

def jload(v):
    return json.loads(v) if isinstance(v, (str, bytes)) else v


def jdump(v):
    return json.dumps(v, ensure_ascii=False, default=str)


def fetch_run(cur, run_id):
    cur.execute("SELECT * FROM val_runs WHERE run_id = %s", (run_id,))
    run = cur.fetchone()
    if not run:
        raise HTTPException(404, f"Run {run_id} not found.")
    return run


def run_out(r):
    return {"run_id": r["run_id"], "file_name": r["file_name"], "gpo": r["gpo"],
            "validation_type": r["validation_type"], "run_mode": r["run_mode"], "run_type": r["run_type"],
            "status": r["status"], "version_no": r["version_no"],
            "total_rows": r["total_rows"], "ready_rows": r["ready_rows"], "skipped_rows": r["skipped_rows"],
            "processed_rows": r["processed_rows"], "error_rows": r["error_rows"], "rerun_of": r["rerun_of"], "error": r["error"],
            "columns": jload(r["file_columns"]) or [], "mapping": jload(r["mapping"]) or {}, "created_by": r["created_by"],
            "created_at": r["created_at"], "started_by": r["started_by"], "started_at": r["started_at"], "finished_at": r["finished_at"]}


def fields_out(fields):
    return [{"key": k, "label": f["label"], "requirement": f["requirement"], "cleanup": f["cleanup"]} for k, f in fields.items()]


def get_fields():
    with db_cursor() as cur:
        return fields_out(file_fields(cur))


def create_run(file_name, content, gpo, actor, mode="Validate all"):
    if not content:
        raise HTTPException(422, "The file is empty.")
    if len(content) > MAX_FILE_BYTES:
        raise HTTPException(413, f"The file is larger than {MAX_FILE_BYTES // (1024 * 1024)} MB.")
    headers, rows = parse_upload(file_name, content)
    gpo = (gpo or "").strip()[:60] or None
    mode = mode if mode in ("Validate all", "Step by step") else "Validate all"
    with db_cursor() as cur:
        fields = file_fields(cur)
        previous, saved = {}, {}
        if gpo:
            # The GPO's saved mapping (Business setup) comes first; the last batch from this GPO fills the gaps.
            cur.execute("""SELECT mapping FROM val_runs WHERE gpo = %s AND status NOT IN ('Uploaded') AND mapping IS NOT NULL
                           ORDER BY run_id DESC LIMIT 1""", (gpo,))
            last = cur.fetchone()
            saved = saved_gpo_mapping(cur, gpo, fields)
            previous = {**((jload(last["mapping"]) or {}) if last else {}), **saved}
        mapping = suggest_mapping(headers, fields, previous)
        cur.execute("""INSERT INTO val_runs (file_name, gpo, run_mode, status, file_columns, mapping, total_rows, created_by)
                       VALUES (%s, %s, %s, 'Uploaded', %s, %s, %s, %s)""",
                    ((file_name or "upload")[:255], gpo, mode, jdump(headers), jdump(mapping), len(rows), actor["email"]))
        run_id = cur.lastrowid
        audit(cur, run_id, actor, "Upload", f"Uploaded {file_name or 'upload'} with {len(rows):,} rows" + (f" for {gpo}" if gpo else ""))
        for i in range(0, len(rows), 1000):
            cur.executemany("INSERT INTO val_rows (run_id, row_no, raw_data) VALUES (%s, %s, %s)",
                            [(run_id, n, jdump(r)) for n, r in enumerate(rows[i:i + 1000], start=i + 1)])
        run = run_out(fetch_run(cur, run_id))
    problems = mapping_errors(mapping, headers, fields)
    # The saved GPO mapping found every one of its columns in this file and nothing is missing: no need to map by hand.
    skip = bool(saved) and not problems and all(mapping.get(k) for k in saved)
    if skip:
        run = save_mapping(run_id, MappingIn(mapping=mapping), actor, auto=True)["run"]
    return {"run": run, "fields": fields_out(fields), "sample": rows[:5], "saved_mapping": bool(saved),
            "mapping_problems": problems, "mapping_skipped": skip, "columns_matched": len(mapping)}


def save_mapping(run_id, data: MappingIn, actor=None, auto=False):
    mapping = {k: v for k, v in data.mapping.items() if v}
    with db_cursor() as cur:
        run = fetch_run(cur, run_id)
        if run["status"] not in ("Uploaded", "Mapped"):
            raise HTTPException(409, f"This run is {run['status'].lower()}, so its mapping can't change.")
        fields = file_fields(cur)
        errors = mapping_errors(mapping, jload(run["file_columns"]), fields)
        if errors:
            raise HTTPException(422, {"message": "The column mapping isn't complete.", "errors": errors})
        cur.execute("SELECT row_id, row_no, raw_data FROM val_rows WHERE run_id = %s ORDER BY row_no", (run_id,))
        updates, skipped = [], []
        for r in cur.fetchall():
            record = map_row(jload(r["raw_data"]), mapping, fields)
            reason = skip_reason(record, fields)
            updates.append((jdump(record), "Skipped" if reason else "Pending", reason, r["row_id"]))
            if reason:
                skipped.append({"row_no": r["row_no"], "reason": reason, "name": record.get("name", "")})
        for i in range(0, len(updates), 1000):
            cur.executemany("UPDATE val_rows SET input_data = %s, status = %s, skip_reason = %s WHERE row_id = %s", updates[i:i + 1000])
        cur.execute("""UPDATE val_runs SET mapping = %s, status = 'Mapped', ready_rows = %s, skipped_rows = %s WHERE run_id = %s""",
                    (jdump(mapping), len(updates) - len(skipped), len(skipped), run_id))
        how = f"Applied the saved {run['gpo']} column mapping" if auto else "Saved the column mapping"
        audit(cur, run_id, actor, "Column mapping", f"{how}: {len(updates) - len(skipped):,} rows ready, {len(skipped):,} skipped")
        set_flow(cur, run_id, map_skipped=int(auto))
        run = run_out(fetch_run(cur, run_id))
    return {"run": run, "skipped": skipped[:200]}


def start_run(run_id, actor):
    with db_cursor() as cur:
        run = fetch_run(cur, run_id)
        if run["status"] == "Uploaded":
            raise HTTPException(409, "Confirm the column mapping first.")
        if run["status"] != "Mapped":
            raise HTTPException(409, f"This run is {run['status'].lower()}. Use rerun to check the file again.")
        if not run["ready_rows"]:
            raise HTTPException(422, "Every row was skipped, so there is nothing to check. Fix the file or the mapping.")
        version = find_version(cur, "active")
        if not read_tree(cur, version["version_id"], "match"):
            raise HTTPException(409, f"Rules version {version['version_no']} has no decision tree.")
        cur.execute("""UPDATE val_runs SET status = 'Running', version_id = %s, version_no = %s, started_by = %s, started_at = NOW(),
                              processed_rows = 0, error_rows = 0, error = NULL, finished_at = NULL
                       WHERE run_id = %s AND status = 'Mapped'""",
                    (version["version_id"], version["version_no"], actor["email"], run_id))
        if not cur.rowcount:
            raise HTTPException(409, "This run was already started.")
        audit(cur, run_id, actor, "Run started", f"Started the checks with rules version {version['version_no']} on {run['ready_rows']:,} records")
        return run_out(fetch_run(cur, run_id))


def rerun(run_id, actor):
    with db_cursor() as cur:
        run = fetch_run(cur, run_id)
        if run["status"] not in ("Done", "Failed"):
            raise HTTPException(409, "Only a finished or failed run can be checked again.")
        find_version(cur, "active")
        cur.execute("""INSERT INTO val_runs (file_name, gpo, validation_type, run_mode, run_type, status, file_columns, mapping, total_rows, ready_rows, skipped_rows, rerun_of, created_by)
                       SELECT file_name, gpo, validation_type, run_mode, run_type, 'Mapped', file_columns, mapping, total_rows, ready_rows, skipped_rows, run_id, %s
                       FROM val_runs WHERE run_id = %s""", (actor["email"], run_id))
        new_id = cur.lastrowid
        audit(cur, run_id, actor, "Check again", f"Checked {run['file_name']} again as batch {new_id}")
        audit(cur, new_id, actor, "Upload", f"Created from batch {run_id} to check {run['file_name']} again")
        cur.execute("""INSERT INTO val_rows (run_id, row_no, raw_data, input_data, status, skip_reason)
                       SELECT %s, row_no, raw_data, input_data, IF(status = 'Skipped', 'Skipped', 'Pending'), skip_reason
                       FROM val_rows WHERE run_id = %s""", (new_id, run_id))
    return start_run(new_id, actor)


def result_row(row_id, record, rules, lookup, kinds):
    try:
        res = evaluate(record, rules, lookup)
    except Exception as e:
        return ("Error", None, None, None, None, None, None, None, None, f"The rules couldn't be applied: {e}"[:500], row_id)
    if not res["match_outcome"]:
        error = "The route ended without an outcome. Check the published decision tree."
    else:
        error = None
    trace = {"match": res["match_steps"], "changes": res["changes"], "notes": res["notes"], "cot": res["cot"]}
    return ("Error" if error else "Done", res["match_outcome"], kinds["match"].get(res["match_outcome"]), res["cot_outcome"],
            kinds["cot"].get(res["cot_outcome"]), (res["cot_value"] or None) and res["cot_value"][:100], jdump(res["record"]),
            jdump(res["matched"]), jdump(trace), error, row_id)


def save_results(run_id, batch):
    if not batch:
        return
    with db_cursor() as cur:
        cur.executemany("""UPDATE val_rows SET status = %s, match_outcome = %s, match_kind = %s, cot_outcome = %s, cot_kind = %s,
                                  cot_value = %s, record_data = %s, matched = %s, trace = %s, error = %s WHERE row_id = %s""", batch)
        cur.execute("UPDATE val_runs SET processed_rows = processed_rows + %s, error_rows = error_rows + %s WHERE run_id = %s",
                    (len(batch), sum(b[0] == "Error" for b in batch), run_id))


def execute_run(run_id):
    try:
        with db_cursor() as cur:
            run = fetch_run(cur, run_id)
            cur.execute("SELECT * FROM bs_versions WHERE version_id = %s", (run["version_id"],))
            rules = load_rules(cur, cur.fetchone())
            cur.execute("SELECT row_id, input_data FROM val_rows WHERE run_id = %s AND status = 'Pending' ORDER BY row_no", (run_id,))
            pending = [(r["row_id"], jload(r["input_data"]) or {}) for r in cur.fetchall()]
        kinds = {t: {k: o["kind"] for k, o in outcome_map(rules[t]).items()} for t in ("match", "cot")}
        lookup = Lookup(rules)
        with source_cursor() as scur:
            lookup.prefetch(scur, [rec for _, rec in pending])
        batch = []
        for row_id, record in pending:
            batch.append(result_row(row_id, record, rules, lookup, kinds))
            if len(batch) >= SAVE_EVERY:
                save_results(run_id, batch)
                batch = []
        save_results(run_id, batch)
        with db_cursor() as cur:
            cur.execute("UPDATE val_runs SET status = 'Done', finished_at = NOW() WHERE run_id = %s", (run_id,))
            cur.execute(f"""SELECT SUM(status = 'Done') AS done, SUM(status = 'Error') AS errors, SUM({REVIEW_SQL}) AS review
                            FROM val_rows WHERE run_id = %s""", (run_id,))
            n = {k: int(v or 0) for k, v in cur.fetchone().items()}
            audit(cur, run_id, None, "Checks finished", f"{n['done']:,} records checked: {n['review']:,} need review, {n['errors']:,} errors",
                  "Partial" if n["review"] or n["errors"] else "Success")
    except Exception as e:
        message = e.detail if isinstance(e, HTTPException) else str(e)
        with db_cursor() as cur:
            cur.execute("UPDATE val_runs SET status = 'Failed', error = %s, finished_at = NOW() WHERE run_id = %s",
                        (f"The run stopped: {message}"[:500], run_id))
            audit(cur, run_id, None, "Checks stopped", f"The run stopped: {message}", "Failed")


# ---------- Reading results ----------

def run_outcomes(cur, run):
    if not run["version_id"]:
        return {"match": {}, "cot": {}}
    return {t: outcome_map(read_tree(cur, run["version_id"], t)) for t in ("match", "cot")}


def review_sql(p=""):
    return f"({p}status = 'Done' AND ({p}match_kind <> 'auto' OR ({p}cot_kind IS NOT NULL AND {p}cot_kind <> 'auto')))"


def changed_sql(p=""):
    return f"({p}status = 'Done' AND {p}record_data <> {p}input_data)"


REVIEW_SQL = review_sql()
CHANGED_SQL = changed_sql()


# ---------- Record edits: a person's Class of Trade and Outcome on top of what the rules decided ----------
# Outcome values a person can pick. "Incomplete" is the rule result of a record the rules did not finish.
OUTCOME_VALUES = ("Valid", "Changed", "Needs review", "Excluded")


def edit_sql(t, col):
    return f"(SELECT e.{col} FROM val_row_edits e WHERE e.run_id = {t}.run_id AND e.row_no = {t}.row_no)"


def rule_result_sql(p=""):
    return (f"(CASE WHEN {p}status <> 'Done' THEN 'Incomplete' WHEN {review_sql(p)} THEN 'Needs review' "
            f"WHEN {changed_sql(p)} THEN 'Changed' ELSE 'Valid' END)")


def cot_over_sql(t="val_rows"):
    return f"(COALESCE({edit_sql(t, 'cot_overridden')}, 0) = 1)"


def result_sql(t="val_rows"):
    rule = rule_result_sql("" if t == "val_rows" else f"{t}.")
    return f"COALESCE({edit_sql(t, 'outcome_override')}, IF({cot_over_sql(t)} AND {rule} = 'Valid', 'Changed', {rule}))"


RULE_RESULT_SQL, RESULT_SQL, COT_OVER_SQL = rule_result_sql(), result_sql(), cot_over_sql()
COT_EFFECTIVE_SQL = f"IF({COT_OVER_SQL}, {edit_sql('val_rows', 'cot_override')}, cot_value)"
ROW_EXTRA = (f"{RULE_RESULT_SQL} AS rule_result, {RESULT_SQL} AS eff_result, {COT_OVER_SQL} AS cot_over, "
             f"{edit_sql('val_rows', 'cot_override')} AS cot_edit, {edit_sql('val_rows', 'outcome_override')} AS out_edit, "
             "(SELECT COUNT(*) FROM val_row_comments c WHERE c.run_id = val_rows.run_id AND c.row_no = val_rows.row_no) AS n_comments")
# One tag per record on the batch Data tab; COT overridden can sit on top of any of them.
TAG_RESULTS = {"valid": f"{RESULT_SQL} = 'Valid'", "needs": f"{RESULT_SQL} = 'Needs review'", "updated": f"{RESULT_SQL} = 'Changed'",
               "cotover": COT_OVER_SQL, "excluded": f"{RESULT_SQL} = 'Excluded'",
               "skipped": f"({RESULT_SQL} = 'Incomplete' AND status = 'Skipped')",
               "errors": f"({RESULT_SQL} = 'Incomplete' AND status = 'Error')",
               "pending": f"({RESULT_SQL} = 'Incomplete' AND status = 'Pending')"}
TAG_LABELS = {"valid": "Auto-validated by business rules", "needs": "Needs review", "updated": "Changed", "cotover": "COT overridden",
              "excluded": "Excluded", "skipped": "Skipped", "errors": "Errors", "pending": "Not checked"}
# A batch needs review while any record's outcome is Needs review: a rule result no one has decided, or a person's choice.
HAS_REVIEW = (f"(EXISTS (SELECT 1 FROM val_rows v WHERE v.run_id = r.run_id AND {review_sql('v.')} AND NOT EXISTS "
              f"(SELECT 1 FROM val_row_edits e WHERE e.run_id = v.run_id AND e.row_no = v.row_no AND e.outcome_override IS NOT NULL)) "
              f"OR EXISTS (SELECT 1 FROM val_row_edits e WHERE e.run_id = r.run_id AND e.outcome_override = 'Needs review'))")
RUN_STATES = {
    "In progress": "r.status IN ('Uploaded', 'Mapped', 'Running')",
    "Needs review": f"r.status = 'Done' AND {HAS_REVIEW}",
    "Completed": f"r.status = 'Done' AND NOT {HAS_REVIEW}",
    "Failed": "r.status = 'Failed'",
}


def like(text):
    return "%" + text.strip().lower().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def run_state(status, review_rows):
    if status == "Failed":
        return "Failed"
    if status != "Done":
        return "In progress"
    return "Needs review" if review_rows else "Completed"


RUN_SORTS = {"batch": "r.run_id", "file": "r.file_name", "gpo": "r.gpo", "user": "COALESCE(r.started_by, r.created_by)",
             "date": "COALESCE(r.started_at, r.created_at)", "rows": "r.total_rows"}


RUN_STATE_SQL = (f"(CASE WHEN r.status = 'Failed' THEN 'Failed' WHEN r.status <> 'Done' THEN 'In progress' "
                 f"WHEN {HAS_REVIEW} THEN 'Needs review' ELSE 'Completed' END)")
RUN_AUTO_SQL = (f"(SELECT ROUND(SUM(status = 'Done' AND NOT {review_sql('')}) / NULLIF(SUM(status = 'Done'), 0) * 100) "
                f"FROM val_rows WHERE run_id = r.run_id)")
# Column filters on the Validation history table: key -> (label, kind, SQL expression)
RUN_COLUMNS = {
    "batch": ("Batch", "text", "CAST(r.run_id AS CHAR)"),
    "file": ("File", "text", "r.file_name"),
    "gpo": ("GPO", "text", "COALESCE(r.gpo, '')"),
    "validation": ("Validation", "text", "r.validation_type"),
    "mode": ("Type", "text", "r.run_mode"),
    "run_type": ("Run type", "text", "r.run_type"),
    "user": ("Started by", "text", "COALESCE(r.started_by, r.created_by)"),
    "status": ("Status", "text", RUN_STATE_SQL),
    "rows": ("Rows", "number", "r.total_rows"),
    "auto": ("Auto-matched", "number", RUN_AUTO_SQL),
}
RUN_NUMBER_MAX = 10_000_000


class RunFilters(BaseModel):
    q: str | None = None
    columns: dict[str, dict] = Field(default_factory=dict)
    date_from: date | None = None
    date_to: date | None = None


def parse_run_filters(text):
    """Column filters as JSON: {"file": {"type": "contains", "filter": "oct"}, "rows": {"type": "inRange", "filter": 10, "filterTo": 50}}."""
    if not text or not text.strip():
        return {}
    try:
        data = json.loads(text)
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise HTTPException(422, 'filters must be a JSON object such as {"file": {"type": "contains", "filter": "oct"}}.')
    out = {}
    for key, v in data.items():
        if key not in RUN_COLUMNS:
            raise HTTPException(422, f"Batches can't be filtered by {key}.")
        label, kind, _ = RUN_COLUMNS[key]
        if isinstance(v, (str, int)) and not isinstance(v, bool):
            v = {"filter": v}
        if not isinstance(v, dict):
            raise HTTPException(422, f"The {label} filter isn't valid.")
        op = v.get("type") or ("contains" if kind == "text" else "equals")
        allowed = TEXT_OPS if kind == "text" else (*NUMBER_OPS, "inRange", *NO_VALUE_OPS)
        if op not in allowed:
            raise HTTPException(422, f"The {label} filter can't use {op}.")
        values = [v.get("filter"), v.get("filterTo")]
        if any(isinstance(x, (bool, list, dict)) for x in values):
            raise HTTPException(422, f"The {label} filter isn't valid.")
        value, value_to = ("" if x is None else str(x).strip() for x in values)
        if max(len(value), len(value_to)) > FILTER_MAX:
            raise HTTPException(422, f"The {label} filter can have at most {FILTER_MAX} characters.")
        if op not in NO_VALUE_OPS and not value and not (op == "inRange" and value_to):
            continue
        if kind == "number":
            for x in (value, value_to):
                if x and (not x.isdigit() or int(x) > RUN_NUMBER_MAX):
                    raise HTTPException(422, f"{label} is a whole number, such as 12.")
            if op == "inRange" and value and value_to and int(value_to) < int(value):
                raise HTTPException(422, f"In the {label} filter, To must be at least From.")
        out[key] = {"type": op, "value": value, "value_to": value_to if op == "inRange" else ""}
    return out


def run_column_cond(key, f):
    _, kind, expr = RUN_COLUMNS[key]
    op, value = f["type"], f["value"]
    if kind == "number":
        if op == "blank":
            return f"{expr} IS NULL", []
        if op == "notBlank":
            return f"{expr} IS NOT NULL", []
        if op == "inRange":
            conds, params = [], []
            if value:
                conds.append(f"{expr} >= %s")
                params.append(int(value))
            if f["value_to"]:
                conds.append(f"{expr} <= %s")
                params.append(int(f["value_to"]))
            return " AND ".join(conds), params
        return f"{expr} {NUMBER_OPS[op]} %s", [int(value)]
    sign, pattern = TEXT_OPS[op]
    text = value.lower()
    if "LIKE" in sign:
        text = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"LOWER({expr}) {sign} %s", [pattern.format(text) if op not in NO_VALUE_OPS else ""]


def run_filters(f: RunFilters):
    if f.date_from and f.date_to and f.date_to < f.date_from:
        raise HTTPException(422, "The To date must be on or after the From date.")
    where, params = ["1 = 1"], []
    if f.q and f.q.strip():
        term = f.q.strip().lstrip("#")
        cond = ("LOWER(r.file_name) LIKE %s OR LOWER(COALESCE(r.gpo, '')) LIKE %s OR LOWER(r.created_by) LIKE %s"
                " OR LOWER(COALESCE(r.started_by, '')) LIKE %s")
        params += [like(term)] * 4
        if term.isdigit():
            cond += " OR r.run_id = %s"
            params.append(int(term))
        where.append(f"({cond})")
    for key, col in f.columns.items():
        cond, extra = run_column_cond(key, col)
        where.append(f"({cond})")
        params += extra
    if f.date_from:
        where.append("COALESCE(r.started_at, r.created_at) >= %s")
        params.append(f.date_from)
    if f.date_to:
        where.append("COALESCE(r.started_at, r.created_at) < %s")
        params.append(f.date_to + timedelta(days=1))
    return " AND ".join(where), params


def run_counts(cur, runs):
    if not runs:
        return {}
    ids = [r["run_id"] for r in runs]
    cur.execute(f"""SELECT run_id, SUM(status = 'Done') AS done_rows, SUM(status = 'Done' AND NOT {REVIEW_SQL}) AS auto_rows,
                           SUM({RESULT_SQL} = 'Needs review') AS review_rows
                    FROM val_rows WHERE run_id IN ({', '.join(['%s'] * len(ids))}) GROUP BY run_id""", ids)
    return {r["run_id"]: r for r in cur.fetchall()}


def runs_out(runs, counts):
    out = []
    for r in runs:
        c = counts.get(r["run_id"]) or {}
        n = {k: int(c.get(k) or 0) for k in ("done_rows", "auto_rows", "review_rows")}
        out.append({**run_out(r), **n, "state": run_state(r["status"], n["review_rows"])})
    return out


def list_runs(page, size, f: RunFilters, sort="batch", desc=True):
    sql_where, params = run_filters(f)
    order = f"{RUN_SORTS[sort]} {'DESC' if desc else 'ASC'}, r.run_id DESC"
    with db_cursor() as cur:
        cur.execute(f"SELECT COUNT(*) AS n FROM val_runs r WHERE {sql_where}", params)
        total = cur.fetchone()["n"]
        cur.execute(f"SELECT r.* FROM val_runs r WHERE {sql_where} ORDER BY {order} LIMIT %s OFFSET %s", [*params, size, (page - 1) * size])
        runs = cur.fetchall()
        cur.execute("SELECT COUNT(*) AS n FROM val_runs")
        everything = cur.fetchone()["n"]
        cur.execute("SELECT DISTINCT gpo FROM val_runs WHERE gpo IS NOT NULL AND gpo <> '' ORDER BY gpo")
        gpos = [r["gpo"] for r in cur.fetchall()]
        counts = run_counts(cur, runs)
    return {"total": total, "all": everything, "page": page, "size": size, "gpos": gpos, "runs": runs_out(runs, counts)}


RUN_LIST_HEAD = ["Batch", "File", "GPO", "Validation", "Type", "Run type", "Started by", "Date & time", "Rows", "Checked",
                 "No action needed", "No action needed %", "Needs review", "Skipped", "Errors", "Status", "Rules version",
                 "Checked again from"]
RUN_LIST_LIMIT = 10000


def run_list_line(r):
    share = round(r["auto_rows"] / r["done_rows"] * 100) if r["done_rows"] else ""
    return [r["run_id"], r["file_name"], r["gpo"] or "", r["validation_type"], r["run_mode"], r["run_type"],
            r["started_by"] or r["created_by"],
            when(r["started_at"] or r["created_at"]), r["total_rows"], r["done_rows"], r["auto_rows"], share, r["review_rows"],
            r["skipped_rows"], r["error_rows"], r["state"], r["version_no"] or "", r["rerun_of"] or ""]


def export_runs(fmt, actor, f: RunFilters, sort="batch", desc=True):
    sql_where, params = run_filters(f)
    order = f"{RUN_SORTS[sort]} {'DESC' if desc else 'ASC'}, r.run_id DESC"
    with db_cursor() as cur:
        cur.execute(f"SELECT r.* FROM val_runs r WHERE {sql_where} ORDER BY {order} LIMIT %s", [*params, RUN_LIST_LIMIT])
        runs = cur.fetchall()
        counts = run_counts(cur, runs)
    lines = [run_list_line(r) for r in runs_out(runs, counts)]
    if fmt == "csv":
        return "validation_history.csv", export_csv(RUN_LIST_HEAD, lines)
    wb = openpyxl.Workbook(write_only=True)
    ws = wb.create_sheet("Validation history")
    ws.freeze_panes = "B2"
    for i, h in enumerate(RUN_LIST_HEAD, start=1):
        ws.column_dimensions[get_column_letter(i)].width = 40 if h == "File" else min(max(len(h) + 4, 12), 30)
    ws.append([xlsx_value(ws, h, bold=True) for h in RUN_LIST_HEAD])
    for line in lines:
        ws.append([xlsx_value(ws, v) for v in line])
    s = wb.create_sheet("Export details")
    s.column_dimensions["A"].width = 22
    s.column_dimensions["B"].width = 60
    info = [("Batches in this export", len(lines)), ("Filters", runs_filter_text(f)), ("Exported by", actor["email"]),
            ("Exported", when(datetime.now()))]
    for k, v in info:
        s.append([xlsx_value(s, k, bold=True), xlsx_value(s, v)])
    buf = io.BytesIO()
    wb.save(buf)
    return "validation_history.xlsx", buf.getvalue()


def runs_filter_text(f: RunFilters):
    parts = [f"Search: {f.q.strip()}"] if f.q and f.q.strip() else []
    for key, col in f.columns.items():
        label, op = RUN_COLUMNS[key][0], col["type"]
        if op in NO_VALUE_OPS:
            parts.append(f"{label} {OP_TEXT[op]}")
        elif op == "inRange":
            low, high = col["value"], col["value_to"]
            parts.append(f"{label} between {low} and {high}" if low and high else f"{label} {'at least ' + low if low else 'at most ' + high}")
        else:
            parts.append(f"{label} {OP_TEXT[op]} {col['value']}")
    parts += [f"{label}: {value}" for label, value in (("From", f.date_from), ("To", f.date_to)) if value]
    return "; ".join(parts) or "None (all batches)"


CHECK_STATUS = {"Done": "Done", "Running": "Running", "Failed": "Failed"}


def run_check_cards(cur, run, done, cot_done, cot_review):
    """Checks shown on the batch summary, grouped into stages and built from the data sources the run's rules actually use.

    The engine walks one decision tree, so every check shares the run's phase; the per-check result line is the real
    difference. Sources are read from the run's published trees, Model N goes in the Member-check stage and the rest in
    Registry checks, and the Class-of-Trade tree, when present, becomes its own stage.
    """
    base = CHECK_STATUS.get(run["status"], "Not started")
    if not run["version_id"]:
        return []
    cat, trees = load_catalog(cur), run_trees(cur, run)
    names = {k: short_name(s["name"]) for k, s in cat["sources"].items()}
    used = grid_sources(cat, trees)
    ordered = [k for k in used if k == "rodb"] + [k for k in used if k != "rodb"]
    matched = {}
    if ordered and done:
        selects, params = [], []
        for i, k in enumerate(ordered):
            selects.append(f"SUM(status = 'Done' AND COALESCE(JSON_CONTAINS_PATH(matched, 'one', %s), 0) = 1) AS c{i}")
            params.append(json_path(k))
        cur.execute(f"SELECT {', '.join(selects)} FROM val_rows WHERE run_id = %s", [*params, run["run_id"]])
        row = cur.fetchone() or {}
        matched = {k: int(row.get(f"c{i}") or 0) for i, k in enumerate(ordered)}

    def line(done_text):
        return {"Not started": "Not run yet", "Running": "Checking…", "Failed": "Stopped before the end"}.get(base, done_text)

    checks = []
    for k in ordered:
        n = matched.get(k, 0)
        checks.append({"stage": "Member check" if k == "rodb" else "Registry checks", "key": k, "name": names.get(k, k),
                       "status": base, "result": line(f"{n:,} of {done:,} matched" if done else "No records checked")})
    if trees["cot"]:
        assigned = cot_done - cot_review
        checks.append({"stage": "Class of Trade", "key": "cot", "name": "Class of Trade", "status": base,
                       "result": line(f"{assigned:,} assigned · {cot_review:,} need review" if cot_done else "No class of trade assigned")})
    return checks


def get_run(run_id):
    with db_cursor() as cur:
        run = fetch_run(cur, run_id)
        outs = run_outcomes(cur, run)
        cur.execute("""SELECT status, match_outcome, cot_outcome, match_kind, cot_kind, COUNT(*) AS n FROM val_rows
                       WHERE run_id = %s GROUP BY status, match_outcome, cot_outcome, match_kind, cot_kind""", (run_id,))
        groups = cur.fetchall()
        cur.execute(f"SELECT COUNT(*) AS n, COALESCE(SUM(NOT {REVIEW_SQL}), 0) AS auto_n FROM val_rows WHERE run_id = %s AND {CHANGED_SQL}",
                    (run_id,))
        found = cur.fetchone()
        changed, auto_changed = found["n"], int(found["auto_n"] or 0)
        cur.execute(f"""SELECT {RESULT_SQL} AS res, status, {COT_OVER_SQL} AS co, COUNT(*) AS n FROM val_rows
                        WHERE run_id = %s GROUP BY res, status, co""", (run_id,))
        tags = dict.fromkeys(TAG_RESULTS, 0)
        for t in cur.fetchall():
            n = int(t["n"])
            key = {"Valid": "valid", "Needs review": "needs", "Changed": "updated", "Excluded": "excluded"}.get(t["res"]) or \
                {"Skipped": "skipped", "Error": "errors", "Pending": "pending"}.get(t["status"], "pending")
            tags[key] += n
            if t["co"]:
                tags["cotover"] += n
        cur.execute("SELECT raw_data FROM val_rows WHERE run_id = %s ORDER BY row_no LIMIT 5", (run_id,))
        sample = [jload(r["raw_data"]) for r in cur.fetchall()]
        hints = None
        if run["status"] in ("Uploaded", "Mapped"):
            fields = file_fields(cur)
            headers = jload(run["file_columns"]) or []
            saved = saved_gpo_mapping(cur, run["gpo"], fields) if run["gpo"] else {}
            by_name = {compact(h): h for h in headers}
            hints = {"by_name": suggest_mapping(headers, fields),
                     "saved": {k: by_name[compact(v)] for k, v in saved.items() if compact(v) in by_name},
                     "saved_total": len(saved)}
        version = None
        if run["version_id"]:
            cur.execute("SELECT * FROM bs_versions WHERE version_id = %s", (run["version_id"],))
            row = cur.fetchone()
            version = version_out(row) if row else None

        by_status, by_match, by_cot, review = Counter(), Counter(), Counter(), 0
        cot_done = cot_review = 0
        for g in groups:
            by_status[g["status"]] += g["n"]
            if g["status"] == "Done":
                by_match[g["match_outcome"]] += g["n"]
                if g["cot_outcome"]:
                    by_cot[g["cot_outcome"]] += g["n"]
                    cot_done += g["n"]
                    if g["cot_kind"] and g["cot_kind"] != "auto":
                        cot_review += g["n"]
                if g["match_kind"] != "auto" or (g["cot_kind"] and g["cot_kind"] != "auto"):
                    review += g["n"]
        done = by_status.get("Done", 0)
        checks = run_check_cards(cur, run, done, cot_done, cot_review)

    def tally(outs_, counts):
        known = [{**o, "count": counts.get(k, 0)} for k, o in outs_.items()]
        return known + [{**outcome_ref(outs_, k), "count": n} for k, n in counts.items() if k not in outs_]

    return {"run": run_out(run), "version": version, "sample": sample, "checks": checks, "mapping_hints": hints,
            "counts": {"rows": {s: by_status.get(s, 0) for s in ("Pending", "Skipped", "Done", "Error")},
                       "match": tally(outs["match"], by_match), "cot": tally(outs["cot"], by_cot),
                       "needs_review": tags["needs"], "auto": done - review, "changed": changed,
                       "auto_changed": auto_changed, "tags": tags}}


ROW_TAGS = {"Skipped": "Skipped", "Error": "Error", "Pending": "Not checked"}


def needs_review(r):
    return r["status"] == "Done" and (r["match_kind"] != "auto" or r["cot_kind"] not in (None, "auto"))


def row_tag(r):
    if r["status"] != "Done":
        return ROW_TAGS.get(r["status"], r["status"])
    return "Needs review" if needs_review(r) else "No action needed"


def deciding_step(steps):
    return next((s for s in reversed(steps or []) if s.get("type") == "rule"), None)


def step_score(step):
    tried = step.get("tried") or []
    t = next((x for x in tried if x["branch"] == step["branch"] and x["ok"]), None)
    if t is None and step.get("multi"):
        t = next((x for x in tried if x["ok"]), None)
    if t is None:
        return None
    scores = [c["score"] for c in t["conds"] if c.get("score") is not None]
    if not scores:
        return None
    low = round(min(scores), 1)
    return int(low) if low == int(low) else low


def rule_used(trace):
    step = deciding_step((trace or {}).get("match"))
    if not step:
        return None
    branch = "Several records matched" if step.get("multi") else step.get("branch_name") or "Otherwise"
    return {"node": step["name"], "branch": branch, "score": step_score(step)}


def cot_detail(values):
    if not values:
        return ""
    if values.get("count") == "0":
        return " (no source has a value)"
    if values.get("tie") == "Yes":
        return " (sources tie)"
    return f" ({values.get('agree')} of {values.get('count')} sources agree)"


def review_reasons(r, outs, trace, source_names):
    if not needs_review(r):
        return []
    out = []
    if r["match_kind"] != "auto":
        o, step = outcome_ref(outs["match"], r["match_outcome"]), deciding_step((trace or {}).get("match"))
        name = o["name"] if o else "No outcome"
        if step and step.get("multi"):
            out.append(f"{name}: {step['hits']} {source_names.get(step['src'], step['src'])} records matched")
        elif step:
            out.append(f"{name}: {step['name']} › {step.get('branch_name') or 'Otherwise'}")
        else:
            out.append(name)
    if r["cot_kind"] not in (None, "auto"):
        o = outcome_ref(outs["cot"], r["cot_outcome"])
        out.append(f"Class of Trade: {o['name'] if o else 'No outcome'}{cot_detail(((trace or {}).get('cot') or {}).get('values'))}")
    return out


def source_names(cur):
    cur.execute("SELECT source_key, name FROM bs_sources")
    return {r["source_key"]: short_name(r["name"]) for r in cur.fetchall()}


def source_results(trace, matched, sources):
    steps = [s for s in (trace or {}).get("match") or [] if s.get("type") == "rule" and s.get("src")]
    out = []
    for k, s in sources.items():
        mine = [x for x in steps if x["src"] == k]
        rec = matched.get(k)
        item = {"key": k, "name": short_name(s["name"]), "file_field": s.get("file_field"), "record": rec, "score": None,
                "found": max((x["found"] for x in mine), default=0)}
        if not mine:
            item["status"] = "Not checked"
        elif rec:
            step = next((x for x in mine if x.get("record") == rec.get("id")), mine[-1])
            item.update(status="Matched", score=step_score(step))
        else:
            item["status"] = "Not matched" if item["found"] else "Not found"
        out.append(item)
    return out


def row_out(r, outs, detail=False, names=None):
    record, inp, matched = jload(r["record_data"]) or {}, jload(r["input_data"]) or {}, jload(r["matched"]) or {}
    trace = jload(r["trace"]) if "trace" in r else None
    changes = {k: v for k, v in record.items() if inp.get(k, "") != v}
    out = {"row_no": r["row_no"], "status": r["status"], "skip_reason": r["skip_reason"], "error": r["error"], "input": inp,
           "match": outcome_ref(outs["match"], r["match_outcome"]),
           "cot": {"outcome": outcome_ref(outs["cot"], r["cot_outcome"]), "value": r["cot_value"] or ""},
           "matched": matched, "changes": changes}
    if "match_kind" in r:
        out.update(tag=row_tag(r), changed=r["status"] == "Done" and bool(changes), rule=rule_used(trace),
                   why=review_reasons(r, outs, trace, names or {}))
    if "eff_result" in r:
        over = bool(r["cot_over"])
        out["cot"]["rule_value"] = r["cot_value"] or ""
        if over:
            out["cot"]["value"] = r["cot_edit"] or ""
        out.update(result=r["eff_result"], rule_result=r["rule_result"], cot_over=over, out_edit=r["out_edit"] is not None,
                   comments=int(r["n_comments"] or 0))
    if detail:
        out.update(raw=jload(r["raw_data"]) or {}, record=record, trace=trace)
    return out


def row_filters(run_id, match=None, cot=None, status=None, review=None, q=None, changed=None, tag=None):
    where, params = ["run_id = %s"], [run_id]
    if tag:
        where.append(f"({TAG_RESULTS[tag]})")
    if match:
        where.append("match_outcome = %s")
        params.append(match)
    if cot:
        where.append("cot_outcome = %s")
        params.append(cot)
    if status:
        where.append("status = %s")
        params.append(status)
    if review is not None:
        where.append(REVIEW_SQL if review else f"(status = 'Done' AND NOT {REVIEW_SQL})")
    if changed is not None:
        where.append(CHANGED_SQL if changed else f"NOT {CHANGED_SQL}")
    if q and q.strip():
        where.append("(LOWER(CAST(input_data AS CHAR)) LIKE %s OR LOWER(CAST(matched AS CHAR)) LIKE %s"
                     " OR LOWER(COALESCE(CAST(JSON_EXTRACT(trace, '$.match[*].name', '$.match[*].branch_name') AS CHAR), '')) LIKE %s OR LOWER(COALESCE(skip_reason, '')) LIKE %s"
                     " OR LOWER(COALESCE(error, '')) LIKE %s)")
        params += [like(q)] * 5
    return " AND ".join(where), params


def list_rows(run_id, page, size, match=None, cot=None, status=None, review=None, q=None, changed=None, tag=None):
    sql_where, params = row_filters(run_id, match, cot, status, review, q, changed, tag)
    with db_cursor() as cur:
        run = fetch_run(cur, run_id)
        outs = run_outcomes(cur, run)
        names = source_names(cur)
        cur.execute(f"SELECT COUNT(*) AS n FROM val_rows WHERE {sql_where}", params)
        total = cur.fetchone()["n"]
        cur.execute(f"""SELECT row_no, status, skip_reason, error, input_data, record_data, matched, match_outcome, match_kind,
                               cot_outcome, cot_kind, cot_value, trace, {ROW_EXTRA}
                        FROM val_rows WHERE {sql_where} ORDER BY row_no LIMIT %s OFFSET %s""", [*params, size, (page - 1) * size])
        rows = cur.fetchall()
    return {"total": total, "page": page, "size": size, "rows": [row_out(r, outs, names=names) for r in rows]}


def get_row(run_id, row_no):
    with db_cursor() as cur:
        run = fetch_run(cur, run_id)
        outs = run_outcomes(cur, run)
        cur.execute(f"SELECT *, {ROW_EXTRA} FROM val_rows WHERE run_id = %s AND row_no = %s", (run_id, row_no))
        row = cur.fetchone()
        if not row:
            raise HTTPException(404, f"Row {row_no} not found in run {run_id}.")
        comments, history = row_notes(cur, run_id, row_no)
        catalog = load_catalog(cur)["sources"]
        sources = {k: s for k, s in catalog.items() if s["is_active"]}
        cur.execute("""SELECT (SELECT MAX(row_no) FROM val_rows WHERE run_id = %s AND row_no < %s) AS prev,
                              (SELECT MIN(row_no) FROM val_rows WHERE run_id = %s AND row_no > %s) AS next,
                              (SELECT COUNT(*) FROM val_rows WHERE run_id = %s) AS total""", (run_id, row_no, run_id, row_no, run_id))
        nav = cur.fetchone()
    out = row_out(row, outs, detail=True, names={k: short_name(s["name"]) for k, s in catalog.items()})
    out.update(sources=source_results(out["trace"], out["matched"], sources), prev=nav["prev"], next=nav["next"], total=nav["total"],
               comment_list=comments, history=history, editable=run["status"] != "Running")
    return out


# ---------- Export (Excel / CSV) ----------

EXPORT_CHUNK = 2000
CSV_RISKY = ("=", "+", "-", "@", "\t", "\r")
NUMBER_RE = re.compile(r"-?\d+(\.\d+)?")


def short_name(name):
    return name.split(" ·")[0].split(" (")[0]


def when(v):
    return v.strftime("%d %b %Y %H:%M") if isinstance(v, datetime) else "—"


def filters_text(outs, match, cot, status, review, q, changed=None):
    parts = []
    if review is not None:
        parts.append("Needs review" if review else "No action needed")
    if changed is not None:
        parts.append("Changed by the rules" if changed else "Not changed by the rules")
    if status:
        parts.append({"Done": "Checked", "Error": "Errors", "Pending": "Not checked"}.get(status, status))
    if match:
        parts.append(f"Decision tree: {outcome_ref(outs['match'], match)['name']}")
    if cot:
        parts.append(f"Class of Trade: {outcome_ref(outs['cot'], cot)['name']}")
    if q and q.strip():
        parts.append(f'Search "{q.strip()}"')
    return "; ".join(parts) or "None (all records)"


def export_head(keys, fields, sources):
    head = ["Row", *[fields[k]["label"] for k in keys], "Result", "Why it needs review", "Skipped or error reason",
            "Decision tree result", "Business rule", "Rule match %"]
    for s in sources.values():
        head += [f"{short_name(s['name'])} ID", f"{short_name(s['name'])} name"]
    return head + ["Changed by the rules", "COT result", "Final COT"]


def export_line(r, outs, keys, fields, sources, names):
    inp, record, matched = jload(r["input_data"]) or {}, jload(r["record_data"]) or {}, jload(r["matched"]) or {}
    trace = jload(r["trace"])
    match, cot = outcome_ref(outs["match"], r["match_outcome"]), outcome_ref(outs["cot"], r["cot_outcome"])
    rule = rule_used(trace) if r["status"] == "Done" else None
    changes = change_text(record, inp, fields)
    line = [r["row_no"], *[inp.get(k, "") for k in keys], row_tag(r), "; ".join(review_reasons(r, outs, trace, names)),
            r["skip_reason"] or r["error"] or "", match["name"] if match else "",
            f"{rule['node']} › {rule['branch']}" if rule else "", rule["score"] if rule and rule["score"] is not None else ""]
    for k in sources:
        c = matched.get(k) or {}
        line += [c.get("id", ""), c.get("name", "")]
    line += [changes, cot["name"] if cot else "", r["cot_value"] or ""]
    return [v if isinstance(v, (int, float)) else ("" if v is None else str(v)) for v in line]


def csv_safe(v):
    if isinstance(v, str) and v.startswith(CSV_RISKY) and not NUMBER_RE.fullmatch(v):
        return "'" + v
    return v


def export_csv(head, lines):
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(head)
    writer.writerows([csv_safe(v) for v in line] for line in lines)
    return buf.getvalue().encode("utf-8-sig")


def xlsx_value(ws, v, bold=False):
    if isinstance(v, str):
        v = ILLEGAL_CHARACTERS_RE.sub("", v)
    if not bold and not (isinstance(v, str) and v.startswith("=")):
        return v
    cell = WriteOnlyCell(ws, v)
    if isinstance(v, str):
        cell.data_type = "s"
    if bold:
        cell.font = Font(bold=True)
    return cell


def change_text(record, inp, fields):
    return "; ".join(f"{fields.get(k, {}).get('label', k)}: {inp.get(k) or '(empty)'} → {v or '(empty)'}"
                     for k, v in record.items() if inp.get(k, "") != v)


def export_xlsx(detail, head, lines, filters, actor):
    wb = openpyxl.Workbook(write_only=True)
    ws = wb.create_sheet("Data")
    ws.freeze_panes = "B2"
    for i, h in enumerate(head, start=1):
        ws.column_dimensions[get_column_letter(i)].width = 8 if i == 1 else min(max(len(h) + 4, 14), 40)
    ws.append([xlsx_value(ws, h, bold=True) for h in head])
    for line in lines:
        ws.append([xlsx_value(ws, v) for v in line])
    summary_sheet(wb, detail, filters, len(lines), actor)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def summary_sheet(wb, detail, filters, count, actor):
    run, c = detail["run"], detail["counts"]
    info = [("Batch", run["run_id"]), ("File", run["file_name"]), ("GPO", run["gpo"] or "—"),
            ("Status", run_state(run["status"], c["needs_review"])), ("Rules version", run["version_no"] or "—"),
            ("Uploaded by", run["created_by"]), ("Uploaded", when(run["created_at"])), ("Started by", run["started_by"] or "—"),
            ("Started", when(run["started_at"])), ("Finished", when(run["finished_at"])), ("Rows in file", run["total_rows"]),
            ("Checked", c["rows"]["Done"]), ("No action needed", c["auto"]), ("Needs review", c["needs_review"]),
            ("Changed by the rules", c["changed"]),
            ("Skipped", c["rows"]["Skipped"]), ("Errors", c["rows"]["Error"]), ("Filters", filters),
            ("Records in this export", count), ("Exported by", actor["email"]), ("Exported", when(datetime.now()))]
    s = wb.create_sheet("Summary")
    s.column_dimensions["A"].width = 26
    s.column_dimensions["B"].width = 50
    for k, v in info:
        s.append([xlsx_value(s, k, bold=True), xlsx_value(s, v)])
    for title, items in (("Decision tree result", c["match"]), ("Class of Trade result", c["cot"])):
        if items:
            s.append([])
            s.append([xlsx_value(s, title, bold=True), xlsx_value(s, "Records", bold=True)])
            for o in items:
                s.append([xlsx_value(s, o["name"]), o["count"]])


def export_rows(run_id, fmt, actor, match=None, cot=None, status=None, review=None, q=None, changed=None):
    detail = get_run(run_id)
    sql_where, params = row_filters(run_id, match, cot, status, review, q, changed)
    lines, last = [], 0
    with db_cursor() as cur:
        run = fetch_run(cur, run_id)
        outs = run_outcomes(cur, run)
        fields = file_fields(cur, include_removed=True)
        catalog = load_catalog(cur)["sources"]
        sources = {k: s for k, s in catalog.items() if s["is_active"]}
        names = {k: short_name(s["name"]) for k, s in catalog.items()}
        mapping = jload(run["mapping"]) or {}
        keys = [k for k in fields if mapping.get(k)]
        while True:
            cur.execute(f"""SELECT row_no, status, skip_reason, error, input_data, record_data, matched, match_outcome, match_kind,
                                   cot_outcome, cot_kind, cot_value, trace
                            FROM val_rows WHERE {sql_where} AND row_no > %s ORDER BY row_no LIMIT %s""", [*params, last, EXPORT_CHUNK])
            chunk = cur.fetchall()
            if not chunk:
                break
            lines += [export_line(r, outs, keys, fields, sources, names) for r in chunk]
            last = chunk[-1]["row_no"]
        audit(cur, run_id, actor, "Export", f"Exported {len(lines):,} record{'' if len(lines) == 1 else 's'} to {fmt.upper()}")
    head = export_head(keys, fields, sources)
    if fmt == "csv":
        return f"batch_{run_id}_data.csv", export_csv(head, lines)
    return f"batch_{run_id}_data.xlsx", export_xlsx(detail, head, lines, filters_text(outs, match, cot, status, review, q, changed), actor)


# ---------- All records: one wide grid with the GPO file, each data source and the outcome ----------

RESULTS = {"review": REVIEW_SQL, "auto": f"(status = 'Done' AND NOT {REVIEW_SQL})", "changed": CHANGED_SQL,
           # one tag per record, as on the batch Data tab: Auto-validated, Needs review or Changed
           "valid": f"(status = 'Done' AND NOT {REVIEW_SQL} AND NOT {CHANGED_SQL})",
           "updated": f"({CHANGED_SQL} AND NOT {REVIEW_SQL})",
           "Skipped": "status = 'Skipped'", "Error": "status = 'Error'", "Pending": "status = 'Pending'", **TAG_RESULTS}
RESULT_LABELS = {**TAG_LABELS, "review": "Needs review", "auto": "No action needed", "changed": "Changed by the rules",
                 "valid": "Auto-validated by business rules", "updated": "Changed", "Skipped": "Skipped",
                 "Error": "Errors", "Pending": "Not checked"}
TAG_SQL = {"Needs review": RESULTS["review"], "No action needed": RESULTS["auto"], "Skipped": RESULTS["Skipped"],
           "Error": RESULTS["Error"], "Not checked": RESULTS["Pending"]}
TAG_ORDER = (f"CASE WHEN {REVIEW_SQL} THEN 1 WHEN status = 'Done' THEN 2 WHEN status = 'Error' THEN 3 "
             "WHEN status = 'Skipped' THEN 4 ELSE 5 END")
SOURCE_STATES = ("Matched", "No match", "Not checked")
FILE_FIRST = ("city", "state")
FILTER_MAX = 100
TEXT_OPS = {"contains": ("LIKE", "%{}%"), "notContains": ("NOT LIKE", "%{}%"), "equals": ("=", "{}"), "notEqual": ("<>", "{}"),
            "startsWith": ("LIKE", "{}%"), "endsWith": ("LIKE", "%{}"), "blank": ("=", ""), "notBlank": ("<>", "")}
NUMBER_OPS = {"equals": "=", "notEqual": "<>", "greaterThan": ">", "greaterThanOrEqual": ">=", "lessThan": "<",
              "lessThanOrEqual": "<="}
OP_TEXT = {"contains": "contains", "notContains": "does not contain", "equals": "is", "notEqual": "is not",
           "startsWith": "starts with", "endsWith": "ends with", "blank": "is empty", "notBlank": "is not empty",
           "greaterThan": "more than", "greaterThanOrEqual": "at least", "lessThan": "less than", "lessThanOrEqual": "at most"}
NO_VALUE_OPS = ("blank", "notBlank")
GRID_SELECT = (f"{ROW_EXTRA}, "
               "row_id, row_no, status, skip_reason, error, input_data, record_data, matched, match_outcome, match_kind, "
               "cot_outcome, cot_kind, cot_value, trace")


class RecordQuery(BaseModel):
    sort: str | None = None
    desc: bool = False
    result: str = "all"
    q: str | None = None
    filters: dict[str, dict] = Field(default_factory=dict)


def filter_entry(v):
    if isinstance(v, (str, int, float)) and not isinstance(v, bool):
        return {"type": None, "value": str(v)}
    if isinstance(v, dict) and isinstance(v.get("type"), str) and isinstance(v.get("filter", ""), (str, int, float)) \
            and not isinstance(v.get("filter"), bool):
        return {"type": v["type"], "value": str(v.get("filter", ""))}
    return None


def parse_filters(text):
    if not text or not text.strip():
        return {}
    try:
        data = json.loads(text)
    except ValueError:
        data = None
    out = {str(k): filter_entry(v) for k, v in data.items()} if isinstance(data, dict) else None
    if out is None or any(v is None for v in out.values()):
        raise HTTPException(422, 'filters must be a JSON object such as {"f.city": "Austin"} or '
                                 '{"f.city": {"type": "startsWith", "filter": "Aus"}}.')
    return out


def grid_col(key, label, filt=None, sortable=True, show="always", **extra):
    return {"key": key, "label": label, "filter": filt, "sortable": sortable, "show": show, **extra}


def run_trees(cur, run):
    return {t: read_tree(cur, run["version_id"], t) if run["version_id"] else None for t in ("match", "cot")}


def grid_sources(cat, trees):
    keys = {n["src"] for n in ((trees["match"] or {}).get("nodes") or {}).values() if n["type"] == "rule" and n.get("src")}
    if trees["cot"]:
        keys |= {c.get("source_key") for c in cat["cot_values"].values() if c["is_source"] and c.get("source_key")}
    return [k for k in cat["sources"] if k in keys]


def outcome_options(outs):
    return [{"value": k, "label": o["name"], "color": o["color"]} for k, o in outs.items()]


def grid_spec(cur, run):
    cat, trees = load_catalog(cur), run_trees(cur, run)
    outs = {t: outcome_map(trees[t]) for t in trees}
    fields = file_fields(cur, include_removed=True)
    mapping = jload(run["mapping"]) or {}
    keys = [k for k in fields if mapping.get(k)]
    others = [k for k in keys if k != "name"]
    first = [k for k in FILE_FIRST if k in others] or others[:2]
    names = {k: short_name(s["name"]) for k, s in cat["sources"].items()}

    groups = [{"key": "member", "label": "Member", "columns": [
        grid_col("row_no", "Row", "number", pin="left"),
        grid_col("f.name", fields.get("name", {}).get("label", "Customer name"), "text", pin="left", header=mapping.get("name"))]}]
    if others:
        groups.append({"key": "file", "label": "GPO input file", "columns": [
            grid_col(f"f.{k}", fields[k]["label"], "text", show="always" if k in first else "open", header=mapping[k]) for k in others]})

    cur.execute("SELECT source_key, field_key FROM bs_source_fields WHERE COALESCE(db_column, '') <> ''")
    connected = {(r["source_key"], r["field_key"]) for r in cur.fetchall()}
    sources = {}
    for k in grid_sources(cat, trees):
        s = cat["sources"][k]
        own = {f: label for f, label in s["fields"].items() if (k, f) in connected}
        compare = {f: f"f.{f}" for f in own if f in keys and f != "id"}
        if s.get("file_field") in keys:
            compare["id"] = f"f.{s['file_field']}"
        columns = [grid_col(f"s.{k}._status", f"{names[k]} result", "set", kind="source", options=[{"value": v, "label": v} for v in SOURCE_STATES])]
        columns += [grid_col(f"s.{k}.{f}", label, "text", show="open", compare=compare.get(f)) for f, label in own.items()]
        groups.append({"key": f"s.{k}", "label": s["name"], "columns": columns})
        sources[k] = list(own)

    groups.append({"key": "rule", "label": "Business rule", "columns": [
        grid_col("rule", "Rule applied", sortable=False, kind="rule"),
        grid_col("score", "Rule match %", sortable=False, kind="score"),
        grid_col("match", "Decision tree result", "set", show="open", kind="outcome", options=outcome_options(outs["match"])),
        grid_col("why", "Why it needs review", sortable=False, show="open"),
        grid_col("changes", "Changed by the rules", sortable=False, show="open"),
        grid_col("reason", "Skipped or error reason", sortable=False, show="open")]})
    cot = [grid_col("cot_value", "Final COT", "text", compare="f.cot" if "cot" in keys else None),
           grid_col("cot_rule", "Class of Trade by rule", "text", show="open")]
    if trees["cot"]:
        cot.append(grid_col("cot", "Class of Trade result", "set", show="open", kind="outcome", options=outcome_options(outs["cot"])))
    groups.append({"key": "cot", "label": "Class of Trade", "columns": cot})
    groups.append({"key": "outcome", "label": "Outcome", "columns": [
        grid_col("outcome", "Outcome", "set", show="open", options=[{"value": o, "label": o} for o in (*OUTCOME_VALUES, "Incomplete")]),
        grid_col("comments", "Comments", sortable=False, show="open"),
        grid_col("tag", "Rule result", "set", kind="tag", pin="right", options=[{"value": t, "label": t} for t in TAG_SQL])]})

    index = {c["key"]: c for g in groups for c in g["columns"]}
    return groups, {"index": index, "outs": outs, "fields": fields, "keys": keys, "sources": sources, "names": names}


def json_path(*parts):
    return "$." + ".".join(f'"{p}"' for p in parts)


def value_expr(key):
    if key == "cot_value":
        return f"COALESCE({COT_EFFECTIVE_SQL}, '')", []
    if key == "cot_rule":
        return "COALESCE(cot_value, '')", []
    if key.startswith("f."):
        return "COALESCE(JSON_UNQUOTE(JSON_EXTRACT(input_data, %s)), '')", [json_path(key[2:])]
    src, field = key[2:].split(".", 1)
    return "COALESCE(JSON_UNQUOTE(JSON_EXTRACT(matched, %s)), '')", [json_path(src, field)]


def source_state_sql(src):
    found = "COALESCE(JSON_CONTAINS_PATH(matched, 'one', %s), 0) = 1"
    checked = "JSON_SEARCH(trace, 'one', %s, NULL, '$.match[*].src') IS NOT NULL"
    path, term = json_path(src), src.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return {"Matched": (f"(status = 'Done' AND {found})", [path]),
            "No match": (f"(status = 'Done' AND NOT {found} AND {checked})", [path, term]),
            "Not checked": (f"(status = 'Done' AND NOT {found} AND NOT {checked})", [path, term])}


def source_state(src, matched, trace):
    if src in matched:
        return "Matched"
    return "No match" if any(s.get("src") == src for s in (trace or {}).get("match") or []) else "Not checked"


def grid_where(run_id, index, query: RecordQuery):
    where, params = ["run_id = %s"], [run_id]
    if query.result != "all":
        where.append(f"({RESULTS[query.result]})")
    if query.q and query.q.strip():
        where.append("(LOWER(CAST(input_data AS CHAR)) LIKE %s OR LOWER(CAST(matched AS CHAR)) LIKE %s)")
        params += [like(query.q)] * 2
    for key, f in query.filters.items():
        c = index.get(key)
        if not c or not c["filter"]:
            raise HTTPException(422, f"Records can't be filtered by {key}.")
        op, value = f["type"], f["value"].strip()
        allowed = {"text": TEXT_OPS, "number": NUMBER_OPS, "set": {"equals": None}}[c["filter"]]
        if op is not None and op not in allowed:
            raise HTTPException(422, f"The {c['label']} filter can't use {op}.")
        if not value and op not in NO_VALUE_OPS:
            continue
        if len(value) > FILTER_MAX:
            raise HTTPException(422, f"The {c['label']} filter can have at most {FILTER_MAX} characters.")
        if c["filter"] == "number":
            if not value.isdigit():
                raise HTTPException(422, f"{c['label']} is a number, such as 12.")
            where.append(f"row_no {NUMBER_OPS[op or 'equals']} %s")
            params.append(int(value))
        elif c["filter"] == "set":
            if value not in {o["value"] for o in c["options"]}:
                raise HTTPException(422, f"{value} is not one of the {c['label']} values.")
            if key == "tag":
                where.append(f"({TAG_SQL[value]})")
            elif key == "outcome":
                where.append(f"{RESULT_SQL} = %s")
                params.append(value)
            elif key in ("match", "cot"):
                where.append(f"{key}_outcome = %s")
                params.append(value)
            else:
                sql, extra = source_state_sql(key.split(".")[1])[value]
                where.append(sql)
                params += extra
        else:
            expr, extra = value_expr(key)
            sign, pattern = TEXT_OPS[op or "contains"]
            text = value.lower()
            if "LIKE" in sign:
                text = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            where.append(f"LOWER({expr}) {sign} %s")
            params += [*extra, pattern.format(text) if op not in NO_VALUE_OPS else ""]
    return " AND ".join(where), params


def grid_order(index, query: RecordQuery):
    way = "DESC" if query.desc else "ASC"
    key = query.sort or "row_no"
    if key == "row_no":
        return f"row_no {way}", []
    c = index.get(key)
    if not c or not c["sortable"]:
        raise HTTPException(422, f"Records can't be sorted by {key}.")
    if key == "tag":
        expr, params = TAG_ORDER, []
    elif key == "outcome":
        expr, params = RESULT_SQL, []
    elif key in ("match", "cot"):
        expr = "CASE " + " ".join("WHEN " + f"{key}_outcome = %s THEN %s" for _ in c["options"]) + f" ELSE {key}_outcome END" \
            if c["options"] else f"{key}_outcome"
        params = [x for o in c["options"] for x in (o["value"], o["label"].lower())]
    elif key.endswith("._status"):
        src = key.split(".")[1]
        expr = ("CASE WHEN COALESCE(JSON_CONTAINS_PATH(matched, 'one', %s), 0) = 1 THEN 1 "
                "WHEN JSON_SEARCH(trace, 'one', %s, NULL, '$.match[*].src') IS NOT NULL THEN 2 "
                "WHEN status = 'Done' THEN 3 ELSE 4 END")
        params = source_state_sql(src)["No match"][1]
    else:
        expr, params = value_expr(key)
        expr = f"LOWER({expr})"
    return f"{expr} {way}, row_no ASC", params


def grid_row(r, g):
    inp, record, matched = jload(r["input_data"]) or {}, jload(r["record_data"]) or {}, jload(r["matched"]) or {}
    trace = jload(r["trace"])
    done = r["status"] == "Done"
    rule = rule_used(trace) if done else None
    changed = done and any(inp.get(k, "") != v for k, v in record.items())
    row = {"row_no": r["row_no"], "status": r["status"], "tag": row_tag(r), "changed": changed,
           "rule": f"{rule['node']} › {rule['branch']}" if rule else "", "score": rule["score"] if rule else None,
           "cot_value": (r["cot_edit"] if r["cot_over"] else r["cot_value"]) or "", "cot_rule": r["cot_value"] or "",
           "outcome": r["eff_result"], "comments": int(r["n_comments"] or 0),
           "match": r["match_outcome"] or "", "cot": r["cot_outcome"] or "",
           "why": "; ".join(review_reasons(r, g["outs"], trace, g["names"])),
           "changes": change_text(record, inp, g["fields"]) if done else "", "reason": r["skip_reason"] or r["error"] or ""}
    for k in g["keys"]:
        row[f"f.{k}"] = inp.get(k, "")
    for src, keys in g["sources"].items():
        rec = matched.get(src) or {}
        row[f"s.{src}._status"] = source_state(src, matched, trace) if done else ""
        for f in keys:
            row[f"s.{src}.{f}"] = rec.get(f, "")
    return row


def get_record_columns(run_id):
    with db_cursor() as cur:
        groups, _ = grid_spec(cur, fetch_run(cur, run_id))
    return {"run_id": run_id, "groups": groups}


def list_records(run_id, page, size, query: RecordQuery):
    with db_cursor() as cur:
        groups, g = grid_spec(cur, fetch_run(cur, run_id))
        where, params = grid_where(run_id, g["index"], query)
        order, order_params = grid_order(g["index"], query)
        cur.execute(f"SELECT COUNT(*) AS n FROM val_rows WHERE {where}", params)
        total = cur.fetchone()["n"]
        cur.execute(f"SELECT {GRID_SELECT} FROM val_rows WHERE {where} ORDER BY {order} LIMIT %s OFFSET %s",
                    [*params, *order_params, size, (page - 1) * size])
        rows = cur.fetchall()
    return {"total": total, "page": page, "size": size, "rows": [grid_row(r, g) for r in rows]}


def export_cell(key, row, g):
    v = row.get(key)
    if key in ("match", "cot"):
        o = outcome_ref(g["outs"][key], v)
        return o["name"] if o else ""
    if key == "tag" and row.get("changed"):
        return f"{v}; Changed by the rules"
    return "" if v is None else v


def records_filter_text(g, query: RecordQuery):
    parts = [RESULT_LABELS[query.result]] if query.result != "all" else []
    if query.q and query.q.strip():
        parts.append(f'Search "{query.q.strip()}"')
    for key, f in query.filters.items():
        value = f["value"].strip()
        if value or f["type"] in NO_VALUE_OPS:
            c = g["index"][key]
            shown = next((o["label"] for o in c.get("options") or [] if o["value"] == value), value)
            op = f["type"] or ("contains" if c["filter"] == "text" else "equals")
            parts.append(f"{c['label']} {OP_TEXT[op]}" + (f" {shown}" if op not in NO_VALUE_OPS else ""))
    text = "; ".join(parts) or "None (all records)"
    if query.sort and query.sort != "row_no":
        text += f". Sorted by {g['index'][query.sort]['label']}{' (Z to A)' if query.desc else ''}"
    return text


def export_records(run_id, fmt, actor, query: RecordQuery):
    detail = get_run(run_id)
    with db_cursor() as cur:
        groups, g = grid_spec(cur, fetch_run(cur, run_id))
        where, params = grid_where(run_id, g["index"], query)
        order, order_params = grid_order(g["index"], query)
        cur.execute(f"SELECT row_id FROM val_rows WHERE {where} ORDER BY {order}", [*params, *order_params])
        ids = [r["row_id"] for r in cur.fetchall()]
        lines = []
        keys = [c["key"] for grp in groups for c in grp["columns"]]
        # The file carries each record's comments in full ("Name: text | ..."), not just how many there are.
        cur.execute("""SELECT row_no, author_name, body FROM val_row_comments WHERE run_id = %s
                       ORDER BY row_no, created_at, comment_id""", (run_id,))
        notes = {}
        for c in cur.fetchall():
            notes.setdefault(c["row_no"], []).append(f"{c['author_name']}: {c['body']}")
        for i in range(0, len(ids), EXPORT_CHUNK):
            part = ids[i:i + EXPORT_CHUNK]
            cur.execute(f"SELECT {GRID_SELECT} FROM val_rows WHERE row_id IN ({', '.join(['%s'] * len(part))})", part)
            found = {}
            for r in cur.fetchall():
                found[r["row_id"]] = grid_row(r, g)
                found[r["row_id"]]["comments"] = " | ".join(notes.get(r["row_no"], []))
            lines += [[export_cell(k, found[x], g) for k in keys] for x in part if x in found]
        audit(cur, run_id, actor, "Export", f"Exported {len(lines):,} record{'' if len(lines) == 1 else 's'} to {fmt.upper()}. Filters: {records_filter_text(g, query)}")
    plain = ("member", "outcome", "rule")
    head = [c["label"] if grp["key"] in plain else f"{grp['label']} · {c['label']}" for grp in groups for c in grp["columns"]]
    if fmt == "csv":
        return f"batch_{run_id}_records.csv", export_csv(head, lines)
    wb = openpyxl.Workbook(write_only=True)
    ws = wb.create_sheet("All records")
    ws.freeze_panes = "C3"
    col = 0
    top, labels = [], []
    for grp in groups:
        for i, c in enumerate(grp["columns"]):
            col += 1
            width = 8 if c["key"] == "row_no" else 34 if c["key"] in ("f.name", "rule", "why", "changes") else 18
            ws.column_dimensions[get_column_letter(col)].width = width
            top.append(xlsx_value(ws, grp["label"], bold=True) if i == 0 else "")
            labels.append(xlsx_value(ws, c["label"], bold=True))
    ws.auto_filter.ref = f"A2:{get_column_letter(col)}{len(lines) + 2}"
    ws.append(top)
    ws.append(labels)
    for line in lines:
        ws.append([xlsx_value(ws, v) for v in line])
    summary_sheet(wb, detail, records_filter_text(g, query), len(lines), actor)
    buf = io.BytesIO()
    wb.save(buf)
    return f"batch_{run_id}_records.xlsx", buf.getvalue()


# ---------- Test one record (Business setup) ----------

def test_record(data: TestRecordIn):
    with db_cursor() as cur:
        version = find_version(cur, data.version)
        rules = load_rules(cur, version)
    fields = rules["cat"]["fields"]
    unknown = [k for k in data.record if k not in fields]
    if unknown:
        raise HTTPException(422, {"message": "The record has unknown fields.", "errors": [f"Unknown MemCOT field {k}." for k in unknown]})
    record = {k: clean_value(data.record.get(k), f["cleanup"]) for k, f in fields.items() if data.record.get(k) not in (None, "")}
    lookup = Lookup(rules)
    with source_cursor() as scur:
        lookup.prefetch(scur, [record])
    res = evaluate(record, rules, lookup)
    outs = {t: outcome_map(rules[t]) for t in ("match", "cot")}
    checks = {t: summary(validate_tree(rules[t], rules["cat"], t)) for t in ("match", "cot") if rules[t]}
    return {"version": version_out(version), "checks": checks, "record": record, "skip_reason": skip_reason(record, fields),
            "match": outcome_ref(outs["match"], res["match_outcome"]),
            "cot": {"outcome": outcome_ref(outs["cot"], res["cot_outcome"]), "value": res["cot_value"] or ""},
            "matched": res["matched"], "changes": res["changes"], "notes": res["notes"],
            "trace": {"match": res["match_steps"], "cot": res["cot"]}}


# ---------- Record edits, comments, change history and the batch audit log ----------

REVIEW_TABLES = (
    """CREATE TABLE IF NOT EXISTS val_row_edits (
         run_id INT NOT NULL,
         row_no INT NOT NULL,
         cot_overridden TINYINT(1) NOT NULL DEFAULT 0,
         cot_override VARCHAR(100) NULL,
         outcome_override VARCHAR(20) NULL,
         updated_by VARCHAR(255) NOT NULL,
         updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
         PRIMARY KEY (run_id, row_no),
         CONSTRAINT fk_val_row_edits_run FOREIGN KEY (run_id) REFERENCES val_runs (run_id) ON DELETE CASCADE)""",
    """CREATE TABLE IF NOT EXISTS val_row_history (
         history_id BIGINT AUTO_INCREMENT PRIMARY KEY,
         run_id INT NOT NULL,
         row_no INT NOT NULL,
         change_text VARCHAR(500) NOT NULL,
         changed_by VARCHAR(255) NOT NULL,
         changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
         KEY ix_val_row_history_row (run_id, row_no),
         CONSTRAINT fk_val_row_history_run FOREIGN KEY (run_id) REFERENCES val_runs (run_id) ON DELETE CASCADE)""",
    """CREATE TABLE IF NOT EXISTS val_row_comments (
         comment_id BIGINT AUTO_INCREMENT PRIMARY KEY,
         run_id INT NOT NULL,
         row_no INT NOT NULL,
         author_email VARCHAR(255) NOT NULL,
         author_name VARCHAR(255) NOT NULL,
         body TEXT NOT NULL,
         created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
         edited_at DATETIME NULL,
         KEY ix_val_row_comments_row (run_id, row_no),
         CONSTRAINT fk_val_row_comments_run FOREIGN KEY (run_id) REFERENCES val_runs (run_id) ON DELETE CASCADE)""",
    """CREATE TABLE IF NOT EXISTS val_audit (
         audit_id BIGINT AUTO_INCREMENT PRIMARY KEY,
         run_id INT NULL,
         at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
         user_email VARCHAR(255) NULL,
         user_name VARCHAR(255) NOT NULL,
         action VARCHAR(60) NOT NULL,
         result VARCHAR(20) NOT NULL DEFAULT 'Success',
         details VARCHAR(1000) NOT NULL DEFAULT '',
         KEY ix_val_audit_run (run_id, at),
         CONSTRAINT fk_val_audit_run FOREIGN KEY (run_id) REFERENCES val_runs (run_id) ON DELETE CASCADE)""",
    # Where an ad hoc batch is in its five steps: mapping skipped by a saved GPO mapping, checks run (step by step), staged.
    """CREATE TABLE IF NOT EXISTS val_run_flow (
         run_id INT NOT NULL PRIMARY KEY,
         map_skipped TINYINT(1) NOT NULL DEFAULT 0,
         checks_run JSON NULL,
         staged_by VARCHAR(255) NULL,
         staged_at DATETIME NULL,
         CONSTRAINT fk_val_run_flow_run FOREIGN KEY (run_id) REFERENCES val_runs (run_id) ON DELETE CASCADE)""",
    # One decision per review item (a record and the check that needs a person), made in the Review step.
    """CREATE TABLE IF NOT EXISTS val_decisions (
         run_id INT NOT NULL,
         item_key VARCHAR(60) NOT NULL,
         row_no INT NOT NULL,
         check_key VARCHAR(20) NOT NULL,
         decision VARCHAR(160) NOT NULL,
         label VARCHAR(300) NOT NULL,
         comment VARCHAR(300) NULL,
         decided_by VARCHAR(255) NOT NULL,
         decided_name VARCHAR(255) NOT NULL,
         decided_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
         PRIMARY KEY (run_id, item_key),
         KEY ix_val_decisions_row (run_id, row_no),
         CONSTRAINT fk_val_decisions_run FOREIGN KEY (run_id) REFERENCES val_runs (run_id) ON DELETE CASCADE)""",
)
_tables_ready = False


def ensure_tables():
    """Create the record-edit, comment and audit tables once per process (also in validation.sql)."""
    global _tables_ready
    if _tables_ready:
        return
    with db_cursor() as cur:
        for ddl in REVIEW_TABLES:
            cur.execute(ddl)
    _tables_ready = True


def actor_name(actor):
    return (actor or {}).get("name") or (actor or {}).get("email") or "System"


def audit(cur, run_id, actor, action, details="", result="Success"):
    ensure_tables()
    cur.execute("INSERT INTO val_audit (run_id, user_email, user_name, action, result, details) VALUES (%s, %s, %s, %s, %s, %s)",
                (run_id, (actor or {}).get("email"), actor_name(actor)[:255], action[:60], result, (details or "")[:1000]))


def flow_row(cur, run_id):
    ensure_tables()
    cur.execute("SELECT map_skipped, checks_run, staged_by, staged_at FROM val_run_flow WHERE run_id = %s", (run_id,))
    r = cur.fetchone() or {}
    return {"map_skipped": bool(r.get("map_skipped")), "checks_run": jload(r.get("checks_run")) or [],
            "staged_by": r.get("staged_by"), "staged_at": r.get("staged_at")}


def set_flow(cur, run_id, **vals):
    ensure_tables()
    vals = {k: jdump(v) if k == "checks_run" else v for k, v in vals.items()}
    cols = ", ".join(vals)
    marks = ", ".join(["%s"] * len(vals))
    updates = ", ".join(f"{k} = VALUES({k})" for k in vals)
    cur.execute(f"INSERT INTO val_run_flow (run_id, {cols}) VALUES (%s, {marks}) ON DUPLICATE KEY UPDATE {updates}",
                (run_id, *vals.values()))


def run_audit(run_id):
    with db_cursor() as cur:
        fetch_run(cur, run_id)
        cur.execute("""SELECT audit_id, at, user_name, user_email, action, result, details FROM val_audit
                       WHERE run_id = %s ORDER BY at DESC, audit_id DESC LIMIT 2000""", (run_id,))
        return {"run_id": run_id, "entries": cur.fetchall()}


def row_notes(cur, run_id, row_no):
    cur.execute("""SELECT comment_id, author_email, author_name, body, created_at, edited_at FROM val_row_comments
                   WHERE run_id = %s AND row_no = %s ORDER BY created_at, comment_id""", (run_id, row_no))
    comments = cur.fetchall()
    cur.execute("""SELECT history_id, change_text, changed_by, changed_at FROM val_row_history
                   WHERE run_id = %s AND row_no = %s ORDER BY changed_at DESC, history_id DESC""", (run_id, row_no))
    return comments, cur.fetchall()


def fetch_row_state(cur, run_id, row_no):
    cur.execute(f"SELECT row_no, status, cot_value, {ROW_EXTRA} FROM val_rows WHERE run_id = %s AND row_no = %s", (run_id, row_no))
    row = cur.fetchone()
    if not row:
        raise HTTPException(404, f"Row {row_no} not found in batch {run_id}.")
    return row


def edit_row(run_id, row_no, data: RowEditIn, actor):
    sent = data.model_fields_set & {"cot", "outcome"}
    if not sent:
        raise HTTPException(422, "Send a Class of Trade or an Outcome to change.")
    name = actor_name(actor)
    with db_cursor() as cur:
        run = fetch_run(cur, run_id)
        if run["status"] == "Running":
            raise HTTPException(409, "The checks are still running. Change records when they finish.")
        r = fetch_row_state(cur, run_id, row_no)
        rule_cot = r["cot_value"] or ""
        cot_over, cot_value = bool(r["cot_over"]), (r["cot_edit"] or "") if r["cot_over"] else rule_cot
        out_override = r["out_edit"]
        notes = []
        if "cot" in sent:
            new = (data.cot or "").strip()
            if new != cot_value:
                if new and new != rule_cot and new not in load_catalog(cur)["cot_classes"]:
                    raise HTTPException(422, f"{new} isn't a Class of Trade in Business setup.")
                notes.append(("COT override", f"Class of Trade: {cot_value or 'empty'} → {new or 'empty'}"))
                cot_value, cot_over = new, new != rule_cot
        if "outcome" in sent:
            new = (data.outcome or "").strip()
            allowed = (*OUTCOME_VALUES, "Incomplete") if r["rule_result"] == "Incomplete" else OUTCOME_VALUES
            if new not in allowed:
                raise HTTPException(422, f"Outcome must be one of: {', '.join(allowed)}.")
            implied = "Changed" if cot_over and r["rule_result"] == "Valid" else r["rule_result"]
            before = out_override or ("Changed" if bool(r["cot_over"]) and r["rule_result"] == "Valid" else r["rule_result"])
            if new != before:
                notes.append(("Outcome change", f"Outcome: {before} → {new}"))
            out_override = None if new == implied else new
        if not notes:
            return {"run_id": run_id, "row_no": row_no, "changed": False}
        cur.execute("""INSERT INTO val_row_edits (run_id, row_no, cot_overridden, cot_override, outcome_override, updated_by)
                       VALUES (%s, %s, %s, %s, %s, %s)
                       ON DUPLICATE KEY UPDATE cot_overridden = VALUES(cot_overridden), cot_override = VALUES(cot_override),
                                               outcome_override = VALUES(outcome_override), updated_by = VALUES(updated_by)""",
                    (run_id, row_no, int(cot_over), cot_value if cot_over else None, out_override, name))
        cur.execute("""DELETE FROM val_row_edits WHERE run_id = %s AND row_no = %s AND cot_overridden = 0
                       AND outcome_override IS NULL""", (run_id, row_no))
        for action, text in notes:
            cur.execute("INSERT INTO val_row_history (run_id, row_no, change_text, changed_by) VALUES (%s, %s, %s, %s)",
                        (run_id, row_no, text, name))
            audit(cur, run_id, actor, action, f"Row {row_no}: {text}")
    return {"run_id": run_id, "row_no": row_no, "changed": True}


def add_comment(run_id, row_no, data: CommentIn, actor):
    with db_cursor() as cur:
        fetch_run(cur, run_id)
        fetch_row_state(cur, run_id, row_no)
        cur.execute("INSERT INTO val_row_comments (run_id, row_no, author_email, author_name, body) VALUES (%s, %s, %s, %s, %s)",
                    (run_id, row_no, actor["email"], actor_name(actor)[:255], data.text))
        comment_id = cur.lastrowid
        audit(cur, run_id, actor, "Comment", f"Comment on row {row_no}")
    return {"comment_id": comment_id}


def own_comment(cur, run_id, row_no, comment_id, actor):
    cur.execute("SELECT author_email FROM val_row_comments WHERE comment_id = %s AND run_id = %s AND row_no = %s",
                (comment_id, run_id, row_no))
    c = cur.fetchone()
    if not c:
        raise HTTPException(404, "This comment was deleted.")
    if c["author_email"].lower() != actor["email"].lower():
        raise HTTPException(403, "You can change only your own comments.")


def edit_comment(run_id, row_no, comment_id, data: CommentIn, actor):
    with db_cursor() as cur:
        own_comment(cur, run_id, row_no, comment_id, actor)
        cur.execute("UPDATE val_row_comments SET body = %s, edited_at = NOW() WHERE comment_id = %s", (data.text, comment_id))
        audit(cur, run_id, actor, "Comment edited", f"Edited a comment on row {row_no}")
    return {"comment_id": comment_id}


def delete_comment(run_id, row_no, comment_id, actor):
    with db_cursor() as cur:
        own_comment(cur, run_id, row_no, comment_id, actor)
        cur.execute("DELETE FROM val_row_comments WHERE comment_id = %s", (comment_id,))
        audit(cur, run_id, actor, "Comment deleted", f"Deleted a comment on row {row_no}")
    return {"comment_id": comment_id}
