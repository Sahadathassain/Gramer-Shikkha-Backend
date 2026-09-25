import express from "express";

import {
  getPendingTeachers,
  approveTeacher,
  rejectTeacher,
  getAllUsers,
  getAdminStats,
} from "../controllers/adminController.js";

import firebaseAuthMiddleware from "../Middleware/firebaseAuthMiddleware.js";
import { requireRole } from "../Middleware/roleMiddleware.js";

const router = express.Router();

/*
|--------------------------------------------------------------------------
| All admin routes require:
| 1. Firebase authentication
| 2. Admin role
|--------------------------------------------------------------------------
*/

router.use(firebaseAuthMiddleware);
router.use(requireRole("admin"));

/*
|--------------------------------------------------------------------------
| Dashboard Stats
|--------------------------------------------------------------------------
*/
router.get("/stats", getAdminStats);

/*
|--------------------------------------------------------------------------
| Users
|--------------------------------------------------------------------------
*/
router.get("/users", getAllUsers);

/*
|--------------------------------------------------------------------------
| Teacher Verification
|--------------------------------------------------------------------------
*/
router.get("/teachers/pending", getPendingTeachers);

router.patch(
  "/teachers/:id/approve",
  approveTeacher
);

router.patch(
  "/teachers/:id/reject",
  rejectTeacher
);

export default router;