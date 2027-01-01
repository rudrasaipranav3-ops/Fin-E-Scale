# Dependency Vulnerability Triage

Triage date: **2026-12-17** (Phase 7 production hardening; updated for the
Phase 8 Prisma 7 upgrade, updated 2026-12-22 for newly published advisories
in Prisma's transitive `mysql2` dependency and Pillow, updated 2026-12-23
for the high-severity advisory in the frontend's transitive `es-toolkit`
dependency, and updated 2026-12-31 for the moderate `minimatch` advisory).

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

### 2026-12-22 advisories

| Surface | Advisory | Resolution |
| --- | --- | --- |
| Backend (`prisma` -> `mysql2`) | GHSA-f763-mv98-7rv9: `mysql2 <=3.24.6` SQL injection under `NO_BACKSLASH_ESCAPES`; Prisma `7.10.1` pinned `mysql2@3.24.4` and no fixed Prisma 7 release was available | Added `backend/package.json` override `"mysql2": "3.27.0"` and refreshed `backend/package-lock.json`; Prisma remains `7.10.1`, client generation and backend tests pass, and `npm audit --audit-level=high` reports 0 vulnerabilities |
| ML service (`pillow` via unused `matplotlib`) | GHSA-rr9w-vmjp-9cg9 / CVE-2026-137940: Pillow `<=13.0.0` `ImageMath` divide/modulo overflow crash; no fixed Pillow release was available | Removed the unused `matplotlib`/`pillow` plotting stack and their exclusive transitive pins (`contourpy`, `cycler`, `fonttools`, `kiwisolver`, `pyparsing`) from `ml-service/requirements.txt`; the FastAPI inference service only uses pandas/numpy/scikit-learn and has no image or chart code |

Audit results after remediation: backend `npm audit --audit-level=high` and
frontend `npm audit --audit-level=high` report 0 vulnerabilities;
`pip-audit -r requirements.txt` and `-r requirements-dev.txt` report no known
vulnerabilities, and ML tests pass in a clean virtual environment.

### 2026-12-23 advisory

| Surface | Advisory | Resolution |
| --- | --- | --- |
| Frontend (`recharts` -> `es-toolkit`) | GHSA-mc5p-3gj7-h877 (high): `es-toolkit >=1.26.0, <1.53.1` `compat` `template` compiles attacker-controlled options into executable source; `recharts@3.11.3` pinned `es-toolkit@1.50.0` | Dependabot PR #20 bumped the transitive `es-toolkit` from `1.50.0` to `1.54.0` in `frontend/package-lock.json`; merged as `5c034df`. Fresh `npm ci` and `npm audit --audit-level=high` report 0 vulnerabilities; typecheck, lint, 24/24 unit tests, production build, and 26/26 full-stack non-visual E2E pass |

### 2026-12-31 advisory

| Surface | Advisory | Resolution |
| --- | --- | --- |
| Backend and frontend (`minimatch`) | GHSA-p9q2-3w37-w9wr (moderate): superlinear compile-time CPU DoS in `mergeRows` via repeated `#mergeKeys` recomputation; affected `>=11.0.0, <11.0.25` (backend nodemon override `11.0.13`, frontend eslint/ts-morph/glob trees `11.0.13`/`11.0.18`) | Ran `npm audit fix` (no `--force`) in both lockfiles during Phase 26: `minimatch` resolved to `11.0.31`, with semver-compatible lockfile refreshes (`@sentry/node` and `@sentry/nextjs` `11.28.0` -> `11.30.0`, `ws` `8.23.3` -> `8.23.4`). `npm audit --audit-level=high` passes both surfaces with 0 high/critical vulnerabilities; once the Phase 26 lockfile update landed on `main`, Dependabot alerts #8/#9 and PRs #26/#27 were resolved/closed |
| Backend and frontend (`@sentry/bundler-plugins` -> `glob@14.0.9`) | GHSA-ph72-6qx5-m2gq (moderate) and GHSA-w4g8-mp59-hhc3 (low): `glob` child-ignore pattern handling; affected `9.2.0 - 15.0.13` | No non-breaking fix is available: `npm audit fix --force` would downgrade Sentry to 10.x, a breaking change that is not applied. The remaining advisories are below the high/critical CI audit gate and are build-time tooling paths; Dependabot tracks them as open alerts #11-#14 across the backend and frontend lockfiles. Revisit when `@sentry/bundler-plugins` ships a patched `glob` range |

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

## Dependabot Update Triage (Phase 8)

Dependabot version updates, alerts, and security updates are enabled for
`frontend/`, `backend/`, `ml-service/`, and GitHub Actions. After the
2026-12-17 update cycle:

| Update | Outcome |
| --- | --- |
| #1 GitHub Actions group | Merged: `actions/checkout`, `actions/setup-node`, `actions/upload-artifact` `v4` -> `v7` |
| #2 backend `nodemon` | Merged: `3.1.11` -> `3.1.14` (dev). Nodemon 3.1.14 pulls `minimatch` `^10.2.1`, which became subject to two moderate advisories (Dependabot alerts #3 and #4). Added the backend override `"minimatch": "^11.0.8"` (resolves to `11.0.13`), which is API-compatible with nodemon's CommonJS `{ minimatch }` import and requires Node 20/22+, matching CI; verified `npm audit` 0 and 28/28 backend tests |
| #3 backend `dotenv` | Merged: `17.4.2` -> `18.0.10`; reviewed 18.0 breaking changes (removed `.env.vault`, preload flag, `dotenv_config_*`, decrypt) and confirmed the repository only uses `import "dotenv/config"` |
| #6 ML minor/patch group | Merged: FastAPI `0.168.0`, pandas `3.1.2`, numpy `2.5.5`, scikit-learn `1.10.0`, and related minor/patch updates |
| #8 frontend minor/patch group | Merged: React `19.3.1`, Radix UI, Three.js, Recharts, and related minor/patch updates |
| #7 ML `python-dateutil` | Applied: `2.9.0.post0` -> `4.0.0` (requires Python >=3.11; CI uses Python 3.13). No direct `dateutil`/`isoparse` usage was found, and `tzdata` was already pinned. Removed the now-orphan `six` pin; `pip check`, 3/3 ML tests, pandas import, and `pip_audit` passed |
| #10 / #12 unused frontend dependencies | Closed by cleanup: removed unused `tailwind-variants`, `bcryptjs`, and `@types/bcryptjs` from `frontend/package.json`/lockfile (also removed unused direct `@radix-ui/react-slot`; `radix-ui` still supplies `Slot`); frontend lint, 17/17 unit tests, production build, and `npm audit` 0 passed |
| #4 / #5 Prisma 7 PRs | Closed as superseded by #13 (merged as `bad2122`) |

Closed major updates (intentionally not merged):

| PR | Package | Reason |
| --- | --- | --- |
| #9 | `@types/node` `22.20.8` -> `26.6.12` | CI uses Node 22; `@types/node` 26 describes Node 26 APIs that are not guaranteed at runtime. The PR passed CI, but the types would drift ahead of the CI runtime; revisit with a coordinated Node runtime upgrade |
| #11 | `eslint` `9.39.5` -> `10.17.0` | The PR passed CI, but the bundled `eslint-plugin-import` 2.32.0, `eslint-plugin-jsx-a11y` 6.10.2, and `eslint-plugin-react` 7.37.5 still declare peer `eslint` up to `^9` (npm emits ERESOLVE override warnings). Defer until those plugins declare ESLint 10 support |

No major upgrade was merged without reviewing its breaking changes. All
merged updates passed the full CI matrix (frontend, backend, full-stack E2E,
Lighthouse, ML) and audit gates.

---

## Dependabot Update Triage (2026-12-22 Cycle)

Reviewed before starting Phase 15. The weekly Monday schedule opened five
version-update PRs; none was security-driven (all alerts remained at 0):

| Update | Outcome |
| --- | --- |
| #14 backend `@sentry/node` | Merged: `11.27.0` -> `11.28.0` (minor/patch). Merge commit `6fbabf7` |
| #16 frontend minor/patch group | Merged: `@sentry/nextjs` `11.28.0`, `next` `16.5.3`, `radix-ui` `1.9.1`, `lucide-react` `1.94.0`, `lenis` `1.3.31`, `tw-animate-css` `1.5.0`, `@lhci/cli` `0.18.0`, `@playwright/test` `1.66.1`, `eslint-config-next` `16.5.3`. Verified mergeable with passing checks; merge commit `051f91d` |
| #19 ML minor/patch group | Merged: `fastapi` `0.168.3`, `starlette` `1.11.1`, `uvicorn` `0.58.0`. The Pillow/matplotlib removal from the advisory remediation was retained. Merge commit `2ed1d96` |

Deferred major updates (not merged, kept open):

| PR | Package | Reason |
| --- | --- | --- |
| #17 | `motion` `12.43.0` -> `15.0.3` | Major version jump across the dashboard animation library; requires a dedicated migration/review of `motion/react` imports and animation APIs rather than bundling into the Phase 15 release. Defer to a standalone compatibility pass |
| #18 | `typescript` `5.9.3` -> `7.1.2` | Major compiler jump; CI Frontend, E2E, Lighthouse checks fail on the PR. Defer until the toolchain (`next`/ESLint/type definitions) is validated against TypeScript 7 and failures are resolved intentionally |

The merged minor/patch updates were re-verified locally on `2ed1d96` with fresh
`npm ci` installs, backend integration tests, frontend typecheck/lint/unit/
production build, ML clean-environment tests/audit, and full-stack E2E as part
of Phase 15 verification. No `--force` upgrade was applied.

---

## Dependabot Security Update (2026-12-23)

Dependabot alert #7 (high, GHSA-mc5p-3gj7-h877) flagged the transitive
`es-toolkit@1.50.0` pulled in by `recharts@3.11.3`; the fixed version is
`1.53.1`. PR #20 bumped `es-toolkit` to `1.54.0` as a lockfile-only change and
passed all PR checks:

- CI run `51225180308` - all 5 jobs success
- CodeQL run `51225180319` - success
- Dependency review run `51225180291` - success

Merged as `5c034dfa551d8cac0a774f34b88643a0196ab64c` (base `95da2cc`, the
Phase 16 implementation commit). Re-verified on `5c034df`: fresh `npm ci`,
`npm audit --audit-level=high` 0 vulnerabilities, `npx tsc --noEmit`, lint,
24/24 unit tests, production build, 26/26 full-stack non-visual E2E, CI run
`51247849628` (5/5 jobs), CodeQL run `51247849682`, production release/health/
ready matched `5c034df`, manual smoke run `51248968816`, and manual uptime run
`51248971862`. Open Dependabot alerts returned to 0.

---

## CI Gates and Local Verification

Added/maintained gates:

- **Frontend job**: `npm audit --audit-level=high` after `npm ci` (passes with
  0 high/critical vulnerabilities; moderate `glob` advisories via
  `@sentry/bundler-plugins` remain below the gate).
- **Backend job**: `npm audit --audit-level=high` after `npm ci` (passes with
  0 high/critical vulnerabilities; moderate `glob` advisories via
  `@sentry/bundler-plugins` remain below the gate).
- **ML job**: `python -m pip install pip-audit` followed by
  `python -m pip_audit -r requirements-dev.txt` (currently 0 vulnerabilities).

Python audit note: `requirements-dev.txt` includes `requirements.txt` plus
pytest/httpx, so the dev audit covers both runtime and test dependencies.

Do not add secrets or database dumps to audit reports, issues, or CI artifacts.
