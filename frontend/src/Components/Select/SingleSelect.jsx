import Select, { components as SelectParts } from "react-select";
import { ChevronDown } from "lucide-react";
import { selectStyles } from "../common/selectStyles";

const DropdownIndicator = (props) => (
  <SelectParts.DropdownIndicator {...props}>
    <ChevronDown size={16} strokeWidth={2} />
  </SelectParts.DropdownIndicator>
);

export default function SingleSelect({
  inputId,
  options,
  value,
  onChange,
  placeholder = "Select",
  isDisabled = false,
  hasError = false,
  selectRef,
  ariaDescribedBy,
}) {
  const selected = options.find((option) => option.value === value) || null;

  return (
    <Select
      ref={selectRef}
      inputId={inputId}
      options={options}
      value={selected}
      onChange={(option) => onChange(option?.value ?? "")}
      placeholder={placeholder}
      isDisabled={isDisabled}
      isSearchable={false}
      classNamePrefix="mc-select"
      styles={selectStyles(hasError)}
      components={{ DropdownIndicator, IndicatorSeparator: null }}
      menuPortalTarget={document.body}
      aria-invalid={hasError || undefined}
      aria-describedby={ariaDescribedBy}
    />
  );
}
