import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import Notification from "../models/Notification.js";
import ScholarshipReminder from "../models/ScholarshipReminder.js";
import User from "../models/User.js";
import { requireRole } from "../http/auth.js";
import { classLevel, objectId, requiredText, text } from "../http/helpers.js";
import { audit } from "../lib/audit.js";
import { notify } from "../lib/notify.js";

const REMIND_DAYS = 3;

// Reminders are created when the user opens the app, so no scheduler is needed.
async function deliverDueReminders(userId) {
  const now = Date.now();
  const reminders = await ScholarshipReminder.find({ userId }).populate("scholarshipId", "title deadline status");
  for (const { scholarshipId: s } of reminders) {
    if (!s || s.status !== "published" || !s.deadline) continue;
    const left = +s.deadline - now;
    if (left > 0 && left <= REMIND_DAYS * 86400000) {
      await notify([userId], {
        type: "scholarship", title: "বৃত্তির আবেদনের সময় শেষ হয়ে আসছে", body: s.title,
        link: "/scholarships", dedupeKey: `reminder:${s.id}:${+s.deadline}`,
      });
    }
  }
}

const router = Router();
router.use(requireRole());

router.get("/", async (req, res) => {
  const userId = req.dbUser._id;
  await deliverDueReminders(userId);
  const [data, unread] = await Promise.all([
    Notification.find({ userId }).sort({ createdAt: -1 }).limit(50).select("-__v -dedupeKey -userId"),
    Notification.countDocuments({ userId, readAt: null }),
  ]);
  res.json({ success: true, data, unread });
});
router.post("/read", async (req, res) => {
  const { ids } = z.object({ ids: z.array(objectId).max(100).optional() }).parse(req.body ?? {});
  await Notification.updateMany(
    { userId: req.dbUser._id, readAt: null, ...(ids && { _id: { $in: ids } }) }, { readAt: new Date() }
  );
  res.json({ success: true });
});
router.post("/announce", requireRole("admin"), async (req, res) => {
  const data = z.object({
    title: requiredText(120), body: text(500).default(""),
    role: z.enum(["student", "parent", "teacher"]).optional(), classLevel: classLevel.optional(),
  }).parse(req.body);
  const filter = { isActive: { $ne: false } };
  if (data.role) filter.role = data.role;
  if (data.classLevel) Object.assign(filter, { role: "student", classLevel: data.classLevel });
  const users = await User.distinct("_id", filter);
  await notify(users, { type: "announcement", title: data.title, body: data.body, dedupeKey: `announce:${randomUUID()}` });
  await audit(req, "announce", "users", `${users.length}: ${data.title}`);
  res.status(201).json({ success: true, data: { recipients: users.length } });
});

export default router;
