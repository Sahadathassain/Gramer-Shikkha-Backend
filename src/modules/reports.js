import { Router } from "express";
import { z } from "zod";
import Report from "../models/Report.js";
import Question from "../models/Question.js";
import Lesson from "../models/Lesson.js";
import TutorProfile from "../models/TutorProfile.js";
import { requireRole } from "../http/auth.js";
import { assert } from "../http/errors.js";
import { checkIds, objectId, requiredText } from "../http/helpers.js";
import { audit } from "../lib/audit.js";

const TARGETS = { question: Question, lesson: Lesson, tutor: TutorProfile };

const router = Router();
checkIds(router, "id");

router.post("/", requireRole(), async (req, res) => {
  const data = z.object({
    targetType: z.enum(Object.keys(TARGETS)), targetId: objectId, reason: requiredText(500),
  }).parse(req.body);
  const target = await TARGETS[data.targetType].findById(data.targetId);
  const me = req.dbUser._id;
  const canSee = target && (data.targetType !== "question" || target.studentId.equals(me) ||
    (req.role === "teacher" && req.dbUser.verificationStatus === "verified" && (!target.teacherId || target.teacherId.equals(me))));
  assert(canSee, 404, "Reported item not found");
  await Report.updateOne(
    { reporterId: me, targetType: data.targetType, targetId: data.targetId },
    { reason: data.reason, status: "open" }, { upsert: true }
  );
  res.status(201).json({ success: true });
});

router.use(requireRole("admin"));
router.get("/", async (req, res) => {
  const reports = await Report.find({ status: "open" }).populate("reporterId", "name role").sort({ createdAt: 1 }).limit(200).lean();
  const data = await Promise.all(reports.map(async (r) => ({
    ...r,
    target: await TARGETS[r.targetType].findById(r.targetId).select("title name question answer isHidden status").lean(),
  })));
  res.json({ success: true, data });
});
router.patch("/:id/resolve", async (req, res) => {
  const { hide } = z.object({ hide: z.boolean().default(false) }).parse(req.body ?? {});
  const report = await Report.findById(req.params.id);
  assert(report, 404, "Report not found");
  if (hide) {
    const change = { question: { isHidden: true }, lesson: { status: "rejected" }, tutor: { status: "suspended" } }[report.targetType];
    await TARGETS[report.targetType].updateOne({ _id: report.targetId }, change);
  }
  await Report.updateMany({ targetType: report.targetType, targetId: report.targetId }, { status: "resolved" });
  await audit(req, hide ? "report.hide" : "report.dismiss", report.targetId, report.targetType);
  res.json({ success: true });
});

export default router;
