# GitLab Governance Assistant

A Chrome extension (Manifest V3) that helps Engineering Managers run GitLab the
way they actually want to run it:

- See whether a ticket is healthy at a glance (governance score + missing fields).
- Pick the right assignee based on real workload, not guesswork.
- Draft professional, structured replies in the agreed update format.
- Post governance comments with one confirmed click — never automatically.

The extension talks directly to your GitLab instance (gitlab.com or self-hosted).
No data ever leaves your browser unless you explicitly enable the optional AI
backend for reply drafting.

---

## Features

| Capability | Description |
| --- | --- |
| **Detect GitLab pages** | Sidebar auto-injects on `…/-/issues/<iid>` and `…/-/merge_requests/<iid>` pages. |
| **Ticket analysis** | Pulls title, description, labels, milestone, assignees, due date, comments, time stats. |
| **Governance score** | Checks assignee / estimate / priority / due date / latest update; flags vague updates (`working on it`, `checking`, `will update`, `done`); enforces extra fields on critical tickets (RCA, recovery plan, next update, escalation owner). |
| **Workload-aware assignee suggestions** | Fetches every active member of the project; for each, pulls their open issues + open MRs; buckets into active / overdue / blocked; ranks the top 3 candidates. |
| **Availability score** | Weighted: workload 30% • skill match 25% • priority fit 15% • overdue penalty 15% • blocker penalty 10% • past ownership 5%. |
| **User status** | Available (≤3 active), Busy (4–6), Overloaded (>6), Not recommended (overdue critical or blocker >3 days). |
| **Reply drafter** | Generates a structured `Progress / Completed / In Progress / Blockers / Effort Spent / Remaining Effort / ETA / Next Action` reply from the latest comments. |
| **Insert into GitLab** | Drops the draft into the GitLab comment box. **It never posts.** |
| **Governance comment** | Builds a checklist comment listing missing fields and the recommended assignee. Requires explicit confirmation before posting. |
| **Self-hosted GitLab** | Configurable base URL — works against any GitLab REST v4 endpoint. |
| **Optional AI backend** | Off by default. When on, only `title + labels + last 5 comments + time stats` are sent to your configured URL. PAT is never sent anywhere except GitLab. |

### UI buttons

- **Analyze ticket**
- **Suggest assignee**
- **Suggest reply** (and **Draft via AI** when enabled)
- **Insert into GitLab**
- **Assign ticket** (with confirmation)
- **Build governance comment**
- **Post to ticket** (with confirmation)
- **Project labels** — workload distribution across every label in the project
- **Project members** — every member with their full assigned ticket list (active / overdue / blocked / MRs), expandable per person
- **Plan & SLA** — effort adherence (estimate vs spent), schedule buckets (overdue / due in 3 / 7 / 30 days), milestone roll-ups, and resolution-SLA tracking against priority labels (P0/P1/P2/P3 by default)
- **Stale cleanup** — find tickets idle ≥ N days (default 14), filtered by labels, and bulk-close them with one confirmation and an optional auto-posted comment

### Show / hide controls

The sidebar has three header buttons:

- **Settings** — opens the extension settings (base URL, PAT, AI toggle).
- **Hide** — closes the sidebar but keeps the orange **GGA** pill visible so you can re-open it with one click.
- **Hide all** — closes the sidebar AND hides the orange **GGA** pill for this tab.

You can also dismiss the launcher from the page itself:

| Action | How |
| --- | --- |
| **Open or close the sidebar** | Click the **GGA** pill, press `Alt+Shift+G` on a ticket page, **or** click **Hide** in the sidebar header. |
| **Hide the launcher for this tab** | Click the small white **×** next to the pill, **or** click **Hide all** in the sidebar header. The hidden state is remembered in `sessionStorage` for the tab, so SPA navigations inside the tab don't bring it back. Closing/reopening the tab resets it. |
| **Bring the launcher back** | Press `Alt+Shift+G` on the page, **or** open the extension popup and click **"Show GGA on current tab"**. |

### What the sidebar shows

- Ticket health score (0–100) and per-field checklist (missing fields highlighted)
- Top 3 assignees with score, status badge, per-criterion breakdown, and workload summary
- Suggested reply (editable textarea)
- Governance comment (editable textarea)
- **Project labels panel** — every label in the project ranked by open-ticket
  count, with assigned / unassigned / overdue / blocked counts and the top
  5 owners per label. Filter by name, sort by `most tickets` / `most
  unassigned` / `most overdue`, and one-click hide labels with zero
  unassigned to focus on the gaps.
- **Project members panel** — every active member of the project, sorted
  Overloaded → Busy → Not recommended → Available, showing per-person
  counts of active / overdue / blocked issues and open MRs. Click any card
  to expand the full ticket list (with direct links to each issue/MR),
  filter by name or status, and toggle "hide members with no work" to
  focus on people who actually have load right now.
- **Plan, effort & SLA panel** — single-scan project analytics:
  - **Effort adherence**: totals for estimated vs spent hours, variance %,
    over-budget ticket list (sorted by largest overrun), under-budget,
    and tickets missing any estimate.
  - **Schedule**: open tickets bucketed into Overdue, ≤3 days, 4–7 days,
    8–30 days, >30 days, No due date — with an at-risk list of overdue +
    due-in-3 tickets and a roll-up of every milestone showing
    `total open / overdue` per milestone.
  - **SLA**: each open ticket whose labels match a priority rule
    (`critical / p0 / p1 / p2 / p3 / high / medium / low`) is scored
    against its resolution target. Tickets are bucketed into **ok**,
    **at risk** (≥75% of the window used) and **breached** (≥100%).
    Defaults: P0/critical 24h · P1/high 72h · P2/medium 168h (7d) ·
    P3/low 720h (30d). Click **show SLA rules** in the panel header to
    see the exact mapping.

- **Stale cleanup panel** — for routine janitorial work:
  - Configure the **idle threshold** (default 14 days) using the issue's
    `updated_at` field (any change resets it).
  - Optionally filter to tickets that have **any of** these labels (e.g.
    `needs-info, waiting-customer`).
  - Optionally **exclude** tickets carrying labels like `critical, p0,
    do-not-close`.
  - Click **Find stale tickets** to preview the list. Each row shows iid,
    title (linked), idle days, assignee, due date, and labels.
  - All matches are pre-checked; untick the ones you want to keep open.
  - Write a closing comment (use `{days}` as a placeholder for the
    threshold). Leave blank to close silently.
  - Click **Close N selected tickets…** → a confirmation banner appears.
    Only after **Confirm close** does anything hit the GitLab API.
  - Closes are sequential (one at a time) to keep the API gentle and to
    give clear per-ticket success/failure reporting. Failures are listed
    in a red box.

---

## Setup

### 1. Build

```bash
cd gitlab-governance-assistant
npm install
npm run build
```

The build emits a `dist/` folder containing everything Chrome needs.

### 2. Load in Chrome

1. Open `chrome://extensions`
2. Toggle **Developer mode** (top right)
3. Click **Load unpacked** and select the `dist/` folder
4. Pin the extension to your toolbar for easy access

### 3. Configure

1. Click the extension toolbar icon → settings popup opens
2. Set **GitLab base URL** (e.g. `https://gitlab.com` or `https://gitlab.example.com`)
3. Paste a **Personal Access Token** with `api` scope ([create one here](https://gitlab.com/-/user_settings/personal_access_tokens))
4. Click **Test connection** — you should see `Connected as <Your Name>`
5. Optionally enable the AI backend and provide its URL

### 4. Use it

> **Required URL pattern.** The sidebar launcher only injects on a *single
> issue*, *single work item*, or *single merge request* page. The URL must
> contain `/-/issues/<number>`, `/-/work_items/<number>`, or
> `/-/merge_requests/<number>`. List pages, boards, label pages, and the
> repo home will not show the button.
>
> ✅ Works: `https://gitlab.com/group/project/-/issues/42`
> ✅ Works: `https://gitlab.com/group/project/-/work_items/42` (new GitLab unified work items)
> ✅ Works: `https://gitlab.com/group/project/-/merge_requests/1234`
> ❌ Does not work: `https://gitlab.com/group/project/-/issues` (list)
> ❌ Does not work: `https://gitlab.com/group/project/-/boards`

**Test URL** that always has a GGA button when the extension is loaded
correctly: <https://gitlab.com/gitlab-org/gitlab/-/issues/1>

1. After `Load unpacked`, **hard-reload** any already-open GitLab tab
   (`Cmd+Shift+R`). Content scripts only inject on a fresh page load.
2. Navigate to a single GitLab issue or merge request (URL pattern above).
3. Look at the **bottom-right corner** of the page for the orange **GGA**
   pill button.
4. Click it — the sidebar slides in from the right.
5. Click **Analyze ticket**.
6. For issues, click **Suggest assignee** — wait a few seconds for the
   per-member workload fetch to complete.
7. Click **Suggest reply**, edit the draft if needed, then **Insert into
   GitLab**.
8. The reply is now in the comment box. *You* press **Comment** in GitLab —
   the extension never posts on your behalf.

### Troubleshooting: "I don't see the orange GGA button"

Work through these in order — one of them is always the cause:

1. **Wrong URL.** Confirm the address bar matches `/-/issues/<digits>` or
   `/-/merge_requests/<digits>`. The list page does not count.
2. **Tab was open before you loaded the extension.** Hard-reload the tab
   (`Cmd+Shift+R`).
3. **You loaded the wrong folder.** In `chrome://extensions`, click the card
   → **Details** → **Source**. It must point to the `dist/` folder, not the
   project root.
4. **Site access is restricted.** In `chrome://extensions` → card → **Details**
   → scroll to **Site access**. Set it to **"On all sites"**.
5. **Content script crashed.** Open DevTools on the GitLab page
   (`Cmd+Option+I`) → **Console**. Look for red errors mentioning
   `content.js`. Then run:
   ```js
   document.getElementById("gga-launcher")
   ```
   - returns a `<button>` → it's there but hidden behind something; tell
     me and I'll bump the z-index or move it.
   - returns `null` → the content script didn't inject; check **Site
     access** and reload the tab.
6. **Service worker error.** In `chrome://extensions` → card → **Inspect
   views: service worker**. Red errors here usually mean a bad PAT or a
   typo in the base URL — fix in the popup and click **Test connection**.
7. **Self-hosted GitLab on an unusual path.** If your GitLab is behind a
   reverse proxy that rewrites the path (e.g. mounts GitLab at `/gitlab/...`
   instead of `/`), the URL regex still matches as long as the path ends
   in `/-/issues/<digits>` — but tell me your exact path shape and I will
   adjust the detector.

---

## Architecture

```
┌──────────────────────────┐
│  GitLab page (in tab)    │
│                          │
│  ┌─ content.js ────────┐ │
│  │  - detects URL      │ │   window.postMessage
│  │  - injects iframe   │ │  ←──────────────────┐
│  │  - inserts text     │ │                     │
│  └─────────────────────┘ │                     │
│        ▲                 │                     │
│        │ DOM only        │                     │
│        ▼                 │                     │
│  ┌─ <iframe> sidebar ──┐ │  chrome.runtime.    │
│  │   React UI          │ │     sendMessage     │
│  └─────────────────────┘ │ ───────────────┐    │
└──────────────────────────┘                ▼    │
                                ┌─ background SW ─┐
                                │  - holds PAT    │
                                │  - GitLab API   │
                                │  - scoring eng. │
                                │  - governance   │
                                └─────────────────┘
                                       │
                                       ▼
                                ┌─ GitLab REST v4 ─┐
                                └──────────────────┘
```

Key design choices:

- **The PAT lives only in the background service worker.** The content script
  and the sidebar iframe never see it. This keeps the token out of the
  GitLab page's JavaScript context (no leak into `window`, no leak into
  GitLab analytics, no leak into devtools console).
- **All write actions require `confirmed:true` on the message.** The background
  worker refuses to call `PUT /issues` or `POST /notes` without it. The UI
  always shows a "Confirm?" banner before sending that flag.
- **No external network calls by default.** Only the configured GitLab base URL
  is contacted. The optional AI backend is opt-in and receives a strictly
  scoped payload.
- **The sidebar reads ticket data from the GitLab API, not from the DOM.**
  This avoids brittle scrapers and works the same way on every GitLab skin
  and version.

### Files

```
gitlab-governance-assistant/
├── manifest.json                   ← shipped in dist/ after build
├── package.json
├── build.mjs                       esbuild build script
├── public/                         static assets copied to dist/
│   ├── manifest.json
│   ├── popup.html
│   ├── sidebar.html
│   └── styles/
│       ├── popup.css
│       └── sidebar.css
├── src/
│   ├── background/service-worker.js     message router, GitLab API caller
│   ├── content/content.js               page detection + iframe injection + comment insertion
│   ├── popup/{Settings.jsx, index.jsx}  settings popup (base URL, PAT, AI toggle)
│   ├── sidebar/
│   │   ├── App.jsx                      sidebar orchestration
│   │   ├── bridge.js                    bg() + page() messaging helpers
│   │   ├── components/
│   │   │   ├── Section.jsx
│   │   │   ├── TicketHealth.jsx
│   │   │   ├── AssigneeSuggestions.jsx
│   │   │   ├── ReplyPanel.jsx
│   │   │   └── GovernancePanel.jsx
│   │   └── index.jsx
│   ├── services/
│   │   ├── gitlab-api.js                thin REST v4 wrapper
│   │   ├── storage.js                   chrome.storage.sync helpers
│   │   └── ai-backend.js                optional AI backend client
│   ├── engine/
│   │   ├── scoring.js                   availability scoring
│   │   ├── governance.js                rules + comment builder
│   │   └── reply-templates.js           structured reply drafter
│   └── utils/
│       ├── parse-url.js                 GitLab URL → {project, kind, iid}
│       └── logger.js                    token-scrubbing console wrapper
└── mock/                                sample API responses (for screenshots / dev)
    ├── sample-issue.json
    ├── sample-notes.json
    └── sample-members.json
```

---

## Availability scoring (detail)

For each candidate the engine produces six sub-scores, all normalised to 0..1,
then weighted to a final 0..100:

| Sub-score | Weight | What it measures |
| --- | ---: | --- |
| Workload | 30% | Active issues + 0.5 × open MRs, saturating at 10. |
| Skill match | 25% | Overlap between ticket labels and labels the candidate has on their open + recent issues, weighted by frequency. |
| Priority fit | 15% | Critical tickets demand a lightly-loaded owner; high tickets less so; everything else gets a neutral score. |
| Overdue penalty | 15% | Each overdue ticket on the candidate subtracts; an overdue *critical* ticket forces this sub-score to 0. |
| Blocker penalty | 10% | Tickets in `blocked` / `status::blocked` / `needs-info` AND idle > 3 days. |
| Past ownership | 5% | How many similar (label-matching) tickets the candidate has previously closed. |

User status badge (independent of the score, used as a guard rail):

- **Available** — ≤ 3 active tickets
- **Busy** — 4–6 active tickets
- **Overloaded** — > 6 active tickets
- **Not recommended** — has an overdue critical ticket OR has been blocked > 3 days

`Not recommended` candidates are pushed to the bottom of the ranking regardless
of raw score.

---

## Governance rules

Every ticket must have:

- Assignee
- Time estimate
- Priority label (`priority::*`, `p0`-`p3`, or `severity::*`)
- Due date
- At least one human comment

Active tickets must be updated at least once every `staleThresholdDays`
working days (default `2`). The UI surfaces the actual gap as `last update X
working day(s) ago`.

Critical tickets (`critical`, `p0`, `priority::critical`, `severity::critical`)
additionally require text mentioning:

- RCA / Root cause
- Recovery plan / Mitigation
- Next update (time)
- Escalation owner

Vague updates are flagged when the most recent human comment matches phrases
like `working on it`, `checking`, `will update`, `done`, `in progress`, or is
3 words or fewer.

Merge requests must additionally have:

- A `Closes #<iid>` / `Resolves #<iid>` / `Related to #<iid>` reference
- At least one reviewer
- Test evidence in the description (mentions `test`, `coverage`, `qa`, `verified`, `screenshot`, `video`)
- A description of at least 80 chars

---

## Security

- **PAT scope.** Use the smallest scope that works (`api`). The extension never
  needs admin or sudo.
- **PAT storage.** The token is held in `chrome.storage.sync` and accessed only
  by the background service worker. It is never injected into page DOM, never
  written to logs, and never sent to any host other than the configured GitLab
  base URL.
- **Token scrubbing.** All errors and logs pass through `utils/logger.js`,
  which replaces the token with `***` before printing.
- **No remote code.** The Manifest V3 CSP disallows remote scripts; React is
  bundled at build time.
- **Mandatory confirmation.** `assignTicket` and `postGovernanceComment`
  require `confirmed: true` on the message, and the UI only sets that flag
  after the user clicks the orange confirm button in the banner.
- **Optional AI backend.** Off by default. When on, the payload is
  `{title, labels, dueDate, recentComments (last 5), timeStats}` — no PAT, no
  member directory, no full thread.

---

## GitLab APIs used

| Endpoint | Method | Used by |
| --- | --- | --- |
| `/user` | GET | Test connection |
| `/projects/:id` | GET | (available, not yet shown in UI) |
| `/projects/:id/issues/:iid` | GET, PUT | Analyze ticket, assign |
| `/projects/:id/issues/:iid/notes` | GET, POST | Read comments, post governance comment |
| `/projects/:id/issues/:iid/discussions` | GET | (available) |
| `/projects/:id/issues/:iid/time_stats` | GET | Effort spent / remaining |
| `/projects/:id/merge_requests/:iid` | GET | Analyze MR |
| `/projects/:id/merge_requests/:iid/notes` | GET, POST | Read MR comments, post |
| `/projects/:id/members/all` | GET | Candidate pool |
| `/issues?assignee_id=…&state=opened` | GET | Per-user workload |
| `/merge_requests?assignee_id=…&state=opened` | GET | Per-user workload |

---

## Development

```bash
npm run build      # one-shot build → dist/
npm run watch      # esbuild in watch mode
npm run clean
```

After making changes, click the **Reload** button on the extension card in
`chrome://extensions` to pick them up. Hard reload the GitLab tab so the new
content script runs.

### Mock data

`mock/` ships three small fixtures. They are not consumed by the extension at
runtime — they're there so you can develop the scoring / governance engines
against deterministic data, and so screenshots can use a known ticket. To
exercise the engines in a node REPL:

```js
import { checkIssueGovernance } from "./src/engine/governance.js";
import { scoreCandidate, bucketIssues } from "./src/engine/scoring.js";
import issue from "./mock/sample-issue.json" assert { type: "json" };
import notes from "./mock/sample-notes.json" assert { type: "json" };

console.log(checkIssueGovernance(issue, notes));
```

---

## Screenshots

(Placeholders — capture against a real GitLab instance once loaded.)

- **Sidebar / Analyze ticket** — health score badge, per-field checklist
- **Suggested assignees** — three candidate cards with score breakdown
- **Reply panel** — drafted structured reply, "Insert into GitLab" button
- **Governance comment** — preview before posting, confirmation banner

---

## Roadmap

- Inline RCA / recovery plan template insertion for critical issues
- Sprint-level view (multiple tickets at once)
- Configurable scoring weights in the settings popup
- "Skill profile" calibration from closed issues
- Optional Slack notification when a governance comment is posted

---

## License

Internal tool — distribute within your organisation. No external license set.
