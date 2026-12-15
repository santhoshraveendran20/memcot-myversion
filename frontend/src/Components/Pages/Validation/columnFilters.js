export const TEXT_OPS = [
  ["contains", "Contains"],
  ["notContains", "Does not contain"],
  ["equals", "Equals"],
  ["notEqual", "Does not equal"],
  ["startsWith", "Begins with"],
  ["endsWith", "Ends with"],
  ["blank", "Blank"],
  ["notBlank", "Not blank"],
];
export const NUMBER_OPS = [
  ["equals", "Equals"],
  ["notEqual", "Does not equal"],
  ["greaterThan", "Greater than"],
  ["greaterThanOrEqual", "Greater than or equal to"],
  ["lessThan", "Less than"],
  ["lessThanOrEqual", "Less than or equal to"],
  ["inRange", "Between"],
  ["blank", "Blank"],
  ["notBlank", "Not blank"],
];
export const NO_VALUE = ["blank", "notBlank"];

export const defaultOp = (kind) => (kind === "number" ? "equals" : "contains");
export const digits = (v) => v.replace(/[^\d]/g, "");

export const filterIsOn = (v) =>
  !!v && (NO_VALUE.includes(v.type) || !!String(v.filter ?? "").trim() || (v.type === "inRange" && !!String(v.filterTo ?? "").trim()));

export const columnFilterParams = (cols) =>
  Object.fromEntries(
    Object.entries(cols)
      .filter(([, v]) => filterIsOn(v))
      .map(([k, v]) => [
        k,
        {
          type: v.type,
          ...(!NO_VALUE.includes(v.type) && { filter: String(v.filter ?? "").trim() }),
          ...(v.type === "inRange" && { filterTo: String(v.filterTo ?? "").trim() }),
        },
      ]),
  );
