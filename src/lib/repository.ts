import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  PLAN_CATALOG,
  type AlertRecord,
  type AlertStatus,
  type ApplicationRecord,
  type AuditEvent,
  type ChangeType,
  type GroupRecord,
  type IdentityRecord,
  type IntegrationStatus,
  type Invitation,
  type JobRun,
  type NormalizedProviderSnapshot,
  type NotificationRecord,
  type Organization,
  type OrganizationMembership,
  type PermissionChange,
  type PermissionSnapshot,
  type ProviderIntegration,
  type ProviderType,
  type ReportExport,
  type RiskRule,
  type Role,
  type SecurityFinding,
  type Severity,
  type SuppressionPolicy,
  type UserOrgRef,
  type UserProfile,
} from '../types/domain';
import { db, handleFirestoreError, OperationType } from './firebase';

function makeSafeId(prefix: string): string {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return `${prefix}_${rand}`;
}

export function slugifyOrgName(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || `org-${crypto.randomUUID().slice(0, 6)}`;
}

export function formatTimestamp(value: unknown): string {
  if (!value) return '—';
  if (typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? value : d.toISOString().replace('T', ' ').slice(0, 19) + 'Z';
  }
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    const dt = (value as { toDate: () => Date }).toDate();
    return dt.toISOString().replace('T', ' ').slice(0, 19) + 'Z';
  }
  return '—';
}

export const DEFAULT_RISK_RULES: Array<{
  code: string;
  name: string;
  description: string;
  changeType: ChangeType;
  severity: Severity;
  matchPrivilegedOnly: boolean;
  matchServiceAccounts: boolean;
  recommendedAction: string;
}> = [
  {
    code: 'PD-ADMIN-001',
    name: 'New Administrator Assignment',
    description: 'Detects newly granted directory or global administrator role assignments.',
    changeType: 'ADMIN_ASSIGNMENT',
    severity: 'CRITICAL',
    matchPrivilegedOnly: false,
    matchServiceAccounts: false,
    recommendedAction: 'Confirm change ticket approval and enforce phishing-resistant MFA on the account.',
  },
  {
    code: 'PD-ELEV-002',
    name: 'Privilege Escalation Detected',
    description: 'Detects upward transitions in privilege tier or relaxed application access policies.',
    changeType: 'ELEVATED_PRIVILEGES',
    severity: 'HIGH',
    matchPrivilegedOnly: false,
    matchServiceAccounts: false,
    recommendedAction: 'Validate justification with the identity owner and revert if unapproved.',
  },
  {
    code: 'PD-TEMP-003',
    name: 'Expired Temporary Access Persistence',
    description: 'Flags identities retaining access past their scheduled temporary access expiry.',
    changeType: 'TEMPORARY_EXPIRATION',
    severity: 'HIGH',
    matchPrivilegedOnly: false,
    matchServiceAccounts: false,
    recommendedAction: 'Revoke expired access immediately and review just-in-time provisioning automation.',
  },
  {
    code: 'PD-GRP-004',
    name: 'Privileged Group Membership Change',
    description: 'Tracks additions or removals affecting security-sensitive or privileged groups.',
    changeType: 'GROUP_MEMBERSHIP_CHANGE',
    severity: 'MEDIUM',
    matchPrivilegedOnly: true,
    matchServiceAccounts: false,
    recommendedAction: 'Audit group membership change against approved access requests.',
  },
  {
    code: 'PD-SVC-005',
    name: 'Service Account Access Expansion',
    description: 'Flags newly granted access assigned to non-human service accounts.',
    changeType: 'NEW_ACCESS',
    severity: 'HIGH',
    matchPrivilegedOnly: false,
    matchServiceAccounts: true,
    recommendedAction: 'Verify workload identity scoping and apply least-privilege RBAC constraints.',
  },
];

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile: UserProfile = {
      uid: user.uid,
      email: user.email || '',
      displayName: (user.displayName || user.email?.split('@')[0] || 'User').slice(0, 120),
      mfaEnabled: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserActiveOrg(uid: string, orgId: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      activeOrgId: orgId,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function listUserOrgRefs(uid: string): Promise<UserOrgRef[]> {
  const path = `users/${uid}/orgRefs`;
  try {
    const q = query(collection(db, 'users', uid, 'orgRefs'), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserOrgRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createOrganizationWithOwner(input: {
  user: User;
  name: string;
}): Promise<Organization> {
  const orgId = makeSafeId('org');
  const slug = slugifyOrgName(input.name);
  const limits = PLAN_CATALOG.FREE;
  const displayName = (input.user.displayName || input.user.email?.split('@')[0] || 'Owner').slice(0, 120);

  const batch = writeBatch(db);
  const orgRef = doc(db, 'organizations', orgId);
  const memberRef = doc(db, 'organizations', orgId, 'memberships', input.user.uid);
  const userOrgRef = doc(db, 'users', input.user.uid, 'orgRefs', orgId);
  const auditRef = doc(db, 'organizations', orgId, 'auditEvents', makeSafeId('aud'));

  const orgPayload = {
    name: input.name.trim().slice(0, 120),
    slug,
    ownerId: input.user.uid,
    planTier: 'FREE' as const,
    subscriptionStatus: 'ACTIVE' as const,
    maxIdentities: limits.maxIdentities,
    maxProviders: limits.maxProviders,
    syncIntervalMinutes: limits.syncIntervalMinutes,
    retentionDays: limits.retentionDays,
    maxReportsPerMonth: limits.maxReportsPerMonth,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  batch.set(orgRef, orgPayload);
  batch.set(memberRef, {
    orgId,
    userId: input.user.uid,
    email: input.user.email || '',
    displayName,
    role: 'OWNER',
    status: 'ACTIVE',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(userOrgRef, {
    orgId,
    orgName: orgPayload.name,
    orgSlug: slug,
    role: 'OWNER',
    createdAt: serverTimestamp(),
  });
  batch.set(auditRef, {
    orgId,
    actorUid: input.user.uid,
    actorEmail: input.user.email || '',
    action: 'ORGANIZATION_CREATED',
    resourceType: 'ORGANIZATION',
    resourceId: orgId,
    summary: `Created organization "${orgPayload.name}" on FREE plan.`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `organizations/${orgId}`);
  }

  // Seed default configurable risk rules (configuration metadata, not fake data)
  const rulesBatch = writeBatch(db);
  for (const r of DEFAULT_RISK_RULES) {
    const rRef = doc(db, 'organizations', orgId, 'riskRules', r.code);
    rulesBatch.set(rRef, {
      orgId,
      ...r,
      enabled: true,
      updatedBy: input.user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await rulesBatch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `organizations/${orgId}/riskRules`);
  }

  await updateUserActiveOrg(input.user.uid, orgId);

  return { id: orgId, ...orgPayload };
}

export async function getOrganization(orgId: string): Promise<Organization | null> {
  try {
    const snap = await getDoc(doc(db, 'organizations', orgId));
    return snap.exists() ? ({ id: snap.id, ...snap.data() } as Organization) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `organizations/${orgId}`);
  }
}

export async function listAllOrganizationsForAdmin(): Promise<Organization[]> {
  try {
    const snap = await getDocs(query(collection(db, 'organizations'), limit(100)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Organization);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'organizations');
  }
}

export async function loadOrgWorkspaceData(orgId: string) {
  try {
    const [
      membersSnap,
      invitesSnap,
      integrationsSnap,
      identitiesSnap,
      groupsSnap,
      appsSnap,
      snapshotsSnap,
      changesSnap,
      rulesSnap,
      findingsSnap,
      alertsSnap,
      policiesSnap,
      notificationsSnap,
      auditSnap,
      jobsSnap,
      reportsSnap,
    ] = await Promise.all([
      getDocs(query(collection(db, 'organizations', orgId, 'memberships'), limit(100))),
      getDocs(query(collection(db, 'organizations', orgId, 'invitations'), limit(50))),
      getDocs(query(collection(db, 'organizations', orgId, 'integrations'), limit(50))),
      getDocs(query(collection(db, 'organizations', orgId, 'identities'), limit(250))),
      getDocs(query(collection(db, 'organizations', orgId, 'groups'), limit(150))),
      getDocs(query(collection(db, 'organizations', orgId, 'applications'), limit(100))),
      getDocs(query(collection(db, 'organizations', orgId, 'snapshots'), orderBy('createdAt', 'desc'), limit(30))),
      getDocs(query(collection(db, 'organizations', orgId, 'changes'), orderBy('detectedAt', 'desc'), limit(150))),
      getDocs(query(collection(db, 'organizations', orgId, 'riskRules'), limit(50))),
      getDocs(query(collection(db, 'organizations', orgId, 'findings'), orderBy('createdAt', 'desc'), limit(150))),
      getDocs(query(collection(db, 'organizations', orgId, 'alerts'), orderBy('createdAt', 'desc'), limit(150))),
      getDocs(query(collection(db, 'organizations', orgId, 'suppressionPolicies'), limit(50))),
      getDocs(query(collection(db, 'organizations', orgId, 'notifications'), orderBy('createdAt', 'desc'), limit(100))),
      getDocs(query(collection(db, 'organizations', orgId, 'auditEvents'), orderBy('createdAt', 'desc'), limit(150))),
      getDocs(query(collection(db, 'organizations', orgId, 'jobs'), orderBy('createdAt', 'desc'), limit(100))),
      getDocs(query(collection(db, 'organizations', orgId, 'reports'), orderBy('createdAt', 'desc'), limit(50))),
    ]);

    return {
      memberships: membersSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as OrganizationMembership),
      invitations: invitesSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Invitation),
      integrations: integrationsSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as ProviderIntegration),
      identities: identitiesSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as IdentityRecord),
      groups: groupsSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as GroupRecord),
      applications: appsSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as ApplicationRecord),
      snapshots: snapshotsSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as PermissionSnapshot),
      changes: changesSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as PermissionChange),
      riskRules: rulesSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as RiskRule),
      findings: findingsSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as SecurityFinding),
      alerts: alertsSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as AlertRecord),
      suppressionPolicies: policiesSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as SuppressionPolicy),
      notifications: notificationsSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as NotificationRecord),
      auditEvents: auditSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as AuditEvent),
      jobs: jobsSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as JobRun),
      reports: reportsSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as ReportExport),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `organizations/${orgId}`);
  }
}

export async function logAuditEvent(input: {
  orgId: string;
  user: User;
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
}): Promise<void> {
  const id = makeSafeId('aud');
  try {
    await setDoc(doc(db, 'organizations', input.orgId, 'auditEvents', id), {
      orgId: input.orgId,
      actorUid: input.user.uid,
      actorEmail: input.user.email || '',
      action: input.action.slice(0, 120),
      resourceType: input.resourceType.slice(0, 80),
      resourceId: input.resourceId.slice(0, 128),
      summary: input.summary.slice(0, 800),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `organizations/${input.orgId}/auditEvents/${id}`);
  }
}

export async function createIntegrationRecord(input: {
  orgId: string;
  user: User;
  provider: ProviderType;
  displayName: string;
  tenantDomain: string;
  scopes: string[];
}): Promise<ProviderIntegration> {
  const id = makeSafeId('int');
  const payload = {
    orgId: input.orgId,
    provider: input.provider,
    displayName: input.displayName.trim().slice(0, 120),
    tenantDomain: input.tenantDomain.trim().slice(0, 200),
    status: 'DISCONNECTED' as IntegrationStatus,
    scopes: input.scopes.slice(0, 25),
    createdBy: input.user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'organizations', input.orgId, 'integrations', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `organizations/${input.orgId}/integrations/${id}`);
  }
  await logAuditEvent({
    orgId: input.orgId,
    user: input.user,
    action: 'INTEGRATION_ADDED',
    resourceType: 'INTEGRATION',
    resourceId: id,
    summary: `Added ${input.provider} integration "${payload.displayName}".`,
  });
  return { id, ...payload };
}

export async function updateIntegrationStatus(
  orgId: string,
  integrationId: string,
  patch: Partial<{
    status: IntegrationStatus;
    credentialKeyId: string;
    tokenExpiresAt: string;
    lastSyncAt: string;
    lastError: string;
    externalTenantId: string;
  }>,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'organizations', orgId, 'integrations', integrationId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `organizations/${orgId}/integrations/${integrationId}`);
  }
}

export async function deleteIntegrationRecord(orgId: string, integrationId: string, user: User): Promise<void> {
  try {
    await deleteDoc(doc(db, 'organizations', orgId, 'integrations', integrationId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `organizations/${orgId}/integrations/${integrationId}`);
  }
  await logAuditEvent({
    orgId,
    user,
    action: 'INTEGRATION_REMOVED',
    resourceType: 'INTEGRATION',
    resourceId: integrationId,
    summary: `Removed identity provider integration ${integrationId}.`,
  });
}

export async function persistSyncResults(input: {
  orgId: string;
  integrationId: string;
  user: User;
  snapshot: NormalizedProviderSnapshot;
  contentHash: string;
  previousSnapshotId?: string;
  detectedChanges: Array<{
    provider: ProviderType;
    changeType: ChangeType;
    identityExternalId: string;
    identityDisplayName: string;
    resourceType: string;
    resourceName: string;
    previousPermission: string;
    currentPermission: string;
  }>;
  findings: Array<{
    ruleCode: string;
    provider: ProviderType;
    affectedIdentity: string;
    affectedResource: string;
    previousPermission: string;
    currentPermission: string;
    severity: Severity;
    explanation: string;
    recommendedAction: string;
    changeTimestamp: string;
  }>;
}): Promise<{ snapshotId: string; createdAlerts: number }> {
  const snapshotId = makeSafeId('snap');
  const jobId = makeSafeId('job');
  const batch = writeBatch(db);

  // Save normalized identities (bounded to Firestore batch safety)
  for (const idRec of input.snapshot.identities.slice(0, 120)) {
    const docId = `${input.integrationId}_${idRec.externalId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 80)}`;
    batch.set(doc(db, 'organizations', input.orgId, 'identities', docId), {
      orgId: input.orgId,
      integrationId: input.integrationId,
      provider: input.snapshot.provider,
      externalId: idRec.externalId.slice(0, 200),
      ...(idRec.employeeId ? { employeeId: idRec.employeeId.slice(0, 120) } : {}),
      displayName: idRec.displayName.slice(0, 200),
      email: idRec.email.slice(0, 254),
      principalType: idRec.principalType,
      privilegeLevel: idRec.privilegeLevel,
      isAdmin: idRec.isAdmin,
      status: idRec.status.slice(0, 64),
      groups: idRec.groups.slice(0, 50),
      applications: idRec.applications.slice(0, 50),
      roles: idRec.roles.slice(0, 50),
      ...(idRec.temporaryAccessExpiresAt
        ? { temporaryAccessExpiresAt: idRec.temporaryAccessExpiresAt.slice(0, 64) }
        : {}),
      syncedAt: serverTimestamp(),
    });
  }

  for (const g of input.snapshot.groups.slice(0, 80)) {
    const docId = `${input.integrationId}_g_${g.externalId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 75)}`;
    batch.set(doc(db, 'organizations', input.orgId, 'groups', docId), {
      orgId: input.orgId,
      integrationId: input.integrationId,
      provider: input.snapshot.provider,
      externalId: g.externalId.slice(0, 200),
      displayName: g.displayName.slice(0, 200),
      ...(g.description ? { description: g.description.slice(0, 500) } : {}),
      memberCount: g.memberCount,
      isPrivileged: g.isPrivileged,
      syncedAt: serverTimestamp(),
    });
  }

  for (const a of input.snapshot.applications.slice(0, 60)) {
    const docId = `${input.integrationId}_a_${a.externalId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 75)}`;
    batch.set(doc(db, 'organizations', input.orgId, 'applications', docId), {
      orgId: input.orgId,
      integrationId: input.integrationId,
      provider: input.snapshot.provider,
      externalId: a.externalId.slice(0, 200),
      displayName: a.displayName.slice(0, 200),
      accessPolicy: a.accessPolicy.slice(0, 200),
      ...(a.securityRestrictions ? { securityRestrictions: a.securityRestrictions.slice(0, 500) } : {}),
      syncedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'organizations', input.orgId, 'snapshots', snapshotId), {
    orgId: input.orgId,
    integrationId: input.integrationId,
    provider: input.snapshot.provider,
    identityCount: input.snapshot.identities.length,
    adminCount: input.snapshot.identities.filter((i) => i.isAdmin).length,
    groupCount: input.snapshot.groups.length,
    applicationCount: input.snapshot.applications.length,
    contentHash: input.contentHash,
    capturedBy: input.user.uid,
    createdAt: serverTimestamp(),
  });

  const changeIds: string[] = [];
  for (const ch of input.detectedChanges.slice(0, 60)) {
    const chId = makeSafeId('chg');
    changeIds.push(chId);
    batch.set(doc(db, 'organizations', input.orgId, 'changes', chId), {
      orgId: input.orgId,
      integrationId: input.integrationId,
      provider: ch.provider,
      snapshotId,
      ...(input.previousSnapshotId ? { previousSnapshotId: input.previousSnapshotId } : {}),
      changeType: ch.changeType,
      identityExternalId: ch.identityExternalId.slice(0, 200),
      identityDisplayName: ch.identityDisplayName.slice(0, 200),
      resourceType: ch.resourceType.slice(0, 64),
      resourceName: ch.resourceName.slice(0, 200),
      previousPermission: ch.previousPermission.slice(0, 300),
      currentPermission: ch.currentPermission.slice(0, 300),
      detectedAt: serverTimestamp(),
    });
  }

  let createdAlerts = 0;
  for (const [idx, f] of input.findings.slice(0, 40).entries()) {
    const fId = makeSafeId('fnd');
    const aId = makeSafeId('alt');
    const nId = makeSafeId('ntf');
    const linkedChangeId = changeIds[idx] || changeIds[0] || snapshotId;

    batch.set(doc(db, 'organizations', input.orgId, 'findings', fId), {
      orgId: input.orgId,
      changeId: linkedChangeId,
      ruleCode: f.ruleCode,
      provider: f.provider,
      affectedIdentity: f.affectedIdentity.slice(0, 200),
      affectedResource: f.affectedResource.slice(0, 200),
      previousPermission: f.previousPermission.slice(0, 300),
      currentPermission: f.currentPermission.slice(0, 300),
      severity: f.severity,
      explanation: f.explanation.slice(0, 1000),
      recommendedAction: f.recommendedAction.slice(0, 500),
      changeTimestamp: f.changeTimestamp.slice(0, 64),
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'organizations', input.orgId, 'alerts', aId), {
      orgId: input.orgId,
      findingId: fId,
      title: `${f.ruleCode}: ${f.affectedResource}`.slice(0, 200),
      severity: f.severity,
      provider: f.provider,
      affectedIdentity: f.affectedIdentity.slice(0, 200),
      status: 'OPEN',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'organizations', input.orgId, 'notifications', nId), {
      orgId: input.orgId,
      alertId: aId,
      channel: 'IN_APP',
      recipient: input.user.email || 'org-security-team',
      subject: `[${f.severity}] ${f.ruleCode} on ${f.affectedIdentity}`.slice(0, 240),
      status: 'SENT',
      createdAt: serverTimestamp(),
    });
    createdAlerts += 1;
  }

  batch.set(doc(db, 'organizations', input.orgId, 'jobs', jobId), {
    orgId: input.orgId,
    jobType: 'SYNC_PROVIDER',
    status: 'COMPLETED',
    idempotencyKey: `${input.integrationId}:${input.contentHash.slice(0, 24)}`,
    attempts: 1,
    maxAttempts: 3,
    completedAt: new Date().toISOString(),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `organizations/${input.orgId}/snapshots/${snapshotId}`);
  }

  await updateIntegrationStatus(input.orgId, input.integrationId, {
    lastSyncAt: new Date().toISOString(),
    lastError: '',
    status: 'CONNECTED',
    externalTenantId: input.snapshot.externalTenantId,
  });

  return { snapshotId, createdAlerts };
}

export async function recordFailedJob(input: {
  orgId: string;
  jobType: JobRun['jobType'];
  idempotencyKey: string;
  errorMessage: string;
}): Promise<void> {
  const id = makeSafeId('job');
  try {
    await setDoc(doc(db, 'organizations', input.orgId, 'jobs', id), {
      orgId: input.orgId,
      jobType: input.jobType,
      status: 'FAILED',
      idempotencyKey: input.idempotencyKey.slice(0, 160),
      attempts: 1,
      maxAttempts: 3,
      errorMessage: input.errorMessage.slice(0, 800),
      completedAt: new Date().toISOString(),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `organizations/${input.orgId}/jobs/${id}`);
  }
}

export async function updateAlertState(input: {
  orgId: string;
  alertId: string;
  user: User;
  status: AlertStatus;
  assignedTo?: string;
  suppressionReason?: string;
}): Promise<void> {
  const patch: Record<string, unknown> = {
    status: input.status,
    updatedAt: serverTimestamp(),
  };
  if (input.status === 'ACKNOWLEDGED') patch.acknowledgedBy = input.user.email || input.user.uid;
  if (input.assignedTo !== undefined) patch.assignedTo = input.assignedTo.slice(0, 254);
  if (input.suppressionReason !== undefined) {
    patch.suppressionReason = input.suppressionReason.slice(0, 500);
  }
  try {
    await updateDoc(doc(db, 'organizations', input.orgId, 'alerts', input.alertId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `organizations/${input.orgId}/alerts/${input.alertId}`);
  }
  await logAuditEvent({
    orgId: input.orgId,
    user: input.user,
    action: `ALERT_${input.status}`,
    resourceType: 'ALERT',
    resourceId: input.alertId,
    summary: `Updated alert ${input.alertId} status to ${input.status}${input.assignedTo ? ` (assigned to ${input.assignedTo})` : ''}.`,
  });
}

export async function createRiskRule(input: {
  orgId: string;
  user: User;
  rule: {
    code: string;
    name: string;
    description: string;
    changeType: ChangeType;
    severity: Severity;
    matchPrivilegedOnly: boolean;
    matchServiceAccounts: boolean;
    recommendedAction: string;
  };
}): Promise<void> {
  const code = input.rule.code.toUpperCase().replace(/[^A-Z0-9_\-]/g, '-').slice(0, 64);
  try {
    await setDoc(doc(db, 'organizations', input.orgId, 'riskRules', code), {
      orgId: input.orgId,
      code,
      name: input.rule.name.trim().slice(0, 140),
      description: input.rule.description.trim().slice(0, 500),
      changeType: input.rule.changeType,
      severity: input.rule.severity,
      enabled: true,
      matchPrivilegedOnly: input.rule.matchPrivilegedOnly,
      matchServiceAccounts: input.rule.matchServiceAccounts,
      recommendedAction: input.rule.recommendedAction.trim().slice(0, 500),
      updatedBy: input.user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `organizations/${input.orgId}/riskRules/${code}`);
  }
  await logAuditEvent({
    orgId: input.orgId,
    user: input.user,
    action: 'RISK_RULE_CREATED',
    resourceType: 'RISK_RULE',
    resourceId: code,
    summary: `Created risk rule ${code} (${input.rule.severity}).`,
  });
}

export async function toggleRiskRule(input: {
  orgId: string;
  ruleId: string;
  enabled: boolean;
  user: User;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'organizations', input.orgId, 'riskRules', input.ruleId), {
      enabled: input.enabled,
      updatedBy: input.user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `organizations/${input.orgId}/riskRules/${input.ruleId}`);
  }
}

export async function createSuppressionPolicy(input: {
  orgId: string;
  user: User;
  name: string;
  provider: 'ALL' | ProviderType;
  ruleCode?: string;
  identityPattern?: string;
  reason: string;
  expiresAt?: string;
}): Promise<void> {
  const id = makeSafeId('sup');
  try {
    await setDoc(doc(db, 'organizations', input.orgId, 'suppressionPolicies', id), {
      orgId: input.orgId,
      name: input.name.trim().slice(0, 140),
      ...(input.ruleCode ? { ruleCode: input.ruleCode.trim().slice(0, 64) } : {}),
      provider: input.provider,
      ...(input.identityPattern ? { identityPattern: input.identityPattern.trim().slice(0, 200) } : {}),
      reason: input.reason.trim().slice(0, 500),
      ...(input.expiresAt ? { expiresAt: input.expiresAt.trim().slice(0, 64) } : {}),
      active: true,
      createdBy: input.user.uid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `organizations/${input.orgId}/suppressionPolicies/${id}`);
  }
}

export async function createInvitationRecord(input: {
  orgId: string;
  user: User;
  email: string;
  role: Exclude<Role, 'OWNER'>;
}): Promise<void> {
  const id = makeSafeId('inv');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  try {
    await setDoc(doc(db, 'organizations', input.orgId, 'invitations', id), {
      orgId: input.orgId,
      email: input.email.trim().toLowerCase().slice(0, 254),
      role: input.role,
      status: 'PENDING',
      invitedBy: input.user.uid,
      expiresAt,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `organizations/${input.orgId}/invitations/${id}`);
  }
  await logAuditEvent({
    orgId: input.orgId,
    user: input.user,
    action: 'INVITATION_CREATED',
    resourceType: 'INVITATION',
    resourceId: id,
    summary: `Invited ${input.email} with role ${input.role}.`,
  });
}

export async function recordReportExport(input: {
  orgId: string;
  user: User;
  format: 'PDF' | 'CSV';
  periodStart: string;
  periodEnd: string;
  recordCount: number;
}): Promise<void> {
  const id = makeSafeId('rpt');
  try {
    await setDoc(doc(db, 'organizations', input.orgId, 'reports', id), {
      orgId: input.orgId,
      format: input.format,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      generatedBy: input.user.uid,
      recordCount: input.recordCount,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `organizations/${input.orgId}/reports/${id}`);
  }
}

export async function recordEmailNotification(input: {
  orgId: string;
  alertId: string;
  recipient: string;
  subject: string;
  status: 'SENT' | 'UNCONFIGURED' | 'FAILED';
  errorMessage?: string;
}): Promise<void> {
  const id = makeSafeId('ntf');
  try {
    await setDoc(doc(db, 'organizations', input.orgId, 'notifications', id), {
      orgId: input.orgId,
      alertId: input.alertId,
      channel: 'EMAIL',
      recipient: input.recipient.slice(0, 254),
      subject: input.subject.slice(0, 240),
      status: input.status,
      ...(input.errorMessage ? { errorMessage: input.errorMessage.slice(0, 500) } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `organizations/${input.orgId}/notifications/${id}`);
  }
}
