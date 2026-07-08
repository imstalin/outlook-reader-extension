/* services/storage.service.js
 *
 * Thin Promise wrapper over chrome.storage.local with a focused API for:
 *   - OpenAI configuration (api key, model, base URL)
 *   - Last captured email
 *   - Processed-email history (capped, FIFO)
 *
 * Classic script. Attaches `globalThis.StorageService`.
 *
 * Depends on: utils/constants.js
 */

(function attachStorageService(scope) {
  'use strict';

  if (scope.StorageService) return;

  const C = scope.OUTLOOK_AGENT_CONSTANTS;
  if (!C) {
    // eslint-disable-next-line no-console
    console.error('[OutlookAgent/storage] constants missing');
    return;
  }

  const KEYS = C.STORAGE_KEYS;
  const LIMIT = C.LIMITS.MAX_PROCESSED_EMAILS;

  function area() {
    // Use chrome.storage.local for capacity (10MB) vs sync (~100KB).
    return chrome.storage.local;
  }

  function get(keys) {
    return new Promise((resolve, reject) => {
      try {
        area().get(keys, (items) => {
          const err = chrome.runtime.lastError;
          if (err) return reject(new Error(err.message));
          resolve(items || {});
        });
      } catch (e) { reject(e); }
    });
  }

  function set(items) {
    return new Promise((resolve, reject) => {
      try {
        area().set(items, () => {
          const err = chrome.runtime.lastError;
          if (err) return reject(new Error(err.message));
          resolve();
        });
      } catch (e) { reject(e); }
    });
  }

  function remove(keys) {
    return new Promise((resolve, reject) => {
      try {
        area().remove(keys, () => {
          const err = chrome.runtime.lastError;
          if (err) return reject(new Error(err.message));
          resolve();
        });
      } catch (e) { reject(e); }
    });
  }

  // -----------------------------------------------------------------
  // OpenAI config
  // -----------------------------------------------------------------
  async function getOpenAIConfig() {
    const items = await get([
      KEYS.OPENAI_API_KEY,
      KEYS.OPENAI_MODEL,
      KEYS.OPENAI_BASE_URL
    ]);
    return {
      apiKey: items[KEYS.OPENAI_API_KEY] || '',
      model: items[KEYS.OPENAI_MODEL] || C.OPENAI.DEFAULT_MODEL,
      baseUrl: items[KEYS.OPENAI_BASE_URL] || C.OPENAI.DEFAULT_BASE_URL
    };
  }

  async function setOpenAIConfig({ apiKey, model, baseUrl }) {
    const patch = {};
    if (typeof apiKey === 'string') patch[KEYS.OPENAI_API_KEY] = apiKey.trim();
    if (typeof model === 'string' && model.trim()) {
      patch[KEYS.OPENAI_MODEL] = model.trim();
    }
    if (typeof baseUrl === 'string' && baseUrl.trim()) {
      patch[KEYS.OPENAI_BASE_URL] = baseUrl.trim().replace(/\/+$/, '');
    }
    await set(patch);
  }

  async function clearApiKey() {
    await remove([KEYS.OPENAI_API_KEY]);
  }

  // -----------------------------------------------------------------
  // Last captured email
  // -----------------------------------------------------------------
  async function setLastEmail(email) {
    await set({ [KEYS.LAST_EMAIL]: email || null });
  }
  async function getLastEmail() {
    const items = await get([KEYS.LAST_EMAIL]);
    return items[KEYS.LAST_EMAIL] || null;
  }
  async function clearLastEmail() {
    await remove([KEYS.LAST_EMAIL]);
  }

  // -----------------------------------------------------------------
  // Processed emails (FIFO history)
  //
  // Each record: { emailId, email, summary, actions, risks,
  //                replies: { [tone]: text }, category, sentiment,
  //                processedDate }
  // -----------------------------------------------------------------
  async function listProcessed() {
    const items = await get([KEYS.PROCESSED_EMAILS]);
    const list = items[KEYS.PROCESSED_EMAILS];
    return Array.isArray(list) ? list : [];
  }

  async function getProcessed(emailId) {
    const list = await listProcessed();
    return list.find((r) => r.emailId === emailId) || null;
  }

  /**
   * Insert or update a processed record by emailId. Merges fields with
   * the existing record (so multiple AI actions accumulate on one
   * email).
   */
  async function upsertProcessed(record) {
    if (!record || !record.emailId) throw new Error('record.emailId required');

    const list = await listProcessed();
    const idx = list.findIndex((r) => r.emailId === record.emailId);
    const now = new Date().toISOString();

    if (idx >= 0) {
      const existing = list[idx];
      list[idx] = {
        ...existing,
        ...record,
        replies: { ...(existing.replies || {}), ...(record.replies || {}) },
        processedDate: now
      };
    } else {
      list.unshift({ processedDate: now, ...record });
    }

    // Enforce cap (FIFO – keep most recent)
    if (list.length > LIMIT) list.length = LIMIT;

    await set({ [KEYS.PROCESSED_EMAILS]: list });
    return list[idx >= 0 ? idx : 0];
  }

  async function deleteProcessed(emailId) {
    const list = await listProcessed();
    const next = list.filter((r) => r.emailId !== emailId);
    await set({ [KEYS.PROCESSED_EMAILS]: next });
    return next.length;
  }

  async function clearProcessed() {
    await set({ [KEYS.PROCESSED_EMAILS]: [] });
  }

  // -----------------------------------------------------------------
  // Settings (catch-all bucket for UI prefs)
  // -----------------------------------------------------------------
  async function getSettings() {
    const items = await get([KEYS.SETTINGS]);
    return items[KEYS.SETTINGS] || {};
  }
  async function updateSettings(patch) {
    const cur = await getSettings();
    const next = { ...cur, ...(patch || {}) };
    await set({ [KEYS.SETTINGS]: next });
    return next;
  }

  scope.StorageService = Object.freeze({
    // raw
    get, set, remove,
    // openai
    getOpenAIConfig, setOpenAIConfig, clearApiKey,
    // last email
    setLastEmail, getLastEmail, clearLastEmail,
    // processed history
    listProcessed, getProcessed, upsertProcessed,
    deleteProcessed, clearProcessed,
    // settings
    getSettings, updateSettings
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
