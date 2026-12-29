import { useState } from 'react';
import { formatTimestamp } from '../lib/repository';
import type { PermissionChange, SecurityFinding } from '../types/domain';

interface ChangesFindingsViewProps {
  changes: PermissionChange[];
  findings: SecurityFinding[];
}

export function ChangesFindingsView({ changes, findings }: ChangesFindingsViewProps) {
  const [subTab, setSubTab] = useState<'findings' | 'changes'>('findings');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW'>('ALL');

  const filteredFindings = findings.filter(
    (f) => severityFilter === 'ALL' || f.severity === severityFilter,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-md">
          <button
            type="button"
            onClick={() => setSubTab('findings')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
              subTab === 'findings' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Security Findings ({findings.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('changes')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
              subTab === 'changes' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Permission Changes ({changes.length})
          </button>
        </div>

        {subTab === 'findings' && (
          <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-md">
            {(['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={`px-2.5 py-1 text-xs rounded transition-colors cursor-pointer ${
                  severityFilter === sev
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {sev}
              </button>
            ))}
          </div>
        )}
      </div>

      {subTab === 'findings' ? (
        <div className="bg-slate-900 border border-slate-800 rounded-lg divide-y divide-slate-800">
          {filteredFindings.length === 0 ? (
            <div className="p-8 text-sm text-slate-500">
              No evidence-backed security findings match this filter.
            </div>
          ) : (
            filteredFindings.map((f) => (
              <div key={f.id} className="p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span
                      className={`font-mono text-xs font-semibold ${
                        f.severity === 'CRITICAL' || f.severity === 'HIGH'
                          ? 'text-red-400'
                          : f.severity === 'MEDIUM'
                            ? 'text-amber-400'
                            : 'text-slate-300'
                      }`}
                    >
                      {f.severity}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className="font-semibold text-white">{f.affectedIdentity}</span>
                    <span className="text-slate-600">·</span>
                    <span className="font-mono text-xs text-slate-400">{f.ruleCode}</span>
                  </div>
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    {f.provider} · {formatTimestamp(f.changeTimestamp)}
                  </span>
                </div>
                <div className="text-xs text-slate-300">
                  Resource: <span className="text-white">{f.affectedResource}</span> · Change:{' '}
                  <span className="font-mono text-slate-300">
                    {f.previousPermission} → {f.currentPermission}
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{f.explanation}</p>
                <div className="text-xs text-blue-400">
                  Recommended action: {f.recommendedAction}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Detected</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Identity</th>
                <th className="px-4 py-3 font-medium">Resource</th>
                <th className="px-4 py-3 font-medium">Previous → Current</th>
                <th className="px-4 py-3 font-medium">Provider</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {changes.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No immutable permission changes recorded yet.
                  </td>
                </tr>
              ) : (
                changes.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {formatTimestamp(c.detectedAt)}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-200 whitespace-nowrap">
                      {c.changeType}
                    </td>
                    <td className="px-4 py-3 text-white">{c.identityDisplayName}</td>
                    <td className="px-4 py-3 text-slate-300">{c.resourceName}</td>
                    <td className="px-4 py-3 font-mono text-slate-300">
                      {c.previousPermission} → {c.currentPermission}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-400">{c.provider}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
