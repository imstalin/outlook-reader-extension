/* Chrome Extension popup script.
 * Talks to the local Express API at SERVER_URL using a shared auth token.
 * No portal credentials are ever stored in the extension.
 */

const DEFAULT_SERVER_URL = "http://localhost:5050";
const STORAGE_KEYS = {
  serverUrl: "serverUrl",
  authToken: "authToken",
  workConfig: "workConfig",
};

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);

const els = {
  connectionDot: $("connection-dot"),
  serverUrl: $("server-url"),
  authToken: $("auth-token"),
  saveSettings: $("save-settings"),

  cfgDate: $("cfg-date"),
  cfgProject: $("cfg-project"),
  cfgTask: $("cfg-task"),
  cfgHours: $("cfg-hours"),
  cfgNotes: $("cfg-notes"),
  saveConfig: $("save-config"),

  btnTimesheet: $("btn-timesheet"),
  btnPeoplesoft: $("btn-peoplesoft"),
  btnDryRun: $("btn-dryrun"),
  btnStatus: $("btn-status"),
  btnApprove: $("btn-approve"),
  btnCancel: $("btn-cancel"),

  statusLine: $("status-line"),
  statusDetail: $("status-detail"),
};

// ---------- State helpers ----------
async function loadSettings() {
  const stored = await chrome.storage.local.get([
    STORAGE_KEYS.serverUrl,
    STORAGE_KEYS.authToken,
    STORAGE_KEYS.workConfig,
  ]);

  els.serverUrl.value = stored[STORAGE_KEYS.serverUrl] || DEFAULT_SERVER_URL;
  els.authToken.value = stored[STORAGE_KEYS.authToken] || "";

  const cfg = stored[STORAGE_KEYS.workConfig] || {};
  els.cfgDate.value = cfg.date || new Date().toISOString().slice(0, 10);
  els.cfgProject.value = cfg.project || "";
  els.cfgTask.value = cfg.task || "";
  els.cfgHours.value = cfg.hours ?? 8;
  els.cfgNotes.value = cfg.notes || "";
}

async function saveSettings() {
  await chrome.storage.local.set({
    [STORAGE_KEYS.serverUrl]: els.serverUrl.value.trim() || DEFAULT_SERVER_URL,
    [STORAGE_KEYS.authToken]: els.authToken.value.trim(),
  });
  flashStatus("idle", "Settings saved.");
}

async function saveConfig() {
  const cfg = readConfig();
  await chrome.storage.local.set({ [STORAGE_KEYS.workConfig]: cfg });
  flashStatus("idle", "Work config saved.");
}

function readConfig() {
  return {
    date: els.cfgDate.value,
    project: els.cfgProject.value.trim(),
    task: els.cfgTask.value.trim(),
    hours: Number(els.cfgHours.value),
    notes: els.cfgNotes.value.trim(),
  };
}

// ---------- API ----------
async function api(path, { method = "GET", body } = {}) {
  const url = (els.serverUrl.value.trim() || DEFAULT_SERVER_URL) + path;
  const headers = {
    "Content-Type": "application/json",
    "x-auth-token": els.authToken.value.trim(),
  };
  const opts = { method, headers };
  if (body) opts.body = JSON.stringify(body);

  const res = await fetch(url, opts);
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

// ---------- UI helpers ----------
function setStatus(state, label, detail) {
  els.statusLine.className = `status status--${state}`;
  els.statusLine.textContent = label;
  els.statusDetail.textContent = detail
    ? typeof detail === "string"
      ? detail
      : JSON.stringify(detail, null, 2)
    : "";

  els.btnApprove.classList.toggle("hidden", state !== "awaiting");
  els.btnCancel.classList.toggle("hidden", !["running", "awaiting"].includes(state));
}

function flashStatus(state, label) {
  setStatus(state, label, "");
}

function disableRunButtons(disabled) {
  for (const b of [els.btnTimesheet, els.btnPeoplesoft, els.btnDryRun]) {
    b.disabled = disabled;
  }
}

// ---------- Connection check ----------
async function pingServer() {
  try {
    await api("/health");
    els.connectionDot.className = "dot dot--online";
    els.connectionDot.title = "Server: online";
  } catch (e) {
    els.connectionDot.className = "dot dot--offline";
    els.connectionDot.title = `Server: offline (${e.message})`;
  }
}

// ---------- Workflow triggers ----------
async function runWorkflow(kind) {
  const cfg = readConfig();
  await saveConfig();

  setStatus("running", `Starting ${kind}…`, "");
  disableRunButtons(true);

  try {
    const resp = await api(`/run/${kind}`, {
      method: "POST",
      body: { config: cfg },
    });
    setStatus("running", `Running: ${kind} (id=${resp.runId})`, resp);
    pollStatus();
  } catch (e) {
    setStatus("error", `Failed to start ${kind}`, e.data || e.message);
    disableRunButtons(false);
  }
}

async function fetchStatus() {
  try {
    const s = await api("/status");
    applyStatus(s);
    return s;
  } catch (e) {
    setStatus("error", "Status failed", e.data || e.message);
    return null;
  }
}

function applyStatus(s) {
  if (!s || !s.state) {
    setStatus("idle", "Idle", s);
    disableRunButtons(false);
    return;
  }

  switch (s.state) {
    case "IDLE":
      setStatus("idle", "Idle", s);
      disableRunButtons(false);
      break;
    case "RUNNING":
      setStatus("running", `Running ${s.workflow} (id=${s.runId})`, s);
      disableRunButtons(true);
      break;
    case "AWAITING_APPROVAL":
      setStatus(
        "awaiting",
        `Awaiting your approval — review the browser, then click Approve.`,
        s
      );
      disableRunButtons(true);
      break;
    case "SUCCESS":
      setStatus("success", `Completed ${s.workflow}`, s);
      disableRunButtons(false);
      break;
    case "CANCELLED":
      setStatus("idle", `Cancelled ${s.workflow}`, s);
      disableRunButtons(false);
      break;
    case "ERROR":
      setStatus("error", `Error in ${s.workflow}`, s);
      disableRunButtons(false);
      break;
    default:
      setStatus("idle", s.state, s);
      disableRunButtons(false);
  }
}

let pollTimer = null;
function pollStatus() {
  clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    const s = await fetchStatus();
    if (!s) return;
    if (["IDLE", "SUCCESS", "ERROR", "CANCELLED"].includes(s.state)) {
      clearInterval(pollTimer);
    }
  }, 1500);
}

async function approveSubmit() {
  try {
    const resp = await api("/run/approve", { method: "POST" });
    setStatus("running", "Approval sent — finishing run…", resp);
  } catch (e) {
    setStatus("error", "Approval failed", e.data || e.message);
  }
}

async function cancelRun() {
  try {
    const resp = await api("/run/cancel", { method: "POST" });
    setStatus("idle", "Cancel requested", resp);
  } catch (e) {
    setStatus("error", "Cancel failed", e.data || e.message);
  }
}

// ---------- Wire up ----------
document.addEventListener("DOMContentLoaded", async () => {
  await loadSettings();
  pingServer();
  fetchStatus();

  els.saveSettings.addEventListener("click", saveSettings);
  els.saveConfig.addEventListener("click", saveConfig);

  els.btnTimesheet.addEventListener("click", () => runWorkflow("timesheet"));
  els.btnPeoplesoft.addEventListener("click", () => runWorkflow("peoplesoft"));
  els.btnDryRun.addEventListener("click", () => runWorkflow("dry-run"));
  els.btnStatus.addEventListener("click", fetchStatus);
  els.btnApprove.addEventListener("click", approveSubmit);
  els.btnCancel.addEventListener("click", cancelRun);
});
