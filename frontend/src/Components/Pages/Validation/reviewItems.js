export const COMMENT_MIN = 10;

export const optionOf = (it, v) => it.options.find((o) => o.v === v) || null;

export const needsComment = (it, v) => !!optionOf(it, v)?.comment;

export const itemStatus = (it, pending) => (it.decision ? "Decided" : pending ? "Needs comment" : "Open");

export const STATUS_CHIP = { Decided: "mc-chip--ok", "Needs comment": "mc-chip--warn", Open: "mc-chip--neutral" };

export const disagrees = (it) =>
  (it.kind === "cot" && it.agree && it.agree.n < 2) || (it.kind === "match" && it.lead !== null && it.lead !== undefined && it.lead < 2);

export const BULK_CHOICES = {
  accept: "Accept the suggestion",
  keep: "Keep the file value",
  setcot: "Set one Class of Trade",
};

export function bulkOption(it, choice, cot) {
  const has = (v) => (optionOf(it, v) ? v : null);
  if (choice === "accept") {
    if (it.kind === "match") return has("top") || has("new") || has("keep");
    if (it.kind === "cot") return has("suggest");
    return (it.options.find((o) => !o.comment) || it.options[0])?.v || null;
  }
  if (choice === "keep") {
    if (it.kind === "match") return has("keep") || has("new");
    if (it.kind === "cot") return has("file");
    return null;
  }
  if (choice === "setcot" && it.kind === "cot" && cot) {
    if (cot === it.cot_suggest) return has("suggest");
    if (cot === it.cot_file) return has("file");
    return has(`set:${cot}`);
  }
  return null;
}

export const snapshot = (it) => ({ id: it.id, v: it.decision?.v ?? null, comment: it.decision?.comment ?? it.comment ?? "" });

export const recordKey = (it) => (it.kind === "match" || it.kind === "cot" ? `r${it.row_no}` : it.id);

export function ruleCandidates(items, threshold) {
  const open = items.filter((it) => !it.decision);
  return {
    match: open.filter(
      (it) =>
        it.kind === "match" &&
        it.options.some((o) => o.v === "top") &&
        it.score !== null &&
        it.score >= threshold &&
        (it.lead === null || it.lead === undefined || it.lead >= 2),
    ),
    cot: open.filter((it) => it.kind === "cot" && it.options.some((o) => o.v === "suggest") && it.agree && it.agree.n >= 2),
  };
}
