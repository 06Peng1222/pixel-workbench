const endpoint = "/sync/snapshot";
const maxBody = 6 * 1024 * 1024;
const localOrigins = new Set(["http://127.0.0.1:17853", "http://localhost:17853"]);

function json(value, status = 200) {
  return Response.json(value, {status, headers: {"Cache-Control": "no-store"}});
}

function safeToken(expected, provided) {
  if (expected.length !== provided.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  return mismatch === 0;
}

export class EncryptedWorkspace {
  constructor(state) {
    this.state = state;
  }

  async fetch(request) {
    if (request.method === "GET") {
      return json(this.state.storage.kv.get("snapshot") ?? {revision: 0});
    }
    if (request.method !== "PUT") return json({error: "Unsupported method"}, 405);
    if (Number(request.headers.get("Content-Length")) > maxBody) return json({error: "Snapshot too large"}, 413);

    let input;
    try {
      const raw = await request.text();
      if (raw.length > maxBody) return json({error: "Snapshot too large"}, 413);
      input = JSON.parse(raw);
    } catch {
      return json({error: "Invalid snapshot"}, 400);
    }
    if (!input || !Number.isSafeInteger(input.revision) || input.revision < 0
        || typeof input.iv !== "string" || !/^[A-Za-z0-9_-]{16}$/.test(input.iv)
        || typeof input.ciphertext !== "string" || !/^[A-Za-z0-9_-]{23,}$/.test(input.ciphertext)) {
      return json({error: "Invalid snapshot"}, 400);
    }
    // These SQLite operations run without yielding between the read and write.
    const revision = this.state.storage.kv.get("snapshot")?.revision ?? 0;
    if (input.revision !== revision) return json({revision}, 409);
    const next = {revision: revision + 1, iv: input.iv, ciphertext: input.ciphertext};
    this.state.storage.kv.put("snapshot", next);
    return json({revision: next.revision});
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== endpoint) {
      if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/sync/")) return json({error: "Not found"}, 404);
      const asset = await env.ASSETS.fetch(request);
      const headers = new Headers(asset.headers);
      headers.set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
      headers.set("Referrer-Policy", "no-referrer");
      headers.set("X-Content-Type-Options", "nosniff");
      if (url.pathname === "/service-worker.js") headers.set("Cache-Control", "no-cache");
      return new Response(asset.body, {status: asset.status, statusText: asset.statusText, headers});
    }
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin && !localOrigins.has(origin)) return json({error: "Origin is not allowed"}, 403);
    const cors = new Headers({"Cache-Control": "no-store", "Vary": "Origin"});
    if (origin) {
      cors.set("Access-Control-Allow-Origin", origin);
      cors.set("Access-Control-Allow-Methods", "GET, PUT, OPTIONS");
      cors.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    }
    if (request.method === "OPTIONS") return new Response(null, {status: 204, headers: cors});
    if (!env.RELAY_TOKEN) return addHeaders(json({error: "Relay is not configured"}, 503), cors);
    const auth = request.headers.get("Authorization") ?? "";
    if (!safeToken("Bearer " + env.RELAY_TOKEN, auth)) return addHeaders(json({error: "Unauthorized"}, 401), cors);
    return addHeaders(await env.VAULT.getByName("my-study-workbench").fetch(request), cors);
  },
};

function addHeaders(response, additional) {
  const headers = new Headers(response.headers);
  for (const [key, value] of additional) headers.set(key, value);
  return new Response(response.body, {status: response.status, headers});
}
