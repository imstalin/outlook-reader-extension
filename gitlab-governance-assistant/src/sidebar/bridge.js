/**
 * Bridge layer used by the sidebar React app.
 *
 * Two channels:
 *   - `bg(type, payload)` — chrome.runtime message to the background worker.
 *     This is how we talk to the GitLab API and the governance / scoring engines.
 *   - `page(type, payload)` — window.postMessage to the parent content script.
 *     Used to read the current URL and insert text into the GitLab comment box.
 */

export function bg(type, payload) {
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage({ type, payload }, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!response) {
          reject(new Error("No response from background worker"));
          return;
        }
        if (!response.ok) {
          reject(new Error(response.error || "Unknown error"));
          return;
        }
        resolve(response.data);
      });
    } catch (e) {
      reject(e);
    }
  });
}

let _nextId = 1;
const _pending = new Map();

window.addEventListener("message", (event) => {
  const msg = event.data;
  if (!msg || msg.__gga !== true) return;
  if (msg.replyTo && _pending.has(msg.replyTo)) {
    const { resolve } = _pending.get(msg.replyTo);
    _pending.delete(msg.replyTo);
    resolve(msg.response);
  }
  if (msg.event === "url" && typeof msg.url === "string") {
    for (const listener of _urlListeners) listener(msg.url);
  }
});

export function page(type, payload) {
  return new Promise((resolve, reject) => {
    const id = `gga-${_nextId++}`;
    _pending.set(id, { resolve, reject });
    window.parent.postMessage({ __gga: true, id, type, payload }, "*");
    setTimeout(() => {
      if (_pending.has(id)) {
        _pending.delete(id);
        reject(new Error("Sidebar bridge timeout"));
      }
    }, 8000);
  });
}

const _urlListeners = new Set();
export function onUrlChange(fn) {
  _urlListeners.add(fn);
  return () => _urlListeners.delete(fn);
}
