/* services/export.service.js
 *
 * Export processed-conversation history to JSON or CSV.
 *
 * Classic script. Attaches `globalThis.ExportService`.
 *
 * In a service-worker context we cannot use URL.createObjectURL on a
 * Blob reliably; we encode payloads as data: URLs and hand them to
 * chrome.downloads. This works in both the side panel and the
 * background worker.
 *
 * Depends on: utils/constants.js
 */

(function attachExportService(scope) {
  'use strict';

  if (scope.ExportService) return;

  const C = scope.TEAMS_AGENT_CONSTANTS;
  if (!C) {
    // eslint-disable-next-line no-console
    console.error('[TeamsAgent/export] constants missing');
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

  /**
   * Flatten a processed-conversation record into a single CSV row. We
   * intentionally aggregate the message list rather than emitting a row
   * per message — that's a better fit for "one summary per row" review.
   */
  function flattenRecord(rec) {
    const conv = rec.conversation || {};
    const messages = Array.isArray(conv.messages) ? conv.messages : [];
    const summary = rec.summary || {};
    const actions = Array.isArray(rec.actions) ? rec.actions : [];
    const risks = Array.isArray(rec.risks) ? rec.risks : [];
    const replies = rec.generatedReplies || {};

    // Distinct sender names (chronological).
    const seen = new Set();
    const senders = [];
    for (const m of messages) {
      const n = (m.senderName || '').trim();
      if (n && !seen.has(n)) { seen.add(n); senders.push(n); }
    }

    return {
      conversationId: conv.conversationId || rec.conversationId || '',
      conversationType: conv.conversationType || '',
      title: rec.title || conv.title || '',
      url: conv.url || '',
      capturedAt: conv.capturedAt || '',
      processedAt: rec.processedAt || '',
      messageCount: messages.length,
      participantCount: senders.length,
      participants: senders.join('; '),
      firstMessageAt: messages.length ? (messages[0].timestamp || messages[0].timestampDisplay || '') : '',
      lastMessageAt: messages.length ? (messages[messages.length - 1].timestamp || messages[messages.length - 1].timestampDisplay || '') : '',
      shortSummary: summary.shortSummary || '',
      keyDecisions: joinList(summary.keyDecisions, (d) => d),
      openQuestions: joinList(summary.openQuestions, (d) => d),
      importantDates: joinList(summary.importantDates, (d) => d),
      stakeholderExpectations: joinList(summary.stakeholderExpectations, (d) => d),
      actionCount: actions.length,
      actions: joinList(actions, (a) =>
        `${a.task}${a.owner ? ` [${a.owner}]` : ''}${a.dueDate ? ` (due ${a.dueDate})` : ''} <${a.priority || 'Medium'}>`),
      riskCount: risks.length,
      risks: joinList(risks, (r) =>
        `${r.category}:${r.severity} – ${r.description}${r.owner ? ` (owner: ${r.owner})` : ''}`),
      replyTones: Object.keys(replies).join('; '),
      transcriptExcerpt: messages
        .map((m) => `${m.senderName || '?'}: ${(m.messageText || '').slice(0, 200)}`)
        .join(' || ')
        .slice(0, 2000)
    };
  }

  function toCsv(records) {
    const rows = (Array.isArray(records) ? records : []).map(flattenRecord);
    const headers = rows.length
      ? Object.keys(rows[0])
      : [
        'conversationId', 'conversationType', 'title', 'url',
        'capturedAt', 'processedAt', 'messageCount', 'participantCount',
        'participants', 'firstMessageAt', 'lastMessageAt',
        'shortSummary', 'keyDecisions', 'openQuestions',
        'importantDates', 'stakeholderExpectations',
        'actionCount', 'actions', 'riskCount', 'risks',
        'replyTones', 'transcriptExcerpt'
      ];

    const lines = [headers.join(',')];
    for (const row of rows) {
      lines.push(headers.map((h) => csvEscape(row[h])).join(','));
    }
    // Prepend UTF-8 BOM so Excel renders unicode correctly.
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
    try {
      const bytes = new TextEncoder().encode(str);
      let bin = '';
      const CHUNK = 0x8000;
      for (let i = 0; i < bytes.length; i += CHUNK) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
      }
      return btoa(bin);
    } catch (_) {
      try { return btoa(unescape(encodeURIComponent(str))); }
      catch (__) { return btoa(str.replace(/[^\x00-\x7F]/g, '?')); }
    }
  }

  /**
   * Trigger a download. Prefers chrome.downloads.download (works from
   * the service worker via a data: URL). Falls back to an anchor click
   * when called from an extension page.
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
    const name = filename || `teams-agent-${timestamp()}.json`;
    return triggerDownload({
      filename: name,
      mime: 'application/json;charset=utf-8',
      content: toJson(records)
    });
  }

  async function exportCsv(records, filename) {
    const name = filename || `teams-agent-${timestamp()}.csv`;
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
    _internal: { csvEscape, flattenRecord, toBase64Utf8 }
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
