/**
 * Settings persisted in chrome.storage.sync.
 *
 * The personal access token is stored here too. chrome.storage.sync is encrypted
 * at rest by Chrome but it is still accessible to other extensions the user
 * installs that share the same profile. The token should be a *least-privilege*
 * GitLab PAT (api scope only).
 */
const DEFAULTS = Object.freeze({
  baseUrl: "",
  token: "",
  enableAIBackend: false,
  aiBackendUrl: "",
  workingDays: ["Mon", "Tue", "Wed", "Thu", "Fri"],
  staleThresholdDays: 2,
});

export async function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.sync.get(DEFAULTS, (items) => resolve({ ...DEFAULTS, ...items }));
  });
}

export async function setSettings(partial) {
  return new Promise((resolve) => {
    chrome.storage.sync.set(partial, () => resolve());
  });
}

export const SETTINGS_DEFAULTS = DEFAULTS;
