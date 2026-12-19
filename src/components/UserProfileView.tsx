import React, {useState} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  KeyRound,
  Mail,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import {useI18n} from '../i18n/I18nContext.tsx';
import {
  emitAuthSecurityEvent,
  requestPasswordReset,
  resendVerificationEmail,
} from '../lib/firebase.ts';
import {ROLE_CATEGORY_LABELS} from '../lib/rbac.ts';
import {getLocalizedTenantName, updateUserPreferences} from '../services/firestoreService.ts';
import type {Locale, Tenant, TenantMembership, UserProfile} from '../types/madrasa.ts';

interface UserProfileViewProps {
  fbUser: FirebaseUser;
  userProfile: UserProfile | null;
  isPlatformAdmin: boolean;
  memberships: TenantMembership[];
  tenants: Tenant[];
  onRefreshProfile: () => Promise<void>;
  onOpenTenant: (tenantId: string) => void;
  onBack: () => void;
  onSignOut: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const UserProfileView: React.FC<UserProfileViewProps> = ({
  fbUser,
  userProfile,
  isPlatformAdmin,
  memberships,
  tenants,
  onRefreshProfile,
  onOpenTenant,
  onBack,
  onSignOut,
  onNotify,
}) => {
  const {t, locale, setLocale} = useI18n();
  const [displayName, setDisplayName] = useState(
    userProfile?.displayName || fbUser.displayName || '',
  );
  const [phone, setPhone] = useState(userProfile?.phone || '');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      onNotify('error', 'Display name is required.');
      return;
    }
    setSaving(true);
    try {
      await updateUserPreferences(fbUser.uid, {
        displayName: displayName.trim(),
        phone: phone.trim(),
        preferredLocale: locale,
      });
      await onRefreshProfile();
      onNotify('success', 'Profile updated.');
    } catch {
      onNotify('error', 'Failed to update profile (verified email required).');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async () => {
    if (!fbUser.email) return;
    try {
      await requestPasswordReset(fbUser.email);
      await emitAuthSecurityEvent({
        eventType: 'PASSWORD_RESET_REQUESTED',
        email: fbUser.email,
        uid: fbUser.uid,
        summary: 'Triggered password reset from User Profile page',
      });
      onNotify('success', `Password reset link sent to ${fbUser.email}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to send reset email.');
    }
  };

  const handleResendVerification = async () => {
    try {
      await resendVerificationEmail();
      onNotify('success', 'Verification email sent. Check your inbox and reload after confirming.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not send verification email.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-950 hover:text-emerald-800"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t('backToDirectory')}</span>
          </button>
          <span className="text-sm font-semibold text-slate-900">{t('userProfile')}</span>
          <button
            type="button"
            onClick={onSignOut}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
          >
            {t('signOut')}
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Account Overview */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
            <div className="flex items-center gap-4">
              <div className="h-12 w-12 rounded-xl bg-emerald-900 text-white flex items-center justify-center">
                <User className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-slate-900">
                  {userProfile?.displayName || fbUser.displayName || fbUser.email}
                </h1>
                <p className="text-xs text-slate-500 font-mono">UID: {fbUser.uid}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {fbUser.emailVerified ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" />
                  Email Verified
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleResendVerification()}
                  className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-100"
                >
                  Verify Email Now
                </button>
              )}
              {isPlatformAdmin && (
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 ms-3">
                  <ShieldCheck className="h-4 w-4 text-emerald-800" />
                  Platform Super Admin
                </span>
              )}
            </div>
          </div>

          <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('fullNameLabel')}
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('emailLabel')}
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  disabled
                  value={fbUser.email || ''}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 ps-9 pe-3 py-2 text-sm text-slate-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('phoneLabel')}
              </label>
              <div className="relative">
                <Phone className="h-4 w-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+880 1XXX-XXXXXX"
                  className="w-full rounded-lg border border-slate-300 ps-9 pe-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Preferred Interface Language
              </label>
              <select
                value={locale}
                onChange={(e) => setLocale(e.target.value as Locale)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="bn">Bangla (বাংলা)</option>
                <option value="ar">Arabic (العربية)</option>
                <option value="en">English</option>
              </select>
            </div>

            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => void handleResetPassword()}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>{t('resetPassword')}</span>
              </button>

              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-emerald-900 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {saving ? t('loading') : t('save')}
              </button>
            </div>
          </form>
        </section>

        {/* Multi-Tenant Memberships */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Building2 className="h-4 w-4 text-emerald-800" />
            <h2 className="text-base font-semibold text-slate-900">
              Authorized Madrasa Memberships ({memberships.length})
            </h2>
          </div>

          {memberships.length === 0 ? (
            <p className="text-sm text-slate-500">
              You are not currently assigned to any madrasa tenant. Register a new madrasa or ask a Muhtamim to add your UID.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {memberships.map((mem) => {
                const tenant = tenants.find((item) => item.id === mem.tenantId);
                const roleMeta = ROLE_CATEGORY_LABELS[mem.roleKey];
                return (
                  <div
                    key={mem.id}
                    className="py-3.5 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {tenant ? getLocalizedTenantName(tenant, locale) : mem.tenantId}
                      </p>
                      <p className="text-xs text-slate-500">
                        Role:{' '}
                        <span className="font-medium text-emerald-900">
                          {mem.customRoleName || (roleMeta ? roleMeta[locale] : mem.roleKey)}
                        </span>{' '}
                        · Status: <span className="capitalize">{mem.status}</span>
                      </p>
                    </div>
                    {tenant && mem.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => onOpenTenant(tenant.id)}
                        className="rounded-lg bg-emerald-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        {t('openWorkspace')}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
