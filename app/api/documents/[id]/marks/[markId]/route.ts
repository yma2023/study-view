import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
export const runtime="edge";
export async function PATCH(request:Request,{params}:{params:Promise<{id:string;markId:string}>}){const{id,markId}=await params;const{count}=await request.json() as {count?:number};if(!Number.isInteger(count)||!count||count<1||count>5)return NextResponse.json({error:"Xは1〜5です"},{status:400});const now=new Date().toISOString();const result=await env.DB.prepare(`UPDATE marks SET count=?,updated_at=? WHERE id=? AND document_id=?`).bind(count,now,markId,id).run();if(!result.meta.changes)return NextResponse.json({error:"見つかりません"},{status:404});return NextResponse.json({ok:true,updatedAt:now})}
export async function DELETE(_request:Request,{params}:{params:Promise<{id:string;markId:string}>}){const{id,markId}=await params;await env.DB.prepare(`DELETE FROM marks WHERE id=? AND document_id=?`).bind(markId,id).run();return NextResponse.json({ok:true})}
