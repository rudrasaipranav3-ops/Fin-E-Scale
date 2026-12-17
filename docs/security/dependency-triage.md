# Dependency Vulnerability Triage

Triage date: **2026-12-17** (Phase 7 production hardening).

No breaking `--force` upgrades were applied blindly. Runtime dependencies were
upgraded, transitive fixes were applied through lockfile updates, and the
remaining advisory chain was reviewed and explicitly deferred with rationale.

---

## Summary

| Surface | Before (`HEAD` lockfiles) | After | Status |
| --- | --- | --- | --- |
| Frontend (`frontend/`, all deps) | 33 (5 critical, 13 high, 15 moderate) | **0** (all severities) | Clean |
| Backend (`backend/`, all deps) | 12 (1 critical, 8 high, 3 moderate) | **4 high** (Prisma CLI/config chain) | Accepted/deferred, dev/build tooling only |
| Backend production-only (`npm audit --omit=dev`) | not recorded separately | 4 high (same Prisma chain via `@prisma/client` optional peer) | See rationale below |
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
| Express | `^5.0.0` -> `^5.3.0` (fixes `body-parser`/`proxy-addr` critical/high chain) |
| Multer | `^2.2.0` -> `^2.5.0` |
| Nodemailer | `^9.1.1` -> `^10.6.7` |
| Nodemon | `^3.1.0` -> `^3.1.11` (dev) |
| Sentry | Added `@sentry/node@11.27.0` (optional, lazy import) |
| Transitive updates | `npm audit fix` updated vulnerable transitive packages; lockfile updated |

Result: `npm audit` reports 4 high severity advisories, all in the Prisma
CLI/config dependency chain. All 22 backend integration tests pass.

### ML service

| Change | Details |
| --- | --- |
| Pillow | `12.2.0` -> `13.0.0` in `ml-service/requirements.txt` |

`pip-audit` initially reported 67 advisories against `pillow==12.2.0`
(fixes available in `12.3.0`/`13.0.0`). After upgrading to `13.0.0`:
`No known vulnerabilities found` for both `requirements.txt` and
`requirements-dev.txt`. ML tests pass (`3 passed`).

---

## Deferred Risk: Prisma CLI/Config Advisories

Residual `backend` audit output:

| Package | Severity | Advisory / Cause | Range |
| --- | --- | --- | --- |
| `prisma` | high | via `@prisma/config` | `6.13.0-dev.1 - 7.10.0 \|\| 7.11.0-dev.1 - 8.1.0-dev.4` |
| `@prisma/config` | high | via `deepmerge-ts`, `effect` | `>=6.13.0-dev.1` |
| `deepmerge-ts` | high | GHSA-ggr8-5vv4-36mx: stack exhaustion when merging recursive object graphs | `<8.0.0` |
| `effect` | high | GHSA-7589-6fvf-x4pw: ReDoS in `Schema.TemplateLiteral` compiled regex | `<=3.22.0` |

Why this is accepted/deferred for Phase 7:

- `prisma` is declared in `devDependencies` and is used by the Prisma CLI for
  `prisma generate`, `prisma migrate deploy`, and local tooling. It is not
  imported by the Express runtime. Runtime database access uses
  `@prisma/client`.
- `@prisma/client@6.19.3` declares `prisma` as an optional peer dependency, so
  the lockfile/audit graph still resolves the CLI and reports these packages
  even with `npm audit --omit=dev`. The vulnerable config/merge/effect packages
  are part of the CLI/config toolchain, not the request-serving code path.
- The advisories require attacker-controlled configuration/input to the Prisma
  CLI's config parsing or schema template handling. This repository only runs
  Prisma tooling against trusted repository files and CI/build environment
  variables (no user-supplied Prisma schema or config).
- The available remediation requires the Prisma 7 major upgrade, which has
  breaking changes to schema/config/client generation. Doing that in the same
  change as the production hardening and runtime upgrades would increase
  regression risk; it is tracked as a separate follow-up.

Mitigations in place:

- `backend/package-lock.json` is committed and CI uses `npm ci`.
- Prisma CLI is only run in trusted CI/build/deployment environments against
  repository-owned schema and migrations.
- Do not run `npm audit fix --force` (it would install the breaking Prisma
  major).
- Backend audit is reviewed before each release; frontend and ML jobs have
  clean audit gates in CI (see below).

Follow-up plan:

1. Schedule a dedicated Prisma 7 upgrade task (schema/config updates,
   `prisma generate`, migration compatibility, backend tests, full-stack E2E,
   and deployment verification).
2. Re-run `cd backend && npm audit` and remove this exception once the Prisma
   chain is on fixed versions.
3. Review new npm advisories monthly and immediately for critical/high alerts.
4. Ensure `@prisma/client` and `prisma` stay pinned to compatible versions in
   the lockfile.

---

## CI Gates and Local Verification

Added/maintained gates:

- **Frontend job**: `npm audit --audit-level=high` after `npm ci` (currently 0
  vulnerabilities).
- **ML job**: `python -m pip install pip-audit` followed by
  `python -m pip_audit -r requirements-dev.txt` (currently 0 vulnerabilities).
- **Backend job**: intentionally does not fail on the documented Prisma CLI
  advisories; the triage above is reviewed manually and documented here. The
  integration tests still run on the same upgraded dependency tree.

Python audit note: `requirements-dev.txt` includes `requirements.txt` plus
pytest/httpx, so the dev audit covers both runtime and test dependencies.

Do not add secrets or database dumps to audit reports, issues, or CI artifacts.
