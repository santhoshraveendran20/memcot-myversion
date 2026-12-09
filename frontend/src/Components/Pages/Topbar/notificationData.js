// Demo notifications for the bell menu (until the notifications API exists).
export const DEMO_NOTIFICATIONS = [
  {
    id: 1,
    tone: "warn",
    title: "Batch 2761 is waiting for you",
    text: "7 items need your decision in Vizient_Roster_Oct_W4.xlsx",
    at: "2026-10-20T09:40:00",
    link: "/validate-roster",
  },
  {
    id: 2,
    tone: "err",
    title: "Batch 2758 failed",
    text: "The DEA registry did not respond. Retry from Validation history.",
    at: "2026-10-19T16:05:00",
    link: "/batches",
  },
  {
    id: 3,
    tone: "ok",
    title: "Batch 2757 completed",
    text: "Output ready: 7,980 records, 89% auto-matched",
    at: "2026-10-19T12:20:00",
    link: "/batches",
  },
];
