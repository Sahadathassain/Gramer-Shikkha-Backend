/**
 * Entry point on Vercel only. Everywhere else, npm start runs src/server.js.
 * Vercel starts and stops copies of this file as needed, so it does not listen on a
 * port, and it connects to the database on the first request that needs it.
 */
import "./src/config/onVercel.js"; // must stay first
import "express"; // Vercel recognises an Express entry file by this import
import { attachDatabasePool } from "@vercel/functions";
import mongoose from "mongoose";
import { createApp } from "./src/app.js";
import { connectDB } from "./src/config/db.js";
import { env } from "./src/config/env.js";
import { loadAuth } from "./src/config/loadAuth.js";

let connection;
/** One connection per running copy, shared by all its requests. A failed attempt is retried. */
const connect = () => (connection ??= connectDB(env.mongoUri, { maxPoolSize: 10, maxIdleTimeMS: 10000 })
  .then(() => attachDatabasePool(mongoose.connection.getClient()))
  .catch((error) => {
    connection = undefined;
    throw error;
  }));

export default createApp({ ...(await loadAuth()), connect, clientUrls: env.clientUrls, trustProxy: env.trustProxy });
