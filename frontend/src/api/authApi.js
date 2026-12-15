import { client } from "./api";

export const startSession = (email) => {
  return client
    .post("/auth/session", null, {
      headers: {
        "X-User-Email": email
      }
    })
    .then((response) => {
      return response.data;
    });
};

export const getMe = () => {
  return client
    .get("/auth/me")
    .then((response) => {
      return response.data;
    });
};
