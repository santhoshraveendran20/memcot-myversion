import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertTriangle, ChevronLeft, ChevronRight, SearchX, Table2 } from "lucide-react";
import Layouts from "../Layouts/Layouts";
import EmptyState from "../../common/EmptyState";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import RecordDetail from "./RecordDetail";
import { useRow, useRun } from "./actions";
import { errorStatus } from "../../../utils/errorText";
import { runStatus } from "./validationData";
import "./validation.css";

/**
 * One record of a batch on its own page (opened in a new tab from the Data tab).
 * View only. Previous and Next step through the batch by row number.
 */
export default function RecordPage() {
  const { runId, rowNo } = useParams();
  const id = Number(runId) || null;
  const no = Number(rowNo) || null;
  const runQ = useRun(id);
  const rowQ = useRow(id, no);
  const detail = runQ.data;
  const row = rowQ.data;

  const outcomes = useMemo(
    () =>
      detail
        ? {
            match: Object.fromEntries(detail.counts.match.map((o) => [o.id, o])),
            cot: Object.fromEntries(detail.counts.cot.map((o) => [o.id, o])),
          }
        : null,
    [detail],
  );

  const dataLink = (
    <Link className="mc-btn mc-btn-secondary" to={`/batches/${runId}?tab=data`}>
      <Table2 size={18} />
      Batch data
    </Link>
  );

  const failed = !id || !no || runQ.isError || rowQ.isError;
  if (failed || !detail || !row) {
    const missing = !id || !no || errorStatus(runQ.error) === 404 || errorStatus(rowQ.error) === 404;
    return (
      <Layouts>
        <div className="mc-page vr-root">
          <div className="mc-page-head">
            <div className="mc-page-titles">
              <h1>Record details</h1>
              <p className="mc-page-subtitle">
                Batch {runId} · row {rowNo}
              </p>
            </div>
            <div className="mc-page-actions">{id && dataLink}</div>
          </div>
          <section className="mc-card">
            <div className="mc-card-body">
              {!failed ? (
                <LoadingSkeleton rows={8} />
              ) : (
                <EmptyState
                  icon={missing ? SearchX : AlertTriangle}
                  title={missing ? "This record doesn't exist" : "Couldn't load this record"}
                  text={missing ? `Batch ${runId} has no row ${rowNo}. Open the batch data to find it.` : "Check your connection and try again."}
                  action={
                    missing ? (
                      <Link className="mc-btn mc-btn-secondary" to="/batches">
                        Open Validation history
                      </Link>
                    ) : (
                      <button
                        type="button"
                        className="mc-btn mc-btn-secondary"
                        onClick={() => {
                          runQ.refetch();
                          rowQ.refetch();
                        }}
                      >
                        Try again
                      </button>
                    )
                  }
                />
              )}
            </div>
          </section>
        </div>
      </Layouts>
    );
  }

  const run = detail.run;
  const st = runStatus(run.status, detail.counts.needs_review);

  return (
    <Layouts>
      <div className="mc-page vr-root">
        <div className="mc-page-head">
          <div className="mc-page-titles">
            <h1>Record details</h1>
            <p className="mc-page-subtitle vr-batch-sub">
              <Link to={`/batches/${run.run_id}`}>Batch {run.run_id}</Link>
              <span>· {run.file_name} ·</span>
              <span className={`mc-chip ${st.chip} vr-chip-sm`}>{st.label}</span>
              <span>
                · Row {row.row_no} of {row.total.toLocaleString()}
              </span>
            </p>
          </div>
          <div className="mc-page-actions">
            {row.prev ? (
              <Link className="mc-btn mc-btn-secondary" to={`/batches/${run.run_id}/rows/${row.prev}`}>
                <ChevronLeft size={18} />
                Previous
              </Link>
            ) : (
              <button type="button" className="mc-btn mc-btn-secondary" disabled>
                <ChevronLeft size={18} />
                Previous
              </button>
            )}
            {row.next ? (
              <Link className="mc-btn mc-btn-secondary" to={`/batches/${run.run_id}/rows/${row.next}`}>
                Next
                <ChevronRight size={18} />
              </Link>
            ) : (
              <button type="button" className="mc-btn mc-btn-secondary" disabled>
                Next
                <ChevronRight size={18} />
              </button>
            )}
            {dataLink}
          </div>
        </div>

        <RecordDetail run={run} row={row} outcomes={outcomes} />
      </div>
    </Layouts>
  );
}
