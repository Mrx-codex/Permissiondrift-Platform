import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Activity,
  Bell,
  Building2,
  FileBarChart2,
  GitCompareArrows,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AdminPortalView } from './components/AdminPortalView';
import { AlertsView } from './components/AlertsView';
import { AuditJobsView } from './components/AuditJobsView';
import { AuthGate } from './components/AuthGate';
import { ChangesFindingsView } from './components/ChangesFindingsView';
import { IntegrationsView } from './components/IntegrationsView';
import { InventoryView } from './components/InventoryView';
import { OrgSetup } from './components/OrgSetup';
import { OverviewView } from './components/OverviewView';
import { ReportsView } from './components/ReportsView';
import { RulesView } from './components/RulesView';
import { TeamBillingView } from './components/TeamBillingView';
import {
  auth,
  authFetch,
  signInWithGoogle,
  signOutUser,
  testFirestoreConnection,
} from './lib/firebase';
import {
  createOrganizationWithOwner,
  ensureUserProfile,
  getOrganization,
  listUserOrgRefs,
  loadOrgWorkspaceData,
  updateUserActiveOrg,
} from './lib/repository';
import type {
  AlertRecord,
  ApplicationRecord,
  AuditEvent,
  GroupRecord,
  IdentityRecord,
  Invitation,
  JobRun,
  NotificationRecord,
  Organization,
  OrganizationMembership,
  PermissionChange,
  PermissionSnapshot,
  ProviderIntegration,
  ReportExport,
  RiskRule,
  Role,
  SecurityFinding,
  SuppressionPolicy,
  UserOrgRef,
} from './types/domain';

type WorkspaceTab =
  | 'overview'
  | 'inventory'
  | 'integrations'
  | 'changes'
  | 'alerts'
  | 'rules'
  | 'reports'
  | 'audit'
  | 'team'
  | 'admin';

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'inventory', label: 'Inventory', icon: Users },
  { id: 'integrations', label: 'Integrations', icon: Link2 },
  { id: 'changes', label: 'Changes & Findings', icon: GitCompareArrows },
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'rules', label: 'Risk Rules', icon: SlidersHorizontal },
  { id: 'reports', label: 'Reports', icon: FileBarChart2 },
  { id: 'audit', label: 'Audit & Jobs', icon: Activity },
  { id: 'team', label: 'Team & Billing', icon: Building2 },
];

interface WorkspaceDataState {
  memberships: OrganizationMembership[];
  invitations: Invitation[];
  integrations: ProviderIntegration[];
  identities: IdentityRecord[];
  groups: GroupRecord[];
  applications: ApplicationRecord[];
  snapshots: PermissionSnapshot[];
  changes: PermissionChange[];
  riskRules: RiskRule[];
  findings: SecurityFinding[];
  alerts: AlertRecord[];
  suppressionPolicies: SuppressionPolicy[];
  notifications: NotificationRecord[];
  auditEvents: AuditEvent[];
  jobs: JobRun[];
  reports: ReportExport[];
}

const EMPTY_WORKSPACE: WorkspaceDataState = {
  memberships: [],
  invitations: [],
  integrations: [],
  identities: [],
  groups: [],
  applications: [],
  snapshots: [],
  changes: [],
  riskRules: [],
  findings: [],
  alerts: [],
  suppressionPolicies: [],
  notifications: [],
  auditEvents: [],
  jobs: [],
  reports: [],
};

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [orgRefs, setOrgRefs] = useState<UserOrgRef[]>([]);
  const [activeOrg, setActiveOrg] = useState<Organization | null>(null);
  const [userRole, setUserRole] = useState<Role>('READ_ONLY');
  const [loadingOrgs, setLoadingOrgs] = useState(false);
  const [creatingOrg, setCreatingOrg] = useState(false);
  const [orgError, setOrgError] = useState<string | null>(null);

  const [workspace, setWorkspace] = useState<WorkspaceDataState>(EMPTY_WORKSPACE);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showNewOrgForm, setShowNewOrgForm] = useState(false);
  const [newOrgName, setNewOrgName] = useState('');

  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (signedInUser) => {
      setUser(signedInUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const refreshWorkspace = useCallback(async (orgId: string) => {
    setLoadingData(true);
    setDataError(null);
    try {
      const data = await loadOrgWorkspaceData(orgId);
      setWorkspace(data);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to load workspace data.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setOrgRefs([]);
      setActiveOrg(null);
      setIsPlatformAdmin(false);
      setWorkspace(EMPTY_WORKSPACE);
      return;
    }

    let cancelled = false;
    setLoadingOrgs(true);
    setOrgError(null);

    Promise.all([
      ensureUserProfile(user),
      listUserOrgRefs(user.uid),
      authFetch('/api/auth/me')
        .then((r) => (r.ok ? (r.json() as Promise<{ isPlatformAdmin: boolean }>) : { isPlatformAdmin: false }))
        .catch(() => ({ isPlatformAdmin: false })),
    ])
      .then(async ([profile, refs, me]) => {
        if (cancelled) return;
        setIsPlatformAdmin(Boolean(me.isPlatformAdmin));
        setOrgRefs(refs);
        if (refs.length > 0) {
          const targetRef = refs.find((r) => r.orgId === profile.activeOrgId) || refs[0];
          const org = await getOrganization(targetRef.orgId);
          if (!cancelled && org) {
            setActiveOrg(org);
            setUserRole(targetRef.role);
            await refreshWorkspace(org.id);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setOrgError(err instanceof Error ? err.message : 'Failed to initialize user workspace.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingOrgs(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user, refreshWorkspace]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthNotice(
        err instanceof Error
          ? err.message
          : 'Sign-in was cancelled or blocked. Allow popups and try again.',
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleCreateOrg = async (name: string) => {
    if (!user) return;
    setCreatingOrg(true);
    setOrgError(null);
    try {
      const org = await createOrganizationWithOwner({ user, name });
      const refs = await listUserOrgRefs(user.uid);
      setOrgRefs(refs);
      setActiveOrg(org);
      setUserRole('OWNER');
      setShowNewOrgForm(false);
      setNewOrgName('');
      await refreshWorkspace(org.id);
    } catch (err) {
      setOrgError(err instanceof Error ? err.message : 'Failed to create organization.');
    } finally {
      setCreatingOrg(false);
    }
  };

  const handleSwitchOrg = async (orgId: string) => {
    if (!user) return;
    const ref = orgRefs.find((r) => r.orgId === orgId);
    if (!ref) return;
    const org = await getOrganization(orgId);
    if (!org) return;
    setActiveOrg(org);
    setUserRole(ref.role);
    await updateUserActiveOrg(user.uid, orgId);
    await refreshWorkspace(orgId);
  };

  const handleNewOrgSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (newOrgName.trim().length < 2) return;
    await handleCreateOrg(newOrgName.trim());
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-400 flex items-center justify-center text-sm">
        Initializing PermissionDrift...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        onSignIn={handleSignIn}
        isSigningIn={isSigningIn}
        notice={authNotice}
      />
    );
  }

  if (loadingOrgs) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-400 flex items-center justify-center text-sm">
        Loading organization workspace...
      </div>
    );
  }

  if (!activeOrg) {
    return (
      <OrgSetup
        userEmail={user.email || ''}
        onCreateOrg={handleCreateOrg}
        onSignOut={signOutUser}
        isSubmitting={creatingOrg}
        error={orgError}
      />
    );
  }

  const isAdminOrOwner = userRole === 'OWNER' || userRole === 'ADMIN';
  const isAnalystOrAbove = isAdminOrOwner || userRole === 'ANALYST';
  const canExportReports = isAnalystOrAbove || userRole === 'AUDITOR';

  const currentNavLabel =
    activeTab === 'admin'
      ? 'Platform Admin'
      : NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Overview';

  const openAlertsCount = workspace.alerts.filter(
    (a) => a.status === 'OPEN' || a.status === 'ESCALATED',
  ).length;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex">
      {/* Sidebar (Desktop) */}
      <aside className="hidden lg:flex w-60 shrink-0 bg-slate-900/70 border-r border-slate-800 flex-col">
        <div className="px-5 py-4 border-b border-slate-800">
          <div className="text-base font-semibold tracking-tight text-white">PermissionDrift</div>
          <div className="mt-1 text-xs text-slate-400 truncate">{activeOrg.name}</div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'alerts' && openAlertsCount > 0 && (
                  <span className="font-mono text-[11px] tabular-nums text-amber-400">
                    {openAlertsCount}
                  </span>
                )}
              </button>
            );
          })}

          {isPlatformAdmin && (
            <div className="pt-4 mt-4 border-t border-slate-800">
              <div className="px-3 mb-1.5 text-[11px] text-slate-500">Administration</div>
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  activeTab === 'admin'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                }`}
              >
                <Shield className="w-4 h-4 shrink-0" />
                <span>Platform Admin</span>
              </button>
            </div>
          )}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="text-xs">
            <div className="text-slate-200 font-medium truncate">{user.displayName || user.email}</div>
            <div className="text-slate-500 truncate">
              {userRole} · {activeOrg.planTier}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-slate-400 hover:text-white border border-slate-800 rounded-md hover:bg-slate-800/60 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative z-10 w-64 bg-slate-900 border-r border-slate-800 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <span className="text-base font-semibold text-white">PermissionDrift</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium ${
                      activeTab === item.id ? 'bg-slate-800 text-white' : 'text-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              {isPlatformAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('admin');
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium mt-3 border-t border-slate-800 pt-3 ${
                    activeTab === 'admin' ? 'text-white' : 'text-slate-400'
                  }`}
                >
                  <Shield className="w-4 h-4" />
                  <span>Platform Admin</span>
                </button>
              )}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 px-5 border-b border-slate-800 flex items-center justify-between gap-4 shrink-0 bg-slate-950/90 backdrop-blur">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden text-slate-400 hover:text-white p-1"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-400 truncate">
              <span className="hidden sm:inline">{activeOrg.name}</span>
              <span className="hidden sm:inline text-slate-600">/</span>
              <span className="text-sm font-semibold text-white truncate">{currentNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {orgRefs.length > 0 && (
              <select
                value={activeOrg.id}
                onChange={(e) => void handleSwitchOrg(e.target.value)}
                aria-label="Switch organization"
                className="px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-800 rounded-md text-slate-200 max-w-[180px]"
              >
                {orgRefs.map((r) => (
                  <option key={r.orgId} value={r.orgId}>
                    {r.orgName}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setShowNewOrgForm((v) => !v)}
              className="px-3 py-1.5 text-xs font-medium bg-slate-900 border border-slate-700 text-slate-200 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              New Org
            </button>
          </div>
        </header>

        {showNewOrgForm && (
          <form
            onSubmit={(e) => void handleNewOrgSubmit(e)}
            className="px-5 py-3 border-b border-slate-800 bg-slate-900 flex flex-wrap items-center gap-3"
          >
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={newOrgName}
              onChange={(e) => setNewOrgName(e.target.value)}
              placeholder="New organization name"
              className="px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-md text-white w-64"
            />
            <button
              type="submit"
              disabled={creatingOrg}
              className="px-3 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-md hover:bg-blue-500 cursor-pointer"
            >
              {creatingOrg ? 'Creating...' : 'Create'}
            </button>
            <button
              type="button"
              onClick={() => setShowNewOrgForm(false)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </form>
        )}

        <main className="flex-1 p-6 lg:p-8 overflow-y-auto max-w-[1440px] w-full">
          {dataError && (
            <div className="mb-6 flex items-center gap-2 text-xs text-red-300 bg-red-950/30 border border-red-900/60 rounded-md px-4 py-3">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span className="break-words">{dataError}</span>
            </div>
          )}

          {loadingData ? (
            <div className="space-y-4">
              <div className="h-24 bg-slate-900/80 border border-slate-800 rounded-lg animate-pulse" />
              <div className="h-64 bg-slate-900/80 border border-slate-800 rounded-lg animate-pulse" />
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewView
                  identities={workspace.identities}
                  changes={workspace.changes}
                  findings={workspace.findings}
                  alerts={workspace.alerts}
                  integrations={workspace.integrations}
                  snapshots={workspace.snapshots}
                  onNavigate={(tab) => setActiveTab(tab as WorkspaceTab)}
                />
              )}
              {activeTab === 'inventory' && (
                <InventoryView
                  identities={workspace.identities}
                  groups={workspace.groups}
                  applications={workspace.applications}
                />
              )}
              {activeTab === 'integrations' && (
                <IntegrationsView
                  orgId={activeOrg.id}
                  user={user}
                  canManage={isAdminOrOwner}
                  integrations={workspace.integrations}
                  riskRules={workspace.riskRules}
                  maxProviders={activeOrg.maxProviders}
                  onRefresh={() => refreshWorkspace(activeOrg.id)}
                />
              )}
              {activeTab === 'changes' && (
                <ChangesFindingsView
                  changes={workspace.changes}
                  findings={workspace.findings}
                />
              )}
              {activeTab === 'alerts' && (
                <AlertsView
                  orgId={activeOrg.id}
                  user={user}
                  canTriage={isAnalystOrAbove}
                  canManagePolicies={isAdminOrOwner}
                  alerts={workspace.alerts}
                  policies={workspace.suppressionPolicies}
                  notifications={workspace.notifications}
                  onRefresh={() => refreshWorkspace(activeOrg.id)}
                />
              )}
              {activeTab === 'rules' && (
                <RulesView
                  orgId={activeOrg.id}
                  user={user}
                  canManage={isAdminOrOwner}
                  rules={workspace.riskRules}
                  onRefresh={() => refreshWorkspace(activeOrg.id)}
                />
              )}
              {activeTab === 'reports' && (
                <ReportsView
                  org={activeOrg}
                  user={user}
                  canExport={canExportReports}
                  identities={workspace.identities}
                  changes={workspace.changes}
                  findings={workspace.findings}
                  alerts={workspace.alerts}
                  reports={workspace.reports}
                  onRefresh={() => refreshWorkspace(activeOrg.id)}
                />
              )}
              {activeTab === 'audit' && (
                <AuditJobsView
                  auditEvents={workspace.auditEvents}
                  jobs={workspace.jobs}
                />
              )}
              {activeTab === 'team' && (
                <TeamBillingView
                  org={activeOrg}
                  user={user}
                  canManage={isAdminOrOwner}
                  memberships={workspace.memberships}
                  invitations={workspace.invitations}
                  identityCount={workspace.identities.length}
                  providerCount={workspace.integrations.length}
                  onRefresh={() => refreshWorkspace(activeOrg.id)}
                />
              )}
              {activeTab === 'admin' && isPlatformAdmin && <AdminPortalView />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
