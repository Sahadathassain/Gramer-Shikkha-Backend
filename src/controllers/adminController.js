import User from "../models/User.js";

/*
|--------------------------------------------------------------------------
| Get Pending Teachers
|--------------------------------------------------------------------------
*/
export const getPendingTeachers = async (req, res) => {
  try {
    const teachers = await User.find({
      role: "teacher",
      verificationStatus: "pending",
    })
      .select("-__v")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: teachers.length,
      teachers,
    });
  } catch (error) {
    console.error("Get pending teachers error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch pending teachers",
    });
  }
};

/*
|--------------------------------------------------------------------------
| Approve Teacher
|--------------------------------------------------------------------------
*/
export const approveTeacher = async (req, res) => {
  try {
    const { id } = req.params;

    const teacher = await User.findOne({
      _id: id,
      role: "teacher",
    });

    if (!teacher) {
      return res.status(404).json({
        success: false,
        message: "Teacher not found",
      });
    }

    teacher.verificationStatus = "verified";

    await teacher.save();

    res.status(200).json({
      success: true,
      message: "Teacher approved successfully",
      teacher,
    });
  } catch (error) {
    console.error("Approve teacher error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to approve teacher",
    });
  }
};

/*
|--------------------------------------------------------------------------
| Reject Teacher
|--------------------------------------------------------------------------
*/
export const rejectTeacher = async (req, res) => {
  try {
    const { id } = req.params;

    const teacher = await User.findOne({
      _id: id,
      role: "teacher",
    });

    if (!teacher) {
      return res.status(404).json({
        success: false,
        message: "Teacher not found",
      });
    }

    teacher.verificationStatus = "rejected";

    await teacher.save();

    res.status(200).json({
      success: true,
      message: "Teacher rejected successfully",
      teacher,
    });
  } catch (error) {
    console.error("Reject teacher error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to reject teacher",
    });
  }
};

/*
|--------------------------------------------------------------------------
| Get All Users
|--------------------------------------------------------------------------
*/
export const getAllUsers = async (req, res) => {
  try {
    const users = await User.find({})
      .select("-__v")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: users.length,
      users,
    });
  } catch (error) {
    console.error("Get all users error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch users",
    });
  }
};

/*
|--------------------------------------------------------------------------
| Get Admin Dashboard Stats
|--------------------------------------------------------------------------
*/
export const getAdminStats = async (req, res) => {
  try {
    const [
      totalUsers,
      students,
      teachers,
      parents,
      admins,
      pendingTeachers,
    ] = await Promise.all([
      User.countDocuments(),

      User.countDocuments({
        role: "student",
      }),

      User.countDocuments({
        role: "teacher",
      }),

      User.countDocuments({
        role: "parent",
      }),

      User.countDocuments({
        role: "admin",
      }),

      User.countDocuments({
        role: "teacher",
        verificationStatus: "pending",
      }),
    ]);

    res.status(200).json({
      success: true,
      stats: {
        totalUsers,
        students,
        teachers,
        parents,
        admins,
        pendingTeachers,
      },
    });
  } catch (error) {
    console.error("Get admin stats error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch admin statistics",
    });
  }
};