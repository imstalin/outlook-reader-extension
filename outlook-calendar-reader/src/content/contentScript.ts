/**
 * Content script — DOM calendar extraction for Outlook Web and Teams.
 * Runs only on active calendar tabs; never auto-sends data externally.
 */
import { extractCalendar, isCalendarPage } from "./calendarExtractor";
import { MSG } from "../types/messages";
import type { ExtractionResult } from "../types/calendar";

(function init() {
  if ((window as unknown as { __OCR_INSTALLED__?: boolean }).__OCR_INSTALLED__) return;
  (window as unknown as { __OCR_INSTALLED__?: boolean }).__OCR_INSTALLED__ = true;

  let lastSignature = "";
  let scanTimer: ReturnType<typeof setTimeout> | null = null;

  function resultSignature(result: ExtractionResult): string {
    return [
      result.source,
      result.view,
      result.meetings.length,
      result.meetings.map((m) => m.id).join(","),
    ].join("|");
  }

  function sendToBackground(message: unknown) {
    try {
      chrome.runtime.sendMessage(message, () => void chrome.runtime.lastError);
    } catch {
      /* extension context invalidated */
    }
  }

  async function doScan(manualScan = false): Promise<ExtractionResult> {
    return extractCalendar({ manualScan, lazyLoad: !manualScan });
  }

  async function scheduleAutoScan() {
    if (!isCalendarPage()) {
      if (lastSignature) {
        lastSignature = "";
        sendToBackground({ type: MSG.CALENDAR_CLEARED });
      }
      return;
    }

    const result = await doScan(false);
    const sig = resultSignature(result);
    if (sig === lastSignature) return;
    lastSignature = sig;
    sendToBackground({ type: MSG.CALENDAR_CAPTURED, payload: result });
  }

  function debouncedScan() {
    if (scanTimer) clearTimeout(scanTimer);
    scanTimer = setTimeout(() => void scheduleAutoScan(), 500);
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg?.type) return false;

    if (msg.type === MSG.SCAN_CALENDAR || msg.type === MSG.SCAN_VISIBLE) {
      const manual = msg.type === MSG.SCAN_VISIBLE || msg.manual === true;
      void doScan(manual).then((result) => {
        lastSignature = resultSignature(result);
        sendResponse({ ok: true, data: result } satisfies {
          ok: boolean;
          data: ExtractionResult;
        });
      }).catch((err) => {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      });
      return true;
    }

    return false;
  });

  if (isCalendarPage()) {
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (
          m.type === "childList" ||
          m.type === "characterData" ||
          (m.type === "attributes" &&
            (m.attributeName === "aria-label" ||
              m.attributeName === "aria-selected" ||
              m.attributeName === "class"))
        ) {
          debouncedScan();
          break;
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["aria-label", "aria-selected", "class"],
    });

    window.addEventListener("hashchange", debouncedScan);
    window.addEventListener("popstate", debouncedScan);

    debouncedScan();
    setTimeout(debouncedScan, 2000);
  }
})();
