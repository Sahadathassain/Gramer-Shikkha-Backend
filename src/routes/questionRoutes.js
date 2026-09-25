import express from "express";

import {
  createQuestion,
  getMyQuestions,
  getTeacherQuestions,
  answerQuestion,
} from "../controllers/questionController.js";

import firebaseAuthMiddleware from "../Middleware/firebaseAuthMiddleware.js";
import {
  requireRole,
  requireVerifiedTeacher,
} from "../Middleware/roleMiddleware.js";

const router = express.Router();

/*
|--------------------------------------------------------------------------
| Student Routes
|--------------------------------------------------------------------------
*/

// Student creates a question
router.post(
  "/",
  firebaseAuthMiddleware,
  requireRole("student"),
  createQuestion
);

// Student gets their own questions and answers
router.get(
  "/my",
  firebaseAuthMiddleware,
  requireRole("student"),
  getMyQuestions
);


/*
|--------------------------------------------------------------------------
| Teacher Routes
|--------------------------------------------------------------------------
*/

// Verified teacher gets questions assigned/available to them
router.get(
  "/teacher",
  firebaseAuthMiddleware,
  requireVerifiedTeacher,
  getTeacherQuestions
);

// Verified teacher answers a question
router.patch(
  "/:id/answer",
  firebaseAuthMiddleware,
  requireVerifiedTeacher,
  answerQuestion
);

export default router;