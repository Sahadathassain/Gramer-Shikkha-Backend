import { createHash, randomInt } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import LinkCode from "../models/LinkCode.js";
import ParentLink from "../models/ParentLink.js";
import { requireRole } from "../http/auth.js";
import { assert } from "../http/errors.js";
import { checkIds, requiredText } from "../http/helpers.js";
import { notify } from "../lib/notify.js";
import { summarise } from "./progress.js";

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // no look-alike characters
const hash = (code) => createHash("sha256").update(code).digest("hex");
const newCode = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

export default function parentsRouter({ limits }) {
  const router = Router();
  checkIds(router, "id", "studentId");

  // The student creates a one-time code and gives it to a parent in person.
  router.post("/code", requireRole("student"), async (req, res) => {
    const code = newCode();
    const expiresAt = new Date(Date.now() + 24 * 3600 * 1000);
    await LinkCode.findOneAndUpdate(
      { studentId: req.dbUser._id }, { codeHash: hash(code), expiresAt }, { upsert: true }
    );
    res.status(201).json({ success: true, data: { code, expiresAt } });
  });

  router.get("/linked", requireRole("student"), async (req, res) => {
    const links = await ParentLink.find({ studentId: req.dbUser._id }).populate("parentId", "name");
    res.json({ success: true, data: links.filter((l) => l.parentId).map((l) => ({ _id: l._id, name: l.parentId.name })) });
  });

  const attempts = rateLimit({
    windowMs: 15 * 60 * 1000, limit: limits.linkAttempts, keyGenerator: (req) => req.dbUser.id,
    standardHeaders: true, legacyHeaders: false,
    message: { success: false, message: "Too many attempts. Please wait 15 minutes." },
  });
  router.post("/link", requireRole("parent"), attempts, async (req, res) => {
    const { code } = z.object({ code: requiredText(20) }).parse(req.body);
    const normalised = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const match = await LinkCode.findOneAndDelete({ codeHash: hash(normalised), expiresAt: { $gt: new Date() } })
      .populate("studentId", "name");
    assert(match?.studentId, 400, "This code is wrong or has expired");
    const key = { parentId: req.dbUser._id, studentId: match.studentId._id };
    const link = await ParentLink.findOneAndUpdate(key, key, { upsert: true, returnDocument: "after" });
    await notify([match.studentId._id], {
      type: "account", title: "একজন অভিভাবক যুক্ত হয়েছেন", body: `${req.dbUser.name} এখন আপনার পড়ার অগ্রগতি দেখতে পারবেন।`,
      link: "/me", dedupeKey: `link:${link.id}`,
    });
    res.status(201).json({ success: true, data: { studentId: match.studentId._id, name: match.studentId.name } });
  });

  router.get("/children", requireRole("parent"), async (req, res) => {
    const links = await ParentLink.find({ parentId: req.dbUser._id }).populate("studentId", "name classLevel");
    const data = await Promise.all(
      links.filter((l) => l.studentId).map(async (l) => ({
        linkId: l._id,
        student: l.studentId,
        summary: await summarise(l.studentId._id),
      }))
    );
    res.json({ success: true, data });
  });

  // Either side can end the connection.
  router.delete("/links/:id", requireRole("parent", "student"), async (req, res) => {
    const me = req.dbUser._id;
    const link = await ParentLink.findOneAndDelete({ _id: req.params.id, $or: [{ parentId: me }, { studentId: me }] });
    assert(link, 404, "Link not found");
    res.json({ success: true });
  });

  return router;
}
