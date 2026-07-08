/**
 * Workflow dispatcher.
 *
 * Maps a workflow name to its implementation, builds the merged config, sets
 * up the per-run logger, and updates the shared run state. Routes call
 * `startRun()` which returns immediately with a runId; the actual work runs
 * asynchronously so the HTTP request doesn't block for minutes.
 */

const { nanoid } = require("nanoid");
const runState = require("./runState");
const { createLogger } = require("./logger");
const defaultConfig = require("../config/default.json");

const { runTimesheet } = require("../workflows/timesheetWorkflow");
const { runPeopleSoft } = require("../workflows/peoplesoftWorkflow");
const { runDryRun } = require("../workflows/dryRunWorkflow");

const WORKFLOWS = {
  timesheet: runTimesheet,
  peoplesoft: runPeopleSoft,
  "dry-run": runDryRun,
};

function validateConfig(config) {
  const errors = [];
  if (!config) errors.push("config is required");
  if (config && typeof config !== "object") errors.push("config must be an object");
  if (config && config.hours != null) {
    const h = Number(config.hours);
    if (Number.isNaN(h) || h < 0 || h > 24) errors.push("hours must be 0-24");
  }
  if (config && config.date && !/^\d{4}-\d{2}-\d{2}$/.test(String(config.date))) {
    errors.push("date must be YYYY-MM-DD");
  }
  return errors;
}

function startRun({ workflow, config = {} }) {
  const impl = WORKFLOWS[workflow];
  if (!impl) {
    const err = new Error(`Unknown workflow: ${workflow}`);
    err.code = "UNKNOWN_WORKFLOW";
    throw err;
  }

  if (runState.isBusy()) {
    const err = new Error("Another run is already in progress");
    err.code = "BUSY";
    throw err;
  }

  const merged = {
    ...defaultConfig,
    ...config,
    pauseBeforeSubmit: config.pauseBeforeSubmit ?? true,
  };

  const errors = validateConfig(merged);
  if (errors.length) {
    const err = new Error(`Invalid config: ${errors.join("; ")}`);
    err.code = "INVALID_CONFIG";
    throw err;
  }

  const runId = nanoid(8);
  const logger = createLogger({ runId, workflow });
  runState.beginRun({ workflow, runId, logFile: logger.logFile });

  logger.info("Run accepted", { workflow, config: merged });

  // Fire-and-forget: the route handler should return 202 immediately.
  Promise.resolve()
    .then(() => impl({ config: merged, logger, workflow, runId }))
    .then((result) => {
      logger.info("Run finished", { result });
      runState.endRun({
        state: "SUCCESS",
        message: "Workflow finished",
        result,
      });
    })
    .catch((err) => {
      const isCancel = err && err.name === "CancelError";
      logger.error(isCancel ? "Run cancelled" : "Run failed", {
        error: err.message,
        stack: err.stack,
      });
      runState.endRun({
        state: isCancel ? "CANCELLED" : "ERROR",
        message: err.message,
        result: null,
      });
    });

  return { runId, workflow, state: "RUNNING", logFile: logger.logFile };
}

module.exports = { startRun, WORKFLOWS };
