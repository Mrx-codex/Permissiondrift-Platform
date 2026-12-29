import { useState, type FormEvent } from 'react';

interface OrgSetupProps {
  userEmail: string;
  onCreateOrg: (name: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  isSubmitting: boolean;
  error: string | null;
}

export function OrgSetup({ userEmail, onCreateOrg, onSignOut, isSubmitting, error }: OrgSetupProps) {
  const [name, setName] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return;
    await onCreateOrg(name.trim());
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-lg p-8">
        <div className="text-xs font-medium text-slate-400">PermissionDrift · Tenant Provisioning</div>
        <h1 className="mt-2 text-xl font-semibold text-white">Create your first organization</h1>
        <p className="mt-2 text-sm text-slate-400 leading-relaxed">
          Each organization provides strictly isolated identity inventories, permission snapshots, configurable risk rules, and immutable audit logs.
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
          <div>
            <label htmlFor="org-name" className="block text-xs font-medium text-slate-300 mb-1.5">
              Organization name
            </label>
            <input
              id="org-name"
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Acme Security Corp"
              className="w-full px-3 py-2 text-sm bg-slate-950 border border-slate-700 rounded-md text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-400 bg-red-950/40 border border-red-900/60 rounded-md px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting || name.trim().length < 2}
            className="w-full py-2 px-4 text-sm font-medium bg-blue-600 text-white rounded-md hover:bg-blue-500 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {isSubmitting ? 'Creating organization...' : 'Create organization'}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <span className="truncate">{userEmail}</span>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="text-slate-300 hover:text-white transition-colors whitespace-nowrap ml-3 cursor-pointer"
          >
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
