import { Fragment } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useMatches } from "react-router-dom";
import { ChevronRight, Menu } from "lucide-react";
import Notification from "./Notification";
import ProfileMenu from "./ProfileMenu";
import { toggleMobileSidebar, toggleSidebar } from "../../redux/features/SidebarSlice";
import "./topbar.css";

const isSmallScreen = () => window.matchMedia("(max-width: 991px)").matches;

/**
 * Top bar: menu button, breadcrumbs (from the route's `handle`), notifications
 * and the account menu.
 */
function Topbar() {
  const dispatch = useDispatch();
  const { isCollapsed, isMobileOpen } = useSelector((state) => state.sidebar);
  const handle = useMatches().findLast((match) => match.handle?.crumb)?.handle;
  const crumbs = ["MemCOT", handle?.section].filter(Boolean);

  const handleMenuClick = () => {
    dispatch(isSmallScreen() ? toggleMobileSidebar() : toggleSidebar());
  };

  const menuLabel = isSmallScreen()
    ? isMobileOpen
      ? "Close navigation"
      : "Open navigation"
    : isCollapsed
      ? "Expand navigation"
      : "Collapse navigation";

  return (
    <header className="topbar">
      <button
        type="button"
        className="mc-icon-btn"
        aria-label={menuLabel}
        aria-controls="app-sidebar"
        aria-expanded={isSmallScreen() ? isMobileOpen : !isCollapsed}
        onClick={handleMenuClick}
      >
        <Menu size={18} />
      </button>

      <nav className="topbar-crumbs" aria-label="Breadcrumb">
        {crumbs.map((crumb) => (
          <Fragment key={crumb}>
            <span>{crumb}</span>
            <ChevronRight size={14} />
          </Fragment>
        ))}
        <b aria-current="page">{handle?.crumb}</b>
      </nav>

      <div className="topbar-actions">
        <Notification />
        <ProfileMenu />
      </div>
    </header>
  );
}

export default Topbar;
