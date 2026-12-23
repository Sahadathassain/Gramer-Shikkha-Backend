import mongoose from "mongoose";

const questionSchema = new mongoose.Schema(
  {
    // যে student প্রশ্ন করেছে
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    // যে teacher-এর কাছে প্রশ্ন করা হয়েছে
    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },

    // প্রশ্নের বিষয়
    subject: {
      type: String,
      required: true,
      trim: true,
    },

    // Student-এর class
    classLevel: {
      type: String,
      required: true,
      trim: true,
    },

    // মূল প্রশ্ন
    question: {
      type: String,
      required: true,
      trim: true,
    },

    // Teacher-এর উত্তর
    answer: {
      type: String,
      default: "",
      trim: true,
    },

    // প্রশ্নের বর্তমান অবস্থা
    status: {
      type: String,
      enum: ["pending", "answered", "closed"],
      default: "pending",
      index: true,
    },

    chapter: { type: String, default: "", trim: true },
    lessonId: { type: mongoose.Schema.Types.ObjectId, ref: "Lesson", default: null },
    attachments: [{ _id: false, fileId: mongoose.Schema.Types.ObjectId, kind: String, mime: String }],
    answerAttachments: [{ _id: false, fileId: mongoose.Schema.Types.ObjectId, kind: String, mime: String }],
    isHidden: { type: Boolean, default: false },
    // Set by the device, so a question sent twice after reconnecting is stored once.
    clientId: { type: String },

    // কখন উত্তর দেওয়া হয়েছে
    answeredAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

questionSchema.index({ status: 1, teacherId: 1, createdAt: 1 });
questionSchema.index(
  { studentId: 1, clientId: 1 },
  { unique: true, partialFilterExpression: { clientId: { $type: "string" } } }
);

const Question = mongoose.model(
  "Question",
  questionSchema
);

export default Question;