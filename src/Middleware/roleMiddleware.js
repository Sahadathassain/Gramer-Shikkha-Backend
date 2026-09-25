import User from "../models/User.js";
import { adminDb } from "../config/firebaseAdmin.js";

/*
|--------------------------------------------------------------------------
| Require Role
|--------------------------------------------------------------------------
|
| Admin:
|   Firebase Firestore
|   users/{firebaseUid}
|   role === "admin"
|
| Student / Parent / Teacher:
|   MongoDB User profile
|
|--------------------------------------------------------------------------
*/

export const requireRole = (...allowedRoles) => {
  return async (req, res, next) => {
    try {
      /* ==========================================================
         CHECK AUTHENTICATION
      ========================================================== */

      if (!req.user?.uid) {
        return res.status(401).json({
          success: false,
          message: "Authentication required",
        });
      }

      /* ==========================================================
         ADMIN
         CHECK FIRESTORE
      ========================================================== */

      if (allowedRoles.includes("admin")) {
        const adminDoc = await adminDb
          .collection("users")
          .doc(req.user.uid)
          .get();

        if (
          adminDoc.exists &&
          adminDoc.data()?.role === "admin"
        ) {
          req.dbUser = null;
          req.isAdmin = true;

          return next();
        }
      }

      /* ==========================================================
         NORMAL USERS
         CHECK MONGODB
      ========================================================== */

      const user = await User.findOne({
        firebaseUid: req.user.uid,
      });

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "User profile not found",
        });
      }

      /* ==========================================================
         CHECK ROLE
      ========================================================== */

      if (!allowedRoles.includes(user.role)) {
        return res.status(403).json({
          success: false,
          message:
            "You do not have permission for this action",
        });
      }

      /* ==========================================================
         SAVE MONGODB USER
      ========================================================== */

      req.dbUser = user;

      next();
    } catch (error) {
      console.error(
        "Role middleware error:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "Failed to verify user role",
      });
    }
  };
};

/*
|--------------------------------------------------------------------------
| Require Verified Teacher
|--------------------------------------------------------------------------
*/

export const requireVerifiedTeacher = async (
  req,
  res,
  next
) => {
  try {
    if (!req.user?.uid) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const user = await User.findOne({
      firebaseUid: req.user.uid,
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User profile not found",
      });
    }

    if (user.role !== "teacher") {
      return res.status(403).json({
        success: false,
        message: "Teacher access required",
      });
    }

    if (
      user.verificationStatus !== "verified"
    ) {
      return res.status(403).json({
        success: false,
        message:
          "Your teacher account is waiting for admin approval.",
      });
    }

    req.dbUser = user;

    next();
  } catch (error) {
    console.error(
      "Teacher verification error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to verify teacher account",
    });
  }
};