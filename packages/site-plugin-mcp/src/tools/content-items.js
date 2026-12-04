import mongoose from "mongoose";
import { z } from "zod";
import { createContentItem, updateContentItem } from "@premast/site-core/services/content-save.js";

const DATA_DESCRIPTION =
  "Typed field values, keyed by field name, as the content type's `fields` define them " +
  "(get_content_type shows them). On update only the fields you send change. " +
  "Relations take item ids; send \"\" or null to clear a field.";

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
import { validatePuckContent } from "../block-discovery.js";

function requireAuth(session) {
  if (!session) {
    throw new Error("Authentication required. Provide MCP_TOKEN in environment.");
  }
}

/**
 * `cms` is `{ hooks, models }` from the site: writes go through
 * site-core's save path with them, so they run the same hooks as an
 * admin save (i18n fills locale, a slug change gets its 301, ...).
 */
export function registerContentItemTools(server, getBlocks, cms = {}) {
  server.tool(
    "list_content_items",
    "List content items, optionally filtered by content type, a search text or a related item. Pages through big collections (100 per page by default).",
    {
      contentType: z
        .string()
        .optional()
        .describe("Content type ID to filter by"),
      type: z.string().optional().describe("Content type slug to filter by (instead of its ID)"),
      published: z
        .enum(["true", "false", "all"])
        .optional()
        .describe("Filter by published status. Default: all"),
      q: z.string().optional().describe("Search in title, slug and the type's searchable fields"),
      ref: z.string().optional().describe("Only items whose relation fields point at this item ID (e.g. a category)"),
      page: z.number().int().min(1).optional().describe("Page number, from 1"),
      limit: z.number().int().min(1).max(500).optional().describe("Items per page (default 100)"),
    },
    async ({ contentType, type, published, q, ref, page = 1, limit = 100 }) => {
      requireAuth(server._mcpSession);
      const ContentItem = mongoose.models.ContentItem;
      const ContentTypeModel = mongoose.models.ContentType;
      const filter = {};
      let ct = null;
      if (contentType) {
        if (!mongoose.isValidObjectId(contentType)) {
          return { content: [{ type: "text", text: "Error: invalid content type ID" }], isError: true };
        }
        filter.contentType = contentType;
        ct = await ContentTypeModel.findById(contentType, { fields: 1 }).lean();
      } else if (type) {
        ct = await ContentTypeModel.findOne({ slug: type }, { fields: 1 }).lean();
        if (!ct) {
          return { content: [{ type: "text", text: `Error: no content type "${type}"` }], isError: true };
        }
        filter.contentType = ct._id;
      }
      if (published === "true") filter.published = true;
      if (published === "false") filter.published = false;
      if (ref) {
        if (!mongoose.isValidObjectId(ref)) {
          return { content: [{ type: "text", text: "Error: invalid ref ID" }], isError: true };
        }
        filter.refs = new mongoose.Types.ObjectId(ref);
      }
      if (q && q.trim()) {
        const rx = { $regex: escapeRegex(q.trim().slice(0, 100)), $options: "i" };
        filter.$or = [{ title: rx }, { slug: rx }];
        for (const def of ct?.fields ?? []) {
          if (def.searchable) filter.$or.push({ [`data.${def.name}`]: rx });
        }
      }

      const [items, total] = await Promise.all([
        ContentItem.find(filter, {
          title: 1,
          slug: 1,
          contentType: 1,
          published: 1,
          metadata: 1,
          data: 1,
          createdAt: 1,
          updatedAt: 1,
        })
          .populate("contentType", "name slug urlPrefix")
          .sort({ updatedAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        ContentItem.countDocuments(filter),
      ]);
      return {
        content: [{ type: "text", text: JSON.stringify({ data: items, total, page, limit }, null, 2) }],
      };
    },
  );

  server.tool(
    "get_content_item",
    "Get a content item by ID, including its full Puck content",
    {
      id: z.string().describe("Content item ID"),
    },
    async ({ id }) => {
      requireAuth(server._mcpSession);
      const ContentItem = mongoose.models.ContentItem;
      if (!mongoose.isValidObjectId(id)) {
        return { content: [{ type: "text", text: "Error: invalid content item ID" }], isError: true };
      }
      const item = await ContentItem.findById(id)
        .populate("contentType", "name slug urlPrefix")
        .lean();
      if (!item) {
        return { content: [{ type: "text", text: "Error: content item not found" }], isError: true };
      }
      let content = item.content;
      try {
        content = JSON.parse(item.content);
      } catch {
        // Leave as string
      }
      return {
        content: [
          { type: "text", text: JSON.stringify({ data: { ...item, content } }, null, 2) },
        ],
      };
    },
  );

  server.tool(
    "create_content_item",
    "Create a new content item for a given content type. Use list_blocks first to design the content.",
    {
      title: z.string().describe("Item title"),
      slug: z.string().describe("URL slug (unique within the content type)"),
      contentType: z.string().describe("Content type ID this item belongs to"),
      content: z
        .array(
          z.object({
            type: z.string(),
            props: z.record(z.any()).optional(),
          }),
        )
        .optional()
        .describe("Puck content array"),
      root: z
        .object({
          props: z.record(z.any()).optional(),
        })
        .optional()
        .describe("Root-level props (e.g. SEO fields)"),
      metadata: z
        .record(z.any())
        .optional()
        .describe("Arbitrary metadata JSON"),
      data: z.record(z.any()).optional().describe(DATA_DESCRIPTION),
      published: z.boolean().optional().describe("Publish immediately (default: false)"),
    },
    async ({ title, slug, contentType, content, root, metadata, data, published }) => {
      requireAuth(server._mcpSession);
      const ContentTypeModel = mongoose.models.ContentType;

      if (!mongoose.isValidObjectId(contentType)) {
        return { content: [{ type: "text", text: "Error: invalid content type ID" }], isError: true };
      }

      // Verify content type exists
      const ct = await ContentTypeModel.findById(contentType).lean();
      if (!ct) {
        return { content: [{ type: "text", text: "Error: content type not found" }], isError: true };
      }

      // Validate content
      if (content && content.length > 0) {
        const { blocks } = await getBlocks();
        const validation = validatePuckContent(content, blocks);
        if (!validation.valid) {
          return {
            content: [
              {
                type: "text",
                text: `Validation failed:\n${validation.errors.join("\n")}\n\nUse list_blocks to see available blocks.`,
              },
            ],
            isError: true,
          };
        }
      }

      const puckData = content
        ? {
            content: content.map((block) => ({
              type: block.type,
              props: { id: new mongoose.Types.ObjectId().toString(), ...block.props },
            })),
            root: root || { props: {} },
          }
        : "";

      try {
        const item = await createContentItem(
          {
            title,
            slug,
            contentType,
            content: puckData ? JSON.stringify(puckData) : "",
            metadata: metadata || {},
            ...(data !== undefined ? { data } : {}),
            published: Boolean(published),
          },
          cms,
        );
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                { data: { _id: item._id, title: item.title, slug: item.slug, contentType: ct.name } },
                null,
                2,
              ),
            },
          ],
        };
      } catch (err) {
        const msg = err.code === 11000 ? "slug already exists for this content type" : err.message;
        return { content: [{ type: "text", text: `Error: ${msg}` }], isError: true };
      }
    },
  );

  server.tool(
    "update_content_item",
    "Update a content item's title, slug, content, typed field values (data), metadata, or published status",
    {
      id: z.string().describe("Content item ID"),
      title: z.string().optional().describe("New title"),
      slug: z.string().optional().describe("New slug"),
      content: z
        .array(
          z.object({
            type: z.string(),
            props: z.record(z.any()).optional(),
          }),
        )
        .optional()
        .describe("New Puck content array"),
      root: z
        .object({
          props: z.record(z.any()).optional(),
        })
        .optional()
        .describe("Root-level props (e.g. SEO fields)"),
      metadata: z.record(z.any()).optional().describe("Updated metadata"),
      data: z.record(z.any()).optional().describe(DATA_DESCRIPTION),
      published: z.boolean().optional().describe("Set published status"),
    },
    async ({ id, title, slug, content, root, metadata, data, published }) => {
      requireAuth(server._mcpSession);
      const ContentItem = mongoose.models.ContentItem;

      if (!mongoose.isValidObjectId(id)) {
        return { content: [{ type: "text", text: "Error: invalid content item ID" }], isError: true };
      }

      if (content && content.length > 0) {
        const { blocks } = await getBlocks();
        const validation = validatePuckContent(content, blocks);
        if (!validation.valid) {
          return {
            content: [
              {
                type: "text",
                text: `Validation failed:\n${validation.errors.join("\n")}`,
              },
            ],
            isError: true,
          };
        }
      }

      const update = {};
      if (title !== undefined) update.title = title;
      if (slug !== undefined) update.slug = slug;
      if (metadata !== undefined) update.metadata = metadata;
      if (data !== undefined) update.data = data;
      if (published !== undefined) update.published = published;

      if (content !== undefined) {
        const existing = await ContentItem.findById(id).lean();
        if (!existing) {
          return { content: [{ type: "text", text: "Error: content item not found" }], isError: true };
        }
        let existingPuck = {};
        try {
          existingPuck = JSON.parse(existing.content || "{}");
        } catch {
          existingPuck = {};
        }
        const puckData = {
          content: content.map((block) => ({
            type: block.type,
            props: { id: new mongoose.Types.ObjectId().toString(), ...block.props },
          })),
          root: root || existingPuck.root || { props: {} },
        };
        update.content = JSON.stringify(puckData);
      } else if (root !== undefined) {
        const existing = await ContentItem.findById(id).lean();
        if (!existing) {
          return { content: [{ type: "text", text: "Error: content item not found" }], isError: true };
        }
        let existingPuck = {};
        try {
          existingPuck = JSON.parse(existing.content || "{}");
        } catch {
          existingPuck = {};
        }
        existingPuck.root = root;
        update.content = JSON.stringify(existingPuck);
      }

      if (Object.keys(update).length === 0) {
        return { content: [{ type: "text", text: "Error: no fields to update" }], isError: true };
      }

      try {
        const item = await updateContentItem(id, update, cms);
        if (!item) {
          return { content: [{ type: "text", text: "Error: content item not found" }], isError: true };
        }
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                { data: { _id: item._id, title: item.title, slug: item.slug, published: item.published } },
                null,
                2,
              ),
            },
          ],
        };
      } catch (err) {
        const msg = err.code === 11000 ? "slug already exists for this content type" : err.message;
        return { content: [{ type: "text", text: `Error: ${msg}` }], isError: true };
      }
    },
  );

  server.tool(
    "delete_content_item",
    "Delete a content item by ID",
    {
      id: z.string().describe("Content item ID"),
    },
    async ({ id }) => {
      requireAuth(server._mcpSession);
      const ContentItem = mongoose.models.ContentItem;
      if (!mongoose.isValidObjectId(id)) {
        return { content: [{ type: "text", text: "Error: invalid content item ID" }], isError: true };
      }
      const deleted = await ContentItem.findByIdAndDelete(id).lean();
      if (!deleted) {
        return { content: [{ type: "text", text: "Error: content item not found" }], isError: true };
      }
      return {
        content: [{ type: "text", text: JSON.stringify({ deleted: true, title: deleted.title }) }],
      };
    },
  );
}
