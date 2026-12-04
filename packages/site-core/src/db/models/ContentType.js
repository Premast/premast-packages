import mongoose from "mongoose";

const contentTypeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    },
    urlPrefix: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: [/^\/[a-z0-9]+(?:[/-][a-z0-9]+)*$/, "URL prefix must start with / and contain only lowercase letters, numbers, and hyphens (e.g. /blog)"],
    },
    templateContent: { type: String, default: "" },
    // Typed fields for this type's items (see services/content-fields.js).
    // Their values live in ContentItem.data.
    fields: { type: [mongoose.Schema.Types.Mixed], default: [] },
    // "blocks": items are edited as Puck pages (the default).
    // "fields": items are data the site lays out — edited as a form.
    editor: { type: String, enum: ["blocks", "fields"], default: "blocks" },
    description: { type: String, default: "" },
    published: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const ContentType =
  mongoose.models.ContentType ?? mongoose.model("ContentType", contentTypeSchema);
