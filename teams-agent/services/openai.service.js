/* services/openai.service.js
 *
 * OpenAI-Chat-Completions wrapper for the four AI features exposed by
 * the side panel:
 *
 *   - summarizeConversation(conversation)
 *   - extractActionItems(conversation)
 *   - detectRisks(conversation)
 *   - generateReply(conversation, tone, userInstruction, framework)
 *
 * Design goals
 *   - Never hard-code an API key. Always fetch from chrome.storage via
 *     StorageService.getOpenAIConfig().
 *   - Validate every response: parse JSON safely; fall back to a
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

  const C = scope.TEAMS_AGENT_CONSTANTS;
  const Storage = scope.StorageService;
  if (!C || !Storage) {
    // eslint-disable-next-line no-console
    console.error('[TeamsAgent/openai] missing deps');
    return;
  }

  const OPENAI = C.OPENAI;

  // ---------------------------------------------------------------
  // Conversation -> compact prompt text
  // ---------------------------------------------------------------

  function describeMessage(m) {
    const ts = m.timestamp || m.timestampDisplay || '';
    const mentions = (m.mentions || []).map((x) => `@${x.name}`).join(' ');
    const links = (m.links || []).map((l) => l.url).slice(0, 5).join(' | ');
    const att = (m.attachments || []).map((a) =>
      a.name + (a.size ? ` (${a.size})` : '')).join(', ');
    const flags = [];
    if (m.isReply) flags.push('reply');
    if (m.isEdited) flags.push('edited');
    if (m.isDeleted) flags.push('deleted');
    if (m.subject) flags.push(`post:"${m.subject}"`);

    const header = [
      `[#${m.messageId || ''}]`,
      ts ? `(${ts})` : '',
      m.senderName || '(unknown)',
      m.senderEmail ? `<${m.senderEmail}>` : '',
      flags.length ? `{${flags.join(', ')}}` : ''
    ].filter(Boolean).join(' ');

    const lines = [`${header}:`, (m.messageText || '').trim()];
    if (mentions) lines.push(`  mentions: ${mentions}`);
    if (links) lines.push(`  links: ${links}`);
    if (att) lines.push(`  attachments: ${att}`);
    return lines.join('\n');
  }

  /**
   * Render the conversation into a compact transcript the model can
   * reason over. Truncates to MAX_BODY_CHARS to bound token usage.
   */
  function compactConversation(conversation) {
    if (!conversation) return '';
    const meta = [
      `Conversation: ${conversation.title || '(untitled)'}`,
      `Type: ${conversation.conversationType || 'unknown'}`,
      `Captured at: ${conversation.capturedAt || ''}`,
      `Messages: ${(conversation.messages || []).length}`,
      ''
    ].join('\n');

    const body = (conversation.messages || []).map(describeMessage).join('\n\n');

    let combined = `${meta}TRANSCRIPT:\n${body}`;
    if (combined.length > OPENAI.MAX_BODY_CHARS) {
      // Keep the tail (most recent) when truncating.
      const cut = combined.length - OPENAI.MAX_BODY_CHARS + 80;
      combined = `${meta}TRANSCRIPT (earlier messages truncated):\n…\n${
        body.slice(cut)
      }`;
    }
    return combined;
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
          Authorization: `Bearer ${cfg.apiKey}`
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
    try { json = await res.json(); }
    catch (_) { throw new Error('OpenAI returned a non-JSON response.'); }

    const choice = json && json.choices && json.choices[0];
    const content = choice && choice.message && choice.message.content;
    if (typeof content !== 'string') {
      throw new Error('OpenAI response missing message content.');
    }
    return content;
  }

  function safeParseJson(text, fallback) {
    if (typeof text !== 'string') return fallback;
    let s = text.trim();
    s = s.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
    const objMatch = s.match(/[{\[][\s\S]*[}\]]/);
    if (objMatch) s = objMatch[0];
    try { return JSON.parse(s); } catch (_) { return fallback; }
  }

  function requireConversation(conv) {
    if (!conv || !Array.isArray(conv.messages) || conv.messages.length === 0) {
      throw new Error('No conversation to analyze. Capture a chat or channel first.');
    }
  }

  function persona() {
    return (C && C.PERSONA) || { name: 'MJ', role: 'Engineering Manager' };
  }

  /**
   * Identity block shared by every AI call. The reader is always the
   * same person, regardless of who sent the last message.
   */
  function personaBrief() {
    const p = persona();
    return [
      `The reader and the only author of any reply is ${p.name}, ${p.role}.`,
      `Do not pick the speaker from who contacted whom, who was @mentioned, or who sent the latest message.`,
      `Other people in the thread are the audience. ${p.name} is the one responding, in the seat of ${p.role}.`
    ].join(' ');
  }

  // ---------------------------------------------------------------
  // Feature 1: Summarize conversation
  // ---------------------------------------------------------------
  async function summarizeConversation(conversation) {
    requireConversation(conversation);
    const prompt = compactConversation(conversation);

    const sys = [
      'You summarize Microsoft Teams conversations for a busy professional.',
      personaBrief(),
      `Frame decisions, open questions, and expectations from ${persona().name}'s seat as ${persona().role}.`,
      'Reply with strict JSON that matches the requested schema exactly.',
      'Be concise. Quote phrases only when essential. No markdown.'
    ].join(' ');

    const user = [
      'Read the conversation below and return JSON with this exact schema:',
      '{',
      '  "shortSummary": "string (2-4 sentences)",',
      '  "keyDecisions": ["string", ...] (decisions made or being requested, may be empty),',
      '  "openQuestions": ["string", ...] (questions still unanswered, may be empty),',
      '  "importantDates": ["string", ...] (each like "YYYY-MM-DD - description", may be empty),',
      '  "stakeholderExpectations": ["string", ...] (what specific people are expected to do, may be empty)',
      '}',
      '',
      'CONVERSATION:',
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
      shortSummary: typeof parsed.shortSummary === 'string' ? parsed.shortSummary : '',
      keyDecisions: Array.isArray(parsed.keyDecisions) ? parsed.keyDecisions.map(String) : [],
      openQuestions: Array.isArray(parsed.openQuestions) ? parsed.openQuestions.map(String) : [],
      importantDates: Array.isArray(parsed.importantDates) ? parsed.importantDates.map(String) : [],
      stakeholderExpectations: Array.isArray(parsed.stakeholderExpectations)
        ? parsed.stakeholderExpectations.map(String) : []
    };
  }

  // ---------------------------------------------------------------
  // Feature 2: Action item extraction
  // ---------------------------------------------------------------
  async function extractActionItems(conversation) {
    requireConversation(conversation);
    const prompt = compactConversation(conversation);

    const p = persona();
    const sys = [
      'You extract concrete, assignable action items from Microsoft Teams conversations.',
      personaBrief(),
      'Reply with strict JSON only.'
    ].join(' ');
    const user = [
      'Extract action items from the conversation below. Each item must include:',
      '  task          - imperative description of what should be done',
      `  owner         - person responsible (use "${p.name}" when ${p.name}, the ${p.role}, owns it; "Unassigned" if unclear)`,
      '  dueDate       - ISO date (YYYY-MM-DD) or relative description (e.g. "Friday EOD") or "" if none',
      '  priority      - one of: Low | Medium | High | Critical',
      '  sourceMessage - the [#messageId] tag of the message this came from',
      '',
      'Return JSON:',
      '{ "actions": [ { "task":"", "owner":"", "dueDate":"", "priority":"", "sourceMessage":"" } ] }',
      'If there are no action items, return { "actions": [] }.',
      '',
      'CONVERSATION:',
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
      priority: a && VALID_PRIORITY.has(a.priority) ? a.priority : 'Medium',
      sourceMessage: a && typeof a.sourceMessage === 'string' ? a.sourceMessage : ''
    })).filter((a) => a.task);
  }

  // ---------------------------------------------------------------
  // Feature 3: Risk & escalation detection
  // ---------------------------------------------------------------
  async function detectRisks(conversation) {
    requireConversation(conversation);
    const prompt = compactConversation(conversation);

    const sys = [
      'You identify risks, escalations, missed commitments, blockers and ownership conflicts in Microsoft Teams conversations.',
      personaBrief(),
      `When the accountable person is the reader, set owner to "${persona().name}".`,
      'Reply with strict JSON only.'
    ].join(' ');
    const user = [
      'Analyze the conversation and return JSON:',
      '{',
      '  "risks": [',
      '    {',
      '      "category": "MissedCommitment" | "DelayedDeliverable" | "ProductionIssue" | "CustomerEscalation" | "BlockingDependency" | "UnclearOwnership" | "ConflictingDecision" | "Other",',
      '      "description": "string (1-2 sentences)",',
      '      "severity": "Low" | "Medium" | "High" | "Critical",',
      '      "owner": "string (person/team most likely accountable, or empty)",',
      '      "evidence": "short quote from the transcript",',
      '      "sourceMessage": "[#messageId] tag of the most relevant message"',
      '    }',
      '  ]',
      '}',
      'If no risks are present, return { "risks": [] }.',
      '',
      'CONVERSATION:',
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
    const ALLOWED_CAT = new Set(C.RISK_CATEGORIES);
    const VALID_SEV = new Set(C.PRIORITY);

    const list = Array.isArray(parsed.risks) ? parsed.risks : [];
    return list.map((r) => ({
      category: r && ALLOWED_CAT.has(r.category) ? r.category : 'Other',
      description: r && typeof r.description === 'string' ? r.description : '',
      severity: r && VALID_SEV.has(r.severity) ? r.severity : 'Medium',
      owner: r && typeof r.owner === 'string' ? r.owner : '',
      evidence: r && typeof r.evidence === 'string' ? r.evidence : '',
      sourceMessage: r && typeof r.sourceMessage === 'string' ? r.sourceMessage : ''
    })).filter((r) => r.description);
  }

  // ---------------------------------------------------------------
  // Feature 4: Reply suggestion
  // ---------------------------------------------------------------
  function normalizeFramework(framework) {
    const allowed = new Set(C.REPLY_FRAMEWORKS || ['None']);
    return allowed.has(framework) ? framework : 'None';
  }

  async function generateReply(
    conversation,
    tone = 'Professional',
    userInstruction = '',
    framework = 'None'
  ) {
    requireConversation(conversation);

    const allowedTones = new Set(C.REPLY_TONES);
    const t = allowedTones.has(tone) ? tone : 'Professional';
    const f = normalizeFramework(framework);

    const styleGuides = {
      Concise:
        'Maximum 1-2 short sentences. No greeting, no signoff. Plain text only.',
      Professional:
        'Polite, clear, business-appropriate. Brief greeting and signoff. 1-3 short paragraphs.',
      Friendly:
        'Warm, conversational, first-name basis. Keep it polite and respectful.',
      Executive:
        'Top-line first, decisive, no hedging. Use short paragraphs and bullets when useful.',
      Technical:
        'Precise, structured, fact-driven. Use technical vocabulary; include numbered steps when useful.',
      'Status update':
        'Frame as a structured status: Progress / Risks / Next steps / Asks. Be specific and dated.',
      'Escalation response':
        'Acknowledge the concern, take ownership, state immediate mitigation, give a clear ETA, name the owner.'
    };

    const frameworkGuides = {
      None: 'No extra structure. Follow the tone guide only.',
      NVC: [
        'Use Nonviolent Communication (Marshall Rosenberg). Write a natural Teams message that silently follows the four NVC steps — never label the steps, never sound like a worksheet or a therapy session.',
        '1. Observation: ground the reply in specific, recent facts from this thread (who said what, which date, which deliverable). No judgments, blame, or mind-reading ("you ignored this", "this is sloppy").',
        '2. Feeling: name a professional inner state in first person when it helps (concerned, aligned, unclear, stretched, confident). Do not disguise accusations as feelings ("I feel you are late").',
        '3. Need: name the underlying work need (clarity, a decision, a timeline, shared ownership, reliability, customer trust).',
        '4. Request: end with one concrete, doable request — who, what, by when. It is a request, not a demand; leave room for an alternative.',
        'If the thread is tense, first reflect the other person\'s likely observation / feeling / need before stating yours.',
        'Also return frameworkNotes with the four NVC steps that were woven into the draft.'
      ].join(' '),
      SBI: [
        'Use Situation-Behavior-Impact. Weave into a natural Teams message; do not label the sections.',
        'Situation: when/where this came up in the thread. Behavior: observable facts, not character. Impact: effect on the work, customer, or team. Close with a forward-looking ask.',
        'Also return frameworkNotes for Situation, Behavior, Impact, Ask.'
      ].join(' '),
      DESC: [
        'Use DESC. Weave into a natural Teams message; do not label the sections.',
        'Describe the situation factually. Express the work impact (not a personal attack). Specify the change you want. Consequences: the positive of agreeing and the operational reality if nothing changes — no threats.',
        'Also return frameworkNotes for Describe, Express, Specify, Consequences.'
      ].join(' '),
      BLUF: [
        'Use Bottom Line Up Front. First sentence is the ask, decision, or status. Then 1-3 sentences of context. Then next steps / owner / date.',
        'No preamble, no "hope you are well". Also return frameworkNotes for Bottom line, Context, Next steps.'
      ].join(' '),
      'Radical Candor': [
        'Use Radical Candor: care personally and challenge directly. Be kind, specific, and clear. No sugarcoating, no personal attacks, no "but" that erases the care.',
        'Name the work, not the person. Offer help. End with a clear next step.',
        'Also return frameworkNotes for Care, Challenge, Next step.'
      ].join(' '),
      HEARD: [
        'Use HEARD for tense or customer-facing threads. Weave into a natural Teams message; do not label the sections.',
        'Hear: restate the concern in their words. Empathize with the impact. Apologize only if we actually dropped something — never a hollow "sorry for any inconvenience". Resolve with an owner, action, and ETA. Diagnose one step so it does not recur.',
        'Also return frameworkNotes for Hear, Empathize, Apologize, Resolve, Diagnose.'
      ].join(' ')
    };

    const author = persona();
    const sys = [
      'You draft replies for Microsoft Teams chats and channels.',
      `Every replyText is a message ${author.name} will send. Write in first person as ${author.name}, ${author.role}.`,
      'The author never changes. Do not write as another participant, as "the team", or as whoever was contacted.',
      `A friendly tone is still ${author.name} chatting. An executive or status tone is still ${author.name} managing. Tone changes voice only.`,
      `Speak as an ${author.role}: own decisions, priorities, blockers, and asks. Do not write as the engineer doing the hands-on task unless the thread shows ${author.name} personally owns that work.`,
      `Address other people by their names. When a signoff fits the tone, sign it ${author.name}.`,
      'Always write in the requested tone. If a communication framework is set, the framework governs structure and the tone governs voice.',
      'Reply with strict JSON only.',
      'Do not auto-send; you are drafting a suggestion the user will review.',
      'Keep the message Teams-friendly: no email-style "Subject:" line, no quoted history.'
    ].join(' ');

    const user = [
      `Author (fixed): ${author.name}, ${author.role}`,
      'Write replyText only as this author. Ignore who contacted whom when choosing the speaker.',
      `Tone: ${t}`,
      `Style guidance: ${styleGuides[t] || styleGuides.Professional}`,
      `Framework: ${f}`,
      `Framework guidance: ${frameworkGuides[f] || frameworkGuides.None}`,
      userInstruction
        ? `User instruction (apply on top of the tone and framework): ${userInstruction}`
        : 'User instruction: (none)',
      '',
      'Return JSON with this exact schema:',
      '{',
      '  "tone": "string (echo the requested tone)",',
      '  "framework": "string (echo the requested framework)",',
      '  "replyText": "string (the full reply ready to paste into Teams)",',
      '  "confidence": "Low" | "Medium" | "High",',
      '  "assumptions": ["string", ...] (what you assumed that the user should confirm; may be empty),',
      '  "frameworkNotes": [ { "step": "string", "text": "string" } ] (how the draft maps to the framework; empty array when Framework is None)',
      '}',
      '',
      'CONVERSATION:',
      compactConversation(conversation)
    ].join('\n');

    const raw = await chat({
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: user }
      ],
      jsonMode: true,
      temperature: 0.55
    });

    const parsed = safeParseJson(raw, {});
    const VALID_CONF = new Set(['Low', 'Medium', 'High']);
    const notes = Array.isArray(parsed.frameworkNotes)
      ? parsed.frameworkNotes
        .map((n) => ({
          step: n && typeof n.step === 'string' ? n.step.trim() : '',
          text: n && typeof n.text === 'string' ? n.text.trim() : ''
        }))
        .filter((n) => n.step && n.text)
      : [];

    return {
      tone: typeof parsed.tone === 'string' && parsed.tone ? parsed.tone : t,
      framework: typeof parsed.framework === 'string' && parsed.framework
        ? normalizeFramework(parsed.framework)
        : f,
      replyText: typeof parsed.replyText === 'string' ? parsed.replyText.trim() : '',
      confidence: VALID_CONF.has(parsed.confidence) ? parsed.confidence : 'Medium',
      assumptions: Array.isArray(parsed.assumptions)
        ? parsed.assumptions.map(String).filter(Boolean) : [],
      frameworkNotes: f === 'None' ? [] : notes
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
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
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
    compactConversation,
    summarizeConversation,
    extractActionItems,
    detectRisks,
    generateReply,
    testConnection
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
