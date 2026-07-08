/**
 * /run/* and /status endpoints. Backed by the in-memory run state.
 */

const express = require("express");
const path = require("path");

const runState = require(path.resolve(
  __dirname,
  "..",
  "..",
  "automation",
  "src",
  "utils",
  "runState"
));
const { startRun } = require(path.resolve(
  __dirname,
  "..",
  "..",
  "automation",
  "src",
  "utils",
  "runner"
));

const router = express.Router();

function handleStart(workflow) {
  return (req, res) => {
    try {
      const config = (req.body && req.body.config) || {};
      const info = startRun({ workflow, config });
      res.status(202).json({
        ok: true,
        runId: info.runId,
        workflow: info.workflow,
        message: "Workflow started",
      });
    } catch (err) {
      const status = err.code === "BUSY" ? 409 : err.code === "INVALID_CONFIG" ? 400 : 500;
      res.status(status).json({
        ok: false,
        error: err.message,
        code: err.code || "INTERNAL",
      });
    }
  };
}

router.post("/run/timesheet", handleStart("timesheet"));
router.post("/run/peoplesoft", handleStart("peoplesoft"));
router.post("/run/dry-run", handleStart("dry-run"));

router.post("/run/approve", (_req, res) => {
  const result = runState.approve();
  if (!result.ok) return res.status(409).json({ ok: false, ...result });
  res.json({ ok: true, message: "Approval recorded", state: runState.snapshot() });
});

router.post("/run/cancel", (_req, res) => {
  const result = runState.cancel();
  if (!result.ok) return res.status(409).json({ ok: false, ...result });
  res.json({ ok: true, message: "Cancellation requested", state: runState.snapshot() });
});

router.get("/status", (_req, res) => {
  res.json(runState.snapshot());
});

module.exports = router;
