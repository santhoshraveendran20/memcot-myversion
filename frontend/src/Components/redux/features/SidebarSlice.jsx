import { createSlice } from "@reduxjs/toolkit";

export const SIDEBAR_COLLAPSED_KEY = "memcot_sidebar_collapsed";

const initialState = {
  isCollapsed: false,
  isMobileOpen: false,
};

const sidebarSlice = createSlice({
  name: "sidebar",
  initialState,
  reducers: {
    toggleSidebar: (state) => {
      state.isCollapsed = !state.isCollapsed;
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, state.isCollapsed ? "1" : "0");
    },
    toggleMobileSidebar: (state) => {
      state.isMobileOpen = !state.isMobileOpen;
    },
    closeMobileSidebar: (state) => {
      state.isMobileOpen = false;
    },
  },
});

export const { toggleSidebar, toggleMobileSidebar, closeMobileSidebar } =
  sidebarSlice.actions;
export default sidebarSlice.reducer;
