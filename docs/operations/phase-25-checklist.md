# Phase 25 - Self-Service Account Deletion Checklist

Started 2026-12-24. Scope and verification are tracked here.

Related documents:

- [`README.md`](../../README.md) - feature, API, testing, and phase status overview
- [`docs/operations/phase-24-checklist.md`](./phase-24-checklist.md) - prior release and carried-forward deferred items
- [`docs/security/rbac.md`](../security/rbac.md) - authorization, account-deletion, and session policy

---

## 25A. Implementation

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Backend self-service deletion route | Done | `backend/src/routes/auth.routes.js` adds `DELETE /api/auth/account` behind `authenticate` and `authRateLimiter`, and `backend/src/app.js` advertises it in the API index (`deleteAccount: "DELETE /api/auth/account"`). No schema migration is required |
| Backend validation and re-authentication | Done | `deleteOwnAccount` in `backend/src/controllers/auth.controller.js` requires string `currentPassword` and `confirmEmail` values, rejects missing/non-string/overlong input (`currentPassword` over 128 characters or `confirmEmail` over 254 characters) and blank confirmation with safe `400` responses, verifies the current password with bcrypt against the authenticated database user, and returns safe `400` responses for wrong passwords or confirmation mismatches without deleting data. Unauthenticated or vanished-account requests return `401`; the vanished-account path clears both auth and theme cookies |
| Shared deletion service and safeguards | Done | Successful self-deletion calls the existing `deleteUserAccount` service in `backend/src/services/user-account.service.js`, reusing its serializable transaction, existing schema cascade relations (datasets, customers, products, orders, analytics, notifications, settings, and reset OTPs), and last-admin guard (`409` `"At least one admin account is required."`). Serialization conflicts (`P2034`) map to `409` |
| Cookie clearing, response safety, and audit log | Done | A local `clearSessionCookies` helper clears both `auth_token` and `theme_preference` cookies on vanished-account and success paths. Success returns `200` with `success: true`, `authenticated: false`, and `"Account deleted successfully."` with no user, password-hash, OTP, or credential data, and logs structured `auth.account.deleted` metadata (`userId`, `targetRole`, `requestId`) without emails, passwords, or tokens |
| Frontend Danger Zone and dialog | Done | `frontend/src/app/settings/page.tsx` adds an always-visible **Danger Zone** card below Save Preferences with a **Delete your account** trigger. The focus-trapped modal moves focus to the email confirmation field, traps Tab/Shift+Tab, closes with Escape, Cancel, or backdrop while idle, restores focus to the trigger, disables **Permanently delete account** until the typed email matches the account (case-insensitive, whitespace-tolerant) and the current password is non-empty, announces safe API errors in an alert, redirects to `/auth` on success or expired session, and does not allow closing while the request is in flight. Muted copy uses `/60` contrast |
| Admin settings alignment | Done | The User Management helper copy clarifies that admins cannot delete their own account from the list and should use the Danger Zone for password-confirmed self-deletion; `DELETE /api/admin/users/:id` still refuses self-deletion |
| Backend integration coverage | Done | `backend/tests/api.test.js` adds the `self-service account deletion` suite covering authentication, missing/non-string/overlong/blank payload validation, wrong-password rejection, email-confirmation mismatch, whitespace/case-insensitive confirmation, cascade cleanup of owned fixtures, auth and theme cookie clearing, safe response projection, session invalidation, deleted-account login rejection, and last-admin `409` protection with the existing admin session preserved |
| Full-stack and accessibility coverage | Done | `frontend/e2e-fullstack/security.spec.ts` adds self-deletion coverage (focus trap/Escape/focus restore, email-confirmation gating, wrong-password `400` without deletion, successful deletion clearing both cookies, redirect to `/auth`, and rejected deleted credentials); `frontend/e2e-fullstack/accessibility.spec.ts` scans the open self-delete dialog in both themes as part of the admin Settings accessibility fixture |
| Documentation | Done | `README.md`, `docs/security/rbac.md`, and this checklist |

---

## 25B. Local Verification (2026-12-24)

| Check | Result |
| --- | --- |
| Backend integration tests (`npm test`) | 63/63 pass in 13 suites, including both self-service account deletion cases |
| Backend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| Frontend typecheck (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | Pass |
| Frontend unit tests (`npm run test:unit`) | 49/49 pass (forecast 17, dashboard preferences 7, forecast series 7, notification preferences 7, theme preference 11) |
| Frontend production build (`npm run build` with `NEXT_PUBLIC_API_URL=http://localhost:5001`) | Pass (Next.js 16.5.3 Turbopack production build, all 8 pages statically rendered; static-build/CSP setup unchanged) |
| Frontend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| ML service clean-environment tests and audit | Clean temporary virtual environment installed from `requirements.txt` and `requirements-dev.txt` plus `pip-audit`: both `pip-audit -r` runs report `No known vulnerabilities found`; `pytest` 4/4 pass; temporary environment removed |
| Full-stack non-visual E2E (`accessibility`, `admin`, `authenticated`, `keyboard`, `monitoring`, `notifications`, `preferences`, `security`) | Final clean run with retries disabled (`--retries=0`): 31/31 pass in 3.4m - accessibility 4/4, admin 4/4, authenticated 6/6, keyboard 3/3, monitoring 4/4, notifications 5/5, preferences 3/3, security 2/2 (including the new self-deletion flow and both-theme open self-delete dialog axe scans on the rebuilt production frontend) |
| Public non-visual E2E (`public.spec.ts`, `accessibility.spec.ts`) | 19/19 pass with retries disabled: accessibility 8/8, public 11/11 |
| Visual snapshots | The full-stack visual spec was not run locally on Windows, and no Windows snapshots were generated or committed; committed baselines are Linux-only and CI verifies them |
| Working tree hygiene | `frontend/AGENTS.md` unchanged; generated Playwright artifacts and temporary ML environment removed; `recommendation-log.json` remains untouched and untracked (0 bytes) |

---

## 25C. Release Verification (2026-12-24)

| Check | Result |
| --- | --- |
| Commit pushed to `main` | Done - final implementation commit `3ed13c5477bc8bd60a26cfc718608bba71b94f08` (`fix: consolidate session cookie clearing in account deletion`), following feature commit `1859e021a84e8b5f3471fd6eab95b84a41808ea4` (`feat: apply Phase 25 self-service account deletion`). The final implementation commit is the verified production release; this evidence update is a follow-up docs commit |
| GitHub Actions CI (`frontend`, `backend`, `full-stack-e2e`, `lighthouse`, `ml`) | Success on `3ed13c5` - run `51567610550`, 5/5 jobs green (`Frontend typecheck, build, lint, test`, `Backend integration tests`, `Full-stack authenticated E2E`, `Lighthouse performance budgets`, `ML service tests`) |
| CodeQL status | Success - run `51567610552` on `3ed13c5` (`Analyze (javascript-typescript)` and `Analyze (python)`), with 0 open CodeQL alerts. An initial analysis of `1859e02` surfaced four `js/user-controlled-bypass` alerts around direct `clearAuthCookie` calls behind request validation; `3ed13c5` consolidates the cookie pair into `clearSessionCookies`, and re-analysis reports 0 open alerts |
| Open CodeQL / Dependabot alerts and open PRs | 0 open CodeQL alerts, 0 open Dependabot alerts; 2 open Dependabot major PRs deferred (#17 `motion` 12 -> 15 and #18 `typescript` 5.9 -> 7.1) |
| Vercel production release | Frontend `X-Release` and `app-release` meta tag `3ed13c5477bc8bd60a26cfc718608bba71b94f08`; `/api/health` and `/api/ready` JSON `release` match |
| Production static routes and CSP | `/`, `/auth`, `/explore`, `/dashboard`, and `/settings` return 200 with matching `X-Release` and `app-release` meta; CSP keeps static-build-compatible `script-src 'self' 'unsafe-inline'` with no `'unsafe-eval'`; rendered HTML still includes the allowlisted `theme_preference` pre-paint bootstrap and `prefers-color-scheme` resolution |
| Production `/api/health` and `/api/ready` | `/api/health` 200 (`status=OK`, PostgreSQL connected, release matches); `/api/ready` 200 (`status=READY`, database + ML service true, release matches) |
| Production unauthenticated route protection | `DELETE /api/auth/account` with a JSON body returns `401` with `success: false`, `authenticated: false`, and `"Authentication required."`; `GET /api/settings`, `PATCH /api/settings` with `{ "theme": "system" }`, `DELETE /api/admin/users/nonexistent-user` with a JSON `confirmEmail` body, `DELETE /api/notifications/read?olderThanDays=30`, and `POST /api/auth/change-password` with a JSON body all return the same safe `401` shape |
| Production smoke test | Local `node scripts/ops/smoke-test.mjs --base-url https://fin-e-scale.vercel.app` passed 6/6 public checks with 1 optional authenticated check skipped (no local smoke credentials), release `3ed13c5477bc8bd60a26cfc718608bba71b94f08`; manual `Production smoke test` workflow success - run `51568431243` on `3ed13c5` |
| Production manual uptime workflow | Success - run `51568435910` on `3ed13c5` |
| Scheduled workflow recheck | Latest observed scheduled uptime success `51552994205` on `8d5ad2a` (observed before this release deployment) |
| Working tree clean except untouched `recommendation-log.json` | Confirmed before the evidence commit; `recommendation-log.json` remains untracked and untouched (0 bytes) |

---

## 25D. Deferred / Follow-ups Carried Forward

- **Urgent (from Phase 8):** rotate the production Prisma Postgres credentials
  exposed in git history and update Vercel, local, and backup secrets
  (`docs/security/secret-management.md`).
- Phase 8 external items remain credential/provider-gated: Sentry DSN and
  source-map verification, `ALERT_WEBHOOK_URL`, Prisma Postgres backup/PITR
  verification, and the long-term object-storage backup adapter.
- Phase 9 future enhancements: database-level role constraint/enum, audit-log
  UI (requires a new `AuditLog` table/migration), account suspension
  (`User` suspension field/migration), soft-delete/recovery window for
  account deletion (self-service and admin deletion are currently hard
  deletes), and self-service admin request workflow.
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
- Open Dependabot major PRs deferred: #17 (`motion` 12 -> 15) and #18
  (`typescript` 5.9 -> 7.1, currently failing CI checks).
