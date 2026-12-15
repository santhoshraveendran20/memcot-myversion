import Dropdown from "../common/Dropdown";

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
  return (
    <Dropdown
      id={inputId}
      options={options}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      disabled={isDisabled}
      invalid={hasError}
      selectRef={selectRef}
      describedBy={ariaDescribedBy}
    />
  );
}
