"use client";

import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CloseOutlined,
  LockOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { Button, Flex, Input, InputNumber, Select, Switch, Tag, Typography, theme as antdTheme } from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePuckConfigOptional } from "../../PuckConfigContext.jsx";

const { Text } = Typography;

/**
 * The form for a content type's typed fields (ContentType.fields),
 * used by the fields-only item editor and the "Fields" panel of the
 * Puck item editor. `value` is the item's `data`; `onChange(next)`
 * gets the whole new object.
 *
 * Media and file fields use the pickers plugins register as custom
 * field types ("media" from site-plugin-media, "file" for stored
 * files), so they look the same here as in a block.
 */
export function ContentFieldsForm({ fields = [], value = {}, onChange, errors = {} }) {
  const set = useCallback(
    (name, v) => onChange({ ...(value || {}), [name]: v }),
    [value, onChange],
  );
  if (!fields.length) return null;
  return (
    <Flex vertical gap={18}>
      {fields.map((def) => (
        <FieldRow key={def.name} def={def} error={errors[def.name]}>
          <FieldInput def={def} value={value?.[def.name]} onChange={(v) => set(def.name, v)} />
        </FieldRow>
      ))}
    </Flex>
  );
}

function FieldRow({ def, error, children }) {
  return (
    <div data-field={def.name}>
      <Flex align="baseline" gap={8} style={{ marginBottom: 6 }}>
        <label style={{ fontSize: 13, fontWeight: 500 }}>
          {def.label}
          {def.required ? <span style={{ color: "var(--ant-color-error, #ff4d4f)" }}> *</span> : null}
        </label>
        {/* A file says "Private" in its own box. */}
        {def.private && def.type !== "file" ? (
          <Tag icon={<LockOutlined />} style={{ marginInlineEnd: 0 }}>
            Private
          </Tag>
        ) : null}
        {def.help ? (
          <Text type="secondary" style={{ fontSize: 12 }}>
            {def.help}
          </Text>
        ) : null}
      </Flex>
      {children}
      {error ? (
        <Text type="danger" style={{ fontSize: 12 }}>
          {error}
        </Text>
      ) : null}
    </div>
  );
}

export function FieldInput({ def, value, onChange }) {
  const puckConfig = usePuckConfigOptional();
  const fieldTypes = puckConfig?.fieldTypes || {};

  switch (def.type) {
    case "text":
      return <Input aria-label={def.label} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />;
    case "textarea":
      return (
        <Input.TextArea
          aria-label={def.label}
          value={value ?? ""}
          autoSize={{ minRows: 3, maxRows: 14 }}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "number":
      return (
        <InputNumber
          aria-label={def.label}
          value={value ?? null}
          onChange={(v) => onChange(v ?? "")}
          style={{ width: 200 }}
        />
      );
    case "boolean":
      return <Switch aria-label={def.label} checked={Boolean(value)} onChange={onChange} />;
    case "date":
      return (
        <Input
          type="date"
          aria-label={def.label}
          value={toDateInput(value)}
          onChange={(e) => onChange(e.target.value)}
          style={{ width: 200 }}
        />
      );
    case "select":
      return (
        <Select
          aria-label={def.label}
          allowClear
          value={value || undefined}
          onChange={(v) => onChange(v ?? "")}
          options={(def.options || []).map((o) => ({ label: o.label, value: o.value }))}
          style={{ width: "100%" }}
        />
      );
    case "list":
      return <ListInput def={def} value={value} onChange={onChange} />;
    case "repeater":
      return <RepeaterInput def={def} value={value} onChange={onChange} />;
    case "relation":
      return <RelationSelect def={def} value={value} onChange={onChange} />;
    case "media":
      return <MediaInput def={def} value={value} onChange={onChange} Picker={fieldTypes.media} />;
    case "file":
      return <FileInput def={def} value={value} onChange={onChange} Picker={fieldTypes.file} />;
    default:
      return <Text type="secondary">Unknown field type “{def.type}”</Text>;
  }
}

function toDateInput(v) {
  if (!v) return "";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function move(arr, i, dir) {
  const next = [...arr];
  const j = i + dir;
  if (j < 0 || j >= next.length) return next;
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

function RowTools({ i, count, onMove, onRemove, label }) {
  return (
    <Flex gap={2} style={{ flexShrink: 0 }}>
      <Button size="small" type="text" icon={<ArrowUpOutlined />} disabled={i === 0} onClick={() => onMove(i, -1)} aria-label={`Move ${label} up`} />
      <Button size="small" type="text" icon={<ArrowDownOutlined />} disabled={i === count - 1} onClick={() => onMove(i, 1)} aria-label={`Move ${label} down`} />
      <Button size="small" type="text" icon={<CloseOutlined />} onClick={() => onRemove(i)} aria-label={`Remove ${label}`} />
    </Flex>
  );
}

function ListInput({ def, value, onChange }) {
  const items = Array.isArray(value) ? value : [];
  const { token } = antdTheme.useToken();
  return (
    <Flex vertical gap={6}>
      {items.map((v, i) => (
        <Flex
          key={i}
          align="center"
          gap={6}
          style={{ border: `1px solid ${token.colorBorderSecondary}`, borderRadius: 8, padding: "2px 4px 2px 2px" }}
        >
          <Input
            variant="borderless"
            aria-label={`${def.label} ${i + 1}`}
            value={v}
            onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))}
          />
          <RowTools
            i={i}
            count={items.length}
            label={`${def.label} ${i + 1}`}
            onMove={(a, d) => onChange(move(items, a, d))}
            onRemove={(a) => onChange(items.filter((_, j) => j !== a))}
          />
        </Flex>
      ))}
      <div>
        <Button size="small" icon={<PlusOutlined />} onClick={() => onChange([...items, ""])}>
          Add
        </Button>
      </div>
    </Flex>
  );
}

function RepeaterInput({ def, value, onChange }) {
  const rows = Array.isArray(value) ? value : [];
  const { token } = antdTheme.useToken();
  const setRow = (i, name, v) => onChange(rows.map((r, j) => (j === i ? { ...r, [name]: v } : r)));
  return (
    <Flex vertical gap={8}>
      {rows.map((row, i) => (
        <Flex
          key={i}
          gap={8}
          align="flex-start"
          style={{ border: `1px solid ${token.colorBorderSecondary}`, borderRadius: 8, padding: 10 }}
        >
          <Flex vertical gap={6} style={{ flex: 1, minWidth: 0 }}>
            {(def.subfields || []).map((sub) =>
              sub.type === "textarea" ? (
                <Input.TextArea
                  key={sub.name}
                  placeholder={sub.label}
                  aria-label={`${sub.label} ${i + 1}`}
                  autoSize={{ minRows: 2, maxRows: 8 }}
                  value={row?.[sub.name] ?? ""}
                  onChange={(e) => setRow(i, sub.name, e.target.value)}
                />
              ) : (
                <Input
                  key={sub.name}
                  placeholder={sub.label}
                  aria-label={`${sub.label} ${i + 1}`}
                  value={row?.[sub.name] ?? ""}
                  onChange={(e) => setRow(i, sub.name, e.target.value)}
                />
              ),
            )}
          </Flex>
          <RowTools
            i={i}
            count={rows.length}
            label={`${def.label} ${i + 1}`}
            onMove={(a, d) => onChange(move(rows, a, d))}
            onRemove={(a) => onChange(rows.filter((_, j) => j !== a))}
          />
        </Flex>
      ))}
      <div>
        <Button size="small" icon={<PlusOutlined />} onClick={() => onChange([...rows, {}])}>
          Add
        </Button>
      </div>
    </Flex>
  );
}

/**
 * Pick related items by title. Searches the related type on the
 * server (`/api/content-items?type=<to>&q=`), so it stays quick on a
 * collection of thousands.
 */
function RelationSelect({ def, value, onChange }) {
  const ids = useMemo(
    () => (Array.isArray(value) ? value : value ? [value] : []).map(String),
    [value],
  );
  const [options, setOptions] = useState([]);
  const [known, setKnown] = useState({});
  const [loading, setLoading] = useState(false);
  const timer = useRef(null);

  const search = useCallback(
    async (q) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ type: def.to, limit: "30", sort: "title" });
        if (q) params.set("q", q);
        const res = await fetch(`/api/content-items?${params}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Search failed");
        const opts = (json.data || []).map((it) => ({ value: String(it._id), label: it.title }));
        setOptions(opts);
        setKnown((k) => ({ ...k, ...Object.fromEntries(opts.map((o) => [o.value, o.label])) }));
      } catch {
        setOptions([]);
      } finally {
        setLoading(false);
      }
    },
    [def.to],
  );

  useEffect(() => {
    search("");
  }, [search]);

  // Titles for the chosen ids that the first page didn't bring.
  useEffect(() => {
    const missing = ids.filter((id) => !known[id]);
    if (!missing.length) return;
    let active = true;
    Promise.all(
      missing.map((id) =>
        fetch(`/api/content-items/${id}`)
          .then((r) => r.json())
          .then((j) => [id, j?.data?.title || id])
          .catch(() => [id, id]),
      ),
    ).then((pairs) => {
      if (active) setKnown((k) => ({ ...k, ...Object.fromEntries(pairs) }));
    });
    return () => {
      active = false;
    };
  }, [ids, known]);

  const merged = useMemo(() => {
    const seen = new Set(options.map((o) => o.value));
    const extra = ids.filter((id) => !seen.has(id)).map((id) => ({ value: id, label: known[id] || "…" }));
    return [...extra, ...options];
  }, [options, ids, known]);

  return (
    <Select
      aria-label={def.label}
      mode={def.multiple ? "multiple" : undefined}
      allowClear
      showSearch={{ filterOption: false, onSearch: (q) => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => search(q), 250);
      } }}
      loading={loading}
      value={def.multiple ? ids : ids[0]}
      onChange={(v) => onChange(v ?? (def.multiple ? [] : ""))}
      options={merged}
      placeholder={def.placeholder || "Choose…"}
      style={{ width: "100%" }}
    />
  );
}

/**
 * Media field. Uses the media plugin's picker ("media" field type)
 * for each file; `multiple` keeps an ordered list (first = cover).
 */
function MediaInput({ def, value, onChange, Picker }) {
  const { token } = antdTheme.useToken();
  if (!def.multiple) {
    // The picker prints its label (or name) above itself; the form row has one already.
    if (Picker) return <Picker value={value || ""} onChange={(v) => onChange(v || "")} name="" field={{ label: "" }} />;
    return <Input aria-label={def.label} value={value || ""} placeholder="https://…" onChange={(e) => onChange(e.target.value)} />;
  }
  const list = Array.isArray(value) ? value : value ? [value] : [];
  return (
    <Flex vertical gap={10}>
      {list.length ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 10 }}>
          {list.map((url, i) => (
            <div
              key={`${url}-${i}`}
              style={{ border: `1px solid ${token.colorBorderSecondary}`, borderRadius: 8, overflow: "hidden", background: token.colorFillQuaternary }}
            >
              <div style={{ aspectRatio: "16 / 10", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              </div>
              <Flex align="center" justify="space-between" style={{ padding: "2px 4px" }}>
                <Text type="secondary" style={{ fontSize: 11 }}>
                  {i === 0 ? "Cover" : `#${i + 1}`}
                </Text>
                <RowTools
                  i={i}
                  count={list.length}
                  label={`image ${i + 1}`}
                  onMove={(a, d) => onChange(move(list, a, d))}
                  onRemove={(a) => onChange(list.filter((_, j) => j !== a))}
                />
              </Flex>
            </div>
          ))}
        </div>
      ) : null}
      <AddMedia Picker={Picker} onAdd={(url) => url && onChange([...list, url])} />
    </Flex>
  );
}

function AddMedia({ Picker, onAdd }) {
  // A fresh picker each time a file is added, so it starts empty.
  const [n, setN] = useState(0);
  if (Picker) {
    return (
      <div style={{ maxWidth: 420 }}>
        <Picker
          key={n}
          value=""
          name=""
          field={{ label: "Add an image" }}
          onChange={(url) => {
            if (url) {
              onAdd(url);
              setN((x) => x + 1);
            }
          }}
        />
      </div>
    );
  }
  return (
    <Input.Search
      placeholder="https://… image URL"
      enterButton="Add"
      onSearch={(url) => {
        if (url.trim()) onAdd(url.trim());
      }}
      style={{ maxWidth: 420 }}
    />
  );
}

/**
 * Stored file ({ key, filename, size, mime }). The upload/replace UI
 * comes from the "file" field type when a plugin registers one (the
 * media plugin's private upload); without it the stored file shows
 * read-only.
 */
function FileInput({ def, value, onChange, Picker }) {
  const { token } = antdTheme.useToken();
  if (Picker) return <Picker value={value || null} onChange={(v) => onChange(v || "")} name={def.name} field={def} />;
  if (!value?.key) return <Text type="secondary">No file</Text>;
  return (
    <Flex
      align="center"
      gap={10}
      style={{ border: `1px solid ${token.colorBorderSecondary}`, borderRadius: 8, padding: "10px 12px" }}
    >
      <LockOutlined />
      <Text strong>{value.filename || value.key.split("/").pop()}</Text>
      {value.size ? <Text type="secondary">{formatBytes(value.size)}</Text> : null}
    </Flex>
  );
}

export function formatBytes(n) {
  if (!Number.isFinite(n)) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
