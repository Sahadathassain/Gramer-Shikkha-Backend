import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    purpose: { type: String, enum: ["lesson", "question"], required: true },
    kind: { type: String, enum: ["pdf", "image", "audio", "video"], required: true },
    mime: { type: String, required: true },
    bytes: { type: Number, required: true },
    sha256: { type: String, required: true },
    storageKey: { type: String, required: true, unique: true },
    originalName: { type: String, default: "" },
    // The lesson or question this file belongs to, once attached.
    parentId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
  },
  { timestamps: true }
);
export default mongoose.model("File", schema);
