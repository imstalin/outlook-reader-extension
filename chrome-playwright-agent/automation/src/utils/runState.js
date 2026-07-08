/**
 * Shared in-memory run state.
 *
 * A single workflow can be active at a time. This module provides:
 *   - the current run snapshot exposed via GET /status
 *   - a lock so duplicate runs are rejected with 409
 *   - approval / cancellation signals consumed by workflows
 */

const STATES = Object.freeze({
  IDLE: "IDLE",
  RUNNING: "RUNNING",
  AWAITING_APPROVAL: "AWAITING_APPROVAL",
  SUCCESS: "SUCCESS",
  ERROR: "ERROR",
  CANCELLED: "CANCELLED",
});

let current = {
  state: STATES.IDLE,
  workflow: null,
  runId: null,
  startedAt: null,
  endedAt: null,
  message: null,
  result: null,
  screenshots: [],
  logFile: null,
};

let approvalResolver = null;
let cancellationFlag = false;

function snapshot() {
  return { ...current, screenshots: [...current.screenshots] };
}

function isBusy() {
  return [STATES.RUNNING, STATES.AWAITING_APPROVAL].includes(current.state);
}

function beginRun({ workflow, runId, logFile }) {
  current = {
    state: STATES.RUNNING,
    workflow,
    runId,
    startedAt: new Date().toISOString(),
    endedAt: null,
    message: "Run started",
    result: null,
    screenshots: [],
    logFile,
  };
  cancellationFlag = false;
  approvalResolver = null;
}

function updateMessage(message) {
  current.message = message;
}

function recordScreenshot(filePath) {
  current.screenshots.push(filePath);
}

/**
 * Workflow calls this when it has filled all fields and is ready for the
 * user's final submit confirmation. Returns a promise that resolves once the
 * extension hits POST /run/approve. If the user cancels first the promise
 * rejects with a CancelError.
 */
function awaitApproval(message = "Awaiting approval before final submit") {
  current.state = STATES.AWAITING_APPROVAL;
  current.message = message;
  return new Promise((resolve, reject) => {
    approvalResolver = { resolve, reject };
    if (cancellationFlag) {
      reject(new CancelError("Run cancelled by user"));
      approvalResolver = null;
    }
  });
}

function approve() {
  if (current.state !== STATES.AWAITING_APPROVAL || !approvalResolver) {
    return { ok: false, reason: "No approval pending" };
  }
  current.state = STATES.RUNNING;
  current.message = "Approval received — completing submit";
  approvalResolver.resolve();
  approvalResolver = null;
  return { ok: true };
}

function cancel() {
  if (!isBusy()) return { ok: false, reason: "Nothing running" };
  cancellationFlag = true;
  if (approvalResolver) {
    approvalResolver.reject(new CancelError("Run cancelled by user"));
    approvalResolver = null;
  }
  current.message = "Cancellation requested";
  return { ok: true };
}

function isCancelled() {
  return cancellationFlag;
}

function endRun({ state, message, result }) {
  current.state = state;
  current.message = message || null;
  current.result = result || null;
  current.endedAt = new Date().toISOString();
  approvalResolver = null;
}

class CancelError extends Error {
  constructor(msg) {
    super(msg);
    this.name = "CancelError";
  }
}

module.exports = {
  STATES,
  CancelError,
  snapshot,
  isBusy,
  beginRun,
  updateMessage,
  recordScreenshot,
  awaitApproval,
  approve,
  cancel,
  isCancelled,
  endRun,
};
