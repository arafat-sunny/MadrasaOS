import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {onAuthStateChanged, type User as FirebaseUser} from 'firebase/auth';
import {AlertTriangle, MailCheck, ShieldOff} from 'lucide-react';
import {I18nProvider} from './i18n/I18nContext.tsx';
import {
  auth,
  authFetch,
  emitAuthSecurityEvent,
  logOut,
  resendVerificationEmail,
} from './lib/firebase.ts';
import {parseJsonOrUnavailable} from './lib/apiClient.ts';
import {parseMadrasaHostContext} from './lib/rbac.ts';
import {
  fetchTenantById,
  fetchUserMemberships,
  logAuthAudit,
  syncUserProfile,
  updateUserPreferences,
} from './services/firestoreService.ts';
import type {Locale, Tenant, TenantMembership, UserProfile} from './types/madrasa.ts';
import {PublicPortal} from './components/PublicPortal.tsx';
import {MadrasaAdmin} from './components/MadrasaAdmin.tsx';
import {PlatformAdmin} from './components/PlatformAdmin.tsx';
import {AuthModal} from './components/AuthModal.tsx';
import {UserProfileView} from './components/UserProfileView.tsx';
import {OfflineIndicator} from './components/OfflineIndicator.tsx';
import {ErrorBoundary, ToastStack, type ToastItem} from './components/UIPrimitives.tsx';

type AppWorkspace = 'public' | 'madrasa_admin' | 'platform_admin' | 'profile';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [locale, setLocale] = useState<Locale>('bn');
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [workspace, setWorkspace] = useState<AppWorkspace>('public');
  const [selectedMadrasaSlug, setSelectedMadrasaSlug] = useState<string | null>(() => {
    const ctx = parseMadrasaHostContext({
      hostHeader: window.location.hostname,
      pathname: window.location.pathname,
      search: window.location.search,
    });
    return ctx.slug;
  });
  const [selectedMadrasaSubpath, setSelectedMadrasaSubpath] = useState<string | null>(() => {
    const ctx = parseMadrasaHostContext({
      hostHeader: window.location.hostname,
      pathname: window.location.pathname,
      search: window.location.search,
    });
    return ctx.subpath;
  });

  const [memberships, setMemberships] = useState<TenantMembership[]>([]);
  const [userTenants, setUserTenants] = useState<Tenant[]>([]);
  const [activeTenantId, setActiveTenantId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((type: 'success' | 'error', message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, {id, type, message}]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const ctx = parseMadrasaHostContext({
        hostHeader: window.location.hostname,
        pathname: window.location.pathname,
        search: window.location.search,
      });
      setSelectedMadrasaSlug(ctx.slug);
      setSelectedMadrasaSubpath(ctx.subpath);
      setWorkspace('public');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadAuthorizedTenants = useCallback(async (uid: string, preferredTenantId?: string) => {
    const memList = await fetchUserMemberships(uid);
    const activeMems = memList.filter((m) => m.status === 'active');
    setMemberships(activeMems);

    const uniqueIds = Array.from(new Set(activeMems.map((m) => m.tenantId)));
    const fetched = await Promise.all(uniqueIds.map((id) => fetchTenantById(id).catch(() => null)));
    const validTenants = fetched.filter((t): t is Tenant => t !== null);
    setUserTenants(validTenants);

    if (preferredTenantId && validTenants.some((t) => t.id === preferredTenantId)) {
      setActiveTenantId(preferredTenantId);
    } else if (validTenants.length > 0) {
      setActiveTenantId((prev) =>
        prev && validTenants.some((t) => t.id === prev) ? prev : validTenants[0].id,
      );
    } else {
      setActiveTenantId(null);
    }
  }, []);

  const initializeSession = useCallback(
    async (user: FirebaseUser) => {
      const profile = await syncUserProfile(user);
      setUserProfile(profile);
      if (profile.preferredLocale) {
        setLocale(profile.preferredLocale);
      }

      if (profile.status === 'disabled') {
        setIsPlatformAdmin(false);
        setMemberships([]);
        setUserTenants([]);
        setActiveTenantId(null);
        await emitAuthSecurityEvent({
          eventType: 'DISABLED_USER_BLOCKED',
          email: user.email || 'unknown',
          uid: user.uid,
          summary: 'Disabled account attempted to initialize session',
        });
        return;
      }

      let serverAdmin = profile.isPlatformAdmin;
      try {
        const res = await authFetch('/api/auth/session');
        const parsed = await parseJsonOrUnavailable<{isPlatformAdmin?: boolean}>(res);
        if (parsed.available && res.ok && typeof parsed.data?.isPlatformAdmin === 'boolean') {
          serverAdmin = parsed.data.isPlatformAdmin;
        }
      } catch {
        // Fallback to verified profile flag if session check fails transiently
      }
      setIsPlatformAdmin(serverAdmin);
      if (user.emailVerified) {
        await loadAuthorizedTenants(user.uid, profile.activeTenantId);
      }
    },
    [loadAuthorizedTenants],
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      if (!user) {
        setUserProfile(null);
        setIsPlatformAdmin(false);
        setMemberships([]);
        setUserTenants([]);
        setActiveTenantId(null);
        setWorkspace('public');
        setAuthReady(true);
        return;
      }

      try {
        await initializeSession(user);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Failed to initialize user session.');
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, [initializeSession, notify]);

  const handleLocaleChange = useCallback(
    (next: Locale) => {
      setLocale(next);
      if (fbUser && fbUser.emailVerified && userProfile?.status !== 'disabled') {
        void updateUserPreferences(fbUser.uid, {preferredLocale: next}).catch(() => {});
      }
    },
    [fbUser, userProfile?.status],
  );

  const handleSignOut = useCallback(async () => {
    if (fbUser) {
      await emitAuthSecurityEvent({
        eventType: 'LOGOUT',
        email: fbUser.email || 'unknown',
        uid: fbUser.uid,
        summary: 'User signed out',
      });
      await logAuthAudit(fbUser, 'USER_LOGOUT', 'Signed out of MadrasaOS session');
    }
    await logOut();
    setWorkspace('public');
    notify('success', 'Signed out.');
  }, [fbUser, notify]);

  const handleSelectMadrasaSlug = useCallback((slug: string | null) => {
    setSelectedMadrasaSlug(slug);
    setSelectedMadrasaSubpath(null);
    setWorkspace('public');
    const nextPath = slug ? `/madrasa/${encodeURIComponent(slug)}` : '/';
    window.history.pushState({}, '', nextPath);
  }, []);

  const handleNavigateMadrasaSubpath = useCallback(
    (subpath: string) => {
      if (!selectedMadrasaSlug) return;
      const clean = subpath === 'home' ? '' : subpath.replace(/^\/+/, '');
      setSelectedMadrasaSubpath(clean || 'home');
      const nextPath = clean
        ? `/madrasa/${encodeURIComponent(selectedMadrasaSlug)}/${clean}`
        : `/madrasa/${encodeURIComponent(selectedMadrasaSlug)}`;
      window.history.pushState({}, '', nextPath);
    },
    [selectedMadrasaSlug],
  );

  const handleOpenConsole = useCallback(
    async (tenantId?: string) => {
      if (!fbUser) return;
      if (userProfile?.status === 'disabled') {
        notify('error', 'Your account has been disabled by an administrator.');
        return;
      }
      if (!fbUser.emailVerified) {
        notify('error', 'Please verify your email address before entering the management ERP.');
        return;
      }
      await loadAuthorizedTenants(fbUser.uid, tenantId);
      if (tenantId) {
        setActiveTenantId(tenantId);
        void updateUserPreferences(fbUser.uid, {activeTenantId: tenantId}).catch(() => {});
      }
      if (!tenantId && isPlatformAdmin && userTenants.length === 0) {
        setWorkspace('platform_admin');
      } else {
        setWorkspace('madrasa_admin');
      }
    },
    [fbUser, isPlatformAdmin, loadAuthorizedTenants, notify, userProfile?.status, userTenants.length],
  );

  const handleSelectTenant = useCallback(
    (tenantId: string) => {
      setActiveTenantId(tenantId);
      if (fbUser && fbUser.emailVerified) {
        void updateUserPreferences(fbUser.uid, {activeTenantId: tenantId}).catch(() => {});
      }
    },
    [fbUser],
  );

  const handleRefreshVerification = async () => {
    if (!fbUser) return;
    await fbUser.reload();
    if (auth.currentUser?.emailVerified) {
      await initializeSession(auth.currentUser);
      notify('success', 'Email verified. Your workspace access is now unlocked.');
    } else {
      notify('error', 'Email is still unverified. Click the link in your inbox first.');
    }
  };

  const activeTenant = useMemo(
    () => userTenants.find((t) => t.id === activeTenantId) ?? null,
    [userTenants, activeTenantId],
  );

  const isDisabled = Boolean(fbUser && userProfile?.status === 'disabled');
  const isUnverified = Boolean(fbUser && !fbUser.emailVerified);

  return (
    <ErrorBoundary>
      <I18nProvider initialLocale={locale} onLocaleChange={handleLocaleChange}>
        {!authReady ? (
          <div className="min-h-screen bg-slate-50 flex items-center justify-center">
            <div className="text-sm font-medium text-slate-600">Loading MadrasaOS...</div>
          </div>
        ) : isDisabled ? (
          <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
            <div className="max-w-md w-full rounded-xl border border-red-200 bg-white p-6 space-y-4 text-center">
              <div className="mx-auto h-12 w-12 rounded-xl bg-red-50 text-red-700 flex items-center justify-center">
                <ShieldOff className="h-6 w-6" />
              </div>
              <h1 className="text-lg font-bold text-slate-900">Account Disabled</h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                This account ({fbUser?.email}) has been deactivated by an administrator and cannot access protected madrasa workspaces.
              </p>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full rounded-lg bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800"
              >
                Sign Out
              </button>
            </div>
          </div>
        ) : (
          <>
            {isUnverified && (
              <div className="border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
                <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                    <span>
                      Your email ({fbUser?.email}) is not yet verified. Verify it to register a madrasa or access ERP records.
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void resendVerificationEmail()
                          .then(() => notify('success', 'Verification email sent.'))
                          .catch((err) =>
                            notify('error', err instanceof Error ? err.message : 'Unable to send email.'),
                          )
                      }
                      className="rounded border border-amber-300 bg-white px-2.5 py-1 font-semibold hover:bg-amber-100"
                    >
                      Resend Email
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRefreshVerification()}
                      className="inline-flex items-center gap-1 rounded bg-emerald-900 px-2.5 py-1 font-semibold text-white hover:bg-emerald-800"
                    >
                      <MailCheck className="h-3.5 w-3.5" />
                      <span>I&apos;ve Verified</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {workspace === 'profile' && fbUser ? (
              <UserProfileView
                fbUser={fbUser}
                userProfile={userProfile}
                isPlatformAdmin={isPlatformAdmin}
                memberships={memberships}
                tenants={userTenants}
                onRefreshProfile={() => initializeSession(fbUser)}
                onOpenTenant={(tid) => void handleOpenConsole(tid)}
                onBack={() => setWorkspace('public')}
                onSignOut={() => void handleSignOut()}
                onNotify={notify}
              />
            ) : workspace === 'platform_admin' && fbUser && isPlatformAdmin ? (
              <PlatformAdmin
                fbUser={fbUser}
                onSwitchToMadrasa={() => setWorkspace('madrasa_admin')}
                onOpenProfile={() => setWorkspace('profile')}
                onVisitPublicSite={(slug) => handleSelectMadrasaSlug(slug)}
                onSignOut={() => void handleSignOut()}
                onNotify={notify}
              />
            ) : workspace === 'madrasa_admin' && fbUser ? (
              <MadrasaAdmin
                fbUser={fbUser}
                isPlatformAdmin={isPlatformAdmin}
                tenants={userTenants}
                memberships={memberships}
                activeTenant={activeTenant}
                onSelectTenant={handleSelectTenant}
                onRefreshTenants={() => loadAuthorizedTenants(fbUser.uid, activeTenantId ?? undefined)}
                onOpenPlatformAdmin={() => setWorkspace('platform_admin')}
                onOpenProfile={() => setWorkspace('profile')}
                onVisitPublicSite={(slug) => handleSelectMadrasaSlug(slug)}
                onBackToPublicHome={() => handleSelectMadrasaSlug(null)}
                onSignOut={() => void handleSignOut()}
                onNotify={notify}
              />
            ) : (
              <PublicPortal
                fbUser={fbUser}
                selectedMadrasaSlug={selectedMadrasaSlug}
                selectedMadrasaSubpath={selectedMadrasaSubpath}
                onSelectMadrasaSlug={handleSelectMadrasaSlug}
                onNavigateSubpath={handleNavigateMadrasaSubpath}
                onSignIn={() => setAuthModalOpen(true)}
                onOpenConsole={(tid) => void handleOpenConsole(tid)}
                onOpenProfile={fbUser ? () => setWorkspace('profile') : undefined}
                onNotify={notify}
              />
            )}
          </>
        )}

        <AuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onSuccess={(msg) => notify('success', msg)}
          onError={(msg) => notify('error', msg)}
        />
        <OfflineIndicator />
        <ToastStack
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((item) => item.id !== id))}
        />
      </I18nProvider>
    </ErrorBoundary>
  );
}
