// How a value is cleaned before the checks compare it (bs_file_fields.cleanup)
export const CLEANUPS = [
  ["trim", "Trim spaces"],
  ["upper", "Capital letters"],
  ["zip5", "5-digit ZIP code"],
  ["date", "Date"],
  ["none", "Keep as in the file"],
];

export const CLEANUP_LABEL = Object.fromEntries(CLEANUPS);
