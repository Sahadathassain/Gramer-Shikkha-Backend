/**
 * Local development only (DEV_AUTH=true, refused in production).
 * Token format: "dev:<uid>:<name>" or "dev:<uid>:<name>:admin", URI-encoded parts.
 */
export const verifyDevToken = async (token) => {
  const [prefix, uid, name = "", flag] = token.split(":");
  if (prefix !== "dev" || !uid) throw new Error("Invalid development token");
  const id = decodeURIComponent(uid);
  return {
    uid: id,
    email: `${id}@example.test`,
    emailVerified: true,
    name: decodeURIComponent(name),
    picture: "",
    admin: flag === "admin",
  };
};
