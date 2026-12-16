export const HELP_TOPICS = {
  signin: {
    title: "Can't sign in?",
    text: "Ask your MemCOT admin to add your work email in Users & access. If your account was made inactive, they can turn it back on.",
  },
  setup: {
    title: "Decision tree",
    text: "Every record starts at the top. A rule node checks its branches from top to bottom and follows the first one that is true; if none is, it follows Otherwise. An action node changes values on the record and carries on. Each route ends in an outcome.",
  },
  adhoc: {
    title: "Ad hoc validation",
    text: "Upload a GPO roster and check every record now with the published Business setup rules. Each check is saved as a batch, so you can leave and come back from Validation history.",
  },
  mapping: {
    title: "Map columns",
    text: "Tell MemCOT which column in the file holds each field it needs. Rows missing a required value are skipped and listed with the reason. The mapping is reused for the next file from the same GPO.",
  },
  review: {
    title: "Review",
    text: "Only the items that need a person: close matches, missing values and Class of Trade disagreements. Pick a decision for each one; overrides need a comment. Details opens the sources side by side.",
  },
  flow: {
    title: "Same five steps everywhere",
    text: "Roster validation and roster updates use the same steps: upload, map columns, run checks, review, then stage and export. Your place is saved at every step.",
  },
  resume: {
    title: "Unfinished batch",
    text: "MemCOT saves your progress after every step. A batch stays unfinished until you stage it, and the latest one you uploaded shows here each time you open Ad hoc validation. Resume opens it exactly where you stopped.",
  },
  gpo: {
    title: "GPO",
    text: "The group purchasing organization that sent this roster. MemCOT uses it to apply that GPO's saved column mapping.",
  },
  modeAll: {
    title: "Validate all",
    text: "Runs every check in order (Model N, then HIN, DEA and 340B, then Class of Trade and the relationship checks) without stopping between them. It pauses only when a record needs your decision.",
  },
  modeStep: {
    title: "Step by step",
    text: "You start each check yourself, in the same order, and can look at its results before running the next one.",
  },
  order: {
    title: "Check order",
    text: "Model N runs first. HIN, DEA and 340B then run at the same time, because none of them needs the others. Class of Trade runs next because it compares their answers, then the relationship checks. If you run a check again, the checks after it run again too.",
  },
  rodb: {
    title: "Member check (Model N)",
    text: "Looks up each member in the Model N customer database (RODB) to find its existing customer ID and Class of Trade.",
  },
  hin: { title: "HIN check", text: "Checks the Health Industry Number against the HIBCC registry and matches name and address." },
  dea: { title: "DEA check", text: "Checks the DEA licence number, its status and expiry date against the DEA registry." },
  b340: { title: "340B check", text: "Checks 340B program status with HRSA OPAIS." },
  cot: {
    title: "Class of Trade",
    text: "MemCOT compares the Class of Trade from your file, HIBCC, DEA and Model N, and suggests the value most sources agree on. Overrides need a reason.",
  },
  cyclic: {
    title: "Cyclic links",
    text: "A member cannot be its own ancestor. If A is the parent of B, B cannot also be the parent of A.",
  },
  parent: {
    title: "Single parent",
    text: "A member can have only one parent at a time. Two parent links whose dates overlap are flagged.",
  },
  dates: {
    title: "Link dates",
    text: "Every parent link needs a start date before its end date. Links with reversed dates are flagged.",
  },
  check: {
    title: "Checks",
    text: "Each check reads one source or rule. A check that needs a person shows Needs review; the items wait for you in step 4.",
  },
  bulk: {
    title: "Rule-based bulk",
    text: "Decide many items with a safe rule: accept a top match that clearly leads, or a suggested Class of Trade that two or more sources agree on. Everything is in the audit log and you can undo it.",
  },
  stagehelp: {
    title: "Stage",
    text: "Staging locks the reviewed results for this batch so you can create the output. You can reopen the checks any time before you export.",
  },
  perms: {
    title: "Permissions",
    text: "Choose what each role can do in each area. Super Admin always has full access and cannot be edited. System configuration needs the separate IT Admin permission.",
  },
};
