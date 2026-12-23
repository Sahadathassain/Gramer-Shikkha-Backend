import mongoose from "mongoose";

const text = { type: String, default: "", trim: true };
const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ["library", "school", "digital-center", "ngo-center", "computer-lab", "study-space"],
      required: true,
    },
    district: { type: String, required: true, trim: true, index: true },
    upazila: text,
    union: text,
    address: text,
    facilities: { type: [String], default: [] },
    openingHours: text,
    contact: text,
    verificationStatus: { type: String, enum: ["unverified", "verified"], default: "unverified" },
    status: { type: String, enum: ["draft", "published"], default: "published", index: true },
  },
  { timestamps: true }
);
export default mongoose.model("LearningCenter", schema);
