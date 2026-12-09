import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import FieldError from "../../common/FieldError";
import { notify } from "../../../utils/notify";

/**
 * Beside the Class of Trade tree: value mapping (a source's own names to MemCOT
 * classes) and what happens when an analyst changes the Class of Trade.
 * Props: settings { reason, approval, map }, ctx, readOnly, onChange(nextSettings)
 */
export default function CotExtras({ settings, ctx, readOnly, onChange }) {
  const sources = ctx.cotValues.filter((c) => c.is_source);
  const srcName = (k) => sources.find((s) => s.key === k)?.short.replace(" COT", "") || k;
  const [form, setForm] = useState({ src: sources[0]?.key || "", from: "", to: ctx.cotClasses[0] || "" });
  const [error, setError] = useState("");

  const add = (e) => {
    e.preventDefault();
    const from = form.from.trim();
    if (!from) return setError("Enter the value as the source writes it.");
    if (settings.map.some((m) => m.src === form.src && m.from.toLowerCase() === from.toLowerCase())) {
      return setError("This value already has a mapping for that source.");
    }
    setError("");
    onChange({ ...settings, map: [...settings.map, { src: form.src, from, to: form.to }] });
    setForm((f) => ({ ...f, from: "" }));
    notify.success("Mapping added", `${srcName(form.src)}: ${from} → ${form.to}`);
  };

  return (
    <div className="bs-cot-grid">
      <section className="mc-card">
        <div className="mc-card-head">
          <div className="mc-card-head-titles">
            <h2 className="bs-card-title">Value mapping</h2>
            <span className="mc-caption">Translate each source&apos;s own names into MemCOT classes before the tree compares them</span>
          </div>
        </div>
        <div className="mc-card-body">
          <div className="mc-table-wrap">
            <table className="mc-table bs-wrap-head">
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Source value</th>
                  <th>MemCOT Class of Trade</th>
                  <th>
                    <span className="mc-sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {settings.map.length ? (
                  settings.map.map((m, i) => (
                    <tr key={`${m.src}|${m.from}`}>
                      <td>{srcName(m.src)}</td>
                      <td className="is-wrapping">{m.from}</td>
                      <td className="is-wrapping">
                        <select
                          className="mc-input"
                          value={m.to}
                          disabled={readOnly}
                          aria-label={`MemCOT class for ${m.from}`}
                          onChange={(e) => onChange({ ...settings, map: settings.map.map((x, k) => (k === i ? { ...x, to: e.target.value } : x)) })}
                        >
                          {ctx.cotClasses.map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        {!readOnly && (
                          <button type="button" className="mc-icon-btn" aria-label={`Remove mapping for ${m.from}`} onClick={() => onChange({ ...settings, map: settings.map.filter((_, k) => k !== i) })}>
                            <Trash2 size={16} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="mc-caption">
                      No mappings yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {!readOnly && (
            <form className="bs-map-add" onSubmit={add} noValidate>
              <div className="mc-field">
                <label className="mc-field-label" htmlFor="vm-s">Source</label>
                <select id="vm-s" className="mc-input" value={form.src} onChange={(e) => setForm((f) => ({ ...f, src: e.target.value }))}>
                  {sources.map((s) => (
                    <option key={s.key} value={s.key}>
                      {srcName(s.key)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mc-field">
                <label className="mc-field-label" htmlFor="vm-f">Source value</label>
                <input id="vm-f" className="mc-input" value={form.from} onChange={(e) => setForm((f) => ({ ...f, from: e.target.value }))} placeholder="As the source writes it" aria-invalid={!!error || undefined} />
                <FieldError message={error} />
              </div>
              <div className="mc-field">
                <label className="mc-field-label" htmlFor="vm-t">MemCOT class</label>
                <select id="vm-t" className="mc-input" value={form.to} onChange={(e) => setForm((f) => ({ ...f, to: e.target.value }))}>
                  {ctx.cotClasses.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
              <button type="submit" className="mc-btn mc-btn-secondary">
                <Plus size={15} /> Add mapping
              </button>
            </form>
          )}
        </div>
      </section>
      <section className="mc-card">
        <div className="mc-card-head">
          <div className="mc-card-head-titles">
            <h2 className="bs-card-title">When an analyst changes it</h2>
            <span className="mc-caption">Applies in the review table</span>
          </div>
        </div>
        <div className="mc-card-body">
          <label className="mc-check">
            <input type="checkbox" checked={settings.reason} disabled={readOnly} onChange={(e) => onChange({ ...settings, reason: e.target.checked })} />
            <span>
              <b>An override needs a reason</b>
              <br />
              <span className="mc-caption">When the analyst picks a value other than the suggestion.</span>
            </span>
          </label>
          <label className="mc-check">
            <input type="checkbox" checked={settings.approval} disabled={readOnly} onChange={(e) => onChange({ ...settings, approval: e.target.checked })} />
            <span>
              <b>Overrides need Reviewer/Approver approval before export</b>
            </span>
          </label>
        </div>
      </section>
    </div>
  );
}
