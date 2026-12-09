import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { X, Check } from 'lucide-react';
import { BrainDumpItem } from '../../types';
import { soundEngine } from '../../utils/audioSynth';
import { useI18n } from '../../utils/i18n';
import { FADE_TRANSITION } from '../../utils/motion';
import { useUiPrefs } from '../../utils/uiPrefs';

interface EditBrainDumpModalProps {
  item: BrainDumpItem | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (updatedItem: BrainDumpItem) => void;
}

export const EditBrainDumpModal: React.FC<EditBrainDumpModalProps> = ({
  item,
  isOpen,
  onClose,
  onSave,
}) => {
  const { t } = useI18n();
  const { hideExtraInfo } = useUiPrefs();
  const [content, setContent] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);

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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={FADE_TRANSITION}
        className="w-full max-w-lg p-5 sm:p-6 rounded-[28px] bg-white dark:bg-surface border border-line dark:border-line shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3 border-b border-line dark:border-line">
          <div>
            <h3 className="font-display text-base sm:text-lg font-bold text-ink dark:text-ink">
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
            className="p-2 rounded-full hover:bg-surface-muted dark:hover:bg-surface-muted text-ink-muted dark:text-ink-muted transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Input */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-ink dark:text-ink">
            {t('braindump.thoughtContent')}
          </label>
          <textarea
            ref={inputRef}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={4}
            placeholder={t('braindump.editPlaceholder')}
            className="w-full p-3.5 rounded-2xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line text-sm text-ink dark:text-ink focus:outline-none focus:ring-2 focus:ring-accent resize-none leading-relaxed font-medium"
          />
          {!hideExtraInfo && (
            <p className="text-[11px] text-ink-muted dark:text-ink-muted">
              {t('common.saveShortcutPrefix', 'Press')}{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-line border border-line dark:border-line-strong text-[10px] font-mono">⌘/Ctrl + Enter</kbd>{' '}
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
            className="px-6 py-2.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg font-bold text-xs sm:text-sm shadow-md flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
          >
            <Check className="w-4 h-4 stroke-[2.5]" />
            <span>{t('braindump.saveChanges')}</span>
          </button>
        </div>

      </motion.div>
    </div>
  );
};
