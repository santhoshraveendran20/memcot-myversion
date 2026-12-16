import { useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Bookmark, Check, CloudCheck, Eye, FilePlus2, Play, Route, SearchX } from "lucide-react";
import Layouts from "../Layouts/Layouts";
import ConfirmModal from "../../common/ConfirmModal";
import HelpButton from "../../common/HelpButton";
import EmptyState from "../../common/EmptyState";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import UploadStep from "./UploadStep";
import MapStep from "./MapStep";
import RunStep from "./RunStep";
import ReviewStep from "./ReviewStep";
import StageStep from "./StageStep";
import { useFields, useFlow, useGpoList, useRun, useRuns, useUnfinished } from "./actions";
import { errorStatus } from "../../../utils/errorText";
import { formatDateTime } from "../../../utils/formatDate";
import { notify } from "../../../utils/notify";
import { ACTIONS, AREAS, can } from "../../../utils/permissions";
import { STEPS, plural, stepOf } from "./validationData";
import "./validationShared.css";
import "./ValidateRoster.css";

function Stepper({ current }) {
  return (
    <section className="mc-card vr-stepper-card" aria-label="Progress">
      <div className="vr-flowbadge-row">
        <span className="vr-flowbadge">
          <Route size={14} aria-hidden="true" />
          Same five steps in every module
        </span>
        <HelpButton topic="flow" />
      </div>
      <ol className="vr-stepper" aria-label="Ad hoc validation progress">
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

function BatchBar({ run }) {
  const items = [
    ["Batch", run.run_id],
    ["File", run.file_name],
    ["GPO", run.gpo || "—"],
    ["Records", run.total_rows.toLocaleString()],
    ["Type", run.run_mode],
  ];
  return (
    <section className="mc-card vr-batchbar" aria-label="Batch summary">
      {items.map(([k, v]) => (
        <div className="vr-kv" key={k}>
          <span className="mc-caption">{k}</span>
          <b>{v}</b>
        </div>
      ))}
      <span className="mc-caption vr-batchbar-end">
        <CloudCheck size={15} aria-hidden="true" />
        Progress saved automatically
      </span>
    </section>
  );
}

export default function ValidateRoster() {
  const { user } = useSelector((state) => state.auth);
  const canRun = can(user, AREAS.VALIDATION, ACTIONS.RUN);
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const runId = Number(searchParams.get("run")) || null;
  const [view, setView] = useState(null);
  const [hiddenResume, setHiddenResume] = useState(null);
  const [confirmNew, setConfirmNew] = useState(false);

  const runQ = useRun(runId);
  const { data: fields } = useFields();
  const runsQ = useRuns({ page: 1, size: 25 });
  const gposQ = useGpoList();
  const unfinishedQ = useUnfinished(canRun && !runId);
  const detail = runQ.data;
  const run = detail?.run;
  const flowQ = useFlow(runId, run?.status);
  const flow = flowQ.data?.run?.run_id === runId ? flowQ.data : null;

  const lastStatus = useRef(null);
  useEffect(() => {
    const prev = lastStatus.current;
    lastStatus.current = run ? `${run.run_id}:${run.status}` : null;
    if (!run || prev !== `${run.run_id}:Running` || run.status === "Running") return;
    if (run.status === "Done") {
      const n = detail.counts?.needs_review || 0;
      if (n) notify.warning(`Checks finished for batch ${run.run_id}`, `${plural(n, "record")} need${n === 1 ? "s" : ""} your decision. Nothing is staged until you decide them.`);
      else notify.success(`Checks finished for batch ${run.run_id}`, "Continue when you are ready.");
    } else if (run.status === "Failed") {
      notify.error(`Checks stopped for batch ${run.run_id}`, "Retry them from Run checks. Records already checked are saved.");
    }
  }, [run, detail]);

  const gpos = gposQ.data || (runsQ.data?.gpos || []).map((name) => ({ name, has_mapping: false }));
  const resume = unfinishedQ.data?.run ? unfinishedQ.data : null;
  const unfinished = resume?.run;
  const showResume = !runId && canRun && !!unfinished && hiddenResume !== unfinished.run_id;

  const openRun = (id, nextView = null) => {
    setView(nextView);
    queryClient.invalidateQueries({ queryKey: ["val-runs"] });
    queryClient.invalidateQueries({ queryKey: ["val-unfinished"] });
    setSearchParams(id ? { run: String(id) } : {});
  };

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["val-run", runId] });
    queryClient.invalidateQueries({ queryKey: ["val-runs"] });
    queryClient.invalidateQueries({ queryKey: ["val-rows", runId] });
    queryClient.invalidateQueries({ queryKey: ["val-flow", runId] });
    queryClient.invalidateQueries({ queryKey: ["val-review", runId] });
    queryClient.invalidateQueries({ queryKey: ["val-unfinished"] });
  };

  let step = runId ? stepOf(run?.status) : 0;
  if (view === "map" && run?.status === "Mapped") step = 1;
  if (run?.status === "Done" && flow) {
    if (flow.staged || (view === "stage" && flow.all_done && !flow.review.open)) step = 4;
    else if (!flow.all_done || view === "run") step = 2;
    else step = 3;
  }
  const waitingForFlow = run?.status === "Done" && !flow && !flowQ.isError;

  const shownStep = waitingForFlow ? -1 : step;
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [shownStep]);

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
      return <UploadStep gpos={gpos} gposLoading={gposQ.isLoading && runsQ.isLoading} onUploaded={openRun} />;
    }
    if (runQ.isLoading || waitingForFlow) return <LoadingSkeleton rows={6} />;
    if (runQ.isError || flowQ.isError) {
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
              <button
                type="button"
                className="mc-btn mc-btn-secondary"
                onClick={() => (runQ.isError ? runQ.refetch() : flowQ.refetch())}
              >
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
            setView(null);
            refresh();
          }}
          onBack={() => (run.status === "Mapped" ? setView(null) : openRun(null))}
        />
      );
    }
    if (step === 2) {
      return (
        <RunStep
          detail={detail}
          flow={flow}
          canRun={canRun}
          onChanged={() => {
            setView("run");
            refresh();
          }}
          onEditMapping={() => setView("map")}
          onReview={() => setView(null)}
        />
      );
    }
    if (step === 3) {
      return (
        <ReviewStep
          key={run.run_id}
          detail={detail}
          onBack={() => setView("run")}
          onContinue={() => setView("stage")}
          onChanged={refresh}
        />
      );
    }
    return (
      <StageStep
        key={run.run_id}
        detail={detail}
        flow={flow}
        canRun={canRun}
        onBack={() => setView(null)}
        onChanged={refresh}
        onNew={() => openRun(null)}
      />
    );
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
              <button type="button" className="mc-btn mc-btn-secondary" onClick={() => setConfirmNew(true)}>
                <FilePlus2 size={18} />
                Start a new batch
              </button>
            </div>
          )}
        </div>

        {showResume && (
          <section className="vr-resume" aria-labelledby="vr-resume-title">
            <span className="vr-resume-icon">
              <Bookmark size={18} />
            </span>
            <div className="vr-resume-text">
              <b id="vr-resume-title">
                You have {resume.count > 1 ? `${resume.count} unfinished batches` : "an unfinished batch"} <HelpButton topic="resume" />
              </b>
              <span>
                Batch {unfinished.run_id} · {unfinished.file_name} · {plural(unfinished.total_rows, "record")} ·{" "}
                {unfinished.status === "Running"
                  ? `checks are still running at step ${resume.step + 1}, ${resume.step_name}`
                  : unfinished.status === "Failed"
                    ? `checks stopped at step ${resume.step + 1}, ${resume.step_name}`
                    : `stopped at step ${resume.step + 1}, ${resume.step_name}`}
              </span>
              <span className="mc-caption">
                Uploaded {formatDateTime(unfinished.created_at)}
                {resume.last_at && formatDateTime(resume.last_at) !== formatDateTime(unfinished.created_at)
                  ? ` · Last saved ${formatDateTime(resume.last_at)}`
                  : ""}
                {resume.count > 1 && (
                  <>
                    {" · "}
                    <Link to="/batches">
                      {plural(resume.count - 1, "other unfinished batch", "other unfinished batches")} in Validation history
                    </Link>
                  </>
                )}
              </span>
            </div>
            <div className="vr-resume-actions">
              <button
                type="button"
                className="mc-btn mc-btn-secondary"
                onClick={() => {
                  setHiddenResume(unfinished.run_id);
                  notify.info(`Batch ${unfinished.run_id} is saved`, "It shows here again next time you open Ad hoc validation.");
                }}
              >
                Not now
              </button>
              <button
                type="button"
                className="mc-btn mc-btn-primary"
                onClick={() => openRun(unfinished.run_id, resume.step === 4 ? "stage" : null)}
              >
                <Play size={18} />
                Resume batch {unfinished.run_id}
              </button>
            </div>
          </section>
        )}

        <Stepper current={step} />
        {run && <BatchBar run={run} />}
        {renderStep()}
      </div>

      {confirmNew && (
        <ConfirmModal
          title="Start a new batch?"
          message={
            flow?.staged
              ? `Batch ${runId} is staged and saved.`
              : `Batch ${runId} stays saved. You can resume it later from Validation history or from the banner on this page.`
          }
          confirmLabel="Start new batch"
          onClose={() => setConfirmNew(false)}
          onConfirm={() => {
            setConfirmNew(false);
            openRun(null);
            notify.info("New batch started", "Add a file to begin.");
          }}
        />
      )}
    </Layouts>
  );
}
