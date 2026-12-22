import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Key, Loader2, LogIn, Mail, Plus } from 'lucide-react';
import type { AuthController } from '../../types/sync';
import { useI18n } from '../../utils/i18n';
import { FloatingInput } from './FloatingField';

interface AccountAuthFormProps {
  auth: AuthController;
  idPrefix: string;
  labelBgClassName?: string;
  fullWidthSubmit?: boolean;
}

export const AccountAuthForm: React.FC<AccountAuthFormProps> = ({
  auth,
  idPrefix,
  labelBgClassName = 'bg-canvas-soft dark:bg-surface-sunk',
  fullWidthSubmit = false,
}) => {
  const { t } = useI18n();
  const [authMode, setAuthMode] = useState<'signIn' | 'signUp'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const busy = auth.loading || auth.busy;

  const switchMode = (next: 'signIn' | 'signUp') => {
    if (next === authMode || auth.busy) return;
    setAuthMode(next);
    auth.clearFeedback();
  };

  return (
    <>
      {auth.notice === 'confirm_email' && (
        <div className="p-2.5 rounded-xl bg-success-soft border border-success-border text-xs font-bold text-success flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-success" />
          <span className="min-w-0 break-words">
            {t(
              'account.confirmEmail',
              'Check your email to confirm your account, then sign in.'
            )}
          </span>
        </div>
      )}
      {auth.error && (
        <div
          role="alert"
          className="p-2.5 rounded-xl bg-danger-soft border border-danger-border text-xs font-bold text-danger flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-danger" />
          <span className="min-w-0 break-words">{auth.error}</span>
        </div>
      )}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface-raised dark:bg-surface-muted border border-line dark:border-line">
        <button
          type="button"
          aria-pressed={authMode === 'signIn'}
          onClick={() => switchMode('signIn')}
          disabled={auth.busy}
          className={`min-h-[36px] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
            authMode === 'signIn'
              ? 'bg-accent text-accent-fg shadow-xs'
              : 'text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink'
          }`}
        >
          {t('account.signIn', 'Sign in')}
        </button>
        <button
          type="button"
          aria-pressed={authMode === 'signUp'}
          onClick={() => switchMode('signUp')}
          disabled={auth.busy}
          className={`min-h-[36px] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
            authMode === 'signUp'
              ? 'bg-accent text-accent-fg shadow-xs'
              : 'text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink'
          }`}
        >
          {t('account.signUp', 'Create account')}
        </button>
      </div>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (authMode === 'signIn') {
            void auth.signIn(email, password);
          } else {
            void auth.signUp(email, password);
          }
        }}
      >
        <FloatingInput
          id={`input-${idPrefix}-email`}
          name="email"
          type="email"
          dir="ltr"
          label={t('account.email', 'Email')}
          labelBgClassName={labelBgClassName}
          roundedClassName="rounded-xl"
          startIcon={<Mail className="w-3.5 h-3.5 text-accent" />}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="username"
          inputMode="email"
          required
          disabled={busy}
          inputClassName="text-xs font-bold text-left"
        />
        <FloatingInput
          id={`input-${idPrefix}-password`}
          name="password"
          type="password"
          dir="ltr"
          label={t('account.password', 'Password')}
          labelBgClassName={labelBgClassName}
          roundedClassName="rounded-xl"
          startIcon={<Key className="w-3.5 h-3.5 text-accent" />}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={authMode === 'signIn' ? 'current-password' : 'new-password'}
          minLength={6}
          required
          disabled={busy}
          inputClassName="text-xs font-bold text-left"
          helperText={
            authMode === 'signUp'
              ? t('account.passwordHint', 'At least 6 characters')
              : undefined
          }
        />
        <button
          type="submit"
          disabled={busy}
          className={`min-h-[40px] px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-50 text-accent-fg text-xs font-bold shadow-xs flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            fullWidthSubmit ? 'w-full' : 'w-full sm:w-auto'
          }`}
        >
          {busy ? (
            <Loader2 className="w-4 h-4 motion-safe:animate-spin" />
          ) : authMode === 'signIn' ? (
            <LogIn className="w-4 h-4" />
          ) : (
            <Plus className="w-4 h-4" />
          )}
          <span>
            {authMode === 'signIn'
              ? t('account.signIn', 'Sign in')
              : t('account.signUp', 'Create account')}
          </span>
        </button>
      </form>
    </>
  );
};
