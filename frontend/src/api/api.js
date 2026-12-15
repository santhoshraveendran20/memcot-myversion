import axios from "axios";
import { API_URL } from "../config/env";

export const SESSION_EMAIL_KEY = "memcot_session_email";

export const client = axios.create({
  baseURL: API_URL,
  responseType: "json"
});

client.interceptors.request.use((config) => {
  const email = localStorage.getItem(SESSION_EMAIL_KEY);
  if (email && !config.headers["X-User-Email"]) {
    config.headers["X-User-Email"] = email;
  }
  return config;
});

const sessionEnded = (error) => {
  const { status, data } = error.response || {};
  const detail = typeof data?.detail === "string" ? data.detail : "";
  if (status === 401) {
    return true;
  }
  return status === 403 && /inactive/i.test(detail);
};

client.interceptors.response.use(
  (response) => {
    return response;
  },
  (error) => {
    if (sessionEnded(error) && localStorage.getItem(SESSION_EMAIL_KEY)) {
      localStorage.removeItem(SESSION_EMAIL_KEY);
      window.location.assign("/");
    }
    return Promise.reject(error);
  }
);
