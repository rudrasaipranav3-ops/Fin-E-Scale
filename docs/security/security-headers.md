# Security Headers Review

This document records the production security headers applied by the Next.js
frontend (`frontend/next.config.ts`) and the Express backend
(`backend/src/app.js` / Helmet), the rationale for the policies, and how to
verify them.

The headers are enforced in code and covered by automated tests:

- `backend/tests/api.test.js` asserts API headers and health/ready release
  fields
- `frontend/e2e/public.spec.ts` asserts frontend headers and the
  `app-release` meta tag
- `scripts/ops/smoke-test.mjs` verifies deployed headers end to end

---

## Header Matrix

### Frontend (Next.js, all routes via `headers()` in `next.config.ts`)

| Header | Value | Notes |
| --- | --- | --- |
| `Content-Security-Policy` | See policy below | Production excludes `'unsafe-eval'`; dev adds it plus HMR WebSocket/localhost sources |
| `X-Content-Type-Options` | `nosniff` | Prevents MIME sniffing |
| `X-Frame-Options` | `DENY` | Complements CSP `frame-ancestors 'none'` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Sends origin only to cross-origin destinations |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` | Disables unused browser features |
| `X-Permitted-Cross-Domain-Policies` | `none` | Blocks legacy cross-domain policy files |
| `X-Release` | Resolved release identifier | `SENTRY_RELEASE` -> `APP_RELEASE` -> `VERCEL_GIT_COMMIT_SHA` -> `GITHUB_SHA` -> `development` |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` | Only when `VERCEL=1` or `ENABLE_HSTS=true` |
| `X-Powered-By` | removed | `poweredByHeader: false` |

Frontend CSP construction:

```text
default-src 'self';
script-src 'self' 'unsafe-inline' ['unsafe-eval' in development only];
style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:;
font-src 'self' data:;
connect-src 'self' <NEXT_PUBLIC_API_URL origin, if set> <NEXT_PUBLIC_SENTRY_DSN origin, if set> [dev: ws: http://localhost:* http://127.0.0.1:*];
worker-src 'self' blob:;
media-src 'self';
object-src 'none';
base-uri 'self';
form-action 'self';
frame-ancestors 'none'
[; upgrade-insecure-requests when VERCEL=1 or ENABLE_UPGRADE_INSECURE_REQUESTS=true]
```

Notes:

- On Vercel production, `NEXT_PUBLIC_API_URL` is intentionally unset so the
  browser calls same-origin `/api/*` and Vercel rewrites to the backend service;
  `'self'` covers API calls. In the CI full-stack build,
  `NEXT_PUBLIC_API_URL=http://localhost:5001` adds that origin.
- `NEXT_PUBLIC_SENTRY_DSN` adds only the Sentry origin to `connect-src` at
  build time. No Sentry source is added when the DSN is unset.
- Browser source map upload is opt-in through `withSentryConfig` and requires
  server-side `SENTRY_ORG`, `SENTRY_PROJECT`, and `SENTRY_AUTH_TOKEN` build
  variables. Without them no browser source maps are emitted; when enabled,
  maps are uploaded to Sentry and deleted from build output.
- `upgrade-insecure-requests` and HSTS are gated on `VERCEL=1` or explicit
  `ENABLE_UPGRADE_INSECURE_REQUESTS=true` / `ENABLE_HSTS=true` so local
  production-mode HTTP testing (`next start`) is not broken.
- `X-Release` is also exposed in page metadata as
  `<meta name="app-release" content="...">`.

### Backend (Express + Helmet, all responses)

| Header | Value | Source |
| --- | --- | --- |
| `Content-Security-Policy` | `default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` | Helmet with `useDefaults: false` |
| `X-Content-Type-Options` | `nosniff` | Helmet |
| `X-Frame-Options` | `DENY` | Helmet `frameguard: { action: "deny" }` |
| `Referrer-Policy` | `no-referrer` | Helmet default |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` | Explicit middleware |
| `X-Permitted-Cross-Domain-Policies` | `none` | Explicit middleware |
| `Cross-Origin-Resource-Policy` | `cross-origin` | Helmet `crossOriginResourcePolicy` (API is called from the frontend origin) |
| `Cross-Origin-Opener-Policy` | `same-origin` | Helmet default |
| `Origin-Agent-Cluster` | `?1` | Helmet default |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` | Helmet default (also on Vercel HTTPS) |
| `X-DNS-Prefetch-Control` | `off` | Helmet default |
| `X-Download-Options` | `noopen` | Helmet default |
| `X-XSS-Protection` | `0` | Helmet default (modern browsers ignore it) |
| `X-Powered-By` | removed | Helmet |

The API only returns JSON, so its CSP allows no documents, plugins, forms, or
framing. `cross-origin` CORP is intentional so the separate frontend origin
(`https://fin-e-scale.vercel.app` and allowed preview origins) can call the API
with credentials; CORS remains restricted by the allow-list in
`backend/src/app.js`.

---

## CSP Rationale and Tradeoffs

### Why `'unsafe-inline'` for scripts and styles?

The public pages are statically rendered at build time. Next.js injects inline
hydration/bootstrap scripts into the HTML, and the app includes one inline,
static theme bootstrap script to resolve the account `theme_preference` cookie
(a non-sensitive, allowlisted UI preference) with a `localStorage` fallback to
the stored light/dark/system preference before first paint
(`frontend/src/app/layout.tsx`). The script reads the cookie client-side and
validates its value against the allowlist; it is never interpolated into the
HTML or trusted for authorization. Tailwind/Next styling also uses inline style
attributes and style tags.

A nonce-based strict `script-src` would require dynamic rendering (or
middleware-generated nonces plus dynamic rendering) for every route, changing
the deployment's caching/performance characteristics and the Lighthouse
baseline. That was deliberately avoided in Phase 7 to preserve the validated
static build and performance budgets. Production therefore allows
`'unsafe-inline'` for scripts/styles but still blocks external scripts, eval,
plugins, framing, and arbitrary network destinations.

Residual risk is reduced by:

- React escaping of rendered data; the only `dangerouslySetInnerHTML` usage is
  the static theme script constant in `layout.tsx` (contains only allowlisted
  constants; the runtime cookie value is read and allowlist-validated in the
  browser, never injected into markup or trusted for authorization)
- No third-party analytics or ad scripts
- `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`,
  `frame-ancestors 'none'`, and `X-Frame-Options: DENY`
- API responses using a separate `default-src 'none'` CSP and never rendering
  HTML
- `connect-src` limited to same-origin, configured API origin, and configured
  Sentry origin

### Future hardening options

- Hash the static theme script and move to a hash/nonce-based CSP for scripts
  (requires auditing Next inline scripts and possibly dynamic rendering)
- Remove `'unsafe-inline'` from `style-src` once all inline styles are removed
- Enable HSTS/preload at the platform edge for all subdomains and confirm
  before submitting to the preload list

### Development vs production

| Setting | Development (`next dev`) | Production build (`next start` / Vercel) |
| --- | --- | --- |
| `script-src` | adds `'unsafe-eval'` for HMR | no `'unsafe-eval'` |
| `connect-src` | adds `ws:`, `http://localhost:*`, `http://127.0.0.1:*` | only `'self'`, optional API/Sentry origins |
| HSTS | off by default | on when `VERCEL=1` or `ENABLE_HSTS=true` |
| `upgrade-insecure-requests` | off by default | on when `VERCEL=1` or `ENABLE_UPGRADE_INSECURE_REQUESTS=true` |

---

## CSRF and Origin Protection

Authentication uses an `HttpOnly` `auth_token` cookie. Because browser
requests include that cookie automatically, the API layers CSRF defenses that
do not require changing the browser API contract:

- **Origin/Referer allow-list**: `requireTrustedOrigin` in
  `backend/src/app.js` runs after `cookieParser()` and rejects every unsafe
  method (`POST`, `PUT`, `PATCH`, `DELETE`) whose `Origin` (or, when `Origin`
  is absent, `Referer`) is not in the configured allow-list. Requests with
  neither header are limited to non-browser callers such as the smoke-test
  script and monitoring jobs; browsers send `Origin` on cross-origin unsafe
  requests.
- **CORS allow-list with credentials**: `cors` only reflects
  `Access-Control-Allow-Origin` for allowed origins and blocks others before
  route handlers run. Cross-origin JSON requests also require a preflight.
- **SameSite cookies**: the `auth_token` cookie is always `HttpOnly` and
  `SameSite=Lax` (and `Secure` in production). Production is served through
  same-origin `/api/*` rewrites, so Lax does not affect legitimate requests
  while withholding the cookie from cross-site state-changing requests.
  `requireTrustedOrigin` remains as defense-in-depth for the allowed origin
  list and any future cross-site deployment. The separate `theme_preference`
  cookie is intentionally non-HttpOnly so the static pre-paint bootstrap script
  can read it; it is limited to the `dark`/`light`/`system` allowlist, carries
  no personal or authentication data, is never trusted for authorization, and
  uses the same `SameSite=Lax`, `Secure`-in-production, `Path=/` protections.
- **No state-changing GET routes**: logout and all mutations use
  `POST`/`PATCH`/`PUT`/`DELETE` and are covered by the origin check.

CodeQL's `js/missing-token-validation` query only recognizes token-library
middleware (`csurf`, `tiny-csrf`, `lusca`, etc.). The origin-based defense
above is the implemented CSRF control; the query alert on `cookieParser()` is
dismissed with this rationale rather than adding an unused token dependency.

---

## Verification

### Automated

```powershell
# Backend header assertions + health/ready release fields
cd backend
npm test

# Public E2E header + release meta assertions (uses production build when CI=true)
cd ../frontend
$env:CI = "true"
npx playwright test --config playwright.config.ts e2e/public.spec.ts

# Deployed smoke test (includes CSP, headers, HSTS on HTTPS, release consistency)
cd ..
node scripts/ops/smoke-test.mjs --base-url https://fin-e-scale.vercel.app
```

### Manual (live deployment)

PowerShell:

```powershell
$r = Invoke-WebRequest -Uri "https://fin-e-scale.vercel.app/" -UseBasicParsing
$r.Headers["Content-Security-Policy"]
$r.Headers["X-Release"]
$r.Headers["Strict-Transport-Security"]

(Invoke-WebRequest -Uri "https://fin-e-scale.vercel.app/api/health" -UseBasicParsing).Headers["Content-Security-Policy"]
```

curl:

```bash
curl -sI https://fin-e-scale.vercel.app/ | grep -iE 'content-security-policy|x-frame-options|x-content-type-options|referrer-policy|permissions-policy|x-release|strict-transport-security|x-powered-by'
curl -sI https://fin-e-scale.vercel.app/api/health | grep -iE 'content-security-policy|x-frame-options|permissions-policy|x-powered-by'
```

Expected: CSP and hardening headers on both, `X-Powered-By` absent, `X-Release`
matching the landing page `app-release` meta tag and `/api/health` `release`,
and HSTS present on the HTTPS production alias.

### Local production build check

```powershell
cd frontend
$env:JWT_SECRET = "ci-build-placeholder"
$env:NEXT_PUBLIC_API_URL = ""
$env:APP_RELEASE = "local-check"
npm run build
npm run start -- -p 3201
```

Then inspect `http://localhost:3201/` headers. Add
`ENABLE_HSTS=true` and `ENABLE_UPGRADE_INSECURE_REQUESTS=true` if you want to
preview HTTPS-only directives locally (not recommended for plain HTTP testing).
