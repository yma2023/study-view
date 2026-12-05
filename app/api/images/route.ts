import { env } from "cloudflare:workers";

const imageTypes = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
const maxSize = 10 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    if (!env.BUCKET) throw new Error("Image storage unavailable");
    if (Number(request.headers.get("content-length")) > maxSize + 65536) {
      return Response.json({ error: "画像は10MB以下にしてください" }, { status: 413 });
    }
    const file = (await request.formData()).get("image");
    if (!(file instanceof File) || !imageTypes.has(file.type)) {
      return Response.json({ error: "PNG・JPEG・GIF・WebP画像を貼り付けてください" }, { status: 400 });
    }
    if (!file.size || file.size > maxSize) {
      return Response.json({ error: "画像は10MB以下にしてください" }, { status: 413 });
    }
    const key = crypto.randomUUID();
    await env.BUCKET.put(key, file.stream(), { httpMetadata: { contentType: file.type } });
    return Response.json({ image: { url: `/api/images?key=${key}`, name: file.name || "貼り付けた画像" } });
  } catch {
    return Response.json({ error: "画像を貼り付けられませんでした。もう一度お試しください" }, { status: 500 });
  }
}

export async function GET(request: Request) {
  try {
    const key = new URL(request.url).searchParams.get("key") ?? "";
    if (!/^[a-f0-9-]{36}$/.test(key)) return new Response(null, { status: 404 });
    const object = await env.BUCKET?.get(key);
    if (!object) return new Response(null, { status: 404 });
    return new Response(object.body, { headers: {
      "content-type": object.httpMetadata?.contentType ?? "application/octet-stream",
      "cache-control": "private, max-age=86400",
      "x-content-type-options": "nosniff",
    } });
  } catch {
    return new Response(null, { status: 500 });
  }
}
