# Dependency Vulnerability Triage

Triage date: **2026-12-17** (Phase 7 production hardening; updated for the
Phase 8 Prisma 7 upgrade).

No breaking `--force` upgrades were applied blindly. Runtime dependencies were
upgraded, transitive fixes were applied through lockfile updates, and the
remaining advisory chain from Phase 7 was resolved with a dedicated Prisma 7
upgrade in Phase 8.

---

## Summary

| Surface | Before (`HEAD` lockfiles) | After | Status |
| --- | --- | --- | --- |
| Frontend (`frontend/`, all deps) | 33 (5 critical, 13 high, 15 moderate) | **0** (all severities) | Clean |
| Backend (`backend/`, all deps) | 12 (1 critical, 8 high, 3 moderate) | **0** (all severities) | Clean |
| Backend production-only (`npm audit --omit=dev`) | not recorded separately | **0** (all severities) | Clean |
| ML service (`ml-service/`, `pip-audit`) | 67 advisories in `pillow==12.2.0` | **0** for `requirements.txt` and `requirements-dev.txt` | Clean |

Audit commands:

```powershell
cd frontend
npm audit
npm audit --omit=dev --audit-level=high

cd ../backend
npm audit
npm audit --omit=dev --audit-level=high

cd ../ml-service
.venv\Scripts\python.exe -m pip_audit -r requirements.txt
.venv\Scripts\python.exe -m pip_audit -r requirements-dev.txt
```

(`pip-audit` 2.10.1 was used locally; it is not added to service
`requirements*.txt` and is installed in CI for the audit step.)

---

## Changes Applied

### Frontend

| Change | Details |
| --- | --- |
| Next.js | `16.2.12` -> `16.5.2` (and `eslint-config-next` `16.2.12` -> `16.5.2`) |
| Node types | `@types/node` `^20` -> `^22.20.8` (matches CI Node 22) |
| Vitest | `^3.2.7` -> `^5.1.2` |
| shadcn CLI | `^4.16.1` -> `^4.24.1`, moved from `dependencies` to `devDependencies` |
| Sentry | Added `@sentry/nextjs@11.27.0` (optional, dynamic client import) |
| Transitive updates | `npm audit fix` updated vulnerable transitive packages; lockfile updated |

Result: `npm audit` and `npm audit --omit=dev` report `0 vulnerabilities`.
`npx tsc --noEmit`, `npm run lint`, unit tests (17), production build, public
Playwright tests, Lighthouse budgets, and full-stack E2E are part of the
verification run for the release.

### Backend

| Change | Details |
| --- | --- |
| Prisma ORM | `prisma`/`@prisma/client` `^6` -> `^7.10.1`, added `@prisma/adapter-pg@^7.10.1` |
| Prisma dependency `effect` | `overrides.effect` pinned to `3.22.6` (outside the advisory range) |
| Prisma dependency `deepmerge-ts` | Resolved to `8.0.2` by the Prisma 7 upgrade |
| Express | `^5.0.0` -> `^5.3.0` (fixes `body-parser`/`proxy-addr` critical/high chain) |
| Multer | `^2.2.0` -> `^2.5.0` |
| Nodemailer | `^9.1.1` -> `^10.6.7` |
| Nodemon | `^3.1.0` -> `^3.1.11` (dev) |
| Sentry | Added `@sentry/node@11.27.0` (optional, lazy import) |
| Transitive updates | `npm audit fix` updated vulnerable transitive packages; lockfile updated |

Result: `npm audit` and `npm audit --omit=dev` report `0 vulnerabilities`. All
backend integration tests pass.

### ML service

| Change | Details |
| --- | --- |
| Pillow | `12.2.0` -> `13.0.0` in `ml-service/requirements.txt` |

`pip-audit` initially reported 67 advisories against `pillow==12.2.0`
(fixes available in `12.3.0`/`13.0.0`). After upgrading to `13.0.0`:
`No known vulnerabilities found` for both `requirements.txt` and
`requirements-dev.txt`. ML tests pass (`3 passed`).

---

## Resolved Risk: Prisma CLI/Config Advisories

Phase 7 originally deferred four high advisories in the Prisma CLI/config
chain:

| Package | Severity | Advisory / Cause | Affected range |
| --- | --- | --- | --- |
| `prisma` | high | via `@prisma/config` | `6.13.0-dev.1 - 7.10.0 \|\| 7.11.0-dev.1 - 8.1.0-dev.4` |
| `@prisma/config` | high | via `deepmerge-ts`, `effect` | `>=6.13.0-dev.1` |
| `deepmerge-ts` | high | GHSA-ggr8-5vv4-36mx: stack exhaustion when merging recursive object graphs | `<8.0.0` |
| `effect` | high | GHSA-7589-6fvf-x4pw: ReDoS in `Schema.TemplateLiteral` compiled regex | `<=3.22.0` |

Resolution in Phase 8 (dedicated increment, verified separately from the
runtime upgrades):

- Upgraded `prisma`, `@prisma/client`, and the new `@prisma/adapter-pg` to
  `7.10.1`, resolving `prisma`/`@prisma/config` and pulling `deepmerge-ts`
  `8.0.2`.
- Pinned the transitive `effect` dependency to `3.22.6` through
  `backend/package.json` `overrides` to clear GHSA-7589-6fvf-x4pw.
- Removed the datasource `url` and `binaryTargets` from
  `backend/prisma/schema.prisma`; the CLI datasource URL remains in
  `backend/prisma.config.ts` (`dotenv/config` + `env("DATABASE_URL")`).
- Added `backend/src/lib/prisma-client.js`, which constructs
  `PrismaClient` with the `PrismaPg` driver adapter (`pool max 5`, 5-second
  connection timeout, 30-second idle timeout). Runtime code and all maintenance
  scripts use `createPrismaClient()` instead of `new PrismaClient()`.
- Added `npm audit --audit-level=high` to the backend CI job, matching the
  frontend and ML audit gates. The previous manual exception is removed.
- Verified locally: fresh `npm ci` (postinstall `prisma generate`),
  `prisma validate`, `prisma migrate deploy/status`, backend integration tests,
  `scripts/seed-e2e.js`, maintenance scripts, `npm audit` (0 vulnerabilities),
  encrypted backup smoke test, and read-only queries against production.

---

## CI Gates and Local Verification

Added/maintained gates:

- **Frontend job**: `npm audit --audit-level=high` after `npm ci` (currently 0
  vulnerabilities).
- **Backend job**: `npm audit --audit-level=high` after `npm ci` (currently 0
  vulnerabilities).
- **ML job**: `python -m pip install pip-audit` followed by
  `python -m pip_audit -r requirements-dev.txt` (currently 0 vulnerabilities).

Python audit note: `requirements-dev.txt` includes `requirements.txt` plus
pytest/httpx, so the dev audit covers both runtime and test dependencies.

Do not add secrets or database dumps to audit reports, issues, or CI artifacts.
