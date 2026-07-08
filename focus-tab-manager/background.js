// Focus Tab Manager - background service worker (Manifest V3)
// Monitors tab lifecycle events, tracks last-active timestamps,
// and parks (closes + remembers) tabs that have been idle too long.

const STORAGE_KEYS = {
  focusTabId: 'focusTabId',
  focusMode: 'focusMode',
  lastActiveAt: 'lastActiveAt',
  parkedTabs: 'parkedTabs',
  whitelistDomains: 'whitelistDomains',
  idleTimeoutMinutes: 'idleTimeoutMinutes'
};

const CLEANUP_ALARM = 'focus-tab-cleanup';
const DEFAULT_IDLE_MINUTES = 30;

// ---------------------------------------------------------------------------
// Storage helpers
// ---------------------------------------------------------------------------

async function getState() {
  const defaults = {
    [STORAGE_KEYS.focusTabId]: null,
    [STORAGE_KEYS.focusMode]: false,
    [STORAGE_KEYS.lastActiveAt]: {},
    [STORAGE_KEYS.parkedTabs]: [],
    [STORAGE_KEYS.whitelistDomains]: [],
    [STORAGE_KEYS.idleTimeoutMinutes]: DEFAULT_IDLE_MINUTES
  };
  try {
    const stored = await chrome.storage.local.get(defaults);
    return { ...defaults, ...stored };
  } catch (err) {
    console.warn('[FocusTabManager] getState failed', err);
    return defaults;
  }
}

async function setState(patch) {
  try {
    await chrome.storage.local.set(patch);
  } catch (err) {
    console.warn('[FocusTabManager] setState failed', err);
  }
}

// ---------------------------------------------------------------------------
// Activity tracking
// ---------------------------------------------------------------------------

async function touchTab(tabId) {
  if (typeof tabId !== 'number' || tabId < 0) return;
  const { [STORAGE_KEYS.lastActiveAt]: lastActiveAt } = await chrome.storage.local.get(
    STORAGE_KEYS.lastActiveAt
  );
  const updated = { ...(lastActiveAt || {}), [tabId]: Date.now() };
  await setState({ [STORAGE_KEYS.lastActiveAt]: updated });
}

async function forgetTab(tabId) {
  const { [STORAGE_KEYS.lastActiveAt]: lastActiveAt } = await chrome.storage.local.get(
    STORAGE_KEYS.lastActiveAt
  );
  if (!lastActiveAt || !(tabId in lastActiveAt)) return;
  delete lastActiveAt[tabId];
  await setState({ [STORAGE_KEYS.lastActiveAt]: lastActiveAt });
}

// ---------------------------------------------------------------------------
// Eligibility rules - decide whether a tab may be parked
// ---------------------------------------------------------------------------

function isInternalUrl(url) {
  if (!url) return true;
  return (
    url.startsWith('chrome://') ||
    url.startsWith('chrome-extension://') ||
    url.startsWith('edge://') ||
    url.startsWith('about:') ||
    url.startsWith('devtools://')
  );
}

function hostnameOf(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch (_) {
    return '';
  }
}

function matchesWhitelist(url, whitelistDomains) {
  if (!Array.isArray(whitelistDomains) || whitelistDomains.length === 0) return false;
  const host = hostnameOf(url);
  if (!host) return false;
  return whitelistDomains.some((rawDomain) => {
    const domain = String(rawDomain || '').trim().toLowerCase();
    if (!domain) return false;
    return host === domain || host.endsWith(`.${domain}`);
  });
}

function isEligibleForParking(tab, state) {
  if (!tab) return false;
  if (tab.pinned) return false;
  if (tab.active) return false;
  if (tab.audible) return false;
  if (isInternalUrl(tab.url)) return false;
  if (state[STORAGE_KEYS.focusTabId] === tab.id) return false;
  if (matchesWhitelist(tab.url, state[STORAGE_KEYS.whitelistDomains])) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Park tabs
// ---------------------------------------------------------------------------

async function parkTab(tab, state) {
  const entry = {
    title: tab.title || tab.url || 'Untitled',
    url: tab.url || '',
    closedAt: Date.now()
  };
  const parkedTabs = Array.isArray(state[STORAGE_KEYS.parkedTabs])
    ? state[STORAGE_KEYS.parkedTabs].slice()
    : [];
  parkedTabs.unshift(entry);
  // Cap history to avoid unbounded growth
  if (parkedTabs.length > 200) parkedTabs.length = 200;
  await setState({ [STORAGE_KEYS.parkedTabs]: parkedTabs });

  try {
    await chrome.tabs.remove(tab.id);
  } catch (err) {
    console.warn('[FocusTabManager] failed to close tab', tab.id, err);
  }
  await forgetTab(tab.id);
}

async function runCleanup() {
  const state = await getState();
  if (!state[STORAGE_KEYS.focusMode]) return;

  const timeoutMs = Math.max(1, Number(state[STORAGE_KEYS.idleTimeoutMinutes]) || DEFAULT_IDLE_MINUTES) * 60_000;
  const now = Date.now();
  const lastActiveAt = state[STORAGE_KEYS.lastActiveAt] || {};

  let tabs;
  try {
    tabs = await chrome.tabs.query({});
  } catch (err) {
    console.warn('[FocusTabManager] tabs.query failed', err);
    return;
  }

  for (const tab of tabs) {
    if (!isEligibleForParking(tab, state)) continue;
    const lastSeen = lastActiveAt[tab.id];
    if (typeof lastSeen !== 'number') {
      // Seed an activity timestamp so future cleanups have a baseline
      await touchTab(tab.id);
      continue;
    }
    if (now - lastSeen >= timeoutMs) {
      await parkTab(tab, await getState());
    }
  }
}

// ---------------------------------------------------------------------------
// Focus mode lifecycle
// ---------------------------------------------------------------------------

async function startFocusMode() {
  let activeTab = null;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTab = tab || null;
  } catch (err) {
    console.warn('[FocusTabManager] failed to read active tab', err);
  }

  await setState({
    [STORAGE_KEYS.focusMode]: true,
    [STORAGE_KEYS.focusTabId]: activeTab ? activeTab.id : null
  });

  // Seed timestamps for every existing tab so cleanup has a baseline
  try {
    const tabs = await chrome.tabs.query({});
    const now = Date.now();
    const lastActiveAt = {};
    for (const tab of tabs) lastActiveAt[tab.id] = now;
    await setState({ [STORAGE_KEYS.lastActiveAt]: lastActiveAt });
  } catch (err) {
    console.warn('[FocusTabManager] failed to seed activity map', err);
  }

  await ensureCleanupAlarm();
  return { focusTabId: activeTab ? activeTab.id : null };
}

async function stopFocusMode() {
  await setState({
    [STORAGE_KEYS.focusMode]: false,
    [STORAGE_KEYS.focusTabId]: null
  });
  try {
    await chrome.alarms.clear(CLEANUP_ALARM);
  } catch (err) {
    console.warn('[FocusTabManager] failed to clear alarm', err);
  }
}

async function ensureCleanupAlarm() {
  try {
    const existing = await chrome.alarms.get(CLEANUP_ALARM);
    if (!existing) {
      await chrome.alarms.create(CLEANUP_ALARM, { periodInMinutes: 1 });
    }
  } catch (err) {
    console.warn('[FocusTabManager] failed to create alarm', err);
  }
}

async function restoreParkedTab(index) {
  const state = await getState();
  const parkedTabs = Array.isArray(state[STORAGE_KEYS.parkedTabs])
    ? state[STORAGE_KEYS.parkedTabs].slice()
    : [];
  if (index < 0 || index >= parkedTabs.length) return false;
  const [entry] = parkedTabs.splice(index, 1);
  await setState({ [STORAGE_KEYS.parkedTabs]: parkedTabs });
  if (entry && entry.url) {
    try {
      await chrome.tabs.create({ url: entry.url, active: true });
    } catch (err) {
      console.warn('[FocusTabManager] failed to restore tab', err);
      return false;
    }
  }
  return true;
}

async function clearParkedTabs() {
  await setState({ [STORAGE_KEYS.parkedTabs]: [] });
}

// ---------------------------------------------------------------------------
// Chrome event wiring
// ---------------------------------------------------------------------------

chrome.runtime.onInstalled.addListener(async () => {
  const state = await getState();
  if (typeof state[STORAGE_KEYS.idleTimeoutMinutes] !== 'number') {
    await setState({ [STORAGE_KEYS.idleTimeoutMinutes]: DEFAULT_IDLE_MINUTES });
  }
  if (state[STORAGE_KEYS.focusMode]) {
    await ensureCleanupAlarm();
  }
});

chrome.runtime.onStartup.addListener(async () => {
  const state = await getState();
  if (state[STORAGE_KEYS.focusMode]) {
    await ensureCleanupAlarm();
  }
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  await touchTab(tabId);
  const { [STORAGE_KEYS.focusMode]: focusMode } = await chrome.storage.local.get(
    STORAGE_KEYS.focusMode
  );
  if (focusMode) {
    await setState({ [STORAGE_KEYS.focusTabId]: tabId });
  }
});

chrome.tabs.onCreated.addListener(async (tab) => {
  if (tab && typeof tab.id === 'number') await touchTab(tab.id);
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  // Treat user-driven URL changes or completed loads as activity
  if (changeInfo.url || changeInfo.status === 'complete') {
    await touchTab(tabId);
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  await forgetTab(tabId);
  const { [STORAGE_KEYS.focusTabId]: focusTabId } = await chrome.storage.local.get(
    STORAGE_KEYS.focusTabId
  );
  if (focusTabId === tabId) {
    await setState({ [STORAGE_KEYS.focusTabId]: null });
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === CLEANUP_ALARM) {
    await runCleanup();
  }
});

// ---------------------------------------------------------------------------
// Popup <-> background messaging
// ---------------------------------------------------------------------------

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    try {
      switch (msg && msg.type) {
        case 'getState': {
          const state = await getState();
          let focusTab = null;
          if (state[STORAGE_KEYS.focusTabId] != null) {
            try {
              focusTab = await chrome.tabs.get(state[STORAGE_KEYS.focusTabId]);
            } catch (_) {
              focusTab = null;
            }
          }
          sendResponse({ ok: true, state, focusTab });
          break;
        }
        case 'startFocus': {
          const result = await startFocusMode();
          sendResponse({ ok: true, ...result });
          break;
        }
        case 'stopFocus': {
          await stopFocusMode();
          sendResponse({ ok: true });
          break;
        }
        case 'setIdleTimeout': {
          const minutes = Math.max(1, Math.floor(Number(msg.minutes) || DEFAULT_IDLE_MINUTES));
          await setState({ [STORAGE_KEYS.idleTimeoutMinutes]: minutes });
          sendResponse({ ok: true, minutes });
          break;
        }
        case 'setWhitelist': {
          const list = Array.isArray(msg.domains)
            ? msg.domains
                .map((d) => String(d || '').trim().toLowerCase())
                .filter(Boolean)
            : [];
          await setState({ [STORAGE_KEYS.whitelistDomains]: list });
          sendResponse({ ok: true, domains: list });
          break;
        }
        case 'restoreParkedTab': {
          const ok = await restoreParkedTab(Number(msg.index));
          sendResponse({ ok });
          break;
        }
        case 'clearParkedTabs': {
          await clearParkedTabs();
          sendResponse({ ok: true });
          break;
        }
        case 'runCleanupNow': {
          await runCleanup();
          sendResponse({ ok: true });
          break;
        }
        default:
          sendResponse({ ok: false, error: 'Unknown message type' });
      }
    } catch (err) {
      console.warn('[FocusTabManager] message handler failed', err);
      sendResponse({ ok: false, error: String(err && err.message ? err.message : err) });
    }
  })();
  return true; // keep the message channel open for async sendResponse
});
