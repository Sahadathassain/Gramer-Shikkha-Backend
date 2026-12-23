/**
 * npm run migrate:old-data             report only: what would be filled in
 * npm run migrate:old-data -- --apply  fill it in. Take a backup of real data first.
 * Adds the approval fields this version reads, and turns text deadlines into dates.
 * Nothing is deleted, and the old approval field stays.
 */
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import { env } from "../config/env.js";
import { applyOldData, planOldData, readOldData } from "../lib/oldData.js";

const count = (list, key) => list.reduce((n, x) => ({ ...n, [key(x)]: (n[key(x)] ?? 0) + 1 }), {});
try {
  await connectDB(env.mongoUri);
  const { db } = mongoose.connection;
  console.log(`Database: ${db.databaseName}`);
  const plan = planOldData(await readOldData(db));
  console.log(JSON.stringify({
    accounts: count(plan.users, (u) => `${u.role}: ${u.from ?? "missing"} -> ${u.to}`),
    tutorProfiles: count(plan.profiles, (p) => `${p.from ?? "missing"} -> ${p.set.verificationStatus}, ${p.set.status}`),
    scholarshipDeadlinesToConvert: plan.textDeadlines,
    needsDecision: plan.conflicts,
    oldDirectoryEntriesNotMoved: plan.directoryEntries,
  }, null, 2));
  if (process.argv.includes("--apply")) console.log(`Changed ${await applyOldData(db, plan)} records.`);
  else console.log("Report only. Run again with --apply to fill these in.");
} catch (error) {
  console.error("Failed:", error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
