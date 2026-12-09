import json
import re
from collections import defaultdict
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field

from admin_management.utils import db_cursor, require

admin_viewer = require("Admin", "View")
admin_manager = require("Admin", "Manage")

TreeType = Literal["match", "cot"]
KEY_RE = re.compile(r"^[A-Za-z][A-Za-z0-9_]{0,29}$")
SIDE_KINDS = ("file", "rec", "value", "cot")


# ---------- Request bodies (same shape as the V7 tree) ----------

class Body(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="ignore", populate_by_name=True)


class Side(Body):
    s: str = Field(max_length=30)
    f: str = Field(default="", max_length=30)
    v: str = Field(default="", max_length=200)


class Cond(Body):
    id: str | None = None
    l: Side
    op: str = Field(max_length=20)
    pct: float | None = Field(default=None, ge=0, le=100)
    r: Side | None = None


class Target(Body):
    t: Literal["node", "jump", "out", "empty"]
    id: str | None = Field(default=None, max_length=30)


class Branch(Body):
    id: str = Field(max_length=20)
    name: str = Field(default="", max_length=50)
    logic: Literal["all", "any"] = "all"
    conds: list[Cond] = []
    to: Target


class Exit(Body):
    id: str = Field(max_length=20)
    name: str = Field(default="", max_length=50)
    to: Target


class Act(Body):
    id: str | None = None
    f: str = Field(default="", max_length=30)
    source: Side = Field(alias="from")


class Node(Body):
    id: str = Field(max_length=20)
    type: Literal["rule", "action"]
    name: str = Field(default="", max_length=60)
    src: str = Field(default="", max_length=20)
    multi: str = Field(default="first", max_length=40)
    branches: list[Branch] = []
    other: Exit | None = None
    acts: list[Act] = []
    note: str = Field(default="", max_length=300)
    then: Exit | None = None


class Outcome(Body):
    id: str = Field(max_length=30)
    name: str = Field(min_length=1, max_length=40)
    color: Literal["ok", "warn", "err", "info", "neutral"]
    kind: Literal["auto", "person", "notfound"]
    desc: str = Field(default="", max_length=200)


class TreeIn(Body):
    name: str | None = Field(default=None, max_length=100)
    root: str | None = Field(default=None, max_length=20)
    outcomes: list[Outcome] = Field(min_length=1)
    nodes: dict[str, Node] = {}


class CotMap(Body):
    src: str = Field(max_length=20)
    source_value: str = Field(alias="from", min_length=1, max_length=100)
    to: str = Field(min_length=1, max_length=100)


class CotSettingsIn(Body):
    reason: bool = True
    approval: bool = True
    map: list[CotMap] = []


class NoteBody(Body):
    note: str | None = Field(default=None, max_length=200)


Cleanup = Literal["trim", "upper", "zip5", "date", "none"]


class FieldIn(Body):
    label: str = Field(min_length=1, max_length=60)
    requirement: Literal["optional", "required"] = "optional"
    cleanup: Cleanup = "trim"
    headers: list[str] = Field(default_factory=list, max_length=20)


class FieldUpdate(Body):
    label: str | None = Field(default=None, min_length=1, max_length=60)
    requirement: Literal["optional", "required", "id"] | None = None
    cleanup: Cleanup | None = None
    headers: list[str] | None = Field(default=None, max_length=20)


class GpoMappingIn(Body):
    gpo: str = Field(min_length=1, max_length=60)
    # { MemCOT field key: column name in this GPO's file }. An empty mapping clears the saved one.
    mapping: dict[str, str] = Field(default_factory=dict)


# ---------- Catalog (sources, fields, operators and Class of Trade values come from the DB) ----------

def load_catalog(cur):
    cur.execute("SELECT * FROM bs_sources ORDER BY sort_order, source_key")
    sources = {r["source_key"]: {**r, "is_active": bool(r["is_active"]), "fields": {}} for r in cur.fetchall()}
    cur.execute("SELECT * FROM bs_source_fields ORDER BY source_key, sort_order")
    for r in cur.fetchall():
        if r["source_key"] in sources:
            sources[r["source_key"]]["fields"][r["field_key"]] = r["label"]
    cur.execute("SELECT * FROM bs_file_fields WHERE is_active = 1 ORDER BY sort_order")
    file_fields = {r["field_key"]: r["label"] for r in cur.fetchall()}
    cur.execute("SELECT * FROM bs_operators ORDER BY sort_order")
    operators = {r["op_key"]: {**r, "uses_pct": bool(r["uses_pct"])} for r in cur.fetchall()}
    cur.execute("SELECT * FROM bs_cot_values ORDER BY sort_order")
    cot_values = {r["value_key"]: {**r, "is_source": bool(r["is_source"])} for r in cur.fetchall()}
    cur.execute("SELECT class_name FROM bs_cot_classes ORDER BY sort_order, class_name")
    cot_classes = [r["class_name"] for r in cur.fetchall()]
    return {"sources": sources, "file_fields": file_fields, "operators": operators, "cot_values": cot_values, "cot_classes": cot_classes}


def get_catalog():
    with db_cursor() as cur:
        cat = load_catalog(cur)
    return {
        "sources": [{"key": k, "name": s["name"], "id_label": s["id_label"], "flag_value": s["flag_value"], "is_active": s["is_active"],
                     "file_field": s.get("file_field"),
                     "description": s["description"], "fields": [{"key": f, "label": l} for f, l in s["fields"].items()]}
                    for k, s in cat["sources"].items()],
        "file_fields": [{"key": k, "label": l} for k, l in cat["file_fields"].items()],
        "operators": [{"key": k, "label": o["label"], "operands": o["operands"], "uses_pct": o["uses_pct"], "hint": o["hint"]}
                      for k, o in cat["operators"].items()],
        "cot_values": [{"key": k, "label": c["label"], "short": c["short_label"], "is_source": c["is_source"]} for k, c in cat["cot_values"].items()],
        "cot_classes": cat["cot_classes"],
        "outcome_colors": [{"key": "ok", "label": "Green"}, {"key": "warn", "label": "Amber"}, {"key": "err", "label": "Red"},
                           {"key": "info", "label": "Blue"}, {"key": "neutral", "label": "Grey"}],
        "outcome_kinds": [{"key": "auto", "label": "Matched automatically"}, {"key": "person", "label": "Needs a person"},
                          {"key": "notfound", "label": "Not found"}],
    }


# ---------- Validation (the same checks as the V7 design, plus catalog checks) ----------

def issue(severity, message, node=None, branch=None):
    return {"severity": severity, "node": node, "branch": branch, "message": message}


def exits(n):
    return [*n["branches"], n["other"]] if n["type"] == "rule" else [n["then"]]


def side_ok(side, n, cat, tree_type, allow_value, allow_count):
    s, f = side["s"], side.get("f", "")
    if s == "value":
        return None if allow_value else "a value can't be used here"
    if tree_type == "cot":
        if s != "cot":
            return "use a Class of Trade value"
        return None if f in cat["cot_values"] else f"unknown Class of Trade value {f or '(none)'}"
    if s == "cot":
        return "Class of Trade values are only used in the Class of Trade tree"
    if s == "file":
        return None if f in cat["file_fields"] else f"unknown GPO file field {f or '(none)'}"
    if s == "rec":
        if not n.get("src"):
            return "uses a record found, but the node doesn't look anything up"
        if f == "_n" and allow_count:
            return None
        return None if f in cat["sources"].get(n["src"], {}).get("fields", {}) else f"unknown field {f or '(none)'}"
    if s.startswith("m:"):
        src = cat["sources"].get(s[2:])
        if not src:
            return f"unknown source {s[2:]}"
        return None if f in src["fields"] else f"unknown field {f or '(none)'}"
    return f"unknown value source {s}"


def validate_tree(tree, cat, tree_type):
    issues, nodes = [], tree["nodes"]
    outcome_ids = [o["id"] for o in tree["outcomes"]]
    for dup in sorted({o for o in outcome_ids if outcome_ids.count(o) > 1}):
        issues.append(issue("error", f"Outcome {dup} is listed twice."))
    for o in tree["outcomes"]:
        if not KEY_RE.match(o["id"]):
            issues.append(issue("error", f"Outcome key {o['id']} must start with a letter and use letters, digits or _."))
        if not o["name"].strip():
            issues.append(issue("error", "An outcome needs a name."))
    root = tree.get("root")
    if not root or root not in nodes:
        issues.append(issue("error", "Add the first node to the tree."))

    for key, n in nodes.items():
        nm = f"\"{n['name'].strip() or 'Untitled'}\""
        if key != n["id"] or not KEY_RE.match(key):
            issues.append(issue("error", f"{nm}: node key {key} is not valid.", key))
        if not n["name"].strip():
            issues.append(issue("error", "A node needs a name.", key))
        if n["type"] == "rule":
            if tree_type == "cot" and n.get("src"):
                issues.append(issue("error", f"{nm}: Class of Trade rules don't look up a data source.", key))
            if n.get("src"):
                src = cat["sources"].get(n["src"])
                if not src:
                    issues.append(issue("error", f"{nm}: choose a data source to look up.", key))
                elif not src["is_active"]:
                    issues.append(issue("error", f"{nm}: {src['name']} is switched off.", key))
            if not n["branches"]:
                issues.append(issue("error", f"{nm}: add at least one branch.", key))
            branch_ids = [b["id"] for b in n["branches"]]
            if len(set(branch_ids)) != len(branch_ids) or "other" in branch_ids:
                issues.append(issue("error", f"{nm}: branch keys must be unique.", key))
            for i, b in enumerate(n["branches"], start=1):
                bn = f"{nm} › \"{b['name'].strip() or f'Branch {i}'}\""
                if not b["name"].strip():
                    issues.append(issue("error", f"{nm}: branch {i} needs a name.", key, b["id"]))
                if not b["conds"]:
                    issues.append(issue("error", f"{bn}: add at least one condition.", key, b["id"]))
                for j, c in enumerate(b["conds"], start=1):
                    op = cat["operators"].get(c["op"])
                    if not op:
                        issues.append(issue("error", f"{bn}: condition {j} uses an unknown operation {c['op']}.", key, b["id"]))
                        continue
                    problem = side_ok(c["l"], n, cat, tree_type, False, True)
                    if problem:
                        issues.append(issue("error", f"{bn}: condition {j} {problem}.", key, b["id"]))
                    if op["operands"] == 2:
                        r = c.get("r") or {"s": "value", "f": "", "v": ""}
                        problem = side_ok(r, n, cat, tree_type, True, False)
                        if problem:
                            issues.append(issue("error", f"{bn}: condition {j} {problem}.", key, b["id"]))
                        elif r["s"] == "value" and not str(r.get("v", "")).strip():
                            issues.append(issue("error", f"{bn}: condition {j} needs a value to compare with.", key, b["id"]))
                    if op["uses_pct"] and not (c.get("pct") is not None and 1 <= c["pct"] <= 100):
                        issues.append(issue("error", f"{bn}: condition {j} needs a similarity from 1 to 100%.", key, b["id"]))
            multi = n.get("multi") or "first"
            if multi != "first":
                if not multi.startswith("out:") or multi[4:] not in outcome_ids:
                    issues.append(issue("error", f"{nm}: the outcome for several records was deleted.", key))
            if not n.get("other"):
                issues.append(issue("error", f"{nm}: needs an Otherwise route.", key))
        else:
            if not n["acts"] and not n["note"].strip():
                issues.append(issue("error", f"{nm}: add at least one change or a note.", key))
            for j, a in enumerate(n["acts"], start=1):
                allowed = {"cot"} if tree_type == "cot" else set(cat["file_fields"])
                if not a["f"]:
                    issues.append(issue("error", f"{nm}: change {j} needs a field.", key))
                elif a["f"] not in allowed:
                    issues.append(issue("error", f"{nm}: change {j} sets an unknown field {a['f']}.", key))
                src = a["from"]
                if src["s"] != "value":
                    problem = side_ok(src, n, cat, tree_type, True, False) if src["s"] != "rec" else "can't copy from a record found here"
                    if problem:
                        issues.append(issue("error", f"{nm}: change {j} {problem}.", key))
            if not n.get("then"):
                issues.append(issue("error", f"{nm}: needs a Then route.", key))
        for b in [x for x in exits(n) if x]:
            bn = f"{nm} › \"{b['name']}\""
            to = b["to"]
            if to["t"] == "empty":
                issues.append(issue("error", f"{bn} doesn't go anywhere yet. Select its + to finish it.", key, b["id"]))
            elif to["t"] in ("node", "jump") and to.get("id") not in nodes:
                issues.append(issue("error", f"{bn} goes to a node that was deleted.", key, b["id"]))
            elif to["t"] == "out" and to.get("id") not in outcome_ids:
                issues.append(issue("error", f"{bn} ends in an outcome that was deleted.", key, b["id"]))

    reached, loops = set(), set()

    def walk(key, trail):
        if key not in nodes:
            return
        if key in trail:
            loops.add(" → ".join(nodes[k]["name"] or k for k in trail[trail.index(key):] + [key]))
            return
        if key in reached:
            return
        reached.add(key)
        for b in [x for x in exits(nodes[key]) if x]:
            if b["to"]["t"] in ("node", "jump") and b["to"].get("id"):
                walk(b["to"]["id"], trail + [key])

    if root in nodes:
        walk(root, [])
    for loop in sorted(loops):
        issues.append(issue("error", f"These nodes go round in a loop: {loop}."))
    for key, n in nodes.items():
        if root in nodes and key not in reached:
            issues.append(issue("warning", f"\"{n['name'] or key}\" can't be reached from the start.", key))
    autos = {o["id"] for o in tree["outcomes"] if o["kind"] == "auto"}
    if root in nodes and not any(b and b["to"]["t"] == "out" and b["to"].get("id") in autos for n in nodes.values() for b in exits(n)):
        issues.append(issue("warning", "No route ends in an outcome that matches automatically, so every record will need a person."))
    unique = []
    for i in issues:
        if i not in unique:
            unique.append(i)
    return unique


def summary(issues):
    return {"errors": sum(i["severity"] == "error" for i in issues), "warnings": sum(i["severity"] == "warning" for i in issues)}


# ---------- Reading and writing trees ----------

def side_out(side, source, field, value):
    if side is None:
        return None
    return {"s": f"m:{source}" if side == "matched" else side, "f": field or "", "v": value or ""}


def side_in(side):
    s = side["s"]
    if s.startswith("m:"):
        return "matched", s[2:], side.get("f") or None, None
    if s == "value":
        return "value", None, None, side.get("v", "")
    return s, None, side.get("f") or None, None


def target_out(t, key):
    return {"t": t, "id": key} if t != "empty" else {"t": "empty"}


def version_out(row):
    return {k: row[k] for k in ("version_id", "version_no", "status", "note", "created_by", "created_at", "published_by", "published_at")}


def find_version(cur, version):
    if version in (None, "active"):
        cur.execute("SELECT * FROM bs_versions WHERE status = 'Published' LIMIT 1")
        missing = "No published version yet."
    elif version == "draft":
        cur.execute("SELECT * FROM bs_versions WHERE status = 'Draft' LIMIT 1")
        missing = "There is no draft. Create one first."
    else:
        try:
            no = int(version)
        except (TypeError, ValueError):
            raise HTTPException(422, "version must be 'active', 'draft' or a version number.")
        cur.execute("SELECT * FROM bs_versions WHERE version_no = %s", (no,))
        missing = f"Version {no} not found."
    row = cur.fetchone()
    if not row:
        raise HTTPException(404, missing)
    return row


def read_tree(cur, version_id, tree_type):
    cur.execute("SELECT * FROM bs_trees WHERE version_id = %s AND tree_type = %s", (version_id, tree_type))
    t = cur.fetchone()
    if not t:
        return None
    cur.execute("SELECT * FROM bs_outcomes WHERE tree_id = %s ORDER BY sort_order, outcome_id", (t["tree_id"],))
    outcomes = [{"id": o["outcome_key"], "name": o["name"], "color": o["color"], "kind": o["kind"], "desc": o["description"] or "",
                 "builtin": bool(o["is_builtin"])} for o in cur.fetchall()]
    cur.execute("SELECT * FROM bs_nodes WHERE tree_id = %s ORDER BY sort_order, node_id", (t["tree_id"],))
    node_rows = cur.fetchall()
    cur.execute("""SELECT b.* FROM bs_branches b JOIN bs_nodes n ON n.node_id = b.node_id
                   WHERE n.tree_id = %s ORDER BY b.position, b.branch_id""", (t["tree_id"],))
    branch_rows = cur.fetchall()
    cur.execute("""SELECT c.* FROM bs_conditions c JOIN bs_branches b ON b.branch_id = c.branch_id JOIN bs_nodes n ON n.node_id = b.node_id
                   WHERE n.tree_id = %s ORDER BY c.position, c.condition_id""", (t["tree_id"],))
    cond_rows = cur.fetchall()
    cur.execute("""SELECT a.* FROM bs_actions a JOIN bs_nodes n ON n.node_id = a.node_id
                   WHERE n.tree_id = %s ORDER BY a.position, a.action_id""", (t["tree_id"],))
    act_rows = cur.fetchall()

    nodes = {}
    for r in node_rows:
        n = {"id": r["node_key"], "type": r["node_type"], "name": r["name"]}
        branches = []
        for b in [b for b in branch_rows if b["node_id"] == r["node_id"]]:
            item = {"id": b["branch_key"], "name": b["name"], "to": target_out(b["target_type"], b["target_key"])}
            if b["branch_kind"] == "branch":
                item["logic"] = b["logic"]
                item["conds"] = [{"id": f"k{c['condition_id']}", "l": side_out(c["left_side"], c["left_source"], c["left_field"], c["left_value"]),
                                  "op": c["operator"], "pct": float(c["pct"]) if c["pct"] is not None else None,
                                  "r": side_out(c["right_side"], c["right_source"], c["right_field"], c["right_value"])}
                                 for c in cond_rows if c["branch_id"] == b["branch_id"]]
            branches.append((b["branch_kind"], item))
        if r["node_type"] == "rule":
            n["src"] = r["source_key"] or ""
            n["multi"] = f"out:{r['multi_outcome']}" if r["multi_mode"] == "outcome" else "first"
            n["branches"] = [item for kind, item in branches if kind == "branch"]
            n["other"] = next((item for kind, item in branches if kind == "otherwise"), None)
        else:
            n["acts"] = [{"id": f"a{a['action_id']}", "f": a["field"] or "",
                          "from": side_out(a["from_side"], a["from_source"], a["from_field"], a["from_value"])}
                         for a in act_rows if a["node_id"] == r["node_id"]]
            n["note"] = r["note"] or ""
            n["then"] = next((item for kind, item in branches if kind == "then"), None)
        nodes[n["id"]] = n
    return {"tree_type": t["tree_type"], "name": t["name"], "root": t["root_node"], "outcomes": outcomes, "nodes": nodes}


def write_tree(cur, version_id, tree_type, tree, builtins=None):
    cur.execute("SELECT tree_id FROM bs_trees WHERE version_id = %s AND tree_type = %s", (version_id, tree_type))
    row = cur.fetchone()
    name = tree.get("name") or ("Member match" if tree_type == "match" else "Class of Trade")
    if row:
        tree_id = row["tree_id"]
        cur.execute("UPDATE bs_trees SET name = %s, root_node = %s WHERE tree_id = %s", (name, tree.get("root"), tree_id))
        cur.execute("DELETE FROM bs_nodes WHERE tree_id = %s", (tree_id,))
        cur.execute("DELETE FROM bs_outcomes WHERE tree_id = %s", (tree_id,))
    else:
        cur.execute("INSERT INTO bs_trees (version_id, tree_type, name, root_node) VALUES (%s, %s, %s, %s)",
                    (version_id, tree_type, name, tree.get("root")))
        tree_id = cur.lastrowid
    builtins = builtins if builtins is not None else {o["id"] for o in tree["outcomes"] if o.get("builtin")}
    seen = set()
    for i, o in enumerate(tree["outcomes"], start=1):
        if o["id"] in seen:
            continue
        seen.add(o["id"])
        cur.execute("""INSERT INTO bs_outcomes (tree_id, outcome_key, name, color, kind, description, is_builtin, sort_order)
                       VALUES (%s, %s, %s, %s, %s, %s, %s, %s)""",
                    (tree_id, o["id"], o["name"], o["color"], o["kind"], o.get("desc") or None, int(o["id"] in builtins), i))
    for i, n in enumerate(tree["nodes"].values(), start=1):
        multi = n.get("multi") or "first"
        is_rule = n["type"] == "rule"
        cur.execute("""INSERT INTO bs_nodes (tree_id, node_key, node_type, name, source_key, multi_mode, multi_outcome, note, sort_order)
                       VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                    (tree_id, n["id"], n["type"], n["name"], (n.get("src") or None) if is_rule else None,
                     ("outcome" if multi.startswith("out:") else "first") if is_rule else None,
                     multi[4:] if is_rule and multi.startswith("out:") else None,
                     None if is_rule else (n.get("note") or None), i))
        node_id = cur.lastrowid
        rows = ([("branch", b) for b in n["branches"]] + ([("otherwise", n["other"])] if n.get("other") else [])) if is_rule \
            else ([("then", n["then"])] if n.get("then") else [])
        for pos, (kind, b) in enumerate(rows, start=1):
            to = b["to"]
            cur.execute("""INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key)
                           VALUES (%s, %s, %s, %s, %s, %s, %s, %s)""",
                        (node_id, b["id"], kind, pos, b.get("name") or "", b.get("logic", "all") if kind == "branch" else "all",
                         to["t"], to.get("id") if to["t"] != "empty" else None))
            branch_id = cur.lastrowid
            for cpos, c in enumerate(b.get("conds", []) if kind == "branch" else [], start=1):
                ls, lsrc, lf, lv = side_in(c["l"])
                rs = side_in(c["r"]) if c.get("r") else (None, None, None, None)
                cur.execute("""INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct,
                                                          right_side, right_source, right_field, right_value)
                               VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                            (branch_id, cpos, ls, lsrc, lf, lv, c["op"], c.get("pct"), *rs))
        for apos, a in enumerate(n.get("acts", []) if not is_rule else [], start=1):
            fs, fsrc, ff, fv = side_in(a["from"])
            cur.execute("""INSERT INTO bs_actions (node_id, position, field, from_side, from_source, from_field, from_value)
                           VALUES (%s, %s, %s, %s, %s, %s, %s)""", (node_id, apos, a.get("f") or None, fs, fsrc, ff, fv))


def unstorable(tree, cat):
    errors = []
    for n in tree["nodes"].values():
        if n["type"] == "rule" and n.get("src") and n["src"] not in cat["sources"]:
            errors.append(f"\"{n['name']}\": unknown data source {n['src']}.")
        for b in n.get("branches", []):
            for c in b["conds"]:
                if c["op"] not in cat["operators"]:
                    errors.append(f"\"{n['name']}\" › \"{b['name']}\": unknown operation {c['op']}.")
                for side in [c["l"], c.get("r")]:
                    if side and not (side["s"] in SIDE_KINDS or side["s"].startswith("m:")):
                        errors.append(f"\"{n['name']}\": unknown value source {side['s']}.")
        for a in n.get("acts", []):
            if not (a["from"]["s"] in SIDE_KINDS or a["from"]["s"].startswith("m:")):
                errors.append(f"\"{n['name']}\": unknown value source {a['from']['s']}.")
    return errors


def tree_dict(data: TreeIn):
    tree = data.model_dump(by_alias=True)
    for key, n in tree["nodes"].items():
        n["id"] = key
        if n["type"] == "rule":
            n.setdefault("other", None)
        else:
            n.setdefault("then", None)
    return tree


def with_issues(cur, v, tree, tree_type):
    issues = validate_tree(tree, load_catalog(cur), tree_type)
    return {"version": version_out(v), "tree": tree, "summary": summary(issues), "issues": issues}


def get_tree(tree_type, version):
    with db_cursor() as cur:
        v = find_version(cur, version)
        tree = read_tree(cur, v["version_id"], tree_type)
        if not tree:
            raise HTTPException(404, f"There is no {tree_type} tree in {'the draft' if v['status'] == 'Draft' else 'version ' + str(v['version_no'])}.")
        return with_issues(cur, v, tree, tree_type)


def draft_or_409(cur):
    cur.execute("SELECT * FROM bs_versions WHERE status = 'Draft' LIMIT 1")
    v = cur.fetchone()
    if not v:
        raise HTTPException(409, "There is no draft. Create one with POST /business-setup/draft first.")
    return v


def save_tree(tree_type, data: TreeIn):
    tree = tree_dict(data)
    with db_cursor() as cur:
        v = draft_or_409(cur)
        cat = load_catalog(cur)
        errors = unstorable(tree, cat)
        if errors:
            raise HTTPException(422, {"message": "The tree can't be saved.", "errors": errors})
        old = read_tree(cur, v["version_id"], tree_type)
        builtins = {o["id"] for o in old["outcomes"] if o["builtin"]} if old else {o["id"] for o in tree["outcomes"] if o.get("builtin")}
        missing = [o for o in (old or {"outcomes": []})["outcomes"] if o["builtin"] and o["id"] not in {x["id"] for x in tree["outcomes"]}]
        if missing:
            raise HTTPException(422, {"message": "Built-in outcomes can't be removed.", "errors": [f"{o['name']} is built in." for o in missing]})
        for o in tree["outcomes"]:
            prev = next((x for x in (old or {"outcomes": []})["outcomes"] if x["id"] == o["id"]), None)
            if prev and prev["builtin"] and prev["kind"] != o["kind"]:
                raise HTTPException(422, {"message": "Built-in outcomes keep their kind.", "errors": [f"{prev['name']} counts as {prev['kind']}."]})
        write_tree(cur, v["version_id"], tree_type, tree, builtins)
        return with_issues(cur, v, read_tree(cur, v["version_id"], tree_type), tree_type)


def list_versions():
    with db_cursor() as cur:
        cur.execute("""SELECT v.*, GROUP_CONCAT(t.tree_type ORDER BY t.tree_type) AS trees
                       FROM bs_versions v LEFT JOIN bs_trees t ON t.version_id = v.version_id
                       GROUP BY v.version_id ORDER BY v.status = 'Draft' DESC, v.version_no DESC""")
        rows = cur.fetchall()
    return [{**version_out(r), "trees": r["trees"].split(",") if r["trees"] else []} for r in rows]


def get_version(version):
    with db_cursor() as cur:
        v = find_version(cur, version)
        cat = load_catalog(cur)
        trees = []
        for tree_type in ("match", "cot"):
            tree = read_tree(cur, v["version_id"], tree_type)
            if tree:
                trees.append({"tree_type": tree_type, "name": tree["name"], "nodes": len(tree["nodes"]), "outcomes": len(tree["outcomes"]),
                              "summary": summary(validate_tree(tree, cat, tree_type))})
    return {"version": version_out(v), "trees": trees}


# ---------- Class of Trade settings (value mapping and override rules) ----------

def read_cot_settings(cur, version_id):
    cur.execute("SELECT * FROM bs_cot_settings WHERE version_id = %s", (version_id,))
    s = cur.fetchone()
    cur.execute("SELECT * FROM bs_cot_value_map WHERE version_id = %s ORDER BY map_id", (version_id,))
    rows = cur.fetchall()
    return {"reason": bool(s["reason_required"]) if s else True, "approval": bool(s["approval_required"]) if s else True,
            "map": [{"src": r["source_key"], "from": r["from_value"], "to": r["to_value"]} for r in rows]}


def write_cot_settings(cur, version_id, settings):
    cur.execute("""INSERT INTO bs_cot_settings (version_id, reason_required, approval_required) VALUES (%s, %s, %s)
                   ON DUPLICATE KEY UPDATE reason_required = VALUES(reason_required), approval_required = VALUES(approval_required)""",
                (version_id, int(settings["reason"]), int(settings["approval"])))
    cur.execute("DELETE FROM bs_cot_value_map WHERE version_id = %s", (version_id,))
    for m in settings["map"]:
        cur.execute("INSERT INTO bs_cot_value_map (version_id, source_key, from_value, to_value) VALUES (%s, %s, %s, %s)",
                    (version_id, m["src"], m["from"], m["to"]))


def get_cot_settings(version):
    with db_cursor() as cur:
        v = find_version(cur, version)
        return {"version": version_out(v), **read_cot_settings(cur, v["version_id"])}


def save_cot_settings(data: CotSettingsIn):
    settings = data.model_dump(by_alias=True)
    with db_cursor() as cur:
        v = draft_or_409(cur)
        cat = load_catalog(cur)
        sources = {k for k, c in cat["cot_values"].items() if c["is_source"]}
        errors, seen = [], set()
        for m in settings["map"]:
            if m["src"] not in sources:
                errors.append(f"Unknown source {m['src']}. Use one of: {', '.join(sorted(sources))}.")
            if m["to"] not in cat["cot_classes"]:
                errors.append(f"{m['to']} is not a MemCOT Class of Trade.")
            pair = (m["src"], m["from"].lower())
            if pair in seen:
                errors.append(f"{m['from']} already has a mapping for {m['src']}.")
            seen.add(pair)
        if errors:
            raise HTTPException(422, {"message": "The value mapping can't be saved.", "errors": errors})
        write_cot_settings(cur, v["version_id"], settings)
        return {"version": version_out(v), **read_cot_settings(cur, v["version_id"])}


# ---------- Draft, validate, publish ----------

def create_draft(data: NoteBody, actor):
    with db_cursor() as cur:
        cur.execute("SELECT 1 FROM bs_versions WHERE status = 'Draft'")
        if cur.fetchone():
            raise HTTPException(409, "A draft already exists. Edit it, publish it or discard it.")
        cur.execute("SELECT * FROM bs_versions WHERE status = 'Published' LIMIT 1")
        base = cur.fetchone()
        cur.execute("INSERT INTO bs_versions (status, note, created_by) VALUES ('Draft', %s, %s)", (data.note, actor["email"]))
        draft_id = cur.lastrowid
        copied = []
        if base:
            for tree_type in ("match", "cot"):
                tree = read_tree(cur, base["version_id"], tree_type)
                if tree:
                    write_tree(cur, draft_id, tree_type, tree)
                    copied.append(tree_type)
            write_cot_settings(cur, draft_id, read_cot_settings(cur, base["version_id"]))
        cur.execute("SELECT * FROM bs_versions WHERE version_id = %s", (draft_id,))
        draft = version_out(cur.fetchone())
    source = f"a copy of version {base['version_no']}" if base else "empty"
    return {"message": f"Draft created ({source}).", "draft": draft, "trees": copied}


def discard_draft():
    with db_cursor() as cur:
        cur.execute("DELETE FROM bs_versions WHERE status = 'Draft'")
        if not cur.rowcount:
            raise HTTPException(404, "There is no draft to discard.")
    return {"message": "Draft discarded."}


def check_version(cur, v):
    cat = load_catalog(cur)
    results = []
    for tree_type in ("match", "cot"):
        tree = read_tree(cur, v["version_id"], tree_type)
        if tree:
            issues = validate_tree(tree, cat, tree_type)
            results.append({"tree_type": tree_type, "summary": summary(issues), "issues": issues})
    return results


def validate_draft():
    with db_cursor() as cur:
        v = draft_or_409(cur)
        trees = check_version(cur, v)
    errors = sum(t["summary"]["errors"] for t in trees)
    return {"version": version_out(v), "ready_to_publish": bool(trees) and errors == 0, "trees": trees}


def publish(data: NoteBody, actor):
    with db_cursor() as cur:
        v = draft_or_409(cur)
        trees = check_version(cur, v)
        if not trees:
            raise HTTPException(422, {"message": "The draft has no trees to publish.", "trees": []})
        if any(t["summary"]["errors"] for t in trees):
            raise HTTPException(422, {"message": "Fix the errors before publishing.", "trees": trees})
        cur.execute("SELECT COALESCE(MAX(version_no), 0) + 1 AS next_no FROM bs_versions")
        next_no = cur.fetchone()["next_no"]
        cur.execute("UPDATE bs_versions SET status = 'Retired' WHERE status = 'Published'")
        cur.execute("""UPDATE bs_versions SET status = 'Published', version_no = %s, note = COALESCE(%s, note),
                              published_by = %s, published_at = NOW() WHERE version_id = %s""",
                    (next_no, data.note, actor["email"], v["version_id"]))
        cur.execute("SELECT * FROM bs_versions WHERE version_id = %s", (v["version_id"],))
        version = version_out(cur.fetchone())
    return {"message": f"Version {next_no} published. New batches use it; running batches keep their version.",
            "version": version, "trees": [{"tree_type": t["tree_type"], "summary": t["summary"]} for t in trees]}


# ---------- MemCOT fields (the columns a GPO file is mapped to) ----------
# Standard fields ship with MemCOT. Added fields (is_custom) come from Business setup, for client columns such as
# HIN activeness. Removing an added field only switches it off, so batches already checked still show and export it.

FIELD_KEY_MAX = 30
HEADERS_MAX = 300
TREE_NAMES = {"match": "Member match", "cot": "Class of Trade"}


def name_key(v):
    return re.sub(r"[^a-z0-9]", "", str(v or "").lower())


def split_headers(v):
    return [h.strip() for h in (v or "").split(",") if h.strip()]


def active_fields(cur):
    cur.execute("SELECT * FROM bs_file_fields WHERE is_active = 1 ORDER BY sort_order, field_key")
    return cur.fetchall()


def fetch_field(cur, key):
    cur.execute("SELECT * FROM bs_file_fields WHERE field_key = %s AND is_active = 1", (key,))
    row = cur.fetchone()
    if not row:
        raise HTTPException(404, f"There is no MemCOT field {key}.")
    return row


def field_usage(cur):
    """Where each field is used by the draft, the published version and the data sources: {field_key: [place, ...]}."""
    hits = []
    cur.execute("""SELECT v.status, v.version_no, t.tree_type, n.name, c.left_side, c.left_field, c.right_side, c.right_field
                   FROM bs_conditions c JOIN bs_branches b ON b.branch_id = c.branch_id JOIN bs_nodes n ON n.node_id = b.node_id
                   JOIN bs_trees t ON t.tree_id = n.tree_id JOIN bs_versions v ON v.version_id = t.version_id
                   WHERE v.status IN ('Draft', 'Published') AND (c.left_side = 'file' OR c.right_side = 'file')""")
    for r in cur.fetchall():
        hits += [(r[f], r) for s, f in (("left_side", "left_field"), ("right_side", "right_field")) if r[s] == "file" and r[f]]
    cur.execute("""SELECT v.status, v.version_no, t.tree_type, n.name, a.field, a.from_side, a.from_field
                   FROM bs_actions a JOIN bs_nodes n ON n.node_id = a.node_id
                   JOIN bs_trees t ON t.tree_id = n.tree_id JOIN bs_versions v ON v.version_id = t.version_id
                   WHERE v.status IN ('Draft', 'Published')""")
    for r in cur.fetchall():
        if r["tree_type"] == "match" and r["field"]:
            hits.append((r["field"], r))
        if r["from_side"] == "file" and r["from_field"]:
            hits.append((r["from_field"], r))
    usage = defaultdict(list)
    for field, r in hits:
        where = "Draft" if r["status"] == "Draft" else f"Version {r['version_no']}"
        place = f"{where} · {TREE_NAMES[r['tree_type']]} › {r['name']}"
        if place not in usage[field]:
            usage[field].append(place)
    cur.execute("SELECT name, file_field FROM bs_sources WHERE file_field IS NOT NULL")
    for r in cur.fetchall():
        usage[r["file_field"]].append(f"Data source {r['name']}")
    return usage


def field_out(r, usage):
    return {"key": r["field_key"], "label": r["label"], "requirement": r["requirement"], "cleanup": r["cleanup"],
            "headers": split_headers(r["headers"]), "is_custom": bool(r["is_custom"]), "sort_order": r["sort_order"],
            "used_in": usage.get(r["field_key"], []), "created_by": r["created_by"], "created_at": r["created_at"],
            "updated_by": r["updated_by"], "updated_at": r["updated_at"]}


def clean_headers(headers):
    """Other names this field's column has in GPO files. Returns (names, errors)."""
    out, seen, errors = [], set(), []
    for h in headers or []:
        h = re.sub(r"\s+", " ", h or "").strip()
        if not h:
            continue
        if "," in h:
            errors.append(f"Column name {h} can't contain a comma.")
        elif len(h) > 100:
            errors.append(f"Column name {h[:40]}… is longer than 100 characters.")
        elif name_key(h) and name_key(h) not in seen:
            seen.add(name_key(h))
            out.append(h)
    if len(",".join(out)) > HEADERS_MAX:
        errors.append(f"The column names together are longer than {HEADERS_MAX} characters. Remove some.")
    return out, errors


def name_clashes(rows, key, label, headers):
    """A name may belong to one field only, otherwise uploads can't tell which field a column is for."""
    taken = {}
    for r in rows:
        if r["field_key"] != key:
            for name in (r["field_key"], r["label"], *split_headers(r["headers"])):
                taken.setdefault(name_key(name), r["label"])
    errors = []
    owner = taken.get(name_key(label))
    if owner:
        errors.append(f"A field called {owner} already exists." if name_key(owner) == name_key(label)
                      else f"{label} is already a column name for {owner}.")
    for h in headers:
        owner = taken.get(name_key(h))
        if owner and name_key(h) != name_key(label):
            errors.append(f"Column name {h} already belongs to {owner}.")
    return errors


def new_field_key(cur, label):
    base = re.sub(r"[^a-z0-9]+", "_", label.lower()).strip("_") or "field"
    if not base[0].isalpha():
        base = "f_" + base
    base = base[:FIELD_KEY_MAX - 3].rstrip("_")
    cur.execute("SELECT LOWER(field_key) AS k FROM bs_file_fields")
    used = {r["k"] for r in cur.fetchall()}
    key, n = base, 2
    while key in used:
        key, n = f"{base}_{n}", n + 1
    return key


def list_fields():
    with db_cursor() as cur:
        rows = active_fields(cur)
        usage = field_usage(cur)
    return [field_out(r, usage) for r in rows]


def create_field(data: FieldIn, actor):
    headers, errors = clean_headers(data.headers)
    with db_cursor() as cur:
        errors += name_clashes(active_fields(cur), None, data.label, headers)
        if errors:
            raise HTTPException(422, {"message": "The field can't be added.", "errors": errors})
        key = new_field_key(cur, data.label)
        cur.execute("SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_no FROM bs_file_fields")
        sort_order = cur.fetchone()["next_no"]
        cur.execute("""INSERT INTO bs_file_fields (field_key, label, sort_order, requirement, cleanup, headers, is_custom, is_active, created_by)
                       VALUES (%s, %s, %s, %s, %s, %s, 1, 1, %s)""",
                    (key, data.label, sort_order, data.requirement, data.cleanup, ",".join(headers) or None, actor["email"]))
        return field_out(fetch_field(cur, key), field_usage(cur))


def update_field(key, data: FieldUpdate, actor):
    changes = {k: v for k, v in data.model_dump(exclude_unset=True).items() if v is not None}
    with db_cursor() as cur:
        f = fetch_field(cur, key)
        label = changes.get("label", f["label"])
        requirement = changes.get("requirement", f["requirement"])
        headers, errors = clean_headers(changes["headers"]) if "headers" in changes else (split_headers(f["headers"]), [])
        if requirement != f["requirement"]:
            if not f["is_custom"]:
                errors.append(f"{f['label']} is a standard field, so whether it's required can't change.")
            elif requirement == "id":
                errors.append("Only HIN, DEA number and 340B ID count as identifiers.")
        errors += name_clashes(active_fields(cur), key, label, headers)
        if errors:
            raise HTTPException(422, {"message": "The field can't be saved.", "errors": errors})
        cur.execute("""UPDATE bs_file_fields SET label = %s, requirement = %s, cleanup = %s, headers = %s, updated_by = %s
                       WHERE field_key = %s""",
                    (label, requirement, changes.get("cleanup", f["cleanup"]), ",".join(headers) or None, actor["email"], key))
        return field_out(fetch_field(cur, key), field_usage(cur))


def remove_field(key, actor):
    with db_cursor() as cur:
        f = fetch_field(cur, key)
        if not f["is_custom"]:
            raise HTTPException(409, f"{f['label']} is a standard MemCOT field, so it can't be removed.")
        used = field_usage(cur).get(key)
        if used:
            raise HTTPException(409, {"message": f"{f['label']} is used in the decision trees. Take it out of these nodes first.",
                                      "errors": used})
        cur.execute("UPDATE bs_file_fields SET is_active = 0, updated_by = %s WHERE field_key = %s", (actor["email"], key))
        cur.execute("DELETE FROM vb_gpo_mappings WHERE target = %s", (key,))
    return {"message": f"{f['label']} removed. Batches already checked keep the column."}


# ---------- Column mapping per GPO (vb_gpos, vb_gpo_mappings) ----------
# One row per column of the GPO's file: header -> MemCOT field (target). Applied when a file from that GPO is uploaded;
# the analyst can still change it in the Map columns step.

HEADER_MAX = 120


def clean_gpo(v):
    gpo = re.sub(r"\s+", " ", v or "").strip()
    if not gpo:
        raise HTTPException(422, "Choose a GPO.")
    if len(gpo) > 60:
        raise HTTPException(422, "The GPO name is longer than 60 characters.")
    return gpo


def saved_gpo_mapping(cur, gpo, fields):
    """The saved mapping of a GPO as { field key: column name }, for the fields that are still active."""
    cur.execute("SELECT header, target FROM vb_gpo_mappings WHERE gpo_name = %s ORDER BY header", (gpo,))
    return {r["target"]: r["header"] for r in cur.fetchall() if r["target"] in fields}


def mapping_warnings(mapping, fields):
    warnings = [f"{f['label']} is required, but no column is mapped to it." for k, f in fields.items()
                if f["requirement"] == "required" and k not in mapping]
    ids = [k for k, f in fields.items() if f["requirement"] == "id"]
    if ids and not any(k in mapping for k in ids):
        warnings.append("Map at least one of " + ", ".join(fields[k]["label"] for k in ids) + ".")
    return warnings


def list_gpos():
    with db_cursor() as cur:
        cur.execute("""SELECT g.gpo_name, g.sort_order, COUNT(m.header_key) AS columns_mapped, MAX(m.updated_at) AS updated_at
                       FROM vb_gpos g LEFT JOIN vb_gpo_mappings m ON m.gpo_name = g.gpo_name
                       WHERE g.is_active = 1 GROUP BY g.gpo_name, g.sort_order ORDER BY g.sort_order, g.gpo_name""")
        saved = cur.fetchall()
        cur.execute("SELECT DISTINCT gpo FROM val_runs WHERE gpo IS NOT NULL AND gpo <> '' ORDER BY gpo")
        used = [r["gpo"] for r in cur.fetchall()]
    out = [{"name": r["gpo_name"], "has_mapping": r["columns_mapped"] > 0, "columns_mapped": r["columns_mapped"],
            "updated_at": r["updated_at"]} for r in saved]
    known = {r["name"].lower() for r in out}
    out += [{"name": g, "has_mapping": False, "columns_mapped": 0, "updated_at": None} for g in used if g.lower() not in known]
    return out


def read_gpo_mapping(cur, gpo):
    fields = {r["field_key"]: r for r in active_fields(cur)}
    cur.execute("SELECT gpo_name FROM vb_gpos WHERE gpo_name = %s", (gpo,))
    row = cur.fetchone()
    name = row["gpo_name"] if row else gpo
    cur.execute("SELECT MAX(updated_at) AS updated_at, COUNT(*) AS n FROM vb_gpo_mappings WHERE gpo_name = %s", (name,))
    meta = cur.fetchone()
    cur.execute("SELECT updated_by FROM vb_gpo_mappings WHERE gpo_name = %s ORDER BY updated_at DESC LIMIT 1", (name,))
    last_by = cur.fetchone()
    mapping = saved_gpo_mapping(cur, name, fields)
    cur.execute("SELECT run_id, file_name, file_columns, created_at FROM val_runs WHERE gpo = %s ORDER BY run_id DESC LIMIT 1", (name,))
    last = cur.fetchone()
    columns = (json.loads(last["file_columns"]) if isinstance(last["file_columns"], (str, bytes)) else last["file_columns"]) if last else []
    used = {name_key(c) for c in mapping.values()}
    return {"gpo": name, "saved": meta["n"] > 0, "mapping": mapping, "updated_by": last_by["updated_by"] if last_by else None,
            "updated_at": meta["updated_at"], "warnings": mapping_warnings(mapping, fields) if meta["n"] else [],
            "last_file": {"batch": last["run_id"], "name": last["file_name"], "uploaded_at": last["created_at"], "columns": columns,
                          "not_mapped": [c for c in columns if name_key(c) not in used]} if last else None}


def get_gpo_mapping(gpo):
    gpo = clean_gpo(gpo)
    with db_cursor() as cur:
        return read_gpo_mapping(cur, gpo)


def save_gpo_mapping(data: GpoMappingIn, actor):
    gpo = clean_gpo(data.gpo)
    mapping = {k: re.sub(r"\s+", " ", v or "").strip() for k, v in data.mapping.items()}
    mapping = {k: v for k, v in mapping.items() if v}
    with db_cursor() as cur:
        fields = {r["field_key"]: r for r in active_fields(cur)}
        errors = [f"Unknown MemCOT field {k}." for k in mapping if k not in fields]
        errors += [f"Column name {v[:40]}… is longer than {HEADER_MAX} characters." for v in mapping.values() if len(v) > HEADER_MAX]
        errors += [f"Column name {v} needs at least one letter or digit." for v in mapping.values() if not name_key(v)]
        owners = defaultdict(list)
        for k, v in mapping.items():
            owners[name_key(v)].append(k)
        errors += [f"Column {mapping[keys[0]]} is mapped to more than one field: "
                   + ", ".join(fields[k]["label"] if k in fields else k for k in keys) + "." for keys in owners.values() if len(keys) > 1]
        if errors:
            raise HTTPException(422, {"message": "The column mapping can't be saved.", "errors": errors})
        cur.execute("SELECT gpo_name FROM vb_gpos WHERE gpo_name = %s", (gpo,))
        row = cur.fetchone()
        if row:
            gpo = row["gpo_name"]
            cur.execute("UPDATE vb_gpos SET is_active = 1 WHERE gpo_name = %s", (gpo,))
        else:
            cur.execute("SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_no FROM vb_gpos")
            sort_order = cur.fetchone()["next_no"]
            cur.execute("INSERT INTO vb_gpos (gpo_name, is_active, sort_order) VALUES (%s, 1, %s)", (gpo, sort_order))
        cur.execute("DELETE FROM vb_gpo_mappings WHERE gpo_name = %s", (gpo,))
        cur.executemany("INSERT INTO vb_gpo_mappings (gpo_name, header_key, header, target, updated_by) VALUES (%s, %s, %s, %s, %s)",
                        [(gpo, name_key(v), v, k, actor["email"]) for k, v in mapping.items()])
        return read_gpo_mapping(cur, gpo)
