import AuditLog from "../models/AuditLog.js";

export const audit = (req, action, target, detail = "") =>
  AuditLog.create({ actorId: req.dbUser._id, action, target: String(target), detail });
