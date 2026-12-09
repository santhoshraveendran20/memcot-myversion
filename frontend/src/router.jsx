import { createBrowserRouter, Navigate } from "react-router-dom";
import PrivateRoutes from "./Components/hoc/PrivateRoutes";
import RequirePermission from "./Components/hoc/RequirePermission";
import Login from "./Components/Pages/Login/Login";
import UsersAccess from "./Components/Pages/UsersAccess/UsersAccess";
import BusinessSetup from "./Components/Pages/BusinessSetup/BusinessSetup";
import ValidateRoster from "./Components/Pages/Validation/ValidateRoster";
import Batches from "./Components/Pages/Validation/Batches";
import BatchPage from "./Components/Pages/Validation/BatchPage";
import RecordPage from "./Components/Pages/Validation/RecordPage";
import PagePlaceholder from "./Components/Pages/PagePlaceholder/PagePlaceholder";
import NotFound from "./Components/Pages/ErrorPages/NotFound/NotFound";
import RouteError from "./Components/Pages/ErrorPages/RouteError/RouteError";
import { AREAS } from "./utils/permissions";

// Route `handle`:
//   crumb        - page name: last breadcrumb and the browser tab title
//   section      - sidebar group, shown before it in the breadcrumbs
//   activeMenuId - id of the matching item in Pages/Sidebar/SidebarData.js

const UsersAccessRouter = [
  {
    path: "/users-access",
    handle: { crumb: "Users & access", section: "Admin", activeMenuId: "users-access" },
    children: [
      {
        index: true,
        element: (
          <RequirePermission area={AREAS.ADMIN}>
            <UsersAccess />
          </RequirePermission>
        ),
      },
    ],
  },
  // Old addresses from earlier designs
  { path: "/user-management", element: <Navigate to="/users-access" replace /> },
  { path: "/role-management", element: <Navigate to="/users-access?tab=roles" replace /> },
  { path: "/role-permissions", element: <Navigate to="/users-access?tab=roles" replace /> },
];

const BusinessSetupRouter = [
  {
    path: "/business-setup",
    handle: { crumb: "Business setup", section: "Admin", activeMenuId: "business-setup" },
    children: [
      {
        index: true,
        element: (
          <RequirePermission area={AREAS.ADMIN}>
            <BusinessSetup />
          </RequirePermission>
        ),
      },
    ],
  },
];

const ValidationRouter = [
  {
    path: "/validate-roster",
    handle: { crumb: "Ad hoc validation", section: "Membership validation", activeMenuId: "validate-roster" },
    children: [
      {
        index: true,
        element: (
          <RequirePermission area={AREAS.VALIDATION}>
            <ValidateRoster />
          </RequirePermission>
        ),
      },
    ],
  },
  {
    path: "/batches",
    handle: { crumb: "Validation history", section: "Membership validation", activeMenuId: "batches" },
    children: [
      {
        index: true,
        element: (
          <RequirePermission area={AREAS.VALIDATION}>
            <Batches />
          </RequirePermission>
        ),
      },
      {
        path: ":runId",
        handle: { crumb: "Batch details", section: "Membership validation", activeMenuId: "batches" },
        element: (
          <RequirePermission area={AREAS.VALIDATION}>
            <BatchPage />
          </RequirePermission>
        ),
      },
      {
        path: ":runId/rows/:rowNo",
        handle: { crumb: "Record details", section: "Membership validation", activeMenuId: "batches" },
        element: (
          <RequirePermission area={AREAS.VALIDATION}>
            <RecordPage />
          </RequirePermission>
        ),
      },
    ],
  },
];

// Pages in the menu that are not built yet. When one is built, give it its own
// router array above (like UsersAccessRouter) and remove it from here.
const PLACEHOLDER_PAGES = [
  { path: "/dashboard", crumb: "Dashboard", area: AREAS.DASHBOARD, description: "Roster validation at a glance." },
  {
    path: "/approvals",
    crumb: "Approvals",
    section: "Membership validation",
    area: AREAS.APPROVALS,
    description: "Overrides and batch sign-offs that need a Reviewer/Approver before export.",
  },
  {
    path: "/leh-relationship",
    crumb: "Relationship check",
    section: "Membership validation",
    area: AREAS.VALIDATION,
    description: "Latest validated membership details and parent–child links across relationship batches.",
  },
  {
    path: "/roster-validation",
    crumb: "Roster validation",
    section: "Roster maintenance",
    area: AREAS.ROSTER,
    description: "Apply a newer GPO file to a roster you already validated. Only new and changed members are checked again.",
  },
  {
    path: "/audit-logs",
    crumb: "Audit logs",
    section: "Monitoring",
    area: AREAS.AUDIT,
    description: "All activity across MemCOT. Filter by module to see member, relationship or roster actions.",
  },
  {
    path: "/system-configuration",
    crumb: "System configuration",
    section: "Admin",
    area: AREAS.SYSTEM_CONFIG,
    description: "Connections and settings MemCOT needs to run on its own: file pickup and schedules, data sources, Model N, aliases, client policy, email, security and retention.",
  },
];

const PlaceholderRouter = PLACEHOLDER_PAGES.map((page) => ({
  path: page.path,
  handle: { crumb: page.crumb, section: page.section, activeMenuId: page.path.slice(1) },
  children: [
    {
      index: true,
      element: (
        <RequirePermission area={page.area}>
          <PagePlaceholder title={page.crumb} description={page.description} />
        </RequirePermission>
      ),
    },
  ],
}));

export const router = createBrowserRouter(
  [
    // Public
    {
      path: "/",
      element: <Login />,
    },

    // Signed in
    {
      element: <PrivateRoutes />,
      errorElement: <RouteError />,
      children: [
        ...UsersAccessRouter,
        ...BusinessSetupRouter,
        ...ValidationRouter,
        ...PlaceholderRouter,
        {
          path: "*",
          handle: { crumb: "Page not found" },
          element: <NotFound />,
        },
      ],
    },
  ],
  { basename: "/" },
);

export default router;
