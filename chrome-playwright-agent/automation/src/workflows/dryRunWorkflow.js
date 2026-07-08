/**
 * Dry-run workflow.
 *
 * - Validates the config payload.
 * - Launches a browser, opens a harmless page (example.com) and takes a
 *   screenshot.
 * - Never logs in or submits anything to a real portal.
 *
 * Lets you confirm the extension <-> server <-> Playwright wiring works.
 */

const { launchBrowser, snap } = require("../utils/browser");
const runState = require("../utils/runState");

async function runDryRun({ config, logger, workflow, runId }) {
  logger.info("Validating config", { config });

  const required = ["date", "hours"];
  const missing = required.filter((k) => config[k] == null || config[k] === "");
  if (missing.length) {
    throw new Error(`Missing required config field(s): ${missing.join(", ")}`);
  }

  const { browser, page } = await launchBrowser({ headed: config.headed });
  try {
    await page.goto("https://example.com", { waitUntil: "domcontentloaded" });

    runState.recordScreenshot(
      await snap(page, { workflow, runId, label: "dry-run" })
    );

    logger.info(
      "Dry run completed — no portal was contacted, no fields submitted."
    );

    return {
      submitted: false,
      dryRun: true,
      configEcho: config,
    };
  } finally {
    await browser.close().catch(() => {});
  }
}

module.exports = { runDryRun };

// CLI helper:  node automation/src/workflows/dryRunWorkflow.js
if (require.main === module) {
  require("dotenv").config({
    path: require("path").resolve(__dirname, "..", "..", "..", ".env"),
  });
  const { createLogger } = require("../utils/logger");
  const logger = createLogger({ runId: "cli", workflow: "dry-run" });
  runState.beginRun({
    workflow: "dry-run",
    runId: "cli",
    logFile: logger.logFile,
  });
  runDryRun({
    config: require("../config/default.json"),
    logger,
    workflow: "dry-run",
    runId: "cli",
  })
    .then((result) => {
      logger.info("CLI dry-run result", { result });
      runState.endRun({ state: "SUCCESS", message: "CLI dry-run done", result });
      process.exit(0);
    })
    .catch((err) => {
      logger.error("CLI dry-run failed", { error: err.message });
      runState.endRun({ state: "ERROR", message: err.message });
      process.exit(1);
    });
}
