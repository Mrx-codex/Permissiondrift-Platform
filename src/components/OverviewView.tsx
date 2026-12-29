import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatTimestamp } from '../lib/repository';
import type {
  AlertRecord,
  IdentityRecord,
  PermissionChange,
  PermissionSnapshot,
  ProviderIntegration,
  SecurityFinding,
} from '../types/domain';

interface OverviewViewProps {
  identities: IdentityRecord[];
  changes: PermissionChange[];
  findings: SecurityFinding[];
  alerts: AlertRecord[];
  integrations: ProviderIntegration[];
  snapshots: PermissionSnapshot[];
  onNavigate: (tab: string) => void;
}

export function OverviewView({
  identities,
  changes,
  findings,
  alerts,
  integrations,
  snapshots,
  onNavigate,
}: OverviewViewProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const adminCount = identities.filter((i) => i.isAdmin).length;
  const highRiskCount = findings.filter((f) => f.severity === 'HIGH' || f.severity === 'CRITICAL').length;
  const unreviewedAlerts = alerts.filter((a) => a.status === 'OPEN' || a.status === 'ESCALATED').length;
  const connectedCount = integrations.filter((i) => i.status === 'CONNECTED').length;

  const severityCounts = [
    { name: 'Critical', count: findings.filter((f) => f.severity === 'CRITICAL').length },
    { name: 'High', count: findings.filter((f) => f.severity === 'HIGH').length },
    { name: 'Medium', count: findings.filter((f) => f.severity === 'MEDIUM').length },
    { name: 'Low', count: findings.filter((f) => f.severity === 'LOW').length },
  ];

  const snapshotHistory = [...snapshots]
    .reverse()
    .slice(-10)
    .map((s) => ({
      label: formatTimestamp(s.createdAt).slice(5, 16),
      identities: s.identityCount,
      admins: s.adminCount,
    }));

  const hasData = identities.length > 0 || integrations.length > 0 || changes.length > 0;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-px bg-slate-800 border border-slate-800 rounded-lg overflow-hidden">
        {[
          { label: 'Monitored Identities', value: identities.length },
          { label: 'Admin Accounts', value: adminCount },
          { label: 'Recent Changes', value: changes.length },
          { label: 'High-Risk Findings', value: highRiskCount },
          { label: 'Unreviewed Alerts', value: unreviewedAlerts },
          { label: 'Connected Providers', value: `${connectedCount}/${integrations.length}` },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-slate-900 p-4">
            <div className="text-xs text-slate-400">{kpi.label}</div>
            <div className="mt-1.5 text-2xl font-semibold text-white font-mono tabular-nums">
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {!hasData ? (
        <div className="bg-slate-900 border border-slate-800 rounded-lg grid md:grid-cols-12 overflow-hidden">
          <div className="md:col-span-5 relative min-h-[220px] bg-slate-950">
            {!imgFailed ? (
              <img
                src="/src/assets/images/identity_vault_diagram_1798542428226.jpg"
                alt="Precision anodized ring architecture representing identity monitoring"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-slate-900 to-slate-950" />
            )}
          </div>
          <div className="md:col-span-7 p-8 flex flex-col justify-center">
            <div className="text-xs text-slate-400">Live Inventory Empty</div>
            <h2 className="mt-2 text-xl font-semibold text-white">
              Connect an identity provider to begin monitoring
            </h2>
            <p className="mt-2 text-sm text-slate-400 leading-relaxed max-w-lg">
              PermissionDrift displays live metrics from your connected systems only. Authorize Microsoft Entra ID, Google Workspace, or Okta to capture your first baseline snapshot and detect permission drift deterministically.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onNavigate('integrations')}
                className="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-md hover:bg-blue-500 transition-colors cursor-pointer"
              >
                Connect Provider
              </button>
              <button
                type="button"
                onClick={() => onNavigate('rules')}
                className="px-4 py-2 text-sm font-medium bg-slate-800 text-slate-200 border border-slate-700 rounded-md hover:bg-slate-700 transition-colors cursor-pointer"
              >
                Review Risk Rules
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-slate-900 border border-slate-800 rounded-lg p-5">
            <div className="text-sm font-semibold text-white">Risk Distribution by Severity</div>
            <div className="text-xs text-slate-400 mt-0.5">Calculated from persisted security findings</div>
            <div className="h-56 mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={severityCounts}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-lg p-5">
            <div className="text-sm font-semibold text-white">Permission Snapshot History</div>
            <div className="text-xs text-slate-400 mt-0.5">Identities and administrators across recent syncs</div>
            <div className="h-56 mt-4">
              {snapshotHistory.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  No snapshots captured yet. Run a provider sync to record baseline history.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={snapshotHistory}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                    <YAxis stroke="#94a3b8" fontSize={12} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="identities" fill="#475569" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="admins" fill="#d97706" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Recent Permission Changes</h3>
            <button
              type="button"
              onClick={() => onNavigate('changes')}
              className="text-xs text-blue-400 hover:text-blue-300 cursor-pointer"
            >
              View all
            </button>
          </div>
          {changes.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">No permission changes recorded yet.</div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {changes.slice(0, 6).map((c) => (
                <div key={c.id} className="px-5 py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-100 truncate">{c.identityDisplayName}</span>
                    <span className="font-mono text-slate-400 shrink-0">{c.changeType}</span>
                  </div>
                  <div className="mt-1 text-slate-400 truncate">
                    {c.provider} · {c.resourceName} · {c.previousPermission} → {c.currentPermission}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Integration Health</h3>
            <button
              type="button"
              onClick={() => onNavigate('integrations')}
              className="text-xs text-blue-400 hover:text-blue-300 cursor-pointer"
            >
              Manage
            </button>
          </div>
          {integrations.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">No identity providers configured yet.</div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {integrations.map((int) => (
                <div key={int.id} className="px-5 py-3 text-xs flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-100 truncate">{int.displayName}</div>
                    <div className="text-slate-400 mt-0.5 truncate">
                      {int.provider} · {int.tenantDomain || 'Default tenant'} · Last sync: {int.lastSyncAt ? formatTimestamp(int.lastSyncAt) : 'Never'}
                    </div>
                  </div>
                  <span
                    className={`font-mono text-xs shrink-0 ${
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
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
