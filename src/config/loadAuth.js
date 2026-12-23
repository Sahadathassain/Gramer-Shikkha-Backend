import { env } from "./env.js";

export async function loadAuth() {
  if (env.devAuth) {
    console.warn("DEV_AUTH is on: anyone who can reach this server can log in as anyone.");
    const { verifyDevToken } = await import("./devAuth.js");
    return { verifyToken: verifyDevToken };
  }
  const { verifyFirebaseToken, readLegacyProfile } = await import("./firebaseAdmin.js");
  return { verifyToken: verifyFirebaseToken, readLegacyProfile: env.legacyImport ? readLegacyProfile : undefined };
}
