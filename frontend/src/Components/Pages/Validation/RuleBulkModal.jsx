import { useState } from "react";
import { AlertTriangle, Info } from "lucide-react";
import AppModal from "../../common/AppModal";
import Dropdown from "../../common/Dropdown";
import HelpButton from "../../common/HelpButton";
import { ruleCandidates, snapshot } from "./reviewItems";
import { plural } from "./validationData";

const THRESHOLDS = [95, 97, 98, 99].map((v) => ({ value: String(v), label: `${v}%` }));

export default function RuleBulkModal({ items, onApply, onClose }) {
  const [threshold, setThreshold] = useState("97");
  const [useMatch, setUseMatch] = useState(true);
  const [useCot, setUseCot] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const c = ruleCandidates(items, Number(threshold));
  const list = [...(useMatch ? c.match : []), ...(useCot ? c.cot : [])];
  const open = items.filter((it) => !it.decision).length;

  const apply = async () => {
    if (!list.length) {
      setError("No items match the rules you picked. Choose another rule or a lower threshold.");
      return;
    }
    const rules = [useMatch && c.match.length ? `top match at ${threshold}%+ with a 2-point lead` : "", useCot && c.cot.length ? "suggested Class of Trade where 2+ sources agree" : ""]
      .filter(Boolean)
      .join("; ");
    setBusy(true);
    const ok = await onApply(
      list.map((it) => ({ id: it.id, v: it.kind === "match" ? "top" : "suggest", comment: "" })),
      `Rule-based bulk: ${rules}`,
      { items: list.map(snapshot), desc: `Rule-based bulk on ${plural(list.length, "item")}` },
    );
    setBusy(false);
    if (ok) onClose(list.length);
  };

  return (
    <AppModal
      title="Bulk actions"
      wide
      busy={busy}
      onClose={() => onClose(0)}
      footer={
        <>
          <button type="button" className="mc-btn mc-btn-secondary" disabled={busy} onClick={() => onClose(0)}>
            Cancel
          </button>
          <button type="button" className="mc-btn mc-btn-primary" disabled={busy} aria-disabled={!list.length || undefined} onClick={apply}>
            {busy ? "Applying…" : list.length ? `Apply to ${plural(list.length, "item")}` : "Apply"}
          </button>
        </>
      }
    >
      <p>
        Apply a safe rule to many items at once. <HelpButton topic="bulk" />
      </p>
      <div className="vr-rb-list">
        <label className={`vr-mode-opt ${useMatch ? "is-selected" : ""}`}>
          <input type="checkbox" checked={useMatch} onChange={(e) => setUseMatch(e.target.checked)} />
          <span className="vr-rb-box" aria-hidden="true" />
          <span className="vr-mode-text">
            <b>Accept the top match</b>
            <span className="mc-caption">
              For close matches where the best score is at least the threshold and leads the next by 2 points or more.{" "}
              <b>{plural(c.match.length, "item")}</b>
            </span>
          </span>
        </label>
        <div className="mc-field vr-rb-thr">
          <label className="mc-field-label" htmlFor="vr-rb-thr">
            Best score at least
          </label>
          <Dropdown id="vr-rb-thr" size="sm" value={threshold} options={THRESHOLDS} onChange={(v) => setThreshold(v)} />
        </div>
        <label className={`vr-mode-opt ${useCot ? "is-selected" : ""}`}>
          <input type="checkbox" checked={useCot} onChange={(e) => setUseCot(e.target.checked)} />
          <span className="vr-rb-box" aria-hidden="true" />
          <span className="vr-mode-text">
            <b>Accept the suggested Class of Trade</b>
            <span className="mc-caption">
              Only where 2 or more sources agree on the suggestion. No override reason is needed. <b>{plural(c.cot.length, "item")}</b>
            </span>
          </span>
        </label>
      </div>
      <div className={`mc-banner ${list.length ? "mc-banner--info" : "mc-banner--warn"}`} aria-live="polite">
        {list.length ? <Info size={18} /> : <AlertTriangle size={18} />}
        <div className="mc-banner-body">
          <b>{list.length ? `${plural(list.length, "item")} will be decided` : "No items match these rules"}</b>
          <span>
            {list.length
              ? `${(open - list.length).toLocaleString()} stay in the queue for you. Everything is saved in the audit log and you can undo it.`
              : "Try a lower threshold or another rule."}
          </span>
        </div>
      </div>
      {error && (
        <p className="mc-err-msg" role="alert">
          {error}
        </p>
      )}
    </AppModal>
  );
}
