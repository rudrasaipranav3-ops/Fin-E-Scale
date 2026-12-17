# Rollback Checklist

Use this checklist when a production deployment causes errors, failed health
or readiness checks, broken authentication/dashboard behavior, or a security
regression. Rolling back the application is usually faster and safer than
rolling back a database migration.

Production URL: `https://fin-e-scale.vercel.app` (never smoke-test the private
per-deployment Vercel URLs; they redirect to Vercel SSO).

Related documents:

- [`docs/operations/monitoring.md`](./monitoring.md)
- [`docs/operations/backup-restore.md`](./backup-restore.md)
- [`docs/security/security-headers.md`](../security/security-headers.md)

---

## 1. Decide: Roll Back or Roll Forward

Roll back first when:

- `/api/health` or `/api/ready` fails after deploy
- Sentry shows a new error spike tied to the new `release`
- Login, dashboard summary, notifications, or health checks fail in the smoke
  test
- A security header or CSP regression is observed
- A migration broke the currently deployed release

Roll forward only when the fix is small, already tested, and faster than a
rollback (for example a bad CSP directive in a config-only change). If data was
corrupted or a migration dropped/transformed data, stop and follow
[`backup-restore.md`](./backup-restore.md) instead.

---

## 2. Record the Incident State

Before changing traffic, capture:

- [ ] Time of detection (UTC) and who is responding
- [ ] Current production release (`X-Release` header or `/api/health`
      `release` value)
- [ ] Last known good deployment URL/release
- [ ] Failing command output or check:
      `node scripts/ops/smoke-test.mjs --json`
- [ ] Sentry issue links/error counts (if configured) and relevant Vercel logs
- [ ] Whether any database migration was applied as part of the deploy

---

## 3. Roll Back Application Services (Vercel)

Vercel deploys the frontend, backend, and ML services from one project
deployment.

1. Open the Vercel project dashboard for the Fin E-Scale project.
2. Go to **Deployments** and locate the last known good production deployment
   (verify its commit SHA matches the release recorded above).
3. Use **Instant Rollback** on that deployment, or roll back with the Vercel
   CLI after authenticating: `vercel rollback <last-good-deployment-url>`.
4. Confirm the production alias `https://fin-e-scale.vercel.app` points to the
   rolled-back deployment. Deployment-specific URLs remain SSO-protected.
5. Confirm `GET /api/health` and `GET /api/ready` return 200 and report the
   previous `release`.

If the frontend and backend are ever hosted separately, roll back each service
to the same known good commit; do not leave mixed releases unless the API is
explicitly backward compatible.

---

## 4. Database Migration Compatibility

Check whether the bad release included a Prisma migration:

- **Additive/backward-compatible migration** (new nullable column, new table,
  new index, expanded enum): the rolled-back application can keep using the
  schema. Leave the schema in place; do not drop columns/tables during an
  incident.
- **Breaking migration** (dropped/renamed column or table, narrowed type,
  destructive data update): the previous application may not run against the
  new schema. Choose:
  - **Roll forward** with a tested compatibility fix if it can be deployed
    immediately, or
  - **Restore** the pre-migration snapshot/new database following
    [`backup-restore.md`](./backup-restore.md), accepting the data-loss window
    since the migration.
- Never run `prisma migrate reset` or destructive down migrations in
  production. Never edit `_prisma_migrations` by hand.
- Check migration state:

  ```sql
  SELECT migration_name, started_at, finished_at, rolled_back_at
  FROM _prisma_migrations
  ORDER BY started_at DESC
  LIMIT 10;
  ```

- After rollback, confirm `npx prisma migrate status` from `backend/` matches
  the running release.

---

## 5. Verify the Rollback

Run from the repository root:

```powershell
node scripts/ops/smoke-test.mjs --base-url https://fin-e-scale.vercel.app
node scripts/ops/uptime-check.mjs --base-url https://fin-e-scale.vercel.app
```

Manual checks:

- [ ] `X-Release` header and `<meta name="app-release">` match the rolled-back
      commit (not `development`)
- [ ] `/api/health` returns `databaseStatus: "connected"`
- [ ] `/api/ready` returns `checks.database: true` and
      `checks.mlService: true`
- [ ] Landing, `/auth`, and `/explore` render over HTTPS with the expected CSP
      and security headers
- [ ] Sign in, dashboard summary, notifications, and logout work with a test
      account (set `SMOKE_EMAIL` and `SMOKE_PASSWORD` for the automated flow)
- [ ] Backend logs and Sentry error rate return to baseline
- [ ] Uptime workflow passes on its next scheduled run (or trigger it manually
      with `workflow_dispatch`)

---

## 6. Sentry and Release Handling

- Sentry events are tagged with the deployed `release`. After rollback, new
  events should carry the previous release; verify this in Sentry or via
  `GET /api/health`.
- Mark the bad release as regressed/affected in Sentry if releases are managed
  there; do not delete events or releases.
- Resolve or mute alerts only after the root cause is understood. Keep the bad
  release's errors available for debugging.
- If Sentry was the source of an outage (for example a disabled or misbehaving
  integration), unset the DSN for the affected service and redeploy; the app
  works without Sentry by design.

---

## 7. Post-Incident Follow-Up

- [ ] Open a fix-forward PR containing the root cause fix and a regression test
- [ ] Re-run local/CI verification (`frontend`, `backend`, `fullstack-e2e`,
      `lighthouse`, `ml`) before redeploying
- [ ] If CSP/headers changed, update
      [`docs/security/security-headers.md`](../security/security-headers.md) and
      `frontend/e2e/public.spec.ts` / `backend/tests/api.test.js`
- [ ] If a migration caused the incident, document migration compatibility
      requirements and update [`backup-restore.md`](./backup-restore.md)
- [ ] Record the timeline, impact, recovery point, and prevention actions in
      the incident notes
- [ ] Confirm the next production deploy's smoke test and Sentry release health
      are clean
