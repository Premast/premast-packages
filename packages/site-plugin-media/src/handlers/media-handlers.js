import { presignUpload, presignDownload, deleteObject, isOwnKey } from "../storage/spaces.js";

/**
 * POST /api/media/presign
 * Body: { filename, contentType, private? }
 * Returns: { key, uploadUrl, publicUrl } (publicUrl null when private)
 *
 * Browser uploads directly to Spaces via the presigned URL, then
 * calls POST /api/media to record metadata.
 */
export async function presignHandler(request, _params, { session }) {
  const body = await safeJson(request);
  if (!body) return Response.json({ error: "Invalid JSON body" }, { status: 400 });

  const { filename, contentType } = body;
  if (!filename || typeof filename !== "string") {
    return Response.json({ error: "filename is required" }, { status: 400 });
  }

  try {
    const result = await presignUpload({
      filename,
      contentType,
      isPrivate: body.private === true,
    });
    return Response.json({
      ...result,
      uploadedBy: session?.userId ?? null,
    });
  } catch (err) {
    return Response.json(
      { error: err.message || "Failed to presign upload" },
      { status: 500 },
    );
  }
}

/**
 * POST /api/media
 * Body: { key, url, filename, mime, size, width?, height?, alt?, private? }
 * Records a MediaFile row after a successful direct upload. A private
 * file has no url.
 */
export async function createHandler(request, _params, { connectDB, models, session }) {
  await connectDB();
  const MediaFile = models.MediaFile;
  if (!MediaFile) return Response.json({ error: "MediaFile model not registered" }, { status: 500 });

  const body = await safeJson(request);
  if (!body) return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  const { key, url, filename, mime, size, width, height, alt } = body;
  const isPrivate = body.private === true;
  if (!key || (!url && !isPrivate)) {
    return Response.json({ error: "key and url are required" }, { status: 400 });
  }
  const doc = await MediaFile.create({
    key,
    url: isPrivate ? "" : url,
    private: isPrivate,
    filename: filename || "",
    mime: mime || "",
    size: size ?? 0,
    width: width ?? null,
    height: height ?? null,
    alt: alt || "",
    uploadedBy: session?.userId ?? null,
  });
  return Response.json({ data: doc }, { status: 201 });
}

/**
 * GET /api/media
 * Query: ?limit=50&before=<ISO date>&q=<search>&private=1
 * Returns the most recent uploads, paginated with a cursor. Public
 * files by default (what an image picker can use); private=1 lists the
 * private ones instead.
 */
export async function listHandler(request, _params, { connectDB, models }) {
  await connectDB();
  const MediaFile = models.MediaFile;
  if (!MediaFile) return Response.json({ error: "MediaFile model not registered" }, { status: 500 });

  const url = new URL(request.url);
  const limit = Math.min(Number(url.searchParams.get("limit") || 50), 200);
  const before = url.searchParams.get("before");
  const q = url.searchParams.get("q");

  const filter = {};
  if (before) {
    const d = new Date(before);
    if (!Number.isNaN(d.getTime())) filter.createdAt = { $lt: d };
  }
  if (q) filter.filename = { $regex: escapeRegex(q), $options: "i" };
  // Older rows have no `private` field: they are public.
  filter.private = url.searchParams.get("private") === "1" ? true : { $ne: true };

  const items = await MediaFile.find(filter)
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  const nextBefore = items.length === limit ? items[items.length - 1].createdAt : null;
  return Response.json({ data: items, nextBefore });
}

/** GET /api/media/:id */
export async function getHandler(_request, params, { connectDB, models }) {
  await connectDB();
  const MediaFile = models.MediaFile;
  if (!MediaFile) return Response.json({ error: "MediaFile model not registered" }, { status: 500 });

  const doc = await MediaFile.findById(params.id).lean();
  if (!doc) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ data: doc });
}

/** DELETE /api/media/:id — removes the Spaces object, then the DB row. */
export async function deleteHandler(_request, params, { connectDB, models }) {
  await connectDB();
  const MediaFile = models.MediaFile;
  if (!MediaFile) return Response.json({ error: "MediaFile model not registered" }, { status: 500 });

  const doc = await MediaFile.findById(params.id);
  if (!doc) return Response.json({ error: "Not found" }, { status: 404 });

  try {
    await deleteObject({ key: doc.key });
  } catch (err) {
    console.error("[premast/media] failed to delete remote object:", err);
  }
  await doc.deleteOne();
  return Response.json({ ok: true });
}

/**
 * GET /api/media/signed-url?key=<key>&expires=300
 * A short-lived download link to a stored file (private or not) that
 * is in this site's media library. For signed-in editors, and for a
 * server holding the site's read key (e.g. Premast Classic handing a
 * template's zip to a signed-in user).
 */
export async function signedUrlHandler(request, _params, { connectDB, models }) {
  const url = new URL(request.url);
  const key = url.searchParams.get("key") || "";
  if (!key || !isOwnKey(key)) {
    return Response.json({ error: "key is required and must be in this site's storage folder" }, { status: 400 });
  }
  await connectDB();
  const MediaFile = models.MediaFile;
  if (!MediaFile) return Response.json({ error: "MediaFile model not registered" }, { status: 500 });
  const doc = await MediaFile.findOne({ key }).lean();
  if (!doc) return Response.json({ error: "Not found" }, { status: 404 });

  const expiresIn = Math.min(Math.max(Number(url.searchParams.get("expires")) || 300, 30), 3600);
  try {
    const signed = await presignDownload({ key, filename: doc.filename, expiresIn });
    return Response.json(
      { url: signed, expiresIn, filename: doc.filename, size: doc.size },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (err) {
    return Response.json({ error: err.message || "Failed to sign" }, { status: 500 });
  }
}

async function safeJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
