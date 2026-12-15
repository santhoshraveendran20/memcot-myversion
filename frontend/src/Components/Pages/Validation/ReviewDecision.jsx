import { useEffect, useId, useRef, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import Dropdown from "../../common/Dropdown";
import { formatDateTime } from "../../../utils/formatDate";
import { notify } from "../../../utils/notify";
import { COMMENT_MIN, STATUS_CHIP, itemStatus, needsComment, optionOf, snapshot } from "./reviewItems";

const LABELS = { id: "ID", cid: "Customer ID", hin: "HIN", dea: "DEA", b340: "340B ID", name: "Name", street: "Street", city: "City", state: "State", zip: "ZIP", cot: "Class of Trade", status: "Status" };
const label = (k) => LABELS[k] || k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const RADIO_MAX = 6;

function MatchCompare({ item }) {
  const cands = item.candidates || [];
  if (!cands.length) {
    return (
      <p className="mc-caption">
        {item.source} returned no record close enough to compare. The file has {item.id_label} <b>{item.file}</b>.
      </p>
    );
  }
  const fields = [...new Set(cands.flatMap((c) => Object.keys(c.fields)))].filter((k) => k !== "id");
  const fileOf = (k) => item.input?.[k] || "";
  return (
    <div className="mc-table-wrap">
      <table className="mc-table vr-cmp">
        <caption className="mc-sr-only">Your file compared with the {item.source} records</caption>
        <thead>
          <tr>
            <th scope="col">Field</th>
            <th scope="col">Your file</th>
            {cands.map((c, i) => (
              <th scope="col" key={c.id}>
                {item.source} {i === 0 ? "· top match" : `· match ${i + 1}`}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{item.id_label}</th>
            <td>{item.file}</td>
            {cands.map((c) => (
              <td key={c.id}>
                <b>{c.id}</b>
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">Match score</th>
            <td>—</td>
            {cands.map((c) => (
              <td key={c.id}>{c.score !== null && c.score !== undefined ? `${c.score}%` : "—"}</td>
            ))}
          </tr>
          {fields.map((k) => (
            <tr key={k}>
              <th scope="row">{label(k)}</th>
              <td>{fileOf(k) || <span className="mc-caption">empty</span>}</td>
              {cands.map((c) => {
                const v = c.fields[k] ?? "";
                const diff = fileOf(k) && v && String(v).toLowerCase() !== String(fileOf(k)).toLowerCase();
                return (
                  <td key={c.id} className={diff ? "vr-cmp-diff" : undefined}>
                    {v || <span className="mc-caption">empty</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CotCompare({ item }) {
  return (
    <div className="mc-table-wrap">
      <table className="mc-table vr-cmp">
        <caption className="mc-sr-only">Class of Trade from each source</caption>
        <thead>
          <tr>
            <th scope="col">Source</th>
            <th scope="col">Class of Trade</th>
          </tr>
        </thead>
        <tbody>
          {item.sources.map((s) => (
            <tr key={s.key}>
              <th scope="row">{s.label}</th>
              <td>
                {s.value || <span className="mc-caption">No value</span>}
                {s.value && item.cot_suggest && s.value.toLowerCase() === item.cot_suggest.toLowerCase() && (
                  <span className="mc-chip mc-chip--ok vr-cmp-chip">Suggested</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LinkCompare({ item }) {
  return (
    <div className="mc-table-wrap">
      <table className="mc-table vr-cmp">
        <caption className="mc-sr-only">Parent links in the file</caption>
        <thead>
          <tr>
            <th scope="col">Row</th>
            <th scope="col">Parent</th>
            <th scope="col">Child</th>
            <th scope="col">From</th>
            <th scope="col">To</th>
          </tr>
        </thead>
        <tbody>
          {item.links.map((l) => (
            <tr key={`${l.row}-${l.parent_id}`}>
              <td>{l.row}</td>
              <td>{l.parent}</td>
              <td>{l.child}</td>
              <td>{l.from || "—"}</td>
              <td>{l.to || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DecisionCard({ item, canDecide, busy, onDecide, heading = true }) {
  const uid = useId();
  const [v, setV] = useState(item.decision?.v || "");
  const [comment, setComment] = useState(item.decision?.comment ?? item.comment ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const saveRef = useRef(null);
  const decided = !!item.decision;

  const refocus = () =>
    setTimeout(() => {
      if (!document.activeElement || document.activeElement === document.body) saveRef.current?.focus();
    }, 0);
  const status = itemStatus(item);
  const required = needsComment(item, v);

  useEffect(() => {
    setV(item.decision?.v || "");
    setComment(item.decision?.comment ?? item.comment ?? "");
    setError("");
  }, [item.decision, item.comment]);

  const save = async () => {
    const text = comment.trim();
    if (!v) return setError("Choose a decision.");
    if (required && text.length < COMMENT_MIN) return setError(`This decision needs a comment of at least ${COMMENT_MIN} characters.`);
    setSaving(true);
    try {
      const res = await onDecide([{ id: item.id, v, comment: text }], null, { items: [snapshot(item)], desc: `${item.record}: ${optionOf(item, v)?.label}` });
      if (res) notify.success("Decision saved", `${item.record} · ${optionOf(item, v)?.label}`);
    } finally {
      setSaving(false);
      refocus();
    }
    return undefined;
  };

  const clear = async () => {
    setSaving(true);
    try {
      const res = await onDecide([{ id: item.id, v: null }], null, { items: [snapshot(item)], desc: `cleared ${item.record}` });
      if (res) notify.info("Decision cleared", `${item.record} · ${item.check_name} needs a decision again.`);
    } finally {
      setSaving(false);
      refocus();
    }
  };

  const options = item.options.map((o) => ({ value: o.v, label: o.label }));

  return (
    <section className={`vr-dcard ${decided ? "is-done" : ""}`} aria-labelledby={`${uid}-h`}>
      <div className="vr-dcard-h">
        {heading ? <h3 id={`${uid}-h`}>{item.check_name}</h3> : <span id={`${uid}-h`} className="mc-sr-only">{item.check_name}</span>}
        <span className={`mc-chip ${STATUS_CHIP[status]}`}>{status}</span>
      </div>
      <p className="vr-dcard-why">{item.why}</p>
      {item.kind === "match" && <MatchCompare item={item} />}
      {item.kind === "cot" && <CotCompare item={item} />}
      {(item.kind === "link" || item.kind === "choice") && <LinkCompare item={item} />}

      {canDecide ? (
        <>
          {options.length <= RADIO_MAX ? (
            <fieldset className="vr-dcard-opts">
              <legend className="mc-field-label">Decision</legend>
              {item.options.map((o) => (
                <label key={o.v} className={`vr-dopt ${v === o.v ? "is-on" : ""}`}>
                  <input
                    type="radio"
                    name={`${uid}-dec`}
                    value={o.v}
                    checked={v === o.v}
                    disabled={saving || busy}
                    onChange={() => {
                      setV(o.v);
                      setError("");
                    }}
                  />
                  <span>
                    {o.label}
                    {o.comment && <span className="mc-caption"> · needs a comment</span>}
                  </span>
                </label>
              ))}
            </fieldset>
          ) : (
            <div className="mc-field">
              <label className="mc-field-label" htmlFor={`${uid}-dd`}>
                Decision
              </label>
              <Dropdown
                id={`${uid}-dd`}
                value={v}
                placeholder="Choose a decision…"
                options={options}
                disabled={saving || busy}
                onChange={(next) => {
                  setV(next);
                  setError("");
                }}
              />
            </div>
          )}
          <div className="mc-field">
            <label className="mc-field-label" htmlFor={`${uid}-c`}>
              Comment {required ? <span className="mc-req">*</span> : "(optional)"}
            </label>
            <textarea
              id={`${uid}-c`}
              className="mc-input vr-dcard-text"
              rows={2}
              maxLength={300}
              value={comment}
              disabled={saving || busy}
              placeholder={required ? `Required, ${COMMENT_MIN}+ characters` : "Add a comment"}
              onChange={(e) => {
                setComment(e.target.value);
                setError("");
              }}
            />
          </div>
          {error && (
            <p className="mc-err-msg" role="alert">
              {error}
            </p>
          )}
          <div className="vr-dcard-foot">
            {decided && (
              <span className="mc-caption vr-foot-start">
                Decided by {item.decision.by} · {formatDateTime(item.decision.at)}
              </span>
            )}
            {decided && (
              <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" disabled={saving || busy} onClick={clear}>
                <X size={16} />
                Clear decision
              </button>
            )}
            <button ref={saveRef} type="button" className="mc-btn mc-btn-primary mc-btn-sm" disabled={saving || busy} onClick={save}>
              {saving ? <Loader2 size={16} className="vr-spin" /> : <Check size={16} />}
              {decided ? "Save changes" : "Save decision"}
            </button>
          </div>
        </>
      ) : (
        <p className="mc-caption">
          {decided
            ? `${item.decision.label}${item.decision.comment ? ` — ${item.decision.comment}` : ""} · ${item.decision.by}`
            : "Waiting for a decision."}
        </p>
      )}
    </section>
  );
}
