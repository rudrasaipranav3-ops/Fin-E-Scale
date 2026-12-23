# Notification Center and API

Phase 13 added server-side filtering, offset pagination, and bulk cleanup of read
notifications. Phase 14 added case-insensitive search, newest/oldest sorting, and
keyset cursor pagination while preserving the existing offset contract. Phase 15
added priority and inclusive UTC date-range (`from`/`to`) filters and enforces
the existing per-category alert preferences when forecast analytics generates
notifications. Phase 19 adds a customizable notification page size (persisted in
browser `localStorage`) and an optional bounded retention window
(`olderThanDays`) for the user-initiated clear-read action. The dashboard
notification dialog exposes these capabilities directly. No Prisma migration,
scheduler, or external delivery channel is required.

Related documents:

- [`phase-19-checklist.md`](./phase-19-checklist.md) - current implementation and verification record
- [`phase-15-checklist.md`](./phase-15-checklist.md) - prior priority/date-range implementation and verification record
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
  `{ userId, read: true }`, optionally narrowed to rows created before the
  requested `olderThanDays` cutoff. Unread rows and all rows belonging to other
  users are preserved.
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
| `DELETE` | `/api/notifications/read` | Delete every read notification owned by the signed-in user, or only read notifications older than `olderThanDays` |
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
| `priority` | `low`, `medium`, `high` | all priorities | Case-insensitive; trims surrounding whitespace; matches the stored notification priority |
| `from` | `YYYY-MM-DD` | no lower bound | Inclusive UTC calendar-day lower bound on notification `createdAt` |
| `to` | `YYYY-MM-DD` | no upper bound | Inclusive UTC calendar-day upper bound on notification `createdAt` (implemented as `<` the next UTC day) |

`from` and `to` filter notification creation time (`createdAt`), not
`relatedDate`, and may be supplied independently or together. Both bounds are
inclusive calendar days interpreted in UTC; when both are present, `from` must
be less than or equal to `to`. Calendar-only strings are validated strictly, so
impossible dates such as `2026-02-30` and non-padded values are rejected.

Query validation runs in the route/controller before any database call and
returns `400` with a safe message:

```json
{
  "success": false,
  "message": "limit must be an integer between 1 and 100."
}
```

Invalid cases include non-integer or out-of-range `limit`, negative or
non-integer `offset`, unknown `type`, `status`, `sort`, or `priority`, repeated
parameters that arrive as arrays (for example `?type=risk&type=forecast` or
`?priority=high&priority=low`), a non-string or overlong `q`, an invalid or
overlong `cursor`, `cursor` combined with `offset`, and an unknown or foreign
cursor id. Date filters reject non-`YYYY-MM-DD` values, impossible calendar
dates, repeated `from`/`to` parameters, and ranges where `from` is after `to`
(`"from cannot be after to."`). The cursor ownership lookup runs after the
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
  filter, priority, date range, search, or sort, so the header bell and dialog
  badge remain accurate.
- `counts` contains the caller's global `total`, `unread`, and `read` counts,
  independent of the active filter, priority, date range, search, or sort. The
  identity `counts.total = counts.unread + counts.read` holds.
- `pagination.total` is the number of rows matching the active `type`, `status`,
  `q`, `priority`, `from`, and `to` filters (not just the remaining rows after
  the cursor).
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
filter (`type`/`status`/`priority`/`from`/`to`), search (`q`), or `sort`
changes. Priority and date-range conditions combine with the keyset comparison
through the same owned-row `where` clause. If the cursor row is deleted between
pages, the next request receives a safe `400` and the client should refresh the
first page.

### Clear-read retention query parameters

| Parameter | Values | Default | Notes |
| --- | --- | --- | --- |
| `olderThanDays` | Integer `1`-`3650` | no cutoff | Deletes only read notifications with `createdAt` strictly before `now - olderThanDays` days |

`olderThanDays` is validated in the route/controller before any database call.
Non-integer, zero, negative, out-of-range, and repeated values (for example
`?olderThanDays=30&olderThanDays=60`) return a safe `400`:

```json
{
  "success": false,
  "message": "olderThanDays must be an integer between 1 and 3650."
}
```

The cutoff is computed from the server's current time in UTC; the query only
narrows the existing `{ userId, read: true }` delete, so unread notifications,
recent read notifications, and other users' rows remain untouched. Omitting
`olderThanDays` preserves the original clear-all-read behavior.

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

## Alert Preference Enforcement

Existing per-user settings in `UserSettings` are enforced in-app without a
schema migration. The backend treats missing settings or missing boolean
fields as enabled, matching the monitoring alert sync behavior:

| Preference | Controls |
| --- | --- |
| `forecastAlerts` | Strong/weak forecast-day notifications and monitoring forecasting/revenue-drift alerts |
| `riskAlerts` | Forecast risk alerts (`type = "risk"`) and monitoring segmentation/churn/CLV/market-basket alerts |
| `recommendationAlerts` | Actionable forecast business recommendations (including revenue-opportunity items stored with `type = "forecast"`) and monitoring recommendation alerts |

`generateForecastNotifications` in
`backend/src/services/notification.service.js` is the single forecast
notification generator used by the analytics controller (a duplicate unused
copy in the controller was removed). It loads the caller's preference fields
once, skips disabled categories before the deduplication transaction, and
returns `{ created, skipped, suppressed }`:

- `created` and `skipped` retain their existing normalized notification shapes.
- `suppressed` entries describe disabled categories as
  `{ type, title, relatedMetric, preference }`.
- `planning` recommendations and forecast days that are neither `high` nor
  `low` are filtered out before preference evaluation.

Suppressed items are not stored, so if a user later re-enables a category, a
subsequent forecast run can create the notification under the normal
deduplication rules. `emailNotifications` remains a stored preference reserved
for a future delivery channel; no email or webhook delivery is performed.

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
- A labelled **Filter by priority** selector (**All priorities**, **High
  priority**, **Medium priority**, **Low priority**) that sends `priority` and
  resets pagination.
- Labelled **From date** and **To date** inputs that send `from`/`to` in
  `YYYY-MM-DD` form and reset pagination. If a new bound would invert the range
  (`from > to`), the opposite bound is adjusted to keep the range valid.
- A dynamic summary showing global unread count and either the filtered total or
  the global notification total when no filter, priority, date range, or search
  is active.
- A labelled **Per page** selector with `10`, `20` (default), `50`, and `100`
  options that triggers a fresh first-page query with the chosen `limit`. The
  choice is saved in browser `localStorage`
  (`fin-e-scale.notification-page-size`) and restored on reload; missing,
  malformed, or unsupported stored values fall back to `20`.
- A labelled **Clear read scope** selector (**All read**, **Older than 30
  days**, **Older than 90 days**, **Older than 180 days**) that sends
  `olderThanDays` on the clear-read request for time-bounded cleanup. The scope
  is page state only and defaults to **All read** on reload.
- **Refresh** (reloads the first page for the active filter/priority/date
  range/search/sort), **Mark all read** (shown while any unread notifications
  exist), **Clear read** (shown when the active filter is not **Unread** and at
  least one read notification exists), and **Load more** (requests the next page
  using `cursor=pagination.nextCursor`; a legacy offset fallback remains for
  responses without a cursor).
- Existing per-notification **Mark as read** and **Delete** actions, plus
  inline error/retry messaging, loading skeletons, filtered empty states, and a
  search-specific empty state with a clear action. When priority or date
  filters produce no matches, the empty state explains the mismatch and offers
  **Clear filters**, which resets the type chip, priority, and both dates.
- Request-staleness protection: each list request receives an increasing request
  identifier, and stale responses are ignored when the user switches filters,
  priorities, dates, searches, sorts, or triggers another refresh.
- Client-side count updates for mark-read, mark-all-read, delete, and
  clear-read flows; clear-read refetches the first page for the active
  filter/priority/date range/search/sort so totals match the database. Deleting
  the cursor row from the loaded page advances the cursor to the previous loaded
  item.

Accessibility details:

- The filter chips sit in a `role="group"` labelled **Filter notifications**.
- The search box, sort selector, priority selector, date inputs, **Per page**
  selector, and **Clear read scope** selector have associated labels; icon-only
  controls have explicit `aria-label` values.
- Decorative unread indicators are hidden from assistive technology while the
  visible **Unread** text label conveys state.
- Buttons with visible text keep their accessible name aligned with the
  visible label (no mismatched `aria-label` overrides).
- The full-stack axe scan opens the notification dialog in both dark and light
  themes, confirms the search, sort, priority, date, page-size, and clear-scope
  controls are present, and checks critical/serious violations alongside the
  rest of the dashboard.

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
  - Priority and inclusive UTC date-range filtering (including single-day bounds,
    independent `from`/`to`, combined type/status/search/priority/range queries,
    and priority + cursor pagination) with another user's matching row excluded.
  - Invalid `limit`, `offset`, `type`, `status`, `q`, `sort`, `cursor`,
    `priority`, `from`, and `to` queries (including repeated parameters, invalid
    calendar dates, inverted ranges, overlong search, cursor + offset, and
    missing/foreign cursors) return safe `400` messages.
  - Forecast notification generation enforces `riskAlerts`,
    `recommendationAlerts`, and `forecastAlerts` for created/suppressed/skipped
    categories while preserving deduplication.
  - Bulk clear-read deletes only the caller's read rows, preserves unread rows,
    and leaves another user's notification untouched.
  - Retention-bounded clear-read deletes only read notifications older than the
    validated cutoff, preserves recent read rows, old unread rows, and another
    user's old read notification, and rejects invalid or repeated
    `olderThanDays` values with safe `400` messages.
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
  - Priority requests, `from`/`to` date-range requests, the combined no-match
    state, and **Clear filters** restoring the unfiltered list.
  - Notification page-size selection (request `limit`, `localStorage`
    persistence across reload), clear-read scope selection (the
    `olderThanDays` query), and the refresh after deletion.
- `frontend/src/utils/notification-preferences.test.ts` verifies the page-size
  and clear-scope option lists, defaults, persistence parsing, and malformed
  value fallbacks.
- `frontend/e2e-fullstack/accessibility.spec.ts` verifies the notification
  dialog's search box, sort selector, priority selector, and date inputs are
  rendered and scans the open dialog in both themes.

---

## Operational Boundaries

- No schema migration, new table, or new index was added; existing `Notification`
  rows and indexes (including the existing `userId`, `createdAt`, `priority`, and
  `type` indexes) are used.
- Priority filters match stored strings case-insensitively; date filters use
  UTC calendar-day bounds on `createdAt`. They are intended for per-user
  notification volumes and do not alter `relatedDate` semantics.
- Search uses case-insensitive substring matching over `title`, `message`, and
  `relatedMetric` without a dedicated full-text or trigram index. It is suitable
  for per-user notification volumes; if volume grows substantially, adding a
  search index (with a migration) or archival should be considered.
- Offset pagination is retained for backward compatibility and small pages.
  Cursor pagination is preferred for large lists because it is stable across
  inserts and avoids deep offsets; the cursor contract is strict and clients
  must reset it when filter/search/sort changes.
- No background job, scheduled retention policy, or external delivery
  (email/webhook) is added. Read notifications remain until a user deletes them
  individually or uses **Clear read**; the optional `olderThanDays` scope makes
  that user-initiated cleanup bounded by creation age.
- The page-size preference is browser-local only (not stored in
  `UserSettings`), so it requires no schema migration and does not sync across
  devices.
- Query validation is intentionally strict (integer limits, allowlisted filter,
  sort, and priority values, validated calendar dates and range order, one value
  per parameter, bounded search text, validated cursor ids). Clients should send
  one value per parameter.
- Forecast-generated notifications respect existing alert preferences before
  deduplication. Preference changes apply to future generation runs; existing
  stored notifications are not retroactively deleted or mutated.
- `emailNotifications` does not trigger external delivery; notification
  generation and sync remain in-app only.
