import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import EmptyState from "../../common/EmptyState";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import ConfirmModal from "../../common/ConfirmModal";
import RoleList from "./RoleList";
import RoleEditor from "./RoleEditor";
import RoleFormModal from "./RoleFormModal";
import { useRoles } from "./actions";
import { deleteRole } from "../../../api/roleApi";
import { errorText } from "../../../utils/errorText";
import { notify } from "../../../utils/notify";
import { plural } from "./usersAccessData";

/**
 * Roles & permissions tab: role list on the left, the selected role's
 * permission grid on the right. Add, edit and delete roles here.
 *
 * Props:
 *   selectedRoleId   - from the URL; defaults to the first editable role
 *   onSelectRole     - asks the page to switch role (it guards unsaved changes)
 *   onUnsavedChange  - reports the role name with unsaved changes, or null
 */
export default function RolesTab({ canManage, selectedRoleId, onSelectRole, onUnsavedChange }) {
  const queryClient = useQueryClient();
  const { data: roles = [], isLoading, isError, refetch } = useRoles();
  // undefined = dialog closed, null = add a role, object = edit that role
  const [editing, setEditing] = useState(undefined);
  const [deleting, setDeleting] = useState(null);

  const selected =
    roles.find((r) => r.role_id === selectedRoleId) ||
    roles.find((r) => !r.is_locked) ||
    roles[0];

  // Nothing is unsaved once this tab closes.
  useEffect(() => () => onUnsavedChange(null), [onUnsavedChange]);

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ["roles"] });
    queryClient.invalidateQueries({ queryKey: ["users"] });
    queryClient.invalidateQueries({ queryKey: ["role-permissions"] });
  };

  const handleDeleteClick = (role) => {
    if (role.is_system) {
      notify.warning(`${role.name} is a built-in role`, "Built-in roles can be edited but not deleted.");
      return;
    }
    if (role.user_count > 0) {
      notify.error(
        `Can't delete ${role.name}`,
        `${plural(role.user_count, "user")} ${role.user_count === 1 ? "has" : "have"} this role. Give them another role first.`,
      );
      return;
    }
    setDeleting(role);
  };

  const handleConfirmDelete = async () => {
    try {
      await deleteRole(deleting.role_id);
      notify.success(`${deleting.name} deleted`);
      // Drop it from the list straight away, so nothing asks for the deleted role again.
      queryClient.setQueryData(["roles"], (old = []) => old.filter((r) => r.role_id !== deleting.role_id));
      queryClient.removeQueries({ queryKey: ["role-permissions", deleting.role_id] });
      setDeleting(null);
      onSelectRole(null);
      queryClient.invalidateQueries({ queryKey: ["roles"] });
    } catch (err) {
      notify.error(`Couldn't delete ${deleting.name}`, errorText(err, "Please try again."));
    }
  };

  const handleSaved = (role) => {
    setEditing(undefined);
    refreshAll();
    onSelectRole(role.role_id);
  };

  if (isLoading) {
    return (
      <section className="mc-card">
        <div className="mc-card-body">
          <LoadingSkeleton rows={5} />
        </div>
      </section>
    );
  }

  if (isError || !selected) {
    return (
      <section className="mc-card">
        <EmptyState
          icon={AlertTriangle}
          title="Couldn't load roles"
          text="Check your connection and try again."
          action={
            <button type="button" className="mc-btn mc-btn-secondary" onClick={() => refetch()}>
              Try again
            </button>
          }
        />
      </section>
    );
  }

  return (
    <div className="ua-split">
      <RoleList
        roles={roles}
        selectedId={selected.role_id}
        canManage={canManage}
        onSelect={onSelectRole}
        onAdd={() => setEditing(null)}
      />

      {/* key: switching role starts from that role's saved permissions */}
      <RoleEditor
        key={selected.role_id}
        role={selected}
        canManage={canManage}
        onEdit={() => setEditing(selected)}
        onDelete={() => handleDeleteClick(selected)}
        onUnsavedChange={onUnsavedChange}
      />

      {editing !== undefined && (
        <RoleFormModal
          role={editing}
          roles={roles}
          onClose={() => setEditing(undefined)}
          onSaved={handleSaved}
        />
      )}

      {deleting && (
        <ConfirmModal
          title={`Delete ${deleting.name}?`}
          message="This removes the role and its permissions. This can't be undone."
          confirmLabel="Delete role"
          busyLabel="Deleting…"
          danger
          onClose={() => setDeleting(null)}
          onConfirm={handleConfirmDelete}
        />
      )}
    </div>
  );
}
