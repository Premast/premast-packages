# Public read API, cache refresh on save

Since v1.12 every Premast CMS site answers read-only requests for its
published content — what another app (e.g. Premast Classic reading the
template catalog) or a separate front end needs. No sign-in.

```
GET /api/public/content-types
GET /api/public/content/:type?page=1&limit=20&q=&ref=<itemId>&sort=newest|oldest|updated|title
                              &locale=en&expand=category&content=1&where.<field>=<value>
GET /api/public/content/:type/:slug?locale=en&expand=category&content=0
```

- Only **published items of published content types** (publish the type
  in Templates). Drafts and unpublished types answer 404.
- Items: `{ id, title, slug, path, locale, data, seo, createdAt, updatedAt }`,
  plus `content` (the Puck data) on request. `seo` comes from the SEO
  plugin's root props (title, description, image, canonical, noIndex).
- `expand=category` replaces relation ids with the related published
  items `{ id, title, slug, path, data }`.
- `where.<field>` filters on text, select, list, number, boolean and
  relation fields; `ref` matches any relation field.
- `limit` is at most 100.
- Public answers carry `Cache-Control: public, s-maxage=60,
  stale-while-revalidate=600` and `Access-Control-Allow-Origin: *`.

## Private fields and the read key

Fields marked `private` — and every `file` field, private by default —
are left out. A server that holds the site's read key gets them:

```
PREMAST_READ_KEY=<24+ random characters>     # site env
Authorization: Bearer <PREMAST_READ_KEY>     # request header
```

Keyed answers are `Cache-Control: private, no-store`. Keep the key on
servers only, never in a browser.

## In the site's own pages

```js
import { createContentCache } from "@premast/site-core/services/content-cache.js";
const content = createContentCache(siteConfig, { revalidate: 3600 });
const { data, total, pages } = await content.list({ type: "templates", page, limit: 24, expand: ["category"] });
const item = await content.get({ type: "templates", slug });
```

Reads are cached (ISR) and tagged `premast:content` and
`premast:type:<slug>`. `services/content-query.js` has the same
functions uncached (and can read private fields, server-side only).

## Cache refresh on save

Core save hooks revalidate what a save touched, so ISR pages show an
edit within seconds:

- a page: its path (and old path after a rename), `/sitemap.xml`, tag `premast:pages`;
- a content item: its path, its type's prefix, the old path, `/sitemap.xml`,
  tags `premast:content` and `premast:type:<slug>`;
- a global (header/footer): every page (`revalidatePath("/", "layout")`).

Deletes do the same. **Dashboard → Refresh live site** (or
`POST /api/revalidate { all: true }`, editors) refreshes everything —
after an import, say.

A front end that runs elsewhere can be told too: set
`PREMAST_REVALIDATE_WEBHOOK` (comma-separated URLs) and optionally
`PREMAST_REVALIDATE_SECRET` (sent as `Authorization: Bearer`). Each
save POSTs `{ paths, tags, all, reason, at }` there.

Outside a Next.js request (the MCP stdio server, scripts) revalidation
quietly does nothing.
