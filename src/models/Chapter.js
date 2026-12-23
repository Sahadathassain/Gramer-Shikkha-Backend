import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    subjectSlug: { type: String, required: true },
    classLevel: { type: Number, required: true, min: 1, max: 12 },
    title: { type: String, required: true, trim: true },
    order: { type: Number, required: true, min: 1 },
  },
  { timestamps: true }
);
schema.index({ subjectSlug: 1, classLevel: 1, order: 1 }, { unique: true });
export default mongoose.model("Chapter", schema);
