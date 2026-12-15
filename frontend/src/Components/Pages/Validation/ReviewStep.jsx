import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, ArrowRight, Eye, PanelRight, Table2, TableProperties, Wand2 } from "lucide-react";
import AppModal from "../../common/AppModal";
import EmptyState from "../../common/EmptyState";
import HelpButton from "../../common/HelpButton";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import { decideItems } from "../../../api/validationApi";
import { errorText } from "../../../utils/errorText";
import { notify } from "../../../utils/notify";
import AllRecords from "./AllRecords";
import ReviewOne from "./ReviewOne";
import ReviewTable from "./ReviewTable";
import RuleBulkModal from "./RuleBulkModal";
import { DecisionCard } from "./ReviewDecision";
import { useCanEditRecords, useReview } from "./actions";
import { recordKey } from "./reviewItems";
import { plural } from "./validationData";
import "./ReviewTable.css";
import "./ReviewStep.css";

const VIEWS = [
  ["table", "Table", TableProperties],
  ["one", "One record", PanelRight],
  ["all", "All records", Table2],
];
const noop = () => {};

export default function ReviewStep({ detail, onBack, onContinue, onChanged }) {
  const { run } = detail;
  const queryClient = useQueryClient();
  const reviewQ = useReview(run.run_id);
  const { canEdit } = useCanEditRecords(run);
  const [view, setView] = useState("table");
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState([]);
  const [detailsOf, setDetailsOf] = useState(null);
  const [rules, setRules] = useState(false);
  const gridQuery = useRef({});

  const review = reviewQ.data;
  const canDecide = canEdit && !review?.staged;
  const items = review?.items || [];
  const left = items.filter((it) => !it.decision).length;

  const store = (res) => {
    queryClient.setQueryData(["val-review", run.run_id], res);
    onChanged();
  };

  const decide = async (list, note, undoEntry) => {
    setBusy(true);
    try {
      const res = await decideItems(run.run_id, list, note);
      store(res);
      if (undoEntry) setUndo((u) => [...u.slice(-19), undoEntry]);
      return res;
    } catch (err) {
      notify.error("Decision not saved", errorText(err, "Try again."));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async () => {
    const last = undo[undo.length - 1];
    if (!last) return;
    setBusy(true);
    try {
      store(await decideItems(run.run_id, last.items, `Undo: ${last.desc}`));
      setUndo((u) => u.slice(0, -1));
      notify.info("Undone", last.desc);
    } catch (err) {
      notify.error("Couldn't undo", errorText(err, "Try again."));
    } finally {
      setBusy(false);
    }
  };

  const handleContinue = () => {
    if (left) {
      notify.warning(
        `${plural(left, "item")} still need${left === 1 ? "s" : ""} a decision`,
        "The table shows the ones left. Tick rows to decide many at once.",
      );
      setView("table");
      return;
    }
    onContinue();
  };

  const detailItem = detailsOf && items.find((it) => it.id === detailsOf);
  const detailGroup = detailItem ? items.filter((it) => recordKey(it) === recordKey(detailItem)) : [];

  const renderBody = () => {
    if (reviewQ.isLoading) return <LoadingSkeleton rows={8} />;
    if (reviewQ.isError) {
      return (
        <EmptyState
          icon={AlertTriangle}
          title="Couldn't load the items to review"
          text={errorText(reviewQ.error, "Check your connection and try again.")}
          action={
            <button type="button" className="mc-btn mc-btn-secondary" onClick={() => reviewQ.refetch()}>
              Try again
            </button>
          }
        />
      );
    }
    if (view === "all") {
      return (
        <AllRecords
          run={run}
          all={run.total_rows}
          result="all"
          chips={null}
          queryRef={gridQuery}
          resetKey={0}
          refreshKey={0}
          onColumnFilters={noop}
          onTotal={noop}
          onClear={noop}
          canClear={false}
          banner={
            <div className="mc-banner mc-banner--info vr-banner-act vr-all-banner" role="status">
              <Eye size={18} />
              <div className="mc-banner-body">
                <b>View only</b>
                <span>Every record with each source, to check the data. Make decisions in the Table view so there is one place for them.</span>
              </div>
              <button type="button" className="mc-btn mc-btn-secondary mc-btn-sm" onClick={() => setView("table")}>
                <TableProperties size={16} />
                Open Table view
              </button>
            </div>
          }
        />
      );
    }
    if (view === "one") return <ReviewOne review={review} canDecide={canDecide} busy={busy} onDecide={decide} />;
    return (
      <ReviewTable
        run={run}
        review={review}
        canDecide={canDecide}
        busy={busy}
        undo={undo[undo.length - 1]}
        onDecide={decide}
        onUndo={handleUndo}
        onDetails={(it) => setDetailsOf(it.id)}
      />
    );
  };

  return (
    <section className="mc-card vr-rv">
      <div className="mc-card-head vr-rv-head">
        <div className="mc-card-head-titles vr-rv-title">
          <h2>
            4. Review <HelpButton topic="review" />
          </h2>
          {review && (
            <span className={`mc-chip ${left ? "mc-chip--warn" : "mc-chip--ok"}`} aria-live="polite">
              {left ? `${left.toLocaleString()} of ${items.length.toLocaleString()} left` : "All decided"}
            </span>
          )}
        </div>
        <div className="vr-rv-tools">
          {canDecide && (
            <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" disabled={!review || busy} onClick={() => setRules(true)}>
              <Wand2 size={16} />
              Rule-based bulk
            </button>
          )}
          <div className="vr-dt-seg" role="group" aria-label="Review view">
            {VIEWS.map(([key, label, icon]) => {
              const Icon = icon;
              return (
                <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}>
                  <Icon size={15} />
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className="mc-card-body vr-rv-body">{renderBody()}</div>
      <div className="vr-card-foot">
        <button type="button" className="mc-btn mc-btn-secondary vr-foot-start" onClick={onBack}>
          <ArrowLeft size={18} />
          Back to checks
        </button>
        <span className="mc-caption" id="vr-rv-hint">
          {review ? (left ? `Decide ${left.toLocaleString()} more to continue.` : "Everything is decided.") : ""}
        </span>
        <button
          type="button"
          className="mc-btn mc-btn-primary"
          aria-disabled={!review || left > 0 || undefined}
          aria-describedby="vr-rv-hint"
          disabled={!review}
          onClick={handleContinue}
        >
          Continue to staging
          <ArrowRight size={18} />
        </button>
      </div>

      {detailItem && (
        <AppModal title={detailItem.record} wide onClose={() => setDetailsOf(null)}>
          <p className="mc-caption vr-det-cap">
            {detailItem.kind === "match" || detailItem.kind === "cot" ? `Row ${detailItem.row_no.toLocaleString()} in your file · ` : ""}
            {plural(detailGroup.length, "decision")} for this record
          </p>
          <div className="vr-dcards">
            {detailGroup.map((it) => (
              <DecisionCard key={it.id} item={it} canDecide={canDecide} busy={busy} onDecide={decide} />
            ))}
          </div>
        </AppModal>
      )}

      {rules && review && (
        <RuleBulkModal
          items={items}
          onApply={decide}
          onClose={(n) => {
            setRules(false);
            if (n) notify.success(`Bulk action applied to ${plural(n, "item")}`, "Select Undo above the table to reverse it.");
          }}
        />
      )}
    </section>
  );
}
