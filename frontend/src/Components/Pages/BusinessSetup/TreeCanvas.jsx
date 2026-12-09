import { useEffect, useMemo, useRef } from "react";
import { CornerDownRight, FileSpreadsheet, GitFork, PencilLine, Plus } from "lucide-react";
import { changeTag, condText, G, layoutTree, outcomeOf, sideShort } from "./treeModel";

/**
 * The decision tree chart (Version 7 layout): nodes top-down, each branch label
 * on its line, a pill where a route ends, and + to insert or finish a route.
 *
 * Props:
 *   tree, ctx      - the tree being shown and the catalog lookups
 *   published      - the published tree, to tag nodes New or Changed (draft only)
 *   selectedId     - node open in the editor
 *   errorNodes     - Set of node ids that have errors
 *   zoom           - 0.5 to 1.3
 *   readOnly       - no menus or + buttons
 *   startText      - label of the start pill
 *   centerKey      - when it changes, the chart scrolls to centre the start
 *   onOpenNode(id)
 *   onMenu({ mode: "target" | "branch" | "insert", key, anchor })
 */
export default function TreeCanvas({ tree, ctx, published, selectedId, errorNodes, zoom, readOnly, startText, centerKey, onOpenNode, onMenu }) {
  const L = useMemo(() => layoutTree(tree), [tree]);
  const scrollRef = useRef(null);
  const startX = L.startX;

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = startX * zoom - el.clientWidth / 2;
    // Centre only when another tree or version is shown, not on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centerKey]);

  useEffect(() => {
    const el = scrollRef.current;
    const node = selectedId && el?.querySelector(`[data-node="${selectedId}"]`);
    if (!node) return;
    const a = el.getBoundingClientRect();
    const b = node.getBoundingClientRect();
    el.scrollBy({ left: b.left + b.width / 2 - (a.left + a.width / 2), top: b.top - a.top - 60, behavior: "smooth" });
  }, [selectedId]);
  const rootIt = L.items[0];
  const menu = (mode, key) => (e) => onMenu({ mode, key, anchor: e.currentTarget });

  const nodeCard = (it) => {
    const n = it.m.n;
    const tag = changeTag(n, published);
    const cls = `bs-node bs-node--${n.type}${selectedId === n.id ? " is-selected" : ""}${errorNodes.has(n.id) ? " has-error" : ""}`;
    const sub =
      n.type === "rule"
        ? n.src
          ? `Looks up ${ctx.sources[n.src]?.name || "a removed source"}`
          : ctx.cot
            ? "Compares Class of Trade values"
            : "Checks the GPO file only"
        : "Changes the record, then carries on";
    return (
      <button
        key={n.id}
        type="button"
        data-node={n.id}
        className={`bs-abs ${cls}`}
        style={{ left: it.x, top: it.y, height: it.h, width: G.W }}
        onClick={() => onOpenNode(n.id)}
        aria-label={`${n.type === "rule" ? "Rule" : "Action"} node: ${n.name}.${tag ? ` ${tag} since the published version.` : ""} Select to ${readOnly ? "view" : "edit"}.`}
      >
        <span className="bs-node-h">
          {n.type === "rule" ? <GitFork size={15} /> : <PencilLine size={15} />}
          <span className="bs-node-t">{n.name || "Untitled"}</span>
          {tag && <span className="bs-tag">{tag}</span>}
        </span>
        <span className="bs-node-s">{sub}</span>
        {n.type === "rule" ? (
          <>
            {n.branches.map((b, i) => (
              <span key={b.id} className="bs-bl">
                <span className="bs-bn">{i + 1}</span>
                <span className="bs-bt">
                  {b.name}: {b.conds.map((c) => condText(ctx, n, c)).join(b.logic === "any" ? " or " : " and ") || "no conditions"}
                </span>
              </span>
            ))}
            <span className="bs-bl">
              <span className="bs-bn">–</span>
              <span className="bs-bt">{n.other?.name}</span>
            </span>
            {n.src && n.multi !== "first" && (
              <span className="bs-bl bs-bl--multi">
                <span className="bs-bn">2+</span>
                <span className="bs-bt">Several records: {outcomeOf(tree, n.multi.slice(4))?.name || "?"}</span>
              </span>
            )}
          </>
        ) : (
          (n.acts.length ? n.acts : [null]).map((a, i) => (
            <span key={a?.id || i} className="bs-bl">
              <span className="bs-bn">=</span>
              <span className="bs-bt">
                {a ? `Set ${ctx.cot && a.f === "cot" ? "Class of Trade" : ctx.fileLabel[a.f] || a.f || "…"} to ${sideShort(ctx, n, a.from)}` : n.note ? "Adds a note" : "No changes yet"}
              </span>
            </span>
          ))
        )}
      </button>
    );
  };

  const terminal = (it) => {
    const to = it.m.to;
    const key = it.parent ? `${it.parent.m.n.id}|${it.b.id}` : "root";
    const style = { left: it.x, top: it.y, width: G.PW };
    if (to.t === "out") {
      const o = outcomeOf(tree, to.id) || { name: "Deleted outcome", color: "err" };
      return (
        <button key={key} type="button" className={`bs-abs bs-term bs-term--${o.color}`} style={style} onClick={readOnly ? undefined : menu("target", key)} disabled={readOnly} aria-label={`Ends with ${o.name}.${readOnly ? "" : " Select to change."}`}>
          <span>{o.name}</span>
        </button>
      );
    }
    if (to.t === "jump") {
      const t = tree.nodes[to.id];
      return (
        <button key={key} type="button" className="bs-abs bs-term bs-term--jump" style={style} onClick={readOnly ? undefined : menu("target", key)} disabled={readOnly} aria-label={`Goes to ${t ? t.name : "a deleted node"}.${readOnly ? "" : " Select to change."}`}>
          <CornerDownRight size={14} />
          <span>Go to: {t ? t.name : "deleted node"}</span>
        </button>
      );
    }
    return (
      <button key={key} type="button" className="bs-abs bs-term bs-term--empty" style={style} onClick={readOnly ? undefined : menu("target", key)} disabled={readOnly} aria-label={it.parent ? "Not finished. Select to add a node or outcome here." : "Add the first node"}>
        <Plus size={14} />
        <span>{it.parent ? "Add node or outcome" : "Add the first node"}</span>
      </button>
    );
  };

  return (
    <div className="bs-chart" ref={scrollRef} tabIndex={0} role="region" aria-label="Decision tree. Tab to each node, branch and outcome.">
      <div style={{ width: Math.round(L.width * zoom), height: Math.round(L.height * zoom) }}>
        <div className="bs-canvas" style={{ width: L.width, height: L.height, transform: `scale(${zoom})` }}>
          <svg className="bs-svg" width={L.width} height={L.height} viewBox={`0 0 ${L.width} ${L.height}`} aria-hidden="true">
            <defs>
              <marker id="bs-ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" className="bs-ah" />
              </marker>
            </defs>
            <path className="bs-e" d={`M${L.startX},${G.PAD + 40} V${rootIt.y - 4}`} markerEnd="url(#bs-ah)" />
            {L.edges.map((e) => (
              <path key={`${e.from}|${e.bid}`} className="bs-e" d={e.d} markerEnd="url(#bs-ah)" />
            ))}
          </svg>
          <div className="bs-abs bs-start" style={{ left: L.startX - 130, top: G.PAD, width: 260 }} aria-hidden="true">
            <FileSpreadsheet size={15} />
            {startText}
          </div>
          {L.items.map((it) => (it.m.kind === "node" ? nodeCard(it) : terminal(it)))}
          {L.chips.map((c) => (
            <div key={`${c.from.id}|${c.b.id}`} className="bs-abs bs-chip" style={{ left: c.x, top: c.y }}>
              <button
                type="button"
                className={`bs-chip-lb${c.b.id === "other" ? " is-other" : ""}`}
                onClick={readOnly ? undefined : menu("branch", `${c.from.id}|${c.b.id}`)}
                disabled={readOnly}
                title={c.b.name}
                aria-label={`Branch ${c.b.name} of ${c.from.name}.${readOnly ? "" : " Select for options."}`}
              >
                {c.b.name}
              </button>
              {!readOnly && c.child.kind === "node" && (
                <button type="button" className="bs-chip-ins" onClick={menu("insert", `${c.from.id}|${c.b.id}`)} aria-label={`Insert a node on ${c.b.name}`} title="Insert a node here">
                  +
                </button>
              )}
            </div>
          ))}
          {!readOnly && rootIt.m.kind === "node" && (
            <div className="bs-abs bs-chip" style={{ left: L.startX, top: rootIt.y - 34 }}>
              <button type="button" className="bs-chip-ins" onClick={menu("insert", "root")} aria-label="Insert a node at the top" title="Insert a node here">
                +
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
