import { createContext, useContext, useEffect, useState } from "react";

const ThemeContext = createContext();

// Hook and provider live together on purpose (same as Sytnova's Themecontext).
// eslint-disable-next-line react-refresh/only-export-components
export const useTheme = () => useContext(ThemeContext);

// The V3 design defines a Light theme only. Theme tokens live in index.css under
// :root[data-theme="Light"]; a Dark theme is a new token block plus a toggle.
const DEFAULT_THEME = "Light";

export const ThemeProvider = ({ children }) => {
  const [theme, setTheme] = useState(DEFAULT_THEME);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};
