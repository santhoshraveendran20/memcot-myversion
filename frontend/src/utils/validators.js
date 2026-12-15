export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/;

export const isValidEmail = (value) => EMAIL_RE.test(value);
