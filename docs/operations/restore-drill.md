# Restore Drill Log

Restore drills prove that backups are readable and that the validation steps in
[`backup-restore.md`](./backup-restore.md) work before an incident. Run a drill
at least quarterly and before major schema migrations. Record each drill below.

---

## Drill 2026-12-17: Local PostgreSQL 18.4

| Field | Result |
| --- | --- |
| Drill ID | `2026-12-17-local-postgres-18` |
| Performed (UTC) | `2026-12-17T04:24:55Z` (completed within the same minute) |
| Environment | Local Windows workstation, local PostgreSQL 18.4 (`localhost:5432`) |
| Source database | `sentinel_ai` |
| Scratch database | `sentinel_ai_restore_drill_20261217` |
| Tools | `pg_dump`, `pg_restore`, `psql` from PostgreSQL 18 (`C:\Program Files\PostgreSQL\18\bin`) |
| Backup format | custom (`--format=custom --compress=9 --no-owner --no-privileges`) |
| Dump size | 184,318 bytes |
| Dump duration | 505 ms |
| Restore duration | 934 ms (`pg_restore --no-owner --no-privileges --exit-on-error`) |
| Public tables | 17 source / 17 restored (16 application tables + `_prisma_migrations`) |
| Finished Prisma migrations | 11 source / 11 restored |
| Foreign keys | 32 source / 32 restored |
| Row counts | All 16 application tables matched exactly |
| Cleanup | Scratch database dropped (`0` leftover rows in `pg_database`); temporary dump file deleted |
| Result | **PASS** |

### Row Count Comparison

Snapshot at drill time. The local development database is mutable; counts are
recorded only to demonstrate validation, not as production expectations.

| Table | Source | Restored | Match |
| --- | ---: | ---: | :---: |
| `users` | 4 | 4 | yes |
| `password_reset_otps` | 3 | 3 | yes |
| `user_settings` | 1 | 1 | yes |
| `datasets` | 5 | 5 | yes |
| `customers` | 195 | 195 | yes |
| `products` | 29 | 29 | yes |
| `orders` | 1359 | 1359 | yes |
| `order_items` | 1370 | 1370 | yes |
| `customer_segments` | 268 | 268 | yes |
| `churn_predictions` | 275 | 275 | yes |
| `clv_predictions` | 238 | 238 | yes |
| `product_recommendations` | 74 | 74 | yes |
| `market_basket_rules` | 8 | 8 | yes |
| `market_basket_analysis` | 1 | 1 | yes |
| `sales_forecasts` | 7 | 7 | yes |
| `notifications` | 120 | 120 | yes |

### Procedure Executed

1. Queried source table count, finished migration count, foreign key count, and
   per-table row counts.
2. Dumped `sentinel_ai` with `pg_dump --format=custom --compress=9 --no-owner
   --no-privileges` into a temporary directory outside the repository.
3. Created scratch database `sentinel_ai_restore_drill_20261217`.
4. Restored with `pg_restore --no-owner --no-privileges --exit-on-error`.
5. Repeated the validation queries against the scratch database and compared
   results programmatically (`countsMatch=true`).
6. Dropped the scratch database and deleted the temporary dump.

### Observations and Follow-Ups

- `--exit-on-error` produced a clean restore with no warnings or failed objects.
- `--no-owner --no-privileges` restored all 17 tables and 32 foreign keys
  without role conflicts; keep these flags for managed-provider portability.
- This drill validates logical dump/restore locally. It does not validate
  offsite encryption/upload, production dataset size, provider PITR, or managed
  role grants; those remain production checklist items in the runbook.
- Next drills: repeat quarterly, test from the actual encrypted offsite backup,
  and record timing against the production-sized dataset.

---

## Drill 2026-12-17: Production Prisma Postgres Logical Backup

| Field | Result |
| --- | --- |
| Drill ID | `sentinel_ai_prod_drill_20261217051745` |
| Performed (UTC) | `2026-12-17T05:17:45Z` to `2026-12-17T05:18:42Z` |
| Environment | Production Prisma Postgres (PostgreSQL 17.2, `x86_64-pc-linux-musl`) restored to local PostgreSQL 18.4 (`localhost:5432`) |
| Source database | Production Prisma Postgres `postgres` database (credentials loaded from local secret store, never printed) |
| Scratch database | `sentinel_ai_prod_drill_20261217051745` (local, dropped after verification) |
| Backup source | Live logical `pg_dump` of production, written to a temporary directory outside the repository |
| Tools | `pg_dump`, `pg_restore`, `psql` 18.4 from `C:\Program Files\PostgreSQL\18\bin` |
| Backup format | custom (`--format=custom --compress=9 --no-owner --no-privileges`) |
| Dump size / checksum | 381,259 bytes / `537ef9d78227726c189ef101c0ab73e89278ab047ca6925100ba64b57d187910` |
| Dump duration | 40.675 s |
| Restore duration | 0.975 s (`pg_restore --no-owner --no-privileges --exit-on-error` with filtered TOC) |
| TOC entries | 140 entries in dump; 2 `prisma_postgres` extension entries excluded for stock PostgreSQL restore |
| Public tables | 17 source / 17 restored (16 application tables + `_prisma_migrations`) |
| Finished Prisma migrations | 11 source / 11 restored (names match `backend/prisma/migrations/`) |
| Foreign keys | 32 source / 32 restored |
| Prisma migrate status | exit `0`, `11 migrations found`, `Database schema is up to date!` |
| Row counts | All 17 public tables matched exactly (`rowDiff` empty) |
| Cleanup | Scratch database dropped (`0` rows in `pg_database` for drill pattern); dump and TOC files deleted; `restore-stderr` empty |
| Result | **PASS** (with provider-extension TOC exclusion noted below) |

### Row Count Comparison

Production snapshot at drill time; counts include the dedicated smoke-test user
created during Phase 7 follow-up verification. Treat as point-in-time evidence
only.

| Table | Source | Restored | Match |
| --- | ---: | ---: | :---: |
| `_prisma_migrations` | 11 | 11 | yes |
| `users` | 4 | 4 | yes |
| `password_reset_otps` | 2 | 2 | yes |
| `user_settings` | 2 | 2 | yes |
| `datasets` | 2 | 2 | yes |
| `customers` | 359 | 359 | yes |
| `products` | 30 | 30 | yes |
| `orders` | 2406 | 2406 | yes |
| `order_items` | 2406 | 2406 | yes |
| `customer_segments` | 2160 | 2160 | yes |
| `churn_predictions` | 1980 | 1980 | yes |
| `clv_predictions` | 1980 | 1980 | yes |
| `product_recommendations` | 897 | 897 | yes |
| `market_basket_rules` | 0 | 0 | yes |
| `market_basket_analysis` | 1 | 1 | yes |
| `sales_forecasts` | 30 | 30 | yes |
| `notifications` | 11 | 11 | yes |

### Procedure Executed

1. Queried production server version, public table count, finished migration
   count, foreign key count, migration names, and per-table row counts.
2. Dumped production with `pg_dump --format=custom --compress=9 --no-owner
   --no-privileges` into a temporary directory outside the repository and
   verified `pg_restore --list` reported 140 TOC entries; recorded size and
   SHA-256.
3. Inspected the TOC and found two provider-extension entries
   (`EXTENSION - prisma_postgres` and its `COMMENT`). Because the local stock
   PostgreSQL 18.4 scratch target does not provide `prisma_postgres`, wrote a
   filtered TOC file excluding only those two entries (the dump itself was not
   modified).
4. Created scratch database `sentinel_ai_prod_drill_20261217051745` on the local
   server and restored with `pg_restore --no-owner --no-privileges
   --exit-on-error --dbname <scratch> --use-list <filtered-toc> <dump>`. Restore
   completed in 0.975 s with empty stderr.
5. Repeated the validation queries against the scratch database and compared
   results programmatically: table count, finished migration count, foreign key
   count, migration names, table set, and all per-table row counts matched.
6. Ran `npx prisma migrate status` from `backend/` against the restored scratch
   database: exit `0`, 11 migrations found, schema up to date.
7. Dropped the scratch database (`DROP DATABASE ... WITH (FORCE)`), verified no
   matching database remained, and deleted the dump and TOC files.

### Observations and Follow-Ups

- The production dump references the Prisma Postgres-managed
  `prisma_postgres` extension. Restoring into stock PostgreSQL for a drill or
  portability test requires excluding the extension TOC entries via a filtered
  `pg_restore --use-list` (or an equivalent supported option); restoring into a
  Prisma Postgres target should include the unfiltered dump because the provider
  supplies the extension. Never edit the dump file itself.
- Schema and data restored without the extension because the application tables,
  constraints, and Prisma migrations do not depend on provider-specific objects
  for `pg_restore`/`prisma migrate status`.
- Tooling was PostgreSQL 18.4 against a PostgreSQL 17.2 server, satisfying the
  equal-or-newer tool requirement.
- This validates a logical dump/restore into a local scratch server. It does not
  verify Prisma Postgres automated backups/PITR (no Prisma Console/API access in
  this environment), offsite encrypted backup upload, managed role grants, or
  restore into a production-scale replacement instance. Those remain open items
  in `backup-restore.md`.
- The local dump containing production data was deleted immediately after the
  drill; no production dump is retained in the repository or on the workstation.
- Next drills: confirm provider PITR with Prisma Console access, store a
  checksummed encrypted offsite backup, and exercise restore timing against a
  managed replacement target.

---

## Drill Template

Copy this template for each future drill.

```markdown
## Drill YYYY-MM-DD: <environment/provider>

| Field | Result |
| --- | --- |
| Drill ID | `<id>` |
| Performed (UTC) | `<timestamp>` |
| Environment | `<PostgreSQL version, host/provider>` |
| Source database | `<name>` |
| Scratch database/branch | `<name>` |
| Backup source | `<local dump / encrypted offsite / PITR timestamp>` |
| Dump size / checksum | `<bytes / sha256>` |
| Dump duration | `<ms/s>` |
| Restore duration | `<ms/s>` |
| Excluded TOC entries | `<none / provider extension>` |
| Public tables | `<source> / <restored>` |
| Finished Prisma migrations | `<source> / <restored>` |
| Foreign keys | `<source> / <restored>` |
| Prisma migrate status | `<exit code / result>` |
| Row counts | `<matched / mismatches>` |
| Cleanup | `<scratch dropped, dump removed>` |
| Result | `<PASS / FAIL>` |

### Issues Found and Actions

- `<issue>` -> `<owner / follow-up>`
```
