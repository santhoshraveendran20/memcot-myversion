import { createSlice } from "@reduxjs/toolkit";
import { SESSION_EMAIL_KEY } from "../../../api/api";

export const AUTH_USER_KEY = "memcot_user";

const initialState = {
  user: null,
  sessionEmail: null,
  isAuthenticated: false,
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
    updateProfile: (state, action) => {
      state.user = action.payload;
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(action.payload));
    },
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
