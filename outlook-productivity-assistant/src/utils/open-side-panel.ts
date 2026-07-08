/**
 * Open the side panel from a popup or other extension page click handler.
 *
 * Must be called synchronously from the user-gesture stack — do NOT route
 * through the service worker (Chrome rejects that with "may only be called
 * in response to a user gesture").
 */
export function openSidePanelInCurrentWindow(
  onError?: (message: string) => void
): void {
  if (!chrome.sidePanel?.open) {
    onError?.("Side Panel API unavailable (Chrome 116+ required).");
    return;
  }

  chrome.windows.getCurrent((win) => {
    const windowId = win?.id;
    if (windowId == null) {
      onError?.("Could not determine the current window.");
      return;
    }

    chrome.sidePanel.open({ windowId }, () => {
      const err = chrome.runtime.lastError;
      if (err?.message) onError?.(err.message);
    });
  });
}
