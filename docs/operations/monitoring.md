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

---

## Sentry Error Tracking

Sentry is **optional and environment-gated**. When no DSN is configured the
application makes no Sentry network calls, and the browser SDK is not loaded
into the client bundle. Configure it separately for the frontend and backend
Sentry projects.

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
6. Trigger a controlled test error in a staging/preview deployment and confirm
   the event appears in Sentry with the matching release, environment, and no
   cookies/headers/bodies.

Source map upload is not configured in Phase 7. Browser stack traces may be
minified in Sentry until `withSentryConfig` and a server-side
`SENTRY_AUTH_TOKEN` (never exposed as `NEXT_PUBLIC_*`) are added. Server routes
and API error tags remain readable without source maps.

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
| Manual input `base_url` | production alias | Overrides the base URL for one manual run |

Configure repository variables under **Settings -> Secrets and variables ->
Actions -> Variables**. Do not point `UPTIME_BASE_URL` at a private Vercel
deployment URL: those URLs require Vercel SSO and redirect, which the check
correctly treats as a failure (it does not follow redirects).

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

Checks PostgreSQL and calls `${ML_SERVICE_URL}/health` with a 1.5 second timeout.

- `200`: `success: true`, `status: "READY"`, `checks: { database: true, mlService: true }`, `environment`, `release`, `timestamp`
- `503`: `success: false`, `status: "NOT_READY"`, `checks` shows which dependency
  failed

### `GET /health` (ML service)

Returns `{ "success": true, "status": "OK", "service": "ml-service" }`.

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
