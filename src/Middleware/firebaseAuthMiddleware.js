import { adminAuth } from "../config/firebaseAdmin.js";

const firebaseAuthMiddleware = async (req, res, next) => {
  try {
    /* ==========================================================
       GET AUTHORIZATION HEADER
    ========================================================== */

    const authHeader = req.headers.authorization;

    if (!authHeader) {
      return res.status(401).json({
        success: false,
        message: "Authorization header is missing",
      });
    }

    /* ==========================================================
       CHECK BEARER FORMAT
    ========================================================== */

    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Invalid authorization format",
      });
    }

    /* ==========================================================
       EXTRACT FIREBASE ID TOKEN
    ========================================================== */

    const idToken = authHeader.substring(7);

    if (!idToken) {
      return res.status(401).json({
        success: false,
        message: "Firebase ID token is missing",
      });
    }

    /* ==========================================================
       VERIFY FIREBASE ID TOKEN
    ========================================================== */

    const decodedToken = await adminAuth.verifyIdToken(idToken);

    /* ==========================================================
       SAVE VERIFIED FIREBASE USER
    ========================================================== */

    req.user = {
      uid: decodedToken.uid,

      email: decodedToken.email || "",

      name: decodedToken.name || "",

      picture: decodedToken.picture || "",

      /*
       * Firebase Custom Claims
       *
       * Admin account:
       * {
       *   admin: true
       * }
       */

      isAdmin: decodedToken.admin === true,
    };

    /* ==========================================================
       CONTINUE
    ========================================================== */

    next();
  } catch (error) {
    console.error(
      "Firebase authentication error:",
      error.message
    );

    return res.status(401).json({
      success: false,
      message:
        "Unauthorized. Invalid or expired Firebase token.",
    });
  }
};

export default firebaseAuthMiddleware;