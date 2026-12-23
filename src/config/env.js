import dotenv from "dotenv";

dotenv.config({ quiet: true });

// Everything on Vercel is on the internet, previews included, so the strict checks always apply.
const onVercel = Boolean(process.env.VERCEL);
const isProduction = process.env.NODE_ENV === "production" || onVercel;
const devAuth = process.env.DEV_AUTH === "true";

if (isProduction && devAuth) {
  throw new Error("DEV_AUTH must never be enabled in production");
}
// With this variable set, Firebase accepts tokens nobody signed.
if (isProduction && process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error("FIREBASE_AUTH_EMULATOR_HOST must never be set in production");
}
if (isProduction && !process.env.CLIENT_URL) {
  throw new Error("CLIENT_URL is missing: set it to the website address");
}

export const env = {
  isProduction,
  devAuth,
  // Reads accounts from the old Firestore collection. Set to "off" once everyone has moved.
  legacyImport: process.env.LEGACY_IMPORT !== "off",
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGODB_URI,
  clientUrls: (process.env.CLIENT_URL || "http://localhost:5173")
    .split(",")
    .map((url) => url.trim().replace(/\/$/, ""))
    .filter(Boolean),
  // Number of reverse proxies in front of the API (1 on Vercel, Render, Railway, etc.)
  trustProxy: Number(process.env.TRUST_PROXY || (onVercel ? 1 : 0)),
};
