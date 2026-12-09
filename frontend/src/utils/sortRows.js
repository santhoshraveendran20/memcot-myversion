// Client-side sorting for small tables.
// `sort` is { key, direction: "asc" | "desc" } or null (original order).

const compare = (a, b) => {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
};

export const sortRows = (rows, sort) => {
  if (!sort) return rows;
  const factor = sort.direction === "asc" ? 1 : -1;
  return [...rows].sort((x, y) => compare(x[sort.key], y[sort.key]) * factor);
};

// Header clicks cycle: ascending → descending → original order.
export const nextSort = (sort, key) => {
  if (!sort || sort.key !== key) return { key, direction: "asc" };
  if (sort.direction === "asc") return { key, direction: "desc" };
  return null;
};
