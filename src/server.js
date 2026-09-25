import express from "express";
import cors from "cors";
import dotenv from "dotenv";

import userRoutes from "./routes/userRoutes.js";
import connectDB from "./config/db.js";
import lessonRoutes from "./routes/lessonRoutes.js";
import scholarshipRoutes from "./routes/scholarshipRoutes.js";
import tutorRoutes from "./routes/tutorRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import questionRoutes from "./routes/questionRoutes.js";



dotenv.config();

const app = express();

const PORT = process.env.PORT || 5000;

// Database
await connectDB();

// Middleware
app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173",
    credentials: true,
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api/users", userRoutes);
app.use("/api/lessons", lessonRoutes);
app.use(
"/api/scholarships",
  scholarshipRoutes
);
app.use("/api/tutors", tutorRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/questions", questionRoutes);


// Health check
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Gramer Shikkha API is running",
  });
});

// API health
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "API is healthy",
  });
});

// 404
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error(err);

  res.status(err.status || 500).json({
    success: false,
    message: err.message || "Internal server error",
  });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`http://localhost:${PORT}`);
});