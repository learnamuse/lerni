import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Download, Loader2, X } from 'lucide-react';
import { useI18n } from '../../utils/i18n';
import { getMotionPresets, presence } from '../../utils/motion';

interface AppUpdateBannerProps {
  visible: boolean;
  isApplying: boolean;
  onUpdate: () => void;
  onDismiss: () => void;
}

export const AppUpdateBanner: React.FC<AppUpdateBannerProps> = ({
  visible,
  isApplying,
  onUpdate,
  onDismiss,
}) => {
  const { t } = useI18n();
  const motionPresets = getMotionPresets();

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          id="app-update-banner"
          role="status"
          aria-live="polite"
          {...presence(motionPresets.fadeUp)}
          className="fixed z-40 bottom-[calc(9.75rem+env(safe-area-inset-bottom))] md:bottom-6 inset-x-4 md:inset-x-auto md:start-24 lg:start-28 md:max-w-sm rounded-2xl bg-surface-raised dark:bg-surface border border-line-strong dark:border-line-strong shadow-xl p-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-accent-tint border border-accent/40 text-accent-text-strong dark:text-accent flex items-center justify-center shrink-0">
              <Download className="w-4 h-4" aria-hidden="true" />
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-ink dark:text-ink leading-snug">
                {t('update.availableTitle', 'Update available')}
              </p>
              <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5 leading-relaxed">
                {t(
                  'update.availableDesc',
                  'A new version of Lerni is cached and ready. Reload now or update later in Settings.'
                )}
              </p>

              <div className="flex items-center gap-2 mt-3 flex-wrap">
                <button
                  id="btn-app-update-now"
                  type="button"
                  onClick={onUpdate}
                  disabled={isApplying}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl press bg-accent hover:bg-accent-hover disabled:opacity-60 text-accent-fg text-xs font-bold shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  {isApplying && <Loader2 className="w-3.5 h-3.5 motion-safe:animate-spin" aria-hidden="true" />}
                  <span>
                    {isApplying
                      ? t('update.updating', 'Updating…')
                      : t('update.updateNow', 'Update now')}
                  </span>
                </button>

                <button
                  id="btn-app-update-later"
                  type="button"
                  onClick={onDismiss}
                  disabled={isApplying}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-surface-muted dark:bg-surface-hover hover:bg-line dark:hover:bg-line-strong text-ink dark:text-ink text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
                >
                  {t('update.later', 'Later')}
                </button>
              </div>
            </div>

            <button
              id="btn-app-update-close"
              type="button"
              onClick={onDismiss}
              disabled={isApplying}
              aria-label={t('common.close', 'Close')}
              className="min-h-[36px] min-w-[36px] -mt-1 -me-1 inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface-muted dark:hover:bg-surface-hover transition-colors cursor-pointer shrink-0 disabled:opacity-60"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
