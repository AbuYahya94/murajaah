/**
 * Local stand-in for Quran Foundation's pre-live gateway, used only by the
 * end-to-end test. It enforces the documented contract (OAuth2
 * client_credentials with HTTP Basic, scope=content; x-auth-token +
 * x-client-id on every content call; 401 for expired or revoked tokens; only
 * surahs 1 and 2) and forwards content requests to the public Quran.com v4
 * endpoint, so the app renders real API data. It is not the real pre-live
 * service; it lets the token lifecycle and failure paths be exercised without
 * credentials. Control endpoints: /__mode?m=up|down, /__revoke, /__stats.
 */
import http from "node:http";
import { randomUUID } from "node:crypto";

export function startStandIn({ port, clientId, clientSecret, ttlSeconds = 3600, upstream = "https://api.quran.com/api/v4" }) {
  const tokens = new Map(); // token -> expiresAt
  const stats = { tokenRequests: 0, contentRequests: 0, unauthorized: 0, forwarded: 0 };
  let mode = "up";

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    const send = (status, body) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (url.pathname === "/__mode") return (mode = url.searchParams.get("m") ?? "up"), send(200, { mode });
    if (url.pathname === "/__revoke") return tokens.clear(), send(200, { revoked: true });
    if (url.pathname === "/__stats") return send(200, stats);

    if (url.pathname === "/oauth2/token" && req.method === "POST") {
      stats.tokenRequests++;
      let body = "";
      for await (const chunk of req) body += chunk;
      const expected = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
      const form = new URLSearchParams(body);
      if (req.headers.authorization !== expected) return send(401, { error: "invalid_client" });
      if (form.get("grant_type") !== "client_credentials" || form.get("scope") !== "content") return send(400, { error: "invalid_request" });
      const token = randomUUID();
      tokens.set(token, Date.now() + ttlSeconds * 1000);
      return send(200, { access_token: token, token_type: "bearer", expires_in: ttlSeconds, scope: "content" });
    }

    if (url.pathname.startsWith("/content/api/v4/")) {
      stats.contentRequests++;
      const token = req.headers["x-auth-token"];
      const exp = typeof token === "string" ? tokens.get(token) : undefined;
      if (!exp || exp < Date.now() || req.headers["x-client-id"] !== clientId) {
        stats.unauthorized++;
        return send(401, { message: "The access token is expired or inactive", type: "invalid_token", success: false });
      }
      if (mode === "down") return send(503, { message: "Service unavailable", success: false });
      const rest = url.pathname.slice("/content/api/v4".length);
      const chapter = /\/(?:by_chapter|by_key)\/(\d+)/.exec(rest)?.[1] ?? url.searchParams.get("chapter_number");
      if (chapter && !["1", "2"].includes(chapter)) return send(404, { message: "Not available in pre-live", success: false });
      stats.forwarded++;
      const up = await fetch(upstream + rest + url.search, { headers: { accept: "application/json", "user-agent": "murajaah-e2e" } });
      res.writeHead(up.status, { "content-type": "application/json" });
      return res.end(Buffer.from(await up.arrayBuffer()));
    }
    send(404, { message: "not found" });
  });
  return new Promise((resolve) => server.listen(port, () => resolve({ server, stats })));
}
