// Constants for the Users & access feature.

export const TABS = {
  USERS: "users",
  ROLES: "roles",
};

export const PAGE_SIZE = 10;

export const USER_STATUS = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
};

export const STATUS_FILTER_OPTIONS = [
  { label: "All", value: "" },
  { label: USER_STATUS.ACTIVE, value: USER_STATUS.ACTIVE },
  { label: USER_STATUS.INACTIVE, value: USER_STATUS.INACTIVE },
];

export const ROLE_NAME_MAX_LENGTH = 40;
export const ROLE_DESCRIPTION_MAX_LENGTH = 200;
export const ROLE_DESCRIPTION_MIN_LENGTH = 5;

// What each permission column means (legend under the grid).
export const PERMISSION_LEGEND = {
  View: "See pages and results",
  Run: "Upload files, run checks, decide items and export",
  "Review/Approve": "Approve overrides and sign off batches",
  Manage: "Change users, roles and settings",
};

// Extra label shown next to an area name in the grid.
export const AREA_NOTES = {
  "System configuration": "Manage = IT Admin",
};

export const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
