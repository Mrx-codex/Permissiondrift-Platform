PermissionDrift Platform

Enterprise Identity & Access Security Monitoring SaaS

Know who has access. Detect what changes.

PermissionDrift is a cybersecurity SaaS platform designed to help organizations monitor identity permissions, detect unexpected access changes, identify privilege escalation risks, and maintain centralized visibility over their identity and access environment.

The platform connects to authorized identity providers, synchronizes identities and permissions, analyzes changes, generates security findings, and notifies administrators when potentially risky access modifications occur.

---

Product Overview

Modern organizations use multiple identity providers, cloud platforms, business applications and employee accounts.

Managing access across these systems can create security blind spots.

PermissionDrift addresses this problem through centralized identity monitoring and permission change detection.

The platform helps organizations answer:

- Who has access to company systems?
- Which employees have administrator privileges?
- Which permissions have recently changed?
- Which accounts received unexpected access?
- Which sensitive groups have new members?
- Which applications have new assignments?
- Which security changes require investigation?
- Which access changes have been reviewed?
- What happened to permissions over time?

PermissionDrift is designed for continuous monitoring, visibility, security investigation and auditability.

---

1. Core Features

Identity Management

Maintain a centralized inventory of identities across connected providers.

Capabilities:

- Employee identity inventory.
- Service account inventory.
- Identity search and filtering.
- Account status monitoring.
- Group membership visibility.
- Application assignment visibility.
- Identity synchronization.
- Historical identity records.
- Provider-specific identity references.

Permission Monitoring

Monitor changes to organizational access permissions.

Capabilities:

- Administrator assignment monitoring.
- Privilege change detection.
- Group membership change detection.
- Application access monitoring.
- Permission history.
- Access inventory.
- Unexpected permission change identification.
- Historical permission comparisons.

Permission Change Detection

The detection engine compares previously synchronized permission snapshots with newly synchronized information.

Supported change categories:

- Permission added.
- Permission removed.
- Role changed.
- Administrator privilege assigned.
- Group membership added.
- Group membership removed.
- Application assignment changed.
- Account status changed.

Every detected change must have supporting evidence and a reference to its source synchronization.

Incomplete or failed synchronization operations must not be treated as valid permission snapshots.

Security Findings

PermissionDrift converts configured detection rules into actionable security findings.

Each finding can include:

- Organization.
- Affected identity.
- Affected resource.
- Provider.
- Previous permission.
- Current permission.
- Detection timestamp.
- Severity.
- Detection rule.
- Evidence.
- Investigation status.
- Recommended administrative action.

Severity levels:

- Critical.
- High.
- Medium.
- Low.
- Informational.

Severity must be based on documented rules and available evidence. A detected change is not automatically proof of compromise.

Alert Management

Administrators can receive notifications when relevant changes are detected.

Capabilities:

- Email notifications.
- In-app notifications.
- Alert assignment.
- Alert acknowledgment.
- Alert escalation.
- Notification history.
- Alert suppression rules.
- Delivery status tracking.

Alert statuses:

- New.
- Acknowledged.
- Investigating.
- Authorized change.
- Suspicious.
- Resolved.

Audit History

Maintain an auditable record of important application activities.

Events include:

- User authentication.
- Organization changes.
- Provider connections.
- Identity synchronization.
- Permission changes.
- Security findings.
- Alert acknowledgment.
- Investigation decisions.
- Report generation.
- Administrative actions.

Audit events should be append-only for normal application users and protected against unauthorized modification.

Reporting

Generate reports from actual organization data.

Supported formats:

- PDF.
- CSV.

Reports can include:

- Identity inventory.
- Administrator assignments.
- Permission changes.
- Security findings.
- Alert history.
- Integration health.
- Audit events.
- Historical monitoring information.

---

2. Supported Integrations

PermissionDrift is designed around provider-specific integration adapters.

Provider| Integration
Microsoft Entra ID| Identity and permission monitoring
Google Workspace| Identity and group monitoring
Okta| Identity and access monitoring

All integrations require customer authorization and the appropriate provider API permissions.

The application should use read-only permissions wherever possible.

Provider capabilities must be verified against official documentation before implementation.

---

3. How PermissionDrift Works

The application follows a continuous monitoring workflow.

Step 1 — Connect

An organization administrator connects an identity provider using an authorized OAuth application.

Step 2 — Synchronize

A background worker retrieves authorized identity and permission information.

Step 3 — Normalize

Provider-specific records are converted into a consistent internal data model.

Step 4 — Store Snapshots

The application persists the current permission state and its synchronization metadata.

Step 5 — Detect Changes

The detection engine compares the current snapshot with the previous successful snapshot.

Step 6 — Evaluate Risk

Configured security rules classify changes and generate findings.

Step 7 — Notify

The notification service delivers alerts to the appropriate administrators.

Step 8 — Investigate

Security teams review findings, document decisions and maintain an investigation history.

Step 9 — Report

Administrators generate reports containing real permission and audit information.

---

4. Application Modules

Module| Responsibility
Authentication| Account authentication and sessions
Organizations| Company and tenant management
Memberships| Organization users and roles
Integrations| Provider connections
Identities| Identity inventory
Groups| Group membership information
Applications| Connected application inventory
Permissions| Access records
Synchronization| Provider data collection
Snapshots| Historical permission states
Detection| Permission change identification
Risk Engine| Security rule evaluation
Findings| Investigation management
Alerts| Notification management
Audit| Historical application events
Reports| PDF and CSV generation
Billing| Subscription management
Administration| Platform operations

---

5. Application Dashboard

The customer-facing application should include the following screens.

Screen| Description
Overview| Organization security summary
Identities| Employee and service account inventory
Permissions| Current access inventory
Changes| Permission change timeline
Findings| Security findings and investigation
Integrations| Connected identity providers
Alerts| Notification management
Audit Logs| Historical activity
Reports| Security report generation
Team| Organization members
Settings| Organization configuration
Billing| Subscription management

All metrics and displayed records must come from persisted application data.

No fabricated metrics, simulated security findings or hardcoded customer information should be used in production.

---

6. Technology Stack

Frontend

- Next.js
- React
- TypeScript
- Responsive application interface

Backend

- Node.js
- TypeScript
- Fastify
- REST API
- OpenAPI documentation

Database

- PostgreSQL
- Prisma ORM

Background Processing

- Redis
- BullMQ

Infrastructure

- Docker
- Docker Compose
- S3-compatible object storage
- Environment-based configuration

Authentication and Integrations

- Secure session management
- OAuth 2.0
- PKCE where supported
- Provider-specific API adapters
- Encrypted integration credentials

---

7. System Architecture

The platform uses a modular, multi-tenant architecture.

permissiondrift-platform/
│
├── apps/
│   ├── web/
│   │   ├── app/
│   │   ├── components/
│   │   ├── features/
│   │   └── services/
│   │
│   └── api/
│       └── src/
│           ├── auth/
│           ├── organizations/
│           ├── users/
│           ├── integrations/
│           ├── identities/
│           ├── groups/
│           ├── applications/
│           ├── permissions/
│           ├── snapshots/
│           ├── detection/
│           ├── findings/
│           ├── alerts/
│           ├── audit/
│           ├── reports/
│           ├── billing/
│           └── administration/
│
├── workers/
│   ├── synchronization/
│   ├── detection/
│   ├── notifications/
│   └── reports/
│
├── packages/
│   ├── database/
│   ├── auth/
│   ├── integrations/
│   ├── security/
│   └── shared/
│
├── infrastructure/
│   └── docker/
│
├── prisma/
│
├── docs/
│   ├── DEPLOYMENT.md
│   ├── OAUTH_SETUP.md
│   ├── ARCHITECTURE.md
│   └── SECURITY.md
│
├── .github/
│
├── .env.example
├── .gitignore
├── Dockerfile
├── docker-compose.yml
├── README.md
├── LICENSE
└── SECURITY.md

The final structure may evolve during implementation, but modules must maintain clear boundaries.

---

8. Database Architecture

The PostgreSQL database should contain the following primary entities.

Table| Purpose
users| Customer accounts
organizations| Company records
memberships| Organization membership
roles| Application authorization roles
provider_integrations| Connected identity providers
encrypted_credentials| Encrypted provider credentials
identities| Monitored identities
groups| Provider group records
applications| Connected applications
permissions| Permission inventory
permission_snapshots| Historical permission states
permission_changes| Detected permission changes
detection_rules| Configurable detection rules
security_findings| Security findings
alerts| Alert management
notifications| Notification delivery history
audit_events| Historical application events
subscriptions| Subscription information
usage_records| Subscription usage

Database Requirements

- Foreign key constraints.
- Unique constraints.
- Organization-level isolation.
- Appropriate database indexes.
- Transactional state changes.
- Safe migration management.
- Consistent timestamps.
- Data retention policies.

Every customer-owned record must be protected by server-side organization authorization.

---

9. OAuth Setup — Required Steps

Configure OAuth applications for each supported identity provider.

Required Callback URLs

Register the following redirect URLs in the relevant OAuth applications.

Development URL

https://ais-dev-grefcsxo5taccqm2ndhg7t-447478195810.europe-west3.run.app/auth/callback

Shared / Deployed URL

https://ais-pre-grefcsxo5taccqm2ndhg7t-447478195810.europe-west3.run.app/auth/callback

Microsoft Entra ID

In the Microsoft Entra admin center:

1. Open App registrations.
2. Select the PermissionDrift application.
3. Open Authentication.
4. Add both callback URLs under Web redirect URIs.
5. Configure the required API permissions.
6. Create and securely store the client secret.
7. Record the tenant ID and client ID.

Required environment variables:

MICROSOFT_ENTRA_CLIENT_ID=
MICROSOFT_ENTRA_CLIENT_SECRET=
MICROSOFT_ENTRA_TENANT_ID=

Google Workspace

In Google Cloud Console:

1. Select the appropriate project.
2. Configure the OAuth consent screen.
3. Create a Web application OAuth client.
4. Add both URLs under Authorized redirect URIs.
5. Configure only the required API scopes.
6. Record the client ID and client secret.

Required environment variables:

GOOGLE_WORKSPACE_CLIENT_ID=
GOOGLE_WORKSPACE_CLIENT_SECRET=

Okta

In the Okta Admin Console:

1. Create an OAuth application.
2. Select the appropriate application type.
3. Add both URLs under Sign-in redirect URIs.
4. Configure required authorization scopes.
5. Record the Okta domain and client credentials.

Required environment variables:

OKTA_DOMAIN=
OKTA_CLIENT_ID=
OKTA_CLIENT_SECRET=

OAuth Security Requirements

- Validate OAuth state.
- Use PKCE where supported.
- Validate exact redirect URI allowlists.
- Validate token issuer and audience.
- Encrypt stored credentials.
- Never expose client secrets to the browser.
- Implement token refresh and revocation.
- Handle provider errors explicitly.
- Use separate applications for different environments where appropriate.

The "/auth/callback" endpoint must identify the initiating provider using validated server-side OAuth state and the corresponding authorization transaction.

---

10. Environment Variables — Settings > Secrets

Configure secrets in the deployment environment.

Encryption

ENCRYPTION_MASTER_KEY=

Generate a 64-character hexadecimal key:

openssl rand -hex 32

Requirements:

- Persistent encryption key.
- AES-256-GCM token encryption.
- Unique nonces.
- Authenticated encryption.
- Secure key backup.
- Documented key rotation.
- No secrets in GitHub.

Never generate a new encryption key automatically during application startup.

Microsoft Entra ID

MICROSOFT_ENTRA_CLIENT_ID=
MICROSOFT_ENTRA_CLIENT_SECRET=
MICROSOFT_ENTRA_TENANT_ID=

Google Workspace

GOOGLE_WORKSPACE_CLIENT_ID=
GOOGLE_WORKSPACE_CLIENT_SECRET=

Okta

OKTA_DOMAIN=
OKTA_CLIENT_ID=
OKTA_CLIENT_SECRET=

Email Notifications

RESEND_API_KEY=
ALERT_EMAIL_FROM=

Resend is used for email notifications, security alerts and account-related messages.

The sending domain must be verified before production email delivery.

Stripe Billing

STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=

Requirements:

- Verify webhook signatures.
- Implement idempotent webhook processing.
- Synchronize subscription state.
- Handle payment failures.
- Handle subscription cancellations.
- Separate test and live credentials.

PostgreSQL

POSTGRES_PASSWORD=
DATABASE_URL=

Redis

REDIS_PASSWORD=
REDIS_URL=

Example .env.example

NODE_ENV=production

APP_URL=
API_URL=

ENCRYPTION_MASTER_KEY=

MICROSOFT_ENTRA_CLIENT_ID=
MICROSOFT_ENTRA_CLIENT_SECRET=
MICROSOFT_ENTRA_TENANT_ID=

GOOGLE_WORKSPACE_CLIENT_ID=
GOOGLE_WORKSPACE_CLIENT_SECRET=

OKTA_DOMAIN=
OKTA_CLIENT_ID=
OKTA_CLIENT_SECRET=

RESEND_API_KEY=
ALERT_EMAIL_FROM=

STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=

POSTGRES_PASSWORD=
DATABASE_URL=

REDIS_PASSWORD=
REDIS_URL=

Do not place actual production credentials in ".env.example".

---

11. Standalone PostgreSQL Migration & Docker Deployment

For self-hosted deployment outside the preview runtime:

Prerequisites

- Node.js
- npm
- Docker
- Docker Compose
- PostgreSQL
- Redis

Step 1 — Configure Environment

cp .env.example .env

Supply the required database, Redis, encryption and provider credentials.

Ensure that database credentials and connection strings are correctly configured.

Step 2 — Generate Prisma Client

npx prisma generate

Step 3 — Apply Database Migrations

npx prisma migrate deploy

Use production migration commands rather than development migration commands.

Step 4 — Start Docker Deployment

docker compose up -d --build

Step 5 — Inspect Services

docker compose ps

Step 6 — Inspect Application Logs

docker compose logs -f

Inspect an individual service using its actual Compose service name.

Deployment Requirements

- Persistent PostgreSQL storage.
- Persistent Redis storage where required.
- Secure secrets configuration.
- HTTPS termination.
- Database backup procedures.
- Application health endpoints.
- Worker health monitoring.
- Graceful shutdown.
- Structured logs.
- Resource limits.
- Network restrictions.

A successful container startup does not prove that external integrations are operational.

---

12. Security Architecture

PermissionDrift processes sensitive identity and access information.

Security requirements include:

- Multi-tenant isolation.
- Role-based access control.
- Multi-factor authentication.
- Secure session management.
- Encrypted OAuth credentials.
- Server-side authorization.
- CSRF protection.
- XSS protection.
- SQL injection protection.
- Rate limiting.
- Secure HTTP headers.
- Secret management.
- Immutable audit event design.
- Credential revocation.
- Data retention and deletion.
- Secure backup procedures.

Least-Privilege Design

The initial product should focus on read-only monitoring.

PermissionDrift must not automatically modify or revoke company permissions in its initial monitoring implementation.

Any future write-capable integrations must require explicit authorization, narrowly scoped permissions and auditable administrative approval.

---

13. Subscription and Monetization

PermissionDrift is intended to operate as a recurring-revenue SaaS business.

Proposed subscription tiers:

Plan| Proposed price| Target
Free| $0/month| Evaluation
Starter| $29/month| Small teams
Professional| $99/month| Growing companies
Enterprise| Custom| Larger organizations

Potential billing dimensions:

- Number of monitored identities.
- Number of connected providers.
- Synchronization frequency.
- Audit retention.
- Reporting capabilities.
- Organization features.

All subscription changes must be based on verified payment-provider events.

Pricing and feature limits should be validated with actual customers before commercial launch.

---

14. Administration

The internal platform administration area should support:

- Organization management.
- Customer subscription visibility.
- Usage tracking.
- Integration health.
- Background worker status.
- Operational monitoring.
- Security event visibility.
- Account support operations.

Administrative access must be separated from customer organization permissions.

---

15. Operational Requirements

The platform must:

- Handle provider API rate limits.
- Support pagination.
- Handle token expiration.
- Handle provider outages.
- Retry transient synchronization failures.
- Prevent duplicate synchronization jobs.
- Use idempotent processing.
- Preserve previous successful snapshots.
- Record synchronization errors.
- Avoid false permission removal alerts.
- Monitor worker health.
- Support controlled data retention.

A failed synchronization must never overwrite the last known successful permission state.

---

16. Project Status

Project: PermissionDrift Platform

Category: Cybersecurity / Identity and Access Monitoring

Product type: Multi-tenant SaaS

Primary language: TypeScript

Repository: permissiondrift-platform

Development status: Implementation in progress.

Features and integrations must only be described as operational after their actual implementation and verification.

---

17. Commercial Licensing

PermissionDrift is intended as proprietary commercial software.

Copyright (c) [2026] 

All rights reserved unless otherwise explicitly authorized.

No permission to redistribute, sublicense, resell or commercially exploit the software is granted without written authorization from the copyright holder.

Third-party dependencies remain subject to their respective licenses.

A separate commercial license file must be included before distributing the product.

---

18. Security Vulnerability Reporting

Report vulnerabilities privately to:

[SECURITY EMAIL]

Please do not publish sensitive credentials, customer information or vulnerability exploitation details in public issues.

Security reports should include:

- Affected component.
- Description.
- Potential impact.
- Reproduction evidence where safely available.
- Suggested mitigation.

---

19. Disclaimer

PermissionDrift is designed for authorized identity and access monitoring.

Customers are responsible for ensuring that they have the appropriate permissions to connect identity providers and monitor company systems.

PermissionDrift is a monitoring and visibility platform. Its findings should be reviewed in their organizational context and should not be treated as definitive proof of malicious activity.

---

PermissionDrift — Know who has access. Detect what changes.
