import { useRef, useState } from "react";
import { ListFilter, Search } from "lucide-react";
import Dropdown from "../../common/Dropdown";
import Popover from "../../common/Popover";
import { NO_VALUE, NUMBER_OPS, TEXT_OPS, defaultOp, digits, filterIsOn } from "./columnFilters";
import "./ColumnFilter.css";

export default function ColumnFilter({ label, kind = "text", value, onChange, list, maxLength = 100 }) {
  const buttonRef = useRef(null);
  const [open, setOpen] = useState(false);
  const ops = kind === "number" ? NUMBER_OPS : TEXT_OPS;
  const type = value?.type || defaultOp(kind);
  const filter = value?.filter ?? "";
  const filterTo = value?.filterTo ?? "";
  const opLabel = ops.find(([k]) => k === type)?.[1] || ops[0][1];
  const noValue = NO_VALUE.includes(type);
  const clean = (v) => (kind === "number" ? digits(v) : v);
  const set = (patch) => onChange({ type, filter, filterTo, ...patch });

  const quickText = noValue ? opLabel : type === "inRange" ? `${filter}-${filterTo}` : filter;
  const quickLocked = noValue || type === "inRange";
  const on = filterIsOn(value);

  return (
    <div className="vr-cf">
      <input
        className="vr-cf-input"
        type="text"
        inputMode={kind === "number" ? "numeric" : undefined}
        aria-label={`Filter ${label}${on && type !== defaultOp(kind) ? `, ${opLabel.toLowerCase()}` : ""}`}
        value={quickText}
        readOnly={quickLocked}
        maxLength={maxLength}
        list={list}
        onClick={quickLocked ? () => setOpen(true) : undefined}
        onChange={(e) => set({ filter: clean(e.target.value) })}
      />
      <button
        ref={buttonRef}
        type="button"
        className={`vr-cf-btn ${on ? "is-on" : ""}`}
        aria-label={`Open ${label} filter`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <ListFilter size={16} />
      </button>
      {open && (
        <Popover
          anchorRef={buttonRef}
          className="vr-cf-pop"
          initialFocus="panel"
          role="dialog"
          aria-label={`${label} filter`}
          onClose={() => setOpen(false)}
        >
          <Dropdown
            className="vr-cf-select"
            size="xs"
            ariaLabel={`${label} filter condition`}
            value={type}
            onChange={(v) => set({ type: v })}
            options={ops.map(([k, text]) => ({ value: k, label: text }))}
          />
          {!noValue && (
            <label className="vr-cf-field">
              <Search size={14} aria-hidden="true" />
              <input
                autoFocus
                type="text"
                inputMode={kind === "number" ? "numeric" : undefined}
                placeholder={type === "inRange" ? "From" : "Filter..."}
                aria-label={type === "inRange" ? `${label} from` : `${label} filter value`}
                value={filter}
                maxLength={maxLength}
                onChange={(e) => set({ filter: clean(e.target.value) })}
                onKeyDown={(e) => e.key === "Enter" && setOpen(false)}
              />
            </label>
          )}
          {type === "inRange" && (
            <label className="vr-cf-field">
              <Search size={14} aria-hidden="true" />
              <input
                type="text"
                inputMode="numeric"
                placeholder="To"
                aria-label={`${label} to`}
                value={filterTo}
                maxLength={maxLength}
                onChange={(e) => set({ filterTo: clean(e.target.value) })}
                onKeyDown={(e) => e.key === "Enter" && setOpen(false)}
              />
            </label>
          )}
        </Popover>
      )}
    </div>
  );
}
