import { env } from "cloudflare:workers";
import { storedPdfResponse } from "@/lib/stored-pdf";
export const runtime = "edge";
export const dynamic = "force-dynamic";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return storedPdfResponse(request, env, (await params).id);
}
