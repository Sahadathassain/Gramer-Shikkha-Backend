import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;
const schema = new mongoose.Schema(
  {
    reporterId: { type: ObjectId, ref: "User", required: true },
    targetType: { type: String, enum: ["question", "lesson", "tutor"], required: true },
    targetId: { type: ObjectId, required: true },
    reason: { type: String, required: true, trim: true },
    status: { type: String, enum: ["open", "resolved"], default: "open", index: true },
  },
  { timestamps: true }
);
schema.index({ reporterId: 1, targetType: 1, targetId: 1 }, { unique: true });
export default mongoose.model("Report", schema);
