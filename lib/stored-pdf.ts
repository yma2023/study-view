import { pdfResponse } from './pdf-response.ts';
export async function storedPdfResponse(request: Request, env: { DB: D1Database; BUCKET: R2Bucket }, id: string) {
  const row = await env.DB.prepare('SELECT storage_key AS storageKey,name FROM documents WHERE id=?').bind(id).first<{ storageKey: string; name: string }>();
  if (!row) return Response.json({ error: 'PDFが見つかりません' }, { status: 404 });
  if (new URL(request.url).searchParams.get("inspect") === "1") {
    const metadata = await env.BUCKET.head(row.storageKey);
    if (!metadata) return Response.json({ error: "missing_object" }, { status: 404 });
    const size = metadata.size;
    const first = await env.BUCKET.get(row.storageKey, { range: { offset: 0, length: Math.min(64, size) } });
    const last = await env.BUCKET.get(row.storageKey, { range: { offset: Math.max(0, size - 128), length: Math.min(128, size) } });
    const firstBytes = await new Response(first?.body).arrayBuffer();
    const lastBytes = await new Response(last?.body).arrayBuffer();
    return Response.json({ source: "r2-direct-v3", size, firstRangeBytes: firstBytes.byteLength, lastRangeBytes: lastBytes.byteLength,
      hasPdfHeader: new TextDecoder().decode(firstBytes).startsWith("%PDF-"), hasPdfEnd: new TextDecoder().decode(lastBytes).includes("%%EOF") },
      { headers: { "cache-control": "private, no-store" } });
  }
  const response = await pdfResponse(request, env.BUCKET, row.storageKey, row.name);
  response.headers.set('x-study-pdf-source', 'r2-direct-v3');
  return response;
}
