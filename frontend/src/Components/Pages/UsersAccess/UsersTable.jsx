import { useState } from "react";
import SortableHeader from "../../common/SortableHeader";
import TablePagination from "../../Pagination/TablePagination";
import { STATUS_META } from "../../common/statusMeta";
import { formatDateTime } from "../../../utils/formatDate";
import { nextSort, sortRows } from "../../../utils/sortRows";
import { PAGE_SIZE } from "./usersAccessData";

const COLUMNS = [
  { key: "user_id", label: "User ID" },
  { key: "name", label: "Name" },
  { key: "email", label: "Email" },
  { key: "role_name", label: "Role" },
  { key: "status", label: "Status" },
  { key: "last_sign_in", label: "Last sign-in" },
];

/**
 * Users list: sortable columns, 10 per page. The role name opens that role's
 * permissions; Edit (or clicking the row) opens the user dialog.
 */
export default function UsersTable({ users, showActions, canEditUser, onEdit, onOpenRole }) {
  const [sort, setSort] = useState(null);
  const [page, setPage] = useState(1);

  const sortedUsers = sortRows(users, sort);
  const totalPages = Math.max(1, Math.ceil(sortedUsers.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = sortedUsers.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleSort = (key) => setSort((prev) => nextSort(prev, key));

  return (
    <div>
      <div className="mc-table-wrap" role="region" aria-label="Users" tabIndex={0}>
        <table className={`mc-table ua-users-table ${showActions ? "" : "no-actions"}`}>
          <colgroup>
            <col className="ua-col-id" />
            <col className="ua-col-name" />
            <col className="ua-col-email" />
            <col className="ua-col-role" />
            <col className="ua-col-status" />
            <col className="ua-col-last" />
            {showActions && <col className="ua-col-actions" />}
          </colgroup>
          <thead>
            <tr>
              {COLUMNS.map((column) => (
                <SortableHeader
                  key={column.key}
                  label={column.label}
                  sortKey={column.key}
                  sort={sort}
                  onSort={handleSort}
                />
              ))}
              {showActions && <th scope="col">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((user) => {
              const editable = canEditUser(user);
              return (
                <tr
                  key={user.user_id}
                  className={editable ? "is-clickable" : undefined}
                  tabIndex={editable ? 0 : undefined}
                  onClick={editable ? () => onEdit(user) : undefined}
                  onKeyDown={(e) => {
                    if (editable && e.key === "Enter" && e.target === e.currentTarget) onEdit(user);
                  }}
                >
                  <td>{user.user_code}</td>
                  <td title={user.name}>{user.name}</td>
                  <td title={user.email}>{user.email}</td>
                  <td>
                    <button
                      type="button"
                      className="ua-linkbtn"
                      aria-label={`Open role ${user.role_name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenRole(user.role_id);
                      }}
                    >
                      {user.role_name}
                    </button>
                  </td>
                  <td>
                    <span className={`mc-chip ${STATUS_META[user.status]?.chip || "mc-chip--neutral"}`}>
                      {user.status}
                    </span>
                  </td>
                  <td>{formatDateTime(user.last_sign_in)}</td>
                  {showActions && (
                    <td>
                      {editable && (
                        <button
                          type="button"
                          className="mc-btn mc-btn-ghost mc-btn-sm"
                          aria-label={`Edit ${user.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onEdit(user);
                          }}
                        >
                          Edit
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <TablePagination page={safePage} totalPages={totalPages} onPageChange={setPage} />
    </div>
  );
}
