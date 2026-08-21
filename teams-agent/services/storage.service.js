/* services/storage.service.js
 *
 * Thin Promise wrapper over chrome.storage.local with a focused API for:
 *   - OpenAI configuration (api key, model, base URL)
 *   - Last captured conversation
 *   - Processed-conversation history (capped, FIFO)
 *
 * Classic script. Attaches `globalThis.StorageService`.
 *
 * Depends on: utils/constants.js
 */

(function attachStorageService(scope) {
  'use strict';

  if (scope.StorageService) return;

  const C = scope.TEAMS_AGENT_CONSTANTS;
  if (!C) {
    // eslint-disable-next-line no-console
    console.error('[TeamsAgent/storage] constants missing');
    return;
  }

  const KEYS = C.STORAGE_KEYS;
  const LIMIT = C.LIMITS.MAX_PROCESSED_CONVERSATIONS;

  function area() {
    // chrome.storage.local: ~10MB. chrome.storage.sync is too small for
    // conversation transcripts.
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
  // Last captured conversation
  // -----------------------------------------------------------------
  async function setLastConversation(conv) {
    await set({ [KEYS.LAST_CONVERSATION]: conv || null });
  }
  async function getLastConversation() {
    const items = await get([KEYS.LAST_CONVERSATION]);
    return items[KEYS.LAST_CONVERSATION] || null;
  }
  async function clearLastConversation() {
    await remove([KEYS.LAST_CONVERSATION]);
  }

  // -----------------------------------------------------------------
  // Processed conversations (FIFO history)
  //
  // Each record:
  //   {
  //     conversationId,
  //     conversation,          (full captured object)
  //     title,
  //     summary,               (AI summary object)
  //     actions,               (action items array)
  //     risks,                 (risks array)
  //     generatedReplies,      ({ [framework::tone]: { tone, framework, replyText, confidence, assumptions, frameworkNotes } })
  //     processedAt
  //   }
  // -----------------------------------------------------------------
  async function listProcessed() {
    const items = await get([KEYS.PROCESSED_CONVERSATIONS]);
    const list = items[KEYS.PROCESSED_CONVERSATIONS];
    return Array.isArray(list) ? list : [];
  }

  async function getProcessed(conversationId) {
    const list = await listProcessed();
    return list.find((r) => r.conversationId === conversationId) || null;
  }

  /**
   * Insert or update a processed record by conversationId. Merges
   * fields with the existing record so multiple AI actions accumulate.
   */
  async function upsertProcessed(record) {
    if (!record || !record.conversationId) {
      throw new Error('record.conversationId required');
    }

    const list = await listProcessed();
    const idx = list.findIndex((r) => r.conversationId === record.conversationId);
    const now = new Date().toISOString();

    if (idx >= 0) {
      const existing = list[idx];
      list[idx] = {
        ...existing,
        ...record,
        generatedReplies: {
          ...(existing.generatedReplies || {}),
          ...(record.generatedReplies || {})
        },
        processedAt: now
      };
    } else {
      list.unshift({ processedAt: now, ...record });
    }

    if (list.length > LIMIT) list.length = LIMIT;

    await set({ [KEYS.PROCESSED_CONVERSATIONS]: list });
    return list[idx >= 0 ? idx : 0];
  }

  async function deleteProcessed(conversationId) {
    const list = await listProcessed();
    const next = list.filter((r) => r.conversationId !== conversationId);
    await set({ [KEYS.PROCESSED_CONVERSATIONS]: next });
    return next.length;
  }

  async function clearProcessed() {
    await set({ [KEYS.PROCESSED_CONVERSATIONS]: [] });
  }

  // -----------------------------------------------------------------
  // Settings (UI prefs)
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
    get, set, remove,
    getOpenAIConfig, setOpenAIConfig, clearApiKey,
    setLastConversation, getLastConversation, clearLastConversation,
    listProcessed, getProcessed, upsertProcessed,
    deleteProcessed, clearProcessed,
    getSettings, updateSettings
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
