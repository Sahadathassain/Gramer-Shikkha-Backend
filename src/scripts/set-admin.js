/**
 * npm run set-admin -- person@example.com            grant
 * npm run set-admin -- person@example.com --remove   revoke
 * The person must log out and in again (or wait up to an hour) for it to apply.
 */
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import { env } from "../config/env.js";
import { adminAuth } from "../config/firebaseAdmin.js";
import User from "../models/User.js";

const [email, flag] = process.argv.slice(2);
if (!email) {
  console.error("Usage: npm run set-admin -- <email> [--remove]");
  process.exit(1);
}
const remove = flag === "--remove";
const account = await adminAuth.getUserByEmail(email);
await connectDB(env.mongoUri);
await adminAuth.setCustomUserClaims(account.uid, { ...account.customClaims, admin: !remove });
if (remove) {
  await adminAuth.revokeRefreshTokens(account.uid);
  // Without the claim a stored admin role would still count, so clear that too.
  await User.updateOne({ firebaseUid: account.uid, role: "admin" }, { role: "student" });
}
console.log(`${email}: admin ${remove ? "removed" : "granted"}`);
await mongoose.disconnect();
