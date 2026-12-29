import { useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { authFetch } from '../lib/firebase';
import {
  createSuppressionPolicy,
  formatTimestamp,
  recordEmailNotification,
  updateAlertState,
} from '../lib/repository';
import type {
  AlertRecord,
  AlertStatus,
  NotificationRecord,
  ProviderType,
  SuppressionPolicy,
} from '../types/domain';

interface AlertsViewProps {
  orgId: string;
  user: User;
  canTriage: boolean;
  canManagePolicies: boolean;
  alerts: AlertRecord[];
  policies: SuppressionPolicy[];
  notifications: NotificationRecord[];
  onRefresh: () => Promise<void>;
}

export function AlertsView({
  orgId,
  user,
  canTriage,
  canManagePolicies,
  alerts,
  policies,
  notifications,
  onRefresh,
}: AlertsViewProps) {
  const [subTab, setSubTab] = useState<'alerts' | 'policies' | 'history'>('alerts');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AlertStatus>('ALL');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [emailRecipient, setEmailRecipient] = useState(user.email || '');

  const [policyName, setPolicyName] = useState('');
  const [policyProvider, setPolicyProvider] = useState<'ALL' | ProviderType>('ALL');
  const [policyRuleCode, setPolicyRuleCode] = useState('');
  const [policyReason, setPolicyReason] = useState('');

  const filteredAlerts = alerts.filter((a) => statusFilter === 'ALL' || a.status === statusFilter);

  const handleTransition = async (alert: AlertRecord, status: AlertStatus) => {
    setBusyId(alert.id);
    setFeedback(null);
    try {
      await updateAlertState({
        orgId,
        alertId: alert.id,
        user,
        status,
        assignedTo: status === 'ASSIGNED' ? user.email || user.uid : alert.assignedTo,
        suppressionReason: status === 'SUPPRESSED' ? 'Suppressed during analyst triage' : alert.suppressionReason,
      });
      setFeedback({ kind: 'ok', text: `Alert updated to ${status}.` });
      await onRefresh();
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Alert update failed.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleSendEmail = async (alert: AlertRecord) => {
    if (!emailRecipient.trim()) return;
    setBusyId(alert.id);
    setFeedback(null);
    try {
      const subject = `[PermissionDrift ${alert.severity}] ${alert.title}`;
      const resp = await authFetch('/api/notifications/email', {
        method: 'POST',
        body: JSON.stringify({
          to: emailRecipient.trim(),
          subject,
          textBody: `Alert: ${alert.title}\nSeverity: ${alert.severity}\nProvider: ${alert.provider}\nAffected Identity: ${alert.affectedIdentity}\nStatus: ${alert.status}`,
        }),
      });
      const result = (await resp.json()) as {
        status: 'SENT' | 'UNCONFIGURED' | 'FAILED';
        errorMessage?: string;
      };
      await recordEmailNotification({
        orgId,
        alertId: alert.id,
        recipient: emailRecipient.trim(),
        subject,
        status: result.status,
        errorMessage: result.errorMessage,
      });
      if (result.status === 'SENT') {
        setFeedback({ kind: 'ok', text: `Email delivered to ${emailRecipient}.` });
      } else {
        setFeedback({
          kind: 'err',
          text: result.errorMessage || `Email delivery status: ${result.status}.`,
        });
      }
      await onRefresh();
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Email dispatch failed.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleCreatePolicy = async (e: FormEvent) => {
    e.preventDefault();
    if (!policyName.trim() || !policyReason.trim()) return;
    setFeedback(null);
    try {
      await createSuppressionPolicy({
        orgId,
        user,
        name: policyName,
        provider: policyProvider,
        ruleCode: policyRuleCode || undefined,
        reason: policyReason,
      });
      setPolicyName('');
      setPolicyRuleCode('');
      setPolicyReason('');
      setFeedback({ kind: 'ok', text: 'Suppression policy created.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to save policy.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-md">
          {(
            [
              ['alerts', `Alerts (${alerts.length})`],
              ['policies', `Suppression Policies (${policies.length})`],
              ['history', `Notifications (${notifications.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                subTab === id ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {subTab === 'alerts' && (
          <div className="flex items-center gap-3">
            <input
              type="email"
              value={emailRecipient}
              onChange={(e) => setEmailRecipient(e.target.value)}
              placeholder="Recipient email"
              className="px-3 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded-md text-white placeholder-slate-500 w-52 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | AlertStatus)}
              className="px-3 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded-md text-white"
            >
              <option value="ALL">All statuses</option>
              <option value="OPEN">OPEN</option>
              <option value="ACKNOWLEDGED">ACKNOWLEDGED</option>
              <option value="ASSIGNED">ASSIGNED</option>
              <option value="ESCALATED">ESCALATED</option>
              <option value="SUPPRESSED">SUPPRESSED</option>
              <option value="RESOLVED">RESOLVED</option>
            </select>
          </div>
        )}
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

      {subTab === 'alerts' && (
        <div className="bg-slate-900 border border-slate-800 rounded-lg divide-y divide-slate-800">
          {filteredAlerts.length === 0 ? (
            <div className="p-8 text-sm text-slate-500">No alerts match your current filter.</div>
          ) : (
            filteredAlerts.map((alert) => (
              <div key={alert.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`font-mono font-semibold ${
                        alert.severity === 'CRITICAL' || alert.severity === 'HIGH'
                          ? 'text-red-400'
                          : 'text-amber-400'
                      }`}
                    >
                      {alert.severity}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className="text-sm font-semibold text-white">{alert.title}</span>
                    <span className="text-slate-600">·</span>
                    <span className="font-mono text-slate-300">{alert.status}</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {alert.provider} · Identity: {alert.affectedIdentity} · Created: {formatTimestamp(alert.createdAt)}
                    {alert.assignedTo ? ` · Assigned: ${alert.assignedTo}` : ''}
                    {alert.acknowledgedBy ? ` · Ack: ${alert.acknowledgedBy}` : ''}
                  </div>
                </div>

                {canTriage && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === alert.id}
                      onClick={() => void handleTransition(alert, 'ACKNOWLEDGED')}
                      className="px-2.5 py-1.5 text-xs bg-slate-800 border border-slate-700 text-slate-200 rounded hover:bg-slate-700 cursor-pointer"
                    >
                      Acknowledge
                    </button>
                    <button
                      type="button"
                      disabled={busyId === alert.id}
                      onClick={() => void handleTransition(alert, 'ASSIGNED')}
                      className="px-2.5 py-1.5 text-xs bg-slate-800 border border-slate-700 text-slate-200 rounded hover:bg-slate-700 cursor-pointer"
                    >
                      Assign Me
                    </button>
                    <button
                      type="button"
                      disabled={busyId === alert.id}
                      onClick={() => void handleTransition(alert, 'ESCALATED')}
                      className="px-2.5 py-1.5 text-xs bg-amber-950/50 border border-amber-800 text-amber-300 rounded hover:bg-amber-900/60 cursor-pointer"
                    >
                      Escalate
                    </button>
                    <button
                      type="button"
                      disabled={busyId === alert.id}
                      onClick={() => void handleTransition(alert, 'RESOLVED')}
                      className="px-2.5 py-1.5 text-xs bg-emerald-950/50 border border-emerald-800 text-emerald-300 rounded hover:bg-emerald-900/60 cursor-pointer"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === alert.id}
                      onClick={() => void handleSendEmail(alert)}
                      className="px-2.5 py-1.5 text-xs bg-blue-600 text-white rounded hover:bg-blue-500 cursor-pointer"
                    >
                      Send Email
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'policies' && (
        <div className="space-y-6">
          {canManagePolicies && (
            <form onSubmit={(e) => void handleCreatePolicy(e)} className="bg-slate-900 border border-slate-800 rounded-lg p-5 space-y-4">
              <div className="text-sm font-semibold text-white">Create Alert Suppression Policy</div>
              <div className="grid md:grid-cols-3 gap-4">
                <input
                  type="text"
                  required
                  value={policyName}
                  onChange={(e) => setPolicyName(e.target.value)}
                  placeholder="Policy name"
                  className="px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-md text-white placeholder-slate-500"
                />
                <select
                  value={policyProvider}
                  onChange={(e) => setPolicyProvider(e.target.value as 'ALL' | ProviderType)}
                  className="px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-md text-white"
                >
                  <option value="ALL">All providers</option>
                  <option value="ENTRA_ID">Microsoft Entra ID</option>
                  <option value="GOOGLE_WORKSPACE">Google Workspace</option>
                  <option value="OKTA">Okta</option>
                </select>
                <input
                  type="text"
                  value={policyRuleCode}
                  onChange={(e) => setPolicyRuleCode(e.target.value)}
                  placeholder="Rule code (optional)"
                  className="px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-md text-white placeholder-slate-500 font-mono"
                />
              </div>
              <div className="flex gap-4">
                <input
                  type="text"
                  required
                  value={policyReason}
                  onChange={(e) => setPolicyReason(e.target.value)}
                  placeholder="Business justification for suppressing matching alerts"
                  className="flex-1 px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-md text-white placeholder-slate-500"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-md hover:bg-blue-500 cursor-pointer"
                >
                  Save Policy
                </button>
              </div>
            </form>
          )}

          <div className="bg-slate-900 border border-slate-800 rounded-lg divide-y divide-slate-800">
            {policies.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">No suppression policies configured.</div>
            ) : (
              policies.map((p) => (
                <div key={p.id} className="p-4 text-xs flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold text-white">
                      {p.name} · <span className="font-mono text-slate-400">{p.provider}</span>
                      {p.ruleCode ? ` · ${p.ruleCode}` : ''}
                    </div>
                    <div className="text-slate-400 mt-0.5">{p.reason}</div>
                  </div>
                  <span className={`font-mono ${p.active ? 'text-emerald-400' : 'text-slate-500'}`}>
                    {p.active ? 'ACTIVE' : 'INACTIVE'}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {subTab === 'history' && (
        <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Timestamp</th>
                <th className="px-4 py-3 font-medium">Channel</th>
                <th className="px-4 py-3 font-medium">Recipient</th>
                <th className="px-4 py-3 font-medium">Subject</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {notifications.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    No notifications recorded yet.
                  </td>
                </tr>
              ) : (
                notifications.map((n) => (
                  <tr key={n.id}>
                    <td className="px-4 py-3 font-mono text-slate-400 tabular-nums whitespace-nowrap">
                      {formatTimestamp(n.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-300">{n.channel}</td>
                    <td className="px-4 py-3 text-slate-200">{n.recipient}</td>
                    <td className="px-4 py-3 text-slate-300">
                      <div>{n.subject}</div>
                      {n.errorMessage && <div className="text-red-400 mt-0.5">{n.errorMessage}</div>}
                    </td>
                    <td className={`px-4 py-3 font-mono ${n.status === 'SENT' ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {n.status}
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
