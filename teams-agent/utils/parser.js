/* utils/parser.js
 * DOM + text utilities shared by the content script.
 *
 * Loaded as a CLASSIC script (no ES module syntax). Attaches a single
 * `TeamsParser` namespace to globalThis.
 *
 * Depends on: utils/constants.js (must be loaded first).
 */

(function attachParser(scope) {
  'use strict';

  if (scope.TeamsParser) return;

  const C = scope.TEAMS_AGENT_CONSTANTS;
  if (!C) {
    // eslint-disable-next-line no-console
    console.warn('[TeamsAgent] constants.js must load before parser.js');
  }

  const EMAIL_REGEX = /([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/;
  const EMAIL_REGEX_GLOBAL = /([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g;
  const URL_REGEX_GLOBAL = /\bhttps?:\/\/[^\s<>"')]+/g;

  // ---------------------------------------------------------------
  // DOM helpers
  // ---------------------------------------------------------------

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
   * matched elements (deduplicated, preserving DOM order).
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
    // Sort by DOM order so the message list stays chronological even
    // when several fallback selectors fire.
    out.sort((a, b) => {
      if (a === b) return 0;
      // Node.compareDocumentPosition returns a bitmask. Bit 4 means
      // "a precedes b"; bit 2 means "a follows b".
      // eslint-disable-next-line no-bitwise
      const rel = a.compareDocumentPosition(b);
      // eslint-disable-next-line no-bitwise
      if (rel & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      // eslint-disable-next-line no-bitwise
      if (rel & Node.DOCUMENT_POSITION_PRECEDING) return 1;
      return 0;
    });
    return out;
  }

  function textOfFirst(root, selectors) {
    const el = querySelectorFirst(root, selectors);
    return el ? normalizeWhitespace(el.innerText || el.textContent || '') : '';
  }

  /** Walk up DOM until predicate returns true (or root is reached). */
  function closestMatching(el, predicate, maxDepth = 25) {
    let cur = el;
    for (let i = 0; cur && i < maxDepth; i++) {
      if (predicate(cur)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  // ---------------------------------------------------------------
  // String / HTML helpers
  // ---------------------------------------------------------------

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
   * Convert basic HTML to plain text. Handles paragraphs, line breaks,
   * list items, mentions and links. Falls back to a regex strip on
   * parser failure.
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

      // Render Teams <at> mentions as @name
      doc.querySelectorAll('at, span[itemtype*="mention"], [data-itemtype="mention"]')
        .forEach((m) => {
          const name = (m.textContent || '').trim();
          if (name && !name.startsWith('@')) {
            m.textContent = '@' + name;
          }
        });

      // Surface hyperlinks as "text (url)" when text differs from href
      doc.querySelectorAll('a[href]').forEach((a) => {
        const href = a.getAttribute('href') || '';
        const text = (a.textContent || '').trim();
        if (href && text && href !== text && !href.startsWith('mailto:')) {
          a.append(doc.createTextNode(` (${href})`));
        }
      });

      return normalizeWhitespace(
        doc.body ? doc.body.innerText || doc.body.textContent || '' : ''
      );
    } catch (_) {
      return normalizeWhitespace(String(html).replace(/<[^>]+>/g, ' '));
    }
  }

  /**
   * Sanitize an HTML string for safe rendering inside extension pages.
   * Removes <script>, inline event handlers and javascript: URLs.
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

  // ---------------------------------------------------------------
  // Teams-specific extraction helpers
  // ---------------------------------------------------------------

  /**
   * Extract mentions (`@Person`) from a rendered message element. We
   * read structured DOM first (Teams renders mentions inside <at> /
   * span[itemtype*=mention]) and fall back to text-pattern scanning.
   */
  function extractMentions(scope) {
    if (!scope) return [];
    const SEL = C && C.SELECTORS;
    const nodes = SEL ? querySelectorAllUnion(scope, SEL.MENTION_NODE) : [];
    const out = [];
    const seen = new Set();

    for (const n of nodes) {
      const text = (n.textContent || '').replace(/^@/, '').trim();
      const id = n.getAttribute && (
        n.getAttribute('itemid') ||
        n.getAttribute('data-mention-id') ||
        n.getAttribute('data-mri') || ''
      );
      const key = (id || text).toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push({
        name: text,
        id: id || '',
        type: n.getAttribute && n.getAttribute('itemtype') || ''
      });
    }

    // Text-pattern fallback for "@Name" tokens missed by the DOM scan.
    if (out.length === 0) {
      const text = scope.textContent || '';
      const matches = text.match(/@([A-Z][\w'.\-]*(?:\s+[A-Z][\w'.\-]*){0,3})/g) || [];
      for (const m of matches) {
        const name = m.replace(/^@/, '').trim();
        const key = name.toLowerCase();
        if (key && !seen.has(key)) {
          seen.add(key);
          out.push({ name, id: '', type: '' });
        }
      }
    }

    return out;
  }

  /**
   * Extract hyperlinks rendered inside a message body. Returns
   * { url, text, host } records.
   */
  function extractLinks(scope) {
    if (!scope) return [];
    const out = [];
    const seen = new Set();

    const anchors = scope.querySelectorAll ? scope.querySelectorAll('a[href]') : [];
    for (const a of anchors) {
      const href = (a.getAttribute('href') || '').trim();
      if (!href || href.startsWith('javascript:') || href === '#') continue;
      if (seen.has(href)) continue;
      seen.add(href);
      let host = '';
      try { host = new URL(href, location.href).host; } catch (_) { /* relative */ }
      out.push({
        url: href,
        text: normalizeWhitespace(a.textContent || '') || href,
        host
      });
    }

    // Find bare URLs in text that aren't already wrapped in anchors.
    const text = scope.textContent || '';
    const urls = text.match(URL_REGEX_GLOBAL) || [];
    for (const u of urls) {
      if (seen.has(u)) continue;
      seen.add(u);
      let host = '';
      try { host = new URL(u).host; } catch (_) { /* ignore */ }
      out.push({ url: u, text: u, host });
    }

    return out;
  }

  /**
   * Extract attachment metadata from a message scope.
   */
  function extractAttachments(scope) {
    if (!scope) return [];
    const SEL = C && C.SELECTORS;
    const nodes = SEL ? querySelectorAllUnion(scope, SEL.ATTACHMENT_ITEM) : [];

    const seen = new Set();
    const out = [];

    for (const n of nodes) {
      const aria = (n.getAttribute && n.getAttribute('aria-label')) || '';
      const title = (n.getAttribute && n.getAttribute('title')) || '';
      const txt = (n.innerText || n.textContent || '').trim();
      const source = aria || title || txt;
      if (!source) continue;

      // Heuristic for a filename.extension token. Falls back to first line.
      const m = source.match(/([^\s,/\\]+?\.[A-Za-z0-9]{1,8})(?:,\s*([\d.,]+\s*(?:KB|MB|GB|B)))?/);
      const name = m ? m[1].trim() : source.split('\n')[0].trim();
      const size = m && m[2] ? m[2].trim() : '';
      const ext = (name.match(/\.([A-Za-z0-9]{1,8})$/) || [, ''])[1].toLowerCase();
      const id = (n.getAttribute && (n.getAttribute('data-attachment-id') || n.getAttribute('id'))) || '';

      const key = id || `${name}|${size}`;
      if (seen.has(key)) continue;
      seen.add(key);

      out.push({
        id: id || '',
        name,
        size,
        extension: ext,
        rawLabel: source.slice(0, 200)
      });
    }

    return out;
  }

  /**
   * Pull a single email address out of an arbitrary string.
   */
  function extractEmailAddress(str) {
    if (!str) return '';
    const m = String(str).match(EMAIL_REGEX);
    return m ? m[1].toLowerCase() : '';
  }

  function extractAllEmailAddresses(str) {
    if (!str) return [];
    const out = new Set();
    const matches = String(str).match(EMAIL_REGEX_GLOBAL);
    if (matches) for (const m of matches) out.add(m.toLowerCase());
    return Array.from(out);
  }

  // ---------------------------------------------------------------
  // Hash helpers (stable ids without crypto API)
  // ---------------------------------------------------------------

  /**
   * Deterministic, fast 32-bit hash (FNV-1a). Not cryptographic. Used to
   * derive stable IDs when Teams does not expose a message id we can
   * read.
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

  scope.TeamsParser = Object.freeze({
    EMAIL_REGEX,
    EMAIL_REGEX_GLOBAL,
    URL_REGEX_GLOBAL,
    querySelectorFirst,
    querySelectorAllUnion,
    textOfFirst,
    closestMatching,
    normalizeWhitespace,
    htmlToPlainText,
    sanitizeHtml,
    extractMentions,
    extractLinks,
    extractAttachments,
    extractEmailAddress,
    extractAllEmailAddresses,
    fastHash,
    truncate
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
