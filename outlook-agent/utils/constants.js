/* utils/constants.js
 * Shared constants for the Outlook Email Reader Agent.
 *
 * This file is intentionally written as a CLASSIC script (no ES module
 * syntax). It is consumed in three different worlds:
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

  if (scope.OUTLOOK_AGENT_CONSTANTS) {
    return; // already loaded (e.g. side panel reload)
  }

  const OUTLOOK_AGENT_CONSTANTS = Object.freeze({
    EXTENSION_NAME: 'Outlook Email Reader Agent',
    VERSION: '1.0.0',

    // ----------------------------------------------------------
    // Storage keys
    // ----------------------------------------------------------
    STORAGE_KEYS: Object.freeze({
      OPENAI_API_KEY: 'openai_api_key',
      OPENAI_MODEL: 'openai_model',
      OPENAI_BASE_URL: 'openai_base_url',
      PROCESSED_EMAILS: 'processed_emails',
      SETTINGS: 'agent_settings',
      LAST_EMAIL: 'last_captured_email'
    }),

    // ----------------------------------------------------------
    // OpenAI defaults
    // ----------------------------------------------------------
    OPENAI: Object.freeze({
      DEFAULT_MODEL: 'gpt-4o-mini',
      DEFAULT_BASE_URL: 'https://api.openai.com/v1',
      CHAT_COMPLETIONS_PATH: '/chat/completions',
      MAX_BODY_CHARS: 16000,
      TIMEOUT_MS: 60_000
    }),

    // ----------------------------------------------------------
    // Message channel
    // (content <-> background <-> side panel <-> popup)
    // ----------------------------------------------------------
    MESSAGES: Object.freeze({
      // Content -> background / side panel
      EMAIL_CAPTURED: 'EMAIL_CAPTURED',
      EMAIL_CLEARED: 'EMAIL_CLEARED',

      // Side panel / popup -> background
      REQUEST_CAPTURE: 'REQUEST_CAPTURE',
      GET_LAST_EMAIL: 'GET_LAST_EMAIL',
      OPEN_SIDE_PANEL: 'OPEN_SIDE_PANEL',

      // Background -> content
      CAPTURE_NOW: 'CAPTURE_NOW',

      // AI actions (side panel -> background)
      AI_SUMMARIZE: 'AI_SUMMARIZE',
      AI_EXTRACT_ACTIONS: 'AI_EXTRACT_ACTIONS',
      AI_DETECT_RISKS: 'AI_DETECT_RISKS',
      AI_GENERATE_REPLY: 'AI_GENERATE_REPLY',
      AI_CATEGORIZE: 'AI_CATEGORIZE',
      AI_SENTIMENT: 'AI_SENTIMENT',

      // Storage / export
      LIST_PROCESSED: 'LIST_PROCESSED',
      DELETE_PROCESSED: 'DELETE_PROCESSED',
      CLEAR_PROCESSED: 'CLEAR_PROCESSED',
      SAVE_PROCESSED: 'SAVE_PROCESSED',
      EXPORT_JSON: 'EXPORT_JSON',
      EXPORT_CSV: 'EXPORT_CSV'
    }),

    // ----------------------------------------------------------
    // Outlook DOM selectors (ordered fallbacks).
    // Microsoft ships UI changes frequently; the parser tries each
    // selector in order and returns on first match.
    // ----------------------------------------------------------
    SELECTORS: Object.freeze({
      READING_PANE: [
        'div[role="region"][aria-label*="Reading"]',
        'div[role="region"][aria-label*="reading"]',
        'div[role="main"] div[aria-label*="Message body"]',
        'div[role="main"]'
      ],

      SUBJECT: [
        'div[data-app-section="ConversationContainer"] [role="heading"]',
        'div[id*="ConversationReadingPaneContainer"] [role="heading"]',
        'div[role="heading"][aria-level="2"]',
        'span[id*="subjectLine"]',
        'h1[role="heading"]'
      ],

      OPEN_MESSAGE_ITEM: [
        'div[role="listitem"][aria-expanded="true"]',
        'div[data-convid][aria-expanded="true"]',
        'div[role="article"]',
        'div[data-app-section="MessageBody"]'
      ],

      SENDER_NAME: [
        'span[automationid="SenderPersonaName"]',
        'div[id*="ItemHeaderSender"] span[role="button"]',
        'button[aria-label*="From"] span',
        'span[class*="OZZZK"]',
        'span[class*="lnXMtO"]'
      ],

      SENDER_EMAIL_HINT: [
        'span[automationid="SenderSmtpAddress"]',
        'span[id*="SenderSmtpAddress"]',
        'span[title*="@"]',
        'a[href^="mailto:"]'
      ],

      RECIPIENTS_CONTAINER: [
        'div[id*="ItemHeaderTo"]',
        'div[aria-label*="To recipients"]',
        'div[aria-label="To"]'
      ],

      CC_CONTAINER: [
        'div[id*="ItemHeaderCc"]',
        'div[aria-label*="Cc recipients"]',
        'div[aria-label="Cc"]'
      ],

      RECIPIENT_PERSONA: [
        'button[aria-label][role="button"]',
        'div[role="button"][aria-label]',
        'span[automationid="RecipientWellPersonaName"]'
      ],

      DATE: [
        'span[automationid="ItemHeaderTimeStamp"]',
        'span[id*="ItemHeaderTimeStamp"]',
        'span[data-testid="SentReceivedSavedTime"]',
        'div[id*="ItemHeader"] span[title*=":"]'
      ],

      BODY: [
        'div[aria-label="Message body"]',
        'div[aria-label*="Message body"]',
        'div[id*="UniqueMessageBody"]',
        'div[role="document"]',
        'div[class*="allowTextSelection"]'
      ],

      ATTACHMENT_ITEM: [
        'div[data-attachment-id]',
        'div[aria-label*="Attachment"]',
        'div[class*="attachmentWell"] div[role="listitem"]',
        'div[role="listitem"][aria-label*="."]'
      ]
    }),

    // Hostnames the popup / background treat as "Outlook tabs" for
    // tab discovery. Must be exact Outlook surfaces — the wildcard
    // *.cloud.microsoft pattern in manifest.matches lets the content
    // script load on sibling M365 apps too, but those should NOT be
    // recognized as Outlook by the rest of the extension.
    HOSTS: Object.freeze([
      'outlook.office.com',
      'outlook.office365.com',
      'outlook.live.com',
      'outlook.com',
      'outlook.cloud.microsoft'
    ]),

    REPLY_TONES: Object.freeze(['Professional', 'Friendly', 'Executive', 'Technical']),

    PRIORITY: Object.freeze(['Low', 'Medium', 'High', 'Critical']),

    LIMITS: Object.freeze({
      MAX_PROCESSED_EMAILS: 200,
      MAX_BODY_CAPTURE_CHARS: 60_000
    })
  });

  scope.OUTLOOK_AGENT_CONSTANTS = OUTLOOK_AGENT_CONSTANTS;
})(typeof globalThis !== 'undefined' ? globalThis : self);
