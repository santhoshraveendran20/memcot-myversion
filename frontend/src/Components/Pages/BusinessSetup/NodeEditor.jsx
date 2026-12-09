import { ChevronDown, ChevronUp, GitFork, PencilLine, Plus, Trash2, X } from "lucide-react";
import { defaultCond, isUnary, newId, OUT, recFieldLabel, sideLabel, toText, usesPct } from "./treeModel";

/**
 * Editor for one node, beside the chart. Every change applies to the draft tree
 * at once (the page saves it with "Save draft").
 *
 * Props:
 *   tree, ctx, nodeId
 *   readOnly
 *   issues          - this node's issues from the last save
 *   onChange(fn)    - fn(treeCopy) changes the draft tree
 *   onDeleteNode(id)
 *   onDeleteBranch(nodeId, index)
 *   onClose
 */
export default function NodeEditor({ tree, ctx, nodeId, readOnly, issues, onChange, onDeleteNode, onDeleteBranch, onClose }) {
  const n = tree.nodes[nodeId];
  if (!n) return null;
  const edit = (fn) => !readOnly && onChange((t) => fn(t.nodes[nodeId], t));
  const matchedSides = Object.keys(ctx.sources).map((k) => `m:${k}`);
  const sideOptions = (allowValue) =>
    ctx.cot
      ? [...(allowValue ? ["value"] : []), "cot"]
      : [...(allowValue ? ["value"] : []), "file", ...(n.type === "rule" && n.src ? ["rec"] : []), ...matchedSides];

  const fieldOptions = (side, allowCount) => {
    if (side.s === "cot") return ctx.cotValues.map((c) => [c.key, c.label]);
    if (side.s === "file") return ctx.fileFields.map((f) => [f, ctx.fileLabel[f]]);
    const src = side.s === "rec" ? n.src : side.s.slice(2);
    const fields = (ctx.sources[src]?.fields || []).map((f) => [f.key, recFieldLabel(ctx, src, f.key)]);
    return allowCount ? [["_n", "Number of records found"], ...fields] : fields;
  };

  const select = (id, value, options, onSelect, placeholder, label) => (
    <select id={id} className="mc-input" value={value || ""} onChange={(e) => onSelect(e.target.value)} disabled={readOnly} aria-label={label}>
      {placeholder && (
        <option value="" disabled>
          {placeholder}
        </option>
      )}
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );

  const thenText = (b) => (
    <p className="bs-then">
      Then: <b>{toText(tree, b.to)}</b>. {readOnly ? "" : "Change it with the branch label on the chart."}
    </p>
  );

  const condition = (bi, c, j) => {
    const set = (fn) => edit((node) => fn(node.branches[bi].conds[j]));
    const unary = isUnary(ctx, c.op);
    return (
      <div className="bs-cond" key={c.id || j}>
        <span className="bs-cond-lg">Condition {j + 1}</span>
        <div className="bs-cond-grid">
          {select(`cl-${bi}-${j}`, c.l.s, sideOptions(false).map((s) => [s, sideLabel(ctx, n, s)]), (v) => set((x) => { x.l = { s: v, f: "", v: "" }; }), null, "Where the first value comes from")}
          {select(`cf-${bi}-${j}`, c.l.f, fieldOptions(c.l, c.l.s === "rec"), (v) => set((x) => { x.l.f = v; }), "Choose a field", "First field")}
          <div className="bs-cond-full">
            {select(`co-${bi}-${j}`, c.op, ctx.operatorList.map((o) => [o.key, o.label]), (v) => set((x) => { x.op = v; }), null, "Operation")}
            {ctx.operators[c.op]?.hint && <span className="mc-hint">{ctx.operators[c.op].hint}</span>}
          </div>
          {!unary && (
            <>
              {select(`cr-${bi}-${j}`, c.r?.s || "value", sideOptions(true).map((s) => [s, sideLabel(ctx, n, s)]), (v) => set((x) => { x.r = { s: v, f: "", v: x.r?.v || "" }; }), null, "Compare with")}
              {(c.r?.s || "value") === "value" ? (
                <input
                  className="mc-input"
                  value={c.r?.v || ""}
                  onChange={(e) => set((x) => { x.r = { ...(x.r || { s: "value", f: "" }), v: e.target.value }; })}
                  disabled={readOnly}
                  list={ctx.cot ? "bs-cot-classes" : undefined}
                  placeholder={c.op === "in" ? "e.g. Hospital, Clinic" : ["before", "after"].includes(c.op) ? "MM/DD/YYYY" : "Type a value"}
                  aria-label="Value"
                />
              ) : (
                select(`cg-${bi}-${j}`, c.r.f, fieldOptions(c.r, false), (v) => set((x) => { x.r.f = v; }), "Choose a field", "Second field")
              )}
            </>
          )}
          {usesPct(ctx, c.op) && (
            <div className="bs-cond-full bs-pct">
              <label htmlFor={`cp-${bi}-${j}`}>At least this similar</label>
              <input
                id={`cp-${bi}-${j}`}
                type="number"
                min="1"
                max="100"
                className="mc-input"
                value={c.pct ?? ""}
                onChange={(e) => set((x) => { x.pct = e.target.value === "" ? null : Math.max(0, Math.min(100, Number(e.target.value))); })}
                disabled={readOnly}
              />
              <span>%</span>
            </div>
          )}
        </div>
        {!readOnly && (
          <button type="button" className="mc-icon-btn bs-cond-rm" onClick={() => edit((node) => node.branches[bi].conds.splice(j, 1))} aria-label={`Remove condition ${j + 1}`}>
            <X size={16} />
          </button>
        )}
      </div>
    );
  };

  const nodeIssues = issues.filter((i) => !i.branch);

  return (
    <section className="bs-ed mc-card" aria-label={`Edit ${n.name}`}>
      <div className="bs-ed-h">
        {n.type === "rule" ? <GitFork size={17} /> : <PencilLine size={17} />}
        <h3>{n.type === "rule" ? "Rule node" : "Action node"}</h3>
        <button type="button" className="mc-icon-btn" onClick={onClose} aria-label="Close the editor">
          <X size={18} />
        </button>
      </div>
      <div className="bs-ed-b">
        {issues.length > 0 && (
          <div className="mc-banner mc-banner--err bs-ed-issues">
            <div className="mc-banner-body">
              <b>Fix before publishing</b>
              <ul>
                {[...nodeIssues, ...issues.filter((i) => i.branch)].map((i, k) => (
                  <li key={k}>{i.message}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <div className="mc-field">
          <label className="mc-field-label" htmlFor="bs-nm">Name</label>
          <input id="bs-nm" className="mc-input" value={n.name} maxLength={60} onChange={(e) => edit((node) => { node.name = e.target.value; })} disabled={readOnly} aria-invalid={!n.name.trim() || undefined} />
          {!n.name.trim() && <span className="mc-err-msg">Enter a name.</span>}
        </div>

        {n.type === "action" ? (
          <>
            <fieldset className="bs-br bs-br--other">
              <legend className="mc-field-label">Changes to the record</legend>
              <p className="mc-caption">A value copied from the file or a record is skipped when it is empty, so the record keeps its own value.</p>
              {n.acts.map((a, j) => {
                const setA = (fn) => edit((node) => fn(node.acts[j]));
                const fromSides = ctx.cot ? ["value", "cot"] : ["value", "file", ...matchedSides];
                return (
                  <div className="bs-act" key={a.id || j}>
                    <div className="mc-field bs-cond-full">
                      <label className="mc-field-label" htmlFor={`af-${j}`}>Set this field</label>
                      {select(`af-${j}`, a.f, ctx.cot ? [["cot", "Class of Trade"]] : ctx.fileFields.map((f) => [f, ctx.fileLabel[f]]), (v) => setA((x) => { x.f = v; }), "Choose a field")}
                    </div>
                    <div className="mc-field">
                      <label className="mc-field-label" htmlFor={`as-${j}`}>To</label>
                      {select(`as-${j}`, a.from.s, fromSides.map((s) => [s, sideLabel(ctx, n, s)]), (v) => setA((x) => { x.from = { s: v, f: "", v: "" }; }))}
                    </div>
                    {a.from.s === "value" ? (
                      <div className="mc-field">
                        <label className="mc-field-label" htmlFor={`av-${j}`}>Value</label>
                        <input id={`av-${j}`} className="mc-input" value={a.from.v} onChange={(e) => setA((x) => { x.from.v = e.target.value; })} disabled={readOnly} list={ctx.cot ? "bs-cot-classes" : undefined} />
                      </div>
                    ) : (
                      <div className="mc-field">
                        <label className="mc-field-label" htmlFor={`ag-${j}`}>Field</label>
                        {select(`ag-${j}`, a.from.f, fieldOptions(a.from, false), (v) => setA((x) => { x.from.f = v; }), "Choose a field")}
                      </div>
                    )}
                    {!readOnly && (
                      <button type="button" className="mc-icon-btn bs-cond-rm" onClick={() => edit((node) => node.acts.splice(j, 1))} aria-label={`Remove change ${j + 1}`}>
                        <X size={16} />
                      </button>
                    )}
                  </div>
                );
              })}
              {!readOnly && (
                <button type="button" className="mc-btn mc-btn-secondary mc-btn-sm bs-self-start" onClick={() => edit((node) => node.acts.push({ id: newId("a"), f: ctx.cot ? "cot" : "", from: { s: "value", f: "", v: "" } }))}>
                  <Plus size={14} /> Add a change
                </button>
              )}
            </fieldset>
            <div className="mc-field">
              <label className="mc-field-label" htmlFor="bs-note">
                Note for the analyst <span className="mc-caption">(optional)</span>
              </label>
              <textarea id="bs-note" className="mc-input" rows={2} value={n.note} onChange={(e) => edit((node) => { node.note = e.target.value; })} disabled={readOnly} />
            </div>
            {n.then && thenText(n.then)}
          </>
        ) : (
          <>
            {ctx.cot ? (
              <p className="mc-caption">Conditions compare the Class of Trade each source gives, after value mapping, and what they add up to.</p>
            ) : (
              <div className="mc-field">
                <label className="mc-field-label" htmlFor="bs-src">Look up records in</label>
                <select
                  id="bs-src"
                  className="mc-input"
                  value={n.src}
                  disabled={readOnly}
                  onChange={(e) =>
                    edit((node) => {
                      node.src = e.target.value;
                      if (!node.src) {
                        node.branches.forEach((b) =>
                          b.conds.forEach((c) => {
                            if (c.l.s === "rec") c.l = { s: "file", f: "", v: "" };
                            if (c.r?.s === "rec") c.r = { s: "value", f: "", v: "" };
                          }),
                        );
                      }
                    })
                  }
                >
                  <option value="">Nothing: check the GPO file only</option>
                  {Object.values(ctx.sources).map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.name}
                    </option>
                  ))}
                </select>
                {n.src && <span className="mc-hint">Conditions can use &quot;Record found in {ctx.sources[n.src]?.name}&quot;. A branch is true when any record found meets it.</span>}
              </div>
            )}
            {n.src && (
              <div className="mc-field">
                <label className="mc-field-label" htmlFor="bs-multi">When two or more records meet the same branch</label>
                <select id="bs-multi" className="mc-input" value={n.multi} onChange={(e) => edit((node) => { node.multi = e.target.value; })} disabled={readOnly}>
                  <option value="first">Use the first one and follow the branch</option>
                  {tree.outcomes.map((o) => (
                    <option key={o.id} value={`out:${o.id}`}>
                      End with: {o.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="bs-and" aria-hidden="true">Branches, checked from top to bottom</div>
            {n.branches.map((b, i) => (
              <div className={`bs-br${issues.some((x) => x.branch === b.id) ? " has-error" : ""}`} key={b.id}>
                <div className="bs-brh">
                  <span className="bs-brn" aria-hidden="true">{i + 1}</span>
                  <div className="mc-field">
                    <label className="mc-field-label" htmlFor={`bn-${b.id}`}>Branch {i + 1} name</label>
                    <input id={`bn-${b.id}`} className="mc-input" value={b.name} maxLength={50} onChange={(e) => edit((node) => { node.branches[i].name = e.target.value; })} disabled={readOnly} />
                  </div>
                  <div className="mc-field bs-logic">
                    <label className="mc-field-label" htmlFor={`bl-${b.id}`}>True when</label>
                    <select id={`bl-${b.id}`} className="mc-input" value={b.logic} onChange={(e) => edit((node) => { node.branches[i].logic = e.target.value; })} disabled={readOnly}>
                      <option value="all">All conditions are met</option>
                      <option value="any">Any condition is met</option>
                    </select>
                  </div>
                </div>
                {!readOnly && (
                  <div className="bs-br-tools">
                    <button type="button" className="mc-icon-btn" disabled={i === 0} onClick={() => edit((node) => { [node.branches[i - 1], node.branches[i]] = [node.branches[i], node.branches[i - 1]]; })} aria-label={`Move branch ${i + 1} up`}>
                      <ChevronUp size={16} />
                    </button>
                    <button type="button" className="mc-icon-btn" disabled={i === n.branches.length - 1} onClick={() => edit((node) => { [node.branches[i + 1], node.branches[i]] = [node.branches[i], node.branches[i + 1]]; })} aria-label={`Move branch ${i + 1} down`}>
                      <ChevronDown size={16} />
                    </button>
                    <button type="button" className="mc-icon-btn" onClick={() => onDeleteBranch(nodeId, i)} aria-label={`Delete branch ${i + 1}`}>
                      <Trash2 size={16} />
                    </button>
                  </div>
                )}
                {b.conds.map((c, j) => (
                  <div key={c.id || j}>
                    {j > 0 && <div className="bs-and">{b.logic === "any" ? "or" : "and"}</div>}
                    {condition(i, c, j)}
                  </div>
                ))}
                {!readOnly && (
                  <button type="button" className="mc-btn mc-btn-secondary mc-btn-sm bs-self-start" onClick={() => edit((node) => node.branches[i].conds.push(defaultCond(ctx, node)))}>
                    <Plus size={14} /> Add a condition
                  </button>
                )}
                {thenText(b)}
              </div>
            ))}
            {!readOnly && (
              <button
                type="button"
                className="mc-btn mc-btn-secondary mc-btn-sm bs-self-start"
                onClick={() =>
                  edit((node, t) => {
                    const review = (t.outcomes.find((o) => o.id === "review") || t.outcomes.find((o) => o.kind === "person") || t.outcomes[0]).id;
                    node.branches.push({ id: newId("b"), name: `Branch ${node.branches.length + 1}`, logic: "all", conds: [defaultCond(ctx, node)], to: OUT(review) });
                  })
                }
              >
                <Plus size={14} /> Add a branch
              </button>
            )}
            {n.other && (
              <div className="bs-br bs-br--other">
                <div className="mc-field">
                  <label className="mc-field-label" htmlFor="bs-on">If no branch is true</label>
                  <input id="bs-on" className="mc-input" value={n.other.name} maxLength={50} onChange={(e) => edit((node) => { node.other.name = e.target.value; })} disabled={readOnly} />
                </div>
                {thenText(n.other)}
              </div>
            )}
          </>
        )}

        {!readOnly && (
          <div className="bs-ed-foot">
            <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm bs-danger" onClick={() => onDeleteNode(nodeId)}>
              <Trash2 size={15} /> Delete node
            </button>
          </div>
        )}
        <p className="mc-caption">Changes stay in the draft until you select Save draft.</p>
      </div>
    </section>
  );
}
