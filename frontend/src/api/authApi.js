import { client } from "./api";

export const startSession = (email) =>
  client
    .post("/auth/session", null, { headers: { "X-User-Email": email } })
    .then((r) => r.data);

export const getMe = () => client.get("/auth/me").then((r) => r.data);
