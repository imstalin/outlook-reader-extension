# Product Requirement Document — Outlook Calendar Reader

## Problem

Knowledge workers using Outlook Web and Microsoft Teams Calendar need a lightweight side-panel view of their schedule with productivity insights, without requiring Microsoft Graph API access or admin consent.

## Solution

A Chrome Extension (Manifest V3) that extracts **visible** calendar events from the active tab DOM and presents daily/weekly schedules, conflict detection, focus-time analysis, and optional AI summaries — all initiated explicitly by the user.

## Users

- Individual contributors and managers on Outlook Web / Teams Calendar
- Developers or teams without Graph API permissions
- Solo developers building internal productivity tools

## Goals

1. Read meetings from DOM without Graph API (MVP)
2. Show today and this week with clear status (current, next, past, conflicts)
3. Provide actionable productivity summary
4. Optional AI on user click only
5. Strong privacy defaults

## Non-Goals (MVP)

- Microsoft Graph API integration (future enhancement)
- Auto-join meetings, auto-send email, background scraping of non-active tabs
- Permanent cloud storage of calendar data
- Mobile support

## Functional Requirements

| ID | Requirement | Priority |
|----|-------------|----------|
| F1 | Detect Outlook Web / Teams Calendar pages | P0 |
| F2 | Extract title, time, date, organizer, attendees, location, Teams link, description | P0 |
| F3 | Daily view sorted by start time with status highlights | P0 |
| F4 | Weekly view grouped by day with hours and focus blocks | P0 |
| F5 | Refresh and manual visible-page scan | P0 |
| F6 | Productivity summary (meetings, hours, focus, conflicts) | P0 |
| F7 | Search/filter meetings | P1 |
| F8 | AI actions on explicit user click | P1 |
| F9 | Settings: AI key, privacy, work hours, mock data | P0 |
| F10 | Extraction confidence per meeting | P0 |

## Non-Functional Requirements

- Chrome 116+ (Side Panel API)
- No calendar data sent to third parties unless user triggers AI
- Mask sensitive fields in logs by default
- Modular extractors for DOM selector updates

## Success Metrics

- Extract ≥80% of **visible** events on standard day/week views
- Side panel load & refresh < 2s for typical DOM
- Zero auto-transmission of calendar content

## Future Enhancements

- **Microsoft Graph API** optional mode for complete calendar sync
- Recurring event detection via Graph recurrence rules
- GitLab issue creation via REST (draft only)
- Export to ICS

## Known Limitations

See [README.md](../README.md#known-limitations--mitigations).
