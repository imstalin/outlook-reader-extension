/* services/openai.service.js
 *
 * Service-layer wrapper around the OpenAI Chat Completions API for the
 * five AI features exposed by the side panel:
 *
 *   - summarize(email)
 *   - extractActions(email)
 *   - detectRisks(email)
 *   - generateReply(email, tone)
 *   - categorize(email)
 *   - detectSentiment(email)
 *
 * Design goals
 *   - Never hard-code an API key. Always fetch from chrome.storage via
 *     StorageService.getOpenAIConfig().
 *   - Validate every response: parse JSON safely, fall back to a
 *     well-formed shape on failure so the UI never crashes.
 *   - Timeout long requests via AbortController.
 *   - Strict prompts that request JSON-only output where applicable.
 *
 * Classic script. Attaches `globalThis.OpenAIService`.
 *
 * Depends on: utils/constants.js, services/storage.service.js
 */

(function attachOpenAIService(scope) {
  'use strict';

  if (scope.OpenAIService) return;

  const C = scope.OUTLOOK_AGENT_CONSTANTS;
  const Storage = scope.StorageService;
  if (!C || !Storage) {
    // eslint-disable-next-line no-console
    console.error('[OutlookAgent/openai] missing deps');
    return;
  }

  const OPENAI = C.OPENAI;

  // ---------------------------------------------------------------
  // Email -> compact prompt text
  // ---------------------------------------------------------------
  function compactEmail(email) {
    if (!email) return '';
    const recip = (email.recipients || [])
      .map((r) => r.email ? `${r.name || r.email} <${r.email}>` : r.name)
      .filter(Boolean).join(', ');
    const cc = (email.cc || [])
      .map((r) => r.email ? `${r.name || r.email} <${r.email}>` : r.name)
      .filter(Boolean).join(', ');
    const att = (email.attachments || [])
      .map((a) => a.name + (a.size ? ` (${a.size})` : ''))
      .filter(Boolean).join(', ');

    const body = (email.bodyText || '').slice(0, OPENAI.MAX_BODY_CHARS);

    return [
      `Subject: ${email.subject || ''}`,
      `From: ${email.senderName || ''} <${email.senderEmail || ''}>`,
      recip ? `To: ${recip}` : '',
      cc ? `Cc: ${cc}` : '',
      email.receivedDate ? `Date: ${email.receivedDate}` : '',
      att ? `Attachments: ${att}` : '',
      '',
      'Body:',
      body
    ].filter(Boolean).join('\n');
  }

  // ---------------------------------------------------------------
  // Low-level chat call
  // ---------------------------------------------------------------
  async function chat({ messages, jsonMode = false, temperature = 0.3, maxTokens }) {
    const cfg = await Storage.getOpenAIConfig();
    if (!cfg.apiKey) {
      throw new Error(
        'OpenAI API key not configured. Open the extension popup and add your key.'
      );
    }

    const url = (cfg.baseUrl || OPENAI.DEFAULT_BASE_URL).replace(/\/+$/, '') +
      OPENAI.CHAT_COMPLETIONS_PATH;

    const body = {
      model: cfg.model || OPENAI.DEFAULT_MODEL,
      messages,
      temperature
    };
    if (jsonMode) body.response_format = { type: 'json_object' };
    if (maxTokens) body.max_tokens = maxTokens;

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), OPENAI.TIMEOUT_MS);

    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${cfg.apiKey}`
        },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });
    } catch (err) {
      clearTimeout(timer);
      if (err && err.name === 'AbortError') {
        throw new Error('OpenAI request timed out. Try again or pick a faster model.');
      }
      throw new Error(`Network error contacting OpenAI: ${err && err.message}`);
    }
    clearTimeout(timer);

    if (!res.ok) {
      let detail = '';
      try {
        const j = await res.json();
        detail = (j && j.error && j.error.message) || JSON.stringify(j);
      } catch (_) {
        try { detail = await res.text(); } catch (__) { /* ignore */ }
      }
      throw new Error(`OpenAI error ${res.status}: ${detail || res.statusText}`);
    }

    let json;
    try {
      json = await res.json();
    } catch (_) {
      throw new Error('OpenAI returned a non-JSON response.');
    }

    const choice = json && json.choices && json.choices[0];
    const content = choice && choice.message && choice.message.content;
    if (typeof content !== 'string') {
      throw new Error('OpenAI response missing message content.');
    }
    return content;
  }

  /**
   * Parse a JSON string the model may have wrapped in markdown fences.
   * Returns the parsed value or `fallback` on failure.
   */
  function safeParseJson(text, fallback) {
    if (typeof text !== 'string') return fallback;
    let s = text.trim();
    // Strip code fences
    s = s.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
    // Pull the first {...} or [...] block
    const objMatch = s.match(/[{\[][\s\S]*[}\]]/);
    if (objMatch) s = objMatch[0];
    try { return JSON.parse(s); } catch (_) { return fallback; }
  }

  // ---------------------------------------------------------------
  // Feature: Summarize
  // ---------------------------------------------------------------
  async function summarize(email) {
    const prompt = compactEmail(email);
    const sys = [
      'You summarize work emails for a busy professional.',
      'Respond with strict JSON that matches the requested schema.',
      'Be concise. Quote phrases only when essential. No markdown.'
    ].join(' ');

    const user = [
      'Read the email below and return JSON with this exact schema:',
      '{',
      '  "executiveSummary": "string (2-4 sentences)",',
      '  "keyPoints": ["string", ...] (3-7 bullets, short),',
      '  "importantDates": ["string", ...] (each like "YYYY-MM-DD - description", may be empty),',
      '  "decisions": ["string", ...] (decisions already made or being requested, may be empty)',
      '}',
      '',
      'EMAIL:',
      prompt
    ].join('\n');

    const raw = await chat({
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: user }
      ],
      jsonMode: true,
      temperature: 0.2
    });

    const parsed = safeParseJson(raw, {});
    return {
      executiveSummary: typeof parsed.executiveSummary === 'string' ? parsed.executiveSummary : '',
      keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.map(String) : [],
      importantDates: Array.isArray(parsed.importantDates) ? parsed.importantDates.map(String) : [],
      decisions: Array.isArray(parsed.decisions) ? parsed.decisions.map(String) : []
    };
  }

  // ---------------------------------------------------------------
  // Feature: Action items
  // ---------------------------------------------------------------
  async function extractActions(email) {
    const prompt = compactEmail(email);
    const sys = 'You extract concrete, assignable action items from work emails. Reply with strict JSON only.';
    const user = [
      'Extract action items from the email below. Each item must have:',
      '  task     - imperative description',
      '  owner    - person responsible (use "Me" if the email is asking the reader)',
      '  dueDate  - ISO date (YYYY-MM-DD) or relative description (e.g. "Friday EOD") or "" if none',
      '  priority - one of: Low | Medium | High | Critical',
      '',
      'Return JSON: { "actions": [ { "task": "", "owner": "", "dueDate": "", "priority": "" } ] }',
      'If there are no action items, return { "actions": [] }.',
      '',
      'EMAIL:',
      prompt
    ].join('\n');

    const raw = await chat({
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: user }
      ],
      jsonMode: true,
      temperature: 0.2
    });

    const parsed = safeParseJson(raw, { actions: [] });
    const list = Array.isArray(parsed.actions) ? parsed.actions : [];
    const VALID_PRIORITY = new Set(C.PRIORITY);

    return list.map((a) => ({
      task: a && typeof a.task === 'string' ? a.task : '',
      owner: a && typeof a.owner === 'string' ? a.owner : '',
      dueDate: a && typeof a.dueDate === 'string' ? a.dueDate : '',
      priority: a && VALID_PRIORITY.has(a.priority) ? a.priority : 'Medium'
    })).filter((a) => a.task);
  }

  // ---------------------------------------------------------------
  // Feature: Risk detection
  // ---------------------------------------------------------------
  async function detectRisks(email) {
    const prompt = compactEmail(email);
    const sys = 'You identify risks, escalations, deadlines and customer/production issues in work emails. Reply with strict JSON only.';
    const user = [
      'Analyze the email and return JSON:',
      '{',
      '  "risks": [',
      '    {',
      '      "category": "Escalation" | "CustomerComplaint" | "Deadline" | "ProductionIssue" | "SecurityConcern" | "Other",',
      '      "description": "string",',
      '      "severity": "Low" | "Medium" | "High" | "Critical",',
      '      "evidence": "short quote from the email"',
      '    }',
      '  ]',
      '}',
      'If no risks are present, return { "risks": [] }.',
      '',
      'EMAIL:',
      prompt
    ].join('\n');

    const raw = await chat({
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: user }
      ],
      jsonMode: true,
      temperature: 0.2
    });

    const parsed = safeParseJson(raw, { risks: [] });
    const ALLOWED_CAT = new Set([
      'Escalation', 'CustomerComplaint', 'Deadline',
      'ProductionIssue', 'SecurityConcern', 'Other'
    ]);
    const VALID_SEV = new Set(C.PRIORITY);

    const list = Array.isArray(parsed.risks) ? parsed.risks : [];
    return list.map((r) => ({
      category: r && ALLOWED_CAT.has(r.category) ? r.category : 'Other',
      description: r && typeof r.description === 'string' ? r.description : '',
      severity: r && VALID_SEV.has(r.severity) ? r.severity : 'Medium',
      evidence: r && typeof r.evidence === 'string' ? r.evidence : ''
    })).filter((r) => r.description);
  }

  // ---------------------------------------------------------------
  // Feature: Reply generator
  // ---------------------------------------------------------------
  async function generateReply(email, tone = 'Professional') {
    const allowedTones = new Set(C.REPLY_TONES);
    const t = allowedTones.has(tone) ? tone : 'Professional';

    const styleGuides = {
      Professional: 'Polite, clear, business-appropriate. Use neutral courteous greetings and signoffs.',
      Friendly: 'Warm, conversational, first-name basis. Keep it polite and respectful.',
      Executive: 'Concise, decisive, top-line first. Avoid hedging. Use short paragraphs and bullets.',
      Technical: 'Precise, structured, fact-driven. Use technical vocabulary appropriately; include numbered steps when useful.'
    };

    const sys = 'You draft email replies. Always write in the requested tone and return ONLY the reply body (no subject line, no JSON, no preface).';

    const user = [
      `Tone: ${t}`,
      `Guidance: ${styleGuides[t]}`,
      '',
      'Write a complete reply to the email below. Address the sender directly.',
      'Acknowledge key points, answer questions when possible, propose clear next steps,',
      'and end with an appropriate signoff. Do not include "Subject:" or quoted history.',
      '',
      'EMAIL:',
      compactEmail(email)
    ].join('\n');

    const raw = await chat({
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: user }
      ],
      jsonMode: false,
      temperature: 0.6
    });

    return { tone: t, body: typeof raw === 'string' ? raw.trim() : '' };
  }

  // ---------------------------------------------------------------
  // Feature: Categorize
  // ---------------------------------------------------------------
  async function categorize(email) {
    const sys = 'You categorize work emails into a small set of buckets. Reply with strict JSON only.';
    const user = [
      'Categorize the email below. Return JSON:',
      '{',
      '  "category": "Customer" | "Internal" | "Finance" | "HR" | "Sales" | "Marketing" | "Engineering" | "Support" | "Legal" | "Newsletter" | "Notification" | "Personal" | "Other",',
      '  "tags": ["string", ...] (3-6 short tags),',
      '  "rationale": "1-2 sentences"',
      '}',
      '',
      'EMAIL:',
      compactEmail(email)
    ].join('\n');

    const raw = await chat({
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: user }
      ],
      jsonMode: true,
      temperature: 0.2
    });

    const parsed = safeParseJson(raw, {});
    return {
      category: typeof parsed.category === 'string' ? parsed.category : 'Other',
      tags: Array.isArray(parsed.tags) ? parsed.tags.map(String).slice(0, 8) : [],
      rationale: typeof parsed.rationale === 'string' ? parsed.rationale : ''
    };
  }

  // ---------------------------------------------------------------
  // Feature: Sentiment
  // ---------------------------------------------------------------
  async function detectSentiment(email) {
    const sys = 'You analyze the sentiment and tone of an email from the sender\'s perspective. Reply with strict JSON only.';
    const user = [
      'Analyze the email and return JSON:',
      '{',
      '  "overall": "Positive" | "Neutral" | "Negative" | "Mixed",',
      '  "score": number between -1.0 and 1.0,',
      '  "emotions": ["string", ...] (e.g. "frustrated","appreciative","urgent"),',
      '  "tone": "string (1-3 words)",',
      '  "rationale": "1-2 sentences"',
      '}',
      '',
      'EMAIL:',
      compactEmail(email)
    ].join('\n');

    const raw = await chat({
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: user }
      ],
      jsonMode: true,
      temperature: 0.2
    });

    const parsed = safeParseJson(raw, {});
    const ALLOWED = new Set(['Positive', 'Neutral', 'Negative', 'Mixed']);
    let score = Number(parsed.score);
    if (!Number.isFinite(score)) score = 0;
    score = Math.max(-1, Math.min(1, score));

    return {
      overall: ALLOWED.has(parsed.overall) ? parsed.overall : 'Neutral',
      score,
      emotions: Array.isArray(parsed.emotions) ? parsed.emotions.map(String).slice(0, 8) : [],
      tone: typeof parsed.tone === 'string' ? parsed.tone : '',
      rationale: typeof parsed.rationale === 'string' ? parsed.rationale : ''
    };
  }

  // ---------------------------------------------------------------
  // Connectivity test (used by the popup)
  // ---------------------------------------------------------------
  async function testConnection() {
    const cfg = await Storage.getOpenAIConfig();
    if (!cfg.apiKey) throw new Error('No API key configured.');
    const url = (cfg.baseUrl || OPENAI.DEFAULT_BASE_URL).replace(/\/+$/, '') + '/models';

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);

    let res;
    try {
      res = await fetch(url, {
        headers: { 'Authorization': `Bearer ${cfg.apiKey}` },
        signal: ctrl.signal
      });
    } catch (err) {
      clearTimeout(timer);
      throw new Error(`Network error: ${err && err.message}`);
    }
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`OpenAI returned ${res.status} ${res.statusText}`);
    }
    return { ok: true, model: cfg.model };
  }

  scope.OpenAIService = Object.freeze({
    compactEmail,
    summarize,
    extractActions,
    detectRisks,
    generateReply,
    categorize,
    detectSentiment,
    testConnection
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
