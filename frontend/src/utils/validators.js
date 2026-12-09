// Reusable form validators. Feature-specific rules stay next to the feature.

// Same rule as the backend: something@domain.tld (lower-case the value first).
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/;

export const isValidEmail = (value) => EMAIL_RE.test(value);
