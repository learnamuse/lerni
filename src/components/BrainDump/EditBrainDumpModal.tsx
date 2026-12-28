import React, { useState, useEffect, useRef, useId } from 'react';
import { motion, AnimatePresence, useIsPresent } from 'motion/react';
import { X, Check } from 'lucide-react';
import { BrainDumpItem } from '../../types';
import { soundEngine } from '../../utils/audioSynth';
import { useI18n } from '../../utils/i18n';
import { FADE_TRANSITION, useMotionPresets, presence } from '../../utils/motion';
import { useUiPrefs } from '../../utils/uiPrefs';
import { FloatingTextarea } from '../common/FloatingField';
import { useDialog } from '../common/useDialog';

interface EditBrainDumpModalProps {
  item: BrainDumpItem | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (updatedItem: BrainDumpItem) => void;
}

const EditBrainDumpModalInner: React.FC<EditBrainDumpModalProps> = ({
  item,
  isOpen,
  onClose,
  onSave,
}) => {
  const { t } = useI18n();
  const { hideExtraInfo } = useUiPrefs();
  const [content, setContent] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const isPresent = useIsPresent();
  const m = useMotionPresets();
  const dialogRef = useDialog(isOpen && !!item && isPresent, onClose);

  useEffect(() => {
    if (item && isOpen) {
      setContent(item.content);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 100);
    }
  }, [item, isOpen]);

  if (!isOpen || !item) return null;

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!content.trim()) return;

    const updated: BrainDumpItem = {
      ...item,
      content: content.trim(),
    };

    onSave(updated);
    soundEngine.playGentleChime();
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <motion.div {...presence(m.backdrop)} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
      <motion.div
        {...presence(m.dialog)}
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-lg p-5 sm:p-6 rounded-card bg-surface-raised dark:bg-surface border border-line dark:border-line shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3 border-b border-line dark:border-line">
          <div>
            <h3 id={titleId} className="font-display text-base sm:text-lg font-bold text-ink dark:text-ink">
              {t('braindump.editModalTitle')}
            </h3>
            {!hideExtraInfo && (
              <p className="text-xs text-ink-muted dark:text-ink-muted font-medium">
                {t('braindump.editModalSub')}
              </p>
            )}
          </div>

          <button
            onClick={() => {
              soundEngine.playPop();
              onClose();
            }}
            aria-label={t('common.close')}
            className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center rounded-full hover:bg-surface-muted dark:hover:bg-surface-muted text-ink-muted dark:text-ink-muted transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Content Input */}
        <div className="space-y-1.5 pt-1">
          <FloatingTextarea
            ref={inputRef}
            label={t('braindump.thoughtContent')}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={4}
            placeholder={t('braindump.editPlaceholder')}
            textareaClassName="resize-none"
          />
          {!hideExtraInfo && (
            <p className="text-xs text-ink-muted dark:text-ink-muted">
              {t('common.saveShortcutPrefix', 'Press')}{' '}
              <kbd dir="ltr" className="inline-block px-1.5 py-0.5 rounded bg-surface-raised dark:bg-line border border-line dark:border-line-strong text-[11px] font-mono">⌘/Ctrl + Enter</kbd>{' '}
              {t('common.saveShortcutSuffix', 'to save')}
            </p>
          )}
        </div>

        {/* Modal Actions */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-line dark:border-line">
          <button
            type="button"
            onClick={() => {
              soundEngine.playPop();
              onClose();
            }}
            className="px-4 py-2.5 rounded-full text-xs font-bold text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-muted transition-colors"
          >
            {t('common.cancel')}
          </button>

          <button
            type="button"
            onClick={() => handleSubmit()}
            disabled={!content.trim()}
            className="px-6 py-2.5 rounded-full press bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg font-bold text-xs sm:text-sm shadow-md flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
          >
            <Check className="w-4 h-4 stroke-[2.5]" />
            <span>{t('braindump.saveChanges')}</span>
          </button>
        </div>

      </motion.div>
    </motion.div>
  );
};

export const EditBrainDumpModal: React.FC<EditBrainDumpModalProps> = (props) => (
  <AnimatePresence>
    {props.isOpen && props.item && <EditBrainDumpModalInner {...props} />}
  </AnimatePresence>
);
