# Architecture

## Overview

```
┌─────────────────────────────────────────────────────────────┐
│                    Outlook / Teams Tab                       │
│  ┌─────────────────────────────────────────────────────┐    │
│  │              contentScript.ts                        │    │
│  │  calendarExtractor → outlookExtractor / teamsExtractor│   │
│  │  MutationObserver → auto re-scan                     │    │
│  └──────────────────────┬──────────────────────────────┘    │
└─────────────────────────┼───────────────────────────────────┘
                          │ chrome.runtime.sendMessage
                          │ chrome.tabs.sendMessage
┌─────────────────────────▼───────────────────────────────────┐
│                  background.ts (service worker)              │
│  • Route messages (scan, settings, AI)                     │
│  • Temporary extraction cache (chrome.storage.local)         │
│  • Side panel tab enablement                                 │
└─────────────────────────┬───────────────────────────────────┘
                          │
        ┌─────────────────┴─────────────────┐
        ▼                                   ▼
┌───────────────────┐              ┌───────────────────┐
│  sidepanel (React) │              │  popup (React)    │
│  Daily / Weekly    │              │  Quick open panel │
│  AI / Settings     │              │  Mock data toggle │
└───────────────────┘              └───────────────────┘
```

## Message Flow

1. User opens Outlook/Teams Calendar → content script loads (manifest match)
2. DOM mutations debounced → `CALENDAR_CAPTURED` → background stores session extraction
3. User opens side panel → reads cache or clicks **Refresh** → `SCAN_CALENDAR` → content script returns `{ ok, data }`
4. Side panel runs `scheduleGrouping` + `conflictDetection` client-side on extracted JSON
5. User clicks AI action → side panel → background → `aiSummaryService` → OpenAI-compatible API (only then)

## Module Responsibilities

| Module | Role |
|--------|------|
| `calendarExtractor.ts` | Source detection, dedupe, lazy-load, orchestration |
| `outlookExtractor.ts` | Outlook-specific selectors and parsers |
| `teamsExtractor.ts` | Teams-specific selectors and parsers |
| `scheduleGrouping.ts` | Daily/weekly grouping, focus blocks, enrichment |
| `conflictDetection.ts` | Overlap detection |
| `aiSummaryService.ts` | Prompt building + API call (user-triggered) |
| `settingsStorage.ts` | chrome.storage.local wrappers |

## Security & Privacy

- Content script: isolated world, no credentials, active tab only
- Default: no persistent calendar cache (`privacy.enableCache` off still allows session handoff)
- AI: no automatic calls; API key stored locally
- Logs: description masking via `safeLog`

## Build Pipeline

- **Vite** bundles React side panel and popup
- **@crxjs/vite-plugin** bundles MV3 manifest, background, content script
- Output: `dist/` loadable via Chrome Developer Mode

## Future: Graph API Layer

A optional `graphCalendarService.ts` could replace DOM extractors when user connects OAuth, returning the same `CalendarMeeting[]` interface — no UI changes required.
