const { launchBrowser, snap } = require("../utils/browser");
const { LoginPage } = require("../pages/LoginPage");
const { TimesheetPage } = require("../pages/TimesheetPage");
const runState = require("../utils/runState");

async function runTimesheet({ config, logger, workflow, runId }) {
  const url = process.env.TIMESHEET_URL;
  const username = process.env.TIMESHEET_USERNAME;
  const password = process.env.TIMESHEET_PASSWORD;

  if (!url) throw new Error("TIMESHEET_URL missing in .env");

  const { browser, page } = await launchBrowser({ headed: config.headed });
  try {
    const login = new LoginPage(page, logger);
    await login.goto(url);
    await login.login(username, password);

    runState.recordScreenshot(
      await snap(page, { workflow, runId, label: "after-login" })
    );

    const ts = new TimesheetPage(page, logger);
    await ts.openEntryForm();
    await ts.fill(config);

    runState.recordScreenshot(
      await snap(page, { workflow, runId, label: "filled" })
    );

    if (config.pauseBeforeSubmit !== false) {
      logger.info("Pausing for human approval before submitting timesheet.");
      await runState.awaitApproval(
        "Review the filled timesheet in the browser and click Approve in the extension."
      );
    }

    if (runState.isCancelled()) {
      logger.warn("Cancellation detected before submit — aborting.");
      return { submitted: false, cancelled: true };
    }

    await ts.submit();

    runState.recordScreenshot(
      await snap(page, { workflow, runId, label: "after-submit" })
    );

    return { submitted: true };
  } finally {
    await browser.close().catch(() => {});
  }
}

module.exports = { runTimesheet };
