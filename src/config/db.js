import mongoose from "mongoose";

export async function connectDB(uri) {
  if (!uri) throw new Error("MONGODB_URI is missing");
  // Index builds on an existing database are an explicit step: npm run db:indexes
  mongoose.set("autoIndex", process.env.NODE_ENV !== "production");
  await mongoose.connect(uri, { family: 4, serverSelectionTimeoutMS: 10000 });
  console.log(`MongoDB connected: ${mongoose.connection.host}`);
}
