import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, PartyPopper, Search } from "lucide-react";
import EmptyState from "../../common/EmptyState";
import { DecisionCard } from "./ReviewDecision";
import { recordKey } from "./reviewItems";
import { plural } from "./validationData";

const SHOW = [
  ["open", "To decide"],
  ["done", "Decided"],
  ["", "All"],
];

export default function ReviewOne({ review, canDecide, busy, onDecide }) {
  const [show, setShow] = useState("open");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(null);

  const groups = useMemo(() => {
    const map = new Map();
    review.items.forEach((it) => {
      const key = recordKey(it);
      if (!map.has(key)) map.set(key, { key, title: it.record, row: it.kind === "match" || it.kind === "cot" ? it.row_no : null, items: [] });
      map.get(key).items.push(it);
    });
    return [...map.values()];
  }, [review.items]);

  const text = q.trim().toLowerCase();
  const list = groups.filter((g) => {
    const open = g.items.some((it) => !it.decision);
    if (show === "open" && !open) return false;
    if (show === "done" && open) return false;
    if (!text) return true;
    return `${g.title} ${g.row ?? ""} ${g.items.map((it) => `${it.check_name} ${it.file} ${it.suggest}`).join(" ")}`.toLowerCase().includes(text);
  });
  const current = list.find((g) => g.key === sel) || list[0] || null;
  const ix = current ? list.indexOf(current) : -1;

  return (
    <div className="vr-one">
      <div className="vr-one-list">
        <div className="vr-dt-seg" role="group" aria-label="Show records">
          {SHOW.map(([v, label]) => (
            <button key={label} type="button" aria-pressed={show === v} onClick={() => setShow(v)}>
              {label}
            </button>
          ))}
        </div>
        <div className="vr-search">
          <Search size={16} />
          <label htmlFor="vr-one-q" className="mc-sr-only">
            Search records
          </label>
          <input id="vr-one-q" type="search" className="mc-input" placeholder="Search records" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <p className="mc-caption" aria-live="polite">
          {plural(list.length, "record")}
        </p>
        <ul className="vr-one-items" aria-label="Records to review">
          {list.map((g) => {
            const open = g.items.filter((it) => !it.decision).length;
            return (
              <li key={g.key}>
                <button type="button" className={`vr-one-item ${current?.key === g.key ? "is-on" : ""}`} aria-current={current?.key === g.key || undefined} onClick={() => setSel(g.key)}>
                  <b>{g.title}</b>
                  <span className="mc-caption">
                    {g.row ? `Row ${g.row.toLocaleString()} · ` : ""}
                    {g.items.map((it) => it.check_name).join(", ")}
                  </span>
                  <span className={`mc-chip ${open ? "mc-chip--warn" : "mc-chip--ok"}`}>{open ? `${open} to decide` : "Decided"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="vr-one-pane">
        {!current ? (
          <EmptyState
            icon={PartyPopper}
            title={show === "open" && !text ? "Everything is decided" : "Nothing matches"}
            text={show === "open" && !text ? "Continue to staging when you are ready." : "Change the search or show all records."}
          />
        ) : (
          <>
            <div className="vr-one-head">
              <div>
                <h3 tabIndex={-1}>{current.title}</h3>
                <p className="mc-caption">
                  {current.row ? `Row ${current.row.toLocaleString()} in your file · ` : ""}
                  {plural(current.items.length, "decision")} for this record
                </p>
              </div>
              <div className="vr-one-nav">
                <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" disabled={ix <= 0} onClick={() => setSel(list[ix - 1].key)}>
                  <ChevronLeft size={16} />
                  Previous
                </button>
                <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" disabled={ix >= list.length - 1} onClick={() => setSel(list[ix + 1].key)}>
                  Next
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
            <div className="vr-dcards">
              {current.items.map((it) => (
                <DecisionCard key={it.id} item={it} canDecide={canDecide} busy={busy} onDecide={onDecide} />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
