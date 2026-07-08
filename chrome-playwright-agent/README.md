# Chrome Playwright Agent

Trigger local **Playwright** automation workflows (Timesheet, PeopleSoft, Dry Run)
from a **Manifest V3 Chrome Extension** popup. The extension never runs Playwright
itself; instead it talks to a small **local Express API** that owns the browser
automation and your portal credentials.

```
Chrome Extension (popup)
        │  POST /run/timesheet      x-auth-token: ********
        ▼
Local Express API  (127.0.0.1:5050)
        │  spawns
        ▼
Playwright Runner  (headed Chromium)
        │
        ▼
Your Portal (Timesheet / PeopleSoft)
```

---

## Why this design

Chrome extensions can't drive Playwright. So the heavy lifting (logging in,
filling forms, taking screenshots, waiting for a human "approve" before final
submit) lives in a Node.js server on **your own machine**. The extension is
just a remote control.

The split also means:

- **Credentials never leave your machine** — they live only in `.env`.
- The server **binds to localhost only** and requires a shared **auth token**.
- The user must **explicitly approve** the final submit from the extension
  popup; nothing is auto-submitted.
- **MFA / CAPTCHA are never bypassed** — the workflow pauses for you to
  complete them in the visible browser.

---

## Folder layout

```
chrome-playwright-agent/
├── extension/                  Chrome MV3 extension (popup UI)
│   ├── manifest.json
│   ├── popup.html
│   ├── popup.js
│   ├── styles.css
│   └── icons/                  (drop icon16/48/128.png here)
├── server/                     Local Express API
│   ├── server.js
│   ├── routes/automationRoutes.js
│   └── middleware/auth.js
├── automation/                 Playwright framework
│   ├── playwright.config.ts
│   └── src/
│       ├── pages/              Page Objects (Login / Timesheet / PeopleSoft)
│       ├── workflows/          Orchestrations called by the API
│       ├── utils/              browser, logger, runState, runner
│       └── config/default.json Sample work-config
├── logs/                       Per-run log files (gitignored)
├── screenshots/                Per-step PNGs       (gitignored)
├── .env.example                Template – copy to .env
├── package.json
└── README.md
```

---

## 1. Install

Requires **Node 18+** and Chrome.

```bash
cd chrome-playwright-agent
npm install
npx playwright install chromium
```

## 2. Configure

```bash
cp .env.example .env
# generate a token:
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# paste that value as API_AUTH_TOKEN in .env
# fill TIMESHEET_* and PEOPLESOFT_* values for the portals you use
```

> Keep `.env` local. It is gitignored by default.

## 3. Run the local API server

```bash
npm start
# → Server listening on http://127.0.0.1:5050
```

Sanity check:

```bash
curl http://127.0.0.1:5050/health
# {"ok":true,"service":"chrome-playwright-agent",...}
```

## 4. Load the Chrome extension

1. Open `chrome://extensions`
2. Toggle **Developer mode** (top right)
3. Click **Load unpacked** and pick the `extension/` folder
4. Copy the extension's ID and (optionally) paste it into
   `ALLOWED_EXTENSION_IDS` in `.env`, then restart the server.
5. Click the extension's icon → paste the **same** `API_AUTH_TOKEN` from
   `.env` into the popup → **Save Settings**.

## 5. Use it

1. Open the extension popup.
2. Fill in **Daily Work Config** (date, project, task, hours, notes) →
   **Save Config**.
3. Click **Run Timesheet** / **Run PeopleSoft** / **Dry Run**.
4. A visible Chromium window opens, logs in, and fills the form.
5. The popup shows **Awaiting your approval**. Review the form in the browser.
6. Click **Approve Final Submit** in the popup to finish, or
   **Cancel Current Run** to abort.
7. **View Latest Status** shows the most recent run result.

---

## API reference

All endpoints (except `/health`) require:

```
x-auth-token: <value from API_AUTH_TOKEN>
```

| Method | Path                | Body                       | Response                 |
|--------|---------------------|----------------------------|--------------------------|
| GET    | `/health`           | –                          | `{ ok, service, time }`  |
| POST   | `/run/timesheet`    | `{ "config": { ... } }`    | `202 { runId, workflow }` |
| POST   | `/run/peoplesoft`   | `{ "config": { ... } }`    | `202 { runId, workflow }` |
| POST   | `/run/dry-run`      | `{ "config": { ... } }`    | `202 { runId, workflow }` |
| POST   | `/run/approve`      | –                          | `200 { ok, state }`      |
| POST   | `/run/cancel`       | –                          | `200 { ok, state }`      |
| GET    | `/status`           | –                          | current run snapshot     |

Status `state` values: `IDLE`, `RUNNING`, `AWAITING_APPROVAL`, `SUCCESS`,
`ERROR`, `CANCELLED`. A new `/run/*` call while another workflow is busy
returns **HTTP 409**.

### Sample config payload

```json
{
  "config": {
    "date": "2026-06-13",
    "project": "PRJ-12345",
    "task": "DEV-Core",
    "hours": 8,
    "notes": "Daily standup, dev, code review",
    "pauseBeforeSubmit": true,
    "headed": true
  }
}
```

### cURL smoke test (without the extension)

```bash
TOKEN=$(grep ^API_AUTH_TOKEN .env | cut -d= -f2)

curl -X POST http://127.0.0.1:5050/run/dry-run \
  -H "Content-Type: application/json" \
  -H "x-auth-token: $TOKEN" \
  -d '{"config":{"date":"2026-06-13","hours":8}}'

curl -H "x-auth-token: $TOKEN" http://127.0.0.1:5050/status
```

---

## Security model

| Layer | Control |
|-------|---------|
| Network | Server binds to `127.0.0.1` only (`HOST` in `.env`). |
| Host header | Requests with non-localhost `Host` are rejected (DNS rebinding defense). |
| Origin | Optional Chrome extension ID allow-list via `ALLOWED_EXTENSION_IDS`. |
| Auth | Shared bearer token in `x-auth-token`, compared with `timingSafeEqual`. |
| Rate limit | 120 requests / minute per IP. |
| Body size | JSON capped at 100 KB. |
| Credentials | Read from `.env` only — **never** stored or transmitted by the extension. |
| Logs | Sensitive keys (`password`, `token`, `secret`, …) are masked by Winston before write. |
| MFA / CAPTCHA | Detected and **never bypassed**; workflow pauses up to 5 min for you. |
| Final submit | Always gated on an explicit `POST /run/approve`. |

---

## Customizing for your portals

1. Edit `automation/src/pages/TimesheetPage.js` and
   `automation/src/pages/PeopleSoftPage.js` — adjust the locators to match the
   real DOM of your portal. The structure (open form → fill fields → submit)
   stays the same.
2. If your login page uses SSO, leave `LoginPage` as-is — once it sees an MFA
   indicator it waits up to 5 minutes for you to complete the redirect in the
   visible browser.
3. Need a brand-new workflow? Add a file under
   `automation/src/workflows/<name>.js` exporting `async function run...`,
   register it in `automation/src/utils/runner.js`, and add a route in
   `server/routes/automationRoutes.js`.

---

## Run Playwright in test-mode (optional)

The included `playwright.config.ts` lets you run the workflows as Playwright
tests if you wrap them in `test(...)` blocks:

```bash
npx playwright test --config automation/playwright.config.ts
```

This is independent of the API server — useful when iterating on selectors.

---

## Troubleshooting

| Symptom | Likely cause / fix |
|---------|--------------------|
| Popup says "Server: offline" | `npm start` not running, or token mismatch. Check `curl /health`. |
| 401 "Invalid or missing auth token" | Token in popup ≠ `API_AUTH_TOKEN` in `.env`. |
| 403 "Origin not allowed" | Add your extension ID to `ALLOWED_EXTENSION_IDS` and restart server. |
| 409 "Another run is already in progress" | Click **Cancel Current Run** in popup or wait for it to finish. |
| Chromium never opens | Run `npx playwright install chromium`. |
| Selectors don't match your portal | Update `TimesheetPage` / `PeopleSoftPage` locators. |

---

## License

Internal use. Do not redistribute portal-specific selectors or credentials.
