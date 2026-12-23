import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;
const schema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: "User", required: true },
    scholarshipId: { type: ObjectId, ref: "Scholarship", required: true },
  },
  { timestamps: true }
);
schema.index({ userId: 1, scholarshipId: 1 }, { unique: true });
export default mongoose.model("ScholarshipReminder", schema);
