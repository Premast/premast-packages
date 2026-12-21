import { unstable_cache } from "next/cache";
import { queryContent, getContentItem } from "./content-query.js";
import { TAGS } from "./revalidate.js";

/**
 * Cached reads of published content for a site's server components
 * (ISR). Each read is tagged "premast:content" and
 * "premast:type:<slug>", which the core save hooks revalidate, so a
 * page shows an edit within seconds and is otherwise served from the
 * cache — even while the database is slow.
 *
 *   import { createContentCache } from "@premast/site-core/services/content-cache.js";
 *   const content = createContentCache(siteConfig, { revalidate: 3600 });
 *   const { data, total } = await content.list({ type: "templates", page: 2, expand: ["category"] });
 *   const item = await content.get({ type: "templates", slug });
 *
 * Next.js only (imports next/cache). Private fields are never cached
 * here: read them with content-query.js directly, on the server.
 */
export function createContentCache(siteConfig, { revalidate = 3600 } = {}) {
  async function models() {
    const connectDB = await siteConfig.getConnectDB();
    await connectDB();
    return siteConfig.getModels();
  }

  function cached(kind, fn, opts) {
    const type = String(opts?.type || "");
    return unstable_cache(
      async () => JSON.parse(JSON.stringify(await fn(await models(), { ...opts, includePrivate: false }))),
      ["premast", kind, JSON.stringify(opts ?? {})],
      { revalidate, tags: [TAGS.content, TAGS.type(type)] },
    )();
  }

  return {
    list: (opts) => cached("list", queryContent, opts),
    get: (opts) => cached("get", getContentItem, opts),
  };
}
