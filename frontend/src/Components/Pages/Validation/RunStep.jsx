import { useState } from "react";
import { ArrowLeft, Loader2, Play, RotateCw, XCircle } from "lucide-react";
import { startRun } from "../../../api/validationApi";
import { errorText } from "../../../utils/errorText";
import { notify } from "../../../utils/notify";
import { useRows } from "./actions";
import { plural } from "./validationData";

/**
 * Step 3: run the published rules on every ready row. Shows live progress while
 * the batch is running, and the reason if it failed.
 */
export default function RunStep({ detail, canRun, onStarted, onEditMapping, onRerun }) {
  const { run } = detail;
  const [busy, setBusy] = useState(false);
  const skippedQ = useRows(run.run_id, { status: "Skipped", page: 1, size: 100 }, run.skipped_rows > 0);
  const skipped = skippedQ.data?.rows || [];
  const running = run.status === "Running";
  const pct = run.ready_rows ? Math.round((run.processed_rows / run.ready_rows) * 100) : 0;

  const handleStart = async () => {
    setBusy(true);
    try {
      const started = await startRun(run.run_id);
      notify.info("Checks started", `Using rules version ${started.version_no}. You can leave this page; the check keeps running.`);
      onStarted();
    } catch (err) {
      notify.error("Checks didn't start", errorText(err, "Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mc-card">
      <div className="mc-card-head">
        <div className="mc-card-head-titles">
          <h2>3. Run checks</h2>
        </div>
      </div>
      <div className="mc-card-body">
        <section className="mc-kpis vr-kpis" aria-label="Records in this batch">
          <div className="mc-card mc-kpi">
            <span className="mc-kpi-label">Records in the file</span>
            <span className="mc-kpi-value">{run.total_rows.toLocaleString()}</span>
          </div>
          <div className="mc-card mc-kpi">
            <span className="mc-kpi-label">Ready to check</span>
            <span className="mc-kpi-value">{run.ready_rows.toLocaleString()}</span>
          </div>
          <div className="mc-card mc-kpi">
            <span className="mc-kpi-label">Skipped</span>
            <span className="mc-kpi-value">{run.skipped_rows.toLocaleString()}</span>
          </div>
        </section>

        {run.status === "Failed" && (
          <div className="mc-banner mc-banner--err" role="alert">
            <XCircle size={18} />
            <div className="mc-banner-body">
              <b>The check stopped before it finished</b>
              <span>{run.error || "Something went wrong while checking the records."}</span>
            </div>
          </div>
        )}

        {running ? (
          <div className="vr-progress-box" aria-live="polite">
            <div className="vr-progress-text">
              <Loader2 size={18} className="vr-spin" />
              <b>
                Checking {run.processed_rows.toLocaleString()} of {plural(run.ready_rows, "record")}
              </b>
              <span className="mc-caption">with rules version {run.version_no}</span>
            </div>
            <div
              className="vr-progress"
              role="progressbar"
              aria-label="Check progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
            >
              <span style={{ width: `${pct}%` }} />
            </div>
            <span className="mc-caption">You can leave this page. The check keeps running and the results open when you come back.</span>
          </div>
        ) : (
          run.status === "Mapped" && (
            <p className="vr-lead">
              Every ready record goes through the <b>published Business setup rules</b>: the decision tree looks it up in
              HIBCC, DEA, HRSA and Model N, then the Class of Trade tree picks its Class of Trade. Nothing is changed in
              the source data.
            </p>
          )
        )}

        {skipped.length > 0 && (
          <details className="vr-details">
            <summary>
              {plural(run.skipped_rows, "row")} skipped because required values are missing
            </summary>
            <div className="mc-table-wrap">
              <table className="mc-table">
                <caption className="mc-sr-only">Skipped rows and why</caption>
                <thead>
                  <tr>
                    <th scope="col" className="vr-col-no">Row</th>
                    <th scope="col">Customer name</th>
                    <th scope="col">Why it was skipped</th>
                  </tr>
                </thead>
                <tbody>
                  {skipped.map((r) => (
                    <tr key={r.row_no}>
                      <td className="vr-col-no">{r.row_no}</td>
                      <td>{r.input.name || <span className="mc-caption">no name</span>}</td>
                      <td className="is-wrapping">{r.skip_reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </div>
      <div className="vr-card-foot">
        {run.status === "Mapped" && canRun && (
          <button type="button" className="mc-btn mc-btn-secondary vr-foot-start" disabled={busy} onClick={onEditMapping}>
            <ArrowLeft size={18} />
            Change mapping
          </button>
        )}
        {run.status === "Mapped" && canRun && (
          <button type="button" className="mc-btn mc-btn-primary" disabled={busy || !run.ready_rows} onClick={handleStart}>
            {busy ? <Loader2 size={18} className="vr-spin" /> : <Play size={18} />}
            {busy ? "Starting…" : `Check ${plural(run.ready_rows, "record")}`}
          </button>
        )}
        {run.status === "Failed" && canRun && (
          <button type="button" className="mc-btn mc-btn-primary" onClick={onRerun}>
            <RotateCw size={18} />
            Try again
          </button>
        )}
        {running && <span className="mc-caption">Results open here when the check finishes.</span>}
      </div>
    </section>
  );
}
