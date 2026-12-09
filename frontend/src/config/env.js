// The only place that reads build-time settings. Vite bakes VITE_* values into
// the bundle, so pick them per environment with .env.<mode> files
// (.env.development, .env.uat, .env.production) and `vite build --mode uat`.

export const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8001/api/v1";

export const APP_VERSION = "Version 7";
