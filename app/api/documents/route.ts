import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { PDF_UPLOAD_MAX_PARTS, PDF_UPLOAD_PART_SIZE } from "@/lib/pdf-upload";
export const runtime="edge";
export async function GET(){try{const result=await env.DB.prepare(`SELECT d.id,d.name,d.size,d.created_at AS createdAt,COUNT(m.id) AS markCount FROM documents d LEFT JOIN marks m ON m.document_id=d.id GROUP BY d.id ORDER BY d.created_at DESC`).all();return NextResponse.json({documents:result.results})}catch(error){console.error(error);return NextResponse.json({error:"教材一覧を読み込めません"},{status:503})}}
export async function POST(request: Request) {
  try {
    const { name, size } = await request.json() as { name: string; size: number };
    if (typeof name !== "string" || !name.toLowerCase().endsWith(".pdf"))
      return NextResponse.json({ error: "PDFファイルを選んでください" }, { status: 415 });
    if (!Number.isSafeInteger(size) || size <= 0 || Math.ceil(size / PDF_UPLOAD_PART_SIZE) > PDF_UPLOAD_MAX_PARTS)
      return NextResponse.json({ error: "PDFのファイルサイズを確認してください" }, { status: 400 });
    const id = crypto.randomUUID();
    const upload = await env.BUCKET.createMultipartUpload(`pdf/${id}.pdf`, {
      httpMetadata: { contentType: "application/pdf", contentDisposition: `inline; filename*=UTF-8''${encodeURIComponent(name)}` },
      customMetadata: { name, size: String(size) },
    });
    return NextResponse.json({ id, uploadId: upload.uploadId }, { status: 201 });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "PDFの保存を開始できませんでした" }, { status: 503 });
  }
}
