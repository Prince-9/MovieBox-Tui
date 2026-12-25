const crypto = require("node:crypto");
const https = require("node:https");

const COOKIE = "mb_frontend";
const TTL = 60 * 60 * 24 * 30;

function equal(a, b) {
  const hash = (value) => crypto.createHash("sha256").update(value).digest();
  return crypto.timingSafeEqual(hash(a), hash(b));
}

function signature(value, secret) {
  return crypto.createHmac("sha256", secret).update("frontend-session:" + value).digest("hex");
}

function authenticated(req, secret) {
  const cookie = (req.headers.cookie || "").split(";").map((part) => part.trim())
    .find((part) => part.startsWith(COOKIE + "="));
  if (!cookie) return false;
  const [expires, nonce, sig, extra] = cookie.slice(COOKIE.length + 1).split(".");
  if (extra || !/^\d+$/.test(expires || "") || !/^[a-f0-9]{32}$/.test(nonce || "") || !sig) return false;
  return Number(expires) > Date.now() / 1000 && equal(sig, signature(expires + "." + nonce, secret));
}

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

function sameOrigin(req) {
  try {
    return new URL(req.headers.origin).host === req.headers.host;
  } catch {
    return false;
  }
}

module.exports = async function handler(req, res) {
  const secret = process.env.MOVIEBOX_WEB_BASIC_PASSWORD;
  const backend = process.env.MOVIEBOX_BACKEND_URL;
  if (!secret || !backend) return json(res, 503, { error: "Laptop backend is not configured" });
  const incoming = new URL(req.url || "/", "http://localhost");
  if (incoming.pathname === "/api/proxy" && incoming.searchParams.has("__path")) {
    const route = incoming.searchParams.get("__path").replace(/^\/+/, "");
    incoming.searchParams.delete("__path");
    incoming.pathname = "/api/" + route;
  }
  const path = incoming.pathname;
  if (path === "/api/session") {
    if (req.method === "GET") return json(res, 200, { authenticated: authenticated(req, secret) });
    if (!sameOrigin(req)) return json(res, 403, { error: "Invalid origin" });
    if (req.method === "DELETE") {
      res.setHeader("Set-Cookie", COOKIE + "=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0");
      return json(res, 200, { ok: true });
    }
    if (req.method === "POST") {
      const password = req.body && req.body.password;
      if (typeof password !== "string" || !equal(password, secret)) return json(res, 401, { error: "Invalid password" });
      const payload = (Math.floor(Date.now() / 1000) + TTL) + "." + crypto.randomBytes(16).toString("hex");
      res.setHeader("Set-Cookie", COOKIE + "=" + payload + "." + signature(payload, secret)
        + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" + TTL);
      return json(res, 200, { ok: true });
    }
    return json(res, 405, { error: "Method not allowed" });
  }
  if (!authenticated(req, secret)) return json(res, 401, { error: "Sign in required" });
  if (!["GET", "HEAD"].includes(req.method) && !sameOrigin(req)) return json(res, 403, { error: "Invalid origin" });
  if (!["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return json(res, 405, { error: "Method not allowed" });
  let target;
  try {
    const base = new URL(backend);
    if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash) throw new Error();
    target = new URL(base.origin + incoming.pathname + incoming.search);
    if (target.origin !== base.origin || !target.pathname.startsWith("/api/")) throw new Error();
  } catch {
    return json(res, 503, { error: "Invalid backend URL" });
  }
  const headers = {
    authorization: "Basic " + Buffer.from("moviebox:" + secret).toString("base64"),
    "ngrok-skip-browser-warning": "1",
  };
  for (const name of ["accept", "content-type", "content-length", "range", "if-range", "if-none-match", "if-modified-since"]) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  const upstream = https.request(target, { method: req.method, headers }, (response) => {
    if (response.statusCode >= 300 && response.statusCode < 400 && response.statusCode !== 304) {
      response.resume();
      return json(res, 502, { error: "Backend redirected the request" });
    }
    const outgoing = { "cache-control": "no-store" };
    for (const name of ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"]) {
      if (response.headers[name]) outgoing[name] = response.headers[name];
    }
    res.writeHead(response.statusCode || 502, outgoing);
    response.pipe(res);
  });
  upstream.on("error", () => {
    if (!res.headersSent) json(res, 502, { error: "Laptop backend is unreachable" });
    else res.destroy();
  });
  res.on("close", () => upstream.destroy());
  req.pipe(upstream);
};
