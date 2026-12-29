# PermissionDrift — Security Rules Specification

## Data Invariants
1. Every tenant record under `/organizations/{orgId}/*` is strictly isolated by verified membership in `/organizations/{orgId}/memberships/{request.auth.uid}` with `status == 'ACTIVE'`.
2. User PII under `/users/{userId}` is accessible only to `request.auth.uid == userId` or a verified platform administrator.
3. No raw OAuth access tokens, refresh tokens, client secrets, or encryption keys may ever be stored in Firestore.
4. `auditEvents`, `snapshots`, `changes`, and `findings` are strictly append-only (no `update`, no `delete`).
5. Organization plan quotas (`planTier`, `subscriptionStatus`, `maxIdentities`, `maxProviders`, `syncIntervalMinutes`, `retentionDays`, `maxReportsPerMonth`) cannot be self-elevated by non-platform-admin customers.
6. All writes require verified email (`request.auth.token.email_verified == true`), server timestamps (`request.time`), strict key allowlists (`hasAll` + `hasOnly`), bounded string/list lengths, and regex-validated document IDs.

## Dirty Dozen Adversarial Payloads
1. **Cross-Tenant Read**: Authenticated user in Org A reads `/organizations/orgB/identities/id1` -> DENIED (Master Gate fails).
2. **Self-Role Escalation**: `READ_ONLY` member updates `/organizations/orgA/memberships/{self}` setting `role: 'OWNER'` -> DENIED (requires `isOrgAdmin` + owner protection).
3. **Shadow Field Injection**: Create organization with extra field `isPlatformAdmin: true` -> DENIED (`hasOnly` check).
4. **Email Spoofing**: Token with `email: 'sassigasmi8@gmail.com'` and `email_verified: false` accesses platform admin data -> DENIED (`email_verified == true` check).
5. **Audit Log Tampering**: Org `OWNER` updates or deletes an entry in `/organizations/orgA/auditEvents/{eventId}` -> DENIED (`allow update, delete: if false`).
6. **Immutable Snapshot Mutation**: Org `ADMIN` modifies `identityCount` on an existing snapshot -> DENIED (`allow update, delete: if false`).
7. **PII Leak**: User A calls `get` or `list` on `/users/userB` -> DENIED (strictly owner or verified platform admin).
8. **ID Poisoning**: Create integration with 500-character document ID containing special characters -> DENIED (`isValidId` regex + 128 char cap).
9. **Timestamp Forgery**: Create audit event with backdated `createdAt: "2020-01-01T00:00:00Z"` -> DENIED (`createdAt == request.time`).
10. **Token Exfiltration via Firestore**: Create integration doc containing shadow field `accessToken: "ya29..."` -> DENIED (`hasOnly` key whitelist).
11. **Plan Limit Bypass**: Org `OWNER` updates `organizations/{orgId}` setting `planTier: "ENTERPRISE"` directly -> DENIED (billing fields protected from client mutation unless platform admin).
12. **Blanket List Query**: Non-member lists `/organizations/orgA/alerts` without membership -> DENIED (Master Gate on `allow list`).
