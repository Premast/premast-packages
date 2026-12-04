/**
 * Keep cached pages fresh after a save ("ISR + rebuild on save").
 *
 * A site that renders CMS content with ISR (`export const revalidate`)
 * or reads it through content-cache.js gets the changed paths and
 * tags revalidated right after an admin or MCP save, so a change is
 * live within seconds instead of waiting out the cache time.
 *
 * Tags: "premast:content" (every content item), "premast:type:<slug>"
 * (one content type), "premast:pages", "premast:globals".
 *
 * Optionally a save also POSTs { paths, tags, reason } to each URL in
 * PREMAST_REVALIDATE_WEBHOOK (comma-separated) — for a front end that
 * runs elsewhere (another app reading the public API). When
 * PREMAST_REVALIDATE_SECRET is set it goes as `Authorization: Bearer`.
 *
 * Never throws: outside a Next.js request (the MCP stdio server, a
 * script) next/cache isn't usable and it quietly does nothing there.
 */

export const TAGS = {
  content: "premast:content",
  pages: "premast:pages",
  globals: "premast:globals",
  type: (slug) => `premast:type:${slug}`,
};

let nextCache;
async function loadNextCache() {
  if (nextCache !== undefined) return nextCache;
  try {
    nextCache = await import("next/cache");
  } catch {
    nextCache = null;
  }
  return nextCache;
}

export async function revalidate({ paths = [], tags = [], layout = false, reason = "" } = {}) {
  const uniquePaths = [...new Set(paths.filter((p) => typeof p === "string" && p.startsWith("/")))];
  const uniqueTags = [...new Set(tags.filter(Boolean))];
  const cache = await loadNextCache();
  if (cache) {
    for (const tag of uniqueTags) {
      try {
        // Next 16 takes a cache-life profile; { expire: 0 } expires it
        // now, so the next request renders fresh. Next 15 ignores it.
        cache.revalidateTag(tag, { expire: 0 });
      } catch { /* not in a request scope */ }
    }
    for (const p of uniquePaths) {
      try {
        cache.revalidatePath(p);
      } catch { /* not in a request scope */ }
    }
    if (layout) {
      try {
        cache.revalidatePath("/", "layout");
      } catch { /* not in a request scope */ }
    }
  }
  await notifyWebhooks({ paths: uniquePaths, tags: uniqueTags, all: Boolean(layout), reason });
}

async function notifyWebhooks(body) {
  const urls = String(process.env.PREMAST_REVALIDATE_WEBHOOK || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!urls.length) return;
  const headers = { "Content-Type": "application/json" };
  if (process.env.PREMAST_REVALIDATE_SECRET) {
    headers.Authorization = `Bearer ${process.env.PREMAST_REVALIDATE_SECRET}`;
  }
  await Promise.all(
    urls.map(async (url) => {
      try {
        await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify({ ...body, at: new Date().toISOString() }),
          signal: AbortSignal.timeout(5000),
        });
      } catch (err) {
        console.error(`[premast] revalidate webhook ${url} failed:`, err?.message || err);
      }
    }),
  );
}

function pagePath(slug) {
  return slug === "home" ? "/" : `/${slug}`;
}

/** afterPageSave core hook. */
export async function revalidateAfterPageSave({ page, oldDoc }) {
  if (!page) return;
  const paths = [pagePath(page.slug)];
  if (oldDoc?.slug && oldDoc.slug !== page.slug) paths.push(pagePath(oldDoc.slug));
  if (page.locale) paths.push(...paths.map((p) => `/${page.locale}${p === "/" ? "" : p}`));
  await revalidate({ paths: [...paths, "/sitemap.xml"], tags: [TAGS.pages], reason: "page saved" });
}

/** afterContentItemSave core hook. */
export async function revalidateAfterContentItemSave({ contentItem, oldDoc, contentType }) {
  if (!contentItem) return;
  const prefix = contentType?.urlPrefix || "";
  const paths = [`${prefix}/${contentItem.slug}`];
  if (prefix) paths.push(prefix);
  if (oldDoc?.slug && oldDoc.slug !== contentItem.slug) paths.push(`${prefix}/${oldDoc.slug}`);
  if (contentItem.locale) paths.push(...paths.map((p) => `/${contentItem.locale}${p}`));
  const tags = [TAGS.content];
  if (contentType?.slug) tags.push(TAGS.type(contentType.slug));
  await revalidate({ paths: [...paths, "/sitemap.xml"], tags, reason: "content item saved" });
}

/** afterGlobalSave core hook: header/footer show on every page. */
export async function revalidateAfterGlobalSave() {
  await revalidate({ tags: [TAGS.globals], layout: true, reason: "global saved" });
}
