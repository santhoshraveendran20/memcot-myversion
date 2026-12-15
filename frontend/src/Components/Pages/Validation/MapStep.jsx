import { useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, CheckCircle2, Copy, Info, Loader2, RotateCcw, Save, Wand2, XCircle } from "lucide-react";
import ConfirmModal from "../../common/ConfirmModal";
import Dropdown from "../../common/Dropdown";
import HelpButton from "../../common/HelpButton";
import { saveGpoMapping, saveMapping } from "../../../api/validationApi";
import { errorText } from "../../../utils/errorText";
import { notify } from "../../../utils/notify";
import { plural } from "./validationData";
import "./MapStep.css";

const byColumn = (mapping) => Object.fromEntries(Object.entries(mapping || {}).map(([field, col]) => [col, field]));

export default function MapStep({ detail, fields, canEdit, onSaved, onBack }) {
  const { run, sample } = detail;
  const hints = detail.mapping_hints || { by_name: {}, saved: {}, saved_total: 0 };
  const [colMap, setColMap] = useState(() => byColumn(run.mapping));
  const [edited, setEdited] = useState(false);
  const [showProblems, setShowProblems] = useState(false);
  const [serverErrors, setServerErrors] = useState([]);
  const [busy, setBusy] = useState("");
  const [confirmBack, setConfirmBack] = useState(false);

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
    setEdited(true);
    setServerErrors([]);
  };

  const fieldMapping = () => Object.fromEntries(Object.entries(colMap).filter(([, f]) => f).map(([col, f]) => [f, col]));

  const showFirstProblem = () => {
    setShowProblems(true);
    setTimeout(() => document.getElementById("vr-map-problems")?.focus(), 0);
  };

  const matchByName = () => {
    const next = byColumn(hints.by_name);
    setColMap(next);
    setEdited(true);
    setServerErrors([]);
    notify.success("Columns matched by name", `${plural(Object.keys(next).length, "column")} matched. No field is used twice.`);
  };

  const clearAll = () => {
    setColMap({});
    setEdited(true);
    setServerErrors([]);
    notify.info("All columns cleared", "Choose a field for each column you need, or select Match by name.");
  };

  const handleSaveGpo = async () => {
    if (problems.length) {
      showFirstProblem();
      notify.error("Mapping not saved", "Fix the mapping problems first.");
      return;
    }
    setBusy("save");
    try {
      await saveGpoMapping(run.run_id, fieldMapping());
      notify.success(`Mapping saved for ${run.gpo}`, "It will be applied to future files from this GPO.");
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setServerErrors(Array.isArray(detail?.errors) ? detail.errors : []);
      notify.error("Mapping not saved", errorText(err, "Try again."));
    } finally {
      setBusy("");
    }
  };

  const handleConfirm = async () => {
    if (problems.length) {
      showFirstProblem();
      notify.error("Mapping has problems", "Fix the highlighted columns to continue.");
      return;
    }
    const mapping = fieldMapping();
    setBusy("confirm");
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
      setBusy("");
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
            <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" disabled={!!busy} onClick={matchByName}>
              <Wand2 size={16} />
              Match by name
            </button>
            <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" disabled={!!busy} onClick={clearAll}>
              <RotateCcw size={16} />
              Clear all
            </button>
          </div>
        )}
      </div>
      <div className="mc-card-body">
        {!edited &&
          (hints.saved_total > 0 ? (
            <div className="mc-banner mc-banner--ok">
              <CheckCircle2 size={18} />
              <div className="mc-banner-body">
                <b>{run.gpo} saved mapping applied</b>
                <span>
                  {mappedCount} of {run.columns.length} columns matched. Columns MemCOT doesn&rsquo;t need are set to
                  &ldquo;Don&rsquo;t import&rdquo;.
                </span>
              </div>
            </div>
          ) : run.gpo ? (
            <div className="mc-banner mc-banner--warn">
              <AlertTriangle size={18} />
              <div className="mc-banner-body">
                <b>No saved mapping for {run.gpo} yet</b>
                <span>We matched {plural(mappedCount, "column")} by name. Check them, then select Save mapping so next time is automatic.</span>
              </div>
            </div>
          ) : (
            <div className="mc-banner mc-banner--info">
              <Info size={18} />
              <div className="mc-banner-body">
                <b>{mappedCount} of {run.columns.length} columns matched by name</b>
                <span>Check them, then confirm. Columns set to &ldquo;Don&rsquo;t import&rdquo; are kept in the batch but not checked.</span>
              </div>
            </div>
          ))}

        <p className="mc-caption">
          Required fields:{" "}
          {required.map((f, i) => (
            <span key={f.key}>
              {i > 0 && ", "}
              <b>{f.label}</b>
            </span>
          ))}
          {idFields.length > 0 && (
            <>
              , plus at least one of{" "}
              {idFields.map((f, i) => (
                <span key={f.key}>
                  {i > 0 && ", "}
                  <b>{f.label}</b>
                </span>
              ))}
            </>
          )}
          .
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
                      <Dropdown
                        id={`vr-map-${i}`}
                        size="sm"
                        value={field}
                        disabled={!canEdit || !!busy}
                        invalid={!!twice}
                        onChange={(v) => setField(col, v)}
                        options={[
                          { value: "", label: "Don\u2019t import" },
                          ...fieldList.map((f) => ({ value: f.key, label: `${f.label}${f.requirement === "required" ? " *" : ""}` })),
                        ]}
                      />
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
        <button
          type="button"
          className="mc-btn mc-btn-secondary vr-foot-start"
          disabled={!!busy}
          onClick={() => (run.status === "Mapped" ? onBack() : setConfirmBack(true))}
        >
          <ArrowLeft size={18} />
          {run.status === "Mapped" ? "Back to run checks" : "Back"}
        </button>
        {canEdit && run.gpo && (
          <button type="button" className="mc-btn mc-btn-secondary" disabled={!!busy} onClick={handleSaveGpo}>
            {busy === "save" ? <Loader2 size={18} className="vr-spin" /> : <Save size={18} />}
            Save mapping for {run.gpo}
          </button>
        )}
        {canEdit && (
          <button type="button" className="mc-btn mc-btn-primary" disabled={!!busy} onClick={handleConfirm}>
            {busy === "confirm" && <Loader2 size={18} className="vr-spin" />}
            {busy === "confirm" ? "Reading records…" : "Confirm mapping"}
            {busy !== "confirm" && <ArrowRight size={18} />}
          </button>
        )}
      </div>

      {confirmBack && (
        <ConfirmModal
          title="Go back to upload?"
          message={`Batch ${run.run_id} is kept. You can choose a different file there.`}
          confirmLabel="Go back"
          onClose={() => setConfirmBack(false)}
          onConfirm={() => {
            setConfirmBack(false);
            onBack();
          }}
        />
      )}
    </section>
  );
}
