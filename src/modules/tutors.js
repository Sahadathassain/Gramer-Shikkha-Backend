import { Router } from "express";
import { z } from "zod";
import TutorProfile from "../models/TutorProfile.js";
import User from "../models/User.js";
import { requireRole } from "../http/auth.js";
import { assert, CHANGED } from "../http/errors.js";
import { checkIds, classLevel, contains, equalsText, httpUrl, pageQuery, paginate, perPerson, requiredText, text } from "../http/helpers.js";
import { audit } from "../lib/audit.js";
import { notify } from "../lib/notify.js";

const PRIVATE = "-adminNote -__v -phone -email -address";
const visible = { verificationStatus: "verified", status: "published" };
const fields = z.object({
  name: requiredText(80),
  photoURL: httpUrl,
  bio: text(1000),
  phone: text(20),
  district: requiredText(60),
  upazila: text(60),
  area: text(100),
  address: text(200),
  subjects: z.array(requiredText(60)).max(20),
  classLevels: z.array(classLevel).max(12),
  medium: z.enum(["Bangla", "English", "Both"]),
  teachingMode: z.array(z.enum(["home", "center", "online"])).min(1),
  experienceYears: z.coerce.number().min(0).max(70),
  qualification: text(200),
  institution: text(200),
  centerName: text(150),
  availableDays: z.array(text(20)).max(7),
  availableTime: text(100),
  monthlyFee: z.coerce.number().min(0),
  feeNote: text(200),
  gender: z.enum(["", "female", "male"]),
  supportType: z.enum(["free", "paid", "both"]),
}).partial();

const assertTeacher = async (userId) => assert(
  await User.exists({ _id: userId, role: "teacher", verificationStatus: "verified", isActive: { $ne: false } }),
  400, "Approve the teacher account first"
);

export default function tutorsRouter({ limits }) {
  const router = Router();
  checkIds(router, "id");

  router.get("/", async (req, res) => {
    const q = z.object({
      ...pageQuery,
      search: text(80).optional(), district: text(60).optional(), upazila: text(60).optional(),
      subject: text(60).optional(), classLevel: classLevel.optional(), medium: text(10).optional(),
      teachingMode: text(10).optional(), featured: z.string().optional(),
      gender: z.enum(["female", "male"]).optional(), supportType: z.enum(["free", "paid"]).optional(),
    }).parse(req.query);
    const filter = { ...visible };
    if (q.search) filter.$or = ["name", "bio", "subjects", "qualification", "centerName"].map((f) => ({ [f]: contains(q.search) }));
    if (q.district) filter.district = equalsText(q.district);
    if (q.upazila) filter.upazila = equalsText(q.upazila);
    if (q.subject) filter.subjects = contains(q.subject);
    if (q.classLevel) filter.classLevels = q.classLevel;
    if (q.medium) filter.medium = { $in: [q.medium, "Both"] };
    if (q.teachingMode) filter.teachingMode = q.teachingMode;
    if (q.featured === "true") filter.isFeatured = true;
    if (q.gender) filter.gender = q.gender;
    if (q.supportType) filter.supportType = { $in: [q.supportType, "both"] };
    res.json({ success: true, ...(await paginate(TutorProfile.find(filter).sort({ isFeatured: -1, createdAt: -1 }).select(PRIVATE), q)) });
  });

  router.get("/me", requireRole("teacher"), async (req, res) => {
    const data = await TutorProfile.findOne({ userId: req.dbUser._id }).select("-__v");
    assert(data, 404, "Tutor profile not found");
    res.json({ success: true, data });
  });
  router.post("/", requireRole("teacher"), async (req, res) => {
    const data = fields.required({ name: true, district: true }).parse(req.body);
    assert(!(await TutorProfile.exists({ userId: req.dbUser._id })), 409, "Tutor profile already exists");
    const tutor = await TutorProfile.create({
      photoURL: req.dbUser.photoURL, phone: req.dbUser.phone, ...data,
      userId: req.dbUser._id, email: req.dbUser.email,
    });
    res.status(201).json({ success: true, message: "Tutor profile created and submitted for verification", data: tutor });
  });
  router.patch("/me", requireRole("teacher"), async (req, res) => {
    const tutor = await TutorProfile.findOne({ userId: req.dbUser._id });
    assert(tutor, 404, "Tutor profile not found. Create your profile first.");
    tutor.set(fields.parse(req.body));
    // Any edit, including one after a rejection, goes back to an administrator.
    tutor.verificationStatus = "pending";
    tutor.verifiedAt = null;
    if (tutor.status !== "suspended") tutor.status = "draft";
    await tutor.save();
    res.json({ success: true, message: "Tutor profile updated successfully and submitted for review", data: tutor });
  });

  const admin = requireRole("admin");
  router.get("/admin/pending", admin, async (req, res) => {
    const data = await TutorProfile.find({ verificationStatus: "pending" }).populate("userId", "name email photoURL phone verificationStatus").sort({ createdAt: 1 }).select("-__v");
    res.json({ success: true, data, total: data.length });
  });
  router.get("/admin/all", admin, async (req, res) => {
    res.json({ success: true, data: await TutorProfile.find().sort({ createdAt: -1 }).select("-__v") });
  });

  const review = (approved) => async (req, res) => {
    const { adminNote, updatedAt } = z.object({ adminNote: text(500).default(""), updatedAt: z.coerce.date().optional() }).parse(req.body ?? {});
    const current = await TutorProfile.findById(req.params.id);
    assert(current, 404, "Tutor not found");
    // The admin must decide on what they saw, not on a later edit.
    assert(!updatedAt || +current.updatedAt === +updatedAt, 409, CHANGED);
    if (approved) await assertTeacher(current.userId);
    const tutor = await TutorProfile.findOneAndUpdate(
      { _id: current._id, verificationStatus: "pending", updatedAt: current.updatedAt },
      approved
        ? { verificationStatus: "verified", status: "published", verifiedAt: new Date(), adminNote: "" }
        : { verificationStatus: "rejected", status: "draft", verifiedAt: null, adminNote },
      { returnDocument: "after" }
    ).select("-__v");
    assert(tutor, 400, `Only pending tutors can be ${approved ? "approved" : "rejected"}`);
    await audit(req, approved ? "tutor.approve" : "tutor.reject", tutor._id, adminNote);
    await notify([tutor.userId], {
      type: "account", title: approved ? "আপনার টিউটর প্রোফাইল প্রকাশিত হয়েছে" : "আপনার টিউটর প্রোফাইলে সংশোধন দরকার",
      body: adminNote, link: "/teacher/profile", dedupeKey: `tutor:${tutor.id}:${+tutor.updatedAt}`,
    });
    res.json({ success: true, message: approved ? "Tutor approved and published successfully" : "Tutor profile rejected", data: tutor });
  };
  router.patch("/admin/:id/approve", admin, review(true));
  router.patch("/admin/:id/reject", admin, review(false));

  const change = (schema, action) => async (req, res) => {
    const changes = schema.parse(req.body);
    const tutor = await TutorProfile.findById(req.params.id).select("-__v");
    assert(tutor, 404, "Tutor not found");
    assert(changes.status !== "published" || tutor.verificationStatus === "verified", 400, "Only verified tutors can be published");
    if (changes.status === "published") await assertTeacher(tutor.userId);
    tutor.set(changes);
    await tutor.save();
    await audit(req, action, tutor._id, JSON.stringify(changes));
    res.json({ success: true, message: "Tutor updated successfully", data: tutor });
  };
  router.patch("/admin/:id/status", admin, change(z.object({ status: z.enum(["draft", "published", "suspended"]) }), "tutor.status"));
  router.patch("/admin/:id/featured", admin, change(z.object({ isFeatured: z.boolean() }), "tutor.featured"));

  router.get("/:id", async (req, res) => {
    const data = await TutorProfile.findOne({ _id: req.params.id, ...visible }).select(PRIVATE);
    assert(data, 404, "Tutor not found");
    res.json({ success: true, data });
  });
  // Contact details need an account, which keeps them out of reach of scrapers.
  router.get("/:id/contact", requireRole(), perPerson(limits.contacts, 60), async (req, res) => {
    const tutor = await TutorProfile.findOne({ _id: req.params.id, ...visible }).select("phone email");
    assert(tutor, 404, "Tutor not found");
    res.json({ success: true, data: { phone: tutor.phone, email: tutor.email } });
  });

  return router;
}
