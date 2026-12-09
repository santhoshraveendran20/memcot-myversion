// One shared react-select style, built only from theme variables (index.css),
// so every dropdown looks the same and follows the theme.
// Used through Components/Select/SingleSelect.jsx.

const borderColor = (state, hasError) => {
  if (hasError) return "var(--text-danger)";
  if (state.isFocused) return "var(--input-border-active)";
  return "var(--input-border)";
};

const ringShadow = (state, hasError) => {
  if (hasError) return "0 0 0 3px var(--danger-ring)";
  if (state.isFocused) return "0 0 0 3px var(--focus-ring-soft)";
  return "none";
};

export const selectStyles = (hasError = false) => ({
  control: (base, state) => ({
    ...base,
    minHeight: 42,
    borderRadius: 8,
    borderColor: borderColor(state, hasError),
    boxShadow: ringShadow(state, hasError),
    backgroundColor: "var(--bg-secondary)",
    opacity: state.isDisabled ? 0.7 : 1,
    cursor: "pointer",
    fontSize: 14,
    transition: "border-color .15s, box-shadow .15s",
    "&:hover": {
      borderColor: hasError ? "var(--text-danger)" : "var(--input-border-active)",
    },
  }),
  valueContainer: (base) => ({ ...base, padding: "0 12px" }),
  singleValue: (base, state) => ({
    ...base,
    margin: 0,
    color: state.isDisabled ? "var(--text-tertiary)" : "var(--text)",
  }),
  placeholder: (base) => ({ ...base, margin: 0, color: "var(--text)" }),
  input: (base) => ({ ...base, margin: 0, padding: 0 }),
  dropdownIndicator: (base, state) => ({
    ...base,
    padding: "0 12px",
    color: state.isDisabled ? "var(--text-tertiary)" : "var(--heading)",
    "&:hover": { color: "var(--heading)" },
  }),
  menuPortal: (base) => ({ ...base, zIndex: 1080 }),
  menu: (base) => ({
    ...base,
    marginTop: 4,
    borderRadius: 8,
    border: "1px solid var(--border)",
    boxShadow: "var(--shadow-2)",
    overflow: "hidden",
  }),
  menuList: (base) => ({ ...base, padding: 4 }),
  option: (base, state) => ({
    ...base,
    fontSize: 14,
    borderRadius: 6,
    padding: "9px 12px",
    cursor: "pointer",
    fontWeight: state.isSelected ? 600 : 400,
    color: state.isSelected ? "var(--heading)" : "var(--text)",
    backgroundColor: state.isSelected
      ? "var(--brand-100)"
      : state.isFocused
        ? "var(--brand-50)"
        : "transparent",
    ":active": { backgroundColor: "var(--brand-100)" },
  }),
});
