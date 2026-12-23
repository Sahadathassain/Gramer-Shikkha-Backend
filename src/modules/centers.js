import { Router } from "express";
import { z } from "zod";
import LearningCenter from "../models/LearningCenter.js";
import { requireRole } from "../http/auth.js";
import { assert } from "../http/errors.js";
import { checkIds, contains, equalsText, pageQuery, paginate, requiredText, text } from "../http/helpers.js";
import { audit } from "../lib/audit.js";

const TYPES = ["library", "school", "digital-center", "ngo-center", "computer-lab", "study-space"];
const fields = z.object({
  name: requiredText(150),
  type: z.enum(TYPES),
  district: requiredText(60),
  upazila: text(60),
  union: text(60),
  address: text(200),
  facilities: z.array(requiredText(60)).max(20),
  openingHours: text(150),
  contact: text(150),
  verificationStatus: z.enum(["unverified", "verified"]),
  status: z.enum(["draft", "published"]),
}).partial();

const router = Router();
checkIds(router, "id");

router.get("/", async (req, res) => {
  const q = z.object({
    ...pageQuery, search: text(80).optional(), district: text(60).optional(),
    upazila: text(60).optional(), type: z.enum(TYPES).optional(),
  }).parse(req.query);
  const filter = { status: "published" };
  if (q.search) filter.$or = ["name", "upazila", "union", "address"].map((f) => ({ [f]: contains(q.search) }));
  if (q.district) filter.district = equalsText(q.district);
  if (q.upazila) filter.upazila = equalsText(q.upazila);
  if (q.type) filter.type = q.type;
  res.json({ success: true, ...(await paginate(LearningCenter.find(filter).sort({ verificationStatus: -1, name: 1 }).select("-__v"), q)) });
});

router.use(requireRole("admin"));
router.get("/admin/all", async (req, res) => {
  res.json({ success: true, data: await LearningCenter.find().sort({ createdAt: -1 }).select("-__v") });
});
router.post("/", async (req, res) => {
  const data = await LearningCenter.create(fields.required({ name: true, type: true, district: true }).parse(req.body));
  await audit(req, "center.create", data._id);
  res.status(201).json({ success: true, data });
});
router.patch("/:id", async (req, res) => {
  const data = await LearningCenter.findByIdAndUpdate(req.params.id, fields.parse(req.body), { returnDocument: "after" });
  assert(data, 404, "Learning center not found");
  await audit(req, "center.update", data._id);
  res.json({ success: true, data });
});
router.delete("/:id", async (req, res) => {
  const data = await LearningCenter.findByIdAndDelete(req.params.id);
  assert(data, 404, "Learning center not found");
  await audit(req, "center.delete", data._id, data.name);
  res.json({ success: true });
});

export default router;
