import axios from "axios";
import { API_URL } from "../config/env";

// Signed-in user's email. Sent as X-User-Email until Microsoft sign-in replaces it.
export const SESSION_EMAIL_KEY = "memcot_session_email";

// One shared axios client for every API module (src/api/*Api.js).
export const client = axios.create({
  baseURL: API_URL,
  responseType: "json",
});

client.interceptors.request.use((config) => {
  const email = localStorage.getItem(SESSION_EMAIL_KEY);
  if (email && !config.headers["X-User-Email"]) {
    config.headers["X-User-Email"] = email;
  }
  return config;
});

// 401, or 403 for an inactive account, means the user can no longer use MemCOT.
const sessionEnded = (error) => {
  const { status, data } = error.response || {};
  const detail = typeof data?.detail === "string" ? data.detail : "";
  return status === 401 || (status === 403 && /inactive/i.test(detail));
};

client.interceptors.response.use(
  (response) => response,
  (error) => {
    if (sessionEnded(error) && localStorage.getItem(SESSION_EMAIL_KEY)) {
      localStorage.removeItem(SESSION_EMAIL_KEY);
      window.location.assign("/");
    }
    return Promise.reject(error);
  },
);
