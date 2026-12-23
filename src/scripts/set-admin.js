/**
 * npm run set-admin -- person@example.com            grant
 * npm run set-admin -- person@example.com --remove   revoke
 * npm run set-admin -- --uid <firebase uid>          choose the exact account
 * A new admin must log out and in again (or wait up to an hour). Removal works at once.
 */
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import { env } from "../config/env.js";
import { adminAuth } from "../config/firebaseAdmin.js";
import { checkAdminTarget } from "../lib/adminTarget.js";
import User from "../models/User.js";

const args = process.argv.slice(2);
const remove = args.includes("--remove");
const byUid = args.includes("--uid");
const [target] = args.filter((a) => !a.startsWith("--"));
if (!target) {
  console.error("Usage: npm run set-admin -- <email> [--remove]   or   --uid <uid> [--remove]");
  process.exit(1);
}
try {
  const account = byUid ? await adminAuth.getUser(target) : await adminAuth.getUserByEmail(target);
  checkAdminTarget(account, { byUid, remove });
  await connectDB(env.mongoUri);
  await adminAuth.setCustomUserClaims(account.uid, { ...account.customClaims, admin: remove ? undefined : true });
  if (remove) {
    await adminAuth.revokeRefreshTokens(account.uid);
    await User.updateOne({ firebaseUid: account.uid, role: "admin" }, { role: "student" });
  }
  console.log(`${account.email} (${account.uid}): admin ${remove ? "removed" : "granted"}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
