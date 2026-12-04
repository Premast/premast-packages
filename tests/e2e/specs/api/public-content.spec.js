import { expect } from "@playwright/test";
import { test } from "../../fixtures/db.js";
import { createContentItem, createContentType } from "../../fixtures/factories.js";

/**
 * Public read API: /api/public/content-types, /api/public/content/:type
 * and /api/public/content/:type/:slug. No sign-in; published items of
 * published types only; private fields only with PREMAST_READ_KEY.
 * Uses the plain `request` fixture (no session) on purpose.
 */

const READ_KEY = process.env.PREMAST_READ_KEY;

async function catalog(adminRequest) {
  const categories = await createContentType(adminRequest, {
    name: "Template categories",
    slug: "template-categories",
    urlPrefix: "/templates/category",
    editor: "fields",
    published: true,
  });
  const templates = await createContentType(adminRequest, {
    name: "Templates",
    slug: "templates",
    urlPrefix: "/templates/item",
    editor: "fields",
    published: true,
    fields: [
      { name: "category", label: "Category", type: "relation", to: "template-categories" },
      { name: "download", label: "Download file", type: "file" },
      { name: "notes", label: "Notes", type: "textarea", private: true },
      { name: "level", label: "Level", type: "select", options: ["Free", "Pro"] },
    ],
  });
  const business = await createContentItem(adminRequest, categories._id, { title: "Business", slug: "business" });
  const golf = await createContentItem(adminRequest, templates._id, {
    title: "Golf Club Presentation",
    slug: "golf-club",
    data: {
      category: business._id,
      download: { key: "private/golf.zip", filename: "Download-files.zip", size: 1000 },
      notes: "internal",
      level: "Pro",
    },
  });
  await createContentItem(adminRequest, templates._id, { title: "Hidden draft", slug: "hidden", published: false });
  await createContentItem(adminRequest, templates._id, { title: "Free deck", slug: "free-deck", data: { level: "Free" } });
  return { categories, templates, business, golf };
}

test.describe("public read API", () => {
  test("lists published items without private fields, cacheable", async ({ adminRequest, request }) => {
    await catalog(adminRequest);
    const res = await request.get("/api/public/content/templates?sort=title&expand=category");
    expect(res.status()).toBe(200);
    expect(res.headers()["cache-control"]).toContain("s-maxage=60");
    const body = await res.json();
    expect(body.total).toBe(2);
    expect(body.data.map((d) => d.title)).toEqual(["Free deck", "Golf Club Presentation"]);
    const golf = body.data[1];
    expect(golf.path).toBe("/templates/item/golf-club");
    expect(golf.data.category).toMatchObject({ title: "Business", path: "/templates/category/business" });
    expect(golf.data.download).toBeUndefined();
    expect(golf.data.notes).toBeUndefined();
    expect(body.type.fields.map((f) => f.name)).toEqual(["category", "level"]);
  });

  test("the read key shows private fields and is never cached", async ({ adminRequest, request }) => {
    await catalog(adminRequest);
    const res = await request.get("/api/public/content/templates/golf-club", {
      headers: { Authorization: `Bearer ${READ_KEY}` },
    });
    expect(res.status()).toBe(200);
    expect(res.headers()["cache-control"]).toContain("no-store");
    const { data } = await res.json();
    expect(data.data.download).toEqual({ key: "private/golf.zip", filename: "Download-files.zip", size: 1000 });
    expect(data.data.notes).toBe("internal");
  });

  test("a wrong key is treated as no key", async ({ adminRequest, request }) => {
    await catalog(adminRequest);
    const res = await request.get("/api/public/content/templates/golf-club", {
      headers: { Authorization: "Bearer not-the-key-not-the-key-123" },
    });
    const { data } = await res.json();
    expect(data.data.download).toBeUndefined();
  });

  test("filters by related item and by field value", async ({ adminRequest, request }) => {
    const { business } = await catalog(adminRequest);
    const byCategory = await (await request.get(`/api/public/content/templates?ref=${business._id}`)).json();
    expect(byCategory.data.map((d) => d.slug)).toEqual(["golf-club"]);
    const free = await (await request.get("/api/public/content/templates?where.level=Free")).json();
    expect(free.data.map((d) => d.slug)).toEqual(["free-deck"]);
  });

  test("a draft item and an unpublished type are not found", async ({ adminRequest, request }) => {
    await catalog(adminRequest);
    expect((await request.get("/api/public/content/templates/hidden")).status()).toBe(404);
    await createContentType(adminRequest, { name: "Secret", slug: "secret", urlPrefix: "/secret", published: false });
    expect((await request.get("/api/public/content/secret")).status()).toBe(404);
    const types = await (await request.get("/api/public/content-types")).json();
    expect(types.data.map((t) => t.slug)).not.toContain("secret");
  });

  test("an editor can refresh the live site", async ({ adminRequest, request }) => {
    const res = await adminRequest.post("/api/revalidate", { data: { all: true } });
    expect(res.status()).toBe(200);
    expect((await res.json()).all).toBe(true);
    expect((await request.post("/api/revalidate", { data: { all: true } })).status()).toBe(401);
  });
});
