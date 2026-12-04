/**
 * Typed fields for content types ("collections").
 *
 * A ContentType may declare `fields`: a list of field definitions. Its
 * items then keep their values in `ContentItem.data`, checked here on
 * every save (admin API and MCP both save through content-save.js).
 *
 *   { name: "category", label: "Category", type: "relation", to: "template-categories" }
 *
 * Field types:
 *   text, textarea   string
 *   number           number
 *   boolean          true / false
 *   date             stored as a Date
 *   select           one of `options` ([{ label, value }] or strings)
 *   list             array of strings ("What you can create")
 *   repeater         array of objects with `subfields` (FAQ: question/answer)
 *   media            a public file URL (array when `multiple`)
 *   file             a stored file: { key, filename, size, mime } — the
 *                    object key, never a public URL (private by default)
 *   relation         id of an item of the content type with slug `to`
 *                    (array when `multiple`)
 *
 * Common options: required (checked when the item is published),
 * help, private (left out of the public read API), list (shown as a
 * column in the admin list), searchable (admin/API search matches it).
 *
 * Pure logic: no mongoose, no JSX, so plain Node (MCP stdio) can load it.
 */

export const FIELD_TYPES = [
  "text",
  "textarea",
  "number",
  "boolean",
  "date",
  "select",
  "list",
  "repeater",
  "media",
  "file",
  "relation",
];

const SUBFIELD_TYPES = ["text", "textarea", "number"];
const NAME_RE = /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const MAX_FIELDS = 60;
const MAX_ARRAY = 500;

export class ContentFieldError extends Error {
  constructor(errors) {
    const list = Array.isArray(errors) ? errors : [errors];
    super(list.join("; "));
    // matchRoute answers a "ValidationError" with 400 and its message.
    this.name = "ValidationError";
    this.errors = list;
  }
}

export function isObjectIdString(v) {
  return typeof v === "string" && OBJECT_ID_RE.test(v);
}

function str(v) {
  return typeof v === "string" ? v.trim() : "";
}

function normalizeOptions(options, where, errors) {
  if (!Array.isArray(options) || options.length === 0) {
    errors.push(`${where}: a select field needs options`);
    return [];
  }
  const out = [];
  const seen = new Set();
  for (const o of options) {
    const value = typeof o === "string" ? o.trim() : str(o?.value);
    const label = typeof o === "string" ? o.trim() : str(o?.label) || value;
    if (!value) continue;
    if (seen.has(value)) continue;
    seen.add(value);
    out.push({ label, value });
  }
  if (out.length === 0) errors.push(`${where}: a select field needs options`);
  return out;
}

/**
 * Check and clean a content type's field definitions.
 * Throws ContentFieldError listing every problem.
 */
export function normalizeFieldDefs(defs) {
  if (defs == null) return [];
  if (!Array.isArray(defs)) throw new ContentFieldError("fields must be an array");
  if (defs.length > MAX_FIELDS) throw new ContentFieldError(`at most ${MAX_FIELDS} fields`);

  const errors = [];
  const names = new Set();
  const out = [];

  defs.forEach((raw, i) => {
    const where = `field ${i + 1}`;
    if (!raw || typeof raw !== "object") {
      errors.push(`${where}: must be an object`);
      return;
    }
    const name = str(raw.name);
    const type = str(raw.type);
    if (!NAME_RE.test(name)) {
      errors.push(`${where}: name "${raw.name ?? ""}" must start with a letter and use letters, numbers or _`);
      return;
    }
    if (names.has(name)) {
      errors.push(`${where}: name "${name}" is used twice`);
      return;
    }
    names.add(name);
    if (!FIELD_TYPES.includes(type)) {
      errors.push(`${name}: type "${raw.type ?? ""}" is not one of ${FIELD_TYPES.join(", ")}`);
      return;
    }

    const def = {
      name,
      label: str(raw.label) || name,
      type,
      required: Boolean(raw.required),
    };
    if (str(raw.help)) def.help = str(raw.help);
    // Files are private unless said otherwise: a stored file is handed
    // out by a server that checks who asks (signed URL), never listed.
    if (raw.private === true || (type === "file" && raw.private !== false)) def.private = true;
    if (raw.list) def.list = true;
    if (raw.searchable && (type === "text" || type === "textarea")) def.searchable = true;

    if (type === "select") def.options = normalizeOptions(raw.options, name, errors);
    if (type === "relation") {
      const to = str(raw.to);
      if (!SLUG_RE.test(to)) errors.push(`${name}: a relation needs "to", the slug of a content type`);
      def.to = to;
    }
    if ((type === "relation" || type === "media") && raw.multiple) def.multiple = true;
    if (type === "repeater") {
      const subs = Array.isArray(raw.subfields) ? raw.subfields : [];
      const subNames = new Set();
      def.subfields = [];
      for (const s of subs) {
        const sName = str(s?.name);
        const sType = SUBFIELD_TYPES.includes(str(s?.type)) ? str(s.type) : "text";
        if (!NAME_RE.test(sName) || subNames.has(sName)) {
          errors.push(`${name}: subfield "${s?.name ?? ""}" needs a unique name of letters, numbers or _`);
          continue;
        }
        subNames.add(sName);
        def.subfields.push({ name: sName, label: str(s.label) || sName, type: sType });
      }
      if (def.subfields.length === 0) errors.push(`${name}: a repeater needs subfields`);
    }
    out.push(def);
  });

  if (errors.length) throw new ContentFieldError(errors);
  return out;
}

function isEmpty(v) {
  return v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
}

function checkText(v, def, errors) {
  if (typeof v === "number") return String(v);
  if (typeof v !== "string") {
    errors.push(`${def.name}: must be text`);
    return undefined;
  }
  return v;
}

function checkOne(v, def, errors) {
  switch (def.type) {
    case "text":
    case "textarea":
      return checkText(v, def, errors);
    case "number": {
      const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
      if (typeof n !== "number" || !Number.isFinite(n)) {
        errors.push(`${def.name}: must be a number`);
        return undefined;
      }
      return n;
    }
    case "boolean":
      if (v === true || v === "true") return true;
      if (v === false || v === "false") return false;
      errors.push(`${def.name}: must be true or false`);
      return undefined;
    case "date": {
      const d = v instanceof Date ? v : typeof v === "string" || typeof v === "number" ? new Date(v) : null;
      if (!d || Number.isNaN(d.getTime())) {
        errors.push(`${def.name}: must be a date`);
        return undefined;
      }
      return d;
    }
    case "select": {
      const value = typeof v === "string" ? v : String(v);
      if (!def.options.some((o) => o.value === value)) {
        errors.push(`${def.name}: "${value}" is not one of ${def.options.map((o) => o.value).join(", ")}`);
        return undefined;
      }
      return value;
    }
    case "list": {
      if (!Array.isArray(v)) {
        errors.push(`${def.name}: must be a list of texts`);
        return undefined;
      }
      if (v.length > MAX_ARRAY) {
        errors.push(`${def.name}: at most ${MAX_ARRAY} entries`);
        return undefined;
      }
      const out = [];
      for (const s of v) {
        if (typeof s !== "string" && typeof s !== "number") {
          errors.push(`${def.name}: every entry must be text`);
          return undefined;
        }
        const t = String(s).trim();
        if (t) out.push(t);
      }
      return out;
    }
    case "repeater": {
      if (!Array.isArray(v)) {
        errors.push(`${def.name}: must be a list of entries`);
        return undefined;
      }
      if (v.length > MAX_ARRAY) {
        errors.push(`${def.name}: at most ${MAX_ARRAY} entries`);
        return undefined;
      }
      const out = [];
      for (const row of v) {
        if (!row || typeof row !== "object" || Array.isArray(row)) {
          errors.push(`${def.name}: every entry must be an object`);
          return undefined;
        }
        const clean = {};
        for (const sub of def.subfields) {
          const sv = row[sub.name];
          if (isEmpty(sv)) continue;
          const checked = checkOne(sv, { ...sub, name: `${def.name}.${sub.name}` }, errors);
          if (checked !== undefined) clean[sub.name] = checked;
        }
        if (Object.keys(clean).length) out.push(clean);
      }
      return out;
    }
    case "media": {
      const one = (u) => {
        if (typeof u !== "string" || !u.trim()) {
          errors.push(`${def.name}: must be a file URL`);
          return undefined;
        }
        return u.trim();
      };
      if (def.multiple) {
        const arr = Array.isArray(v) ? v : [v];
        if (arr.length > MAX_ARRAY) {
          errors.push(`${def.name}: at most ${MAX_ARRAY} files`);
          return undefined;
        }
        const out = arr.map(one).filter((u) => u !== undefined);
        return out.length === arr.length ? out : undefined;
      }
      return one(Array.isArray(v) ? v[0] : v);
    }
    case "file": {
      if (!v || typeof v !== "object" || Array.isArray(v) || typeof v.key !== "string" || !v.key.trim()) {
        errors.push(`${def.name}: must be a stored file { key, filename, size, mime }`);
        return undefined;
      }
      const out = { key: v.key.trim() };
      if (typeof v.filename === "string") out.filename = v.filename;
      if (Number.isFinite(Number(v.size)) && v.size !== null && v.size !== "") out.size = Number(v.size);
      if (typeof v.mime === "string") out.mime = v.mime;
      return out;
    }
    case "relation": {
      const toId = (x) => {
        const id = x && typeof x === "object" && x._id ? String(x._id) : typeof x === "string" ? x.trim() : "";
        if (!isObjectIdString(id)) {
          errors.push(`${def.name}: "${typeof x === "string" ? x : JSON.stringify(x)}" is not an item id`);
          return undefined;
        }
        return id;
      };
      if (def.multiple) {
        const arr = Array.isArray(v) ? v : [v];
        const ids = arr.map(toId);
        if (ids.some((x) => x === undefined)) return undefined;
        return [...new Set(ids)];
      }
      return toId(Array.isArray(v) ? v[0] : v);
    }
    default:
      return undefined;
  }
}

/**
 * Check item data against field definitions.
 *
 *   validateItemData(defs, data, { requireRequired })
 *     → { data, relations: [{ def, ids }] }
 *
 * Unknown keys are refused (a typo shouldn't vanish silently). Empty
 * values ("" / null / []) clear the field. `requireRequired` (the item
 * is or becomes published) makes required fields mandatory.
 * Throws ContentFieldError with every problem found.
 */
export function validateItemData(defs = [], input = {}, { requireRequired = false } = {}) {
  if (input == null) input = {};
  if (typeof input !== "object" || Array.isArray(input)) {
    throw new ContentFieldError("data must be an object of field values");
  }
  const errors = [];
  const byName = new Map(defs.map((d) => [d.name, d]));

  for (const key of Object.keys(input)) {
    if (!byName.has(key)) {
      errors.push(
        defs.length
          ? `unknown field "${key}" (fields: ${defs.map((d) => d.name).join(", ")})`
          : `unknown field "${key}": this content type has no fields`,
      );
    }
  }

  const data = {};
  const relations = [];
  for (const def of defs) {
    const v = input[def.name];
    if (isEmpty(v)) {
      if (requireRequired && def.required) errors.push(`${def.label} is required to publish`);
      continue;
    }
    const checked = checkOne(v, def, errors);
    if (checked === undefined) continue;
    if (isEmpty(checked)) {
      if (requireRequired && def.required) errors.push(`${def.label} is required to publish`);
      continue;
    }
    data[def.name] = checked;
    if (def.type === "relation") {
      relations.push({ def, ids: Array.isArray(checked) ? checked : [checked] });
    }
  }

  if (errors.length) throw new ContentFieldError(errors);
  return { data, relations };
}

/** Every related item id in the data (for the `refs` index). */
export function collectRefs(defs = [], data = {}) {
  const refs = new Set();
  for (const def of defs) {
    if (def.type !== "relation") continue;
    const v = data?.[def.name];
    for (const id of Array.isArray(v) ? v : v ? [v] : []) {
      if (isObjectIdString(String(id))) refs.add(String(id));
    }
  }
  return [...refs];
}

/** Drop private fields (the public read API's view of an item). */
export function publicData(defs = [], data = {}) {
  const out = {};
  for (const def of defs) {
    if (def.private) continue;
    if (data && data[def.name] !== undefined) out[def.name] = data[def.name];
  }
  return out;
}
