# Performance Baseline

Lightweight read-only baselines for the production alias. These are sanity
checks for regressions, not stress tests. Do not run high concurrency against
production; keep runs short (10–20 seconds, low concurrency).

Tool: `scripts/ops/load-test.mjs` (dependency-free Node.js; no authentication
or writes).

---

## Baseline: 2026-12-17

| Field | Value |
| --- | --- |
| Release | `2ffac7b30778cb42ab3c2f35513a2d2f394d4bae` (from `X-Release`) |
| Target | `https://fin-e-scale.vercel.app` |
| Command | `node scripts/ops/load-test.mjs --base-url https://fin-e-scale.vercel.app --duration 15 --concurrency 5` |
| Duration | 15.25 s |
| Concurrency | 5 |
| Requests | 348 total, 0 errors (0%) |
| Throughput | 22.81 req/s total |

| Target | Requests | Errors | Req/s | p50 | p95 | p99 | max |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `/` (frontend) | 116 | 0 | 7.6 | 39 ms | 74 ms | 148 ms | 235 ms |
| `/api/health` | 116 | 0 | 7.6 | 248 ms | 291 ms | 1625 ms | 1635 ms |
| `/api/ready` | 116 | 0 | 7.6 | 288 ms | 327 ms | 1706 ms | 1847 ms |

### Interpretation

- All requests returned HTTP 200 with zero errors.
- Static frontend responses are fast; API health/readiness latency is dominated
  by the PostgreSQL round trip and (for readiness) the ML service probe.
- The p99 outliers (~1.6–1.8 s) are tail/cold-start observations at low sample
  size, not sustained throughput limits.
- This run measures a single-region Vercel deployment at low concurrency. It
  does not test authenticated endpoints, write paths, uploads, ML inference, or
  rate-limit exhaustion.

### When to Re-run

- After deployment/topology changes (Vercel service, region, database provider,
  ML binding).
- After dependency/runtime upgrades such as the Prisma 7 upgrade.
- Before/after performance-related changes, keeping the same command and
  low concurrency so results are comparable.
