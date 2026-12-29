# PermissionDrift Deployment & Operations Guide

## Runtime Architecture Notes
- **Hosted Preview Runtime**: Uses Express (`server.ts`) + React/Vite + Firebase Authentication + Firestore (`firebase-applet-config.json` with strict multi-tenant `firestore.rules`). Sensitive OAuth token exchanges, AES-256-GCM encryption, live IdP API calls, deterministic diff/risk evaluation, PDF/CSV report generation, email alert dispatch, and webhook signature verification run on the Express server.
- **Standalone Docker / PostgreSQL Runtime**: `prisma/schema.prisma`, `Dockerfile`, `docker-compose.yml`, `nginx/nginx.conf`, and `scripts/backup.sh` / `restore.sh` are included for self-hosted PostgreSQL 16 + Redis 7 deployments.

## Required External Credentials & Environment Variables
Configure in `.env` (or platform Secrets):
- `ENCRYPTION_MASTER_KEY` — 64-character hex key (`openssl rand -hex 32`) for persistent AES-256-GCM encryption of OAuth tokens.
- `MICROSOFT_ENTRA_CLIENT_ID`, `MICROSOFT_ENTRA_CLIENT_SECRET`, `MICROSOFT_ENTRA_TENANT_ID` — Microsoft Entra ID app registration (`User.Read.All`, `Group.Read.All`, `Directory.Read.All`, `Application.Read.All`, `offline_access`).
- `GOOGLE_WORKSPACE_CLIENT_ID`, `GOOGLE_WORKSPACE_CLIENT_SECRET` — Google Cloud OAuth client (`admin.directory.user.readonly`, `admin.directory.group.readonly`, `admin.directory.rolemanagement.readonly`).
- `OKTA_DOMAIN`, `OKTA_CLIENT_ID`, `OKTA_CLIENT_SECRET` — Okta OAuth 2.0 application (`okta.users.read`, `okta.groups.read`, `okta.apps.read`, `okta.roles.read`).
- `RESEND_API_KEY`, `ALERT_EMAIL_FROM` — Email notification delivery via Resend.
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` — Billing webhook HMAC-SHA256 verification.
- `DATABASE_URL`, `REDIS_URL`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD` — Standalone Docker Compose stack only.

## OAuth Callback URL
Register these callback URLs in each identity provider's OAuth app settings:
- Development: `https://ais-dev-grefcsxo5taccqm2ndhg7t-447478195810.europe-west3.run.app/auth/callback`
- Shared/Deployed: `https://ais-pre-grefcsxo5taccqm2ndhg7t-447478195810.europe-west3.run.app/auth/callback`

## Database Migration Commands (Standalone PostgreSQL + Prisma)
```bash
npx prisma generate
npx prisma migrate deploy
```

## Docker Compose Deployment
```bash
docker compose up -d --build
```
Health endpoints: `GET /api/health`, `GET /api/health/ready`, OpenAPI 3.1 spec: `GET /api/openapi.json`.

## Backup & Restore
```bash
./scripts/backup.sh
./scripts/restore.sh ./backups/permissiondrift_<timestamp>.sql.gz
```
