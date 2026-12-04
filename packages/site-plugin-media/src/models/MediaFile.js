import mongoose from "mongoose";

const mediaFileSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    // Public URL; empty for a private file, which is only handed out
    // through short-lived signed links (GET /api/media/signed-url).
    url: { type: String, default: "" },
    private: { type: Boolean, default: false, index: true },
    filename: { type: String, default: "" },
    mime: { type: String, default: "" },
    size: { type: Number, default: 0 },
    width: { type: Number, default: null },
    height: { type: Number, default: null },
    alt: { type: String, default: "" },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

mediaFileSchema.index({ createdAt: -1 });

export { mediaFileSchema };
