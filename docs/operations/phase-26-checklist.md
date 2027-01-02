# Phase 26 - Self-Service Account Data Export Checklist

Started 2026-12-30. Scope and verification are tracked here.

Related documents:

- [`README.md`](../../README.md) - feature, API, testing, and phase status overview
- [`docs/operations/phase-25-checklist.md`](./phase-25-checklist.md) - prior release and carried-forward deferred items
- [`docs/security/rbac.md`](../security/rbac.md) - authorization, account-export, and session policy
- [`docs/security/dependency-triage.md`](../security/dependency-triage.md) - dependency advisory triage and audit gates
- [`docs/security/secret-management.md`](../security/secret-management.md) - credential rotation and secret-handling rules
- [`docs/operations/monitoring.md`](./monitoring.md) - Sentry, alert webhook, smoke, and uptime setup
- [`docs/operations/backup-restore.md`](./backup-restore.md) - encrypted logical backups and provider PITR verification

---

## 26A. Implementation

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Backend export service | Done | `backend/src/services/account-export.service.js` defines `ACCOUNT_EXPORT_FORMAT_VERSION = 1`, explicit frozen `select` maps for the account, settings, datasets, customers, products, orders with items, analytics results, and notifications, and a single repeatable-read Prisma array transaction. Every top-level query is scoped by `where: { userId }`; order items and market-basket rules are nested under owned orders/analyses. Ownership fields such as `userId` are omitted, and `passwordHash` and `PasswordResetOtp` records/tokens are never selected. `buildAccountExport` returns `null` for a missing/blank user id or vanished account; `buildAccountExportFilename` derives the UTC-dated `.json` filename from the same timestamp as `exportedAt` |
| Backend route and controller | Done | `backend/src/routes/auth.routes.js` adds `GET /api/auth/account/export` behind `authenticate` and `authRateLimiter`. `exportOwnAccount` in `backend/src/controllers/auth.controller.js` returns `401` with `success: false`, `authenticated: false`, and `"Authentication required."` for unauthenticated or vanished accounts (clearing both session cookies on the vanished-account path), sets `Cache-Control: no-store`, `Pragma: no-cache`, `Content-Disposition: attachment; filename="fin-e-scale-account-export-YYYY-MM-DD.json"`, and `Content-Type: application/json; charset=utf-8`, sends the JSON snapshot with `200`, logs `auth.account.exported` with only `userId` and `requestId`, and maps failures to a safe `500` without database details |
| API index and CORS | Done | `backend/src/app.js` advertises `authentication.exportAccountData: "GET /api/auth/account/export"` and adds `exposedHeaders: ["Content-Disposition"]` to the existing CORS allow-list configuration so the browser can read the attachment filename |
| Frontend download utility and unit tests | Done | `frontend/src/utils/account-export.ts` parses quoted/unquoted `Content-Disposition` filenames, accepts only safe plain `.json` basenames, and falls back to `fin-e-scale-account-export.json`. `frontend/src/utils/account-export.test.ts` covers quoted/unquoted parsing, missing/blank headers, unsafe paths, non-JSON names, and malformed values (4 tests) |
| Settings UI | Done | `frontend/src/app/settings/page.tsx` adds an always-visible **Account Data Export** card for every signed-in user. The **Export account data** button shows a disabled/`aria-busy` **Exporting...** state, sends a cookie-authenticated `cache: "no-store"` request, guards against stale/unmounted requests with an abort controller and request id, redirects to `/auth` on `401`, announces errors in an alert and success in a status message, downloads the JSON blob using the sanitized server filename, revokes the object URL, keeps muted copy at `/60` contrast, and aligns visible and accessible button names |
| Public theme hydration fix | Done | Local public-E2E verification exposed a race where an OS color-scheme change between the pre-paint theme script and React hydration left the live scheme stale. `frontend/src/components/theme/theme-provider.tsx` now reconciles the current `matchMedia` value when the `system` listener attaches; the unchanged public system-theme test passes |
| Backend integration coverage | Done | `backend/tests/api.test.js` adds the `self-service account data export` suite (3 tests): unauthenticated `401` plus `null` for missing/unknown users; `200` headers/filename/`formatVersion`/`exportedAt` plus owned settings, dataset, customer, product, order/item, analytics (including market-basket rules), forecast, and notification payloads; and exclusion of password hashes, reset OTP hashes/records, and another account's IDs/email/data. A second account verifies isolation, `null` settings, and empty collections. The API index assertion includes the new route |
| Full-stack and accessibility coverage | Done | `frontend/e2e-fullstack/account-export.spec.ts` adds 3 tests against the seeded real API: end-to-end download filename/JSON contents/exclusions/headers/status, disabled **Exporting...** state plus recoverable error alert with accessible-name checks, and unauthenticated API `401` plus UI redirect to `/auth`. `frontend/e2e-fullstack/accessibility.spec.ts` adds both-theme axe scans of the standard-user Settings page with the Account Data Export card |
| Full-stack test rate-limit isolation | Done | First Phase 26 CI run (`CI #114`) failed only the full-stack visual spec with `429` because the expanded 38-test suite shares one loopback IP and crossed the production `600` requests/15 min global API limit. `frontend/playwright.fullstack.config.ts` now sets `API_RATE_LIMIT`, `AUTH_RATE_LIMIT`, and `LOGIN_RATE_LIMIT` to `10000` for the Playwright-started backend only; production defaults are unchanged and documented in `README.md` |
| Documentation | Done | `README.md`, `docs/security/rbac.md`, `docs/security/dependency-triage.md`, `backend/.env.example` (aligns email variables with the `MAIL_*` names read by `backend/src/lib/email.js`), and this checklist |
| Schema and secrets | Done | No database schema change or migration is required, and no new secrets or environment variables are required for Phase 26. Production migrations remain manual (`npx prisma migrate deploy`) |

---

## 26B. Local Verification (2026-12-31)

| Check | Result |
| --- | --- |
| Backend integration tests (`npm test`) | 66/66 pass in 14 suites, including all 3 self-service account export cases and the repeatable-read export transaction |
| Backend dependency audit (`npm audit --audit-level=high`) | Pass (0 high/critical vulnerabilities). `npm audit fix` resolved the moderate `minimatch` advisory (`11.0.13` -> `11.0.31`) with semver-compatible lockfile refreshes; 3 moderate `glob` advisories remain in `@sentry/bundler-plugins` with no non-breaking fix and are documented in `docs/security/dependency-triage.md` |
| Frontend typecheck (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | Pass |
| Frontend unit tests (`npm run test:unit`) | 53/53 pass in 6 files (account-export 4, forecast 17, dashboard preferences 7, forecast series 7, notification preferences 7, theme preference 11) |
| Frontend production build (`npm run build` with `NEXT_PUBLIC_API_URL=http://localhost:5001`, `JWT_SECRET=ci-build-placeholder`, `APP_RELEASE=phase26-local`) | Pass (Next.js 16.5.3 Turbopack production build, all 8 pages statically rendered; static-build/CSP setup unchanged) |
| Frontend dependency audit (`npm audit --audit-level=high`) | Pass (0 high/critical vulnerabilities). The same `npm audit fix` lockfile refresh resolved the moderate `minimatch` advisory; 5 moderate `glob` advisories remain in `@sentry/bundler-plugins` with no non-breaking fix and are documented in `docs/security/dependency-triage.md` |
| ML service clean-environment tests and audit | Clean temporary virtual environment installed from `requirements.txt` and `requirements-dev.txt` plus `pip-audit`: both `pip-audit -r` runs report `No known vulnerabilities found`; `pytest` 4/4 pass; temporary environment removed |
| Full-stack non-visual E2E (`accessibility`, `account-export`, `admin`, `authenticated`, `keyboard`, `monitoring`, `notifications`, `preferences`, `security`) | 36/36 pass with retries disabled against the rebuilt production frontend, seeded backend, and ML stub: accessibility 6/6 (including both standard-user Settings/Account Data Export scans), account-export 3/3, admin 4/4, authenticated 6/6, keyboard 3/3, monitoring 4/4, notifications 5/5, preferences 3/3, security 2/2 |
| Public non-visual E2E (`public.spec.ts`, `accessibility.spec.ts`) | 19/19 pass with retries disabled: accessibility 8/8, public 11/11, including the unchanged live `system` color-scheme check after the ThemeProvider hydration reconciliation fix |
| Visual snapshots | The full-stack visual spec was not run locally on Windows, and no Windows snapshots were generated or committed; committed baselines are Linux-only and CI verifies them |
| Working tree hygiene | Generated Playwright reports and results (`frontend/playwright-report`, `frontend/playwright-report-fullstack`, `frontend/test-results`) removed; `frontend/AGENTS.md` unchanged; 0-byte untracked `recommendation-log.json` left untouched and unstaged; no `.env` file or secret staged |

---

## 26C. Release Verification (2027-01-01)

| Check | Result |
| --- | --- |
| Commit pushed to `main` | Done - final implementation commit `cd74c124f84ed46afa2e78d573a75cdce301df78` (`test: raise full-stack E2E rate limits`), following feature commit `0ee53152f3dc2e997ee372c788be2f90191254e2` (`feat: apply Phase 26 self-service account data export`). The final implementation commit is the verified production release; this evidence update lands in a follow-up docs-only commit that carries identical application code |
| GitHub Actions CI (`frontend`, `backend`, `full-stack-e2e`, `lighthouse`, `ml`) | Success on `cd74c12` - run `53104376838` (CI #118), 5/5 jobs green (`Frontend typecheck, build, lint, test`, `Backend integration tests`, `Full-stack authenticated E2E`, `Lighthouse performance budgets`, `ML service tests`). The initial Phase 26 run (CI #114, `53103419953`) failed only the full-stack visual spec with `429` after the expanded 38-test suite crossed the production 600-request/15 min API limit from one loopback IP; `cd74c12` raises the Playwright-started backend's rate limits so the suite is deterministic |
| CodeQL status | Success - run `53104376834` (CodeQL #107) on `cd74c12` (`Analyze (javascript-typescript)` and `Analyze (python)`), with 0 open CodeQL alerts |
| Open CodeQL / Dependabot alerts and open PRs | 0 open CodeQL alerts. 4 open Dependabot alerts (#11-#14) for the known `glob@14.0.9` transitive path under `@sentry/bundler-plugins` (2 moderate GHSA-ph72-6qx5-m2gq, 2 low GHSA-w4g8-mp59-hhc3) with no non-breaking fix; below the high/critical CI audit gate and documented in `docs/security/dependency-triage.md`. The `minimatch` alerts #8/#9 and PRs #26/#27 are resolved/closed. Open PRs: deferred majors #17 (`motion` 12 -> 15), #18 (`typescript` 5.9 -> 7.1), #23 (`nodemailer` 10 -> 11), #25 (`prisma` 7 -> 8), plus grouped/minor PRs #22 (ML), #29 (backend), and #30 (frontend) |
| Vercel production release | Frontend `X-Release` and `app-release` meta tag `cd74c124f84ed46afa2e78d573a75cdce301df78`; `/api/health` and `/api/ready` JSON `release` match |
| Production static routes and CSP | `/`, `/auth`, `/explore`, `/dashboard`, and `/settings` return 200 with matching `X-Release` and `app-release` meta; CSP keeps static-build-compatible `script-src 'self' 'unsafe-inline'` with no `'unsafe-eval'`; rendered HTML still includes the allowlisted `theme_preference` pre-paint bootstrap and `prefers-color-scheme` resolution |
| Production `/api/health` and `/api/ready` | `/api/health` 200 (`status=OK`, PostgreSQL connected, release matches); `/api/ready` 200 (`status=READY`, database + ML service true, release matches) |
| Production unauthenticated export protection and CORS | `GET /api/auth/account/export` returns `401` with `success: false`, `authenticated: false`, and `"Authentication required."`; the response exposes `Access-Control-Expose-Headers: Content-Disposition`, and an `OPTIONS` preflight from `https://fin-e-scale.vercel.app` returns `204` with `Access-Control-Allow-Origin` and `Access-Control-Expose-Headers: Content-Disposition` |
| Production smoke test | Local `node scripts/ops/smoke-test.mjs --base-url https://fin-e-scale.vercel.app` passed 6/6 public checks with 1 optional authenticated check skipped (no local smoke credentials), release `cd74c12`; manual `Production smoke test` workflow #53 (`53104980001`) success on `cd74c12` with 10/10 checks passed including authenticated login, `/api/auth/me`, dashboard summary, and logout |
| Production manual uptime workflow | Success - run `53104982136` (Uptime monitoring #102) on `cd74c12` |
| Scheduled workflow recheck | Latest observed scheduled uptime success #97 on `cc2a0ce` (observed before this release deployment) |
| Working tree clean except untouched `recommendation-log.json` | Confirmed before the evidence commit; `recommendation-log.json` remains untracked and untouched (0 bytes) |

---

## 26D. Operator Console Updates (Vercel and GitHub)

These are the exact console-side updates for deploying Phase 26 and closing the
remaining credential/platform items. Never paste secret values into source
files, chat, logs, or documentation. Phase 26 itself requires **no new Vercel
environment variables and no new GitHub secrets**.

### 1. Deploy and verify Phase 26 (no secret changes required)

Vercel:

1. Open the Fin E-Scale project in the Vercel dashboard and confirm the latest
   production deployment is the `main` commit containing Phase 26; all three
   services (`frontend`, `backend`, `ml`) should build and deploy from the same
   commit SHA.
2. In the **frontend** Production environment variables, leave
   `NEXT_PUBLIC_API_URL` **unset** so the browser uses the same-origin `/api`
   rewrite, and leave `APP_RELEASE` unset so `VERCEL_GIT_COMMIT_SHA` supplies
   the release identifier. Adding or changing any `NEXT_PUBLIC_*` variable
   requires a new frontend deployment.
3. Confirm the **backend** Production variables include `DATABASE_URL`,
   `JWT_SECRET`, `FRONTEND_URL=https://fin-e-scale.vercel.app`, and the email
   variables actually read by `backend/src/lib/email.js`:
   `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASS`, `MAIL_FROM`. Rename any
   stale `SMTP_*` entries to these `MAIL_*` names so password-reset email works.
   `ML_SERVICE_URL` is supplied by the `vercel.json` service binding; do not set
   it manually.
4. No database migration is needed for Phase 26.
5. Verify the production alias (never the private per-deployment URL):
   `X-Release` and `<meta name="app-release">` on `/`, `/auth`, `/explore`,
   `/dashboard`, and `/settings` must match the latest `main` SHA, and
   `/api/health` and `/api/ready` JSON `release` values must match it as well.

GitHub:

1. No new repository secret or variable is needed for Phase 26. Current
   repository configuration (observed 2027-01-01): secrets
   `BACKUP_ENCRYPTION_KEY`, `PROD_DATABASE_URL`, `SMOKE_EMAIL`,
   `SMOKE_PASSWORD`; variable `UPTIME_BASE_URL=https://fin-e-scale.vercel.app`.
   `UPTIME_ML_URL` stays unset because the ML service is an internal binding.
2. Open **Actions** and confirm the push to `main` runs `CI` to 5/5 green
   (`Frontend typecheck, build, lint, test`, `Backend integration tests`,
   `Full-stack authenticated E2E`, `Lighthouse performance budgets`, `ML
   service tests`) and `CodeQL` succeeds.
3. Open **Security -> Code scanning** and confirm 0 open CodeQL alerts. Check
   **Security -> Dependabot alerts** as well: the four remaining open alerts
   (#11-#14) are the moderate/low transitive `glob` advisories under
   `@sentry/bundler-plugins` with no non-breaking fix, documented in
   `docs/security/dependency-triage.md`. The `minimatch` alerts #8/#9 and
   PRs #26/#27 were resolved when the Phase 26 lockfile update landed.
4. After the deployment is verified, run **Actions -> Production smoke test ->
   Run workflow** on `main`, then **Actions -> Uptime monitoring -> Run
   workflow**, and confirm both succeed. No credentials need to be copied into
   these dispatches because `SMOKE_EMAIL`/`SMOKE_PASSWORD` and
   `UPTIME_BASE_URL` are already configured.

### 2. Urgent: rotate the exposed Prisma Postgres production credentials

The root `.env` was previously public in git history; rotation is mandatory
(see `docs/security/secret-management.md`).

Prisma Console:

1. Open the production Prisma Postgres database and rotate the password for
   the production user (or create a replacement user/credential with equivalent
   privileges, then retire the old one). Record the new connection string only
   in a password manager/secret store.

Vercel (backend service, Production):

1. Update `DATABASE_URL` (and any legacy `POSTGRES_URL`/`PRISMA_DATABASE_URL`
   aliases still present on the backend service) to the new credential.
2. Save the changes and redeploy the backend so the new environment is loaded.
3. Confirm `/api/health` reports PostgreSQL connected, `/api/ready` is ready,
   and the production smoke test passes.

GitHub (Settings -> Secrets and variables -> Actions -> Secrets):

1. Update `PROD_DATABASE_URL` to the new production connection string so the
   daily encrypted backup workflow continues to work. Keep
   `BACKUP_ENCRYPTION_KEY` unchanged (existing backups still need it).
2. Run **Actions -> Production backup -> Run workflow** and confirm the
   encrypted artifact and manifest upload.

Local/other:

1. Update the untracked root `.env` (and any operator password-manager entry)
   if it holds production credentials; never commit it.
2. Confirm the old credential no longer authenticates, and review GitHub audit
   logs/secret-scanning alerts for unexpected access.

Completion evidence (2027-01-02): created separate named Prisma Postgres
connections `fin-e-scale-app` (pooled runtime URL) and `fin-e-scale-backup`
(direct URL for `pg_dump`), updated Vercel `DATABASE_URL`/`POSTGRES_URL`/
`PRISMA_DATABASE_URL`, the GitHub Actions `PROD_DATABASE_URL` secret, and the
untracked local root `.env`, then revoked the exposed `Prisma Postgres API Key`
connection and confirmed its authentication is rejected. Production was
redeployed and `/api/health`, `/api/ready`, and the public smoke test passed on
release `d4ecdb0`. Manual encrypted backup workflow run `#17` (`53249136690`)
succeeded with the rotated backup credential. The replacement credential is
not yet copied into an operator password manager because no vault is accessible
from this environment.

### 3. Sentry error tracking and source maps (deferred, provider-gated)

1. Create or select two Sentry projects (Next.js frontend and Node.js backend)
   and copy their DSNs, organization slug, frontend project slug, and a
   server-side auth token with `project:releases` and `project:write` (or
   `org:ci`) scopes.
2. Vercel **backend** Production variables: add `SENTRY_DSN` and
   `SENTRY_ENVIRONMENT=production` (optionally `SENTRY_RELEASE` and
   `SENTRY_TRACES_SAMPLE_RATE`).
3. Vercel **frontend** Production variables: add `NEXT_PUBLIC_SENTRY_DSN` and
   `NEXT_PUBLIC_SENTRY_ENVIRONMENT=production` (optionally server-only
   `SENTRY_DSN`/`SENTRY_ENVIRONMENT`). Then add **all three** build-time source
   map variables together: `SENTRY_ORG`, `SENTRY_PROJECT`, and
   `SENTRY_AUTH_TOKEN`. Never use a `NEXT_PUBLIC_*` name for
   `SENTRY_AUTH_TOKEN`; setting only one or two of the three fails the frontend
   build fast by design.
4. Redeploy both services (the frontend must rebuild for DSN/CSP/source-map
   changes). Confirm the build log shows the Sentry source-map upload, then
   trigger a controlled test error in preview/staging or via the browser error
   boundary and confirm the Sentry event has the matching release, environment
   `production`, readable source-mapped frames, and no cookies/headers/bodies.
5. No GitHub secret is needed unless source-map upload is later moved from
   Vercel builds into CI.

Completion status (2027-01-02): created the Sentry organization
`rudra-sai-pranav` and one shared project `fin-e-scale` (Vercel Services shares
project environment variables across services, so both frontend and backend
send events there; backend events are tagged `component: api`). Added
`SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ENVIRONMENT=production`, and
`NEXT_PUBLIC_SENTRY_ENVIRONMENT=production` to Vercel Production and redeployed.
Controlled backend and headless-browser verification errors arrived in Sentry
with release `d4ecdb0af9ba0ecf52d487c2fbf0a7dcc663d8bb`, environment
`production`, and no cookies, headers, request bodies, or user identifiers; the
production CSP `connect-src` includes the Sentry ingestion origin. Source-map
upload remains pending a durable Sentry org auth token (`SENTRY_ORG`,
`SENTRY_PROJECT`, and `SENTRY_AUTH_TOKEN` stay unset together until then).

### 4. Uptime failure webhook (deferred, provider-gated)

1. Create an incoming webhook in Slack or Discord (or any HTTPS JSON endpoint).
2. GitHub **Settings -> Secrets and variables -> Actions -> Secrets**: add
   `ALERT_WEBHOOK_URL` with the webhook URL.
3. **Settings -> Secrets and variables -> Actions -> Variables**: optionally add
   `ALERT_WEBHOOK_FORMAT` set to `auto` (detects Slack/Discord hosts),
   `slack`, `discord`, or `generic`. Leave `UPTIME_BASE_URL` as
   `https://fin-e-scale.vercel.app` and `UPTIME_ML_URL` unset.
4. Verify by dispatching **Uptime monitoring** with an intentionally unreachable
   `base_url` input (for example `https://fin-e-scale.invalid`) against a test
   channel, or by using a temporary test webhook, and confirm the failure
   notification arrives and contains no secrets.

Completion status (2027-01-02): `UPTIME_ML_URL` remains intentionally unset
because the ML service is an internal Vercel service binding already probed by
`/api/ready`. `ALERT_WEBHOOK_URL` remains unset because no Slack, Discord, or
generic HTTPS endpoint was provided; no test notification was sent. GitHub
Actions failure emails remain the active notification channel until a webhook
URL is supplied.

### 5. Prisma Postgres backup/PITR and object storage (deferred)

1. Prisma Console: confirm the automated backup schedule, retention window, and
   whether point-in-time recovery (PITR) is enabled. Record the retention
   window and verification date in `docs/operations/backup-restore.md`.
2. Run a provider restore to a new temporary branch/instance at a known point,
   run read-only validation (tables, foreign keys, migrations, representative
   row counts), then delete the temporary branch/instance. Do not restore over
   production.
3. GitHub backup secret `PROD_DATABASE_URL` is already configured and must be
   updated after credential rotation in section 2; `BACKUP_ENCRYPTION_KEY` must
   remain recoverable in the secret store.
4. The long-term object-storage/S3 backup adapter is a code/config follow-up
   once bucket credentials exist; GitHub artifact retention remains 30 days.

---

## 26E. Deferred / Follow-ups Carried Forward

- **Completed (2027-01-02, from Phase 8):** production Prisma Postgres
  credentials exposed in git history were rotated using section 26D.2; the old
  connection was revoked and Vercel, local `.env`, and backup secrets were
  updated and verified.
- Phase 8 external items still provider-gated: durable Sentry org auth token
  and browser source-map upload verification, `ALERT_WEBHOOK_URL` delivery,
  operator password-manager copy of the rotated database credential, Prisma
  Postgres PITR restore drill, and the long-term object-storage backup adapter
  (section 26D.3-26D.5).
- Phase 9 future enhancements: database-level role constraint/enum, audit-log
  UI (requires a new `AuditLog` table/migration), account suspension
  (`User` suspension field/migration), soft-delete/recovery window for account
  deletion (self-service and admin deletion are currently hard deletes), and
  self-service admin request workflow.
- Phase 11 future enhancements: scheduled/automatic monitoring alert
  evaluation, email/webhook delivery for model health alerts (provider/secret
  gated), and automated retraining triggers.
- Phase 12 future enhancements: per-account cross-user monitoring drill-down
  (the admin view is intentionally counts-only), pagination/filtering if the
  aggregate endpoint needs to scale to large account counts, and historical
  trend/audit snapshots of platform monitoring health.
- Phase 13/14/15/19 future enhancements: a scheduled background retention job
  or archival adapter (clear-read remains user-initiated, with an optional
  `olderThanDays` window), syncing the page-size preference through
  `UserSettings` (currently browser-local `localStorage` only, which would
  require a schema migration), dedicated full-text/trigram search indexing if
  per-user notification volume grows substantially, and email/webhook delivery
  channels (currently in-app only).
- Phase 21 future enhancements: per-device session listing and individual
  remote-device sign-out, server-side session/revocation storage, password
  history and breach-check integration, MFA, and configurable password
  complexity/rotation policy (would require schema/product decisions).
- Phase 22/23/24 future enhancements: real-time cross-session theme push
  (current behavior delivers the saved account theme via cookie on sign-in and
  applies it on reload), additional themes if product design calls for them,
  and optional server-side/edge cookie-to-HTML theme rendering or hash/nonce
  CSP hardening if the static-build and Lighthouse tradeoffs are revisited.
  The pre-sign-in auth page itself still uses the local/default theme because
  the account is not known until login succeeds; the issued account theme is
  applied immediately after login.
- Phase 26 future enhancements: very large accounts may approach the serverless
  request duration or response-size limits (`vercel.json` caps backend
  functions at 35 seconds), which would call for an asynchronous export
  job/streaming download; there is no import/restore flow or UI preview/filter,
  and exported JSON contains customer PII and account data, so users should
  store downloaded files securely.
- Dependency follow-ups: moderate and low `glob` advisories under
  `@sentry/bundler-plugins` have no non-breaking fix yet
  (`docs/security/dependency-triage.md`); Dependabot tracks them as four open
  alerts (#11-#14) across the backend and frontend manifests. Open Dependabot
  PRs observed on 2027-01-01: deferred majors #17 (`motion` 12 -> 15), #18
  (`typescript` 5.9 -> 7.1, currently failing CI checks), #23 (`nodemailer`
  10 -> 11), and #25 (`prisma` 7 -> 8), plus grouped/minor PRs #22 (ML),
  #29 (backend), and #30 (frontend). PRs #21 (backend Sentry), #26, and #27
  (`minimatch`) were superseded by the Phase 26 lockfile refresh and are no
  longer open.
