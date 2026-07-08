# Testing Checklist

## Setup

- [ ] `npm install && npm run build` succeeds
- [ ] Load `dist/` in `chrome://extensions` (Developer mode)
- [ ] Chrome version ≥ 116

## Mock Data Mode

- [ ] Enable **Use mock data** in popup or Settings
- [ ] Side panel shows today's meetings sorted by time
- [ ] Current/next/past styling visible (adjust system time if needed)
- [ ] Overlapping meetings show conflict warnings
- [ ] Meeting without agenda shows warning badge
- [ ] Focus blocks appear between meetings
- [ ] Weekly view shows 7 days with totals
- [ ] Recurring "Weekly Planning" listed as recurring candidate
- [ ] Search filter narrows meetings
- [ ] Productivity summary numbers match meeting list

## Live DOM Extraction — Outlook Web

- [ ] Navigate to `https://outlook.office.com/calendar/` (or your tenant URL)
- [ ] Reload tab after extension install
- [ ] Switch to **Day** view with visible events
- [ ] Open side panel → **Refresh**
- [ ] Extraction status shows `outlook`, meeting count > 0
- [ ] Titles and times match visible events (spot check)
- [ ] Switch to **Week** view → Refresh
- [ ] Events appear on correct days (best-effort)
- [ ] **Scan visible** works when primary selectors fail

## Live DOM Extraction — Teams

- [ ] Open Teams Calendar in browser
- [ ] Reload tab
- [ ] Refresh in side panel
- [ ] Source badge shows `teams`
- [ ] Teams join links captured when visible in DOM

## Messaging & Errors

- [ ] Refresh with non-calendar tab shows clear error
- [ ] Reload calendar tab fixes "Could not reach calendar page"
- [ ] Content script auto-updates when navigating within calendar

## AI (Optional)

- [ ] Without API key: offline summary text appears
- [ ] With valid OpenAI key: Summarize day returns bullets
- [ ] Network tab shows request only after button click
- [ ] No AI request on page load or refresh alone

## Privacy

- [ ] Disable cache → data cleared on extension reload (session may persist until reload)
- [ ] Console logs mask descriptions when setting enabled
- [ ] No external requests except AI (user action) and optional OpenAI host permission

## Regression — Selector Updates

When Outlook/Teams UI changes:

- [ ] Update `outlookSelectors.ts` / `teamsSelectors.ts`
- [ ] Re-run live extraction checklist
- [ ] Verify confidence scores still reasonable

## Known Gaps to Document

- Month view: limited extraction (events may be truncated)
- All-day events: may parse with low confidence
- Private meetings: title may be redacted in DOM
- Cross-timezone: uses browser local timezone
- Lazy-loaded off-screen events: scroll calendar before refresh
