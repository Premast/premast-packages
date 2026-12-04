"use client";

import { ArrowLeftOutlined, CheckCircleOutlined, EyeOutlined } from "@ant-design/icons";
import { Button, Flex, Input, Switch, Typography, message, theme as antdTheme } from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ContentFieldsForm } from "./ContentFieldsForm.jsx";

const { Text } = Typography;

const TITLE_MAX = 60;
const DESCRIPTION_MAX = 155;

function parseContent(content) {
  try {
    const parsed = JSON.parse(content || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return {
        ...parsed,
        root: parsed.root && typeof parsed.root === "object" ? parsed.root : { props: {} },
        content: Array.isArray(parsed.content) ? parsed.content : [],
      };
    }
  } catch { /* not JSON */ }
  return { root: { props: {} }, content: [] };
}

function toSlug(text) {
  return String(text || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function timeAgo(date) {
  if (!date) return "";
  const s = Math.max(0, Math.round((Date.now() - new Date(date).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(date).toLocaleDateString();
}

/**
 * Editor for items of a "fields" content type: data the site lays
 * out, edited as a form (title, address, typed fields) with the
 * search snippet on the side. SEO title and description are kept in
 * the item's Puck root props, where the SEO plugin, the list's SEO
 * score and the site's metadata already read them.
 */
export function AdminContentFieldsEditor({ item, onReload }) {
  const { token } = antdTheme.useToken();
  const type = item.contentType || {};
  const fields = type.fields || [];
  const [title, setTitle] = useState(item.title || "");
  const [slug, setSlug] = useState(item.slug || "");
  const [data, setData] = useState(item.data || {});
  const [puck, setPuck] = useState(() => parseContent(item.content));
  const [published, setPublished] = useState(Boolean(item.published));
  const [savedAt, setSavedAt] = useState(item.updatedAt);
  const [savedSlug, setSavedSlug] = useState(item.slug || "");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [, tick] = useState(0);

  // Keep "Saved x min ago" fresh.
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const rootProps = puck.root?.props || {};
  const setRootProp = (key, value) => {
    setPuck((p) => ({ ...p, root: { ...(p.root || {}), props: { ...(p.root?.props || {}), [key]: value } } }));
    setDirty(true);
  };

  const prefix = type.urlPrefix || "";
  const siteHost = useMemo(() => (typeof window !== "undefined" ? window.location.host : ""), []);
  const path = `${prefix}/${savedSlug}`;

  const save = useCallback(
    async (extra = {}) => {
      setSaving(true);
      try {
        const res = await fetch(`/api/content-items/${item._id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            slug: toSlug(slug),
            data,
            content: JSON.stringify(puck),
            ...extra,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Save failed");
        setSavedAt(json.data?.updatedAt || new Date().toISOString());
        setSlug(json.data?.slug ?? slug);
        setSavedSlug(json.data?.slug ?? slug);
        if (json.data?.data) setData(json.data.data);
        if ("published" in extra) setPublished(Boolean(json.data?.published));
        setDirty(false);
        message.success(extra.published === true ? "Saved and live" : "Saved");
        onReload?.(json.data);
        return true;
      } catch (e) {
        message.error(e.message);
        return false;
      } finally {
        setSaving(false);
      }
    },
    [item._id, title, slug, data, puck, onReload],
  );

  const metaTitle = rootProps.metaTitle || "";
  const metaDescription = rootProps.metaDescription || "";
  const seoGood = metaTitle.length >= 20 && metaTitle.length <= TITLE_MAX && metaDescription.length >= 70 && metaDescription.length <= DESCRIPTION_MAX;

  const card = {
    border: `1px solid ${token.colorBorderSecondary}`,
    borderRadius: 12,
    padding: 16,
    background: token.colorBgContainer,
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <Flex
        align="center"
        justify="space-between"
        gap={12}
        style={{
          minHeight: 56,
          padding: "0 24px",
          borderBottom: `1px solid ${token.colorBorderSecondary}`,
          background: token.colorBgContainer,
          position: "sticky",
          top: 0,
          zIndex: 5,
        }}
      >
        <Flex align="center" gap={10} style={{ minWidth: 0 }}>
          <Button type="text" size="small" icon={<ArrowLeftOutlined />} href={`/admin/content?type=${type._id}`} aria-label="Back to list" />
          <Text type="secondary" style={{ whiteSpace: "nowrap" }}>
            <a href={`/admin/content?type=${type._id}`} style={{ color: "inherit" }}>{type.name}</a>
            {"  ›  "}
          </Text>
          <Text strong ellipsis style={{ maxWidth: 420 }}>{title || "Untitled"}</Text>
          <Flex align="center" gap={6}>
            <span style={{ width: 7, height: 7, borderRadius: 7, background: published ? token.colorSuccess : token.colorTextQuaternary }} />
            <Text style={{ fontSize: 13 }}>{published ? "Live" : "Draft"}</Text>
            <Switch
              size="small"
              aria-label="Live"
              checked={published}
              loading={saving}
              onChange={(checked) => save({ published: checked })}
            />
          </Flex>
        </Flex>
        <Flex align="center" gap={10}>
          <Text type="secondary" style={{ fontSize: 13, whiteSpace: "nowrap" }}>
            {dirty ? "Unsaved changes" : (
              <>
                <CheckCircleOutlined /> Saved {timeAgo(savedAt)}
              </>
            )}
          </Text>
          {published ? (
            <Button icon={<EyeOutlined />} href={path} target="_blank">
              View on site
            </Button>
          ) : null}
          <Button type="primary" loading={saving} onClick={() => save()}>
            Save
          </Button>
        </Flex>
      </Flex>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) 340px",
          gap: 28,
          padding: "24px 24px 48px",
          alignItems: "start",
        }}
      >
        <Flex vertical gap={18} style={{ minWidth: 0 }}>
          <div>
            <label htmlFor="item-title" style={{ fontSize: 13, fontWeight: 500, display: "block", marginBottom: 6 }}>Title</label>
            <Input
              id="item-title"
              size="large"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setDirty(true);
              }}
            />
          </div>
          <div>
            <label htmlFor="item-slug" style={{ fontSize: 13, fontWeight: 500, display: "block", marginBottom: 6 }}>Page address</label>
            <Input
              id="item-slug"
              addonBefore={`${siteHost}${prefix}/`}
              value={slug}
              onChange={(e) => {
                setSlug(e.target.value);
                setDirty(true);
              }}
              onBlur={() => setSlug(toSlug(slug))}
            />
            <Text type="secondary" style={{ fontSize: 12 }}>
              Changing it adds a 301 from the old address.
            </Text>
          </div>
          <ContentFieldsForm
            fields={fields}
            value={data}
            onChange={(next) => {
              setData(next);
              setDirty(true);
            }}
          />
        </Flex>

        <Flex vertical gap={16} style={{ position: "sticky", top: 72 }}>
          <div style={card}>
            <Flex justify="space-between" align="center" style={{ marginBottom: 10 }}>
              <Text strong>Search preview</Text>
              <Text style={{ fontSize: 13 }}>
                <span style={{ display: "inline-block", width: 7, height: 7, borderRadius: 7, marginRight: 6, background: seoGood ? token.colorSuccess : token.colorWarning }} />
                {seoGood ? "Good" : "Needs work"}
              </Text>
            </Flex>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {siteHost}{prefix.split("/").filter(Boolean).map((s) => ` › ${s}`).join("")}
            </Text>
            <div style={{ color: token.colorLink, fontSize: 17, lineHeight: 1.3, margin: "4px 0" }}>
              {metaTitle || title || "Page title"}
            </div>
            <Text type="secondary" style={{ fontSize: 13 }}>
              {metaDescription || "Add a meta description so search shows what this page is about."}
            </Text>
          </div>

          <CountedField
            id="seo-title"
            label="SEO title"
            value={metaTitle}
            max={TITLE_MAX}
            multiline
            minRows={1}
            onChange={(v) => setRootProp("metaTitle", v.replace(/\n/g, " "))}
          />
          <CountedField
            id="seo-description"
            label="Meta description"
            value={metaDescription}
            max={DESCRIPTION_MAX}
            multiline
            onChange={(v) => setRootProp("metaDescription", v)}
          />

          <div style={card}>
            <Text strong style={{ display: "block", marginBottom: 8 }}>On the site</Text>
            <Detail label="Address" value={path} />
            <Detail label="Added" value={item.createdAt ? new Date(item.createdAt).toLocaleDateString() : "—"} />
            <Detail label="Updated" value={savedAt ? new Date(savedAt).toLocaleString() : "—"} />
          </div>
        </Flex>
      </div>
    </div>
  );
}

function Detail({ label, value }) {
  return (
    <Flex gap={12} style={{ fontSize: 13, padding: "3px 0" }}>
      <Text type="secondary" style={{ width: 70, flexShrink: 0 }}>{label}</Text>
      <Text style={{ wordBreak: "break-all" }}>{value}</Text>
    </Flex>
  );
}

function CountedField({ id, label, value, max, onChange, multiline, minRows = 3 }) {
  const { token } = antdTheme.useToken();
  const n = value.length;
  const pct = Math.min(100, Math.round((n / max) * 100));
  const color = n === 0 ? token.colorBorder : n > max ? token.colorError : n < max * 0.4 ? token.colorWarning : token.colorSuccess;
  const Comp = multiline ? Input.TextArea : Input;
  return (
    <div>
      <Flex justify="space-between" style={{ marginBottom: 6 }}>
        <label htmlFor={id} style={{ fontSize: 13, fontWeight: 500 }}>{label}</label>
        <Text type={n > max ? "danger" : "secondary"} style={{ fontSize: 12 }}>
          {n} / {max}
        </Text>
      </Flex>
      <Comp
        id={id}
        value={value}
        autoSize={multiline ? { minRows, maxRows: 6 } : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      <div style={{ height: 3, borderRadius: 3, background: token.colorFillSecondary, marginTop: 6 }}>
        <div style={{ width: `${pct}%`, height: 3, borderRadius: 3, background: color }} />
      </div>
    </div>
  );
}
