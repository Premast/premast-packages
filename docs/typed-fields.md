# Typed fields and relations (collections)

Since v1.12 a content type can declare **typed fields**. Its items keep
their values in `ContentItem.data`, checked on every save — from the
admin, the API and the MCP alike (`services/content-save.js`). Use it
for anything that is a list of records rather than a designed page:
a template catalog, categories, team members, FAQs, reviews.

## Defining fields

In the admin: **Templates → Fields** on a content type. Over the API:

```js
PATCH /api/content-types/:id
{
  "editor": "fields",            // "blocks" (Puck page, default) or "fields" (a form)
  "fields": [
    { "name": "category", "label": "Category", "type": "relation", "to": "template-categories", "required": true, "list": true },
    { "name": "previews", "label": "Previews", "type": "media", "multiple": true },
    { "name": "download", "label": "Download file", "type": "file" },
    { "name": "description", "label": "Description", "type": "textarea", "searchable": true },
    { "name": "uses", "label": "What you can create", "type": "list" },
    { "name": "faq", "label": "FAQ", "type": "repeater",
      "subfields": [{ "name": "question", "label": "Question" }, { "name": "answer", "label": "Answer", "type": "textarea" }] },
    { "name": "views", "label": "Views", "type": "number", "list": true }
  ]
}
```

| type | value |
|---|---|
| `text`, `textarea` | string |
| `number` | number (numeric strings are converted) |
| `boolean` | true / false |
| `date` | stored as a Date |
| `select` | one of `options` (`["A", "B"]` or `[{ label, value }]`) |
| `list` | array of strings |
| `repeater` | array of objects with `subfields` (text, textarea, number) |
| `media` | a public file URL; an ordered array with `multiple` (first = cover) |
| `file` | a stored file `{ key, filename, size, mime }` — private by default |
| `relation` | the id of an item of the type whose slug is `to`; an array with `multiple` |

Options on any field: `required` (needed to **publish**, not to save a
draft), `help`, `private` (left out of the public read API), `list` (a
column in the admin list), `searchable` (text/textarea: search looks
here too).

## Saving data

`POST /api/content-items` and `PATCH /api/content-items/:id` take
`data`. A patch changes only the fields it sends. Unknown fields and
wrong values are refused with 400 and every problem listed. Relation ids
must point at items of the `to` type; the item's `refs` keep every
related id, indexed, so "items in category X" is one query
(`GET /api/content-items?ref=<id>`).

MCP: `create_content_item` / `update_content_item` take `data` the same
way; `create_content_type` / `update_content_type` take `fields` and
`editor`; `list_content_items` takes `type`, `q`, `ref`, `page`, `limit`.

## The admin

- **Fields editor** (`editor: "fields"`): a form — title, address
  (a change adds the 301), the fields, and the SEO title/description with
  a search preview. SEO values stay in the Puck root props, where the
  SEO plugin, the list's SEO score and the site's metadata read them.
- **Blocks editor**: the Puck page as before, with the fields in the
  right sidebar under the page settings.
- **List**: paged on the server (25/50/100), search, All/Live/Drafts
  counts, a filter by the type's first relation (e.g. category), sort,
  a thumbnail from the first media field and the `list` fields as columns.

## List API

```
GET /api/content-items?type=templates&page=2&limit=50&q=golf&ref=<categoryId>&sort=newest&published=true
→ { data, total, page, limit, counts: { all, published, draft } }
```

With `limit` the items carry `seoScore` instead of their Puck content.
Without `limit` the endpoint answers every item in full, as before.
