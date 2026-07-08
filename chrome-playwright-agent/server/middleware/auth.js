/**
 * Auth + origin guard for the local API.
 *
 * - Restricts callers to localhost (the Express bind already does this, but
 *   we double-check the Host header to defend against DNS-rebinding).
 * - Optionally restricts the Origin header to known Chrome extension IDs.
 * - Requires a shared secret token in the `x-auth-token` header.
 */

const crypto = require("crypto");

function safeEqual(a, b) {
  const aBuf = Buffer.from(String(a || ""));
  const bBuf = Buffer.from(String(b || ""));
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function parseAllowedExtensions() {
  const raw = (process.env.ALLOWED_EXTENSION_IDS || "").trim();
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function localhostOnly(req, res, next) {
  const host = (req.headers.host || "").split(":")[0];
  const allowedHosts = new Set(["localhost", "127.0.0.1", "::1"]);
  if (!allowedHosts.has(host)) {
    return res.status(403).json({ error: "Host not allowed" });
  }
  next();
}

function extensionOriginGuard(req, res, next) {
  const allowList = parseAllowedExtensions();
  if (allowList.length === 0) return next(); // dev mode: skip

  const origin = req.headers.origin || "";
  const ok = allowList.some(
    (id) => origin === `chrome-extension://${id}`
  );
  if (!ok) {
    return res.status(403).json({ error: "Origin not allowed" });
  }
  next();
}

function tokenAuth(req, res, next) {
  if (req.path === "/health") return next();

  const expected = process.env.API_AUTH_TOKEN;
  if (!expected || expected === "replace-me-with-a-long-random-string") {
    return res.status(500).json({
      error: "Server not configured: API_AUTH_TOKEN missing in .env",
    });
  }

  const got = req.headers["x-auth-token"];
  if (!got || !safeEqual(got, expected)) {
    return res.status(401).json({ error: "Invalid or missing auth token" });
  }
  next();
}

module.exports = {
  localhostOnly,
  extensionOriginGuard,
  tokenAuth,
};
