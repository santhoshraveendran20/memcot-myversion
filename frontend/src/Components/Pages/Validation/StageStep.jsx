import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Download, FilePlus2, History, Loader2, Lock } from "lucide-react";
import ConfirmModal from "../../common/ConfirmModal";
import Dropdown from "../../common/Dropdown";
import HelpButton from "../../common/HelpButton";
import { exportRecords, stageRun } from "../../../api/validationApi";
import { errorText } from "../../../utils/errorText";
import { formatDateTime } from "../../../utils/formatDate";
import { notify } from "../../../utils/notify";
import { useRows } from "./actions";
import { RESULT_CHIP, plural } from "./validationData";

const FORMATS = [
  { value: "xlsx", label: "Excel (.xlsx)" },
  { value: "csv", label: "CSV (.csv)" },
];

function FinalRecords({ run }) {
  const rowsQ = useRows(run.run_id, { status: "Done", page: 1, size: 100 });
  const rows = rowsQ.data?.rows || [];
  const total = rowsQ.data?.total || 0;
  if (rowsQ.isLoading) return <p className="mc-caption">Loading records…</p>;
  return (
    <>
      <div className="mc-table-wrap vr-preview">
        <table className="mc-table">
          <caption className="mc-sr-only">Records to stage</caption>
          <thead>
            <tr>
              <th scope="col" className="vr-col-no">Row</th>
              <th scope="col" className="vr-col-name">Name</th>
              <th scope="col">HIN</th>
              <th scope="col">DEA</th>
              <th scope="col">340B ID</th>
              <th scope="col">Class of Trade</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.row_no}>
                <td className="vr-col-no">{r.row_no}</td>
                <td className="is-wrapping">{r.input.name || "—"}</td>
                <td>{r.input.hin || "—"}</td>
                <td>{r.input.dea || "—"}</td>
                <td>{r.input.b340 || "—"}</td>
                <td>{r.cot.value || "—"}</td>
                <td>
                  <span className={`mc-chip ${RESULT_CHIP[r.result]?.[1] || "mc-chip--neutral"}`}>{RESULT_CHIP[r.result]?.[0] || r.result}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {total > rows.length && (
        <p className="mc-caption">
          Showing the first {rows.length} of {plural(total, "record")}. The export has all of them.
        </p>
      )}
    </>
  );
}

export default function StageStep({ detail, flow, canRun, onBack, onChanged, onNew }) {
  const { run, counts } = detail;
  const [confirm, setConfirm] = useState(false);
  const [format, setFormat] = useState("xlsx");
  const [downloading, setDownloading] = useState(false);
  const [exported, setExported] = useState("");
  const records = counts.rows.Done;
  const changed = counts.tags?.updated || 0;

  const download = async () => {
    setDownloading(true);
    try {
      const name = await exportRecords(run.run_id, format, {});
      setExported(name);
      notify.success("Download started", `${name} has every record in batch ${run.run_id}.`);
    } catch (err) {
      notify.error("Export failed", errorText(err, "Try again."));
    } finally {
      setDownloading(false);
    }
  };

  if (exported) {
    return (
      <section className="mc-card vr-done-card">
        <CheckCircle2 size={44} className="vr-done-icon" aria-hidden="true" />
        <h2>Batch {run.run_id} is complete</h2>
        <p>
          <b>{exported}</b> is ready. The batch stays in Validation history with every decision and comment.
        </p>
        <div className="vr-done-acts">
          <button type="button" className="mc-btn mc-btn-secondary" disabled={downloading} onClick={download}>
            <Download size={18} />
            Download again
          </button>
          <Link className="mc-btn mc-btn-secondary" to={`/batches/${run.run_id}`}>
            <History size={18} />
            Open Validation history
          </Link>
          {canRun && (
            <button type="button" className="mc-btn mc-btn-primary" onClick={onNew}>
              <FilePlus2 size={18} />
              Start a new batch
            </button>
          )}
        </div>
      </section>
    );
  }

  const kpis = (
    <section className="mc-kpis vr-kpis" aria-label="Batch to stage">
      <div className="mc-card mc-kpi">
        <span className="mc-kpi-label">{flow.staged ? "Records staged" : "Records to stage"}</span>
        <span className="mc-kpi-value">{records.toLocaleString()}</span>
      </div>
      <div className="mc-card mc-kpi">
        <span className="mc-kpi-label">Changed by your review</span>
        <span className="mc-kpi-value">{changed.toLocaleString()}</span>
      </div>
      <div className="mc-card mc-kpi vr-kpi--ok">
        <span className="mc-kpi-label">Open items</span>
        <span className="mc-kpi-value">{flow.review.open.toLocaleString()}</span>
        <span className="mc-caption">{flow.review.open ? "Decide them in Review" : "Everything is decided"}</span>
      </div>
    </section>
  );

  if (!flow.staged) {
    return (
      <section className="mc-card">
        <div className="mc-card-head">
          <div className="mc-card-head-titles">
            <h2>
              5. Stage and export <HelpButton topic="stagehelp" />
            </h2>
          </div>
        </div>
        <div className="mc-card-body">
          {kpis}
          <FinalRecords run={run} />
        </div>
        <div className="vr-card-foot">
          <button type="button" className="mc-btn mc-btn-secondary vr-foot-start" onClick={onBack}>
            <ArrowLeft size={18} />
            Back to review
          </button>
          {canRun && (
            <button type="button" className="mc-btn mc-btn-primary" disabled={flow.review.open > 0} onClick={() => setConfirm(true)}>
              <Lock size={18} />
              Stage {plural(records, "record")}
            </button>
          )}
        </div>

        {confirm && (
          <ConfirmModal
            title={`Stage ${plural(records, "record")}?`}
            message={
              <>
                <p>Staging locks these results so you can create the output.</p>
                <ul className="vr-list">
                  <li>{plural(records, "record")} in total</li>
                  <li>{changed.toLocaleString()} changed by your review</li>
                  <li>{flow.review.open.toLocaleString()} open items</li>
                </ul>
              </>
            }
            confirmLabel="Stage records"
            busyLabel="Staging…"
            onClose={() => setConfirm(false)}
            onConfirm={async () => {
              try {
                await stageRun(run.run_id);
                notify.success(`${plural(records, "record")} staged`, "Choose the file type, then download.");
                setConfirm(false);
                onChanged();
              } catch (err) {
                notify.error("Not staged", errorText(err, "Try again."));
              }
            }}
          />
        )}
      </section>
    );
  }

  return (
    <section className="mc-card">
      <div className="mc-card-head">
        <div className="mc-card-head-titles vr-rv-title">
          <h2>5. Export</h2>
          <span className="mc-chip mc-chip--ok">
            <CheckCircle2 size={13} />
            Staged
          </span>
        </div>
        <span className="mc-caption vr-run-mode">
          Staged {formatDateTime(flow.staged_at)}
        </span>
      </div>
      <div className="mc-card-body">
        {kpis}
        <FinalRecords run={run} />
        <div className="vr-export-row">
          <div className="mc-field">
            <label className="mc-field-label" htmlFor="vr-export-format">
              File type
            </label>
            <Dropdown id="vr-export-format" value={format} options={FORMATS} onChange={setFormat} />
          </div>
        </div>
      </div>
      <div className="vr-card-foot">
        <span className="mc-caption vr-foot-start">The file has every record with its final Class of Trade, outcome and comments.</span>
        <button type="button" className="mc-btn mc-btn-primary" disabled={downloading} onClick={download}>
          {downloading ? <Loader2 size={18} className="vr-spin" /> : <Download size={18} />}
          {downloading ? "Preparing the file…" : "Download"}
        </button>
      </div>
    </section>
  );
}
