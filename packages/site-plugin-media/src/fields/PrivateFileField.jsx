"use client";

import { DeleteOutlined, DownloadOutlined, LockOutlined, PaperClipOutlined, SyncOutlined } from "@ant-design/icons";
import { Button, Flex, Tag, Typography, Upload, message, theme as antdTheme } from "antd";
import { useState } from "react";
import { uploadMediaFile } from "../client/upload.js";

const { Text } = Typography;

function formatBytes(n) {
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * The "file" field type: a stored file kept private in the bucket
 * (no public link). The value is { key, filename, size, mime }, the
 * shape site-core's typed fields check. Download asks the CMS for a
 * short-lived signed link; another server (Premast Classic) gets one
 * the same way with the site's read key.
 */
export function PrivateFileField({ value, onChange, field }) {
  const { token } = antdTheme.useToken();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const file = value && typeof value === "object" && value.key ? value : null;

  const upload = async (f) => {
    setBusy(true);
    setProgress(0);
    try {
      const saved = await uploadMediaFile(f, { private: true, onProgress: setProgress });
      onChange({ key: saved.key, filename: saved.filename || f.name, size: saved.size ?? f.size, mime: saved.mime || f.type || "" });
      message.success("File uploaded (private)");
    } catch (e) {
      message.error(e.message);
    } finally {
      setBusy(false);
    }
    return Upload.LIST_IGNORE;
  };

  const download = async () => {
    try {
      const res = await fetch(`/api/media/signed-url?${new URLSearchParams({ key: file.key, expires: "120" })}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not get a download link");
      window.open(json.url, "_blank", "noopener");
    } catch (e) {
      message.error(e.message);
    }
  };

  const picker = (label, icon) => (
    <Upload beforeUpload={upload} showUploadList={false} disabled={busy}>
      <Button size="small" type={file ? "text" : "default"} icon={icon} loading={busy}>
        {busy ? `${Math.round(progress * 100)}%` : label}
      </Button>
    </Upload>
  );

  return (
    <Flex
      align="center"
      gap={10}
      wrap
      style={{ border: `1px solid ${token.colorBorderSecondary}`, borderRadius: 8, padding: "10px 12px", background: token.colorBgContainer }}
    >
      <LockOutlined style={{ color: token.colorTextSecondary }} />
      {file ? (
        <>
          <Text strong ellipsis style={{ maxWidth: 280 }}>{file.filename || file.key.split("/").pop()}</Text>
          {file.size ? <Text type="secondary">{formatBytes(file.size)}</Text> : null}
          <Tag style={{ marginInlineEnd: 0 }}>Private</Tag>
          <Text type="secondary" style={{ fontSize: 12, flex: 1, minWidth: 160 }}>
            No public link: downloads use short signed links.
          </Text>
          <Button size="small" type="text" icon={<DownloadOutlined />} onClick={download}>
            Download
          </Button>
          {picker("Replace", <SyncOutlined />)}
          <Button size="small" type="text" danger icon={<DeleteOutlined />} aria-label="Remove file" onClick={() => onChange(null)} />
        </>
      ) : (
        <>
          <Text type="secondary" style={{ flex: 1 }}>No file yet. It is stored private.</Text>
          {picker("Upload file", <PaperClipOutlined />)}
        </>
      )}
    </Flex>
  );
}
