import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useMatches } from "react-router-dom";
import Sidebar from "../Sidebar/Sidebar";
import Topbar from "../Topbar/Topbar";
import { closeMobileSidebar } from "../../redux/features/SidebarSlice";
import "./layout.css";

/**
 * App shell for every signed-in page: sidebar + top bar + page content.
 *   return <Layouts> …page… </Layouts>;
 */
function Layouts({ children }) {
  const dispatch = useDispatch();
  const { isCollapsed, isMobileOpen } = useSelector((state) => state.sidebar);
  const crumb = useMatches().findLast((match) => match.handle?.crumb)?.handle.crumb;

  useEffect(() => {
    document.title = crumb ? `${crumb} · MemCOT` : "MemCOT";
  }, [crumb]);

  return (
    <div className={`main-container ${isCollapsed ? "nav-min" : ""}`}>
      <a className="mc-skip" href="#main-content">
        Skip to main content
      </a>
      <Sidebar />
      <div
        className={`main-scrim ${isMobileOpen ? "is-visible" : ""}`}
        onClick={() => dispatch(closeMobileSidebar())}
      />
      <div className="main-column">
        <Topbar />
        <main className="main-section" id="main-content" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}

export default Layouts;
