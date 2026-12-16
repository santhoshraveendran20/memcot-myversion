"""Ad hoc validation flow: the checks of step 3 grouped into stages, the review items of step 4 and their decisions.

The rules engine walks one decision tree per record, so the source checks (Model N, HIN, DEA, 340B) and the Class of
Trade all come from one pass. Each check's result is read back from that pass: the records it matched and the review
records whose deciding rule used its source. The relationship checks (loops, two parents, link dates) are worked out
from the file's Customer ID, Parent ID and link dates.

In "Step by step" batches the analyst runs the stages one at a time: the first stage starts the pass and each later
stage shows its results when it is run. "Validate all" batches run every check with one click.
"""

import io
from collections import defaultdict
from datetime import datetime

import openpyxl
from fastapi import HTTPException
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter
from pydantic import Field

from business_setup.utils import find_version, load_catalog, read_tree
from validation.utils import (REVIEW_SQL, Body, actor_name, audit, compact, db_cursor, deciding_step, ensure_tables, fetch_run, file_fields, flow_row,
                              jload, json_path, outcome_ref, run_outcomes, run_out, set_flow, short_name, start_run,
                              step_score, to_date)

STAGE_NAMES = ("Model N lookup", "Registry checks", "Class of Trade", "Relationship checks")
CHECK_NAMES = {"rodb": "Member check (Model N)", "hin": "HIN check", "dea": "DEA check", "b340": "340B check",
               "cot": "Class of Trade", "cyclic": "Cyclic links", "parent": "Single parent", "dates": "Link dates"}
ID_LABELS = {"rodb": "Customer ID", "hin": "HIN", "dea": "DEA", "b340": "340B ID"}
REL_CHECKS = ("cyclic", "parent", "dates")
# The relationship checks are not built yet: keep their stage out of the flow until they are.
REL_CHECKS_ON = False
# File values shown next to the source records in the review's Details.
INPUT_SHOWN = ("cid", "hin", "dea", "b340", "name", "street", "city", "state", "zip", "cot")
COMMENT_MIN = 10
ITEM_LIMIT = 20000
REL_LIMIT = 500


class ChecksIn(Body):
    keys: list[str] = Field(default_factory=list, max_length=20)


class DecisionIn(Body):
    id: str = Field(min_length=1, max_length=60)
    # The option to apply; None clears the decision (also used to undo).
    v: str | None = Field(default=None, max_length=160)
    comment: str | None = Field(default=None, max_length=300)


class DecisionsIn(Body):
    items: list[DecisionIn] = Field(min_length=1, max_length=ITEM_LIMIT)
    # How the audit log names a bulk change, e.g. "Accept the suggestion" or "Undo".
    note: str | None = Field(default=None, max_length=200)


# ---------- Stages ----------

def check_name(key, names):
    return CHECK_NAMES.get(key) or f"{names.get(key, key)} check"


def flow_trees(cur, run):
    if run["version_id"]:
        version_id = run["version_id"]
    else:
        try:
            version_id = find_version(cur, "active")["version_id"]
        except HTTPException:
            return {"match": None, "cot": None}
    return {t: read_tree(cur, version_id, t) for t in ("match", "cot")}


def flow_stages(cur, run, cat=None):
    """[(stage name, [check keys])] in run order. Sources come from the decision tree the batch uses (or will use)."""
    cat = cat or load_catalog(cur)
    trees = flow_trees(cur, run)
    used = {n["src"] for n in ((trees["match"] or {}).get("nodes") or {}).values() if n.get("type") == "rule" and n.get("src")}
    sources = [k for k in cat["sources"] if k in used]
    stages = [(STAGE_NAMES[0], [k for k in sources if k == "rodb"]), (STAGE_NAMES[1], [k for k in sources if k != "rodb"]),
              (STAGE_NAMES[2], ["cot"] if trees["cot"] else []), (STAGE_NAMES[3], list(REL_CHECKS) if REL_CHECKS_ON else [])]
    return [(name, keys) for name, keys in stages if keys]


def stage_of(stages, key):
    return next((i for i, (_, keys) in enumerate(stages) if key in keys), -1)


# ---------- Review items from the rules pass ----------

def num(v):
    if v is None:
        return None
    v = round(float(v), 1)
    return int(v) if v == int(v) else v


def step_candidates(step, matched_rec):
    """The source records a rule compared the file against, best score first, with the values it compared."""
    best = {}
    for t in (step or {}).get("tried") or []:
        rid = t.get("record")
        if not rid:
            continue
        vals, scores = {}, []
        for c in t.get("conds") or []:
            for side, val in (("l", c.get("a")), ("r", c.get("b"))):
                s = c.get(side) or {}
                if s.get("s") == "rec" and s.get("f") and val not in (None, ""):
                    vals[s["f"]] = val
            if c.get("score") is not None:
                scores.append(c["score"])
        score = num(min(scores)) if scores else None
        cand = best.setdefault(str(rid), {"id": str(rid), "fields": {}, "score": None})
        cand["fields"].update(vals)
        if score is not None and (cand["score"] is None or score > cand["score"]):
            cand["score"] = score
    if matched_rec and matched_rec.get("id") and str(matched_rec["id"]) not in best:
        best[str(matched_rec["id"])] = {"id": str(matched_rec["id"]), "fields": {k: v for k, v in matched_rec.items() if k != "id"},
                                        "score": num(step_score(step)) if step else None}
    for c in best.values():
        c["fields"].pop("id", None)
    return sorted(best.values(), key=lambda c: -(c["score"] if c["score"] is not None else -1))


def pct(score):
    return f" ({score}%)" if score is not None else ""


def match_item(r, inp, matched, trace, outs, names, file_fields, keys):
    steps = (trace or {}).get("match") or []
    step = deciding_step(steps)
    src = step.get("src") if step else None
    if src not in keys:
        src = next((s.get("src") for s in steps if s.get("src") in keys), None) or next((k for k in keys if k not in REL_CHECKS and k != "cot"), None)
    if not src:
        return None
    if step and step.get("src") != src:
        step = next((s for s in reversed(steps) if s.get("src") == src and s.get("type") == "rule"), None)
    cands = step_candidates(step, matched.get(src))
    file_val = str(inp.get(file_fields.get(src) or "") or "").strip()
    o = outcome_ref(outs["match"], r["match_outcome"])
    oname = o["name"] if o else "No outcome"
    source = names.get(src, src)
    if step and step.get("multi"):
        why = f"{step.get('hits') or len(cands)} {source} records match closely"
    elif cands:
        why = f"{oname}: {step.get('branch_name') or 'no rule matched'}" if step else oname
    else:
        why = f"{oname}: not found in {source}"
    options = []
    if cands:
        top = cands[0]
        options.append({"v": "top", "label": f"Accept top match: {top['id']}{pct(top['score'])}", "comment": False})
        if len(cands) > 1:
            options.append({"v": "other", "label": f"Use other match: {cands[1]['id']}{pct(cands[1]['score'])}", "comment": True})
    if src == "rodb":
        options.append({"v": "new", "label": "Add as a new member", "comment": bool(cands)})
    else:
        options.append({"v": "keep", "label": f"Keep file value: {file_val or 'empty'}", "comment": bool(cands)})
    options.append({"v": "exclude", "label": "Leave this record out of the output", "comment": True})
    scores = [c["score"] for c in cands if c["score"] is not None]
    lead = num(scores[0] - scores[1]) if len(scores) > 1 else None
    return {"kind": "match", "check": src, "why": why, "file": file_val or "No value",
            "suggest": f"{cands[0]['id']}{' · ' + str(cands[0]['score']) + '%' if cands[0]['score'] is not None else ''}" if cands
            else ("New member" if src == "rodb" else "No match found"),
            "score": scores[0] if scores else None, "lead": lead, "agree": None, "options": options,
            "candidates": cands[:5], "id_label": ID_LABELS.get(src, source), "source": source}


def cot_item(r, inp, trace, outs, cat):
    cot = (trace or {}).get("cot") or {}
    vals = cot.get("values") or {}
    labels = {k: v["label"] for k, v in cat["cot_values"].items()}
    src_keys = [k for k in (cot.get("sources") or {})] or [k for k, v in cat["cot_values"].items() if v["is_source"]]
    sources = [{"key": k, "label": labels.get(k, k), "value": (vals.get(k) or "").strip()} for k in src_keys]
    file_val = next((s["value"] for s in sources if s["key"] == "file"), "") or str(inp.get("cot") or "").strip()
    suggest = (r["cot_value"] or "").strip()
    have = [s["value"] for s in sources if s["value"]]
    agree = {"n": sum(compact(v) == compact(suggest) for v in have) if suggest else 0, "of": len(have)}
    o = outcome_ref(outs["cot"], r["cot_outcome"])
    if not have:
        why = "No Class of Trade from any source"
    elif vals.get("tie") == "Yes":
        why = "Sources tie on Class of Trade"
    elif agree["n"] < agree["of"]:
        why = "Sources disagree on Class of Trade"
    else:
        why = f"Class of Trade: {o['name'] if o else 'needs a decision'}"
    options = []
    if suggest:
        options.append({"v": "suggest", "label": f"Accept suggested: {suggest}", "comment": False})
    if file_val and compact(file_val) != compact(suggest):
        options.append({"v": "file", "label": f"Keep file value: {file_val}", "comment": True})
    for c in cat["cot_classes"]:
        if compact(c) not in (compact(suggest), compact(file_val)):
            options.append({"v": f"set:{c}", "label": f"Set: {c}", "comment": True})
    return {"kind": "cot", "check": "cot", "why": why, "file": file_val or "No value", "suggest": suggest or "No suggestion",
            "score": None, "lead": None, "agree": agree, "options": options, "sources": sources,
            "cot_file": file_val, "cot_suggest": suggest}


# ---------- Relationship checks from the file ----------

def fmt_date(d):
    return f"{d.strftime('%b')} {d.day}, {d.year}" if d else ""


def file_links(cur, run_id):
    cur.execute("SELECT row_no, input_data FROM val_rows WHERE run_id = %s AND status <> 'Skipped' ORDER BY row_no", (run_id,))
    links, names = [], {}
    for r in cur.fetchall():
        d = jload(r["input_data"]) or {}
        cid, pid = str(d.get("cid") or "").strip(), str(d.get("pid") or "").strip()
        name = str(d.get("name") or "").strip() or f"Row {r['row_no']}"
        if cid:
            names.setdefault(compact(cid), name)
        if cid and pid:
            links.append({"row": r["row_no"], "child": cid, "parent": pid, "child_name": name,
                          "parent_name": str(d.get("parent_name") or "").strip(),
                          "start": to_date(d.get("start")), "end": to_date(d.get("end")),
                          "start_text": str(d.get("start") or ""), "end_text": str(d.get("end") or "")})
    for link in links:
        link["parent_name"] = names.get(compact(link["parent"])) or link["parent_name"] or link["parent"]
    return links


def link_out(link):
    return {"row": link["row"], "parent": link["parent_name"], "parent_id": link["parent"], "child": link["child_name"],
            "child_id": link["child"], "from": link["start"].isoformat() if link["start"] else link["start_text"],
            "to": link["end"].isoformat() if link["end"] else link["end_text"]}


def keep_options(links):
    return [{"v": f"link:{l['row']}", "label": f"Keep parent: {l['parent_name']} (row {l['row']})", "comment": False} for l in links]


def find_loops(links):
    graph = defaultdict(list)
    for link in links:
        graph[compact(link["child"])].append(link)
    loops, seen, state = [], set(), {}

    def visit(node, path):
        state[node] = 1
        for link in graph.get(node, []):
            nxt = compact(link["parent"])
            if state.get(nxt) == 1:
                start = next((i for i, l in enumerate(path) if compact(l["child"]) == nxt), None)
                cycle = (path[start:] if start is not None else []) + [link]
                key = frozenset(l["row"] for l in cycle)
                if key not in seen and len(loops) < REL_LIMIT:
                    seen.add(key)
                    loops.append(cycle)
            elif not state.get(nxt):
                visit(nxt, path + [link])
        state[node] = 2

    for node in list(graph):
        if not state.get(node):
            visit(node, [])
    return loops


def overlap(a, b):
    lo = max([d for d in (a["start"], b["start"]) if d], default=None)
    hi = min([d for d in (a["end"], b["end"]) if d], default=None)
    return (lo is None or hi is None or lo <= hi), lo, hi


def relationship_items(links):
    items = {"cyclic": [], "parent": [], "dates": []}
    for cycle in find_loops(links):
        names = list(dict.fromkeys(l["child_name"] for l in cycle))
        title = f"Loop between {names[0]} and {names[1]}" if len(names) == 2 else f"Loop through {len(names)} members"
        why = "Each is listed as the other's parent." if len(names) == 2 else "These members end up as their own parent."
        items["cyclic"].append({"id": f"cyclic:{min(l['row'] for l in cycle)}", "row_no": min(l["row"] for l in cycle),
                                "rows": sorted(l["row"] for l in cycle), "record": title, "kind": "link", "check": "cyclic",
                                "why": why, "file": f"{len(cycle)} parent links", "suggest": f"Keep {cycle[0]['parent_name']}",
                                "options": keep_options(cycle), "links": [link_out(l) for l in cycle]})
    by_child = defaultdict(list)
    for link in links:
        by_child[compact(link["child"])].append(link)
    for group in by_child.values():
        parents = {compact(l["parent"]) for l in group}
        if len(parents) < 2:
            continue
        clash = None
        for i, a in enumerate(group):
            for b in group[i + 1:]:
                ok, lo, hi = overlap(a, b)
                if ok and compact(a["parent"]) != compact(b["parent"]):
                    clash = (lo, hi)
                    break
            if clash:
                break
        if not clash or len(items["parent"]) >= REL_LIMIT:
            continue
        lo, hi = clash
        when = f"between {fmt_date(lo)} and {fmt_date(hi)}" if lo and hi else "at the same time"
        first = group[0]
        items["parent"].append({"id": f"parent:{first['row']}", "row_no": first["row"], "rows": [l["row"] for l in group],
                                "record": f"{first['child_name']} has {len(parents)} parents", "kind": "link", "check": "parent",
                                "why": f"The parent links are active {when}.", "file": f"{len(group)} parent links",
                                "suggest": f"Keep {first['parent_name']}", "options": keep_options(group),
                                "links": [link_out(l) for l in group]})
    for link in links:
        if link["start"] and link["end"] and link["end"] < link["start"] and len(items["dates"]) < REL_LIMIT:
            items["dates"].append({"id": f"dates:{link['row']}", "row_no": link["row"], "rows": [link["row"]],
                                   "record": f"{link['child_name']} link ends before it starts", "kind": "choice", "check": "dates",
                                   "why": f"Start {fmt_date(link['start'])} is after end {fmt_date(link['end'])}. The dates look swapped.",
                                   "file": f"{fmt_date(link['start'])} → {fmt_date(link['end'])}", "suggest": "Swap the dates",
                                   "options": [{"v": "swap", "label": "Swap the dates", "comment": False},
                                               {"v": "drop", "label": "Remove this link", "comment": True}],
                                   "links": [link_out(link)]})
    return items


# ---------- Building the step ----------

def check_status(run, key, ran, open_n):
    status, asked = run["status"], run["run_mode"] != "Step by step" or key in ran
    if status in ("Uploaded", "Mapped") or not asked:
        return "Not started"
    if status == "Running":
        return "Not started" if key in REL_CHECKS else "Running"
    if status == "Failed":
        return "Not started" if key in REL_CHECKS else "Failed"
    return "Needs review" if open_n else "Done"


def plural(n, word, many=None):
    return f"{n:,} {word if n == 1 else (many or word + 's')}"


def check_result(key, c, total, open_n, decided, links_n, names):
    tail = (f" · {open_n:,} need{'s' if open_n == 1 else ''} your decision" if open_n else "") + (f" · {decided:,} decided" if decided else "")
    if key == "rodb":
        new = c["done"] - c["m_rodb"] - total
        return f"{c['done']:,} looked up · {c['m_rodb']:,} found in Model N" + (f" · {plural(new, 'new customer')}" if new > 0 else "") + tail
    if key == "cot":
        return f"{max(c['done'] - total, 0):,} assigned{tail}" if c["done"] else "No records checked"
    if key == "cyclic":
        return (f"{plural(total, 'loop')} found in {plural(links_n, 'link')}" if total else f"No loops in {plural(links_n, 'link')}") + tail \
            if links_n else "No parent links in this file"
    if key == "parent":
        return (f"{plural(total, 'member has', 'members have')} two parents at the same time" + tail) if total \
            else ("Every member has one parent at a time" if links_n else "No parent links in this file")
    if key == "dates":
        return (f"{plural(total, 'link ends', 'links end')} before {'it starts' if total == 1 else 'they start'}" + tail) if total \
            else ("All link dates are valid" if links_n else "No parent links in this file")
    no_value = c.get(f"nv_{key}", 0)
    label = ID_LABELS.get(key, names.get(key, key))
    return f"{c.get(f'm_{key}', 0):,} matched{tail}" + (f" · {no_value:,} {'has' if no_value == 1 else 'have'} no {label}" if no_value else "")


def engine_counts(cur, run_id, cat, keys):
    parts, params = ["COALESCE(SUM(status = 'Done'), 0) AS done",
                     "COALESCE(SUM(status = 'Done' AND cot_value IS NOT NULL AND cot_value <> ''), 0) AS cot"], []
    for k in keys:
        if k in REL_CHECKS or k == "cot":
            continue
        parts.append(f"COALESCE(SUM(status = 'Done' AND COALESCE(JSON_CONTAINS_PATH(matched, 'one', %s), 0) = 1), 0) AS m_{k}")
        params.append(json_path(k))
        field = cat["sources"].get(k, {}).get("file_field")
        if field:
            parts.append(f"COALESCE(SUM(status = 'Done' AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(input_data, %s)), '') = ''), 0) AS nv_{k}")
            params.append(json_path(field))
    cur.execute(f"SELECT {', '.join(parts)} FROM val_rows WHERE run_id = %s", [*params, run_id])
    return {k: int(v or 0) for k, v in cur.fetchone().items()}


def build(cur, run, want_items=False):
    """Stages with each check's status and result, and the review items of the checks that have run."""
    cat = load_catalog(cur)
    names = {k: short_name(s["name"]) for k, s in cat["sources"].items()}
    flow = flow_row(cur, run["run_id"])
    stages = flow_stages(cur, run, cat)
    keys = [k for _, ks in stages for k in ks]
    ran = set(flow["checks_run"])
    done = run["status"] == "Done"
    items, links = [], []
    if done:
        items = engine_items(cur, run, cat, names, keys)
        if REL_CHECKS_ON:
            links = file_links(cur, run["run_id"])
            rel = relationship_items(links)
            items += [it for k in REL_CHECKS for it in rel[k]]
    shown = [it for it in items if check_status(run, it["check"], ran, 1) in ("Done", "Needs review")]
    decisions = load_decisions(cur, run["run_id"])
    for it in shown:
        attach_decision(it, decisions.get(it["id"]), names)
    counts = engine_counts(cur, run["run_id"], cat, keys) if done else {"done": 0, "cot": 0}
    by_check = defaultdict(lambda: {"total": 0, "open": 0})
    for it in shown:
        by_check[it["check"]]["total"] += 1
        by_check[it["check"]]["open"] += it["decision"] is None
    out_stages = []
    for name, ks in stages:
        checks = []
        for k in ks:
            t, o = by_check[k]["total"], by_check[k]["open"]
            st = check_status(run, k, ran, o)
            result = check_result(k, counts, t, o, t - o, len(links), names) if st in ("Done", "Needs review") else ""
            checks.append({"key": k, "name": check_name(k, names), "status": st, "result": result,
                           "external": names.get(k) if k in cat["sources"] else None})
        out_stages.append({"name": name, "checks": checks, "parallel": len(ks) > 1,
                           "done": all(c["status"] in ("Done", "Needs review") for c in checks)})
    open_n = sum(it["decision"] is None for it in shown)
    out = {"run": run_out(run), "mode": run["run_mode"], "map_skipped": flow["map_skipped"],
           "staged": bool(flow["staged_at"]), "staged_at": flow["staged_at"], "staged_by": flow["staged_by"],
           "stages": out_stages,
           "all_done": bool(out_stages) and all(s["done"] for s in out_stages),
           "review": {"total": len(shown), "open": open_n, "decided": len(shown) - open_n,
                      "records": len({it["row_no"] for it in shown if it["kind"] in ("match", "cot")}),
                      "checked": counts["done"]}}
    if want_items:
        out["items"] = shown
        out["checks"] = [{"key": k, "name": check_name(k, names)} for k in keys if by_check[k]["total"]]
        out["cot_classes"] = cat["cot_classes"]
    return out


def engine_items(cur, run, cat, names, keys):
    outs = run_outcomes(cur, run)
    file_fields = {k: s.get("file_field") for k, s in cat["sources"].items()}
    cur.execute(f"""SELECT row_no, input_data, matched, match_outcome, match_kind, cot_outcome, cot_kind, cot_value, trace
                    FROM val_rows WHERE run_id = %s AND {REVIEW_SQL} ORDER BY row_no LIMIT %s""", (run["run_id"], ITEM_LIMIT))
    items = []
    for r in cur.fetchall():
        inp, matched, trace = jload(r["input_data"]) or {}, jload(r["matched"]) or {}, jload(r["trace"]) or {}
        record = str(inp.get("name") or "").strip() or f"Row {r['row_no']}"
        shown = {k: str(inp.get(k) or "").strip() for k in INPUT_SHOWN}
        if r["match_kind"] != "auto":
            it = match_item(r, inp, matched, trace, outs, names, file_fields, keys)
            if it:
                items.append({"id": f"{it['check']}:{r['row_no']}", "row_no": r["row_no"], "rows": [r["row_no"]], "record": record,
                              "input": shown, **it})
        if r["cot_kind"] not in (None, "auto") and "cot" in keys:
            it = cot_item(r, inp, trace, outs, cat)
            items.append({"id": f"cot:{r['row_no']}", "row_no": r["row_no"], "rows": [r["row_no"]], "record": record, "input": shown, **it})
    return items


def load_decisions(cur, run_id):
    cur.execute("SELECT * FROM val_decisions WHERE run_id = %s", (run_id,))
    return {d["item_key"]: d for d in cur.fetchall()}


def attach_decision(it, d, names):
    it["check_name"] = check_name(it["check"], names)
    valid = d and any(o["v"] == d["decision"] for o in it["options"])
    it["decision"] = {"v": d["decision"], "label": d["label"], "comment": d["comment"] or "", "by": d["decided_name"],
                      "at": d["decided_at"]} if valid else None
    it["comment"] = (d["comment"] or "") if d else ""
    it["status"] = "Decided" if valid else "Open"


def get_flow(run_id):
    with db_cursor() as cur:
        return build(cur, fetch_run(cur, run_id))


STEP_NAMES = ("Upload", "Map columns", "Run checks", "Review", "Stage & export")

# Batches that are still open for their owner. Done and Failed batches count only once they went through
# this flow (they have a flow row); older batches finished before staging existed.
UNFINISHED_SQL = """FROM val_runs r LEFT JOIN val_run_flow f ON f.run_id = r.run_id
    WHERE r.created_by = %s
      AND (r.status IN ('Uploaded', 'Mapped', 'Running')
           OR (r.status IN ('Failed', 'Done') AND f.run_id IS NOT NULL AND f.staged_at IS NULL))"""


def resume_step(cur, run):
    """The step a batch stopped at, counted from 0 as the stepper shows it."""
    if run["status"] == "Uploaded":
        return 1
    if run["status"] != "Done":
        return 2
    f = build(cur, run)
    if not f["all_done"]:
        return 2
    return 3 if f["review"]["open"] else 4


def unfinished(actor):
    """The person's latest unfinished batch, the step to resume at and how many others are open."""
    ensure_tables()
    with db_cursor() as cur:
        cur.execute(f"SELECT COUNT(*) AS n {UNFINISHED_SQL}", (actor["email"],))
        count = cur.fetchone()["n"]
        if not count:
            return {"count": 0, "run": None}
        cur.execute(f"SELECT r.* {UNFINISHED_SQL} ORDER BY r.run_id DESC LIMIT 1", (actor["email"],))
        run = cur.fetchone()
        step = resume_step(cur, run)
        cur.execute("SELECT MAX(at) AS at FROM val_audit WHERE run_id = %s", (run["run_id"],))
        last = cur.fetchone()["at"] or run["created_at"]
    return {"count": count, "run": run_out(run), "step": step, "step_name": STEP_NAMES[step], "last_at": last}


def get_review(run_id):
    with db_cursor() as cur:
        run = fetch_run(cur, run_id)
        if run["status"] != "Done":
            raise HTTPException(409, "The checks haven't finished yet.")
        return build(cur, run, want_items=True)


# ---------- Running checks ----------

def run_checks(run_id, data: ChecksIn, actor):
    """Returns True when the rules pass has to start (or continue) in the background."""
    with db_cursor() as cur:
        run = fetch_run(cur, run_id)
        flow = flow_row(cur, run_id)
        if flow["staged_at"]:
            raise HTTPException(409, "This batch is staged, so its checks can't run again.")
        if run["status"] == "Uploaded":
            raise HTTPException(409, "Confirm the column mapping first.")
        if run["status"] == "Running":
            raise HTTPException(409, "The checks are already running.")
        stages = flow_stages(cur, run)
        keys = [k for _, ks in stages for k in ks]
        if not keys:
            raise HTTPException(409, "The published rules have no checks to run.")
        step = run["run_mode"] == "Step by step"
        ran = set(flow["checks_run"])
        asked = keys
        if step:
            asked = list(dict.fromkeys(data.keys))
            if not asked or any(k not in keys for k in asked):
                raise HTTPException(422, "Choose checks that belong to this batch.")
            # Before the rules pass has finished only the first stage can run; after it, the next stage that isn't done.
            limit = 0 if run["status"] != "Done" else \
                next((i for i, (_, ks) in enumerate(stages) if not set(ks) <= ran), len(stages) - 1)
            if run["status"] != "Failed" and any(stage_of(stages, k) > limit for k in asked):
                raise HTTPException(409, f"Run the {stages[limit][0]} stage first. Checks run in stage order.")
        set_flow(cur, run_id, checks_run=sorted(ran | set(asked)))
        if run["status"] == "Done":
            names = {k: short_name(s["name"]) for k, s in load_catalog(cur)["sources"].items()}
            built = build(cur, fetch_run(cur, run_id))
            for s in built["stages"]:
                for c in s["checks"]:
                    if c["key"] in asked and c["key"] not in ran:
                        audit(cur, run_id, actor, check_name(c["key"], names), f"{c['name']} finished: {c['result']}",
                              "Partial" if c["status"] == "Needs review" else "Success")
            return False
        if run["status"] == "Failed":
            cur.execute("""UPDATE val_runs SET status = 'Running', error = NULL, finished_at = NULL WHERE run_id = %s
                           AND status = 'Failed'""", (run_id,))
            audit(cur, run_id, actor, "Checks resumed", "Retried the checks; records already checked are kept")
            return True
    start_run(run_id, actor)
    return True


def rerun_check(run_id, key, actor):
    """Run one check again. Source and Class of Trade checks run the rules pass again in place; decisions are kept."""
    with db_cursor() as cur:
        run = fetch_run(cur, run_id)
        flow = flow_row(cur, run_id)
        if flow["staged_at"]:
            raise HTTPException(409, "This batch is staged, so its checks can't run again.")
        if run["status"] != "Done":
            raise HTTPException(409, "Only finished checks can run again.")
        stages = flow_stages(cur, run)
        ix = stage_of(stages, key)
        if ix < 0:
            raise HTTPException(404, "This check isn't part of the batch.")
        names = {k: short_name(s["name"]) for k, s in load_catalog(cur)["sources"].items()}
        if run["run_mode"] == "Step by step":
            set_flow(cur, run_id, checks_run=sorted(k for k in flow["checks_run"] if 0 <= stage_of(stages, k) <= ix))
        audit(cur, run_id, actor, "Check run again", f"Ran the {check_name(key, names)} again")
        if key in REL_CHECKS:
            return False
        cur.execute("""UPDATE val_rows SET status = 'Pending', match_outcome = NULL, match_kind = NULL, cot_outcome = NULL,
                              cot_kind = NULL, cot_value = NULL, record_data = NULL, matched = NULL, trace = NULL, error = NULL
                       WHERE run_id = %s AND status IN ('Done', 'Error')""", (run_id,))
        cur.execute("""UPDATE val_runs SET status = 'Running', processed_rows = 0, error_rows = 0, error = NULL, finished_at = NULL,
                              started_by = %s, started_at = NOW() WHERE run_id = %s""", (actor["email"], run_id))
    return True


# ---------- Decisions ----------

def item_effects(it, v):
    """(changed a value?, Class of Trade chosen or None, excluded?) for one decision."""
    if v == "exclude":
        return False, None, True
    if it["kind"] == "match":
        if v in ("top", "other"):
            cand = it["candidates"][0 if v == "top" else 1]
            return compact(cand["id"]) != compact(it["file"]), None, False
        return False, None, False
    if it["kind"] == "cot":
        value = it["cot_suggest"] if v == "suggest" else it["cot_file"] if v == "file" else v[4:]
        return compact(value) != compact(it["cot_file"]), value, False
    return False, None, False


def apply_row(cur, run_id, row_no, items, decisions, name):
    """Write a record's decisions into its Class of Trade and Outcome, as Validation history shows them."""
    row_items = [it for it in items if it["row_no"] == row_no and it["kind"] in ("match", "cot")]
    if not row_items:
        return
    cur.execute("SELECT cot_value FROM val_rows WHERE run_id = %s AND row_no = %s", (run_id, row_no))
    rule_cot = (cur.fetchone() or {}).get("cot_value") or ""
    cur.execute("SELECT cot_overridden, cot_override, outcome_override FROM val_row_edits WHERE run_id = %s AND row_no = %s",
                (run_id, row_no))
    edit = cur.fetchone() or {"cot_overridden": 0, "cot_override": None, "outcome_override": None}
    cot_over, cot_value, outcome = bool(edit["cot_overridden"]), edit["cot_override"], None
    changed = excluded = False
    all_decided = True
    for it in row_items:
        d = decisions.get(it["id"])
        if not d:
            all_decided = False
            if it["kind"] == "cot":
                cot_over, cot_value = False, None
            continue
        ch, cot, ex = item_effects(it, d)
        changed, excluded = changed or ch, excluded or ex
        if it["kind"] == "cot" and cot is not None:
            cot_over = compact(cot) != compact(rule_cot)
            cot_value = cot if cot_over else None
    if all_decided:
        outcome = "Excluded" if excluded else "Changed" if changed or cot_over else "Valid"
    cur.execute("""INSERT INTO val_row_edits (run_id, row_no, cot_overridden, cot_override, outcome_override, updated_by)
                   VALUES (%s, %s, %s, %s, %s, %s)
                   ON DUPLICATE KEY UPDATE cot_overridden = VALUES(cot_overridden), cot_override = VALUES(cot_override),
                                           outcome_override = VALUES(outcome_override), updated_by = VALUES(updated_by)""",
                (run_id, row_no, int(cot_over), cot_value, outcome, name))
    cur.execute("""DELETE FROM val_row_edits WHERE run_id = %s AND row_no = %s AND cot_overridden = 0 AND outcome_override IS NULL""",
                (run_id, row_no))


def decide(run_id, data: DecisionsIn, actor):
    name = actor_name(actor)[:255]
    with db_cursor() as cur:
        run = fetch_run(cur, run_id)
        if run["status"] != "Done":
            raise HTTPException(409, "The checks haven't finished yet.")
        flow = flow_row(cur, run_id)
        if flow["staged_at"]:
            raise HTTPException(409, "This batch is staged. Its decisions can't change.")
        built = build(cur, run, want_items=True)
        items = {it["id"]: it for it in built["items"]}
        errors, changes = [], []
        for d in data.items:
            it = items.get(d.id)
            if not it:
                errors.append(f"{d.id} isn't an open item in this batch any more.")
                continue
            comment = (d.comment or "").strip()
            if d.v is None:
                changes.append((it, None, None, comment))
                continue
            opt = next((o for o in it["options"] if o["v"] == d.v), None)
            if not opt:
                errors.append(f"{it['record']}: that decision doesn't apply to this item.")
            elif opt["comment"] and len(comment) < COMMENT_MIN:
                errors.append(f"{it['record']}: this decision needs a comment of at least {COMMENT_MIN} characters.")
            else:
                changes.append((it, d.v, opt["label"], comment))
        if errors:
            raise HTTPException(422, {"message": errors[0] if len(errors) == 1 else f"{len(errors)} items can't take this decision.",
                                      "errors": errors[:20]})
        rows = set()
        for it, v, label, comment in changes:
            if v is None:
                if comment and it["decision"] is None:
                    # A comment on an open item is kept with the item until it is decided.
                    continue
                cur.execute("DELETE FROM val_decisions WHERE run_id = %s AND item_key = %s", (run_id, it["id"]))
            else:
                cur.execute("""INSERT INTO val_decisions (run_id, item_key, row_no, check_key, decision, label, comment, decided_by, decided_name)
                               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                               ON DUPLICATE KEY UPDATE decision = VALUES(decision), label = VALUES(label), comment = VALUES(comment),
                                 decided_by = VALUES(decided_by), decided_name = VALUES(decided_name), decided_at = NOW()""",
                            (run_id, it["id"], it["row_no"], it["check"], v, label[:300], comment or None, actor["email"], name))
            if it["kind"] in ("match", "cot"):
                rows.add(it["row_no"])
                text = f"Review · {it['check_name']}: " + (f"{label}" + (f" — {comment}" if comment else "") if v else "decision cleared")
                cur.execute("INSERT INTO val_row_history (run_id, row_no, change_text, changed_by) VALUES (%s, %s, %s, %s)",
                            (run_id, it["row_no"], text[:500], name))
        stored = {k: d["decision"] for k, d in load_decisions(cur, run_id).items()}
        for row_no in rows:
            apply_row(cur, run_id, row_no, built["items"], stored, name)
        if len(changes) == 1:
            it, v, label, comment = changes[0]
            audit(cur, run_id, actor, "Review decision" if v else "Review decision cleared",
                  f"{it['record']} · {it['check_name']}: {label if v else 'cleared'}" + (f" — {comment}" if v and comment else ""))
        elif changes:
            labels = {label for _, v, label, _ in changes if v}
            what = data.note or (next(iter(labels)) if len(labels) == 1 else "Decisions")
            audit(cur, run_id, actor, "Bulk decision", f"{what} on {len(changes):,} items" + (f". Comment: {changes[0][3]}" if changes[0][3] else ""))
        return build(cur, fetch_run(cur, run_id), want_items=True)


def stage(run_id, actor):
    with db_cursor() as cur:
        run = fetch_run(cur, run_id)
        built = build(cur, run)
        if run["status"] != "Done" or not built["all_done"]:
            raise HTTPException(409, "Run every check before staging.")
        if built["review"]["open"]:
            raise HTTPException(409, f"Decide the {built['review']['open']:,} open items before staging.")
        if built["staged"]:
            return built
        set_flow(cur, run_id, staged_by=actor["email"], staged_at=datetime.now())
        audit(cur, run_id, actor, "Stage", f"Staged {run['ready_rows']:,} records for batch {run_id}")
        return build(cur, fetch_run(cur, run_id))


# ---------- Roster template (step 1) ----------

def xlsx_bytes(headers, rows, bold=()):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Roster"
    ws.append(headers)
    for i, h in enumerate(headers, start=1):
        if h in bold:
            ws.cell(row=1, column=i).font = Font(bold=True)
        ws.column_dimensions[get_column_letter(i)].width = max(12, min(40, len(str(h)) + 4))
    for r in rows:
        ws.append([r.get(h, "") for h in headers])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def roster_template():
    with db_cursor() as cur:
        fields = file_fields(cur)
    labels = [f["label"] for f in fields.values()]
    required = {f["label"] for f in fields.values() if f["requirement"] in ("required", "id")}
    return "MemCOT_Roster_Template.xlsx", xlsx_bytes(labels, [], bold=required)


def save_run_gpo_mapping(run_id, data, actor):
    """Save this batch's column mapping as its GPO's mapping, so the next file from the GPO is mapped for you."""
    from business_setup.utils import GpoMappingIn, save_gpo_mapping
    from validation.utils import mapping_errors
    mapping = {k: v for k, v in data.mapping.items() if v}
    with db_cursor() as cur:
        run = fetch_run(cur, run_id)
        if not run["gpo"]:
            raise HTTPException(422, "This batch has no GPO, so the mapping can't be saved for one.")
        errors = mapping_errors(mapping, jload(run["file_columns"]) or [], file_fields(cur))
        if errors:
            raise HTTPException(422, {"message": "Fix the mapping problems before saving it.", "errors": errors})
    save_gpo_mapping(GpoMappingIn(gpo=run["gpo"], mapping=mapping), actor)
    with db_cursor() as cur:
        audit(cur, run_id, actor, "Mapping saved", f"Saved the {run['gpo']} column mapping ({len(mapping)} columns)")
    return {"gpo": run["gpo"], "columns": len(mapping)}
