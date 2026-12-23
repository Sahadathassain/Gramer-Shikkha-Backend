import mongoose from "mongoose";

const scholarshipSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },

    description: {
      type: String,
      required: true,
      trim: true,
    },

    provider: {
      type: String,
      required: true,
      trim: true,
    },

    category: {
      type: String,
      enum: [
        "merit",
        "need-based",
        "girl-student",
        "education-support",
        "general",
      ],
      default: "general",
    },

    amount: {
      type: Number,
      default: 0,
      min: 0,
    },

    amountType: {
      type: String,
      enum: [
        "one-time",
        "monthly",
        "yearly",
        "full-support",
      ],
      default: "one-time",
    },

    eligibleClasses: {
      type: [Number],
      default: [],
    },

    eligibleDistricts: {
      type: [String],
      default: [],
    },

    eligibility: {
      type: [String],
      default: [],
    },

    deadline: {
      type: Date,
      default: null,
    },

    applicationUrl: {
      type: String,
      default: "",
      trim: true,
    },

    contactInfo: {
      type: String,
      default: "",
      trim: true,
    },

    imageUrl: {
      type: String,
      default: "",
      trim: true,
    },

    status: {
      type: String,
      enum: [
        "draft",
        "published",
        "closed",
      ],
      default: "draft",
    },

    applicationMethod: { type: String, default: "", trim: true },
    // Where an administrator confirmed the details.
    sourceUrl: { type: String, default: "", trim: true },
    verificationStatus: { type: String, enum: ["unverified", "verified"], default: "unverified" },
    verifiedAt: { type: Date, default: null },

    isFeatured: {
      type: Boolean,
      default: false,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

scholarshipSchema.index({ status: 1, deadline: 1 });

const Scholarship = mongoose.model(
  "Scholarship",
  scholarshipSchema
);

export default Scholarship;