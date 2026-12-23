import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;
const schema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true },
    lessonId: { type: ObjectId, ref: "Lesson", required: true },
  },
  { timestamps: true }
);
schema.index({ userId: 1, lessonId: 1 }, { unique: true });
export default mongoose.model("SavedLesson", schema);
