# Monitoring and Error Tracking

This document covers production observability for Fin E-Scale:

- Optional Sentry error tracking for the Next.js frontend and Express backend
- Release identifiers shared across logs, responses, metadata, and error events
- Scheduled uptime checks for the frontend, API, PostgreSQL, and ML service

The application runs as three Vercel services (frontend, backend, ML) with the
production alias at `https://fin-e-scale.vercel.app`.

---

## Signal Overview

| Signal | Source | Where to inspect |
| --- | --- | --- |
| Liveness + PostgreSQL health | `GET /api/health` | Uptime workflow, smoke test, Vercel logs |
| Readiness (PostgreSQL + ML) | `GET /api/ready` | Uptime workflow, smoke test, deployment checks |
| ML service health | `GET /health` on the ML service | Backend readiness probe, optional direct uptime probe |
| Frontend availability | `GET /` | Uptime workflow, smoke test |
| Application errors (frontend) | Error boundaries + Next.js request errors | Sentry (when DSN is configured) |
| Application errors (backend) | 5xx handler, `uncaughtException`, `unhandledRejection` | Sentry (when DSN is configured), structured logs |
| Structured logs | Pino JSON logs | Vercel backend log drain |
| Release identity | `X-Release`, `app-release` meta tag, health/ready JSON, Pino `release` field, Sentry `release` | Any of the above |
| Model health & drift signals (per user) | `GET /api/monitoring/overview` and the **Model Monitoring** dashboard tab | Dashboard tab; signal definitions in [`model-monitoring.md`](./model-monitoring.md) |
| In-app model health alerts (per user) | `POST /api/monitoring/alerts` and the dashboard **Check alerts** control | Dashboard notification bell/dropdown; preference mapping in [`model-monitoring.md`](./model-monitoring.md) |
| Aggregate platform model monitoring (admin) | `GET /api/admin/monitoring/overview` and the admin **Platform Monitoring** Settings card | Settings page; aggregate counts only, see [`model-monitoring.md`](./model-monitoring.md) |

---

## Application Model Monitoring

Phase 10 adds an in-app, read-only model monitoring view for each authenticated
user. It summarizes persisted ML outputs, freshness, customer coverage, forecast
quality, churn/CLV run-to-run drift, and an anchored 28-day revenue-window shift.
Phase 11 adds an on-demand **Check alerts** action backed by
`POST /api/monitoring/alerts`, which maps active warning/critical signals to
deduplicated in-app notifications while respecting each user's alert
preferences. Phase 12 adds an admin-only, read-only
`GET /api/admin/monitoring/overview` and **Platform Monitoring** Settings card
that aggregate account monitoring statuses, model counts, active signals,
revenue drift, and monitoring-notification counts across accounts without
returning per-account or customer records. These endpoints do not replace
Sentry, uptime checks, or smoke tests, and none perform scheduled background
evaluation or external delivery. See
[`model-monitoring.md`](./model-monitoring.md) for endpoints, thresholds,
signal codes, aggregate schema, and preference mapping.

---

## Sentry Error Tracking

Sentry is **optional and environment-gated**. When no DSN is configured the
application makes no Sentry network calls, and the browser SDK is not loaded
into the client bundle. Because the Vercel Services project shares environment
variables across its frontend, backend, and ML services, production uses one
Sentry project (`fin-e-scale` under organization `rudra-sai-pranav`) for both
services. Backend events carry `component: api` tags and browser/server events
come from the Next.js SDK; separate projects would require service-specific
variable names in application code.

### Backend (`backend/`)

Implementation:

- `backend/src/lib/error-tracking.js` lazily imports `@sentry/node` only when
  `SENTRY_DSN` is set.
- `backend/src/server.js` initializes Sentry before listening, captures
  `uncaughtException` and `unhandledRejection`, and flushes events during
  graceful shutdown.
- `backend/src/app.js` captures only default errors that resolve to HTTP `5xx`.
  Validation, CORS, Prisma `P2002`/`P2025`, and other 4xx responses are not
  reported as errors.
- Captured events include explicit `tags` (`component: api`, or `source` for
  process-level handlers) and safe `extra` fields (`method`, `path`,
  `requestId`, `release`).

Environment variables (set on the backend Vercel service):

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `SENTRY_DSN` | No | unset | Enables backend Sentry reporting when set |
| `SENTRY_ENVIRONMENT` | No | `NODE_ENV` or `development` | Sentry environment name (for example `production`) |
| `SENTRY_RELEASE` | No | see release precedence | Explicit Sentry release override |
| `SENTRY_TRACES_SAMPLE_RATE` | No | `0` | Performance trace sample rate between `0` and `1`; invalid values become `0` |
| `APP_RELEASE` | No | see release precedence | Release identifier fallback |

### Frontend (`frontend/`)

Implementation:

- `frontend/src/instrumentation.ts` registers server/edge Sentry configuration
  and exports `onRequestError = Sentry.captureRequestError`.
- `frontend/src/instrumentation-client.ts` dynamically imports
  `@sentry/nextjs` only when `NEXT_PUBLIC_SENTRY_DSN` is present.
- `frontend/src/sentry.server.config.ts` and
  `frontend/src/sentry.edge.config.ts` initialize server/edge reporting when a
  DSN is present.
- `frontend/src/app/error.tsx` and `frontend/src/app/global-error.tsx` render
  accessible fallback UIs and report exceptions through
  `frontend/src/lib/telemetry.ts` with `boundary: route` or `boundary: global`.

Environment variables (set on the frontend Vercel service):

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SENTRY_DSN` | No | unset | Enables browser reporting and is the fallback DSN for server/edge |
| `SENTRY_DSN` | No | falls back to `NEXT_PUBLIC_SENTRY_DSN` | Server/edge DSN |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT` | No | `NODE_ENV` | Browser environment name |
| `SENTRY_ENVIRONMENT` | No | `NODE_ENV` | Server/edge environment name |
| `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE` | No | `0` | Browser trace sample rate (`0` to `1`) |
| `SENTRY_TRACES_SAMPLE_RATE` | No | falls back to the public rate | Server/edge trace sample rate (`0` to `1`) |
| `SENTRY_ORG` | No | unset | Sentry organization slug for build-time source map upload |
| `SENTRY_PROJECT` | No | unset | Sentry project slug for build-time source map upload |
| `SENTRY_AUTH_TOKEN` | No | unset | Server-side build token for source map/release upload; never expose as `NEXT_PUBLIC_*` |
| `NEXT_PUBLIC_SENTRY_ENABLED` | No | unset | Set to `true` to enable browser reporting outside production builds for testing |
| `SENTRY_RELEASE` | No | see release precedence | Explicit Sentry release override |
| `APP_RELEASE` | No | see release precedence | Release identifier fallback |

Important notes:

- `NEXT_PUBLIC_*` values are inlined at build time. Changing
  `NEXT_PUBLIC_SENTRY_DSN` requires a new frontend build/deployment.
- A Sentry DSN is a public ingestion identifier, not an auth token. Never put
  Sentry auth tokens or other secrets in `NEXT_PUBLIC_*` variables.
- Browser Sentry is enabled automatically in production builds and disabled in
  development unless `NEXT_PUBLIC_SENTRY_ENABLED=true`.
- The frontend CSP automatically adds the Sentry DSN origin to `connect-src`
  at build time when `NEXT_PUBLIC_SENTRY_DSN` is configured. See
  [`docs/security/security-headers.md`](../security/security-headers.md).

### Privacy Settings

Both SDKs disable collection of sensitive request context through Sentry's
`dataCollection` options:

- user info, cookies, HTTP headers, HTTP bodies, URL query parameters
- database query data, queues, and stack frame variables
- GraphQL documents/variables, GenAI inputs/outputs, and MCP inputs/outputs

Application code also avoids attaching request bodies, cookies, or
authorization headers to Sentry events. Pino logs separately redact
`authorization`, `cookie`, and `set-cookie`. Review new `setTag`/`setExtra`
calls and `captureException` call sites before adding context so credentials
and customer PII stay out of error reports.

### Release Tagging

Precedence:

| Component | Release precedence |
| --- | --- |
| Backend (`backend/src/lib/release.js`) | `SENTRY_RELEASE` -> `APP_RELEASE` -> `VERCEL_GIT_COMMIT_SHA` -> `GITHUB_SHA` -> `development` |
| Frontend build + `X-Release` + `NEXT_PUBLIC_RELEASE` (`frontend/next.config.ts`) | `SENTRY_RELEASE` -> `APP_RELEASE` -> `VERCEL_GIT_COMMIT_SHA` -> `GITHUB_SHA` -> `development` |
| Frontend server/edge Sentry | `SENTRY_RELEASE` -> `NEXT_PUBLIC_RELEASE` -> `VERCEL_GIT_COMMIT_SHA` -> `development` |
| Frontend browser Sentry | `NEXT_PUBLIC_RELEASE` (baked at build time by `next.config.ts`) |

Vercel supplies `VERCEL_GIT_COMMIT_SHA` automatically. CI builds pass
`APP_RELEASE=${{ github.sha }}` explicitly. The resolved release is exposed in:

- Frontend response header `X-Release`
- Landing page metadata `<meta name="app-release" content="...">`
- Backend responses: `release` field in `/api`, `/api/health`, and `/api/ready`
- Backend Pino log base field and the startup log
- Sentry event `release`

### Enabling Sentry

1. Create two Sentry projects (Next.js and Node.js) or reuse existing ones.
2. Add `SENTRY_DSN` and `SENTRY_ENVIRONMENT=production` to the backend Vercel
   service.
3. Add `NEXT_PUBLIC_SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_ENVIRONMENT=production`,
   and optionally server-only `SENTRY_DSN`/`SENTRY_ENVIRONMENT` to the frontend
   Vercel service.
4. Redeploy the affected services (frontend must rebuild for
   `NEXT_PUBLIC_SENTRY_DSN` and CSP `connect-src` changes).
5. Verify release tagging with:
   - `node scripts/ops/smoke-test.mjs`
   - `curl -sI https://fin-e-scale.vercel.app/` and inspect `X-Release`
   - `curl -s https://fin-e-scale.vercel.app/api/health` and inspect `release`
6. Trigger a controlled test error in a staging/preview deployment (or a
   browser console error on the deployed app) and confirm the event appears in
   Sentry with the matching `release`, `environment: production`, and no
   cookies/headers/bodies. For the frontend, throwing from a temporary preview
   or using the browser devtools console exercises the route/global error
   boundary without adding a test endpoint to production.
7. Configure source map upload as described below and redeploy the frontend
   build.

Current status (2027-01-02): Sentry project `fin-e-scale` exists under
organization `rudra-sai-pranav`. Vercel Production has `SENTRY_DSN`,
`NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ENVIRONMENT=production`, and
`NEXT_PUBLIC_SENTRY_ENVIRONMENT=production` configured. Controlled backend and
browser verification errors on release `d4ecdb0af9ba0ecf52d487c2fbf0a7dcc663d8bb`
arrived in Sentry with `environment: production`, matching `release`, and no
cookies, headers, request bodies, or user identifiers; the production CSP also
allows the Sentry ingestion origin in `connect-src`. Source-map upload
variables (`SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN`) remain unset
until a durable org auth token is created, so builds currently emit no browser
source maps and skip upload.

### Source Maps and Readable Stack Traces

`frontend/next.config.ts` wraps the Next.js configuration with
`withSentryConfig` from `@sentry/nextjs/config`. Build telemetry is disabled
(`telemetry: false`), source maps are deleted from build output after upload
(`sourcemaps.delete: true`), and the build release is tied to the same
`X-Release` / `NEXT_PUBLIC_RELEASE` value used at runtime.

Source map upload is strictly opt-in and requires all three server-side
build-time variables together:

| Variable | Purpose |
| --- | --- |
| `SENTRY_ORG` | Sentry organization slug |
| `SENTRY_PROJECT` | Sentry project slug for the Next.js frontend project |
| `SENTRY_AUTH_TOKEN` | Sentry auth token with `project:releases` and `project:write` (or `org:ci`) scopes |

Behavior:

- **None set (local/CI default):** no browser source maps are generated, no
  `.map` files are emitted under `.next/static`, and no Sentry upload or
  telemetry request is made.
- **All three set (for example in the Vercel frontend build environment):**
  the Next.js/Turbopack production build generates hidden browser source maps,
  injects debug IDs, creates/finalizes the matching release, uploads the maps
  to Sentry, and removes them from the build output.
- **Partially set:** the build fails fast with an explicit error naming the
  missing variable so a misconfigured deployment cannot silently lose source
  maps.
- Never put `SENTRY_AUTH_TOKEN` in a `NEXT_PUBLIC_*` variable or commit it to
  the repository. Server-side Sentry build credentials are distinct from the
  public `NEXT_PUBLIC_SENTRY_DSN` used for event ingestion.

Verification after configuring the build variables in Vercel:

1. The frontend build log shows Sentry release/source map upload activity and
   the deployment succeeds.
2. A local build with the same three variables leaves no `.map` files under
   `frontend/.next/static` after upload (`Get-ChildItem .next\static -Recurse
   -Filter *.map`).
3. Open the controlled test error in Sentry: browser stack frames resolve to
   original `src/...` TypeScript files, `release` matches `X-Release`,
   `environment` matches `NEXT_PUBLIC_SENTRY_ENVIRONMENT`, and the event has no
   cookies, headers, request bodies, user info, or stack variables.

### Suggested Sentry Alerts

- Backend: new issue or error count spike on the API project (5xx errors)
- Frontend: new issue or error count spike on the web project (error boundaries
  and request errors)
- Release health: crash-free sessions/errors filtered by `release`
- Filter out expected 4xx/validation messages (they should not be captured)

---

## Uptime Monitoring

`.github/workflows/uptime.yml` runs every 15 minutes (UTC cron
`*/15 * * * *`) and can be triggered manually with `workflow_dispatch`. It runs
`node scripts/ops/uptime-check.mjs` on Node 22 with no npm dependencies.

Scheduled-dispatch status (2026-12-19): GitHub began emitting `event=schedule`
runs on 2026-12-17 after the workflows were re-enabled, but dispatch timing is
heavily delayed (the `*/15` uptime cron fired roughly every 3-7 hours; the 06:00
UTC smoke run landed at 12:00 UTC on 2026-12-18; the 03:00 UTC encrypted backup
landed at 09:08 UTC and succeeded). The first scheduled uptime and smoke runs
failed only on `/api/ready` (`503`, `mlService: false`) because the internal ML
service exceeded the single 5 second readiness timeout during a cold start.
Readiness now retries the ML health probe within a bounded budget, and the ML
forecast/segmentation handlers lazy-load pandas/numpy/scikit-learn so `/health`
cold starts no longer import the heavy ML stack (local app import dropped from
~4.6 s to ~0.9 s; see Health Endpoint Contracts). The initial 8.5 second retry
budget still timed out on some cold starts, so the readiness budget is now 3
attempts of up to 10 seconds inside 25 seconds, backed by a 35 second backend
function `maxDuration`; the ops scripts wait up to 40 seconds per request. On
2026-12-19, a cold `/api/ready` probe after more than an hour idle returned HTTP
200 in 7.4 seconds on `d8f6c27`, and manual production smoke (10/10) and uptime
(3/3) dispatches passed. Scheduled re-runs remain subject to GitHub's delayed
dispatcher; keep triggering manual `workflow_dispatch` runs after deployments,
and monitor
`GET /repos/rudrasaipranav3-ops/Fin-E-Scale/actions/runs?event=schedule` while
GitHub scheduler timing remains delayed.

Checks performed:

1. Frontend `GET /` returns HTTP 200 and contains the Fin E-Scale marker.
2. API `GET /api/health` returns HTTP 200 with `status: "OK"` and
   `databaseStatus: "connected"`.
3. API `GET /api/ready` returns HTTP 200 with `status: "READY"` and both
   `checks.database` and `checks.mlService` set to `true`. This exercises the
   ML service through the backend's readiness probe.
4. Optional direct ML probe: when `UPTIME_ML_URL` is set, `GET <url>/health`
   must return HTTP 200 with `success: true` and `status: "OK"`.

Configuration:

| Setting | Default | Notes |
| --- | --- | --- |
| Repository variable `UPTIME_BASE_URL` | `https://fin-e-scale.vercel.app` | Overrides the base URL for scheduled/manual runs |
| Repository variable `UPTIME_ML_URL` | unset | Enables the optional direct ML `/health` probe |
| Repository secret `ALERT_WEBHOOK_URL` | unset | Optional webhook notified when the uptime job fails |
| Repository variable `ALERT_WEBHOOK_FORMAT` | `auto` | `auto`, `slack`, `discord`, or `generic` |
| Manual input `base_url` | production alias | Overrides the base URL for one manual run |

The repository variable `UPTIME_BASE_URL` is set to the production alias.
`UPTIME_ML_URL` is intentionally left unset for the current Vercel deployment:
the ML service is an internal Vercel service binding (`ML_SERVICE_URL`) with no
public hostname, and `/api/ready` already probes it from the backend on every
run. Set `UPTIME_ML_URL` if the ML service later gets a public health endpoint.

Configure repository variables and secrets under **Settings -> Secrets and
variables -> Actions**. Do not point `UPTIME_BASE_URL` at a private Vercel
deployment URL: those URLs require Vercel SSO and redirect, which the check
correctly treats as a failure (it does not follow redirects).

### Failure Notifications

GitHub Actions failure emails are delivered according to each repository
watcher's personal GitHub notification settings. For team channels, configure
the optional webhook alert step:

1. Create an incoming webhook in Slack or Discord (or any HTTPS endpoint that
   accepts JSON).
2. Add the repository secret `ALERT_WEBHOOK_URL` with the webhook URL under
   **Settings -> Secrets and variables -> Actions -> Secrets**.
3. Optionally add the repository variable `ALERT_WEBHOOK_FORMAT` (`auto`
   detects `hooks.slack.com` and Discord hosts; otherwise `generic`). Set it
   explicitly to `slack`, `discord`, or `generic` for custom endpoints.
4. When `.github/workflows/uptime.yml` fails, its `Send failure notification`
   step runs `node scripts/ops/notify-failure.mjs` and posts the target URL,
   failed run URL, and release SHA to the webhook. Without
   `ALERT_WEBHOOK_URL` the step logs a skip message and makes no network call.

Current status (2027-01-02): `UPTIME_BASE_URL` is set to
`https://fin-e-scale.vercel.app`; `UPTIME_ML_URL` stays unset by design
because the ML service is an internal Vercel service binding already checked
through `/api/ready`. `ALERT_WEBHOOK_URL` is still unset because no
Slack/Discord/generic webhook endpoint has been provided; add the secret and
optionally `ALERT_WEBHOOK_FORMAT` when a channel webhook exists.

Webhook payloads:

| Format | Payload |
| --- | --- |
| `slack` | `{ "text": "<failure message with target and run URL>" }` |
| `discord` | `{ "content": "<failure message>", "allowed_mentions": { "parse": [] } }` |
| `generic` | `{ "event": "uptime_failure", "text": "...", "baseUrl": "...", "mlUrl": "...", "runUrl": "...", "repository": "...", "ref": "...", "sha": "...", "workflow": "...", "githubEvent": "...", "checkedAt": "..." }` |

Test the notifier locally against your webhook (or a local mock server):

```powershell
$env:ALERT_WEBHOOK_URL = "https://hooks.slack.com/services/..."
$env:ALERT_WEBHOOK_FORMAT = "slack"
$env:UPTIME_BASE_URL = "https://fin-e-scale.vercel.app"
$env:RUN_URL = "https://github.com/rudrasaipranav3-ops/Fin-E-Scale/actions/runs/0"
node scripts/ops/notify-failure.mjs
Remove-Item Env:ALERT_WEBHOOK_URL, Env:ALERT_WEBHOOK_FORMAT, Env:UPTIME_BASE_URL, Env:RUN_URL
```

The notifier never prints the webhook URL.

Local usage:

```powershell
node scripts/ops/uptime-check.mjs
node scripts/ops/uptime-check.mjs --base-url https://fin-e-scale.vercel.app
node scripts/ops/uptime-check.mjs --base-url https://fin-e-scale.vercel.app --ml-url https://ml.example.com --json
```

A failed check exits non-zero, failing the workflow run. For reliable paging,
connect GitHub Actions failure notifications to your alerting channel or point
an external uptime monitor at the same endpoints. GitHub Actions caveats:

- Scheduled runs can be delayed during periods of high load.
- GitHub disables scheduled workflows in repositories with no activity for 60
  days; re-enable the workflow if that happens.
- The production alias is a single-region/platform dependency. An external
  monitor outside GitHub adds an independent vantage point.

### Production Smoke Test Workflow

`.github/workflows/smoke.yml` runs the full smoke test on manual
`workflow_dispatch` (optional `base_url` input) and daily at 06:00 UTC, and
covers the public checks plus the authenticated login -> `/api/auth/me` ->
`/api/dashboard/summary` -> logout flow when the repository secrets
`SMOKE_EMAIL` and `SMOKE_PASSWORD` are set. Without those secrets it still runs
the public checks and reports the authenticated flow as skipped. The dedicated
smoke-test account is a normal non-admin user created through the production
registration endpoint; its credentials are stored outside the repository and
configured as the repository secrets `SMOKE_EMAIL` and `SMOKE_PASSWORD`, never
in repository files. The workflow uses the same `scripts/ops/smoke-test.mjs`
script documented below. Both secrets are configured for the dedicated
non-admin smoke account, and the authenticated production smoke run on
2026-12-17 passed 10/10 checks.

### Smoke Test vs Uptime Check

- **Uptime check** is lightweight and runs continuously. It checks availability
  and readiness only.
- **Production smoke test** (`node scripts/ops/smoke-test.mjs`) is deeper and
  should run after every deployment. It verifies public page content, security
  headers, CSP, HSTS on HTTPS deployments, release header/meta consistency, API
  health/readiness headers and payloads, and an optional authenticated flow
  (`POST /api/auth/login` -> `GET /api/auth/me` -> `GET /api/dashboard/summary`
  -> `POST /api/auth/logout`) using `SMOKE_EMAIL` and `SMOKE_PASSWORD`.

---

## Health Endpoint Contracts

### `GET /api/health` (liveness)

Runs `SELECT 1` against PostgreSQL.

- `200`: `success: true`, `status: "OK"`, `server: "online"`,
  `database: "PostgreSQL"`, `databaseStatus: "connected"`, `environment`,
  `release`, `timestamp`
- `503`: `success: false`, `status: "ERROR"`, `databaseStatus: "disconnected"`,
  plus `environment`, `release`, `timestamp`, and a safe message

### `GET /api/ready` (readiness)

Checks PostgreSQL and calls `${ML_SERVICE_URL}/health`, retrying up to 3 attempts
with a 10 second per-attempt timeout inside a 25 second total budget so a slow
ML cold start does not produce a transient `mlService: false` readiness failure.
The backend service sets `maxDuration: 35` for its functions in `vercel.json`,
and the ops smoke/uptime scripts default to a 40 second per-request timeout.
The ML service imports pandas/numpy/scikit-learn lazily only inside the
forecast and segmentation handlers, so `/health` cold starts do not load the
heavy ML stack.

- `200`: `success: true`, `status: "READY"`, `checks: { database: true, mlService: true }`, `environment`, `release`, `timestamp`
- `503`: `success: false`, `status: "NOT_READY"`, `checks` shows which dependency
  failed

### `GET /health` (ML service)

Returns `{ "success": true, "status": "OK", "service": "ml-service" }` without
loading pandas, numpy, or scikit-learn at application startup; those libraries
are lazy-loaded on the first forecast/segmentation request.

---

## Runbook: Alert Triage

1. Confirm the failing check with
   `node scripts/ops/uptime-check.mjs --json`.
2. If `/api/health` fails: check backend logs and PostgreSQL availability.
3. If `/api/health` passes but `/api/ready` fails with
   `mlService: false`: check the ML service health, deployment, and
   `ML_SERVICE_URL` binding.
4. If the frontend fails: check the Vercel production deployment and alias,
   then run `node scripts/ops/smoke-test.mjs`.
5. If the failure follows a deployment, follow
   [`docs/operations/rollback-checklist.md`](./rollback-checklist.md).
6. Capture the failing release from `X-Release` or `/api/health` and correlate
   with Sentry events and structured logs.
