/** Cloudflare Access application JWT validation. Never trust identity headers alone. */
export type AccessConfig = {
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  ACCESS_ALLOWED_EMAILS?: string;
  STUDY_LOCAL_MODE?: string;
};
type SigningKey = JsonWebKey & { kid?: string };
let cached: { url: string; expires: number; keys: SigningKey[] } | undefined;
function decode(value: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw Error("Invalid encoding");
  return Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
}
const failure = (status: number, message: string) => Response.json({ error: message }, { status, headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });

export async function authorizeAccess(request: Request, config: AccessConfig, development = false, fetchKeys: typeof fetch = (input, init) => globalThis.fetch(input, init)): Promise<Response | null> {
  const url = new URL(request.url);
  // The opt-in local preview flag cannot bypass authentication on a public hostname.
  if (development || (config.STUDY_LOCAL_MODE === "true" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) return null;
  const issuer = config.ACCESS_TEAM_DOMAIN?.replace(/\/$/, "");
  const emails = config.ACCESS_ALLOWED_EMAILS?.split(",").map(value => value.trim().toLowerCase()).filter(Boolean);
  if (!issuer || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) || !config.ACCESS_AUD?.trim() || !emails?.length)
    return failure(503, "公開用の認証設定が完了していません");
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!token || token.length > 16384) return failure(401, "ログインが必要です。公開先のURLから開き直してください");
  let stage = "decode_token";
  try {
    const parts = token.split(".");
    if (parts.length !== 3) throw Error("Malformed token");
    const header = JSON.parse(new TextDecoder().decode(decode(parts[0])));
    if (header.alg !== "RS256" || typeof header.kid !== "string" || header.crit) throw Error("Invalid algorithm");
    const keyUrl = issuer + "/cdn-cgi/access/certs";
    if (!cached || cached.url !== keyUrl || cached.expires <= Date.now()) {
      stage = "fetch_signing_keys";
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      let response: Response;
      try {
        response = await fetchKeys(keyUrl, { redirect: "manual", signal: controller.signal });
      } finally {
        clearTimeout(timeout);
      }
      if (!response.ok) throw Error("Keys unavailable");
      stage = "parse_signing_keys";
      const body = await response.json() as { keys?: SigningKey[] };
      if (!Array.isArray(body.keys)) throw Error("Invalid keys");
      cached = { url: keyUrl, expires: Date.now() + 60_000, keys: body.keys };
    }
    const jwk = cached.keys.find(key => key.kid === header.kid && key.kty === "RSA" && (!key.alg || key.alg === "RS256") && (!key.use || key.use === "sig"));
    if (!jwk) throw Error("Unknown key");
    stage = "import_signing_key";
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    stage = "verify_signature";
    if (!await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, decode(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]))) throw Error("Bad signature");
    stage = "decode_claims";
    const claims = JSON.parse(new TextDecoder().decode(decode(parts[1])));
    const now = Date.now() / 1000;
    if (claims.iss !== issuer) throw Error("issuer_mismatch");
    if (!Array.isArray(claims.aud) || !claims.aud.includes(config.ACCESS_AUD)) throw Error("audience_mismatch");
    if (typeof claims.exp !== "number" || !Number.isFinite(claims.exp) || claims.exp <= now) throw Error("expired_token");
    if (typeof claims.iat !== "number" || !Number.isFinite(claims.iat) || claims.iat > now + 30) throw Error("invalid_issued_at");
    if (claims.nbf !== undefined && (typeof claims.nbf !== "number" || !Number.isFinite(claims.nbf) || claims.nbf > now)) throw Error("token_not_active");
    if (typeof claims.sub !== "string" || !claims.sub) throw Error("missing_user_id");
    if (typeof claims.email !== "string" || !emails.includes(claims.email.toLowerCase())) throw Error("email_not_allowed");
  } catch (error) {
    const known = new Set(["issuer_mismatch", "audience_mismatch", "expired_token", "invalid_issued_at", "token_not_active", "missing_user_id", "email_not_allowed", "Unknown key", "Bad signature", "Invalid algorithm", "Keys unavailable", "Invalid keys"]);
    const reason = error instanceof Error && known.has(error.message) ? error.message : stage + "_" + (error instanceof Error && ["TypeError", "SyntaxError", "DataError", "InvalidCharacterError", "NotSupportedError", "OperationError", "TimeoutError"].includes(error.name) ? error.name : "error");
    return Response.json({ error: "本人のログインを確認できません", reason,
      ...(stage === "fetch_signing_keys" && error instanceof Error ? { detail: error.message.slice(0, 200) } : {}),
    }, { status: 403, headers: { "cache-control": "private, no-store" } });
  }
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method) &&
    ((request.headers.has("origin") && request.headers.get("origin") !== url.origin) || request.headers.get("sec-fetch-site") === "cross-site"))
    return failure(403, "別サイトからの変更要求は受け付けられません");
  return null;
}
