import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { PDF_UPLOAD_MAX_PARTS, PDF_UPLOAD_PART_SIZE } from "@/lib/pdf-upload";

export const runtime = "edge";
type Context = { params: Promise<{ id: string }> };

async function session(request: Request, context: Context) {
  const { id } = await context.params;
  const query = new URL(request.url).searchParams;
  const uploadId = query.get("uploadId");
  if (!/^[a-f0-9-]{36}$/.test(id) || !uploadId) throw new Error("保存情報が不正です");
  const key = `pdf/${id}.pdf`;
  return { id, key, query, upload: env.BUCKET.resumeMultipartUpload(key, uploadId) };
}

export async function PUT(request: Request, context: Context) {
  try {
    const { upload, query } = await session(request, context);
    const partNumber = Number(query.get("partNumber"));
    const length = Number(request.headers.get("content-length"));
    if (!request.body || !Number.isInteger(partNumber) || partNumber < 1 || partNumber > PDF_UPLOAD_MAX_PARTS || length > PDF_UPLOAD_PART_SIZE)
      return NextResponse.json({ error: "PDFの分割データが不正です" }, { status: 400 });
    const part = await upload.uploadPart(partNumber, request.body);
    return NextResponse.json(part);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "PDFの送信に失敗しました。もう一度選んでください。" }, { status: 503 });
  }
}

export async function POST(request: Request, context: Context) {
  try {
    const { id, key, upload } = await session(request, context);
    const { name, size, parts } = await request.json() as {
      name: string; size: number; parts: { partNumber: number; etag: string }[];
    };
    if (typeof name !== "string" || !name.toLowerCase().endsWith(".pdf") || !Number.isSafeInteger(size) || size <= 0
      || !Array.isArray(parts) || parts.length < 1 || parts.length > PDF_UPLOAD_MAX_PARTS
      || parts.length !== Math.ceil(size / PDF_UPLOAD_PART_SIZE)
      || parts.some((part, index) => part?.partNumber !== index + 1 || typeof part.etag !== "string"))
      return NextResponse.json({ error: "PDFの保存情報が不正です" }, { status: 400 });
    const object = await upload.complete(parts);
    if (object.size !== size || object.customMetadata?.name !== name || object.customMetadata?.size !== String(size)) {
      await env.BUCKET.delete(key);
      return NextResponse.json({ error: "PDFの送信が完了していません。もう一度選んでください。" }, { status: 400 });
    }
    const createdAt = new Date().toISOString();
    try {
      await env.DB.prepare("INSERT INTO documents(id,name,size,storage_key,created_at) VALUES(?,?,?,?,?)")
        .bind(id, name, size, key, createdAt).run();
    } catch (error) {
      await env.BUCKET.delete(key);
      throw error;
    }
    return NextResponse.json({ document: { id, name, size, createdAt, markCount: 0 } }, { status: 201 });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "PDFを保存できませんでした。もう一度選んでください。" }, { status: 503 });
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    const { upload } = await session(request, context);
    await upload.abort();
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "未完了の保存を取り消せませんでした" }, { status: 503 });
  }
}
