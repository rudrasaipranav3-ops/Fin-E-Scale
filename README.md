# Fin E-Scale

## AI-Powered E-Commerce Sales Forecasting and Customer Analytics

Fin E-Scale is a full-stack e-commerce analytics and decision-support platform that combines transactional analytics, customer intelligence, machine learning, sales forecasting, explainability, and notification-driven business insights in a unified dashboard.

The system is organized into three services:

- **Frontend** — Next.js, React, TypeScript, Tailwind CSS, Recharts, Three.js
- **Backend** — Node.js, Express.js, Prisma, PostgreSQL, Nodemailer
- **ML Service** — Python, FastAPI, Pandas, NumPy, and the machine-learning dependencies defined in `requirements.txt`

---

## Table of Contents

- [Overview](#overview)
- [Objectives](#objectives)
- [Key Features](#key-features)
- [Architecture](#architecture)
- [Technology Stack](#technology-stack)
- [Project Structure](#project-structure)
- [Application Modules](#application-modules)
- [Sales Forecasting](#sales-forecasting)
- [Forecast Intelligence Pipeline](#forecast-intelligence-pipeline)
- [Notification System](#notification-system)
- [Authentication](#authentication)
- [Role-Based Access Control](#role-based-access-control)
- [Database](#database)
- [API Overview](#api-overview)
- [Prerequisites](#prerequisites)
- [Installation and Setup](#installation-and-setup)
- [Running the Application](#running-the-application)
- [Testing and Validation](#testing-and-validation)
- [Frontend Quality Gates](#frontend-quality-gates)
- [Responsive Design](#responsive-design)
- [Security and Environment Configuration](#security-and-environment-configuration)
- [Production Operations](#production-operations)
- [Known Non-Blocking Warning](#known-non-blocking-warning)
- [Deployment Preparation](#deployment-preparation)
- [Future Scope](#future-scope)
- [Limitations](#limitations)
- [Project Status](#project-status)

---

## Overview

E-commerce applications generate large volumes of customer, product, order, and revenue data. Turning this data into useful business decisions requires more than conventional historical reporting.

Fin E-Scale provides an integrated platform for:

- Sales performance analysis
- Customer segmentation
- Customer churn analysis
- Customer Lifetime Value (CLV)
- Market basket analysis
- Product recommendations
- Sales forecasting
- Forecast explainability
- Business insights
- Risk alerts
- Automated notifications
- Interactive decision-support dashboards

The platform follows a data-to-decision workflow:

```text
E-Commerce Data
      |
      v
Data & Business Analytics
      |
      +-----------------------------+
      |                             |
      v                             v
Customer Intelligence        Sales Forecasting
      |                             |
      |                       V4.1 Forecast
      |                             |
      |                       Explainability
      |                             |
      |                    Business Interpretation
      |                             |
      +-------------+---------------+
                    |
                    v
        Recommendations / Risk Alerts
                    |
                    v
              Notifications
                    |
                    v
        Decision-Support Dashboard
```

---

## Objectives

The primary objectives of SmartSales AI are to:

1. Analyze historical e-commerce transaction data.
2. Provide an interactive business intelligence dashboard.
3. Identify meaningful customer segments.
4. Analyze potential customer churn.
5. Estimate Customer Lifetime Value.
6. Discover product purchasing relationships.
7. Generate product recommendations.
8. Forecast future sales using the validated V4.1 forecasting pipeline.
9. Provide interpretable forecast information.
10. Generate business-oriented insights and risk alerts.
11. Deliver important analytical events through notifications.
12. Provide a centralized interface for data-driven business decision support.

---

# Key Features

## 1. Authentication

The application provides authenticated access to the analytics platform.

Implemented functionality includes:

- User login
- Session verification
- Protected dashboard access
- Password change with other-session revocation
- Password reset with all-session revocation
- Self-service account deletion with password and email confirmation
- Self-service account data export (download a JSON copy of the signed-in account's own data; passwords and reset codes are excluded)
- Email OTP generation
- OTP verification
- Password reset after successful OTP verification

---

## 2. Business Intelligence Dashboard

The dashboard provides a centralized view of e-commerce performance.

It includes:

- KPI and summary information
- Revenue analysis
- Order analysis
- Product performance
- Recent orders
- Customer analytics
- Interactive charts
- Forecasting
- Recommendations
- Business insights
- Risk alerts
- Automated model monitoring and drift signals
- Notifications
- Saved dashboard preferences for default forecast horizon, historical date range, and comfortable/compact density
- Account-synced light/dark/system color theme with a backend-delivered pre-paint cookie, local cache fallback, live OS scheme tracking, and cross-tab updates
- Global command palette (Ctrl/⌘ + K)
- CSV export, print/PDF report, and shareable deep links
- Customer 360 profile drawer

The dashboard has been validated across desktop, tablet, and mobile viewport sizes.

---

## 3. Customer Segmentation

Customer segmentation analyzes purchasing behavior and groups customers into meaningful segments.

The results can support:

- Customer targeting
- Marketing segmentation
- Retention strategies
- Personalized engagement

---

## 4. Churn Analysis

The churn module identifies customers who may be at risk of becoming inactive.

Potential business applications include:

- Retention campaigns
- Re-engagement strategies
- Customer relationship management
- Targeted offers

---

## 5. Customer Lifetime Value

The CLV module provides an estimate of the long-term economic value associated with customers.

This can help businesses:

- Prioritize valuable customers
- Support retention decisions
- Compare customer value
- Guide marketing allocation

---

## 6. Market Basket Analysis

Market basket analysis identifies relationships between products purchased together.

These relationships can support:

- Cross-selling
- Product bundling
- Promotional planning
- Store merchandising
- Recommendation strategies

---

## 7. Product Recommendations

The recommendation module provides product recommendation functionality based on the analytical/ML pipeline.

Recommendations can support:

- Cross-selling
- Upselling
- Product discovery
- Personalized shopping experiences

---

## 8. Automated Model Monitoring

The **Model Monitoring** dashboard tab provides a read-only view of model health and drift signals computed from persisted ML outputs, the active dataset, and recent completed orders. It requires no schema migration and does not retrain models.

- Tracks customer segmentation, churn prediction, CLV, recommendations, market basket, and sales forecasting
- Reports freshness, sample size, customer coverage, model versions, and module-specific metrics
- Emits severity-tagged signals for missing runs, stale outputs, low coverage, concentrated churn risk, churn/CLV distribution shift between runs, low CLV confidence, degraded forecast accuracy, limited backtesting, and empty association results
- Compares the latest 28-day completed-order revenue window with the preceding 28-day window, anchored on the latest completed order so historical datasets remain comparable
- Exposed by the authenticated, user-scoped `GET /api/monitoring/overview` endpoint and refreshed on demand from the dashboard
- Maps active warning/critical signals (including revenue drift) to deduplicated in-app notifications on `POST /api/monitoring/alerts`, respecting forecast, risk, and recommendation alert preferences
- Provides a **Check alerts** action in the Model Monitoring tab with inline results, refreshes the dashboard notification bell/dropdown, and shows type-specific notification icons
- Gives administrators an aggregate-only **Platform Monitoring** card in Settings and `GET /api/admin/monitoring/overview` with account/model/signal/drift/alert counts across accounts, never per-account or customer records
- Does not run scheduled evaluations, background jobs, email/webhook delivery, or model retraining

Signal thresholds, response details, and alert preference mapping are documented in [`docs/operations/model-monitoring.md`](docs/operations/model-monitoring.md).

---

## 9. Productivity and Reporting

The dashboard includes a set of workflow features that make the analytics usable day to day.

- **Command palette** — press `Ctrl + K` (or `⌘ + K`) to jump to any dashboard section, search customers by name, email or external ID, copy the current share link, or trigger the recommendation engine.
- **Customer 360** — search for a customer and open a side panel with lifetime metrics, segment, churn risk, predicted CLV, recent orders and product recommendations.
- **Exports** — every major table has an export menu that writes a UTF-8 CSV, opens the browser print dialog (Save as PDF), or copies a shareable link to the current dashboard view.
- **Shareable deep links** — the active section is reflected in the URL as `/dashboard?tab=<section>`, so views can be bookmarked, refreshed or sent to a teammate.
- **Toast notifications** — long-running actions such as recommendation runs report success and failure with non-blocking toasts instead of silent console errors.
- **Light & dark themes** — the product defaults to the original dark neon look. The sun/moon button in the dashboard and settings headers switch between explicit light and dark themes, and the **Color theme** selector in Settings offers **Dark**, **Light**, and **System**. **System** follows your device color scheme (`prefers-color-scheme`) and updates live when the OS changes without rewriting the saved preference; the signed-in preference is saved to the account (`UserSettings.theme`), delivered in a readable `theme_preference` cookie and mirrored to `localStorage`, and applied before first paint so both reloads and the first sign-in in a fresh browser apply the saved account theme without a default-theme flash. A fresh browser session receives the saved theme cookie on sign-in, and other open tabs follow local theme changes.

---

# Architecture

Fin E-Scale uses a three-service architecture.

```text
                         SmartSales AI
                              |
             +----------------+----------------+
             |                |                |
             v                v                v
        Next.js            Express           FastAPI
        Frontend           Backend          ML Service
             |                |                |
             |                v                |
             |            Prisma ORM           |
             |                |                |
             |                v                |
             |           PostgreSQL            |
             |                                 |
             +---------------+-----------------+
                             |
                             v
                    Analytics & ML Results
```

### Frontend

Responsible for:

- User interface
- Authentication screens
- Dashboard rendering
- Charts and visualizations
- Forecast presentation
- Business insights
- Recommendations
- Risk alerts
- Notification interface
- Responsive behavior

### Backend

Responsible for:

- Authentication
- API routing
- Database access
- Analytics orchestration
- Dataset management
- Forecast orchestration
- Forecast intelligence
- Notification management
- Email/OTP functionality

### ML Service

Responsible for machine-learning and analytical operations exposed through FastAPI APIs, including the project's customer analytics and forecasting capabilities.

---

# Technology Stack

## Frontend

| Technology | Purpose |
|---|---|
| Next.js 16.2.12 | React application framework |
| React | UI development |
| TypeScript | Type-safe frontend development |
| Tailwind CSS | Styling and responsive UI |
| Recharts | Data visualization |
| Three.js | 3D/visual effects |
| React Three Fiber | Three.js integration with React |
| React Three Drei | Three.js helper components |
| Playwright | End-to-end, accessibility, keyboard and visual tests |
| axe-core | Automated accessibility scans |
| Lighthouse CI | Performance, accessibility, LCP and CLS budgets |

Installed Three.js-related versions validated in the project:

```text
@react-three/drei   10.7.7
@react-three/fiber   9.7.0
three                0.185.1
```

## Backend

| Technology | Purpose |
|---|---|
| Node.js | Runtime |
| Express.js | REST API framework |
| Prisma | ORM/database access |
| PostgreSQL | Relational database |
| Nodemailer | Email/SMTP functionality |

## ML Service

| Technology | Purpose |
|---|---|
| Python | ML service runtime |
| FastAPI | ML API framework |
| Pandas | Data processing |
| NumPy | Numerical processing |
| `requirements.txt` | Python dependency definition |

---

# Project Structure

```text
Fin E-Scale/
│
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── ...
│   │
│   ├── src/
│   │   ├── controllers/
│   │   │   ├── analytics.controller.js
│   │   │   ├── auth.controller.js
│   │   │   ├── dashboard.controller.js
│   │   │   ├── dataset.controller.js
│   │   │   ├── notification.controller.js
│   │   │   └── recommendation.controller.js
│   │   │
│   │   ├── routes/
│   │   │   ├── analytics.routes.js
│   │   │   ├── auth.routes.js
│   │   │   ├── dashboard.routes.js
│   │   │   ├── dataset.routes.js
│   │   │   └── notification.routes.js
│   │   │
│   │   ├── services/
│   │   │   ├── analytics.service.js
│   │   │   ├── dataset-quality.service.js
│   │   │   ├── forecastExplainability.service.js
│   │   │   ├── forecastInsights.service.js
│   │   │   └── notification.service.js
│   │   │
│   │   ├── middleware/
│   │   │   ├── auth.middleware.js
│   │   │   └── upload.middleware.js
│   │   │
│   │   ├── lib/
│   │   │   ├── email.js
│   │   │   └── prisma.js
│   │   │
│   │   ├── utils/
│   │   │   └── forecast.utils.js
│   │   │
│   │   └── server.js
│   │
│   └── .env
│
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── auth/
│   │   │   ├── dashboard/
│   │   │   ├── explore/
│   │   │   ├── globals.css
│   │   │   ├── layout.tsx
│   │   │   └── page.tsx
│   │   │
│   │   ├── components/
│   │   │   ├── canvas/
│   │   │   ├── dataset/
│   │   │   ├── forecast/
│   │   │   ├── notifications/
│   │   │   └── ui/
│   │   │
│   │   ├── lib/
│   │   ├── types/
│   │   └── utils/
│   │
│   └── .env.local
│
├── ml-service/
│   ├── app/
│   │   ├── api/
│   │   ├── schemas/
│   │   ├── services/
│   │   ├── __init__.py
│   │   └── main.py
│   │
│   ├── requirements.txt
│   └── .gitignore
│
├── docs/
│   ├── operations/
│   │   ├── monitoring.md
│   │   ├── backup-restore.md
│   │   ├── restore-drill.md
│   │   ├── rollback-checklist.md
│   │   ├── incident-response.md
│   │   ├── performance-baseline.md
│   │   └── phase-8-checklist.md
│   └── security/
│       ├── security-headers.md
│       ├── dependency-triage.md
│       └── secret-management.md
│
├── scripts/
│   └── ops/
│       ├── http.mjs
│       ├── smoke-test.mjs
│       ├── uptime-check.mjs
│       ├── notify-failure.mjs
│       ├── backup-database.mjs
│       ├── decrypt-backup.mjs
│       └── load-test.mjs
│
├── .github/
│   ├── dependabot.yml
│   └── workflows/
│       ├── ci.yml
│       ├── uptime.yml
│       ├── smoke.yml
│       ├── backup.yml
│       ├── codeql.yml
│       └── dependency-review.yml
│
└── README.md
```

---

# Application Modules

The dashboard provides the following major analytics areas:

```text
Overview
Segmentation
Churn
CLV
Basket Analysis
Recommendations
Forecasting
Model Monitoring
```

The notification system is available through the dashboard header notification control.

---

# Sales Forecasting

Sales forecasting is a core Fin E-Scale capability.

The validated forecasting model/pipeline is identified as:

```text
sales-forecast-v4.1
```

The forecasting endpoint accepts a forecast horizon and processes completed order history before requesting predictions from the ML service.

The system supports configurable forecast horizons, including the validated 30-day forecasting workflow.

The dashboard loads the signed-in user's saved dashboard preferences before initializing its modules. The saved forecast horizon (`7`, `14`, `30`, `60`, or `90` days) selects the initial forecast horizon and is sent on the initial forecast run; the saved historical date range (`7d`, `30d`, `90d`, or `180d`) selects the matching historical revenue filter (`7`, `30`, `90`, or `180` days, plus **All History**); and **Compact** density tightens dashboard spacing while **Comfortable** preserves the original layout. If preferences cannot be loaded or contain invalid values, the dashboard falls back to the backend defaults (`30` days, `30d`, `comfortable`). The saved date range filters the populated historical revenue rows, and the forecasting run response includes a continuous daily historical series covering up to 365 UTC calendar days (with an `observed` flag per day) alongside the forecast points so the table and chart render both history and forecast. The V4.1 model input remains fixed at the latest 90 days, so older orders are display-only history.

## Forecasting Flow

```text
Completed Order History
          |
          v
Historical Data Preparation
          |
          v
Historical Coverage Validation
          |
          v
V4.1 Forecast Request
          |
          v
ML Service Prediction
          |
          v
Forecast Validation
          |
          v
Forecast Persistence
          |
          v
Business Insights
          |
          v
Recommendations / Risk Alerts
          |
          v
Forecast Explainability
          |
          v
Notifications
```

The V4.1 pipeline is considered frozen for the final project. No V4.2 model or additional model tuning is part of the validated implementation.

---

# Forecast Intelligence Pipeline

Fin E-Scale extends the forecast output into business-oriented intelligence.

```text
Forecast
   |
   +--> Model Comparison
   |
   +--> Business Insights
   |
   +--> Recommendations
   |
   +--> Risk Alerts
   |
   +--> Explainability
   |
   +--> Notifications
```

This architecture separates numerical prediction from interpretation and decision support.

The frontend contains dedicated components for:

```text
ForecastSummaryCards
RevenueForecastChart
ForecastTable
ForecastTrendCards
ModelComparisonCard
BusinessInsightsPanel
AIRecommendations
RiskAlerts
ForecastExplainability
```

---

# Notification System

The notification system converts important analytical events into user-facing notifications.

## Supported Operations

- Retrieve notifications with server-side type/read-status/priority filtering, inclusive UTC creation-date (`from`/`to`) filtering, case-insensitive search, and newest/oldest sorting
- Paginate notifications with validated `limit` and `offset` parameters or keyset `cursor` pagination, with a customizable dashboard page size (`10`, `20`, `50`, or `100`) remembered in browser `localStorage`
- Display global unread, read, total, and filtered pagination counts
- Mark an individual notification as read
- Mark all notifications as read
- Clear all read notifications while preserving unread ones, or limit the clear to read notifications older than a validated `olderThanDays` retention window (`1`-`3650` days)
- Delete individual notifications
- Refresh notifications
- Display notification priority
- Associate notifications with dates and metrics
- Enforce existing `forecastAlerts`, `riskAlerts`, and `recommendationAlerts` preferences when forecast analytics generates notifications

The dashboard notification dialog exposes filter chips (**All**, **Unread**,
**Risk**, **Forecast**, **Recommendations**, **Monitoring**), a debounced
search box, a newest/oldest sort selector, a priority selector, inclusive
**From date**/**To date** inputs, a **Per page** selector, a **Clear read
scope** selector (**All read**, **Older than 30/90/180 days**), **Load more**
pagination using keyset cursors, **Mark all read**, **Clear read**, and **Clear
filters** actions. Every notification route is authenticated and scoped to the
signed-in user; query validation rejects invalid pagination, filter, priority,
date-range, search, sort, cursor, or retention-window values with safe `400`
responses rather than relying on masked production error messages.

API and workflow details live in
[`docs/operations/notifications.md`](docs/operations/notifications.md).

## Notification Sources

Notifications can be generated from forecast intelligence including:

- Risk alerts
- Actionable recommendations
- Forecast conditions
- Forecast explainability signals
- Model health and revenue drift monitoring alerts

## Concurrency-Safe Deduplication

The backend notification service uses a deterministic deduplication key and PostgreSQL transaction-level advisory locking to prevent duplicate notifications during concurrent operations.

Validated concurrency test:

```text
Concurrent calls: 2
Total created: 1
Total skipped: 1
Matching DB notifications: 1

CONCURRENCY DEDUPLICATION PASSED
```

This ensures concurrent forecast processing does not create multiple identical notification records.

---

# Authentication

The application uses authenticated API access and session verification. Sessions are stateless HttpOnly `auth_token` JWT cookies (`Secure` in production, `SameSite=Lax`) that include a credential version derived from the current password hash. `authenticate` reloads the user from PostgreSQL on every request and rejects missing, stale, or mismatched credential versions with `401`, clearing the stale cookie. A separate, non-HttpOnly `theme_preference` cookie (`dark`, `light`, or `system`; `SameSite=Lax`, `Secure` in production, one-year lifetime) carries only the UI color-theme preference for the static pre-paint bootstrap script; it is never trusted for authorization and is cleared together with the session cookie on logout and stale-session rejection.

Authentication functionality includes:

- Login
- Session verification
- Protected dashboard access
- Password change (reissues the current session cookie, signs out all other sessions, and invalidates pending password-reset OTPs)
- Password reset (signs out all existing sessions and invalidates unused reset OTPs)
- Self-service account data export (`GET /api/auth/account/export`, an authenticated, rate-limited JSON attachment scoped to the signed-in account with `Cache-Control: no-store` and no passwords or reset OTPs)
- Self-service account deletion (requires the current password and matching email confirmation, clears both auth and theme cookies, and cascades all owned data)
- Six-digit OTP generation
- OTP verification
- Password reset after successful verification
- Password length bounds (8-128 characters) for registration, password change, and password reset

Tokens issued before credential binding, or before a password change or reset, are rejected with `401` and require logging in again. Password reset OTPs are stored as hashed values and have a limited validity period.

Protected notification operations also verify ownership before modifying records.

## Role-Based Access Control

Fin E-Scale enforces role-based access control using the existing `User.role`
column (`user` by default, `admin` for trusted operators). See
[`docs/security/rbac.md`](docs/security/rbac.md) for the full policy and
operational runbook.

- Registration always creates a `user`; any role supplied in the request body
  is ignored.
- Admin routes live under `/api/admin` and require both a valid session and the
  `admin` role loaded from the current database user. The JWT role claim is
  informational only, so promotions and demotions take effect immediately.
- Standard users receive `403` on admin routes; unauthenticated requests receive
  `401`.
- Admin user management supports paginated/searchable user listing, safe
  single-user lookup, aggregate summary counts, role updates, and
  admin-initiated account deletion with no credential or password-hash
  exposure.
- Admin account deletion (`DELETE /api/admin/users/:id`) requires the target
  account email in `confirmEmail`, refuses self-deletion through the admin
  endpoint, prevents deleting the last remaining admin inside a
  serializable transaction, cascades to owned
  datasets/customers/orders/analytics/notifications/settings through existing
  schema relations, and emits a structured audit log without secrets or PII.
- Any authenticated user can delete their own account through
  `DELETE /api/auth/account` by supplying their current password and an email
  confirmation matching their account. The endpoint is rate limited and shares
  the same serializable cascade cleanup and last-admin protection as admin
  deletion; success clears both `auth_token` and `theme_preference` cookies and
  logs `auth.account.deleted` without secrets or PII. Admins use the Settings
  **Danger Zone** for their own account rather than the User Management list.
- Any authenticated user can export their own account data through the
  rate-limited `GET /api/auth/account/export` endpoint. It returns a downloadable
  JSON snapshot strictly scoped to the caller (admins do not inherit access to
  other accounts), excludes `passwordHash` and password-reset OTP records, sends
  `Cache-Control: no-store` with a safe attachment filename, and logs
  `auth.account.exported` without secrets or PII. All signed-in users see the
  Settings **Account Data Export** card with loading, error, and success states;
  unauthorized responses redirect to `/auth`.
- The admin-only `GET /api/admin/monitoring/overview` and **Platform
  Monitoring** Settings card reduce each account's computed monitoring
  overview to aggregate counts (accounts, models, active signals, revenue
  drift, and monitoring notifications), with no user, dataset, customer, or
  signal-message records returning to the client.
- Self-role changes are blocked, last-admin demotion is refused inside a
  serializable transaction, and successful role changes emit structured audit
  logs without secrets.
- The first admin is bootstrapped through the operator CLI (never public
  registration):

```powershell
cd backend
npm run admin:promote -- --email operator@example.com
npm run admin:demote -- --email operator@example.com
```

- Admin accounts see a **User Management** card (role changes and
  email-confirmed deletion of other accounts) and an aggregate **Platform
  Monitoring** card in Settings (`frontend/src/app/settings/page.tsx`); standard
  users do not, and the API enforces authorization independently. All signed-in
  users see the **Account Data Export** card for downloading their own JSON data
  and the **Danger Zone** card for password-confirmed self-deletion.

---

# Database

Fin E-Scale uses PostgreSQL as its relational database and Prisma as the ORM.

The backend is responsible for database access.

The database supports application data including:

- Users
- Orders
- Order items
- Products
- Datasets
- Forecasts
- Notifications
- Password-reset OTP records

The exact schema is maintained in:

```text
backend/prisma/schema.prisma
```

Prisma ORM 7 connects at runtime through the `@prisma/adapter-pg` driver
adapter (`backend/src/lib/prisma-client.js`) using `DATABASE_URL`. CLI
commands read the datasource URL from `backend/prisma.config.ts`.

---

# API Overview

The backend exposes API groups for the application's major services.

```text
/api/auth
/api/datasets
/api/dashboard
/api/analytics
/api/notifications
/api/settings
/api/monitoring
/api/admin
```

Session security endpoints:

```text
GET    /api/auth/account/export
POST   /api/auth/change-password
DELETE /api/auth/account
```

`GET /api/auth/account/export` is authenticated and rate limited. It returns a
`200` JSON attachment named
`fin-e-scale-account-export-YYYY-MM-DD.json` (UTC date) with
`Content-Type: application/json; charset=utf-8`, `Cache-Control: no-store`,
`Pragma: no-cache`, and `Content-Disposition: attachment`. The document contains
`formatVersion: 1`, `exportedAt`, the caller's safe account profile, settings,
datasets, customers, products, orders with items, analytics results (segments,
churn predictions, CLV predictions, recommendations, market-basket analyses
with rules, and sales forecasts), and notifications. Every query is scoped to
the signed-in user inside one repeatable-read transaction; `passwordHash`,
reset OTP records/tokens, and other accounts' rows are never selected. Unauthenticated
requests return `401` with `success: false`, `authenticated: false`, and
`"Authentication required."`. The CORS configuration exposes
`Content-Disposition` so the browser download can preserve the server filename.

`DELETE /api/auth/account` is authenticated and rate limited. It requires a
JSON body with `currentPassword` and `confirmEmail` matching the caller's
account email (case-insensitive, surrounding whitespace ignored). Missing,
invalid, overlong, mismatched, or wrong-password requests return safe `400`
responses without deleting anything. Successful deletion clears both
`auth_token` and `theme_preference`, runs the shared serializable cascade
cleanup, refuses to delete the last remaining admin with `409`, and returns
`authenticated: false`.

Notification endpoints (authenticated, scoped to the current user):

```text
GET    /api/notifications?limit=&offset=&cursor=&type=&status=&priority=&from=&to=&q=&sort=
POST   /api/notifications
PATCH  /api/notifications/read-all
PATCH  /api/notifications/:id/read
DELETE /api/notifications/read
DELETE /api/notifications/:id
```

`GET /api/notifications` accepts `limit` (`1`–`100`, default `20`), `offset`
(non-negative integer, default `0`), `cursor` (a `nextCursor` id, not combinable
with `offset`), `type` (`risk`, `forecast`, `recommendation`, `monitoring`),
`status` (`all`, `unread`, `read`), `priority` (`low`, `medium`, `high`),
`from` and `to` (inclusive UTC calendar days in strict `YYYY-MM-DD` format on
notification `createdAt`, with `from <= to`), `q` (max `100` characters,
case-insensitive substring over `title`/`message`/`relatedMetric`), and `sort`
(`newest` or `oldest`, default `newest`). It keeps the existing `notifications`
and `unreadCount` fields and adds global `counts` (`total`, `unread`, `read`)
plus filtered `pagination` (`total`, `limit`, `offset`, `hasMore`, `mode`,
`nextCursor`; `offset` is `null` in cursor mode). `DELETE
/api/notifications/read` removes only the caller's read notifications and
returns `deletedCount`; unread records and other users' notifications are
untouched. Forecast-generated notifications enforce the user's existing alert
preferences before deduplication, returning `created`, `skipped`, and
`suppressed` entries.

Settings endpoints (authenticated, scoped to the current user):

```text
GET   /api/settings
PATCH /api/settings
```

`GET /api/settings` returns the caller's notification alert preferences, theme,
dashboard density, default forecast horizon, and default date range. `PATCH`
validates `theme` (`dark`, `light`, `system`, default `dark`), `dashboardDensity`
(`comfortable`, `compact`), `defaultForecastHorizon` (`7`, `14`, `30`, `60`,
`90`), and `defaultDateRange` (`7d`, `30d`, `90d`, `180d`) and returns safe
`400` responses for invalid values. Successful registration and login issue
the allowlisted `theme_preference` cookie (default `dark` for new accounts,
saved `UserSettings.theme` on login), successful settings updates refresh it,
and logout or stale-session rejection clears it; invalid settings requests do
not rewrite it. The dashboard loads `GET /api/settings` after session
verification and waits for the preferences before rendering modules so saved
density, forecast horizon, and historical date range apply on first paint, and
applies the saved account theme (resolving `system` against the device's
color-scheme preference and tracking live changes) while keeping the cookie and
`localStorage` in sync. The static root-layout bootstrap script reads the
account cookie before first paint and falls back to `localStorage` when it is
absent or invalid, so static rendering and CSP stay unchanged. The Settings
page offers **Dark**, **Light**, and **System** and persists theme changes
immediately along with dashboard and settings-header toggles.

Model monitoring endpoints (authenticated, scoped to the current user):

```text
GET  /api/monitoring/overview
POST /api/monitoring/alerts
```

`GET /api/monitoring/overview` is read-only. `POST /api/monitoring/alerts`
recomputes the overview and creates deduplicated in-app notifications for
active warning/critical signals while respecting the user's alert preferences.

Admin endpoints (admin role required):

```text
GET   /api/admin/summary
GET   /api/admin/monitoring/overview
GET   /api/admin/users
GET   /api/admin/users/:id
PATCH /api/admin/users/:id/role
DELETE /api/admin/users/:id
```

`GET /api/admin/monitoring/overview` recomputes each account's monitoring
overview on request and returns only aggregate counts — no user identifiers,
emails, dataset/customer records, or signal messages — and never creates
alerts or runs models.

## Health Endpoint

```http
GET /api/health
```

A successful response includes:

```json
{
  "success": true,
  "status": "OK",
  "server": "online",
  "database": "PostgreSQL",
  "databaseStatus": "connected",
  "environment": "production",
  "release": "<commit-sha>",
  "timestamp": "2026-12-17T00:00:00.000Z"
}
```

`GET /api/ready` additionally verifies the ML service and returns
`checks.database` and `checks.mlService`. Both endpoints expose the deployed
release identifier; see [Production Operations](#production-operations) and
`docs/operations/monitoring.md`.

## Forecast Endpoint

The forecasting workflow is exposed under:

```text
POST /api/analytics/forecasting/run
```

The request accepts a forecast horizon.

Example:

```json
{
  "horizon": 30
}
```

The endpoint is authenticated and uses the latest 90 UTC calendar days of completed order history as the fixed V4.1 model input. The response returns a combined daily `points` series for a 365-day display window ending today plus the requested horizon: historical points include `historicalRevenue` and `observed` (`true` only on dates with completed orders), while forecast points include `predictedRevenue`, order/AOV projections, and confidence bounds. `historyPoints` is the display historical point count, `modelHistoryPoints` is the fixed 90-day model input count, and `forecastCount` is the number of predicted days. Orders in the display window that are older than 90 days appear in historical points but are excluded from the model input, data quality, insights, and explainability.

---

# Prerequisites

Install the following before running SmartSales AI:

- Node.js
- npm
- Python
- PostgreSQL

Recommended development environment:

```text
Frontend  -> localhost:3000
Backend   -> localhost:5001
Database  -> localhost:5432
ML Service -> configured FastAPI port
```

---

# Installation and Setup

## 1. Clone or copy the project

Place the project in a working directory.

Example:

```text
Fin E-Scale/
├── backend/
├── frontend/
└── ml-service/
```

---

## 2. Backend

```powershell
cd backend
npm install
```

Configure:

```text
backend/.env
```

Do not commit this file.

Generate Prisma Client:

```powershell
npx prisma generate
```

For database synchronization during development:

```powershell
npx prisma migrate dev
```

or, where appropriate:

```powershell
npx prisma db push
```

Start the backend:

```powershell
npm run dev
```

Expected development API:

```text
http://localhost:5001
```

Health endpoint:

```text
http://localhost:5001/api/health
```

---

# Frontend

Open a second terminal:

```powershell
cd frontend
npm install
```

Configure local environment variables in:

```text
frontend/.env.local
```

Do not commit this file.

Start the frontend:

```powershell
npm run dev
```

Expected development URL:

```text
http://localhost:3000
```

---

# ML Service

Open another terminal:

```powershell
cd ml-service
```

Create a Python virtual environment:

```powershell
python -m venv .venv
```

Activate it on Windows:

```powershell
.venv\Scripts\Activate.ps1
```

Install dependencies:

```powershell
pip install -r requirements.txt
```

Start the FastAPI application using the project's configured entry point.

The ML service must be reachable by the backend using the configured environment settings.

---

# Running the Application

The complete development environment consists of three services:

```text
+--------------------+
| Next.js Frontend   |
| localhost:3000     |
+---------+----------+
          |
          v
+--------------------+
| Express Backend    |
| localhost:5001     |
+---------+----------+
          |
          +------------------+
          |                  |
          v                  v
+----------------+   +--------------------+
| PostgreSQL     |   | FastAPI ML Service |
| localhost:5432 |   | configured port    |
+----------------+   +--------------------+
```

Start all three services and then open:

```text
http://localhost:3000
```

---

# Testing and Validation

Fin E-Scale has undergone functional, responsive, integration, and technical validation.

## TypeScript Validation

Command:

```powershell
npx tsc --noEmit
```

Result:

```text
PASSED
```

---

## Production Build

Command:

```powershell
npm run build
```

The final validated build completed successfully with:

```text
Compiled successfully
Finished TypeScript
Collecting page data
Generating static pages (8/8)
Finalizing page optimization
```

Validated routes include:

```text
/
/_not-found
/auth
/dashboard
/explore
/settings
```

---

## Automated Tests

The project ships with automated tests for all three services.

### Frontend

Unit smoke tests cover the pure formatting and badge helpers in `src/utils/forecast.ts`, dashboard preference normalization in `src/utils/dashboard-preferences.ts`, notification preference normalization in `src/utils/notification-preferences.ts`, theme normalization, cookie parsing/precedence, system resolution, and settings fallback in `src/utils/theme-preference.ts`, forecast historical/forecast series splitting and date-range filtering (including extended 180-day and **All History** windows) in `src/utils/forecast-series.ts`, and account export attachment filename parsing, fallback, and unsafe-path rejection in `src/utils/account-export.ts`:

```powershell
cd frontend
npm run test:unit
```

Playwright end-to-end smoke tests cover the public landing, auth, and explore pages, plus persisted light, dark, and system theme selection with live device color-scheme tracking and account theme cookie precedence over a stale local preference:

```powershell
cd frontend
npm run test:e2e
```

The public Playwright suite starts its own Next.js server on port 3100, so a running dev server is not required. It uses the installed Chrome channel, which is available locally and on GitHub's Ubuntu runners.

Authenticated full-stack tests cover login and session handling, credential-change session revocation (changing the password in one browser context signs out another context with `401`, keeps the current session via a reissued cookie, rejects the old password, and accepts the new password), every dashboard analytics tab (including model monitoring health, revenue drift, refresh, alert sync, and empty state), saved dashboard preferences (compact density spacing, default forecast horizon on the initial forecast run, historical date-range selection, and fallback when settings cannot load), account-synced light/dark/system theme preferences across browser contexts with backend-issued `theme_preference` cookie assertions, cookie-backed pre-paint reload coverage independent of `localStorage` and settings, live device color-scheme tracking, header toggles, and logout cookie clearing, the customer 360 drawer, CSV export, share-link copying, notification center filtering, priority/date-range filters, search, sorting, cursor/offset pagination, mark-read/clear-read flows, invalid credentials, logout, and admin user-role management, email-confirmed account deletion with focus trap/restore, change-password dialog focus trap/restore, and aggregate platform monitoring in Settings (including hidden admin controls for standard users):

```powershell
cd frontend
npm run test:e2e:fullstack
```

The full-stack config starts the Express API, a deterministic ML stub, and the frontend on port 3100. It raises the test backend's `API_RATE_LIMIT`, `AUTH_RATE_LIMIT`, and `LOGIN_RATE_LIMIT` to `10000` because all specs share one loopback IP and a full run would otherwise trip the production limits; production defaults are unchanged. Before the API starts it runs `backend/scripts/seed-e2e.js`, which idempotently creates the standard `e2e@fin-e-scale.test` account with its settings, dataset, customers, products, orders, segments, churn/CLV predictions, recommendations, market-basket analysis, forecasts, and notifications, plus a deterministic `e2e-admin@fin-e-scale.test` admin account (with settings only) for RBAC tests. The suite lives in `frontend/e2e-fullstack/` so `npm run test:e2e` stays database-free. Notification-center coverage in `frontend/e2e-fullstack/notifications.spec.ts` verifies seeded items, type/read-status filter requests, priority and inclusive date-range requests, the combined no-match state with **Clear filters**, mark-read and mark-all-read counts, **Clear read** cleanup, cursor-based **Load more** pagination, debounced search with empty state and **Clear search**, and **Oldest first** sorting. Dashboard-preference coverage in `frontend/e2e-fullstack/preferences.spec.ts` saves preferences through Settings, verifies compact spacing, the saved `60`-day horizon in the initial forecast request and selector, the saved **Last 90 Days** filter with **Last 180 Days** and **All History** available, verifies populated historical rows from the forecast run response are filtered to **Last 180 Days** (180 rows), **All History** (365 rows), **Last 90 Days** (90 rows), and **Last 7 Days** (7 rows) alongside the historical chart legend, and verifies fallback to the backend defaults (including populated 30-day historical rows) when `/api/settings` fails. Theme coverage in the same spec verifies the **Color theme** selector and header toggle PATCH the account setting and update the page, `theme_preference` cookie, and `localStorage` immediately, a second signed-in browser context receives the backend-issued light cookie on login and still renders light after reload when `localStorage` is removed and `GET /api/settings` is forced to fail (proving cookie-backed pre-paint delivery independent of the cache and post-hydration API load), selecting **System** while emulating a light device resolves light and live-switches to dark when the device color scheme changes with the `system` cookie preserved, the reloaded settings still follow system and resolve dark, the Settings header toggle persists explicit light while the device remains dark, and the dashboard header toggle persists dark across reload. The logout test also verifies the account theme cookie is present after login and cleared on logout. The both-theme accessibility and full-stack visual helpers also synchronize the seeded account theme so tested themes reflect the saved preference. Session-security coverage in `frontend/e2e-fullstack/security.spec.ts` verifies the change-password dialog focus trap/Escape/focus restore, reissued current session, revoked second-browser session, old/new password behavior, and the Settings **Danger Zone** self-deletion dialog (focus trap/Escape/focus restore, email-confirmation gating, wrong-password `400` without deletion, successful cascade deletion clearing both cookies, redirect to `/auth`, and rejection of the deleted account), using the deterministic seeded account and reseeding fixtures before and after each test. Account-export coverage in `frontend/e2e-fullstack/account-export.spec.ts` verifies the Settings **Account Data Export** card downloads a `fin-e-scale-account-export-YYYY-MM-DD.json` attachment through a blob download, that the parsed JSON contains the seeded account's profile, settings, datasets, customers, products, orders with items, analytics results, and notifications without credentials, reset data, or admin records, that the response sends `Cache-Control: no-store` and matching `Content-Disposition`, that a failed export shows a recoverable inline alert after the disabled **Exporting...** state, and that an unauthorized request returns the safe `401` shape and redirects to `/auth`.

### Frontend Quality Gates

The frontend suites include accessibility, keyboard-only navigation, visual regression, and Lighthouse budgets.

#### Accessibility (axe-core)

The shared helper `frontend/e2e/support/axe.ts` seeds the light or dark theme before paint, waits for fonts, network idle, and entrance animations, and runs axe-core through Playwright. Only `critical` and `serious` violations fail the build; moderate/minor findings remain available in the full axe report.

- `frontend/e2e/accessibility.spec.ts` scans the public landing page, login page, signup mode, and explore page in both themes.
- `frontend/e2e-fullstack/accessibility.spec.ts` signs in and scans the dashboard overview, notification center dialog (search, sort, priority, and date controls, filters, and footer actions), command palette, customer 360 drawer, and every analytics module in both themes, plus the standard user Settings page with the Account Data Export card and the admin Settings page with the Platform Monitoring card, open change-password dialog, open admin delete-account confirmation dialog, and open self-delete Danger Zone dialog.

App fixes behind these checks include theme-aware contrast tokens, explicit accessible names for icon-only controls and selects, semantic search-button labels, keyboard-focusable scrollable tables and drawer content, `aria-current` on the active palette option and dashboard section, and focus trapping/restoration for the command palette and customer drawer.

#### Keyboard-only navigation

`frontend/e2e-fullstack/keyboard.spec.ts` drives the dashboard without a mouse:

- Tab to the search trigger, open the command palette with Enter or `Ctrl/⌘ + K`, move the active option with arrow keys, trap Tab/Shift+Tab inside the dialog, close with Escape, and verify focus returns to the trigger.
- Open the customer drawer, confirm Tab stays inside the modal, and verify Escape restores focus to the search trigger.
- Tab through the header and sidebar and switch analytics sections with Enter.

#### Visual regression

Playwright screenshot tests cover both themes:

- `frontend/e2e/visual.spec.ts` captures `/`, `/auth`, and `/explore` in dark and light themes.
- `frontend/e2e-fullstack/visual.spec.ts` captures the seeded dashboard overview plus the command palette and customer drawer in both themes.

Snapshots are made deterministic by seeding `localStorage.theme`, emulating reduced motion, waiting for fonts/network/animations, disabling CSS animations, hiding the animated particle canvas, hiding the Next.js dev-tools indicator, hiding platform scrollbars, clearing focus outlines, and allowing a 1% pixel tolerance. The full-stack visual tests reuse the seeded account and deterministic fixtures.

Only Linux baselines (`*-chromium-linux.png`) are committed in:

```text
frontend/e2e/visual.spec.ts-snapshots/
frontend/e2e-fullstack/visual.spec.ts-snapshots/
```

Do not commit Windows or macOS snapshots; Playwright compares snapshots against the platform suffix, and CI runs on Ubuntu.

##### Updating visual snapshots

When an intentional UI change requires new baselines:

1. Open the repository's **Actions → CI → Run workflow** dialog and enable **Regenerate Linux Playwright visual snapshots and upload them as artifacts** (`update_visual_snapshots`), then run the workflow. The `frontend` and `fullstack-e2e` jobs skip their normal E2E runs in this mode and upload the `visual-snapshots-public` and `visual-snapshots-fullstack` artifacts containing `*-chromium-linux.png` files.
2. Download both artifacts from the workflow run.
3. Copy the public PNGs into `frontend/e2e/visual.spec.ts-snapshots/` and the full-stack PNGs into `frontend/e2e-fullstack/visual.spec.ts-snapshots/`.
4. Review the changed images, commit them to the repository, and push. Normal CI then compares screenshots against the committed Linux baselines.

On test failure, Playwright writes expected/actual/diff images to `frontend/test-results/`; CI uploads that directory with the Playwright artifacts.

#### Lighthouse CI budgets

`frontend/lighthouserc.cjs` runs Lighthouse CI (`@lhci/cli autorun`) with the desktop preset against a production build. It starts `next start` on port 3200, runs three Lighthouse passes on each public page (`/`, `/auth`, `/explore`), and asserts the median result against these budgets:

| Budget | Threshold |
| --- | --- |
| Performance score | `>= 0.65` |
| Accessibility score | `>= 0.95` |
| Largest Contentful Paint (LCP) | `<= 2500 ms` |
| Cumulative Layout Shift (CLS) | `<= 0.1` |
| Best practices / SEO | `>= 0.9` (warning) |

The thresholds were set from local desktop measurements of the production bundle (performance 70–76, accessibility 100, LCP 0.26–0.88 s, CLS 0 on all three pages) so the gate catches regressions without flaking on layout-heavy pages. HTML and JSON reports are written to the git-ignored `frontend/.lighthouseci/reports/` directory.

```powershell
cd frontend
npm run build
npm run test:lighthouse
```

Lighthouse CI starts its own server on port 3200. On Windows, set `CHROME_PATH` if Chrome is not auto-detected, for example:

```powershell
$env:CHROME_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
npm run test:lighthouse
```

### Backend

Integration tests use Node's built-in test runner and Supertest. They cover API metadata, security headers, CORS, health/readiness, authentication protection, auth input validation (including password length bounds), credential-change session revocation (unbound/mismatched tokens rejected with stale-cookie clearing, password change reissuing the current session while revoking other sessions, password reset revoking all sessions, pending/used reset OTP invalidation, forged-token credential binding, and safe `400` responses), self-service account deletion (401 protection, password re-authentication, email confirmation validation/mismatch, overlong input bounds, cascade cleanup, auth and theme cookie clearing, safe projections, and last-admin `409` protection), self-service account data export (401 protection, `no-store` and attachment headers, complete owned-record coverage including order items and market-basket rules, strict cross-user isolation, and exclusion of password hashes, reset OTP hashes/records, and other accounts' data), RBAC/admin controls (401/403 behavior, database-authoritative roles, user listing/search/pagination, role updates, email-confirmed account deletion with input validation, self/last-admin protection, cascade cleanup, bootstrap CLI, and aggregate platform monitoring without account records), model monitoring (401 protection, seeded model health/coverage/metrics, churn drift history, cross-user isolation, anchored revenue-window drift), monitoring alert sync (deduplication, alert preferences, cross-user isolation), notification center behavior (metadata, `401` protection, type/read-status/priority filtering, inclusive UTC date-range filtering, case-insensitive title/message/metric search, newest/oldest sorting, offset and keyset cursor pagination, global counts, invalid query `400` responses, bulk clear-read, retention-bounded read cleanup with `olderThanDays` validation, and cross-user isolation including foreign cursor rejection), forecast notification preference enforcement (created, deduplicated, and suppressed categories), settings preference validation (theme, density, default forecast horizon, and default date range persisted with invalid values rejected as safe `400`, theme cookie refreshed on successful updates, default cookie issued on registration, saved theme cookie issued on login, and theme cookie cleared on logout and stale/unbound sessions), sales forecast run response coverage (combined historical and forecast points, observed flags and revenues, persisted forecast replacement, and ML request payload), and authenticated login → cookie session → `/auth/me` → dashboard summary → customer search/profile → notifications → settings → logout flows:

```powershell
cd backend
npm test
```

The authenticated tests provision their own deterministic user through `npm run seed:e2e` and remove it afterwards. They require a reachable `DATABASE_URL` and a `JWT_SECRET`. CI provisions a disposable PostgreSQL service and applies the Prisma migrations before running them.

### ML Service

```powershell
cd ml-service
pip install -r requirements-dev.txt
python -m pytest tests -q
```

---

## Continuous Integration

`.github/workflows/ci.yml` runs on every push to `main` and on pull requests, and can also be started manually with `workflow_dispatch` to refresh visual snapshot baselines. It contains five independent jobs:

```text
frontend
  npm ci
  npm audit --audit-level=high
  npx tsc --noEmit
  npm run build            (APP_RELEASE=github.sha)
  npm run lint
  npm run test:unit
  npm run test:e2e   (smoke, accessibility and visual regression)

backend
  npm ci
  npm audit --audit-level=high
  npx prisma migrate deploy
  npm test          (against a disposable PostgreSQL 16 service)

fullstack-e2e
  npm ci (backend)
  npx prisma migrate deploy
  npm ci (frontend)
  npm run build     (NEXT_PUBLIC_API_URL=http://localhost:5001, APP_RELEASE=github.sha)
  npm run test:e2e:fullstack
                    (starts the seeded API, ML stub and frontend;
                     includes authenticated, axe, keyboard and visual tests)

lighthouse
  npm ci
  npm run build     (APP_RELEASE=github.sha)
  npm run test:lighthouse
                    (desktop budgets for /, /auth, /explore)

ml
  pip install -r requirements-dev.txt
  python -m pip install pip-audit && python -m pip_audit -r requirements-dev.txt
  python -m pytest tests -q
```

All three surfaces have clean audit gates in CI: frontend and backend fail on
high/critical npm advisories, and the ML job fails on `pip-audit` findings.
The backend was upgraded from Prisma 6 to Prisma 7 in a dedicated increment to
resolve the previously deferred Prisma CLI/config advisory chain; details and
verification evidence are in `docs/security/dependency-triage.md`.

The frontend job uploads the public Playwright report and test results whenever the end-to-end tests fail. The full-stack job uploads its own report and results (including traces on retry) when the authenticated suite fails. The Lighthouse job uploads its HTML/JSON reports from `frontend/.lighthouseci/reports` on every run.

When dispatched manually with `update_visual_snapshots` enabled, the `frontend` and `fullstack-e2e` jobs skip their normal E2E commands, regenerate the Linux visual baselines with `--update-snapshots`, and upload them as `visual-snapshots-public` and `visual-snapshots-fullstack` artifacts instead of leaving them in the runner workspace.

### Operations Workflows

`.github/workflows/uptime.yml` runs every 15 minutes and on manual
`workflow_dispatch`. It executes `node scripts/ops/uptime-check.mjs` to verify
the frontend, `/api/health` (PostgreSQL), `/api/ready` (PostgreSQL + ML), and
an optional direct `UPTIME_ML_URL/health` probe. Repository variables can
override `UPTIME_BASE_URL` and `UPTIME_ML_URL`; the default target is
`https://fin-e-scale.vercel.app`. `UPTIME_BASE_URL` is configured as
`https://fin-e-scale.vercel.app`; `UPTIME_ML_URL` is intentionally unset because
the ML service is an internal Vercel service binding with no public hostname
(covered by `/api/ready`).

When the uptime job fails, `.github/workflows/uptime.yml` runs
`scripts/ops/notify-failure.mjs`, which posts to an optional
`ALERT_WEBHOOK_URL` repository secret (Slack, Discord, or generic JSON; format
selected with `ALERT_WEBHOOK_FORMAT`). Without `ALERT_WEBHOOK_URL` the step logs
a skip message and makes no network request. See
`docs/operations/monitoring.md` for setup, payload formats, and alerting notes.

`.github/workflows/smoke.yml` runs on manual `workflow_dispatch` and daily at
06:00 UTC. It uses the same `scripts/ops/smoke-test.mjs` script. When the
`SMOKE_EMAIL` and `SMOKE_PASSWORD` repository secrets are configured, it runs
the public checks plus the authenticated
`login -> /api/auth/me -> /api/dashboard/summary -> logout` flow against the
dedicated non-admin smoke-test account.

`.github/workflows/backup.yml` runs daily at 03:00 UTC and on manual
`workflow_dispatch`. It installs the PostgreSQL 18 client, creates an encrypted
AES-256-GCM custom-format logical backup with `scripts/ops/backup-database.mjs`,
validates the dump, and uploads the encrypted file plus checksum manifest as a
30-day artifact. It requires the repository secrets `PROD_DATABASE_URL` and
`BACKUP_ENCRYPTION_KEY`; without them it skips with a notice. Manual production
run `49997055650` uploaded a `382,430`-byte encrypted artifact whose decrypted
restore matched 17 tables, 32 foreign keys, 11 migrations, and 12,281 rows.
Decrypt with `scripts/ops/decrypt-backup.mjs` and follow
`docs/operations/backup-restore.md`.

Security automation:

- `.github/dependabot.yml` checks npm (`frontend`, `backend`), pip
  (`ml-service`), and GitHub Actions weekly; Dependabot alerts and security
  updates are enabled on the repository. Safe minor/patch updates (#1, #2, #6,
  #8), reviewed `dotenv` 18 (#3), and the reviewed `python-dateutil` 4.0.0 bump
  (#7) were applied; a follow-up `minimatch` override resolved the two alerts
  introduced by nodemon 3.1.14; unused frontend dependencies were removed
  (#10/#12). Major PRs #9 (`@types/node` 26) and #11 (`eslint` 10) were closed
  with runtime and plugin-peer compatibility rationale in
  `docs/security/dependency-triage.md`. The 2026-12-22 cycle merged reviewed
  minor/patch PRs #14 (`@sentry/node`), #16 (frontend toolchain/dependencies),
  and #19 (FastAPI/Starlette/Uvicorn); major PRs #17 (`motion` 15) and #18
  (`typescript` 7) remain open/deferred with their compatibility rationale
  recorded in the same document.
- `.github/workflows/codeql.yml` runs CodeQL `security-extended` analysis for
  JavaScript/TypeScript and Python on pushes to `main`, pull requests, weekly,
  and manual dispatch. Zero alerts remain open: the upload filename ReDoS and
  auth-guard findings were fixed in code, and the CSRF query alert on
  `cookieParser()` was dismissed as mitigated by the documented CORS and
  Origin/Referer plus `SameSite=Lax` controls in
  `docs/security/security-headers.md`.
- `.github/workflows/dependency-review.yml` blocks pull requests that
  introduce high-or-higher severity dependency advisories.

---

## Backend Health Validation

Command:

```powershell
Invoke-WebRequest `
  -Uri "http://localhost:5001/api/health" `
  -Method GET `
  -UseBasicParsing
```

Validated result:

```text
HTTP 200 OK
Server: online
PostgreSQL: connected
```

---

## Forecast End-to-End Validation

The forecast workflow was successfully tested end-to-end.

Validated output included:

```text
Model: sales-forecast-v4.1
Historical points: 90
Forecast points: 30
Business insights: generated
Model comparison: generated
Forecast explainability: generated
Recommendations: generated
Risk alerts: generated
Notifications: generated
```

---

## Notification Validation

Notification functionality was validated for:

- Retrieval
- Unread count
- Server-side type, read-status, and priority filtering
- Inclusive UTC creation-date (`from`/`to`) filtering with strict calendar validation
- Case-insensitive search across title, message, and related metric
- Newest/oldest sorting
- Offset and keyset cursor pagination with `hasMore`, `mode`, `nextCursor`, and filtered totals
- Global `counts` metadata (`total`, `unread`, `read`)
- Invalid query validation with safe `400` responses
- Marking notifications as read
- Marking all as read
- Clearing read notifications without touching unread or other users' rows, including bounded `olderThanDays` retention cleanup
- Customizable notification page size persisted in browser `localStorage`
- Deletion
- Forecast-triggered generation with per-category alert preference enforcement
- Deduplication

Concurrency testing confirmed:

```text
2 concurrent requests
1 notification created
1 duplicate skipped
1 matching database notification
```

---

## Responsive Validation

The dashboard was tested at:

```text
320px
375px
417px
768px
1024px
1280px
1440px
```

Validated responsive behavior includes:

- Mobile navigation drawer
- Responsive header
- Mobile content width
- Responsive typography
- Horizontal table scrolling
- Product Performance table accessibility
- Recent Orders table accessibility
- Desktop sidebar behavior
- Tablet layout
- Large-screen dashboard layout

---

# Security and Environment Configuration

Environment-specific credentials must not be committed to source control.
Example variable templates are committed as `.env.example`,
`backend/.env.example`, and `frontend/.env.example`.

Protected files include:

```text
.env
backend/.env
frontend/.env.local
ml-service/.env
```

The root `.env` was previously tracked and contained production database
connection strings in a public repository. It is now untracked, but the exposed
credentials must be rotated and the exposure reviewed; see
`docs/security/secret-management.md` for the finding, rotation checklist, and
verification commands. Never commit `.env` or paste real connection strings into
docs, issues, chat, or logs.

The backend `.gitignore` protects environment files and uploaded content.

The frontend `.gitignore` protects environment files and Next.js/build artifacts.

The ML service `.gitignore` protects:

- `.venv`
- `__pycache__`
- Python cache files
- Environment files
- Test/coverage artifacts
- IDE files

Before public deployment:

- Rotate development credentials that may have been exposed.
- Use production secrets stored in the deployment platform.
- Enable HTTPS.
- Configure secure authentication cookies.
- Restrict CORS to trusted origins.
- Use a production PostgreSQL database.
- Never expose database or SMTP credentials to the frontend.

## Production Hardening

The backend applies:

- Helmet security headers: locked-down JSON-only CSP (`default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, HSTS, COOP/CORP defaults, plus `Permissions-Policy` and `X-Permitted-Cross-Domain-Policies: none`; `X-Powered-By` is removed
- A CORS allow-list covering the production frontend and scoped Vercel preview URLs, exposing `Content-Disposition` for the account export attachment filename
- CSRF defense-in-depth: allowlisted-origin CORS, `Origin`/`Referer` validation for unsafe methods, and `HttpOnly` `SameSite=Lax` session cookies (`Secure` in production)
- Credential-bound sessions: JWTs carry an HMAC credential version derived from `User.passwordHash`; `authenticate` loads `passwordHash` server-side, rejects unbound or mismatched tokens with `401`, and clears stale cookies; password changes reissue the current cookie while revoking other sessions, password resets revoke all sessions, both invalidate unused reset OTPs transactionally, and registration/change/reset enforce 8-128 character passwords with safe `400` responses
- Role-based access control on `/api/admin/*` with database-authoritative admin middleware, safe user projections (no password hashes), self-role change prevention, email-confirmed admin account deletion with self-delete and last-admin protection, password- and email-confirmed self-service account deletion on the rate-limited `DELETE /api/auth/account` route, shared serializable cascade cleanup, structured role-change/deletion audit logs, and a credential-safe operator CLI for admin bootstrap
- Authenticated, rate-limited self-service account data export on `GET /api/auth/account/export` with strict per-user scoping, explicit safe field projections (no password hashes or reset OTP records), `Cache-Control: no-store`, a sanitized attachment filename, and `auth.account.exported` audit logging
- Read-only, authenticated, user-scoped model monitoring on `GET /api/monitoring/overview` computed from persisted ML outputs and completed-order windows with no cross-user data exposure
- Authenticated, user-scoped `POST /api/monitoring/alerts` syncs active model health and revenue drift signals to deduplicated in-app notifications under the user's alert preferences, with no schema migration or external delivery
- Admin-only `GET /api/admin/monitoring/overview` returns aggregate account/model/signal/revenue-drift/monitoring-notification counts across all accounts with no PII, per-account rows, or side effects
- Authenticated, user-scoped notification routes validate list filters and query options (`limit`, `offset`, `cursor`, `type`, `status`, `priority`, `from`, `to`, `q`, `sort`) before querying, return safe `400` responses for invalid values, calendar dates, inverted ranges, or unknown/foreign cursors, preserve ownership checks on per-notification mutations, restrict `DELETE /api/notifications/read` to the caller's read records, and enforce existing alert preferences when forecast analytics generates notifications
- Rate limits on the whole API and stricter limits on authentication endpoints
- Structured JSON request and error logs with cookies, authorization headers, and Set-Cookie headers redacted, plus a `release` base field
- Prisma ORM 7 with the `@prisma/adapter-pg` PostgreSQL driver adapter in `backend/src/lib/prisma-client.js` (bounded pool, explicit connection/idle timeouts); CLI datasource URL comes from `backend/prisma.config.ts`
- In-memory CSV uploads with linearly sanitized filenames; request data is never used as a filesystem path
- Centralized error handling, including Prisma `P2002`/`P2025`, invalid JSON, and oversized uploads
- Graceful shutdown that drains HTTP connections before disconnecting Prisma and flushes Sentry
- `/api/health` for liveness + PostgreSQL and `/api/ready` for PostgreSQL + ML readiness, both exposing `release`; readiness retries the ML health probe within a bounded budget (3 attempts, 10 s each, 25 s total) to tolerate slow ML cold starts, the ML service lazy-loads pandas/numpy/scikit-learn for forecast/segmentation so `/health` cold starts stay fast, and the ops smoke/uptime scripts default to a 40s per-request timeout
- Optional Sentry error tracking for 5xx API errors and process-level uncaught exceptions/rejections (disabled when `SENTRY_DSN` is unset)

The frontend applies (`frontend/next.config.ts`):

- Route-wide security headers: CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `X-Permitted-Cross-Domain-Policies: none`, and `X-Release`; `poweredByHeader: false`
- CSP limited to self + optional API/Sentry origins with `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, and `frame-ancestors 'none'`; production excludes `'unsafe-eval'`
- HSTS and `upgrade-insecure-requests` when `VERCEL=1` or explicit `ENABLE_HSTS` / `ENABLE_UPGRADE_INSECURE_REQUESTS` flags are enabled
- Release metadata (`<meta name="app-release">`) and `X-Release`
- Optional Sentry integration with dynamically imported browser SDK (only loaded when `NEXT_PUBLIC_SENTRY_DSN` is configured), server/edge instrumentation, request error capture, and accessible route/global error boundaries
- Optional Sentry source map upload via `withSentryConfig`, enabled only when server-side `SENTRY_ORG`, `SENTRY_PROJECT`, and `SENTRY_AUTH_TOKEN` are all set; without them no browser source maps are emitted, and when enabled maps are deleted from build output after upload
- Privacy-focused Sentry `dataCollection` settings that disable user info, cookies, headers, bodies, query params, stack frame variables, and similar context

Security review details and the header matrix live in
`docs/security/security-headers.md`; dependency audit results and the completed
Prisma 7 upgrade live in `docs/security/dependency-triage.md`; secret
handling and rotation live in `docs/security/secret-management.md`.

Optional backend environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `API_RATE_LIMIT` | `600` | Requests per 15 minutes per IP across `/api` |
| `AUTH_RATE_LIMIT` | `20` | Failed registration/reset requests per 15 minutes |
| `LOGIN_RATE_LIMIT` | `10` | Failed login attempts per 15 minutes |
| `LOG_LEVEL` | `info` | Pino log level (`silent` disables request logging) |
| `APP_RELEASE` | Vercel/GitHub SHA or `development` | Release tag fallback for logs/Sentry/responses |
| `SENTRY_RELEASE` | unset | Explicit Sentry release override |
| `SENTRY_DSN` | unset | Enables optional backend Sentry reporting |
| `SENTRY_ENVIRONMENT` | `NODE_ENV` or `development` | Sentry environment name |
| `SENTRY_TRACES_SAMPLE_RATE` | `0` | Sentry trace sample rate (`0` to `1`) |

Frontend build/runtime environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | unset in Vercel production | Leave unset so the browser uses same-origin `/api` rewrites; set `http://localhost:5001` locally |
| `APP_RELEASE` | Vercel/GitHub SHA or `development` | Release tag fallback; `next.config.ts` derives `NEXT_PUBLIC_RELEASE` |
| `SENTRY_RELEASE` | unset | Explicit release/Sentry override |
| `NEXT_PUBLIC_SENTRY_DSN` | unset | Enables browser Sentry and adds its origin to CSP `connect-src`; requires rebuild |
| `SENTRY_DSN` | falls back to `NEXT_PUBLIC_SENTRY_DSN` | Server/edge Sentry DSN |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT` / `SENTRY_ENVIRONMENT` | `NODE_ENV` | Browser / server Sentry environment names |
| `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE` / `SENTRY_TRACES_SAMPLE_RATE` | `0` | Browser / server trace sample rates |
| `SENTRY_ORG` | unset | Sentry organization slug for build-time source map upload (set with the two variables below) |
| `SENTRY_PROJECT` | unset | Sentry frontend project slug for build-time source map upload |
| `SENTRY_AUTH_TOKEN` | unset | Server-side Sentry build token for source map/release upload; never expose with `NEXT_PUBLIC_*` |
| `NEXT_PUBLIC_SENTRY_ENABLED` | unset | Set `true` only for local non-production browser Sentry testing |
| `ENABLE_HSTS` / `ENABLE_UPGRADE_INSECURE_REQUESTS` | unset | Local/preview testing flags; production Vercel sets `VERCEL=1` automatically |

Database maintenance scripts previously stored beside the schema now live in `backend/scripts/prisma/`. Run them from `backend/` with `node scripts/prisma/<script>.js`; `prisma/` contains only `schema.prisma` and `migrations/`.

---

# Production Operations

Operational tooling and runbooks are versioned with the application:

- **Monitoring and error tracking** — `docs/operations/monitoring.md` covers
  Sentry setup, optional DSNs, privacy settings, release tagging precedence,
  opt-in source map upload with server-side build credentials, health/readiness
  contracts, uptime/webhook alerting, and alert triage.
- **Operations scripts** — dependency-free Node scripts under `scripts/ops/`:
  - `scripts/ops/uptime-check.mjs`: lightweight frontend/API/DB/ML availability
    check used by `.github/workflows/uptime.yml` every 15 minutes and on
    `workflow_dispatch`.
  - `scripts/ops/notify-failure.mjs`: optional failure webhook notifier
    (Slack/Discord/generic) run by `uptime.yml` when the check fails.
  - `scripts/ops/smoke-test.mjs`: post-deployment verification of public pages,
    CSP/security headers, HSTS on HTTPS, release header/meta consistency, API
    health/readiness headers and payloads, and an optional authenticated flow
    (`login -> /api/auth/me -> /api/dashboard/summary -> logout`).
  - `scripts/ops/http.mjs`: shared fetch/timeout/reporting helpers.
  - `scripts/ops/backup-database.mjs`: `pg_dump` custom-format dump, validation
    with `pg_restore --list`, AES-256-GCM encryption, checksum manifest, and
    plaintext cleanup; used by `.github/workflows/backup.yml` (requires
    `DATABASE_URL` and `BACKUP_ENCRYPTION_KEY`).
  - `scripts/ops/decrypt-backup.mjs`: decrypts a backup produced by
    `backup-database.mjs` for verification or restore.
  - `scripts/ops/load-test.mjs`: short, read-only load baseline against `/`,
    `/api/health`, and `/api/ready` (keep concurrency low against production).
- **Backup and restore** — `docs/operations/backup-restore.md` documents the
  retention policy, `pg_dump` custom-format backups, validation SQL, scratch
  database drill procedure, Prisma Postgres provider notes, automated encrypted
  backup workflow (`.github/workflows/backup.yml`, daily at 03:00 UTC), and
  production restore/cutover steps.
- **Incident response** — `docs/operations/incident-response.md` covers severity
  levels, first-15-minutes triage, deployment/database/ML/credential-exposure
  playbooks, and post-incident follow-ups.
- **Performance baseline** — `docs/operations/performance-baseline.md` records
  the latest read-only production latency/error baseline and how to reproduce
  it with `scripts/ops/load-test.mjs`.
- **Phase 8 checklist** — `docs/operations/phase-8-checklist.md` tracks platform
  security and operations completion, blocked external follow-ups, and exit
  criteria.
- **Restore drill log** — `docs/operations/restore-drill.md` records the
  executed 2026-12-17 local PostgreSQL 18.4 drill and the production Prisma
  Postgres logical drill: 17 public tables, 11 applied Prisma migrations, 32
  foreign keys, and all per-table row counts matched after restore (production
  restore excluded the provider-managed `prisma_postgres` extension TOC entries
  for stock PostgreSQL and `prisma migrate status` reported the schema up to
  date); scratch databases and dumps were removed.
- **Rollback checklist** — `docs/operations/rollback-checklist.md` covers
  Vercel instant rollback, database migration compatibility, verification, and
  Sentry release handling.

Run the checks from the repository root:

```powershell
# Lightweight availability check (defaults to https://fin-e-scale.vercel.app)
node scripts/ops/uptime-check.mjs
node scripts/ops/uptime-check.mjs --json

# Full production smoke test
node scripts/ops/smoke-test.mjs --base-url https://fin-e-scale.vercel.app

# Include the authenticated login -> /auth/me -> dashboard -> logout flow
$env:SMOKE_EMAIL = "<test-account-email>"
$env:SMOKE_PASSWORD = "<test-account-password>"
node scripts/ops/smoke-test.mjs --base-url https://fin-e-scale.vercel.app --json
Remove-Item Env:SMOKE_EMAIL, Env:SMOKE_PASSWORD
```

Smoke-test environment options: `SMOKE_BASE_URL`, `SMOKE_TIMEOUT_MS`,
`SMOKE_EMAIL`, `SMOKE_PASSWORD`, `SMOKE_REQUIRE_HSTS` (defaults to true for
HTTPS URLs), `SMOKE_ALLOW_DEVELOPMENT_RELEASE` (defaults to false), and
`--skip-auth`. The scripts never print credentials, cookies, or tokens.

---

# Known Non-Blocking Warning

During development, a Three.js `THREE.Clock` deprecation warning was observed.

The application source does not explicitly instantiate:

```javascript
new THREE.Clock()
```

The particle component uses React Three Fiber's supplied clock:

```typescript
state.clock.elapsedTime
```

The warning does not prevent:

- TypeScript compilation
- Production builds
- Dashboard operation
- Forecast execution
- Notification functionality
- Responsive behavior

The currently validated Three.js / React Three Fiber versions have therefore been retained rather than introducing an unnecessary dependency change late in the project lifecycle.

---

# Project Cleanup

The final source tree has been cleaned of temporary development artifacts.

Completed cleanup includes:

- Removal of temporary forecast console logging
- Archiving of historical dashboard versions
- Removal of generated Python `__pycache__` directories
- Addition of ML-service `.gitignore`
- Protection of backend environment files
- Protection of frontend environment files
- Removal of obsolete backup files from active source directories

Historical recovery files are retained outside active source directories where appropriate.

---

# Deployment Preparation

Before deploying to production, configure the following:

## Frontend

- Production backend API URL
- Production environment variables
- Secure HTTPS deployment
- Production build

## Backend

- Production PostgreSQL connection
- Production ML-service URL
- CORS configuration
- Authentication cookie configuration
- JWT/session configuration
- SMTP configuration
- Production environment variables

## ML Service

- Python runtime
- Required dependencies
- Production API host/port
- Production environment variables where required

## Database

- Production PostgreSQL instance
- Database migrations
- Secure credentials
- Backup strategy

After production configuration, run:

```powershell
npm run build
```

and perform a complete smoke test against the production services.

---

# Release Checklist

Run through this list before tagging or deploying a release.

## Code quality

Frontend (`cd frontend`):

- [ ] `npx tsc --noEmit` passes
- [ ] `npm run lint` reports zero errors and zero warnings
- [ ] `npm run build` completes successfully
- [ ] `npm run test:unit` passes
- [ ] `npm run test:e2e` passes (including axe accessibility and Linux visual snapshots)
- [ ] `npm run test:e2e:fullstack` passes against a seeded database (including keyboard and visual snapshots)
- [ ] `npm run test:lighthouse` passes against a fresh production build
- [ ] `npm audit --audit-level=high` reports zero vulnerabilities

Backend (`cd backend`):

- [ ] `npx prisma migrate deploy` applies cleanly
- [ ] `npm test` passes against the target database
- [ ] `npm audit --audit-level=high` reports zero vulnerabilities

ML service (`cd ml-service`):

- [ ] `python -m pytest tests -q` passes
- [ ] `python -m pip_audit -r requirements-dev.txt` reports no known vulnerabilities

## Manual smoke test

- [ ] Landing page, `/auth`, and `/explore` render on desktop and mobile
- [ ] Sign-up / login succeeds against the production backend
- [ ] Dashboard tabs load for the signed-in account
- [ ] Light/dark toggle switches immediately and survives a page reload
- [ ] Signing in to an account with a saved light or system theme in a fresh browser applies that account theme after login and before paint on reload (cookie delivered by the backend)
- [ ] Customer 360 drawer, command palette, exports, and shareable `?tab=` links work
- [ ] `/api/health` returns 200 on the deployed backend
- [ ] `/api/ready` returns 200 with database and ML-service checks both true
- [ ] Login sets an HttpOnly `auth_token` cookie plus a readable allowlisted `theme_preference` cookie, dashboard requests succeed, and logout clears both
- [ ] Repeated failed logins eventually return HTTP 429
- [ ] `node scripts/ops/smoke-test.mjs --base-url https://fin-e-scale.vercel.app` passes (including optional authenticated flow when credentials are configured)
- [ ] `node scripts/ops/uptime-check.mjs` passes
- [ ] CSP and hardening headers are present on frontend and API; `X-Powered-By` is absent
- [ ] `X-Release`, the `app-release` meta tag, and `/api/health` `release` match the deployed commit
- [ ] Sentry (when configured) shows the matching release with no PII/cookies/headers/bodies attached

## Deployment

- [ ] Production environment variables are set for the frontend, backend, and ML service (`DATABASE_URL`, `JWT_SECRET`, `ML_SERVICE_URL`, `FRONTEND_URL`, and `MAIL_HOST`/`MAIL_PORT`/`MAIL_USER`/`MAIL_PASS`/`MAIL_FROM` for password-reset email)
- [ ] Optional monitoring variables are set where desired (`SENTRY_DSN`/`NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ENVIRONMENT`, trace sample rates, `SENTRY_ORG`/`SENTRY_PROJECT`/`SENTRY_AUTH_TOKEN` for source maps, `APP_RELEASE`/`SENTRY_RELEASE`)
- [ ] Database migrations are applied with `prisma migrate deploy`
- [ ] CORS and auth-cookie settings match the production domain
- [ ] `LOG_LEVEL` is set appropriately for the platform log drain
- [ ] CI passes on the release commit
- [ ] The deployment status is successful and the production URL serves the new build
- [ ] `docs/operations/rollback-checklist.md` has been reviewed and the last known good Vercel deployment is identified
- [ ] `.github/workflows/uptime.yml` is active and passing on the production alias
- [ ] `UPTIME_BASE_URL` is configured (or the production default is acceptable) and `ALERT_WEBHOOK_URL` is set if webhook alerting is desired
- [ ] `.github/workflows/smoke.yml` passes with the dedicated `SMOKE_EMAIL`/`SMOKE_PASSWORD` secrets
- [ ] `PROD_DATABASE_URL` and `BACKUP_ENCRYPTION_KEY` repository secrets are configured and a manual `.github/workflows/backup.yml` run uploads an encrypted backup + manifest that decrypts and validates
- [ ] Dependabot alerts, Dependabot security updates, CodeQL, and dependency review are active; open CodeQL/Dependabot alerts are triaged
- [ ] Any exposed credentials have been rotated per `docs/security/secret-management.md`

---

# Future Scope

Potential future enhancements include:

- Larger and more representative forecast evaluation datasets
- Automated model retraining
- Advanced anomaly detection
- Real-time sales event processing
- More granular customer personalization
- Advanced recommendation strategies
- Scheduled business reports
- Scheduled alert delivery and external monitoring integrations
- Enterprise SSO and audit-log review UI
- Cloud-native scaling
- Additional business intelligence metrics

These are future enhancements and are not part of the frozen V4.1 implementation.

---

# Limitations

Forecast evaluation quality depends on the availability, completeness, and coverage of historical sales data.

When evaluation data is limited, forecast confidence should be interpreted cautiously.

The current project should therefore be evaluated using sufficiently large and representative historical datasets before being used for high-stakes production forecasting decisions.

---

# Project Status

## Feature Complete and Technically Validated

The current Fin E-Scale implementation has completed:

```text
Authentication                  ✓
Dashboard                      ✓
Customer Segmentation           ✓
Churn Analysis                 ✓
Customer Lifetime Value        ✓
Market Basket Analysis         ✓
Recommendations                ✓
Sales Forecasting V4.1         ✓
Model Monitoring & Drift       ✓
Model Health Alert Sync        ✓
Admin Platform Monitoring      ✓
Forecast Explainability        ✓
Business Insights              ✓
Risk Alerts                    ✓
Notifications                  ✓
Notification Center Filters    ✓
Notification Search & Cursor  ✓
Notification Priority & Dates ✓
Alert Preference Enforcement   ✓
Notification Deduplication     ✓
PostgreSQL Integration         ✓
Prisma ORM 7 Upgrade           ✓
Backend Health Validation      ✓
Responsive UI Validation       ✓
TypeScript Validation          ✓
Lint Validation                ✓
Automated Unit Tests           ✓
End-to-End Tests               ✓
Accessibility Audits           ✓
Keyboard Navigation            ✓
Visual Regression Snapshots    ✓
Lighthouse Budgets             ✓
Backend Integration Tests      ✓
ML Service Tests               ✓
Security Headers               ✓
Security Headers and CSP Review ✓
Auth Rate Limiting             ✓
Structured Logging             ✓
Readiness Probe                ✓
Sentry Error Tracking (optional) ✓
Release Tagging                ✓
Uptime Monitoring Workflow     ✓
Production Smoke Test          ✓
Production Smoke Workflow      ✓
Authenticated Prod Smoke Test  ✓
Dependency Vulnerability Triage ✓
Backup and Restore Runbook     ✓
Restore Drill (PostgreSQL)     ✓
Production Restore Drill       ✓
Rollback Checklist             ✓
Incident Response Runbook      ✓
Performance Load Baseline      ✓
Encrypted Backup Automation    ✓
Dependabot + Security Updates  ✓
CodeQL Static Analysis         ✓
Dependency Review Workflow     ✓
Tracked `.env` Removed         ✓
Full-Stack CI                  ✓
Production Build Validation   ✓
Source Cleanup                 ✓
```

The V4.1 forecasting pipeline and current dashboard implementation remain frozen for demonstration and project submission. Phase 7 production hardening added optional Sentry error tracking with opt-in source map upload wiring, release tagging, scheduled uptime monitoring with optional failure webhooks, a production smoke test and manual workflow (verified including the authenticated flow against production with a dedicated non-admin account), reviewed security headers/CSP, dependency triage, backup/restore runbooks with executed local and production logical restore drills, and a rollback checklist. Sentry DSN/token configuration, alert webhook configuration, and provider PITR verification remain operational follow-ups requiring external credentials or console access.

Phase 8 continues production operations and platform security: the tracked root `.env` was removed from the public repository (credential rotation is still required and documented in `docs/security/secret-management.md`), daily authenticated smoke checks and an automated encrypted logical backup workflow were added (the production backup artifact was decrypted and restore-validated against 17 tables, 32 foreign keys, 11 migrations, and 12,281 rows), Dependabot alerts/security updates plus version updates, CodeQL analysis, and dependency review were enabled, and incident-response, secret-management, performance-baseline, and Phase 8 checklist documentation were added. CodeQL findings were fixed or dismissed with documented CSRF/Origin controls, leaving zero open alerts; safe Dependabot updates and the reviewed `python-dateutil` 4.0.0 bump were applied, unused frontend dependencies were removed, and `@types/node` 26 plus `eslint` 10 were closed with documented runtime/plugin compatibility rationale; a `minimatch` override removed the transitive nodemon advisories. The Prisma 7 upgrade (`prisma`/`@prisma/client`/`@prisma/adapter-pg` `7.10.1`) resolved the previously deferred CLI/config advisory chain, added a driver-adapter client factory, and enabled the backend `npm audit --audit-level=high` CI gate. Manual production smoke (10/10) and uptime (3/3) dispatches pass on the readiness-fix release; a cold `/api/ready` probe after more than an hour idle returned 200 in 7.4 s on 2026-12-19; GitHub's cron scheduler now emits `event=schedule` runs (though dispatch timing is heavily delayed), the first scheduled backup succeeded, and initial scheduled uptime/smoke failures on `/api/ready` were fixed by bounded ML readiness retries plus lazy-loading heavy ML libraries so `/health` cold starts stay fast (tracked in `docs/operations/monitoring.md`). Details are tracked in `docs/security/dependency-triage.md` and `docs/operations/phase-8-checklist.md`.

Phase 9 adds role-based access control and admin controls on the existing `User.role` field: database-authoritative `requireAdmin` middleware, `/api/admin` summary/user-listing/user-lookup/role-update endpoints with pagination, search, role filters, safe projections, self-role change prevention and last-admin protection, a credential-safe `admin:promote`/`admin:demote` bootstrap CLI, structured role-change audit logs, an admin-only User Management card in Settings, backend and full-stack tests, and `docs/security/rbac.md`. Public registration remains standard-user-only. Details and verification evidence are tracked in `docs/operations/phase-9-checklist.md`.

Phase 10 adds automated model monitoring and drift signals without schema changes: authenticated, user-scoped `GET /api/monitoring/overview` computes freshness, coverage, samples, metrics, and severity-tagged signals for segmentation, churn, CLV, recommendations, market basket, and forecasting from existing persisted outputs; optional previous-run churn/CLV comparisons surface distribution drift; an anchored 28-day vs prior 28-day revenue-window comparison surfaces revenue shifts; and a new **Model Monitoring** dashboard tab renders summary health, revenue drift, per-model cards, loading/error/empty states, and manual refresh. Backend integration tests, full-stack monitoring/accessibility coverage, and `docs/operations/model-monitoring.md` were added. Details and verification evidence are tracked in `docs/operations/phase-10-checklist.md`.

Phase 11 adds on-demand model health alert sync without schema changes or external delivery: authenticated, user-scoped `POST /api/monitoring/alerts` maps active warning/critical monitoring signals and revenue drift to deduplicated `monitoring` in-app notifications, respecting the existing forecast, risk, and recommendation alert preferences. The **Model Monitoring** tab adds a **Check alerts** control with inline results, refreshes the dashboard notification bell/dropdown after sync, and the dashboard renders type-specific notification icons and updated settings descriptions. Backend tests, full-stack alert-sync coverage, and documentation were added; details and verification evidence are tracked in `docs/operations/phase-11-checklist.md`.

Phase 12 adds an admin-only, read-only aggregate platform monitoring view without schema changes: `GET /api/admin/monitoring/overview` recomputes each account's monitoring overview with the existing service and returns only aggregate counts for accounts, models, active signals, revenue drift, and monitoring notifications, with no per-account or customer records. The Settings page adds a **Platform Monitoring** card with manual refresh for admins, and the Settings page was also brought into axe coverage (label-associated preference selects and accessible contrast tokens). Backend tests, full-stack admin/accessibility coverage, and documentation were added; details and verification evidence are tracked in `docs/operations/phase-12-checklist.md`.

Phase 13 adds server-side notification-center filtering, pagination, and bulk read cleanup without schema changes: `GET /api/notifications` validates `limit` (`1`–`100`), `offset`, `type`, and `status`, preserves `notifications`/`unreadCount`, and adds global `counts` plus filtered `pagination`; `DELETE /api/notifications/read` removes only the caller's read notifications. The dashboard notification dialog adds filter chips, **Load more**, **Clear read**, dynamic summaries, and request-staleness protection, and both-theme axe coverage now scans the dialog. Backend tests, full-stack notification/accessibility coverage, `docs/operations/notifications.md`, and `docs/security/rbac.md` updates were added; details and verification evidence are tracked in `docs/operations/phase-13-checklist.md`.

Phase 14 adds notification-center search, sorting, and keyset cursor pagination without schema changes while preserving offset pagination: `GET /api/notifications` accepts `q` (case-insensitive across `title`/`message`/`relatedMetric`, max 100 chars), `sort` (`newest` or `oldest`), and `cursor` (owned notification id, not combinable with `offset`), returning `pagination.mode` and `pagination.nextCursor` with `offset: null` in cursor mode. Cursor lookup is scoped to the signed-in user and missing/foreign cursors return safe `400` responses. The dashboard dialog adds a 300 ms debounced search box with clear actions, a newest/oldest sort selector, cursor-backed **Load more**, and a search-specific empty state. Backend tests, full-stack notification/accessibility coverage, `docs/operations/notifications.md`, and `docs/security/rbac.md` updates were added; details and verification evidence are tracked in `docs/operations/phase-14-checklist.md`.

Phase 15 adds notification priority and inclusive UTC creation-date filtering plus alert-preference enforcement without schema changes: `GET /api/notifications` accepts `priority` (`low`, `medium`, `high`) and strict `YYYY-MM-DD` `from`/`to` bounds on `createdAt` (both inclusive calendar days; invalid dates, repeated parameters, and `from > to` return safe `400`), and forecast-generated notifications now consult the existing `forecastAlerts`, `riskAlerts`, and `recommendationAlerts` settings before deduplication, returning `created`, `skipped`, and `suppressed` entries. A duplicate unused forecast notification generator in the notification controller was removed so the service is the single source. The dashboard dialog adds labelled priority and date controls, sends them with existing filters, resets pagination/staleness handling on change, and offers **Clear filters** from the no-match state. Backend and full-stack tests, both-theme axe checks, `docs/operations/notifications.md`, and `docs/operations/phase-15-checklist.md` were updated; details and verification evidence are tracked in `docs/operations/phase-15-checklist.md`.

Phase 16 applies saved dashboard preferences without schema changes: `frontend/src/utils/dashboard-preferences.ts` normalizes the saved density, forecast horizon, and date range with backend-matching defaults and invalid-value fallback; `frontend/src/app/dashboard/page.tsx` loads `GET /api/settings` after session verification, guards against stale responses and expired sessions, waits for preferences before mounting modules, applies compact spacing only for `compact` density, initializes the forecast horizon and historical range from saved values, includes the `60`-day horizon option, and sends the saved horizon on the initial forecast run. Backend settings validation tests, frontend unit tests, and `frontend/e2e-fullstack/preferences.spec.ts` (saved preferences plus failure fallback) were added; details and verification evidence are tracked in `docs/operations/phase-16-checklist.md`.

Phase 17 connects the forecast history series to the dashboard without schema changes: `POST /api/analytics/forecasting/run` now returns the continuous 90-day historical series (with `observed` flags) combined with the forecast points in `points`, matching the `GET /api/dashboard/forecasting` point shape, and removes verbose per-request pipeline logging; `frontend/src/utils/forecast-series.ts` splits the combined series and applies the saved date range, the dashboard historical table shows populated rows with observed/no-orders status, and `RevenueForecastChart` renders the historical revenue line with a corrected forecast-day count and tooltip label. Backend forecast-run coverage, frontend unit tests, and full-stack preference/history-filter assertions were added; details and verification evidence are tracked in `docs/operations/phase-17-checklist.md`.

Phase 18 separates the dashboard's historical display window from the fixed V4.1 model input without schema changes: `POST /api/analytics/forecasting/run` now returns up to 365 continuous UTC calendar days of historical points while continuing to send only the latest 90 days to the ML service and to data-quality, insight, and explainability processing, and adds `modelHistoryPoints` alongside `historyPoints`. Orders older than the model window remain visible (including `observed` revenue) but are display-only. The dashboard response types and historical copy, backend integration test, frontend unit tests, and full-stack assertions now cover **Last 180 Days** and **All History**; details and verification evidence are tracked in `docs/operations/phase-18-checklist.md`.

Phase 19 adds notification-center page-size customization and bounded retention cleanup without schema changes: the dashboard dialog now offers a **Per page** selector (`10`/`20`/`50`/`100`, default `20`) whose choice is saved in browser `localStorage` and restored on reload, and a **Clear read scope** selector (**All read** or older than `30`/`90`/`180` days) that sends an optional `olderThanDays` query. `DELETE /api/notifications/read` validates `olderThanDays` as an integer from `1` to `3650` (rejecting invalid or repeated values with safe `400` responses) and still deletes only the caller's read rows; unread, recent, and other users' notifications are untouched. Frontend unit tests, backend integration coverage, full-stack notification/accessibility assertions, and `docs/operations/notifications.md` were updated; details and verification evidence are tracked in `docs/operations/phase-19-checklist.md`.

Phase 20 adds admin-initiated account deletion without schema changes: `DELETE /api/admin/users/:id` requires `confirmEmail` to repeat the target account email, returns safe `400` responses for missing/blank/invalid/mismatched confirmation or self-deletion, `404` for unknown users, and `409` for deleting the last remaining admin or a serializable-transaction conflict. Deletion runs inside a serializable transaction and relies on existing schema cascade relations to remove owned datasets, customers, orders, analytics, notifications, settings, and reset OTPs, returning only the safe user projection and emitting a structured `admin.user.deleted` audit log without secrets or PII. The Settings **User Management** card adds a focus-trapped, focus-restoring confirmation dialog requiring the target email and refreshes aggregate platform monitoring after deletion. Backend integration tests, full-stack admin/accessibility coverage, and `docs/security/rbac.md` were updated; details and verification evidence are tracked in `docs/operations/phase-20-checklist.md`.

Phase 21 adds credential-change session revocation and password security hardening without schema changes: shared `backend/src/lib/auth-session.js` helpers bind every issued JWT to an HMAC-SHA-256 `credentialVersion` derived from the current `User.passwordHash` and `JWT_SECRET`, and `authenticate` loads `passwordHash` server-side and rejects unbound or mismatched tokens with a safe `401` while clearing the stale cookie. `POST /api/auth/change-password` is rate limited, updates the password hash and invalidates unused reset OTPs in one transaction, reissues the current device's HttpOnly cookie, and signs out all other sessions; `POST /api/auth/reset-password` invalidates all sessions and unused OTPs. Registration, change, and reset enforce 8-128 character passwords and return safe `400` responses for invalid types and bounds. The Settings change-password dialog now announces that other sessions will be signed out, moves focus to the current-password field, traps Tab/Shift+Tab, closes with Escape/Cancel/backdrop while idle, and restores focus to the trigger. Backend integration tests, full-stack security/accessibility coverage, `docs/security/rbac.md`, and `docs/operations/phase-21-checklist.md` were added; details and verification evidence are tracked in `docs/operations/phase-21-checklist.md`.

Phase 22 adds account-synced light/dark theme preferences without schema changes: `UserSettings.theme` now accepts `dark` or `light` through validated `PATCH /api/settings` requests while keeping `dark` as the default, and invalid values return safe `400` responses. `frontend/src/utils/theme-preference.ts` centralizes theme normalization and settings fallback; `ThemeProvider` keeps normalization, `localStorage` caching, and cross-tab storage-event synchronization; `ThemeToggle` accepts an optional persistence callback; and `useAccountThemePersistence` coalesces rapid changes and PATCHes the signed-in account while handling `401` session expiry. The dashboard and Settings pages apply the saved account theme on load and persist both header toggles and the new labelled **Color theme** selector; failed saves keep the local theme applied and report or log safely. Backend assertions, theme unit tests, two-browser full-stack coverage (Settings selector, Settings header toggle, dashboard header toggle, reload persistence), and both-theme accessibility fixture synchronization were added, with details and verification evidence tracked in `docs/operations/phase-22-checklist.md`.

Phase 23 adds an OS-driven `system` theme preference without schema changes: `UserSettings.theme` now accepts `dark`, `light`, or `system` through validated `PATCH /api/settings` requests (default remains `dark`), and invalid values return safe `400` responses. `frontend/src/utils/theme-preference.ts` now distinguishes saved `ThemePreference` values from resolved `Theme` values and resolves `system` against `(prefers-color-scheme: dark)`; `ThemeProvider` tracks live device color-scheme changes while system is selected, keeps `localStorage` caching and cross-tab synchronization, and the root layout bootstrap script resolves `system` before first paint. The Settings **Color theme** selector adds **System**, header toggles resolve to an explicit opposite theme, and account persistence PATCHes all three values. Backend assertions, utility unit tests, public system live-switch E2E coverage, and two-browser full-stack coverage were added, with details and verification evidence tracked in `docs/operations/phase-23-checklist.md`.

Phase 24 adds cookie-backed pre-paint account theme delivery without schema changes and without dynamic rendering: backend `theme_preference` cookie helpers in `backend/src/lib/theme-cookie.js` issue the allowlisted preference (`dark`/`light`/`system`, `SameSite=Lax`, `Secure` in production, one-year lifetime, intentionally non-HttpOnly and never used for authorization), with default `dark` on registration, the saved `UserSettings.theme` on login, refreshes on successful `PATCH /api/settings`, no rewrite on invalid `400` requests, and clearing on logout and stale/unbound session rejection. The static root-layout bootstrap script reads the cookie before first paint with `localStorage` fallback, `ThemeProvider` keeps both in sync, and the auth page applies the newly issued account cookie immediately after login/registration so first sign-in in a fresh browser avoids the default-theme flash. Backend integration tests, theme utility unit tests, public cookie-precedence E2E coverage (19/19), and two-browser full-stack cookie/pre-paint coverage (30/30) were added, with details and verification evidence tracked in `docs/operations/phase-24-checklist.md`.

Phase 25 adds self-service account deletion without schema changes: authenticated, rate-limited `DELETE /api/auth/account` requires the caller's current password plus a case-insensitive `confirmEmail` matching the signed-in account, returns safe `400` responses for missing/non-string/overlong/blank/mismatched/wrong-password input, reuses the shared serializable `deleteUserAccount` cascade and last-admin `409` guard, clears both `auth_token` and `theme_preference` on success, omits user/credential data from the response, and emits a structured `auth.account.deleted` audit log without secrets or PII. The Settings **Danger Zone** card opens a focus-trapped, focus-restoring self-deletion dialog requiring the typed account email and current password, announces safe errors, and redirects to `/auth` after deletion. Backend integration tests (63/63), full-stack security and both-theme accessibility coverage (31/31 non-visual, plus 19/19 public), `docs/security/rbac.md`, and `docs/operations/phase-25-checklist.md` were updated; details and verification evidence are tracked in `docs/operations/phase-25-checklist.md`.

Phase 26 adds self-service account data export without schema changes: authenticated, rate-limited `GET /api/auth/account/export` returns a downloadable `fin-e-scale-account-export-YYYY-MM-DD.json` attachment assembled inside one repeatable-read Prisma transaction from explicit safe field selections scoped to the signed-in user. The export includes `formatVersion`/`exportedAt`, the safe account profile, settings, datasets, customers, products, orders with items, analytics results (segments, churn, CLV, recommendations, market-basket analyses with rules, and sales forecasts), and notifications while excluding `passwordHash`, reset OTP records/tokens, and other accounts' rows. It sends `Cache-Control: no-store`, `Pragma: no-cache`, `Content-Type: application/json; charset=utf-8`, and `Content-Disposition: attachment`, exposes `Content-Disposition` through CORS, and logs `auth.account.exported` without secrets or PII. The Settings **Account Data Export** card adds an accessible export button with loading/disabled, inline error, and success states, an abort/staleness guard, blob download using the sanitized server filename, and redirect to `/auth` on `401`. Backend integration tests, frontend utility and full-stack download/error/unauthorized coverage, both-theme accessibility scans of the standard Settings page, `docs/security/rbac.md`, and `docs/operations/phase-26-checklist.md` were updated; details and verification evidence are tracked in `docs/operations/phase-26-checklist.md`.

---

## Final Workflow

```text
                    Fin E-Scale
                         |
                         v
                 Historical Data
                         |
                         v
               Business Analytics
                         |
          +--------------+--------------+
          |              |              |
          v              v              v
      Customer       Product        Sales
    Intelligence    Analytics     Forecasting
          |              |              |
          +--------------+--------------+
                         |
                         v
                 Business Insights
                         |
              +----------+----------+
              |          |          |
              v          v          v
       Recommendations  Risks  Explainability
              |          |          |
              +----------+----------+
                         |
                         v
                   Notifications
                         |
                         v
              Decision Support
                         |
                         v
                    Business
                    Action
```

**Fin E-Scale — From e-commerce data to intelligent business decisions.**
