import React, {useCallback, useEffect, useMemo, useState} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  Activity,
  Building2,
  CreditCard,
  Edit3,
  ExternalLink,
  Eye,
  LayoutDashboard,
  Menu,
  Search,
  Settings,
  ShieldAlert,
  User,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import {useI18n} from '../i18n/I18nContext.tsx';
import {authFetch} from '../lib/firebase.ts';
import {parseJsonOrUnavailable} from '../lib/apiClient.ts';
import {
  fetchAllPlatformUsers,
  fetchAllTenants,
  fetchPlatformAuditLogs,
  fetchPlatformSettings,
  fetchTenantAuditLogs,
  fetchTenantMembers,
  getLocalizedTenantName,
  logSupportAccessGrant,
  provisionMadrasaTenant,
  savePlatformSettings,
  toggleUserAccountStatus,
  updateTenantAdminFields,
} from '../services/firestoreService.ts';
import {
  fetchAllTenantSubscriptions,
  upsertTenantSubscription,
} from '../services/financeService.ts';
import type {
  AuditLog,
  InstitutionType,
  PlanTier,
  PlatformSettings,
  Tenant,
  TenantMembership,
  TenantStatus,
  TenantSubscription,
  UserProfile,
} from '../types/madrasa.ts';
import {
  ErrorBanner,
  LanguageSwitcher,
  TableSkeleton,
} from './UIPrimitives.tsx';
import {PWAInstallButton} from './PWAInstallButton.tsx';

type PlatformTab = 'dashboard' | 'tenants' | 'subscriptions' | 'users' | 'settings';

interface SecurityEventItem {
  id: string;
  eventType: string;
  actorEmail: string;
  actorUid?: string;
  tenantId?: string;
  summary: string;
  createdAt: string;
}

interface SystemHealthInfo {
  ok: boolean;
  service: string;
  databaseIdentifier: string;
  uptimeSeconds: number;
  memoryUsageMb: number;
  nodeVersion: string;
  securityEventsCount: number;
  timestamp: string;
}

interface PlatformAdminProps {
  fbUser: FirebaseUser;
  onSwitchToMadrasa: () => void;
  onOpenProfile?: () => void;
  onVisitPublicSite: (slug: string) => void;
  onSignOut: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

function formatFirestoreDate(value: unknown): string {
  if (!value) return '—';
  if (typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString();
  }
  if (typeof value === 'object' && value !== null) {
    const maybe = value as {toDate?: () => Date; seconds?: number};
    if (typeof maybe.toDate === 'function') {
      return maybe.toDate().toLocaleDateString();
    }
    if (typeof maybe.seconds === 'number') {
      return new Date(maybe.seconds * 1000).toLocaleDateString();
    }
  }
  return '—';
}

export const PlatformAdmin: React.FC<PlatformAdminProps> = ({
  fbUser,
  onSwitchToMadrasa,
  onOpenProfile,
  onVisitPublicSite,
  onSignOut,
  onNotify,
}) => {
  const {t, locale} = useI18n();
  const [activeTab, setActiveTab] = useState<PlatformTab>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [securityEvents, setSecurityEvents] = useState<SecurityEventItem[]>([]);
  const [subscriptions, setSubscriptions] = useState<Record<string, TenantSubscription>>({});
  const [systemHealth, setSystemHealth] = useState<SystemHealthInfo | null>(null);
  const [savingSubTenantId, setSavingSubTenantId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [userSearch, setUserSearch] = useState('');

  // Platform settings
  const [platformName, setPlatformName] = useState('MadrasaOS');
  const [allowSelfRegistration, setAllowSelfRegistration] = useState(true);
  const [defaultPlan, setDefaultPlan] = useState<PlanTier>('free');
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [supportEmail, setSupportEmail] = useState('support@madrasaos.bd');
  const [savingSettings, setSavingSettings] = useState(false);

  // Quick create tenant state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newNameEn, setNewNameEn] = useState('');
  const [newNameBn, setNewNameBn] = useState('');
  const [newNameAr, setNewNameAr] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [newDistrict, setNewDistrict] = useState('Dhaka');
  const [newUpazila, setNewUpazila] = useState('');
  const [newInstitutionType, setNewInstitutionType] = useState<InstitutionType>('qawmi_kitab');
  const [creating, setCreating] = useState(false);

  // Edit tenant state
  const [editingTenant, setEditingTenant] = useState<Tenant | null>(null);
  const [editNameEn, setEditNameEn] = useState('');
  const [editNameBn, setEditNameBn] = useState('');
  const [editNameAr, setEditNameAr] = useState('');
  const [editDistrict, setEditDistrict] = useState('');
  const [editUpazila, setEditUpazila] = useState('');
  const [editType, setEditType] = useState<InstitutionType>('qawmi_kitab');
  const [editCustomDomain, setEditCustomDomain] = useState('');
  const [editPlanTier, setEditPlanTier] = useState<PlanTier>('free');
  const [editStatus, setEditStatus] = useState<TenantStatus>('active');
  const [savingEdit, setSavingEdit] = useState(false);

  // Audit-logged support access state
  const [supportModalTenant, setSupportModalTenant] = useState<Tenant | null>(null);
  const [supportReason, setSupportReason] = useState('');
  const [supportSubmitting, setSupportSubmitting] = useState(false);
  const [supportSession, setSupportSession] = useState<{
    tenant: Tenant;
    members: TenantMembership[];
    logs: AuditLog[];
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tList, uList, logs, pSettings, subsList, secRes, healthRes] = await Promise.all([
        fetchAllTenants(),
        fetchAllPlatformUsers(),
        fetchPlatformAuditLogs(),
        fetchPlatformSettings(),
        fetchAllTenantSubscriptions().catch(() => [] as TenantSubscription[]),
        authFetch('/api/audit/security-events').catch(() => null),
        fetch('/api/health').catch(() => null),
      ]);
      setTenants(tList);
      setUsers(uList);
      setAuditLogs(logs);
      const subsMap: Record<string, TenantSubscription> = {};
      for (const s of subsList) {
        subsMap[s.tenantId] = s;
      }
      setSubscriptions(subsMap);

      if (pSettings) {
        setPlatformName(pSettings.platformName);
        setAllowSelfRegistration(pSettings.allowSelfRegistration);
        setDefaultPlan(pSettings.defaultPlan);
        setMaintenanceMode(pSettings.maintenanceMode);
        if (pSettings.supportEmail) setSupportEmail(pSettings.supportEmail);
      }
      if (secRes && secRes.ok) {
        const parsed = await parseJsonOrUnavailable<{events?: SecurityEventItem[]}>(secRes);
        if (parsed.available) {
          setSecurityEvents(parsed.data?.events ?? []);
        }
      }
      if (healthRes && healthRes.ok) {
        const parsed = await parseJsonOrUnavailable<SystemHealthInfo>(healthRes);
        if (parsed.available && parsed.data) {
          setSystemHealth(parsed.data);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load platform administration data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredTenants = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tenants;
    return tenants.filter(
      (item) =>
        item.nameEn.toLowerCase().includes(q) ||
        item.nameBn.toLowerCase().includes(q) ||
        item.slug.toLowerCase().includes(q) ||
        (item.district ?? '').toLowerCase().includes(q) ||
        (item.upazila ?? '').toLowerCase().includes(q),
    );
  }, [tenants, search]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q),
    );
  }, [users, userSearch]);

  const handlePlanChange = async (tenantId: string, planTier: PlanTier) => {
    try {
      const existingSub = subscriptions[tenantId];
      await upsertTenantSubscription(
        tenantId,
        {
          planId: planTier,
          status: existingSub?.status ?? 'active',
          billingCycle: existingSub?.billingCycle ?? 'monthly',
        },
        fbUser,
      );
      setTenants((prev) => prev.map((x) => (x.id === tenantId ? {...x, planTier} : x)));
      setSubscriptions((prev) => ({
        ...prev,
        [tenantId]: {
          ...(prev[tenantId] || {
            id: tenantId,
            tenantId,
            status: 'active',
            billingCycle: 'monthly',
            updatedBy: fbUser.uid,
          }),
          planId: planTier,
        },
      }));
      onNotify('success', 'Subscription tier updated.');
    } catch {
      onNotify('error', 'Failed to update subscription tier.');
    }
  };

  const handleSaveSubscriptionRow = async (
    tenant: Tenant,
    planId: PlanTier,
    status: TenantSubscription['status'],
    billingCycle: TenantSubscription['billingCycle'],
  ) => {
    setSavingSubTenantId(tenant.id);
    try {
      const updated = await upsertTenantSubscription(
        tenant.id,
        {planId, status, billingCycle},
        fbUser,
      );
      setTenants((prev) => prev.map((x) => (x.id === tenant.id ? {...x, planTier: planId} : x)));
      setSubscriptions((prev) => ({...prev, [tenant.id]: updated}));
      onNotify('success', `Subscription saved for ${tenant.nameEn}.`);
    } catch {
      onNotify('error', 'Failed to update tenant subscription.');
    } finally {
      setSavingSubTenantId(null);
    }
  };

  const handleStatusChange = async (tenantId: string, status: TenantStatus) => {
    try {
      await updateTenantAdminFields(tenantId, {status}, fbUser);
      setTenants((prev) => prev.map((x) => (x.id === tenantId ? {...x, status} : x)));
      onNotify('success', `Tenant status changed to ${status}.`);
    } catch {
      onNotify('error', 'Failed to update tenant status.');
    }
  };

  const openEditTenant = (tenant: Tenant) => {
    setEditingTenant(tenant);
    setEditNameEn(tenant.nameEn);
    setEditNameBn(tenant.nameBn);
    setEditNameAr(tenant.nameAr);
    setEditDistrict(tenant.district || '');
    setEditUpazila(tenant.upazila || '');
    setEditType(tenant.institutionType || 'qawmi_kitab');
    setEditCustomDomain(tenant.customDomain || '');
    setEditPlanTier(tenant.planTier);
    setEditStatus(tenant.status);
  };

  const handleSaveTenantEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTenant) return;
    setSavingEdit(true);
    try {
      const updates: Partial<Tenant> = {
        nameEn: editNameEn.trim(),
        nameBn: editNameBn.trim(),
        nameAr: editNameAr.trim(),
        district: editDistrict.trim(),
        upazila: editUpazila.trim(),
        institutionType: editType,
        customDomain: editCustomDomain.trim().toLowerCase(),
        planTier: editPlanTier,
        status: editStatus,
      };
      await updateTenantAdminFields(editingTenant.id, updates, fbUser);
      setTenants((prev) =>
        prev.map((x) => (x.id === editingTenant.id ? {...x, ...updates} : x)),
      );
      setEditingTenant(null);
      onNotify('success', 'Tenant details updated and audited.');
      await loadData();
    } catch {
      onNotify('error', 'Failed to update tenant details.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmSupportAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportModalTenant || supportReason.trim().length < 5) {
      onNotify('error', 'Enter a clear support justification (at least 5 characters).');
      return;
    }
    setSupportSubmitting(true);
    try {
      await logSupportAccessGrant({
        fbUser,
        tenant: supportModalTenant,
        reason: supportReason.trim(),
      });
      const [members, logs] = await Promise.all([
        fetchTenantMembers(supportModalTenant.id).catch(() => []),
        fetchTenantAuditLogs(supportModalTenant.id).catch(() => []),
      ]);
      setSupportSession({
        tenant: supportModalTenant,
        members,
        logs,
      });
      setSupportModalTenant(null);
      setSupportReason('');
      onNotify('success', 'Audit-logged support inspection session started.');
      await loadData();
    } catch {
      onNotify('error', 'Unable to open support access session.');
    } finally {
      setSupportSubmitting(false);
    }
  };

  const handleToggleUserStatus = async (u: UserProfile) => {
    if (u.uid === fbUser.uid) {
      onNotify('error', 'You cannot disable your own active Super Admin account.');
      return;
    }
    const nextStatus = u.status === 'disabled' ? 'active' : 'disabled';
    try {
      await toggleUserAccountStatus(u.uid, u.email, nextStatus, fbUser);
      setUsers((prev) =>
        prev.map((x) => (x.uid === u.uid ? {...x, status: nextStatus} : x)),
      );
      onNotify('success', `User ${u.email} marked ${nextStatus}.`);
    } catch {
      onNotify('error', 'Failed to update user account status.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const payload: Omit<PlatformSettings, 'id' | 'updatedAt' | 'updatedBy'> = {
        platformName: platformName.trim() || 'MadrasaOS',
        allowSelfRegistration,
        defaultPlan,
        maintenanceMode,
        supportEmail: supportEmail.trim(),
      };
      await savePlatformSettings(fbUser, payload);
      onNotify('success', 'Platform settings saved.');
    } catch {
      onNotify('error', 'Failed to save platform settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleQuickCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNameEn.trim() || !newNameBn.trim() || !newNameAr.trim() || newSlug.trim().length < 3) {
      onNotify('error', 'All multilingual names and a valid slug are required.');
      return;
    }
    setCreating(true);
    try {
      await provisionMadrasaTenant({
        fbUser,
        nameEn: newNameEn,
        nameBn: newNameBn,
        nameAr: newNameAr,
        slug: newSlug,
        institutionType: newInstitutionType,
        district: newDistrict,
        upazila: newUpazila,
        boardAffiliation: 'Befaqul Madarisil Arabia Bangladesh',
        establishedYear: 2024,
        email: fbUser.email || '',
        phone: '+880',
        address: newUpazila ? `${newUpazila}, ${newDistrict}` : newDistrict,
        motto: 'Ilm, Amal, and Khidmat',
        defaultLocale: locale,
      });
      setShowCreateForm(false);
      setNewNameEn('');
      setNewNameBn('');
      setNewNameAr('');
      setNewSlug('');
      setNewUpazila('');
      onNotify('success', 'New madrasa tenant provisioned.');
      await loadData();
    } catch {
      onNotify('error', 'Failed to provision madrasa tenant.');
    } finally {
      setCreating(false);
    }
  };

  const navItems: {id: PlatformTab; label: string; icon: React.ReactNode}[] = [
    {id: 'dashboard', label: t('pfDashboard'), icon: <LayoutDashboard className="h-4 w-4" />},
    {id: 'tenants', label: t('pfTenants'), icon: <Building2 className="h-4 w-4" />},
    {id: 'subscriptions', label: t('pfSubscriptions'), icon: <CreditCard className="h-4 w-4" />},
    {id: 'users', label: t('pfUsers'), icon: <Users className="h-4 w-4" />},
    {id: 'settings', label: t('pfSettings'), icon: <Settings className="h-4 w-4" />},
  ];

  const activeCount = tenants.filter((x) => x.status === 'active').length;
  const inactiveCount = tenants.length - activeCount;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-e border-slate-200 bg-white">
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
          <span className="text-base font-bold tracking-tight text-emerald-950">
            {t('brandName')}
          </span>
          <span className="text-xs font-medium text-slate-500">Super Admin</span>
        </div>

        <div className="p-4 flex-1 space-y-1">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                activeTab === item.id
                  ? 'bg-emerald-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </div>

        <div className="p-4 border-t border-slate-200 space-y-2">
          <button
            type="button"
            onClick={onSwitchToMadrasa}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 text-start"
          >
            {t('madrasaAdmin')}
          </button>
          {onOpenProfile && (
            <button
              type="button"
              onClick={onOpenProfile}
              className="w-full flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 text-start"
            >
              <User className="h-3.5 w-3.5" />
              <span>{t('userProfile')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="w-full rounded-lg px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 text-start"
          >
            {t('signOut')}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-64 bg-white h-full flex flex-col border-e border-slate-200">
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200">
              <span className="font-bold text-emerald-950">{t('platformAdmin')}</span>
              <button type="button" onClick={() => setMobileNavOpen(false)} aria-label="Close menu">
                <X className="h-5 w-5 text-slate-600" />
              </button>
            </div>
            <div className="p-4 flex-1 space-y-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                    activeTab === item.id
                      ? 'bg-emerald-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
            <div className="p-4 border-t border-slate-200 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  onSwitchToMadrasa();
                }}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                {t('madrasaAdmin')}
              </button>
              {onOpenProfile && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    onOpenProfile();
                  }}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700"
                >
                  {t('userProfile')}
                </button>
              )}
              <button
                type="button"
                onClick={onSignOut}
                className="w-full rounded-lg px-3 py-2 text-xs font-medium text-red-700"
              >
                {t('signOut')}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-slate-200 bg-white px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden rounded-lg border border-slate-200 p-2 text-slate-700"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              <span>{t('platformAdmin')}</span>
              <span className="mx-2">/</span>
              <span className="font-semibold text-slate-900">
                {navItems.find((n) => n.id === activeTab)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton />
            <LanguageSwitcher compact />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          <ErrorBanner message={error} onRetry={() => void loadData()} />

          {loading ? (
            <TableSkeleton rows={5} />
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <p className="text-xs font-medium text-slate-500">{t('totalMadrasas')}</p>
                      <p className="mt-2 text-2xl font-bold font-mono-tabular text-slate-900">
                        {tenants.length}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <p className="text-xs font-medium text-slate-500">{t('activeTenants')}</p>
                      <p className="mt-2 text-2xl font-bold font-mono-tabular text-emerald-800">
                        {activeCount}{' '}
                        <span className="text-xs font-normal text-slate-500">
                          / {inactiveCount} inactive
                        </span>
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <p className="text-xs font-medium text-slate-500">{t('registeredUsers')}</p>
                      <p className="mt-2 text-2xl font-bold font-mono-tabular text-slate-900">
                        {users.length}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <p className="text-xs font-medium text-slate-500">{t('auditEvents')}</p>
                      <p className="mt-2 text-2xl font-bold font-mono-tabular text-slate-900">
                        {auditLogs.length + securityEvents.length}
                      </p>
                    </div>
                  </div>

                  {/* System Health Overview */}
                  {systemHealth && (
                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <Activity className="h-4 w-4 text-emerald-800" />
                          <h2 className="text-sm font-semibold text-slate-900">
                            Platform Runtime & System Health
                          </h2>
                        </div>
                        <span className="text-xs font-semibold text-emerald-800">
                          {systemHealth.ok ? 'Operational' : 'Degraded'} · {systemHealth.databaseIdentifier}
                        </span>
                      </div>
                      <dl className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                        <div>
                          <dt className="text-slate-500">API Uptime</dt>
                          <dd className="mt-0.5 font-mono-tabular font-semibold text-slate-900">
                            {Math.floor(systemHealth.uptimeSeconds / 60)}m {systemHealth.uptimeSeconds % 60}s
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Memory RSS</dt>
                          <dd className="mt-0.5 font-mono-tabular font-semibold text-slate-900">
                            {systemHealth.memoryUsageMb} MB
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Node Runtime</dt>
                          <dd className="mt-0.5 font-mono-tabular font-semibold text-slate-900">
                            {systemHealth.nodeVersion}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Security Buffer</dt>
                          <dd className="mt-0.5 font-mono-tabular font-semibold text-slate-900">
                            {systemHealth.securityEventsCount} events
                          </dd>
                        </div>
                      </dl>
                    </div>
                  )}

                  {/* Tenant Registration Overview */}
                  <div className="rounded-xl border border-slate-200 bg-white p-6">
                    <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-emerald-800" />
                        <h2 className="text-base font-semibold text-slate-900">
                          Tenant Registration Overview
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('tenants')}
                        className="text-xs font-semibold text-emerald-900 hover:underline"
                      >
                        Manage All Tenants
                      </button>
                    </div>
                    {tenants.length === 0 ? (
                      <p className="mt-4 text-sm text-slate-500">No registered madrasas yet.</p>
                    ) : (
                      <div className="overflow-x-auto mt-3">
                        <table className="w-full text-sm text-start">
                          <thead>
                            <tr className="border-b border-slate-200 text-xs text-slate-500">
                              <th className="py-2.5 pe-4 font-medium text-start">Institution</th>
                              <th className="py-2.5 pe-4 font-medium text-start">Slug</th>
                              <th className="py-2.5 pe-4 font-medium text-start">District</th>
                              <th className="py-2.5 pe-4 font-medium text-start">Plan</th>
                              <th className="py-2.5 pe-4 font-medium text-start">Status</th>
                              <th className="py-2.5 font-medium text-end">Registered</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {tenants.slice(0, 8).map((item) => (
                              <tr key={item.id} className="hover:bg-slate-50">
                                <td className="py-2.5 pe-4 font-medium text-slate-900">
                                  {getLocalizedTenantName(item, locale)}
                                </td>
                                <td className="py-2.5 pe-4 font-mono text-xs text-slate-600">
                                  /madrasa/{item.slug}
                                </td>
                                <td className="py-2.5 pe-4 text-slate-600">
                                  {item.district || 'Bangladesh'}
                                </td>
                                <td className="py-2.5 pe-4 uppercase text-xs font-semibold text-slate-700">
                                  {item.planTier}
                                </td>
                                <td className="py-2.5 pe-4 capitalize text-xs font-semibold text-emerald-800">
                                  {item.status}
                                </td>
                                <td className="py-2.5 text-end font-mono-tabular text-xs text-slate-500">
                                  {formatFirestoreDate(item.createdAt)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Live Security & Auth Event Buffer */}
                  <div className="rounded-xl border border-slate-200 bg-white p-6">
                    <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <ShieldAlert className="h-4 w-4 text-amber-700" />
                        <h2 className="text-base font-semibold text-slate-900">
                          Security & Authentication Events
                        </h2>
                      </div>
                      <span className="text-xs font-mono-tabular text-slate-500">
                        {securityEvents.length} recent events
                      </span>
                    </div>
                    {securityEvents.length === 0 ? (
                      <p className="mt-4 text-sm text-slate-500">
                        No recent authentication or authorization alerts recorded in this server session.
                      </p>
                    ) : (
                      <div className="overflow-x-auto mt-3">
                        <table className="w-full text-sm text-start">
                          <thead>
                            <tr className="border-b border-slate-200 text-xs text-slate-500">
                              <th className="py-2.5 pe-4 font-medium text-start">Event</th>
                              <th className="py-2.5 pe-4 font-medium text-start">Actor / Email</th>
                              <th className="py-2.5 pe-4 font-medium text-start">Summary</th>
                              <th className="py-2.5 font-medium text-end">Time</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {securityEvents.slice(0, 15).map((ev) => (
                              <tr key={ev.id} className="hover:bg-slate-50">
                                <td className="py-2.5 pe-4 font-mono text-xs text-amber-800">
                                  {ev.eventType}
                                </td>
                                <td className="py-2.5 pe-4 text-slate-700">{ev.actorEmail}</td>
                                <td className="py-2.5 pe-4 text-slate-600">{ev.summary}</td>
                                <td className="py-2.5 text-end font-mono-tabular text-xs text-slate-500">
                                  {formatFirestoreDate(ev.createdAt)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Persistent Firestore Platform Audit Trail */}
                  <div className="rounded-xl border border-slate-200 bg-white p-6">
                    <div className="flex items-center gap-2 pb-4 border-b border-slate-100">
                      <Activity className="h-4 w-4 text-emerald-800" />
                      <h2 className="text-base font-semibold text-slate-900">
                        Persistent Platform Audit Trail
                      </h2>
                    </div>
                    {auditLogs.length === 0 ? (
                      <p className="mt-4 text-sm text-slate-500">{t('noRecords')}</p>
                    ) : (
                      <div className="overflow-x-auto mt-3">
                        <table className="w-full text-sm text-start">
                          <thead>
                            <tr className="border-b border-slate-200 text-xs text-slate-500">
                              <th className="py-2.5 pe-4 font-medium text-start">Action</th>
                              <th className="py-2.5 pe-4 font-medium text-start">Tenant ID</th>
                              <th className="py-2.5 pe-4 font-medium text-start">Actor</th>
                              <th className="py-2.5 font-medium text-start">Summary</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {auditLogs.slice(0, 15).map((log) => (
                              <tr key={log.id} className="hover:bg-slate-50">
                                <td className="py-2.5 pe-4 font-mono text-xs text-emerald-900">
                                  {log.action}
                                </td>
                                <td className="py-2.5 pe-4 font-mono text-xs text-slate-600">
                                  {log.tenantId}
                                </td>
                                <td className="py-2.5 pe-4 text-slate-700">{log.actorEmail}</td>
                                <td className="py-2.5 text-slate-600">{log.summary}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'tenants' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="relative w-full sm:w-72">
                      <Search className="h-4 w-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={t('searchPlaceholder')}
                        className="w-full rounded-lg border border-slate-300 bg-white ps-9 pe-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCreateForm((v) => !v)}
                      className="rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                    >
                      {showCreateForm ? t('cancel') : 'Provision Madrasa'}
                    </button>
                  </div>

                  {showCreateForm && (
                    <form
                      onSubmit={handleQuickCreateTenant}
                      className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
                    >
                      <h3 className="text-base font-semibold text-slate-900">Provision New Tenant</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <input
                          type="text"
                          required
                          placeholder="Name (English)"
                          value={newNameEn}
                          onChange={(e) => {
                            setNewNameEn(e.target.value);
                            setNewSlug(
                              e.target.value
                                .toLowerCase()
                                .replace(/[^a-z0-9]+/g, '-')
                                .replace(/^-+|-+$/g, ''),
                            );
                          }}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                        <input
                          type="text"
                          required
                          placeholder="নাম (বাংলা)"
                          value={newNameBn}
                          onChange={(e) => setNewNameBn(e.target.value)}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                        <input
                          type="text"
                          required
                          dir="rtl"
                          placeholder="الاسم (بالعربية)"
                          value={newNameAr}
                          onChange={(e) => setNewNameAr(e.target.value)}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                        <input
                          type="text"
                          required
                          placeholder="slug"
                          value={newSlug}
                          onChange={(e) => setNewSlug(e.target.value.toLowerCase())}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                        />
                        <select
                          value={newInstitutionType}
                          onChange={(e) =>
                            setNewInstitutionType(e.target.value as InstitutionType)
                          }
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        >
                          <option value="qawmi_kitab">Qawmi Kitab (Dars-e-Nizami)</option>
                          <option value="hifz_noorani">Hifz &amp; Noorani Madrasa</option>
                          <option value="mohila_madrasa">Mohila Madrasa</option>
                          <option value="darul_ifta">Darul Ifta &amp; Takhasus</option>
                          <option value="maktab">Maktab / Forkania</option>
                        </select>
                        <input
                          type="text"
                          placeholder="District"
                          value={newDistrict}
                          onChange={(e) => setNewDistrict(e.target.value)}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                        <input
                          type="text"
                          placeholder="Upazila / Thana"
                          value={newUpazila}
                          onChange={(e) => setNewUpazila(e.target.value)}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={creating}
                        className="rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                      >
                        {creating ? t('loading') : t('create')}
                      </button>
                    </form>
                  )}

                  {editingTenant && (
                    <form
                      onSubmit={handleSaveTenantEdit}
                      className="rounded-xl border border-emerald-200 bg-white p-6 space-y-4"
                    >
                      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                        <h3 className="text-base font-semibold text-slate-900">
                          Edit Tenant: {editingTenant.slug}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setEditingTenant(null)}
                          className="text-xs text-slate-500 hover:text-slate-900"
                        >
                          Close
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          required
                          value={editNameEn}
                          onChange={(e) => setEditNameEn(e.target.value)}
                          placeholder="Name (English)"
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                        <input
                          type="text"
                          required
                          value={editNameBn}
                          onChange={(e) => setEditNameBn(e.target.value)}
                          placeholder="নাম (বাংলা)"
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                        <input
                          type="text"
                          required
                          dir="rtl"
                          value={editNameAr}
                          onChange={(e) => setEditNameAr(e.target.value)}
                          placeholder="الاسم (عربي)"
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                        <select
                          value={editType}
                          onChange={(e) => setEditType(e.target.value as InstitutionType)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        >
                          <option value="qawmi_kitab">Qawmi Kitab</option>
                          <option value="hifz_noorani">Hifz &amp; Noorani</option>
                          <option value="mohila_madrasa">Mohila Madrasa</option>
                          <option value="darul_ifta">Darul Ifta</option>
                          <option value="maktab">Maktab</option>
                        </select>
                        <input
                          type="text"
                          value={editDistrict}
                          onChange={(e) => setEditDistrict(e.target.value)}
                          placeholder="District"
                          className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                        <input
                          type="text"
                          value={editUpazila}
                          onChange={(e) => setEditUpazila(e.target.value)}
                          placeholder="Upazila"
                          className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                        <input
                          type="text"
                          value={editCustomDomain}
                          onChange={(e) => setEditCustomDomain(e.target.value)}
                          placeholder="www.domain.com"
                          className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                        <select
                          value={editPlanTier}
                          onChange={(e) => setEditPlanTier(e.target.value as PlanTier)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        >
                          <option value="free">Free</option>
                          <option value="basic">Basic</option>
                          <option value="standard">Standard</option>
                          <option value="premium">Premium</option>
                          <option value="markaz">Markaz (Legacy)</option>
                        </select>
                        <select
                          value={editStatus}
                          onChange={(e) => setEditStatus(e.target.value as TenantStatus)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        >
                          <option value="active">{t('statusActive')}</option>
                          <option value="pending">{t('statusPending')}</option>
                          <option value="suspended">{t('statusSuspended')}</option>
                        </select>
                      </div>
                      <button
                        type="submit"
                        disabled={savingEdit}
                        className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        {savingEdit ? t('loading') : t('save')}
                      </button>
                    </form>
                  )}

                  {supportSession && (
                    <div className="rounded-xl border border-amber-300 bg-white p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                            Audit-Logged Support Inspection (Read-Only)
                          </p>
                          <h3 className="text-base font-bold text-slate-900">
                            {supportSession.tenant.nameEn} (/madrasa/{supportSession.tenant.slug})
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSupportSession(null)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          End Support Session
                        </button>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        <div className="rounded-lg border border-slate-200 p-4 space-y-2">
                          <p className="font-semibold text-slate-800">
                            Tenant Members ({supportSession.members.length})
                          </p>
                          {supportSession.members.length === 0 ? (
                            <p className="text-slate-500">No members listed.</p>
                          ) : (
                            <ul className="divide-y divide-slate-100">
                              {supportSession.members.slice(0, 8).map((m) => (
                                <li key={m.id} className="py-1.5 flex justify-between">
                                  <span>{m.displayName || m.userEmail}</span>
                                  <span className="font-mono text-emerald-900">{m.roleKey}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                        <div className="rounded-lg border border-slate-200 p-4 space-y-2">
                          <p className="font-semibold text-slate-800">
                            Recent Tenant Audit Events ({supportSession.logs.length})
                          </p>
                          {supportSession.logs.length === 0 ? (
                            <p className="text-slate-500">No recent tenant audit events.</p>
                          ) : (
                            <ul className="divide-y divide-slate-100">
                              {supportSession.logs.slice(0, 6).map((l) => (
                                <li key={l.id} className="py-1.5">
                                  <span className="font-mono text-emerald-900">{l.action}</span> ·{' '}
                                  <span className="text-slate-600">{l.summary}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500">
                          <th className="px-4 py-3 text-start font-medium">Madrasa</th>
                          <th className="px-4 py-3 text-start font-medium">Routing & Domain</th>
                          <th className="px-4 py-3 text-start font-medium">Registered</th>
                          <th className="px-4 py-3 text-start font-medium">Plan</th>
                          <th className="px-4 py-3 text-start font-medium">Status</th>
                          <th className="px-4 py-3 text-end font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredTenants.map((tenant) => (
                          <tr key={tenant.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3">
                              <p className="font-medium text-slate-900">
                                {getLocalizedTenantName(tenant, locale)}
                              </p>
                              <p className="text-xs text-slate-500">
                                {tenant.upazila ? `${tenant.upazila}, ` : ''}
                                {tenant.district || 'Bangladesh'}
                              </p>
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-slate-600">
                              <p>/madrasa/{tenant.slug}</p>
                              <p className="text-[11px] text-slate-400">
                                {tenant.customDomain || tenant.subdomainHost || `${tenant.slug}.madrasaos.com`}
                              </p>
                            </td>
                            <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600">
                              {formatFirestoreDate(tenant.createdAt)}
                            </td>
                            <td className="px-4 py-3">
                              <select
                                value={tenant.planTier}
                                onChange={(e) =>
                                  void handlePlanChange(tenant.id, e.target.value as PlanTier)
                                }
                                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                              >
                                <option value="free">Free</option>
                                <option value="basic">Basic</option>
                                <option value="standard">Standard</option>
                                <option value="premium">Premium</option>
                                {tenant.planTier === 'markaz' && <option value="markaz">Markaz</option>}
                              </select>
                            </td>
                            <td className="px-4 py-3">
                              <select
                                value={tenant.status}
                                onChange={(e) =>
                                  void handleStatusChange(tenant.id, e.target.value as TenantStatus)
                                }
                                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                              >
                                <option value="active">{t('statusActive')}</option>
                                <option value="pending">{t('statusPending')}</option>
                                <option value="suspended">{t('statusSuspended')}</option>
                              </select>
                            </td>
                            <td className="px-4 py-3 text-end">
                              <div className="inline-flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => openEditTenant(tenant)}
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
                                >
                                  <Edit3 className="h-3 w-3" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSupportModalTenant(tenant);
                                    setSupportReason('');
                                  }}
                                  className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
                                >
                                  <Eye className="h-3 w-3" />
                                  <span>Support</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onVisitPublicSite(tenant.slug)}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-900 hover:underline"
                                >
                                  <span>Open</span>
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeTab === 'subscriptions' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {(['free', 'basic', 'standard', 'premium'] as PlanTier[]).map((tier) => {
                      const count = tenants.filter((x) =>
                        tier === 'premium'
                          ? x.planTier === 'premium' || x.planTier === 'markaz'
                          : x.planTier === tier,
                      ).length;
                      return (
                        <div key={tier} className="rounded-xl border border-slate-200 bg-white p-5">
                          <p className="text-xs font-medium text-slate-500 uppercase">{tier} Plan</p>
                          <p className="mt-2 text-2xl font-bold font-mono-tabular text-slate-900">
                            {count} <span className="text-sm font-normal text-slate-500">madrasas</span>
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-6">
                    <div className="pb-4 border-b border-slate-100">
                      <h2 className="text-base font-semibold text-slate-900">
                        Subscription Lifecycle Management (Non-Billing Architecture)
                      </h2>
                      <p className="mt-1 text-xs text-slate-500">
                        Assign plan tiers, lifecycle statuses, and billing cycles per madrasa without external payment gateway lockouts.
                      </p>
                    </div>
                    <div className="overflow-x-auto mt-4">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 text-xs text-slate-500">
                            <th className="py-2.5 pe-4 text-start font-medium">Madrasa</th>
                            <th className="py-2.5 pe-4 text-start font-medium">Plan Tier</th>
                            <th className="py-2.5 pe-4 text-start font-medium">Status</th>
                            <th className="py-2.5 pe-4 text-start font-medium">Cycle</th>
                            <th className="py-2.5 text-end font-medium">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {tenants.map((tenant) => {
                            const sub = subscriptions[tenant.id];
                            const currentPlan: PlanTier = sub?.planId || tenant.planTier || 'free';
                            const currentStatus: TenantSubscription['status'] = sub?.status || 'active';
                            const currentCycle: TenantSubscription['billingCycle'] =
                              sub?.billingCycle || 'monthly';
                            return (
                              <tr key={tenant.id} className="hover:bg-slate-50">
                                <td className="py-3 pe-4">
                                  <p className="font-medium text-slate-900">
                                    {getLocalizedTenantName(tenant, locale)}
                                  </p>
                                  <p className="font-mono text-xs text-slate-500">/madrasa/{tenant.slug}</p>
                                </td>
                                <td className="py-3 pe-4">
                                  <select
                                    value={currentPlan}
                                    onChange={(e) =>
                                      void handleSaveSubscriptionRow(
                                        tenant,
                                        e.target.value as PlanTier,
                                        currentStatus,
                                        currentCycle,
                                      )
                                    }
                                    disabled={savingSubTenantId === tenant.id}
                                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                  >
                                    <option value="free">Free</option>
                                    <option value="basic">Basic</option>
                                    <option value="standard">Standard</option>
                                    <option value="premium">Premium</option>
                                  </select>
                                </td>
                                <td className="py-3 pe-4">
                                  <select
                                    value={currentStatus}
                                    onChange={(e) =>
                                      void handleSaveSubscriptionRow(
                                        tenant,
                                        currentPlan,
                                        e.target.value as TenantSubscription['status'],
                                        currentCycle,
                                      )
                                    }
                                    disabled={savingSubTenantId === tenant.id}
                                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                  >
                                    <option value="trial">Trial</option>
                                    <option value="active">Active</option>
                                    <option value="past_due">Past Due</option>
                                    <option value="cancelled">Cancelled</option>
                                  </select>
                                </td>
                                <td className="py-3 pe-4">
                                  <select
                                    value={currentCycle}
                                    onChange={(e) =>
                                      void handleSaveSubscriptionRow(
                                        tenant,
                                        currentPlan,
                                        currentStatus,
                                        e.target.value as TenantSubscription['billingCycle'],
                                      )
                                    }
                                    disabled={savingSubTenantId === tenant.id}
                                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                  >
                                    <option value="monthly">Monthly</option>
                                    <option value="yearly">Yearly</option>
                                  </select>
                                </td>
                                <td className="py-3 text-end text-xs text-slate-500">
                                  {savingSubTenantId === tenant.id ? 'Saving...' : 'Synced'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'users' && (
                <div className="space-y-4">
                  <div className="relative w-full sm:w-80">
                    <Search className="h-4 w-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search users by name, email, or UID..."
                      className="w-full rounded-lg border border-slate-300 bg-white ps-9 pe-3 py-2 text-sm"
                    />
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500">
                          <th className="px-4 py-3 text-start font-medium">Name & UID</th>
                          <th className="px-4 py-3 text-start font-medium">Email</th>
                          <th className="px-4 py-3 text-start font-medium">Role Scope</th>
                          <th className="px-4 py-3 text-start font-medium">Status</th>
                          <th className="px-4 py-3 text-end font-medium">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredUsers.map((u) => {
                          const isDisabled = u.status === 'disabled';
                          return (
                            <tr key={u.uid} className="hover:bg-slate-50">
                              <td className="px-4 py-3">
                                <p className="font-medium text-slate-900">{u.displayName}</p>
                                <p className="font-mono text-[11px] text-slate-400">{u.uid}</p>
                              </td>
                              <td className="px-4 py-3 text-slate-600">{u.email}</td>
                              <td className="px-4 py-3 text-xs font-medium text-emerald-900">
                                {u.isPlatformAdmin || u.email === 'saifuladobesunny@gmail.com'
                                  ? 'Platform Super Admin'
                                  : 'Tenant Member'}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`text-xs font-semibold capitalize ${
                                    isDisabled ? 'text-red-700' : 'text-emerald-800'
                                  }`}
                                >
                                  {u.status || 'active'}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-end">
                                {u.uid !== fbUser.uid && (
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleUserStatus(u)}
                                    className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium ${
                                      isDisabled
                                        ? 'border-emerald-200 text-emerald-900 hover:bg-emerald-50'
                                        : 'border-red-200 text-red-700 hover:bg-red-50'
                                    }`}
                                  >
                                    {isDisabled ? (
                                      <>
                                        <UserCheck className="h-3 w-3" />
                                        <span>Activate</span>
                                      </>
                                    ) : (
                                      <>
                                        <UserX className="h-3 w-3" />
                                        <span>Deactivate</span>
                                      </>
                                    )}
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeTab === 'settings' && (
                <form
                  onSubmit={handleSaveSettings}
                  className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 max-w-2xl"
                >
                  <h2 className="text-lg font-semibold text-slate-900">{t('pfSettings')}</h2>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Platform Name
                    </label>
                    <input
                      type="text"
                      value={platformName}
                      onChange={(e) => setPlatformName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Support Email
                    </label>
                    <input
                      type="email"
                      value={supportEmail}
                      onChange={(e) => setSupportEmail(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Default Tenant Plan
                    </label>
                    <select
                      value={defaultPlan}
                      onChange={(e) => setDefaultPlan(e.target.value as PlanTier)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      <option value="free">Free Plan</option>
                      <option value="basic">Basic Plan</option>
                      <option value="standard">Standard Plan</option>
                      <option value="premium">Premium Markaz</option>
                    </select>
                  </div>
                  <div className="space-y-2 pt-2">
                    <label className="flex items-center gap-2.5 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={allowSelfRegistration}
                        onChange={(e) => setAllowSelfRegistration(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-900"
                      />
                      <span>Allow madrasa self-registration on public landing page</span>
                    </label>
                    <label className="flex items-center gap-2.5 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={maintenanceMode}
                        onChange={(e) => setMaintenanceMode(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-900"
                      />
                      <span>Enable platform maintenance banner</span>
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="rounded-lg bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
                  >
                    {savingSettings ? t('loading') : t('save')}
                  </button>
                </form>
              )}
            </>
          )}
        </main>
      </div>

      {/* Explicit Audit-Logged Support Access Confirmation Modal */}
      {supportModalTenant && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmSupportAccess}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">
              {t('supportAccess')}: {supportModalTenant.nameEn}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Accessing tenant records for support generates an immutable{' '}
              <span className="font-mono font-semibold text-emerald-900">SUPPORT_ACCESS_GRANTED</span>{' '}
              audit record visible to both the Platform and Madrasa administrators.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('supportReasonLabel')} *
              </label>
              <input
                type="text"
                required
                minLength={5}
                value={supportReason}
                onChange={(e) => setSupportReason(e.target.value)}
                placeholder="e.g. Ticket #104 — Verify member permissions setup"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSupportModalTenant(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={supportSubmitting}
                className="rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {supportSubmitting ? t('loading') : 'Record Audit & Open Read-Only View'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
