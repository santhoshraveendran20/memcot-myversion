import { useMemo } from "react";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import { buildCtx } from "../BusinessSetup/treeModel";
import { useValidationCatalog } from "./actions";
import { CotDecision, Outcome, Trace } from "./TraceView";
import { TAG_CHIP, differs, plural, scoreBand } from "./validationData";

const SOURCE_CHIP = {
  Matched: "mc-chip--ok",
  "Not matched": "mc-chip--warn",
  "Not found": "mc-chip--neutral",
  "Not checked": "mc-chip--neutral",
};

export const Score = ({ value }) =>
  value === null || value === undefined ? null : <span className={`vr-sim vr-sim--${scoreBand(value)}`}>{value}%</span>;

export function RuleText({ rule }) {
  if (!rule) return <span className="mc-caption">—</span>;
  return (
    <span className="vr-rule">
      <span>
        {rule.node} › {rule.branch}
      </span>
      <Score value={rule.score} />
    </span>
  );
}

export function ResultTags({ row }) {
  return (
    <span className="vr-tags">
      <span className={`mc-chip ${TAG_CHIP[row.tag] || "mc-chip--neutral"}`}>{row.tag}</span>
      {row.changed && <span className="mc-chip mc-chip--info">Changed by the rules</span>}
    </span>
  );
}

function DecisionBanner({ row }) {
  if (row.tag === "Needs review") {
    return (
      <div className="mc-banner mc-banner--warn">
        <AlertTriangle size={18} />
        <div className="mc-banner-body">
          <b>Why it needs review</b>
          <ul className="vr-why">
            {row.why.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      </div>
    );
  }
  if (row.tag === "No action needed") {
    return (
      <div className="mc-banner mc-banner--ok">
        <CheckCircle2 size={18} />
        <div className="mc-banner-body">
          <b>No action needed</b>
          <span>The decision tree accepted this record. No one needs to check it.</span>
        </div>
      </div>
    );
  }
  if (row.status === "Skipped") {
    return (
      <div className="mc-banner mc-banner--warn">
        <AlertTriangle size={18} />
        <div className="mc-banner-body">
          <b>Skipped, not checked</b>
          <span>{row.skip_reason}</span>
        </div>
      </div>
    );
  }
  if (row.status === "Error") {
    return (
      <div className="mc-banner mc-banner--err">
        <XCircle size={18} />
        <div className="mc-banner-body">
          <b>The rules couldn&rsquo;t finish for this record</b>
          <span>{row.error}</span>
        </div>
      </div>
    );
  }
  return (
    <div className="mc-banner mc-banner--info">
      <Info size={18} />
      <div className="mc-banner-body">
        <b>Not checked yet</b>
        <span>This record is checked when the batch runs.</span>
      </div>
    </div>
  );
}

function SourcesTable({ row, fieldLabel }) {
  return (
    <div className="mc-table-wrap">
      <table className="mc-table vr-sources">
        <caption className="mc-sr-only">What each source returned for this record</caption>
        <thead>
          <tr>
            <th scope="col" className="vr-col-src">Source</th>
            <th scope="col" className="vr-col-srcst">Status</th>
            <th scope="col">Value found</th>
            <th scope="col" className="vr-col-pct">Match %</th>
            <th scope="col">Details</th>
          </tr>
        </thead>
        <tbody>
          {row.sources.map((s) => {
            const fileId = s.file_field ? row.input[s.file_field] : "";
            const rec = s.record;
            const address = rec ? [rec.street, rec.city, [rec.state, rec.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "";
            return (
              <tr key={s.key}>
                <th scope="row">{s.name}</th>
                <td>
                  <span className={`mc-chip ${SOURCE_CHIP[s.status]}`}>{s.status}</span>
                </td>
                <td className="is-wrapping">
                  {rec ? (
                    <>
                      <b>{rec.id || "—"}</b>
                      {rec.name && <span className="mc-caption vr-cell-note">{rec.name}</span>}
                    </>
                  ) : (
                    <span className="mc-caption">—</span>
                  )}
                </td>
                <td>{s.score !== null ? <Score value={s.score} /> : <span className="mc-caption">—</span>}</td>
                <td className="is-wrapping">
                  {rec ? (
                    <>
                      {address || <span className="mc-caption">No address</span>}
                      {differs(fileId, rec.id) && (
                        <span className="mc-caption vr-cell-note">
                          File had {fieldLabel(s.file_field)} {fileId}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="mc-caption">
                      {s.status === "Not matched"
                        ? `${plural(s.found, "record")} found, none passed the rules`
                        : s.status === "Not found"
                          ? "No record found"
                          : "The rules didn't use this source"}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Everything about one record: the decision and why, what each source returned,
 * the GPO file values, Class of Trade, and the route through the decision tree.
 * Used by the record page (new tab) and the Data tab's One record view.
 */
export default function RecordDetail({ run, row, outcomes, headingLevel = 2 }) {
  const { data: catalog } = useValidationCatalog();
  const ctxMatch = useMemo(() => (catalog ? buildCtx(catalog, "match") : null), [catalog]);
  const ctxCot = useMemo(() => (catalog ? buildCtx(catalog, "cot") : null), [catalog]);
  if (!ctxMatch) return <LoadingSkeleton rows={8} />;

  const H = `h${headingLevel}`;
  const S = `h${headingLevel + 1}`;
  const sourceName = (k) => catalog.sources.find((s) => s.key === k)?.name || k;
  const fieldLabel = (f) => ctxMatch.fileLabel[f] || (f === "cot" ? "Class of Trade" : f);
  const mapped = Object.entries(run.mapping || {}).filter(([, col]) => col);
  const mappedCols = new Set(mapped.map(([, col]) => col));
  const fields = ctxMatch.fileFields;
  const shown = [...fields.filter((k) => k in row.input), ...Object.keys(row.input).filter((k) => !fields.includes(k))];
  const filled = shown.filter((k) => String(row.input[k] ?? "").trim());
  const empty = shown.filter((k) => !filled.includes(k));
  const otherCols = Object.entries(row.raw || {}).filter(([col, v]) => !mappedCols.has(col) && String(v ?? "").trim());
  const changes = Object.entries(row.changes || {});
  const cot = row.trace?.cot;

  return (
    <div className="vr-rec">
      <div className="vr-rec-head">
        <div className="vr-rec-titles">
          <H className="vr-rec-name">{row.input.name || "Unnamed record"}</H>
          <span className="mc-caption">
            Batch {run.run_id} · row {row.row_no} · {run.file_name}
            {run.gpo ? ` · ${run.gpo}` : ""}
          </span>
        </div>
        <ResultTags row={row} />
      </div>

      <div className="vr-rec-grid">
        <div className="vr-rec-main">
          <section className="mc-card">
            <div className="mc-card-head">
              <div className="mc-card-head-titles">
                <S>Decision</S>
              </div>
            </div>
            <div className="mc-card-body">
              <DecisionBanner row={row} />
              {row.status === "Done" && (
                <dl className="vr-details">
                  <div>
                    <dt>Business rule</dt>
                    <dd>
                      <RuleText rule={row.rule} />
                    </dd>
                  </div>
                  <div>
                    <dt>Decision tree result</dt>
                    <dd>
                      <Outcome outcome={row.match} />
                    </dd>
                  </div>
                  <div>
                    <dt>Class of Trade result</dt>
                    <dd>
                      <Outcome outcome={row.cot.outcome} fallback="Not checked, no source record matched" />
                    </dd>
                  </div>
                  <div>
                    <dt>Class of Trade</dt>
                    <dd>
                      {row.cot.value || <span className="mc-caption">Not set</span>}
                      {differs(row.input.cot, row.cot.value) && <span className="mc-caption vr-cell-note">GPO file: {row.input.cot}</span>}
                    </dd>
                  </div>
                  {changes.length > 0 && (
                    <div>
                      <dt>Changed by the rules</dt>
                      <dd>
                        <ul className="vr-why">
                          {changes.map(([k, v]) => (
                            <li key={k}>
                              {fieldLabel(k)}: {row.input[k] || "(empty)"} → <b>{v || "(empty)"}</b>
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </div>
                  )}
                </dl>
              )}
            </div>
          </section>

          <section className="mc-card">
            <div className="mc-card-head">
              <div className="mc-card-head-titles">
                <S>Sources</S>
                <span className="mc-caption">What each source returned. Match % shows only where the rules compared by similarity.</span>
              </div>
            </div>
            <div className="mc-card-body">
              <SourcesTable row={row} fieldLabel={fieldLabel} />
            </div>
          </section>

          {row.status === "Done" && (
            <section className="mc-card">
              <div className="mc-card-head">
                <div className="mc-card-head-titles">
                  <S>Class of Trade</S>
                </div>
              </div>
              <div className="mc-card-body">
                {cot ? (
                  <CotDecision cot={cot} ctx={ctxCot} outcomes={outcomes.cot} sourceName={sourceName} fieldLabel={fieldLabel} collapsed />
                ) : (
                  <p className="mc-caption">Not checked, because no source record was matched for this member.</p>
                )}
              </div>
            </section>
          )}

          {row.trace?.match && (
            <section className="mc-card">
              <div className="mc-card-head">
                <div className="mc-card-head-titles">
                  <S>How the decision tree decided</S>
                </div>
              </div>
              <div className="mc-card-body">
                <details className="vr-route-box">
                  <summary>Show every step ({plural(row.trace.match.length, "step")})</summary>
                  <Trace steps={row.trace.match} ctx={ctxMatch} outcomes={outcomes.match} sourceName={sourceName} fieldLabel={fieldLabel} />
                  <p className="vr-result">
                    Result: <Outcome outcome={row.match} />
                  </p>
                </details>
                {row.trace.notes?.length > 0 && (
                  <div>
                    <b>Notes from the rules</b>
                    <ul className="vr-list">
                      {row.trace.notes.map((n) => (
                        <li key={n}>{n}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        <div className="vr-rec-side">
          <section className="mc-card">
            <div className="mc-card-head">
              <div className="mc-card-head-titles">
                <S>GPO file</S>
              </div>
            </div>
            <div className="mc-card-body">
              <dl className="vr-details">
                {filled.map((k) => (
                  <div key={k}>
                    <dt>{fieldLabel(k)}</dt>
                    <dd>{row.input[k]}</dd>
                  </div>
                ))}
              </dl>
              {empty.length > 0 && <p className="mc-caption vr-rec-empty">Empty in the file: {empty.map(fieldLabel).join(", ")}</p>}
              {otherCols.length > 0 && (
                <details className="vr-route-box">
                  <summary>Other columns in the file ({otherCols.length})</summary>
                  <dl className="vr-details">
                    {otherCols.map(([col, v]) => (
                      <div key={col}>
                        <dt>{col}</dt>
                        <dd>{String(v)}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
