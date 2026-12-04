"use client";

import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { Button, Checkbox, Flex, Input, Modal, Radio, Select, Typography, message, theme as antdTheme } from "antd";
import { useEffect, useState } from "react";

const { Text } = Typography;

const TYPE_OPTIONS = [
  { value: "text", label: "Text" },
  { value: "textarea", label: "Long text" },
  { value: "number", label: "Number" },
  { value: "boolean", label: "Yes / no" },
  { value: "date", label: "Date" },
  { value: "select", label: "Choice" },
  { value: "list", label: "List of texts" },
  { value: "repeater", label: "Rows (e.g. FAQ)" },
  { value: "media", label: "Image" },
  { value: "file", label: "File (private)" },
  { value: "relation", label: "Link to another type" },
];

function toName(label) {
  const words = String(label || "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return "";
  const name = words
    .map((w, i) => (i === 0 ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()))
    .join("");
  return /^[a-zA-Z]/.test(name) ? name : `f${name}`;
}

// Repeater subfields are written one per line: "Question" or "Answer: long".
function subfieldsToText(subs = []) {
  return subs.map((s) => (s.type === "textarea" ? `${s.label}: long` : s.type === "number" ? `${s.label}: number` : s.label)).join("\n");
}
function textToSubfields(text) {
  return String(text || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const [label, kind] = line.split(":").map((x) => x.trim());
      const type = kind === "long" ? "textarea" : kind === "number" ? "number" : "text";
      return { name: toName(label), label, type };
    });
}

/**
 * Edit a content type's typed fields and how its items are edited
 * (Puck page blocks, or a form of fields). Saves with
 * PATCH /api/content-types/:id { fields, editor }.
 */
export function ContentTypeFieldsModal({ type, contentTypes = [], open, onClose, onSaved }) {
  const { token } = antdTheme.useToken();
  const [rows, setRows] = useState([]);
  const [editor, setEditor] = useState("blocks");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !type) return;
    setEditor(type.editor || "blocks");
    setRows(
      (type.fields || []).map((f) => ({
        ...f,
        _named: true,
        _options: (f.options || []).map((o) => (o.label === o.value ? o.value : `${o.label}=${o.value}`)).join("\n"),
        _subfields: subfieldsToText(f.subfields),
      })),
    );
  }, [open, type]);

  const update = (i, patch) => setRows((r) => r.map((row, j) => (j === i ? { ...row, ...patch } : row)));
  const move = (i, d) =>
    setRows((r) => {
      const next = [...r];
      const j = i + d;
      if (j < 0 || j >= next.length) return next;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const save = async () => {
    const fields = rows.map((r) => {
      const def = {
        name: r.name,
        label: r.label,
        type: r.type,
        required: Boolean(r.required),
        list: Boolean(r.list),
      };
      if (r.help) def.help = r.help;
      if (r.type === "file") def.private = r.private !== false;
      else if (r.private) def.private = true;
      if (r.searchable && (r.type === "text" || r.type === "textarea")) def.searchable = true;
      if (r.type === "select") {
        def.options = String(r._options || "")
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean)
          .map((l) => {
            const [label, value] = l.split("=").map((x) => x.trim());
            return { label, value: value || label };
          });
      }
      if (r.type === "relation") {
        def.to = r.to;
        if (r.multiple) def.multiple = true;
      }
      if (r.type === "media" && r.multiple) def.multiple = true;
      if (r.type === "repeater") def.subfields = textToSubfields(r._subfields);
      return def;
    });
    setSaving(true);
    try {
      const res = await fetch(`/api/content-types/${type._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields, editor }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Save failed");
      message.success("Fields saved");
      onSaved?.(json.data);
      onClose();
    } catch (e) {
      message.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const rowStyle = {
    border: `1px solid ${token.colorBorderSecondary}`,
    borderRadius: 10,
    padding: 12,
  };

  return (
    <Modal
      title={type ? `Fields of ${type.name}` : "Fields"}
      open={open}
      onCancel={onClose}
      onOk={save}
      okText="Save fields"
      confirmLoading={saving}
      width={820}
      destroyOnHidden
    >
      <Flex vertical gap={14} style={{ marginTop: 8 }}>
        <div>
          <Text strong style={{ display: "block", marginBottom: 6 }}>Items are edited as</Text>
          <Radio.Group value={editor} onChange={(e) => setEditor(e.target.value)}>
            <Radio value="blocks">Page blocks (Puck), fields on the side</Radio>
            <Radio value="fields">A form of fields: data the site lays out</Radio>
          </Radio.Group>
        </div>

        {rows.length === 0 ? (
          <Text type="secondary">No fields yet. Add one for each value an item has (a category, images, a file, an FAQ…).</Text>
        ) : null}

        {rows.map((r, i) => (
          <div key={i} style={rowStyle} data-testid="field-row">
            <Flex gap={8} align="flex-start">
              <Flex vertical gap={8} style={{ flex: 1, minWidth: 0 }}>
                <Flex gap={8}>
                  <Input
                    aria-label="Field label"
                    placeholder="Label (e.g. Category)"
                    value={r.label}
                    onChange={(e) => {
                      const label = e.target.value;
                      update(i, r._named ? { label } : { label, name: toName(label) });
                    }}
                    style={{ flex: 2 }}
                  />
                  <Input
                    aria-label="Field name"
                    placeholder="name"
                    value={r.name}
                    onChange={(e) => update(i, { name: e.target.value, _named: true })}
                    style={{ flex: 1, fontFamily: "monospace" }}
                  />
                  <Select
                    aria-label="Field type"
                    value={r.type}
                    onChange={(v) => update(i, { type: v })}
                    options={TYPE_OPTIONS}
                    style={{ width: 190 }}
                  />
                </Flex>
                {r.type === "relation" ? (
                  <Flex gap={12} align="center">
                    <Select
                      aria-label="Linked type"
                      placeholder="Links to…"
                      value={r.to || undefined}
                      onChange={(v) => update(i, { to: v })}
                      options={contentTypes.map((t) => ({ value: t.slug, label: t.name }))}
                      style={{ width: 260 }}
                    />
                    <Checkbox checked={Boolean(r.multiple)} onChange={(e) => update(i, { multiple: e.target.checked })}>
                      More than one
                    </Checkbox>
                  </Flex>
                ) : null}
                {r.type === "media" ? (
                  <Checkbox checked={Boolean(r.multiple)} onChange={(e) => update(i, { multiple: e.target.checked })}>
                    Several images (the first is the cover)
                  </Checkbox>
                ) : null}
                {r.type === "select" ? (
                  <Input.TextArea
                    aria-label="Choices"
                    placeholder={"One choice per line. Label=value when they differ."}
                    autoSize={{ minRows: 2, maxRows: 6 }}
                    value={r._options}
                    onChange={(e) => update(i, { _options: e.target.value })}
                  />
                ) : null}
                {r.type === "repeater" ? (
                  <Input.TextArea
                    aria-label="Row fields"
                    placeholder={"One per line, e.g.\nQuestion\nAnswer: long"}
                    autoSize={{ minRows: 2, maxRows: 6 }}
                    value={r._subfields}
                    onChange={(e) => update(i, { _subfields: e.target.value })}
                  />
                ) : null}
                <Input
                  aria-label="Help text"
                  placeholder="Help text (optional)"
                  value={r.help || ""}
                  onChange={(e) => update(i, { help: e.target.value })}
                />
                <Flex gap={16} wrap>
                  <Checkbox checked={Boolean(r.required)} onChange={(e) => update(i, { required: e.target.checked })}>
                    Needed to publish
                  </Checkbox>
                  <Checkbox checked={Boolean(r.list)} onChange={(e) => update(i, { list: e.target.checked })}>
                    Show in the list
                  </Checkbox>
                  {r.type === "text" || r.type === "textarea" ? (
                    <Checkbox checked={Boolean(r.searchable)} onChange={(e) => update(i, { searchable: e.target.checked })}>
                      Search looks here
                    </Checkbox>
                  ) : null}
                  <Checkbox
                    checked={r.type === "file" ? r.private !== false : Boolean(r.private)}
                    onChange={(e) => update(i, { private: e.target.checked })}
                  >
                    Private (not in the public API)
                  </Checkbox>
                </Flex>
              </Flex>
              <Flex vertical gap={2}>
                <Button size="small" type="text" icon={<ArrowUpOutlined />} disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up" />
                <Button size="small" type="text" icon={<ArrowDownOutlined />} disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label="Move down" />
                <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => setRows((x) => x.filter((_, j) => j !== i))} aria-label="Remove field" />
              </Flex>
            </Flex>
          </div>
        ))}

        <div>
          <Button icon={<PlusOutlined />} onClick={() => setRows((r) => [...r, { label: "", name: "", type: "text" }])}>
            Add field
          </Button>
        </div>
        <Text type="secondary" style={{ fontSize: 12 }}>
          Removing a field hides its stored values; they are dropped from an item the next time it is saved.
        </Text>
      </Flex>
    </Modal>
  );
}
