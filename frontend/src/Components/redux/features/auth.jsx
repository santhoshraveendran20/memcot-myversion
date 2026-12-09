import { createSlice } from "@reduxjs/toolkit";
import { SESSION_EMAIL_KEY } from "../../../api/api";

// The signed-in user from /auth/me: id, name, email, role and permissions.
export const AUTH_USER_KEY = "memcot_user";

const initialState = {
  user: null,
  sessionEmail: null,
  isAuthenticated: false,
  // Why the last session ended ("signed-out" | "session-expired"); the
  // sign-in page shows a matching message.
  signOutReason: null,
};

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    setCredentials: (state, action) => {
      state.user = action.payload;
      state.sessionEmail = action.payload.email;
      state.isAuthenticated = true;
      state.signOutReason = null;
      localStorage.setItem(SESSION_EMAIL_KEY, action.payload.email);
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(action.payload));
    },
    // Fresh role and permissions after an admin changes them.
    updateProfile: (state, action) => {
      state.user = action.payload;
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(action.payload));
    },
    // dispatch(logout("signed-out")). PrivateRoutes then sends the user to sign-in.
    logout: (state, action) => {
      state.user = null;
      state.sessionEmail = null;
      state.isAuthenticated = false;
      state.signOutReason = action.payload || null;
      localStorage.removeItem(SESSION_EMAIL_KEY);
      localStorage.removeItem(AUTH_USER_KEY);
    },
  },
});

export const { setCredentials, updateProfile, logout } = authSlice.actions;
export default authSlice.reducer;
