import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;
const schema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true },
    lessonId: { type: ObjectId, ref: "Lesson", required: true },
    percent: { type: Number, default: 0, min: 0, max: 100 },
    position: { type: Number, default: 0 },
    completedAt: Date,
    lastStudiedAt: Date,
    // Dates (Asia/Dhaka) on which the student studied this lesson.
    days: { type: [String], default: [] },
  },
  { timestamps: true }
);
schema.index({ userId: 1, lessonId: 1 }, { unique: true });
export default mongoose.model("Progress", schema);
