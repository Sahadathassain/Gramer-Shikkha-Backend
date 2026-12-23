import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { assert } from "./errors.js";

export const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const contains = (text) => ({ $regex: escapeRegex(text), $options: "i" });
export const equalsText = (text) => ({ $regex: `^${escapeRegex(text)}$`, $options: "i" });

export const objectId = z
  .string()
  .refine((v) => mongoose.isObjectIdOrHexString(v), "Invalid id");
export const text = (max) => z.string().trim().max(max);
export const requiredText = (max) => z.string().trim().min(1, "Required").max(max);
export const httpUrl = z
  .string()
  .trim()
  .max(1000)
  .refine((v) => v === "" || /^https?:\/\//i.test(v), "Must start with http:// or https://");
export const classLevel = z.coerce.number().int().min(1).max(12);

export const pageQuery = {
  page: z.coerce.number().int().min(1).catch(1),
  limit: z.coerce.number().int().min(1).max(100).catch(20),
};

/** Limits one signed-in person, wherever they connect from. */
export const perPerson = (limit, minutes, message = "Too many requests. Please wait a moment.") => rateLimit({
  windowMs: minutes * 60 * 1000, limit, keyGenerator: (req) => req.dbUser.id,
  standardHeaders: true, legacyHeaders: false, message: { success: false, message },
});

/** Rejects malformed :id parameters before any handler runs. */
export const checkIds = (router, ...names) => {
  for (const name of names) {
    router.param(name, (req, res, next, value) => {
      assert(mongoose.isObjectIdOrHexString(value), 400, "Invalid id");
      next();
    });
  }
};

export async function paginate(query, { page, limit }) {
  const [data, total] = await Promise.all([
    query.clone().skip((page - 1) * limit).limit(limit),
    query.model.countDocuments(query.getFilter()),
  ]);
  return {
    data,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}
