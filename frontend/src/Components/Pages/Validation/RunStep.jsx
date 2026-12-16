import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BellRing,
  CalendarRange,
  CheckCircle2,
  Database,
  FastForward,
  GitMerge,
  Hash,
  Landmark,
  Loader2,
  Play,
  Repeat,
  RotateCw,
  Search,
  Split,
  Tags,
  XCircle,
} from "lucide-react";
import ConfirmModal from "../../common/ConfirmModal";
import HelpButton from "../../common/HelpButton";
import { HELP_TOPICS } from "../../common/helpTopics";
import { rerunCheck, runChecks } from "../../../api/validationApi";
import { errorText } from "../../../utils/errorText";
import { notify } from "../../../utils/notify";
import { useRows } from "./actions";
import { plural } from "./validationData";
import "./RunStep.css";

const ICONS = { rodb: Database, hin: Hash, dea: BadgeCheck, b340: Landmark, cot: Tags, cyclic: Repeat, parent: GitMerge, dates: CalendarRange };
const CHIP = {
  "Not started": "mc-chip--neutral",
  Running: "mc-chip--run",
  Done: "mc-chip--ok",
  "Needs review": "mc-chip--warn",
  Failed: "mc-chip--err",
};
const isDone = (c) => c.status === "Done" || c.status === "Needs review";

function StatusChip({ status, label }) {
  return (
    <span className={`mc-chip ${CHIP[status] || "mc-chip--neutral"}`}>
      {status === "Running" && <Loader2 size={13} className="vr-spin" />}
      {label || status}
    </span>
  );
}

function Preview({ run }) {
  const [open, setOpen] = useState(false);
  const rowsQ = useRows(run.run_id, { page: 1, size: 100 }, open);
  const rows = rowsQ.data?.rows || [];
  return (
    <details className="vr-details" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Preview the records in this batch</summary>
      {rowsQ.isLoading && open ? (
        <p className="mc-caption">Loading records…</p>
      ) : (
        <div className="mc-table-wrap vr-preview">
          <table className="mc-table">
            <caption className="mc-sr-only">Records in batch {run.run_id}</caption>
            <thead>
              <tr>
                <th scope="col" className="vr-col-no">Row</th>
                <th scope="col">Name</th>
                <th scope="col">HIN</th>
                <th scope="col">DEA</th>
                <th scope="col">340B ID</th>
                <th scope="col">COT</th>
                <th scope="col">City</th>
                <th scope="col">State</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.row_no}>
                  <td className="vr-col-no">{r.row_no}</td>
                  <td>{r.input.name || <span className="mc-caption">no name</span>}</td>
                  <td>{r.input.hin || "—"}</td>
                  <td>{r.input.dea || "—"}</td>
                  <td>{r.input.b340 || "—"}</td>
                  <td>{r.input.cot || "—"}</td>
                  <td>{r.input.city || "—"}</td>
                  <td>{r.input.state || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {run.total_rows > rows.length && rows.length > 0 && (
            <p className="mc-caption">
              Showing the first {rows.length} of {plural(run.total_rows, "record")}. Every record is in Validation history.
            </p>
          )}
        </div>
      )}
    </details>
  );
}

export default function RunStep({ detail, flow, canRun, onChanged, onEditMapping, onReview }) {
  const { run } = detail;
  const [busy, setBusy] = useState("");
  const [again, setAgain] = useState(null);
  const skippedQ = useRows(run.run_id, { status: "Skipped", page: 1, size: 100 }, run.skipped_rows > 0);
  const skipped = skippedQ.data?.rows || [];

  const stages = flow?.stages || [];
  const checks = stages.flatMap((s) => s.checks);
  const step = run.run_mode === "Step by step";
  const running = run.status === "Running";
  const failed = run.status === "Failed";
  const allDone = !!flow?.all_done;
  const anyDone = checks.some(isDone);
  const open = flow?.review.open || 0;
  const next = stages.findIndex((s) => !s.done);
  const pct = run.ready_rows ? Math.round((run.processed_rows / run.ready_rows) * 100) : 0;

  const start = async (keys, label) => {
    setBusy(label);
    try {
      const res = await runChecks(run.run_id, keys);
      if (res.run.status === "Running") {
        notify.info("Checks started", `Using rules version ${res.run.version_no}. You can leave this page; the checks keep running.`);
      } else {
        res.stages
          .flatMap((s) => s.checks)
          .filter((c) => keys.includes(c.key))
          .forEach((c) => (c.status === "Needs review" ? notify.warning : notify.success)(`${c.name} finished`, c.result));
      }
      onChanged();
    } catch (err) {
      notify.error("The checks didn't start", errorText(err, "Try again."));
    } finally {
      setBusy("");
    }
  };

  const runAgain = async () => {
    const { check } = again;
    try {
      const res = await rerunCheck(run.run_id, check.key);
      notify.info(`${check.name} is running again`, res.run.status === "Running" ? "Results refresh when it finishes." : "Results are up to date.");
      setAgain(null);
      onChanged();
    } catch (err) {
      notify.error(`${check.name} didn't run again`, errorText(err, "Try again."));
    }
  };

  const askAgain = (check, stageIx) => {
    const engine = !["cyclic", "parent", "dates"].includes(check.key);
    const later = step
      ? stages.slice(stageIx + 1).flatMap((s) => s.checks).filter(isDone)
      : engine
        ? checks.filter((c) => c.key !== check.key)
        : [];
    setAgain({ check, later });
  };

  const footText = running ? (
    <>
      <BellRing size={15} aria-hidden="true" /> Checks are running in the background. You can leave this page; progress is saved.
    </>
  ) : allDone ? (
    open ? (
      `All checks finished. ${plural(open, "item")} need${open === 1 ? "s" : ""} your decision.`
    ) : (
      "All checks finished. Nothing needs review."
    )
  ) : failed ? (
    "A check failed. Retry it to continue."
  ) : !run.ready_rows && run.status === "Mapped" ? (
    `All ${plural(run.skipped_rows, "row")} are missing required values, so there is nothing to check yet. Change the mapping or upload a corrected file.`
  ) : step ? (
    "Run each stage in order."
  ) : (
    "Select Run all checks. Checks in the same stage run at the same time."
  );

  return (
    <section className="mc-card">
      <div className="mc-card-head">
        <div className="mc-card-head-titles">
          <h2>
            3. Run checks <HelpButton topic="order" />
          </h2>
        </div>
        <span className="mc-caption vr-run-mode">
          {step ? "Step by step: run each check in order." : "Validate all: one click runs every check in order."}
        </span>
      </div>
      <div className="mc-card-body">
        {flow?.map_skipped && run.status === "Mapped" && (
          <div className="mc-banner mc-banner--ok vr-banner-act">
            <FastForward size={18} />
            <div className="mc-banner-body">
              <b>Column mapping skipped</b>
              <span>
                The saved {run.gpo} mapping matched all {run.columns.length} columns in your file, so you can run the checks
                straight away.
              </span>
            </div>
            {canRun && (
              <button type="button" className="mc-btn mc-btn-secondary mc-btn-sm" onClick={onEditMapping}>
                Open mapping anyway
              </button>
            )}
          </div>
        )}

        {failed && (
          <div className="mc-banner mc-banner--err" role="alert">
            <XCircle size={18} />
            <div className="mc-banner-body">
              <b>The checks stopped before they finished</b>
              <span>{run.error || "Something went wrong while checking the records."} Records already checked are saved.</span>
            </div>
          </div>
        )}

        {!flow ? (
          <p className="mc-caption">Loading the checks…</p>
        ) : stages.length === 0 ? (
          <div className="mc-banner mc-banner--warn">
            <XCircle size={18} />
            <div className="mc-banner-body">
              <b>No checks to run</b>
              <span>The published Business setup rules have no decision tree yet. Publish one, then come back.</span>
            </div>
          </div>
        ) : (
          <ol className="vr-stages" aria-label="Checks in run order">
            {stages.map((stage, si) => {
              const locked = next !== -1 && si > next;
              const isNext = si === next && !running;
              const notStarted = stage.checks.filter((c) => c.status === "Not started");
              const runStage = step && canRun && si === next && stage.parallel && notStarted.length > 1 && !running && !failed;
              return (
                <li key={stage.name} className={`vr-stage ${locked ? "is-locked" : ""} ${isNext ? "is-next" : ""}`}>
                  <div className="vr-stage-h">
                    <span className="vr-stage-n">Stage {si + 1}</span>
                    <b>{stage.name}</b>
                    {stage.parallel && (
                      <span className="mc-chip mc-chip--info">
                        <Split size={13} />
                        Run at the same time
                      </span>
                    )}
                    {stage.done && (
                      <span className="mc-chip mc-chip--ok">
                        <CheckCircle2 size={13} />
                        Stage done
                      </span>
                    )}
                    {runStage && (
                      <button
                        type="button"
                        className="mc-btn mc-btn-secondary mc-btn-sm vr-stage-run"
                        disabled={!!busy}
                        onClick={() => start(notStarted.map((c) => c.key), `stage-${si}`)}
                      >
                        {busy === `stage-${si}` ? <Loader2 size={16} className="vr-spin" /> : <Play size={16} />}
                        Run all {notStarted.length} in this stage
                      </button>
                    )}
                  </div>
                  <ol className="vr-checks" aria-label={`Stage ${si + 1} checks`}>
                    {stage.checks.map((c) => {
                      const Icon = ICONS[c.key] || Search;
                      const isRunning = c.status === "Running";
                      return (
                        <li key={c.key} className={`vr-runcheck ${locked ? "is-locked" : ""}`}>
                          <span className="vr-check-ic">
                            <Icon size={18} />
                          </span>
                          <div className="vr-check-meta">
                            <span className="vr-check-t">
                              {c.name} {HELP_TOPICS[c.key] && <HelpButton topic={c.key} />} <StatusChip status={c.status} />
                            </span>
                            <span className="mc-caption">
                              {isRunning
                                ? `${run.processed_rows.toLocaleString()} of ${plural(run.ready_rows, "record")} checked${c.external ? ` with ${c.external}` : ""}…`
                                : c.result || (locked ? `Runs after stage ${si}, ${stages[si - 1].name}.` : failed ? "Stopped before the end." : "Not run yet.")}
                            </span>
                            {isRunning && (
                              <div
                                className="vr-progress"
                                role="progressbar"
                                aria-label={`${c.name} progress`}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-valuenow={pct}
                              >
                                <span style={{ width: `${pct}%` }} />
                              </div>
                            )}
                          </div>
                          {canRun && (
                            <div className="vr-check-act">
                              {c.status === "Failed" && (
                                <button type="button" className="mc-btn mc-btn-primary mc-btn-sm" disabled={!!busy} onClick={() => start(step ? [c.key] : [], c.key)}>
                                  {busy === c.key ? <Loader2 size={16} className="vr-spin" /> : <RotateCw size={16} />}
                                  Retry
                                </button>
                              )}
                              {step && c.status === "Not started" && !locked && !failed && (
                                <button
                                  type="button"
                                  className="mc-btn mc-btn-primary mc-btn-sm"
                                  disabled={!!busy || running}
                                  onClick={() => start([c.key], c.key)}
                                >
                                  {busy === c.key ? <Loader2 size={16} className="vr-spin" /> : <Play size={16} />}
                                  Run
                                </button>
                              )}
                              {isDone(c) && !running && !flow.staged && (
                                <button
                                  type="button"
                                  className="mc-btn mc-btn-ghost mc-btn-sm"
                                  aria-label={`Run ${c.name} again`}
                                  disabled={!!busy}
                                  onClick={() => askAgain(c, si)}
                                >
                                  Run again
                                </button>
                              )}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </li>
              );
            })}
          </ol>
        )}

        <Preview run={run} />

        {skipped.length > 0 && (
          <details className="vr-details">
            <summary>{plural(run.skipped_rows, "row")} skipped because required values are missing</summary>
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
        {run.status === "Mapped" && canRun && !flow?.map_skipped && (
          <button type="button" className="mc-btn mc-btn-ghost" disabled={!!busy} onClick={onEditMapping}>
            <ArrowLeft size={18} />
            Change mapping
          </button>
        )}
        <span className="mc-caption vr-foot-start vr-run-foot">{footText}</span>
        {canRun && !step && !allDone && !running && !failed && stages.length > 0 && (
          <button type="button" className="mc-btn mc-btn-primary" disabled={!!busy} onClick={() => start([], "all")}>
            {busy === "all" ? <Loader2 size={18} className="vr-spin" /> : <Play size={18} />}
            {anyDone ? "Run remaining checks" : "Run all checks"}
          </button>
        )}
        {allDone && !running && (
          <button type="button" className="mc-btn mc-btn-primary" onClick={onReview}>
            {open ? `Review ${plural(open, "item")}` : "Continue to staging"}
            <ArrowRight size={18} />
          </button>
        )}
      </div>

      {again && (
        <ConfirmModal
          title={`Run the ${again.check.name} again?`}
          message={
            <>
              Results are refreshed from the source. Decisions you already made are kept.
              {again.later.length > 0 && (
                <>
                  {" "}
                  <b>{again.later.map((c) => c.name).join(", ")}</b> {step ? "will need to run again" : "will run again too"} because{" "}
                  {again.later.length > 1 ? "they use" : "it uses"} this result.
                </>
              )}
            </>
          }
          confirmLabel="Run again"
          busyLabel="Starting…"
          onClose={() => setAgain(null)}
          onConfirm={runAgain}
        />
      )}
    </section>
  );
}
