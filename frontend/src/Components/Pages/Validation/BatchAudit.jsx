import { useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, ScrollText } from "lucide-react";
import EmptyState from "../../common/EmptyState";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import { STATUS_META } from "../../common/statusMeta";
import { formatDateTime } from "../../../utils/formatDate";
import { useRunAudit } from "./actions";
import "./BatchAudit.css";

const PAGE_SIZE = 25;

export default function BatchAudit({ run }) {
  const { data, isLoading, isError, refetch } = useRunAudit(run.run_id);
  const [page, setPage] = useState(1);
  const entries = data?.entries || [];
  const pages = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const shown = entries.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const body = () => {
    if (isLoading) return <LoadingSkeleton rows={6} />;
    if (isError) {
      return (
        <EmptyState
          icon={AlertTriangle}
          title="Couldn't load the audit log"
          text="Check your connection and try again."
          action={
            <button type="button" className="mc-btn mc-btn-secondary" onClick={() => refetch()}>
              Try again
            </button>
          }
        />
      );
    }
    if (!entries.length) {
      return <EmptyState icon={ScrollText} title="No activity yet" text="Actions on this batch show here with who did them and when." />;
    }
    return (
      <>
        <div className="mc-table-wrap vr-audit-wrap">
          <table className="mc-table vr-audit">
            <caption className="mc-sr-only">Audit log for batch {run.run_id}</caption>
            <thead>
              <tr>
                <th scope="col" className="vr-audit-when">When</th>
                <th scope="col" className="vr-audit-who">Who</th>
                <th scope="col" className="vr-audit-action">Action</th>
                <th scope="col" className="vr-audit-result">Result</th>
                <th scope="col">Details</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((e) => (
                <tr key={e.audit_id}>
                  <td className="vr-audit-when">{formatDateTime(e.at)}</td>
                  <td className="vr-audit-who" title={e.user_email || undefined}>
                    {e.user_name}
                  </td>
                  <td className="vr-audit-action">{e.action}</td>
                  <td className="vr-audit-result">
                    <span className={`mc-chip ${STATUS_META[e.result]?.chip || "mc-chip--neutral"}`}>{e.result}</span>
                  </td>
                  <td className="vr-audit-details">{e.details || <span className="mc-caption">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="vr-audit-pager">
          <span className="mc-caption">
            {entries.length.toLocaleString()} {entries.length === 1 ? "entry" : "entries"}
            {pages > 1 ? ` · Page ${current} of ${pages}` : ""}
          </span>
          {pages > 1 && (
            <>
              <button type="button" className="mc-btn mc-btn-secondary mc-btn-sm" disabled={current <= 1} onClick={() => setPage(current - 1)}>
                <ChevronLeft size={16} />
                Previous
              </button>
              <button
                type="button"
                className="mc-btn mc-btn-secondary mc-btn-sm"
                disabled={current >= pages}
                onClick={() => setPage(current + 1)}
              >
                Next
                <ChevronRight size={16} />
              </button>
            </>
          )}
        </div>
      </>
    );
  };

  return (
    <section className="mc-card">
      <div className="mc-card-head">
        <div className="mc-card-head-titles">
          <h2>Audit</h2>
        </div>
      </div>
      <div className="mc-card-body">{body()}</div>
    </section>
  );
}
