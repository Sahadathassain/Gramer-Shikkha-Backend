import express, { Router } from "express";
import { z } from "zod";
import File from "../models/File.js";
import Lesson from "../models/Lesson.js";
import Question from "../models/Question.js";
import UploadPart from "../models/UploadPart.js";
import { requireRole } from "../http/auth.js";
import { assert } from "../http/errors.js";
import { checkIds, perPerson } from "../http/helpers.js";
import { detectType, LIMITS, MAX_UPLOAD, PART } from "../lib/fileTypes.js";
import { openFile, saveFile } from "../lib/storage.js";

/**
 * Loads files the user uploaded for this purpose. Files already attached to a
 * different record are refused, so one record's file cannot be borrowed by another.
 */
export async function ownedFiles(ids, { user, isAdmin = false, purpose, parentId = null }) {
  const unique = [...new Set(ids.map(String))];
  const files = await File.find({ _id: { $in: unique }, purpose });
  assert(files.length === unique.length, 400, "Attached file not found");
  for (const file of files) {
    assert(isAdmin || file.ownerId.equals(user._id), 403, "You can only attach your own files");
    assert(!file.parentId || file.parentId.equals(parentId), 400, "This file is already in use");
  }
  return unique.map((id) => files.find((f) => f.id === id));
}
export const attachFiles = (files, parentId) =>
  File.updateMany({ _id: { $in: files.map((f) => f._id) } }, { parentId });

const mayUpload = [
  requireRole("student", "teacher", "admin"),
  (req, res, next) => {
    const { purpose } = z.object({ purpose: z.enum(["lesson", "question"]) }).parse(req.query);
    const verified = req.role === "admin" || req.dbUser.verificationStatus === "verified";
    assert(verified && (purpose === "question" || req.role !== "student"), 403, "You cannot upload this file");
    req.purpose = purpose;
    next();
  },
];
const maxParts = (purpose) => Math.ceil(MAX_UPLOAD[purpose] / PART);

/** Puts the parts of a finished upload back together. */
async function joinParts(req) {
  const { upload, parts } = z.object({ upload: z.uuid(), parts: z.coerce.number().int().min(1).max(maxParts(req.purpose)) }).parse(req.query);
  const mine = { ownerId: req.dbUser._id, uploadId: upload };
  const found = await UploadPart.find(mine).sort({ index: 1 });
  assert(found.length === parts && found.every((p, i) => p.index === i), 400, "Part of the file is missing. Please upload it again.");
  req.body = Buffer.concat(found.map((p) => p.data));
  await UploadPart.deleteMany(mine);
}

async function canRead(file, req) {
  if (req.role === "admin") return true;
  if (req.dbUser && file.ownerId.equals(req.dbUser._id)) return true;
  if (!file.parentId) return false;
  if (file.purpose === "lesson") {
    return Boolean(await Lesson.exists({ _id: file.parentId, status: "published", "files.fileId": file._id }));
  }
  if (!req.dbUser) return false;
  const question = await Question.findById(file.parentId);
  if (!question || question.isHidden) return false;
  if (question.studentId.equals(req.dbUser._id)) return true;
  return (
    req.role === "teacher" &&
    req.dbUser.verificationStatus === "verified" &&
    (!question.teacherId || question.teacherId.equals(req.dbUser._id))
  );
}

export default function filesRouter({ limits }) {
  const router = Router();
  checkIds(router, "id");

  const rawBody = {
    lesson: express.raw({ type: () => true, limit: MAX_UPLOAD.lesson }),
    question: express.raw({ type: () => true, limit: MAX_UPLOAD.question }),
  };

  // Large files: send the parts here, then POST /api/files?purpose=…&upload=<uuid>&parts=<count>
  router.put(
    "/parts/:upload/:index",
    mayUpload,
    perPerson(limits.uploads * maxParts("lesson"), 60, "Too many uploads. Please wait an hour."),
    express.raw({ type: () => true, limit: PART }),
    async (req, res) => {
      const { upload, index } = z.object({
        upload: z.uuid(), index: z.coerce.number().int().min(0).max(maxParts(req.purpose) - 1),
      }).parse(req.params);
      assert(Buffer.isBuffer(req.body) && req.body.length, 400, "The file is empty");
      const key = { ownerId: req.dbUser._id, uploadId: upload, index };
      const others = await UploadPart.countDocuments({ ownerId: req.dbUser._id, uploadId: { $ne: upload } });
      assert(others < maxParts("lesson"), 429, "Too many unfinished uploads. Please wait an hour.");
      await UploadPart.updateOne(key, { data: req.body, createdAt: new Date() }, { upsert: true });
      res.json({ success: true });
    }
  );

  // The request body is the file itself: POST /api/files?purpose=lesson&name=notes.pdf
  router.post(
    "/",
    mayUpload,
    perPerson(limits.uploads, 60, "Too many uploads. Please wait an hour."),
    (req, res, next) => rawBody[req.purpose](req, res, next),
    async (req, res) => {
      if (req.query.upload) await joinParts(req);
      assert(Buffer.isBuffer(req.body) && req.body.length, 400, "The file is empty");
      let type = detectType(req.body);
      // Browser voice recordings use the same containers as video.
      if (req.purpose === "question" && type?.kind === "video") {
        type = { kind: "audio", mime: type.mime.replace("video", "audio") };
      }
      const limit = type && LIMITS[req.purpose][type.kind];
      assert(limit, 415, "This file type is not supported");
      assert(req.body.length <= limit, 413, `The file is too large (maximum ${limit / 1024 / 1024} MB)`);

      const file = await File.create({
        ownerId: req.dbUser._id,
        purpose: req.purpose,
        ...type,
        ...(await saveFile(req.body)),
        originalName: String(req.query.name || "").slice(0, 120),
      });
      res.status(201).json({
        success: true,
        data: { _id: file._id, kind: file.kind, mime: file.mime, bytes: file.bytes, originalName: file.originalName },
      });
    }
  );

  router.get("/:id", async (req, res) => {
    const file = await File.findById(req.params.id);
    // The same answer for missing and forbidden, so ids cannot be probed.
    assert(file && (await canRead(file, req)), 404, "File not found");

    res.set({
      "Content-Type": file.mime,
      "Accept-Ranges": "bytes",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
      ETag: `"${file.sha256}"`,
    });
    let start = 0;
    let end = file.bytes - 1;
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
    if (range && (range[1] || range[2])) {
      if (range[1]) {
        start = Number(range[1]);
        if (range[2]) end = Math.min(Number(range[2]), end);
      } else start = Math.max(file.bytes - Number(range[2]), 0);
      if (start > end) return res.status(416).set("Content-Range", `bytes */${file.bytes}`).end();
      res.status(206).set("Content-Range", `bytes ${start}-${end}/${file.bytes}`);
    }
    res.set("Content-Length", String(end - start + 1));
    if (req.method === "HEAD") return res.end();
    openFile(file.storageKey, { start, end: end + 1 })
      .on("error", (error) => {
        console.error("File stream failed:", error.message);
        res.destroy();
      })
      .pipe(res);
  });

  return router;
}
