import { Plus, Trash2 } from "lucide-react";
import AppModal from "../../common/AppModal";
import { EMPTY, exitsOf, newId } from "./treeModel";
import { notify } from "../../../utils/notify";

/**
 * Outcomes of a tree. Built-in ones can be renamed and recoloured; your own can be
 * added and removed. Every change applies to the draft tree at once.
 * Props: tree, ctx, readOnly, onChange(fn), onClose
 */
export default function OutcomesModal({ tree, ctx, readOnly, onChange, onClose }) {
  const set = (i, field, value) => onChange((t) => { t.outcomes[i][field] = value; });

  const add = () =>
    onChange((t) => {
      t.outcomes.push({ id: newId("o"), name: `New outcome ${t.outcomes.filter((o) => !o.builtin).length + 1}`, color: "info", kind: "person", desc: "" });
    });

  const remove = (i) => {
    const o = tree.outcomes[i];
    const used = Object.values(tree.nodes).filter(
      (n) => exitsOf(n).some((b) => b.to.t === "out" && b.to.id === o.id) || n.multi === `out:${o.id}`,
    ).length;
    onChange((t) => {
      const review = (t.outcomes.find((x) => x.id === "review") || t.outcomes.find((x) => x.builtin && x.kind === "person"))?.id;
      t.outcomes = t.outcomes.filter((x) => x.id !== o.id);
      Object.values(t.nodes).forEach((n) => {
        exitsOf(n).forEach((b) => {
          if (b.to.t === "out" && b.to.id === o.id) b.to = EMPTY();
        });
        if (n.multi === `out:${o.id}`) n.multi = review ? `out:${review}` : "first";
      });
    });
    notify.info(`${o.name} removed`, used ? `${used} route${used > 1 ? "s" : ""} that ended there need a new end.` : "");
  };

  return (
    <AppModal
      title="Outcomes"
      wide
      onClose={onClose}
      footer={
        <button type="button" className="mc-btn mc-btn-primary" onClick={onClose}>
          Done
        </button>
      }
    >
      <div className="bs-outcomes">
        <p className="mc-caption">
          Built-in outcomes can be renamed and recoloured. Your own outcomes can be added and removed. &quot;Counts as&quot; tells MemCOT how to treat the record in the batch.
        </p>
        <div className="mc-table-wrap">
          <table className="mc-table bs-otbl">
            <thead>
              <tr>
                <th>Name</th>
                <th>Colour</th>
                <th>Counts as</th>
                <th>What it means</th>
                <th>
                  <span className="mc-sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {tree.outcomes.map((o, i) => (
                <tr key={o.id}>
                  <td className="is-wrapping">
                    <input className="mc-input" value={o.name} maxLength={40} onChange={(e) => set(i, "name", e.target.value)} disabled={readOnly} aria-label="Outcome name" />
                  </td>
                  <td className="is-wrapping">
                    <div className="bs-color">
                      <span className={`bs-dot bs-dot--${o.color}`} aria-hidden="true" />
                      <select className="mc-input" value={o.color} onChange={(e) => set(i, "color", e.target.value)} disabled={readOnly} aria-label={`Colour of ${o.name}`}>
                        {ctx.colors.map((c) => (
                          <option key={c.key} value={c.key}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </td>
                  <td className="is-wrapping">
                    {o.builtin ? (
                      <span className="mc-caption">{ctx.kinds.find((k) => k.key === o.kind)?.label}</span>
                    ) : (
                      <select className="mc-input" value={o.kind} onChange={(e) => set(i, "kind", e.target.value)} disabled={readOnly} aria-label={`${o.name} counts as`}>
                        {ctx.kinds.map((k) => (
                          <option key={k.key} value={k.key}>
                            {k.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td className="is-wrapping">
                    <input className="mc-input" value={o.desc || ""} maxLength={200} onChange={(e) => set(i, "desc", e.target.value)} disabled={readOnly} aria-label={`What ${o.name} means`} />
                  </td>
                  <td>
                    {o.builtin ? (
                      <span className="mc-chip mc-chip--neutral">Built-in</span>
                    ) : (
                      !readOnly && (
                        <button type="button" className="mc-icon-btn" onClick={() => remove(i)} aria-label={`Remove ${o.name}`}>
                          <Trash2 size={16} />
                        </button>
                      )
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!readOnly && (
          <button type="button" className="mc-btn mc-btn-secondary mc-btn-sm bs-self-start" onClick={add}>
            <Plus size={14} /> Add an outcome
          </button>
        )}
      </div>
    </AppModal>
  );
}
