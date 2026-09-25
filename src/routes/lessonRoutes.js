import express from "express";

import {
  getLessons,
  getLessonById,
  createLesson,
  getPendingLessons,
  approveLesson,
  rejectLesson,
} from "../controllers/lessonController.js";

import firebaseAuthMiddleware from "../Middleware/firebaseAuthMiddleware.js";
import { requireRole } from "../Middleware/roleMiddleware.js";

const router = express.Router();

/*
|--------------------------------------------------------------------------
| Public Routes
|--------------------------------------------------------------------------
*/

// Get published lessons
router.get("/", getLessons);

// Get pending lessons for admin
// IMPORTANT: This must be before /:id
router.get(
  "/admin/pending",
  firebaseAuthMiddleware,
  requireRole("admin"),
  getPendingLessons
);

// Get single published lesson
router.get(
  "/:id",
  getLessonById
);

/*
|--------------------------------------------------------------------------
| Teacher Routes
|--------------------------------------------------------------------------
*/

// Create lesson
router.post(
  "/",
  firebaseAuthMiddleware,
  requireRole("teacher"),
  createLesson
);

/*
|--------------------------------------------------------------------------
| Admin Routes
|--------------------------------------------------------------------------
*/

// Approve lesson
router.patch(
  "/admin/:id/approve",
  firebaseAuthMiddleware,
  requireRole("admin"),
  approveLesson
);

// Reject lesson
router.patch(
  "/admin/:id/reject",
  firebaseAuthMiddleware,
  requireRole("admin"),
  rejectLesson
);

export default router;