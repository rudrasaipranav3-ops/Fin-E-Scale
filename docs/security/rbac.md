# Role-Based Access Control (RBAC) and Admin Controls

Fin E-Scale uses the existing `User.role` column (a `String` defaulting to
`"user"` in `backend/prisma/schema.prisma`) to enforce least-privilege access
to administrative user-management endpoints. No schema migration is required.

Related documents:

- [`../operations/phase-9-checklist.md`](../operations/phase-9-checklist.md) — implementation and verification record
- [`../operations/phase-21-checklist.md`](../operations/phase-21-checklist.md) — session-revocation and password-security record
- [`../operations/phase-26-checklist.md`](../operations/phase-26-checklist.md) - account-export implementation and verification record
- [`secret-management.md`](./secret-management.md) — credential handling rules
- [`../operations/monitoring.md`](../operations/monitoring.md) — production smoke and uptime checks
- [`../operations/incident-response.md`](../operations/incident-response.md) — incident response runbook

---

## Role Policy

| Role | Intended use | Capabilities |
| --- | --- | --- |
| `user` | Default for every self-registered account | Own datasets, dashboard, analytics, notifications, settings, and account security |
| `admin` | Trusted operator account | Everything a `user` can do, plus `/api/admin/*` user listing, user inspection, role management, email-confirmed account deletion, platform summary counts, and aggregate-only platform monitoring counts |

Rules enforced by the backend:

- Public registration always creates a `user` account. A `role` value supplied in
  the registration request body is ignored.
- Existing user-scoped routes remain scoped to `req.user.id` for both roles;
  admins do not automatically read other users' datasets, notifications, or
  settings.
- `authenticate` loads the current user (including `role`) from PostgreSQL on
  every request. The `role` claim inside the JWT is informational only and is
  never used for authorization.
- Role changes and demotions take effect on the next request without requiring
  the affected user to log in again because authorization uses the database
  value, not the token claim.
- Every issued session JWT includes a `credentialVersion` derived with
  HMAC-SHA-256 from the current `User.passwordHash` and `JWT_SECRET`.
  `authenticate` loads `passwordHash` server-side (never returned in responses)
  and rejects missing or mismatched credential versions with a safe `401`,
  clearing the stale `auth_token` cookie. Tokens issued before credential
  binding are therefore invalidated.
- `POST /api/auth/change-password` is rate limited, requires the current
  password, updates `passwordHash` and marks all unused `PasswordResetOtp` rows
  used in one transaction, reissues the current device's cookie, and signs out
  every other session on its next request.
- `POST /api/auth/reset-password` updates `passwordHash` and invalidates all
  unused reset OTPs for the account in one transaction, which signs out all
  existing sessions. Registration, password change, and password reset enforce
  an 8-128 character password bound and return safe `400` responses for invalid
  types or values.
- `DELETE /api/auth/account` is authenticated and rate limited. It requires
  the current password and a `confirmEmail` matching the caller's own account
  email, uses the shared serializable cascade-deletion service, blocks deleting
  the last remaining admin, clears both `auth_token` and `theme_preference` on
  success, and returns safe `400`/`401`/`409` responses without exposing
  credentials.
- `GET /api/auth/account/export` is authenticated and rate limited. It returns a
  downloadable JSON attachment of the caller's own account data inside one read
  transaction, uses explicit safe field selections, never selects or serializes
  `passwordHash` or `PasswordResetOtp` records, excludes other users' rows even
  for admins, sends `Cache-Control: no-store` with a safe attachment filename,
  exposes only `Content-Disposition` through CORS for the download filename, and
  returns a safe `401` for unauthenticated or vanished accounts.
- Only the normalized values `user` and `admin` can be assigned through the API
  or the bootstrap CLI. Unknown values assigned directly in the database grant no
  admin access (`requireAdmin` denies them with `403`).
- Responses never include `passwordHash`, password-reset OTP records, or other
  credentials. Admin queries select only safe profile fields.

---

## Notification Center Scoping

All `/api/notifications` routes require `authenticate` and scope every read or
write to `req.user.id`. The `admin` role does not bypass this scoping.

- `GET /api/notifications` validates `limit` (`1`–`100`), `offset`
  (`>= 0`), `cursor` (notification id; not combinable with `offset`), `type`
  (`risk`, `forecast`, `recommendation`, `monitoring`), `status` (`all`,
  `unread`, `read`), `priority` (`low`, `medium`, `high`), `from`/`to`
  (inclusive UTC calendar days in strict `YYYY-MM-DD` format on `createdAt`,
  with `from <= to`), `q` (max `100` characters), and `sort` (`newest`,
  `oldest`) before querying and returns safe `400` messages for invalid values.
  Filters, priority/date constraints, search, and sort only narrow or order the
  caller's own rows; they never broaden access across users.
- Cursor lookup uses `{ id: cursor, userId }`. An unknown cursor or another
  user's notification id is rejected with a safe `400` and never reveals or
  returns foreign rows.
- `PATCH /api/notifications/:id/read` and `DELETE /api/notifications/:id`
  verify ownership with `{ id, userId }` and return `404` for missing or foreign
  notifications.
- `PATCH /api/notifications/read-all` updates only `{ userId, read: false }`.
- `DELETE /api/notifications/read` removes only `{ userId, read: true }` rows
  and is registered before `/api/notifications/:id`. An optional
  `olderThanDays` query (`1`-`3650`) is validated first and can only narrow the
  delete to read rows created before that cutoff; invalid or repeated values
  return a safe `400`. Unread rows and all other users' notifications are
  unchanged.
- `GET /api/notifications` returns `unreadCount`, global `counts`
  (`total`/`unread`/`read`), and filtered `pagination` (`total`/`limit`/
  `offset`/`hasMore`/`mode`/`nextCursor`); counts are derived from the caller's
  rows only.
- Forecast notification generation reads the caller's own `UserSettings` alert
  preferences (`forecastAlerts`, `riskAlerts`, `recommendationAlerts`) and
  suppresses disabled categories before deduplication; it never creates rows
  for another user.

Details are documented in
[`../operations/notifications.md`](../operations/notifications.md).

---

## Session Credential Binding and Password Changes

- `backend/src/lib/auth-session.js` centralizes `auth_token` cookie options
  (`HttpOnly`, `SameSite=Lax`, `Secure` in production, 24-hour lifetime), JWT
  signing, cookie writing/clearing, and credential-version derivation.
- `credentialVersion` is `HMAC-SHA-256(JWT_SECRET, User.passwordHash)`.
  Comparison uses timing-safe equality after loading the current user in
  `authenticate`; changing the password hash changes the fingerprint and
  invalidates old tokens without a schema migration or server-side session
  store.
- A successful password change reissues a fresh cookie for the current device
  so the caller stays signed in while all other devices receive `401` on their
  next request. A successful password reset does not issue a cookie, so every
  existing session is revoked. Both operations mark all unused reset OTP rows
  for the account as used inside the password-update transaction.
- The Settings change-password dialog states that other sessions will be signed
  out, focuses the current-password field, traps Tab/Shift+Tab, closes with
  Escape, Cancel, or backdrop while idle, and restores focus to the trigger.
  Password inputs are capped at 128 characters.
- Unauthenticated password-change attempts return `401`; validation failures
  and an incorrect current password return safe `400` responses. Password
  change and reset failures never expose hashes, OTP values, or tokens.
- Password changes and resets incrementally revoke other sessions only when
  the password hash actually changes; sessions issued with a missing or
  mismatched `credentialVersion` are rejected with the safe message
  `"Your session is no longer valid. Please log in again."`.

---

## Self-Service Account Deletion

- `DELETE /api/auth/account` uses `authenticate` and `authRateLimiter`. It
  requires a JSON body with `currentPassword` and `confirmEmail`. The password
  is verified with bcrypt against the current database hash; the email must
  match the signed-in account (case-insensitive, surrounding whitespace
  ignored).
- Missing, non-string, overlong (password over 128 characters or `confirmEmail`
  over 254 characters), blank, mismatched, or incorrect-password requests
  return safe `400` responses and never delete data. Unauthenticated requests
  return `401`.
- Deletion reuses `deleteUserAccount` in `backend/src/services/user-account.service.js`,
  including its serializable transaction, existing schema cascade behavior,
  and last-admin guard. Deleting the last remaining admin returns `409`
  `"At least one admin account is required."`; serialization conflicts return
  `409`. The response omits user records and contains no `passwordHash`,
  reset OTP, or credential data.
- Success clears both `auth_token` and `theme_preference` cookies, returns
  `200` with `success: true`, `authenticated: false`, and logs structured
  `auth.account.deleted` metadata (`userId`, `targetRole`, `requestId`) without
  email addresses, passwords, or tokens.
- In Settings, the **Danger Zone** card opens a focus-trapped dialog that moves
  focus to the email confirmation field, traps Tab/Shift+Tab, closes with
  Escape, Cancel, or backdrop while idle, restores focus to the trigger, and
  enables **Permanently delete account** only when the typed email matches the
  account and the current password is non-empty. On success the client returns
  to `/auth`. Admin account deletion through `/api/admin/users/:id` still
  refuses self-deletion; admins use their own Danger Zone dialog instead.

---

## Self-Service Account Data Export

- `GET /api/auth/account/export` uses `authenticate` and `authRateLimiter`. It
  derives the export scope exclusively from `req.user`, never from a path,
  query, or body parameter, so an authenticated user can only export their own
  account. The admin role does not broaden this scope.
- `buildAccountExport` in `backend/src/services/account-export.service.js` runs
  one repeatable-read Prisma array transaction with explicit `select` lists so
  the export reflects a consistent snapshot. Password hashes
  and reset OTP records/tokens are never selected. The response contains
  `formatVersion: 1`, `exportedAt`, the safe account profile, settings (or
  `null` when absent), datasets, customers, products, orders with items,
  analytics results (segments, churn predictions, CLV predictions,
  recommendations, market-basket analyses with only the rules nested under the
  caller's analyses, and sales forecasts), and notifications. Ownership fields
  such as `userId` are omitted from each record.
- Successful responses send `200` with
  `Content-Type: application/json; charset=utf-8`,
  `Content-Disposition: attachment; filename="fin-e-scale-account-export-YYYY-MM-DD.json"`,
  `Cache-Control: no-store`, and `Pragma: no-cache`. The filename is derived
  from server time only. The CORS configuration exposes `Content-Disposition`
  so the browser download client can read that server-generated name.
  Unauthenticated or vanished-account requests return `401` with
  `success: false`, `authenticated: false`, and
  `"Authentication required."`; the vanished-account path clears both session
  cookies. Controller failures return a safe `500` without database details,
  and success logs `auth.account.exported` with `userId` and `requestId` only.
- In Settings, the **Account Data Export** card is visible to every signed-in
  user. Its **Export account data** button shows a disabled **Exporting...**
  state, disables conflicting clicks, aborts in-flight work and ignores stale
  responses on unmount, sends the cookie-authenticated request with
  `cache: "no-store"`, redirects to `/auth` on `401`, announces errors in an
  alert and success in a status message, and downloads the JSON blob using the
  sanitized server filename (falling back to
  `fin-e-scale-account-export.json` for missing or unsafe headers). Visible
  button text and accessible names stay aligned.
- No schema migration is required, and no new secrets or environment variables
  are required for this feature.

---

## Middleware

- `backend/src/middleware/auth.middleware.js` — verifies the `auth_token`
  HttpOnly cookie and signature, loads the current database user including
  `passwordHash`, validates the token credential version against the current
  password hash, rejects unverified accounts, normalizes the role, and attaches
  `req.user`.
- `backend/src/middleware/rbac.middleware.js` — `requireRole(...roles)` and
  `requireAdmin`. Missing authentication returns `401`; an authenticated
  non-admin returns `403` with `{ "success": false, "message": "Admin access required." }`.
- `backend/src/lib/roles.js` — single source of truth for role constants,
  normalization, and validation.
- `backend/src/services/user-role.service.js` — shared role-change logic used by
  both the HTTP controller and the operator CLI, including last-admin
  protection inside a serializable transaction.

---

## Admin API

All routes below are mounted under `/api/admin`, behind `authenticate` and
`requireAdmin`, and inherit the global API rate limiter, CORS allow-list, and
CSRF origin checks.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/admin/summary` | Aggregate user and record counts (no PII) |
| `GET` | `/api/admin/monitoring/overview` | Aggregate-only account, model, active-signal, revenue-drift, and monitoring-notification counts across accounts (no PII, per-account rows, or side effects) |
| `GET` | `/api/admin/users` | Paginated, searchable, role-filterable user list |
| `GET` | `/api/admin/users/:id` | Single user profile (safe fields only) |
| `PATCH` | `/api/admin/users/:id/role` | Update a user's role with `{ "role": "user" \| "admin" }` |
| `DELETE` | `/api/admin/users/:id` | Permanently delete a user account with `{ "confirmEmail": "<target account email>" }` |

`GET /api/admin/users` query parameters:

- `limit` — integer `1`–`100`, default `50`
- `offset` — non-negative integer, default `0`
- `search` — case-insensitive substring match on name or email (max 100 chars)
- `role` — `user` or `admin`

Status codes:

| Status | Meaning |
| --- | --- |
| `200` | Success (role PATCH also returns `200` with `"User already has this role."` when unchanged) |
| `400` | Invalid role/query value, missing/blank/overlong or mismatched `confirmEmail`, an admin attempting to change their own role, or an admin attempting to delete their own account |
| `401` | No valid/verified session |
| `403` | Authenticated account does not have the `admin` role |
| `404` | Target user does not exist |
| `409` | Last-admin demotion or deletion attempted, or a concurrent transaction conflict (`P2034`) |

Role-update safeguards:

- An admin cannot change their own role; another admin must perform the change.
- Demoting the last remaining admin is refused both in the API and the CLI.
- Role changes run in a serializable transaction so concurrent demotions cannot
  remove all admin accounts.
- Successful changes are logged with structured fields (`action:
  "admin.user.role_updated"`, actor ID, target ID, previous role, new role,
  request ID) and never include passwords or tokens.

Account-deletion safeguards:

- `DELETE /api/admin/users/:id` requires `confirmEmail` in the JSON body to
  match the target account email (case-insensitive, surrounding whitespace
  ignored). Missing, blank, non-string, overlong (more than 254 characters), or
  mismatched values return `400` without deleting anything.
- An admin cannot delete their own account through `DELETE /api/admin/users/:id` (`400`); self-deletion is available only through the separate `DELETE /api/auth/account` password-and-email-confirmed flow.
- Deleting the last remaining admin account is refused (`409`); deletion runs
  inside a serializable transaction so concurrent deletions cannot remove all
  admin accounts and serialization conflicts return `409` (`P2034`).
- Deletion uses existing schema foreign keys with `ON DELETE CASCADE` for
  owned records (datasets, customers, products, orders, predictions,
  recommendations, forecasts, monitoring/notifications, settings, and
  password-reset OTPs) and `SET NULL` for optional market-basket rule
  ownership. No schema migration is required.
- The response returns only the safe user projection, never `passwordHash` or
  reset data. Successful deletion logs `action: "admin.user.deleted"` with
  actor ID, target ID, previous role, and request ID, and never includes the
  target email, passwords, or tokens.

---

## Admin UI

`frontend/src/app/settings/page.tsx` renders a **User Management** card only
when the authenticated user's role is `admin`. Admins can review user
name/email, change roles, and delete other accounts from the settings page;
the admin's own role selector is disabled and no delete button is rendered for
their own row. Deleting another account opens a confirmation dialog that moves
focus to the email confirmation field, traps Tab/Shift+Tab inside the dialog,
closes with Escape or Cancel (restoring focus to the trigger), and enables the
**Delete account** action only when the typed email matches the target
(case-insensitive). A successful deletion removes the row, announces the
result, and refreshes aggregate platform monitoring. Standard users do not see
the card, and the API still enforces authorization if a non-admin calls the
endpoint directly. All signed-in users, including admins, see the **Danger
Zone** card for deleting their own account through the password- and
email-confirmed self-service dialog.

Admins also see a read-only **Platform Monitoring** card backed by
`GET /api/admin/monitoring/overview`. It displays aggregate account, model,
active-signal, revenue-drift, and monitoring-notification counts with a manual
Refresh control. It never returns names, emails, dataset/customer records, raw
signal messages, or per-account rows, and standard users do not see the card.

---

## Bootstrapping and Break-Glass Role Changes

Public registration never creates an admin. The first admin (and any
break-glass role change) is created by an operator with database access using
the CLI:

```powershell
cd backend

# Promote an existing account
npm run admin:promote -- --email operator@example.com

# Demote an admin (the service refuses to remove the last admin)
npm run admin:demote -- --email operator@example.com

# Explicit form
npm run admin:set-role -- --email operator@example.com --role admin
```

Behavior and safety properties:

- `backend/scripts/set-role.js` reads `DATABASE_URL` from the environment or
  `backend/.env`; it never prints the URL, password hash, or credentials.
- Emails are matched case-insensitively; the account must already exist.
- The CLI shares `updateUserRole` with the API, so it also enforces the
  last-admin guard and uses the same safe field projection.
- It prints only the user ID and role transition, which can be recorded as an
  audit entry.
- For production, run it from an operator environment that has the current
  production `DATABASE_URL` configured (for example a temporary shell variable
  or secret manager injection). Do not paste production connection strings
  into source files, shell history, docs, or chat.

---

## Tests

- `backend/tests/api.test.js` covers:
  - `401` for unauthenticated admin requests and `403` for standard users
  - blocked privilege escalation through registration and role PATCH
  - forged JWT `role: "admin"` claim ignored in favor of the database role
    when the token carries a valid current credential version
  - credential-change session revocation: unbound and mismatched credential
    tokens rejected with `401` and stale-cookie clearing; password change
    reissues the current cookie, revokes other sessions, invalidates pending
    reset OTPs, and rejects old credentials; password reset revokes existing
    sessions and invalidates used/pending OTPs; invalid types and password
    bounds return safe `400` responses
  - safe user listing/search/filter/pagination and single-user lookup
  - admin summary and aggregate platform monitoring counts (response keys
    limited to aggregate counts; no user IDs, names, emails, dataset/customer
    values, or notification mutations)
  - invalid role/query validation, self-change denial, last-admin guard
    (service and CLI), and immediate promotion/demotion/revocation semantics
  - account-deletion confirmation validation, mismatch and self-deletion
    rejection, unknown-user `404`, last-admin refusal, case-insensitive
    confirmation, cascade cleanup of owned fixtures, safe response projection,
    and preservation of unrelated accounts
  - self-service deletion authentication/password re-authentication, email
    confirmation validation/mismatch, overlong input bounds, cascade cleanup,
    auth and theme cookie clearing, safe responses, and last-admin protection
  - bootstrap CLI promote/demote flow
- `frontend/e2e-fullstack/admin.spec.ts` verifies the admin settings cards,
  role updates, disabled self-role selector, email-confirmed account deletion
  dialog (wrong-email disabled state, focus trap, cancel/focus restore,
  successful deletion with monitoring refresh and row removal), aggregate
  platform monitoring metrics and refresh with no account detail, and that
  standard users do not see admin controls.
- `frontend/e2e-fullstack/notifications.spec.ts` verifies notification-center
  filtering, priority/date-range filtering, search, sorting, cursor pagination,
  mark-read, and bulk clear-read flows against the seeded standard account;
  `backend/tests/api.test.js` also verifies that clearing read notifications
  leaves unread rows and another user's notification untouched, that
  priority/date/search/sort/cursor results are scoped to the caller (a foreign
  matching row is excluded and a foreign cursor id is rejected with `400`), and
  that forecast notification preference enforcement applies only to the
  caller's settings.
- `frontend/e2e-fullstack/security.spec.ts` verifies the change-password dialog
  copy, focus trap, Escape/focus restore, reissued current session, revoked
  second browser session (`401`), old-password rejection, new-password login,
  and the self-deletion Danger Zone dialog (focus trap/Escape/focus restore,
  email-confirmation gating, wrong-password `400` without deletion, successful
  deletion clearing both cookies and redirecting to `/auth`, rejected deleted
  credentials), reseeding the fixtures before and after each test.
- `frontend/e2e-fullstack/accessibility.spec.ts` scans the open notification
  dialog on the standard dashboard and the admin Settings page with the
  Platform Monitoring card, open change-password dialog, open admin
  delete-account confirmation dialog, and open self-delete Danger Zone dialog
  in both themes; the Settings page passes label association for preference
  selects and contrast checks.
- `frontend/e2e-fullstack/account-export.spec.ts` verifies the Settings export
  flow against the real seeded API: response status/headers, server filename
  and JSON payload contents/exclusions, recoverable failing state while the
  button is disabled as **Exporting...**, and unauthorized redirect to `/auth`.
  `frontend/e2e-fullstack/accessibility.spec.ts` also scans the standard user
  Settings page with the Account Data Export card in both themes.
- `frontend/src/utils/account-export.test.ts` verifies quoted/unquoted
  `Content-Disposition` filename parsing, fallback behavior, and rejection of
  unsafe paths or non-JSON names.

---

## Limitations and Follow-Ups

- Role assignment is application-enforced against the existing string column;
  no database constraint or enum migration was added to preserve deployment
  compatibility.
- Account deletion (admin-initiated or self-service) is permanent (hard delete
  with no soft-delete or recovery window). There is no self-service admin
  request flow, account suspension workflow, or audit-log UI; use the CLI and
  structured application logs for bootstrap and audit review.
- Aggregate platform monitoring is counts-only; per-account cross-user
  monitoring drill-down, scheduled evaluations, and configurable thresholds
  remain future work.
- Settings only control in-app notification generation/sync. Email or webhook
  delivery and cross-user administrative notification access remain out of
  scope.
- Account verification/suspension flags are unchanged; `isVerified` remains
  the existing authentication gate and suspension remains future work.
- Session revocation is credential-wide and stateless: changing or resetting a
  password revokes all sessions except the reissued current device for a change,
  but there is no per-device session list, individual remote-device sign-out,
  server-side session store, password history, or MFA. Tokens are invalidated on
  credential change rather than via a schema migration.
- Account data export is a synchronous snapshot within one request. Very large
  accounts may approach the serverless request duration or response-size limits
  (`vercel.json` caps backend functions at 35 seconds), in which case an
  asynchronous export job/streaming download would be a future enhancement.
  There is no import/restore flow, and exported JSON contains customer PII and
  account data, so users should store downloaded files securely.
