import mongoose from "mongoose";
import { env } from "./env.js";

export async function connectDB(uri, options = {}) {
  if (!uri) throw new Error("MONGODB_URI is missing");
  // Only the temporary local database is set up automatically. On any other database,
  // even if NODE_ENV was forgotten, that is an explicit step: npm run db:indexes
  mongoose.set("autoIndex", env.devAuth);
  mongoose.set("autoCreate", env.devAuth);
  await mongoose.connect(uri, { family: 4, serverSelectionTimeoutMS: 10000, ...options });
  console.log(`MongoDB connected: ${mongoose.connection.host}`);
}
