import mongoose from "mongoose";

const question = new mongoose.Schema({
  text: { type: String, required: true, trim: true },
  options: { type: [String], required: true },
  correctIndex: { type: Number, required: true, min: 0 },
  explanation: { type: String, default: "", trim: true },
});

const schema = new mongoose.Schema(
  {
    lessonId: { type: mongoose.Schema.Types.ObjectId, ref: "Lesson", required: true, unique: true },
    title: { type: String, required: true, trim: true },
    questions: { type: [question], required: true },
    version: { type: Number, default: 1 },
    status: { type: String, enum: ["pending", "published", "rejected"], default: "pending", index: true },
    reviewNote: { type: String, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    // Earlier versions, so an attempt made offline is scored against what the student saw.
    history: {
      type: [{ _id: false, version: Number, questions: [question] }],
      default: [],
      select: false,
    },
  },
  { timestamps: true }
);
export default mongoose.model("Quiz", schema);
