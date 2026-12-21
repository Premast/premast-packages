import { hasReadKey } from "../../services/read-key.js";
import { queryContent, getContentItem, publicType, ContentQueryError } from "../../services/content-query.js";
import { revalidate } from "../../services/revalidate.js";

/**
 * Public, read-only content API: what another app (Premast Classic) or
 * a front end reads. Published items of published content types only.
 *
 *   GET /api/public/content-types
 *   GET /api/public/content/:type?page=&limit=&q=&ref=&sort=&locale=&expand=a,b&content=1&where.<field>=
 *   GET /api/public/content/:type/:slug?locale=&expand=&content=0
 *
 * Private fields (and file fields, private by default) are left out.
 * A server holding PREMAST_READ_KEY sends it as `Authorization: Bearer
 * <key>` to get them too — e.g. Classic reading a template's file key
 * to sign its download. Keyed answers are never cached by a CDN;
 * public ones are (60 s fresh, 10 min stale-while-revalidate).
 */

const PUBLIC_CACHE = "public, max-age=0, s-maxage=60, stale-while-revalidate=600";

export { hasReadKey };

function answer(body, { keyed, status = 200 } = {}) {
  return Response.json(body, {
    status,
    headers: keyed
      ? { "Cache-Control": "private, no-store" }
      : { "Cache-Control": status === 200 ? PUBLIC_CACHE : "no-store", "Access-Control-Allow-Origin": "*" },
  });
}

function fail(err, keyed) {
  if (err instanceof ContentQueryError) return answer({ error: err.message }, { keyed, status: err.status });
  throw err;
}

function optionsFrom(searchParams) {
  const where = {};
  for (const [k, v] of searchParams.entries()) {
    if (k.startsWith("where.")) where[k.slice(6)] = v;
  }
  return {
    page: searchParams.get("page"),
    limit: searchParams.get("limit"),
    q: searchParams.get("q") || "",
    ref: searchParams.get("ref") || undefined,
    sort: searchParams.get("sort") || undefined,
    locale: searchParams.get("locale") || undefined,
    expand: searchParams.get("expand") || "",
    where,
  };
}

export async function listPublicContentTypes(request, _params, { connectDB, models }) {
  const keyed = hasReadKey(request);
  await connectDB();
  const types = await models.ContentType.find({ published: true }).sort({ name: 1 }).lean();
  return answer({ data: types.map((t) => publicType(t, { includePrivate: keyed })) }, { keyed });
}

export async function listPublicContent(request, params, { connectDB, models }) {
  const keyed = hasReadKey(request);
  await connectDB();
  const { searchParams } = new URL(request.url);
  try {
    const result = await queryContent(models, {
      ...optionsFrom(searchParams),
      type: params.type,
      includeContent: searchParams.get("content") === "1",
      includePrivate: keyed,
      requirePublishedType: true,
    });
    return answer(result, { keyed });
  } catch (err) {
    return fail(err, keyed);
  }
}

export async function getPublicContent(request, params, { connectDB, models }) {
  const keyed = hasReadKey(request);
  await connectDB();
  const { searchParams } = new URL(request.url);
  try {
    const result = await getContentItem(models, {
      type: params.type,
      slug: params.slug,
      locale: searchParams.get("locale") || undefined,
      expand: searchParams.get("expand") || "",
      includeContent: searchParams.get("content") !== "0",
      includePrivate: keyed,
      requirePublishedType: true,
    });
    if (!result) return answer({ error: "not found" }, { keyed, status: 404 });
    return answer(result, { keyed });
  } catch (err) {
    return fail(err, keyed);
  }
}

/**
 * POST /api/revalidate  { paths?: ["/x"], all?: true }
 * "Refresh the live site": revalidates the given paths, or every page
 * (all), and tells PREMAST_REVALIDATE_WEBHOOK. Editors and admins.
 */
export async function revalidateSite(request) {
  let body = {};
  try {
    body = await request.json();
  } catch { /* empty body = everything */ }
  const paths = Array.isArray(body.paths) ? body.paths.filter((p) => typeof p === "string").slice(0, 200) : [];
  const all = body.all === true || paths.length === 0;
  await revalidate({
    paths,
    tags: all ? ["premast:content", "premast:pages", "premast:globals"] : [],
    layout: all,
    reason: "refresh from the admin",
  });
  return Response.json({ ok: true, all, paths });
}
