import mongoose from "mongoose";
import { createApp } from "./app.js";
import { connectDB } from "./config/db.js";
import { env } from "./config/env.js";

async function loadAuth() {
  if (env.devAuth) {
    console.warn("DEV_AUTH is on: anyone who can reach this server can log in as anyone.");
    const { verifyDevToken } = await import("./config/devAuth.js");
    return { verifyToken: verifyDevToken };
  }
  const { verifyFirebaseToken, readLegacyProfile } = await import("./config/firebaseAdmin.js");
  return { verifyToken: verifyFirebaseToken, readLegacyProfile: env.legacyImport ? readLegacyProfile : undefined };
}

try {
  const auth = await loadAuth();
  await connectDB(env.mongoUri);
  const app = createApp({ ...auth, clientUrls: env.clientUrls, trustProxy: env.trustProxy });
  // Development logins must not be reachable from the network.
  const server = app.listen(env.port, env.devAuth ? "127.0.0.1" : undefined, () =>
    console.log(`Server running on port ${env.port}`)
  );
  const shutdown = () => server.close(() => mongoose.disconnect().then(() => process.exit(0)));
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
} catch (error) {
  console.error("Startup failed:", error.message);
  process.exit(1);
}
