import { STATUS_META } from "../../common/statusMeta";

export const STEPS = ["Upload", "Map columns", "Run checks", "Review", "Stage & export"];

export const stepOf = (status) => ({ Uploaded: 1, Mapped: 2, Running: 2, Failed: 2, Done: 3 })[status] ?? 0;

export const runStatus = (status, reviewRows) => {
  const label =
    status === "Failed" ? "Failed" : status !== "Done" ? "In progress" : reviewRows > 0 ? "Needs review" : "Completed";
  return { label, chip: STATUS_META[label].chip };
};

export const RUN_STATES = ["In progress", "Needs review", "Completed", "Failed"];

export const autoShare = (r) => (r.done_rows ? Math.round((r.auto_rows / r.done_rows) * 100) : null);

export const OUTCOME_CHIP = {
  ok: "mc-chip--ok",
  warn: "mc-chip--warn",
  err: "mc-chip--err",
  info: "mc-chip--info",
  neutral: "mc-chip--neutral",
};

export const outcomeChip = (o) => OUTCOME_CHIP[o?.color] || "mc-chip--neutral";

export const SOURCE_ORDER = ["rodb", "hin", "dea", "b340"];

export const COMPARE_FIELDS = [
  ["name", "name"],
  ["street", "street"],
  ["city", "city"],
  ["state", "state"],
  ["zip", "zip"],
  ["cot", "cot"],
  ["status", "status"],
];

export const RUN_MODES = [
  { value: "Validate all", title: "Validate all", text: "Run every check in order, stopping only when a record needs your decision." },
  { value: "Step by step", title: "Step by step", text: "Run and review each check yourself, in the same order." },
];

export const ACCEPTED_TYPES = ".xlsx,.xlsm,.csv";
export const MAX_FILE_MB = 20;
export const MAX_ROWS = 50000;

const squash = (v) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

export const differs = (a, b) => !!squash(a) && !!squash(b) && squash(a) !== squash(b);

export const fileExtOk = (name) => /\.(xlsx|xlsm|csv)$/i.test(name || "");

export const fileSize = (bytes) =>
  bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

export const plural = (n, word, many = `${word}s`) => `${Number(n || 0).toLocaleString()} ${n === 1 ? word : many}`;

export const TAG_CHIP = {
  "No action needed": "mc-chip--ok",
  "Needs review": "mc-chip--warn",
  Skipped: "mc-chip--neutral",
  Error: "mc-chip--err",
  "Not checked": "mc-chip--neutral",
};

export const RESULT_FILTERS = [
  { id: "all", label: "All", params: {}, count: (c) => Object.values(c.rows).reduce((a, b) => a + b, 0) },
  { id: "review", label: "Needs review", params: { review: true }, count: (c) => c.needs_review },
  { id: "auto", label: "No action needed", params: { review: false }, count: (c) => c.auto },
  { id: "changed", label: "Changed by the rules", params: { changed: true }, count: (c) => c.changed || 0 },
  { id: "Skipped", label: "Skipped", params: { status: "Skipped" }, count: (c) => c.rows.Skipped },
  { id: "Error", label: "Errors", params: { status: "Error" }, count: (c) => c.rows.Error },
  { id: "Pending", label: "Not checked", params: { status: "Pending" }, count: (c) => c.rows.Pending },
];

export const scoreBand = (s) => (s >= 95 ? "hi" : s >= 85 ? "mid" : "lo");

export const runOwner = (run) => run.started_by || run.created_by;

export const isMine = (run, user) => !!user?.email && runOwner(run).toLowerCase() === user.email.toLowerCase();
