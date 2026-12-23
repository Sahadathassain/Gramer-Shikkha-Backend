import { Router } from "express";
import { z } from "zod";
import Quiz from "../models/Quiz.js";
import Lesson from "../models/Lesson.js";
import { requireRole, requireVerifiedTeacher } from "../http/auth.js";
import { assert, CHANGED } from "../http/errors.js";
import { checkIds, objectId, requiredText, text } from "../http/helpers.js";
import { audit } from "../lib/audit.js";
import { notify } from "../lib/notify.js";

const schema = z.object({
  title: requiredText(150),
  questions: z.array(
    z.object({
      text: requiredText(500),
      options: z.array(requiredText(200)).min(2).max(6),
      correctIndex: z.number().int().min(0),
      explanation: text(600).default(""),
    }).refine((q) => q.correctIndex < q.options.length, { message: "Choose the correct option", path: ["correctIndex"] })
  ).min(1).max(50),
});

const router = Router();
checkIds(router, "id", "lessonId");

// Answers are included so that the quiz also works offline. Scores are recalculated on the server.
router.get("/", async (req, res) => {
  const { lessonId } = z.object({ lessonId: objectId }).parse(req.query);
  const quiz = await Quiz.findOne({ lessonId }).select("-__v");
  const canPreview = quiz && req.dbUser && (req.role === "admin" || quiz.createdBy.equals(req.dbUser._id));
  const lessonPublic = quiz && (await Lesson.exists({ _id: lessonId, status: "published" }));
  const visible = quiz && ((quiz.status === "published" && lessonPublic) || canPreview);
  res.json({ success: true, data: visible ? quiz : null });
});

router.get("/admin/pending", requireRole("admin"), async (req, res) => {
  const data = await Quiz.find({ status: "pending" }).populate("lessonId", "title classLevel subject").populate("createdBy", "name").sort({ createdAt: 1 });
  res.json({ success: true, data });
});

router.put("/lesson/:lessonId", requireVerifiedTeacher({ allowAdmin: true }), async (req, res) => {
  const input = schema.parse(req.body);
  const lesson = await Lesson.findById(req.params.lessonId);
  assert(lesson, 404, "Lesson not found");
  const isAdmin = req.role === "admin";
  assert(isAdmin || lesson.teacherId?.equals(req.dbUser._id), 403, "You can only add a quiz to your own lesson");

  const quiz = (await Quiz.findOne({ lessonId: lesson._id }).select("+history")) ??
    new Quiz({ lessonId: lesson._id, createdBy: req.dbUser._id, version: 0 });
  if (quiz.version > 0) quiz.history.push({ version: quiz.version, questions: quiz.questions });
  quiz.set({ ...input, version: quiz.version + 1, status: isAdmin ? "published" : "pending", reviewNote: "" });
  await quiz.save();
  if (isAdmin) await Lesson.updateOne({ _id: lesson._id }, { $inc: { version: 1 } });
  const { history, __v, ...data } = quiz.toObject();
  res.json({ success: true, message: isAdmin ? "Quiz published" : "Quiz submitted for review", data });
});

const review = (status) => async (req, res) => {
  const { note, version } = z.object({ note: text(500).default(""), version: z.number().int().optional() }).parse(req.body ?? {});
  const quiz = await Quiz.findOneAndUpdate({ _id: req.params.id, status: "pending", ...(version && { version }) }, { status, reviewNote: note }, { returnDocument: "after" });
  if (!quiz) assert(!version || !(await Quiz.exists({ _id: req.params.id, status: "pending" })), 409, CHANGED);
  assert(quiz, 404, "Pending quiz not found");
  // A downloaded lesson carries its quiz, so devices must see a new version.
  if (status === "published") await Lesson.updateOne({ _id: quiz.lessonId }, { $inc: { version: 1 } });
  await audit(req, `quiz.${status}`, quiz._id, note);
  await notify([quiz.createdBy], {
    type: "quiz",
    title: status === "published" ? "আপনার কুইজ প্রকাশিত হয়েছে" : "আপনার কুইজে সংশোধন দরকার",
    body: note ? `${quiz.title}: ${note}` : quiz.title,
    link: "/teacher/lessons",
    dedupeKey: `quiz:${quiz.id}:${quiz.version}:${status}`,
  });
  res.json({ success: true, data: quiz });
};
router.patch("/admin/:id/approve", requireRole("admin"), review("published"));
router.patch("/admin/:id/reject", requireRole("admin"), review("rejected"));

export default router;
