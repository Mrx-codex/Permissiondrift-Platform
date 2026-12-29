import { useState } from 'react';
import { Search } from 'lucide-react';
import type { ApplicationRecord, GroupRecord, IdentityRecord } from '../types/domain';

interface InventoryViewProps {
  identities: IdentityRecord[];
  groups: GroupRecord[];
  applications: ApplicationRecord[];
}

export function InventoryView({ identities, groups, applications }: InventoryViewProps) {
  const [subTab, setSubTab] = useState<'identities' | 'groups' | 'applications'>('identities');
  const [search, setSearch] = useState('');
  const [onlyAdmins, setOnlyAdmins] = useState(false);

  const q = search.trim().toLowerCase();

  const filteredIdentities = identities.filter((i) => {
    if (onlyAdmins && !i.isAdmin) return false;
    if (!q) return true;
    return (
      i.displayName.toLowerCase().includes(q) ||
      i.email.toLowerCase().includes(q) ||
      i.provider.toLowerCase().includes(q) ||
      i.roles.some((r) => r.toLowerCase().includes(q))
    );
  });

  const filteredGroups = groups.filter(
    (g) =>
      !q ||
      g.displayName.toLowerCase().includes(q) ||
      (g.description || '').toLowerCase().includes(q),
  );

  const filteredApps = applications.filter(
    (a) =>
      !q ||
      a.displayName.toLowerCase().includes(q) ||
      a.accessPolicy.toLowerCase().includes(q),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-md">
          {(
            [
              ['identities', `Identities (${identities.length})`],
              ['groups', `Groups (${groups.length})`],
              ['applications', `Applications (${applications.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                subTab === id
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          {subTab === 'identities' && (
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyAdmins}
                onChange={(e) => setOnlyAdmins(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950"
              />
              Administrators only
            </label>
          )}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter inventory..."
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded-md text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 w-56"
            />
          </div>
        </div>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-x-auto">
        {subTab === 'identities' && (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Identity</th>
                <th className="px-4 py-3 font-medium">Provider</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Privilege</th>
                <th className="px-4 py-3 font-medium">Roles</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredIdentities.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No synchronized identities match your filter.
                  </td>
                </tr>
              ) : (
                filteredIdentities.map((i) => (
                  <tr key={i.id} className="hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-medium text-white">{i.displayName}</div>
                      <div className="text-slate-400">{i.email || i.externalId}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-300">{i.provider}</td>
                    <td className="px-4 py-3 text-slate-300">{i.principalType}</td>
                    <td className={`px-4 py-3 font-mono ${i.isAdmin ? 'text-amber-400' : 'text-slate-300'}`}>
                      {i.privilegeLevel}
                    </td>
                    <td className="px-4 py-3 text-slate-300 max-w-xs truncate">
                      {i.roles.length > 0 ? i.roles.join(', ') : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-300">{i.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {subTab === 'groups' && (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Group</th>
                <th className="px-4 py-3 font-medium">Provider</th>
                <th className="px-4 py-3 font-medium text-right">Members</th>
                <th className="px-4 py-3 font-medium">Classification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredGroups.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    No synchronized groups found.
                  </td>
                </tr>
              ) : (
                filteredGroups.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-medium text-white">{g.displayName}</div>
                      {g.description && <div className="text-slate-400 truncate max-w-md">{g.description}</div>}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-300">{g.provider}</td>
                    <td className="px-4 py-3 font-mono text-right tabular-nums text-slate-200">
                      {g.memberCount}
                    </td>
                    <td className={`px-4 py-3 font-mono ${g.isPrivileged ? 'text-amber-400' : 'text-slate-400'}`}>
                      {g.isPrivileged ? 'PRIVILEGED' : 'STANDARD'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {subTab === 'applications' && (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Application</th>
                <th className="px-4 py-3 font-medium">Provider</th>
                <th className="px-4 py-3 font-medium">Access Policy</th>
                <th className="px-4 py-3 font-medium">Security Restrictions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredApps.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    No synchronized applications found.
                  </td>
                </tr>
              ) : (
                filteredApps.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-medium text-white">{a.displayName}</td>
                    <td className="px-4 py-3 font-mono text-slate-300">{a.provider}</td>
                    <td className="px-4 py-3 text-slate-300">{a.accessPolicy}</td>
                    <td className="px-4 py-3 text-slate-400">{a.securityRestrictions || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
