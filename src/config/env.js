import dotenv from "dotenv";

dotenv.config({ quiet: true });

const isProduction = process.env.NODE_ENV === "production";
const devAuth = process.env.DEV_AUTH === "true";

if (isProduction && devAuth) {
  throw new Error("DEV_AUTH must never be enabled in production");
}

export const env = {
  isProduction,
  devAuth,
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGODB_URI,
  clientUrls: (process.env.CLIENT_URL || "http://localhost:5173")
    .split(",")
    .map((url) => url.trim().replace(/\/$/, ""))
    .filter(Boolean),
  // Number of reverse proxies in front of the API (1 on Render, Railway, etc.)
  trustProxy: Number(process.env.TRUST_PROXY) || 0,
};
