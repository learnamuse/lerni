import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { PenLine, Mic, ChevronRight } from 'lucide-react';
import { soundEngine } from '../../utils/audioSynth';
import { useI18n } from '../../utils/i18n';
import { presetProps } from '../../utils/motion';
import { useDialog } from './useDialog';

interface AddEntryModeChooserProps {
  isOpen: boolean;
  mode: 'journal' | 'habit';
  onClose: () => void;
  onSelectManual: () => void;
  onSelectVoice: () => void;
  aiConfigured?: boolean;
}

export const AddEntryModeChooser: React.FC<AddEntryModeChooserProps> = ({
  isOpen,
  mode,
  onClose,
  onSelectManual,
  onSelectVoice,
  aiConfigured = true,
}) => {
  const { t } = useI18n();
  const dialogRef = useDialog<HTMLDivElement>(isOpen, onClose);

  // Bottom-anchored on phones (slides up), centered dialog from `sm` up.
  const isBottomSheet =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    !window.matchMedia('(min-width: 640px)').matches;

  const title = mode === 'journal' ? t('addChooser.journalTitle') : t('addChooser.habitTitle');

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          ref={dialogRef}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          {/* Backdrop */}
          <motion.div
            {...presetProps('backdrop')}
            onClick={() => {
              soundEngine.playPop();
              onClose();
            }}
            className="fixed inset-0 bg-black/45 backdrop-blur-xs"
          />

          {/* Simplified Chooser Card */}
          <motion.div
            id={`add-mode-chooser-${mode}`}
            {...presetProps(isBottomSheet ? 'sheet' : 'dialog')}
            className="relative z-10 w-full sm:max-w-md rounded-t-card sm:rounded-card bg-canvas-soft dark:bg-canvas border border-line dark:border-line shadow-2xl p-4 sm:p-5"
          >
            <div className="space-y-3">
              {/* 1. Manual Addition */}
              <button
                id={`chooser-manual-${mode}`}
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  onSelectManual();
                }}
                className="press w-full min-h-[100px] p-5 rounded-2xl bg-surface-raised dark:bg-surface border border-line dark:border-line hover:border-accent dark:hover:border-accent/70 text-start flex items-center gap-4 transition-colors duration-150 ease-out cursor-pointer group"
              >
                <div className="w-14 h-14 rounded-2xl bg-surface-muted dark:bg-surface-muted text-accent-text dark:text-accent flex items-center justify-center shrink-0">
                  <PenLine className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0 font-display text-base font-bold text-ink dark:text-ink">
                  {t('addChooser.manualTitle')}
                </div>
                <ChevronRight className="w-5 h-5 text-ink-muted dark:text-ink-muted shrink-0 rtl:rotate-180" />
              </button>

              {/* 2. Voice-Assisted Addition */}
              <button
                id={`chooser-voice-${mode}`}
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  onSelectVoice();
                }}
                className="press w-full min-h-[100px] p-5 rounded-2xl bg-surface-raised dark:bg-surface border border-accent/60 dark:border-accent/40 hover:border-accent text-start flex items-center gap-4 transition-colors duration-150 ease-out cursor-pointer group"
              >
                <div className="w-14 h-14 rounded-2xl bg-accent text-accent-fg flex items-center justify-center shrink-0">
                  <Mic className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0 space-y-0.5">
                  <div className="font-display text-base font-bold text-ink dark:text-ink">
                    {t('addChooser.voiceTitle')}
                  </div>
                  {!aiConfigured && (
                    <div className="text-xs font-medium text-ink-muted dark:text-ink-muted leading-snug">
                      {t('addChooser.voiceNoKeyHint', 'Dictation only — add an AI key in Settings for auto-fill.')}
                    </div>
                  )}
                </div>
                <ChevronRight className="w-5 h-5 text-accent-text dark:text-accent shrink-0 rtl:rotate-180" />
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
