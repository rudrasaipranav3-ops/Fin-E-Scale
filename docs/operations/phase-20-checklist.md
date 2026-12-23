# Phase 20 - Admin Account Deletion Checklist

Started 2026-12-23. Scope and verification are tracked here.

Related documents:

- [`README.md`](../../README.md) - feature, API, testing, and phase status overview
- [`docs/security/rbac.md`](../security/rbac.md) - admin API, deletion safeguards, and route scoping policy
- [`docs/operations/phase-19-checklist.md`](./phase-19-checklist.md) - prior phase record and deferred follow-ups

---

## 20A. Implementation

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Shared account-deletion service | Done | New `backend/src/services/user-account.service.js` exports `normalizeConfirmationEmail` and `deleteUserAccount`. Deletion runs inside a serializable transaction, selects only safe `ADMIN_USER_SELECT` fields, validates the confirmation email case-insensitively, blocks self-deletion and deleting the last remaining admin, deletes via `tx.user.delete` using existing schema cascade relations, and returns structured outcomes (`deleted`, `not_found`, `confirmation_mismatch`, `self_delete`, `last_admin`). No schema migration is required |
| Admin controller and route | Done | `backend/src/controllers/admin.controller.js` adds `deleteUser` with safe `400` validation for missing/blank/non-string/overlong (`> 254` chars) `confirmEmail`, self-deletion rejection, `404` for unknown users, `409` for last-admin or `P2034` serialization conflicts, safe `200` projection, and structured `admin.user.deleted` audit logging (actor ID, target ID, previous role, request ID; no email, password, or token). `backend/src/routes/admin.routes.js` registers `DELETE /api/admin/users/:id` behind the existing `authenticate` + `requireAdmin` middleware, and `backend/src/app.js` lists the endpoint in the API index |
| Backend integration and isolation tests | Done | `backend/tests/api.test.js` adds `deletes a user account with confirmation, safeguards, and cascade cleanup`: creates a deterministic target with dataset, customer, notification, and settings fixtures; asserts `400` for missing/empty/whitespace/non-string/overlong/mismatched confirmation and self-deletion; asserts `404` for unknown users; exercises service `self_delete`, `last_admin`, and `confirmation_mismatch` outcomes; verifies `200` with case-insensitive trimmed confirmation, safe fields, cascade cleanup, and preservation of unrelated accounts. Also adds unauthenticated `401` and standard-user `403` assertions for the delete route |
| Settings delete-account UI | Done | `frontend/src/app/settings/page.tsx` adds a **Delete account** button per other-user row (hidden for the admin's own row) and a modal confirmation dialog. The dialog requires typing the target email (case-insensitive match enables **Delete account**), moves focus to the confirmation input, traps Tab/Shift+Tab, closes with Escape/Cancel or backdrop while idle, restores focus to the trigger on cancel, shows safe errors, announces success, removes the deleted row, and refreshes aggregate platform monitoring. Existing role controls are disabled while a delete is in flight |
| Full-stack and accessibility E2E | Done | `frontend/e2e-fullstack/admin.spec.ts` adds `admin can delete a user account with email confirmation`: verifies the delete action is absent for the admin's own row, wrong-email disabled state, Tab trap, Cancel/focus restore, request to `/api/admin/users/:id`, monitoring refresh, success announcement, and row/button removal. `frontend/e2e-fullstack/accessibility.spec.ts` opens the delete dialog on the admin Settings page and scans it in both dark and light themes alongside the existing admin page scan |
| Documentation | Done | `README.md`, `docs/security/rbac.md`, and this checklist |

---

## 20B. Local Verification (2026-12-23)

| Check | Result |
| --- | --- |
| Backend integration tests (`npm test`) | 57/57 pass, including the new account-deletion confirmation, safeguard, cascade, and isolation coverage |
| Backend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| Frontend typecheck (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | Pass |
| Frontend unit tests (`npm run test:unit`) | 38/38 pass (forecast 17, dashboard preferences 7, forecast series 7, notification preferences 7) |
| Frontend production build (`npm run build`) | Pass (Next.js 16.5.3 Turbopack production build) |
| Frontend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| ML service clean-environment tests and audit | Clean temporary virtual environment installed from `requirements.txt` and `requirements-dev.txt` plus `pip-audit`: both `pip-audit -r` runs report `No known vulnerabilities found`; `pytest` 4/4 pass |
| Full-stack non-visual E2E (`accessibility`, `admin`, `authenticated`, `keyboard`, `monitoring`, `notifications`, `preferences`) | 28/28 pass across runs: accessibility 4/4, admin 4/4, authenticated 6/6, keyboard 3/3, monitoring 4/4, notifications 5/5, preferences 2/2. The first dark-theme dashboard axe scan hit a local 60s timeout on the initial cold run; the accessibility spec rerun passed 4/4 and an admin + accessibility rerun after the focus-trap addition passed 8/8 |
| Visual snapshots | Not run locally on Windows; committed baselines are Linux-only and CI verifies them. The changes are in the admin Settings delete flow and its dialog, not in the dashboard overview/command palette/customer drawer visual baselines, so no baseline regeneration is expected. No Windows snapshots are committed |
| Working tree hygiene | `frontend/AGENTS.md` restored after dev-server auto-modification; generated Playwright artifacts removed; `recommendation-log.json` remains untouched and untracked (0 bytes) |

---

## 20C. Release Verification (2026-12-23)

| Check | Result |
| --- | --- |
| Commit pushed to `main` | Done - implementation commit `c4a5cc5809236286483c14bf4aeef84f1a7aede2` (`feat: apply Phase 20 admin account deletion`), which is the verified production release; this evidence update is a follow-up docs commit |
| GitHub Actions CI (`frontend`, `backend`, `full-stack-e2e`, `lighthouse`, `ml`) | Success on `c4a5cc5` - run `51349103256`, 5/5 jobs green (`Frontend typecheck, build, lint, test`, `Backend integration tests`, `Full-stack authenticated E2E`, `Lighthouse performance budgets`, `ML service tests`) |
| CodeQL status | Success - run `51349102995` on `c4a5cc5` (`Analyze (javascript-typescript)` and `Analyze (python)`) |
| Open CodeQL / Dependabot alerts and open PRs | 0 open CodeQL alerts, 0 open Dependabot alerts; 2 open Dependabot major PRs deferred (#17 `motion` 12 -> 15 and #18 `typescript` 5.9 -> 7.1) |
| Vercel production release | Frontend `X-Release` and `app-release` meta tag `c4a5cc5809236286483c14bf4aeef84f1a7aede2`; `/api/health` and `/api/ready` JSON `release` match |
| Production `/api/health` and `/api/ready` | `/api/health` 200 (`status=OK`, PostgreSQL connected, production); `/api/ready` 200 (`status=READY`, database + ML service true) |
| Production unauthenticated route protection | `GET /api/settings`, `DELETE /api/admin/users/nonexistent-user` with a JSON `confirmEmail` body, and `DELETE /api/notifications/read?olderThanDays=30` returned `401` with `success: false`, `authenticated: false`, and `"Authentication required."` |
| Production manual smoke workflow | Success - run `51350114626` on `c4a5cc5` |
| Production manual uptime workflow | Success - run `51350119932` on `c4a5cc5` |
| Scheduled workflow recheck | Latest observed scheduled uptime success `51301206649` and scheduled smoke success `51340181967` on `2df928e` |
| Working tree clean except untouched `recommendation-log.json` | Confirmed before the evidence commit; `recommendation-log.json` remains untracked and untouched |

---

## 20D. Deferred / Follow-ups Carried Forward

- **Urgent (from Phase 8):** rotate the production Prisma Postgres credentials
  exposed in git history and update Vercel, local, and backup secrets
  (`docs/security/secret-management.md`).
- Phase 8 external items remain credential/provider-gated: Sentry DSN and
  source-map verification, `ALERT_WEBHOOK_URL`, Prisma Postgres backup/PITR
  verification, and the long-term object-storage backup adapter.
- Phase 9 future enhancements: database-level role constraint/enum, audit-log
  UI (requires a new `AuditLog` table/migration), account suspension
  (`User` suspension field/migration), soft-delete/recovery window for
  account deletion, and self-service admin request workflow.
- Phase 11 future enhancements: scheduled/automatic monitoring alert
  evaluation, email/webhook delivery for model health alerts (provider/secret
  gated), and automated retraining triggers.
- Phase 12 future enhancements: per-account cross-user monitoring drill-down
  (the admin view is intentionally counts-only), pagination/filtering if the
  aggregate endpoint needs to scale to large account counts, and historical
  trend/audit snapshots of platform monitoring health.
- Phase 13/14/15/19 future enhancements: a scheduled background retention job
  or archival adapter (clear-read remains user-initiated, now with an optional
  `olderThanDays` window), syncing the page-size preference through
  `UserSettings` (currently browser-local `localStorage` only, which would
  require a schema migration), dedicated full-text/trigram search indexing if
  per-user notification volume grows substantially, and email/webhook delivery
  channels (currently in-app only).
- Open Dependabot major PRs deferred: #17 (`motion` 12 -> 15) and #18
  (`typescript` 5.9 -> 7.1, currently failing CI checks).
