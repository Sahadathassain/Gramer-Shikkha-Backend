import User from "../models/User.js";
import { assert } from "./errors.js";

const SELF_ROLES = ["student", "parent", "teacher"];

async function findOrImportUser(identity, readLegacyProfile) {
  const user = await User.findOne({ firebaseUid: identity.uid });
  if (user) return user;

  let role = null;
  let legacy = null;
  if (identity.admin) role = "admin";
  else if (readLegacyProfile) {
    // Guessing here would let an old teacher be saved as a student for good, so ask to retry.
    legacy = await readLegacyProfile(identity.uid).catch((error) => {
      console.error("Legacy profile lookup failed:", error.message);
      assert(false, 503, "Your account could not be loaded. Please try again.");
    });
    if (SELF_ROLES.includes(legacy?.role)) role = legacy.role;
  }
  if (!role) return null;

  // Upsert so that parallel first requests cannot collide.
  return User.findOneAndUpdate(
    { firebaseUid: identity.uid },
    {
      $setOnInsert: {
        name: identity.name || String(legacy?.name || "").slice(0, 80) || "ব্যবহারকারী",
        email: identity.email,
        emailVerified: identity.emailVerified,
        photoURL: identity.picture,
        role,
        verificationStatus: role === "teacher" ? "pending" : "verified",
      },
    },
    { upsert: true, returnDocument: "after", runValidators: true }
  );
}

/** Attaches req.identity and req.dbUser when a valid token is present. */
export const authenticate = ({ verifyToken, readLegacyProfile }) => async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header) return next();
  assert(header.startsWith("Bearer ") && header.length > 7, 401, "Invalid authorization format");

  try {
    req.identity = await verifyToken(header.slice(7));
  } catch {
    assert(false, 401, "Your session has expired. Please log in again.");
  }
  const user = await findOrImportUser(req.identity, readLegacyProfile);
  if (user) {
    assert(user.isActive !== false, 403, "This account has been suspended");
    const { email, emailVerified } = req.identity;
    if (email && (user.email !== email.toLowerCase() || user.emailVerified !== emailVerified)) {
      user.set({ email, emailVerified });
      await User.updateOne({ _id: user._id }, { email, emailVerified });
    }
    req.dbUser = user;
    // The Firebase claim is the only source of admin rights. A stored "admin" role without
    // the claim (removed since, or edited in the database) gets the least access.
    if (req.identity.admin) req.role = "admin";
    else req.role = user.role === "admin" ? "student" : user.role;
  }
  next();
};

/** Signed in, but may not have chosen a role yet. */
export const requireIdentity = (req, res, next) => {
  assert(req.identity, 401, "Authentication required");
  next();
};

/** Signed in with a profile, optionally limited to some roles. */
export const requireRole = (...roles) => (req, res, next) => {
  assert(req.identity, 401, "Authentication required");
  assert(req.dbUser, 404, "User profile not found");
  assert(!roles.length || roles.includes(req.role), 403, "You do not have permission for this action");
  next();
};

/** Verified teacher, or an admin acting as an editor when allowAdmin is set. */
export const requireVerifiedTeacher = ({ allowAdmin = false } = {}) => (req, res, next) => {
  assert(req.identity, 401, "Authentication required");
  assert(req.dbUser, 404, "User profile not found");
  if (allowAdmin && req.role === "admin") return next();
  assert(req.role === "teacher", 403, "Teacher access required");
  assert(
    req.dbUser.verificationStatus === "verified",
    403,
    "Your teacher account is waiting for admin approval."
  );
  next();
};
