import { Router } from "express";
import { z } from "zod";
import Question from "../models/Question.js";
import User from "../models/User.js";
import { requireRole, requireVerifiedTeacher } from "../http/auth.js";
import { assert } from "../http/errors.js";
import { checkIds, objectId, requiredText, text } from "../http/helpers.js";
import { notify } from "../lib/notify.js";
import { attachFiles, ownedFiles } from "./files.js";

const createSchema = z.object({
  question: requiredText(3000),
  subject: requiredText(60),
  classLevel: z.coerce.string().trim().regex(/^\d{1,2}$/, "Choose a class"),
  chapter: text(150).default(""),
  lessonId: objectId.nullable().optional(),
  teacherId: objectId.nullable().optional(),
  fileIds: z.array(objectId).max(3).default([]),
  clientId: text(64).optional(),
});
/** Also counts questions written offline, so a script cannot flood the teachers. */
const DAILY_QUESTIONS = 30;
const attachment = (f) => ({ fileId: f._id, kind: f.kind, mime: f.mime });

// Students are minors: teachers see a first name and class, never contact details.
const present = (doc, { forStaff = false } = {}) => {
  const { __v, clientId, studentId, ...q } = doc.toObject();
  if (q.isHidden) Object.assign(q, { answer: "", answerAttachments: [] });
  const student = studentId?.name
    ? { _id: studentId._id, name: studentId.name.trim().split(/\s+/)[0] }
    : studentId;
  return { ...q, studentId: forStaff ? student : studentId?._id ?? studentId };
};
const PEOPLE = [{ path: "studentId", select: "name" }, { path: "teacherId", select: "name photoURL" }];

export async function createQuestion(student, input) {
  const { fileIds, ...data } = createSchema.parse(input);
  if (data.clientId) {
    const existing = await Question.findOne({ studentId: student._id, clientId: data.clientId });
    if (existing) return existing;
  }
  const today = await Question.countDocuments({ studentId: student._id, createdAt: { $gt: new Date(Date.now() - 86400000) } });
  assert(today < DAILY_QUESTIONS, 429, "You have asked many questions today. Please try again tomorrow.");
  if (data.teacherId) {
    const teacher = await User.exists({
      _id: data.teacherId, role: "teacher", verificationStatus: "verified", isActive: { $ne: false },
    });
    assert(teacher, 404, "Selected teacher not found");
  }
  const files = await ownedFiles(fileIds, { user: student, purpose: "question" });
  let question;
  try {
    question = await Question.create({ ...data, studentId: student._id, attachments: files.map(attachment) });
  } catch (error) {
    if (error.code !== 11000) throw error;
    return Question.findOne({ studentId: student._id, clientId: data.clientId });
  }
  await attachFiles(files, question._id);
  if (data.teacherId) {
    await notify([data.teacherId], {
      type: "question", title: "আপনার জন্য নতুন প্রশ্ন", body: `${data.subject}, শ্রেণি ${data.classLevel}`,
      link: "/teacher", dedupeKey: `question:${question.id}`,
    });
  }
  return question;
}

const router = Router();
checkIds(router, "id");

router.post("/", requireRole("student"), async (req, res) => {
  const question = await createQuestion(req.dbUser, req.body ?? {});
  await question.populate(PEOPLE);
  res.status(201).json({ success: true, message: "Question submitted successfully", question: present(question) });
});

router.get("/my", requireRole("student"), async (req, res) => {
  const questions = await Question.find({ studentId: req.dbUser._id }).populate(PEOPLE).sort({ createdAt: -1 }).limit(200);
  res.json({ success: true, count: questions.length, questions: questions.map((q) => present(q)) });
});

router.get("/teacher", requireVerifiedTeacher(), async (req, res) => {
  const { status } = z.object({ status: z.enum(["pending", "answered"]).default("pending") }).parse(req.query);
  const me = req.dbUser._id;
  const filter = status === "pending"
    ? { status, isHidden: { $ne: true }, $or: [{ teacherId: me }, { teacherId: null }] }
    : { status, teacherId: me };
  const questions = await Question.find(filter).populate(PEOPLE)
    .sort(status === "pending" ? { createdAt: 1 } : { answeredAt: -1 }).limit(200);
  res.json({ success: true, count: questions.length, questions: questions.map((q) => present(q, { forStaff: true })) });
});

router.patch("/:id/answer", requireVerifiedTeacher(), async (req, res) => {
  const { answer, fileIds } = z.object({
    answer: requiredText(5000), fileIds: z.array(objectId).max(3).default([]),
  }).parse(req.body);
  const me = req.dbUser._id;
  const files = await ownedFiles(fileIds, { user: req.dbUser, purpose: "question", parentId: req.params.id });
  // One atomic update, so two teachers cannot both answer.
  const question = await Question.findOneAndUpdate(
    { _id: req.params.id, status: "pending", isHidden: { $ne: true }, $or: [{ teacherId: me }, { teacherId: null }] },
    { teacherId: me, answer, answerAttachments: files.map(attachment), status: "answered", answeredAt: new Date() },
    { returnDocument: "after" }
  ).populate(PEOPLE);
  if (!question) {
    const current = await Question.findById(req.params.id);
    assert(current && !current.isHidden, 404, "Question not found");
    assert(current.status === "pending", 400, "This question has already been answered or closed");
    assert(false, 403, "This question is assigned to another teacher");
  }
  await attachFiles(files, question._id);
  await notify([question.studentId._id], {
    type: "answer", title: "শিক্ষক আপনার প্রশ্নের উত্তর দিয়েছেন", body: question.question.slice(0, 100),
    link: "/ask", dedupeKey: `answer:${question.id}`,
  });
  res.json({ success: true, message: "Answer submitted successfully", question: present(question, { forStaff: true }) });
});

// Verified teachers a signed-in student can address a question to.
router.get("/teachers", requireRole(), async (req, res) => {
  const data = await User.find({
    role: "teacher", verificationStatus: "verified", isActive: { $ne: false }, availability: "available",
  }).select("name photoURL subjects classes experience").sort({ name: 1 }).limit(200);
  res.json({ success: true, data });
});

export default router;
