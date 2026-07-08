# Outlook Calendar Reader

Chrome Extension (Manifest V3) that extracts **visible** calendar meetings from **Outlook Web** and **Microsoft Teams Calendar** via DOM parsing — no Microsoft Graph API required for the MVP.

Built with **React**, **TypeScript**, **Vite**, and the **Chrome Side Panel API**.

## Quick Start

```bash
cd outlook-calendar-reader
npm install
npm run build
```

1. Open `chrome://extensions` → enable **Developer mode**
2. **Load unpacked** → select the `dist/` folder
3. Open extension popup → enable **Use mock data** to explore the UI immediately
4. For live extraction: open [Outlook Calendar](https://outlook.office.com/calendar/) or Teams Calendar, **reload the tab**, then open the side panel and click **Refresh**

### Development

```bash
npm run watch   # rebuild on file changes — reload extension + calendar tab
npm run dev     # Vite dev server (extension still needs dist load for full test)
```

Requires **Chrome 116+** for Side Panel API.

## Folder Structure

```
outlook-calendar-reader/
├── docs/
│   ├── PRD.md
│   ├── MVP-SCOPE.md
│   ├── ARCHITECTURE.md
│   └── TESTING-CHECKLIST.md
├── public/
│   └── manifest.json          # MV3 manifest (CRXJS entry)
├── src/
│   ├── background/
│   │   └── background.ts      # Service worker, messaging hub
│   ├── content/
│   │   ├── contentScript.ts   # Page listener + scan handler
│   │   ├── calendarExtractor.ts
│   │   ├── extractors/
│   │   │   ├── outlookExtractor.ts
│   │   │   ├── outlookSelectors.ts
│   │   │   ├── teamsExtractor.ts
│   │   │   └── teamsSelectors.ts
│   │   └── utils/
│   │       ├── domUtils.ts
│   │       └── dateTime.ts
│   ├── sidepanel/             # React side panel UI
│   ├── popup/                 # Extension popup
│   ├── services/
│   │   ├── aiSummaryService.ts
│   │   └── settingsStorage.ts
│   ├── types/
│   │   ├── calendar.ts        # Core interfaces
│   │   └── messages.ts
│   └── utils/
│       ├── scheduleGrouping.ts
│       ├── conflictDetection.ts
│       ├── mockData.ts
│       ├── constants.ts
│       └── logger.ts
├── vite.config.ts
└── package.json
```

## Features

- **DOM extraction** from Outlook Web & Teams Calendar (day/week views)
- **Daily view**: sorted meetings, current/next/past, conflicts, focus slots, missing agenda
- **Weekly view**: per-day totals, focus blocks, heavy days, recurring candidates
- **Productivity summary**: meeting hours, focus time, prep reminders
- **AI assistant** (optional): summarize, prep, follow-up draft — **user click only**
- **Privacy**: no auto-send; local API key; masked logs; optional cache

## Known Limitations & Mitigations

| Limitation | Mitigation |
|------------|------------|
| Outlook/Teams DOM changes frequently | Multiple selector strategies; update `*Selectors.ts` |
| Only **visible** events extracted | Scroll calendar; use week/day view; future Graph API |
| Week view date assignment is heuristic | Manual scan; open day view for accuracy |
| Private meetings may hide details | Show low confidence; title from aria-label only |
| Content script not on pre-open tabs | Reload calendar tab after install |
| Month view sparse | Switch to week/day before refresh |
| Timezone edge cases | Uses browser locale; Graph API for canonical times later |

### Future Enhancement: Microsoft Graph API

Graph API can provide authoritative events, attendees, recurrence, and timezone data. The extension is designed so a future `graphCalendarService` can feed the same `CalendarMeeting[]` type without UI rewrites.

## Configuration

Open **Settings** in the side panel:

- **AI**: OpenAI-compatible API key, model, base URL
- **Privacy**: optional persistent cache, log masking
- **Schedule**: work hours for focus block calculation
- **Developer**: mock data toggle

## License

Private / internal use — adjust as needed.
