/**
 * Playwright browser launcher + screenshot helper.
 *
 * Always headed by default — workflows touch sensitive portals and the user
 * must visually confirm before submit. MFA/CAPTCHA are intentionally not
 * automated.
 */

const path = require("path");
const fs = require("fs");
const { chromium } = require("playwright");

const SCREENSHOT_DIR = path.resolve(
  __dirname,
  "..",
  "..",
  "..",
  "screenshots"
);
if (!fs.existsSync(SCREENSHOT_DIR))
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

async function launchBrowser({ headed, slowMo } = {}) {
  const useHeaded =
    headed ?? (process.env.HEADED ?? "true").toLowerCase() !== "false";
  const slowMoMs = slowMo ?? Number(process.env.SLOW_MO_MS || 80);

  const browser = await chromium.launch({
    headless: !useHeaded,
    slowMo: slowMoMs,
    args: ["--start-maximized"],
  });

  const context = await browser.newContext({
    viewport: null,
    acceptDownloads: false,
  });

  const defaultTimeout = Number(process.env.DEFAULT_TIMEOUT_MS || 30000);
  context.setDefaultTimeout(defaultTimeout);

  const page = await context.newPage();
  return { browser, context, page };
}

async function snap(page, { workflow, runId, label }) {
  const safeLabel = String(label).replace(/[^a-z0-9_-]/gi, "_");
  const file = path.join(
    SCREENSHOT_DIR,
    `${workflow}-${runId}-${Date.now()}-${safeLabel}.png`
  );
  try {
    await page.screenshot({ path: file, fullPage: true });
  } catch (_) {
    // best-effort: don't fail the workflow because a screenshot couldn't be taken
  }
  return file;
}

module.exports = { launchBrowser, snap, SCREENSHOT_DIR };
