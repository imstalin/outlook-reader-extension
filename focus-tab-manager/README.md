# Focus Tab Manager

A Chrome Manifest V3 extension that helps engineering managers (and anyone else)
stay focused by monitoring open tabs, identifying inactive ones, and automatically
parking (closing and remembering) them after a configurable idle duration. Parked
tabs can be restored from the popup with a single click.

## Features

- Monitors `chrome.tabs` activation, creation, update, and removal events
- Tracks per-tab `lastActiveAt` timestamps in `chrome.storage.local`
- Runs a periodic cleanup pass every 1 minute via `chrome.alarms`
- Configurable idle timeout (in minutes)
- Whitelist domains that should never be parked
- Popup UI with:
  - Start / Stop Focus Mode buttons
  - Current focus tab title
  - Idle timeout input
  - Whitelist textarea
  - Parked tabs list with per-row **Restore** button
- Never closes:
  - Pinned tabs
  - The active focus tab
  - Tabs matching whitelisted domains
  - `chrome://`, `chrome-extension://`, `edge://`, `about:`, `devtools://` pages
  - Currently audible tabs (e.g., active music / video)
- Safe error handling for missing tabs, permission failures, or storage errors

## File layout

```
focus-tab-manager/
├── manifest.json
├── background.js
├── popup.html
├── popup.css
├── popup.js
└── README.md
```

## Installation (load unpacked)

1. Open `chrome://extensions` in Google Chrome.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked**.
4. Select the `focus-tab-manager/` directory.
5. Pin the extension to the toolbar for quick access.

## Usage

1. Click the **Focus Tab Manager** icon to open the popup.
2. Set your **Idle timeout** (default `30` minutes) and click **Save**.
3. Add any domains you never want parked to **Whitelist domains**
   (one per line, e.g. `mail.google.com`) and click **Save whitelist**.
4. Click **Start Focus Mode**. The currently active tab becomes the focus tab.
5. Inactive tabs older than the idle timeout will be parked automatically on the
   next cleanup tick (runs once per minute).
6. Restore any parked tab by clicking **Restore** next to it.
7. Click **Stop Focus Mode** to disable monitoring and cleanup.

You can also click **Run cleanup now** to trigger a cleanup pass immediately.

## Storage schema (`chrome.storage.local`)

| Key                  | Type                                                      | Description                                           |
| -------------------- | --------------------------------------------------------- | ----------------------------------------------------- |
| `focusTabId`         | `number \| null`                                          | Tab id of the currently focused tab                   |
| `focusMode`          | `boolean`                                                 | Whether focus mode is active                          |
| `lastActiveAt`       | `Record<number, number>`                                  | Map of tab id → last-active timestamp (ms since epoch)|
| `parkedTabs`         | `Array<{ title: string; url: string; closedAt: number }>` | History of parked tabs (most recent first)            |
| `whitelistDomains`   | `string[]`                                                | Domains that should never be parked                   |
| `idleTimeoutMinutes` | `number`                                                  | Idle threshold before a tab is parked (default 30)    |

## Permissions

Declared in `manifest.json`:

- `tabs` — monitor tab events and close inactive tabs
- `storage` — persist state in `chrome.storage.local`
- `alarms` — schedule the 1-minute cleanup tick

No host permissions are requested.

## How it works

- `background.js` is a service worker registered in `manifest.json`. It listens
  to `chrome.tabs.onActivated`, `onCreated`, `onUpdated`, and `onRemoved` to
  maintain a `lastActiveAt` map.
- When Focus Mode is started, the worker seeds `lastActiveAt` for every existing
  tab and creates a `chrome.alarms` alarm named `focus-tab-cleanup` that fires
  once per minute.
- Each cleanup pass queries all tabs and parks any that:
  - are not pinned, active, audible, or internal (`chrome://`, etc.)
  - are not the current focus tab
  - do not match any whitelisted domain
  - have been idle for `>= idleTimeoutMinutes`
- Parking a tab stores `{ title, url, closedAt }` into `parkedTabs` (capped at
  200 entries) and then calls `chrome.tabs.remove(id)`.
- The popup communicates with the background worker through
  `chrome.runtime.sendMessage` and re-renders automatically when
  `chrome.storage.local` changes.

## Notes

- The extension only operates while Focus Mode is on; turning it off clears
  the cleanup alarm.
- All Chrome API calls are wrapped in `try/catch` and log to the service worker
  console on failure. Open `chrome://extensions` → the extension's
  **Service worker** link to inspect logs.
- No icons are bundled; Chrome will display a default puzzle-piece icon. Drop
  PNGs into `icons/` and add an `"icons"` block to `manifest.json` to customize.
