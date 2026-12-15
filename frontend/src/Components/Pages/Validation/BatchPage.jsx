import { useState } from "react";
import { useSelector } from "react-redux";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Nav, NavItem, NavLink } from "reactstrap";
import { AlertTriangle, ArrowLeft, CheckCircle2, FileSpreadsheet, Info, Loader2, Play, RotateCw, SearchX, Table2 } from "lucide-react";
import Layouts from "../Layouts/Layouts";
import EmptyState from "../../common/EmptyState";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import ConfirmModal from "../../common/ConfirmModal";
import BatchData from "./BatchData";
import { useRun } from "./actions";
import { exportRecords, rerun } from "../../../api/validationApi";
import { errorStatus, errorText } from "../../../utils/errorText";
import { formatDateTime } from "../../../utils/formatDate";
import { notify } from "../../../utils/notify";
import { ACTIONS, AREAS, can } from "../../../utils/permissions";
import { isMine, outcomeChip, plural, runOwner, runStatus } from "./validationData";
import "./validation.css";

const TABS = [
  { id: "summary", label: "Summary", icon: Info },
  { id: "data", label: "Data", icon: Table2 },
];

const NOT_CHECKED = ["Uploaded", "Mapped"];

function Breakdown({ title, list, total }) {
  if (!list.length) return null;
  return (
    <div className="vr-breakdown">
      <h3>{title}</h3>
      <ul>
        {list.map((o) => {
          const pct = total ? Math.round((o.count / total) * 100) : 0;
          return (
            <li key={o.id}>
              <span className={`mc-chip ${outcomeChip(o)}`}>{o.name}</span>
              <span className="vr-bar" aria-hidden="true">
                <span className={`vr-dot--${o.color}`} style={{ width: `${pct}%` }} />
              </span>
              <b>{o.count.toLocaleString()}</b>
              <span className="mc-caption vr-breakdown-pct">{pct}%</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function nextStep(run, counts) {
  if (run.status === "Failed") return "The checks stopped before the end. Check the file again when the problem is fixed.";
  if (NOT_CHECKED.includes(run.status)) return "This batch hasn't been checked yet. Resume it in Ad hoc validation.";
  if (run.status === "Running") return `Checks are running: ${run.processed_rows.toLocaleString()} of ${run.ready_rows.toLocaleString()} records done.`;
  if (counts.needs_review) {
    return `${plural(counts.needs_review, "record")} need review. Open the data and choose Needs review to see why, or export the data to Excel.`;
  }
  return "Every checked record needs no action. Open the data or export it to Excel.";
}

function versionText(run, version) {
  if (!run.version_no) return "Not run yet";
  if (!version?.published_at) return `Version ${run.version_no}`;
  return `Version ${run.version_no} · published ${formatDateTime(version.published_at)}${version.published_by ? ` by ${version.published_by}` : ""}`;
}

function SummaryTab({ detail, onOpenData, onExport, exporting }) {
  const { run, counts, version } = detail;
  const done = counts.rows.Done;
  const share = done ? Math.round((counts.auto / done) * 100) : null;
  const kpis = [
    { label: "Rows in file", value: run.total_rows },
    { label: "Checked", value: done },
    { label: "No action needed", value: counts.auto, tone: "ok" },
    { label: "Needs review", value: counts.needs_review, tone: "warn" },
    { label: "Skipped", value: counts.rows.Skipped },
    ...(counts.rows.Error ? [{ label: "Errors", value: counts.rows.Error, tone: "err" }] : []),
  ];
  const details = [
    ["Run type", "Ad hoc"],
    ["Business rules", versionText(run, version)],
    ["File", run.file_name],
    ["GPO", run.gpo || "—"],
    ["Rows", plural(run.total_rows, "row")],
    ["Started by", run.started_by || "—"],
    ["Started", run.started_at ? formatDateTime(run.started_at) : "—"],
    ["Finished", run.finished_at ? formatDateTime(run.finished_at) : "—"],
    ["No action needed", share === null ? "—" : `${share}% of checked records`],
    ["Needs review", done ? plural(counts.needs_review, "record") : "—"],
    ["Changed by the rules", done ? plural(counts.changed || 0, "record") : "—"],
  ];

  return (
    <div className="vr-summary">
      <section className="mc-card">
        <div className="mc-card-head">
          <div className="mc-card-head-titles">
            <h2>Results</h2>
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
          {done > 0 ? (
            <>
              <Breakdown title="Decision tree" list={counts.match} total={done} />
              <Breakdown title="Class of Trade" list={counts.cot} total={done} />
            </>
          ) : (
            <p className="mc-caption">No records have been checked yet.</p>
          )}
        </div>
      </section>

      <div className="vr-summary-side">
        <section className="mc-card">
          <div className="mc-card-head">
            <div className="mc-card-head-titles">
              <h2>Details</h2>
            </div>
          </div>
          <div className="mc-card-body">
            <dl className="vr-details">
              {details.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
              {run.rerun_of && (
                <div>
                  <dt>Checked again from</dt>
                  <dd>
                    <Link to={`/batches/${run.rerun_of}`}>Batch {run.rerun_of}</Link>
                  </dd>
                </div>
              )}
              <div>
                <dt>Uploaded</dt>
                <dd>
                  {formatDateTime(run.created_at)} by {run.created_by}
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="mc-card">
          <div className="mc-card-head">
            <div className="mc-card-head-titles">
              <h2>Next step</h2>
            </div>
          </div>
          <div className="mc-card-body">
            <p>{nextStep(run, counts)}</p>
            <div className="vr-next-actions">
              <button type="button" className="mc-btn mc-btn-secondary" onClick={onOpenData}>
                <Table2 size={18} />
                Open data
              </button>
              {done > 0 && (
                <button type="button" className="mc-btn mc-btn-primary" disabled={exporting} onClick={onExport}>
                  {exporting ? <Loader2 size={18} className="vr-spin" /> : <FileSpreadsheet size={18} />}
                  {exporting ? "Preparing…" : "Export all to Excel"}
                </button>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * One batch from Validation history, view only: Summary (counts and details)
 * and Data (every record as a table or one at a time, export). The tab is kept
 * in the URL (?tab=data).
 */
export default function BatchPage() {
  const { user } = useSelector((state) => state.auth);
  const canRun = can(user, AREAS.VALIDATION, ACTIONS.RUN);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { runId } = useParams();
  const id = Number(runId) || null;
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("tab") === "data" ? "data" : "summary";
  const [confirmAgain, setConfirmAgain] = useState(false);
  const [exporting, setExporting] = useState(false);
  const runQ = useRun(id);
  const detail = runQ.data;
  const run = detail?.run;

  const showTab = (t) => setSearchParams(t === "summary" ? {} : { tab: t }, { replace: true });
  const onTabKey = (e) => {
    const i = TABS.findIndex((t) => t.id === tab);
    const n = { ArrowRight: (i + 1) % TABS.length, ArrowLeft: (i + TABS.length - 1) % TABS.length, Home: 0, End: TABS.length - 1 }[e.key];
    if (n === undefined) return;
    e.preventDefault();
    showTab(TABS[n].id);
    document.getElementById(`vb-tab-${TABS[n].id}`)?.focus();
  };

  const exportAll = async () => {
    setExporting(true);
    try {
      const name = await exportRecords(run.run_id, "xlsx", {});
      notify.success("Export downloaded", `${name} · ${plural(run.total_rows, "record")}.`);
    } catch (err) {
      notify.error("Couldn't export the records", errorText(err, "Try again."));
    } finally {
      setExporting(false);
    }
  };

  const checkAgain = async () => {
    try {
      const fresh = await rerun(run.run_id);
      notify.info(`Batch ${fresh.run_id} started`, `Checking the same file with rules version ${fresh.version_no}.`);
      queryClient.invalidateQueries({ queryKey: ["val-runs"] });
      setConfirmAgain(false);
      navigate(`/validate-roster?run=${fresh.run_id}`);
    } catch (err) {
      notify.error("Couldn't check the file again", errorText(err, "Try again."));
    }
  };

  const backLink = (
    <Link className="mc-btn mc-btn-ghost" to="/batches">
      <ArrowLeft size={18} />
      Validation history
    </Link>
  );

  if (!id || runQ.isLoading || runQ.isError) {
    const missing = !id || errorStatus(runQ.error) === 404;
    return (
      <Layouts>
        <div className="mc-page vr-root">
          <div className="mc-page-head">
            <div className="mc-page-titles">
              <h1>Batch {runId}</h1>
            </div>
            <div className="mc-page-actions">{backLink}</div>
          </div>
          <section className="mc-card">
            <div className="mc-card-body">
              {runQ.isLoading && id ? (
                <LoadingSkeleton rows={6} />
              ) : (
                <EmptyState
                  icon={missing ? SearchX : AlertTriangle}
                  title={missing ? `Batch ${runId} doesn't exist` : "Couldn't load this batch"}
                  text={missing ? "It may have a different number. Find it in Validation history." : "Check your connection and try again."}
                  action={
                    missing ? (
                      <Link className="mc-btn mc-btn-secondary" to="/batches">
                        Open Validation history
                      </Link>
                    ) : (
                      <button type="button" className="mc-btn mc-btn-secondary" onClick={() => runQ.refetch()}>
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

  const counts = detail.counts;
  const st = runStatus(run.status, counts.needs_review);
  const unfinished = [...NOT_CHECKED, "Running"].includes(run.status);
  const mine = isMine(run, user);
  const owner = runOwner(run);
  const canResume = canRun && unfinished && mine;
  const resumeLink = (
    <Link className="mc-btn mc-btn-primary" to={`/validate-roster?run=${run.run_id}`}>
      <Play size={18} />
      Resume batch
    </Link>
  );

  return (
    <Layouts>
      <div className="mc-page vr-root">
        <div className="mc-page-head">
          <div className="mc-page-titles">
            <h1>Batch {run.run_id}</h1>
            <p className="mc-page-subtitle vr-batch-sub">
              <span className="mc-chip mc-chip--info vr-chip-sm">Ad hoc · {owner}</span>
              <span>
                {run.file_name} · {run.gpo || "No GPO"} · Member validation
              </span>
              <span className={`mc-chip ${st.chip} vr-chip-sm`}>{st.label}</span>
              <span>
                {run.started_at
                  ? `Started ${formatDateTime(run.started_at)} by ${run.started_by}`
                  : `Uploaded ${formatDateTime(run.created_at)} by ${run.created_by}`}
              </span>
            </p>
          </div>
          <div className="mc-page-actions">
            {backLink}
            {canRun && run.status === "Done" && (
              <button type="button" className="mc-btn mc-btn-secondary" onClick={() => setConfirmAgain(true)}>
                <RotateCw size={18} />
                Check again
              </button>
            )}
            {run.status === "Done" && counts.rows.Done > 0 && (
              <button type="button" className="mc-btn mc-btn-primary" disabled={exporting} onClick={exportAll}>
                {exporting ? <Loader2 size={18} className="vr-spin" /> : <FileSpreadsheet size={18} />}
                {exporting ? "Preparing…" : "Export all to Excel"}
              </button>
            )}
            {canRun && run.status === "Failed" && (
              <button type="button" className="mc-btn mc-btn-primary" onClick={() => setConfirmAgain(true)}>
                <RotateCw size={18} />
                Check again
              </button>
            )}
            {canResume && resumeLink}
          </div>
        </div>

        {run.status === "Failed" && (
          <div className="mc-banner mc-banner--err" role="alert">
            <AlertTriangle size={18} />
            <div className="mc-banner-body">
              <b>This batch stopped</b>
              <span>{run.error || "The checks didn't finish."} Records checked before it stopped are kept.</span>
            </div>
          </div>
        )}
        {run.status === "Done" && !counts.needs_review && counts.rows.Done > 0 && (
          <div className="mc-banner mc-banner--ok" role="status">
            <CheckCircle2 size={18} />
            <div className="mc-banner-body">
              <b>Completed</b>
              <span>Every checked record needs no action.</span>
            </div>
          </div>
        )}
        {unfinished && !mine && (
          <div className="mc-banner mc-banner--info" role="status">
            <Info size={18} />
            <div className="mc-banner-body">
              <b>{owner} is working on this batch</b>
              <span>You can look at it here. Only they can resume it.</span>
            </div>
          </div>
        )}

        <Nav className="vr-tabs" role="tablist" aria-label={`Batch ${run.run_id} sections`}>
          {TABS.map((t) => {
            const Icon = t.icon;
            const on = t.id === tab;
            return (
              <NavItem key={t.id} role="presentation">
                <NavLink
                  tag="button"
                  type="button"
                  id={`vb-tab-${t.id}`}
                  role="tab"
                  active={on}
                  aria-selected={on}
                  aria-controls="vb-panel"
                  tabIndex={on ? 0 : -1}
                  onClick={() => showTab(t.id)}
                  onKeyDown={onTabKey}
                >
                  <Icon size={18} />
                  {t.label}
                </NavLink>
              </NavItem>
            );
          })}
        </Nav>

        <div id="vb-panel" role="tabpanel" aria-labelledby={`vb-tab-${tab}`}>
          {tab === "summary" ? (
            <SummaryTab detail={detail} onOpenData={() => showTab("data")} onExport={exportAll} exporting={exporting} />
          ) : NOT_CHECKED.includes(run.status) ? (
            <section className="mc-card">
              <div className="mc-card-body">
                <EmptyState
                  icon={Table2}
                  title="Not checked yet"
                  text="The records show here once the batch is checked."
                  action={canResume && resumeLink}
                />
              </div>
            </section>
          ) : (
            <BatchData key={run.run_id} run={run} counts={counts} />
          )}
        </div>
      </div>

      {confirmAgain && (
        <ConfirmModal
          title={`Check batch ${run.run_id} again?`}
          message={
            <>
              <b>{run.file_name}</b> is checked again with the rules published now, as a new batch. Batch {run.run_id}{" "}
              keeps its results.
            </>
          }
          confirmLabel="Check again"
          busyLabel="Starting…"
          onClose={() => setConfirmAgain(false)}
          onConfirm={checkAgain}
        />
      )}
    </Layouts>
  );
}
