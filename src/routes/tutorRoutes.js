import express from "express";

import {
  getTutors,
  getTutorById,
  getMyTutorProfile,
  createTutorProfile,
  updateMyTutorProfile,
  getPendingTutors,
  approveTutor,
  rejectTutor,
  updateTutorStatus,
  updateTutorFeatured,
} from "../controllers/tutorController.js";

import firebaseAuthMiddleware from "../Middleware/firebaseAuthMiddleware.js";
import { requireRole } from "../Middleware/roleMiddleware.js";

const router = express.Router();

/*
|--------------------------------------------------------------------------
| PUBLIC ROUTES
|--------------------------------------------------------------------------
*/

// Get all verified & published tutors
router.get("/", getTutors);


/*
|--------------------------------------------------------------------------
| AUTHENTICATED TEACHER ROUTES
|--------------------------------------------------------------------------
*/

// Get logged-in teacher's tutor profile
router.get(
  "/me",
  firebaseAuthMiddleware,
  requireRole("teacher"),
  getMyTutorProfile
);

// Create tutor profile
router.post(
  "/",
  firebaseAuthMiddleware,
  requireRole("teacher"),
  createTutorProfile
);

// Update logged-in teacher's tutor profile
router.patch(
  "/me",
  firebaseAuthMiddleware,
  requireRole("teacher"),
  updateMyTutorProfile
);


/*
|--------------------------------------------------------------------------
| ADMIN ROUTES
|--------------------------------------------------------------------------
*/

// Get pending tutor profiles
router.get(
  "/admin/pending",
  firebaseAuthMiddleware,
  requireRole("admin"),
  getPendingTutors
);

// Approve tutor
router.patch(
  "/admin/:id/approve",
  firebaseAuthMiddleware,
  requireRole("admin"),
  approveTutor
);

// Reject tutor
router.patch(
  "/admin/:id/reject",
  firebaseAuthMiddleware,
  requireRole("admin"),
  rejectTutor
);

// Change tutor status
router.patch(
  "/admin/:id/status",
  firebaseAuthMiddleware,
  requireRole("admin"),
  updateTutorStatus
);

// Feature / unfeature tutor
router.patch(
  "/admin/:id/featured",
  firebaseAuthMiddleware,
  requireRole("admin"),
  updateTutorFeatured
);


/*
|--------------------------------------------------------------------------
| PUBLIC SINGLE TUTOR ROUTE
|--------------------------------------------------------------------------
*/

// Get single verified & published tutor
router.get(
  "/:id",
  getTutorById
);


export default router;