const HEIGHT = { md: 42, sm: 34, xs: 28 };
const FONT = { md: 14, sm: 13.5, xs: 12.5 };

const borderColor = (state, invalid) => {
  if (invalid) return "var(--text-danger)";
  if (state.isFocused || state.menuIsOpen) return "var(--input-border-active)";
  return "var(--input-border)";
};

const ringShadow = (state, invalid) => {
  if (invalid) return "0 0 0 3px var(--danger-ring)";
  if (state.isFocused) return "0 0 0 3px var(--focus-ring-soft)";
  return "none";
};

export const dropdownStyles = (invalid = false, size = "md") => {
  const h = HEIGHT[size] || HEIGHT.md;
  const pad = size === "xs" ? 8 : 12;
  return {
    container: (base) => ({ ...base, minWidth: 0 }),
    control: (base, state) => ({
      ...base,
      minHeight: h,
      height: h,
      borderRadius: size === "xs" ? 6 : 8,
      borderColor: borderColor(state, invalid),
      boxShadow: ringShadow(state, invalid),
      backgroundColor: state.isDisabled ? "var(--bg)" : "var(--bg-secondary)",
      cursor: state.isDisabled ? "not-allowed" : "pointer",
      fontSize: FONT[size] || FONT.md,
      flexWrap: "nowrap",
      transition: "border-color .15s, box-shadow .15s",
      "&:hover": { borderColor: invalid ? "var(--text-danger)" : "var(--input-border-active)" },
    }),
    valueContainer: (base) => ({ ...base, padding: `0 ${pad - 4}px 0 ${pad}px`, height: h - 2, flexWrap: "nowrap" }),
    singleValue: (base, state) => ({
      ...base,
      margin: 0,
      color: state.isDisabled ? "var(--text-tertiary)" : "var(--text)",
    }),
    placeholder: (base) => ({ ...base, margin: 0, color: "var(--text-tertiary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }),
    input: (base) => ({ ...base, margin: 0, padding: 0 }),
    indicatorsContainer: (base) => ({ ...base, height: h - 2 }),
    dropdownIndicator: (base, state) => ({
      ...base,
      padding: `0 ${pad}px 0 4px`,
      color: state.isDisabled ? "var(--text-tertiary)" : "var(--heading)",
      transition: "transform .15s",
      transform: state.selectProps.menuIsOpen ? "rotate(180deg)" : "none",
      "&:hover": { color: "var(--heading)" },
    }),
    menuPortal: (base) => ({ ...base, zIndex: 1090 }),
    menu: (base) => ({
      ...base,
      width: "max-content",
      minWidth: "100%",
      maxWidth: "min(440px, calc(100vw - 24px))",
      marginTop: 6,
      marginBottom: 6,
      borderRadius: 12,
      border: "1px solid var(--border)",
      backgroundColor: "var(--bg-secondary)",
      boxShadow: "0 12px 32px rgba(14, 25, 84, 0.16), 0 2px 6px rgba(14, 25, 84, 0.06)",
      overflow: "hidden",
    }),
    menuList: (base) => ({ ...base, padding: 6, maxHeight: 320, display: "flex", flexDirection: "column", gap: 2 }),
    option: (base, state) => ({
      ...base,
      display: "flex",
      alignItems: "center",
      gap: 16,
      minHeight: size === "xs" ? 34 : 40,
      padding: size === "xs" ? "7px 10px" : "9px 14px",
      borderRadius: 8,
      fontSize: size === "md" ? 15 : 14,
      lineHeight: 1.35,
      cursor: state.isDisabled ? "not-allowed" : "pointer",
      fontWeight: state.isSelected ? 600 : 400,
      color: state.isDisabled ? "var(--text-tertiary)" : state.isSelected ? "var(--heading)" : "var(--text)",
      backgroundColor: state.isSelected ? "var(--brand-100)" : state.isFocused ? "var(--brand-50)" : "transparent",
      ":active": { backgroundColor: state.isDisabled ? "transparent" : "var(--brand-100)" },
    }),
    noOptionsMessage: (base) => ({ ...base, fontSize: 13.5, color: "var(--text-tertiary)" }),
  };
};

