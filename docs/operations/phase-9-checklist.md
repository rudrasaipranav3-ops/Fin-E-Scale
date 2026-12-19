# Phase 9 — RBAC & Admin Controls Checklist

Started 2026-12-19. Scope and verification are tracked here.

Related documents:

- [`docs/security/rbac.md`](../security/rbac.md) — role policy, endpoints, bootstrap CLI, and safeguards
- [`docs/security/secret-management.md`](../security/secret-management.md) — credential rules and the open Phase 8 rotation item
- [`docs/operations/phase-8-checklist.md`](./phase-8-checklist.md) — prior phase closeout

---

## 9A. Implementation

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Role constants and validation | Done | `backend/src/lib/roles.js` defines `user` and `admin`; existing `User.role` column is reused with no schema migration |
| Database-authoritative admin middleware | Done | `backend/src/middleware/rbac.middleware.js` (`requireRole`, `requireAdmin`); `authenticate` normalizes the role loaded from PostgreSQL; JWT role claims are ignored for authorization |
| Admin API routes | Done | `backend/src/routes/admin.routes.js`: `GET /api/admin/summary`, `GET /api/admin/users`, `GET /api/admin/users/:id`, `PATCH /api/admin/users/:id/role` |
| Safe user management and validation | Done | Pagination (`limit`/`offset`), case-insensitive `search` and `role` filters, strict allowlist validation, safe field projection with no `passwordHash`, structured 400/401/403/404/409 responses |
| Self-protection and last-admin guard | Done | Self role changes are blocked; last-admin demotion is refused in a serializable transaction shared with the CLI; concurrent conflicts return `409` |
| Admin bootstrap / break-glass CLI | Done | `backend/scripts/set-role.js` with `npm run admin:set-role`, `admin:promote`, and `admin:demote`; never prints credentials or password hashes; case-insensitive email lookup; last-admin guard enforced |
| Audit logging | Done | Successful role updates emit `admin.user.role_updated` with actor ID, target ID, previous/new role, and request ID via the redacted Pino logger |
| Registration hardening | Done | Public registration forces `role: "user"` and ignores any supplied `role`; covered by tests |
| Admin user-management UI | Done | `frontend/src/app/settings/page.tsx` renders an admin-only **User Management** card with role selectors; own role selector is disabled; standard users do not see the card |
| Deterministic test fixtures | Done | `backend/scripts/seed-e2e.js` seeds standard and admin fixture accounts (admin has settings only, no analytics data); cleanup removes both |
| Documentation | Done | `docs/security/rbac.md`, README Authentication/API/Security/Testing/Status updates |

---

## 9B. Local Verification

| Check | Result |
| --- | --- |
| Backend integration tests (`npm test`) | 42/42 pass, including 9 RBAC/admin tests (auth 401/403, DB-authoritative roles, forged JWT rejection, registration escalation rejection, safe listing/search/filter/pagination, summary, validation, self-change, last-admin, immediate promotion/demotion/revocation, bootstrap CLI) |
| Frontend typecheck (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | Pass |
| Frontend unit tests (`npm run test:unit`) | 17/17 pass |
| Frontend production build (`npm run build`) | Pass |
| Full-stack admin E2E (`admin.spec.ts`) | 2/2 pass (admin role management + standard-user hidden controls) |
| Dependency audits (`backend` and `frontend` `npm audit --audit-level=high`) | 0 vulnerabilities |

---

## 9C. Release Verification (fill after push)

| Check | Result |
| --- | --- |
| Commit pushed to `main` | Pending |
| GitHub Actions CI (`frontend`, `backend`, `full-stack-e2e`, `lighthouse`, `ml`) | Pending |
| CodeQL status | Pending |
| Vercel production release (`X-Release`) | Pending |
| Production `/api/health` and `/api/ready` | Pending |
| Production manual smoke workflow | Pending |
| Production manual uptime workflow | Pending |
| Open CodeQL / Dependabot alerts and open PRs | Pending |
| Working tree clean except untouched `recommendation-log.json` | Pending |

---

## 9D. Deferred / Follow-ups Carried Forward

- **Urgent (from Phase 8):** rotate the production Prisma Postgres credentials
  exposed in git history and update Vercel, local, and backup secrets
  (`docs/security/secret-management.md`).
- Phase 8 external items remain credential/provider-gated: Sentry DSN and
  source-map verification, `ALERT_WEBHOOK_URL`, Prisma Postgres backup/PITR
  verification, and the long-term object-storage backup adapter.
- Phase 9 future enhancements: database-level role constraint/enum, audit-log
  UI, admin-initiated account suspension/deletion, and self-service admin
  request workflow (not required for the current least-privilege scope).
