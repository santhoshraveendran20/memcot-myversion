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

const tagCount = (key) => (c) => c.tags?.[key] ?? 0;
export const RESULT_FILTERS = [
  { id: "all", label: "All", params: {}, count: (c) => Object.values(c.rows).reduce((a, b) => a + b, 0) },
  { id: "valid", label: "Auto-validated", params: { tag: "valid" }, count: tagCount("valid") },
  { id: "needs", label: "Needs review", params: { tag: "needs" }, count: tagCount("needs") },
  { id: "updated", label: "Changed", params: { tag: "updated" }, count: tagCount("updated") },
  { id: "cotover", label: "COT overridden", params: { tag: "cotover" }, count: tagCount("cotover") },
  { id: "excluded", label: "Excluded", params: { tag: "excluded" }, count: tagCount("excluded") },
  { id: "skipped", label: "Skipped", params: { tag: "skipped" }, count: tagCount("skipped") },
  { id: "errors", label: "Errors", params: { tag: "errors" }, count: tagCount("errors") },
  { id: "pending", label: "Not checked", params: { tag: "pending" }, count: tagCount("pending") },
];

export const OUTCOMES = ["Valid", "Changed", "Needs review", "Excluded"];
export const outcomeOptions = (row) => [...new Set([...OUTCOMES, row.result])];

export const RESULT_CHIP = {
  Valid: ["Auto-validated by business rules", "mc-chip--ok", "ok"],
  "Needs review": ["Needs review", "mc-chip--warn", "review"],
  Changed: ["Changed", "mc-chip--warn", "changed"],
  Excluded: ["Excluded", "mc-chip--neutral", "excluded"],
  Incomplete: ["Incomplete", "mc-chip--neutral", "skipped"],
};

export const recordTag = (row) => {
  if (row.result === "Incomplete" || !row.result) {
    if (row.status === "Error") return ["Error", "mc-chip--err", "error"];
    if (row.status === "Skipped") return ["Skipped", "mc-chip--neutral", "skipped"];
    if (row.status === "Pending") return ["Not checked", "mc-chip--neutral", "none"];
  }
  return RESULT_CHIP[row.result] || [row.result, "mc-chip--neutral", "none"];
};

export const tagText = (row) => (row.result === "Valid" ? "Auto-validated" : recordTag(row)[0]);

export const editChips = (row) => [
  ...(row.cot_over ? [["COT overridden", "mc-chip--info", "cot"]] : []),
  ...(row.out_edit && !row.cot_over ? [["Outcome edited", "mc-chip--info", "changed"]] : []),
];

export const scoreBand = (s) => (s >= 95 ? "hi" : s >= 85 ? "mid" : "lo");

export const runOwner = (run) => run.started_by || run.created_by;

export const isMine = (run, user) => !!user?.email && runOwner(run).toLowerCase() === user.email.toLowerCase();
