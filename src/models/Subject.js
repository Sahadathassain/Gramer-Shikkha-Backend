import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    color: { type: String, default: "green" },
    classLevels: { type: [Number], default: [] },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);
export default mongoose.model("Subject", schema);
