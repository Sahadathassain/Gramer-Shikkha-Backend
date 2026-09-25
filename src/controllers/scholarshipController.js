import Scholarship from "../models/Scholarship.js";

/**
 * =========================================================
 * GET ALL PUBLISHED SCHOLARSHIPS
 * GET /api/scholarships
 *
 * Supports:
 * ?search=
 * ?category=
 * ?classLevel=
 * ?district=
 * ?featured=true
 * ?page=1
 * ?limit=20
 * =========================================================
 */
export const getScholarships = async (req, res) => {
  try {
    const {
      search,
      category,
      classLevel,
      district,
      featured,
      page = 1,
      limit = 20,
    } = req.query;

    const filter = {
      status: "published",
    };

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
          provider: {
            $regex: search,
            $options: "i",
          },
        },
      ];
    }

    // Category
    if (category) {
      filter.category = category;
    }

    // Class eligibility
    if (classLevel) {
      const classNumber = Number(classLevel);

      if (!Number.isNaN(classNumber)) {
        filter.eligibleClasses = classNumber;
      }
    }

    // District eligibility
    if (district) {
      filter.eligibleDistricts = {
        $in: [district],
      };
    }

    // Featured scholarships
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
      (currentPage - 1) *
      currentLimit;

    const [scholarships, total] =
      await Promise.all([
        Scholarship.find(filter)
          .sort({
            isFeatured: -1,
            deadline: 1,
            createdAt: -1,
          })
          .skip(skip)
          .limit(currentLimit)
          .select("-__v"),

        Scholarship.countDocuments(filter),
      ]);

    res.status(200).json({
      success: true,
      data: scholarships,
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
      "Get scholarships error:",
      error
    );

    res.status(500).json({
      success: false,
      message:
        "Failed to get scholarships",
    });
  }
};

/**
 * =========================================================
 * GET SINGLE SCHOLARSHIP
 * GET /api/scholarships/:id
 * =========================================================
 */
export const getScholarshipById = async (
  req,
  res
) => {
  try {
    const { id } = req.params;

    const scholarship =
      await Scholarship.findOne({
        _id: id,
        status: "published",
      })
        .populate(
          "createdBy",
          "name email photoURL"
        )
        .select("-__v");

    if (!scholarship) {
      return res.status(404).json({
        success: false,
        message:
          "Scholarship not found",
      });
    }

    res.status(200).json({
      success: true,
      data: scholarship,
    });
  } catch (error) {
    console.error(
      "Get scholarship error:",
      error
    );

    res.status(500).json({
      success: false,
      message:
        "Failed to get scholarship",
    });
  }
};

/**
 * =========================================================
 * CREATE SCHOLARSHIP
 * Admin only
 *
 * POST /api/scholarships
 * =========================================================
 */
export const createScholarship = async (
  req,
  res
) => {
  try {
    const adminUser = req.dbUser;

    if (!adminUser) {
      return res.status(401).json({
        success: false,
        message:
          "User profile not found",
      });
    }

    if (adminUser.role !== "admin") {
      return res.status(403).json({
        success: false,
        message:
          "Only admins can create scholarships",
      });
    }

    const {
      title,
      description,
      provider,
      category,
      amount,
      amountType,
      eligibleClasses,
      eligibleDistricts,
      eligibility,
      deadline,
      applicationUrl,
      contactInfo,
      imageUrl,
      status,
      isFeatured,
    } = req.body;

    // Required fields
    if (
      !title ||
      !description ||
      !provider
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Title, description and provider are required",
      });
    }

    // Allowed categories
    const allowedCategories = [
      "merit",
      "need-based",
      "girl-student",
      "education-support",
      "general",
    ];

    if (
      category &&
      !allowedCategories.includes(
        category
      )
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid scholarship category",
      });
    }

    // Allowed amount types
    const allowedAmountTypes = [
      "one-time",
      "monthly",
      "yearly",
      "full-support",
    ];

    if (
      amountType &&
      !allowedAmountTypes.includes(
        amountType
      )
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid amount type",
      });
    }

    // Prepare class list
    const classes = Array.isArray(
      eligibleClasses
    )
      ? eligibleClasses
          .map(Number)
          .filter(
            (value) =>
              !Number.isNaN(value)
          )
      : [];

    // Prepare district list
    const districts =
      Array.isArray(eligibleDistricts)
        ? eligibleDistricts
            .map((district) =>
              String(district).trim()
            )
            .filter(Boolean)
        : [];

    // Prepare eligibility
    const eligibilityList =
      Array.isArray(eligibility)
        ? eligibility
            .map((item) =>
              String(item).trim()
            )
            .filter(Boolean)
        : [];

    // Create scholarship
    const scholarship =
      await Scholarship.create({
        title: title.trim(),

        description:
          description.trim(),

        provider:
          provider.trim(),

        category:
          category || "general",

        amount:
          Number(amount) || 0,

        amountType:
          amountType || "one-time",

        eligibleClasses: classes,

        eligibleDistricts:
          districts,

        eligibility:
          eligibilityList,

        deadline: deadline
          ? new Date(deadline)
          : null,

        applicationUrl:
          applicationUrl?.trim() || "",

        contactInfo:
          contactInfo?.trim() || "",

        imageUrl:
          imageUrl?.trim() || "",

        status:
          status || "draft",

        isFeatured:
          Boolean(isFeatured),

        createdBy:
          adminUser._id,
      });

    res.status(201).json({
      success: true,
      message:
        "Scholarship created successfully",
      data: scholarship,
    });
  } catch (error) {
    console.error(
      "Create scholarship error:",
      error
    );

    res.status(500).json({
      success: false,
      message:
        "Failed to create scholarship",
    });
  }
};

/**
 * =========================================================
 * UPDATE SCHOLARSHIP
 * Admin only
 *
 * PATCH /api/scholarships/:id
 * =========================================================
 */
export const updateScholarship = async (
  req,
  res
) => {
  try {
    const { id } = req.params;

    const adminUser = req.dbUser;

    if (!adminUser) {
      return res.status(401).json({
        success: false,
        message:
          "User profile not found",
      });
    }

    if (adminUser.role !== "admin") {
      return res.status(403).json({
        success: false,
        message:
          "Only admins can update scholarships",
      });
    }

    const scholarship =
      await Scholarship.findById(id);

    if (!scholarship) {
      return res.status(404).json({
        success: false,
        message:
          "Scholarship not found",
      });
    }

    const {
      title,
      description,
      provider,
      category,
      amount,
      amountType,
      eligibleClasses,
      eligibleDistricts,
      eligibility,
      deadline,
      applicationUrl,
      contactInfo,
      imageUrl,
      status,
      isFeatured,
    } = req.body;

    if (title !== undefined) {
      scholarship.title =
        String(title).trim();
    }

    if (description !== undefined) {
      scholarship.description =
        String(description).trim();
    }

    if (provider !== undefined) {
      scholarship.provider =
        String(provider).trim();
    }

    if (category !== undefined) {
      const allowedCategories = [
        "merit",
        "need-based",
        "girl-student",
        "education-support",
        "general",
      ];

      if (
        !allowedCategories.includes(
          category
        )
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Invalid scholarship category",
        });
      }

      scholarship.category =
        category;
    }

    if (amount !== undefined) {
      scholarship.amount =
        Number(amount) || 0;
    }

    if (amountType !== undefined) {
      const allowedAmountTypes = [
        "one-time",
        "monthly",
        "yearly",
        "full-support",
      ];

      if (
        !allowedAmountTypes.includes(
          amountType
        )
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Invalid amount type",
        });
      }

      scholarship.amountType =
        amountType;
    }

    if (
      eligibleClasses !==
      undefined
    ) {
      scholarship.eligibleClasses =
        Array.isArray(
          eligibleClasses
        )
          ? eligibleClasses
              .map(Number)
              .filter(
                (value) =>
                  !Number.isNaN(value)
              )
          : [];
    }

    if (
      eligibleDistricts !==
      undefined
    ) {
      scholarship.eligibleDistricts =
        Array.isArray(
          eligibleDistricts
        )
          ? eligibleDistricts
              .map((district) =>
                String(
                  district
                ).trim()
              )
              .filter(Boolean)
          : [];
    }

    if (
      eligibility !==
      undefined
    ) {
      scholarship.eligibility =
        Array.isArray(eligibility)
          ? eligibility
              .map((item) =>
                String(item).trim()
              )
              .filter(Boolean)
          : [];
    }

    if (deadline !== undefined) {
      scholarship.deadline =
        deadline
          ? new Date(deadline)
          : null;
    }

    if (
      applicationUrl !==
      undefined
    ) {
      scholarship.applicationUrl =
        String(
          applicationUrl
        ).trim();
    }

    if (
      contactInfo !==
      undefined
    ) {
      scholarship.contactInfo =
        String(
          contactInfo
        ).trim();
    }

    if (imageUrl !== undefined) {
      scholarship.imageUrl =
        String(imageUrl).trim();
    }

    if (status !== undefined) {
      const allowedStatuses = [
        "draft",
        "published",
        "closed",
      ];

      if (
        !allowedStatuses.includes(
          status
        )
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Invalid scholarship status",
        });
      }

      scholarship.status = status;
    }

    if (
      isFeatured !==
      undefined
    ) {
      scholarship.isFeatured =
        Boolean(isFeatured);
    }

    await scholarship.save();

    const updatedScholarship =
      await Scholarship.findById(
        id
      )
        .populate(
          "createdBy",
          "name email photoURL"
        )
        .select("-__v");

    res.status(200).json({
      success: true,
      message:
        "Scholarship updated successfully",
      data: updatedScholarship,
    });
  } catch (error) {
    console.error(
      "Update scholarship error:",
      error
    );

    res.status(500).json({
      success: false,
      message:
        "Failed to update scholarship",
    });
  }
};

/**
 * =========================================================
 * DELETE SCHOLARSHIP
 * Admin only
 *
 * DELETE /api/scholarships/:id
 * =========================================================
 */
export const deleteScholarship = async (
  req,
  res
) => {
  try {
    const { id } = req.params;

    const adminUser = req.dbUser;

    if (!adminUser) {
      return res.status(401).json({
        success: false,
        message:
          "User profile not found",
      });
    }

    if (adminUser.role !== "admin") {
      return res.status(403).json({
        success: false,
        message:
          "Only admins can delete scholarships",
      });
    }

    const scholarship =
      await Scholarship.findById(id);

    if (!scholarship) {
      return res.status(404).json({
        success: false,
        message:
          "Scholarship not found",
      });
    }

    await Scholarship.findByIdAndDelete(
      id
    );

    res.status(200).json({
      success: true,
      message:
        "Scholarship deleted successfully",
    });
  } catch (error) {
    console.error(
      "Delete scholarship error:",
      error
    );

    res.status(500).json({
      success: false,
      message:
        "Failed to delete scholarship",
    });
  }
};