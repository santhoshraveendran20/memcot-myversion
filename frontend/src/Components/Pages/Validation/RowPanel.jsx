import { useEffect, useMemo, useRef } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, X, XCircle } from "lucide-react";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import { buildCtx } from "../BusinessSetup/treeModel";
import { useRow, useValidationCatalog } from "./actions";
import { COMPARE_FIELDS, SOURCE_ORDER, differs, outcomeChip } from "./validationData";
import { CotDecision, Outcome, Trace } from "./TraceView";

/**
 * Side panel for one row: the GPO file next to each matched source record, then
 * every rule the record went through, and the Class of Trade decision.
 */
export default function RowPanel({ runId, rowNo, outcomes, position, onPrev, onNext, onClose }) {
  const { data: row, isLoading, isError } = useRow(runId, rowNo);
  const { data: catalog } = useValidationCatalog();
  const headingRef = useRef(null);
  const ctxMatch = useMemo(() => (catalog ? buildCtx(catalog, "match") : null), [catalog]);
  const ctxCot = useMemo(() => (catalog ? buildCtx(catalog, "cot") : null), [catalog]);

  useEffect(() => {
    headingRef.current?.focus();
  }, [rowNo]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const sources = Object.fromEntries((catalog?.sources || []).map((s) => [s.key, s]));
  const sourceName = (k) => sources[k]?.name || k;
  const fieldLabel = (f) => ctxMatch?.fileLabel[f] || (f === "cot" ? "Class of Trade" : f);
  const matchedKeys = row ? SOURCE_ORDER.filter((k) => row.matched[k]).concat(Object.keys(row.matched).filter((k) => !SOURCE_ORDER.includes(k))) : [];
  const cot = row?.trace?.cot;

  const renderBody = () => {
    if (isLoading || !ctxMatch) return <LoadingSkeleton rows={8} />;
    if (isError || !row) {
      return (
        <div className="mc-banner mc-banner--err" role="alert">
          <XCircle size={18} />
          <div className="mc-banner-body">
            <b>This row couldn&rsquo;t be loaded</b>
            <span>Close the panel and try again.</span>
          </div>
        </div>
      );
    }
    return (
      <>
        {row.status === "Skipped" && (
          <div className="mc-banner mc-banner--warn">
            <AlertTriangle size={18} />
            <div className="mc-banner-body">
              <b>Skipped, not checked</b>
              <span>{row.skip_reason}</span>
            </div>
          </div>
        )}
        {row.error && (
          <div className="mc-banner mc-banner--err">
            <XCircle size={18} />
            <div className="mc-banner-body">
              <b>The rules couldn&rsquo;t finish for this row</b>
              <span>{row.error}</span>
            </div>
          </div>
        )}

        <section className="vr-panel-section" aria-labelledby="vr-cmp">
          <h3 id="vr-cmp">GPO file and the records found</h3>
          {matchedKeys.length === 0 && row.status === "Done" && (
            <p className="mc-caption">No record was matched in any source.</p>
          )}
          <div className="mc-table-wrap">
            <table className="mc-table vr-compare">
              <caption className="mc-sr-only">GPO file values next to each matched source record</caption>
              <thead>
                <tr>
                  <th scope="col">Field</th>
                  <th scope="col">GPO file</th>
                  {matchedKeys.map((k) => (
                    <th scope="col" key={k}>
                      {sourceName(k)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">ID</th>
                  <td className="is-wrapping">
                    {matchedKeys.length ? <span className="mc-caption">see each source</span> : row.input.hin || row.input.dea || row.input.b340 || "—"}
                  </td>
                  {matchedKeys.map((k) => {
                    const fileId = row.input[sources[k]?.file_field];
                    const recId = row.matched[k].id;
                    return (
                      <td key={k} className={`is-wrapping ${differs(fileId, recId) ? "vr-diff" : ""}`}>
                        {recId || "—"}
                        <span className="mc-caption vr-cell-note">
                          {sources[k]?.id_label}
                          {differs(fileId, recId) ? ` · file has ${fileId}` : ""}
                        </span>
                      </td>
                    );
                  })}
                </tr>
                {COMPARE_FIELDS.map(([ff, rf]) => (
                  <tr key={ff}>
                    <th scope="row">{fieldLabel(ff)}</th>
                    <td className="is-wrapping">{row.input[ff] || "—"}</td>
                    {matchedKeys.map((k) => {
                      const v = row.matched[k][rf];
                      return (
                        <td key={k} className={`is-wrapping ${differs(row.input[ff], v) ? "vr-diff" : ""}`}>
                          {v || "—"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {matchedKeys.length > 0 && <p className="mc-caption">Highlighted values differ from the GPO file.</p>}
        </section>

        {row.trace?.match && (
          <section className="vr-panel-section" aria-labelledby="vr-how">
            <h3 id="vr-how">How the decision tree decided</h3>
            <Trace steps={row.trace.match} ctx={ctxMatch} outcomes={outcomes.match} sourceName={sourceName} fieldLabel={fieldLabel} />
            <p className="vr-result">
              Result: <Outcome outcome={row.match} />
            </p>
          </section>
        )}

        {row.status === "Done" && (
          <section className="vr-panel-section" aria-labelledby="vr-cot">
            <h3 id="vr-cot">Class of Trade</h3>
            {cot ? (
              <>
                <CotDecision cot={cot} ctx={ctxCot} outcomes={outcomes.cot} sourceName={sourceName} fieldLabel={fieldLabel} />
                <p className="vr-result">
                  Result: <Outcome outcome={row.cot.outcome} />
                  {row.cot.value && (
                    <>
                      {" "}
                      Class of Trade <b>{row.cot.value}</b>
                    </>
                  )}
                </p>
              </>
            ) : (
              <p className="mc-caption">Not checked, because no source record was matched for this member.</p>
            )}
          </section>
        )}

        {row.trace?.notes?.length > 0 && (
          <section className="vr-panel-section" aria-labelledby="vr-notes">
            <h3 id="vr-notes">Notes from the rules</h3>
            <ul className="vr-list">
              {row.trace.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </section>
        )}
      </>
    );
  };

  return (
    <aside className="vr-panel" role="dialog" aria-modal="false" aria-labelledby="vr-panel-title">
      <div className="vr-panel-head">
        <div className="vr-panel-titles">
          <span className="mc-caption">
            Row {rowNo}
            {position ? ` · ${position}` : ""}
          </span>
          <h2 id="vr-panel-title" ref={headingRef} tabIndex={-1}>
            {row?.input?.name || (isLoading ? "Loading…" : "Unnamed record")}
          </h2>
          {row && row.status === "Done" && (
            <div className="vr-panel-chips">
              <Outcome outcome={row.match} />
              {row.cot.outcome && (
                <span className={`mc-chip ${outcomeChip(row.cot.outcome)}`}>
                  COT: {row.cot.value || row.cot.outcome.name}
                </span>
              )}
            </div>
          )}
        </div>
        <div className="vr-panel-actions">
          <button type="button" className="mc-icon-btn" aria-label="Previous row" disabled={!onPrev} onClick={onPrev}>
            <ChevronLeft size={18} />
          </button>
          <button type="button" className="mc-icon-btn" aria-label="Next row" disabled={!onNext} onClick={onNext}>
            <ChevronRight size={18} />
          </button>
          <button type="button" className="mc-icon-btn" aria-label="Close the row panel" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
      </div>
      <div className="vr-panel-body">{renderBody()}</div>
    </aside>
  );
}
