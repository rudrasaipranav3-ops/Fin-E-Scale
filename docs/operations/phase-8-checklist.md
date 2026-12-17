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
| Dependabot version updates (npm frontend/backend, pip, GitHub Actions) | In progress | `.github/dependabot.yml`; enable vulnerability alerts/security fixes |
| CodeQL static analysis (JS/TS + Python) | In progress | `.github/workflows/codeql.yml` on push/PR/weekly |
| Dependency review on pull requests | In progress | `.github/workflows/dependency-review.yml` (fails high+) |
| Secret handling and rotation documentation | Done | `docs/security/secret-management.md`; leak checks in docs |
| Automated encrypted logical backups | In progress | `scripts/ops/backup-database.mjs`, `decrypt-backup.mjs`, `.github/workflows/backup.yml`; tested locally; awaiting `BACKUP_ENCRYPTION_KEY` secret |
| Daily authenticated production smoke test | In progress | `.github/workflows/smoke.yml` scheduled at 06:00 UTC |
| Scheduled uptime checks + failure webhook hook | Done | `.github/workflows/uptime.yml` every 15 min; `UPTIME_BASE_URL` set; webhook blocked on channel URL |
| Lightweight load baseline | Done | `scripts/ops/load-test.mjs`; results in `docs/operations/performance-baseline.md` |
| Incident response runbook | Done | `docs/operations/incident-response.md` |
| Prisma 7 upgrade for deferred CLI/config advisories | Pending next increment | Target `prisma@7.10.1` + `@prisma/client@7.10.1`; verify schema/config/client output and full CI |
| Long-term object-storage backup adapter | Deferred | GitHub artifact retention is 30 days; add S3-compatible storage when credentials/bucket exist |

### Exit criteria

- [ ] Exposed production DB password rotated; Vercel and GitHub backup secrets
      updated; old password rejected
- [ ] `/api/health`, `/api/ready`, production smoke, and uptime pass on the new
      release
- [ ] CodeQL, CI, dependency review enabled and passing on `main`
- [ ] Manual `Production backup` workflow run uploads encrypted artifact +
      manifest; local decrypt/restore of that artifact succeeds
- [ ] Prisma 7 upgrade merged with frontend/backend/fullstack/lighthouse/ml CI
      green, or documented with new evidence
- [ ] Phase 8A items completed when external credentials are supplied
