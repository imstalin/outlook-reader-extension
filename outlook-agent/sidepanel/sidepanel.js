/* sidepanel/sidepanel.js
 *
 * Side-panel UI controller. Loaded as a classic script after
 * utils/constants.js, utils/parser.js and services/storage.service.js.
 *
 * - Receives EMAIL_CAPTURED broadcasts from the background and renders
 *   the currently open email.
 * - Triggers AI actions by messaging the background (which calls
 *   OpenAIService and persists results via StorageService).
 * - Hosts the export + history panel.
 */

(function sidepanelMain() {
  'use strict';

  const C = globalThis.OUTLOOK_AGENT_CONSTANTS;
  const Storage = globalThis.StorageService;
  const Parser = globalThis.OutlookParser;

  if (!C || !Storage || !Parser) {
    document.body.innerHTML =
      '<p style="padding:14px;color:#d13438;font-family:sans-serif">' +
      'Failed to load extension scripts.</p>';
    return;
  }

  const MSG = C.MESSAGES;
  const $ = (id) => document.getElementById(id);

  const els = {
    statusLine: $('statusLine'),
    captureBtn: $('captureBtn'),
    emptyState: $('emptyState'),
    tabs: document.querySelectorAll('.tab'),
    panels: document.querySelectorAll('.tab-panel'),

    // details
    detSubject: $('detSubject'),
    detFrom: $('detFrom'),
    detTo: $('detTo'),
    detCc: $('detCc'),
    detDate: $('detDate'),
    detAttRow: $('detAttRow'),
    detAttachments: $('detAttachments'),
    detBody: $('detBody'),

    // summary
    summaryOut: $('summaryOut'),
    runSummary: $('runSummary'),

    // actions
    actionsOut: $('actionsOut'),
    runActions: $('runActions'),

    // risks
    risksOut: $('risksOut'),
    runRisks: $('runRisks'),

    // reply
    replyTone: $('replyTone'),
    runReply: $('runReply'),
    replyOut: $('replyOut'),
    replyActions: $('replyActions'),
    copyReply: $('copyReply'),

    // meta
    runCategorize: $('runCategorize'),
    categoryOut: $('categoryOut'),
    runSentiment: $('runSentiment'),
    sentimentOut: $('sentimentOut'),

    // history
    refreshHistory: $('refreshHistory'),
    exportJsonBtn: $('exportJsonBtn'),
    exportCsvBtn: $('exportCsvBtn'),
    clearHistoryBtn: $('clearHistoryBtn'),
    historyOut: $('historyOut'),

    toast: $('toast')
  };

  // -----------------------------------------------------------------
  // State
  // -----------------------------------------------------------------
  let currentEmail = null;
  let currentProcessed = null; // record for currentEmail.messageId

  // -----------------------------------------------------------------
  // Tabs
  // -----------------------------------------------------------------
  function switchTab(name) {
    els.tabs.forEach((t) => {
      const active = t.dataset.tab === name;
      t.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    // When no email is captured, keep all panels hidden so the
    // empty-state card stays the only thing on screen — except for
    // History, which is always usable (export / clear history work
    // even with nothing currently captured).
    const noEmail = !currentEmail;
    els.panels.forEach((p) => {
      const matches = p.dataset.panel === name;
      const allow = matches && (!noEmail || name === 'history');
      p.classList.toggle('hidden', !allow);
    });
    if (noEmail && name === 'history') {
      els.emptyState.classList.add('hidden');
    } else if (noEmail) {
      els.emptyState.classList.remove('hidden');
    }
    if (name === 'history') refreshHistory();
  }
  els.tabs.forEach((t) =>
    t.addEventListener('click', () => switchTab(t.dataset.tab)));

  // -----------------------------------------------------------------
  // Status / toast
  // -----------------------------------------------------------------
  function setStatus(text, kind) {
    els.statusLine.textContent = text || '';
    els.statusLine.className = 'status-line' + (kind ? ' ' + kind : '');
  }
  function setBusy(text) {
    setStatus(text || 'Working…', 'busy');
  }

  let toastTimer = null;
  function toast(text, kind) {
    els.toast.textContent = text;
    els.toast.className = 'toast show' + (kind ? ' ' + kind : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.className = 'toast';
    }, 2400);
  }

  // -----------------------------------------------------------------
  // Messaging
  // -----------------------------------------------------------------
  function send(message) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (res) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
          } else {
            resolve(res || { ok: false, error: 'No response from background.' });
          }
        });
      } catch (e) { resolve({ ok: false, error: e.message }); }
    });
  }

  // -----------------------------------------------------------------
  // Render: email details
  // -----------------------------------------------------------------
  function escapeText(s) {
    const div = document.createElement('div');
    div.textContent = s == null ? '' : String(s);
    return div.innerHTML;
  }

  function formatPersonaList(list) {
    if (!Array.isArray(list) || list.length === 0) return '—';
    return list.map((r) => {
      const name = r.name || r.email || '';
      const email = r.email && r.email !== name ? ` <${r.email}>` : '';
      return escapeText(name + email);
    }).join(', ');
  }

  function renderEmail(email) {
    currentEmail = email || null;

    if (!email) {
      els.emptyState.classList.remove('hidden');
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
      const activeTab = document.querySelector('.tab[aria-selected="true"]');
      if (activeTab) {
        const name = activeTab.dataset.tab;
        const panel = document.querySelector(`.tab-panel[data-panel="${name}"]`);
        if (panel) panel.classList.add('hidden');
      }
      setStatus('No email captured.');
      return;
    }

    els.emptyState.classList.add('hidden');
    // Re-show whichever tab is active
    const activeTab = document.querySelector('.tab[aria-selected="true"]');
    if (activeTab) switchTab(activeTab.dataset.tab);

    els.detSubject.textContent = email.subject || '(no subject)';
    const fromName = email.senderName || email.senderEmail || '—';
    const fromEmail = email.senderEmail && email.senderName !== email.senderEmail
      ? ` <${email.senderEmail}>` : '';
    els.detFrom.innerHTML = escapeText(fromName) + escapeText(fromEmail);
    els.detTo.innerHTML = formatPersonaList(email.recipients);
    els.detCc.innerHTML = formatPersonaList(email.cc);
    els.detDate.textContent = email.receivedDate || '—';

    const atts = Array.isArray(email.attachments) ? email.attachments : [];
    if (atts.length) {
      els.detAttRow.classList.remove('hidden');
      els.detAttachments.innerHTML = atts.map((a) => {
        const ext = a.extension ? `<span class="chip-ext">${escapeText(a.extension)}</span>` : '';
        const size = a.size ? ` · ${escapeText(a.size)}` : '';
        return `<span class="chip">${ext}${escapeText(a.name)}${size}</span>`;
      }).join('');
    } else {
      els.detAttRow.classList.add('hidden');
      els.detAttachments.innerHTML = '';
    }

    els.detBody.textContent = email.bodyText
      ? (email.bodyText.length > 4000
        ? email.bodyText.slice(0, 4000) + '\n…[truncated for display]'
        : email.bodyText)
      : '(empty body)';

    setStatus(`Captured: ${truncate(email.subject || '(no subject)', 60)}`, 'ok');

    // Pull persisted AI results for this email (if any) and re-render them
    loadProcessedFor(email.messageId);
  }

  function truncate(s, n) {
    s = String(s || '');
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }

  // -----------------------------------------------------------------
  // Persisted AI results
  // -----------------------------------------------------------------
  async function loadProcessedFor(emailId) {
    currentProcessed = null;
    if (!emailId) return;
    try {
      const rec = await Storage.getProcessed(emailId);
      currentProcessed = rec;
      if (!rec) {
        resetAiOutputs();
        return;
      }
      if (rec.summary) renderSummary(rec.summary);
      if (rec.actions) renderActions(rec.actions);
      if (rec.risks) renderRisks(rec.risks);
      if (rec.category) renderCategory(rec.category);
      if (rec.sentiment) renderSentiment(rec.sentiment);
      if (rec.replies) {
        const tone = els.replyTone.value || 'Professional';
        if (rec.replies[tone]) renderReply({ tone, body: rec.replies[tone] });
      }
    } catch (_) { /* ignore */ }
  }

  function resetAiOutputs() {
    els.summaryOut.innerHTML = '<p class="muted">Click <em>Summarize</em> to generate an executive summary.</p>';
    els.actionsOut.innerHTML = '<p class="muted">No actions extracted yet.</p>';
    els.risksOut.innerHTML = '<p class="muted">No risks analyzed yet.</p>';
    els.replyOut.innerHTML = '<p class="muted">Pick a tone and click <em>Generate</em>.</p>';
    els.replyActions.classList.add('hidden');
    els.categoryOut.innerHTML = '<p class="muted">Click <em>Categorize</em>.</p>';
    els.sentimentOut.innerHTML = '<p class="muted">Click <em>Analyze sentiment</em>.</p>';
  }

  // -----------------------------------------------------------------
  // AI runners
  // -----------------------------------------------------------------
  function requireEmail() {
    if (!currentEmail) {
      toast('Capture an email first.', 'error');
      return false;
    }
    return true;
  }

  async function runAi(type, btn, renderFn, extra) {
    if (!requireEmail()) return;
    const originalLabel = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Working…';
    setBusy(`Running ${prettyAction(type)}…`);
    const res = await send({
      type,
      email: currentEmail,
      ...(extra || {})
    });
    btn.disabled = false;
    btn.textContent = originalLabel;
    if (!res.ok) {
      setStatus(res.error || 'AI request failed.', 'error');
      toast(res.error || 'AI request failed.', 'error');
      return;
    }
    setStatus(`Done: ${prettyAction(type)}`, 'ok');
    renderFn(res.result);
  }

  function prettyAction(t) {
    return {
      [MSG.AI_SUMMARIZE]: 'summarization',
      [MSG.AI_EXTRACT_ACTIONS]: 'action extraction',
      [MSG.AI_DETECT_RISKS]: 'risk detection',
      [MSG.AI_GENERATE_REPLY]: 'reply generation',
      [MSG.AI_CATEGORIZE]: 'categorization',
      [MSG.AI_SENTIMENT]: 'sentiment analysis'
    }[t] || 'AI action';
  }

  // ----- Summary -----
  function renderSummary(s) {
    if (!s) return;
    let html = '';
    if (s.executiveSummary) {
      html += `<h4>Executive summary</h4><p>${escapeText(s.executiveSummary)}</p>`;
    }
    if (s.keyPoints && s.keyPoints.length) {
      html += '<h4>Key points</h4><ul>' +
        s.keyPoints.map((p) => `<li>${escapeText(p)}</li>`).join('') + '</ul>';
    }
    if (s.importantDates && s.importantDates.length) {
      html += '<h4>Important dates</h4><ul>' +
        s.importantDates.map((d) => `<li>${escapeText(d)}</li>`).join('') + '</ul>';
    }
    if (s.decisions && s.decisions.length) {
      html += '<h4>Decisions</h4><ul>' +
        s.decisions.map((d) => `<li>${escapeText(d)}</li>`).join('') + '</ul>';
    }
    els.summaryOut.innerHTML = html || '<p class="muted">No summary returned.</p>';
  }

  // ----- Actions -----
  function renderActions(actions) {
    if (!actions || !actions.length) {
      els.actionsOut.innerHTML = '<p class="muted">No action items detected.</p>';
      return;
    }
    els.actionsOut.innerHTML = actions.map((a) => `
      <div class="action-card">
        <div class="action-task">${escapeText(a.task)}</div>
        <div class="row">
          <span>${a.owner ? 'Owner: ' + escapeText(a.owner) : ''}</span>
          <span>${a.dueDate ? 'Due: ' + escapeText(a.dueDate) : ''}</span>
          <span class="badge prio-${escapeText(a.priority || 'Medium')}">${escapeText(a.priority || 'Medium')}</span>
        </div>
      </div>
    `).join('');
  }

  // ----- Risks -----
  function renderRisks(risks) {
    if (!risks || !risks.length) {
      els.risksOut.innerHTML = '<p class="muted">No risks detected.</p>';
      return;
    }
    els.risksOut.innerHTML = risks.map((r) => `
      <div class="risk-card" data-sev="${escapeText(r.severity || 'Medium')}">
        <div class="row" style="justify-content:space-between;">
          <span class="badge">${escapeText(r.category || 'Other')}</span>
          <span class="badge prio-${escapeText(r.severity || 'Medium')}">${escapeText(r.severity || 'Medium')}</span>
        </div>
        <div class="risk-desc" style="margin-top:6px;">${escapeText(r.description || '')}</div>
        ${r.evidence ? `<span class="evidence">“${escapeText(r.evidence)}”</span>` : ''}
      </div>
    `).join('');
  }

  // ----- Reply -----
  function renderReply(reply) {
    if (!reply || !reply.body) {
      els.replyOut.innerHTML = '<p class="muted">No reply generated.</p>';
      els.replyActions.classList.add('hidden');
      return;
    }
    els.replyOut.innerHTML = `
      <div class="row" style="justify-content:space-between;margin-bottom:8px;">
        <span class="badge">${escapeText(reply.tone || 'Professional')}</span>
      </div>
      <div class="reply-body">${escapeText(reply.body)}</div>
    `;
    els.replyActions.classList.remove('hidden');
    els.replyActions.dataset.body = reply.body;
  }

  // ----- Category -----
  function renderCategory(cat) {
    if (!cat) return;
    const tags = (cat.tags || []).map((t) =>
      `<span class="chip">${escapeText(t)}</span>`).join('');
    els.categoryOut.innerHTML = `
      <div class="row" style="gap:8px;align-items:center;flex-wrap:wrap;">
        <span class="badge">${escapeText(cat.category || 'Other')}</span>
        <div class="chip-row">${tags}</div>
      </div>
      ${cat.rationale ? `<p style="margin-top:10px;">${escapeText(cat.rationale)}</p>` : ''}
    `;
  }

  // ----- Sentiment -----
  function renderSentiment(sent) {
    if (!sent) return;
    const score = typeof sent.score === 'number' ? sent.score : 0;
    const pct = Math.max(0, Math.min(100, (score + 1) * 50));
    const offset = score >= 0 ? 50 : pct;
    const width = Math.abs(score) * 50;
    const emotions = (sent.emotions || []).map((e) =>
      `<span class="chip">${escapeText(e)}</span>`).join('');

    els.sentimentOut.innerHTML = `
      <div class="sentiment-row">
        <span class="sentiment-pill sentiment-${escapeText(sent.overall || 'Neutral')}">
          ${escapeText(sent.overall || 'Neutral')}
        </span>
        <div class="score-bar" title="Score: ${score.toFixed(2)}">
          <div class="fill" style="left:${offset}%;width:${width}%;"></div>
        </div>
        <span style="font-size:12px;color:var(--muted);">${score.toFixed(2)}</span>
      </div>
      ${sent.tone ? `<p style="margin-top:8px;"><strong>Tone:</strong> ${escapeText(sent.tone)}</p>` : ''}
      ${emotions ? `<div class="chip-row" style="margin-top:6px;">${emotions}</div>` : ''}
      ${sent.rationale ? `<p style="margin-top:8px;">${escapeText(sent.rationale)}</p>` : ''}
    `;
  }

  // -----------------------------------------------------------------
  // History / export
  // -----------------------------------------------------------------
  async function refreshHistory() {
    els.historyOut.innerHTML = '<p class="muted">Loading…</p>';
    const res = await send({ type: MSG.LIST_PROCESSED });
    if (!res.ok) {
      els.historyOut.innerHTML = `<p class="muted">Failed to load: ${escapeText(res.error)}</p>`;
      return;
    }
    const list = res.list || [];
    if (!list.length) {
      els.historyOut.innerHTML = '<p class="muted">No emails processed yet. Run any AI action to populate.</p>';
      return;
    }
    els.historyOut.innerHTML = list.map((rec) => {
      const e = rec.email || {};
      const flags = [];
      if (rec.summary) flags.push('Summary');
      if (rec.actions && rec.actions.length) flags.push(`Actions(${rec.actions.length})`);
      if (rec.risks && rec.risks.length) flags.push(`Risks(${rec.risks.length})`);
      if (rec.replies && Object.keys(rec.replies).length) flags.push(`Replies(${Object.keys(rec.replies).length})`);
      if (rec.category) flags.push('Cat');
      if (rec.sentiment) flags.push('Sent');

      return `
        <div class="history-item">
          <div style="min-width:0;flex:1 1 auto;">
            <div class="h-sub">${escapeText(e.subject || '(no subject)')}</div>
            <div class="meta">
              ${escapeText(e.senderName || e.senderEmail || '—')}
              · ${escapeText(e.receivedDate || '')}
              · ${escapeText(new Date(rec.processedDate || Date.now()).toLocaleString())}
            </div>
            <div class="meta">${flags.map((f) => `<span class="badge">${escapeText(f)}</span>`).join(' ')}</div>
          </div>
          <div class="history-actions">
            <button class="btn btn-ghost danger" data-del="${escapeText(rec.emailId)}" type="button">Delete</button>
          </div>
        </div>
      `;
    }).join('');

    els.historyOut.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-del');
        const r = await send({ type: MSG.DELETE_PROCESSED, emailId: id });
        if (r.ok) { toast('Deleted', 'ok'); refreshHistory(); }
        else toast(r.error || 'Delete failed', 'error');
      });
    });
  }

  // -----------------------------------------------------------------
  // Event wiring
  // -----------------------------------------------------------------
  els.captureBtn.addEventListener('click', async () => {
    setBusy('Capturing open email…');
    els.captureBtn.disabled = true;
    const res = await send({ type: MSG.REQUEST_CAPTURE });
    els.captureBtn.disabled = false;
    if (!res.ok) {
      setStatus(res.error || 'Capture failed.', 'error');
      toast(res.error || 'Capture failed.', 'error');
      return;
    }
    if (!res.email) {
      setStatus('No email detected in reading pane.', 'warn');
      toast('No email detected. Open one in Outlook first.', 'error');
      return;
    }
    renderEmail(res.email);
  });

  els.runSummary.addEventListener('click', () =>
    runAi(MSG.AI_SUMMARIZE, els.runSummary, renderSummary));
  els.runActions.addEventListener('click', () =>
    runAi(MSG.AI_EXTRACT_ACTIONS, els.runActions, renderActions));
  els.runRisks.addEventListener('click', () =>
    runAi(MSG.AI_DETECT_RISKS, els.runRisks, renderRisks));
  els.runReply.addEventListener('click', () =>
    runAi(MSG.AI_GENERATE_REPLY, els.runReply, renderReply,
      { tone: els.replyTone.value || 'Professional' }));
  els.runCategorize.addEventListener('click', () =>
    runAi(MSG.AI_CATEGORIZE, els.runCategorize, renderCategory));
  els.runSentiment.addEventListener('click', () =>
    runAi(MSG.AI_SENTIMENT, els.runSentiment, renderSentiment));

  els.copyReply.addEventListener('click', async () => {
    const body = els.replyActions.dataset.body || '';
    if (!body) return;
    try {
      await navigator.clipboard.writeText(body);
      toast('Reply copied', 'ok');
    } catch (_) {
      toast('Copy failed', 'error');
    }
  });

  els.replyTone.addEventListener('change', () => {
    // If we have a saved reply in that tone, render it.
    if (currentProcessed && currentProcessed.replies) {
      const t = els.replyTone.value;
      if (currentProcessed.replies[t]) {
        renderReply({ tone: t, body: currentProcessed.replies[t] });
      } else {
        els.replyOut.innerHTML = '<p class="muted">No saved reply in this tone — click <em>Generate</em>.</p>';
        els.replyActions.classList.add('hidden');
      }
    }
  });

  els.refreshHistory.addEventListener('click', refreshHistory);
  els.exportJsonBtn.addEventListener('click', async () => {
    setBusy('Exporting JSON…');
    const r = await send({ type: MSG.EXPORT_JSON });
    if (r.ok) { setStatus(`Exported ${r.count} records.`, 'ok'); toast('JSON exported', 'ok'); }
    else { setStatus(r.error || 'Export failed.', 'error'); toast('Export failed', 'error'); }
  });
  els.exportCsvBtn.addEventListener('click', async () => {
    setBusy('Exporting CSV…');
    const r = await send({ type: MSG.EXPORT_CSV });
    if (r.ok) { setStatus(`Exported ${r.count} records.`, 'ok'); toast('CSV exported', 'ok'); }
    else { setStatus(r.error || 'Export failed.', 'error'); toast('Export failed', 'error'); }
  });
  els.clearHistoryBtn.addEventListener('click', async () => {
    if (!confirm('Clear all processed-email history? This cannot be undone.')) return;
    const r = await send({ type: MSG.CLEAR_PROCESSED });
    if (r.ok) { toast('History cleared', 'ok'); refreshHistory(); }
    else toast(r.error || 'Failed', 'error');
  });

  // -----------------------------------------------------------------
  // Broadcast listener (content/background -> side panel)
  // -----------------------------------------------------------------
  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || !msg.type) return;
    if (msg.type === MSG.EMAIL_CAPTURED) {
      renderEmail(msg.payload || null);
    } else if (msg.type === MSG.EMAIL_CLEARED) {
      renderEmail(null);
    }
  });

  // -----------------------------------------------------------------
  // Boot
  // -----------------------------------------------------------------
  (async function init() {
    setBusy('Loading…');

    // Prefer fresh capture; fall back to whatever was last seen.
    const fresh = await send({ type: MSG.REQUEST_CAPTURE });
    if (fresh.ok && fresh.email) {
      renderEmail(fresh.email);
      return;
    }

    const last = await send({ type: MSG.GET_LAST_EMAIL });
    if (last.ok && last.email) {
      renderEmail(last.email);
      setStatus(`Showing last captured email (no live read).`, 'warn');
      return;
    }

    renderEmail(null);
    setStatus(
      fresh.error && /not an Outlook page|No Outlook tab/i.test(fresh.error)
        ? 'Open Outlook on the Web, then click Capture.'
        : 'Ready.'
    );
  })();
})();
