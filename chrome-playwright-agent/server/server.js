/**
 * Local Express server.
 *
 * Defaults to binding 127.0.0.1 only so it is unreachable from other hosts on
 * your network. Routes are protected by:
 *   - Host header check (defense vs DNS rebinding)
 *   - Optional Chrome extension origin allow-list
 *   - Shared bearer token in `x-auth-token`
 *   - Light rate limiting
 */

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");

const {
  localhostOnly,
  extensionOriginGuard,
  tokenAuth,
} = require("./middleware/auth");
const automationRoutes = require("./routes/automationRoutes");
const { createLogger } = require("../automation/src/utils/logger");

const log = createLogger({ runId: "server", workflow: "system" });

const app = express();
const PORT = Number(process.env.PORT || 5050);
const HOST = process.env.HOST || "127.0.0.1";

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "100kb" }));

const allowedExt = (process.env.ALLOWED_EXTENSION_IDS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)
  .map((id) => `chrome-extension://${id}`);

app.use(
  cors({
    origin(origin, cb) {
      if (!origin) return cb(null, true); // curl / same-origin
      if (allowedExt.length === 0) return cb(null, true); // dev mode
      cb(null, allowedExt.includes(origin));
    },
    credentials: false,
    allowedHeaders: ["Content-Type", "x-auth-token"],
  })
);

app.use(
  morgan(":method :url :status :res[content-length] - :response-time ms", {
    stream: { write: (msg) => log.info(msg.trim()) },
  })
);

app.use(
  rateLimit({
    windowMs: 60_000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

app.use(localhostOnly);
app.use(extensionOriginGuard);
app.use(tokenAuth);

app.get("/health", (_req, res) =>
  res.json({ ok: true, service: "chrome-playwright-agent", time: new Date().toISOString() })
);

app.use(automationRoutes);

app.use((req, res) => res.status(404).json({ error: "Not found", path: req.path }));

app.use((err, _req, res, _next) => {
  log.error("Unhandled error", { error: err.message, stack: err.stack });
  res.status(500).json({ error: "Internal server error" });
});

const server = app.listen(PORT, HOST, () => {
  log.info(`Server listening on http://${HOST}:${PORT}`);
  if (
    !process.env.API_AUTH_TOKEN ||
    process.env.API_AUTH_TOKEN === "replace-me-with-a-long-random-string"
  ) {
    log.warn(
      "API_AUTH_TOKEN is missing or default. Set it in .env before using the extension."
    );
  }
});

function shutdown(signal) {
  log.info(`Received ${signal}, shutting down…`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
