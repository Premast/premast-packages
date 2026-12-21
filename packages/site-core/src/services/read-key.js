import crypto from "node:crypto";

/**
 * The site's read key (PREMAST_READ_KEY, 24+ characters): a server
 * that holds it (e.g. Premast Classic) sends `Authorization: Bearer
 * <key>` to read private fields over the public read API and to get
 * signed links to private files. Compared in constant time.
 */
function digest(s) {
  return crypto.createHash("sha256").update(String(s)).digest();
}

export function hasReadKey(request) {
  const key = process.env.PREMAST_READ_KEY;
  if (!key || key.length < 24) return false;
  const header = request?.headers?.get?.("authorization") || "";
  const m = header.match(/^Bearer\s+(.+)$/i);
  if (!m) return false;
  return crypto.timingSafeEqual(digest(m[1].trim()), digest(key));
}
