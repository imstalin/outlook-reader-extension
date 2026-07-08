# Outlook Email Reader Agent

> A production-ready **Manifest V3 Chrome Extension** that reads the email currently open in **Outlook on the Web**, extracts structured fields, and uses OpenAI to summarize, extract action items, detect risks, draft replies, categorize, and analyze sentiment — all from a modern side panel.

Works on:

- `outlook.office.com` (Microsoft 365 business — legacy domain)
- `outlook.office365.com` (M365 alternate)
- `outlook.live.com` (Outlook Live / Hotmail)
- `outlook.com`
- `outlook.cloud.microsoft` (the new unified Microsoft 365 web home)

---

## Table of contents

1. [Features](#features)
2. [Architecture](#architecture)
3. [Folder structure](#folder-structure)
4. [Installation (developer mode)](#installation-developer-mode)
5. [First-run setup](#first-run-setup)
6. [Usage](#usage)
7. [AI capabilities & schemas](#ai-capabilities--schemas)
8. [Storage model](#storage-model)
9. [Export (JSON / CSV)](#export-json--csv)
10. [Security & privacy](#security--privacy)
11. [Production deployment guide](#production-deployment-guide)
12. [Testing strategy](#testing-strategy)
13. [Troubleshooting](#troubleshooting)
14. [Roadmap](#roadmap)
15. [License](#license)

---

## Features

- **One-click capture** of the currently open Outlook email — subject, sender, recipients, Cc, received date, body (HTML + plain text) and attachment metadata.
- **Live updates** via `MutationObserver` + SPA navigation hooks — switching emails refreshes the panel automatically.
- **Side panel UI** with seven tabs: Details, Summary, Actions, Risks, Reply, Meta (Category + Sentiment), History.
- **AI actions** powered by OpenAI Chat Completions: summarization, action-item extraction, risk detection, reply drafting (4 tones), categorization, sentiment.
- **Local storage** of processed emails (`chrome.storage.local`, FIFO-capped to 200).
- **Export** of the entire processed-email history as **JSON** or **CSV** (Excel-friendly, UTF-8 BOM, escaped).
- **OpenAI configuration UI** in the popup — bring your own key, switch model, override base URL (for proxies / Azure-style endpoints).
- **No credential scraping**. The extension only reads the rendered DOM in the reading pane; passwords, cookies and tokens are never accessed.

---

## Architecture

```text
                ┌───────────────────────────┐
                │  Outlook Web (tab DOM)    │
                │                           │
                │   ┌─────────────────────┐ │
   captures →   │   │  outlook-reader.js  │ │  ← content script
   reads pane   │   │  (utils + parser)   │ │     (MutationObserver +
                │   └─────────┬───────────┘ │      navigation hooks)
                └─────────────┼─────────────┘
                              │ chrome.runtime.sendMessage
                              ▼
                 ┌─────────────────────────┐
                 │     background.js       │  ← MV3 service worker
                 │  (importScripts all     │     • routes messages
                 │   services + constants) │     • persists last email
                 └────┬─────────┬──────────┘     • runs AI orchestration
                      │         │
       chrome.runtime │         │ chrome.runtime
        sendMessage   │         │  sendMessage
                      ▼         ▼
            ┌──────────────┐  ┌─────────────────┐
            │  popup.html  │  │ sidepanel.html  │
            │  (config UI) │  │ (main UI)       │
            └──────────────┘  └─────────────────┘
```

All extension contexts share four service objects exposed on `globalThis`:

| Module | Used by | Purpose |
| --- | --- | --- |
| `StorageService` | bg, popup, side panel | Promise wrapper over `chrome.storage.local`; OpenAI config, last email, processed history. |
| `OutlookService` | bg | Finds the Outlook tab and asks its content script to capture; injects on demand. |
| `OpenAIService` | bg, popup | Chat Completions calls, JSON-mode prompts, response validation, timeout via `AbortController`. |
| `ExportService` | bg | JSON / CSV serialization + `chrome.downloads` data-URL download (works from the service worker). |

The service worker uses **`importScripts()`**, so every shared file is a *classic* script that attaches its API to `globalThis`. This keeps a single source of truth for content scripts, the worker, and HTML pages — no dual ESM/CJS builds.

---

## Folder structure

```text
outlook-agent/
├── manifest.json                 Manifest V3 (permissions, side_panel, content_scripts)
├── background.js                 Service worker — message router + AI orchestration
├── content/
│   └── outlook-reader.js         DOM extraction + MutationObserver (content script)
├── popup/
│   ├── popup.html                OpenAI key + quick actions
│   ├── popup.js
│   └── popup.css
├── sidepanel/
│   ├── sidepanel.html            Main UI (Details / Summary / Actions / Risks / Reply / Meta / History)
│   ├── sidepanel.js
│   └── sidepanel.css
├── services/
│   ├── outlook.service.js        Tab discovery + content-script messaging
│   ├── storage.service.js        chrome.storage.local wrapper
│   ├── openai.service.js         OpenAI Chat Completions client
│   └── export.service.js         JSON/CSV export + chrome.downloads
├── utils/
│   ├── constants.js              Selectors, message types, storage keys, limits
│   └── parser.js                 DOM/text helpers, HTML→text, persona parsing, sanitizer
├── icons/
│   ├── icon16.png  icon32.png  icon48.png  icon128.png
└── README.md
```

---

## Installation (developer mode)

1. Clone or download this repository.
2. Open Chrome and go to **`chrome://extensions`**.
3. Toggle **Developer mode** (top right).
4. Click **Load unpacked** and select the `outlook-agent/` folder.
5. (Optional) Pin the extension to your toolbar (puzzle icon → pin).

> **Chrome version**: requires **Chrome 116+** for the Side Panel API.

---

## First-run setup

1. Open the extension popup (click the toolbar icon).
2. Paste your **OpenAI API key** (keys are stored locally — see *Security*).
3. Optionally set a **Model** (default `gpt-4o-mini`) and a custom **Base URL** (e.g. an OpenAI-compatible proxy).
4. Click **Save**, then **Test connection** to verify.
5. Click **Open side panel** — the panel will dock to the right.

If you prefer a no-AI workflow, you can skip the API key. The extension will still capture emails and let you export them; only the AI buttons will report "API key not configured".

---

## Usage

1. Open `https://outlook.office.com/mail/` (or `outlook.live.com/mail/`) in another tab.
2. Click any email so it renders in the reading pane.
3. Open the side panel (from the popup or via the toolbar icon click flow).
4. The panel auto-captures the email and shows the **Details** tab. Switching to another email triggers a re-capture automatically.
5. Use the tabs to run AI actions:
    - **Summary** → Executive Summary, Key Points, Important Dates, Decisions
    - **Actions** → Tasks with owner, due date and priority
    - **Risks** → Categorized escalations / deadlines / production issues / etc.
    - **Reply** → Pick **Professional / Friendly / Executive / Technical** and generate
    - **Meta** → Category + tags + sentiment analysis
    - **History** → All processed emails with bulk **Export JSON / CSV / Clear**

All AI results for a given email are persisted under its message id and re-rendered automatically the next time you open that email.

---

## AI capabilities & schemas

All prompts ask the model to return strict JSON; responses are then validated and normalized before storage. The shapes the UI guarantees:

### Summary
```json
{
  "executiveSummary": "string",
  "keyPoints":        ["string"],
  "importantDates":   ["string"],
  "decisions":        ["string"]
}
```

### Action items
```json
[
  { "task": "string", "owner": "string", "dueDate": "string", "priority": "Low|Medium|High|Critical" }
]
```

### Risks
```json
[
  {
    "category":   "Escalation|CustomerComplaint|Deadline|ProductionIssue|SecurityConcern|Other",
    "description":"string",
    "severity":   "Low|Medium|High|Critical",
    "evidence":   "string"
  }
]
```

### Reply
```json
{ "tone": "Professional|Friendly|Executive|Technical", "body": "string" }
```

### Category
```json
{ "category": "Customer|Internal|Finance|HR|Sales|Marketing|Engineering|Support|Legal|Newsletter|Notification|Personal|Other",
  "tags":     ["string"],
  "rationale":"string" }
```

### Sentiment
```json
{ "overall": "Positive|Neutral|Negative|Mixed",
  "score":    -1.0,
  "emotions": ["string"],
  "tone":     "string",
  "rationale":"string" }
```

If the model returns malformed JSON, the service falls back to safe defaults (empty arrays / "Neutral", etc.) so the UI never throws.

---

## Storage model

`chrome.storage.local` is partitioned into a few keys (see `utils/constants.js`):

| Key | Shape | Notes |
| --- | --- | --- |
| `openai_api_key` | string | Never sent anywhere except `Authorization: Bearer …` to `api.openai.com` (or your override). |
| `openai_model`   | string | Defaults to `gpt-4o-mini`. |
| `openai_base_url`| string | Defaults to `https://api.openai.com/v1`. |
| `last_captured_email` | `Email` | Most recent captured email so the side panel survives reloads. |
| `processed_emails` | `ProcessedRecord[]` | FIFO, capped at **200** records. |

`ProcessedRecord` shape:
```js
{
  emailId, email,           // original captured email
  summary, actions, risks,  // AI results
  category, sentiment,
  replies: { Professional?: string, Friendly?: string, Executive?: string, Technical?: string },
  processedDate             // ISO timestamp of most recent AI action
}
```

---

## Export (JSON / CSV)

- **JSON**: full nested structure (`exportedAt`, `version`, `count`, `records[]`).
- **CSV**: one row per processed email, ~26 columns flattening summary/actions/risks/category/sentiment with `; `-joined lists. Includes a UTF-8 BOM so Excel auto-detects the encoding.

Both run from the side panel **History** tab *or* from the popup **Quick actions**. They are delivered through `chrome.downloads` via a data URL — this works even when invoked from the service worker (no `Blob` lifecycle issues).

Default filename: `outlook-agent-YYYYMMDD-HHMMSS.{json,csv}`.

---

## Security & privacy

- **No credential scraping.** The content script only reads DOM nodes inside the reading pane — never form inputs, cookies, `localStorage`, or auth tokens.
- **No background page scraping.** We do **not** call Microsoft Graph or any Microsoft API. Everything comes from rendered DOM that the logged-in user already sees.
- **API keys are local.** `openai_api_key` lives in `chrome.storage.local` on this device. It is never exfiltrated; the only outbound network calls go directly from your browser to `https://api.openai.com` (or your configured base URL).
- **CSP** restricts extension pages to `script-src 'self'` and `connect-src 'self' https://api.openai.com` (see `manifest.json`).
- **HTML sanitization.** Captured bodies are sanitized (script/style stripped, `on*` attributes and `javascript:` URLs removed) before being held in memory. The side panel renders the body as plain text (`<pre>` with `textContent`), never as HTML, eliminating any chance of XSS from email content.
- **Response validation.** Every OpenAI response is JSON-parsed defensively, fenced/markdown wrappers are stripped, and unknown fields are dropped before persistence.
- **No external scripts.** All JavaScript is bundled inside the extension — no CDNs, no remote loads, fully MV3-compliant.
- **Optional usage**: if you don't enter an API key, no network calls are made to OpenAI at all.

---

## Production deployment guide

### 1. Tighten the manifest

Before publishing to the Chrome Web Store, review:

- `version`: bump per release. Use 4-segment versions for hotfixes (e.g. `1.0.0.1`).
- `description`: must match the listing — Chrome surfaces this in the install dialog.
- `permissions` / `host_permissions`: confirm you actually need each. The current set is minimal:
  - `storage` (config + history)
  - `activeTab` + `scripting` (capture-on-demand if the content script wasn't auto-injected)
  - `tabs` (find the Outlook tab and route messages)
  - `sidePanel` (open the side panel)
  - `downloads` (export JSON/CSV files)
- Add a `key` field once you've uploaded to the store so you can reuse the extension ID across local + listed builds.

### 2. Optional: ship without `activeTab`/`scripting`

If you're OK with users having to refresh Outlook once after install (so the declared content script picks up), you can drop `activeTab`, `scripting`, and the runtime `chrome.scripting.executeScript` injection in `services/outlook.service.js` to further minimize permissions.

### 3. Zip and upload

From the repo root:

```bash
cd outlook-agent
zip -r ../outlook-agent-$(node -p "require('./manifest.json').version").zip . \
  -x "*.DS_Store" "*.map" "node_modules/*"
```

Upload the zip in the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).

### 4. Privacy disclosures

When publishing, in the dashboard's *Privacy* tab disclose:

- **Personally identifiable information**: yes — recipient/sender email addresses are read from Outlook DOM and sent to OpenAI if the user runs an AI action.
- **Authentication information**: no.
- **Web history**: no.
- **User activity**: no telemetry; the extension only sends data the user explicitly chose to analyze.

Provide a **single-purpose** statement: *"Read the currently open email in Outlook on the Web and run AI actions (summarize, extract tasks, draft replies)."*

### 5. Distribution alternatives

- **Self-hosted CRX** (enterprise force-install): host the zipped `.crx` plus an `update.xml` manifest behind your domain and push via Google Admin Console.
- **Edge Add-ons**: the same MV3 bundle works on Microsoft Edge unmodified.

### 6. Versioning checklist

- [ ] Bump `manifest.json` → `version`.
- [ ] Bump `utils/constants.js` → `VERSION`.
- [ ] Update this README's *Roadmap*.
- [ ] Smoke test the four flows below in *Testing strategy*.
- [ ] Re-export icons if branding changed.

---

## Testing strategy

We test in five layers — from the cheapest (manual smoke) to the most thorough (end-to-end).

### 1. Manual smoke (5 minutes)

| Step | Expected |
| --- | --- |
| Load unpacked in `chrome://extensions` | No manifest / CSP errors in the dev console. |
| Open popup, save a fake key, click *Test connection* | Reports `401` (proves request reaches OpenAI). |
| Open Outlook, open any email, click *Open side panel* | Side panel shows subject, sender, recipients, date, body. |
| Switch to another email | Side panel updates within ~500 ms (MutationObserver). |
| Switch tones in *Reply* | Saved replies (if any) re-render; otherwise prompt to generate. |
| Export JSON, then CSV | Two files download with a sane row count. |
| Reload Outlook | Side panel still shows the last captured email. |

### 2. Selector resilience

Microsoft updates Outlook's DOM frequently. The selector strategy in `utils/constants.js` uses **ordered fallbacks** so a single CSS-class rename does not break extraction. To validate after a Microsoft change:

1. Open Outlook with the extension installed.
2. In devtools console run:
   ```js
   window.__OUTLOOK_AGENT_DEBUG__ = true;
   ```
   You will see capture logs every time the panel updates.
3. If extraction returns empty, inspect the reading pane and add the new selector at the **front** of the relevant array in `utils/constants.js`. Order matters — first match wins.

### 3. OpenAI response validation

`services/openai.service.js` uses **JSON mode** for every structured action and then re-validates through `safeParseJson()`. To regression-test:

```js
// In devtools (any extension page):
const C = OUTLOOK_AGENT_CONSTANTS;
OpenAIService.summarize({
  subject: 'Q3 launch slipping',
  senderName: 'Jane',
  senderEmail: 'jane@example.com',
  bodyText: 'We have to push the Q3 launch to October. The QA team found 3 P0 bugs...'
}).then(console.log);
```

You should always get an object shaped exactly like the *Summary* schema above, even if the model emits markdown fences.

### 4. Permissions audit

Run `chrome://extensions` → *Details* → *Site access* and confirm it lists only the four Outlook hosts. The `connect-src` CSP forbids any non-OpenAI network call from extension pages.

### 5. Cross-browser sanity

- **Chrome stable** (latest)
- **Chrome beta** (catches upcoming API drift)
- **Microsoft Edge stable** (same Chromium engine, but their MV3 reviewer is stricter on `host_permissions`).

---

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| "No Outlook tab found." | The side panel is open but Outlook isn't loaded. | Open an Outlook tab and click *Capture*. |
| Side panel shows the *empty state* even with an email open. | Outlook is in conversation view and no item is expanded. | Click the email message bubble so it expands. |
| `OpenAI error 401` | Bad / revoked API key. | Re-enter the key in the popup. |
| Fields missing after a Microsoft UI update. | Selector drift. | Add the new selector at the top of the appropriate array in `utils/constants.js`. |
| Side panel never opens. | Chrome < 116. | Update Chrome. |
| Export downloads nothing. | `downloads` permission denied at install time. | Reinstall and accept the permission prompt. |

Enable verbose logging at runtime:

```js
window.__OUTLOOK_AGENT_DEBUG__ = true;
```

---

## Roadmap

- Streaming responses (token-by-token rendering) for summary + reply.
- Attachment text extraction (PDF, DOCX) via a worker.
- Pinned threads + per-thread persistent context.
- Templated replies with placeholders.
- Optional self-hosted LLM endpoint (Ollama / vLLM compatibility).

---

## License

MIT © 2026 — provided as-is, without warranty. Use of OpenAI requires acceptance of the [OpenAI Terms of Use](https://openai.com/policies/terms-of-use).
