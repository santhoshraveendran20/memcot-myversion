// Text for the (?) help buttons. Keep each answer to one or two short sentences.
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
    text: "Every record with what the rules decided. Rows that need review are flagged. Select a row to see the sources side by side and every condition that was checked.",
  },
  perms: {
    title: "Permissions",
    text: "Choose what each role can do in each area. Super Admin always has full access and cannot be edited. System configuration needs the separate IT Admin permission.",
  },
};
