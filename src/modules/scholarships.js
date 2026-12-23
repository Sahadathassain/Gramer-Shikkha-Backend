import { Router } from "express";
import { z } from "zod";
import Scholarship from "../models/Scholarship.js";
import ScholarshipReminder from "../models/ScholarshipReminder.js";
import { requireRole } from "../http/auth.js";
import { assert } from "../http/errors.js";
import { checkIds, classLevel, contains, equalsText, httpUrl, pageQuery, requiredText, text } from "../http/helpers.js";
import { audit } from "../lib/audit.js";

const CATEGORIES = ["merit", "need-based", "girl-student", "education-support", "general"];
const fields = z.object({
  title: requiredText(200),
  description: requiredText(5000),
  provider: requiredText(150),
  category: z.enum(CATEGORIES),
  amount: z.coerce.number().min(0),
  amountType: z.enum(["one-time", "monthly", "yearly", "full-support"]),
  eligibleClasses: z.array(classLevel),
  eligibleDistricts: z.array(requiredText(60)),
  eligibility: z.array(requiredText(300)),
  deadline: z.coerce.date().nullable(),
  applicationUrl: httpUrl,
  applicationMethod: text(1000),
  sourceUrl: httpUrl,
  contactInfo: text(300),
  imageUrl: httpUrl,
  status: z.enum(["draft", "published", "closed"]),
  verificationStatus: z.enum(["unverified", "verified"]),
  isFeatured: z.boolean(),
}).partial();
const createFields = fields.required({ title: true, description: true, provider: true });

const checkVerified = (doc) =>
  assert(doc.verificationStatus !== "verified" || doc.sourceUrl, 400, "Add the official source link before marking as verified");

const router = Router();
checkIds(router, "id");

router.get("/", async (req, res) => {
  const q = z.object({
    ...pageQuery,
    search: text(80).optional(),
    category: z.enum(CATEGORIES).optional(),
    classLevel: classLevel.optional(),
    district: text(60).optional(),
    featured: z.string().optional(),
    includeExpired: z.string().optional(),
  }).parse(req.query);
  const match = { status: "published", $and: [] };
  if (q.includeExpired !== "true") match.$and.push({ $or: [{ deadline: null }, { deadline: { $gte: new Date() } }] });
  if (q.search) match.$and.push({ $or: ["title", "description", "provider"].map((f) => ({ [f]: contains(q.search) })) });
  // An empty list means "open to everyone".
  if (q.classLevel) match.$and.push({ $or: [{ eligibleClasses: q.classLevel }, { eligibleClasses: { $size: 0 } }] });
  if (q.district) match.$and.push({ $or: [{ eligibleDistricts: equalsText(q.district) }, { eligibleDistricts: { $size: 0 } }] });
  if (q.category) match.category = q.category;
  if (q.featured === "true") match.isFeatured = true;
  if (!match.$and.length) delete match.$and;

  const [data, total] = await Promise.all([
    Scholarship.aggregate([
      { $match: match },
      { $addFields: { openEnded: { $eq: [{ $ifNull: ["$deadline", null] }, null] } } },
      { $sort: { isFeatured: -1, openEnded: 1, deadline: 1, createdAt: -1 } },
      { $skip: (q.page - 1) * q.limit }, { $limit: q.limit },
      { $project: { __v: 0, createdBy: 0, openEnded: 0 } },
    ]),
    Scholarship.countDocuments(match),
  ]);
  res.json({ success: true, data, pagination: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) } });
});

router.get("/reminders", requireRole(), async (req, res) => {
  res.json({ success: true, data: await ScholarshipReminder.distinct("scholarshipId", { userId: req.dbUser._id }) });
});
router.get("/admin/all", requireRole("admin"), async (req, res) => {
  res.json({ success: true, data: await Scholarship.find().sort({ createdAt: -1 }).select("-__v") });
});
router.get("/:id", async (req, res) => {
  const data = await Scholarship.findOne({ _id: req.params.id, status: "published" }).select("-__v -createdBy");
  assert(data, 404, "Scholarship not found");
  res.json({ success: true, data });
});
router.put("/:id/reminder", requireRole(), async (req, res) => {
  const scholarship = await Scholarship.findOne({ _id: req.params.id, status: "published" });
  assert(scholarship, 404, "Scholarship not found");
  assert(scholarship.deadline > new Date(), 400, "This scholarship has no upcoming deadline");
  const key = { userId: req.dbUser._id, scholarshipId: scholarship._id };
  await ScholarshipReminder.updateOne(key, key, { upsert: true });
  res.json({ success: true });
});
router.delete("/:id/reminder", requireRole(), async (req, res) => {
  await ScholarshipReminder.deleteOne({ userId: req.dbUser._id, scholarshipId: req.params.id });
  res.json({ success: true });
});

router.use(requireRole("admin"));
router.post("/", async (req, res) => {
  const data = createFields.parse(req.body);
  checkVerified(data);
  if (data.verificationStatus === "verified") data.verifiedAt = new Date();
  const scholarship = await Scholarship.create({ ...data, createdBy: req.dbUser._id });
  await audit(req, "scholarship.create", scholarship._id);
  res.status(201).json({ success: true, message: "Scholarship created successfully", data: scholarship });
});
router.patch("/:id", async (req, res) => {
  const scholarship = await Scholarship.findById(req.params.id);
  assert(scholarship, 404, "Scholarship not found");
  const wasVerified = scholarship.verificationStatus === "verified";
  scholarship.set(fields.parse(req.body));
  checkVerified(scholarship);
  if (scholarship.verificationStatus !== "verified") scholarship.verifiedAt = null;
  else if (!wasVerified) scholarship.verifiedAt = new Date();
  await scholarship.save();
  await audit(req, "scholarship.update", scholarship._id);
  res.json({ success: true, message: "Scholarship updated successfully", data: scholarship });
});
router.delete("/:id", async (req, res) => {
  const scholarship = await Scholarship.findByIdAndDelete(req.params.id);
  assert(scholarship, 404, "Scholarship not found");
  await ScholarshipReminder.deleteMany({ scholarshipId: scholarship._id });
  await audit(req, "scholarship.delete", scholarship._id, scholarship.title);
  res.json({ success: true, message: "Scholarship deleted successfully" });
});

export default router;
