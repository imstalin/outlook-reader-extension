/**
 * Content script — Outlook Web thread extraction + reply insertion.
 * Runs in isolated world; never accesses credentials.
 */
import { SELECTORS } from "./selectors";
import { MSG } from "../utils/constants";
import type { AttachmentMeta, EmailMessage, EmailThread, Person } from "../types/thread";
import {
  extractAllEmailAddresses,
  extractEmailAddress,
  fastHash,
  htmlToPlainText,
  normalizeWhitespace,
  parsePersona,
  querySelectorAllUnion,
  querySelectorFirst,
  sanitizeHtml,
  textOfFirst,
  truncate,
} from "../utils/dom";
import { hashThread, stripQuery } from "../services/ai-provider";
import { LIMITS } from "../utils/constants";

(function init() {
  if ((window as unknown as { __OPA_INSTALLED__?: boolean }).__OPA_INSTALLED__) return;
  (window as unknown as { __OPA_INSTALLED__?: boolean }).__OPA_INSTALLED__ = true;

  const SEL = SELECTORS;
  let lastSignature = "";
  let captureTimer: ReturnType<typeof setTimeout> | null = null;

  function findReadingPaneRoot(): Element | null {
    const direct = querySelectorFirst(document, [...SEL.READING_PANE]);
    if (
      direct &&
      direct.querySelector('div[aria-label*="Message body"], div[role="document"]')
    ) {
      return direct;
    }
    const body = querySelectorFirst(document, [...SEL.BODY]);
    if (body) {
      let cur: Element | null = body.parentElement;
      while (cur) {
        const role = cur.getAttribute("role");
        if (role === "region" || role === "main" || role === "article") return cur;
        cur = cur.parentElement;
      }
      return body;
    }
    return direct;
  }

  function findMessageScopes(pane: Element): Element[] {
    const items = querySelectorAllUnion(pane, [...SEL.MESSAGE_ITEM]);
    if (items.length > 0) return items;
    const open = querySelectorFirst(pane, [...SEL.OPEN_MESSAGE_ITEM]);
    return open ? [open] : [pane];
  }

  function extractSender(scope: Element): Person {
    const nameEl = querySelectorFirst(scope, [...SEL.SENDER_NAME]);
    const emailEl = querySelectorFirst(scope, [...SEL.SENDER_EMAIL_HINT]);
    let name = "";
    let email = "";
    if (nameEl) {
      const aria = nameEl.getAttribute("aria-label");
      const txt = (nameEl.textContent || "").trim();
      const source = aria || txt;
      email = extractEmailAddress(source);
      name =
        source
          .replace(/([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g, "")
          .replace(/[<>]/g, "")
          .trim() || txt;
    }
    if (!email && emailEl) {
      const src =
        emailEl.getAttribute("aria-label") ||
        emailEl.getAttribute("title") ||
        emailEl.getAttribute("href") ||
        emailEl.textContent ||
        "";
      email = extractEmailAddress(src);
      if (!name) name = (emailEl.textContent || "").trim();
    }
    if (!email) {
      email = extractEmailAddress((scope.textContent || "").slice(0, 2000));
    }
    return { name: name || email, email: email || "" };
  }

  function extractRecipients(scope: Element, containerSelectors: readonly string[]): Person[] {
    const container = querySelectorFirst(scope, [...containerSelectors]);
    if (!container) return [];
    const personaEls = querySelectorAllUnion(container, [...SEL.RECIPIENT_PERSONA]);
    const out: Person[] = [];
    const seen = new Set<string>();
    for (const el of personaEls) {
      const persona = parsePersona(el);
      if (!persona) continue;
      const key = (persona.email || persona.name).toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(persona);
    }
    if (out.length === 0) {
      for (const e of extractAllEmailAddresses(container.textContent || "")) {
        if (!seen.has(e)) {
          seen.add(e);
          out.push({ name: e, email: e });
        }
      }
    }
    return out;
  }

  function extractDate(scope: Element): string | null {
    const dateEl =
      querySelectorFirst(scope, [...SEL.DATE]) ||
      querySelectorFirst(document, [...SEL.DATE]);
    if (!dateEl) return null;
    const title = dateEl.getAttribute("title");
    const aria = dateEl.getAttribute("aria-label");
    const txt = (dateEl.textContent || "").trim();
    return normalizeWhitespace(title || aria || txt) || null;
  }

  function extractBody(scope: Element) {
    const bodyEl =
      querySelectorFirst(scope, [...SEL.BODY]) ||
      querySelectorFirst(document, [...SEL.BODY]);
    if (!bodyEl) return { html: "", text: "" };
    const rawHtml = bodyEl.innerHTML || "";
    return {
      html: truncate(sanitizeHtml(rawHtml), LIMITS.maxBodyChars),
      text: truncate(
        htmlToPlainText(rawHtml) ||
          normalizeWhitespace(bodyEl.textContent || ""),
        LIMITS.maxBodyChars
      ),
    };
  }

  function extractAttachments(scope: Element): AttachmentMeta[] {
    const nodes = querySelectorAllUnion(scope, [...SEL.ATTACHMENT_ITEM]);
    const seen = new Set<string>();
    const out: AttachmentMeta[] = [];
    for (const n of nodes) {
      const aria = n.getAttribute("aria-label") || "";
      const title = n.getAttribute("title") || "";
      const txt = (n.textContent || "").trim();
      const source = aria || title || txt;
      if (!source || /^add attachment|^attach a file/i.test(source)) continue;
      const m = source.match(
        /([^,]+?\.[A-Za-z0-9]{1,8})(?:,\s*([\d.,]+\s*(?:KB|MB|GB|B)))?/
      );
      const name = m ? m[1].trim() : source.split(",")[0].trim();
      const size = m?.[2]?.trim() || "";
      const ext = (name.match(/\.([A-Za-z0-9]{1,8})$/) || [, ""])[1].toLowerCase();
      const id = n.getAttribute("data-attachment-id") || "";
      const key = id || `${name}|${size}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ id, name, size, extension: ext, rawLabel: source });
    }
    return out;
  }

  function extractMessage(scope: Element, index: number, isLatest: boolean): EmailMessage | null {
    const body = extractBody(scope);
    const sender = extractSender(scope);
    if (!body.text && !sender.email) return null;
    const hashInput = `${sender.email}|${extractDate(scope)}|${body.text.slice(0, 300)}`;
    return {
      id: scope.getAttribute("data-convid") || `msg-${index}-${fastHash(hashInput)}`,
      index,
      sender,
      to: extractRecipients(scope, SEL.RECIPIENTS_CONTAINER),
      cc: extractRecipients(scope, SEL.CC_CONTAINER),
      sentAt: extractDate(scope),
      bodyText: body.text,
      bodyHtml: body.html,
      attachments: extractAttachments(scope),
      isLatest,
    };
  }

  function buildThread(): EmailThread | null {
    const pane = findReadingPaneRoot();
    if (!pane) return null;

    const warnings: string[] = [];
    const scopes = findMessageScopes(pane);
    const messages: EmailMessage[] = [];

    scopes.forEach((scope, index) => {
      const msg = extractMessage(scope, index, index === scopes.length - 1);
      if (msg) messages.push(msg);
    });

    if (messages.length === 0) {
      const fallback = extractMessage(pane, 0, true);
      if (fallback) messages.push(fallback);
    }

    if (messages.length === 0) return null;

    if (messages.length === 1 && scopes.length === 1) {
      warnings.push("Single message captured — expand conversation in Outlook for full thread.");
    }

    const subject =
      textOfFirst(pane, [...SEL.SUBJECT]) ||
      textOfFirst(document, [...SEL.SUBJECT]) ||
      "(no subject)";

    const thread: EmailThread = {
      threadId: hashThread(subject, messages),
      subject,
      outlookUrl: stripQuery(location.href),
      capturedAt: new Date().toISOString(),
      messages,
      latestMessage: messages[messages.length - 1],
      source: { host: location.host, url: stripQuery(location.href) },
      warnings: warnings.length ? warnings : undefined,
    };
    return thread;
  }

  function threadSignature(thread: EmailThread): string {
    return [
      thread.threadId,
      thread.messages.length,
      thread.latestMessage.bodyText.length,
    ].join("|");
  }

  function sendToBackground(message: unknown) {
    try {
      chrome.runtime.sendMessage(message, () => void chrome.runtime.lastError);
    } catch {
      /* ignore */
    }
  }

  function doCapture() {
    let thread: EmailThread | null;
    try {
      thread = buildThread();
    } catch {
      return;
    }
    if (!thread) {
      if (lastSignature) {
        lastSignature = "";
        sendToBackground({ type: MSG.THREAD_CLEARED });
      }
      return;
    }
    const sig = threadSignature(thread);
    if (sig === lastSignature) return;
    lastSignature = sig;
    sendToBackground({ type: MSG.THREAD_CAPTURED, payload: thread });
  }

  function scheduleCapture() {
    if (captureTimer) clearTimeout(captureTimer);
    captureTimer = setTimeout(doCapture, 350);
  }

  function insertIntoOutlookComposer(text: string) {
    if (!text?.trim()) return { ok: false, error: "Empty text" };

    for (const sel of SEL.REPLY_COMPOSER) {
      const el = document.querySelector(sel);
      if (el instanceof HTMLElement && el.isContentEditable) {
        el.focus();
        const existing = el.textContent?.trimEnd() || "";
        el.textContent = existing ? `${existing}\n\n${text}` : text;
        el.dispatchEvent(new InputEvent("input", { bubbles: true }));
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        return { ok: true, target: sel };
      }
    }

    const textarea = document.querySelector(
      'textarea[aria-label*="Message body"], textarea[aria-label*="message body"]'
    );
    if (textarea instanceof HTMLTextAreaElement) {
      const prefix = textarea.value.trimEnd();
      textarea.value = prefix ? `${prefix}\n\n${text}` : text;
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      textarea.focus();
      return { ok: true, target: "textarea" };
    }

    return {
      ok: false,
      error:
        "Open the Reply composer in Outlook first, then click Insert again.",
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg?.type) return false;
    if (msg.type === MSG.CAPTURE_THREAD) {
      lastSignature = "";
      const thread = buildThread();
      if (thread) lastSignature = threadSignature(thread);
      sendResponse({ ok: true, data: thread });
      return true;
    }
    if (msg.type === MSG.INSERT_REPLY) {
      sendResponse(insertIntoOutlookComposer(msg.payload?.text || ""));
      return true;
    }
    return false;
  });

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (
        m.type === "childList" ||
        m.type === "characterData" ||
        (m.type === "attributes" &&
          (m.attributeName === "aria-expanded" ||
            m.attributeName === "aria-label" ||
            m.attributeName === "aria-selected"))
      ) {
        scheduleCapture();
        break;
      }
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["aria-expanded", "aria-label", "aria-selected"],
  });

  window.addEventListener("hashchange", scheduleCapture);
  window.addEventListener("popstate", scheduleCapture);
  for (const method of ["pushState", "replaceState"] as const) {
    const original = history[method].bind(history);
    history[method] = (...args: Parameters<History["pushState"]>) => {
      const result = original(...args);
      scheduleCapture();
      return result;
    };
  }

  scheduleCapture();
  setTimeout(scheduleCapture, 1500);
  setTimeout(scheduleCapture, 4000);
})();
