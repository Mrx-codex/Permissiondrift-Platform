import type {
  NormalizedProviderSnapshot,
  PrincipalType,
  PrivilegeLevel,
  ProviderType,
} from '../../src/types/domain.ts';
import { getRedirectUri } from '../lib/oauthHelpers.ts';

export interface ProviderConfigStatus {
  provider: ProviderType;
  label: string;
  configured: boolean;
  requiredEnvVars: string[];
  scopes: string[];
}

export const PROVIDER_SCOPES: Record<ProviderType, string[]> = {
  ENTRA_ID: ['offline_access', 'User.Read.All', 'Group.Read.All', 'Directory.Read.All', 'Application.Read.All'],
  GOOGLE_WORKSPACE: [
    'openid',
    'email',
    'https://www.googleapis.com/auth/admin.directory.user.readonly',
    'https://www.googleapis.com/auth/admin.directory.group.readonly',
    'https://www.googleapis.com/auth/admin.directory.rolemanagement.readonly',
  ],
  OKTA: ['openid', 'okta.users.read', 'okta.groups.read', 'okta.apps.read', 'okta.roles.read'],
};

function isValidOktaDomain(domain: string): boolean {
  if (!domain) return false;
  try {
    const normalized = domain.startsWith('https://') ? domain : `https://${domain}`;
    const url = new URL(normalized);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    // Strict allowlist against SSRF: only official Okta tenant domains
    return (
      host.endsWith('.okta.com') ||
      host.endsWith('.oktapreview.com') ||
      host.endsWith('.okta-emea.com')
    );
  } catch {
    return false;
  }
}

export function getOktaBaseUrl(overrideDomain?: string): string {
  const raw = (overrideDomain || process.env['OKTA_DOMAIN'] || '').trim();
  if (!isValidOktaDomain(raw)) {
    throw new Error('A valid Okta tenant domain (*.okta.com, *.oktapreview.com, or *.okta-emea.com) is required.');
  }
  const normalized = raw.startsWith('https://') ? raw : `https://${raw}`;
  return normalized.replace(/\/+$/, '');
}

export function getProviderConfigStatus(): ProviderConfigStatus[] {
  return [
    {
      provider: 'ENTRA_ID',
      label: 'Microsoft Entra ID',
      configured: Boolean(
        process.env['MICROSOFT_ENTRA_CLIENT_ID'] && process.env['MICROSOFT_ENTRA_CLIENT_SECRET'],
      ),
      requiredEnvVars: [
        'MICROSOFT_ENTRA_CLIENT_ID',
        'MICROSOFT_ENTRA_CLIENT_SECRET',
        'MICROSOFT_ENTRA_TENANT_ID',
      ],
      scopes: PROVIDER_SCOPES.ENTRA_ID,
    },
    {
      provider: 'GOOGLE_WORKSPACE',
      label: 'Google Workspace',
      configured: Boolean(
        process.env['GOOGLE_WORKSPACE_CLIENT_ID'] && process.env['GOOGLE_WORKSPACE_CLIENT_SECRET'],
      ),
      requiredEnvVars: ['GOOGLE_WORKSPACE_CLIENT_ID', 'GOOGLE_WORKSPACE_CLIENT_SECRET'],
      scopes: PROVIDER_SCOPES.GOOGLE_WORKSPACE,
    },
    {
      provider: 'OKTA',
      label: 'Okta',
      configured: Boolean(
        process.env['OKTA_DOMAIN'] &&
          process.env['OKTA_CLIENT_ID'] &&
          process.env['OKTA_CLIENT_SECRET'],
      ),
      requiredEnvVars: ['OKTA_DOMAIN', 'OKTA_CLIENT_ID', 'OKTA_CLIENT_SECRET'],
      scopes: PROVIDER_SCOPES.OKTA,
    },
  ];
}

export function buildAuthorizationUrl(input: {
  provider: ProviderType;
  state: string;
  codeChallenge: string;
  tenantDomain?: string;
}): { url: string; scopes: string[] } {
  const redirectUri = getRedirectUri('/auth/callback');
  const scopes = PROVIDER_SCOPES[input.provider];

  if (input.provider === 'ENTRA_ID') {
    const clientId = process.env['MICROSOFT_ENTRA_CLIENT_ID'];
    if (!clientId) {
      throw new Error('MICROSOFT_ENTRA_CLIENT_ID is not configured on the server.');
    }
    const tenantId = input.tenantDomain?.trim() || process.env['MICROSOFT_ENTRA_TENANT_ID'] || 'common';
    if (!/^[a-zA-Z0-9.\-]+$/.test(tenantId)) {
      throw new Error('Invalid Microsoft Entra tenant identifier.');
    }
    const params = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      redirect_uri: redirectUri,
      response_mode: 'query',
      scope: scopes.join(' '),
      state: input.state,
      code_challenge: input.codeChallenge,
      code_challenge_method: 'S256',
    });
    return {
      url: `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/authorize?${params.toString()}`,
      scopes,
    };
  }

  if (input.provider === 'GOOGLE_WORKSPACE') {
    const clientId = process.env['GOOGLE_WORKSPACE_CLIENT_ID'];
    if (!clientId) {
      throw new Error('GOOGLE_WORKSPACE_CLIENT_ID is not configured on the server.');
    }
    const params = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      redirect_uri: redirectUri,
      scope: scopes.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      state: input.state,
      code_challenge: input.codeChallenge,
      code_challenge_method: 'S256',
    });
    return {
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      scopes,
    };
  }

  // Okta
  const clientId = process.env['OKTA_CLIENT_ID'];
  if (!clientId) {
    throw new Error('OKTA_CLIENT_ID is not configured on the server.');
  }
  const baseUrl = getOktaBaseUrl(input.tenantDomain);
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: scopes.join(' '),
    state: input.state,
    code_challenge: input.codeChallenge,
    code_challenge_method: 'S256',
  });
  return {
    url: `${baseUrl}/oauth2/v1/authorize?${params.toString()}`,
    scopes,
  };
}

interface TokenExchangeResult {
  accessToken: string;
  refreshToken?: string;
  expiresIn?: number;
  scopes: string[];
}

export async function exchangeAuthorizationCode(input: {
  provider: ProviderType;
  code: string;
  codeVerifier: string;
  tenantDomain?: string;
}): Promise<TokenExchangeResult> {
  const redirectUri = getRedirectUri('/auth/callback');
  let tokenUrl: string;
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: input.code,
    redirect_uri: redirectUri,
    code_verifier: input.codeVerifier,
  });

  if (input.provider === 'ENTRA_ID') {
    const clientId = process.env['MICROSOFT_ENTRA_CLIENT_ID'];
    const clientSecret = process.env['MICROSOFT_ENTRA_CLIENT_SECRET'];
    if (!clientId || !clientSecret) {
      throw new Error('Microsoft Entra ID credentials are not configured.');
    }
    const tenantId = input.tenantDomain?.trim() || process.env['MICROSOFT_ENTRA_TENANT_ID'] || 'common';
    tokenUrl = `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`;
    body.set('client_id', clientId);
    body.set('client_secret', clientSecret);
  } else if (input.provider === 'GOOGLE_WORKSPACE') {
    const clientId = process.env['GOOGLE_WORKSPACE_CLIENT_ID'];
    const clientSecret = process.env['GOOGLE_WORKSPACE_CLIENT_SECRET'];
    if (!clientId || !clientSecret) {
      throw new Error('Google Workspace credentials are not configured.');
    }
    tokenUrl = 'https://oauth2.googleapis.com/token';
    body.set('client_id', clientId);
    body.set('client_secret', clientSecret);
  } else {
    const clientId = process.env['OKTA_CLIENT_ID'];
    const clientSecret = process.env['OKTA_CLIENT_SECRET'];
    if (!clientId || !clientSecret) {
      throw new Error('Okta credentials are not configured.');
    }
    const baseUrl = getOktaBaseUrl(input.tenantDomain);
    tokenUrl = `${baseUrl}/oauth2/v1/token`;
    body.set('client_id', clientId);
    body.set('client_secret', clientSecret);
  }

  const resp = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body,
    signal: AbortSignal.timeout(15000),
  });

  const data = (await resp.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error_description?: string;
    error?: string;
  };

  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `Provider token exchange failed (HTTP ${resp.status}).`);
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in,
    scopes: data.scope ? data.scope.split(/\s+/).filter(Boolean) : PROVIDER_SCOPES[input.provider],
  };
}

export async function refreshProviderToken(input: {
  provider: ProviderType;
  refreshToken: string;
  tenantDomain?: string;
}): Promise<TokenExchangeResult> {
  let tokenUrl: string;
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: input.refreshToken,
  });

  if (input.provider === 'ENTRA_ID') {
    const clientId = process.env['MICROSOFT_ENTRA_CLIENT_ID'] || '';
    const clientSecret = process.env['MICROSOFT_ENTRA_CLIENT_SECRET'] || '';
    const tenantId = input.tenantDomain?.trim() || process.env['MICROSOFT_ENTRA_TENANT_ID'] || 'common';
    tokenUrl = `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`;
    body.set('client_id', clientId);
    body.set('client_secret', clientSecret);
  } else if (input.provider === 'GOOGLE_WORKSPACE') {
    tokenUrl = 'https://oauth2.googleapis.com/token';
    body.set('client_id', process.env['GOOGLE_WORKSPACE_CLIENT_ID'] || '');
    body.set('client_secret', process.env['GOOGLE_WORKSPACE_CLIENT_SECRET'] || '');
  } else {
    const baseUrl = getOktaBaseUrl(input.tenantDomain);
    tokenUrl = `${baseUrl}/oauth2/v1/token`;
    body.set('client_id', process.env['OKTA_CLIENT_ID'] || '');
    body.set('client_secret', process.env['OKTA_CLIENT_SECRET'] || '');
  }

  const resp = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body,
    signal: AbortSignal.timeout(15000),
  });

  const data = (await resp.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  };

  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `Token refresh failed (HTTP ${resp.status}).`);
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || input.refreshToken,
    expiresIn: data.expires_in,
    scopes: PROVIDER_SCOPES[input.provider],
  };
}

export async function revokeProviderToken(input: {
  provider: ProviderType;
  token: string;
  tenantDomain?: string;
}): Promise<void> {
  if (input.provider === 'GOOGLE_WORKSPACE') {
    await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: input.token }),
      signal: AbortSignal.timeout(10000),
    });
    return;
  }
  if (input.provider === 'OKTA') {
    const baseUrl = getOktaBaseUrl(input.tenantDomain);
    await fetch(`${baseUrl}/oauth2/v1/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        token: input.token,
        client_id: process.env['OKTA_CLIENT_ID'] || '',
        client_secret: process.env['OKTA_CLIENT_SECRET'] || '',
      }),
      signal: AbortSignal.timeout(10000),
    });
  }
}

async function fetchJsonStrict<T>(url: string, headers: Record<string, string>): Promise<T> {
  const resp = await fetch(url, {
    headers: { Accept: 'application/json', ...headers },
    signal: AbortSignal.timeout(20000),
  });
  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    throw new Error(`Provider API returned HTTP ${resp.status}: ${text.slice(0, 240)}`);
  }
  return (await resp.json()) as T;
}

export async function syncMicrosoftEntra(accessToken: string): Promise<NormalizedProviderSnapshot> {
  const headers = { Authorization: `Bearer ${accessToken}` };

  const [orgRes, usersRes, groupsRes, rolesRes, appsRes] = await Promise.all([
    fetchJsonStrict<{ value?: Array<{ id?: string }> }>(
      'https://graph.microsoft.com/v1.0/organization?$select=id',
      headers,
    ),
    fetchJsonStrict<{
      value?: Array<{
        id: string;
        employeeId?: string;
        displayName?: string;
        mail?: string;
        userPrincipalName?: string;
        userType?: string;
        accountEnabled?: boolean;
      }>;
    }>(
      'https://graph.microsoft.com/v1.0/users?$top=100&$select=id,employeeId,displayName,mail,userPrincipalName,userType,accountEnabled',
      headers,
    ),
    fetchJsonStrict<{
      value?: Array<{ id: string; displayName?: string; description?: string; securityEnabled?: boolean }>;
    }>('https://graph.microsoft.com/v1.0/groups?$top=100&$select=id,displayName,description,securityEnabled', headers),
    fetchJsonStrict<{
      value?: Array<{ displayName?: string; members?: Array<{ id: string }> }>;
    }>('https://graph.microsoft.com/v1.0/directoryRoles?$expand=members($select=id)', headers),
    fetchJsonStrict<{
      value?: Array<{ id: string; displayName?: string; appRoleAssignmentRequired?: boolean }>;
    }>('https://graph.microsoft.com/v1.0/servicePrincipals?$top=50&$select=id,displayName,appRoleAssignmentRequired', headers),
  ]);

  const userRolesMap = new Map<string, string[]>();
  for (const role of rolesRes.value || []) {
    const roleName = role.displayName || 'Directory Role';
    for (const m of role.members || []) {
      const list = userRolesMap.get(m.id) || [];
      list.push(roleName);
      userRolesMap.set(m.id, list);
    }
  }

  const identities = (usersRes.value || []).map((u) => {
    const roles = userRolesMap.get(u.id) || [];
    const isGlobal = roles.some((r) => r.toLowerCase().includes('global administrator'));
    const isAdmin = isGlobal || roles.some((r) => r.toLowerCase().includes('admin'));
    const principalType: PrincipalType =
      u.userType === 'Guest' ? 'GUEST' : 'USER';
    const privilegeLevel: PrivilegeLevel = isGlobal
      ? 'GLOBAL_ADMIN'
      : isAdmin
        ? 'ADMIN'
        : roles.length > 0
          ? 'PRIVILEGED'
          : 'STANDARD';
    return {
      externalId: u.id,
      employeeId: u.employeeId || undefined,
      displayName: u.displayName || u.userPrincipalName || u.id,
      email: u.mail || u.userPrincipalName || '',
      principalType,
      privilegeLevel,
      isAdmin,
      status: u.accountEnabled === false ? 'DISABLED' : 'ACTIVE',
      groups: [],
      applications: [],
      roles: roles.slice(0, 50),
    };
  });

  const groups = (groupsRes.value || []).map((g) => ({
    externalId: g.id,
    displayName: g.displayName || g.id,
    description: g.description || undefined,
    memberCount: 0,
    isPrivileged: Boolean(
      g.securityEnabled && /admin|priv|root|secops|owner/i.test(g.displayName || ''),
    ),
  }));

  const applications = (appsRes.value || []).map((a) => ({
    externalId: a.id,
    displayName: a.displayName || a.id,
    accessPolicy: a.appRoleAssignmentRequired ? 'Assignment Required' : 'Open to Tenant',
    securityRestrictions: a.appRoleAssignmentRequired
      ? 'Explicit user/group assignment enforced'
      : 'No explicit assignment restriction',
  }));

  return {
    provider: 'ENTRA_ID',
    externalTenantId: orgRes.value?.[0]?.id || 'entra-tenant',
    identities,
    groups,
    applications,
  };
}

export async function syncGoogleWorkspace(
  accessToken: string,
  domain: string,
): Promise<NormalizedProviderSnapshot> {
  const headers = { Authorization: `Bearer ${accessToken}` };
  const customer = domain ? `domain=${encodeURIComponent(domain)}` : 'customer=my_customer';

  const [usersRes, groupsRes] = await Promise.all([
    fetchJsonStrict<{
      users?: Array<{
        id: string;
        primaryEmail?: string;
        name?: { fullName?: string };
        isAdmin?: boolean;
        isDelegatedAdmin?: boolean;
        suspended?: boolean;
        externalIds?: Array<{ value?: string }>;
      }>;
    }>(`https://admin.googleapis.com/admin/directory/v1/users?${customer}&maxResults=100`, headers),
    fetchJsonStrict<{
      groups?: Array<{ id: string; name?: string; description?: string; directMembersCount?: string }>;
    }>(`https://admin.googleapis.com/admin/directory/v1/groups?${customer}&maxResults=100`, headers),
  ]);

  const identities = (usersRes.users || []).map((u) => {
    const roles: string[] = [];
    if (u.isAdmin) roles.push('Super Admin');
    if (u.isDelegatedAdmin) roles.push('Delegated Admin');
    const isAdmin = Boolean(u.isAdmin || u.isDelegatedAdmin);
    const privilegeLevel: PrivilegeLevel = u.isAdmin
      ? 'GLOBAL_ADMIN'
      : u.isDelegatedAdmin
        ? 'ADMIN'
        : 'STANDARD';
    return {
      externalId: u.id,
      employeeId: u.externalIds?.[0]?.value,
      displayName: u.name?.fullName || u.primaryEmail || u.id,
      email: u.primaryEmail || '',
      principalType: 'USER' as PrincipalType,
      privilegeLevel,
      isAdmin,
      status: u.suspended ? 'SUSPENDED' : 'ACTIVE',
      groups: [],
      applications: [],
      roles,
    };
  });

  const groups = (groupsRes.groups || []).map((g) => ({
    externalId: g.id,
    displayName: g.name || g.id,
    description: g.description || undefined,
    memberCount: Number(g.directMembersCount || 0),
    isPrivileged: /admin|owner|security|infra|root/i.test(g.name || ''),
  }));

  return {
    provider: 'GOOGLE_WORKSPACE',
    externalTenantId: domain || 'my_customer',
    identities,
    groups,
    applications: [],
  };
}

export async function syncOktaTenant(
  accessToken: string,
  domain: string,
): Promise<NormalizedProviderSnapshot> {
  const baseUrl = getOktaBaseUrl(domain);
  const headers = { Authorization: `Bearer ${accessToken}` };

  const [usersRes, groupsRes, appsRes] = await Promise.all([
    fetchJsonStrict<
      Array<{
        id: string;
        status?: string;
        profile?: {
          firstName?: string;
          lastName?: string;
          email?: string;
          employeeNumber?: string;
          userType?: string;
        };
      }>
    >(`${baseUrl}/api/v1/users?limit=100`, headers),
    fetchJsonStrict<
      Array<{ id: string; profile?: { name?: string; description?: string } }>
    >(`${baseUrl}/api/v1/groups?limit=100`, headers),
    fetchJsonStrict<
      Array<{ id: string; label?: string; status?: string; signOnMode?: string }>
    >(`${baseUrl}/api/v1/apps?limit=50`, headers),
  ]);

  const identities = (usersRes || []).map((u) => {
    const fullName = [u.profile?.firstName, u.profile?.lastName].filter(Boolean).join(' ').trim();
    return {
      externalId: u.id,
      employeeId: u.profile?.employeeNumber,
      displayName: fullName || u.profile?.email || u.id,
      email: u.profile?.email || '',
      principalType: (u.profile?.userType?.toLowerCase().includes('service')
        ? 'SERVICE_ACCOUNT'
        : 'USER') as PrincipalType,
      privilegeLevel: 'STANDARD' as PrivilegeLevel,
      isAdmin: false,
      status: u.status || 'ACTIVE',
      groups: [],
      applications: [],
      roles: [],
    };
  });

  const groups = (groupsRes || []).map((g) => ({
    externalId: g.id,
    displayName: g.profile?.name || g.id,
    description: g.profile?.description || undefined,
    memberCount: 0,
    isPrivileged: /admin|super|owner|security|priv/i.test(g.profile?.name || ''),
  }));

  const applications = (appsRes || []).map((a) => ({
    externalId: a.id,
    displayName: a.label || a.id,
    accessPolicy: a.signOnMode || 'Configured',
    securityRestrictions: `Status: ${a.status || 'ACTIVE'}`,
  }));

  return {
    provider: 'OKTA',
    externalTenantId: new URL(baseUrl).hostname,
    identities,
    groups,
    applications,
  };
}

export async function syncProviderInventory(input: {
  provider: ProviderType;
  accessToken: string;
  tenantDomain: string;
}): Promise<NormalizedProviderSnapshot> {
  if (input.provider === 'ENTRA_ID') {
    return syncMicrosoftEntra(input.accessToken);
  }
  if (input.provider === 'GOOGLE_WORKSPACE') {
    return syncGoogleWorkspace(input.accessToken, input.tenantDomain);
  }
  return syncOktaTenant(input.accessToken, input.tenantDomain);
}
