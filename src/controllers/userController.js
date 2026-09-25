import User from "../models/User.js";

/* ================================================================
   GET CURRENT USER PROFILE

   GET /api/users/me
================================================================ */

export const getMyProfile = async (req, res) => {
  try {
    const firebaseUid = req.user.uid;

    const user = await User.findOne({
      firebaseUid,
    }).select("-__v");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User profile not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: user,
    });
  } catch (error) {
    console.error(
      "Get profile error:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Failed to get user profile",
    });
  }
};


/* ================================================================
   CREATE / SYNC USER PROFILE

   POST /api/users

   This endpoint is idempotent:
   - If user does not exist → create
   - If user already exists → return existing user
================================================================ */

export const createUserProfile = async (
  req,
  res
) => {
  try {
    const firebaseUid = req.user.uid;

    const {
      name,
      email,
      photoURL,
      role,
      phone,
      district,
    } = req.body;

    /* ==========================================================
       BASIC VALIDATION
    ========================================================== */

    if (!name || !email || !role) {
      return res.status(400).json({
        success: false,
        message:
          "Name, email and role are required",
      });
    }

    /* ==========================================================
       ALLOWED ROLES
    ========================================================== */

    const allowedRoles = [
      "student",
      "parent",
      "teacher",
    ];

    if (!allowedRoles.includes(role)) {
      return res.status(400).json({
        success: false,
        message: "Invalid user role",
      });
    }

    /* ==========================================================
       ADMIN CANNOT BE CREATED HERE
    ========================================================== */

    if (role === "admin") {
      return res.status(403).json({
        success: false,
        message:
          "Admin account cannot be created here",
      });
    }

    /* ==========================================================
       CHECK EXISTING USER
    ========================================================== */

    const existingUser =
      await User.findOne({
        firebaseUid,
      });

    if (existingUser) {
      /*
       * Never allow frontend to change the role
       * of an existing account.
       */

      if (
        existingUser.role !== role
      ) {
        return res.status(409).json({
          success: false,
          message:
            "Your account already has a different role",
          data: existingUser,
        });
      }

      /*
       * Update safe profile information.
       *
       * Do NOT change:
       * - role
       * - verificationStatus
       */

      if (name) {
        existingUser.name = name;
      }

      if (email) {
        existingUser.email = email;
      }

      if (
        photoURL !== undefined
      ) {
        existingUser.photoURL =
          photoURL;
      }

      if (phone !== undefined) {
        existingUser.phone = phone;
      }

      if (
        district !== undefined
      ) {
        existingUser.district =
          district;
      }

      const updatedUser =
        await existingUser.save();

      return res.status(200).json({
        success: true,
        message:
          "User profile already exists",
        data: updatedUser,
      });
    }

    /* ==========================================================
       CREATE NEW USER
    ========================================================== */

    const user =
      await User.create({
        firebaseUid,

        name,

        email,

        photoURL:
          photoURL || "",

        role,

        phone:
          phone || "",

        district:
          district || "",

        /*
         * Teacher requires admin verification.
         * Student and parent are immediately verified.
         */

        verificationStatus:
          role === "teacher"
            ? "pending"
            : "verified",
      });

    return res.status(201).json({
      success: true,
      message:
        "User profile created successfully",
      data: user,
    });
  } catch (error) {
    console.error(
      "Create profile error:",
      error
    );

    /*
     * Handle MongoDB duplicate firebaseUid
     */

    if (error.code === 11000) {
      try {
        const existingUser =
          await User.findOne({
            firebaseUid: req.user.uid,
          });

        if (existingUser) {
          return res.status(200).json({
            success: true,
            message:
              "User profile already exists",
            data: existingUser,
          });
        }
      } catch (lookupError) {
        console.error(
          "Duplicate user lookup error:",
          lookupError
        );
      }
    }

    return res.status(500).json({
      success: false,
      message:
        "Failed to create user profile",
    });
  }
};


/* ================================================================
   UPDATE CURRENT USER PROFILE

   PATCH /api/users/me

   User can update:
   - name
   - photoURL
   - phone
   - district

   User CANNOT update:
   - firebaseUid
   - email
   - role
   - verificationStatus
================================================================ */

export const updateMyProfile = async (
  req,
  res
) => {
  try {
    const firebaseUid = req.user.uid;

    const {
      name,
      photoURL,
      phone,
      district,
    } = req.body;

    const user =
      await User.findOne({
        firebaseUid,
      });

    if (!user) {
      return res.status(404).json({
        success: false,
        message:
          "User profile not found",
      });
    }

    /* ==========================================================
       SAFE PROFILE FIELDS
    ========================================================== */

    if (name !== undefined) {
      user.name = name;
    }

    if (
      photoURL !== undefined
    ) {
      user.photoURL = photoURL;
    }

    if (phone !== undefined) {
      user.phone = phone;
    }

    if (
      district !== undefined
    ) {
      user.district = district;
    }

    /*
     * Important:
     *
     * role cannot be changed here.
     *
     * verificationStatus cannot be changed here.
     *
     * email cannot be changed here.
     *
     * firebaseUid cannot be changed here.
     */

    const updatedUser =
      await user.save();

    return res.status(200).json({
      success: true,
      message:
        "Profile updated successfully",
      data: updatedUser,
    });
  } catch (error) {
    console.error(
      "Update profile error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to update user profile",
    });
  }
};


/* ================================================================
   GET USER BY FIREBASE UID

   GET /api/users/:firebaseUid

   Normal user:
   → Can only access own profile

   Admin:
   → Can access another user's profile

   Admin authorization is checked from MongoDB,
   not req.user.role.
================================================================ */

export const getUserByFirebaseUid = async (
  req,
  res
) => {
  try {
    const {
      firebaseUid,
    } = req.params;

    /* ==========================================================
       GET REQUESTING USER
    ========================================================== */

    const requestingUser =
      await User.findOne({
        firebaseUid:
          req.user.uid,
      });

    if (!requestingUser) {
      return res.status(404).json({
        success: false,
        message:
          "Requesting user profile not found",
      });
    }

    /* ==========================================================
       PERMISSION CHECK
    ========================================================== */

    const isOwner =
      req.user.uid === firebaseUid;

    const isAdmin =
      requestingUser.role === "admin";

    if (!isOwner && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: "Access denied",
      });
    }

    /* ==========================================================
       FIND TARGET USER
    ========================================================== */

    const user =
      await User.findOne({
        firebaseUid,
      }).select("-__v");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: user,
    });
  } catch (error) {
    console.error(
      "Get user error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to get user",
    });
  }
};