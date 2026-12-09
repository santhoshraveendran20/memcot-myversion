import { useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { AlertTriangle, Search, SearchX, UserPlus, Users } from "lucide-react";
import EmptyState from "../../common/EmptyState";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import SingleSelect from "../../Select/SingleSelect";
import UsersTable from "./UsersTable";
import UserFormModal from "./UserFormModal";
import { useRoles, useUsers } from "./actions";
import { STATUS_FILTER_OPTIONS } from "./usersAccessData";
import { isSuperAdmin, SUPER_ADMIN } from "../../../utils/permissions";

/**
 * Users tab: totals, search and filters, the users list, and add/edit.
 * Clicking a user's role opens it on the Roles & permissions tab (`onOpenRole`).
 */
export default function UsersTab({ canManage, onOpenRole }) {
  const { user: currentUser } = useSelector((state) => state.auth);
  const { data, isLoading, isError, refetch } = useUsers();
  const { data: roles = [] } = useRoles();
  const users = useMemo(() => data?.users ?? [], [data]);
  const summary = data?.summary;

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  // undefined = dialog closed, null = add a user, object = edit that user
  const [editing, setEditing] = useState(undefined);

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return users.filter(
      (u) =>
        (!query || `${u.name} ${u.email}`.toLowerCase().includes(query)) &&
        (!roleFilter || u.role_id === roleFilter) &&
        (!statusFilter || u.status === statusFilter),
    );
  }, [users, search, roleFilter, statusFilter]);

  const roleOptions = [
    { label: "All roles", value: "" },
    ...roles.map((role) => ({ label: role.name, value: role.role_id })),
  ];

  // Only a Super Admin can change a Super Admin's account.
  const canEditUser = (u) =>
    canManage && (isSuperAdmin(currentUser) || u.role_name !== SUPER_ADMIN);

  const hasFilters = !!(search.trim() || roleFilter || statusFilter);
  const kpis = [
    { label: "Total users", value: summary?.total },
    { label: "Active", value: summary?.active },
    { label: "Inactive", value: summary?.inactive },
  ];

  const handleSaved = () => {
    setEditing(undefined);
    refetch();
  };

  const renderList = () => {
    if (isLoading) return <LoadingSkeleton rows={6} />;
    if (isError) {
      return (
        <EmptyState
          icon={AlertTriangle}
          title="Couldn't load users"
          text="Check your connection and try again."
          action={
            <button type="button" className="mc-btn mc-btn-secondary" onClick={() => refetch()}>
              Try again
            </button>
          }
        />
      );
    }
    if (filteredUsers.length === 0) {
      return hasFilters ? (
        <EmptyState icon={SearchX} title="No users match" text="Check the spelling or clear the filters." />
      ) : (
        <EmptyState
          icon={Users}
          title="No users yet"
          text="Add the first person who needs access."
          action={
            canManage && (
              <button type="button" className="mc-btn mc-btn-primary" onClick={() => setEditing(null)}>
                <UserPlus size={18} />
                Add user
              </button>
            )
          }
        />
      );
    }
    return (
      <UsersTable
        users={filteredUsers}
        showActions={canManage}
        canEditUser={canEditUser}
        onEdit={setEditing}
        onOpenRole={onOpenRole}
      />
    );
  };

  return (
    <div className="ua-panel">
      <div className="mc-page-head">
        <div className="mc-page-titles">
          <h2>Users</h2>
          <p className="mc-page-subtitle">
            People who can sign in to MemCOT. Select a role to see what it can do.
          </p>
        </div>
        {canManage && (
          <div className="mc-page-actions">
            <button type="button" className="mc-btn mc-btn-primary" onClick={() => setEditing(null)}>
              <UserPlus size={18} />
              Add user
            </button>
          </div>
        )}
      </div>

      <section className="mc-kpis" aria-label="User totals">
        {kpis.map((kpi) => (
          <div className="mc-card mc-kpi" key={kpi.label}>
            <span className="mc-kpi-label">{kpi.label}</span>
            <span className="mc-kpi-value">{kpi.value ?? "—"}</span>
          </div>
        ))}
      </section>

      <section className="mc-card">
        <div className="mc-card-body">
          <form
            className="ua-toolbar"
            role="search"
            aria-label="Filter users"
            onSubmit={(e) => e.preventDefault()}
          >
            <div className="mc-field ua-search-field">
              <label className="mc-field-label" htmlFor="ua-search">
                Search
              </label>
              <div className="ua-search">
                <Search size={16} />
                <input
                  id="ua-search"
                  className="mc-input"
                  type="search"
                  placeholder="Name or email"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="mc-field">
              <label className="mc-field-label" htmlFor="ua-role">
                Role
              </label>
              <SingleSelect inputId="ua-role" options={roleOptions} value={roleFilter} onChange={setRoleFilter} />
            </div>
            <div className="mc-field">
              <label className="mc-field-label" htmlFor="ua-status">
                Status
              </label>
              <SingleSelect
                inputId="ua-status"
                options={STATUS_FILTER_OPTIONS}
                value={statusFilter}
                onChange={setStatusFilter}
              />
            </div>
          </form>

          <p className="mc-caption" aria-live="polite">
            {!isLoading && !isError && `Showing ${filteredUsers.length} of ${users.length} users`}
          </p>

          {renderList()}
        </div>
      </section>

      {editing !== undefined && (
        <UserFormModal
          user={editing}
          roles={roles}
          users={users}
          currentUser={currentUser}
          onClose={() => setEditing(undefined)}
          onSaved={handleSaved}
        />
      )}
    </div>
  );
}
