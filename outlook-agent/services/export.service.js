/* services/export.service.js
 *
 * Export processed-email history to JSON or CSV.
 *
 * Classic script. Attaches `globalThis.ExportService`.
 *
 * In a service-worker / extension-page context we do NOT use URL.createObjectURL
 * on a Blob (service workers do not have an active document to anchor downloads
 * reliably across all platforms). Instead we encode the payload as a
 * data: URL and hand it to chrome.downloads. This works in both the side
 * panel and the background worker.
 *
 * Depends on: utils/constants.js, services/storage.service.js (optional)
 */

(function attachExportService(scope) {
  'use strict';

  if (scope.ExportService) return;

  const C = scope.OUTLOOK_AGENT_CONSTANTS;
  if (!C) {
    // eslint-disable-next-line no-console
    console.error('[OutlookAgent/export] constants missing');
    return;
  }

  // ---------------------------------------------------------------
  // Serializers
  // ---------------------------------------------------------------

  function toJson(records) {
    return JSON.stringify({
      exportedAt: new Date().toISOString(),
      extension: C.EXTENSION_NAME,
      version: C.VERSION,
      count: Array.isArray(records) ? records.length : 0,
      records: Array.isArray(records) ? records : []
    }, null, 2);
  }

  function csvEscape(value) {
    if (value === null || value === undefined) return '';
    let s = String(value);
    // Normalize newlines, strip control chars except tab/newline
    s = s.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
    if (/[",\n]/.test(s)) {
      s = '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function joinList(list, mapper) {
    if (!Array.isArray(list)) return '';
    return list.map(mapper).filter(Boolean).join('; ');
  }

  function flattenRecord(rec) {
    const e = rec.email || {};
    const summary = rec.summary || {};
    const actions = Array.isArray(rec.actions) ? rec.actions : [];
    const risks = Array.isArray(rec.risks) ? rec.risks : [];
    const cat = rec.category || {};
    const sent = rec.sentiment || {};
    const replies = rec.replies || {};

    return {
      messageId: e.messageId || rec.emailId || '',
      processedDate: rec.processedDate || '',
      capturedAt: e.capturedAt || '',
      receivedDate: e.receivedDate || '',
      subject: e.subject || '',
      senderName: e.senderName || '',
      senderEmail: e.senderEmail || '',
      recipients: joinList(e.recipients, (r) => r.email || r.name),
      cc: joinList(e.cc, (r) => r.email || r.name),
      attachments: joinList(e.attachments, (a) => a.name),
      executiveSummary: summary.executiveSummary || '',
      keyPoints: joinList(summary.keyPoints, (p) => p),
      importantDates: joinList(summary.importantDates, (d) => d),
      decisions: joinList(summary.decisions, (d) => d),
      actionCount: actions.length,
      actions: joinList(actions, (a) =>
        `${a.task}${a.owner ? ` [${a.owner}]` : ''}${a.dueDate ? ` (due ${a.dueDate})` : ''} <${a.priority || 'Medium'}>`),
      riskCount: risks.length,
      risks: joinList(risks, (r) => `${r.category}:${r.severity} – ${r.description}`),
      category: cat.category || '',
      tags: joinList(cat.tags, (t) => t),
      sentiment: sent.overall || '',
      sentimentScore: typeof sent.score === 'number' ? sent.score.toFixed(2) : '',
      emotions: joinList(sent.emotions, (e2) => e2),
      replyTones: Object.keys(replies).join('; '),
      bodyExcerpt: (e.bodyText || '').slice(0, 500),
      sourceUrl: (e.source && e.source.url) || ''
    };
  }

  function toCsv(records) {
    const rows = (Array.isArray(records) ? records : []).map(flattenRecord);
    const headers = rows.length
      ? Object.keys(rows[0])
      : [
        'messageId', 'processedDate', 'capturedAt', 'receivedDate',
        'subject', 'senderName', 'senderEmail', 'recipients', 'cc',
        'attachments', 'executiveSummary', 'keyPoints', 'importantDates',
        'decisions', 'actionCount', 'actions', 'riskCount', 'risks',
        'category', 'tags', 'sentiment', 'sentimentScore', 'emotions',
        'replyTones', 'bodyExcerpt', 'sourceUrl'
      ];

    const lines = [headers.join(',')];
    for (const row of rows) {
      lines.push(headers.map((h) => csvEscape(row[h])).join(','));
    }
    // Prepend UTF-8 BOM so Excel renders unicode correctly
    return '\uFEFF' + lines.join('\n');
  }

  // ---------------------------------------------------------------
  // Download helpers
  // ---------------------------------------------------------------

  function timestamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-` +
      `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  }

  function toBase64Utf8(str) {
    // btoa cannot handle multibyte chars directly – encode first.
    try {
      const bytes = new TextEncoder().encode(str);
      let bin = '';
      const CHUNK = 0x8000;
      for (let i = 0; i < bytes.length; i += CHUNK) {
        bin += String.fromCharCode.apply(
          null, bytes.subarray(i, i + CHUNK)
        );
      }
      return btoa(bin);
    } catch (_) {
      // Last-ditch fallback (will mangle non-ASCII)
      try { return btoa(unescape(encodeURIComponent(str))); }
      catch (__) { return btoa(str.replace(/[^\x00-\x7F]/g, '?')); }
    }
  }

  /**
   * Trigger a download. Prefers chrome.downloads.download (works from the
   * service worker via a data: URL). Falls back to an anchor click when
   * called from an extension page.
   */
  async function triggerDownload({ filename, mime, content }) {
    const dataUrl = `data:${mime};base64,${toBase64Utf8(content)}`;

    if (chrome.downloads && typeof chrome.downloads.download === 'function') {
      return new Promise((resolve, reject) => {
        try {
          chrome.downloads.download({
            url: dataUrl,
            filename,
            saveAs: false
          }, (id) => {
            const err = chrome.runtime.lastError;
            if (err) return reject(new Error(err.message));
            resolve(id);
          });
        } catch (e) { reject(e); }
      });
    }

    // Page fallback (popup / side panel)
    if (typeof document !== 'undefined' && document.body) {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      return null;
    }

    throw new Error('No download mechanism available in this context.');
  }

  async function exportJson(records, filename) {
    const name = filename || `outlook-agent-${timestamp()}.json`;
    return triggerDownload({
      filename: name,
      mime: 'application/json;charset=utf-8',
      content: toJson(records)
    });
  }

  async function exportCsv(records, filename) {
    const name = filename || `outlook-agent-${timestamp()}.csv`;
    return triggerDownload({
      filename: name,
      mime: 'text/csv;charset=utf-8',
      content: toCsv(records)
    });
  }

  scope.ExportService = Object.freeze({
    toJson,
    toCsv,
    exportJson,
    exportCsv,
    // Exposed for testing
    _internal: { csvEscape, flattenRecord, toBase64Utf8 }
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
