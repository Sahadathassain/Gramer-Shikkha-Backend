import mongoose from "mongoose";

const lessonSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },

    description: {
      type: String,
      default: "",
    },

    classLevel: {
      type: Number,
      required: true,
      min: 1,
      max: 12,
    },

    subject: {
      type: String,
      required: true,
      trim: true,
    },

    chapter: {
      type: String,
      default: "",
      trim: true,
    },

    contentType: {
      type: String,
      enum: ["pdf", "video", "audio", "text"],
      required: true,
    },

    contentUrl: {
      type: String,
      default: "",
    },

    thumbnailUrl: {
      type: String,
      default: "",
    },

    duration: {
      type: Number,
      default: 0,
    },

    board: {
      type: String,
      default: "National Curriculum",
    },

    academicYear: {
      type: String,
      default: "",
    },

    language: {
      type: String,
      default: "Bangla",
    },

    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    // Written lesson text. Also the lightest format to study offline.
    body: { type: String, default: "" },
    subjectSlug: { type: String, default: "" },
    chapterId: { type: mongoose.Schema.Types.ObjectId, ref: "Chapter", default: null },
    files: {
      type: [
        {
          _id: false,
          fileId: { type: mongoose.Schema.Types.ObjectId, ref: "File", required: true },
          kind: String,
          mime: String,
          bytes: Number,
          sha256: String,
        },
      ],
      default: [],
    },
    totalBytes: { type: Number, default: 0 },
    // Raised when content changes, so downloaded copies know they are outdated.
    version: { type: Number, default: 1 },
    reviewNote: { type: String, default: "" },

    status: {
      type: String,
      enum: ["draft", "pending", "published", "rejected"],
      default: "draft",
    },

    isOfflineAvailable: {
      type: Boolean,
      default: false,
    },

    tags: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

lessonSchema.index({ status: 1, classLevel: 1, subjectSlug: 1, createdAt: -1 });
lessonSchema.index({ teacherId: 1, createdAt: -1 });

const Lesson = mongoose.model("Lesson", lessonSchema);

export default Lesson;