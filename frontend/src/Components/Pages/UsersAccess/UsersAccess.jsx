import { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { useBlocker, useSearchParams } from "react-router-dom";
import { Nav, NavItem, NavLink, TabContent, TabPane } from "reactstrap";
import { Eye, Shield, Users } from "lucide-react";
import Layouts from "../Layouts/Layouts";
import HelpButton from "../../common/HelpButton";
import ConfirmModal from "../../common/ConfirmModal";
import UsersTab from "./UsersTab";
import RolesTab from "./RolesTab";
import { TABS } from "./usersAccessData";
import { ACTIONS, AREAS, can } from "../../../utils/permissions";
import "./usersAccess.css";

const TAB_LIST = [
  { id: TABS.USERS, label: "Users", icon: Users },
  { id: TABS.ROLES, label: "Roles & permissions", icon: Shield },
];

/**
 * Users & access (Admin): who can sign in, their role, and what each role can
 * do. Two tabs, kept in the URL: ?tab=roles&role=<id>.
 *
 * Unsaved permission changes are protected: switching tab or role, or leaving
 * the page, asks first.
 */
export default function UsersAccess() {
  const { user } = useSelector((state) => state.auth);
  const canManage = can(user, AREAS.ADMIN, ACTIONS.MANAGE);
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") === TABS.ROLES ? TABS.ROLES : TABS.USERS;
  const selectedRoleId = Number(searchParams.get("role")) || null;

  // Name of the role with unsaved permission changes, or null.
  const [unsavedRole, setUnsavedRole] = useState(null);
  // Action waiting for "Discard changes?" to be confirmed.
  const [pendingAction, setPendingAction] = useState(null);

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !!unsavedRole && currentLocation.pathname !== nextLocation.pathname,
  );

  // Also warn on browser refresh or tab close.
  useEffect(() => {
    if (!unsavedRole) return undefined;
    const handleBeforeUnload = (e) => e.preventDefault();
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [unsavedRole]);

  const guard = (next) => (unsavedRole ? setPendingAction(() => next) : next());

  const showTab = (tab) => {
    if (tab === activeTab) return;
    guard(() => setSearchParams(tab === TABS.ROLES ? { tab } : {}));
  };

  const selectRole = (roleId) => {
    if (roleId === selectedRoleId) return;
    guard(() => setSearchParams(roleId ? { tab: TABS.ROLES, role: String(roleId) } : { tab: TABS.ROLES }));
  };

  const handleTabKeyDown = (e) => {
    if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    const other = TAB_LIST.find((t) => t.id !== activeTab);
    showTab(other.id);
    document.getElementById(`ua-tab-${other.id}`)?.focus();
  };

  return (
    <Layouts>
      <div className="mc-page ua-root">
        <div className="mc-page-head">
          <div className="mc-page-titles">
            <h1 className="ua-title">
              Users &amp; access <HelpButton topic="perms" />
            </h1>
            <p className="mc-page-subtitle">Who can sign in, their role, and what each role can do.</p>
          </div>
        </div>

        {!canManage && (
          <div className="mc-banner mc-banner--info">
            <Eye size={18} />
            <div className="mc-banner-body">
              <b>View only</b>
              <span>Your role can see users and roles but not change them.</span>
            </div>
          </div>
        )}

        <Nav className="ua-tabs" role="tablist" aria-label="Users and access">
          {TAB_LIST.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.id === activeTab;
            return (
              <NavItem key={tab.id} role="presentation">
                <NavLink
                  tag="button"
                  type="button"
                  id={`ua-tab-${tab.id}`}
                  role="tab"
                  active={isActive}
                  aria-selected={isActive}
                  aria-controls="ua-panel"
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => showTab(tab.id)}
                  onKeyDown={handleTabKeyDown}
                >
                  <Icon size={18} />
                  {tab.label}
                </NavLink>
              </NavItem>
            );
          })}
        </Nav>

        <TabContent activeTab={activeTab} id="ua-panel" role="tabpanel" aria-labelledby={`ua-tab-${activeTab}`}>
          <TabPane tabId={TABS.USERS}>
            {activeTab === TABS.USERS && (
              <UsersTab canManage={canManage} onOpenRole={(roleId) => selectRole(roleId)} />
            )}
          </TabPane>
          <TabPane tabId={TABS.ROLES}>
            {activeTab === TABS.ROLES && (
              <RolesTab
                canManage={canManage}
                selectedRoleId={selectedRoleId}
                onSelectRole={selectRole}
                onUnsavedChange={setUnsavedRole}
              />
            )}
          </TabPane>
        </TabContent>
      </div>

      {pendingAction && (
        <ConfirmModal
          title="Discard unsaved changes?"
          message={
            <>
              You changed permissions for <b>{unsavedRole}</b> but did not save them.
            </>
          }
          confirmLabel="Discard changes"
          danger
          onClose={() => setPendingAction(null)}
          onConfirm={() => {
            setPendingAction(null);
            setUnsavedRole(null);
            pendingAction();
          }}
        />
      )}

      {blocker.state === "blocked" && (
        <ConfirmModal
          title="Leave without saving?"
          message={
            <>
              You have unsaved permission changes for <b>{unsavedRole}</b>. If you leave now they are
              lost.
            </>
          }
          confirmLabel="Discard and leave"
          danger
          onClose={() => blocker.reset()}
          onConfirm={() => blocker.proceed()}
        />
      )}
    </Layouts>
  );
}
