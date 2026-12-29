import { useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { createInvitationRecord, formatTimestamp } from '../lib/repository';
import {
  PLAN_CATALOG,
  type Invitation,
  type Organization,
  type OrganizationMembership,
  type Role,
} from '../types/domain';

interface TeamBillingViewProps {
  org: Organization;
  user: User;
  canManage: boolean;
  memberships: OrganizationMembership[];
  invitations: Invitation[];
  identityCount: number;
  providerCount: number;
  onRefresh: () => Promise<void>;
}

export function TeamBillingView({
  org,
  user,
  canManage,
  memberships,
  invitations,
  identityCount,
  providerCount,
  onRefresh,
}: TeamBillingViewProps) {
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Exclude<Role, 'OWNER'>>('ANALYST');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    await createInvitationRecord({ orgId: org.id, user, email: inviteEmail, role: inviteRole });
    setInviteEmail('');
    setFeedback('Invitation recorded.');
    await onRefresh();
  };

  const plans = Object.values(PLAN_CATALOG);

  return (
    <div className="space-y-8">
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 text-sm font-semibold text-white">
            Organization Members ({memberships.length})
          </div>
          <div className="divide-y divide-slate-800/80">
            {memberships.map((m) => (
              <div key={m.id} className="px-5 py-3 flex items-center justify-between text-xs">
                <div>
                  <div className="font-medium text-white">{m.displayName}</div>
                  <div className="text-slate-400">{m.email}</div>
                </div>
                <span className="font-mono text-slate-300">{m.role}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-lg p-5 space-y-4">
          <div className="text-sm font-semibold text-white">Invite Team Member</div>
          {canManage ? (
            <form onSubmit={(e) => void handleInvite(e)} className="flex flex-wrap gap-3">
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="colleague@company.com"
                className="flex-1 min-w-[180px] px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-md text-white placeholder-slate-500"
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as Exclude<Role, 'OWNER'>)}
                className="px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-md text-white"
              >
                <option value="ADMIN">Administrator</option>
                <option value="ANALYST">Security analyst</option>
                <option value="AUDITOR">Auditor</option>
                <option value="READ_ONLY">Read-only user</option>
              </select>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-md hover:bg-blue-500 cursor-pointer"
              >
                Invite
              </button>
            </form>
          ) : (
            <p className="text-xs text-slate-500">Only Owners and Administrators can invite users.</p>
          )}
          {feedback && <div className="text-xs text-emerald-400">{feedback}</div>}

          <div className="pt-2 border-t border-slate-800 space-y-2">
            <div className="text-xs font-medium text-slate-400">Pending Invitations ({invitations.length})</div>
            {invitations.length === 0 ? (
              <div className="text-xs text-slate-500">No pending invitations.</div>
            ) : (
              invitations.map((inv) => (
                <div key={inv.id} className="text-xs flex items-center justify-between text-slate-300">
                  <span>{inv.email} · {inv.role}</span>
                  <span className="font-mono text-slate-400">{formatTimestamp(inv.expiresAt).slice(0, 10)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Subscription Plan & Quotas</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Active plan: <span className="text-white font-mono">{org.planTier}</span> · Status:{' '}
              <span className="text-emerald-400 font-mono">{org.subscriptionStatus}</span> · Usage:{' '}
              <span className="font-mono tabular-nums">
                {identityCount}/{org.maxIdentities} identities, {providerCount}/{org.maxProviders} providers
              </span>
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">Plan</th>
                <th className="px-5 py-3 font-medium text-right">Price / mo</th>
                <th className="px-5 py-3 font-medium text-right">Identities</th>
                <th className="px-5 py-3 font-medium text-right">Providers</th>
                <th className="px-5 py-3 font-medium text-right">Sync cadence</th>
                <th className="px-5 py-3 font-medium text-right">Retention</th>
                <th className="px-5 py-3 font-medium text-right">Reports / mo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {plans.map((p) => {
                const isCurrent = p.tier === org.planTier;
                return (
                  <tr key={p.tier} className={isCurrent ? 'bg-blue-950/20' : ''}>
                    <td className="px-5 py-3">
                      <div className="font-semibold text-white">
                        {p.name} {isCurrent ? '· Current' : ''}
                      </div>
                      <div className="text-slate-400">{p.targetAudience}</div>
                    </td>
                    <td className="px-5 py-3 font-mono text-right tabular-nums text-white">
                      ${p.monthlyPriceUsd}
                    </td>
                    <td className="px-5 py-3 font-mono text-right tabular-nums text-slate-300">
                      {p.maxIdentities.toLocaleString()}
                    </td>
                    <td className="px-5 py-3 font-mono text-right tabular-nums text-slate-300">
                      {p.maxProviders}
                    </td>
                    <td className="px-5 py-3 font-mono text-right tabular-nums text-slate-300">
                      {p.syncIntervalMinutes} min
                    </td>
                    <td className="px-5 py-3 font-mono text-right tabular-nums text-slate-300">
                      {p.retentionDays} days
                    </td>
                    <td className="px-5 py-3 font-mono text-right tabular-nums text-slate-300">
                      {p.maxReportsPerMonth}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3 border-t border-slate-800 text-xs text-slate-400">
          Plan upgrades synchronize automatically via verified Stripe webhooks at <code className="font-mono text-slate-300">POST /api/billing/webhook</code>.
        </div>
      </div>
    </div>
  );
}
