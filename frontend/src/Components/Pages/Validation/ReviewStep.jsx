import { useState } from "react";
import { Link } from "react-router-dom";
import { History, RotateCw } from "lucide-react";
import HelpButton from "../../common/HelpButton";
import ConfirmModal from "../../common/ConfirmModal";
import ResultsTable from "./ResultsTable";

/**
 * Step 4: KPIs for the batch, then every record with what the rules decided
 * (filters, search, side panel and export come from ResultsTable).
 */
export default function ReviewStep({ detail, canRun, onRerun }) {
  const { run, counts } = detail;
  const [confirmRerun, setConfirmRerun] = useState(false);

  const kpis = [
    { label: "Records checked", value: counts.rows.Done },
    { label: "No action needed", value: counts.auto, tone: "ok" },
    { label: "Needs review", value: counts.needs_review, tone: "warn" },
    { label: "Skipped", value: counts.rows.Skipped },
    ...(counts.rows.Error ? [{ label: "Errors", value: counts.rows.Error, tone: "err" }] : []),
  ];

  return (
    <>
      <section className="mc-card">
        <div className="mc-card-head">
          <div className="mc-card-head-titles">
            <h2>
              4. Review <HelpButton topic="review" />
            </h2>
          </div>
        </div>
        <div className="mc-card-body">
          <section className="mc-kpis vr-kpis" aria-label="Batch results">
            {kpis.map((k) => (
              <div className={`mc-card mc-kpi ${k.tone ? `vr-kpi--${k.tone}` : ""}`} key={k.label}>
                <span className="mc-kpi-label">{k.label}</span>
                <span className="mc-kpi-value">{Number(k.value || 0).toLocaleString()}</span>
              </div>
            ))}
          </section>
          <ResultsTable run={run} counts={counts} />
        </div>
        <div className="vr-card-foot">
          <span className="mc-caption vr-foot-start">
            Checked with rules version {run.version_no}. The Model N file comes with step 5, Stage &amp; export.
          </span>
          <Link className="mc-btn mc-btn-ghost" to={`/batches/${run.run_id}`}>
            <History size={18} />
            Open in Validation history
          </Link>
          {canRun && (
            <button type="button" className="mc-btn mc-btn-secondary" onClick={() => setConfirmRerun(true)}>
              <RotateCw size={18} />
              Check again with current rules
            </button>
          )}
        </div>
      </section>

      {confirmRerun && (
        <ConfirmModal
          title="Check this file again?"
          message={
            <>
              The same file is checked again with the rules published now, as a new batch. Batch {run.run_id} keeps its
              results, so you can compare them.
            </>
          }
          confirmLabel="Check again"
          busyLabel="Starting…"
          onClose={() => setConfirmRerun(false)}
          onConfirm={async () => {
            await onRerun();
            setConfirmRerun(false);
          }}
        />
      )}
    </>
  );
}
