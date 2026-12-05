import { storedPdfResponse } from "../lib/stored-pdf";
import { authorizeAccess } from "../lib/access-auth";
import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

export default {
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    const denied = await authorizeAccess(request, env, import.meta.env.DEV);
    if (denied) return denied;
    // ChatGPT identity headers are not credentials for this Access-protected app.
    const headers = new Headers(request.headers);
    for (const name of [...headers.keys()]) if (name.startsWith("oai-authenticated-user-")) headers.delete(name);
    request = new Request(request, { headers });
    // Stream large authenticated PDFs directly from R2. Do not send binary
    // ranges through the framework route/cache layer or static-asset fallback.
    const pdfMatch = /^\/api\/documents\/([^/]+)\/file$/.exec(new URL(request.url).pathname);
    if (request.method === "GET" && pdfMatch) return storedPdfResponse(request, env, decodeURIComponent(pdfMatch[1]));
    if (env.ASSETS && (request.method === "GET" || request.method === "HEAD")) {
      const asset = await env.ASSETS.fetch(request);
      if (asset.status !== 404) return asset;
    }
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    return runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
  },
};
