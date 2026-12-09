import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Lock, Pencil, Trash2 } from "lucide-react";
import LoadingSkeleton from "../../common/LoadingSkeleton";
import ConfirmModal from "../../common/ConfirmModal";
import PermissionMatrix from "./PermissionMatrix";
import { useRolePermissions } from "./actions";
import { saveRolePermissions } from "../../../api/roleApi";
import { getMe } from "../../../api/authApi";
import { updateProfile } from "../../redux/features/auth";
import { errorText } from "../../../utils/errorText";
import { notify } from "../../../utils/notify";
import { ACTIONS } from "../../../utils/permissions";
import { PERMISSION_LEGEND, plural } from "./usersAccessData";

const keyOf = (area, action) => `${area}|${action}`;
const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

/**
 * Right card on the Roles & permissions tab: the selected role's details and
 * its permission grid, plus the "unsaved changes" bar. Ticks are kept as a
 * draft until Save; Super Admin is shown locked with everything on.
 */
export default function RoleEditor({ role, canManage, onEdit, onDelete, onUnsavedChange }) {
  const dispatch = useDispatch();
  const queryClient = useQueryClient();
  const { user } = useSelector((state) => state.auth);
  const { data: matrix, isLoading, isError, refetch } = useRolePermissions(role.role_id);
  const [draft, setDraft] = useState(null);
  const [confirmSave, setConfirmSave] = useState(false);

  const saved = useMemo(() => {
    const keys = new Set();
    matrix?.areas.forEach((a) =>
      a.permissions.forEach((p) => p.granted && keys.add(keyOf(a.area, p.action))),
    );
    return keys;
  }, [matrix]);

  const current = draft ?? saved;
  const isDirty = !!draft && !sameSet(draft, saved);
  const editable = canManage && !role.is_locked;

  useEffect(() => {
    onUnsavedChange(isDirty ? role.name : null);
  }, [isDirty, role.name, onUnsavedChange]);

  const handleToggle = (area, action, checked) => {
    const next = new Set(current);
    if (checked) {
      next.add(keyOf(area, action));
      if (action !== ACTIONS.VIEW && !next.has(keyOf(area, ACTIONS.VIEW))) {
        next.add(keyOf(area, ACTIONS.VIEW));
        notify.info("View turned on too", `${action} needs View in ${area}.`);
      }
    } else if (action === ACTIONS.VIEW) {
      [...next].filter((k) => k.startsWith(`${area}|`)).forEach((k) => next.delete(k));
    } else {
      next.delete(keyOf(area, action));
    }
    setDraft(next);
  };

  const handleDiscard = () => {
    setDraft(null);
    notify.info("Changes discarded");
  };

  const handleSave = async () => {
    try {
      const permissions = [...draft].map((k) => {
        const [area, action] = k.split("|");
        return { area, action };
      });
      const updated = await saveRolePermissions(role.role_id, permissions);
      queryClient.setQueryData(["role-permissions", role.role_id], updated);
      setDraft(null);
      setConfirmSave(false);
      notify.success("Permissions saved");
      // Your own role changed: refresh what the menus and pages allow.
      if (user?.role_id === role.role_id) dispatch(updateProfile(await getMe()));
    } catch (err) {
      notify.error("Couldn't save permissions", errorText(err, "Please try again."));
    }
  };

  const renderBody = () => {
    if (isLoading) return <LoadingSkeleton rows={6} />;
    if (isError || !matrix) {
      return (
        <div className="mc-banner mc-banner--err">
          <AlertCircle size={18} />
          <div className="mc-banner-body">
            <b>Couldn&apos;t load the permissions for {role.name}</b>
            <button type="button" className="ua-linkbtn ua-retry" onClick={() => refetch()}>
              Try again
            </button>
          </div>
        </div>
      );
    }
    return (
      <>
        {role.is_locked && (
          <div className="mc-banner mc-banner--info">
            <Lock size={18} />
            <div className="mc-banner-body">
              <b>Super Admin always has full access</b>
              <span>
                This keeps at least one role able to manage MemCOT, including the IT Admin permission.
              </span>
            </div>
          </div>
        )}
        <PermissionMatrix
          roleName={role.name}
          matrix={matrix}
          granted={current}
          keyOf={keyOf}
          disabled={!editable}
          onToggle={handleToggle}
        />
        <dl className="ua-legend">
          {matrix.actions.map((action) => (
            <div key={action} className="ua-legend-row">
              <dt>{action}</dt>
              <dd>{PERMISSION_LEGEND[action]}</dd>
            </div>
          ))}
        </dl>
      </>
    );
  };

  return (
    <>
      <section className="mc-card" aria-labelledby="ua-role-title">
        <div className="mc-card-head">
          <div className="mc-card-head-titles">
            <h2 id="ua-role-title">{role.name}</h2>
            <span className="mc-caption">
              {role.description} · {plural(role.user_count, "user")}
            </span>
          </div>
          {editable && (
            <div className="mc-card-head-end ua-role-actions">
              <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm" onClick={onEdit}>
                <Pencil size={18} />
                Edit
              </button>
              <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm is-danger" onClick={onDelete}>
                <Trash2 size={18} />
                Delete
              </button>
            </div>
          )}
        </div>
        <div className="mc-card-body">{renderBody()}</div>
      </section>

      {isDirty && (
        <div className="ua-savebar" role="region" aria-label="Unsaved changes">
          <AlertCircle size={18} />
          <span className="ua-savebar-text">You have unsaved permission changes for {role.name}.</span>
          <button type="button" className="mc-btn mc-btn-sm ua-savebar-discard" onClick={handleDiscard}>
            Discard
          </button>
          <button type="button" className="mc-btn mc-btn-sm ua-savebar-save" onClick={() => setConfirmSave(true)}>
            Save changes
          </button>
        </div>
      )}

      {confirmSave && (
        <ConfirmModal
          title="Save permission changes?"
          message={`People with the ${role.name} role get the new access the next time they open a page.`}
          confirmLabel="Save changes"
          busyLabel="Saving…"
          onClose={() => setConfirmSave(false)}
          onConfirm={handleSave}
        />
      )}
    </>
  );
}
