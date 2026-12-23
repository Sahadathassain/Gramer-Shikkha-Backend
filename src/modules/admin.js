import { Router } from "express";
import { z } from "zod";
import AuditLog from "../models/AuditLog.js";
import Lesson from "../models/Lesson.js";
import Progress from "../models/Progress.js";
import Question from "../models/Question.js";
import Quiz from "../models/Quiz.js";
import QuizAttempt from "../models/QuizAttempt.js";
import Report from "../models/Report.js";
import Scholarship from "../models/Scholarship.js";
import TutorProfile from "../models/TutorProfile.js";
import User from "../models/User.js";
import { requireRole } from "../http/auth.js";
import { assert } from "../http/errors.js";
import { checkIds, contains, pageQuery, paginate, text } from "../http/helpers.js";
import { audit } from "../lib/audit.js";
import { notify } from "../lib/notify.js";

const router = Router();
checkIds(router, "id");
router.use(requireRole("admin"));

router.get("/stats", async (req, res) => {
  const weekAgo = new Date(Date.now() - 7 * 86400000);
  const count = (Model, filter = {}) => Model.countDocuments(filter);
  const keys = {
    totalUsers: count(User),
    students: count(User, { role: "student" }),
    teachers: count(User, { role: "teacher" }),
    parents: count(User, { role: "parent" }),
    admins: count(User, { role: "admin" }),
    pendingTeachers: count(User, { role: "teacher", verificationStatus: "pending" }),
    pendingTutors: count(TutorProfile, { verificationStatus: "pending" }),
    pendingLessons: count(Lesson, { status: "pending" }),
    pendingQuizzes: count(Quiz, { status: "pending" }),
    openReports: count(Report, { status: "open" }),
    publishedLessons: count(Lesson, { status: "published" }),
    unansweredQuestions: count(Question, { status: "pending", isHidden: { $ne: true } }),
    answeredQuestions: count(Question, { status: "answered" }),
    activeScholarships: count(Scholarship, { status: "published", $or: [{ deadline: null }, { deadline: { $gte: new Date() } }] }),
    activeStudentsThisWeek: Progress.distinct("userId", { lastStudiedAt: { $gte: weekAgo } }).then((ids) => ids.length),
    lessonsCompletedThisWeek: count(Progress, { completedAt: { $gte: weekAgo } }),
    quizzesTakenThisWeek: count(QuizAttempt, { takenAt: { $gte: weekAgo } }),
  };
  const values = await Promise.all(Object.values(keys));
  res.json({ success: true, stats: Object.fromEntries(Object.keys(keys).map((key, i) => [key, values[i]])) });
});

router.get("/users", async (req, res) => {
  const q = z.object({
    ...pageQuery, search: text(80).optional(), role: z.enum(["student", "parent", "teacher", "admin"]).optional(),
  }).parse(req.query);
  const filter = {};
  if (q.role) filter.role = q.role;
  if (q.search) filter.$or = [{ name: contains(q.search) }, { email: contains(q.search) }];
  const { data, pagination } = await paginate(User.find(filter).select("-__v").sort({ createdAt: -1 }), q);
  res.json({ success: true, count: data.length, users: data, pagination });
});
router.patch("/users/:id/active", async (req, res) => {
  const { isActive } = z.object({ isActive: z.boolean() }).parse(req.body);
  assert(req.params.id !== req.dbUser.id, 400, "You cannot suspend your own account");
  const user = await User.findByIdAndUpdate(req.params.id, { isActive }, { returnDocument: "after" }).select("-__v");
  assert(user, 404, "User not found");
  // After a suspension the tutor profile stays down until it is edited and reviewed again.
  if (!isActive) await TutorProfile.updateMany({ userId: user._id }, { status: "suspended" });
  await audit(req, isActive ? "user.restore" : "user.suspend", user._id);
  res.json({ success: true, data: user });
});

router.get("/teachers/pending", async (req, res) => {
  const teachers = await User.find({ role: "teacher", verificationStatus: "pending" }).select("-__v").sort({ createdAt: 1 });
  res.json({ success: true, count: teachers.length, teachers });
});
const review = (verificationStatus) => async (req, res) => {
  const { note } = z.object({ note: text(500).default("") }).parse(req.body ?? {});
  const teacher = await User.findOneAndUpdate({ _id: req.params.id, role: "teacher" }, { verificationStatus }, { returnDocument: "after" }).select("-__v");
  assert(teacher, 404, "Teacher not found");
  const approved = verificationStatus === "verified";
  if (!approved) await TutorProfile.updateMany({ userId: teacher._id }, { status: "draft", verificationStatus: "pending", verifiedAt: null });
  await audit(req, approved ? "teacher.approve" : "teacher.reject", teacher._id, note);
  await notify([teacher._id], {
    type: "account", title: approved ? "আপনার শিক্ষক অ্যাকাউন্ট যাচাই হয়েছে" : "আপনার শিক্ষক অ্যাকাউন্ট অনুমোদিত হয়নি",
    body: note, link: "/teacher", dedupeKey: `teacher:${+teacher.updatedAt}`,
  });
  res.json({ success: true, message: `Teacher ${approved ? "approved" : "rejected"} successfully`, teacher });
};
router.patch("/teachers/:id/approve", review("verified"));
router.patch("/teachers/:id/reject", review("rejected"));

router.get("/audit", async (req, res) => {
  const q = z.object(pageQuery).parse(req.query);
  res.json({ success: true, ...(await paginate(AuditLog.find().populate("actorId", "name").sort({ createdAt: -1 }), q)) });
});

export default router;
