import TutorProfile from "../models/TutorProfile.js";

/**
 * GET ALL VERIFIED & PUBLISHED TUTORS
 *
 * GET /api/tutors
 *
 * Public
 */
export const getTutors = async (req, res) => {
  try {
    const {
      search,
      district,
      upazila,
      subject,
      classLevel,
      medium,
      teachingMode,
      featured,
      page = 1,
      limit = 20,
    } = req.query;

    const filter = {
      verificationStatus: "verified",
      status: "published",
    };

    // Search by name, bio, subject, qualification or center
    if (search) {
      filter.$or = [
        {
          name: {
            $regex: search,
            $options: "i",
          },
        },
        {
          bio: {
            $regex: search,
            $options: "i",
          },
        },
        {
          subjects: {
            $regex: search,
            $options: "i",
          },
        },
        {
          qualification: {
            $regex: search,
            $options: "i",
          },
        },
        {
          centerName: {
            $regex: search,
            $options: "i",
          },
        },
      ];
    }

    // District filter
    if (district) {
      filter.district = {
        $regex: `^${district}$`,
        $options: "i",
      };
    }

    // Upazila filter
    if (upazila) {
      filter.upazila = {
        $regex: `^${upazila}$`,
        $options: "i",
      };
    }

    // Subject filter
    if (subject) {
      filter.subjects = {
        $regex: subject,
        $options: "i",
      };
    }

    // Class filter
    if (classLevel) {
      const classNumber = Number(classLevel);

      if (!Number.isNaN(classNumber)) {
        filter.classLevels = classNumber;
      }
    }

    // Medium filter
    if (medium) {
      filter.medium = medium;
    }

    // Teaching mode filter
    if (teachingMode) {
      filter.teachingMode = teachingMode;
    }

    // Featured filter
    if (featured === "true") {
      filter.isFeatured = true;
    }

    const currentPage = Math.max(
      Number(page),
      1
    );

    const currentLimit = Math.min(
      Math.max(Number(limit), 1),
      100
    );

    const skip =
      (currentPage - 1) * currentLimit;

    const [tutors, total] =
      await Promise.all([
        TutorProfile.find(filter)
          .sort({
            isFeatured: -1,
            createdAt: -1,
          })
          .skip(skip)
          .limit(currentLimit)
          .select("-adminNote -__v"),

        TutorProfile.countDocuments(filter),
      ]);

    res.status(200).json({
      success: true,
      data: tutors,
      pagination: {
        page: currentPage,
        limit: currentLimit,
        total,
        totalPages: Math.ceil(
          total / currentLimit
        ),
      },
    });
  } catch (error) {
    console.error(
      "Get tutors error:",
      error
    );

    res.status(500).json({
      success: false,
      message: "Failed to get tutors",
    });
  }
};

/**
 * GET SINGLE PUBLIC TUTOR
 *
 * GET /api/tutors/:id
 *
 * Public
 */
export const getTutorById = async (
  req,
  res
) => {
  try {
    const { id } = req.params;

    const tutor =
      await TutorProfile.findOne({
        _id: id,
        verificationStatus: "verified",
        status: "published",
      })
        .select("-adminNote -__v")
        .populate(
          "userId",
          "name email photoURL"
        );

    if (!tutor) {
      return res.status(404).json({
        success: false,
        message: "Tutor not found",
      });
    }

    res.status(200).json({
      success: true,
      data: tutor,
    });
  } catch (error) {
    console.error(
      "Get tutor error:",
      error
    );

    res.status(500).json({
      success: false,
      message: "Failed to get tutor",
    });
  }
};

/**
 * GET MY TUTOR PROFILE
 *
 * GET /api/tutors/me
 *
 * Teacher only
 */
export const getMyTutorProfile = async (
  req,
  res
) => {
  try {
    const teacher = req.dbUser;

    if (!teacher) {
      return res.status(404).json({
        success: false,
        message: "User profile not found",
      });
    }

    if (teacher.role !== "teacher") {
      return res.status(403).json({
        success: false,
        message:
          "Only teachers can access tutor profile",
      });
    }

    const tutor =
      await TutorProfile.findOne({
        userId: teacher._id,
      })
        .select("-__v")
        .populate(
          "userId",
          "name email photoURL role"
        );

    if (!tutor) {
      return res.status(404).json({
        success: false,
        message: "Tutor profile not found",
      });
    }

    res.status(200).json({
      success: true,
      data: tutor,
    });
  } catch (error) {
    console.error(
      "Get my tutor profile error:",
      error
    );

    res.status(500).json({
      success: false,
      message:
        "Failed to get your tutor profile",
    });
  }
};

/**
 * CREATE TUTOR PROFILE
 *
 * POST /api/tutors
 *
 * Teacher only
 */
export const createTutorProfile = async (
  req,
  res
) => {
  try {
    const teacher = req.dbUser;

    if (!teacher) {
      return res.status(404).json({
        success: false,
        message: "User profile not found",
      });
    }

    if (teacher.role !== "teacher") {
      return res.status(403).json({
        success: false,
        message:
          "Only teachers can create tutor profiles",
      });
    }

    // Check if profile already exists
    const existingProfile =
      await TutorProfile.findOne({
        userId: teacher._id,
      });

    if (existingProfile) {
      return res.status(409).json({
        success: false,
        message:
          "Tutor profile already exists",
        data: existingProfile,
      });
    }

    const {
      name,
      photoURL,
      bio,
      phone,
      district,
      upazila,
      area,
      address,
      subjects,
      classLevels,
      medium,
      teachingMode,
      experienceYears,
      qualification,
      institution,
      centerName,
      availableDays,
      availableTime,
      monthlyFee,
      feeNote,
    } = req.body;

    if (!name || !district) {
      return res.status(400).json({
        success: false,
        message:
          "Name and district are required",
      });
    }

    const allowedMediums = [
      "Bangla",
      "English",
      "Both",
    ];

    if (
      medium &&
      !allowedMediums.includes(medium)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid medium",
      });
    }

    const allowedTeachingModes = [
      "home",
      "center",
      "online",
    ];

    const normalizedTeachingModes =
      Array.isArray(teachingMode)
        ? teachingMode.filter((mode) =>
            allowedTeachingModes.includes(
              mode
            )
          )
        : ["home"];

    const normalizedSubjects =
      Array.isArray(subjects)
        ? subjects
            .map((subject) =>
              String(subject).trim()
            )
            .filter(Boolean)
        : [];

    const normalizedClasses =
      Array.isArray(classLevels)
        ? classLevels
            .map(Number)
            .filter(
              (classNumber) =>
                !Number.isNaN(classNumber) &&
                classNumber >= 1 &&
                classNumber <= 12
            )
        : [];

    const normalizedDays =
      Array.isArray(availableDays)
        ? availableDays
            .map((day) =>
              String(day).trim()
            )
            .filter(Boolean)
        : [];

    const tutor =
      await TutorProfile.create({
        userId: teacher._id,

        name: String(name).trim(),

        photoURL:
          photoURL?.trim() ||
          teacher.photoURL ||
          "",

        bio: bio?.trim() || "",

        phone:
          phone?.trim() ||
          teacher.phone ||
          "",

        email:
          teacher.email || "",

        district: String(
          district
        ).trim(),

        upazila:
          upazila?.trim() || "",

        area:
          area?.trim() || "",

        address:
          address?.trim() || "",

        subjects:
          normalizedSubjects,

        classLevels:
          normalizedClasses,

        medium:
          medium || "Bangla",

        teachingMode:
          normalizedTeachingModes,

        experienceYears:
          Math.max(
            Number(experienceYears) || 0,
            0
          ),

        qualification:
          qualification?.trim() || "",

        institution:
          institution?.trim() || "",

        centerName:
          centerName?.trim() || "",

        availableDays:
          normalizedDays,

        availableTime:
          availableTime?.trim() || "",

        monthlyFee:
          Math.max(
            Number(monthlyFee) || 0,
            0
          ),

        feeNote:
          feeNote?.trim() || "",

        // New teacher profiles need admin approval
        verificationStatus:
          "pending",

        status: "draft",

        isFeatured: false,
      });

    res.status(201).json({
      success: true,
      message:
        "Tutor profile created and submitted for verification",
      data: tutor,
    });
  } catch (error) {
    console.error(
      "Create tutor profile error:",
      error
    );

    res.status(500).json({
      success: false,
      message:
        "Failed to create tutor profile",
    });
  }
};

/**
 * UPDATE MY TUTOR PROFILE
 *
 * PATCH /api/tutors/me
 *
 * Teacher only
 */
export const updateMyTutorProfile =
  async (req, res) => {
    try {
      const teacher = req.dbUser;

      if (!teacher) {
        return res.status(404).json({
          success: false,
          message:
            "User profile not found",
        });
      }

      if (teacher.role !== "teacher") {
        return res.status(403).json({
          success: false,
          message:
            "Only teachers can update tutor profiles",
        });
      }

      const tutor =
        await TutorProfile.findOne({
          userId: teacher._id,
        });

      if (!tutor) {
        return res.status(404).json({
          success: false,
          message:
            "Tutor profile not found. Create your profile first.",
        });
      }

      const {
        name,
        photoURL,
        bio,
        phone,
        district,
        upazila,
        area,
        address,
        subjects,
        classLevels,
        medium,
        teachingMode,
        experienceYears,
        qualification,
        institution,
        centerName,
        availableDays,
        availableTime,
        monthlyFee,
        feeNote,
      } = req.body;

      if (name !== undefined) {
        tutor.name =
          String(name).trim();
      }

      if (photoURL !== undefined) {
        tutor.photoURL =
          String(photoURL).trim();
      }

      if (bio !== undefined) {
        tutor.bio =
          String(bio).trim();
      }

      if (phone !== undefined) {
        tutor.phone =
          String(phone).trim();
      }

      if (district !== undefined) {
        tutor.district =
          String(district).trim();
      }

      if (upazila !== undefined) {
        tutor.upazila =
          String(upazila).trim();
      }

      if (area !== undefined) {
        tutor.area =
          String(area).trim();
      }

      if (address !== undefined) {
        tutor.address =
          String(address).trim();
      }

      if (subjects !== undefined) {
        tutor.subjects =
          Array.isArray(subjects)
            ? subjects
                .map((subject) =>
                  String(subject).trim()
                )
                .filter(Boolean)
            : [];
      }

      if (classLevels !== undefined) {
        tutor.classLevels =
          Array.isArray(classLevels)
            ? classLevels
                .map(Number)
                .filter(
                  (classNumber) =>
                    !Number.isNaN(
                      classNumber
                    ) &&
                    classNumber >= 1 &&
                    classNumber <= 12
                )
            : [];
      }

      if (medium !== undefined) {
        const allowedMediums = [
          "Bangla",
          "English",
          "Both",
        ];

        if (
          !allowedMediums.includes(medium)
        ) {
          return res.status(400).json({
            success: false,
            message: "Invalid medium",
          });
        }

        tutor.medium = medium;
      }

      if (teachingMode !== undefined) {
        const allowedTeachingModes = [
          "home",
          "center",
          "online",
        ];

        tutor.teachingMode =
          Array.isArray(teachingMode)
            ? teachingMode.filter((mode) =>
                allowedTeachingModes.includes(
                  mode
                )
              )
            : ["home"];
      }

      if (
        experienceYears !==
        undefined
      ) {
        tutor.experienceYears =
          Math.max(
            Number(experienceYears) || 0,
            0
          );
      }

      if (
        qualification !==
        undefined
      ) {
        tutor.qualification =
          String(
            qualification
          ).trim();
      }

      if (
        institution !==
        undefined
      ) {
        tutor.institution =
          String(
            institution
          ).trim();
      }

      if (
        centerName !==
        undefined
      ) {
        tutor.centerName =
          String(
            centerName
          ).trim();
      }

      if (
        availableDays !==
        undefined
      ) {
        tutor.availableDays =
          Array.isArray(
            availableDays
          )
            ? availableDays
                .map((day) =>
                  String(day).trim()
                )
                .filter(Boolean)
            : [];
      }

      if (
        availableTime !==
        undefined
      ) {
        tutor.availableTime =
          String(
            availableTime
          ).trim();
      }

      if (
        monthlyFee !==
        undefined
      ) {
        tutor.monthlyFee =
          Math.max(
            Number(monthlyFee) || 0,
            0
          );
      }

      if (feeNote !== undefined) {
        tutor.feeNote =
          String(
            feeNote
          ).trim();
      }

      /*
       * If a verified tutor changes
       * important profile information,
       * send the profile back for review.
       */
      if (
        tutor.verificationStatus ===
        "verified"
      ) {
        tutor.verificationStatus =
          "pending";

        tutor.status = "draft";

        tutor.verifiedAt = null;
      }

      await tutor.save();

      res.status(200).json({
        success: true,
        message:
          "Tutor profile updated successfully and submitted for review",
        data: tutor,
      });
    } catch (error) {
      console.error(
        "Update tutor profile error:",
        error
      );

      res.status(500).json({
        success: false,
        message:
          "Failed to update tutor profile",
      });
    }
  };

/**
 * GET PENDING TUTOR PROFILES
 *
 * GET /api/tutors/admin/pending
 *
 * Admin only
 */
export const getPendingTutors =
  async (req, res) => {
    try {
      const tutors =
        await TutorProfile.find({
          verificationStatus:
            "pending",
        })
          .populate(
            "userId",
            "name email photoURL phone"
          )
          .sort({
            createdAt: -1,
          })
          .select("-__v");

      res.status(200).json({
        success: true,
        data: tutors,
        total: tutors.length,
      });
    } catch (error) {
      console.error(
        "Get pending tutors error:",
        error
      );

      res.status(500).json({
        success: false,
        message:
          "Failed to get pending tutors",
      });
    }
  };

/**
 * APPROVE TUTOR
 *
 * PATCH /api/tutors/admin/:id/approve
 *
 * Admin only
 */
export const approveTutor =
  async (req, res) => {
    try {
      const { id } = req.params;

      const tutor =
        await TutorProfile.findById(
          id
        );

      if (!tutor) {
        return res.status(404).json({
          success: false,
          message: "Tutor not found",
        });
      }

      if (
        tutor.verificationStatus !==
        "pending"
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Only pending tutors can be approved",
        });
      }

      tutor.verificationStatus =
        "verified";

      tutor.status = "published";

      tutor.verifiedAt =
        new Date();

      tutor.adminNote = "";

      await tutor.save();

      const updatedTutor =
        await TutorProfile.findById(
          id
        )
          .populate(
            "userId",
            "name email photoURL"
          )
          .select("-__v");

      res.status(200).json({
        success: true,
        message:
          "Tutor approved and published successfully",
        data: updatedTutor,
      });
    } catch (error) {
      console.error(
        "Approve tutor error:",
        error
      );

      res.status(500).json({
        success: false,
        message:
          "Failed to approve tutor",
      });
    }
  };

/**
 * REJECT TUTOR
 *
 * PATCH /api/tutors/admin/:id/reject
 *
 * Admin only
 */
export const rejectTutor =
  async (req, res) => {
    try {
      const { id } = req.params;

      const {
        adminNote = "",
      } = req.body;

      const tutor =
        await TutorProfile.findById(
          id
        );

      if (!tutor) {
        return res.status(404).json({
          success: false,
          message: "Tutor not found",
        });
      }

      if (
        tutor.verificationStatus !==
        "pending"
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Only pending tutors can be rejected",
        });
      }

      tutor.verificationStatus =
        "rejected";

      tutor.status = "draft";

      tutor.verifiedAt = null;

      tutor.adminNote =
        String(adminNote).trim();

      await tutor.save();

      const updatedTutor =
        await TutorProfile.findById(
          id
        )
          .populate(
            "userId",
            "name email photoURL"
          )
          .select("-__v");

      res.status(200).json({
        success: true,
        message:
          "Tutor profile rejected",
        data: updatedTutor,
      });
    } catch (error) {
      console.error(
        "Reject tutor error:",
        error
      );

      res.status(500).json({
        success: false,
        message:
          "Failed to reject tutor",
      });
    }
  };

/**
 * UPDATE TUTOR STATUS
 *
 * PATCH /api/tutors/admin/:id/status
 *
 * Admin only
 *
 * Used for:
 * published / suspended / draft
 */
export const updateTutorStatus =
  async (req, res) => {
    try {
      const { id } = req.params;

      const {
        status,
      } = req.body;

      const allowedStatuses = [
        "draft",
        "published",
        "suspended",
      ];

      if (
        !allowedStatuses.includes(
          status
        )
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Invalid tutor status",
        });
      }

      const tutor =
        await TutorProfile.findByIdAndUpdate(
          id,
          {
            status,
          },
          {
            new: true,
            runValidators: true,
          }
        )
          .populate(
            "userId",
            "name email photoURL"
          )
          .select("-__v");

      if (!tutor) {
        return res.status(404).json({
          success: false,
          message: "Tutor not found",
        });
      }

      res.status(200).json({
        success: true,
        message:
          "Tutor status updated successfully",
        data: tutor,
      });
    } catch (error) {
      console.error(
        "Update tutor status error:",
        error
      );

      res.status(500).json({
        success: false,
        message:
          "Failed to update tutor status",
      });
    }
  };

/**
 * FEATURE / UNFEATURE TUTOR
 *
 * PATCH /api/tutors/admin/:id/featured
 *
 * Admin only
 */
export const updateTutorFeatured =
  async (req, res) => {
    try {
      const { id } = req.params;

      const {
        isFeatured,
      } = req.body;

      if (
        typeof isFeatured !==
        "boolean"
      ) {
        return res.status(400).json({
          success: false,
          message:
            "isFeatured must be true or false",
        });
      }

      const tutor =
        await TutorProfile.findByIdAndUpdate(
          id,
          {
            isFeatured,
          },
          {
            new: true,
            runValidators: true,
          }
        )
          .populate(
            "userId",
            "name email photoURL"
          )
          .select("-__v");

      if (!tutor) {
        return res.status(404).json({
          success: false,
          message: "Tutor not found",
        });
      }

      res.status(200).json({
        success: true,
        message:
          isFeatured
            ? "Tutor marked as featured"
            : "Tutor removed from featured",
        data: tutor,
      });
    } catch (error) {
      console.error(
        "Update tutor featured error:",
        error
      );

      res.status(500).json({
        success: false,
        message:
          "Failed to update featured status",
      });
    }
  };