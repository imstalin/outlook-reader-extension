import type { BgResponse } from "../types/messages";

export function bg<T = unknown>(
  type: string,
  payload?: Record<string, unknown>
): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type, payload }, (response: BgResponse<T>) => {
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
      resolve(response.data as T);
    });
  });
}

export function onThreadEvent(
  fn: (msg: { type: string; payload?: unknown }) => void
): () => void {
  const listener = (msg: { type?: string; payload?: unknown }) => {
    if (
      msg?.type === "THREAD_CAPTURED" ||
      msg?.type === "THREAD_CLEARED"
    ) {
      fn(msg as { type: string; payload?: unknown });
    }
  };
  chrome.runtime.onMessage.addListener(listener);
  return () => chrome.runtime.onMessage.removeListener(listener);
}
