// Decision tree helpers for Business setup (Version 7 design): labels, routes, new nodes and layout.
//
// A tree is { root, outcomes: [{ id, name, color, kind, desc, builtin }], nodes: { [id]: node } }.
// Rule node:   { id, type: "rule", name, src, multi, branches: [{ id, name, logic, conds, to }], other: { id: "other", name, to } }
// Action node: { id, type: "action", name, acts: [{ id, f, from }], note, then: { id: "then", name, to } }
// A route (to) is { t: "node" | "jump" | "out" | "empty", id }. A side is { s, f, v } with
// s = "file" | "rec" | "m:<source>" | "value" | "cot".

export const TREE_TABS = [
  {
    id: "match",
    label: "Decision tree",
    title: "Build how MemCOT decides, step by step",
    body: "Rule nodes check conditions you build from the GPO file and the data sources, and follow the first branch that is true. Action nodes change values on the record. Each route ends in an outcome you choose. Select a node to edit it, a branch label to change where it goes, or + to add a node.",
    card: "Decision tree",
    start: "Each record from the GPO file",
  },
  {
    id: "cot",
    label: "Class of Trade",
    title: "Build how MemCOT assigns the Class of Trade",
    body: "Rule nodes compare the Class of Trade from the GPO file, HIBCC, DEA and Model N, after value mapping, and follow the first branch that is true. Action nodes set the Class of Trade to assign or suggest. Each route ends in an outcome you choose.",
    card: "Class of Trade tree",
    start: "Each matched member",
  },
];

export const NODE = (id) => ({ t: "node", id });
export const JUMP = (id) => ({ t: "jump", id });
export const OUT = (id) => ({ t: "out", id });
export const EMPTY = () => ({ t: "empty" });

export const newId = (prefix) => `${prefix}${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 5)}`;

export const exitsOf = (n) => (n.type === "rule" ? [...n.branches, n.other] : [n.then]).filter(Boolean);
export const exitOf = (n, id) => exitsOf(n).find((b) => b.id === id);
export const outcomeOf = (tree, id) => tree.outcomes.find((o) => o.id === id);

// Lookups built once from the catalog.
export const buildCtx = (catalog, treeType) => {
  const sources = Object.fromEntries(catalog.sources.map((s) => [s.key, s]));
  return {
    cot: treeType === "cot",
    sources,
    fileLabel: Object.fromEntries(catalog.file_fields.map((f) => [f.key, f.label])),
    fileFields: catalog.file_fields.map((f) => f.key),
    operators: Object.fromEntries(catalog.operators.map((o) => [o.key, o])),
    operatorList: catalog.operators,
    cotValues: catalog.cot_values,
    cotLabel: Object.fromEntries(catalog.cot_values.map((c) => [c.key, c])),
    cotClasses: catalog.cot_classes,
    colors: catalog.outcome_colors,
    kinds: catalog.outcome_kinds,
  };
};

const srcShort = (ctx, key) => (ctx.sources[key]?.name || "removed source").split(" ·")[0].split(" (")[0];

export const recFieldLabel = (ctx, srcKey, f) => {
  if (f === "_n") return "Number of records found";
  const src = ctx.sources[srcKey];
  return src?.fields.find((x) => x.key === f)?.label || f;
};

export const sideLabel = (ctx, node, s) => {
  if (s === "cot") return "Class of Trade values";
  if (s === "file") return "GPO file";
  if (s === "value") return "A value";
  if (s === "rec") return `Record found in ${ctx.sources[node.src]?.name || "the source"}`;
  return `Record matched earlier in ${ctx.sources[s.slice(2)]?.name || "a removed source"}`;
};

export const sideShort = (ctx, node, side) => {
  if (!side) return "";
  if (side.s === "value") return `"${side.v}"`;
  if (side.s === "cot") return ctx.cotLabel[side.f]?.short || side.f;
  if (side.s === "file") return ctx.fileLabel[side.f] || side.f;
  if (side.s === "rec") return `${recFieldLabel(ctx, node.src, side.f)} (${srcShort(ctx, node.src)})`;
  const src = side.s.slice(2);
  return `${recFieldLabel(ctx, src, side.f)} (matched ${srcShort(ctx, src)})`;
};

export const isUnary = (ctx, op) => ctx.operators[op]?.operands === 1;
export const usesPct = (ctx, op) => !!ctx.operators[op]?.uses_pct;

export const condText = (ctx, node, c) =>
  `${sideShort(ctx, node, c.l)} ${ctx.operators[c.op]?.label || c.op}${isUnary(ctx, c.op) ? "" : ` ${sideShort(ctx, node, c.r)}`}${usesPct(ctx, c.op) ? ` (≥ ${c.pct}%)` : ""}`;

export const toText = (tree, to) => {
  if (to.t === "out") return outcomeOf(tree, to.id)?.name || "Deleted outcome";
  if (to.t === "empty") return "Not set yet";
  const n = tree.nodes[to.id];
  return n ? `${to.t === "jump" ? "Go to: " : ""}${n.name}` : "Deleted node";
};

// Nodes a route reaches through "node" links only (the part of the tree it owns).
export const ownedBy = (tree, id, acc = new Set()) => {
  const n = tree.nodes[id];
  if (!n || acc.has(id)) return acc;
  acc.add(id);
  exitsOf(n).forEach((b) => b.to.t === "node" && ownedBy(tree, b.to.id, acc));
  return acc;
};

// Every node reachable from id through node and jump links.
export const reachFrom = (tree, id) => {
  const seen = new Set();
  const stack = [id];
  while (stack.length) {
    const x = stack.pop();
    if (seen.has(x) || !tree.nodes[x]) continue;
    seen.add(x);
    exitsOf(tree.nodes[x]).forEach((b) => ["node", "jump"].includes(b.to.t) && stack.push(b.to.id));
  }
  return seen;
};

// The branch that owns a node ({ n, b }), { root: true } for the root, or null.
export const ownerOf = (tree, id) => {
  if (tree.root === id) return { root: true };
  for (const n of Object.values(tree.nodes)) for (const b of exitsOf(n)) if (b.to.t === "node" && b.to.id === id) return { n, b };
  return null;
};

export const removeNodes = (tree, ids) => {
  ids.forEach((id) => delete tree.nodes[id]);
  Object.values(tree.nodes).forEach((n) =>
    exitsOf(n).forEach((b) => {
      if (["node", "jump"].includes(b.to.t) && ids.has(b.to.id)) b.to = EMPTY();
    }),
  );
  if (ids.has(tree.root)) tree.root = null;
};

export const defaultCond = (ctx, node) => {
  if (ctx.cot) return { id: newId("k"), l: { s: "cot", f: "mn", v: "" }, op: "notempty", pct: 90, r: { s: "value", f: "", v: "" } };
  if (node.src) return { id: newId("k"), l: { s: "file", f: "name", v: "" }, op: "sim", pct: 90, r: { s: "rec", f: "name", v: "" } };
  return { id: newId("k"), l: { s: "file", f: "name", v: "" }, op: "notempty", pct: 90, r: { s: "value", f: "", v: "" } };
};

const reviewOutcome = (tree) => (outcomeOf(tree, "review") || tree.outcomes.find((o) => o.kind === "person") || tree.outcomes[0])?.id;

export const newRule = (ctx, tree, name, src, keep) => {
  const s = ctx.cot ? "" : src ?? Object.keys(ctx.sources)[0] ?? "";
  const node = { id: newId("n"), type: "rule", name, src: s, multi: ctx.cot ? "first" : `out:${reviewOutcome(tree)}`, branches: [], other: null };
  node.branches = [{ id: newId("b"), name: "Branch 1", logic: "all", conds: [defaultCond(ctx, node)], to: OUT(reviewOutcome(tree)) }];
  node.other = { id: "other", name: "Otherwise", to: keep || OUT(reviewOutcome(tree)) };
  return node;
};

export const newAction = (ctx, tree, name, keep) => ({
  id: newId("n"),
  type: "action",
  name,
  acts: [{ id: newId("a"), f: "cot", from: ctx.cot ? { s: "cot", f: "top", v: "" } : { s: "value", f: "", v: "" } }],
  note: "",
  then: { id: "then", name: "Then", to: keep || OUT(reviewOutcome(tree)) },
});

// Same node without the ids the server regenerates, to spot changes against the published version.
const plain = (n) =>
  JSON.stringify({
    ...n,
    branches: n.branches?.map((b) => ({ ...b, conds: b.conds.map((c) => ({ l: c.l, op: c.op, pct: c.pct, r: c.r })) })),
    acts: n.acts?.map((a) => ({ f: a.f, from: a.from })),
  });

export const changeTag = (node, published) => {
  if (!published) return "";
  const old = published.nodes[node.id];
  if (!old) return "New";
  return plain(old) !== plain(node) ? "Changed" : "";
};

// ---------- Layout (same geometry as the Version 7 chart) ----------

export const G = { W: 280, PW: 184, GAP: 26, VG: 92, PAD: 28 };

export const nodeHeight = (n) =>
  4 + (n.type === "rule"
    ? 20 + 24 + 4 + 18 + 4 + (n.branches.length + 1) * 20 + (n.src && n.multi !== "first" ? 20 : 0)
    : 20 + 24 + 4 + 18 + 4 + Math.max(1, n.acts.length) * 20);

export const layoutTree = (tree) => {
  const { W, PW, GAP, VG, PAD } = G;
  const rowH = [];
  const seen = new Set();
  const measure = (to, d) => {
    if (to.t === "node" && tree.nodes[to.id] && !seen.has(to.id)) {
      seen.add(to.id);
      const n = tree.nodes[to.id];
      const h = nodeHeight(n);
      rowH[d] = Math.max(rowH[d] || 0, h);
      const kids = exitsOf(n).map((b) => ({ b, m: measure(b.to, d + 1) }));
      const kw = kids.reduce((a, k) => a + k.m.w, 0) + GAP * (kids.length - 1);
      return { kind: "node", n, kids, w: Math.max(W, kw), d, h };
    }
    rowH[d] = Math.max(rowH[d] || 0, 36);
    return { kind: "term", to, w: PW, d, h: 36 };
  };
  const root = measure(tree.root && tree.nodes[tree.root] ? NODE(tree.root) : EMPTY(), 0);
  const top = PAD + 40 + 64;
  const rowY = [top];
  for (let i = 1; i < rowH.length; i += 1) rowY[i] = rowY[i - 1] + rowH[i - 1] + VG;
  const items = [];
  const edges = [];
  const chips = [];
  const place = (m, x, parent, b, pi, pk) => {
    const w = m.kind === "node" ? W : PW;
    const cx = x + m.w / 2;
    const it = { m, x: cx - w / 2, y: rowY[m.d], w, h: m.h, cx, parent, b };
    items.push(it);
    if (parent) {
      const px = parent.x + (W * (pi + 1)) / (pk + 1);
      const py = parent.y + parent.h;
      const my = py + 22;
      edges.push({ d: `M${px},${py} V${my} H${cx} V${it.y - 4}`, from: parent.m.n.id, bid: b.id });
      chips.push({ x: cx, y: it.y - 34, from: parent.m.n, b, child: m });
    }
    if (m.kind === "node") {
      let kx = x + (m.w - (m.kids.reduce((a, k) => a + k.m.w, 0) + GAP * (m.kids.length - 1))) / 2;
      m.kids.forEach((k, i) => {
        place(k.m, kx, it, k.b, i, m.kids.length);
        kx += k.m.w + GAP;
      });
    }
  };
  place(root, PAD, null);
  const width = Math.max(root.w + PAD * 2, 640);
  const height = rowY[rowY.length - 1] + rowH[rowH.length - 1] + PAD;
  return { items, edges, chips, width, height, startX: PAD + root.w / 2 };
};

// Starter tree for a version that has no tree of this type yet.
export const starterTree = (treeType) => ({
  name: treeType === "match" ? "Member match" : "Class of Trade",
  root: null,
  outcomes:
    treeType === "match"
      ? [
          { id: "accept", name: "Accept the match", color: "ok", kind: "auto", desc: "The match is used without anyone checking it." },
          { id: "review", name: "Send to review", color: "warn", kind: "person", desc: "A person decides in the review table." },
          { id: "nomatch", name: "No match", color: "err", kind: "notfound", desc: "Flagged Not found for the analyst." },
        ]
      : [
          { id: "assign", name: "Assign automatically", color: "ok", kind: "auto", desc: "The Class of Trade is set without anyone checking it." },
          { id: "review", name: "Send to review", color: "warn", kind: "person", desc: "An analyst picks the Class of Trade, starting from the suggestion." },
          { id: "none", name: "No Class of Trade", color: "err", kind: "notfound", desc: "No source has a value. The analyst enters one." },
        ],
  nodes: {},
});

export const versionLabel = (v) =>
  v.status === "Draft" ? "Draft" : `Version ${v.version_no}${v.status === "Published" ? " (active)" : ""}`;

export const clone = (x) => JSON.parse(JSON.stringify(x));
