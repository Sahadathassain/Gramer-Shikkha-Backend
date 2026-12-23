import cors from "cors";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import mongoose from "mongoose";
import { authenticate } from "./http/auth.js";
import { errorHandler, notFound } from "./http/errors.js";
import admin from "./modules/admin.js";
import catalog from "./modules/catalog.js";
import centers from "./modules/centers.js";
import files from "./modules/files.js";
import lessons from "./modules/lessons.js";
import notifications from "./modules/notifications.js";
import parents from "./modules/parents.js";
import { progressRouter, syncRouter } from "./modules/progress.js";
import questions from "./modules/questions.js";
import quizzes from "./modules/quizzes.js";
import reports from "./modules/reports.js";
import scholarships from "./modules/scholarships.js";
import tutors from "./modules/tutors.js";
import users from "./modules/users.js";

const DEFAULT_LIMITS = { requests: 600, linkAttempts: 10, uploads: 60, contacts: 30 };

/**
 * Builds the app without listening, so tests can use it directly. When `connect` is given,
 * it is awaited before each API request; otherwise the database must already be connected.
 */
export function createApp({ connect, verifyToken, readLegacyProfile, clientUrls = [], trustProxy = 0, limits = {} }) {
  const limit = { ...DEFAULT_LIMITS, ...limits };
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", trustProxy);
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(cors({ origin: clientUrls, exposedHeaders: ["Content-Range", "Accept-Ranges", "Content-Length", "ETag"], maxAge: 86400 }));

  app.get("/", (req, res) => res.json({ success: true, message: "Gramer Shikkha API is running" }));
  if (connect) {
    app.use("/api", (req, res, next) => connect().then(() => next(), (error) => {
      console.error("Database connection failed:", error.message);
      res.status(503).json({ success: false, message: "Database unavailable" });
    }));
  }
  app.get("/api/health", async (req, res) => {
    const ready = mongoose.connection.readyState === 1 &&
      await mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 5000 }).then(() => true, () => false);
    res.status(ready ? 200 : 503).json({ success: ready, message: ready ? "API is healthy" : "Database unavailable" });
  });

  // Generous on purpose: a whole school can share one mobile connection.
  app.use("/api", rateLimit({
    windowMs: 60 * 1000, limit: limit.requests, standardHeaders: true, legacyHeaders: false,
    message: { success: false, message: "Too many requests. Please wait a moment." },
  }));
  app.use("/api", authenticate({ verifyToken, readLegacyProfile }));
  app.use("/api/files", files({ limits: limit })); // before the JSON parser: uploads are raw bytes
  app.use(express.json({ limit: "400kb" }));

  app.use("/api/users", users);
  app.use("/api/catalog", catalog);
  app.use("/api/lessons", lessons);
  app.use("/api/quizzes", quizzes);
  app.use("/api/progress", progressRouter);
  app.use("/api/sync", syncRouter);
  app.use("/api/questions", questions);
  app.use("/api/parents", parents({ limits: limit }));
  app.use("/api/scholarships", scholarships);
  app.use("/api/tutors", tutors({ limits: limit }));
  app.use("/api/centers", centers);
  app.use("/api/notifications", notifications);
  app.use("/api/reports", reports);
  app.use("/api/admin", admin);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
