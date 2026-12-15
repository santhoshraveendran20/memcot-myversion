import { client } from "./api";

export const listRoles = () => client.get("/roles").then((r) => r.data);

export const createRole = (payload) => client.post("/roles", payload).then((r) => r.data);

export const updateRole = (roleId, payload) =>
  client.put(`/roles/${roleId}`, payload).then((r) => r.data);

export const deleteRole = (roleId) => client.delete(`/roles/${roleId}`).then((r) => r.data);

export const getRolePermissions = (roleId) =>
  client.get(`/roles/${roleId}/permissions`).then((r) => r.data);

export const saveRolePermissions = (roleId, permissions) =>
  client.put(`/roles/${roleId}/permissions`, { permissions }).then((r) => r.data);
