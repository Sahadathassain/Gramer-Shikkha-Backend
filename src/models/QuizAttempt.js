import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;
const schema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true },
    quizId: { type: ObjectId, ref: "Quiz", required: true },
    lessonId: { type: ObjectId, ref: "Lesson", required: true },
    quizVersion: { type: Number, required: true },
    answers: [{ _id: false, questionId: ObjectId, selected: Number }],
    correct: { type: Number, required: true },
    total: { type: Number, required: true },
    clientId: { type: String, required: true },
    takenAt: { type: Date, required: true },
  },
  { timestamps: true }
);
schema.index({ userId: 1, clientId: 1 }, { unique: true });
schema.index({ userId: 1, takenAt: -1 });
export default mongoose.model("QuizAttempt", schema);
