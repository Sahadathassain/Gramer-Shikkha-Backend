import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    firebaseUid: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      default: "",
      lowercase: true,
      trim: true,
    },

    // Whether Firebase confirmed that this person owns the address.
    emailVerified: { type: Boolean, default: false },

    photoURL: {
      type: String,
      default: "",
    },

    role: {
      type: String,
      enum: ["student", "parent", "teacher", "admin"],
      required: true,
    },

    phone: {
      type: String,
      default: "",
    },

    classLevel: { type: Number, min: 1, max: 12, default: null },
    upazila: { type: String, default: "" },
    isActive: { type: Boolean, default: true },

    district: {
      type: String,
      default: "",
    },

    /*
    |--------------------------------------------------------------------------
    | Teacher Information
    |--------------------------------------------------------------------------
    */

    subjects: {
      type: [String],
      default: [],
    },

    classes: {
      type: [String],
      default: [],
    },

    experience: {
      type: String,
      default: "",
    },

    availability: {
      type: String,
      enum: ["available", "unavailable"],
      default: "available",
    },

    /*
    |--------------------------------------------------------------------------
    | Account Verification
    |--------------------------------------------------------------------------
    */

    verificationStatus: {
      type: String,
      enum: ["pending", "verified", "rejected"],
      default: "pending",
    },
  },
  {
    timestamps: true,
  }
);

userSchema.index({ role: 1, verificationStatus: 1, createdAt: -1 });

const User = mongoose.model("User", userSchema);

export default User;