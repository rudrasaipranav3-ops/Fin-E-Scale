# PostgreSQL Backup and Restore Runbook

This runbook covers logical backups (`pg_dump`/`pg_restore`) for the Fin E-Scale
PostgreSQL database (`sentinel_ai`) and the procedure for restoring safely into
a scratch or replacement database. It is paired with
[`restore-drill.md`](./restore-drill.md), which records actual restore drills.

> Production database credentials must live in the deployment platform's
> secret manager or a local `.pgpass` file. Never paste connection strings,
> passwords, or dumps into source control, tickets, chat, or CI logs.

---

## 1. Backup Policy and Retention

Recommended baseline (adjust to business requirements and provider limits):

| Backup type | Frequency | Retention | Purpose |
| --- | --- | --- | --- |
| Logical full dump (`pg_dump` custom format) | Daily | 30 days | Portable restore / database copy |
| Logical full dump | Weekly | 12 weeks | Longer recovery window |
| Logical full dump | Monthly | 12 months | Compliance/archive snapshot |
| Pre-migration manual dump | Before every schema migration | Until next successful release + 14 days | Immediate rollback point |
| Provider PITR / continuous backups | Continuous | Provider maximum | Minimize RPO for accidental writes/deletes |

Targets to agree with stakeholders:

- **RPO**: <= 15 minutes with point-in-time recovery enabled; <= 24 hours if
  relying only on daily logical dumps.
- **RTO**: <= 2 hours for a scratch-database restore and cutover of a small
  deployment; validate with real restore timing.

Requirements:

- Use a `pg_dump`/`pg_restore` version equal to or newer than the PostgreSQL
  server major version. The local drill used PostgreSQL 18 tools against
  PostgreSQL 18.4; the production drill used PostgreSQL 18.4 tools against
  Prisma Postgres 17.2; CI tests against PostgreSQL 16.
- Store backups encrypted at rest and in transit in a separate provider/region
  or account from the database, with least-privilege access and lifecycle rules.
- Dumps contain customer PII, password hashes, and analytics data. Treat every
  dump as sensitive production data.
- Record backup metadata: timestamp, release/commit, migration count, size,
  SHA-256 checksum, storage location, and operator/automation job.
- Alert on backup job failures. A backup that is not verified is not a backup.

Managed PostgreSQL providers (Neon, Supabase, Render, RDS, Cloud SQL, etc.) and
Prisma Postgres usually offer automated backups and point-in-time recovery. Keep
provider PITR enabled, and use logical dumps as a portable complement and for
pre-migration checkpoints. Provider-specific restore controls may differ from
the commands below; always restore to a new instance/branch first.

### Production provider notes (Prisma Postgres)

- Production currently runs on Prisma Postgres (PostgreSQL 17.2). A logical
  dump/restore drill from production was executed on 2026-12-17 and recorded in
  [`restore-drill.md`](./restore-drill.md).
- A `pg_dump` from production includes two TOC entries for the provider-managed
  `prisma_postgres` extension (`EXTENSION` and its `COMMENT`). When restoring
  into stock PostgreSQL for a drill or portability test, generate a filtered TOC
  with `pg_restore --list`, remove only those extension entries, and restore
  with `pg_restore --use-list <filtered-toc>`. Restoring into a Prisma Postgres
  target should keep the unfiltered dump because the provider supplies the
  extension. Never edit the dump file itself.
- Provider automated backups/PITR have not been verified from this environment
  because Prisma Console/API credentials are not available locally. Confirm the
  backup schedule and retention window, and run a provider PITR test to a new
  instance/branch, once console access is available.
- Automated encrypted backups are uploaded as GitHub Actions artifacts with
  30-day retention (verified by production runs `49997055650` and `#17` /
  `53249136690`); long-term object-storage retention is still a follow-up item.
  The drill dump containing production data was deleted after validation.
- Credential rotation evidence (2027-01-02): the exposed `Prisma Postgres API
  Key` connection was revoked and rejected. Production and the backup workflow
  now use separate named connections (`fin-e-scale-app` pooled for runtime,
  `fin-e-scale-backup` direct for `pg_dump`). Manual `Production backup` run
  `#17` succeeded against the rotated credential and uploaded its encrypted
  artifact and manifest.
- Point-in-time recovery is available on the current plan; the Prisma CLI
  reported a rolling recovery window spanning at least the preceding backup
  day. A provider restore into a throwaway database has not yet been performed
  from this environment.

---

## 2. Taking a Logical Backup

Use the custom format (`--format=custom`, compressed) so `pg_restore` can
select objects and stop on errors. `--no-owner` and `--no-privileges` make the
dump portable across managed roles.

### Connection handling

Prefer `PGPASSWORD` (or `.pgpass`) and explicit connection flags so passwords
with special characters are not parsed as part of a URI. If using a connection
URL, percent-encode reserved characters in the password (for example `@` as
`%40`).

### Bash (Linux/macOS/CI)

```bash
export DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/sentinel_ai?schema=public"
stamp="$(date -u +%Y%m%d-%H%M%S)"
dump="sentinel_ai-${stamp}.dump"

pg_dump \
  --format=custom \
  --compress=9 \
  --no-owner \
  --no-privileges \
  --file="$dump" \
  "$DATABASE_URL"

pg_restore --list "$dump" > /dev/null
sha256sum "$dump"
```

### PowerShell (Windows)

```powershell
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$dump = "sentinel_ai-$stamp.dump"

pg_dump --format=custom --compress=9 --no-owner --no-privileges `
  --file=$dump "$env:DATABASE_URL"

pg_restore --list $dump | Out-Null
Get-FileHash $dump -Algorithm SHA256
```

### Explicit host flags with `PGPASSWORD`

```powershell
$env:PGPASSWORD = "<from-secret-store>"
pg_dump --format=custom --compress=9 --no-owner --no-privileges `
  --host=<host> --port=5432 --username=<user> --dbname=sentinel_ai `
  --file=sentinel_ai-backup.dump
Remove-Item Env:PGPASSWORD
```

After the dump:

1. Confirm `pg_restore --list` exits `0`.
2. Record the size, checksum, timestamp, and current release/migration count.
3. Encrypt and upload to the offsite backup location.
4. Delete local temporary dumps when no longer needed; never leave them in the
   repository.

### Automated Encrypted Backups (GitHub Actions)

`.github/workflows/backup.yml` runs daily at 03:00 UTC and on manual
`workflow_dispatch`. It installs the PostgreSQL 18 client, runs
`node scripts/ops/backup-database.mjs`, and uploads the encrypted dump plus
manifest as the artifact `production-db-backup-<run_id>` with 30-day retention.

Required repository secrets:

| Secret | Purpose |
| --- | --- |
| `PROD_DATABASE_URL` | Production PostgreSQL connection URL; update it whenever the database password is rotated |
| `BACKUP_ENCRYPTION_KEY` | 32-byte AES-256-GCM key encoded as base64 or 64 hex characters; store in a password manager/secret manager and never in the repository |

While either secret is missing, the workflow logs a notice and skips the
backup without failing. A skipped run is **not** a successful backup; check the
run summary and configure both secrets.

`scripts/ops/backup-database.mjs`:

- Parses `DATABASE_URL` into `PG*` environment variables so credentials are not
  passed on the command line or printed.
- Runs `pg_dump --format=custom --compress=9 --no-owner --no-privileges
  --no-password` into a temporary directory outside the repository (the script
  refuses output paths inside the repository).
- Validates the dump with `pg_restore --list` and records the TOC entry count
  and whether the provider `prisma_postgres` extension is present.
- Encrypts with AES-256-GCM and writes the manifest (sizes, SHA-256 hashes,
  tool versions, timings, validation counts; no credentials).
- Deletes the plaintext `.dump` by default; use `--keep-plaintext` only for a
  local drill and delete it afterwards.

Encrypted file layout:

```text
magic ("FINESCALE-BACKUP-1\n") || 12-byte IV || 16-byte GCM tag || ciphertext
```

The magic bytes are authenticated as additional data, so a wrong key or
modified header/ciphertext fails decryption.

Decrypting for a restore (write outside the repository and delete afterwards):

```powershell
$env:BACKUP_ENCRYPTION_KEY = "<from-secret-store>"
node scripts/ops/decrypt-backup.mjs .\sentinel_ai-<stamp>-<release>.dump.enc `
  --output "$env:TEMP\sentinel_ai-restore.dump"
Remove-Item Env:BACKUP_ENCRYPTION_KEY

# Verify the decrypted file hash matches manifest.backup.plaintextSha256,
# then restore using the validation/restore procedure below.
pg_restore --list "$env:TEMP\sentinel_ai-restore.dump"
Remove-Item "$env:TEMP\sentinel_ai-restore.dump"
```

Local test evidence (2026-12-17): the backup script encrypted a local
Sentinel PostgreSQL dump (`184,318` bytes, 140 TOC entries), deleted the
plaintext, produced a manifest with matching SHA-256 hashes, and
`decrypt-backup.mjs` recovered a byte-identical dump whose `pg_restore --list`
succeeded; a wrong key and an output path inside the repository were rejected.

Production workflow evidence (2026-12-17): manual `Production backup` run
`49997055650` (workflow `.github/workflows/backup.yml`) succeeded against the
production Prisma Postgres database and uploaded artifact
`production-db-backup-49997055650` (`382,430` bytes encrypted) with its
checksum manifest (`140` TOC entries). The artifact was downloaded and
decrypted outside the repository, then restored into a local scratch
PostgreSQL database for validation: `17` public tables, `32` foreign keys,
`11` applied Prisma migrations, and all `12,281` rows matched the production
snapshot. The scratch database and decrypted dump were deleted afterwards.

Limitations: GitHub Actions artifact retention is 30 days and is the current
offsite store. Long-term retention and a dedicated object-storage/S3 adapter
(with lifecycle rules) remain follow-ups. A scheduled workflow run that skips
because secrets are missing does not satisfy the backup policy.

---

## 3. Restore Validation Queries

Run these against both the source (when available) and the restored database.
Counts and schema objects must match the backup manifest/source snapshot.

```sql
-- Public tables (includes _prisma_migrations)
SELECT count(*)
FROM pg_tables
WHERE schemaname = 'public';

-- Applied Prisma migrations
SELECT count(*)
FROM _prisma_migrations
WHERE finished_at IS NOT NULL
  AND rolled_back_at IS NULL;

-- Foreign keys
SELECT count(*)
FROM pg_constraint
WHERE contype = 'f';

-- Row counts for every public table
SELECT table_name,
       (xpath('/row/cnt/text()',
              query_to_xml(
                format('SELECT count(*) AS cnt FROM %I.%I', table_schema, table_name),
                false, true, ''
              )))[1]::text::bigint AS row_count
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_type = 'BASE TABLE'
ORDER BY table_name;
```

Also compare the `_prisma_migrations` migration names against
`backend/prisma/migrations/` and run Prisma's status check against the restored
database from `backend/`:

```bash
DATABASE_URL="postgresql://USER:PASSWORD@RESTORE_HOST:5432/RESTORE_DB?schema=public" \
  npx prisma migrate status
```

The restored schema should be up to date for the application release that will
use it. If you are restoring an older backup for an older application release,
expect pending migrations for newer code; do not apply unrelated migrations
blindly.

---

## 4. Restore Drill Procedure (Scratch Database)

Run this on a schedule (at least quarterly and before major migrations). Never
restore over the live database during a drill.

1. Take a fresh backup using the commands in section 2.
2. Create an empty scratch database on a non-production server or branch:

   ```sql
   CREATE DATABASE sentinel_ai_restore_drill WITH TEMPLATE template0 ENCODING 'UTF8';
   ```

3. Restore the dump with `--exit-on-error`:

   ```powershell
   pg_restore --no-owner --no-privileges --exit-on-error `
     --host=<host> --port=5432 --username=<user> `
     --dbname=sentinel_ai_restore_drill `
     sentinel_ai-backup.dump
   ```

4. Run all validation queries from section 3 and compare with the source
   snapshot. Confirm table count, finished migration count, foreign key count,
   and per-table row counts match.
5. Optionally run `npx prisma migrate status` and an application smoke test
   against the scratch database.
6. Drop the scratch database and delete the local dump:

   ```sql
   DROP DATABASE sentinel_ai_restore_drill WITH (FORCE);
   ```

7. Record results in [`restore-drill.md`](./restore-drill.md).

---

## 5. Production Restore Procedure

Use this when data corruption, a bad migration, or an accidental delete requires
recovery. For a bad application deployment that did not damage data, prefer the
application rollback in [`rollback-checklist.md`](./rollback-checklist.md).

1. **Declare the incident and stop writes.** Put the backend into maintenance
   (scale to zero/pause traffic or revoke write access) so no new writes land
   in a database that will be replaced. Notify stakeholders of the recovery
   point and expected data-loss window.
2. **Preserve the current database.** Take a snapshot/dump of the damaged
   database first if possible, for forensics and to recover any writes made
   after the backup. Do not drop or overwrite it.
3. **Choose the recovery point.**
   - If the provider offers PITR, restore to a new instance/branch at a
     timestamp just before the incident.
   - Otherwise restore the newest verified logical dump to a new database.
4. **Restore into a new database.**
   - Create an empty target database (or provider branch) with a UTF-8
     encoding.
   - For a custom-format dump:

     ```bash
     pg_restore --no-owner --no-privileges --exit-on-error \
       --dbname="$RESTORE_DATABASE_URL" \
       sentinel_ai-backup.dump
     ```

   - `--clean --if-exists` is only appropriate for replacing a known, empty or
     disposable target after validation. Prefer restoring to a new database and
     switching over.
5. **Validate before cutover.**
   - Run all validation queries from section 3 and compare with the backup
     manifest/source.
   - Run `npx prisma migrate status` from `backend/` against the restored
     database and confirm it matches the release that will serve traffic.
   - Verify application role permissions. Because `--no-owner` leaves objects
     owned by the restoring role, grant/confirm `CONNECT`, schema `USAGE`,
     table/sequence privileges for the application role if it differs.
6. **Cut over.**
   - Update the backend's `DATABASE_URL` secret to the restored database (or
     promote the provider branch/instance).
   - Redeploy/restart the backend.
   - Verify `GET /api/health` and `GET /api/ready` return 200 with the expected
     release.
   - Run `node scripts/ops/smoke-test.mjs --base-url https://fin-e-scale.vercel.app`
     (with `SMOKE_EMAIL`/`SMOKE_PASSWORD` set if an authenticated check is
     desired).
7. **Monitor and close out.**
   - Watch backend logs, Sentry, and dashboard usage for errors.
   - Keep the old database/snapshot read-only for the agreed rollback window,
     then decommission it according to the retention policy.
   - Document the incident timeline, recovery point, data loss window, and
     follow-up actions.

### Rollback of the Restore

If the restored database reveals a problem after cutover, stop traffic again
and switch `DATABASE_URL` back to the preserved original database if it is still
intact, or restore the pre-restore snapshot. Do not run destructive down
migrations on either database.

---

## 6. Post-Restore Verification Checklist

- [ ] `GET /api/health` returns 200 with `databaseStatus: "connected"` and the
      expected `release`
- [ ] `GET /api/ready` returns 200 with `checks.database` and
      `checks.mlService` both `true`
- [ ] `node scripts/ops/smoke-test.mjs --base-url https://fin-e-scale.vercel.app`
      passes (include authenticated flow if credentials are configured)
- [ ] Login, dashboard summary, notifications, and forecast views work for a
      test account
- [ ] `_prisma_migrations` has no failed/rolled-back rows from the incident
- [ ] Backend logs and Sentry show no new error spike
- [ ] Restored database credentials are rotated if the old secret was exposed
- [ ] Scratch databases and temporary dumps are removed
