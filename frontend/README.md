# MemCOT V2 — Frontend

React 18 + Vite app for MemCOT V2. Same stack, folder layout and coding habits
as the Sytnova frontend (see `FRONTEND_CONVENTIONS.md` in the repo root); the
look and behaviour follow the Version 4 design (`Memcot Version 4.html`).

## Run it

The API (`backend-new`) must be running first, on port 8001.

```bash
npm install
npm run dev        # http://localhost:3000
```

Sign in with the email of an active MemCOT user (for example the Super Admin
added by `backend-new/memcot.sql`). Microsoft sign-in replaces this later.

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on port 3000 |
| `npm run build` | Production build to `dist/` |
| `npm run lint` | ESLint (same rules as Sytnova) |

The API address is `VITE_API_URL` in `.env.development`
(default `http://127.0.0.1:8001/api/v1`).

## What is built

| Page | Status |
|---|---|
| Users & access | Done — Users tab (totals, search, filters, sort, add/edit, activate/deactivate) and Roles & permissions tab (roles, permission grid, save with unsaved-changes guard) |
| Sign-in, app shell (sidebar, top bar, account menu) | Done — menus and pages follow the user's permissions |
| Dashboard, Validate a roster, Batches, Approvals, Leh Relationship, Roster validation, Audit logs, Business setup, System configuration | Blank page (`PagePlaceholder`) — route and menu already wired |

## Where things go

```text
src/
├── main.jsx / App.jsx / router.jsx   bootstrap, toaster, all routes
├── index.css                         theme tokens + shared mc-* building blocks
├── config/env.js                     the only place that reads VITE_* settings
├── api/                              api.js (client + X-User-Email), authApi, userApi, roleApi
├── utils/                            formatDate, validators, errorText, notify, permissions, sortRows
├── images/logo/                      MemCOT logos
└── Components/
    ├── hoc/                          PrivateRoutes (session + idle timeout), RequirePermission
    ├── redux/                        auth + sidebar slices (only global UI state)
    ├── Tanstack/queryClient.jsx
    ├── common/                       AppModal, ConfirmModal, Popover, HelpButton, EmptyState, …
    ├── Select/SingleSelect.jsx       react-select styled like the design
    ├── Pagination/TablePagination.jsx
    └── Pages/<Feature>/              one folder per screen (see UsersAccess/):
        ├── <Feature>.jsx             the page, wrapped in <Layouts>
        ├── actions.js                TanStack Query read hooks
        ├── <Thing>Tab.jsx, <Thing>Table.jsx, <Thing>FormModal.jsx
        ├── <feature>Data.js          constants
        └── <feature>.css             classes prefixed per feature (ua-, …)
```

## Access

`/auth/me` returns the user's role and its `{ area, action }` permissions.
`utils/permissions.js` → `can(user, area, action)` decides what shows:
the sidebar hides areas without View, `RequirePermission` blocks pages, and
pages hide buttons that need Manage. Super Admin can do everything.

## Adding a page

1. Create `src/Components/Pages/<Feature>/` following `UsersAccess/`.
2. API calls in `src/api/<feature>Api.js`; read hooks in the feature's `actions.js`.
3. Add a router array in `src/router.jsx` (wrap with `RequirePermission`) and
   remove the path from `PLACEHOLDER_PAGES`.
4. The menu item already exists in `Pages/Sidebar/SidebarData.js`.
5. Colours only via `var(--…)` tokens from `index.css`; prefix CSS classes per feature.
6. `npm run lint` before committing.
