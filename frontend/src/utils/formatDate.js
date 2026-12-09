import { format } from "date-fns";

// "Oct 20, 2026, 9:10 AM" — the date and time format used in MemCOT tables.
export const formatDateTime = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : format(d, "MMM d, yyyy, h:mm a");
};
