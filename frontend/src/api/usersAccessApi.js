import { client } from "./api";

export const listUsers = () => {
  return client
    .get("/users")
    .then((response) => {
      return response.data;
    });
};

export const createUser = (payload) => {
  return client
    .post("/users", payload)
    .then((response) => {
      return response.data;
    });
};

export const updateUser = (userId, payload) => {
  return client
    .put(`/users/${userId}`, payload)
    .then((response) => {
      return response.data;
    });
};

export const listRoles = () => {
  return client
    .get("/roles")
    .then((response) => {
      return response.data;
    });
};

export const createRole = (payload) => {
  return client
    .post("/roles", payload)
    .then((response) => {
      return response.data;
    });
};

export const updateRole = (roleId, payload) => {
  return client
    .put(`/roles/${roleId}`, payload)
    .then((response) => {
      return response.data;
    });
};

export const deleteRole = (roleId) => {
  return client
    .delete(`/roles/${roleId}`)
    .then((response) => {
      return response.data;
    });
};

export const getRolePermissions = (roleId) => {
  return client
    .get(`/roles/${roleId}/permissions`)
    .then((response) => {
      return response.data;
    });
};

export const saveRolePermissions = (roleId, permissions) => {
  return client
    .put(`/roles/${roleId}/permissions`, {
      permissions: permissions
    })
    .then((response) => {
      return response.data;
    });
};
