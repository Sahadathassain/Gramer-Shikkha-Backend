import { Router } from "express";
import { z } from "zod";
import User from "../models/User.js";
import { requireIdentity, requireRole } from "../http/auth.js";
import { assert } from "../http/errors.js";
import { classLevel, httpUrl, requiredText, text } from "../http/helpers.js";

const profileFields = {
  name: requiredText(80),
  photoURL: httpUrl,
  phone: text(20),
  district: text(60),
  upazila: text(60),
  classLevel: classLevel.nullable(),
};
const createSchema = z.object({
  ...z.object(profileFields).partial().shape,
  role: z.enum(["student", "parent", "teacher"]),
});
const updateSchema = z
  .object({
    ...profileFields,
    subjects: z.array(requiredText(60)).max(20),
    classes: z.array(text(10)).max(12),
    experience: text(200),
    availability: z.enum(["available", "unavailable"]),
  })
  .partial();
const TEACHER_FIELDS = ["subjects", "classes", "experience", "availability"];

const publicUser = (user) => {
  const { __v, ...rest } = user.toObject();
  return rest;
};

const router = Router();

router.get("/me", requireRole(), (req, res) => {
  res.json({ success: true, data: { ...publicUser(req.dbUser), role: req.role } });
});

// Idempotent: returns the existing profile when there is one.
router.post("/", requireIdentity, async (req, res) => {
  const { role, ...fields } = createSchema.parse(req.body ?? {});
  const { uid, email, emailVerified, name, picture } = req.identity;
  if (req.dbUser) {
    assert(req.role === role, 409, "Your account already has a different role");
    return res.json({ success: true, message: "User profile already exists", data: publicUser(req.dbUser) });
  }
  const user = await User.findOneAndUpdate(
    { firebaseUid: uid },
    {
      $setOnInsert: {
        photoURL: picture,
        ...fields,
        name: fields.name || name || "ব্যবহারকারী",
        email, // from the verified token, never from the request
        emailVerified,
        role,
        verificationStatus: role === "teacher" ? "pending" : "verified",
      },
    },
    { upsert: true, returnDocument: "after", runValidators: true }
  );
  res.status(201).json({ success: true, message: "User profile created successfully", data: publicUser(user) });
});

router.patch("/me", requireRole(), async (req, res) => {
  const changes = updateSchema.parse(req.body ?? {});
  if (req.role !== "teacher") for (const field of TEACHER_FIELDS) delete changes[field];
  req.dbUser.set(changes);
  await req.dbUser.save();
  res.json({ success: true, message: "Profile updated successfully", data: publicUser(req.dbUser) });
});

router.get("/:firebaseUid", requireRole(), async (req, res) => {
  const { firebaseUid } = req.params;
  assert(req.identity.uid === firebaseUid || req.role === "admin", 403, "Access denied");
  const user = await User.findOne({ firebaseUid });
  assert(user, 404, "User not found");
  res.json({ success: true, data: publicUser(user) });
});

export default router;
