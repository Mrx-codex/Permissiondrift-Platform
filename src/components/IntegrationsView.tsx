import { useEffect, useRef, useState, type FormEvent } from 'react';
import { RefreshCw, Trash2, Link2, Copy, Check } from 'lucide-react';
import type { User } from 'firebase/auth';
import { authFetch, isTrustedOAuthOrigin } from '../lib/firebase';
import {
  createIntegrationRecord,
  deleteIntegrationRecord,
  formatTimestamp,
  persistSyncResults,
  recordFailedJob,
  updateIntegrationStatus,
} from '../lib/repository';
import type {
  NormalizedProviderSnapshot,
  ProviderIntegration,
  ProviderType,
  RiskRule,
} from '../types/domain';

interface ProviderStatusMeta {
  provider: ProviderType;
  label: string;
  configured: boolean;
  requiredEnvVars: string[];
  scopes: string[];
}

interface IntegrationsViewProps {
  orgId: string;
  user: User;
  canManage: boolean;
  integrations: ProviderIntegration[];
  riskRules: RiskRule[];
  maxProviders: number;
  onRefresh: () => Promise<void>;
}

const PROVIDER_LABELS: Record<ProviderType, string> = {
  ENTRA_ID: 'Microsoft Entra ID',
  GOOGLE_WORKSPACE: 'Google Workspace',
  OKTA: 'Okta',
};

export function IntegrationsView({
  orgId,
  user,
  canManage,
  integrations,
  riskRules,
  maxProviders,
  onRefresh,
}: IntegrationsViewProps) {
  const [statuses, setStatuses] = useState<ProviderStatusMeta[]>([]);
  const [callbackUrl, setCallbackUrl] = useState(`${window.location.origin}/auth/callback`);
  const [encryptionPersistent, setEncryptionPersistent] = useState(false);
  const [copied, setCopied] = useState(false);

  const [provider, setProvider] = useState<ProviderType>('ENTRA_ID');
  const [displayName, setDisplayName] = useState('');
  const [tenantDomain, setTenantDomain] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => {
    let active = true;
    authFetch('/api/providers/status')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            providers: ProviderStatusMeta[];
            callbackUrl: string;
            encryptionPersistent: boolean;
          } | null,
        ) => {
          if (!active || !data) return;
          setStatuses(data.providers || []);
          setCallbackUrl(data.callbackUrl || `${window.location.origin}/auth/callback`);
          setEncryptionPersistent(Boolean(data.encryptionPersistent));
        },
      )
      .catch(() => {
        // Ignore transient status load failure
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        const intId = event.data.integrationId as string | undefined;
        if (intId) {
          const metaRes = await authFetch(
            `/api/integrations/${encodeURIComponent(intId)}/status?orgId=${encodeURIComponent(orgId)}`,
          );
          if (metaRes.ok) {
            const meta = (await metaRes.json()) as {
              connected: boolean;
              keyId?: string;
              tokenExpiresAt?: string;
            };
            if (meta.connected) {
              await updateIntegrationStatus(orgId, intId, {
                status: 'CONNECTED',
                credentialKeyId: meta.keyId || '',
                tokenExpiresAt: meta.tokenExpiresAt || '',
                lastError: '',
              });
            }
          }
        }
        setFeedback({ kind: 'ok', text: 'Provider authorized and credentials encrypted in server vault.' });
        setBusyId(null);
        await onRefresh();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setBusyId(null);
        setFeedback({ kind: 'err', text: String(event.data.error || 'OAuth authorization failed.') });
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      stopPolling();
    };
  }, [orgId, onRefresh]);

  const handleAddIntegration = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    if (integrations.length >= maxProviders) {
      setFeedback({
        kind: 'err',
        text: `Plan limit reached (${maxProviders} connected providers). Upgrade plan to add more.`,
      });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const meta = statuses.find((s) => s.provider === provider);
      await createIntegrationRecord({
        orgId,
        user,
        provider,
        displayName: displayName.trim() || PROVIDER_LABELS[provider],
        tenantDomain: tenantDomain.trim(),
        scopes: meta?.scopes || [],
      });
      setDisplayName('');
      setTenantDomain('');
      setFeedback({ kind: 'ok', text: 'Integration record created. Click Connect OAuth to authorize.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to create integration.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConnectOAuth = async (int: ProviderIntegration) => {
    setBusyId(int.id);
    setFeedback(null);
    try {
      const resp = await authFetch('/api/integrations/oauth/url', {
        method: 'POST',
        body: JSON.stringify({
          provider: int.provider,
          orgId,
          integrationId: int.id,
          tenantDomain: int.tenantDomain,
        }),
      });
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        throw new Error(data.error || 'OAuth URL generation failed.');
      }

      const popup = window.open(data.url, 'pd_oauth_popup', 'width=600,height=720');
      if (!popup) {
        setBusyId(null);
        setFeedback({ kind: 'err', text: 'Popup was blocked. Allow popups for this site and retry.' });
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setBusyId(null);
        try {
          const st = await authFetch(
            `/api/integrations/${encodeURIComponent(int.id)}/status?orgId=${encodeURIComponent(orgId)}`,
          );
          if (st.ok) {
            const meta = (await st.json()) as { connected: boolean; keyId?: string; tokenExpiresAt?: string };
            if (meta.connected) {
              await updateIntegrationStatus(orgId, int.id, {
                status: 'CONNECTED',
                credentialKeyId: meta.keyId || '',
                tokenExpiresAt: meta.tokenExpiresAt || '',
                lastError: '',
              });
              await onRefresh();
            }
          }
        } catch {
          // Ignore transient close check errors
        }
      }, 600);
    } catch (err) {
      setBusyId(null);
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Unable to start OAuth flow.' });
    }
  };

  const handleSyncNow = async (int: ProviderIntegration) => {
    setBusyId(int.id);
    setFeedback(null);
    try {
      const syncResp = await authFetch(`/api/integrations/${encodeURIComponent(int.id)}/sync`, {
        method: 'POST',
        body: JSON.stringify({ orgId }),
      });
      const syncData = (await syncResp.json()) as {
        snapshot?: NormalizedProviderSnapshot;
        contentHash?: string;
        error?: string;
        code?: string;
      };
      if (!syncResp.ok || !syncData.snapshot || !syncData.contentHash) {
        if (syncData.code === 'REFRESH_REQUIRED' || syncData.code === 'NOT_CONNECTED') {
          await updateIntegrationStatus(orgId, int.id, {
            status: syncData.code === 'REFRESH_REQUIRED' ? 'REFRESH_REQUIRED' : 'DISCONNECTED',
            lastError: syncData.error || 'Reconnect required',
          });
        } else {
          await updateIntegrationStatus(orgId, int.id, {
            status: 'ERROR',
            lastError: syncData.error || 'Synchronization failed',
          });
        }
        await recordFailedJob({
          orgId,
          jobType: 'SYNC_PROVIDER',
          idempotencyKey: `${int.id}:${Date.now()}`,
          errorMessage: syncData.error || 'Sync failed',
        });
        await onRefresh();
        throw new Error(syncData.error || 'Provider synchronization failed.');
      }

      // Run deterministic change detection & risk evaluation on server
      const analyzeResp = await authFetch('/api/engine/analyze', {
        method: 'POST',
        body: JSON.stringify({
          previous: null,
          current: syncData.snapshot,
          rules: riskRules.map((r) => ({
            code: r.code,
            name: r.name,
            changeType: r.changeType,
            severity: r.severity,
            enabled: r.enabled,
            matchPrivilegedOnly: r.matchPrivilegedOnly,
            matchServiceAccounts: r.matchServiceAccounts,
            recommendedAction: r.recommendedAction,
          })),
        }),
      });
      const analyzeData = (await analyzeResp.json()) as {
        changes: Array<{
          provider: ProviderType;
          changeType:
            | 'NEW_ACCESS'
            | 'REMOVED_ACCESS'
            | 'ELEVATED_PRIVILEGES'
            | 'ADMIN_ASSIGNMENT'
            | 'GROUP_MEMBERSHIP_CHANGE'
            | 'UNEXPECTED_PERSISTENCE'
            | 'TEMPORARY_EXPIRATION';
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
          severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
          explanation: string;
          recommendedAction: string;
          changeTimestamp: string;
        }>;
      };

      const saved = await persistSyncResults({
        orgId,
        integrationId: int.id,
        user,
        snapshot: syncData.snapshot,
        contentHash: syncData.contentHash,
        detectedChanges: analyzeData.changes || [],
        findings: analyzeData.findings || [],
      });

      setFeedback({
        kind: 'ok',
        text: `Synced ${syncData.snapshot.identities.length} identities, captured snapshot ${saved.snapshotId}, created ${saved.createdAlerts} alerts.`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Sync failed.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleRefreshToken = async (int: ProviderIntegration) => {
    setBusyId(int.id);
    setFeedback(null);
    try {
      const resp = await authFetch(`/api/integrations/${encodeURIComponent(int.id)}/refresh`, {
        method: 'POST',
        body: JSON.stringify({ orgId }),
      });
      const data = (await resp.json()) as { ok?: boolean; keyId?: string; tokenExpiresAt?: string; error?: string };
      if (!resp.ok) throw new Error(data.error || 'Token refresh failed.');
      await updateIntegrationStatus(orgId, int.id, {
        status: 'CONNECTED',
        credentialKeyId: data.keyId || '',
        tokenExpiresAt: data.tokenExpiresAt || '',
        lastError: '',
      });
      setFeedback({ kind: 'ok', text: 'OAuth token refreshed and re-encrypted.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Refresh failed.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeAndDelete = async (int: ProviderIntegration) => {
    setBusyId(int.id);
    setFeedback(null);
    try {
      await authFetch(`/api/integrations/${encodeURIComponent(int.id)}/revoke`, {
        method: 'POST',
        body: JSON.stringify({ orgId }),
      });
      await deleteIntegrationRecord(orgId, int.id, user);
      setConfirmRemoveId(null);
      setFeedback({ kind: 'ok', text: `Revoked and removed "${int.displayName}".` });
      await onRefresh();
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to remove integration.' });
    } finally {
      setBusyId(null);
    }
  };

  const copyCallback = async () => {
    await navigator.clipboard.writeText(callbackUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-8">
      <div className="bg-slate-900 border border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-white">OAuth 2.0 Callback & Encryption</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Register this callback URI inside each provider&apos;s OAuth app settings. Tokens are encrypted with AES-256-GCM on the server.
            </p>
          </div>
          <div className="text-xs font-mono text-slate-300">
            Vault key: {encryptionPersistent ? 'Persistent env key' : 'Ephemeral session key'}
          </div>
        </div>
        <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-md px-3 py-2">
          <code className="text-xs font-mono text-slate-200 truncate flex-1">{callbackUrl}</code>
          <button
            type="button"
            onClick={() => void copyCallback()}
            className="text-xs text-slate-300 hover:text-white flex items-center gap-1 shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        <div className="grid md:grid-cols-3 gap-4 pt-2">
          {statuses.map((s) => (
            <div key={s.provider} className="bg-slate-950 border border-slate-800/80 rounded-md p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-medium text-white">{s.label}</span>
                <span className={`font-mono ${s.configured ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {s.configured ? 'READY' : 'ENV MISSING'}
                </span>
              </div>
              <div className="mt-2 text-slate-400 font-mono text-[11px] leading-relaxed">
                {s.requiredEnvVars.join(' · ')}
              </div>
            </div>
          ))}
        </div>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`text-xs rounded-md px-4 py-3 border ${
            feedback.kind === 'ok'
              ? 'bg-emerald-950/30 border-emerald-900/60 text-emerald-300'
              : 'bg-red-950/30 border-red-900/60 text-red-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {canManage && (
        <form onSubmit={(e) => void handleAddIntegration(e)} className="bg-slate-900 border border-slate-800 rounded-lg p-5">
          <div className="text-sm font-semibold text-white">Add Identity Provider</div>
          <div className="mt-4 grid md:grid-cols-4 gap-4 items-end">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Provider</label>
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as ProviderType)}
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-md text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="ENTRA_ID">Microsoft Entra ID</option>
                <option value="GOOGLE_WORKSPACE">Google Workspace</option>
                <option value="OKTA">Okta</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Display name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Production Directory"
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-md text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                {provider === 'OKTA' ? 'Okta domain (*.okta.com)' : 'Tenant ID or domain'}
              </label>
              <input
                type="text"
                value={tenantDomain}
                onChange={(e) => setTenantDomain(e.target.value)}
                placeholder={provider === 'OKTA' ? 'company.okta.com' : 'common'}
                className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-md text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-md hover:bg-blue-500 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {submitting ? 'Adding...' : 'Add Provider'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Configured Integrations</h3>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            {integrations.length} / {maxProviders} plan limit
          </span>
        </div>

        {integrations.length === 0 ? (
          <div className="p-8 text-sm text-slate-500">
            No identity providers added yet. Add Microsoft Entra ID, Google Workspace, or Okta above to begin.
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {integrations.map((int) => (
              <div key={int.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-white">{int.displayName}</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-xs text-slate-400">{PROVIDER_LABELS[int.provider]}</span>
                    <span className="text-slate-600">·</span>
                    <span
                      className={`text-xs font-mono ${
                        int.status === 'CONNECTED'
                          ? 'text-emerald-400'
                          : int.status === 'ERROR' || int.status === 'REVOKED'
                            ? 'text-red-400'
                            : 'text-amber-400'
                      }`}
                    >
                      {int.status}
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs text-slate-400 space-y-0.5">
                    <div>
                      Tenant: {int.tenantDomain || 'Default'} · Last sync:{' '}
                      {int.lastSyncAt ? formatTimestamp(int.lastSyncAt) : 'Never'}
                      {int.credentialKeyId ? ` · Key ID: ${int.credentialKeyId}` : ''}
                    </div>
                    {int.lastError && <div className="text-red-400">Error: {int.lastError}</div>}
                  </div>
                </div>

                {canManage && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === int.id}
                      onClick={() => void handleConnectOAuth(int)}
                      className="px-3 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-md hover:bg-blue-500 disabled:opacity-60 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      Connect OAuth
                    </button>
                    <button
                      type="button"
                      disabled={busyId === int.id}
                      onClick={() => void handleSyncNow(int)}
                      className="px-3 py-1.5 text-xs font-medium bg-slate-800 border border-slate-700 text-slate-200 rounded-md hover:bg-slate-700 disabled:opacity-60 flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${busyId === int.id ? 'animate-spin' : ''}`} />
                      Sync Now
                    </button>
                    <button
                      type="button"
                      disabled={busyId === int.id}
                      onClick={() => void handleRefreshToken(int)}
                      className="px-3 py-1.5 text-xs font-medium bg-slate-800 border border-slate-700 text-slate-200 rounded-md hover:bg-slate-700 disabled:opacity-60 cursor-pointer"
                    >
                      Refresh
                    </button>
                    {confirmRemoveId === int.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleRevokeAndDelete(int)}
                          className="px-2.5 py-1.5 text-xs font-medium bg-red-600 text-white rounded-md hover:bg-red-500 cursor-pointer"
                        >
                          Confirm Revoke
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(null)}
                          className="px-2.5 py-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === int.id}
                        onClick={() => setConfirmRemoveId(int.id)}
                        className="p-1.5 text-slate-400 hover:text-red-400 rounded-md cursor-pointer"
                        title="Revoke and remove integration"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
