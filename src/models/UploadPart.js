import mongoose from "mongoose";

/** Pieces of a large file while it is being uploaded. Joined and removed when complete. */
const schema = new mongoose.Schema({
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  uploadId: { type: String, required: true },
  index: { type: Number, required: true },
  data: { type: Buffer, required: true },
  // Abandoned uploads disappear by themselves.
  createdAt: { type: Date, default: Date.now, expires: 3600 },
});
schema.index({ ownerId: 1, uploadId: 1, index: 1 }, { unique: true });
export default mongoose.model("UploadPart", schema);
