import { useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Bookmark, Check, Eye, FilePlus2, Play, SearchX } from "lucide-react";
import Layouts from "../Layouts/Layouts";
import HelpButton from "../../common/HelpButton";
import EmptyState from "../../common/EmptyState";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import UploadStep from "./UploadStep";
import MapStep from "./MapStep";
import RunStep from "./RunStep";
import ReviewStep from "./ReviewStep";
import { useFields, useRun, useRuns } from "./actions";
import { rerun } from "../../../api/validationApi";
import { errorStatus, errorText } from "../../../utils/errorText";
import { formatDateTime } from "../../../utils/formatDate";
import { notify } from "../../../utils/notify";
import { ACTIONS, AREAS, can } from "../../../utils/permissions";
import { STEPS, plural, runStatus, stepOf } from "./validationData";
import "./validation.css";

function Stepper({ current }) {
  return (
    <section className="mc-card vr-stepper-card" aria-label="Progress">
      <ol className="vr-stepper">
        {STEPS.map((label, i) => {
          const state = i < current ? "done" : i === current ? "current" : "";
          return (
            <li key={label} className={state} aria-current={state === "current" ? "step" : undefined}>
              <span className="vr-dotnum">{state === "done" ? <Check size={14} /> : i + 1}</span>
              <span>{label}</span>
              <span className="mc-sr-only">{state === "done" ? "(done)" : state === "current" ? "(current step)" : "(not started)"}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function BatchBar({ run, reviewRows }) {
  const st = runStatus(run.status, reviewRows);
  const items = [
    ["Batch", run.run_id],
    ["File", run.file_name],
    ["GPO", run.gpo || "—"],
    ["Records", run.total_rows.toLocaleString()],
    ["Rules version", run.version_no ?? "Not run yet"],
  ];
  return (
    <section className="mc-card vr-batchbar" aria-label="Batch summary">
      {items.map(([k, v]) => (
        <div className="vr-kv" key={k}>
          <span className="mc-caption">{k}</span>
          <b>{v}</b>
        </div>
      ))}
      <span className={`mc-chip ${st.chip}`}>{st.label}</span>
      <span className="mc-caption vr-batchbar-end">
        {run.started_at ? `Started ${formatDateTime(run.started_at)} by ${run.started_by}` : `Uploaded ${formatDateTime(run.created_at)} by ${run.created_by}`}
      </span>
    </section>
  );
}

/**
 * Ad hoc validation: Upload → Map columns → Run checks → Review → Stage & export.
 * The open batch is kept in the URL (?run=<id>), so a refresh or a link from
 * Validation history comes back to the same step.
 */
export default function ValidateRoster() {
  const { user } = useSelector((state) => state.auth);
  const canRun = can(user, AREAS.VALIDATION, ACTIONS.RUN);
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const runId = Number(searchParams.get("run")) || null;
  const [editMapping, setEditMapping] = useState(false);
  const [hideResume, setHideResume] = useState(false);

  const runQ = useRun(runId);
  const { data: fields } = useFields();
  const runsQ = useRuns({ page: 1, size: 25 });
  const detail = runQ.data;
  const run = detail?.run;

  const gpoOptions = useMemo(() => runsQ.data?.gpos || [], [runsQ.data]);
  const unfinished = (runsQ.data?.runs || []).find(
    (r) => r.created_by === user?.email && ["Uploaded", "Mapped", "Running"].includes(r.status),
  );

  const openRun = (id) => {
    setEditMapping(false);
    queryClient.invalidateQueries({ queryKey: ["val-runs"] });
    setSearchParams(id ? { run: String(id) } : {});
  };

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["val-run", runId] });
    queryClient.invalidateQueries({ queryKey: ["val-runs"] });
    queryClient.invalidateQueries({ queryKey: ["val-rows", runId] });
  };

  const handleRerun = async () => {
    try {
      const fresh = await rerun(runId);
      notify.info(`Batch ${fresh.run_id} started`, `Checking the same file with rules version ${fresh.version_no}.`);
      queryClient.invalidateQueries({ queryKey: ["val-runs"] });
      openRun(fresh.run_id);
    } catch (err) {
      notify.error("Couldn't check the file again", errorText(err, "Try again."));
    }
  };

  let step = runId ? stepOf(run?.status) : 0;
  if (editMapping && run?.status === "Mapped") step = 1;

  const renderStep = () => {
    if (!runId) {
      if (!canRun) {
        return (
          <EmptyState
            icon={Eye}
            title="Your role can view results but not check rosters"
            text="Open a batch from Validation history to see its results."
            action={
              <Link className="mc-btn mc-btn-secondary" to="/batches">
                Open Validation history
              </Link>
            }
          />
        );
      }
      return <UploadStep gpoOptions={gpoOptions} onUploaded={openRun} />;
    }
    if (runQ.isLoading) return <LoadingSkeleton rows={6} />;
    if (runQ.isError) {
      const missing = errorStatus(runQ.error) === 404;
      return (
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
      );
    }
    if (step === 1) {
      return (
        <MapStep
          key={`${run.run_id}-${run.status}`}
          detail={detail}
          fields={fields}
          canEdit={canRun}
          onSaved={() => {
            setEditMapping(false);
            refresh();
          }}
          onBack={() => (run.status === "Mapped" ? setEditMapping(false) : openRun(null))}
        />
      );
    }
    if (step === 2) {
      return (
        <RunStep
          detail={detail}
          canRun={canRun}
          onStarted={refresh}
          onEditMapping={() => setEditMapping(true)}
          onRerun={handleRerun}
        />
      );
    }
    return <ReviewStep key={run.run_id} detail={detail} canRun={canRun} onRerun={handleRerun} />;
  };

  return (
    <Layouts>
      <div className="mc-page vr-root">
        <div className="mc-page-head">
          <div className="mc-page-titles">
            <h1 className="vr-title">
              Ad hoc validation <HelpButton topic="adhoc" />
            </h1>
            <p className="mc-page-subtitle">
              Check a GPO roster against Model N, HIBCC, DEA and HRSA. Review only what needs a decision, then export a
              Model N-ready file.
            </p>
          </div>
          {runId && canRun && (
            <div className="mc-page-actions">
              <button type="button" className="mc-btn mc-btn-secondary" onClick={() => openRun(null)}>
                <FilePlus2 size={18} />
                Start a new batch
              </button>
            </div>
          )}
        </div>

        {!runId && canRun && unfinished && !hideResume && (
          <section className="vr-resume" aria-labelledby="vr-resume-title">
            <span className="vr-resume-icon">
              <Bookmark size={18} />
            </span>
            <div className="vr-resume-text">
              <b id="vr-resume-title">You have an unfinished batch</b>
              <span>
                Batch {unfinished.run_id} · {unfinished.file_name} · {plural(unfinished.total_rows, "record")} · stopped at{" "}
                {STEPS[stepOf(unfinished.status)]}
              </span>
              <span className="mc-caption">Uploaded {formatDateTime(unfinished.created_at)}</span>
            </div>
            <div className="vr-resume-actions">
              <button type="button" className="mc-btn mc-btn-secondary" onClick={() => setHideResume(true)}>
                Not now
              </button>
              <button type="button" className="mc-btn mc-btn-primary" onClick={() => openRun(unfinished.run_id)}>
                <Play size={18} />
                Resume batch {unfinished.run_id}
              </button>
            </div>
          </section>
        )}

        <Stepper current={step} />
        {run && <BatchBar run={run} reviewRows={detail.counts?.needs_review} />}
        {renderStep()}
      </div>
    </Layouts>
  );
}
