import crypto from 'node:crypto';
import type { ProviderType } from '../../src/types/domain.ts';
import { decryptSecret, encryptSecret, type EncryptedEnvelope } from './crypto.ts';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const MAX_CREDENTIAL_ENTRIES = 2000;

export interface PendingOAuthState {
  nonceHash: string;
  codeVerifier: string;
  provider: ProviderType;
  orgId: string;
  integrationId: string;
  actorUid: string;
  tenantDomain: string;
  expiresAt: number;
}

export interface StoredCredentialEntry {
  orgId: string;
  integrationId: string;
  provider: ProviderType;
  tenantDomain: string;
  accessTokenEnvelope: EncryptedEnvelope;
  refreshTokenEnvelope?: EncryptedEnvelope;
  expiresAtIso?: string;
  scopes: string[];
  updatedAtIso: string;
}

const globalStore = globalThis as typeof globalThis & {
  __pdOAuthPendingStates?: Map<string, PendingOAuthState>;
  __pdEncryptedVault?: Map<string, StoredCredentialEntry>;
};

const pendingStates = (globalStore.__pdOAuthPendingStates ??= new Map());
const encryptedVault = (globalStore.__pdEncryptedVault ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    return originHeader === getExpectedOrigin();
  } catch {
    return false;
  }
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function base64UrlEncode(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function createOAuthState(input: {
  provider: ProviderType;
  orgId: string;
  integrationId: string;
  actorUid: string;
  tenantDomain: string;
}): { state: string; nonce: string; codeChallenge: string } {
  const now = Date.now();
  for (const [k, v] of pendingStates.entries()) {
    if (v.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
  const codeChallenge = base64UrlEncode(crypto.createHash('sha256').update(codeVerifier).digest());

  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    provider: input.provider,
    orgId: input.orgId,
    integrationId: input.integrationId,
    actorUid: input.actorUid,
    tenantDomain: input.tenantDomain,
    expiresAt: now + STATE_TTL_MS,
  });

  return { state, nonce, codeChallenge };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): PendingOAuthState | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState); // Single use
  if (entry.expiresAt <= Date.now()) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (expectedBuf.length !== actualBuf.length) return null;
  if (!crypto.timingSafeEqual(expectedBuf, actualBuf)) return null;
  return entry;
}

function vaultKey(orgId: string, integrationId: string): string {
  return `${orgId}::${integrationId}`;
}

export function storeEncryptedCredentials(input: {
  orgId: string;
  integrationId: string;
  provider: ProviderType;
  tenantDomain: string;
  accessToken: string;
  refreshToken?: string;
  expiresInSeconds?: number;
  scopes: string[];
}): { keyId: string; tokenExpiresAt?: string } {
  while (encryptedVault.size >= MAX_CREDENTIAL_ENTRIES) {
    const oldest = encryptedVault.keys().next().value;
    if (!oldest) break;
    encryptedVault.delete(oldest);
  }
  const accessTokenEnvelope = encryptSecret(input.accessToken);
  const refreshTokenEnvelope = input.refreshToken ? encryptSecret(input.refreshToken) : undefined;
  const tokenExpiresAt = input.expiresInSeconds
    ? new Date(Date.now() + input.expiresInSeconds * 1000).toISOString()
    : undefined;

  encryptedVault.set(vaultKey(input.orgId, input.integrationId), {
    orgId: input.orgId,
    integrationId: input.integrationId,
    provider: input.provider,
    tenantDomain: input.tenantDomain,
    accessTokenEnvelope,
    refreshTokenEnvelope,
    expiresAtIso: tokenExpiresAt,
    scopes: input.scopes,
    updatedAtIso: new Date().toISOString(),
  });

  return { keyId: accessTokenEnvelope.keyId, tokenExpiresAt };
}

export function getDecryptedCredentials(
  orgId: string,
  integrationId: string,
): {
  accessToken: string;
  refreshToken?: string;
  provider: ProviderType;
  tenantDomain: string;
  expiresAtIso?: string;
  keyId: string;
  scopes: string[];
} | null {
  const entry = encryptedVault.get(vaultKey(orgId, integrationId));
  if (!entry) return null;
  return {
    accessToken: decryptSecret(entry.accessTokenEnvelope),
    refreshToken: entry.refreshTokenEnvelope ? decryptSecret(entry.refreshTokenEnvelope) : undefined,
    provider: entry.provider,
    tenantDomain: entry.tenantDomain,
    expiresAtIso: entry.expiresAtIso,
    keyId: entry.accessTokenEnvelope.keyId,
    scopes: entry.scopes,
  };
}

export function getCredentialMeta(orgId: string, integrationId: string): {
  connected: boolean;
  keyId?: string;
  tokenExpiresAt?: string;
  updatedAt?: string;
} {
  const entry = encryptedVault.get(vaultKey(orgId, integrationId));
  if (!entry) return { connected: false };
  return {
    connected: true,
    keyId: entry.accessTokenEnvelope.keyId,
    tokenExpiresAt: entry.expiresAtIso,
    updatedAt: entry.updatedAtIso,
  };
}

export function deleteEncryptedCredentials(orgId: string, integrationId: string): boolean {
  return encryptedVault.delete(vaultKey(orgId, integrationId));
}

export function listVaultStats(): { activeCredentialCount: number; pendingStateCount: number } {
  return {
    activeCredentialCount: encryptedVault.size,
    pendingStateCount: pendingStates.size,
  };
}

export function renderOAuthCallbackHtml(
  success: boolean,
  payloadExtra?: { integrationId?: string; provider?: ProviderType; error?: string },
): string {
  const payload = success
    ? {
        type: 'OAUTH_AUTH_SUCCESS',
        integrationId: payloadExtra?.integrationId,
        provider: payloadExtra?.provider,
      }
    : {
        type: 'OAUTH_AUTH_ERROR',
        error: payloadExtra?.error || 'Authentication failed',
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Provider connected. This window will close automatically.'
    : 'Connection failed. You can close this window and try again.';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>PermissionDrift OAuth Callback</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
      p { font-size: 14px; color: #cbd5e1; }
    </style>
  </head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
