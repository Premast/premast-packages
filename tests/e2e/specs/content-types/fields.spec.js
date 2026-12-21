import { expect } from "@playwright/test";
import { test } from "../../fixtures/db.js";
import { createContentItem, createContentType } from "../../fixtures/factories.js";
import { mcpSession } from "../../lib/mcp.js";

/**
 * Typed fields (ContentType.fields → ContentItem.data), relations,
 * and the paged/searchable item list. A "Templates" collection with a
 * category relation is the shape premast.com's catalog moves into.
 * urlPrefixes avoid the seeded /blog type.
 */

async function categoryAndTemplateTypes(adminRequest) {
  const categories = await createContentType(adminRequest, {
    name: "Template categories",
    slug: "template-categories",
    urlPrefix: "/templates/category",
    editor: "fields",
  });
  const templates = await createContentType(adminRequest, {
    name: "Templates",
    slug: "templates",
    urlPrefix: "/templates/item",
    editor: "fields",
    fields: [
      { name: "category", label: "Category", type: "relation", to: "template-categories", required: true, list: true },
      { name: "previews", label: "Previews", type: "media", multiple: true },
      { name: "download", label: "Download file", type: "file" },
      { name: "description", label: "Description", type: "textarea", searchable: true },
      { name: "uses", label: "What you can create", type: "list" },
      {
        name: "faq",
        label: "FAQ",
        type: "repeater",
        subfields: [
          { name: "question", label: "Question", type: "text" },
          { name: "answer", label: "Answer", type: "textarea" },
        ],
      },
      { name: "views", label: "Views", type: "number", list: true },
    ],
  });
  return { categories, templates };
}

test.describe("typed content fields", () => {
  test("a content type keeps its cleaned field definitions", async ({ adminRequest }) => {
    const { templates } = await categoryAndTemplateTypes(adminRequest);
    expect(templates.editor).toBe("fields");
    expect(templates.fields.map((f) => f.name)).toEqual([
      "category", "previews", "download", "description", "uses", "faq", "views",
    ]);
    // A file field is private unless said otherwise.
    expect(templates.fields.find((f) => f.name === "download").private).toBe(true);
  });

  test("a bad field definition is refused with 400", async ({ adminRequest }) => {
    const res = await adminRequest.post("/api/content-types", {
      data: {
        name: "Broken",
        slug: "broken",
        urlPrefix: "/broken",
        fields: [{ name: "1bad", type: "text" }, { name: "rel", type: "relation" }],
      },
    });
    expect(res.status()).toBe(400);
    const { error } = await res.json();
    expect(error).toContain("1bad");
    expect(error).toContain("relation needs");
  });

  test("item data is checked and stored with its relation refs", async ({ adminRequest }) => {
    const { categories, templates } = await categoryAndTemplateTypes(adminRequest);
    const cat = await createContentItem(adminRequest, categories._id, { title: "Presentations", slug: "presentations" });
    const item = await createContentItem(adminRequest, templates._id, {
      title: "Golf Club Presentation Template",
      slug: "golf-club-presentation-template",
      data: {
        category: cat._id,
        previews: ["https://cdn.example.com/a.png", "https://cdn.example.com/b.png"],
        download: { key: "private/golf.zip", filename: "Download-files.zip", size: 943718 },
        uses: ["A golf club membership pitch", "  ", "A tournament sponsor deck"],
        faq: [{ question: "Is it free?", answer: "Yes." }],
        views: "282",
      },
    });
    expect(item.data.views).toBe(282);
    expect(item.data.uses).toEqual(["A golf club membership pitch", "A tournament sponsor deck"]);
    expect(item.refs).toEqual([cat._id]);
  });

  test("an unknown field or a wrong value is refused with 400", async ({ adminRequest }) => {
    const { templates } = await categoryAndTemplateTypes(adminRequest);
    const res = await adminRequest.post("/api/content-items", {
      data: {
        title: "X",
        slug: "x",
        contentType: templates._id,
        data: { colour: "red", views: "many" },
      },
    });
    expect(res.status()).toBe(400);
    const { error } = await res.json();
    expect(error).toContain('unknown field "colour"');
    expect(error).toContain("views: must be a number");
  });

  test("a required field is needed to publish, not to save a draft", async ({ adminRequest }) => {
    const { templates } = await categoryAndTemplateTypes(adminRequest);
    const draft = await createContentItem(adminRequest, templates._id, { title: "Draft", slug: "draft", published: false });
    const res = await adminRequest.patch(`/api/content-items/${draft._id}`, { data: { published: true } });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toContain("Category is required to publish");
  });

  test("a relation must point at an item of its type", async ({ adminRequest }) => {
    const { templates } = await categoryAndTemplateTypes(adminRequest);
    const other = await createContentItem(adminRequest, templates._id, { title: "Not a category", slug: "nope", published: false });
    const res = await adminRequest.post("/api/content-items", {
      data: { title: "Y", slug: "y", contentType: templates._id, data: { category: other._id } },
    });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toContain('not every id is an item of "template-categories"');
  });

  test("a patch changes only the fields it sends", async ({ adminRequest }) => {
    const { categories, templates } = await categoryAndTemplateTypes(adminRequest);
    const cat = await createContentItem(adminRequest, categories._id, { title: "Business", slug: "business" });
    const item = await createContentItem(adminRequest, templates._id, {
      title: "Deck",
      slug: "deck",
      data: { category: cat._id, description: "Old text", views: 3 },
    });
    const res = await adminRequest.patch(`/api/content-items/${item._id}`, { data: { data: { description: "New text" } } });
    expect(res.ok()).toBeTruthy();
    const { data } = await res.json();
    expect(data.data).toMatchObject({ category: cat._id, description: "New text", views: 3 });
  });
});

test.describe("content list — pages, search, related items", () => {
  test("pages through one type with counts, search and a category filter", async ({ adminRequest }) => {
    const { categories, templates } = await categoryAndTemplateTypes(adminRequest);
    const a = await createContentItem(adminRequest, categories._id, { title: "Business", slug: "business" });
    const b = await createContentItem(adminRequest, categories._id, { title: "Medical", slug: "medical" });
    for (let i = 1; i <= 5; i++) {
      await createContentItem(adminRequest, templates._id, {
        title: `Business deck ${i}`,
        slug: `business-deck-${i}`,
        published: i !== 5,
        data: { category: a._id, description: i === 2 ? "Has a golf course slide" : "Plain" },
      });
    }
    await createContentItem(adminRequest, templates._id, {
      title: "Clinic deck",
      slug: "clinic-deck",
      data: { category: b._id },
    });

    const page1 = await (await adminRequest.get(`/api/content-items?type=templates&limit=2&page=1&sort=title`)).json();
    expect(page1.total).toBe(6);
    expect(page1.counts).toEqual({ all: 6, published: 5, draft: 1 });
    expect(page1.data.map((d) => d.title)).toEqual(["Business deck 1", "Business deck 2"]);
    // A page carries an SEO score, not the whole Puck content.
    expect(page1.data[0].content).toBeUndefined();
    expect(typeof page1.data[0].seoScore).toBe("number");

    const page3 = await (await adminRequest.get(`/api/content-items?type=templates&limit=2&page=3&sort=title`)).json();
    expect(page3.data.map((d) => d.title)).toEqual(["Business deck 5", "Clinic deck"]);

    const inMedical = await (await adminRequest.get(`/api/content-items?type=templates&limit=50&ref=${b._id}`)).json();
    expect(inMedical.data.map((d) => d.title)).toEqual(["Clinic deck"]);

    // Searchable fields are searched too, not only the title.
    const golf = await (await adminRequest.get(`/api/content-items?type=templates&limit=50&q=golf`)).json();
    expect(golf.data.map((d) => d.title)).toEqual(["Business deck 2"]);
  });

  test("the admin list filters by search text", async ({ adminRequest, adminPage }) => {
    const ct = await createContentType(adminRequest, { name: "Guides", slug: "guides", urlPrefix: "/guides" });
    await createContentItem(adminRequest, ct._id, { title: "Alpha guide", slug: "alpha" });
    await createContentItem(adminRequest, ct._id, { title: "Beta guide", slug: "beta" });

    await adminPage.goto(`/admin/content?type=${ct._id}`);
    await expect(adminPage.getByText("Beta guide")).toBeVisible();
    await adminPage.getByRole("textbox", { name: "Search" }).fill("alpha");
    await expect(adminPage.getByText("Beta guide")).toHaveCount(0);
    await expect(adminPage.getByText("Alpha guide")).toBeVisible();
  });
});

test.describe("fields item editor", () => {
  test("saves the typed fields of a form-edited item", async ({ adminRequest, adminPage }) => {
    const ct = await createContentType(adminRequest, {
      name: "Reviews",
      slug: "reviews",
      urlPrefix: "/reviews",
      editor: "fields",
      fields: [
        { name: "quote", label: "Quote", type: "textarea" },
        { name: "uses", label: "Highlights", type: "list" },
      ],
    });
    const item = await createContentItem(adminRequest, ct._id, { title: "Great tool", slug: "great-tool" });

    await adminPage.goto(`/admin/content/${item._id}`);
    await adminPage.getByRole("textbox", { name: "Quote" }).fill("Saved us a week.");
    await adminPage.getByRole("button", { name: "Add" }).click();
    await adminPage.getByRole("textbox", { name: "Highlights 1", exact: true }).fill("Fast");
    await adminPage.getByRole("textbox", { name: "SEO title" }).fill("Great tool review");
    await adminPage.getByRole("button", { name: "Save", exact: true }).click();
    await expect(adminPage.getByText(/Saved just now|Saved$/).first()).toBeVisible();

    const { data } = await (await adminRequest.get(`/api/content-items/${item._id}`)).json();
    expect(data.data).toEqual({ quote: "Saved us a week.", uses: ["Fast"] });
    expect(JSON.parse(data.content).root.props.metaTitle).toBe("Great tool review");
  });
});

test.describe("typed fields over MCP", () => {
  test("an agent sets one field without resending the rest", async ({ request, adminRequest }) => {
    const ct = await createContentType(adminRequest, {
      name: "Guides",
      slug: "guides",
      urlPrefix: "/guides",
      fields: [
        { name: "summary", label: "Summary", type: "textarea" },
        { name: "level", label: "Level", type: "select", options: ["Beginner", "Expert"] },
      ],
    });
    const item = await createContentItem(adminRequest, ct._id, {
      title: "Start here",
      slug: "start-here",
      data: { summary: "First steps", level: "Beginner" },
    });
    const call = await mcpSession(request, adminRequest, "mcp-fields");

    const bad = await call("update_content_item", { id: item._id, data: { level: "Wizard" } });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain('"Wizard" is not one of Beginner, Expert');

    const ok = await call("update_content_item", { id: item._id, data: { level: "Expert" } });
    expect(ok.isError).toBe(false);
    const { data } = await (await adminRequest.get(`/api/content-items/${item._id}`)).json();
    expect(data.data).toEqual({ summary: "First steps", level: "Expert" });
  });
});
