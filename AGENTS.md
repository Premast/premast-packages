# Premast Packages — Agent Rules

> **Read this before making ANY changes.** These rules prevent breaking the system.

## Architecture

This is a **pnpm monorepo** with shared packages consumed by client Next.js sites.

```
premast-packages/
  packages/
    site-core/              → @premast/site-core (DB, API, auth, admin, plugin system)
    site-plugin-seo/        → @premast/site-plugin-seo (SEO fields, score analyzer)
    site-plugin-ui/         → @premast/site-plugin-ui (Ant Design UI blocks: Flex, Grid, Card, Tabs, etc.)
    site-plugin-media/      → @premast/site-plugin-media (media library, DO-Spaces/S3 uploads, `type: "media"` field)
    site-plugin-i18n/       → @premast/site-plugin-i18n (multilingual content + routing)
    site-plugin-mcp/        → @premast/site-plugin-mcp (AI agent integration via MCP)
    site-plugin-symbols/    → @premast/site-plugin-symbols (reusable components/symbols: define a section once, reference it across pages)
    site-plugin-*/          → additional plugins
    create-premast-site/    → CLI to scaffold, update, and add plugins to client sites
  templates/
    starter/                → Template copied by create-premast-site CLI
      components/blocks/    → Base Puck blocks (Hero, Header, Footer, etc.) — local to each site
  docs/                     → Documentation
```

## Critical Rules

### 1. Never use `@/` in packages

The `@/` alias resolves to the **consuming client's root**, not the package's root. Always use relative imports inside packages.

```js
// ✅ Inside a package
import { connectDB } from "../db/index.js";
import { MyModel } from "./models/MyModel.js";

// ❌ Will break
import { connectDB } from "@/db/index.js";
```

### 2. Mongoose must use HMR-safe pattern

```js
export const MyModel = mongoose.models.MyModel ?? mongoose.model("MyModel", mySchema);
```

Without the `??` guard, Next.js HMR will throw "Cannot overwrite model" errors.

### 3. Mongoose is a peer dependency

Import as `import mongoose from "mongoose"` — never add it as a direct dependency in packages. It's listed in `peerDependencies` and resolved from the client's `node_modules`.

### 4. "use client" rules

| Needs "use client" | Does NOT need "use client" |
|---|---|
| React hooks (`useState`, `useEffect`) | Puck block `render` functions |
| Browser APIs (`window`, `document`) | Server components |
| Ant Design interactive components | Pure data/logic modules |
| Event handlers (`onClick`, `onChange`) | Mongoose models and schemas |

### 5. CSS in packages — use CSS variables, not imports

```css
/* ✅ Good — uses CSS custom properties */
.card { background: var(--theme-surface); color: var(--theme-text); }

/* ❌ Bad — imports tokens directly */
@import "../theme/tokens.js";
```

Variables (`--theme-*`) are injected by `ThemeRootVars` in the client project.

### 6. Ant Design + resolve aliases

Client sites use webpack `resolve.alias` in `next.config.mjs` to force a single copy of `react`, `react-dom`, `antd`, and `@ant-design/icons`. This means Ant Design components CAN live in packages — the alias ensures they share the client's `ConfigProvider` context.

For local development with `file:` links, the dev server must use `--webpack` flag (Turbopack doesn't support absolute path aliases).

### 7. Puck blocks — render must be server-safe

Block `render` functions run in both server (SSR) and client contexts. Do NOT use hooks or browser APIs in render. If interactivity is needed, wrap in a separate `"use client"` component.

```js
// ✅ Server-safe render
render: ({ text }) => <p>{text}</p>

// ❌ Breaks SSR
render: ({ text }) => {
  const [state, setState] = useState(text);
  return <p>{state}</p>;
}
```

## Naming Conventions

| Type | Pattern | Example |
|------|---------|---------|
| Core packages | `@premast/site-*` | `@premast/site-core` |
| Plugins | `@premast/site-plugin-*` | `@premast/site-plugin-seo` |
| Client sites | Any name | `acme-website` |
| File extensions | `.jsx` for JSX, `.js` for logic | `AdminSidebar.jsx`, `config.js` |
| CSS | `.module.css` for CSS Modules | `Header.module.css` |

## Package Structure

### site-core

```
src/
  admin/          → Admin sidebar builder, admin components (AdminAppLayout, AdminSidebar)
  api/            → Route builder, route matcher, request handlers
  auth/           → JWT, password hashing, middleware, session hooks
  db/             → MongoDB connection, models (Page, ContentType, ContentItem, Global, User)
  puck/           → Puck config builder, Ant Design field overrides
  services/       → Server logic shared beyond the API. content-save.js is the
                    save path for Pages and ContentItems (beforeXSave hooks →
                    write → afterXSave hooks, incl. auto-redirect); the admin
                    API and the MCP tools both save through it, so an agent's
                    save runs the same hooks as an editor's. hooks.js collects
                    the hooks. Neither imports JSX, so plain Node (the MCP
                    stdio server) can load them.
  theme/          → CSS variable generator, condensed Puck CSS
  config.js       → createSiteConfig() — the central factory
  plugin.js       → Plugin normalization
```

### Base Blocks (in starter template, not a package)

```
templates/starter/components/blocks/
  HeroBlock.jsx, ContentBlock.jsx, HeaderBlock.jsx, FooterBlock.jsx,
  HeadingBlock.jsx, TextBlock.jsx, SpacerBlock.jsx,
  ArticleHeroBlock.jsx, ArticleBodyBlock.jsx, ArticleMetaBlock.jsx
  blocks.module.css → CSS Modules for blocks
  index.js          → Exports baseBlocks + baseCategories
```

These are local to each client site — customize freely.

### site-plugin-ui

```
src/
  blocks/         → 14 Ant Design UI blocks (Flex, GridRow, Col, Divider, Tabs, Card, Accordion, Blockquote, List, Image, Carousel, Button, Breadcrumb, Steps)
  client/         → "use client" wrappers for interactive Ant components
  styles/         → CSS Modules for UI blocks
  index.js        → Plugin factory: uiPlugin()
```

### site-plugin-seo

```
src/
  fields/         → SeoScoreField, seo-analyzer
  models/         → SeoMeta schema
  handlers/       → API handlers for SEO data
  admin/          → SeoAdminPage
  index.js        → Plugin factory function
  editor.js       → Client-safe exports (fields only, no mongoose)
  server.js       → Server-safe exports (models, handlers)
```

### site-plugin-media

```
src/
  models/         → MediaFile schema
  storage/        → DO Spaces (S3-compatible) client + presigner
  handlers/       → Media API handlers (presign, create, list, get, delete)
  fields/         → MediaPickerField (registered as Puck `type: "media"`)
  client/         → Browser-side upload helper (presign → PUT → record)
  admin/          → MediaAdminPage (library grid)
  index.js        → Plugin factory: mediaPlugin()
  editor.js       → Client-safe exports (MediaPickerField, mediaFieldTypes)
  server.js       → Server-safe exports (model, auth-guarded apiRoutes)
```

### site-plugin-symbols

Reusable Components (like Webflow Symbols / Figma components): a section is
saved once and referenced from pages by id, so editing it updates every page.

```
src/
  models/         → Symbol schema (a free-form Global — name/slug/content Puck blob)
  handlers/       → Symbol CRUD API handlers
  hooks/          → expand-symbols.js — beforePageRender hook that inlines a
                    referenced symbol's content at render (with id namespacing).
                    Walks the whole tree: top-level content, `slot` props
                    (a component dropped into Flex/Grid/Col lives there) and
                    legacy `zones`. Recurses into symbols that reference other
                    symbols, breaking cycles, and caches each symbol per render.
  fields/         → SymbolPickerField (registered as Puck `type: "symbol"`)
                    SymbolInfoField: read-only sidebar panel for a selected
                    reference (name, published/draft, usage count, "Edit
                    component"). Generated types have no editable props, so
                    without it the properties panel renders empty.
  editor/         → SymbolsPuckConfigProvider: fetches published symbols at
                    runtime and registers each as its own Puck palette block
                    (`SymbolRef_<id>`, symbolId preset via defaultProps).
                    Swap it in for PuckConfigProvider in the app's
                    app/admin/(dashboard)/PuckProvider.jsx.
  blocks/         → SymbolBlock (the reference block) + SymbolBlockPreview,
                    the editor-only preview. It renders the component's real
                    content via Puck's `<Render>` (same config the live site
                    uses) so the editor is WYSIWYG; the preview is inert
                    (pointer-events: none) because a component is edited on
                    its own page, not inline.
  admin/          → SymbolsAdminPage: list + per-symbol Puck editor
                    (self-contained via `?id=` search param, no core route)
                    component-config.js derives the editor's Puck config
                    from the page config: strips page-level root fields
                    (SEO/canonical/structured data/language) and removes
                    the Component block so components can't nest.
  index.js        → Plugin factory: symbolsPlugin() (blocks, fieldTypes, adminPages)
  editor.js       → Client-safe exports (SymbolPickerField, symbolFieldTypes)
  server.js       → Server-safe exports (model, apiRoutes, beforePageRender hook)
```

How it works: a page holds a *reference*, in one of two shapes — the generic
`SymbolBlock` with `{ symbolId }`, or a palette-generated `SymbolRef_<id>`
type (Puck inserts by type, so the type is how a drag-and-drop carries which
component was chosen). On the front end the `beforePageRender` hook resolves
either shape and replaces it with the published symbol's content array before
`<Render>`, namespacing ids so the same component can appear twice.

v1 is a pure symbol (no per-instance overrides). Globals (header/footer)
are rendered in `layout.jsx`, which must call `runBeforePageRender` on the
header/footer data the same way `page.jsx` does — otherwise a component
placed there stays an unexpanded reference and renders nothing, even
though the editor allows it. Deleting a component
that's still referenced leaves those references rendering nothing, so the
admin list checks `/api/symbols/:id/usage` before confirming a delete.

## Plugin Interface

```js
export function myPlugin(options = {}) {
  return {
    name: "my-plugin",       // required, unique string
    version: "1.0.0",        // optional semver
    blocks: {},               // Puck component definitions
    fields: {},               // Field injections into existing blocks
    fieldTypes: {},           // Custom Puck field types — { typeName: ReactComponent }.
                              //   Blocks reference by name (`{ type: "media" }`);
                              //   site-core rewrites to `{ type: "custom", render }`.
    rootFields: {},           // Root-level page fields (e.g. SEO meta fields)
    categories: {},           // Puck editor categories
    adminPages: [],           // Admin sidebar items { key, label, icon, path, component }
    apiRoutes: [],            // API endpoints { path, method, handler }
    models: {},               // Mongoose schema definitions (NOT models)
    hooks: {},                // Lifecycle hooks
  };
}
```

### Plugin API route handler signature

```js
async (request, params, context) => Response
// context.connectDB — connects to MongoDB
// context.models    — all registered Mongoose models
// context.hooks     — all registered lifecycle hooks
```

### Plugin split: editor.js vs server.js

Plugins that have both client and server code should split exports:
- `editor.js` — client-safe (fields, UI components). NO mongoose imports.
- `server.js` — server-safe (models, API handlers). Can import mongoose.
- `index.js` — the plugin factory. Imports from both.

## When Adding New Functionality

| What | Where | Why |
|------|-------|-----|
| New Puck block | Client's `components/blocks/` | Local to that site, customizable |
| New feature (SEO, payments, AI) | New `@premast/site-plugin-*` | Modular, optional |
| Client-specific block | Client's `components/puck/` | Only for that site |
| Bug fix in shared code | The relevant package | Fix once, all sites benefit |
| New API endpoint (shared) | `site-core` or a plugin | Available to all sites |
| New API endpoint (one client) | Client's custom route | Only for that site |

## Client Site Config

### next.config.mjs requirements

```js
const nextConfig = {
  serverExternalPackages: ["mongoose"],
  transpilePackages: [
    "@premast/site-core",
    // ... all installed @premast plugins
  ],
  turbopack: {},
  webpack(config) {
    // Resolve aliases for react, react-dom, antd, @ant-design/icons
    // Forces single copy when using file: linked packages
    Object.assign(config.resolve.alias, aliases);
    return config;
  },
};
```

### site.config.js — the central config

```js
import { createSiteConfig } from "@premast/site-core";
import { baseBlocks, baseCategories } from "@/components/blocks";

export const siteConfig = createSiteConfig({
  blocks: baseBlocks,
  categories: baseCategories,
  plugins: [],
});
```

Provides: `puckConfig`, `adminSidebarItems`, `apiRouteHandlers`, `mongooseModels`, `connectDB`, `hooks`.

### puck.config.js — client-safe Puck config

Same blocks/categories but imported without mongoose. Used in `"use client"` editor components to avoid pulling mongoose into the browser bundle.

## Auth System

- JWT-based, stored in HTTP-only cookies
- `middleware.js` protects `/admin` routes (redirects to `/admin/login`)
- `/admin/setup` creates the first super admin (one-time, disabled after first user exists)
- Roles: `super_admin`, `editor`
- Auth handlers in `@premast/site-core/auth`

## Database Models

| Model | Fields | Purpose |
|-------|--------|---------|
| Page | title, slug, content, published | Standalone pages |
| ContentType | name, slug, urlPrefix, templateContent, fields, editor | Content type blueprints; `fields` = typed fields (docs/typed-fields.md) |
| ContentItem | title, slug, contentType, content, metadata, data, refs, published | Individual content pieces; `data` = typed field values, `refs` = related item ids |
| Global | key (header/footer), content, published | Shared elements |
| User | email, passwordHash, name, role | Authentication |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the authoritative PR and release process. The short version:

- **Every change is a PR against `main`.** No direct commits.
- **`main` stays green.** The `E2E` check is a required status check.
- **Releases are their own PR** — a version bump commit, nothing else. Mixing features into a release commit is the failure mode.
- **Patches ship on demand.** A regression in a published version gets a same-day patch (`release/x.y.Z+1`), not a wait for the next minor.
- **Semver is enforced.** Major = breaking, minor = additive feature, patch = bug fix / docs / CI.

If you're an AI agent working in this repo: read `CONTRIBUTING.md` in full before opening a PR. It specifies branch naming, spec requirements, commit message style, and the exact release checklist.

### Publishing mechanics

Releases publish automatically when a `v*` tag is pushed ([`.github/workflows/publish.yml`](.github/workflows/publish.yml)). For the full details — manual fallback, adding a new package, auth setup — see [docs/publishing.md](docs/publishing.md).
