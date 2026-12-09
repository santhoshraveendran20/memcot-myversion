// Users API calls (Users & access → Users tab).
import { client } from "./api";

// Returns { summary: { total, active, inactive }, users: [...] }
export const listUsers = () => client.get("/users").then((r) => r.data);

// payload: { name, email, role_id }
export const createUser = (payload) => client.post("/users", payload).then((r) => r.data);

// payload: { name, role_id, status } — email can't change, it links to the
// person's Microsoft account.
export const updateUser = (userId, payload) =>
  client.put(`/users/${userId}`, payload).then((r) => r.data);
