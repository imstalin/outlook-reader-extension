/* content/outlook-reader.js
 * Content script injected into Outlook Web (Office 365 + Outlook Live).
 *
 * Responsibilities
 *  - Detect the currently opened email in the reading pane.
 *  - Extract structured metadata (subject, sender, recipients, body, …).
 *  - React to SPA navigation + email switches via MutationObserver.
 *  - Push captured emails to the background service worker.
 *  - Respond to on-demand capture requests from the side panel / popup.
 *
 * This script runs in the ISOLATED world of the Outlook tab and never
 * touches DOM nodes it cannot read. It deliberately avoids extracting
 * passwords, cookies, OAuth tokens, or any other credentials.
 *
 * Dependencies (loaded first via manifest):
 *   utils/constants.js   -> globalThis.OUTLOOK_AGENT_CONSTANTS
 *   utils/parser.js      -> globalThis.OutlookParser
 */

(function bootstrapOutlookReader() {
  'use strict';

  const C = globalThis.OUTLOOK_AGENT_CONSTANTS;
  const P = globalThis.OutlookParser;

  if (!C || !P) {
    // eslint-disable-next-line no-console
    console.error('[OutlookAgent] missing dependencies (constants/parser).');
    return;
  }

  // Avoid double-injection if Outlook reloads the SPA on the same tab.
  if (window.__OUTLOOK_AGENT_INSTALLED__) return;
  window.__OUTLOOK_AGENT_INSTALLED__ = true;

  const SEL = C.SELECTORS;
  const MSG = C.MESSAGES;
  const LIMITS = C.LIMITS;

  let lastSignature = '';      // signature of the most recent capture
  let captureTimer = null;     // debounce handle
  let lastCapturedEmail = null;

  // ---------------------------------------------------------------
  // Logging (cheap and silenceable from devtools)
  // ---------------------------------------------------------------
  const log = (...args) => {
    if (window.__OUTLOOK_AGENT_DEBUG__) {
      // eslint-disable-next-line no-console
      console.log('%c[OutlookAgent]', 'color:#0078d4;font-weight:bold;', ...args);
    }
  };

  // ---------------------------------------------------------------
  // Reading-pane discovery
  // ---------------------------------------------------------------

  /**
   * Locate the reading-pane root. Outlook sometimes nests multiple
   * "main" regions (for the list pane + reading pane); we prefer the
   * one that contains a Message body element.
   */
  function findReadingPaneRoot() {
    // 1) Direct selector match
    const direct = P.querySelectorFirst(document, SEL.READING_PANE);
    if (direct && direct.querySelector('div[aria-label*="Message body"], div[role="document"]')) {
      return direct;
    }

    // 2) Fall back to whichever element actually contains a Message body
    const body = P.querySelectorFirst(document, SEL.BODY);
    if (body) {
      // Walk up to the nearest region/main ancestor
      let cur = body.parentElement;
      while (cur) {
        const role = cur.getAttribute && cur.getAttribute('role');
        if (role === 'region' || role === 'main' || role === 'article') return cur;
        cur = cur.parentElement;
      }
      return body;
    }

    return direct || document.body;
  }

  /**
   * Within the reading pane, pick the currently open message item.
   * In conversation view there may be many collapsed items; we pick the
   * expanded one. If nothing matches we fall back to the pane itself.
   */
  function findOpenMessageScope(pane) {
    if (!pane) return null;
    const item = P.querySelectorFirst(pane, SEL.OPEN_MESSAGE_ITEM);
    return item || pane;
  }

  // ---------------------------------------------------------------
  // Field extractors
  // ---------------------------------------------------------------

  function extractSubject(pane) {
    // Try inside the pane first, then document-wide as a last resort.
    const inPane = P.textOfFirst(pane, SEL.SUBJECT);
    if (inPane) return inPane;
    return P.textOfFirst(document, SEL.SUBJECT);
  }

  function extractSender(scope) {
    if (!scope) return { name: '', email: '' };

    const nameEl = P.querySelectorFirst(scope, SEL.SENDER_NAME);
    const emailEl = P.querySelectorFirst(scope, SEL.SENDER_EMAIL_HINT);

    let name = '';
    let email = '';

    if (nameEl) {
      const aria = nameEl.getAttribute && nameEl.getAttribute('aria-label');
      const txt = (nameEl.innerText || nameEl.textContent || '').trim();
      const source = aria || txt;
      email = P.extractEmailAddress(source);
      name = source.replace(P.EMAIL_REGEX_GLOBAL, '')
        .replace(/[<>]/g, '').replace(/\s{2,}/g, ' ').trim() || txt;
    }

    if (!email && emailEl) {
      const aria = emailEl.getAttribute && emailEl.getAttribute('aria-label');
      const title = emailEl.getAttribute && emailEl.getAttribute('title');
      const href = emailEl.getAttribute && emailEl.getAttribute('href');
      const txt = (emailEl.innerText || emailEl.textContent || '').trim();
      email = P.extractEmailAddress(aria || title || href || txt);
      if (!name) name = txt;
    }

    // Last-ditch: scan the entire scope's header region for "Name <a@b>".
    if (!email) {
      const headerText = (scope.textContent || '').slice(0, 2000);
      email = P.extractEmailAddress(headerText);
    }

    return { name: name || '', email: email || '' };
  }

  function extractRecipients(scope, containerSelectors) {
    if (!scope) return [];
    const container = P.querySelectorFirst(scope, containerSelectors);
    if (!container) return [];

    const personaEls = P.querySelectorAllUnion(container, SEL.RECIPIENT_PERSONA);
    const out = [];
    const seen = new Set();

    for (const el of personaEls) {
      const persona = P.parsePersona(el);
      if (!persona) continue;
      const key = (persona.email || persona.name || '').toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(persona);
    }

    // If we still found nothing, scrape email addresses from the
    // container's text content as a fallback.
    if (out.length === 0) {
      const emails = P.extractAllEmailAddresses(container.textContent || '');
      for (const e of emails) {
        if (!seen.has(e)) {
          seen.add(e);
          out.push({ name: e, email: e });
        }
      }
    }

    return out;
  }

  function extractDate(scope) {
    const dateEl = P.querySelectorFirst(scope, SEL.DATE) ||
      P.querySelectorFirst(document, SEL.DATE);
    if (!dateEl) return '';
    const title = dateEl.getAttribute && dateEl.getAttribute('title');
    const aria = dateEl.getAttribute && dateEl.getAttribute('aria-label');
    const txt = (dateEl.innerText || dateEl.textContent || '').trim();
    // Outlook usually puts the absolute timestamp in the title attribute
    // and a relative ("Yesterday 2:14 PM") string in the text node.
    return P.normalizeWhitespace(title || aria || txt);
  }

  function extractBody(scope) {
    const bodyEl = P.querySelectorFirst(scope, SEL.BODY) ||
      P.querySelectorFirst(document, SEL.BODY);
    if (!bodyEl) return { html: '', text: '' };

    const rawHtml = bodyEl.innerHTML || '';
    const html = P.sanitizeHtml(rawHtml);
    const text = P.htmlToPlainText(rawHtml) ||
      P.normalizeWhitespace(bodyEl.innerText || bodyEl.textContent || '');

    return {
      html: P.truncate(html, LIMITS.MAX_BODY_CAPTURE_CHARS),
      text: P.truncate(text, LIMITS.MAX_BODY_CAPTURE_CHARS)
    };
  }

  function extractAttachments(scope) {
    if (!scope) return [];

    const nodes = P.querySelectorAllUnion(scope, SEL.ATTACHMENT_ITEM);
    const seen = new Set();
    const out = [];

    for (const n of nodes) {
      const aria = (n.getAttribute && n.getAttribute('aria-label')) || '';
      const title = (n.getAttribute && n.getAttribute('title')) || '';
      const txt = (n.innerText || n.textContent || '').trim();

      // Ignore "Add attachment" buttons and the like.
      const source = aria || title || txt;
      if (!source || /^add attachment|^attach a file/i.test(source)) continue;

      // Attempt to parse "<filename>.<ext>, <size>"
      const m = source.match(/([^,]+?\.[A-Za-z0-9]{1,8})(?:,\s*([\d.,]+\s*(?:KB|MB|GB|B)))?/);
      const name = m ? m[1].trim() : source.split(',')[0].trim();
      const size = m && m[2] ? m[2].trim() : '';
      const ext = (name.match(/\.([A-Za-z0-9]{1,8})$/) || [, ''])[1].toLowerCase();

      const id = n.getAttribute && (n.getAttribute('data-attachment-id') || '');
      const key = id || `${name}|${size}`;
      if (seen.has(key)) continue;
      seen.add(key);

      out.push({
        id: id || '',
        name,
        size,
        extension: ext,
        rawLabel: source
      });
    }

    return out;
  }

  // ---------------------------------------------------------------
  // Capture orchestration
  // ---------------------------------------------------------------

  function buildEmailObject() {
    const pane = findReadingPaneRoot();
    const scope = findOpenMessageScope(pane);

    if (!pane || !scope) return null;

    const subject = extractSubject(scope) || extractSubject(pane);
    const sender = extractSender(scope);
    const recipients = extractRecipients(scope, SEL.RECIPIENTS_CONTAINER);
    const cc = extractRecipients(scope, SEL.CC_CONTAINER);
    const date = extractDate(scope);
    const body = extractBody(scope);
    const attachments = extractAttachments(scope);

    if (!subject && !body.text) return null;

    const messageId = deriveMessageId({
      subject, sender, date, recipients, body: body.text
    });

    return {
      messageId,
      subject: subject || '(no subject)',
      senderName: sender.name,
      senderEmail: sender.email,
      recipients,
      cc,
      receivedDate: date,
      bodyText: body.text,
      bodyHtml: body.html,
      attachments,
      capturedAt: new Date().toISOString(),
      source: {
        host: location.host,
        url: stripQuery(location.href)
      }
    };
  }

  function deriveMessageId({ subject, sender, date, recipients, body }) {
    // Look for a real Microsoft message id in the URL hash first.
    const hashId = (location.hash.match(/ItemID\.([\w%\-._~]+)/i) || [])[1];
    if (hashId) return decodeURIComponent(hashId);

    const recipKey = (recipients || []).map((r) => r.email || r.name).join(',');
    const sig = [
      subject || '',
      sender ? `${sender.name}|${sender.email}` : '',
      date || '',
      recipKey,
      (body || '').slice(0, 500)
    ].join('\n');

    return `local-${P.fastHash(sig)}`;
  }

  function stripQuery(url) {
    try {
      const u = new URL(url);
      return `${u.origin}${u.pathname}`;
    } catch (_) {
      return url;
    }
  }

  function emailSignature(email) {
    if (!email) return '';
    return [
      email.messageId,
      email.subject,
      email.senderEmail,
      email.receivedDate,
      (email.bodyText || '').length
    ].join('|');
  }

  /**
   * Debounced capture: collapses bursts of MutationObserver callbacks
   * (Outlook re-renders a lot) and only emits when the captured email
   * actually changed.
   */
  function scheduleCapture(reason) {
    clearTimeout(captureTimer);
    captureTimer = setTimeout(() => doCapture(reason), 350);
  }

  function doCapture(reason) {
    let email;
    try {
      email = buildEmailObject();
    } catch (err) {
      log('capture error', err);
      return;
    }

    if (!email) {
      // If we previously had something and now we don't, notify a clear.
      if (lastCapturedEmail) {
        lastCapturedEmail = null;
        lastSignature = '';
        sendToBackground({ type: MSG.EMAIL_CLEARED });
      }
      return;
    }

    const sig = emailSignature(email);
    if (sig === lastSignature) return;
    lastSignature = sig;
    lastCapturedEmail = email;

    log('captured email', { reason, subject: email.subject });
    sendToBackground({ type: MSG.EMAIL_CAPTURED, payload: email });
  }

  function sendToBackground(message) {
    try {
      chrome.runtime.sendMessage(message, () => {
        // Swallow "Receiving end does not exist" errors that occur when
        // the side panel isn't open – we still want the background to
        // cache the latest capture.
        void chrome.runtime.lastError;
      });
    } catch (err) {
      log('sendMessage failed', err);
    }
  }

  // ---------------------------------------------------------------
  // Observers
  // ---------------------------------------------------------------

  const mutationObserver = new MutationObserver((mutations) => {
    // Cheap heuristic: only consider mutations that touch the reading
    // pane area. We keep the check loose because Outlook frequently
    // mounts/unmounts ancestor wrappers.
    let relevant = false;
    for (const m of mutations) {
      if (m.type === 'childList' && (m.addedNodes.length || m.removedNodes.length)) {
        relevant = true;
        break;
      }
      if (m.type === 'characterData') { relevant = true; break; }
      if (m.type === 'attributes' &&
        (m.attributeName === 'aria-expanded' || m.attributeName === 'aria-label')) {
        relevant = true; break;
      }
    }
    if (relevant) scheduleCapture('mutation');
  });

  function startObserving() {
    try {
      mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['aria-expanded', 'aria-label', 'aria-selected']
      });
    } catch (err) {
      log('observer error', err);
    }
  }

  // Detect SPA navigation (history.pushState / hashchange) so we
  // re-capture when the user switches conversations.
  function installNavigationHooks() {
    const fire = (reason) => () => scheduleCapture(reason);
    window.addEventListener('hashchange', fire('hashchange'));
    window.addEventListener('popstate', fire('popstate'));

    for (const method of ['pushState', 'replaceState']) {
      const original = history[method];
      history[method] = function patched(...args) {
        const result = original.apply(this, args);
        scheduleCapture(method);
        return result;
      };
    }
  }

  // ---------------------------------------------------------------
  // Message handling (background / side panel -> content)
  // ---------------------------------------------------------------
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return false;

    if (msg.type === MSG.CAPTURE_NOW || msg.type === MSG.REQUEST_CAPTURE) {
      // Force a fresh extraction even if the signature hasn't changed.
      lastSignature = '';
      const email = buildEmailObject();
      if (email) {
        lastCapturedEmail = email;
        lastSignature = emailSignature(email);
      }
      sendResponse({ ok: true, email: email || null });
      return true; // async response not needed but keeps channel open
    }

    return false;
  });

  // ---------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------
  installNavigationHooks();
  startObserving();
  scheduleCapture('boot');
  // Retry a couple of times in case Outlook hasn't finished hydrating.
  setTimeout(() => scheduleCapture('boot-retry-1'), 1500);
  setTimeout(() => scheduleCapture('boot-retry-2'), 4000);

  log('content script ready on', location.host);
})();
