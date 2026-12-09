// Status → chip colour, shared by every MemCOT list.
//   <span className={`mc-chip ${STATUS_META[status]?.chip}`}>{status}</span>
export const STATUS_META = {
  Active: { chip: "mc-chip--ok" },
  Inactive: { chip: "mc-chip--neutral" },
  Completed: { chip: "mc-chip--ok" },
  Success: { chip: "mc-chip--ok" },
  "Needs review": { chip: "mc-chip--warn" },
  Partial: { chip: "mc-chip--warn" },
  "In progress": { chip: "mc-chip--run" },
  Failed: { chip: "mc-chip--err" },
};
