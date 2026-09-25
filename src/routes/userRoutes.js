import express from "express";

import {
  getMyProfile,
  createUserProfile,
  updateMyProfile,
  getUserByFirebaseUid,
} from "../controllers/userController.js";

import firebaseAuthMiddleware from "../Middleware/firebaseAuthMiddleware.js";

const router = express.Router();

/* ================================================================
   CURRENT USER
================================================================ */

// GET /api/users/me
router.get(
  "/me",
  firebaseAuthMiddleware,
  getMyProfile
);


/* ================================================================
   CREATE / SYNC USER
================================================================ */

// POST /api/users
router.post(
  "/",
  firebaseAuthMiddleware,
  createUserProfile
);


/* ================================================================
   UPDATE CURRENT USER
================================================================ */

// PATCH /api/users/me
router.patch(
  "/me",
  firebaseAuthMiddleware,
  updateMyProfile
);


/* ================================================================
   GET USER BY FIREBASE UID
================================================================ */

// GET /api/users/:firebaseUid
router.get(
  "/:firebaseUid",
  firebaseAuthMiddleware,
  getUserByFirebaseUid
);

export default router;