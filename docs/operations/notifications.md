# Notification Center and API

Phase 13 added server-side filtering, offset pagination, and bulk cleanup of read
notifications. Phase 14 adds case-insensitive search, newest/oldest sorting, and
keyset cursor pagination while preserving the existing offset contract. The
dashboard notification dialog exposes these capabilities directly. No Prisma
migration, scheduler, or external delivery channel is required.

Related documents:

- [`phase-14-checklist.md`](./phase-14-checklist.md) — current implementation and verification record
- [`phase-13-checklist.md`](./phase-13-checklist.md) — prior filtering, pagination, and read-cleanup record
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
- `GET /api/notifications` filters, searches, sorts, counts, and paginates only
  the caller's rows. A cursor is looked up with `{ id, userId }`; an unknown
  cursor or another user's notification id receives a safe `400` and never
  exposes foreign data.

---

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/notifications` | Filtered, searched, sorted, cursor/offset-paginated notification list with global counts |
| `POST` | `/api/notifications` | Create a notification for the signed-in user |
| `PATCH` | `/api/notifications/read-all` | Mark every unread notification for the signed-in user as read |
| `PATCH` | `/api/notifications/:id/read` | Mark one owned notification as read |
| `DELETE` | `/api/notifications/read` | Delete every read notification owned by the signed-in user |
| `DELETE` | `/api/notifications/:id` | Delete one owned notification |

`DELETE /api/notifications/read` is registered before
`DELETE /api/notifications/:id` so the literal path segment `read` is never
treated as a notification identifier.

### List query parameters

| Parameter | Values | Default | Notes |
| --- | --- | --- | --- |
| `limit` | Integer `1`–`100` | `20` | Maximum rows returned in this page |
| `offset` | Integer `>= 0` | `0` | Rows skipped before the page; cannot be combined with `cursor` |
| `cursor` | Notification id | none | Keyset cursor from a previous `pagination.nextCursor`; cannot be combined with `offset` |
| `type` | `risk`, `forecast`, `recommendation`, `monitoring` | all types | Case-insensitive; trims surrounding whitespace |
| `status` | `all`, `unread`, `read` | `all` | `unread` filters `read = false`; `read` filters `read = true` |
| `q` | Search string, max `100` chars | no search | Trims whitespace; case-insensitive substring match on `title`, `message`, and `relatedMetric`; empty or whitespace-only is ignored |
| `sort` | `newest`, `oldest` | `newest` | Case-insensitive; `newest` orders `createdAt desc, id desc`; `oldest` orders `createdAt asc, id asc` |

Query validation runs in the route/controller before any database call and
returns `400` with a safe message:

```json
{
  "success": false,
  "message": "limit must be an integer between 1 and 100."
}
```

Invalid cases include non-integer or out-of-range `limit`, negative or
non-integer `offset`, unknown `type`, `status`, or `sort`, repeated parameters
that arrive as arrays (for example `?type=risk&type=forecast`), a non-string or
overlong `q`, an invalid or overlong `cursor`, `cursor` combined with `offset`,
and an unknown or foreign cursor id. The cursor ownership lookup runs after the
synchronous query parser; `getNotifications` raises `NotificationQueryError`,
and the route returns the safe `400` body itself. Validation is explicit in the
route/controller because the production global error handler masks thrown error
messages as `"Internal server error."`.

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
      "hasMore": false,
      "mode": "offset",
      "nextCursor": null
    }
  }
}
```

A cursor-paginated request uses `?limit=2&cursor=<previous nextCursor>` without
`offset` and returns:

```json
{
  "pagination": {
    "total": 5,
    "limit": 2,
    "offset": null,
    "hasMore": true,
    "mode": "cursor",
    "nextCursor": "clx..."
  }
}
```

Field semantics:

- `notifications` is the current page ordered according to `sort`
  (`createdAt`/`id` descending by default, or ascending for `oldest`) with the
  id tiebreaker making the order deterministic.
- `unreadCount` is the caller's global unread count, independent of the active
  filter, search, or sort, so the header bell and dialog badge remain accurate.
- `counts` contains the caller's global `total`, `unread`, and `read` counts,
  independent of the active filter/search/sort. The identity
  `counts.total = counts.unread + counts.read` holds.
- `pagination.total` is the number of rows matching the active `type`, `status`,
  and `q` filters (not just the remaining rows after the cursor).
- `pagination.hasMore` is true when more matching rows remain after the returned
  page. Offset mode compares the requested offset plus the page length against
  `pagination.total`; cursor mode fetches one extra row to determine `hasMore`
  without a second page query.
- `pagination.mode` is `"offset"` or `"cursor"`.
- `pagination.offset` is the requested offset in offset mode and `null` in
  cursor mode.
- `pagination.nextCursor` is the id of the last returned notification when
  `hasMore` is true, otherwise `null`. Pass it as `cursor` to fetch the next
  page.

### Cursor pagination semantics

Cursor pagination is keyset-based on `(createdAt, id)` strictly after the cursor
row in the active sort direction. This keeps subsequent pages stable when newer
notifications arrive between requests, whereas large offset pages can shift.
Clients must discard the cursor and request the first page again whenever the
filter (`type`/`status`), search (`q`), or `sort` changes. If the cursor row is
deleted between pages, the next request receives a safe `400` and the client
should refresh the first page.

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
  **Monitoring**) that trigger a fresh first-page server query. The active chip
  uses `aria-pressed`.
- A labelled **Search notifications** box that debounces input by 300 ms before
  sending `q`, plus an inline clear icon and a **Clear search** empty-state
  action. Search changes reset pagination and clear stale results via the
  request-id staleness guard.
- A labelled **Sort notifications** selector (**Newest first**, **Oldest first**)
  that triggers a fresh first-page query with `sort=oldest` when selected.
- A dynamic summary showing global unread count and either the filtered total or
  the global notification total when the **All** filter is active without a
  search.
- **Refresh** (reloads the first page for the active filter/search/sort),
  **Mark all read** (shown while any unread notifications exist), **Clear read**
  (shown when the active filter is not **Unread** and at least one read
  notification exists), and **Load more** (requests the next page using
  `cursor=pagination.nextCursor`; a legacy offset fallback remains for responses
  without a cursor).
- Existing per-notification **Mark as read** and **Delete** actions, plus
  inline error/retry messaging, loading skeletons, filtered empty states, and a
  search-specific empty state with a clear action.
- Request-staleness protection: each list request receives an increasing request
  identifier, and stale responses are ignored when the user switches filters,
  searches, sorts, or triggers another refresh.
- Client-side count updates for mark-read, mark-all-read, delete, and
  clear-read flows; clear-read refetches the first page for the active
  filter/search/sort so totals match the database. Deleting the cursor row from
  the loaded page advances the cursor to the previous loaded item.

Accessibility details:

- The filter chips sit in a `role="group"` labelled **Filter notifications**.
- The search box and sort selector have associated labels; icon-only controls
  have explicit `aria-label` values.
- Decorative unread indicators are hidden from assistive technology while the
  visible **Unread** text label conveys state.
- Buttons with visible text keep their accessible name aligned with the
  visible label (no mismatched `aria-label` overrides).
- The full-stack axe scan opens the notification dialog in both dark and light
  themes, confirms the search and sort controls are present, and checks
  critical/serious violations alongside the rest of the dashboard.

---

## Testing

- `backend/tests/api.test.js` verifies:
  - API metadata includes the notification list and clear-read endpoints.
  - Unauthenticated list and clear-read requests return `401`.
  - Seeded notification creation, filtering by type/status (including
    case-insensitive type values), offset pagination, `hasMore`, global counts,
    and unchanged `unreadCount`.
  - Case-insensitive search across title, message, and related metric, including
    user scoping that excludes another account's matching notification.
  - Newest/oldest ordering, combined search + filter queries, offset pagination,
    and keyset cursor pagination across multiple pages in both sort directions
    with no duplicates or gaps.
  - Invalid `limit`, `offset`, `type`, `status`, `q`, `sort`, and `cursor`
    queries (including repeated parameters, overlong search, cursor + offset,
    and missing/foreign cursors) return safe `400` messages.
  - Bulk clear-read deletes only the caller's read rows, preserves unread rows,
    and leaves another user's notification untouched.
- `frontend/e2e-fullstack/notifications.spec.ts` verifies:
  - Seeded list, summary counts, and unread bell badge.
  - Filter chip requests and empty-filter states.
  - Individual mark-read and mark-all-read updates.
  - Clear-read deletion followed by refreshed counts and hidden action when no
    read rows remain.
  - Cursor-based **Load more** pagination using a deterministic mocked page
    response, asserting the first request uses `offset=0` and the next request
    uses `cursor=<nextCursor>` without `offset`.
  - Search requests (`q`), search empty state and **Clear search**, and
    **Oldest first** sorting with ordered results.
- `frontend/e2e-fullstack/accessibility.spec.ts` verifies the notification
  dialog's search box and sort selector are rendered and scans the open dialog in
  both themes.

---

## Operational Boundaries

- No schema migration, new table, or new index was added; existing `Notification`
  rows and indexes are used.
- Search uses case-insensitive substring matching over `title`, `message`, and
  `relatedMetric` without a dedicated full-text or trigram index. It is suitable
  for per-user notification volumes; if volume grows substantially, adding a
  search index (with a migration) or archival should be considered.
- Offset pagination is retained for backward compatibility and small pages.
  Cursor pagination is preferred for large lists because it is stable across
  inserts and avoids deep offsets; the cursor contract is strict and clients
  must reset it when filter/search/sort changes.
- No background job, retention policy, or external delivery (email/webhook) is
  added. Read notifications remain until a user deletes them individually or
  uses **Clear read**.
- Query validation is intentionally strict (integer limits, allowlisted filter
  and sort values, one value per parameter, bounded search text, validated
  cursor ids). Clients should send one value per parameter.
