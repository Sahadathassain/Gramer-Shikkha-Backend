import { Router } from "express";
import { z } from "zod";
import Lesson from "../models/Lesson.js";
import Chapter from "../models/Chapter.js";
import Quiz from "../models/Quiz.js";
import User from "../models/User.js";
import { requireRole, requireVerifiedTeacher } from "../http/auth.js";
import { assert, CHANGED } from "../http/errors.js";
import { checkIds, classLevel, contains, httpUrl, objectId, pageQuery, paginate, requiredText, text } from "../http/helpers.js";
import { audit } from "../lib/audit.js";
import { notify } from "../lib/notify.js";
import { listSubjects } from "./catalog.js";
import { attachFiles, ownedFiles } from "./files.js";

const TYPES = ["pdf", "video", "audio", "text"];
const AUTHOR = ["teacherId", "name photoURL"];

const writeSchema = z.object({
  title: requiredText(150),
  description: text(1000).optional(),
  classLevel,
  subject: requiredText(60), // slug or name
  chapterId: objectId.nullable().optional(),
  chapter: text(150).optional(),
  contentType: z.enum(TYPES),
  contentUrl: httpUrl.optional(),
  thumbnailUrl: httpUrl.optional(),
  body: text(60000).optional(),
  fileIds: z.array(objectId).max(5).optional(),
  duration: z.coerce.number().min(0).max(600).optional(),
  board: text(80).optional(),
  academicYear: text(20).optional(),
  language: text(30).optional(),
  isOfflineAvailable: z.boolean().optional(),
  tags: z.array(text(30)).max(15).optional(),
});

async function resolve(input, req, current) {
  const { fileIds, ...data } = input;
  if (data.subject) {
    const subject = (await listSubjects()).find((s) => s.slug === data.subject || s.name === data.subject);
    assert(subject, 400, "Unknown subject");
    data.subject = subject.name;
    data.subjectSlug = subject.slug;
  }
  if (data.chapterId) {
    const chapter = await Chapter.findById(data.chapterId);
    const level = data.classLevel ?? current?.classLevel;
    const slug = data.subjectSlug ?? current?.subjectSlug;
    assert(chapter && chapter.classLevel === level && chapter.subjectSlug === slug, 400, "Chapter does not match the class and subject");
    data.chapter = chapter.title;
  }
  let files;
  if (fileIds) {
    files = await ownedFiles(fileIds, {
      user: req.dbUser, isAdmin: req.role === "admin", purpose: "lesson", parentId: current?._id,
    });
    data.files = files.map((f) => ({ fileId: f._id, kind: f.kind, mime: f.mime, bytes: f.bytes, sha256: f.sha256 }));
    data.totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);
  }
  return { data, files };
}

const hasContent = (lesson) => Boolean(lesson.body || lesson.files?.length || lesson.contentUrl);
/** Only content we hold can be studied offline; an external link cannot. */
const canGoOffline = (lesson) => Boolean(lesson.body || lesson.files?.length);

const router = Router();
checkIds(router, "id");

router.get("/", async (req, res) => {
  const q = z.object({
    ...pageQuery,
    classLevel: classLevel.optional(),
    subject: text(60).optional(),
    chapterId: objectId.optional(),
    contentType: z.enum(TYPES).optional(),
    search: text(80).optional(),
  }).parse(req.query);
  const filter = { status: "published" };
  if (q.classLevel) filter.classLevel = q.classLevel;
  if (q.chapterId) filter.chapterId = q.chapterId;
  if (q.contentType) filter.contentType = q.contentType;
  const and = [];
  if (q.subject) {
    // Lessons from before the rebuild have a subject name but no slug.
    const known = (await listSubjects()).find((s) => s.slug === q.subject);
    and.push({ $or: [{ subjectSlug: q.subject }, { subject: { $in: [q.subject, ...(known ? [known.name] : [])] } }] });
  }
  if (q.search) and.push({ $or: ["title", "description", "chapter"].map((f) => ({ [f]: contains(q.search) })) });
  if (and.length) filter.$and = and;
  const result = await paginate(
    Lesson.find(filter).populate(...AUTHOR).sort({ createdAt: -1 }).select("-__v -body -reviewNote"), q
  );
  res.json({ success: true, ...result });
});

router.get("/mine", requireRole("teacher", "admin"), async (req, res) => {
  const lessons = await Lesson.find({ teacherId: req.dbUser._id }).sort({ createdAt: -1 }).select("-__v");
  const quizzes = await Quiz.find({ lessonId: { $in: lessons.map((l) => l._id) } }).select("lessonId status").lean();
  res.json({
    success: true,
    data: lessons.map((l) => ({
      ...l.toObject(),
      quizStatus: quizzes.find((q) => q.lessonId.equals(l._id))?.status ?? null,
    })),
  });
});

router.get("/admin/pending", requireRole("admin"), async (req, res) => {
  const data = await Lesson.find({ status: "pending" }).populate("teacherId", "name email photoURL").sort({ createdAt: 1 }).select("-__v");
  res.json({ success: true, data, total: data.length });
});

router.get("/:id", async (req, res) => {
  const lesson = await Lesson.findById(req.params.id).populate(...AUTHOR).select("-__v");
  const canPreview = lesson && req.dbUser &&
    (req.role === "admin" || lesson.teacherId?._id.equals(req.dbUser._id));
  assert(lesson && (lesson.status === "published" || canPreview), 404, "Lesson not found");
  const data = lesson.toObject();
  if (!canPreview) delete data.reviewNote;
  res.json({ success: true, data });
});

// Everything a device needs to store the lesson and check that it arrived intact.
router.get("/:id/manifest", async (req, res) => {
  const lesson = await Lesson.findOne({ _id: req.params.id, status: "published" }).populate(...AUTHOR).select("-__v -reviewNote");
  assert(lesson, 404, "Lesson not found");
  assert(canGoOffline(lesson) && lesson.isOfflineAvailable, 409, "This lesson cannot be downloaded");
  const quiz = await Quiz.findOne({ lessonId: lesson._id, status: "published" }).select("title questions version lessonId");
  res.json({
    success: true,
    data: { lessonId: lesson._id, version: lesson.version, totalBytes: lesson.totalBytes, files: lesson.files, lesson, quiz },
  });
});

router.post("/", requireVerifiedTeacher({ allowAdmin: true }), async (req, res) => {
  const { data, files } = await resolve(writeSchema.parse(req.body), req);
  assert(hasContent(data), 400, "Add lesson text, a file or a link");
  const isAdmin = req.role === "admin";
  const lesson = await Lesson.create({
    ...data,
    isOfflineAvailable: (data.isOfflineAvailable ?? true) && canGoOffline(data),
    teacherId: req.dbUser._id,
    status: isAdmin ? "published" : "pending",
  });
  if (files) await attachFiles(files, lesson._id);
  res.status(201).json({
    success: true,
    message: isAdmin ? "Lesson published" : "Lesson submitted for admin approval",
    data: lesson,
  });
});

router.patch("/:id", requireVerifiedTeacher({ allowAdmin: true }), async (req, res) => {
  const lesson = await Lesson.findById(req.params.id);
  assert(lesson, 404, "Lesson not found");
  const isAdmin = req.role === "admin";
  assert(isAdmin || lesson.teacherId?.equals(req.dbUser._id), 403, "You can only edit your own lessons");
  const { data, files } = await resolve(writeSchema.partial().parse(req.body), req, lesson);
  lesson.set(data);
  assert(hasContent(lesson), 400, "Add lesson text, a file or a link");
  lesson.isOfflineAvailable = lesson.isOfflineAvailable && canGoOffline(lesson);
  lesson.version += 1;
  if (!isAdmin) {
    lesson.status = "pending"; // changes are always reviewed again
    lesson.reviewNote = "";
  }
  await lesson.save();
  if (files) await attachFiles(files, lesson._id);
  res.json({ success: true, message: isAdmin ? "Lesson updated" : "Lesson submitted for review", data: lesson });
});

const review = (from, to, message) => async (req, res) => {
  const { note, version } = z.object({ note: text(500).default(""), version: z.number().int().optional() }).parse(req.body ?? {});
  const lesson = await Lesson.findOneAndUpdate(
    { _id: req.params.id, status: from, ...(version && { version }) }, { status: to, reviewNote: note }, { returnDocument: "after" }
  ).populate("teacherId", "name email photoURL").select("-__v");
  if (!lesson) {
    const current = await Lesson.findById(req.params.id);
    assert(current, 404, "Lesson not found");
    assert(!version || current.version === version, 409, CHANGED);
    assert(false, 400, `Only ${from} lessons can be changed this way`);
  }
  await audit(req, `lesson.${to}`, lesson._id, note);
  const key = `lesson:${lesson.id}:${lesson.version}:${to}`;
  if (lesson.teacherId) {
    await notify([lesson.teacherId._id], {
      type: "lesson",
      title: to === "published" ? "আপনার পাঠ প্রকাশিত হয়েছে" : "আপনার পাঠে সংশোধন দরকার",
      body: note ? `${lesson.title}: ${note}` : lesson.title,
      link: "/teacher/lessons",
      dedupeKey: key,
    });
  }
  if (to === "published") {
    const students = await User.distinct("_id", { role: "student", classLevel: lesson.classLevel, isActive: { $ne: false } });
    await notify(students, {
      type: "lesson", title: "নতুন পাঠ এসেছে", body: `${lesson.subject}: ${lesson.title}`,
      link: `/lesson/${lesson.id}`, dedupeKey: `new-lesson:${lesson.id}`,
    });
  }
  res.json({ success: true, message, data: lesson });
};
router.patch("/admin/:id/approve", requireRole("admin"), review("pending", "published", "Lesson approved successfully"));
router.patch("/admin/:id/reject", requireRole("admin"), review("pending", "rejected", "Lesson rejected successfully"));
router.patch("/admin/:id/unpublish", requireRole("admin"), review("published", "rejected", "Lesson unpublished"));

export default router;
