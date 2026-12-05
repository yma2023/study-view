import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { bookmarkLabel } from "@/lib/bookmarks";

export const runtime = "edge";
type Context = { params: Promise<{ id: string; bookmarkId: string }> };

export async function PATCH(request: Request, { params }: Context) {
  try {
    const { id, bookmarkId } = await params;
    const body = await request.json() as { label?: unknown };
    const label = bookmarkLabel(body?.label);
    if (!label) return NextResponse.json({ error: "名前は1〜80文字で入力してください" }, { status: 400 });
    const result = await env.DB.prepare("UPDATE bookmarks SET label=? WHERE id=? AND document_id=?")
      .bind(label, bookmarkId, id).run();
    if (!result.meta.changes) return NextResponse.json({ error: "しおりが見つかりません" }, { status: 404 });
    return NextResponse.json({ ok: true, label });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "しおりの名前を変更できませんでした" }, { status: 503 });
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    const { id, bookmarkId } = await params;
    await env.DB.prepare("DELETE FROM bookmarks WHERE id=? AND document_id=?").bind(bookmarkId, id).run();
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "しおりを削除できませんでした" }, { status: 503 });
  }
}
