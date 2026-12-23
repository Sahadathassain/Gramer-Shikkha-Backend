/**
 * npm run db:indexes             report only: what is missing, and any duplicates in the way
 * npm run db:indexes -- --apply  create missing indexes (never drops any)
 * Take a backup before using --apply on a database with real data.
 */
import { readdirSync } from "node:fs";
import mongoose from "mongoose";
import { env } from "../config/env.js";

const apply = process.argv.includes("--apply");
mongoose.set("autoIndex", false);
mongoose.set("autoCreate", false);
const dir = new URL("../models/", import.meta.url);
for (const file of readdirSync(dir)) await import(new URL(file, dir));
if (!env.mongoUri) throw new Error("MONGODB_URI is missing");
await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 10000 });

let blocked = 0;
for (const Model of Object.values(mongoose.models)) {
  const total = await Model.estimatedDocumentCount();
  const { toCreate } = total ? await Model.diffIndexes() : { toCreate: Model.schema.indexes().map(([keys]) => keys) };
  for (const [keys, options] of Model.schema.indexes()) {
    if (!options.unique || !total) continue;
    const match = options.partialFilterExpression ?? {};
    const _id = Object.fromEntries(Object.keys(keys).map((k) => [k.replaceAll(".", "_"), `$${k}`]));
    const duplicates = await Model.aggregate([{ $match: match }, { $group: { _id, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }, { $count: "n" }]);
    if (duplicates[0]) {
      blocked += 1;
      console.log(`  ! ${Model.modelName}: ${duplicates[0].n} duplicate value(s) for ${JSON.stringify(keys)}`);
    }
  }
  console.log(`${Model.modelName}: ${total} documents, ${toCreate.length} indexes to create`);
}
if (blocked) console.log("\nResolve the duplicates first. Nothing was changed.");
else if (apply) {
  for (const Model of Object.values(mongoose.models)) await Model.createIndexes();
  console.log("\nIndexes created.");
} else console.log("\nReport only. Run again with --apply to create them.");
await mongoose.disconnect();
process.exitCode = blocked ? 1 : 0;
