// Roles and permissions API calls (Users & access → Roles & permissions tab).
import { client } from "./api";

// Each role comes with user_count, so the screen can block deleting a role
// that people still have.
export const listRoles = () => client.get("/roles").then((r) => r.data);

// payload: { name, description }
export const createRole = (payload) => client.post("/roles", payload).then((r) => r.data);

export const updateRole = (roleId, payload) =>
  client.put(`/roles/${roleId}`, payload).then((r) => r.data);

export const deleteRole = (roleId) => client.delete(`/roles/${roleId}`).then((r) => r.data);

// Returns { role_id, role_name, is_locked, actions: [...], areas: [{ area, permissions: [{ action, applicable, granted }] }] }
export const getRolePermissions = (roleId) =>
  client.get(`/roles/${roleId}/permissions`).then((r) => r.data);

// permissions: [{ area, action }] — the full set of ticked boxes
export const saveRolePermissions = (roleId, permissions) =>
  client.put(`/roles/${roleId}/permissions`, { permissions }).then((r) => r.data);
