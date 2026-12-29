import { useState } from 'react';
import { formatTimestamp } from '../lib/repository';
import type { AuditEvent, JobRun } from '../types/domain';

interface AuditJobsViewProps {
  auditEvents: AuditEvent[];
  jobs: JobRun[];
}

export function AuditJobsView({ auditEvents, jobs }: AuditJobsViewProps) {
  const [subTab, setSubTab] = useState<'audit' | 'jobs'>('audit');

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-md w-fit">
        <button
          type="button"
          onClick={() => setSubTab('audit')}
          className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
            subTab === 'audit' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Immutable Audit Log ({auditEvents.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('jobs')}
          className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
            subTab === 'jobs' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Background Jobs ({jobs.length})
        </button>
      </div>

      {subTab === 'audit' ? (
        <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Timestamp</th>
                <th className="px-4 py-3 font-medium">Actor</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {auditEvents.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    No audit events recorded yet.
                  </td>
                </tr>
              ) : (
                auditEvents.map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {formatTimestamp(e.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-slate-300">{e.actorEmail}</td>
                    <td className="px-4 py-3 font-mono text-white whitespace-nowrap">{e.action}</td>
                    <td className="px-4 py-3 text-slate-400">{e.summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Created</th>
                <th className="px-4 py-3 font-medium">Job Type</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Attempts</th>
                <th className="px-4 py-3 font-medium">Idempotency Key</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {jobs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    No background jobs executed yet.
                  </td>
                </tr>
              ) : (
                jobs.map((j) => (
                  <tr key={j.id}>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {formatTimestamp(j.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-mono text-white">{j.jobType}</td>
                    <td
                      className={`px-4 py-3 font-mono ${
                        j.status === 'COMPLETED'
                          ? 'text-emerald-400'
                          : j.status === 'FAILED'
                            ? 'text-red-400'
                            : 'text-amber-400'
                      }`}
                    >
                      {j.status}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-300">
                      {j.attempts}/{j.maxAttempts}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-400 truncate max-w-xs">
                      <div>{j.idempotencyKey}</div>
                      {j.errorMessage && <div className="text-red-400 mt-0.5">{j.errorMessage}</div>}
                    </td>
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
