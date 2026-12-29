export type Role = 'OWNER' | 'ADMIN' | 'ANALYST' | 'AUDITOR' | 'READ_ONLY';

export type ProviderType = 'ENTRA_ID' | 'GOOGLE_WORKSPACE' | 'OKTA';

export type IntegrationStatus =
  | 'DISCONNECTED'
  | 'CONNECTED'
  | 'ERROR'
  | 'REVOKED'
  | 'REFRESH_REQUIRED';

export type PrincipalType = 'USER' | 'SERVICE_ACCOUNT' | 'GUEST' | 'APPLICATION';

export type PrivilegeLevel =
  | 'STANDARD'
  | 'ELEVATED'
  | 'PRIVILEGED'
  | 'ADMIN'
  | 'GLOBAL_ADMIN';

export type ChangeType =
  | 'NEW_ACCESS'
  | 'REMOVED_ACCESS'
  | 'ELEVATED_PRIVILEGES'
  | 'ADMIN_ASSIGNMENT'
  | 'GROUP_MEMBERSHIP_CHANGE'
  | 'UNEXPECTED_PERSISTENCE'
  | 'TEMPORARY_EXPIRATION';

export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type AlertStatus =
  | 'OPEN'
  | 'ACKNOWLEDGED'
  | 'ASSIGNED'
  | 'ESCALATED'
  | 'SUPPRESSED'
  | 'RESOLVED';

export type PlanTier = 'FREE' | 'STARTER' | 'PROFESSIONAL' | 'ENTERPRISE';

export type SubscriptionStatus = 'ACTIVE' | 'TRIALING' | 'PAST_DUE' | 'CANCELED';

export type JobType =
  | 'SYNC_PROVIDER'
  | 'CREATE_SNAPSHOT'
  | 'DETECT_CHANGES'
  | 'DELIVER_ALERT'
  | 'GENERATE_REPORT'
  | 'REFRESH_TOKEN';

export type JobStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';

export interface PlanLimits {
  tier: PlanTier;
  name: string;
  targetAudience: string;
  monthlyPriceUsd: number;
  maxIdentities: number;
  maxProviders: number;
  syncIntervalMinutes: number;
  retentionDays: number;
  maxReportsPerMonth: number;
}

export const PLAN_CATALOG: Record<PlanTier, PlanLimits> = {
  FREE: {
    tier: 'FREE',
    name: 'Free',
    targetAudience: 'For small security teams evaluating drift monitoring',
    monthlyPriceUsd: 0,
    maxIdentities: 250,
    maxProviders: 2,
    syncIntervalMinutes: 60,
    retentionDays: 30,
    maxReportsPerMonth: 10,
  },
  STARTER: {
    tier: 'STARTER',
    name: 'Starter',
    targetAudience: 'For growing startups securing core identity providers',
    monthlyPriceUsd: 299,
    maxIdentities: 1500,
    maxProviders: 5,
    syncIntervalMinutes: 30,
    retentionDays: 90,
    maxReportsPerMonth: 50,
  },
  PROFESSIONAL: {
    tier: 'PROFESSIONAL',
    name: 'Professional',
    targetAudience: 'For mid-market security operations and audit readiness',
    monthlyPriceUsd: 899,
    maxIdentities: 10000,
    maxProviders: 15,
    syncIntervalMinutes: 15,
    retentionDays: 365,
    maxReportsPerMonth: 250,
  },
  ENTERPRISE: {
    tier: 'ENTERPRISE',
    name: 'Enterprise',
    targetAudience: 'For regulated organizations requiring continuous assurance',
    monthlyPriceUsd: 2499,
    maxIdentities: 100000,
    maxProviders: 50,
    syncIntervalMinutes: 5,
    retentionDays: 1825,
    maxReportsPerMonth: 2000,
  },
};

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  mfaEnabled: boolean;
  activeOrgId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserOrgRef {
  orgId: string;
  orgName: string;
  orgSlug: string;
  role: Role;
  createdAt?: unknown;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  ownerId: string;
  planTier: PlanTier;
  subscriptionStatus: SubscriptionStatus;
  maxIdentities: number;
  maxProviders: number;
  syncIntervalMinutes: number;
  retentionDays: number;
  maxReportsPerMonth: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrganizationMembership {
  id: string;
  orgId: string;
  userId: string;
  email: string;
  displayName: string;
  role: Role;
  status: 'ACTIVE' | 'SUSPENDED';
  invitedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Invitation {
  id: string;
  orgId: string;
  email: string;
  role: Exclude<Role, 'OWNER'>;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED';
  invitedBy: string;
  expiresAt: string;
  createdAt?: unknown;
}

export interface ProviderIntegration {
  id: string;
  orgId: string;
  provider: ProviderType;
  displayName: string;
  tenantDomain: string;
  externalTenantId?: string;
  status: IntegrationStatus;
  credentialKeyId?: string;
  tokenExpiresAt?: string;
  lastSyncAt?: string;
  lastError?: string;
  scopes: string[];
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface IdentityRecord {
  id: string;
  orgId: string;
  integrationId: string;
  provider: ProviderType;
  externalId: string;
  employeeId?: string;
  displayName: string;
  email: string;
  principalType: PrincipalType;
  privilegeLevel: PrivilegeLevel;
  isAdmin: boolean;
  status: string;
  groups: string[];
  applications: string[];
  roles: string[];
  temporaryAccessExpiresAt?: string;
  syncedAt?: unknown;
}

export interface GroupRecord {
  id: string;
  orgId: string;
  integrationId: string;
  provider: ProviderType;
  externalId: string;
  displayName: string;
  description?: string;
  memberCount: number;
  isPrivileged: boolean;
  syncedAt?: unknown;
}

export interface ApplicationRecord {
  id: string;
  orgId: string;
  integrationId: string;
  provider: ProviderType;
  externalId: string;
  displayName: string;
  accessPolicy: string;
  securityRestrictions?: string;
  syncedAt?: unknown;
}

export interface PermissionSnapshot {
  id: string;
  orgId: string;
  integrationId: string;
  provider: ProviderType;
  identityCount: number;
  adminCount: number;
  groupCount: number;
  applicationCount: number;
  contentHash: string;
  capturedBy: string;
  createdAt?: unknown;
}

export interface PermissionChange {
  id: string;
  orgId: string;
  integrationId: string;
  provider: ProviderType;
  snapshotId: string;
  previousSnapshotId?: string;
  changeType: ChangeType;
  identityExternalId: string;
  identityDisplayName: string;
  resourceType: string;
  resourceName: string;
  previousPermission: string;
  currentPermission: string;
  detectedAt?: unknown;
}

export interface RiskRule {
  id: string;
  orgId: string;
  code: string;
  name: string;
  description: string;
  changeType: ChangeType;
  severity: Severity;
  enabled: boolean;
  matchPrivilegedOnly: boolean;
  matchServiceAccounts: boolean;
  recommendedAction: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SecurityFinding {
  id: string;
  orgId: string;
  changeId: string;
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
  createdAt?: unknown;
}

export interface AlertRecord {
  id: string;
  orgId: string;
  findingId: string;
  title: string;
  severity: Severity;
  provider: ProviderType;
  affectedIdentity: string;
  status: AlertStatus;
  assignedTo?: string;
  acknowledgedBy?: string;
  suppressionReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SuppressionPolicy {
  id: string;
  orgId: string;
  name: string;
  ruleCode?: string;
  provider: 'ALL' | ProviderType;
  identityPattern?: string;
  reason: string;
  expiresAt?: string;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
}

export interface NotificationRecord {
  id: string;
  orgId: string;
  alertId: string;
  channel: 'IN_APP' | 'EMAIL';
  recipient: string;
  subject: string;
  status: 'PENDING' | 'SENT' | 'FAILED' | 'UNCONFIGURED' | 'READ';
  errorMessage?: string;
  createdAt?: unknown;
}

export interface AuditEvent {
  id: string;
  orgId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  createdAt?: unknown;
}

export interface JobRun {
  id: string;
  orgId: string;
  jobType: JobType;
  status: JobStatus;
  idempotencyKey: string;
  attempts: number;
  maxAttempts: number;
  errorMessage?: string;
  completedAt?: string;
  createdAt?: unknown;
}

export interface ReportExport {
  id: string;
  orgId: string;
  format: 'PDF' | 'CSV';
  periodStart: string;
  periodEnd: string;
  generatedBy: string;
  recordCount: number;
  createdAt?: unknown;
}

export interface NormalizedProviderSnapshot {
  provider: ProviderType;
  externalTenantId: string;
  identities: Array<{
    externalId: string;
    employeeId?: string;
    displayName: string;
    email: string;
    principalType: PrincipalType;
    privilegeLevel: PrivilegeLevel;
    isAdmin: boolean;
    status: string;
    groups: string[];
    applications: string[];
    roles: string[];
    temporaryAccessExpiresAt?: string;
  }>;
  groups: Array<{
    externalId: string;
    displayName: string;
    description?: string;
    memberCount: number;
    isPrivileged: boolean;
  }>;
  applications: Array<{
    externalId: string;
    displayName: string;
    accessPolicy: string;
    securityRestrictions?: string;
  }>;
}
