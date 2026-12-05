/** Stream R2 PDF bytes with HTTP range semantics, including full-object requests. */
export async function pdfResponse(request: Request, bucket: R2Bucket, key: string, name: string) {
  const metadata = await bucket.head(key);
  if (!metadata) return Response.json({ error: "PDFが見つかりません" }, { status: 404 });
  const size = metadata.size;
  const requested = request.headers.get("range");
  let offset = 0, length = size;
  if (requested) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(requested);
    if (!match || (!match[1] && !match[2])) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    if (!match[1]) { length = Math.min(Number(match[2]), size); offset = size - length; }
    else { offset = Number(match[1]); length = Math.min(match[2] ? Number(match[2]) : size - 1, size - 1) - offset + 1; }
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || offset >= size || length <= 0)
      return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  }
  const object = await bucket.get(key, requested ? { range: { offset, length } } : undefined);
  if (!object) return Response.json({ error: "PDFが見つかりません" }, { status: 404 });
  const headers = new Headers({ "content-type": "application/pdf", "accept-ranges": "bytes", "content-length": String(length),
    "cache-control": "private, no-store, no-transform", etag: object.httpEtag,
    "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(name)}` });
  if (requested) headers.set("content-range", `bytes ${offset}-${offset + length - 1}/${size}`);
  return new Response(object.body, { status: requested ? 206 : 200, headers });
}
