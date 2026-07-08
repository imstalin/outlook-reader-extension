const { launchBrowser, snap } = require("../utils/browser");
const { LoginPage } = require("../pages/LoginPage");
const { PeopleSoftPage } = require("../pages/PeopleSoftPage");
const runState = require("../utils/runState");

async function runPeopleSoft({ config, logger, workflow, runId }) {
  const url = process.env.PEOPLESOFT_URL;
  const username = process.env.PEOPLESOFT_USERNAME;
  const password = process.env.PEOPLESOFT_PASSWORD;

  if (!url) throw new Error("PEOPLESOFT_URL missing in .env");

  const { browser, page } = await launchBrowser({ headed: config.headed });
  try {
    const login = new LoginPage(page, logger);
    await login.goto(url);
    await login.login(username, password);

    runState.recordScreenshot(
      await snap(page, { workflow, runId, label: "after-login" })
    );

    const ps = new PeopleSoftPage(page, logger);
    await ps.fillRow(config);

    runState.recordScreenshot(
      await snap(page, { workflow, runId, label: "filled" })
    );

    if (config.pauseBeforeSubmit !== false) {
      logger.info("Pausing for human approval before saving PeopleSoft entry.");
      await runState.awaitApproval(
        "Review the PeopleSoft row in the browser and click Approve in the extension."
      );
    }

    if (runState.isCancelled()) {
      logger.warn("Cancellation detected before save — aborting.");
      return { submitted: false, cancelled: true };
    }

    await ps.submit();

    runState.recordScreenshot(
      await snap(page, { workflow, runId, label: "after-submit" })
    );

    return { submitted: true };
  } finally {
    await browser.close().catch(() => {});
  }
}

module.exports = { runPeopleSoft };
