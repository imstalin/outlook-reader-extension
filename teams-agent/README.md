# Teams Message Reader & Reply Agent

> A production-ready **Manifest V3 Chrome Extension** that reads the chat or channel currently open in **Microsoft Teams on the Web**, extracts structured message data, and uses OpenAI to summarize, extract action items, detect risks, and draft replies you can copy or insert directly into the Teams compose box — all from a modern side panel.

**The extension assists; it never auto-sends.** Replies are inserted into the Teams message box as drafts. The user must click **Send** in Teams to deliver.

Works on:

- `teams.microsoft.com` — the standard Microsoft Teams web client.
- `teams.cloud.microsoft` — the new unified Microsoft 365 web entry point.
- Any `*.teams.microsoft.com` / `*.cloud.microsoft` host that serves the Teams Web SPA.

---

## Table of contents

1. [Features](#features)
2. [Architecture](#architecture)
3. [Folder structure](#folder-structure)
4. [Installation (developer mode)](#installation-developer-mode)
5. [First-run setup](#first-run-setup)
6. [Usage](#usage)
7. [AI capabilities & schemas](#ai-capabilities--schemas)
8. [Data model](#data-model)
9. [Storage model](#storage-model)
10. [Export (JSON / CSV)](#export-json--csv)
11. [Security & privacy](#security--privacy)
12. [Microsoft Graph API mode (production)](#microsoft-graph-api-mode-production)
13. [Testing strategy](#testing-strategy)
14. [Production hardening](#production-hardening)
15. [Troubleshooting](#troubleshooting)
16. [Roadmap](#roadmap)
17. [License](#license)

---

## Features

- **One-click capture** of the conversation currently open in Teams Web — chat title, conversation type (1:1 chat / group chat / channel post / meeting chat), every visible message with sender, timestamp, body, mentions, links and attachment metadata, plus thread/reply context.
- **Live updates** via `MutationObserver` + SPA navigation hooks — switching chats, opening a thread pane, scrolling to load older messages, edits and deletes all refresh the panel automatically.
- **Side panel UI** with six tabs: **Messages, Summary, Actions, Risks, Reply, History**.
- **AI actions** powered by OpenAI Chat Completions:
  - **Summarize**: short summary, key decisions, open questions, important dates, stakeholder expectations.
  - **Extract action items**: task / owner / due date / priority / sourceMessage.
  - **Detect risks & escalations**: missed commitments, delayed deliverables, production issues, customer escalations, blocking dependencies, unclear ownership, conflicting decisions.
  - **Generate reply** in **7 tones** and **6 communication frameworks** (NVC, SBI, DESC, BLUF, Radical Candor, HEARD) with optional free-text user instructions. Returns `{ tone, framework, replyText, confidence, assumptions, frameworkNotes }`.
- **Copy reply** to the clipboard.
- **Insert reply** into the Teams compose box (CKEditor 5-aware). **Never auto-sends.**
- **Local storage** of processed conversations (`chrome.storage.local`, FIFO-capped at 100).
- **Export** of the entire processed-conversation history as **JSON** or **CSV** (Excel-friendly, UTF-8 BOM, escaped).
- **OpenAI configuration UI** in the popup — bring your own key, switch model, override base URL (for proxies / Azure-style endpoints).
- **No credential scraping.** The extension only reads the rendered DOM; passwords, cookies, OAuth tokens and credentials are never accessed.

---

## Architecture

```text
                ┌───────────────────────────┐
                │  Teams Web (tab DOM)      │
                │                           │
                │   ┌─────────────────────┐ │
   captures →   │   │  teams-reader.js    │ │  ← content script
   reads pane   │   │  (utils + parser)   │ │     (MutationObserver +
                │   └─────────┬───────────┘ │      navigation hooks)
                └─────────────┼─────────────┘
                              │ chrome.runtime.sendMessage
                              ▼
                ┌─────────────────────────────┐
                │   background.js             │
                │   (MV3 service worker)      │
                │                             │
                │   ┌──────────────────────┐  │
                │   │ teams.service.js     │  │  ← tab discovery, capture
                │   │ storage.service.js   │  │  ← chrome.storage.local
                │   │ openai.service.js    │  │  ← OpenAI Chat Completions
                │   │ export.service.js    │  │  ← chrome.downloads
                │   └──────────────────────┘  │
                └─────────────┬───────────────┘
                              │ broadcast / response
                              ▼
   ┌──────────────────────────┐    ┌───────────────────────────────┐
   │ popup/popup.html         │    │ sidepanel/sidepanel.html      │
   │   - OpenAI config        │    │   - Captured conversation     │
   │   - Quick capture/export │    │   - Summary / Actions / Risks │
   └──────────────────────────┘    │   - Reply tone / framework    │
                                   │   - Copy / Insert / Export    │
                                   └───────────────────────────────┘
```

Why a classic service worker (`importScripts` instead of ES modules)? Because the content script, the popup, the side panel, and the background worker all need to share the same `constants.js` and `parser.js` files. A classic-script namespace (`globalThis.TEAMS_AGENT_CONSTANTS`, `globalThis.TeamsParser`) loads cleanly in all four contexts without forcing `"type": "module"` in the manifest (which would break `importScripts` and the content-script include order).

---

## Folder structure

```text
teams-agent/
│
├── manifest.json
├── background.js                    ← MV3 service worker
├── content/
│   └── teams-reader.js              ← injected into Teams Web
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js                     ← OpenAI config + quick actions
├── sidepanel/
│   ├── sidepanel.html
│   ├── sidepanel.css
│   └── sidepanel.js                 ← main UI
├── services/
│   ├── teams.service.js             ← tab discovery + content bridge
│   ├── storage.service.js           ← chrome.storage.local wrapper
│   ├── openai.service.js            ← OpenAI Chat Completions client
│   └── export.service.js            ← JSON + CSV export
├── utils/
│   ├── constants.js                 ← hosts, selectors, tones, schema
│   └── parser.js                    ← DOM helpers + sanitization
├── icons/
│   ├── icon16.png  icon32.png
│   ├── icon48.png  icon128.png
└── README.md
```

---

## Installation (developer mode)

1. Clone or download this repository.
2. Open `chrome://extensions` in Chrome (or any Chromium-based browser — Edge, Brave, Arc).
3. Toggle **Developer mode** on (top right).
4. Click **Load unpacked** and select the `teams-agent/` folder.
5. (Optional) Pin the extension to the toolbar for one-click access.

You should see the **Teams Message Reader & Reply Agent** appear in your extension list.

---

## First-run setup

1. Open Microsoft Teams in a Chrome tab: <https://teams.microsoft.com>.
2. Click the extension icon in the toolbar → the popup opens.
3. Paste your OpenAI API key (`sk-...`). The key lives only in `chrome.storage.local` on your device. No remote sync.
4. (Optional) Override the model (default `gpt-4o-mini`) or the base URL (e.g. for an Azure OpenAI-style proxy).
5. Click **Save**, then **Test connection** to confirm it can reach OpenAI.
6. Click **Open side panel**. The side panel docks on the right and starts reading the Teams conversation immediately.

> **Get an OpenAI API key:** <https://platform.openai.com/api-keys>

---

## Usage

1. Open the chat, group chat, channel post or meeting chat you want to work with.
2. The side panel auto-captures within ~400 ms once the message list has hydrated. If you don't see anything, click **↻ Capture** in the top bar.
3. Browse:
   - **Messages** — header (title, type, participant + message counts) plus every captured message with mentions, links, attachments, and edited/deleted/reply indicators.
   - **Summary** — click **Summarize** for short summary + decisions + open questions + dates + stakeholder expectations.
   - **Actions** — click **Extract actions** for task / owner / due / priority / source-message references.
   - **Risks** — click **Detect risks** for category-tagged risks with severity, owner, evidence and source-message references.
   - **Reply** — pick a tone and a framework (NVC by default), optionally type your own instructions, click **Generate reply**. Then **Copy** to clipboard, or **Insert into Teams** to drop the draft into the compose box. **You must press Send in Teams manually.**
   - **History** — every conversation any AI action has been run on is stored locally and can be exported or deleted.
4. When you switch to another conversation in Teams, the panel re-captures automatically.

---

## AI capabilities & schemas

All four AI methods live in `services/openai.service.js`. Each calls the OpenAI Chat Completions endpoint with `response_format: json_object` (for structured outputs) and parses defensively — if the model returns malformed JSON, the UI never crashes.

### 1. Summarize conversation

```js
OpenAIService.summarizeConversation(conversation) -> {
  shortSummary: string,
  keyDecisions: string[],
  openQuestions: string[],
  importantDates: string[],
  stakeholderExpectations: string[]
}
```

### 2. Extract action items

```js
OpenAIService.extractActionItems(conversation) -> Array<{
  task: string,
  owner: string,          // "Me" if the reader is being asked
  dueDate: string,        // "YYYY-MM-DD" | "Friday EOD" | ""
  priority: 'Low' | 'Medium' | 'High' | 'Critical',
  sourceMessage: string   // [#messageId] tag for traceability
}>
```

### 3. Detect risks

```js
OpenAIService.detectRisks(conversation) -> Array<{
  category: 'MissedCommitment' | 'DelayedDeliverable'
          | 'ProductionIssue'  | 'CustomerEscalation'
          | 'BlockingDependency' | 'UnclearOwnership'
          | 'ConflictingDecision' | 'Other',
  description: string,
  severity: 'Low' | 'Medium' | 'High' | 'Critical',
  owner: string,
  evidence: string,        // short quote from the transcript
  sourceMessage: string
}>
```

### 4. Generate reply

```js
OpenAIService.generateReply(conversation, tone, userInstruction, framework) -> {
  tone: string,            // one of the 7 allowed tones
  framework: string,       // None | NVC | SBI | DESC | BLUF | Radical Candor | HEARD
  replyText: string,       // full draft, ready to paste / insert
  confidence: 'Low' | 'Medium' | 'High',
  assumptions: string[],   // things the user should sanity-check
  frameworkNotes: Array<{ step: string, text: string }>  // how the draft maps to the framework
}
```

Supported tones (defined in `utils/constants.js → REPLY_TONES`):

`Concise · Professional · Friendly · Executive · Technical · Status update · Escalation response`

Supported frameworks (`REPLY_FRAMEWORKS`):

- **None** — tone only (original behavior)
- **NVC** — Nonviolent Communication (observation, feeling, need, request) — default
- **SBI** — Situation-Behavior-Impact
- **DESC** — Describe-Express-Specify-Consequences
- **BLUF** — Bottom Line Up Front
- **Radical Candor** — care personally, challenge directly
- **HEARD** — Hear-Empathize-Apologize-Resolve-Diagnose

---

## Data model

`teams-reader.js` returns the following structure to the background service worker (which forwards it to the side panel):

```js
{
  conversationId: 'channel:19:abcd1234@thread.tacv2',
  conversationType: 'channel',                 // 'chat' | 'channel' | 'meeting' | 'unknown'
  title: 'Project Phoenix · General',
  url: 'https://teams.microsoft.com/_#/conversations/...',
  messages: [
    {
      messageId: '...',
      senderName: 'Priya N.',
      senderEmail: '',                          // populated when Teams renders an SMTP/UPN
      timestamp: '2026-06-12T17:12:00.000Z',
      timestampDisplay: 'Today at 10:42 AM',
      subject: '',                              // channel-post heading only
      messageText: 'Plain text version of the body…',
      messageHtml: 'Sanitized HTML…',
      mentions: [{ name: 'Alex Yu', id: '...', type: '...' }],
      links: [{ url: 'https://...', text: '...', host: 'example.com' }],
      attachments: [{ id, name, size, extension, rawLabel }],
      isReply: false,
      isEdited: false,
      isDeleted: false,
      parentMessageId: ''
    }
  ],
  messageCount: 23,
  capturedAt: '2026-06-12T17:13:04.122Z',
  source: { host: 'teams.microsoft.com' }
}
```

---

## Storage model

Stored under `chrome.storage.local` (≈10 MB quota, much larger than `sync`):

| key                                | shape                                                                                   | notes                                              |
| ---------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `openai_api_key`                   | `string`                                                                                | set from popup; never leaves the device            |
| `openai_model`                     | `string`                                                                                | default `gpt-4o-mini`                              |
| `openai_base_url`                  | `string`                                                                                | default `https://api.openai.com/v1`                |
| `last_captured_conversation`       | `Conversation`                                                                          | most recent capture                                |
| `processed_conversations`          | `Array<ProcessedRecord>` (FIFO, capped at 100)                                          | one record per conversationId                      |
| `agent_settings`                   | `object`                                                                                | misc UI preferences                                |

`ProcessedRecord` shape:

```js
{
  conversationId: '...',
  title: '...',
  conversation: { /* full Conversation snapshot */ },
  summary: { /* output of summarizeConversation */ },
  actions: [ /* output of extractActionItems */ ],
  risks: [ /* output of detectRisks */ ],
  generatedReplies: {
    'Professional':    { tone, framework, replyText, confidence, assumptions, frameworkNotes },
    'NVC::Professional': { tone, framework, replyText, confidence, assumptions, frameworkNotes }
    /* one entry per tone+framework the user has generated */
  },
  processedAt: '2026-06-12T17:14:08.001Z'
}
```

Multiple AI actions on the same conversation merge into one record. Generating a reply in a new tone adds a new key under `generatedReplies` rather than replacing the previous draft.

---

## Export (JSON / CSV)

Triggered from the popup or the **History** tab. Both formats include the full processed history. Files are saved via `chrome.downloads.download` to your default Downloads folder.

- **JSON** (`teams-agent-YYYYMMDD-HHMMSS.json`): structured array of `ProcessedRecord` objects with metadata.
- **CSV** (`teams-agent-YYYYMMDD-HHMMSS.csv`): one row per conversation with conversation metadata, summary, action/risk counts + concatenated descriptions, participant list, and a 2000-char transcript excerpt. UTF-8 BOM prepended so Excel renders unicode correctly.

CSV columns:

```text
conversationId, conversationType, title, url, capturedAt, processedAt,
messageCount, participantCount, participants, firstMessageAt, lastMessageAt,
shortSummary, keyDecisions, openQuestions, importantDates,
stakeholderExpectations, actionCount, actions, riskCount, risks,
replyTones, transcriptExcerpt
```

---

## Security & privacy

This extension is **read-mostly** and **explicitly user-driven**. It follows these rules:

1. **No credentials scraped.** Passwords, tokens, cookies, MFA prompts and Microsoft account secrets are never read or stored.
2. **No automatic sending.** Replies are only ever inserted as drafts into the compose box. The user must click Send in Teams to deliver.
3. **No background tab access.** The extension only reads conversations on a tab the user has opened to Teams Web (via `host_permissions`).
4. **HTML sanitization.** Every captured `messageHtml` and every UI render is passed through DOM-based sanitizers that strip `<script>`, inline event handlers and `javascript:` URLs.
5. **Local storage only.** API keys and history live in `chrome.storage.local`. Nothing syncs to a Google account.
6. **OpenAI key not exposed to web content.** It only travels from the side panel/background to `api.openai.com`. The content script (which runs alongside Teams) never sees it.
7. **Tight CSP.** `content_security_policy.extension_pages` restricts script and connect sources; only `https://api.openai.com` is allowed for outbound XHR by default.

For organizations that need stricter guarantees, see the **Production hardening** section below.

---

## Microsoft Graph API mode (production)

The default **Browser DOM Mode** is great for personal productivity and zero-setup pilots. For enterprise rollouts where you need formal data access, audit trails, message-level permissions or off-screen reads, switch to **Microsoft Graph API Mode**:

| Capability                          | Required Graph permission                                       |
| ----------------------------------- | --------------------------------------------------------------- |
| Read 1:1 and group chat messages    | `Chat.Read` (delegated) or `Chat.Read.All` (application)        |
| Read channel messages               | `ChannelMessage.Read.All`                                       |
| Send a channel message              | `ChannelMessage.Send`                                           |
| Send a chat message                 | `Chat.ReadWrite`                                                |
| Identify the signed-in user         | `User.Read`                                                     |

Hooking up Graph mode (recommended path):

1. Register an Entra ID (Azure AD) app with the permissions above. Choose **delegated** scopes for a user-driven Chrome extension; **application** scopes for an unattended backend.
2. Use the MSAL Browser library (or `chrome.identity.launchWebAuthFlow`) to acquire access tokens with **PKCE**. Never embed a client secret in the extension.
3. Replace `services/teams.service.js → captureActive()` with a call to `https://graph.microsoft.com/v1.0/me/chats/{chatId}/messages` (or `/teams/{teamId}/channels/{channelId}/messages`).
4. For reply send-back, post to the same endpoint with the user's explicit confirmation (still no auto-send).

Keep the DOM-mode capture path in place as a **fallback** for chats the user has open but for which the Graph token has not been granted scope.

---

## Testing strategy

### 1. Unit tests (Vitest / Jest)

Pure functions are deliberately separated out so they can be tested without a browser:

- `utils/parser.js`
  - `normalizeWhitespace` — collapses NBSP, tabs and excessive blank lines.
  - `htmlToPlainText` — renders mentions as `@name`, lists as bullets, preserves link URLs.
  - `sanitizeHtml` — strips `<script>`, inline `on*` handlers, `javascript:` URLs.
  - `extractMentions` / `extractLinks` / `extractAttachments` — given a synthetic DOM, return the expected shapes.
  - `fastHash` — stable across runs, no collisions on a curated corpus.
- `services/export.service.js`
  - `csvEscape` — handles quotes, commas, newlines and control characters.
  - `flattenRecord` — produces a stable, fixed column ordering.
  - `toCsv` round-trips through a CSV parser cleanly.
- `services/openai.service.js`
  - `compactConversation` — bounds output to `MAX_BODY_CHARS`, keeps the tail when truncating.
  - JSON-shape validators (`summarizeConversation`, `extractActionItems`, `detectRisks`, `generateReply`) — pass garbage in, expect defensive fallbacks (mock `chat()` to return the garbage).

### 2. DOM fixture tests

Save Teams HTML snapshots (one per conversation type) into `tests/fixtures/` and assert that `content/teams-reader.js → buildConversationObject()` produces the expected `Conversation` shape. Use `jsdom` or Playwright with `page.setContent()`.

### 3. Integration tests (Playwright)

- Launch a Chromium with the extension loaded (`--load-extension=./teams-agent --disable-extensions-except=./teams-agent`).
- Open Teams (manual login is fine — keep auth state in a `storageState.json`).
- Assert that after switching chats:
  1. The side panel updates.
  2. Each AI button produces the expected output shape (stub OpenAI calls with `page.route('**/api.openai.com/**', ...)`).
  3. Insert-into-Teams writes to the compose box without firing Send.

### 4. Manual exploratory tests

Cover the matrix:

| Conversation type | Loaded state                  | What to assert                                  |
| ----------------- | ----------------------------- | ----------------------------------------------- |
| 1:1 chat          | Fresh load                    | Title + sender + last 10 messages               |
| Group chat        | After scrolling up            | Lazy-loaded messages included                   |
| Channel post      | With a deep thread open       | Parent post + replies present, `isReply` set    |
| Meeting chat      | In-meeting + post-meeting     | Captured both during and after the meeting      |
| Edited message    | —                             | `isEdited: true`                                |
| Deleted message   | —                             | `isDeleted: true`, `messageText === '[deleted]'`|
| Tabbed compose    | Channel post → New post modal | Insert lands in the visible compose, not the channel box |

### 5. Schema regression tests

Snapshot every model response (with the model fixed to `gpt-4o-mini`) for a known conversation fixture, and diff against a checked-in expected schema. Catches drift in the OpenAI response format and prompt-engineering regressions.

---

## Production hardening

Before rolling this out beyond a personal install:

1. **Move the OpenAI key off-device.** For enterprise use, point `openai_base_url` at an internal proxy that injects the key from a vault and enforces per-user quotas, content filtering, and audit logging. The extension already supports a custom base URL out of the box.
2. **Enable Microsoft Graph mode** (see above). DOM scraping is fragile to Teams UI changes; Graph is the supported, contractual API.
3. **Pin a specific Chrome version range** in `minimum_chrome_version` and CI-test against Chromium nightlies.
4. **CSP hardening.** Tighten `connect-src` to only your proxy's host. Add a `Content-Security-Policy-Report-Only` header for early warning during rollout (via an enterprise policy).
5. **Group Policy / MDM rollout.** Package as a forced-install via the Chrome Enterprise `ExtensionInstallForcelist`. Lock the OpenAI base URL with `ExtensionSettings → installation_mode: force_installed + update_url`.
6. **DLP / content scanning.** If your org runs DLP on Teams content, mirror those policies in the proxy so OpenAI prompts get scrubbed before leaving your perimeter.
7. **Telemetry, opt-in only.** Add anonymous usage metrics (button presses, error rates) behind a clear opt-in toggle in `agent_settings`.
8. **Localization.** Externalize all strings in `popup`, `sidepanel`, `constants.js → MESSAGES` and `content/teams-reader.js → log()` to `_locales/`.
9. **Tab-scoped storage.** For multi-account users, namespace `last_captured_conversation` by Teams tenant id (parseable from the Teams URL hash).
10. **CI for selectors.** Run an evergreen Playwright job once a day against `teams.microsoft.com` that asserts each selector still finds something. Selectors live in `utils/constants.js → SELECTORS` as ordered fallbacks for resilience.

---

## Troubleshooting

| Symptom                                                          | Fix                                                                                                                                                          |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Panel says "No Microsoft Teams tab found"                        | Open `teams.microsoft.com` in a regular tab. Make sure you're logged in.                                                                                     |
| "No conversation detected"                                       | Click on a chat in Teams so it renders messages, then press ↻ Capture. The agent only sees what's rendered.                                                  |
| Some messages are missing                                        | Scroll up in Teams to load older messages — the agent reads what's in the DOM. Capture again afterwards.                                                     |
| Insert into Teams does nothing                                   | Click once inside the Teams compose box so it's focused, then click **Insert into Teams** again. Some workflows (channel "New post" modal) mount their own compose box. |
| Reply insert worked but my characters disappeared when I typed   | Click into the compose box and use **Copy** instead — CKEditor's model can occasionally clash with synthetic input events. The clipboard fallback always works. |
| OpenAI error 401                                                 | The API key is invalid or revoked. Re-paste it in the popup and click **Test connection**.                                                                   |
| OpenAI error 429                                                 | Rate-limited. Wait a minute, or switch to a higher-tier project key.                                                                                          |
| Selectors stop matching after a Teams update                     | Open `utils/constants.js → SELECTORS`, inspect the Teams DOM in DevTools, add a new selector at the **top** of the relevant array. Selectors are ordered fallbacks. |

Enable verbose logging in DevTools: open the Teams tab, run in the console:
```js
window.__TEAMS_AGENT_DEBUG__ = true;
```

---

## Roadmap

- Microsoft Graph mode toggle baked into the popup.
- Per-tone reply history (currently only the latest reply per tone is stored).
- "Insert as quote" — wrap the draft in a quote-reply when replying to a specific message.
- Bulk action-item export to Microsoft To Do / Planner via Graph.
- Channel-wide weekly digest emails (send to self, never to others).
- Optional on-device summarization via WebLLM / WebGPU for fully air-gapped deployments.

---

## License

MIT. This project is a reference implementation — use it as a starting point for your own internal tools.
