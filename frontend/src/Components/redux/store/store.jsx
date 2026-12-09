import { configureStore } from "@reduxjs/toolkit";
import { SESSION_EMAIL_KEY } from "../../../api/api";
import authReducer, { AUTH_USER_KEY } from "../features/auth";
import sidebarReducer, { SIDEBAR_COLLAPSED_KEY } from "../features/SidebarSlice";

// Restore the session and sidebar state after a page reload.
const loadPreloadedState = () => {
  const preloaded = {
    sidebar: {
      isCollapsed: localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1",
      isMobileOpen: false,
    },
  };

  try {
    const email = localStorage.getItem(SESSION_EMAIL_KEY);
    const user = JSON.parse(localStorage.getItem(AUTH_USER_KEY));
    if (email && user) {
      preloaded.auth = { user, sessionEmail: email, isAuthenticated: true, signOutReason: null };
    }
  } catch {
    // A damaged value just means the user signs in again.
  }

  return preloaded;
};

export const store = configureStore({
  reducer: {
    auth: authReducer,
    sidebar: sidebarReducer,
  },
  preloadedState: loadPreloadedState(),
});
