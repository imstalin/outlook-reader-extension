/* content/teams-reader.js
 * Content script injected into Microsoft Teams Web.
 *
 * Responsibilities
 *  - Detect the currently opened chat / channel / thread.
 *  - Walk the rendered message list and extract structured data.
 *  - React to SPA navigation, lazy loading and thread opening via
 *    MutationObserver + history hooks.
 *  - Push captured conversations to the background service worker.
 *  - Respond to on-demand capture requests from the side panel / popup.
 *  - Insert (but never auto-send) a reply into the Teams compose box.
 *
 * Runs in the ISOLATED world of the Teams tab. Deliberately avoids
 * extracting passwords, tokens, cookies or any other credentials.
 *
 * Dependencies (loaded first via manifest):
 *   utils/constants.js -> globalThis.TEAMS_AGENT_CONSTANTS
 *   utils/parser.js    -> globalThis.TeamsParser
 */

(function bootstrapTeamsReader() {
  'use strict';

  const C = globalThis.TEAMS_AGENT_CONSTANTS;
  const P = globalThis.TeamsParser;

  if (!C || !P) {
    // eslint-disable-next-line no-console
    console.error('[TeamsAgent] missing dependencies (constants/parser).');
    return;
  }

  // Guard against double-injection if Teams reloads the SPA in-place.
  if (window.__TEAMS_AGENT_INSTALLED__) return;
  window.__TEAMS_AGENT_INSTALLED__ = true;

  const SEL = C.SELECTORS;
  const MSG = C.MESSAGES;
  const LIM = C.LIMITS;

  let lastSignature = '';
  let captureTimer = null;
  let lastCapturedConv = null;

  const log = (...args) => {
    if (window.__TEAMS_AGENT_DEBUG__) {
      // eslint-disable-next-line no-console
      console.log('%c[TeamsAgent]', 'color:#5b5fc7;font-weight:bold;', ...args);
    }
  };

  // ----------------------------------------------------------------
  // Region discovery
  // ----------------------------------------------------------------

  /**
   * Find the scrollable message-pane root. Teams renders multiple
   * regions (channel list, app rail, conversation pane) – we prefer
   * whichever one actually contains message items.
   */
  function findConversationRegion() {
    const direct = P.querySelectorFirst(document, SEL.CONVERSATION_REGION);
    if (direct && P.querySelectorFirst(direct, SEL.MESSAGE_ITEM)) return direct;

    // Find ANY message item in document, then walk up to its nearest
    // [role=region]/[role=main] ancestor.
    const anyMessage = P.querySelectorFirst(document, SEL.MESSAGE_ITEM);
    if (anyMessage) {
      const region = P.closestMatching(anyMessage, (el) => {
        const role = el.getAttribute && el.getAttribute('role');
        return role === 'region' || role === 'main';
      });
      if (region) return region;
    }
    return direct || document.body;
  }

  /**
   * Optional: locate an opened thread/reply pane (channel posts).
   */
  function findThreadPane() {
    return P.querySelectorFirst(document, SEL.THREAD_ROOT);
  }

  // ----------------------------------------------------------------
  // Conversation metadata
  // ----------------------------------------------------------------

  function extractConversationTitle() {
    const headerScope = P.querySelectorFirst(document, SEL.CONVERSATION_HEADER) || document;
    const titleEl = P.querySelectorFirst(headerScope, SEL.CONVERSATION_TITLE);
    if (titleEl) {
      const text = (titleEl.innerText || titleEl.textContent || '').trim();
      if (text) return P.normalizeWhitespace(text);
    }
    const headerText = (headerScope.innerText || headerScope.textContent || '').trim();
    return P.normalizeWhitespace(headerText.split('\n')[0] || document.title || '');
  }

  /**
   * Best-effort classification: chat (1:1 or group) vs channel vs
   * meeting chat. We use the URL hash since Teams routes are stable:
   *   .../_#/conversations/...   - chat / group chat
   *   .../_#/channel/...         - team channel
   *   .../_#/modern-calling/...  - in-meeting
   *   .../_#/scheduling-form/... - calendar
   * Falls back to header text scanning.
   */
  function classifyConversation(url) {
    const u = String(url || location.href);
    if (/\/channel\//i.test(u)) return 'channel';
    if (/\/meeting|modern-calling|calling/i.test(u)) return 'meeting';
    if (/\/conversations|\/chat|\/im\//i.test(u)) return 'chat';

    const header = P.querySelectorFirst(document, SEL.CONVERSATION_HEADER);
    const headerText = header ? (header.innerText || '').toLowerCase() : '';
    if (/channel/.test(headerText)) return 'channel';
    if (/meeting/.test(headerText)) return 'meeting';
    if (/chat|group chat/.test(headerText)) return 'chat';
    return 'unknown';
  }

  function deriveConversationId(url, title) {
    const hashId = (location.hash.match(/conversations\/([\w%\-:.,@]+)/i) ||
                    location.hash.match(/channel\/([\w%\-:.,@]+)/i) || [])[1];
    if (hashId) return decodeURIComponent(hashId);
    return `local-${P.fastHash(`${url}|${title}`)}`;
  }

  // ----------------------------------------------------------------
  // Message extraction
  // ----------------------------------------------------------------

  /**
   * Best-effort: get the rendered timestamp for a message. Prefers
   * <time datetime="..."> (machine-readable) and falls back to the
   * element's title/aria-label.
   */
  function extractTimestamp(scope) {
    const timeEl = P.querySelectorFirst(scope, SEL.MESSAGE_TIMESTAMP);
    if (!timeEl) return { iso: '', display: '' };

    const dt = timeEl.getAttribute && timeEl.getAttribute('datetime');
    const title = timeEl.getAttribute && timeEl.getAttribute('title');
    const aria = timeEl.getAttribute && timeEl.getAttribute('aria-label');
    const text = (timeEl.innerText || timeEl.textContent || '').trim();

    let iso = '';
    if (dt) {
      const d = new Date(dt);
      if (!Number.isNaN(d.getTime())) iso = d.toISOString();
    }
    return {
      iso,
      display: P.normalizeWhitespace(title || aria || text || dt || '')
    };
  }

  function extractAuthor(scope) {
    const el = P.querySelectorFirst(scope, SEL.MESSAGE_AUTHOR);
    if (!el) return { name: '', email: '' };

    const aria = el.getAttribute && el.getAttribute('aria-label');
    const title = el.getAttribute && el.getAttribute('title');
    const text = (el.innerText || el.textContent || '').trim();
    const source = aria || title || text;
    const email = P.extractEmailAddress(source);
    let name = source
      .replace(P.EMAIL_REGEX_GLOBAL, '')
      .replace(/[<>]/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (!name || /^@/.test(name)) name = text;

    return { name: name || text, email: email || '' };
  }

  /**
   * Determine whether a message item is a reply within a thread. Teams
   * channel posts render replies inside the same listitem hierarchy
   * but indent them with a different testid / aria descriptor.
   */
  function isReplyItem(node) {
    if (!node || !node.getAttribute) return false;
    const tid = (node.getAttribute('data-tid') || '').toLowerCase();
    const aria = (node.getAttribute('aria-label') || '').toLowerCase();
    if (tid.includes('reply') || tid.includes('thread-reply')) return true;
    if (aria.includes('reply ') || aria.includes('reply to')) return true;
    // Channel posts often nest replies inside [data-tid="replies-list"]
    return !!P.closestMatching(node, (el) =>
      el !== node && el.getAttribute && (
        (el.getAttribute('data-tid') || '').includes('replies-list') ||
        (el.getAttribute('data-tid') || '').includes('reply-chain')
      ), 10);
  }

  /**
   * Detect "deleted" / "edited" markers Teams renders inline.
   */
  function detectStatusFlags(scope) {
    const deleted = !!P.querySelectorFirst(scope, SEL.DELETED_MARKER);
    const edited = !!P.querySelectorFirst(scope, SEL.EDITED_MARKER);
    return { deleted, edited };
  }

  /**
   * Channel posts have a separate "subject" heading.
   */
  function extractChannelPostSubject(scope) {
    return P.textOfFirst(scope, SEL.CHANNEL_POST_SUBJECT);
  }

  function buildMessage(node, index) {
    if (!node) return null;

    const author = extractAuthor(node);
    const ts = extractTimestamp(node);
    const flags = detectStatusFlags(node);
    const subject = extractChannelPostSubject(node);

    const bodyEl = P.querySelectorFirst(node, SEL.MESSAGE_BODY);
    const targetForText = bodyEl || node;
    const rawHtml = bodyEl ? bodyEl.innerHTML || '' : '';
    const html = P.sanitizeHtml(rawHtml);
    const text = flags.deleted
      ? '[deleted message]'
      : P.htmlToPlainText(rawHtml) ||
        P.normalizeWhitespace(targetForText.innerText || targetForText.textContent || '');

    const mentions = extractMentionsFromNode(node);
    const links = P.extractLinks(node);
    const attachments = P.extractAttachments(node);

    // Skip noisy non-message rows (system events with no author and no
    // text), unless they carry attachments or mentions.
    if (!author.name && !text && !attachments.length && !mentions.length) {
      return null;
    }

    const messageId = node.getAttribute('id') ||
      node.getAttribute('data-mid') ||
      node.getAttribute('itemid') ||
      `msg-${index}-${P.fastHash(`${author.name}|${ts.iso || ts.display}|${text.slice(0, 200)}`)}`;

    return {
      messageId,
      senderName: author.name || '',
      senderEmail: author.email || '',
      timestamp: ts.iso || ts.display || '',
      timestampDisplay: ts.display || '',
      subject: subject || '',
      messageText: P.truncate(text, LIM.MAX_MESSAGE_TEXT_CHARS),
      messageHtml: P.truncate(html, LIM.MAX_MESSAGE_TEXT_CHARS),
      mentions,
      links,
      attachments,
      isReply: isReplyItem(node),
      isDeleted: flags.deleted,
      isEdited: flags.edited,
      parentMessageId: ''
    };
  }

  /**
   * Pull mentions out of the message node, ignoring duplicates surfaced
   * by the author chip.
   */
  function extractMentionsFromNode(node) {
    // Limit to the body subtree where possible so we don't capture the
    // sender chip as a "mention".
    const bodyEl = P.querySelectorFirst(node, SEL.MESSAGE_BODY) || node;
    return P.extractMentions(bodyEl);
  }

  // ----------------------------------------------------------------
  // Conversation capture
  // ----------------------------------------------------------------

  function buildConversationObject() {
    const region = findConversationRegion();
    if (!region) return null;

    const title = extractConversationTitle();
    const conversationType = classifyConversation(location.href);
    const conversationId = deriveConversationId(location.href, title);

    let messageNodes = P.querySelectorAllUnion(region, SEL.MESSAGE_ITEM);

    // If the thread pane is open, append its messages (they're usually
    // outside the main region).
    const threadPane = findThreadPane();
    if (threadPane && threadPane !== region) {
      const threadNodes = P.querySelectorAllUnion(threadPane, SEL.MESSAGE_ITEM);
      messageNodes = messageNodes.concat(threadNodes);
    }

    // Cap to the most recent N messages to bound memory + token cost.
    if (messageNodes.length > LIM.MAX_MESSAGES_PER_CAPTURE) {
      messageNodes = messageNodes.slice(-LIM.MAX_MESSAGES_PER_CAPTURE);
    }

    const messages = [];
    let lastTopLevelId = '';
    for (let i = 0; i < messageNodes.length; i++) {
      const m = buildMessage(messageNodes[i], i);
      if (!m) continue;
      if (m.isReply && lastTopLevelId) {
        m.parentMessageId = lastTopLevelId;
      } else {
        lastTopLevelId = m.messageId;
      }
      messages.push(m);
    }

    if (!messages.length && !title) return null;

    return {
      conversationId,
      conversationType,
      title: title || '(untitled conversation)',
      url: stripQuery(location.href),
      messages,
      messageCount: messages.length,
      capturedAt: new Date().toISOString(),
      source: { host: location.host }
    };
  }

  function stripQuery(url) {
    try {
      const u = new URL(url);
      return `${u.origin}${u.pathname}${u.hash || ''}`;
    } catch (_) {
      return url;
    }
  }

  function conversationSignature(c) {
    if (!c) return '';
    return [
      c.conversationId,
      c.title,
      c.conversationType,
      c.messages.length,
      c.messages.length ? c.messages[c.messages.length - 1].messageId : '',
      c.messages.length ? (c.messages[c.messages.length - 1].messageText || '').length : 0
    ].join('|');
  }

  function scheduleCapture(reason) {
    clearTimeout(captureTimer);
    captureTimer = setTimeout(() => doCapture(reason), LIM.OBSERVER_DEBOUNCE_MS);
  }

  function doCapture(reason) {
    let conv;
    try {
      conv = buildConversationObject();
    } catch (err) {
      log('capture error', err);
      return;
    }

    if (!conv) {
      if (lastCapturedConv) {
        lastCapturedConv = null;
        lastSignature = '';
        sendToBackground({ type: MSG.CONVERSATION_CLEARED });
      }
      return;
    }

    const sig = conversationSignature(conv);
    if (sig === lastSignature) return;
    lastSignature = sig;
    lastCapturedConv = conv;

    log('captured', { reason, title: conv.title, count: conv.messageCount });
    sendToBackground({ type: MSG.CONVERSATION_CAPTURED, payload: conv });
  }

  function sendToBackground(message) {
    try {
      chrome.runtime.sendMessage(message, () => {
        // Swallow "Receiving end does not exist" when the panel is closed.
        void chrome.runtime.lastError;
      });
    } catch (err) {
      log('sendMessage failed', err);
    }
  }

  // ----------------------------------------------------------------
  // Observers
  // ----------------------------------------------------------------

  const mutationObserver = new MutationObserver((mutations) => {
    let relevant = false;
    for (const m of mutations) {
      if (m.type === 'childList' && (m.addedNodes.length || m.removedNodes.length)) {
        relevant = true; break;
      }
      if (m.type === 'characterData') { relevant = true; break; }
      if (m.type === 'attributes' &&
          (m.attributeName === 'aria-expanded' ||
           m.attributeName === 'aria-label' ||
           m.attributeName === 'data-tid')) {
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
        attributeFilter: ['aria-expanded', 'aria-label', 'data-tid', 'aria-selected']
      });
    } catch (err) {
      log('observer error', err);
    }
  }

  function installNavigationHooks() {
    const fire = (reason) => () => scheduleCapture(reason);
    window.addEventListener('hashchange', fire('hashchange'));
    window.addEventListener('popstate', fire('popstate'));

    for (const method of ['pushState', 'replaceState']) {
      const original = history[method];
      // eslint-disable-next-line func-names
      history[method] = function patched(...args) {
        const result = original.apply(this, args);
        scheduleCapture(method);
        return result;
      };
    }
  }

  // ----------------------------------------------------------------
  // Reply insertion (NEVER auto-sends)
  // ----------------------------------------------------------------

  /**
   * Locate the message compose box. Teams uses CKEditor 5 in a
   * contenteditable div. The thread reply box and the channel new-post
   * box live in different DOM subtrees; we always pick the one closest
   * to the active focus / most-recently-visible compose region.
   */
  function findComposeBox() {
    // Prefer the focused one (user just clicked into it).
    const focused = document.activeElement;
    if (focused && focused.matches && focused.matches('[contenteditable="true"]')) {
      return focused;
    }
    // Otherwise pick the union and return the last visible one (Teams
    // mounts the active conversation's compose at the bottom of the DOM).
    const candidates = P.querySelectorAllUnion(document, SEL.COMPOSE_BOX);
    for (let i = candidates.length - 1; i >= 0; i--) {
      const el = candidates[i];
      if (isVisible(el)) return el;
    }
    return candidates[candidates.length - 1] || null;
  }

  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const style = window.getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none';
  }

  /**
   * Insert plaintext into the compose box. Uses multiple strategies so
   * we play nicely with CKEditor's input model:
   *   1) Focus the editor and call execCommand('insertText') – this
   *      generates a synthetic InputEvent CKEditor listens for.
   *   2) Fallback: dispatch a beforeinput/input pair with the text.
   *   3) Fallback: write a text node and dispatch input.
   *
   * Never auto-sends. The user must click Send manually.
   */
  function insertReplyIntoCompose(text) {
    if (!text) return { ok: false, error: 'No reply text provided.' };
    const box = findComposeBox();
    if (!box) return { ok: false, error: 'Could not find Teams compose box. Click in the message box once and try again.' };

    try {
      // Remove the placeholder element if present so we don't duplicate
      // the visual "Type a message" text.
      const placeholder = P.querySelectorFirst(document, SEL.COMPOSE_PLACEHOLDER);
      if (placeholder && placeholder.parentNode === box.parentNode) {
        placeholder.style.display = 'none';
      }

      box.focus();
      // Select all existing content (we deliberately REPLACE — most users
      // expect "insert reply" to overwrite a draft, not append to it).
      const range = document.createRange();
      range.selectNodeContents(box);
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }

      // Strategy 1: execCommand('insertText') – still works in modern
      // Chromium for contenteditable; CKEditor listens for the resulting
      // InputEvent and updates its model.
      let inserted = false;
      try {
        if (document.queryCommandSupported && document.queryCommandSupported('insertText')) {
          inserted = document.execCommand('insertText', false, text);
        }
      } catch (_) { /* fall through */ }

      // Strategy 2: dispatch beforeinput + input with the text.
      if (!inserted) {
        const beforeInput = new InputEvent('beforeinput', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: text
        });
        const accepted = box.dispatchEvent(beforeInput);
        if (accepted) {
          // Manually insert a text node.
          const textNode = document.createTextNode(text);
          // Re-create the selection (may have been collapsed by listeners).
          const newSel = window.getSelection();
          if (newSel && newSel.rangeCount) {
            const r2 = newSel.getRangeAt(0);
            r2.deleteContents();
            r2.insertNode(textNode);
            r2.setStartAfter(textNode);
            r2.setEndAfter(textNode);
            newSel.removeAllRanges();
            newSel.addRange(r2);
          } else {
            box.appendChild(textNode);
          }
          box.dispatchEvent(new InputEvent('input', {
            bubbles: true, cancelable: false, inputType: 'insertText', data: text
          }));
          inserted = true;
        }
      }

      // Strategy 3 (last-ditch): overwrite the box's text content. This
      // works for plain contenteditable surfaces but may not sync into
      // CKEditor's internal model. The user can still review + Send.
      if (!inserted) {
        box.textContent = text;
        box.dispatchEvent(new Event('input', { bubbles: true }));
      }

      // Trigger one more 'input' to coax CKEditor into committing the
      // change to its internal model before the user clicks Send.
      box.dispatchEvent(new Event('input', { bubbles: true }));

      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  // ----------------------------------------------------------------
  // Message handling (background / side panel -> content)
  // ----------------------------------------------------------------
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return false;

    if (msg.type === MSG.CAPTURE_NOW || msg.type === MSG.REQUEST_CAPTURE) {
      lastSignature = '';
      const conv = buildConversationObject();
      if (conv) {
        lastCapturedConv = conv;
        lastSignature = conversationSignature(conv);
      }
      sendResponse({ ok: true, conversation: conv || null });
      return true;
    }

    if (msg.type === MSG.INSERT_REPLY) {
      const res = insertReplyIntoCompose(msg.text || '');
      sendResponse(res);
      return true;
    }

    if (msg.type === MSG.PING) {
      sendResponse({ ok: true, ready: true });
      return true;
    }

    return false;
  });

  // ----------------------------------------------------------------
  // Boot
  // ----------------------------------------------------------------
  installNavigationHooks();
  startObserving();
  scheduleCapture('boot');
  // Teams hydrates in stages — try again a couple of times after boot.
  setTimeout(() => scheduleCapture('boot-retry-1'), 1500);
  setTimeout(() => scheduleCapture('boot-retry-2'), 4500);
  setTimeout(() => scheduleCapture('boot-retry-3'), 9000);

  log('content script ready on', location.host);
})();
