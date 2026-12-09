import { useRef, useState } from "react";
import { format, parseISO } from "date-fns";
import { Calendar, X } from "lucide-react";
import Popover from "../../common/Popover";

const short = (d) => format(parseISO(d), "MMM d");

const rangeText = ({ from, to }) => {
  if (from && to) return from === to ? short(from) : `${short(from)} – ${short(to)}`;
  if (from) return `From ${short(from)}`;
  if (to) return `Until ${short(to)}`;
  return "Any date";
};

/**
 * Compact date-range filter for a table's filter row: one button that opens
 * From and To in a small popover. value / onChange: { from, to } as "yyyy-mm-dd".
 */
export default function DateRangeFilter({ id, label, value, onChange }) {
  const buttonRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState("");
  const active = !!(value.from || value.to);

  const show = () => {
    setDraft(value);
    setError("");
    setOpen(true);
  };
  const apply = () => {
    if (draft.from && draft.to && draft.to < draft.from) {
      setError("To must be on or after From.");
      return;
    }
    onChange(draft);
    setOpen(false);
    buttonRef.current?.focus();
  };
  const clear = () => {
    onChange({ from: "", to: "" });
    setOpen(false);
  };

  return (
    <div className="vr-drf">
      <button
        ref={buttonRef}
        id={id}
        type="button"
        className={`vr-drf-btn ${active ? "is-on" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${rangeText(value)}`}
        onClick={() => (open ? setOpen(false) : show())}
      >
        <Calendar size={14} />
        <span>{rangeText(value)}</span>
      </button>
      {active && (
        <button type="button" className="vr-drf-x" aria-label={`Clear ${label.toLowerCase()}`} onClick={clear}>
          <X size={14} />
        </button>
      )}
      {open && (
        <Popover
          anchorRef={buttonRef}
          className="vr-drf-pop"
          initialFocus="panel"
          role="dialog"
          aria-label={label}
          onClose={() => setOpen(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              apply();
            }}
          >
            <div className="vr-drf-row">
              <label className="mc-field">
                <span className="mc-field-label">From</span>
                <input
                  className="mc-input"
                  type="date"
                  value={draft.from}
                  onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
                />
              </label>
              <label className="mc-field">
                <span className="mc-field-label">To</span>
                <input
                  className="mc-input"
                  type="date"
                  value={draft.to}
                  aria-invalid={!!error}
                  aria-describedby={error ? `${id}-err` : undefined}
                  onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
                />
              </label>
            </div>
            {error && (
              <p className="mc-err-msg" id={`${id}-err`} role="alert">
                {error}
              </p>
            )}
            <div className="vr-drf-actions">
              <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" onClick={clear}>
                Clear
              </button>
              <button type="submit" className="mc-btn mc-btn-primary mc-btn-sm">
                Apply
              </button>
            </div>
          </form>
        </Popover>
      )}
    </div>
  );
}
