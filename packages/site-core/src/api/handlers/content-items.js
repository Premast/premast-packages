import mongoose from "mongoose";
import * as contentSave from "../../services/content-save.js";
import { revalidateAfterContentItemSave } from "../../services/revalidate.js";

const SORTS = {
  updated: { updatedAt: -1, _id: -1 },
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  title: { title: 1, _id: 1 },
};

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 0-100 from the SEO plugin's root props (same checks the admin list used). */
export function seoScoreOf(content) {
  try {
    const parsed = JSON.parse(content || "{}");
    const root = parsed?.root?.props || {};
    const checks = [
      Boolean(root.metaTitle),
      Boolean(root.metaDescription),
      Boolean(root.ogImage),
      root.noIndex !== "true" && root.noIndex !== true,
    ];
    return Math.round((checks.filter(Boolean).length / checks.length) * 100);
  } catch {
    return 0;
  }
}

/**
 * GET /api/content-items
 *
 *   ?contentType=<id> | ?type=<slug>   one content type
 *   ?published=true|false  ?locale=en
 *   ?q=<text>     title, slug and the type's searchable fields
 *   ?ref=<id>     items whose relation fields point at this item
 *   ?ids=a,b      only these items
 *   ?sort=updated|newest|oldest|title
 *   ?page=1&limit=50
 *
 * With `limit`, answers one page: { data, total, page, limit, counts }
 * where items carry `seoScore` instead of their (large) Puck content,
 * and counts = { all, published, draft } for the same search. Without
 * `limit` it answers every matching item in full, as before.
 */
export async function listContentItems(request, _params, { connectDB }) {
  await connectDB();
  const { ContentItem } = (await import("../../db/models/ContentItem.js"));
  const { ContentType } = (await import("../../db/models/ContentType.js"));
  const { searchParams } = new URL(request.url);
  const filter = {};

  let type = null;
  const contentType = searchParams.get("contentType");
  const typeSlug = searchParams.get("type");
  if (contentType && mongoose.isValidObjectId(contentType)) {
    filter.contentType = contentType;
    type = await ContentType.findById(contentType, { fields: 1 }).lean();
  } else if (typeSlug) {
    type = await ContentType.findOne({ slug: typeSlug }, { fields: 1 }).lean();
    if (!type) return Response.json({ error: `no content type "${typeSlug}"` }, { status: 404 });
    filter.contentType = type._id;
  }

  // Optional locale filter so the admin list view can scope to one
  // language at a time. Mirrors the behavior of /api/pages?locale=ar.
  const locale = searchParams.get("locale");
  if (locale) filter.locale = locale;

  // ?ids=a,b,c — these items only (the admin list looks up the titles
  // of related items this way, one request per page).
  const ids = (searchParams.get("ids") || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (ids.length) {
    if (ids.length > 200 || !ids.every((x) => mongoose.isValidObjectId(x))) {
      return Response.json({ error: "ids must be up to 200 item ids" }, { status: 400 });
    }
    filter._id = { $in: ids };
  }

  const ref = searchParams.get("ref");
  if (ref) {
    if (!mongoose.isValidObjectId(ref)) {
      return Response.json({ error: "invalid ref id" }, { status: 400 });
    }
    filter.refs = new mongoose.Types.ObjectId(ref);
  }

  const q = (searchParams.get("q") || "").trim().slice(0, 100);
  if (q) {
    const rx = { $regex: escapeRegex(q), $options: "i" };
    const or = [{ title: rx }, { slug: rx }];
    for (const def of type?.fields ?? []) {
      if (def.searchable) or.push({ [`data.${def.name}`]: rx });
    }
    filter.$or = or;
  }

  const statusFilter = {};
  const published = searchParams.get("published");
  if (published === "true") statusFilter.published = true;
  if (published === "false") statusFilter.published = false;

  const sort = SORTS[searchParams.get("sort")] ?? SORTS.updated;
  const limitParam = searchParams.get("limit");

  if (limitParam === null) {
    const items = await ContentItem.find({ ...filter, ...statusFilter })
      .sort(sort)
      .populate("contentType", "name slug urlPrefix")
      .lean();
    return Response.json({ data: items });
  }

  const limit = Math.min(Math.max(parseInt(limitParam, 10) || 50, 1), 200);
  const page = Math.max(parseInt(searchParams.get("page"), 10) || 1, 1);
  const [items, total, all, live] = await Promise.all([
    ContentItem.find({ ...filter, ...statusFilter })
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("contentType", "name slug urlPrefix")
      .lean(),
    ContentItem.countDocuments({ ...filter, ...statusFilter }),
    ContentItem.countDocuments(filter),
    ContentItem.countDocuments({ ...filter, published: true }),
  ]);

  const data = items.map(({ content, ...rest }) => ({ ...rest, seoScore: seoScoreOf(content) }));
  return Response.json({
    data,
    total,
    page,
    limit,
    counts: { all, published: live, draft: all - live },
  });
}

export async function createContentItem(request, _params, { connectDB, hooks, models }) {
  await connectDB();
  const body = await request.json();
  const { title, slug, contentType, content, metadata, data, locale, translationGroupId } = body;

  if (!title || !slug || !contentType) {
    return Response.json({ error: "title, slug, and contentType are required" }, { status: 400 });
  }

  if (!mongoose.isValidObjectId(contentType)) {
    return Response.json({ error: "invalid contentType id" }, { status: 400 });
  }

  try {
    // Build the initial doc; the save path runs beforeContentItemSave
    // hooks (e.g. i18n) on it, then afterContentItemSave hooks.
    const initial = {
      title,
      slug,
      contentType,
      content: content ?? "",
      metadata: metadata ?? {},
      ...(data !== undefined ? { data } : {}),
      published: Boolean(body.published),
      ...(locale !== undefined ? { locale } : {}),
      ...(translationGroupId !== undefined ? { translationGroupId } : {}),
    };
    const doc = await contentSave.createContentItem(initial, { hooks, models });
    return Response.json({ data: doc }, { status: 201 });
  } catch (err) {
    if (err.code === 11000) {
      return Response.json({ error: "slug already exists for this content type and locale" }, { status: 409 });
    }
    throw err;
  }
}

export async function getContentItem(_request, params, { connectDB }) {
  if (!mongoose.isValidObjectId(params.id)) {
    return Response.json({ error: "invalid content item id" }, { status: 400 });
  }
  await connectDB();
  const { ContentItem } = (await import("../../db/models/ContentItem.js"));
  const doc = await ContentItem.findById(params.id)
    .populate("contentType", "name slug urlPrefix fields editor")
    .lean();
  if (!doc) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ data: doc });
}

export async function patchContentItem(request, params, { connectDB, hooks, models }) {
  if (!mongoose.isValidObjectId(params.id)) {
    return Response.json({ error: "invalid content item id" }, { status: 400 });
  }
  await connectDB();
  const body = await request.json();
  const allowed = ["title", "slug", "content", "metadata", "data", "published", "locale", "translationGroupId"];
  const update = {};
  for (const key of allowed) {
    if (key in body) {
      if (key === "slug" && typeof body.slug === "string") {
        update.slug = body.slug.trim().toLowerCase();
      } else if (key === "published") {
        update.published = Boolean(body.published);
      } else {
        update[key] = body[key];
      }
    }
  }

  if (Object.keys(update).length === 0) {
    return Response.json({ error: "no valid fields to update" }, { status: 400 });
  }

  try {
    const doc = await contentSave.updateContentItem(params.id, update, { hooks, models });
    if (!doc) return Response.json({ error: "not found" }, { status: 404 });
    return Response.json({ data: doc });
  } catch (err) {
    if (err.code === 11000) {
      return Response.json({ error: "slug already exists for this content type and locale" }, { status: 409 });
    }
    throw err;
  }
}

export async function deleteContentItem(_request, params, { connectDB }) {
  if (!mongoose.isValidObjectId(params.id)) {
    return Response.json({ error: "invalid content item id" }, { status: 400 });
  }
  await connectDB();
  const { ContentItem } = (await import("../../db/models/ContentItem.js"));
  const deleted = await ContentItem.findByIdAndDelete(params.id).lean();
  if (!deleted) return Response.json({ error: "not found" }, { status: 404 });
  const { ContentType } = (await import("../../db/models/ContentType.js"));
  const contentType = await ContentType.findById(deleted.contentType).lean();
  await revalidateAfterContentItemSave({ contentItem: deleted, contentType });
  return Response.json({ data: deleted });
}
