import type {
  ChangeType,
  NormalizedProviderSnapshot,
  PrivilegeLevel,
  ProviderType,
} from '../../src/types/domain.ts';

const PRIVILEGE_RANK: Record<PrivilegeLevel, number> = {
  STANDARD: 0,
  ELEVATED: 1,
  PRIVILEGED: 2,
  ADMIN: 3,
  GLOBAL_ADMIN: 4,
};

export interface DetectedChange {
  provider: ProviderType;
  changeType: ChangeType;
  identityExternalId: string;
  identityDisplayName: string;
  resourceType: 'IDENTITY' | 'ROLE' | 'GROUP' | 'APPLICATION';
  resourceName: string;
  previousPermission: string;
  currentPermission: string;
  isPrivileged: boolean;
  isServiceAccount: boolean;
}

export function detectPermissionDrift(input: {
  previous: NormalizedProviderSnapshot | null;
  current: NormalizedProviderSnapshot;
}): DetectedChange[] {
  const changes: DetectedChange[] = [];
  const prevIdentities = new Map(
    (input.previous?.identities || []).map((i) => [i.externalId, i]),
  );
  const currIdentities = new Map(input.current.identities.map((i) => [i.externalId, i]));
  const nowMs = Date.now();

  for (const curr of input.current.identities) {
    const prev = prevIdentities.get(curr.externalId);
    const isServiceAccount = curr.principalType === 'SERVICE_ACCOUNT';

    // Check expired temporary access persistence
    if (curr.temporaryAccessExpiresAt) {
      const expiresMs = Date.parse(curr.temporaryAccessExpiresAt);
      if (!Number.isNaN(expiresMs) && expiresMs < nowMs) {
        changes.push({
          provider: input.current.provider,
          changeType: 'TEMPORARY_EXPIRATION',
          identityExternalId: curr.externalId,
          identityDisplayName: curr.displayName,
          resourceType: 'IDENTITY',
          resourceName: curr.email || curr.displayName,
          previousPermission: `Temporary access (expires ${curr.temporaryAccessExpiresAt})`,
          currentPermission: `Still active past expiration (${curr.privilegeLevel})`,
          isPrivileged: PRIVILEGE_RANK[curr.privilegeLevel] >= 2,
          isServiceAccount,
        });
      }
    }

    if (!prev) {
      changes.push({
        provider: input.current.provider,
        changeType: curr.isAdmin ? 'ADMIN_ASSIGNMENT' : 'NEW_ACCESS',
        identityExternalId: curr.externalId,
        identityDisplayName: curr.displayName,
        resourceType: curr.isAdmin ? 'ROLE' : 'IDENTITY',
        resourceName: curr.roles[0] || curr.email || curr.displayName,
        previousPermission: 'None',
        currentPermission:
          curr.roles.length > 0 ? curr.roles.join(', ') : `${curr.privilegeLevel} (${curr.status})`,
        isPrivileged: PRIVILEGE_RANK[curr.privilegeLevel] >= 2,
        isServiceAccount,
      });
      continue;
    }

    // Privilege elevation check
    if (PRIVILEGE_RANK[curr.privilegeLevel] > PRIVILEGE_RANK[prev.privilegeLevel]) {
      changes.push({
        provider: input.current.provider,
        changeType: curr.isAdmin && !prev.isAdmin ? 'ADMIN_ASSIGNMENT' : 'ELEVATED_PRIVILEGES',
        identityExternalId: curr.externalId,
        identityDisplayName: curr.displayName,
        resourceType: 'ROLE',
        resourceName: curr.roles.join(', ') || 'Privilege Tier',
        previousPermission: prev.privilegeLevel,
        currentPermission: curr.privilegeLevel,
        isPrivileged: true,
        isServiceAccount,
      });
    }

    // New admin role assignment check
    const prevRoleSet = new Set(prev.roles);
    for (const role of curr.roles) {
      if (!prevRoleSet.has(role)) {
        const isAdminRole = /admin|owner|super|root/i.test(role);
        changes.push({
          provider: input.current.provider,
          changeType: isAdminRole ? 'ADMIN_ASSIGNMENT' : 'NEW_ACCESS',
          identityExternalId: curr.externalId,
          identityDisplayName: curr.displayName,
          resourceType: 'ROLE',
          resourceName: role,
          previousPermission: 'Not assigned',
          currentPermission: role,
          isPrivileged: isAdminRole,
          isServiceAccount,
        });
      }
    }

    // Removed role check
    const currRoleSet = new Set(curr.roles);
    for (const role of prev.roles) {
      if (!currRoleSet.has(role)) {
        changes.push({
          provider: input.current.provider,
          changeType: 'REMOVED_ACCESS',
          identityExternalId: curr.externalId,
          identityDisplayName: curr.displayName,
          resourceType: 'ROLE',
          resourceName: role,
          previousPermission: role,
          currentPermission: 'Revoked',
          isPrivileged: /admin|owner|super|root/i.test(role),
          isServiceAccount,
        });
      }
    }

    // Group membership changes
    const prevGroups = new Set(prev.groups);
    const currGroups = new Set(curr.groups);
    for (const group of curr.groups) {
      if (!prevGroups.has(group)) {
        changes.push({
          provider: input.current.provider,
          changeType: 'GROUP_MEMBERSHIP_CHANGE',
          identityExternalId: curr.externalId,
          identityDisplayName: curr.displayName,
          resourceType: 'GROUP',
          resourceName: group,
          previousPermission: 'Not a member',
          currentPermission: 'Member',
          isPrivileged: /admin|priv|sec|owner|root/i.test(group),
          isServiceAccount,
        });
      }
    }
    for (const group of prev.groups) {
      if (!currGroups.has(group)) {
        changes.push({
          provider: input.current.provider,
          changeType: 'GROUP_MEMBERSHIP_CHANGE',
          identityExternalId: curr.externalId,
          identityDisplayName: curr.displayName,
          resourceType: 'GROUP',
          resourceName: group,
          previousPermission: 'Member',
          currentPermission: 'Removed from group',
          isPrivileged: /admin|priv|sec|owner|root/i.test(group),
          isServiceAccount,
        });
      }
    }
  }

  // Removed identities
  for (const prev of input.previous?.identities || []) {
    if (!currIdentities.has(prev.externalId)) {
      changes.push({
        provider: input.current.provider,
        changeType: 'REMOVED_ACCESS',
        identityExternalId: prev.externalId,
        identityDisplayName: prev.displayName,
        resourceType: 'IDENTITY',
        resourceName: prev.email || prev.displayName,
        previousPermission: `${prev.privilegeLevel} (${prev.status})`,
        currentPermission: 'Identity removed',
        isPrivileged: PRIVILEGE_RANK[prev.privilegeLevel] >= 2,
        isServiceAccount: prev.principalType === 'SERVICE_ACCOUNT',
      });
    }
  }

  // Application policy regressions (removed security restrictions)
  const prevApps = new Map((input.previous?.applications || []).map((a) => [a.externalId, a]));
  for (const app of input.current.applications) {
    const prev = prevApps.get(app.externalId);
    if (prev && prev.accessPolicy !== app.accessPolicy) {
      const relaxed =
        prev.accessPolicy.toLowerCase().includes('required') &&
        app.accessPolicy.toLowerCase().includes('open');
      changes.push({
        provider: input.current.provider,
        changeType: relaxed ? 'ELEVATED_PRIVILEGES' : 'NEW_ACCESS',
        identityExternalId: app.externalId,
        identityDisplayName: app.displayName,
        resourceType: 'APPLICATION',
        resourceName: app.displayName,
        previousPermission: prev.accessPolicy,
        currentPermission: app.accessPolicy,
        isPrivileged: relaxed,
        isServiceAccount: false,
      });
    }
  }

  return changes;
}
