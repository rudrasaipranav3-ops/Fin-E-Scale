# Phase 8 — Production Operations Completion & Platform Security

Started 2026-12-17. Scope and status are tracked here; update this file as
items complete or are explicitly deferred.

Related documents:

- [`docs/security/secret-management.md`](../security/secret-management.md)
- [`docs/security/dependency-triage.md`](../security/dependency-triage.md)
- [`docs/operations/monitoring.md`](./monitoring.md)
- [`docs/operations/backup-restore.md`](./backup-restore.md)
- [`docs/operations/incident-response.md`](./incident-response.md)
- [`docs/operations/performance-baseline.md`](./performance-baseline.md)

---

## 8A. External observability and provider controls (blocked on credentials)

| Item | Status | Needed to complete |
| --- | --- | --- |
| Enable Sentry DSNs and verify controlled error + source maps | Blocked | Sentry DSNs, org/project slugs, auth token, and Vercel CLI login or dashboard access |
| Configure failure webhook (`ALERT_WEBHOOK_URL`) | Blocked | Slack/Discord/generic webhook URL (and optional `ALERT_WEBHOOK_FORMAT`) |
| Verify Prisma Postgres automated backups/PITR | Blocked | Prisma Console/API access; run provider restore to a new branch/instance |

The code and workflows for all three items are already implemented and inert
until credentials are provided.

---

## 8B. Platform security and operations (unblocked work)

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Remove tracked production `.env` from public repository | Done | Commit `2ffac7b`; `.env.example` added; rotation still required (see below) |
| Rotate exposed production DB credentials | **Open — urgent** | Prisma Console access required; follow `docs/security/secret-management.md` |
| Dependabot version updates (npm frontend/backend, pip, GitHub Actions) | Done | `.github/dependabot.yml` active; alerts and security updates enabled; safe updates #1, #2, #3, #6, #8 merged; #7 applied (`python-dateutil` `4.0.0`, removed orphan `six`); minimatch alerts #3/#4 resolved via backend override `minimatch@^11.0.8` (`11.0.13`), backend audit 0; unused frontend deps removed closing #10/#12; #9 (`@types/node` 26 vs Node 22 CI runtime) and #11 (`eslint` 10 pending plugin peer support) closed with rationale in `docs/security/dependency-triage.md` |
| CodeQL static analysis (JS/TS + Python) | Done | `.github/workflows/codeql.yml` active; alerts #14/#15/#17 fixed in code, #16 (`cookieParser` CSRF query) dismissed as false positive with documented CORS + Origin/Referer + `SameSite=Lax` rationale; 0 open alerts |
| Dependency review on pull requests | Done | `.github/workflows/dependency-review.yml` fails on high+ advisories; passing on Dependabot and feature pull requests |
| Secret handling and rotation documentation | Done | `docs/security/secret-management.md`; leak checks in docs |
| Automated encrypted logical backups | Done | Secrets configured; manual production run `49997055650` uploaded encrypted artifact `production-db-backup-49997055650` (`382,430` bytes) + 140-entry manifest; decrypt/restore verified 17 tables, 32 foreign keys, 11 migrations, 12,281 rows; evidence in `docs/operations/backup-restore.md`. GitHub artifact retention is 30 days |
| Daily authenticated production smoke test | Done | `.github/workflows/smoke.yml` configured for 06:00 UTC and manual dispatch; manual production smoke dispatch passed 10/10 including the authenticated flow on `d8f6c27`, and a cold `/api/ready` probe after more than an hour idle returned 200 in 7.4 s on 2026-12-19; the first scheduled run (2026-12-18 12:00 UTC, delayed from 06:00 UTC) failed only on `/api/ready` due to the ML cold-start timeout, addressed by bounded readiness retries (`1bc328a`, extended to 25 s in `d8f6c27`) and lazy-loading heavy ML libraries for fast `/health` cold starts (`afb0f04`); scheduled re-runs remain subject to GitHub's delayed scheduler (see `docs/operations/monitoring.md`) |
| Scheduled uptime checks + failure webhook hook | Done | `.github/workflows/uptime.yml` configured every 15 min; `UPTIME_BASE_URL` set; manual production uptime dispatch passed 3/3 on `d8f6c27`, and a cold `/api/ready` probe after more than an hour idle returned 200 in 7.4 s on 2026-12-19; scheduled runs now fire but are heavily delayed and initially failed only on `/api/ready` due to the ML cold-start timeout, addressed by the readiness retry and ML lazy-import fixes; webhook blocked on channel URL (see `docs/operations/monitoring.md`) |
| Lightweight load baseline | Done | `scripts/ops/load-test.mjs`; results in `docs/operations/performance-baseline.md` |
| Incident response runbook | Done | `docs/operations/incident-response.md` |
| Prisma 7 upgrade for deferred CLI/config advisories | Done | PR #13 merged as `bad2122`; `prisma`/`@prisma/client`/`@prisma/adapter-pg` `7.10.1`; CI 5/5 and production release verified; all audits 0; details in `docs/security/dependency-triage.md` |
| Long-term object-storage backup adapter | Deferred | GitHub artifact retention is 30 days; add S3-compatible storage when credentials/bucket exist |

### Exit criteria

- [ ] Exposed production DB password rotated; Vercel and GitHub backup secrets
      updated; old password rejected
- [x] `/api/health`, `/api/ready`, production smoke, and uptime pass on the new
      release
- [x] CodeQL, CI, dependency review enabled and passing on `main`
- [x] Manual `Production backup` workflow run uploads encrypted artifact +
      manifest; local decrypt/restore of that artifact succeeds
- [x] Prisma 7 upgrade merged with frontend/backend/fullstack/lighthouse/ml CI
      green, or documented with new evidence
- [ ] Phase 8A items completed when external credentials are supplied

### Phase 8 closeout (2026-12-19)

All unblocked Phase 8B work is complete on `main`: CI 5/5 and CodeQL pass,
production `/api/health` and `/api/ready` return 200, manual production smoke
(10/10) and uptime (3/3) dispatches pass, and there are 0 open
CodeQL/Dependabot alerts and 0 open PRs. The ML cold-start readiness fix was
verified with a cold `/api/ready` probe after more than an hour idle (200 in
7.4 s on `d8f6c27`).

Remaining open items are external/provider-gated or explicitly deferred:

- **Urgent:** rotate the exposed production Prisma Postgres credentials and
  update Vercel, local, and backup secrets (`docs/security/secret-management.md`).
- Phase 8A: Sentry DSN/source-map verification, `ALERT_WEBHOOK_URL`, and
  Prisma Postgres backup/PITR verification require provider credentials or
  console access.
- Git-history purge of the removed root `.env`: deferred; rotation is the
  mandatory mitigation (decision recorded in
  `docs/security/secret-management.md`).
- Long-term object-storage backup adapter: deferred until bucket/credentials
  exist.
- Scheduled workflow re-runs remain subject to GitHub's delayed dispatcher;
  manual dispatches and the cold readiness probe pass.
