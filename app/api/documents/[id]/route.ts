import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
export const runtime="edge";
export async function DELETE(_request:Request,{params}:{params:Promise<{id:string}>}){const{id}=await params;const row=await env.DB.prepare(`SELECT storage_key AS storageKey FROM documents WHERE id=?`).bind(id).first<{storageKey:string}>();if(!row)return NextResponse.json({error:"見つかりません"},{status:404});await env.DB.batch([env.DB.prepare(`DELETE FROM bookmarks WHERE document_id=?`).bind(id),env.DB.prepare(`DELETE FROM marks WHERE document_id=?`).bind(id),env.DB.prepare(`DELETE FROM documents WHERE id=?`).bind(id)]);await env.BUCKET.delete(row.storageKey);return NextResponse.json({ok:true})}
