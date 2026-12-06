import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { bookmarkInput } from "@/lib/bookmarks";

export const runtime = "edge";
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  try {
    const { id } = await params;
    const result = await env.DB.prepare("SELECT id,label,name,page,x,y FROM bookmarks WHERE document_id=? ORDER BY page,y,x")
      .bind(id).all();
    return NextResponse.json({ bookmarks: result.results });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "しおりを読み込めませんでした" }, { status: 503 });
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const { id: documentId } = await params;
    const input = bookmarkInput(await request.json());
    if (!input) return NextResponse.json({ error: "しおりの名前と位置を確認してください" }, { status: 400 });
    const exists = await env.DB.prepare("SELECT id FROM documents WHERE id=?").bind(documentId).first();
    if (!exists) return NextResponse.json({ error: "教材が見つかりません" }, { status: 404 });
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO bookmarks(id,document_id,label,page,x,y) VALUES(?,?,?,?,?,?)")
      .bind(id, documentId, input.label, input.page, input.x, input.y).run();
    return NextResponse.json({ bookmark: { id, ...input } }, { status: 201 });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "しおりを保存できませんでした" }, { status: 503 });
  }
}
