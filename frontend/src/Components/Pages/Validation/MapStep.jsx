import { useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Copy, Loader2, RotateCcw, Wand2, XCircle } from "lucide-react";
import HelpButton from "../../common/HelpButton";
import { saveMapping } from "../../../api/validationApi";
import { errorText } from "../../../utils/errorText";
import { notify } from "../../../utils/notify";
import { plural } from "./validationData";

// mapping { field: column } <-> { column: field }
const byColumn = (mapping) => Object.fromEntries(Object.entries(mapping || {}).map(([field, col]) => [col, field]));

/**
 * Step 2: match each column in the file to a MemCOT field. Starts from the
 * suggestion made on upload (or the mapping already saved for this batch).
 */
export default function MapStep({ detail, fields, canEdit, onSaved, onBack }) {
  const { run, sample } = detail;
  const suggested = useMemo(() => byColumn(run.mapping), [run.mapping]);
  const [colMap, setColMap] = useState(suggested);
  const [showProblems, setShowProblems] = useState(false);
  const [serverErrors, setServerErrors] = useState([]);
  const [busy, setBusy] = useState(false);

  const fieldList = fields || [];
  const label = Object.fromEntries(fieldList.map((f) => [f.key, f.label]));
  const required = fieldList.filter((f) => f.requirement === "required");
  const idFields = fieldList.filter((f) => f.requirement === "id");

  const sampleOf = (col) => (sample || []).map((r) => r[col]).find((v) => v !== undefined && v !== "") || "";

  const counts = {};
  Object.values(colMap).forEach((f) => {
    if (f) counts[f] = (counts[f] || 0) + 1;
  });
  const problems = [
    ...required.filter((f) => !counts[f.key]).map((f) => `Choose the column that holds ${f.label}. It is required.`),
    ...Object.keys(counts).filter((k) => counts[k] > 1).map((k) => `${label[k]} is chosen for more than one column. Keep it on one column only.`),
    ...(idFields.length && !idFields.some((f) => counts[f.key])
      ? [`Map at least one of ${idFields.map((f) => f.label).join(", ")}.`]
      : []),
  ];
  const mappedCount = Object.values(colMap).filter(Boolean).length;

  const setField = (col, field) => {
    setColMap((m) => ({ ...m, [col]: field }));
    setServerErrors([]);
  };

  const handleConfirm = async () => {
    if (problems.length) {
      setShowProblems(true);
      document.getElementById("vr-map-problems")?.focus();
      return;
    }
    const mapping = Object.fromEntries(Object.entries(colMap).filter(([, f]) => f).map(([col, f]) => [f, col]));
    setBusy(true);
    try {
      const res = await saveMapping(run.run_id, mapping);
      const { ready_rows: ready, skipped_rows: skipped } = res.run;
      notify.success(
        `${plural(ready, "record")} ready to check`,
        skipped ? `${plural(skipped, "row")} will be skipped. The reasons are listed on the next step.` : "Every row has the required fields.",
      );
      onSaved();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setServerErrors(Array.isArray(detail?.errors) ? detail.errors : [errorText(err, "The mapping couldn't be saved.")]);
      notify.error("Mapping not saved", errorText(err, "Try again."));
    } finally {
      setBusy(false);
    }
  };

  const allProblems = showProblems ? [...problems, ...serverErrors] : serverErrors;

  return (
    <section className="mc-card">
      <div className="mc-card-head">
        <div className="mc-card-head-titles">
          <h2>
            2. Map columns <HelpButton topic="mapping" />
          </h2>
        </div>
        {canEdit && (
          <div className="mc-card-head-end">
            <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" disabled={busy} onClick={() => setColMap(suggested)}>
              <Wand2 size={16} />
              Use suggested
            </button>
            <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" disabled={busy} onClick={() => setColMap({})}>
              <RotateCcw size={16} />
              Clear all
            </button>
          </div>
        )}
      </div>
      <div className="mc-card-body">
        <div className="mc-banner mc-banner--info">
          <Check size={18} />
          <div className="mc-banner-body">
            <b>
              {mappedCount} of {run.columns.length} columns matched
            </b>
            <span>
              {run.gpo
                ? `Matched from the saved ${run.gpo} mapping, the last ${run.gpo} file, or by column name. Check them, then confirm.`
                : "Matched by column name. Check them, then confirm."}{" "}
              Columns set to &ldquo;Don&rsquo;t import&rdquo; are kept in the batch but not checked.
            </span>
          </div>
        </div>

        <p className="mc-caption">
          Required: {required.map((f) => f.label).join(", ")}
          {idFields.length ? `, plus at least one of ${idFields.map((f) => f.label).join(", ")}` : ""}.
        </p>

        {allProblems.length > 0 && (
          <div className="mc-banner mc-banner--err" role="alert" tabIndex={-1} id="vr-map-problems">
            <XCircle size={18} />
            <div className="mc-banner-body">
              <b>Fix {plural(allProblems.length, "mapping problem")} to continue</b>
              <ul className="vr-list">
                {allProblems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <div className="mc-table-wrap">
          <table className="mc-table vr-map-table">
            <caption className="mc-sr-only">Match each column in your file to a MemCOT field</caption>
            <thead>
              <tr>
                <th scope="col">Column in your file</th>
                <th scope="col">Sample value</th>
                <th scope="col">MemCOT field</th>
                <th scope="col" className="vr-col-status">Status</th>
              </tr>
            </thead>
            <tbody>
              {run.columns.map((col, i) => {
                const field = colMap[col] || "";
                const twice = field && counts[field] > 1;
                return (
                  <tr key={col}>
                    <th scope="row">{col}</th>
                    <td className="vr-sample">{sampleOf(col) || <span className="mc-caption">empty</span>}</td>
                    <td>
                      <label className="mc-sr-only" htmlFor={`vr-map-${i}`}>
                        MemCOT field for {col}
                      </label>
                      <select
                        id={`vr-map-${i}`}
                        className="mc-input"
                        value={field}
                        disabled={!canEdit || busy}
                        aria-invalid={twice || undefined}
                        onChange={(e) => setField(col, e.target.value)}
                      >
                        <option value="">Don&rsquo;t import</option>
                        {fieldList.map((f) => (
                          <option key={f.key} value={f.key}>
                            {f.label}
                            {f.requirement === "required" ? " *" : ""}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="vr-col-status">
                      {twice ? (
                        <span className="mc-chip mc-chip--err">
                          <Copy size={14} />
                          Used twice
                        </span>
                      ) : field ? (
                        <span className="mc-chip mc-chip--ok">
                          <Check size={14} />
                          Mapped
                        </span>
                      ) : (
                        <span className="mc-caption">Not imported</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mc-caption">* Required field</p>
        {!canEdit && (
          <div className="mc-banner mc-banner--warn">
            <AlertTriangle size={18} />
            <div className="mc-banner-body">
              <b>View only</b>
              <span>Your role can see this batch but not change its mapping or run it.</span>
            </div>
          </div>
        )}
      </div>
      <div className="vr-card-foot">
        <button type="button" className="mc-btn mc-btn-secondary vr-foot-start" disabled={busy} onClick={onBack}>
          <ArrowLeft size={18} />
          {run.status === "Mapped" ? "Back to run checks" : "Upload a different file"}
        </button>
        {canEdit && (
          <button type="button" className="mc-btn mc-btn-primary" disabled={busy} onClick={handleConfirm}>
            {busy && <Loader2 size={18} className="vr-spin" />}
            {busy ? "Reading records…" : "Confirm mapping"}
            {!busy && <ArrowRight size={18} />}
          </button>
        )}
      </div>
    </section>
  );
}
