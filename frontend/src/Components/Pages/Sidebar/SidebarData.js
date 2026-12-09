import {
  GitFork,
  LayoutDashboard,
  Layers3,
  RefreshCcw,
  ScrollText,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Stamp,
  Users,
} from "lucide-react";
import { AREAS } from "../../../utils/permissions";

// Sidebar menu, grouped into sections. An item shows only when the user's role
// has View in its `area`. Add a page here and in router.jsx.
export const SidebarData = [
  {
    items: [
      { navItem: "Dashboard", id: "dashboard", icon: LayoutDashboard, link: "/dashboard", area: AREAS.DASHBOARD },
    ],
  },
  {
    group: "Membership validation",
    items: [
      { navItem: "Ad hoc validation", id: "validate-roster", icon: ShieldCheck, link: "/validate-roster", area: AREAS.VALIDATION },
      { navItem: "Validation history", id: "batches", icon: Layers3, link: "/batches", area: AREAS.VALIDATION },
      { navItem: "Approvals", id: "approvals", icon: Stamp, link: "/approvals", area: AREAS.APPROVALS },
      { navItem: "Relationship check", id: "leh-relationship", icon: GitFork, link: "/leh-relationship", area: AREAS.VALIDATION },
    ],
  },
  {
    group: "Roster maintenance",
    items: [
      { navItem: "Roster validation", id: "roster-validation", icon: RefreshCcw, link: "/roster-validation", area: AREAS.ROSTER },
    ],
  },
  {
    group: "Monitoring",
    items: [
      { navItem: "Audit logs", id: "audit-logs", icon: ScrollText, link: "/audit-logs", area: AREAS.AUDIT },
    ],
  },
  {
    group: "Admin",
    items: [
      { navItem: "Users & access", id: "users-access", icon: Users, link: "/users-access", area: AREAS.ADMIN },
      { navItem: "Business setup", id: "business-setup", icon: SlidersHorizontal, link: "/business-setup", area: AREAS.ADMIN },
      { navItem: "System configuration", id: "system-configuration", icon: Settings2, link: "/system-configuration", area: AREAS.SYSTEM_CONFIG },
    ],
  },
];
