import express from "express";

import {
  getScholarships,
  getScholarshipById,
  createScholarship,
  updateScholarship,
  deleteScholarship,
} from "../controllers/scholarshipController.js";

import firebaseAuthMiddleware from "../Middleware/firebaseAuthMiddleware.js";
import { requireRole } from "../Middleware/roleMiddleware.js";

const router = express.Router();

/*
|--------------------------------------------------------------------------
| Public Routes
|--------------------------------------------------------------------------
*/

// Get all published scholarships
// Supports search, category, class, district, featured, pagination
router.get("/", getScholarships);

// Get single published scholarship
router.get("/:id", getScholarshipById);

/*
|--------------------------------------------------------------------------
| Admin Routes
|--------------------------------------------------------------------------
*/

// Create scholarship
router.post(
  "/",
  firebaseAuthMiddleware,
  requireRole("admin"),
  createScholarship
);

// Update scholarship
router.patch(
  "/:id",
  firebaseAuthMiddleware,
  requireRole("admin"),
  updateScholarship
);

// Delete scholarship
router.delete(
  "/:id",
  firebaseAuthMiddleware,
  requireRole("admin"),
  deleteScholarship
);

export default router;