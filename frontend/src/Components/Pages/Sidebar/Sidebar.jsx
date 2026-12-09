import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { NavLink } from "react-router-dom";
import { SidebarData } from "./SidebarData";
import { closeMobileSidebar } from "../../redux/features/SidebarSlice";
import { can } from "../../../utils/permissions";
import { APP_VERSION } from "../../../config/env";
import logo from "../../../images/logo/memcot-logo.png";
import logoMark from "../../../images/logo/memcot-mark.png";
import "./sidebar.css";

/**
 * Left navigation. Shows only the items the user's role may open.
 * Collapsed (desktop): icons only, with a tooltip on hover/focus.
 * Small screens: a drawer opened from the top bar's menu button.
 */
function Sidebar() {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);
  const { isCollapsed, isMobileOpen } = useSelector((state) => state.sidebar);
  const navRef = useRef(null);
  const [fade, setFade] = useState({ top: false, bottom: false });
  const [tip, setTip] = useState(null);

  const sections = useMemo(
    () =>
      SidebarData.map((section) => ({
        ...section,
        items: section.items.filter((item) => can(user, item.area)),
      })).filter((section) => section.items.length > 0),
    [user],
  );

  // Soft edge at the top/bottom when the menu is scrolled.
  const updateFade = useCallback(() => {
    const nav = navRef.current;
    if (!nav) return;
    setFade({
      top: nav.scrollTop > 2,
      bottom: nav.scrollTop + nav.clientHeight < nav.scrollHeight - 2,
    });
  }, []);

  useEffect(() => {
    updateFade();
    window.addEventListener("resize", updateFade);
    return () => window.removeEventListener("resize", updateFade);
  }, [updateFade]);

  const showTip = (event, item, group) => {
    if (!isCollapsed || window.matchMedia("(max-width: 991px)").matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setTip({ label: item.navItem, group, top: rect.top + rect.height / 2, left: rect.right + 10 });
  };

  const hideTip = () => setTip(null);

  const navClass = [
    "sidebar-nav",
    fade.top ? "fade-top" : "",
    fade.bottom ? "fade-bottom" : "",
  ].join(" ");

  return (
    <>
      <aside
        id="app-sidebar"
        className={`sidebar ${isMobileOpen ? "is-open" : ""}`}
        aria-label="Main navigation"
      >
        <div className="sidebar-brand">
          <NavLink to="/dashboard" className="sidebar-brand-link" aria-label="MemCOT home">
            <img className="sidebar-logo" src={logo} width="142" height="36" alt="" />
            <img className="sidebar-logo-mark" src={logoMark} width="24" height="26" alt="" />
          </NavLink>
        </div>

        <nav
          ref={navRef}
          className={navClass}
          aria-label="Primary"
          onScroll={() => {
            updateFade();
            hideTip();
          }}
        >
          {sections.map((section, index) => {
            const headingId = `sidebar-section-${index}`;
            return (
              <div className="sidebar-section" key={section.group || "home"}>
                {section.group && (
                  <h2 className="sidebar-section-title" id={headingId}>
                    {section.group}
                  </h2>
                )}
                <ul
                  aria-labelledby={section.group ? headingId : undefined}
                  aria-label={section.group ? undefined : "Home"}
                >
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.id}>
                        <NavLink
                          to={item.link}
                          className="sidebar-link"
                          onClick={() => dispatch(closeMobileSidebar())}
                          onMouseEnter={(e) => showTip(e, item, section.group)}
                          onFocus={(e) => showTip(e, item, section.group)}
                          onMouseLeave={hideTip}
                          onBlur={hideTip}
                        >
                          <Icon size={18} />
                          <span className="sidebar-link-label">{item.navItem}</span>
                        </NavLink>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        <div className="sidebar-foot">
          <span className="sidebar-foot-text">MemCOT {APP_VERSION}</span>
          <span className="sidebar-foot-text">© 2026 SRM Technologies. All rights reserved.</span>
        </div>
      </aside>

      {tip && (
        <div className="sidebar-tip" aria-hidden="true" style={{ top: tip.top, left: tip.left }}>
          {tip.group && <small>{tip.group}</small>}
          {tip.label}
        </div>
      )}
    </>
  );
}

export default Sidebar;
