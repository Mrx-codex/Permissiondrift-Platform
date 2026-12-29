import { useState } from 'react';
import { Download } from 'lucide-react';
import type { User } from 'firebase/auth';
import { authFetch } from '../lib/firebase';
import { formatTimestamp, recordReportExport } from '../lib/repository';
import type {
  AlertRecord,
  IdentityRecord,
  Organization,
  PermissionChange,
  ReportExport,
  SecurityFinding,
} from '../types/domain';

interface ReportsViewProps {
  org: Organization;
  user: User;
  canExport: boolean;
  identities: IdentityRecord[];
  changes: PermissionChange[];
  findings: SecurityFinding[];
  alerts: AlertRecord[];
  reports: ReportExport[];
  onRefresh: () => Promise<void>;
}

export function ReportsView({
  org,
  user,
  canExport,
  identities,
  changes,
  findings,
  alerts,
  reports,
  onRefresh,
}: ReportsViewProps) {
  const today = new Date().toISOString().slice(0, 10);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const [periodStart, setPeriodStart] = useState(thirtyDaysAgo);
  const [periodEnd, setPeriodEnd] = useState(today);
  const [busyFormat, setBusyFormat] = useState<'PDF' | 'CSV' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleDownload = async (format: 'PDF' | 'CSV') => {
    setBusyFormat(format);
    setError(null);
    try {
      const resp = await authFetch('/api/reports/export', {
        method: 'POST',
        body: JSON.stringify({
          format,
          organizationName: org.name,
          organizationSlug: org.slug,
          periodStart,
          periodEnd,
          identities,
          changes,
          findings,
          alerts,
        }),
      });
      if (!resp.ok) {
        const err = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Report generation failed.');
      }

      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `permissiondrift-${org.slug}-${today}.${format.toLowerCase()}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      await recordReportExport({
        orgId: org.id,
        user,
        format,
        periodStart,
        periodEnd,
        recordCount: identities.length + changes.length + findings.length + alerts.length,
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate report.');
    } finally {
      setBusyFormat(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-slate-900 border border-slate-800 rounded-lg p-6 space-y-5">
        <div>
          <h2 className="text-sm font-semibold text-white">Generate Compliance Report</h2>
          <p className="mt-1 text-xs text-slate-400">
            Export real server-generated PDF or CSV reports containing organization metadata, permission inventory, detected changes, evidence-backed findings, and alert history.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-4 items-end">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Period start</label>
            <input
              type="date"
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-md text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Period end</label>
            <input
              type="date"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-md text-white"
            />
          </div>
          {canExport && (
            <>
              <button
                type="button"
                disabled={busyFormat !== null}
                onClick={() => void handleDownload('PDF')}
                className="px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-md hover:bg-blue-500 disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {busyFormat === 'PDF' ? 'Generating PDF...' : 'Download PDF'}
              </button>
              <button
                type="button"
                disabled={busyFormat !== null}
                onClick={() => void handleDownload('CSV')}
                className="px-4 py-2 text-xs font-medium bg-slate-800 border border-slate-700 text-slate-200 rounded-md hover:bg-slate-700 disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {busyFormat === 'CSV' ? 'Generating CSV...' : 'Download CSV'}
              </button>
            </>
          )}
        </div>

        <div className="text-xs text-slate-400 font-mono tabular-nums">
          Included records: {identities.length} identities · {changes.length} changes · {findings.length} findings · {alerts.length} alerts · Monthly quota: {reports.length}/{org.maxReportsPerMonth}
        </div>
        {error && <div className="text-xs text-red-400">{error}</div>}
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-800 text-sm font-semibold text-white">
          Export History
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 text-slate-400">
            <tr>
              <th className="px-4 py-3 font-medium">Exported At</th>
              <th className="px-4 py-3 font-medium">Format</th>
              <th className="px-4 py-3 font-medium">Period</th>
              <th className="px-4 py-3 font-medium text-right">Records</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {reports.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                  No reports exported yet.
                </td>
              </tr>
            ) : (
              reports.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-mono text-slate-400 tabular-nums">
                    {formatTimestamp(r.createdAt)}
                  </td>
                  <td className="px-4 py-3 font-mono text-white">{r.format}</td>
                  <td className="px-4 py-3 font-mono text-slate-300">
                    {r.periodStart} → {r.periodEnd}
                  </td>
                  <td className="px-4 py-3 font-mono text-right tabular-nums text-slate-300">
                    {r.recordCount}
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
