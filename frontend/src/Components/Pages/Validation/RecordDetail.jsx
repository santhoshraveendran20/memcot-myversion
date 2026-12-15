import { AlertCircle, AlertTriangle, CheckCircle2, Circle, CircleDashed, CircleSlash, Info, Pencil, Tags, XCircle } from "lucide-react";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import { buildCtx } from "../BusinessSetup/treeModel";
import { useCanEditRecords, useRecordEdit, useValidationCatalog } from "./actions";
import { CommentsCard, CotSelect, HistoryCard, OutcomeSelect } from "./RecordEdits";
import { Outcome } from "./TraceView";
import { differs, editChips, plural, recordTag, scoreBand } from "./validationData";
import "./RecordDetail.css";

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

const TAG_ICONS = {
  ok: CheckCircle2,
  review: AlertCircle,
  changed: Pencil,
  error: XCircle,
  skipped: CircleDashed,
  excluded: CircleSlash,
  cot: Tags,
  none: Circle,
};

function TagChip({ tag: [label, cls, icon] }) {
  const Icon = TAG_ICONS[icon] || Circle;
  return (
    <span className={`mc-chip ${cls}`}>
      <Icon size={14} aria-hidden="true" />
      {label}
    </span>
  );
}

export function ResultTags({ row }) {
  return (
    <span className="vr-tags">
      <TagChip tag={recordTag(row)} />
      {editChips(row).map((t) => (
        <TagChip key={t[0]} tag={t} />
      ))}
    </span>
  );
}

function DecisionBanner({ row }) {
  if (row.result === "Changed" || row.result === "Excluded") return null;
  if (row.result === "Needs review") {
    return (
      <div className="mc-banner mc-banner--warn">
        <AlertTriangle size={18} />
        <div className="mc-banner-body">
          <b>Why it needs review</b>
          <ul className="vr-why">
            {(row.why.length ? row.why : ["Waiting for a decision"]).map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      </div>
    );
  }
  if (row.result === "Valid") {
    return (
      <div className="mc-banner mc-banner--ok">
        <CheckCircle2 size={18} />
        <div className="mc-banner-body">
          <b>Auto-validated by business rules</b>
          <span>No one needed to check this record.</span>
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

const RULE_CHIP = { Valid: "mc-chip--ok", "Needs review": "mc-chip--warn", Changed: "mc-chip--warn", Incomplete: "mc-chip--neutral" };

export default function RecordDetail({ run, row, headingLevel = 2, idPrefix = "rd" }) {
  const { data: catalog } = useValidationCatalog();
  const { canEdit, user } = useCanEditRecords(run);
  const { save, saving } = useRecordEdit(run.run_id);
  const ctxMatch = catalog ? buildCtx(catalog, "match") : null;
  if (!ctxMatch) return <LoadingSkeleton rows={8} />;

  const H = `h${headingLevel}`;
  const S = `h${headingLevel + 1}`;
  const fieldLabel = (f) => ctxMatch.fileLabel[f] || (f === "cot" ? "Class of Trade" : f);
  const mapped = Object.entries(run.mapping || {}).filter(([, col]) => col);
  const mappedCols = new Set(mapped.map(([, col]) => col));
  const fields = ctxMatch.fileFields;
  const shown = [...fields.filter((k) => k in row.input), ...Object.keys(row.input).filter((k) => !fields.includes(k))];
  const filled = shown.filter((k) => String(row.input[k] ?? "").trim());
  const empty = shown.filter((k) => !filled.includes(k));
  const otherCols = Object.entries(row.raw || {}).filter(([col, v]) => !mappedCols.has(col) && String(v ?? "").trim());
  const changes = Object.entries(row.changes || {});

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
              <dl className="vr-details">
                <div>
                  <dt>Business rule</dt>
                  <dd>
                    <RuleText rule={row.rule} />
                  </dd>
                </div>
                <div>
                  <dt>Rule result</dt>
                  <dd>
                    <span className={`mc-chip ${RULE_CHIP[row.rule_result] || "mc-chip--neutral"}`}>{row.rule_result}</span>
                  </dd>
                </div>
                {row.status === "Done" && (
                  <div>
                    <dt>Decision tree result</dt>
                    <dd>
                      <Outcome outcome={row.match} />
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Class of Trade by rule</dt>
                  <dd>
                    {row.cot.rule_value || <span className="mc-caption">—</span>}
                    {differs(row.input.cot, row.cot.rule_value) && <span className="mc-caption vr-cell-note">GPO file: {row.input.cot}</span>}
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
              <div className="vr-edit-grid">
                <div className="mc-field">
                  <label className="mc-field-label" htmlFor={`${idPrefix}-cot`}>
                    Class of Trade
                  </label>
                  <CotSelect
                    id={`${idPrefix}-cot`}
                    row={row}
                    disabled={!canEdit || saving === row.row_no}
                    onChange={(v) => save(row, { cot: v })}
                  />
                  {row.cot_over && <span className="mc-hint">Overridden. The rule gave {row.cot.rule_value || "no value"}.</span>}
                </div>
                <div className="mc-field">
                  <label className="mc-field-label" htmlFor={`${idPrefix}-out`}>
                    Outcome
                  </label>
                  <OutcomeSelect
                    id={`${idPrefix}-out`}
                    row={row}
                    disabled={!canEdit || saving === row.row_no}
                    onChange={(v) => save(row, { outcome: v })}
                  />
                  {row.out_edit && <span className="mc-hint">Edited. The rule gave {row.rule_result}.</span>}
                </div>
              </div>
              {!canEdit && (
                <p className="mc-caption vr-edit-note">
                  {run.status === "Running"
                    ? "You can change Class of Trade and Outcome when the checks finish."
                    : "Your role can view records but not change them. It needs Run or Review/Approve in Validation."}
                </p>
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

          <CommentsCard runId={run.run_id} row={row} user={user} idPrefix={idPrefix} heading={S} />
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
          <HistoryCard row={row} heading={S} />
        </div>
      </div>
    </div>
  );
}
