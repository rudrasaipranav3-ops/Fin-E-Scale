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
| Public tables | `<source> / <restored>` |
| Finished Prisma migrations | `<source> / <restored>` |
| Foreign keys | `<source> / <restored>` |
| Row counts | `<matched / mismatches>` |
| Cleanup | `<scratch dropped, dump removed>` |
| Result | `<PASS / FAIL>` |

### Issues Found and Actions

- `<issue>` -> `<owner / follow-up>`
```
