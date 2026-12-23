import mongoose from "mongoose";

const tutorProfileSchema = new mongoose.Schema(
  {
    // Linked Firebase/MongoDB user
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },

    // Tutor basic information
    name: {
      type: String,
      required: true,
      trim: true,
    },

    photoURL: {
      type: String,
      default: "",
      trim: true,
    },

    bio: {
      type: String,
      default: "",
      trim: true,
    },

    // Contact
    phone: {
      type: String,
      default: "",
      trim: true,
    },

    email: {
      type: String,
      default: "",
      lowercase: true,
      trim: true,
    },

    // Location
    district: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },

    upazila: {
      type: String,
      default: "",
      trim: true,
    },

    area: {
      type: String,
      default: "",
      trim: true,
    },

    address: {
      type: String,
      default: "",
      trim: true,
    },

    // Teaching information
    subjects: {
      type: [String],
      default: [],
    },

    classLevels: {
      type: [Number],
      default: [],
    },

    medium: {
      type: String,
      enum: ["Bangla", "English", "Both"],
      default: "Bangla",
    },

    teachingMode: {
      type: [String],
      enum: ["home", "center", "online"],
      default: ["home"],
    },

    // Experience
    experienceYears: {
      type: Number,
      default: 0,
      min: 0,
    },

    qualification: {
      type: String,
      default: "",
      trim: true,
    },

    institution: {
      type: String,
      default: "",
      trim: true,
    },

    // Teaching center information
    centerName: {
      type: String,
      default: "",
      trim: true,
    },

    // Availability
    availableDays: {
      type: [String],
      default: [],
    },

    availableTime: {
      type: String,
      default: "",
      trim: true,
    },

    // Fee information
    monthlyFee: {
      type: Number,
      default: 0,
      min: 0,
    },

    feeNote: {
      type: String,
      default: "",
      trim: true,
    },

    gender: { type: String, enum: ["", "female", "male"], default: "" },
    supportType: { type: String, enum: ["free", "paid", "both"], default: "paid" },

    // Verification
    verificationStatus: {
      type: String,
      enum: ["pending", "verified", "rejected"],
      default: "pending",
      index: true,
    },

    verifiedAt: {
      type: Date,
      default: null,
    },

    // Profile visibility
    status: {
      type: String,
      enum: ["draft", "published", "suspended"],
      default: "draft",
      index: true,
    },

    // Featured tutor
    isFeatured: {
      type: Boolean,
      default: false,
    },

    // Admin notes
    adminNote: {
      type: String,
      default: "",
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

const TutorProfile = mongoose.model(
  "TutorProfile",
  tutorProfileSchema
);

export default TutorProfile;