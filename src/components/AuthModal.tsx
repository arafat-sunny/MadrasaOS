import React, {useState} from 'react';
import {KeyRound, Lock, Mail, UserPlus, X} from 'lucide-react';
import {
  emitAuthSecurityEvent,
  registerWithEmail,
  requestPasswordReset,
  signInWithEmail,
  signInWithGoogle,
} from '../lib/firebase.ts';
import {useI18n} from '../i18n/I18nContext.tsx';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

type AuthMode = 'signin' | 'register' | 'reset';

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  onClose,
  onSuccess,
  onError,
}) => {
  const {t} = useI18n();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [inlineNotice, setInlineNotice] = useState<string | null>(null);

  if (!open) return null;

  const mapAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('auth/operation-not-allowed')) {
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication -> Sign-in method). You can sign in immediately with Google below.';
    }
    if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
      return 'Invalid email address or password.';
    }
    if (msg.includes('auth/user-not-found')) {
      return 'No account found for this email address.';
    }
    if (msg.includes('auth/email-already-in-use')) {
      return 'An account with this email already exists.';
    }
    if (msg.includes('auth/weak-password')) {
      return 'Password must be at least 6 characters long.';
    }
    return msg;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInlineNotice(null);
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const cred = await signInWithEmail(email, password);
        await emitAuthSecurityEvent({
          eventType: 'LOGIN_SUCCESS',
          email: cred.user.email || email,
          uid: cred.user.uid,
          summary: 'Signed in using Email & Password',
        });
        onSuccess('Signed in successfully.');
        onClose();
      } else if (mode === 'register') {
        const user = await registerWithEmail({email, password, displayName});
        await emitAuthSecurityEvent({
          eventType: 'USER_REGISTERED',
          email: user.email || email,
          uid: user.uid,
          summary: 'Registered new Email & Password account (verification email sent)',
        });
        setInlineNotice(
          'Account created. Please check your inbox and click the verification link to unlock full workspace access.',
        );
        onSuccess('Account created. Verification email sent.');
      } else {
        await requestPasswordReset(email);
        await emitAuthSecurityEvent({
          eventType: 'PASSWORD_RESET_REQUESTED',
          email,
          summary: 'Requested password reset email',
        });
        setInlineNotice('Password reset instructions have been sent to your email address.');
        onSuccess('Password reset email sent.');
      }
    } catch (err) {
      const friendly = mapAuthError(err);
      setInlineNotice(friendly);
      if (mode === 'signin') {
        await emitAuthSecurityEvent({
          eventType: 'LOGIN_FAILED',
          email: email || 'unknown',
          summary: `Email sign-in attempt failed (${err instanceof Error ? err.name : 'AuthError'})`,
        });
      }
      onError(friendly);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setInlineNotice(null);
    setSubmitting(true);
    try {
      const cred = await signInWithGoogle();
      await emitAuthSecurityEvent({
        eventType: 'LOGIN_SUCCESS',
        email: cred.user.email || 'google-user',
        uid: cred.user.uid,
        summary: 'Signed in using Google OAuth',
      });
      onSuccess('Signed in with Google.');
      onClose();
    } catch (err) {
      const friendly = mapAuthError(err);
      await emitAuthSecurityEvent({
        eventType: 'LOGIN_FAILED',
        email: email || 'google-oauth',
        summary: 'Google sign-in cancelled or failed',
      });
      onError(friendly);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {mode === 'signin'
                ? t('signInAccount')
                : mode === 'register'
                  ? t('createAccount')
                  : t('resetPassword')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{t('brandTagline')}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setInlineNotice(null);
            }}
            className={`rounded-md py-1.5 ${
              mode === 'signin' ? 'bg-white text-emerald-950 font-semibold' : 'text-slate-600'
            }`}
          >
            {t('signInAccount')}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setInlineNotice(null);
            }}
            className={`rounded-md py-1.5 ${
              mode === 'register' ? 'bg-white text-emerald-950 font-semibold' : 'text-slate-600'
            }`}
          >
            {t('createAccount')}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('reset');
              setInlineNotice(null);
            }}
            className={`rounded-md py-1.5 ${
              mode === 'reset' ? 'bg-white text-emerald-950 font-semibold' : 'text-slate-600'
            }`}
          >
            Reset
          </button>
        </div>

        {inlineNotice && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 leading-relaxed">
            {inlineNotice}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('fullNameLabel')} *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Maulana Abdur Rahman"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('emailLabel')} *
            </label>
            <div className="relative">
              <Mail className="h-4 w-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@madrasa.org"
                className="w-full rounded-lg border border-slate-300 ps-9 pe-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
              />
            </div>
          </div>

          {mode !== 'reset' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t('passwordLabel')} *
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-300 ps-9 pe-3 py-2 text-sm focus:border-emerald-800 focus:outline-none"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {mode === 'register' ? (
              <UserPlus className="h-4 w-4" />
            ) : (
              <KeyRound className="h-4 w-4" />
            )}
            <span>
              {submitting
                ? t('loading')
                : mode === 'signin'
                  ? t('signInAccount')
                  : mode === 'register'
                    ? t('createAccount')
                    : t('resetPassword')}
            </span>
          </button>
        </form>

        <div className="relative flex py-1 items-center">
          <div className="flex-grow border-t border-slate-200" />
          <span className="flex-shrink mx-3 text-xs text-slate-400">OR</span>
          <div className="flex-grow border-t border-slate-200" />
        </div>

        <button
          type="button"
          disabled={submitting}
          onClick={() => void handleGoogle()}
          className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
        >
          {t('signInGoogle')}
        </button>
      </div>
    </div>
  );
};
