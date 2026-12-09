// Turns an API error into a sentence for the user.
// FastAPI sends { detail: "..." }, { detail: [{ msg }] } for validation errors,
// or { detail: { message, errors } } when a save or publish is refused.
export const errorText = (err, fallback) => {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const joined = detail
      .map((d) => d?.msg)
      .filter(Boolean)
      .join(", ");
    if (joined) return joined;
  }
  if (detail && typeof detail === "object") {
    const first = Array.isArray(detail.errors) ? detail.errors[0] : null;
    if (detail.message && first) return `${detail.message} ${first}`;
    if (detail.message) return detail.message;
  }
  return fallback;
};

export const errorStatus = (err) => err?.response?.status;
