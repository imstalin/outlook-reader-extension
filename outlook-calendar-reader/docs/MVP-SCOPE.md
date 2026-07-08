# MVP Scope

## In Scope (v0.1)

### DOM Extraction
- [x] Outlook Web Calendar detection
- [x] Microsoft Teams Calendar detection
- [x] Multi-selector extraction with aria-label fallbacks
- [x] Day and week view parsing (best-effort)
- [x] Lazy-load scroll trigger
- [x] Manual "Scan visible page" mode
- [x] Deduplication and confidence scoring

### Side Panel UI
- [x] Daily schedule with current / next / past / conflict / no-agenda highlights
- [x] Weekly schedule with per-day stats and focus blocks
- [x] Productivity summary
- [x] Conflict warnings
- [x] Search/filter
- [x] Refresh button
- [x] Open in Outlook/Teams link
- [x] Extraction status badges
- [x] Settings page

### Architecture
- [x] Manifest V3
- [x] React + TypeScript + Vite
- [x] Background service worker
- [x] Content script messaging
- [x] chrome.storage.local for settings and session cache
- [x] Mock data mode for offline UI testing

### AI (Optional)
- [x] Summarize day / week
- [x] Prepare for next meeting
- [x] Draft follow-up
- [x] Identify conflicts
- [x] Suggest focus blocks
- [x] Convert to GitLab task (draft text only)
- [x] User-initiated only; local API key

## Out of Scope (Post-MVP)

- Microsoft Graph API OAuth and sync
- Automatic GitLab issue creation
- Email/calendar write-back
- Multi-account support
- Offline calendar cache across browser restarts (unless user enables cache)
- Month view full extraction
- Meeting join automation

## Definition of Done

1. `npm run build` produces loadable `dist/`
2. Mock data mode demonstrates all UI states
3. Live scan works when Outlook/Teams calendar tab is open and reloaded
4. Documentation complete (setup, architecture, testing)
