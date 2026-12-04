import { publicData, isObjectIdString } from "./content-fields.js";

/**
 * Read published content the way a website or another app needs it:
 * one content type's items, paged, searchable, filtered by a related
 * item or a field value, with relations expanded on request.
 *
 * The public read API (/api/public/...) answers with this, and a site's
 * own server components can call it directly (see content-cache.js
 * for a cached version that save-time revalidation keeps fresh).
 *
 * Items are always `published: true`. Private fields (and every file
 * field, private by default) are left out unless `includePrivate` —
 * the API grants that only to a request carrying PREMAST_READ_KEY.
 *
 * No JSX, no mongoose import: `models` is the site's registered model
 * map (siteConfig.getModels()).
 */

const SORTS = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  updated: { updatedAt: -1, _id: -1 },
  title: { title: 1, _id: 1 },
};
const MAX_LIMIT = 100;

export class ContentQueryError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseContent(content) {
  try {
    const parsed = JSON.parse(content || "");
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function itemPath(type, item) {
  return `${type?.urlPrefix || ""}/${item.slug}`;
}

/** The SEO values the SEO plugin keeps in the Puck root props. */
function seoOf(puck) {
  const p = puck?.root?.props || {};
  const seo = {};
  if (p.metaTitle) seo.title = p.metaTitle;
  if (p.metaDescription) seo.description = p.metaDescription;
  if (p.ogImage) seo.image = p.ogImage;
  if (p.canonicalUrl) seo.canonical = p.canonicalUrl;
  if (p.noIndex === true || p.noIndex === "true") seo.noIndex = true;
  return seo;
}

/** A content type as the public sees it: its public fields only. */
export function publicType(type, { includePrivate = false } = {}) {
  return {
    slug: type.slug,
    name: type.name,
    urlPrefix: type.urlPrefix,
    description: type.description || "",
    editor: type.editor || "blocks",
    fields: (type.fields || [])
      .filter((f) => includePrivate || !f.private)
      .map(({ name, label, type: t, options, to, multiple, subfields, private: priv }) => ({
        name,
        label,
        type: t,
        ...(options ? { options } : {}),
        ...(to ? { to } : {}),
        ...(multiple ? { multiple } : {}),
        ...(subfields ? { subfields } : {}),
        ...(priv ? { private: true } : {}),
      })),
  };
}

function shapeItem(item, type, { includePrivate, includeContent }) {
  const puck = parseContent(item.content);
  const data = includePrivate ? { ...(item.data || {}) } : publicData(type.fields || [], item.data || {});
  // Only fields the type still has.
  if (includePrivate) {
    const known = new Set((type.fields || []).map((f) => f.name));
    for (const k of Object.keys(data)) if (!known.has(k)) delete data[k];
  }
  const out = {
    id: String(item._id),
    title: item.title,
    slug: item.slug,
    path: itemPath(type, item),
    locale: item.locale ?? null,
    data,
    seo: seoOf(puck),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
  if (includeContent) out.content = puck;
  return out;
}

async function findType(models, typeSlug, { requirePublished }) {
  const type = await models.ContentType.findOne({ slug: String(typeSlug || "") }).lean();
  if (!type || (requirePublished && !type.published)) {
    throw new ContentQueryError(`no published content type "${typeSlug}"`, 404);
  }
  return type;
}

/**
 * Replace the ids in the requested relation fields with the related
 * published items ({ id, title, slug, path, data }), in one query per
 * related type. Ids of drafts or deleted items are dropped.
 */
async function expandRelations(models, type, items, expand, { includePrivate }) {
  const defs = (type.fields || []).filter((f) => f.type === "relation" && expand.includes(f.name));
  if (!defs.length || !items.length) return;
  for (const def of defs) {
    if (def.private && !includePrivate) continue;
    const target = await models.ContentType.findOne({ slug: def.to }).lean();
    if (!target) continue;
    const ids = new Set();
    for (const it of items) {
      const v = it.data[def.name];
      for (const id of Array.isArray(v) ? v : v ? [v] : []) ids.add(String(id));
    }
    if (!ids.size) continue;
    const related = await models.ContentItem.find({
      _id: { $in: [...ids] },
      contentType: target._id,
      published: true,
    }).lean();
    const byId = new Map(
      related.map((r) => {
        const shaped = shapeItem(r, target, { includePrivate, includeContent: false });
        return [shaped.id, { id: shaped.id, title: shaped.title, slug: shaped.slug, path: shaped.path, data: shaped.data }];
      }),
    );
    for (const it of items) {
      const v = it.data[def.name];
      if (v === undefined) continue;
      it.data[def.name] = Array.isArray(v)
        ? v.map((id) => byId.get(String(id))).filter(Boolean)
        : byId.get(String(v)) ?? null;
    }
  }
}

/** Filter on simple field values: { level: "Expert", views: "10" }. */
function fieldFilters(type, filters, { includePrivate }) {
  const out = {};
  for (const [name, raw] of Object.entries(filters || {})) {
    const def = (type.fields || []).find((f) => f.name === name);
    if (!def) throw new ContentQueryError(`unknown field "${name}" to filter on`);
    if (def.private && !includePrivate) throw new ContentQueryError(`unknown field "${name}" to filter on`);
    if (def.type === "number") {
      const n = Number(raw);
      if (!Number.isFinite(n)) throw new ContentQueryError(`${name} must be a number`);
      out[`data.${name}`] = n;
    } else if (def.type === "boolean") {
      out[`data.${name}`] = raw === true || raw === "true";
    } else if (["text", "select", "list"].includes(def.type)) {
      out[`data.${name}`] = String(raw);
    } else if (def.type === "relation") {
      if (!isObjectIdString(String(raw))) throw new ContentQueryError(`${name} must be an item id`);
      out[`data.${name}`] = String(raw);
    } else {
      throw new ContentQueryError(`cannot filter on ${def.type} field "${name}"`);
    }
  }
  return out;
}

/**
 * List one content type's published items.
 *
 *   queryContent(models, {
 *     type: "templates",        // content type slug
 *     page: 1, limit: 20,       // limit ≤ 100
 *     q: "golf",                // title, slug, searchable fields
 *     ref: "<id>",              // items related to this item (any relation field)
 *     where: { level: "Expert" },
 *     sort: "newest" | "oldest" | "updated" | "title",
 *     locale: "en",
 *     expand: ["category"],     // relation fields to expand
 *     includeContent: false,    // the Puck content too
 *     includePrivate: false,
 *     requirePublishedType: false,
 *   }) → { type, data, total, page, limit, pages }
 */
export async function queryContent(models, opts = {}) {
  const {
    type: typeSlug,
    q,
    ref,
    where,
    sort = "newest",
    locale,
    expand = [],
    includeContent = false,
    includePrivate = false,
    requirePublishedType = false,
  } = opts;
  const type = await findType(models, typeSlug, { requirePublished: requirePublishedType });

  const limit = Math.min(Math.max(parseInt(opts.limit, 10) || 20, 1), MAX_LIMIT);
  const page = Math.max(parseInt(opts.page, 10) || 1, 1);

  const filter = { contentType: type._id, published: true, ...fieldFilters(type, where, { includePrivate }) };
  if (locale) filter.locale = String(locale);
  if (ref) {
    if (!isObjectIdString(String(ref))) throw new ContentQueryError("ref must be an item id");
    filter.refs = String(ref);
  }
  const text = String(q || "").trim().slice(0, 100);
  if (text) {
    const rx = { $regex: escapeRegex(text), $options: "i" };
    filter.$or = [{ title: rx }, { slug: rx }];
    for (const def of type.fields || []) {
      if (def.searchable && (includePrivate || !def.private)) filter.$or.push({ [`data.${def.name}`]: rx });
    }
  }

  // `content` is read even when not returned: the SEO values live in
  // its root props.
  const [rows, total] = await Promise.all([
    models.ContentItem.find(filter)
      .sort(SORTS[sort] ?? SORTS.newest)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    models.ContentItem.countDocuments(filter),
  ]);
  const data = rows.map((r) => shapeItem(r, type, { includePrivate, includeContent }));
  await expandRelations(models, type, data, normalizeList(expand), { includePrivate });
  return {
    type: publicType(type, { includePrivate }),
    data,
    total,
    page,
    limit,
    pages: Math.max(1, Math.ceil(total / limit)),
  };
}

/** One published item by its slug (and locale), or null. */
export async function getContentItem(models, opts = {}) {
  const { type: typeSlug, slug, locale, expand = [], includeContent = true, includePrivate = false, requirePublishedType = false } = opts;
  const type = await findType(models, typeSlug, { requirePublished: requirePublishedType });
  const filter = { contentType: type._id, slug: String(slug || "").toLowerCase(), published: true };
  if (locale) filter.locale = String(locale);
  const row = await models.ContentItem.findOne(filter).lean();
  if (!row) return null;
  const item = shapeItem(row, type, { includePrivate, includeContent });
  await expandRelations(models, type, [item], normalizeList(expand), { includePrivate });
  return { type: publicType(type, { includePrivate }), data: item };
}

function normalizeList(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v.map(String);
  return String(v).split(",").map((s) => s.trim()).filter(Boolean);
}
