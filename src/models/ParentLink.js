import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;
const schema = new mongoose.Schema(
  {
    parentId: { type: ObjectId, ref: "User", required: true },
    studentId: { type: ObjectId, ref: "User", required: true, index: true },
  },
  { timestamps: true }
);
schema.index({ parentId: 1, studentId: 1 }, { unique: true });
export default mongoose.model("ParentLink", schema);
