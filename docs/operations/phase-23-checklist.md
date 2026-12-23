# Phase 23 - OS-Driven System Theme Preference Checklist

Started 2026-12-23. Scope and verification are tracked here.

Related documents:

- [`README.md`](../../README.md) - feature, API, testing, and phase status overview
- [`docs/operations/phase-22-checklist.md`](./phase-22-checklist.md) - account-synced light/dark theme foundation and deferred follow-ups
- [`docs/security/security-headers.md`](../security/security-headers.md) - inline pre-paint theme bootstrap rationale

---

## 23A. Implementation

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Backend theme validation | Done | `backend/src/services/settings.service.js` permits `theme: "dark"`, `"light"`, and `"system"` (default remains `"dark"`) while rejecting non-strings and unknown values with safe `400` responses (`theme must be one of: dark, light, system.`). Persists through the existing `UserSettings.theme` column via `GET`/`PATCH /api/settings`; no schema migration or production migration is required |
| Backend integration coverage | Done | `backend/tests/api.test.js` settings test asserts default `theme: "dark"`, persists `theme: "light"` with the other preference changes, persists `theme: "system"` and reloads it through `GET /api/settings`, and rejects unknown (`"auto"`) and numeric theme values with safe `400` responses |
| Frontend theme preference utility | Done | `frontend/src/utils/theme-preference.ts` defines `THEME_PREFERENCES` (`dark`/`light`/`system`), resolved `RESOLVED_THEMES` (`dark`/`light`), `DEFAULT_THEME_PREFERENCE`, `THEME_STORAGE_KEY`, `normalizeThemePreference`, `resolveThemePreference`, and `getThemePreferenceFromSettings`, falling back to `dark` for missing or invalid saved values |
| Frontend theme unit tests | Done | `frontend/src/utils/theme-preference.test.ts` (8 tests) covers backend-matching preferences/default/storage key, valid preference normalization, invalid/missing/non-string/object fallback, explicit fallback, explicit dark/light resolution, `system` resolution against device light/dark schemes, and settings payload parsing |
| Theme provider, bootstrap, and toggle | Done | `frontend/src/components/theme/theme-provider.tsx` stores the saved `ThemePreference`, resolves `system` through `(prefers-color-scheme: dark)`, applies the `dark` class and `colorScheme`, caches the preference in `localStorage`, synchronizes local changes across tabs, and subscribes to live device color-scheme changes while `system` is active. The root layout bootstrap script resolves a stored `system` preference before first paint. `ThemeToggle` keeps its accessible `"Toggle color theme"` name and resolves toggles from the visible theme to the explicit opposite preference |
| Account persistence hook | Done | `frontend/src/components/theme/use-account-theme.ts` accepts `ThemePreference`, coalesces rapid theme changes, PATCHes `{ theme }` for `dark`/`light`/`system` to `/api/settings` with credentials, invokes the caller's session-expiry handler on `401`, and logs/reports other failures without reverting the immediately applied local theme |
| Dashboard integration | Done | `frontend/src/app/dashboard/page.tsx` loads the saved account theme preference from the existing staleness-guarded `GET /api/settings` load and resolves it through `ThemeProvider` (updating the local pre-paint cache), and persists dashboard header toggles to the account |
| Settings integration | Done | `frontend/src/app/settings/page.tsx` adds **System** to the labelled **Color theme** select (`Dark`, `Light`, `System`), describes that System follows the device color scheme, applies and persists changes immediately, keeps the select and header toggle in sync with account state, and loads/saves the normalized theme preference with the other preferences |
| E2E coverage | Done | `frontend/e2e/public.spec.ts` adds a stored `system` preference test that emulates a light device (resolves light), live-switches to a dark device color scheme (resolves dark without rewriting `localStorage`), and confirms the preference remains `system`. `frontend/e2e-fullstack/preferences.spec.ts` extends the two-browser test: selecting **System** while emulating light resolves light, live-switching the device to dark resolves dark, reloading keeps `system` and resolves dark, the Settings header toggle persists explicit light while the device remains dark, and the dashboard header toggle persists dark across reload. Existing both-theme accessibility/visual fixtures still synchronize explicit dark/light account themes; `frontend/e2e/support/axe.ts` widens the seed helper type to `ThemePreference` |
| Documentation | Done | `README.md`, `docs/security/security-headers.md`, and this checklist |

---

## 23B. Local Verification (2026-12-23)

| Check | Result |
| --- | --- |
| Backend integration tests (`npm test`) | 61/61 pass, including default/persisted `light`, persisted `system`, and invalid-theme `400` assertions |
| Backend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| Frontend typecheck (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | Pass |
| Frontend unit tests (`npm run test:unit`) | 46/46 pass (forecast 17, dashboard preferences 7, forecast series 7, notification preferences 7, theme preference 8) |
| Frontend production build (`npm run build` with `NEXT_PUBLIC_API_URL=http://localhost:5001`) | Pass (Next.js 16.5.3 Turbopack production build) |
| Frontend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| ML service clean-environment tests and audit | Clean temporary virtual environment installed from `requirements.txt` and `requirements-dev.txt` plus `pip-audit`: both `pip-audit -r` runs report `No known vulnerabilities found`; `pytest` 4/4 pass; temporary environment removed |
| Full-stack non-visual E2E (`accessibility`, `admin`, `authenticated`, `keyboard`, `monitoring`, `notifications`, `preferences`, `security`) | Final clean run with retries disabled (`--retries=0`): 30/30 pass in 3.4m - accessibility 4/4, admin 4/4, authenticated 6/6, keyboard 3/3, monitoring 4/4, notifications 5/5, preferences 3/3, security 1/1. The two-browser theme test passed in 6.9s. An earlier run recorded a single retry-only flake in the monitoring login click after the machine slept for an hour; the full retries-disabled rerun passed every test without retries |
| Public non-visual E2E (`public.spec.ts`, `accessibility.spec.ts`) | 18/18 pass with retries disabled: accessibility 8/8, public 10/10 including pre-paint light/dark `localStorage` checks and the new `system` live color-scheme resolution test |
| Visual snapshots | The full-stack visual spec was not run locally on Windows; committed baselines are Linux-only and CI verifies them. Public visual cases also remain Linux/CI verified; no Windows snapshots were generated or committed. Both-theme accessibility coverage passed in the full-stack run |
| Working tree hygiene | `frontend/AGENTS.md` unchanged; generated Playwright artifacts and temporary ML environment removed; `recommendation-log.json` remains untouched and untracked (0 bytes) |

---

## 23C. Release Verification (2026-12-23)

| Check | Result |
| --- | --- |
| Commit pushed to `main` | Done - implementation commit `7483657c25cc758ea8e31cb8087e33fbaf6d7655` (`feat: apply Phase 23 system theme preference`), which is the verified production release; this evidence update is a follow-up docs commit |
| GitHub Actions CI (`frontend`, `backend`, `full-stack-e2e`, `lighthouse`, `ml`) | Success on `7483657` - run `51392294085`, 5/5 jobs green (`Frontend typecheck, build, lint, test`, `Backend integration tests`, `Full-stack authenticated E2E`, `Lighthouse performance budgets`, `ML service tests`) |
| CodeQL status | Success - run `51392293879` on `7483657` (`Analyze (javascript-typescript)` and `Analyze (python)`) |
| Open CodeQL / Dependabot alerts and open PRs | 0 open CodeQL alerts, 0 open Dependabot alerts; 2 open Dependabot major PRs deferred (#17 `motion` 12 -> 15 and #18 `typescript` 5.9 -> 7.1) |
| Vercel production release | Frontend `X-Release` and `app-release` meta tag `7483657c25cc758ea8e31cb8087e33fbaf6d7655`; `/api/health` and `/api/ready` JSON `release` match |
| Production `/api/health` and `/api/ready` | `/api/health` 200 (`status=OK`, PostgreSQL connected, production); `/api/ready` 200 (`status=READY`, database + ML service true) |
| Production unauthenticated route protection | `GET /api/settings`, `PATCH /api/settings` with `{ "theme": "system" }`, `DELETE /api/admin/users/nonexistent-user` with a JSON `confirmEmail` body, `DELETE /api/notifications/read?olderThanDays=30`, and `POST /api/auth/change-password` with a JSON body all returned `401` with `success: false`, `authenticated: false`, and `"Authentication required."` |
| Production manual smoke workflow | Success - run `51393496177` on `7483657` |
| Production manual uptime workflow | Success - run `51393501577` on `7483657` |
| Scheduled workflow recheck | Latest observed scheduled uptime success `51390397784` on `adf48d3` and scheduled smoke success `51340181967` on `2df928e` |
| Working tree clean except untouched `recommendation-log.json` | Confirmed before the evidence commit; `recommendation-log.json` remains untracked and untouched |

---

## 23D. Deferred / Follow-ups Carried Forward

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
- Phase 22/23 future enhancements: server-side cookie/SSR theme delivery to
  avoid the brief default-theme flash on the very first sign-in in a new
  browser, real-time cross-session theme push (current behavior loads the saved
  account theme on sign-in/reload), and additional themes if product design
  calls for them.
- Open Dependabot major PRs deferred: #17 (`motion` 12 -> 15) and #18
  (`typescript` 5.9 -> 7.1, currently failing CI checks).
