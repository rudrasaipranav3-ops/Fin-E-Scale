# Phase 21 - Credential-Change Session Revocation and Password Security Checklist

Started 2026-12-23. Scope and verification are tracked here.

Related documents:

- [`README.md`](../../README.md) - feature, API, testing, and phase status overview
- [`docs/security/rbac.md`](../security/rbac.md) - session credential binding, password-change policy, and authorization rules
- [`docs/operations/phase-20-checklist.md`](./phase-20-checklist.md) - prior phase record and deferred follow-ups

---

## 21A. Implementation

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Shared auth-session helpers | Done | New `backend/src/lib/auth-session.js` centralizes the `auth_token` cookie name/options (`HttpOnly`, `SameSite=Lax`, `Secure` in production, 24-hour lifetime, path `/`), JWT signing, cookie set/clear helpers, and `createCredentialVersion`/`isValidCredentialVersion`. `credentialVersion` is `HMAC-SHA-256(JWT_SECRET, User.passwordHash)` compared with `crypto.timingSafeEqual`; no schema migration or server-side session store is required |
| Token issuance and validation | Done | `backend/src/controllers/auth.controller.js` issues credential-bound tokens on registration and login and uses the shared cookie helpers. `backend/src/middleware/auth.middleware.js` loads `passwordHash` server-side (never returns it), rejects missing or mismatched credential versions with safe `401` `"Your session is no longer valid. Please log in again."` responses, clears the stale cookie, and keeps database-authoritative roles. Existing pre-credential-binding tokens are invalidated |
| Password change hardening | Done | `POST /api/auth/change-password` is now behind `authRateLimiter` in `backend/src/routes/auth.routes.js`, validates string types and 8-128 character bounds with safe `400` responses, updates `passwordHash` and marks all unused `PasswordResetOtp` rows for the account as used in one transaction, reissues the current device's HttpOnly cookie using the new credential version, signs out all other sessions on their next request, logs structured `auth.password.changed` metadata without secrets, and returns `"Password changed successfully. Other sessions have been signed out."` The API index in `backend/src/app.js` now lists the auth endpoints |
| Password reset and registration hardening | Done | `POST /api/auth/reset-password` safely handles missing bodies, validates string types and 8-128 character bounds, updates `passwordHash` and marks all unused reset OTPs as used in one transaction, logs structured `auth.password.reset` metadata, and returns a message stating all existing sessions were signed out. Registration enforces the same 8-128 character password bound. Because reset changes the password hash, all existing credential-bound sessions are inherently rejected |
| Settings change-password UI | Done | `frontend/src/app/settings/page.tsx` explains on the Security card and dialog that the current device stays signed in while other sessions are signed out, caps password inputs at 128 characters, focuses the current-password field, traps Tab/Shift+Tab, closes with Escape/Cancel/backdrop while idle, restores focus to the trigger, disables closing while a change is in flight, and announces the updated success message |
| Backend integration tests | Done | `backend/tests/api.test.js` adds `credential-change session revocation` coverage for unbound and mismatched credential tokens (safe `401` plus stale-cookie clearing), password-change type/bound validation, incorrect current password, transactional pending-OTP invalidation, revoking both prior sessions, reissuing a new secure HttpOnly cookie, keeping the reissued session valid, old/new password login behavior, password-reset validation and revocation, single-use reset OTP behavior, and safe responses without hashes. The forged-role test now signs a valid current credential version, and registration overlong-password validation is covered |
| Full-stack and accessibility E2E | Done | New `frontend/e2e-fullstack/security.spec.ts` signs in two browser contexts against the seeded account, verifies the dialog copy/focus trap/Escape/focus restore, changes the password, confirms the current session survives via the reissued cookie, confirms the second context receives `401` and is redirected to `/auth`, rejects the old password, accepts the new password, and reseeds fixtures before and after the test. `frontend/e2e-fullstack/accessibility.spec.ts` opens and scans the change-password dialog in both themes before continuing to the existing delete-account dialog scan |
| Documentation | Done | `README.md`, `docs/security/rbac.md`, and this checklist |

---

## 21B. Local Verification (2026-12-23)

| Check | Result |
| --- | --- |
| Backend integration tests (`npm test`) | 61/61 pass, including the new credential-change session revocation, password bounds, and OTP invalidation coverage |
| Backend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| Frontend typecheck (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | Pass |
| Frontend unit tests (`npm run test:unit`) | 38/38 pass (forecast 17, dashboard preferences 7, forecast series 7, notification preferences 7) |
| Frontend production build (`npm run build`) | Pass (Next.js 16.5.3 Turbopack production build) |
| Frontend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| ML service clean-environment tests and audit | Clean temporary virtual environment installed from `requirements.txt` and `requirements-dev.txt` plus `pip-audit`: both `pip-audit -r` runs report `No known vulnerabilities found`; `pytest` 4/4 pass |
| Full-stack non-visual E2E (`accessibility`, `admin`, `authenticated`, `keyboard`, `monitoring`, `notifications`, `preferences`, `security`) | 29/29 pass in a single final production-build run: accessibility 4/4, admin 4/4, authenticated 6/6, keyboard 3/3, monitoring 4/4, notifications 5/5, preferences 2/2, security 1/1. Earlier iterations of the new security spec fixed two test-only issues (exact password label matching for `New password` vs `Confirm new password`, and using the configured API base URL instead of a frontend-relative `/api/auth/me` request) before the final run |
| Visual snapshots | Not run locally on Windows; committed baselines are Linux-only and CI verifies them. The changes are in the Settings password dialog and its behavior, not in the dashboard overview/command palette/customer drawer visual baselines, so no baseline regeneration is expected. No Windows snapshots are committed |
| Working tree hygiene | `frontend/AGENTS.md` unchanged after production-mode E2E runs; generated Playwright artifacts removed; `recommendation-log.json` remains untouched and untracked (0 bytes) |

---

## 21C. Release Verification (2026-12-23)

| Check | Result |
| --- | --- |
| Commit pushed to `main` | Done - implementation commit `ab3b786042225c24bde281de4096c98e8c0b4a25` (`feat: apply Phase 21 credential-change session revocation`), which is the verified production release; this evidence update is a follow-up docs commit |
| GitHub Actions CI (`frontend`, `backend`, `full-stack-e2e`, `lighthouse`, `ml`) | Success on `ab3b786` - run `51360557827`, 5/5 jobs green (`Frontend typecheck, build, lint, test`, `Backend integration tests`, `Full-stack authenticated E2E`, `Lighthouse performance budgets`, `ML service tests`) |
| CodeQL status | Success - run `51360557816` on `ab3b786` (`Analyze (javascript-typescript)` and `Analyze (python)`) |
| Open CodeQL / Dependabot alerts and open PRs | 0 open CodeQL alerts, 0 open Dependabot alerts; 2 open Dependabot major PRs deferred (#17 `motion` 12 -> 15 and #18 `typescript` 5.9 -> 7.1) |
| Vercel production release | Frontend `X-Release` and `app-release` meta tag `ab3b786042225c24bde281de4096c98e8c0b4a25`; `/api/health` and `/api/ready` JSON `release` match |
| Production `/api/health` and `/api/ready` | `/api/health` 200 (`status=OK`, PostgreSQL connected, production); `/api/ready` 200 (`status=READY`, database + ML service true) |
| Production unauthenticated route protection | `GET /api/settings`, `DELETE /api/admin/users/nonexistent-user` with a JSON `confirmEmail` body, `DELETE /api/notifications/read?olderThanDays=30`, and `POST /api/auth/change-password` with a JSON body returned `401` with `success: false`, `authenticated: false`, and `"Authentication required."` |
| Production manual smoke workflow | Success - run `51361588868` on `ab3b786` |
| Production manual uptime workflow | Success - run `51361594496` on `ab3b786` |
| Scheduled workflow recheck | Latest observed scheduled uptime success `51301206649` and scheduled smoke success `51340181967` on `2df928e` |
| Working tree clean except untouched `recommendation-log.json` | Confirmed before the evidence commit; `recommendation-log.json` remains untracked and untouched |

---

## 21D. Deferred / Follow-ups Carried Forward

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
- Phase 21 future enhancements: per-device session listing and individual
  remote-device sign-out, server-side session/revocation storage, password
  history and breach-check integration, MFA, and configurable password
  complexity/rotation policy (would require schema/product decisions).
- Open Dependabot major PRs deferred: #17 (`motion` 12 -> 15) and #18
  (`typescript` 5.9 -> 7.1, currently failing CI checks).
