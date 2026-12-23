import { Router } from "express";
import { z } from "zod";
import Progress from "../models/Progress.js";
import QuizAttempt from "../models/QuizAttempt.js";
import SavedLesson from "../models/SavedLesson.js";
import { requireRole } from "../http/auth.js";
import { ApiError, assert } from "../http/errors.js";
import { objectId, requiredText } from "../http/helpers.js";
import { clampTime, dhakaDay } from "../lib/dates.js";
import { notify } from "../lib/notify.js";
import Lesson from "../models/Lesson.js";
import ParentLink from "../models/ParentLink.js";
import Quiz from "../models/Quiz.js";
import { createQuestion } from "./questions.js";

const DAY = 86400000;

/** Consecutive study days ending today or yesterday. */
export function streak(days, today = dhakaDay()) {
  const set = new Set(days);
  let cursor = new Date(`${today}T00:00:00Z`);
  if (!set.has(today)) cursor = new Date(+cursor - DAY);
  let count = 0;
  while (set.has(cursor.toISOString().slice(0, 10))) {
    count += 1;
    cursor = new Date(+cursor - DAY);
  }
  return count;
}

export async function summarise(userId) {
  const lessonFields = "title subject classLevel contentType";
  const [progress, attempts] = await Promise.all([
    Progress.find({ userId }).populate("lessonId", lessonFields).sort({ lastStudiedAt: -1 }).lean(),
    QuizAttempt.find({ userId }).populate("lessonId", lessonFields).sort({ takenAt: -1 }).lean(),
  ]);
  const known = progress.filter((p) => p.lessonId);
  const subjects = {};
  for (const p of known) {
    const row = (subjects[p.lessonId.subject] ??= { subject: p.lessonId.subject, started: 0, completed: 0 });
    row.started += 1;
    if (p.completedAt) row.completed += 1;
  }
  const days = [...new Set(known.flatMap((p) => p.days))].sort();
  const weekAgo = dhakaDay(new Date(Date.now() - 6 * DAY));
  const answered = attempts.reduce((n, a) => n + a.total, 0);
  return {
    completed: known.filter((p) => p.completedAt).length,
    inProgress: known.filter((p) => !p.completedAt).length,
    quizCount: attempts.length,
    quizAverage: answered ? Math.round((attempts.reduce((n, a) => n + a.correct, 0) / answered) * 100) : null,
    streak: streak(days),
    daysThisWeek: days.filter((d) => d >= weekAgo),
    subjects: Object.values(subjects),
    recentLessons: known.slice(0, 10).map((p) => ({
      lesson: p.lessonId, percent: p.percent, completedAt: p.completedAt ?? null, lastStudiedAt: p.lastStudiedAt,
    })),
    recentQuizzes: attempts.filter((a) => a.lessonId).slice(0, 10).map((a) => ({
      lesson: a.lessonId, correct: a.correct, total: a.total, takenAt: a.takenAt,
    })),
  };
}

const notifyParents = async (student, lesson, day) => {
  const parents = await ParentLink.distinct("parentId", { studentId: student._id });
  await notify(parents, {
    type: "child",
    title: `${student.name} আজ পড়াশোনা করেছে`,
    body: `সম্পন্ন করেছে: ${lesson.title}`,
    link: "/parent",
    dedupeKey: `child:${student.id}:${day}`,
  });
};

const handlers = {
  progress: {
    schema: z.object({
      lessonId: objectId,
      percent: z.number().min(0).max(100),
      position: z.number().min(0).default(0),
    }),
    async run({ user, payload, at }) {
      const lesson = await Lesson.findById(payload.lessonId).select("title status");
      assert(lesson, 404, "Lesson not found");
      const done = payload.percent >= 100;
      // $max, $min and $addToSet make repeated or out-of-order updates harmless.
      const write = () => Progress.updateOne(
        { userId: user._id, lessonId: lesson._id },
        {
          $max: { percent: payload.percent, lastStudiedAt: at },
          $set: { position: payload.position },
          $addToSet: { days: dhakaDay(at) },
          ...(done && { $min: { completedAt: at } }),
        },
        { upsert: true }
      );
      await write().catch((error) => (error.code === 11000 ? write() : Promise.reject(error)));
      if (done) await notifyParents(user, lesson, dhakaDay(at));
      return {};
    },
  },
  attempt: {
    schema: z.object({
      quizId: objectId,
      quizVersion: z.number().int().min(1),
      answers: z.array(z.object({ questionId: objectId, selected: z.number().int().min(-1).max(5) })).max(50),
    }),
    async run({ user, payload, at, clientId }) {
      const existing = await QuizAttempt.findOne({ userId: user._id, clientId });
      if (existing) return { correct: existing.correct, total: existing.total };
      const quiz = await Quiz.findById(payload.quizId).select("+history");
      assert(quiz, 404, "Quiz not found");
      const questions = quiz.version === payload.quizVersion
        ? quiz.questions
        : quiz.history.find((h) => h.version === payload.quizVersion)?.questions;
      assert(questions, 400, "Unknown quiz version");
      const chosen = new Map(payload.answers.map((a) => [a.questionId, a.selected]));
      const correct = questions.filter((q) => chosen.get(q.id) === q.correctIndex).length;
      const result = { correct, total: questions.length };
      await QuizAttempt.create({
        ...payload, ...result, userId: user._id, lessonId: quiz.lessonId, clientId, takenAt: at,
      }).catch((error) => {
        if (error.code !== 11000) throw error; // the same attempt arrived twice at once
      });
      return result;
    },
  },
  saved: {
    schema: z.object({ lessonId: objectId, saved: z.boolean() }),
    async run({ user, payload }) {
      const key = { userId: user._id, lessonId: payload.lessonId };
      if (payload.saved) await SavedLesson.updateOne(key, key, { upsert: true });
      else await SavedLesson.deleteOne(key);
      return {};
    },
  },
  question: {
    schema: z.unknown(),
    async run({ user, payload, clientId }) {
      const question = await createQuestion(user, { ...payload, clientId });
      return { questionId: question._id };
    },
  },
};

export const progressRouter = Router();
progressRouter.use(requireRole("student"));
progressRouter.get("/", async (req, res) => {
  const userId = req.dbUser._id;
  const [progress, saved] = await Promise.all([
    Progress.find({ userId }).select("lessonId percent position completedAt lastStudiedAt -_id").lean(),
    SavedLesson.find({ userId }).distinct("lessonId"),
  ]);
  res.json({ success: true, data: { progress, saved } });
});
progressRouter.get("/summary", async (req, res) => {
  res.json({ success: true, data: await summarise(req.dbUser._id) });
});

export const syncRouter = Router();
syncRouter.post("/", requireRole("student"), async (req, res) => {
  const { items } = z.object({
    items: z.array(z.object({
      clientId: requiredText(64),
      type: z.enum(Object.keys(handlers)),
      at: z.coerce.date(),
      payload: z.unknown(),
    })).min(1).max(100),
  }).parse(req.body);

  const results = [];
  for (const item of items) {
    const { schema, run } = handlers[item.type];
    try {
      const payload = schema.parse(item.payload);
      const data = await run({ user: req.dbUser, payload, clientId: item.clientId, at: clampTime(item.at) });
      results.push({ clientId: item.clientId, ok: true, data });
    } catch (error) {
      const permanent = error instanceof z.ZodError || (error instanceof ApiError && error.status < 500 && error.status !== 429);
      if (!permanent && error.status !== 429) console.error("Sync item failed:", error);
      // retry:false tells the device that sending this item again cannot succeed.
      results.push({ clientId: item.clientId, ok: false, retry: !permanent, message: permanent ? error.message : "Temporary error" });
    }
  }
  res.json({ success: true, data: results });
});
