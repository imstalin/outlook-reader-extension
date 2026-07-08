/* utils/parser.js
 * DOM + text utilities shared by the content script.
 *
 * Loaded as a CLASSIC script (no ES module syntax). Attaches a single
 * `OutlookParser` namespace to globalThis.
 *
 * Depends on: utils/constants.js (must be loaded first).
 */

(function attachParser(scope) {
  'use strict';

  if (scope.OutlookParser) return;

  const C = scope.OUTLOOK_AGENT_CONSTANTS;
  if (!C) {
    // eslint-disable-next-line no-console
    console.warn('[OutlookAgent] constants.js must load before parser.js');
  }

  const EMAIL_REGEX = /([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/;
  const EMAIL_REGEX_GLOBAL = /([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g;

  // -----------------------------------------------------------------
  // DOM helpers
  // -----------------------------------------------------------------

  /**
   * Run a list of selectors against `root` and return the first match,
   * or null if none match.
   */
  function querySelectorFirst(root, selectors) {
    if (!root || !Array.isArray(selectors)) return null;
    for (const sel of selectors) {
      try {
        const el = root.querySelector(sel);
        if (el) return el;
      } catch (_) { /* invalid selector – ignore */ }
    }
    return null;
  }

  /**
   * Run a list of selectors against `root` and return the union of all
   * matched elements (deduplicated, preserving order).
   */
  function querySelectorAllUnion(root, selectors) {
    if (!root || !Array.isArray(selectors)) return [];
    const seen = new Set();
    const out = [];
    for (const sel of selectors) {
      let list;
      try { list = root.querySelectorAll(sel); }
      catch (_) { continue; }
      for (const el of list) {
        if (!seen.has(el)) {
          seen.add(el);
          out.push(el);
        }
      }
    }
    return out;
  }

  /**
   * Return the trimmed innerText of the first selector match, or '' if
   * nothing found.
   */
  function textOfFirst(root, selectors) {
    const el = querySelectorFirst(root, selectors);
    return el ? normalizeWhitespace(el.innerText || el.textContent || '') : '';
  }

  // -----------------------------------------------------------------
  // String / HTML helpers
  // -----------------------------------------------------------------

  function normalizeWhitespace(s) {
    if (!s) return '';
    return String(s)
      .replace(/\u00A0/g, ' ')
      .replace(/[\t ]+/g, ' ')
      .replace(/\s*\n\s*/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /**
   * Strip script/style and convert basic HTML to plain text. Handles
   * paragraphs, line breaks, list items and links. Falls back to a safe
   * empty string on any error.
   */
  function htmlToPlainText(html) {
    if (!html) return '';
    try {
      const doc = new DOMParser().parseFromString(String(html), 'text/html');

      doc.querySelectorAll('script, style, noscript').forEach((n) => n.remove());

      doc.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
      doc.querySelectorAll('li').forEach((li) => {
        li.prepend(doc.createTextNode('• '));
        li.append(doc.createTextNode('\n'));
      });
      doc.querySelectorAll('p, div, tr, h1, h2, h3, h4, h5, h6')
        .forEach((blk) => blk.append(doc.createTextNode('\n')));

      // Surface hyperlinks as "text (url)" when text differs from href
      doc.querySelectorAll('a[href]').forEach((a) => {
        const href = a.getAttribute('href') || '';
        const text = (a.textContent || '').trim();
        if (href && text && href !== text && !href.startsWith('mailto:')) {
          a.append(doc.createTextNode(` (${href})`));
        }
      });

      return normalizeWhitespace(doc.body ? doc.body.innerText || doc.body.textContent || '' : '');
    } catch (err) {
      // Final fallback: regex strip
      return normalizeWhitespace(String(html).replace(/<[^>]+>/g, ' '));
    }
  }

  /**
   * Sanitize an HTML string for safe rendering inside extension pages.
   * Removes <script>, inline event handlers and javascript: URLs.
   * Returns sanitized HTML string.
   */
  function sanitizeHtml(html) {
    if (!html) return '';
    try {
      const doc = new DOMParser().parseFromString(String(html), 'text/html');
      doc.querySelectorAll('script, style, link, meta, iframe, object, embed')
        .forEach((n) => n.remove());

      const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT);
      const toClean = [];
      while (walker.nextNode()) toClean.push(walker.currentNode);

      for (const el of toClean) {
        for (const attr of Array.from(el.attributes)) {
          const name = attr.name.toLowerCase();
          const value = (attr.value || '').trim();
          if (name.startsWith('on')) {
            el.removeAttribute(attr.name);
          } else if ((name === 'href' || name === 'src') &&
            /^\s*javascript:/i.test(value)) {
            el.removeAttribute(attr.name);
          }
        }
      }
      return doc.body ? doc.body.innerHTML : '';
    } catch (_) {
      return '';
    }
  }

  // -----------------------------------------------------------------
  // Email-specific extraction helpers
  // -----------------------------------------------------------------

  /**
   * Pull a single email address out of an arbitrary string.
   */
  function extractEmailAddress(str) {
    if (!str) return '';
    const m = String(str).match(EMAIL_REGEX);
    return m ? m[1].toLowerCase() : '';
  }

  /**
   * Pull all email addresses out of a string (dedup, lower-cased).
   */
  function extractAllEmailAddresses(str) {
    if (!str) return [];
    const out = new Set();
    const matches = String(str).match(EMAIL_REGEX_GLOBAL);
    if (matches) for (const m of matches) out.add(m.toLowerCase());
    return Array.from(out);
  }

  /**
   * Given a persona-pill button/div, derive { name, email }.
   * Outlook usually sets aria-label like:
   *   "John Doe <john.doe@example.com>"
   *   "John Doe, john.doe@example.com, Tap to view profile"
   *   "John Doe"
   */
  function parsePersona(el) {
    if (!el) return null;

    const aria = el.getAttribute && el.getAttribute('aria-label');
    const title = el.getAttribute && el.getAttribute('title');
    const text = (el.innerText || el.textContent || '').trim();

    const source = aria || title || text || '';
    const email = extractEmailAddress(source);

    // Name = source minus the email and trailing/leading separators
    let name = source
      .replace(EMAIL_REGEX_GLOBAL, '')
      .replace(/[<>]/g, '')
      .replace(/,\s*Tap to view profile.*$/i, '')
      .replace(/[,;]\s*$/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    // If the "name" is just an email or empty, fall back to inner text
    if (!name || /@/.test(name)) {
      name = (el.innerText || el.textContent || '').replace(EMAIL_REGEX_GLOBAL, '').trim();
    }

    if (!name && !email) return null;

    return {
      name: name || email,
      email: email || ''
    };
  }

  // -----------------------------------------------------------------
  // Hash helpers (stable ids without crypto API)
  // -----------------------------------------------------------------

  /**
   * Deterministic, fast 32-bit hash. Not cryptographic. Used to derive a
   * stable id from subject+sender+date+body when Outlook does not expose
   * a real message id we can read.
   */
  function fastHash(str) {
    let h = 2166136261 >>> 0;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return ('00000000' + h.toString(16)).slice(-8);
  }

  function truncate(str, max) {
    if (!str) return '';
    const s = String(str);
    return s.length > max ? s.slice(0, max) + '\n…[truncated]' : s;
  }

  // -----------------------------------------------------------------
  // Public namespace
  // -----------------------------------------------------------------
  scope.OutlookParser = Object.freeze({
    EMAIL_REGEX,
    EMAIL_REGEX_GLOBAL,
    querySelectorFirst,
    querySelectorAllUnion,
    textOfFirst,
    normalizeWhitespace,
    htmlToPlainText,
    sanitizeHtml,
    extractEmailAddress,
    extractAllEmailAddresses,
    parsePersona,
    fastHash,
    truncate
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
