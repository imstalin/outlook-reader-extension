# Outlook Productivity Assistant

Unified Chrome extension: Outlook Web thread reading, AI manager brief, smart replies, and GitLab issue creation.

## Build

```bash
cd outlook-productivity-assistant
npm install
npm run build
```

Load the `dist/` folder in `chrome://extensions` (Developer mode → Load unpacked).

## Setup

1. Open the extension popup → configure **OpenAI** API key and **GitLab** base URL + PAT.
2. Open Outlook on the Web and select an email thread.
3. Open the **Side Panel**: popup → **Open side panel**, or Chrome's side panel menu → pin OPA.
4. Click **Analyze thread** on the Brief tab.

## Features (v0.2)

- Multi-message thread capture from Outlook reading pane
- Manager brief: summary, ownership, pending, decisions, risks
- Reply assistant (6 tones) with **Insert into Outlook** (never auto-send)
- GitLab issue suggestion + confirmed create via REST API

## Architecture

- `content.js` — DOM thread extraction
- `background.js` — secrets, AI, GitLab API
- `sidepanel.js` — React UI (Brief / Thread / Reply / GitLab)
- `popup.js` — settings

Requires Chrome 116+ for Side Panel API.
