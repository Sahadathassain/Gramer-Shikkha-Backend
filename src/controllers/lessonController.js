import Lesson from "../models/Lesson.js";

/**
 * =========================================================
 * GET ALL PUBLISHED LESSONS
 * GET /api/lessons
 * =========================================================
 */
export const getLessons = async (req, res) => {
  try {
    const {
      classLevel,
      subject,
      contentType,
      search,
      page = 1,
      limit = 20,
    } = req.query;

    const filter = {
      status: "published",
    };

    // Filter by class
    if (classLevel) {
      filter.classLevel = Number(classLevel);
    }

    // Filter by subject
    if (subject) {
      filter.subject = subject;
    }

    // Filter by content type
    if (contentType) {
      filter.contentType = contentType;
    }

    // Search
    if (search) {
      filter.$or = [
        {
          title: {
            $regex: search,
            $options: "i",
          },
        },
        {
          description: {
            $regex: search,
            $options: "i",
          },
        },
        {
          chapter: {
            $regex: search,
            $options: "i",
          },
        },
      ];
    }

    const currentPage = Math.max(Number(page), 1);
    const currentLimit = Math.min(
      Math.max(Number(limit), 1),
      100
    );

    const skip =
      (currentPage - 1) * currentLimit;

    const [lessons, total] = await Promise.all([
      Lesson.find(filter)
        .populate(
          "teacherId",
          "name photoURL"
        )
        .sort({
          createdAt: -1,
        })
        .skip(skip)
        .limit(currentLimit)
        .select("-__v"),

      Lesson.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      data: lessons,
      pagination: {
        page: currentPage,
        limit: currentLimit,
        total,
        totalPages:
          Math.ceil(total / currentLimit),
      },
    });
  } catch (error) {
    console.error(
      "Get lessons error:",
      error
    );

    res.status(500).json({
      success: false,
      message: "Failed to get lessons",
    });
  }
};

/**
 * =========================================================
 * GET SINGLE PUBLISHED LESSON
 * GET /api/lessons/:id
 * =========================================================
 */
export const getLessonById = async (req, res) => {
  try {
    const { id } = req.params;

    const lesson = await Lesson.findOne({
      _id: id,
      status: "published",
    })
      .populate(
        "teacherId",
        "name photoURL"
      )
      .select("-__v");

    if (!lesson) {
      return res.status(404).json({
        success: false,
        message: "Lesson not found",
      });
    }

    res.status(200).json({
      success: true,
      data: lesson,
    });
  } catch (error) {
    console.error(
      "Get lesson error:",
      error
    );

    res.status(500).json({
      success: false,
      message: "Failed to get lesson",
    });
  }
};

/**
 * =========================================================
 * CREATE LESSON
 * Teacher only
 *
 * POST /api/lessons
 * =========================================================
 */
export const createLesson = async (req, res) => {
  try {
    const teacher = req.dbUser;

    // Safety check
    if (!teacher) {
      return res.status(401).json({
        success: false,
        message: "User profile not found",
      });
    }

    // Role check
    if (teacher.role !== "teacher") {
      return res.status(403).json({
        success: false,
        message:
          "Only teachers can create lessons",
      });
    }

    // Teacher verification check
    if (
      teacher.verificationStatus !==
      "verified"
    ) {
      return res.status(403).json({
        success: false,
        message:
          "Teacher account is not verified yet",
      });
    }

    const {
      title,
      description,
      classLevel,
      subject,
      chapter,
      contentType,
      contentUrl,
      thumbnailUrl,
      duration,
      board,
      academicYear,
      language,
      isOfflineAvailable,
      tags,
    } = req.body;

    // Required fields
    if (
      !title ||
      !classLevel ||
      !subject ||
      !contentType
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Title, class level, subject and content type are required",
      });
    }

    // Validate content type
    const allowedContentTypes = [
      "pdf",
      "video",
      "audio",
      "text",
    ];

    if (
      !allowedContentTypes.includes(
        contentType
      )
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid content type",
      });
    }

    // Create lesson
    const lesson = await Lesson.create({
      title: title.trim(),

      description:
        description?.trim() || "",

      classLevel: Number(classLevel),

      subject: subject.trim(),

      chapter:
        chapter?.trim() || "",

      contentType,

      contentUrl:
        contentUrl?.trim() || "",

      thumbnailUrl:
        thumbnailUrl?.trim() || "",

      duration:
        Number(duration) || 0,

      board:
        board?.trim() ||
        "National Curriculum",

      academicYear:
        academicYear?.trim() || "",

      language:
        language?.trim() || "Bangla",

      teacherId: teacher._id,

      // Teacher lessons require admin approval
      status: "pending",

      isOfflineAvailable:
        Boolean(isOfflineAvailable),

      tags: Array.isArray(tags)
        ? tags
        : [],
    });

    res.status(201).json({
      success: true,
      message:
        "Lesson submitted for admin approval",
      data: lesson,
    });
  } catch (error) {
    console.error(
      "Create lesson error:",
      error
    );

    res.status(500).json({
      success: false,
      message: "Failed to create lesson",
    });
  }
};

/**
 * =========================================================
 * GET PENDING LESSONS
 * Admin only
 *
 * GET /api/lessons/admin/pending
 * =========================================================
 */
export const getPendingLessons = async (
  req,
  res
) => {
  try {
    const lessons = await Lesson.find({
      status: "pending",
    })
      .populate(
        "teacherId",
        "name email photoURL"
      )
      .sort({
        createdAt: -1,
      })
      .select("-__v");

    res.status(200).json({
      success: true,
      data: lessons,
      total: lessons.length,
    });
  } catch (error) {
    console.error(
      "Get pending lessons error:",
      error
    );

    res.status(500).json({
      success: false,
      message:
        "Failed to get pending lessons",
    });
  }
};

/**
 * =========================================================
 * APPROVE LESSON
 * Admin only
 *
 * PATCH /api/lessons/admin/:id/approve
 * =========================================================
 */
export const approveLesson = async (
  req,
  res
) => {
  try {
    const { id } = req.params;

    const lesson =
      await Lesson.findById(id);

    if (!lesson) {
      return res.status(404).json({
        success: false,
        message: "Lesson not found",
      });
    }

    if (lesson.status !== "pending") {
      return res.status(400).json({
        success: false,
        message:
          "Only pending lessons can be approved",
      });
    }

    lesson.status = "published";

    await lesson.save();

    const updatedLesson =
      await Lesson.findById(id)
        .populate(
          "teacherId",
          "name email photoURL"
        )
        .select("-__v");

    res.status(200).json({
      success: true,
      message:
        "Lesson approved successfully",
      data: updatedLesson,
    });
  } catch (error) {
    console.error(
      "Approve lesson error:",
      error
    );

    res.status(500).json({
      success: false,
      message:
        "Failed to approve lesson",
    });
  }
};

/**
 * =========================================================
 * REJECT LESSON
 * Admin only
 *
 * PATCH /api/lessons/admin/:id/reject
 * =========================================================
 */
export const rejectLesson = async (
  req,
  res
) => {
  try {
    const { id } = req.params;

    const lesson =
      await Lesson.findById(id);

    if (!lesson) {
      return res.status(404).json({
        success: false,
        message: "Lesson not found",
      });
    }

    if (lesson.status !== "pending") {
      return res.status(400).json({
        success: false,
        message:
          "Only pending lessons can be rejected",
      });
    }

    lesson.status = "rejected";

    await lesson.save();

    const updatedLesson =
      await Lesson.findById(id)
        .populate(
          "teacherId",
          "name email photoURL"
        )
        .select("-__v");

    res.status(200).json({
      success: true,
      message:
        "Lesson rejected successfully",
      data: updatedLesson,
    });
  } catch (error) {
    console.error(
      "Reject lesson error:",
      error
    );

    res.status(500).json({
      success: false,
      message:
        "Failed to reject lesson",
    });
  }
};