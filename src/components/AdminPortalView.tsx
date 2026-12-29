import { useEffect, useState } from 'react';
import { authFetch } from '../lib/firebase';
import { listAllOrganizationsForAdmin } from '../lib/repository';
import type { Organization } from '../types/domain';

interface AdminSystemState {
  uptimeSeconds: number;
  nodeVersion: string;
  memoryRssMb: number;
  memoryHeapUsedMb: number;
  encryptionPersistent: boolean;
  emailConfigured: boolean;
  billingConfigured: boolean;
  vault: { activeCredentialCount: number; pendingStateCount: number };
  providers: Array<{ provider: string; label: string; configured: boolean }>;
  timestamp: string;
}

export function AdminPortalView() {
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [system, setSystem] = useState<AdminSystemState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      listAllOrganizationsForAdmin(),
      authFetch('/api/admin/system').then(async (r) => {
        if (!r.ok) throw new Error('Platform admin endpoint returned forbidden or error.');
        return (await r.json()) as AdminSystemState;
      }),
    ])
      .then(([allOrgs, sys]) => {
        if (!active) return;
        setOrgs(allOrgs);
        setSystem(sys);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load platform admin telemetry.');
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <div className="bg-red-950/30 border border-red-900/60 text-red-300 rounded-lg p-5 text-xs">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-slate-800 border border-slate-800 rounded-lg overflow-hidden">
        <div className="bg-slate-900 p-4">
          <div className="text-xs text-slate-400">Customer Organizations</div>
          <div className="mt-1.5 text-2xl font-semibold text-white font-mono tabular-nums">
            {orgs.length}
          </div>
        </div>
        <div className="bg-slate-900 p-4">
          <div className="text-xs text-slate-400">Process Uptime</div>
          <div className="mt-1.5 text-2xl font-semibold text-white font-mono tabular-nums">
            {system ? `${system.uptimeSeconds}s` : '—'}
          </div>
        </div>
        <div className="bg-slate-900 p-4">
          <div className="text-xs text-slate-400">Memory (RSS / Heap)</div>
          <div className="mt-1.5 text-lg font-semibold text-white font-mono tabular-nums">
            {system ? `${system.memoryRssMb} / ${system.memoryHeapUsedMb} MB` : '—'}
          </div>
        </div>
        <div className="bg-slate-900 p-4">
          <div className="text-xs text-slate-400">Active Vault Entries</div>
          <div className="mt-1.5 text-2xl font-semibold text-white font-mono tabular-nums">
            {system ? system.vault.activeCredentialCount : '—'}
          </div>
        </div>
      </div>

      {system && (
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <div className="text-slate-400">Encryption Master Key</div>
            <div className={`mt-1 font-mono ${system.encryptionPersistent ? 'text-emerald-400' : 'text-amber-400'}`}>
              {system.encryptionPersistent ? 'PERSISTENT ENV' : 'EPHEMERAL FALLBACK'}
            </div>
          </div>
          <div>
            <div className="text-slate-400">Email Alert Provider</div>
            <div className={`mt-1 font-mono ${system.emailConfigured ? 'text-emerald-400' : 'text-amber-400'}`}>
              {system.emailConfigured ? 'CONFIGURED' : 'UNCONFIGURED'}
            </div>
          </div>
          <div>
            <div className="text-slate-400">Billing Webhook Secret</div>
            <div className={`mt-1 font-mono ${system.billingConfigured ? 'text-emerald-400' : 'text-amber-400'}`}>
              {system.billingConfigured ? 'CONFIGURED' : 'UNCONFIGURED'}
            </div>
          </div>
          <div>
            <div className="text-slate-400">API Schema</div>
            <a
              href="/api/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-block font-mono text-blue-400 hover:text-blue-300"
            >
              /api/openapi.json
            </a>
          </div>
        </div>
      )}

      <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-800 text-sm font-semibold text-white">
          Tenant Directory
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 text-slate-400">
            <tr>
              <th className="px-4 py-3 font-medium">Organization</th>
              <th className="px-4 py-3 font-medium">Slug</th>
              <th className="px-4 py-3 font-medium">Plan</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium text-right">Limits (IDs / IdPs)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {orgs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  No tenant organizations created yet.
                </td>
              </tr>
            ) : (
              orgs.map((o) => (
                <tr key={o.id}>
                  <td className="px-4 py-3 font-medium text-white">{o.name}</td>
                  <td className="px-4 py-3 font-mono text-slate-400">{o.slug}</td>
                  <td className="px-4 py-3 font-mono text-slate-200">{o.planTier}</td>
                  <td className="px-4 py-3 font-mono text-emerald-400">{o.subscriptionStatus}</td>
                  <td className="px-4 py-3 font-mono text-right tabular-nums text-slate-300">
                    {o.maxIdentities} / {o.maxProviders}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
