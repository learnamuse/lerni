import React, { useEffect, useId } from 'react';
import { Cloud, Loader2, ShieldCheck, WifiOff } from 'lucide-react';
import type { AuthController } from '../types/sync';
import { useI18n } from '../utils/i18n';
import { AccountAuthForm } from './common/AccountAuthForm';
import { useDialog } from './common/useDialog';
import { LerniMascot } from './Mascot/LerniMascot';

interface WelcomeScreenProps {
  auth: AuthController;
  onContinueOffline: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ auth, onContinueOffline }) => {
  const { t, isRtl } = useI18n();
  const titleId = useId();
  const ready = !auth.loading;
  const dialogRef = useDialog<HTMLDivElement>(ready, onContinueOffline, { closeOnEscape: false });

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-busy={auth.loading || undefined}
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[80] overflow-y-auto bg-canvas text-ink"
    >
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-24 -end-24 h-72 w-72 rounded-full bg-accent-tint opacity-80 blur-3xl" />
        <div className="absolute -bottom-24 -start-24 h-72 w-72 rounded-full bg-accent-tint opacity-60 blur-3xl" />
      </div>

      <div className="relative flex min-h-full items-center justify-center p-4 sm:p-6">
        {!ready ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <LerniMascot pose="waving" size="lg" interactive={false} />
            <h2 id={titleId} className="font-display text-2xl font-bold tracking-tight text-ink">
              {t('welcome.title', 'Welcome to Lerni')}
            </h2>
            <Loader2 className="h-5 w-5 text-accent motion-safe:animate-spin" aria-hidden="true" />
            <span className="sr-only">{t('welcome.loading', 'Loading Lerni')}</span>
          </div>
        ) : (
          <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl border border-line bg-surface-raised shadow-2xl md:grid-cols-[1.05fr_1fr]">
            <section className="flex flex-col justify-center gap-5 border-b border-line bg-canvas-soft p-6 dark:bg-surface-sunk sm:p-8 md:border-b-0 md:border-e md:p-10">
              <LerniMascot pose="waving" size="lg" interactive={false} />
              <div className="space-y-2">
                <h2
                  id={titleId}
                  className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl"
                >
                  {t('welcome.title', 'Welcome to Lerni')}
                </h2>
                <p className="text-sm leading-relaxed text-ink-muted">
                  {t(
                    'welcome.subtitle',
                    'A calmer way to plan, focus, and keep going — with or without an account.'
                  )}
                </p>
              </div>
              <ul className="space-y-3 text-sm leading-relaxed text-ink">
                <li className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-tint text-accent-text-strong dark:text-accent">
                    <Cloud className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>
                    {t(
                      'welcome.featureSync',
                      'Sign in to sync your planner, journal, habits, and timers across devices.'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-tint text-accent-text-strong dark:text-accent">
                    <WifiOff className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>
                    {t(
                      'welcome.featureOffline',
                      'Works offline; changes save on this device and sync when you choose.'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-tint text-accent-text-strong dark:text-accent">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>
                    {t(
                      'welcome.featurePrivate',
                      'Your AI provider keys stay on this device and are never synced.'
                    )}
                  </span>
                </li>
              </ul>
            </section>

            <section className="flex flex-col justify-center gap-4 p-6 sm:p-8 md:p-10">
              <div>
                <h3 className="text-base font-bold text-ink">
                  {t('welcome.accountTitle', 'Save your progress across devices')}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  {t(
                    'welcome.accountDesc',
                    'Create a free account or sign in to keep your data in sync.'
                  )}
                </p>
              </div>

              <AccountAuthForm
                auth={auth}
                idPrefix="welcome"
                labelBgClassName="bg-surface-raised"
                fullWidthSubmit
              />

              <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
                <span className="h-px flex-1 bg-line" aria-hidden="true" />
                <span>{t('welcome.or', 'or')}</span>
                <span className="h-px flex-1 bg-line" aria-hidden="true" />
              </div>

              <button
                type="button"
                onClick={onContinueOffline}
                disabled={auth.busy}
                className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-line-strong bg-canvas-soft px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-surface-hover disabled:opacity-50 dark:bg-surface-sunk"
              >
                <WifiOff className="h-4 w-4" aria-hidden="true" />
                <span>{t('welcome.continueOffline', 'Continue offline')}</span>
              </button>
              <p className="text-center text-[11px] leading-relaxed text-ink-muted">
                {t(
                  'welcome.offlineHint',
                  'You can sign in later from Settings, under Account & Sync.'
                )}
              </p>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
