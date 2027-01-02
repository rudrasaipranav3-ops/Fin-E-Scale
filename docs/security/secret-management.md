# Secret Management and Rotation

This document defines how Fin E-Scale stores, uses, and rotates credentials.
It applies to local development, CI, Vercel deployments, and operational
scripts.

Related documents:

- [`docs/security/dependency-triage.md`](./dependency-triage.md)
- [`docs/operations/backup-restore.md`](../operations/backup-restore.md)
- [`docs/operations/rollback-checklist.md`](../operations/rollback-checklist.md)

---

## Rules

- Never commit real secrets. The only environment template in the repository
  is `.env.example`, which contains placeholders only.
- Root `.env`, `backend/.env`, `frontend/.env.local`, and `ml-service/.env`
  are local/operator files and must stay untracked. They are ignored by
  `.gitignore`.
- Production credentials live in the Vercel service environment variables
  (backend/frontend/ML) and in the provider console (Prisma Postgres, Sentry,
  email provider, webhook provider).
- GitHub Actions uses repository secrets for `SMOKE_EMAIL`,
  `SMOKE_PASSWORD`, `ALERT_WEBHOOK_URL`, and any future backup credentials.
  Repository variables are used only for non-sensitive settings.
- Never print or attach secrets to logs, test reports, CI artifacts, issues,
  pull requests, chat, or screenshots. Connection strings must be passed through
  environment variables or `.pgpass`, not command-line arguments that appear in
  process listings.
- Dumps and backups contain customer PII and password hashes. Encrypt them at
  rest and in transit, restrict access, and delete local temporary copies after
  verification.

---

## Finding: tracked production `.env` (2026-12-17)

During Phase 8 security review, the root `.env` file was found to be tracked by
git. It contained production Prisma Postgres connection URLs, and the GitHub
repository is **public**. The file was removed from the git index in Phase 8 and
the local file remains ignored, but the values remain in git history and may
have been cloned or cached by third parties.

**Treat the production database credentials as compromised. Rotation is
required; removing the file from the current tree is not sufficient.**

Immediate rotation checklist:

- [x] Rotate the Prisma Postgres password/user used by production (Prisma
      Console or provider API). Do not reuse the old password anywhere.
      Completed 2027-01-02: created per-consumer connections `fin-e-scale-app`
      (pooled runtime URL) and `fin-e-scale-backup` (direct backup URL), then
      revoked the exposed `Prisma Postgres API Key` connection.
- [x] Update the backend Vercel service environment variables that carry the
      production connection string (`DATABASE_URL`, `POSTGRES_URL`,
      `PRISMA_DATABASE_URL` as applicable). All three now hold the new pooled
      app connection in Production.
- [x] Update the operator's local root `.env` (untracked) with the new
      connection URL.
- [ ] Store the replacement credential in the operator's password manager/vault
      (no vault is accessible from this build environment).
- [x] Redeploy the backend and verify `GET /api/health`, `GET /api/ready`, and
      `node scripts/ops/smoke-test.mjs --base-url https://fin-e-scale.vercel.app`.
      Verified on 2027-01-02 on release `d4ecdb0`; `/api/health` reported
      `databaseStatus: "connected"`, `/api/ready` reported `READY`, and the
      production smoke test passed 6/6 public checks (authenticated workflow
      10/10 verified separately in GitHub Actions).
- [x] Confirm the old credential no longer authenticates. The revoked
      connection is rejected by Prisma Postgres with an invalid-credentials
      error.
- [ ] Review GitHub audit logs/secret-scanning alerts for unexpected access.
- [x] Update the GitHub Actions `PROD_DATABASE_URL` secret to the new direct
      backup connection and verify the encrypted backup workflow. Manual run
      `#17` (`53249136690`) succeeded on 2027-01-02 and uploaded the encrypted
      artifact and manifest.
- [x] Decide on git-history purge: **deferred** (2026-12-19). The repository is
      public and clones, forks, and caches may retain the old `.env`, so history
      rewriting is not a substitute for rotation. Revisit only after rotation
      and with maintainer coordination; rotation remains the mandatory
      mitigation.

The same review confirmed that `backend/.env`, `frontend/.env.local`, and
`ml-service/.env` were not tracked. Re-run the checks below after any repository
or tooling change.

---

## Rotation Schedule

| Secret | Where used | Rotate when | Notes |
| --- | --- | --- | --- |
| Prisma Postgres password | Backend `DATABASE_URL`/`POSTGRES_URL`/`PRISMA_DATABASE_URL` | Immediately after exposure; otherwise on operator change or provider policy | Update Vercel, local `.env`, and any backup jobs together |
| `JWT_SECRET` | Backend session signing, frontend token verification | On exposure or suspected compromise; consider a planned rotation with re-login | Rotating invalidates existing sessions |
| Gmail app password / SMTP credentials | Backend email delivery | On exposure, staff change, or provider requirement | Revoke the old app password in the Google account |
| Sentry auth token | Frontend build source-map upload | On exposure or staff change | Server-side build variable only; never `NEXT_PUBLIC_*` |
| GitHub token / PAT | Operator automation and repo administration | On exposure, staff change, or least-privilege review | Prefer fine-grained, short-lived tokens |
| `SMOKE_PASSWORD` | Dedicated production smoke account | On exposure or periodically | Update the GitHub Actions secret and local operator store |
| `ALERT_WEBHOOK_URL` | Uptime failure notifications | On exposure or channel replacement | The notifier never prints the URL |
| Backup encryption key / storage credentials | Automated backups | On exposure or storage migration | Losing the key makes encrypted backups unreadable; store it in a secret manager with recovery |

Use separate credentials per environment and per purpose. Do not reuse the
production database password for local development, CI, or backups.

---

## Verification

Run these from the repository root before committing security-sensitive
changes:

```powershell
# Only templates should be tracked; no real .env files.
git ls-files | Select-String -Pattern '(^|/)\.env'

# No known production host or connection-string markers in tracked files.
git grep -n "db.prisma.io" -- ":!*.lock"
git grep -n "postgresql://.*:.*@" -- ":!*.example" ":!*.md" ":!*.lock"

# Ignore rules still protect local files.
git check-ignore -v --no-index .env
git check-ignore -v --no-index backend/.env
git check-ignore -v --no-index frontend/.env.local
```

Expected: only `.env.example` files are tracked; no real hostnames or
credentials appear in tracked source; local environment files are ignored.

Also verify that CI logs, Playwright reports, Lighthouse reports, and backup
artifacts do not contain connection strings, cookies, tokens, or customer data.
If a secret is exposed, rotate it first, then remove it from the current tree;
history rewriting is secondary to rotation.
