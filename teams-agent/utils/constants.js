/* utils/constants.js
 * Shared constants for the Teams Message Reader & Reply Agent.
 *
 * This file is written as a CLASSIC script (no ES module syntax) so it can be
 * consumed in three different contexts:
 *
 *   1. As a content script (declared in manifest.json -> content_scripts).
 *   2. As an `importScripts()` dependency inside the MV3 service worker.
 *   3. As a regular <script> tag inside popup.html and sidepanel.html.
 *
 * To support all three contexts we attach a single frozen namespace object
 * to `globalThis` (which exists in window, worker, and service-worker
 * scopes) and avoid any `import`/`export` keywords.
 */

(function attachConstants(scope) {
  'use strict';

  if (scope.TEAMS_AGENT_CONSTANTS) {
    return; // already loaded
  }

  const TEAMS_AGENT_CONSTANTS = Object.freeze({
    EXTENSION_NAME: 'Teams Message Reader & Reply Agent',
    VERSION: '1.0.0',

    // ----------------------------------------------------------
    // Storage keys
    // ----------------------------------------------------------
    STORAGE_KEYS: Object.freeze({
      OPENAI_API_KEY: 'openai_api_key',
      OPENAI_MODEL: 'openai_model',
      OPENAI_BASE_URL: 'openai_base_url',
      PROCESSED_CONVERSATIONS: 'processed_conversations',
      SETTINGS: 'agent_settings',
      LAST_CONVERSATION: 'last_captured_conversation'
    }),

    // ----------------------------------------------------------
    // OpenAI defaults
    // ----------------------------------------------------------
    OPENAI: Object.freeze({
      DEFAULT_MODEL: 'gpt-4o-mini',
      DEFAULT_BASE_URL: 'https://api.openai.com/v1',
      CHAT_COMPLETIONS_PATH: '/chat/completions',
      MAX_BODY_CHARS: 24_000,
      TIMEOUT_MS: 60_000
    }),

    // ----------------------------------------------------------
    // Message channel (content <-> background <-> side panel/popup)
    // ----------------------------------------------------------
    MESSAGES: Object.freeze({
      // Content -> background / side panel
      CONVERSATION_CAPTURED: 'CONVERSATION_CAPTURED',
      CONVERSATION_CLEARED: 'CONVERSATION_CLEARED',

      // Side panel / popup -> background
      REQUEST_CAPTURE: 'REQUEST_CAPTURE',
      GET_LAST_CONVERSATION: 'GET_LAST_CONVERSATION',
      OPEN_SIDE_PANEL: 'OPEN_SIDE_PANEL',

      // Background -> content
      CAPTURE_NOW: 'CAPTURE_NOW',
      INSERT_REPLY: 'INSERT_REPLY',
      PING: 'PING',

      // AI actions (side panel -> background)
      AI_SUMMARIZE: 'AI_SUMMARIZE',
      AI_EXTRACT_ACTIONS: 'AI_EXTRACT_ACTIONS',
      AI_DETECT_RISKS: 'AI_DETECT_RISKS',
      AI_GENERATE_REPLY: 'AI_GENERATE_REPLY',

      // Reply insertion (side panel -> background -> content)
      REQUEST_INSERT_REPLY: 'REQUEST_INSERT_REPLY',

      // Storage / export
      LIST_PROCESSED: 'LIST_PROCESSED',
      DELETE_PROCESSED: 'DELETE_PROCESSED',
      CLEAR_PROCESSED: 'CLEAR_PROCESSED',
      EXPORT_JSON: 'EXPORT_JSON',
      EXPORT_CSV: 'EXPORT_CSV'
    }),

    // ----------------------------------------------------------
    // Teams DOM selectors (ordered fallbacks).
    // Microsoft ships UI changes frequently; the parser tries each
    // selector in order and returns on first match. We deliberately
    // keep selectors loose (attribute-based) rather than relying on
    // generated class names.
    // ----------------------------------------------------------
    SELECTORS: Object.freeze({
      // The scrollable container that holds the message list. Used as
      // the root to scope all message extraction so we don't accidentally
      // pick up channel-list or compose-bar nodes.
      CONVERSATION_REGION: [
        'div[data-tid="message-pane-list-viewport"]',
        'div[data-tid="message-pane-list"]',
        'div[role="region"][aria-label*="essages"]',
        'div[role="region"][aria-label*="hat"]',
        'div[role="region"][aria-label*="hannel"]',
        'div[role="main"] div[role="region"]',
        'div[id*="chat-pane-list"]',
        'div[role="main"]'
      ],

      // Header showing chat/channel name. Falls through to other
      // commonly-used heading patterns.
      CONVERSATION_HEADER: [
        'div[data-tid="chat-pane-header"]',
        'div[data-tid="chat-header-title"]',
        'div[id*="chat-pane-header"]',
        'h1[role="heading"]',
        'h2[role="heading"]',
        'div[role="heading"][aria-level="1"]',
        'div[role="heading"][aria-level="2"]'
      ],

      CONVERSATION_TITLE: [
        '[data-tid="chat-header-title"]',
        '[data-tid="conversation-title"]',
        'h2[role="heading"] span',
        'h1[role="heading"] span',
        '[role="heading"][aria-level="1"]',
        '[role="heading"][aria-level="2"]'
      ],

      // Container for a single message (chat row or channel post).
      MESSAGE_ITEM: [
        'div[data-tid="chat-pane-message"]',
        'div[data-tid="chat-pane-item"]',
        'div[itemtype*="MicrosoftTeams"][itemscope]',
        'div[role="listitem"][data-tid*="message"]',
        'div[role="listitem"][id^="message-"]',
        'div[role="listitem"]'
      ],

      // Within a single message item:
      MESSAGE_AUTHOR: [
        '[data-tid="message-author-name"]',
        '[data-tid="authorName"]',
        '[itemprop="author"] [itemprop="name"]',
        'span[data-tid*="author"]',
        'span[aria-label*="from"]'
      ],

      MESSAGE_BODY: [
        '[data-tid="messageBodyContent"]',
        '[data-tid="message-body-content"]',
        '[itemprop="text"]',
        'div[id^="content-"]',
        'div[dir="auto"]'
      ],

      MESSAGE_TIMESTAMP: [
        'time[datetime]',
        '[data-tid="message-timestamp"]',
        '[data-tid="messageTimeStamp"]',
        'span[title*=":"]',
        '[aria-label*=":"][aria-label*="20"]'
      ],

      // Channel post subject (only for channel posts, not 1:1 chats).
      CHANNEL_POST_SUBJECT: [
        '[data-tid="post-subject"]',
        '[data-tid="channel-post-subject"]',
        'div[role="heading"][aria-level="3"]'
      ],

      // Mentions inside a rendered message.
      MENTION_NODE: [
        'at',
        'span[itemtype*="mention"]',
        'span[data-itemtype="mention"]',
        'span.mention',
        '[data-mention-id]'
      ],

      // Links and attachments inside a rendered message.
      LINK_NODE: ['a[href]'],
      ATTACHMENT_ITEM: [
        '[data-tid="message-attachment"]',
        '[data-tid="file-attachment"]',
        'div[itemtype*="Attachment"]',
        'div[role="link"][aria-label*="ttachment"]',
        'div[aria-label*=".pdf"], div[aria-label*=".docx"], div[aria-label*=".xlsx"], div[aria-label*=".pptx"]'
      ],

      // Reply / thread indicators (channel posts only).
      REPLY_INDICATOR: [
        '[data-tid="reply-count"]',
        '[data-tid="replies-list"]',
        '[aria-label*="replies"]'
      ],
      THREAD_ROOT: [
        '[data-tid="thread-pane"]',
        '[data-tid="reply-chain"]',
        'div[role="complementary"][aria-label*="hread"]'
      ],

      // Deleted-message placeholder
      DELETED_MARKER: [
        '[data-tid="deleted-message"]',
        '[aria-label*="deleted"]',
        '[aria-label*="Deleted"]'
      ],
      EDITED_MARKER: [
        '[data-tid="edited-label"]',
        '[aria-label*="dited"]'
      ],

      // The "Type a message" compose box. CKEditor 5 in modern Teams.
      COMPOSE_BOX: [
        'div[data-tid="ckeditor"][contenteditable="true"]',
        'div[role="textbox"][contenteditable="true"][aria-label*="essage"]',
        'div[role="textbox"][contenteditable="true"][aria-label*="ompose"]',
        'div[contenteditable="true"][data-tid*="message"]',
        'div[contenteditable="true"][role="textbox"]'
      ],

      // The placeholder used when the compose box is empty (we remove
      // it before inserting to avoid duplicated text artifacts).
      COMPOSE_PLACEHOLDER: [
        '[data-tid="ckeditor-placeholder"]',
        '.ck-placeholder'
      ]
    }),

    // Hostnames the popup / background treat as "Teams tabs" for tab
    // discovery. Must be exact Teams surfaces — the *.cloud.microsoft
    // wildcard in manifest.matches lets the content script run on
    // sibling M365 apps too, but those should NOT be recognized as
    // Teams by the rest of the extension.
    HOSTS: Object.freeze([
      'teams.microsoft.com',
      'teams.cloud.microsoft'
    ]),

    // The person using this extension. Every draft is written as this
    // author. Tone changes the voice; it does not change who is speaking.
    PERSONA: Object.freeze({
      name: 'MJ',
      role: 'Engineering Manager'
    }),

    // All 7 reply tones required by the spec.
    REPLY_TONES: Object.freeze([
      'Concise',
      'Professional',
      'Friendly',
      'Executive',
      'Technical',
      'Status update',
      'Escalation response'
    ]),

    // Communication frameworks applied on top of tone. "None" keeps the
    // original tone-only drafts. Storage keys use framework::tone when a
    // framework other than None is selected, so drafts do not overwrite.
    REPLY_FRAMEWORKS: Object.freeze([
      'None',
      'NVC',
      'SBI',
      'DESC',
      'BLUF',
      'Radical Candor',
      'HEARD'
    ]),

    REPLY_FRAMEWORK_LABELS: Object.freeze({
      None: 'None (tone only)',
      NVC: 'NVC — Nonviolent Communication',
      SBI: 'SBI — Situation-Behavior-Impact',
      DESC: 'DESC — Describe-Express-Specify-Consequences',
      BLUF: 'BLUF — Bottom Line Up Front',
      'Radical Candor': 'Radical Candor',
      HEARD: 'HEARD — Hear-Empathize-Apologize-Resolve-Diagnose'
    }),

    replyCacheKey(tone, framework) {
      const t = tone || 'Professional';
      const f = framework && framework !== 'None' ? framework : '';
      return f ? `${f}::${t}` : t;
    },

    PRIORITY: Object.freeze(['Low', 'Medium', 'High', 'Critical']),

    RISK_CATEGORIES: Object.freeze([
      'MissedCommitment',
      'DelayedDeliverable',
      'ProductionIssue',
      'CustomerEscalation',
      'BlockingDependency',
      'UnclearOwnership',
      'ConflictingDecision',
      'Other'
    ]),

    CONVERSATION_TYPES: Object.freeze(['chat', 'channel', 'meeting', 'unknown']),

    LIMITS: Object.freeze({
      // Cap stored history so chrome.storage.local stays well under quota.
      MAX_PROCESSED_CONVERSATIONS: 100,
      // Per-message + per-conversation cutoffs (defensive – Teams can
      // hydrate hundreds of items).
      MAX_MESSAGES_PER_CAPTURE: 200,
      MAX_MESSAGE_TEXT_CHARS: 8_000,
      MAX_CONVERSATION_CHARS: 80_000,
      // Debounce window for the MutationObserver. Teams re-renders a lot.
      OBSERVER_DEBOUNCE_MS: 400
    })
  });

  scope.TEAMS_AGENT_CONSTANTS = TEAMS_AGENT_CONSTANTS;
})(typeof globalThis !== 'undefined' ? globalThis : self);
