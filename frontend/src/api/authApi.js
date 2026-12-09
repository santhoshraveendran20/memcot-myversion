// Sign-in API calls.
//
// Until Microsoft sign-in is connected, the user signs in with their work email:
// FastAPI checks it against the users table and returns the user, role and
// permissions. Later the Microsoft token replaces the email.
import { client } from "./api";

export const startSession = (email) =>
  client
    .post("/auth/session", null, { headers: { "X-User-Email": email } })
    .then((r) => r.data);

export const getMe = () => client.get("/auth/me").then((r) => r.data);
