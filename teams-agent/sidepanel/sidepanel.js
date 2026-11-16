/* sidepanel/sidepanel.js
 *
 * Side-panel UI controller. Loaded as a classic script after
 * utils/constants.js, utils/parser.js and services/storage.service.js.
 *
 * - Receives CONVERSATION_CAPTURED broadcasts from the background and
 *   renders the current chat/channel.
 * - Triggers AI actions by messaging the background (which calls
 *   OpenAIService and persists results via StorageService).
 * - Owns the reply flow: tone + framework selectors, user-instruction box,
 *   generate, copy, insert-into-Teams. Never auto-sends.
 * - Hosts the export + history panel.
 */

(function sidepanelMain() {
  'use strict';

  const C = globalThis.TEAMS_AGENT_CONSTANTS;
  const Storage = globalThis.StorageService;
  const Parser = globalThis.TeamsParser;

  if (!C || !Storage || !Parser) {
    document.body.innerHTML =
      '<p style="padding:14px;color:#d13438;font-family:sans-serif">' +
      'Failed to load extension scripts.</p>';
    return;
  }

  const MSG = C.MESSAGES;
  const $ = (id) => document.getElementById(id);

  const els = {
    convTitle: $('convTitle'),
    statusLine: $('statusLine'),
    captureBtn: $('captureBtn'),
    emptyState: $('emptyState'),
    tabs: document.querySelectorAll('.tab'),
    panels: document.querySelectorAll('.tab-panel'),

    // messages
    convTypeBadge: $('convTypeBadge'),
    detTitle: $('detTitle'),
    detMessageCount: $('detMessageCount'),
    detParticipantCount: $('detParticipantCount'),
    detCapturedAt: $('detCapturedAt'),
    messageList: $('messageList'),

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
    personaLine: $('personaLine'),
    replyTone: $('replyTone'),
    replyFramework: $('replyFramework'),
    replyInstruction: $('replyInstruction'),
    runReply: $('runReply'),
    copyReply: $('copyReply'),
    insertReply: $('insertReply'),
    replyOut: $('replyOut'),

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
  let currentConv = null;
  let currentProcessed = null;
  let currentReply = null;

  // -----------------------------------------------------------------
  // Tabs
  // -----------------------------------------------------------------
  function switchTab(name) {
    els.tabs.forEach((t) => {
      const active = t.dataset.tab === name;
      t.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    const noConv = !currentConv;
    els.panels.forEach((p) => {
      const matches = p.dataset.panel === name;
      const allow = matches && (!noConv || name === 'history');
      p.classList.toggle('hidden', !allow);
    });
    if (noConv && name === 'history') {
      els.emptyState.classList.add('hidden');
    } else if (noConv) {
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
    toastTimer = setTimeout(() => { els.toast.className = 'toast'; }, 2400);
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
  // Helpers
  // -----------------------------------------------------------------
  function escapeText(s) {
    const div = document.createElement('div');
    div.textContent = s == null ? '' : String(s);
    return div.innerHTML;
  }

  function truncate(s, n) {
    s = String(s || '');
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }

  function distinctSenders(messages) {
    const seen = new Set();
    const out = [];
    for (const m of messages || []) {
      const n = (m.senderName || '').trim();
      if (n && !seen.has(n)) { seen.add(n); out.push(n); }
    }
    return out;
  }

  function formatTimeShort(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(undefined, {
      month: 'short', day: 'numeric',
      hour: 'numeric', minute: '2-digit'
    });
  }

  // -----------------------------------------------------------------
  // Render: conversation + message list
  // -----------------------------------------------------------------
  function renderConversation(conv) {
    currentConv = conv || null;

    if (!conv) {
      els.emptyState.classList.remove('hidden');
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
      els.convTitle.textContent = 'Teams Agent';
      setStatus('No conversation captured.');
      return;
    }

    els.emptyState.classList.add('hidden');
    const activeTab = document.querySelector('.tab[aria-selected="true"]');
    if (activeTab) switchTab(activeTab.dataset.tab);

    const title = conv.title || '(untitled)';
    els.convTitle.textContent = title;
    els.detTitle.textContent = title;
    els.convTypeBadge.textContent = conv.conversationType || 'unknown';
    const count = (conv.messages || []).length;
    els.detMessageCount.textContent = `${count} message${count === 1 ? '' : 's'}`;
    const senders = distinctSenders(conv.messages);
    els.detParticipantCount.textContent =
      `${senders.length} participant${senders.length === 1 ? '' : 's'}`;
    els.detCapturedAt.textContent = conv.capturedAt
      ? `captured ${formatTimeShort(conv.capturedAt)}` : '';

    renderMessageList(conv.messages || []);

    setStatus(`Captured: ${truncate(title, 60)}`, 'ok');
    loadProcessedFor(conv.conversationId);
  }

  function renderMessageList(messages) {
    if (!messages.length) {
      els.messageList.innerHTML =
        '<p class="muted">No messages parsed yet. Scroll the conversation in Teams and click Capture again.</p>';
      return;
    }

    // Show most-recent-last (chronological).
    els.messageList.innerHTML = messages.map((m) => {
      const flags = [];
      if (m.isEdited) flags.push('<span class="msg-flag">edited</span>');
      if (m.isDeleted) flags.push('<span class="msg-flag">deleted</span>');
      const time = m.timestamp ? formatTimeShort(m.timestamp) : (m.timestampDisplay || '');
      const subject = m.subject
        ? `<div class="msg-subject">${escapeText(m.subject)}</div>` : '';
      const mentions = (m.mentions || []).slice(0, 5).map((mn) =>
        `<span class="chip">@${escapeText(mn.name)}</span>`).join('');
      const links = (m.links || []).slice(0, 4).map((l) =>
        `<span class="chip link" title="${escapeText(l.url)}">${escapeText(l.host || l.text || l.url)}</span>`).join('');
      const atts = (m.attachments || []).slice(0, 6).map((a) => {
        const ext = a.extension ? `<span class="chip-ext">${escapeText(a.extension)}</span>` : '';
        return `<span class="chip">${ext}${escapeText(a.name)}</span>`;
      }).join('');
      const extras = (mentions || links || atts)
        ? `<div class="msg-extras">${mentions}${links}${atts}</div>` : '';

      const text = m.messageText || '';
      const bodyText = text.length > 600 ? text.slice(0, 600) + '\n…[truncated for display]' : text;

      const cls = ['msg'];
      if (m.isReply) cls.push('is-reply');
      if (m.isDeleted) cls.push('is-deleted');

      return `
        <div class="${cls.join(' ')}">
          <div class="msg-head">
            <span class="msg-author">${escapeText(m.senderName || '(unknown)')}</span>
            <span class="msg-time">${escapeText(time)}</span>
            ${flags.join(' ')}
          </div>
          ${subject}
          <div class="msg-body">${escapeText(bodyText)}</div>
          ${extras}
        </div>
      `;
    }).join('');

    // Auto-scroll to the bottom so the latest is in view.
    els.messageList.scrollTop = els.messageList.scrollHeight;
  }

  // -----------------------------------------------------------------
  // Persisted AI results
  // -----------------------------------------------------------------
  async function loadProcessedFor(conversationId) {
    currentProcessed = null;
    currentReply = null;
    resetAiOutputs();
    if (!conversationId) return;
    try {
      const rec = await Storage.getProcessed(conversationId);
      currentProcessed = rec;
      if (!rec) return;
      if (rec.summary) renderSummary(rec.summary);
      if (rec.actions) renderActions(rec.actions);
      if (rec.risks) renderRisks(rec.risks);
      if (rec.generatedReplies) {
        restoreSavedReply();
      }
    } catch (_) { /* ignore */ }
  }

  function resetAiOutputs() {
    els.summaryOut.innerHTML =
      '<p class="muted">Click <em>Summarize</em> to generate the summary.</p>';
    els.actionsOut.innerHTML = '<p class="muted">No actions extracted yet.</p>';
    els.risksOut.innerHTML = '<p class="muted">No risks analyzed yet.</p>';
    els.replyOut.innerHTML =
      '<p class="muted">Pick a tone and framework, then generate. The draft is always written as you.</p>';
    els.copyReply.disabled = true;
    els.insertReply.disabled = true;
    currentReply = null;
  }

  // -----------------------------------------------------------------
  // AI runners
  // -----------------------------------------------------------------
  function requireConversation() {
    if (!currentConv || !(currentConv.messages || []).length) {
      toast('Capture a conversation first.', 'error');
      return false;
    }
    return true;
  }

  async function runAi(type, btn, renderFn, extra) {
    if (!requireConversation()) return;
    const originalLabel = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Working…';
    setBusy(`Running ${prettyAction(type)}…`);
    const res = await send({
      type,
      conversation: currentConv,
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
    if (type === MSG.AI_GENERATE_REPLY && res.result) {
      currentProcessed = currentProcessed || { generatedReplies: {} };
      currentProcessed.generatedReplies = currentProcessed.generatedReplies || {};
      const key = C.replyCacheKey(res.result.tone, res.result.framework);
      currentProcessed.generatedReplies[key] = res.result;
    }
    renderFn(res.result);
  }

  function prettyAction(t) {
    return {
      [MSG.AI_SUMMARIZE]: 'summarization',
      [MSG.AI_EXTRACT_ACTIONS]: 'action extraction',
      [MSG.AI_DETECT_RISKS]: 'risk detection',
      [MSG.AI_GENERATE_REPLY]: 'reply generation'
    }[t] || 'AI action';
  }

  // ----- Summary -----
  function renderSummary(s) {
    if (!s) return;
    let html = '';
    if (s.shortSummary) {
      html += `<h4>Short summary</h4><p>${escapeText(s.shortSummary)}</p>`;
    }
    if (s.keyDecisions && s.keyDecisions.length) {
      html += '<h4>Key decisions</h4><ul>' +
        s.keyDecisions.map((d) => `<li>${escapeText(d)}</li>`).join('') + '</ul>';
    }
    if (s.openQuestions && s.openQuestions.length) {
      html += '<h4>Open questions</h4><ul>' +
        s.openQuestions.map((q) => `<li>${escapeText(q)}</li>`).join('') + '</ul>';
    }
    if (s.importantDates && s.importantDates.length) {
      html += '<h4>Important dates</h4><ul>' +
        s.importantDates.map((d) => `<li>${escapeText(d)}</li>`).join('') + '</ul>';
    }
    if (s.stakeholderExpectations && s.stakeholderExpectations.length) {
      html += '<h4>Stakeholder expectations</h4><ul>' +
        s.stakeholderExpectations.map((d) => `<li>${escapeText(d)}</li>`).join('') + '</ul>';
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
        ${a.sourceMessage ? `<div class="source-ref">source: ${escapeText(a.sourceMessage)}</div>` : ''}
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
        ${r.owner ? `<div class="source-ref">owner: ${escapeText(r.owner)}</div>` : ''}
        ${r.evidence ? `<span class="evidence">“${escapeText(r.evidence)}”</span>` : ''}
        ${r.sourceMessage ? `<div class="source-ref">source: ${escapeText(r.sourceMessage)}</div>` : ''}
      </div>
    `).join('');
  }

  // ----- Reply -----
  function selectedTone() {
    return (els.replyTone && els.replyTone.value) || 'Professional';
  }

  function selectedFramework() {
    return (els.replyFramework && els.replyFramework.value) || 'NVC';
  }

  function restoreSavedReply() {
    const replies = currentProcessed && currentProcessed.generatedReplies;
    if (!replies) return false;
    const tone = selectedTone();
    const framework = selectedFramework();
    const saved = replies[C.replyCacheKey(tone, framework)];
    if (!saved || !saved.replyText) return false;
    renderReply({
      tone: saved.tone || tone,
      framework: saved.framework || framework,
      replyText: saved.replyText,
      confidence: saved.confidence,
      assumptions: saved.assumptions,
      frameworkNotes: saved.frameworkNotes || []
    });
    return true;
  }

  function renderReply(reply) {
    if (!reply || !reply.replyText) {
      els.replyOut.innerHTML = '<p class="muted">No reply generated.</p>';
      els.copyReply.disabled = true;
      els.insertReply.disabled = true;
      currentReply = null;
      return;
    }
    currentReply = reply;
    const assumptions = (reply.assumptions || []).map((a) =>
      `<li>${escapeText(a)}</li>`).join('');
    const notes = (reply.frameworkNotes || []).filter((n) => n && n.step && n.text);
    const notesHtml = notes.length
      ? `<div class="framework-notes">
          <h4>${escapeText(reply.framework || 'Framework')} map</h4>
          <dl>${notes.map((n) =>
            `<dt>${escapeText(n.step)}</dt><dd>${escapeText(n.text)}</dd>`
          ).join('')}</dl>
        </div>`
      : '';
    const framework = reply.framework && reply.framework !== 'None'
      ? reply.framework
      : '';
    els.replyOut.innerHTML = `
      <div class="reply-meta">
        <span>
          <span class="badge">${escapeText(reply.tone || 'Professional')}</span>
          ${framework ? `<span class="badge">${escapeText(framework)}</span>` : ''}
        </span>
        <span>Confidence: <strong>${escapeText(reply.confidence || 'Medium')}</strong></span>
      </div>
      <div class="reply-body">${escapeText(reply.replyText)}</div>
      ${notesHtml}
      ${assumptions
        ? `<div><h4>Assumptions to confirm</h4><ul class="assumption-list">${assumptions}</ul></div>`
        : ''}
    `;
    els.copyReply.disabled = false;
    els.insertReply.disabled = false;
  }

  // -----------------------------------------------------------------
  // History / export
  // -----------------------------------------------------------------
  async function refreshHistory() {
    els.historyOut.innerHTML = '<p class="muted">Loading…</p>';
    const res = await send({ type: MSG.LIST_PROCESSED });
    if (!res.ok) {
      els.historyOut.innerHTML =
        `<p class="muted">Failed to load: ${escapeText(res.error)}</p>`;
      return;
    }
    const list = res.list || [];
    if (!list.length) {
      els.historyOut.innerHTML =
        '<p class="muted">No conversations processed yet. Run any AI action to populate.</p>';
      return;
    }
    els.historyOut.innerHTML = list.map((rec) => {
      const c = rec.conversation || {};
      const flags = [];
      if (rec.summary) flags.push('Summary');
      if (rec.actions && rec.actions.length) flags.push(`Actions(${rec.actions.length})`);
      if (rec.risks && rec.risks.length) flags.push(`Risks(${rec.risks.length})`);
      if (rec.generatedReplies && Object.keys(rec.generatedReplies).length) {
        flags.push(`Replies(${Object.keys(rec.generatedReplies).length})`);
      }

      return `
        <div class="history-item">
          <div style="min-width:0;flex:1 1 auto;">
            <div class="h-sub">${escapeText(rec.title || c.title || '(untitled)')}</div>
            <div class="meta">
              ${escapeText(c.conversationType || 'unknown')}
              · ${(c.messages || []).length} msgs
              · ${escapeText(new Date(rec.processedAt || Date.now()).toLocaleString())}
            </div>
            <div class="meta">${flags.map((f) =>
              `<span class="badge">${escapeText(f)}</span>`).join(' ')}</div>
          </div>
          <div class="history-actions">
            <button class="btn btn-ghost danger" data-del="${escapeText(rec.conversationId)}" type="button">Delete</button>
          </div>
        </div>
      `;
    }).join('');

    els.historyOut.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-del');
        const r = await send({ type: MSG.DELETE_PROCESSED, conversationId: id });
        if (r.ok) { toast('Deleted', 'ok'); refreshHistory(); }
        else toast(r.error || 'Delete failed', 'error');
      });
    });
  }

  // -----------------------------------------------------------------
  // Event wiring
  // -----------------------------------------------------------------
  els.captureBtn.addEventListener('click', async () => {
    setBusy('Capturing conversation…');
    els.captureBtn.disabled = true;
    const res = await send({ type: MSG.REQUEST_CAPTURE });
    els.captureBtn.disabled = false;
    if (!res.ok) {
      setStatus(res.error || 'Capture failed.', 'error');
      toast(res.error || 'Capture failed.', 'error');
      return;
    }
    if (!res.conversation) {
      setStatus('No conversation detected.', 'warn');
      toast('No conversation detected. Open one in Teams first.', 'error');
      return;
    }
    renderConversation(res.conversation);
  });

  els.runSummary.addEventListener('click', () =>
    runAi(MSG.AI_SUMMARIZE, els.runSummary, renderSummary));
  els.runActions.addEventListener('click', () =>
    runAi(MSG.AI_EXTRACT_ACTIONS, els.runActions, renderActions));
  els.runRisks.addEventListener('click', () =>
    runAi(MSG.AI_DETECT_RISKS, els.runRisks, renderRisks));
  els.runReply.addEventListener('click', () =>
    runAi(MSG.AI_GENERATE_REPLY, els.runReply, renderReply, {
      tone: selectedTone(),
      framework: selectedFramework(),
      userInstruction: (els.replyInstruction.value || '').trim()
    }));

  els.copyReply.addEventListener('click', async () => {
    if (!currentReply || !currentReply.replyText) return;
    try {
      await navigator.clipboard.writeText(currentReply.replyText);
      toast('Reply copied', 'ok');
    } catch (_) {
      toast('Copy failed', 'error');
    }
  });

  els.insertReply.addEventListener('click', async () => {
    if (!currentReply || !currentReply.replyText) return;
    setBusy('Inserting into Teams compose box…');
    els.insertReply.disabled = true;
    const res = await send({
      type: MSG.REQUEST_INSERT_REPLY,
      text: currentReply.replyText
    });
    els.insertReply.disabled = false;
    if (!res.ok) {
      setStatus(res.error || 'Insert failed.', 'error');
      toast(res.error || 'Insert failed.', 'error');
      return;
    }
    setStatus('Inserted into Teams. Click Send in Teams to deliver.', 'ok');
    toast('Inserted. Click Send in Teams.', 'ok');
  });

  function onReplyOptionsChange() {
    if (restoreSavedReply()) return;
    els.replyOut.innerHTML =
      '<p class="muted">No saved reply for this tone and framework — click <em>Generate reply</em>.</p>';
    els.copyReply.disabled = true;
    els.insertReply.disabled = true;
    currentReply = null;
  }

  els.replyTone.addEventListener('change', onReplyOptionsChange);
  if (els.replyFramework) {
    els.replyFramework.addEventListener('change', onReplyOptionsChange);
  }

  els.refreshHistory.addEventListener('click', refreshHistory);
  els.exportJsonBtn.addEventListener('click', async () => {
    setBusy('Exporting JSON…');
    const r = await send({ type: MSG.EXPORT_JSON });
    if (r.ok) {
      setStatus(`Exported ${r.count} records.`, 'ok');
      toast('JSON exported', 'ok');
    } else {
      setStatus(r.error || 'Export failed.', 'error');
      toast('Export failed', 'error');
    }
  });
  els.exportCsvBtn.addEventListener('click', async () => {
    setBusy('Exporting CSV…');
    const r = await send({ type: MSG.EXPORT_CSV });
    if (r.ok) {
      setStatus(`Exported ${r.count} records.`, 'ok');
      toast('CSV exported', 'ok');
    } else {
      setStatus(r.error || 'Export failed.', 'error');
      toast('Export failed', 'error');
    }
  });
  els.clearHistoryBtn.addEventListener('click', async () => {
    if (!confirm('Clear all processed-conversation history? This cannot be undone.')) return;
    const r = await send({ type: MSG.CLEAR_PROCESSED });
    if (r.ok) { toast('History cleared', 'ok'); refreshHistory(); }
    else toast(r.error || 'Failed', 'error');
  });

  // -----------------------------------------------------------------
  // Broadcast listener (content/background -> side panel)
  // -----------------------------------------------------------------
  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || !msg.type) return;
    if (msg.type === MSG.CONVERSATION_CAPTURED) {
      renderConversation(msg.payload || null);
    } else if (msg.type === MSG.CONVERSATION_CLEARED) {
      renderConversation(null);
    }
  });

  // -----------------------------------------------------------------
  // Boot
  // -----------------------------------------------------------------
  (function showPersona() {
    const p = C.PERSONA;
    if (!p || !els.personaLine) return;
    els.personaLine.textContent = `Replying as ${p.name}, ${p.role}. Tone only changes the voice.`;
  })();

  (async function init() {
    setBusy('Loading…');

    const fresh = await send({ type: MSG.REQUEST_CAPTURE });
    if (fresh.ok && fresh.conversation) {
      renderConversation(fresh.conversation);
      return;
    }

    const last = await send({ type: MSG.GET_LAST_CONVERSATION });
    if (last.ok && last.conversation) {
      renderConversation(last.conversation);
      setStatus('Showing last captured conversation (no live read).', 'warn');
      return;
    }

    renderConversation(null);
    setStatus(
      fresh.error && /not a Teams page|No Microsoft Teams tab/i.test(fresh.error)
        ? 'Open Microsoft Teams on the web, then click Capture.'
        : 'Ready.'
    );
  })();
})();
