"use client";

import { DeleteOutlined, PlusOutlined, ReloadOutlined, SearchOutlined } from "@ant-design/icons";
import {
  Button,
  Empty,
  Flex,
  Form,
  Input,
  Modal,
  Popconfirm,
  Segmented,
  Select,
  Switch,
  Table,
  Tag,
  Typography,
  message,
  theme as antdTheme,
} from "antd";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FieldInput } from "./ContentFieldsForm.jsx";

const { Text } = Typography;

const PAGE_SIZES = [25, 50, 100];
const SORT_OPTIONS = [
  { value: "updated", label: "Recently updated" },
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "title", label: "Title A–Z" },
];

function SeoScoreBadge({ score }) {
  const { token } = antdTheme.useToken();
  const good = score >= 75;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, whiteSpace: "nowrap", color: good ? undefined : token.colorWarningText }}>
      <span style={{ width: 7, height: 7, borderRadius: 7, background: good ? token.colorSuccess : token.colorWarning }} />
      {good ? "Good" : "Needs work"}
    </span>
  );
}

function firstMedia(item, fields) {
  const def = fields.find((f) => f.type === "media");
  if (!def) return null;
  const v = item.data?.[def.name];
  return Array.isArray(v) ? v[0] : v || null;
}

function formatValue(def, v, titles) {
  if (v === undefined || v === null || v === "") return "—";
  switch (def.type) {
    case "relation": {
      const ids = Array.isArray(v) ? v : [v];
      return ids.map((id) => titles[String(id)] || "…").join(", ");
    }
    case "boolean":
      return v ? "Yes" : "No";
    case "date":
      return new Date(v).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
    case "select":
      return def.options?.find((o) => o.value === v)?.label ?? v;
    case "list":
    case "repeater":
    case "media":
      return Array.isArray(v) ? `${v.length}` : "1";
    case "file":
      return v?.filename || "File";
    default:
      return String(v);
  }
}

/**
 * Content list. For one content type it pages through the items on the
 * server (so a collection of thousands stays quick), with search,
 * Live/Draft tabs, a filter by related item (e.g. a category) and the
 * type's `list` fields as columns.
 */
export function AdminContentView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlType = searchParams.get("type");
  const { token } = antdTheme.useToken();

  const [contentTypes, setContentTypes] = useState([]);
  const [filterType, setFilterType] = useState(urlType);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({ all: 0, published: 0, draft: 0 });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("updated");
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [ref, setRef] = useState(null);
  const [titles, setTitles] = useState({});
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();
  const qTimer = useRef(null);

  const type = useMemo(() => contentTypes.find((t) => t._id === filterType) || null, [contentTypes, filterType]);
  const fields = type?.fields ?? [];
  const relationFilter = fields.find((f) => f.type === "relation");
  const listFields = fields.filter((f) => f.list);
  const hasMedia = fields.some((f) => f.type === "media");

  const fetchContentTypes = useCallback(async () => {
    try {
      const res = await fetch("/api/content-types");
      const json = await res.json();
      if (res.ok) setContentTypes(json.data ?? []);
    } catch { /* ignore */ }
  }, []);

  const fetchItems = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(pageSize), sort });
      if (filterType) params.set("contentType", filterType);
      if (status === "published") params.set("published", "true");
      if (status === "draft") params.set("published", "false");
      if (q) params.set("q", q);
      if (ref) params.set("ref", ref);
      const res = await fetch(`/api/content-items?${params}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load content");
      setItems(json.data ?? []);
      setTotal(json.total ?? 0);
      setCounts(json.counts ?? { all: 0, published: 0, draft: 0 });
    } catch (e) {
      message.error(e.message);
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [filterType, page, pageSize, sort, status, q, ref]);

  useEffect(() => {
    setFilterType(urlType);
    setPage(1);
    setRef(null);
    setQ("");
    setQInput("");
    setStatus("all");
  }, [urlType]);
  useEffect(() => { fetchContentTypes(); }, [fetchContentTypes]);
  useEffect(() => { fetchItems(); }, [fetchItems]);

  // Titles of the related items shown on this page, in one request.
  useEffect(() => {
    const ids = new Set();
    for (const def of listFields.filter((f) => f.type === "relation")) {
      for (const it of items) {
        const v = it.data?.[def.name];
        for (const id of Array.isArray(v) ? v : v ? [v] : []) if (!titles[String(id)]) ids.add(String(id));
      }
    }
    if (!ids.size) return;
    let active = true;
    fetch(`/api/content-items?${new URLSearchParams({ ids: [...ids].slice(0, 200).join(","), limit: "200" })}`)
      .then((r) => r.json())
      .then((j) => {
        if (!active) return;
        setTitles((t) => ({ ...t, ...Object.fromEntries((j.data || []).map((x) => [String(x._id), x.title])) }));
      })
      .catch(() => {});
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  const openCreate = () => {
    form.resetFields();
    if (filterType) {
      form.setFieldValue("contentType", filterType);
    } else if (contentTypes.length === 1) {
      form.setFieldValue("contentType", contentTypes[0]._id);
    }
    setModalOpen(true);
  };

  const openEdit = (id) => { router.push(`/admin/content/${id}`); };

  const handleTogglePublished = async (id, published) => {
    try {
      const res = await fetch(`/api/content-items/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ published }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Update failed");
      message.success(published ? "Content published" : "Content unpublished");
      fetchItems();
    } catch (e) {
      message.error(e.message);
    }
  };

  const handleDelete = async (id) => {
    try {
      const res = await fetch(`/api/content-items/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Delete failed");
      message.success("Content deleted");
      fetchItems();
    } catch (e) {
      message.error(e.message);
    }
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);

      const selectedType = contentTypes.find((t) => t._id === values.contentType);
      let initialContent = "";
      if (selectedType?.editor !== "fields" && selectedType?.templateContent) {
        try {
          const tpl = JSON.parse(selectedType.templateContent);
          const locked = {
            ...tpl,
            content: (tpl.content ?? []).map((block) => ({
              ...block,
              props: { ...block.props, _templateLocked: true },
            })),
          };
          initialContent = JSON.stringify(locked);
        } catch {
          initialContent = selectedType.templateContent;
        }
      }

      const body = JSON.stringify({
        title: values.title,
        slug: values.slug.trim().toLowerCase().replace(/\s+/g, "-"),
        contentType: values.contentType,
        content: initialContent,
        published: false,
      });

      const res = await fetch("/api/content-items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Save failed");
      message.success("Content created");
      setModalOpen(false);
      // A fields item is filled in on its own page.
      if (selectedType?.editor === "fields" && json.data?._id) {
        router.push(`/admin/content/${json.data._id}`);
        return;
      }
      fetchItems();
    } catch (e) {
      if (e?.errorFields) return;
      message.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    {
      title: type ? type.name.replace(/s$/, "") || "Title" : "Title",
      key: "title",
      ellipsis: true,
      render: (_, record) => {
        const prefix = record.contentType?.urlPrefix ?? "";
        const thumb = hasMedia ? firstMedia(record, fields) : null;
        return (
          <Flex align="center" gap={12} style={{ minWidth: 0 }}>
            {hasMedia ? (
              <div
                style={{
                  width: 64,
                  height: 40,
                  borderRadius: 6,
                  overflow: "hidden",
                  flexShrink: 0,
                  background: token.colorFillTertiary,
                  border: `1px solid ${token.colorBorderSecondary}`,
                }}
              >
                {thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumb} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : null}
              </div>
            ) : null}
            <Flex vertical style={{ minWidth: 0 }}>
              <Text ellipsis style={{ fontWeight: 500 }}>{record.title}</Text>
              <Text type="secondary" ellipsis style={{ fontSize: 12 }}>{prefix}/{record.slug}</Text>
            </Flex>
          </Flex>
        );
      },
    },
    ...(type
      ? []
      : [{
          title: "Type",
          dataIndex: ["contentType", "name"],
          key: "type",
          width: 140,
          render: (v) => <Tag>{v || "—"}</Tag>,
        }]),
    ...listFields.map((def) => ({
      title: def.label,
      key: `f:${def.name}`,
      width: def.type === "number" ? 90 : 180,
      align: def.type === "number" ? "right" : undefined,
      ellipsis: true,
      render: (_, record) => (
        <Text type={def.type === "relation" ? "secondary" : undefined}>{formatValue(def, record.data?.[def.name], titles)}</Text>
      ),
    })),
    {
      title: "SEO",
      key: "seo",
      width: 120,
      render: (_, record) => <SeoScoreBadge score={record.seoScore ?? 0} />,
    },
    {
      title: sort === "newest" || sort === "oldest" ? "Added" : "Updated",
      key: "date",
      width: 130,
      render: (_, record) => {
        const d = sort === "newest" || sort === "oldest" ? record.createdAt : record.updatedAt;
        return d ? new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";
      },
    },
    {
      title: "Live",
      dataIndex: "published",
      key: "published",
      width: 70,
      render: (v, record) => (
        <div onClick={(e) => e.stopPropagation()}>
          <Switch
            size="small"
            checked={v}
            aria-label={v ? "Live" : "Draft"}
            onChange={(checked) => handleTogglePublished(record._id, checked)}
          />
        </div>
      ),
    },
    {
      // A row opens its editor; deleting is a quiet icon, not a red word on every row.
      title: "",
      key: "actions",
      width: 48,
      render: (_, record) => (
        <div onClick={(e) => e.stopPropagation()}>
          <Popconfirm
            title="Delete this content?"
            description="This cannot be undone."
            onConfirm={() => handleDelete(record._id)}
            okText="Delete"
            okButtonProps={{ danger: true }}
          >
            <Button type="text" size="small" icon={<DeleteOutlined />} aria-label={`Delete ${record.title}`} />
          </Popconfirm>
        </div>
      ),
    },
  ];

  const tabLabel = (label, n) => (
    <span>
      {label} <span style={{ opacity: 0.55, marginLeft: 4 }}>{n.toLocaleString()}</span>
    </span>
  );

  return (
    <div>
      <Flex
        align="center"
        justify="space-between"
        style={{
          height: 56,
          padding: "0 24px",
          borderBottom: `1px solid ${token.colorBorderSecondary}`,
          background: token.colorBgContainer,
          flexShrink: 0,
        }}
      >
        <span style={{ fontSize: 14, fontWeight: 500 }}>
          {type ? type.name : "All Content"}
        </span>
        <Flex gap={8} align="center">
          <Select
            size="small"
            placeholder="All types"
            allowClear
            value={filterType}
            onChange={(val) => {
              if (val) {
                router.replace(`/admin/content?type=${val}`, { scroll: false });
              } else {
                router.replace("/admin/content", { scroll: false });
              }
            }}
            style={{ minWidth: 140 }}
            options={contentTypes.map((t) => ({ label: t.name, value: t._id }))}
          />
          <Button size="small" icon={<ReloadOutlined />} onClick={fetchItems}>
            Refresh
          </Button>
          <Button size="small" type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            New content
          </Button>
        </Flex>
      </Flex>

      <div style={{ padding: 24 }}>
        {type?.description ? (
          <Text type="secondary" style={{ display: "block", marginBottom: 14 }}>{type.description}</Text>
        ) : null}
        <Flex align="center" justify="space-between" gap={12} wrap style={{ marginBottom: 14 }}>
          <Flex align="center" gap={10} wrap>
            <Segmented
              value={status}
              onChange={(v) => { setStatus(v); setPage(1); }}
              options={[
                { value: "all", label: tabLabel("All", counts.all) },
                { value: "published", label: tabLabel("Live", counts.published) },
                { value: "draft", label: tabLabel("Drafts", counts.draft) },
              ]}
            />
            {relationFilter ? (
              <div style={{ width: 220 }}>
                <FieldInput
                  def={{
                    ...relationFilter,
                    multiple: false,
                    label: `Filter by ${relationFilter.label}`,
                    placeholder: `Any ${relationFilter.label.toLowerCase()}`,
                  }}
                  value={ref || ""}
                  onChange={(v) => { setRef(v || null); setPage(1); }}
                />
              </div>
            ) : null}
          </Flex>
          <Flex align="center" gap={10}>
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder={type ? `Search ${counts.all.toLocaleString()} ${type.name.toLowerCase()}` : "Search"}
              aria-label="Search"
              value={qInput}
              onChange={(e) => {
                const v = e.target.value;
                setQInput(v);
                clearTimeout(qTimer.current);
                qTimer.current = setTimeout(() => { setQ(v.trim()); setPage(1); }, 300);
              }}
              style={{ width: 260 }}
            />
            <Select
              aria-label="Sort"
              value={sort}
              onChange={(v) => { setSort(v); setPage(1); }}
              options={SORT_OPTIONS}
              style={{ width: 170 }}
            />
          </Flex>
        </Flex>

        {items.length === 0 && !loading ? (
          <Empty description={q || ref || status !== "all" ? "Nothing matches" : "No content yet"} style={{ padding: "48px 0" }} />
        ) : (
          <Table
            rowKey="_id"
            columns={columns}
            dataSource={items}
            loading={loading}
            pagination={{
              current: page,
              pageSize,
              total,
              showSizeChanger: true,
              pageSizeOptions: PAGE_SIZES,
              showTotal: (t, [a, b]) => `${a}–${b} of ${t.toLocaleString()}`,
              onChange: (p, s) => {
                if (s !== pageSize) { setPageSize(s); setPage(1); } else setPage(p);
              },
            }}
            scroll={{ x: 800 }}
            onRow={(record) => ({
              onClick: () => openEdit(record._id),
              style: { cursor: "pointer" },
            })}
          />
        )}
      </div>

      <Modal
        title="New content"
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={handleSubmit}
        confirmLoading={saving}
        destroyOnHidden
        width={560}
      >
        <Form form={form} layout="vertical" style={{ marginTop: 8 }}>
          <Form.Item
            name="contentType"
            label="Content Type"
            rules={[{ required: true, message: "Required" }]}
          >
            <Select
              placeholder="Select a template"
              options={contentTypes.map((t) => ({ label: t.name, value: t._id }))}
            />
          </Form.Item>
          <Form.Item
            name="title"
            label="Title"
            rules={[{ required: true, message: "Required" }]}
          >
            <Input
              placeholder="My New Article"
              onChange={(e) => {
                const slug = e.target.value
                  .toLowerCase()
                  .trim()
                  .replace(/[^a-z0-9\s-]/g, "")
                  .replace(/\s+/g, "-")
                  .replace(/-+/g, "-");
                form.setFieldValue("slug", slug);
              }}
            />
          </Form.Item>
          <Form.Item
            name="slug"
            label="Slug"
            rules={[{ required: true, message: "Required" }]}
            extra="Lowercase letters, numbers, and hyphens"
          >
            <Input placeholder="my-new-article" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
