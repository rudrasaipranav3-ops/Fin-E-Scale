# Phase 22 - Account-Synced Color Theme Preferences Checklist

Started 2026-12-23. Scope and verification are tracked here.

Related documents:

- [`README.md`](../../README.md) - feature, API, testing, and phase status overview
- [`docs/operations/phase-16-checklist.md`](./phase-16-checklist.md) - shared dashboard preference loading and fallback patterns
- [`docs/operations/phase-21-checklist.md`](./phase-21-checklist.md) - prior phase record and deferred follow-ups

---

## 22A. Implementation

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Backend theme validation | Done | `backend/src/services/settings.service.js` permits `theme: "dark"` and `"light"` (default remains `"dark"`) while rejecting non-strings and unknown values with safe `400` responses (`theme must be one of: dark, light.`). Persists through the existing `UserSettings.theme` column via `GET`/`PATCH /api/settings`; no schema migration or production migration is required |
| Backend integration coverage | Done | `backend/tests/api.test.js` settings test now asserts default `theme: "dark"`, persists `theme: "light"` together with compact density, `60`-day horizon, `180d` range, and email-notification changes, verifies persistence on `GET /api/settings`, and rejects `"system"` and numeric theme values with safe `400` responses |
| Frontend theme normalization utility | Done | New `frontend/src/utils/theme-preference.ts` defines `THEME_OPTIONS` (`dark`/`light`), `DEFAULT_THEME`, `THEME_STORAGE_KEY`, `normalizeTheme`, and `getThemeFromSettings`, falling back to `dark` for missing or invalid values |
| Frontend theme unit tests | Done | New `frontend/src/utils/theme-preference.test.ts` (6 tests) covers backend-matching options/default/storage key, valid values, invalid/missing/non-string/object fallback, explicit fallback, and settings payload parsing |
| Theme provider and toggle | Done | `frontend/src/components/theme/theme-provider.tsx` normalizes values before applying the `dark` class and `colorScheme`, safely persists `localStorage` (private/incognito tolerant), and synchronizes local theme changes across open tabs through `storage` events. `ThemeToggle` keeps its accessible `"Toggle color theme"` name and accepts an optional `onThemeChange` callback |
| Account persistence hook | Done | New `frontend/src/components/theme/use-account-theme.ts` PATCHes `{ theme }` to `/api/settings` with credentials, coalesces rapid toggles so older choices cannot overwrite newer ones, invokes the caller's session-expiry handler on `401`, and logs/reports other failures without reverting the immediately applied local theme |
| Dashboard integration | Done | `frontend/src/app/dashboard/page.tsx` applies the saved account theme from the existing staleness-guarded `GET /api/settings` load through `ThemeProvider` (updating the local pre-paint cache), and persists dashboard header theme toggles to the account |
| Settings integration | Done | `frontend/src/app/settings/page.tsx` adds a labelled **Color theme** select (`Dark`, `Light`) with description text at `/60` contrast, applies and persists changes immediately, keeps the select and header toggle in sync with account state, and loads/saves the normalized theme with the other preferences |
| Full-stack and accessibility E2E | Done | New `frontend/e2e-fullstack/support/theme.ts` sets the seeded account theme through the real settings endpoint. `frontend/e2e-fullstack/accessibility.spec.ts` and `visual.spec.ts` synchronize the account theme after login so both-theme scans and snapshots reflect the saved preference; no Windows visual snapshots are committed. `frontend/e2e-fullstack/preferences.spec.ts` adds a two-browser-context test: selecting light in Settings PATCHes and updates `html`/`localStorage`, a fresh context loads light on sign-in and shows light in Settings, the Settings header toggle persists dark across reload, and the dashboard header toggle persists light across reload with fixtures reset before and after |
| Documentation | Done | `README.md` and this checklist |

---

## 22B. Local Verification (2026-12-23)

| Check | Result |
| --- | --- |
| Backend integration tests (`npm test`) | 61/61 pass, including default/persisted `light` theme and invalid-theme `400` assertions |
| Backend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| Frontend typecheck (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | Pass |
| Frontend unit tests (`npm run test:unit`) | 44/44 pass (forecast 17, dashboard preferences 7, forecast series 7, notification preferences 7, theme preference 6) |
| Frontend production build (`npm run build` with `NEXT_PUBLIC_API_URL=http://localhost:5001`) | Pass (Next.js 16.5.3 Turbopack production build) |
| Frontend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| ML service clean-environment tests and audit | Clean temporary virtual environment installed from `requirements.txt` and `requirements-dev.txt` plus `pip-audit`: both `pip-audit -r` runs report `No known vulnerabilities found`; `pytest` 4/4 pass; temporary environment removed |
| Full-stack non-visual E2E (`accessibility`, `admin`, `authenticated`, `keyboard`, `monitoring`, `notifications`, `preferences`, `security`) | 30/30 pass in a single final production-build run: accessibility 4/4, admin 4/4, authenticated 6/6, keyboard 3/3, monitoring 4/4, notifications 5/5, preferences 3/3, security 1/1. An initial run exposed a test-only strict-mode locator ambiguity (`getByLabel("Color theme")` also matched the `"Toggle color theme"` button); selectors were tightened to exact label matches and the final run passed |
| Public non-visual E2E | 17/17 pass (accessibility 8/8, public 9/9 including pre-paint light/dark `localStorage` theme checks) |
| Visual snapshots | The full-stack visual spec was not run locally on Windows; committed baselines are Linux-only and CI verifies them. The public visual cases have no Windows baselines, so their local missing-snapshot output was expected; generated `*-win32.png` files and Playwright artifacts were removed. Both-theme accessibility coverage passed in the full-stack run |
| Working tree hygiene | `frontend/AGENTS.md` unchanged; generated Playwright artifacts and temporary ML environment removed; `recommendation-log.json` remains untouched and untracked (0 bytes) |

---

## 22C. Release Verification (2026-12-23)

| Check | Result |
| --- | --- |
| Commit pushed to `main` | Done - implementation commit `d490e8947c74da81e5e4c43dec26ca2ccabc6ea3` (`feat: apply Phase 22 account-synced theme preferences`), which is the verified production release; this evidence update is a follow-up docs commit |
| GitHub Actions CI (`frontend`, `backend`, `full-stack-e2e`, `lighthouse`, `ml`) | Success on `d490e89` - run `51372839069`, 5/5 jobs green (`Frontend typecheck, build, lint, test`, `Backend integration tests`, `Full-stack authenticated E2E`, `Lighthouse performance budgets`, `ML service tests`) |
| CodeQL status | Success - run `51372838723` on `d490e89` (`Analyze (javascript-typescript)` and `Analyze (python)`) |
| Open CodeQL / Dependabot alerts and open PRs | 0 open CodeQL alerts, 0 open Dependabot alerts; 2 open Dependabot major PRs deferred (#17 `motion` 12 -> 15 and #18 `typescript` 5.9 -> 7.1) |
| Vercel production release | Frontend `X-Release` and `app-release` meta tag `d490e8947c74da81e5e4c43dec26ca2ccabc6ea3`; `/api/health` and `/api/ready` JSON `release` match |
| Production `/api/health` and `/api/ready` | `/api/health` 200 (`status=OK`, PostgreSQL connected, production); `/api/ready` 200 (`status=READY`, database + ML service true) |
| Production unauthenticated route protection | `GET /api/settings`, `PATCH /api/settings` with `{ "theme": "light" }`, `DELETE /api/admin/users/nonexistent-user` with a JSON `confirmEmail` body, `DELETE /api/notifications/read?olderThanDays=30`, and `POST /api/auth/change-password` with a JSON body all returned `401` with `success: false`, `authenticated: false`, and `"Authentication required."` |
| Production manual smoke workflow | Success - run `51373878063` on `d490e89` |
| Production manual uptime workflow | Success - run `51373883365` on `d490e89` |
| Scheduled workflow recheck | Latest observed scheduled uptime success `51301206649` and scheduled smoke success `51340181967` on `2df928e` |
| Working tree clean except untouched `recommendation-log.json` | Confirmed before the evidence commit; `recommendation-log.json` remains untracked and untouched |

---

## 22D. Deferred / Follow-ups Carried Forward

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
- Phase 22 future enhancements: an OS-driven `system` theme option, server-side
  cookie/SSR theme delivery to avoid the brief default-theme flash on the very
  first sign-in in a new browser, real-time cross-session theme push (current
  behavior loads the saved account theme on sign-in/reload), and additional
  themes if product design calls for them.
- Open Dependabot major PRs deferred: #17 (`motion` 12 -> 15) and #18
  (`typescript` 5.9 -> 7.1, currently failing CI checks).
