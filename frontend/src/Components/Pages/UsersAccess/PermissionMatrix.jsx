import { AREA_NOTES } from "./usersAccessData";

/**
 * Permission grid: one row per area, one column per action. "—" means the
 * action doesn't apply to that area. `granted` is a Set of keyOf(area, action).
 */
export default function PermissionMatrix({ roleName, matrix, granted, keyOf, disabled, onToggle }) {
  return (
    <div className="mc-table-wrap">
      <table className="ua-perm">
        <caption className="mc-sr-only">Permissions for {roleName}</caption>
        <thead>
          <tr>
            <th scope="col">Area</th>
            {matrix.actions.map((action) => (
              <th scope="col" key={action}>
                {action}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.areas.map((row) => (
            <tr key={row.area}>
              <th scope="row">
                {row.area}
                {AREA_NOTES[row.area] && (
                  <span className="mc-chip mc-chip--neutral ua-area-note">{AREA_NOTES[row.area]}</span>
                )}
              </th>
              {row.permissions.map((p) => (
                <td key={p.action}>
                  {p.applicable ? (
                    <input
                      type="checkbox"
                      aria-label={`${p.action} in ${row.area}`}
                      checked={granted.has(keyOf(row.area, p.action))}
                      disabled={disabled}
                      onChange={(e) => onToggle(row.area, p.action, e.target.checked)}
                    />
                  ) : (
                    <span className="mc-caption" aria-label="Not applicable">
                      —
                    </span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
