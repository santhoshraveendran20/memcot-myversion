import { Plus } from "lucide-react";
import { plural } from "./usersAccessData";

/** Left card on the Roles & permissions tab: every role, with its user count. */
export default function RoleList({ roles, selectedId, canManage, onSelect, onAdd }) {
  return (
    <section className="mc-card ua-role-list-card" aria-labelledby="ua-roles-title">
      <div className="mc-card-head">
        <h2 id="ua-roles-title">Roles</h2>
        {canManage && (
          <button type="button" className="mc-btn mc-btn-ghost mc-btn-sm mc-card-head-end" onClick={onAdd}>
            <Plus size={18} />
            Add role
          </button>
        )}
      </div>
      <ul className="ua-role-list">
        {roles.map((role) => (
          <li key={role.role_id}>
            <button
              type="button"
              className="ua-role-item"
              aria-current={role.role_id === selectedId ? "true" : undefined}
              onClick={() => onSelect(role.role_id)}
            >
              <span className="ua-role-name">{role.name}</span>
              <span className="mc-caption">
                {plural(role.user_count, "user")}
                {role.is_system ? " · built-in" : ""}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
