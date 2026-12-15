import { useEffect, useRef, useState } from "react";
import Select, { components as Parts } from "react-select";
import { Check, ChevronDown } from "lucide-react";
import { dropdownStyles } from "./selectStyles";

const Indicator = (props) => (
  <Parts.DropdownIndicator {...props}>
    <ChevronDown size={props.selectProps.size === "md" ? 18 : 16} strokeWidth={2} aria-hidden="true" />
  </Parts.DropdownIndicator>
);

const Option = (props) => (
  <Parts.Option {...props}>
    <span className="mc-dd-opt-label">{props.label}</span>
    {props.isSelected && <Check className="mc-dd-opt-check" size={18} strokeWidth={2.25} aria-hidden="true" />}
  </Parts.Option>
);

const normalise = (options) => options.map((o) => (typeof o === "object" && o !== null ? o : { value: o, label: String(o) }));

export default function Dropdown({
  id,
  value,
  onChange,
  options,
  placeholder = "Select",
  disabled = false,
  invalid = false,
  describedBy,
  ariaLabel,
  size = "md",
  className = "",
  searchable = "auto",
  selectRef,
}) {
  const list = normalise(options);
  const selected = list.find((o) => String(o.value) === String(value ?? "")) || null;
  const [open, setOpen] = useState(false);
  const openRef = useRef(false);
  const innerRef = useRef(null);
  openRef.current = open;

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== "Escape" || !openRef.current) return;
      e.stopPropagation();
      e.preventDefault();
      const swallow = (up) => {
        if (up.key !== "Escape") return;
        up.stopPropagation();
        window.removeEventListener("keyup", swallow, true);
      };
      window.addEventListener("keyup", swallow, true);
      setTimeout(() => window.removeEventListener("keyup", swallow, true), 1500);
      setOpen(false);
      innerRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open]);

  const setRef = (node) => {
    innerRef.current = node;
    if (typeof selectRef === "function") selectRef(node);
    else if (selectRef) selectRef.current = node;
  };

  return (
    <Select
      ref={setRef}
      inputId={id}
      className={`mc-dd mc-dd--${size} ${className}`.trim()}
      classNamePrefix="mc-dd"
      options={list}
      value={selected}
      onChange={(o) => {
        const next = o ? o.value : "";
        if (String(next) !== String(value ?? "")) onChange(next);
      }}
      isOptionDisabled={(o) => !!o.disabled}
      getOptionValue={(o) => String(o.value)}
      placeholder={placeholder}
      isDisabled={disabled}
      isSearchable={searchable === "auto" ? list.length > 12 : searchable}
      menuIsOpen={open}
      onMenuOpen={() => setOpen(true)}
      onMenuClose={() => setOpen(false)}
      tabSelectsValue={false}
      menuPlacement="auto"
      menuPortalTarget={typeof document === "undefined" ? null : document.body}
      menuShouldBlockScroll={false}
      menuShouldScrollIntoView={false}
      styles={dropdownStyles(invalid, size)}
      classNames={{ menuPortal: () => "mc-dd-portal ag-custom-component-popup" }}
      components={{ DropdownIndicator: Indicator, IndicatorSeparator: null, Option }}
      size={size}
      aria-label={ariaLabel}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      noOptionsMessage={() => "Nothing to choose"}
    />
  );
}
