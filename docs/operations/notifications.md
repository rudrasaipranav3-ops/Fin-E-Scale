# Notification Center and API

Phase 13 adds server-side filtering, offset pagination, and bulk cleanup of
read notifications. The dashboard notification dialog now loads filtered pages
from the API instead of only fetching a single fixed page. No Prisma migration,
scheduler, or external delivery channel is required.

Related documents:

- [`phase-13-checklist.md`](./phase-13-checklist.md) — implementation and verification record
- [`../security/rbac.md`](../security/rbac.md) — user-scoping policy for notification routes
- [`model-monitoring.md`](./model-monitoring.md) — alert sync that creates `monitoring` notifications
- [`../../README.md`](../../README.md) — feature, API, and testing overview

---

## Authentication and Ownership

Every route under `/api/notifications` is mounted behind `authenticate` and is
scoped to `req.user.id`. The `admin` role does not grant access to another
user's notifications; administrators only read and modify their own rows.

- Unauthenticated requests receive `401`.
- Per-notification `PATCH` and `DELETE` operations first look up the row with
  both `id` and `userId`; missing or foreign rows receive `404`.
- `DELETE /api/notifications/read` deletes only rows matching
  `{ userId, read: true }`. Unread rows and all rows belonging to other users
  are preserved.

---

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/notifications` | Filtered, paginated notification list with global counts |
| `POST` | `/api/notifications` | Create a notification for the signed-in user |
| `PATCH` | `/api/notifications/read-all` | Mark every unread notification for the signed-in user as read |
| `PATCH` | `/api/notifications/:id/read` | Mark one owned notification as read |
| `DELETE` | `/api/notifications/read` | Delete every read notification owned by the signed-in user |
| `DELETE` | `/api/notifications/:id` | Delete one owned notification |

`DELETE /api/notifications/read` is registered before `DELETE
/api/notifications/:id` so the literal path segment `read` is never treated as
a notification identifier.

### List query parameters

| Parameter | Values | Default | Notes |
| --- | --- | --- | --- |
| `limit` | Integer `1`–`100` | `20` | Maximum rows returned in this page |
| `offset` | Integer `>= 0` | `0` | Rows skipped before the page |
| `type` | `risk`, `forecast`, `recommendation`, `monitoring` | all types | Case-insensitive; trims surrounding whitespace |
| `status` | `all`, `unread`, `read` | `all` | `unread` filters `read = false`; `read` filters `read = true` |

Query validation runs in the route/controller before any database call and
returns `400` with a safe message:

```json
{
  "success": false,
  "message": "limit must be an integer between 1 and 100."
}
```

Invalid cases include non-integer or out-of-range `limit`, negative or
non-integer `offset`, unknown `type` or `status`, and repeated parameters that
arrive as arrays (for example `?type=risk&type=forecast`). Validation is
explicit in the request handler because the production global error handler
masks thrown error messages as `"Internal server error."`.

### List response

The existing fields remain available:

```json
{
  "success": true,
  "data": {
    "notifications": [
      {
        "id": "...",
        "type": "forecast",
        "priority": "medium",
        "title": "Forecast ready for review",
        "message": "...",
        "read": false,
        "relatedDate": "2026-12-12",
        "relatedMetric": "forecastHorizon",
        "createdAt": "2026-12-12T08:00:00.000Z",
        "updatedAt": "2026-12-12T08:00:00.000Z"
      }
    ],
    "unreadCount": 2,
    "counts": {
      "total": 3,
      "unread": 2,
      "read": 1
    },
    "pagination": {
      "total": 3,
      "limit": 20,
      "offset": 0,
      "hasMore": false
    }
  }
}
```

Field semantics:

- `notifications` is the current page ordered by `createdAt` descending and
  `id` descending as a deterministic tiebreaker.
- `unreadCount` is the caller's global unread count, independent of the active
  filter, so the header bell and dialog badge remain accurate.
- `counts` contains the caller's global `total`, `unread`, and `read` counts,
  independent of the active filter. The identity
  `counts.total = counts.unread + counts.read` holds.
- `pagination.total` is the number of rows matching the active `type`/`status`
  filter. `pagination.hasMore` is true when more matching rows remain after the
  returned page.

### Bulk clear-read response

```json
{
  "success": true,
  "data": {
    "deletedCount": 2
  }
}
```

Bulk clear-read is irreversible. Clients should refresh the active filtered
list after success so pagination and counts stay consistent.

---

## Dashboard Behavior

The notification dialog in `frontend/src/app/dashboard/page.tsx` provides:

- Filter chips (**All**, **Unread**, **Risk**, **Forecast**, **Recommendations**,
  **Monitoring**) that trigger a fresh `offset=0` server query. The active chip
  uses `aria-pressed`.
- A dynamic summary showing unread count and either the filtered total or the
  global notification total when the **All** filter is active.
- **Refresh** (reloads the first page for the active filter), **Mark all read**
  (shown while any unread notifications exist), **Clear read** (shown when the
  active filter is not **Unread** and at least one read notification exists),
  and **Load more** (requests the next page using the current number of loaded
  rows as `offset`).
- Existing per-notification **Mark as read** and **Delete** actions, plus
  inline error/retry messaging and loading skeletons.
- Request-staleness protection: each list request receives an increasing
  request identifier, and stale responses are ignored when the user switches
  filters or triggers another refresh.
- Client-side count updates for mark-read, mark-all-read, delete, and
  clear-read flows; clear-read refetches the active page and counts so totals
  match the database.

Accessibility details:

- The filter chips sit in a `role="group"` labelled **Filter notifications**.
- Icon-only controls have explicit `aria-label` values.
- Decorative unread indicators are hidden from assistive technology while the
  visible **Unread** text label conveys state.
- Buttons with visible text keep their accessible name aligned with the
  visible label (no mismatched `aria-label` overrides).
- The full-stack axe scan opens the notification dialog in both dark and light
  themes and checks critical/serious violations alongside the rest of the
  dashboard.

---

## Testing

- `backend/tests/api.test.js` verifies:
  - API metadata includes the notification list and clear-read endpoints.
  - Unauthenticated list and clear-read requests return `401`.
  - Seeded notification creation, filtering by type/status (including
    case-insensitive type values), offset pagination, `hasMore`, global counts,
    and unchanged `unreadCount`.
  - Invalid `limit`, `offset`, `type`, and `status` queries (including repeated
    parameters) return safe `400` messages.
  - Bulk clear-read deletes only the caller's read rows, preserves unread rows,
    and leaves another user's notification untouched.
- `frontend/e2e-fullstack/notifications.spec.ts` verifies:
  - Seeded list, summary counts, and unread bell badge.
  - Filter chip requests and empty-filter states.
  - Individual mark-read and mark-all-read updates.
  - Clear-read deletion followed by refreshed counts and hidden action when no
    read rows remain.
  - Offset-based **Load more** pagination using a deterministic mocked page
    response.
- `frontend/e2e-fullstack/accessibility.spec.ts` scans the open notification
  dialog in both themes.

---

## Operational Boundaries

- No schema migration or new table was added; existing `Notification` rows and
  indexes are used.
- No background job, retention policy, or external delivery (email/webhook) is
  added. Read notifications remain until a user deletes them individually or
  uses **Clear read**.
- Lists are offset-paginated. Very large offsets may become slower; if
  notification volume grows substantially, cursor pagination or archival can be
  considered as a future enhancement.
- Query validation is intentionally strict (integer limits, allowlisted filter
  values, no repeated filter parameters). Clients should send one value per
  parameter.
