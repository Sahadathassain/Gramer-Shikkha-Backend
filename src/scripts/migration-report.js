/**
 * npm run migrate:report
 * Reads Firebase accounts, old Firestore profiles and MongoDB users, and prints what the
 * move to the new login system will do. It writes nothing. Email addresses are masked.
 */
import { getFirestore } from "firebase-admin/firestore";
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import { env } from "../config/env.js";
import { adminAuth } from "../config/firebaseAdmin.js";
import { compareAccounts } from "../lib/migration.js";

try {
  const auth = [];
  let page;
  do {
    page = await adminAuth.listUsers(1000, page?.pageToken);
    auth.push(...page.users.map((u) => ({ uid: u.uid, email: u.email, emailVerified: u.emailVerified, admin: u.customClaims?.admin === true })));
  } while (page.pageToken);
  const snapshot = await getFirestore().collection("users").select("role", "verificationStatus").get();
  const firestore = snapshot.docs.map((d) => ({ ...d.data(), uid: d.id }));
  await connectDB(env.mongoUri);
  const mongo = await mongoose.connection.collection("users")
    .find({}, { projection: { firebaseUid: 1, role: 1, verificationStatus: 1 } }).toArray();
  console.log(JSON.stringify(compareAccounts({ auth, firestore, mongo }), null, 2));
} catch (error) {
  console.error("Report failed:", error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
