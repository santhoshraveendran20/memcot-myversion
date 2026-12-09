// Access checks. The signed-in user comes from /auth/me with the list of
// { area, action } pairs their role allows; Super Admin always has everything.

export const SUPER_ADMIN = "Super Admin";

export const AREAS = {
  DASHBOARD: "Dashboard",
  VALIDATION: "Validation",
  APPROVALS: "Approvals",
  ROSTER: "Roster maintenance",
  AUDIT: "Audit logs",
  ADMIN: "Admin",
  SYSTEM_CONFIG: "System configuration",
};

export const ACTIONS = {
  VIEW: "View",
  RUN: "Run",
  REVIEW: "Review/Approve",
  MANAGE: "Manage",
};

export const isSuperAdmin = (user) => user?.role_name === SUPER_ADMIN;

export const can = (user, area, action = ACTIONS.VIEW) =>
  !area ||
  isSuperAdmin(user) ||
  !!user?.permissions?.some((p) => p.area === area && p.action === action);
