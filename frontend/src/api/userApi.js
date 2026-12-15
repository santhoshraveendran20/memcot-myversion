import { client } from "./api";

export const listUsers = () => client.get("/users").then((r) => r.data);

export const createUser = (payload) => client.post("/users", payload).then((r) => r.data);

export const updateUser = (userId, payload) =>
  client.put(`/users/${userId}`, payload).then((r) => r.data);
