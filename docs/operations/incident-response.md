# Incident Response Runbook

Use this runbook when production is unavailable, degraded, returning errors, or
when a credential or data exposure is suspected.

Production URL: `https://fin-e-scale.vercel.app`

Related documents:

- [`rollback-checklist.md`](./rollback-checklist.md) — application rollback
- [`backup-restore.md`](./backup-restore.md) — backup/restore procedures
- [`monitoring.md`](./monitoring.md) — uptime, smoke, Sentry, alerting
- [`../security/secret-management.md`](../security/secret-management.md) — secret exposure and rotation
- [`restore-drill.md`](./restore-drill.md) — recorded restore drills

---

## 1. Severity Levels

| Severity | Examples | Initial response |
| --- | --- | --- |
| **SEV1** | Production unavailable, `/api/ready` failing broadly, data corruption/loss, confirmed secret or PII exposure | Act immediately; preserve evidence; consider stop-writes/rollback; communicate status |
| **SEV2** | Partial outage (for example ML readiness failing or authenticated flow broken), sustained 5xx or latency spike | Investigate immediately; roll back recent deployment if correlated |
| **SEV3** | Single failed check, cosmetic issue, non-critical dependency advisory | Triage during working hours; track follow-up |

When unsure, start at the higher severity and downgrade after confirmed
diagnosis.

---

## 2. Roles

- **Incident lead** — owns decisions, timeline, and follow-ups. For a solo
  operator, this is the on-call engineer.
- **Communicator** — posts concise status updates to the team/channel.
- **Operator** — runs verification, rollback, or restore commands.

No one pastes secrets, connection strings, session cookies, customer PII, or
raw dumps into chat, tickets, commits, or incident notes. Redact logs before
sharing.

---

## 3. First 15 Minutes

1. **Acknowledge and classify.** Start a timeline with UTC timestamps, the
   alert/run URL, and affected endpoints.
2. **Reproduce against the production alias.**
   ```powershell
   node scripts/ops/uptime-check.mjs --json
   node scripts/ops/smoke-test.mjs --json
   ```
3. **Record the deployed release.** Note `X-Release`, `/api/health` `release`,
   and `/api/ready` `release`. Compare with the latest successful CI and Vercel
   deployment.
4. **Check health vs readiness.**
   - `/api/health` failing -> backend/database outage.
   - `/api/health` passing and `/api/ready` failing with `mlService: false` ->
     ML service/binding issue.
   - Frontend failing but API passing -> Next.js/frontend deployment or alias.
5. **Check recent changes.** Confirm whether a deployment or migration rolled
   out in the last 30 minutes. If the failure started with a release, prepare
   to roll back using [`rollback-checklist.md`](./rollback-checklist.md).
6. **Preserve evidence.** Copy failing responses, timestamps, release SHA, and
   relevant log lines (redacted). Do not delete logs, deployments, or the old
   database.
7. **Decide.** Roll back for a release regression. For data corruption or a bad
   migration that wrote data, stop writes and follow the production restore
   procedure in [`backup-restore.md`](./backup-restore.md). For suspected
   credential exposure, rotate first per
   [`secret-management.md`](../security/secret-management.md).

---

## 4. Common Playbooks

### A. Deployment regression

1. Roll back to the last known good Vercel deployment or revert the commit.
2. Verify `X-Release` on `/`, `/api/health`, and `/api/ready`.
3. Run the public and authenticated smoke test.
4. If a migration was involved, do **not** apply destructive down migrations;
   follow migration compatibility guidance in `rollback-checklist.md`.

### B. Database outage or degradation

1. Check `/api/health` and Vercel backend logs for Prisma connection errors.
2. Confirm Prisma Postgres status; if credentials were rotated, verify the
   Vercel `DATABASE_URL`/`POSTGRES_URL`/`PRISMA_DATABASE_URL` values were updated
   together.
3. If the database is unavailable, restore to a new database/branch rather
   than overwriting the damaged one; follow `backup-restore.md` section 5.
4. Validate table/migration/FK/row counts and `prisma migrate status` before
   cutover, then run smoke checks.

### C. ML readiness failure (`mlService: false`)

1. Confirm `/api/ready` response and timing.
2. Check the ML Vercel service deployment/health and the `ML_SERVICE_URL`
   service binding.
3. Readiness retries the ML health probe within a bounded budget, so a single
   cold-start timeout should not page. If `mlService: false` persists across
   retries, check the ML Vercel service deployment/health and the
   `ML_SERVICE_URL` service binding.
4. Remember transient readiness failures can also occur briefly during a Vercel
   rollout; confirm against the current release before escalating.
5. Roll back the ML or frontend/backend deployment if correlated with a release.

### D. Suspected secret or PII exposure

1. Treat credentials as compromised and rotate them immediately (database
   password, `JWT_SECRET`, SMTP app password, Sentry token, GitHub token, smoke
   account password, webhook URL, backup key as applicable).
2. Update Vercel/GitHub/operator secret stores and redeploy affected services.
3. Verify the old credential no longer works.
4. Review logs, repository history, and audit trails for misuse.
5. Remove the secret from the current tree and document whether history
   rewriting is needed. Rotation is mandatory; history cleanup alone is not
   remediation.
6. For database dumps, delete leaked copies and rotate the encryption key if it
   may have been exposed with the backup.

### E. Backup failure or missing backup

1. Treat a skipped or failed scheduled backup as a monitoring gap.
2. Check `.github/workflows/backup.yml` run logs and confirm
   `PROD_DATABASE_URL` and `BACKUP_ENCRYPTION_KEY` secrets are configured and
   current.
3. Run a manual `Production backup` workflow dispatch and verify the encrypted
   artifact plus manifest are uploaded.
4. Run a local restore drill from the latest artifact before relying on it.

---

## 5. Post-Incident

Complete within 2 business days:

- [ ] Final severity, timeline (UTC), affected users/endpoints, and duration
- [ ] Root cause and contributing factors
- [ ] Recovery point and any data-loss window
- [ ] What rolled back/restored and verification evidence (release, checks)
- [ ] Credential rotations completed and old credentials revoked
- [ ] Follow-up actions with owners/dates, including runbook/doc updates
- [ ] Update [`restore-drill.md`](./restore-drill.md) if data recovery was
      exercised
- [ ] Confirm monitoring/alerting caught the incident and whether thresholds or
      coverage should change
