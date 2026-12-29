import { useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { createRiskRule, toggleRiskRule } from '../lib/repository';
import type { ChangeType, RiskRule, Severity } from '../types/domain';

interface RulesViewProps {
  orgId: string;
  user: User;
  canManage: boolean;
  rules: RiskRule[];
  onRefresh: () => Promise<void>;
}

export function RulesView({ orgId, user, canManage, rules, onRefresh }: RulesViewProps) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [changeType, setChangeType] = useState<ChangeType>('ELEVATED_PRIVILEGES');
  const [severity, setSeverity] = useState<Severity>('HIGH');
  const [matchPrivilegedOnly, setMatchPrivilegedOnly] = useState(false);
  const [matchServiceAccounts, setMatchServiceAccounts] = useState(false);
  const [recommendedAction, setRecommendedAction] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) return;
    await createRiskRule({
      orgId,
      user,
      rule: {
        code,
        name,
        description,
        changeType,
        severity,
        matchPrivilegedOnly,
        matchServiceAccounts,
        recommendedAction: recommendedAction || 'Verify change ticket and least-privilege justification.',
      },
    });
    setCode('');
    setName('');
    setDescription('');
    setRecommendedAction('');
    setFeedback('Risk rule saved.');
    await onRefresh();
  };

  const handleToggle = async (rule: RiskRule) => {
    await toggleRiskRule({ orgId, ruleId: rule.id, enabled: !rule.enabled, user });
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {canManage && (
        <form onSubmit={(e) => void handleCreate(e)} className="bg-slate-900 border border-slate-800 rounded-lg p-5 space-y-4">
          <div className="text-sm font-semibold text-white">Create Detection Rule</div>
          <div className="grid md:grid-cols-4 gap-3">
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Rule code (e.g. PD-CUSTOM-01)"
              className="px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700 rounded-md text-white placeholder-slate-500"
            />
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Rule name"
              className="px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-md text-white placeholder-slate-500"
            />
            <select
              value={changeType}
              onChange={(e) => setChangeType(e.target.value as ChangeType)}
              className="px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-md text-white"
            >
              <option value="ADMIN_ASSIGNMENT">ADMIN_ASSIGNMENT</option>
              <option value="ELEVATED_PRIVILEGES">ELEVATED_PRIVILEGES</option>
              <option value="NEW_ACCESS">NEW_ACCESS</option>
              <option value="REMOVED_ACCESS">REMOVED_ACCESS</option>
              <option value="GROUP_MEMBERSHIP_CHANGE">GROUP_MEMBERSHIP_CHANGE</option>
              <option value="TEMPORARY_EXPIRATION">TEMPORARY_EXPIRATION</option>
              <option value="UNEXPECTED_PERSISTENCE">UNEXPECTED_PERSISTENCE</option>
            </select>
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as Severity)}
              className="px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-md text-white"
            >
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="LOW">LOW</option>
            </select>
          </div>
          <div className="grid md:grid-cols-2 gap-3">
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Rule description"
              className="px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-md text-white placeholder-slate-500"
            />
            <input
              type="text"
              value={recommendedAction}
              onChange={(e) => setRecommendedAction(e.target.value)}
              placeholder="Recommended remediation action"
              className="px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-md text-white placeholder-slate-500"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-5 text-xs text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={matchPrivilegedOnly}
                  onChange={(e) => setMatchPrivilegedOnly(e.target.checked)}
                />
                Privileged resources only
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={matchServiceAccounts}
                  onChange={(e) => setMatchServiceAccounts(e.target.checked)}
                />
                Service accounts only
              </label>
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-md hover:bg-blue-500 cursor-pointer"
            >
              Add Rule
            </button>
          </div>
          {feedback && <div className="text-xs text-emerald-400">{feedback}</div>}
        </form>
      )}

      <div className="bg-slate-900 border border-slate-800 rounded-lg divide-y divide-slate-800">
        {rules.map((rule) => (
          <div key={rule.id} className="p-5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono text-white font-semibold">{rule.code}</span>
                <span className="text-slate-600">·</span>
                <span className="text-sm font-medium text-white">{rule.name}</span>
                <span className="text-slate-600">·</span>
                <span
                  className={`font-mono ${
                    rule.severity === 'CRITICAL' || rule.severity === 'HIGH'
                      ? 'text-red-400'
                      : 'text-amber-400'
                  }`}
                >
                  {rule.severity}
                </span>
                <span className="text-slate-600">·</span>
                <span className="font-mono text-slate-400">{rule.changeType}</span>
              </div>
              <div className="mt-1 text-xs text-slate-400">{rule.description}</div>
              <div className="mt-1 text-xs text-slate-500">
                Action: {rule.recommendedAction}
                {rule.matchPrivilegedOnly ? ' · Privileged only' : ''}
                {rule.matchServiceAccounts ? ' · Service accounts only' : ''}
              </div>
            </div>
            {canManage && (
              <button
                type="button"
                onClick={() => void handleToggle(rule)}
                className={`px-3 py-1.5 text-xs font-mono rounded border cursor-pointer shrink-0 ${
                  rule.enabled
                    ? 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
                    : 'bg-slate-950 border-slate-700 text-slate-400'
                }`}
              >
                {rule.enabled ? 'ENABLED' : 'DISABLED'}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
