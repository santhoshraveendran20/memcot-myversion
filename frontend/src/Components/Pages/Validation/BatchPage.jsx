import { useState } from "react";
import { useSelector } from "react-redux";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Nav, NavItem, NavLink } from "reactstrap";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Circle,
  Download,
  Info,
  Loader,
  Loader2,
  Lock,
  Play,
  RotateCw,
  ScrollText,
  SearchX,
  Table2,
  User,
  XCircle,
} from "lucide-react";
import Layouts from "../Layouts/Layouts";
import EmptyState from "../../common/EmptyState";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import ConfirmModal from "../../common/ConfirmModal";
import BatchAudit from "./BatchAudit";
import BatchData from "./BatchData";
import { useRun } from "./actions";
import { exportRecords, rerun } from "../../../api/validationApi";
import { errorStatus, errorText } from "../../../utils/errorText";
import { format } from "date-fns";
import { formatDateTime } from "../../../utils/formatDate";
import { notify } from "../../../utils/notify";
import { ACTIONS, AREAS, can } from "../../../utils/permissions";
import { isMine, plural, runOwner, runStatus } from "./validationData";
import "./validationShared.css";
import "./BatchPage.css";

const TABS = [
  { id: "summary", label: "Summary", icon: Info },
  { id: "data", label: "Data", icon: Table2 },
  { id: "audit", label: "Audit", icon: ScrollText },
];

const NOT_CHECKED = ["Uploaded", "Mapped"];

const CHIP = {
  Done: ["mc-chip--ok", CheckCircle2],
  Completed: ["mc-chip--ok", CheckCircle2],
  Running: ["mc-chip--run", Loader],
  "In progress": ["mc-chip--run", Loader],
  "Needs review": ["mc-chip--warn", AlertCircle],
  Failed: ["mc-chip--err", XCircle],
  "Not started": ["mc-chip--neutral", Circle],
};

function StatusChip({ status, title }) {
  const [cls, Icon] = CHIP[status] || ["mc-chip--neutral", Circle];
  return (
    <span className={`mc-chip ${cls}`} title={title}>
      <Icon size={14} aria-hidden="true" />
      {status}
    </span>
  );
}

function stageGroups(checks) {
  const stages = [];
  for (const c of checks) {
    let stage = stages.find((s) => s.name === c.stage);
    if (!stage) {
      stage = { name: c.stage, items: [] };
      stages.push(stage);
    }
    stage.items.push(c);
  }
  return stages;
}

const shortDate = (value) => {
  const d = value ? new Date(value) : null;
  return d && !Number.isNaN(d.getTime()) ? format(d, "MMM d, yyyy") : "";
};

function nextStep(run, counts) {
  if (run.status === "Failed") return "The checks stopped before the end. Check the file again when the problem is fixed.";
  if (NOT_CHECKED.includes(run.status)) return "This batch hasn't been checked yet. Resume it in Ad hoc validation.";
  if (run.status === "Running") return `Checks are still running: ${run.processed_rows.toLocaleString()} of ${run.ready_rows.toLocaleString()} records done.`;
  if (counts.needs_review) {
    return `${counts.needs_review.toLocaleString()} ${counts.needs_review === 1 ? "item needs" : "items need"} a decision before staging.`;
  }
  return "Download the output, or open the Data tab to check any record.";
}

function SummaryTab({ detail, owner, mine, canSeeRules, onOpenData }) {
  const { run, counts, version } = detail;
  const done = counts.rows.Done;
  const share = done ? Math.round((counts.auto / done) * 100) : null;
  const stages = stageGroups(detail.checks || []);
  const completed = run.status === "Done" && !counts.needs_review;
  const published = version?.published_at
    ? ` · published ${shortDate(version.published_at)}${version.published_by ? ` by ${version.published_by}` : ""}`
    : "";
  const rules = run.version_no ? (
    <>
      {canSeeRules ? <Link to="/business-setup">Version {run.version_no}</Link> : `Version ${run.version_no}`}
      {published && <span className="mc-caption"> {published.slice(1)}</span>}
    </>
  ) : (
    "Not run yet"
  );
  const details = [
    ["Run type", run.run_type],
    ["Business rules", rules],
    ["File", run.file_name],
    ["GPO", run.gpo || "—"],
    ["Rows", run.total_rows.toLocaleString()],
    ["Validation type", run.run_mode],
    ["Started by", run.started_by || "—"],
    ["Started", run.started_at ? formatDateTime(run.started_at) : "—"],
    ["Auto-matched", share === null ? "—" : `${share}%`],
    ["Open decisions", done ? counts.needs_review.toLocaleString() : "—"],
    ["Output", completed ? "Ready to download" : "Not yet"],
  ];

  return (
    <div className="vr-summary">
      <section className="mc-card">
        <div className="mc-card-head">
          <h2>Checks</h2>
          <span className="mc-caption mc-card-head-end">Checks in the same stage run at the same time</span>
        </div>
        <div className="mc-card-body">
          {stages.length ? (
            <ol className="vr-stages">
              {stages.map((stage, i) => (
                <li key={stage.name}>
                  <span className="vr-stage-name">
                    Stage {i + 1} · {stage.name}
                  </span>
                  <ul className="vr-checklist">
                    {stage.items.map((c) => (
                      <li key={c.key} className="vr-check">
                        <span>{c.name}</span>
                        <StatusChip status={c.status} title={c.result || undefined} />
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mc-caption">
              {NOT_CHECKED.includes(run.status)
                ? "This batch hasn't been checked yet."
                : "No checks ran: the rules version used has no data sources."}
            </p>
          )}

          {run.status === "Failed" && (
            <div className="mc-banner mc-banner--err" role="alert">
              <XCircle size={18} />
              <div className="mc-banner-body">
                <b>This batch stopped</b>
                <span>{run.error || "The checks didn't finish."} Records checked before it stopped are kept.</span>
              </div>
            </div>
          )}
          {completed && (
            <div className="mc-banner mc-banner--info" role="status">
              <Lock size={18} />
              <div className="mc-banner-body">
                <b>This batch is finished</b>
                <span>Its results are locked. To change anything, start a new batch with the same file.</span>
              </div>
            </div>
          )}
          {!completed && !mine && run.status !== "Failed" && (
            <div className="mc-banner mc-banner--info" role="status">
              <User size={18} />
              <div className="mc-banner-body">
                <b>{owner} is working on this batch</b>
                <span>Only the person who started a batch can resume it. You can see its data and decisions.</span>
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="vr-summary-side">
        <section className="mc-card">
          <div className="mc-card-head">
            <h2>Details</h2>
          </div>
          <div className="mc-card-body">
            <dl className="vr-kvl">
              {details.map(([k, v]) => (
                <div key={k} className="vr-kvl-row">
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
              {run.rerun_of && (
                <div className="vr-kvl-row">
                  <dt>Checked again from</dt>
                  <dd>
                    <Link to={`/batches/${run.rerun_of}`}>Batch {run.rerun_of}</Link>
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </section>

        <section className="mc-card">
          <div className="mc-card-head">
            <h2>Next step</h2>
          </div>
          <div className="mc-card-body">
            <p className="vr-next-text">{nextStep(run, counts)}</p>
            <div className="vr-next-actions">
              <button type="button" className="mc-btn mc-btn-secondary mc-btn-sm" onClick={onOpenData}>
                <Table2 size={16} />
                Open data
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

export default function BatchPage() {
  const { user } = useSelector((state) => state.auth);
  const canRun = can(user, AREAS.VALIDATION, ACTIONS.RUN);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { runId } = useParams();
  const id = Number(runId) || null;
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === searchParams.get("tab")) ? searchParams.get("tab") : "summary";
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
    <Link className="mc-btn mc-btn-secondary" to="/batches">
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
  const completed = run.status === "Done" && !counts.needs_review;
  const mine = isMine(run, user);
  const owner = runOwner(run);
  const canResume = canRun && mine && (unfinished || (run.status === "Done" && counts.needs_review > 0));
  const scheduled = run.run_type === "Scheduled";
  const RunIcon = scheduled ? CalendarClock : User;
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
              <span className={`mc-chip ${scheduled ? "mc-chip--info" : "mc-chip--neutral"}`}>
                <RunIcon size={14} aria-hidden="true" />
                {run.run_type} · {owner}
              </span>{" "}
              {run.file_name} · {run.gpo || "No GPO"} · {run.validation_type} validation ·{" "}
              <span className={`mc-chip ${st.chip}`}>{st.label}</span>{" "}
              {run.started_at
                ? `· started ${formatDateTime(run.started_at)} by ${run.started_by || owner}`
                : `· uploaded ${formatDateTime(run.created_at)} by ${run.created_by}`}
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
            {completed && counts.rows.Done > 0 && (
              <button type="button" className="mc-btn mc-btn-primary" disabled={exporting} onClick={exportAll}>
                {exporting ? <Loader2 size={18} className="vr-spin" /> : <Download size={18} />}
                {exporting ? "Preparing…" : "Download output"}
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
            <SummaryTab
              detail={detail}
              owner={owner}
              mine={mine}
              canSeeRules={can(user, AREAS.ADMIN)}
              onOpenData={() => showTab("data")}
            />
          ) : tab === "audit" ? (
            <BatchAudit run={run} />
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
