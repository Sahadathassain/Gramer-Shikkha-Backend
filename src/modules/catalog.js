import { Router } from "express";
import { z } from "zod";
import Subject from "../models/Subject.js";
import Chapter from "../models/Chapter.js";
import Lesson from "../models/Lesson.js";
import { requireRole } from "../http/auth.js";
import { assert } from "../http/errors.js";
import { checkIds, classLevel, requiredText } from "../http/helpers.js";
import { DEFAULT_SUBJECTS } from "../lib/subjects.js";

export async function listSubjects() {
  const saved = await Subject.find().sort({ order: 1 }).select("-__v").lean();
  return saved.length ? saved : DEFAULT_SUBJECTS;
}

const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/, "Use a-z, 0-9 and hyphens");
const subjectSchema = z.object({
  slug,
  name: requiredText(60),
  color: z.enum(["green", "red", "blue", "teal", "ochre", "plum", "slate"]).default("green"),
  classLevels: z.array(classLevel).min(1),
  order: z.coerce.number().int().min(0).default(100),
});
const chapterSchema = z.object({
  subjectSlug: slug,
  classLevel,
  title: requiredText(150),
  order: z.coerce.number().int().min(1).max(100),
});

const router = Router();
checkIds(router, "id");

router.get("/", async (req, res) => {
  const query = z.object({ classLevel: classLevel.optional() }).parse(req.query);
  const match = { status: "published", ...query };
  const [subjects, chapters, counts] = await Promise.all([
    listSubjects(),
    Chapter.find(query).sort({ order: 1 }).select("-__v").lean(),
    Lesson.aggregate([
      { $match: match },
      { $group: { _id: { classLevel: "$classLevel", subject: "$subject" }, count: { $sum: 1 } } },
    ]),
  ]);
  res.json({
    success: true,
    data: {
      subjects: subjects.filter((s) => !query.classLevel || s.classLevels.includes(query.classLevel)),
      chapters,
      counts: counts.map(({ _id, count }) => ({ ..._id, count })),
    },
  });
});

router.use(requireRole("admin"));

const materialiseDefaults = async () => {
  if (!(await Subject.estimatedDocumentCount())) await Subject.insertMany(DEFAULT_SUBJECTS);
};
router.post("/subjects", async (req, res) => {
  const data = subjectSchema.parse(req.body);
  await materialiseDefaults();
  res.status(201).json({ success: true, data: await Subject.create(data) });
});
router.patch("/subjects/:slug", async (req, res) => {
  const changes = subjectSchema.omit({ slug: true }).partial().parse(req.body);
  // Partial() keeps defaults, so only apply what was actually sent.
  for (const key of Object.keys(changes)) if (!(key in req.body)) delete changes[key];
  await materialiseDefaults();
  const subject = await Subject.findOneAndUpdate({ slug: req.params.slug }, changes, { returnDocument: "after" });
  assert(subject, 404, "Subject not found");
  res.json({ success: true, data: subject });
});
router.post("/chapters", async (req, res) => {
  const data = chapterSchema.parse(req.body);
  assert((await listSubjects()).some((s) => s.slug === data.subjectSlug), 400, "Unknown subject");
  res.status(201).json({ success: true, data: await Chapter.create(data) });
});
router.patch("/chapters/:id", async (req, res) => {
  const changes = chapterSchema.pick({ title: true, order: true }).partial().parse(req.body);
  const chapter = await Chapter.findByIdAndUpdate(req.params.id, changes, { returnDocument: "after" });
  assert(chapter, 404, "Chapter not found");
  if (changes.title) await Lesson.updateMany({ chapterId: chapter._id }, { chapter: chapter.title });
  res.json({ success: true, data: chapter });
});
router.delete("/chapters/:id", async (req, res) => {
  const inUse = await Lesson.exists({ chapterId: req.params.id });
  assert(!inUse, 409, "This chapter still has lessons");
  const chapter = await Chapter.findByIdAndDelete(req.params.id);
  assert(chapter, 404, "Chapter not found");
  res.json({ success: true });
});

export default router;
