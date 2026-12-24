# Phase 24 - Cookie-Backed Pre-Paint Theme Delivery Checklist

Started 2026-12-24. Scope and verification are tracked here.

Related documents:

- [`README.md`](../../README.md) - feature, API, testing, and phase status overview
- [`docs/operations/phase-23-checklist.md`](./phase-23-checklist.md) - OS-driven `system` theme preference and deferred follow-ups
- [`docs/operations/phase-22-checklist.md`](./phase-22-checklist.md) - account-synced theme foundation
- [`docs/security/security-headers.md`](../security/security-headers.md) - static pre-paint theme bootstrap and cookie/CSP rationale

---

## 24A. Implementation

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Backend theme cookie helper | Done | New `backend/src/lib/theme-cookie.js` defines the `theme_preference` cookie name, the same `dark`/`light`/`system` allowlist and `dark` default as `UserSettings.theme`, one-year `Max-Age`, `Path=/`, `SameSite=Lax`, `Secure` in production, and `HttpOnly: false` by design because the static frontend bootstrap must read this non-sensitive UI preference; it is never trusted for authorization. Includes normalize/set/clear helpers. No schema migration or production migration is required |
| Backend issuance and clearing | Done | `backend/src/controllers/auth.controller.js` sets the default `dark` theme cookie on registration, loads the saved account preference through `getUserThemePreference` in `settings.service.js` and sets it on login, and clears the theme cookie along with the auth cookie on logout or missing-user `/auth/me`. `backend/src/middleware/auth.middleware.js` clears both cookies on missing users and stale/unbound credential versions. `backend/src/controllers/settings.controller.js` refreshes the cookie after successful `PATCH /api/settings`; invalid settings requests return safe `400` responses without rewriting the cookie. `auth_token` remains the first `Set-Cookie` header |
| Static pre-paint bootstrap | Done | `frontend/src/app/layout.tsx`'s inline static bootstrap script reads the allowlisted `theme_preference` cookie before first paint, validates it against the allowlist, falls back to `localStorage` when missing/invalid, resolves `system` with `matchMedia`, applies the `dark` class and `colorScheme`, and defaults to dark on failure. No `cookies()` call or dynamic rendering was added; the production build still generates 8/8 static pages and CSP headers are unchanged |
| Frontend cookie utility and sync | Done | `frontend/src/utils/theme-preference.ts` adds `THEME_COOKIE_NAME`, `THEME_COOKIE_MAX_AGE_SECONDS`, and `getThemePreferenceFromCookieString` (trim, URL-decode, allowlist validation, safe null on missing/malformed/unknown values). `ThemeProvider` prefers a valid account cookie when initializing preference, falls back to `localStorage`, and mirrors local preference changes to both the cookie and `localStorage`. `frontend/src/app/auth/page.tsx` applies the newly issued account theme cookie immediately after login/registration so dashboard navigation in a fresh browser avoids the default-theme flash |
| Backend integration coverage | Done | `backend/tests/api.test.js` adds assertions for the login theme cookie (value, `SameSite=Lax`, `Path=/`, non-HttpOnly), `Secure` cookie flags in production, default `dark` cookie on registration, cookie refresh to `light` and `system` on settings updates, saved `system` cookie on relogin, no cookie rewrite on invalid settings `400` responses, and clearing on logout and stale/unbound session rejection |
| Frontend unit coverage | Done | `frontend/src/utils/theme-preference.test.ts` adds cookie name/max-age assertions and cookie parser tests for valid values, surrounding cookies, URL-encoded values, missing/empty/unknown/malformed cookies, and case sensitivity |
| Public E2E coverage | Done | `frontend/e2e/public.spec.ts` adds a test proving the account theme cookie takes precedence over a stale dark `localStorage` value. Existing pre-paint light/dark, live `system` color-scheme, and accessibility checks remain covered |
| Full-stack E2E coverage | Done | `frontend/e2e-fullstack/support/theme.ts` adds a cookie reader helper. `frontend/e2e-fullstack/preferences.spec.ts` verifies cookie flags after login, cookie updates on selector/header-toggle saves, saved light cookie delivery to a fresh second browser context, light rendering after reload with `localStorage` removed and `GET /api/settings` forced to fail (proving cookie-backed pre-paint delivery independent of the cache and settings API), `system` cookie persistence with live OS switching, and explicit toggle persistence. `frontend/e2e-fullstack/authenticated.spec.ts` verifies the theme cookie on login and its removal on logout. Both-theme accessibility/visual fixtures remain unchanged |
| Documentation | Done | `README.md`, `docs/security/security-headers.md`, and this checklist |

---

## 24B. Local Verification (2026-12-24)

| Check | Result |
| --- | --- |
| Backend integration tests (`npm test`) | 61/61 pass in 12 suites, including theme cookie issuance, production flags, settings refresh, invalid-settings no-rewrite, registration default, login saved preference, logout clearing, and stale/unbound session clearing |
| Backend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| Frontend typecheck (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | Pass |
| Frontend unit tests (`npm run test:unit`) | 49/49 pass (forecast 17, dashboard preferences 7, forecast series 7, notification preferences 7, theme preference 11 including cookie parsing) |
| Frontend production build (`npm run build` with `NEXT_PUBLIC_API_URL=http://localhost:5001`) | Pass (Next.js 16.5.3 Turbopack production build, all routes still statically rendered) |
| Frontend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| ML service clean-environment tests and audit | Clean temporary virtual environment installed from `requirements.txt` and `requirements-dev.txt` plus `pip-audit`: both `pip-audit -r` runs report `No known vulnerabilities found`; `pytest` 4/4 pass; temporary environment removed |
| Full-stack non-visual E2E (`accessibility`, `admin`, `authenticated`, `keyboard`, `monitoring`, `notifications`, `preferences`, `security`) | Final clean run with retries disabled (`--retries=0`): 30/30 pass in 3.2m - accessibility 4/4, admin 4/4, authenticated 6/6, keyboard 3/3, monitoring 4/4, notifications 5/5, preferences 3/3, security 1/1 |
| Public non-visual E2E (`public.spec.ts`, `accessibility.spec.ts`) | 19/19 pass with retries disabled: accessibility 8/8, public 11/11 including cookie precedence over stale local preference plus existing pre-paint light/dark/system checks |
| Visual snapshots | The full-stack visual spec was not run locally on Windows, and no Windows snapshots were generated or committed; committed baselines are Linux-only and CI verifies them. Both-theme accessibility coverage passed in the full-stack run |
| Working tree hygiene | `frontend/AGENTS.md` unchanged; generated Playwright artifacts and temporary ML environment removed; `recommendation-log.json` remains untouched and untracked (0 bytes) |

---

## 24C. Release Verification (2026-12-24)

| Check | Result |
| --- | --- |
| Commit pushed to `main` | Done - implementation commit `3732f7da0856675420c6bc179143049c8fa31daa` (`feat: apply Phase 24 cookie-backed theme delivery`), which is the verified production release; this evidence update is a follow-up docs commit |
| GitHub Actions CI (`frontend`, `backend`, `full-stack-e2e`, `lighthouse`, `ml`) | Success on `3732f7d` - run `51561508650`, 5/5 jobs green (`Frontend typecheck, build, lint, test`, `Backend integration tests`, `Full-stack authenticated E2E`, `Lighthouse performance budgets`, `ML service tests`) |
| CodeQL status | Success - run `51561508562` on `3732f7d` (`Analyze (javascript-typescript)` and `Analyze (python)`) |
| Open CodeQL / Dependabot alerts and open PRs | 0 open CodeQL alerts, 0 open Dependabot alerts; 2 open Dependabot major PRs deferred (#17 `motion` 12 -> 15 and #18 `typescript` 5.9 -> 7.1) |
| Vercel production release | Frontend `X-Release` and `app-release` meta tag `3732f7da0856675420c6bc179143049c8fa31daa`; `/api/health` and `/api/ready` JSON `release` match |
| Production static pre-paint delivery | `/`, `/auth`, `/explore`, `/dashboard`, and `/settings` return 200 with matching `X-Release`; rendered HTML includes the allowlisted `theme_preference` pre-paint bootstrap and `prefers-color-scheme` resolution, and CSP remains static-build compatible (`script-src 'self' 'unsafe-inline'`, no `'unsafe-eval'`, no interpolated cookie value) |
| Production `/api/health` and `/api/ready` | `/api/health` 200 (`status=OK`, PostgreSQL connected, release matches); `/api/ready` 200 (`status=READY`, database + ML service true, release matches) |
| Production unauthenticated route protection | `GET /api/settings`, `PATCH /api/settings` with `{ "theme": "system" }`, `DELETE /api/admin/users/nonexistent-user` with a JSON `confirmEmail` body, `DELETE /api/notifications/read?olderThanDays=30`, and `POST /api/auth/change-password` with a JSON body all returned `401` with `success: false`, `authenticated: false`, and `"Authentication required."` |
| Production smoke test | Local `node scripts/ops/smoke-test.mjs --base-url https://fin-e-scale.vercel.app` passed 6/6 public checks with 1 optional authenticated check skipped (no local smoke credentials), release `3732f7da0856675420c6bc179143049c8fa31daa`; manual `Production smoke test` workflow success - run `51562321520` on `3732f7d` |
| Production manual uptime workflow | Success - run `51562324998` on `3732f7d` |
| Scheduled workflow recheck | Latest observed scheduled uptime success `51552994205` on `8d5ad2a`; scheduled backup success `51559242542` on `8d5ad2a` (observed before this release deployment) |
| Working tree clean except untouched `recommendation-log.json` | Confirmed before the evidence commit; `recommendation-log.json` remains untracked and untouched (0 bytes) |

---

## 24D. Deferred / Follow-ups Carried Forward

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
