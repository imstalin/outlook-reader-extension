# platform-bench hardening runbook

Internal ops guide for fork-tree sync (main product → customer).

## Status

Hardened for **pilot / controlled internal use**. Not a fully SLA-backed production platform yet, but the following controls are in place:

| Control | Behavior |
| --- | --- |
| Feature branch required | `fork-merge` refuses writes without `--branch` |
| Protected branches | Blocks `development`, `main`, `master`, `prod`, `production`, `release*` |
| Dirty worktree | Blocks uncommitted customer changes unless `--allow-dirty` |
| Main untouched | Snapshots main HEAD; fails if main changes mid-run |
| Noise filter | Skips empty files, denylist (`git`), oversized files |
| No overwrite / no delete | Safe-add only; diverged + customer-only preserved |
| Credential hygiene | Clone uses env token; strips credentials from `origin` |
| Tests | `npm test` covers classifier, noise, sanitize, overwrite refusal |

## Auth

```bash
export GITLAB_TOKEN='…'          # preferred
# or
export PLATFORM_BENCH_GIT_TOKEN='…'
```

Rules:

- Never commit tokens or put them in tracked URLs / config.
- Rotate the token if it was pasted into chat, tickets, or logs.
- Prefer short-lived project access tokens with `read_repository` (and `write_repository` only if you push from the same machine).

## Standard runbook

```bash
export GITLAB_TOKEN='…'
cd /path/to/bench-workspace

platform-bench init

platform-bench clone \
  --main https://gitlab.biw-services.com/phoenix/experiences/frontend/webapp.git \
  --customer-code lamborghini \
  --customer https://gitlab.biw-services.com/phoenix/clients/lamborghini.git \
  --branch development

platform-bench fork-diff lamborghini
platform-bench fork-report lamborghini
# Open: repos/lamborghini/reports/fork-sync-report.html

platform-bench fork-merge lamborghini --dry-run
platform-bench fork-merge lamborghini --branch feature/sync-from-webapp-$(date +%Y%m%d)

cd repos/lamborghini
git status
git add -p   # or add only the safe-add paths
git commit -m "chore: sync safe files from webapp"
# push + MR — do not push to development directly
```

## Manual merge ownership

Files in **Manual merge** are customer-specific. Delivery owns them:

1. Open HTML report side-by-side diffs.
2. Port main-product intent into the customer file without dropping customizations.
3. Leave customer-only assets (fonts, favicon, deploy yamls) alone.

## Escape hatches (use sparingly)

| Flag | When |
| --- | --- |
| `--dry-run` | Always first |
| `--allow-dirty` | Local WIP you intentionally keep |
| `--force` | Emergency only; bypasses branch/dirty guards |

## Rollback

`fork-merge` only **adds** files. To undo before commit:

```bash
cd repos/lamborghini
git status
git clean -fd -- path/to/added/file   # or discard untracked adds
# if already committed on the feature branch:
git revert <sha>   # or reset the feature branch (never force-push shared development)
```

Main product is never modified by these commands; no main rollback needed.

## Verification checklist (per customer sync)

- [ ] Token set via env only
- [ ] `fork-diff` reviewed; noise skips look correct
- [ ] HTML report reviewed for high-risk manual merges (`package.json`, `next.config.js`, CI, themes)
- [ ] `fork-merge --dry-run` matches expectations
- [ ] Applied on `feature/…`, not `development`
- [ ] Main repo `git status` still clean / unchanged
- [ ] Customer MR reviewed by delivery + core as needed

## Tests / CI

```bash
cd platform-bench
npm test
```

GitHub Actions workflow: `.github/workflows/platform-bench-ci.yml` (runs on changes under `platform-bench/`).

## Remaining gaps (not yet done)

- Assisted 3-way merge tooling for manual files
- Severity scoring / blast-radius ranking
- Fleet `status --all` across customers
- Signed releases / npm publish
- Full e2e against live GitLab in CI (needs secrets)
