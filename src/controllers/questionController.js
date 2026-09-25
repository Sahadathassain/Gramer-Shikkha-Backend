import Question from "../models/Question.js";
import User from "../models/User.js";

/*
|--------------------------------------------------------------------------
| Create Question
|--------------------------------------------------------------------------
| Student creates a new question.
*/
export const createQuestion = async (req, res) => {
  try {
    const { question, subject, classLevel, teacherId } =
      req.body;

    if (!question?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Question is required",
      });
    }

    if (!subject?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Subject is required",
      });
    }

    if (!classLevel?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Class level is required",
      });
    }

    // Find student
    const student = await User.findOne({
      firebaseUid: req.user.uid,
    });

    if (!student) {
      return res.status(404).json({
        success: false,
        message: "Student profile not found",
      });
    }

    if (student.role !== "student") {
      return res.status(403).json({
        success: false,
        message: "Only students can create questions",
      });
    }

    // Optional teacher selection
    let selectedTeacher = null;

    if (teacherId) {
      selectedTeacher = await User.findOne({
        _id: teacherId,
        role: "teacher",
        verificationStatus: "verified",
      });

      if (!selectedTeacher) {
        return res.status(404).json({
          success: false,
          message: "Selected teacher not found",
        });
      }
    }

    const newQuestion = await Question.create({
      studentId: student._id,
      teacherId: selectedTeacher
        ? selectedTeacher._id
        : null,
      subject: subject.trim(),
      classLevel: classLevel.trim(),
      question: question.trim(),
      status: "pending",
    });

    const populatedQuestion =
      await Question.findById(newQuestion._id)
        .populate(
          "studentId",
          "name email photoURL"
        )
        .populate(
          "teacherId",
          "name email photoURL"
        );

    return res.status(201).json({
      success: true,
      message: "Question submitted successfully",
      question: populatedQuestion,
    });
  } catch (error) {
    console.error(
      "Create question error:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Failed to create question",
    });
  }
};


/*
|--------------------------------------------------------------------------
| Get My Questions
|--------------------------------------------------------------------------
| Student gets all questions they have submitted.
*/
export const getMyQuestions = async (req, res) => {
  try {
    const student = await User.findOne({
      firebaseUid: req.user.uid,
    });

    if (!student) {
      return res.status(404).json({
        success: false,
        message: "Student profile not found",
      });
    }

    const questions = await Question.find({
      studentId: student._id,
    })
      .populate(
        "teacherId",
        "name email photoURL"
      )
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: questions.length,
      questions,
    });
  } catch (error) {
    console.error(
      "Get my questions error:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Failed to load your questions",
    });
  }
};


/*
|--------------------------------------------------------------------------
| Get Teacher Questions
|--------------------------------------------------------------------------
| Verified teacher gets questions assigned to them.
|
| If a question has no teacherId yet, it is also
| visible to verified teachers so they can answer it.
*/
export const getTeacherQuestions = async (
  req,
  res
) => {
  try {
    const teacher = await User.findOne({
      firebaseUid: req.user.uid,
    });

    if (!teacher) {
      return res.status(404).json({
        success: false,
        message: "Teacher profile not found",
      });
    }

    if (teacher.role !== "teacher") {
      return res.status(403).json({
        success: false,
        message: "Teacher access required",
      });
    }

    if (
      teacher.verificationStatus !== "verified"
    ) {
      return res.status(403).json({
        success: false,
        message:
          "Your teacher account is waiting for admin approval.",
      });
    }

    const questions = await Question.find({
      $or: [
        { teacherId: teacher._id },
        { teacherId: null },
      ],
      status: "pending",
    })
      .populate(
        "studentId",
        "name email photoURL"
      )
      .populate(
        "teacherId",
        "name email photoURL"
      )
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: questions.length,
      questions,
    });
  } catch (error) {
    console.error(
      "Get teacher questions error:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Failed to load teacher questions",
    });
  }
};


/*
|--------------------------------------------------------------------------
| Answer Question
|--------------------------------------------------------------------------
| Verified teacher answers a student's question.
*/
export const answerQuestion = async (
  req,
  res
) => {
  try {
    const { id } = req.params;
    const { answer } = req.body;

    if (!answer?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Answer is required",
      });
    }

    const teacher = await User.findOne({
      firebaseUid: req.user.uid,
    });

    if (!teacher) {
      return res.status(404).json({
        success: false,
        message: "Teacher profile not found",
      });
    }

    if (teacher.role !== "teacher") {
      return res.status(403).json({
        success: false,
        message: "Teacher access required",
      });
    }

    if (
      teacher.verificationStatus !== "verified"
    ) {
      return res.status(403).json({
        success: false,
        message:
          "Your teacher account is waiting for admin approval.",
      });
    }

    const question = await Question.findById(id);

    if (!question) {
      return res.status(404).json({
        success: false,
        message: "Question not found",
      });
    }

    if (question.status !== "pending") {
      return res.status(400).json({
        success: false,
        message:
          "This question has already been answered or closed",
      });
    }

    /*
     * If a question was specifically assigned to
     * another teacher, don't allow this teacher
     * to answer it.
     */
    if (
      question.teacherId &&
      question.teacherId.toString() !==
        teacher._id.toString()
    ) {
      return res.status(403).json({
        success: false,
        message:
          "This question is assigned to another teacher",
      });
    }

    question.teacherId = teacher._id;
    question.answer = answer.trim();
    question.status = "answered";
    question.answeredAt = new Date();

    await question.save();

    const populatedQuestion =
      await Question.findById(question._id)
        .populate(
          "studentId",
          "name email photoURL"
        )
        .populate(
          "teacherId",
          "name email photoURL"
        );

    return res.status(200).json({
      success: true,
      message: "Answer submitted successfully",
      question: populatedQuestion,
    });
  } catch (error) {
    console.error(
      "Answer question error:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Failed to answer question",
    });
  }
};