import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Calendar as CalendarIcon,
  Clock,
  Star,
  Trash2,
  CheckCheck,
} from 'lucide-react';
import { BujoEntry, ENERGY_LEVELS, SpaceItem } from '../../types';
import { getSpaceIconComponent, DEFAULT_SPACE_COLOR } from '../Spaces/spaceIcons';
import {
  getTodayKey,
  shiftDate,
  formatDateDisplay,
  getRelativeDayLabel,
} from '../../utils/dateUtils';
import { soundEngine } from '../../utils/audioSynth';
import {
  useI18n,
  getEnergyLabel,
  formatMinutes,
} from '../../utils/i18n';
import { getLocalizedTaskTitle } from '../UnstickModal';
import { MaterialExpressiveDatePicker } from '../common/MaterialExpressiveDatePicker';
import { FADE_TRANSITION } from '../../utils/motion';

interface MigrateOverdueModalProps {
  isOpen: boolean;
  onClose: () => void;
  overdueTasks: BujoEntry[];
  onMigrateEntries: (entryIds: string[], targetDate: string) => void;
  onCompleteEntry: (entry: BujoEntry) => void;
  onDeleteEntry: (id: string) => void;
  spaceItems?: SpaceItem[];
}

export const MigrateOverdueModal: React.FC<MigrateOverdueModalProps> = ({
  isOpen,
  onClose,
  overdueTasks,
  onMigrateEntries,
  onCompleteEntry,
  onDeleteEntry,
  spaceItems = [],
}) => {
  const { t, language, isRtl, localizeDigits } = useI18n();
  const todayStr = getTodayKey();
  const tomorrowStr = shiftDate(todayStr, 1);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchTargetDate, setBatchTargetDate] = useState<string>(todayStr);

  // Sync selection whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setBatchTargetDate(todayStr);
      setSelectedIds(new Set(overdueTasks.map((task) => task.id)));
    }
  }, [isOpen, todayStr]);

  // Keep selectedIds pruned to existing overdueTasks
  useEffect(() => {
    if (!isOpen) return;
    const validIds = new Set(overdueTasks.map((task) => task.id));
    setSelectedIds((prev) => {
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
      });
      return next;
    });
  }, [overdueTasks, isOpen]);

  // Auto-close cleanly when all overdue tasks are handled while open
  useEffect(() => {
    if (isOpen && overdueTasks.length === 0) {
      onClose();
    }
  }, [isOpen, overdueTasks.length, onClose]);

  // Lock background scroll & hide FAB while full-screen modal is open
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('app:modal-state-change', { detail: { isOpen } })
    );
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen]);

  // Escape key closes modal (unless a child date picker dialog is open)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.querySelector('[data-datepicker-open="true"]')) return;
        soundEngine.playPop();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Lookup map for linked Work/Study items
  const spaceItemMap = useMemo(() => {
    const map = new Map<string, SpaceItem>();
    for (const item of spaceItems) {
      map.set(item.id, item);
    }
    return map;
  }, [spaceItems]);

  // Group overdue tasks chronologically by original date
  const groupedByDate = useMemo(() => {
    const groups: Record<string, BujoEntry[]> = {};
    for (const task of overdueTasks) {
      if (!groups[task.date]) groups[task.date] = [];
      groups[task.date].push(task);
    }
    return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
  }, [overdueTasks]);

  if (typeof document === 'undefined') return null;

  const allSelected =
    overdueTasks.length > 0 && selectedIds.size === overdueTasks.length;

  const handleToggleSelectAll = () => {
    soundEngine.playPop();
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(overdueTasks.map((task) => task.id)));
    }
  };

  const handleToggleOne = (id: string) => {
    soundEngine.playPop();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleBatchMigrate = () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    onMigrateEntries(ids, batchTargetDate || todayStr);
  };

  const formatNum = (n: number) => localizeDigits(n);

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          id="migrate-overdue-fullscreen"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={FADE_TRANSITION}
          dir={isRtl ? 'rtl' : 'ltr'}
          role="dialog"
          aria-modal="true"
          aria-labelledby="migrate-overdue-title"
          className="fixed inset-0 z-50 w-full h-full bg-canvas-soft dark:bg-canvas text-ink dark:text-ink flex flex-col overflow-hidden text-start"
        >
          {/* Sticky Full-Screen Top Bar */}
          <div className="shrink-0 sticky top-0 z-20 bg-surface-muted/95 dark:bg-surface/95 backdrop-blur-md px-4 sm:px-8 py-3.5 border-b border-line dark:border-line flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  onClose();
                }}
                aria-label={t('common.back', 'Back')}
                className="min-h-[40px] p-2 -ms-2 rounded-xl text-ink-muted dark:text-ink-muted hover:bg-line dark:hover:bg-line-strong transition-colors flex items-center gap-1.5 font-medium text-sm shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
                <span className="hidden sm:inline">{t('common.back', 'Back')}</span>
              </button>

              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 flex items-center justify-center shrink-0">
                  <ArrowRight className="w-5 h-5 rtl:rotate-180" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="migrate-overdue-title"
                    className="font-display text-base sm:text-lg font-extrabold text-ink dark:text-ink leading-tight truncate"
                  >
                    {t('journal.migrateModalTitle')}
                  </h2>
                  <p className="text-xs text-ink-muted dark:text-ink-muted font-medium mt-0.5 tabular-nums truncate">
                    {t('journal.migrateModalSub').replace('{count}', formatNum(overdueTasks.length))}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Selection & Target Date Sub-Toolbar */}
          <div className="shrink-0 bg-canvas dark:bg-surface border-b border-line dark:border-line px-4 sm:px-8 py-3">
            <div className="max-w-3xl mx-auto w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={handleToggleSelectAll}
                className="inline-flex items-center gap-2.5 text-xs font-bold text-ink dark:text-ink min-h-[40px] px-2 -mx-2 rounded-xl hover:bg-surface-muted dark:hover:bg-surface-hover transition-colors self-start cursor-pointer"
              >
                <span
                  className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                    allSelected
                      ? 'bg-accent border-accent text-accent-fg'
                      : 'bg-white dark:bg-surface border-line-strong dark:border-line-strong'
                  }`}
                >
                  {allSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </span>
                <span className="tabular-nums">
                  {allSelected ? t('journal.deselectAll') : t('journal.selectAll')} (
                  {formatNum(selectedIds.size)}/{formatNum(overdueTasks.length)})
                </span>
              </button>

              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-1 rounded-xl bg-white dark:bg-surface-sunk p-1 border border-line dark:border-line-strong">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setBatchTargetDate(todayStr);
                    }}
                    className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      batchTargetDate === todayStr
                        ? 'bg-accent text-accent-fg shadow-2xs'
                        : 'text-ink/80 dark:text-ink/85 hover:bg-surface-muted dark:hover:bg-surface-hover hover:text-ink dark:hover:text-ink'
                    }`}
                  >
                    {t('journal.jumpToday')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setBatchTargetDate(tomorrowStr);
                    }}
                    className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      batchTargetDate === tomorrowStr
                        ? 'bg-accent text-accent-fg shadow-2xs'
                        : 'text-ink/80 dark:text-ink/85 hover:bg-surface-muted dark:hover:bg-surface-hover hover:text-ink dark:hover:text-ink'
                    }`}
                  >
                    {t('journal.tomorrow')}
                  </button>
                </div>

                <MaterialExpressiveDatePicker
                  value={batchTargetDate}
                  onChange={(newDate) => setBatchTargetDate(newDate)}
                  label={t('journal.targetDate')}
                  buttonClassName="py-1.5 px-2.5 rounded-xl text-xs min-h-[40px]"
                />
              </div>
            </div>
          </div>

          {/* Scrollable Overdue Task List Grouped by Original Date */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-8 py-6">
            <div className="max-w-3xl mx-auto w-full space-y-6">
              {groupedByDate.map(([dateStr, groupTasks]) => (
                <div key={dateStr} className="space-y-2.5">
                  {/* Date Divider */}
                  <div className="flex items-center justify-between px-1 pb-1.5 border-b border-line/80 dark:border-line/80">
                    <div className="flex items-center gap-2 text-xs font-bold text-ink-muted dark:text-ink-muted">
                      <CalendarIcon className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span className="text-ink dark:text-ink">
                        {getRelativeDayLabel(dateStr, language)}
                      </span>
                      <span className="opacity-60" aria-hidden="true">·</span>
                      <span>
                        {formatDateDisplay(dateStr, {
                          showDayOfWeek: true,
                          includeYear: false,
                          lang: language,
                        })}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-ink-muted dark:text-ink-muted tabular-nums">
                      {formatNum(groupTasks.length)}{' '}
                      {groupTasks.length === 1 ? t('journal.item') : t('journal.items')}
                    </span>
                  </div>

                  {/* Task Rows */}
                  <div className="space-y-2.5">
                    {groupTasks.map((task) => {
                      const isChecked = selectedIds.has(task.id);
                      const energyMeta =
                        ENERGY_LEVELS.find((l) => l.id === task.energyCost) || ENERGY_LEVELS[0];
                      const linkedSpaceItem = task.linkedItemId
                        ? spaceItemMap.get(task.linkedItemId)
                        : undefined;
                      const LinkedIcon = linkedSpaceItem
                        ? getSpaceIconComponent(linkedSpaceItem.icon)
                        : null;

                      return (
                        <div
                          key={task.id}
                          className={`p-3.5 sm:p-4 rounded-2xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            isChecked
                              ? 'bg-canvas dark:bg-surface-sunk border-accent/60 dark:border-accent-border-soft'
                              : 'bg-white dark:bg-surface border-line dark:border-line'
                          }`}
                        >
                          {/* Left: Checkbox + Content + Inline Meta */}
                          <div className="flex items-start gap-2.5 flex-1 min-w-0">
                            <button
                              type="button"
                              onClick={() => handleToggleOne(task.id)}
                              aria-label={getLocalizedTaskTitle(task.content, language)}
                              className="w-10 h-10 -m-1.5 rounded-xl flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              <span
                                className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                                  isChecked
                                    ? 'bg-accent border-accent text-accent-fg'
                                    : 'bg-white dark:bg-surface border-line-strong dark:border-line-strong'
                                }`}
                              >
                                {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                              </span>
                            </button>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {task.isPriority && (
                                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500 shrink-0" />
                                )}
                                <span className="text-sm font-bold text-ink dark:text-ink break-words leading-snug">
                                  {getLocalizedTaskTitle(task.content, language)}
                                </span>
                              </div>

                              <div className="flex items-center gap-2 mt-1 text-[11px] text-ink-muted dark:text-ink-muted font-medium flex-wrap">
                                <span>
                                  {energyMeta.icon} {getEnergyLabel(energyMeta.id, language)}
                                </span>
                                {(task.time || task.durationMinutes) && (
                                  <>
                                    <span className="opacity-50" aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1 tabular-nums">
                                      <Clock className="w-3 h-3" />
                                      {task.time ? localizeDigits(task.time) : ''}
                                      {task.time && task.durationMinutes ? ' • ' : ''}
                                      {task.durationMinutes
                                        ? formatMinutes(task.durationMinutes, language)
                                        : ''}
                                    </span>
                                  </>
                                )}
                                {linkedSpaceItem && LinkedIcon && (
                                  <>
                                    <span className="opacity-50" aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1 font-semibold text-ink dark:text-ink">
                                      <span
                                        className="w-2 h-2 rounded-full shrink-0"
                                        style={{
                                          backgroundColor:
                                            linkedSpaceItem.color || DEFAULT_SPACE_COLOR,
                                        }}
                                        aria-hidden="true"
                                      />
                                      <LinkedIcon className="w-3 h-3 opacity-80 shrink-0" />
                                      <span>{linkedSpaceItem.title}</span>
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Right: 1-tap Individual Triage Actions */}
                          <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center flex-wrap">
                            <button
                              type="button"
                              onClick={() => onMigrateEntries([task.id], todayStr)}
                              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-accent-tint dark:bg-accent-tint hover:bg-accent-tint-done dark:hover:bg-accent-tint-hover text-accent-text-strong dark:text-accent-soft-bright border border-accent/35 dark:border-accent/40 text-xs font-bold flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
                              title={t('journal.moveToToday')}
                            >
                              <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                              <span>{t('journal.jumpToday')}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => onMigrateEntries([task.id], tomorrowStr)}
                              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-surface-muted dark:bg-surface-hover hover:bg-accent-tint dark:hover:bg-accent-tint text-ink dark:text-ink hover:text-accent-text-strong dark:hover:text-accent-soft-bright border border-line-strong dark:border-line-strong text-xs font-bold flex items-center gap-1 transition-colors whitespace-nowrap shadow-2xs cursor-pointer"
                              title={t('journal.moveToTomorrow')}
                            >
                              <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                              <span>{t('journal.tomorrow')}</span>
                            </button>

                            <MaterialExpressiveDatePicker
                              value={tomorrowStr}
                              onChange={(chosenDate) => onMigrateEntries([task.id], chosenDate)}
                              label={t('journal.moveToSpecificDate')}
                              renderTrigger={({ onClick }) => (
                                <button
                                  type="button"
                                  onClick={onClick}
                                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-surface hover:bg-surface-muted dark:hover:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong hover:border-accent dark:hover:border-accent text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-2xs cursor-pointer"
                                  title={t('journal.moveToSpecificDate')}
                                  aria-label={t('journal.moveToSpecificDate')}
                                >
                                  <CalendarIcon className="w-3.5 h-3.5 text-accent-text dark:text-accent shrink-0" />
                                  <span>{t('journal.pickDate')}</span>
                                </button>
                              )}
                            />

                            <button
                              type="button"
                              onClick={() => onCompleteEntry(task)}
                              className="w-10 h-10 rounded-xl bg-surface-muted dark:bg-surface-muted hover:bg-accent text-accent-text dark:text-accent hover:text-accent-fg flex items-center justify-center transition-colors cursor-pointer"
                              title={t('journal.markDoneAlready')}
                              aria-label={t('journal.markDoneAlready')}
                            >
                              <CheckCheck className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => onDeleteEntry(task.id)}
                              className="w-10 h-10 rounded-xl text-[#B3261E] hover:bg-[#FFE9E9] dark:hover:bg-[#432125] flex items-center justify-center transition-colors cursor-pointer"
                              title={t('common.delete')}
                              aria-label={t('common.delete')}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Sticky Bottom Batch Action Bar */}
          <div className="shrink-0 border-t border-line dark:border-line bg-surface-muted/95 dark:bg-surface/95 backdrop-blur-md px-4 sm:px-8 py-3.5 pb-[max(env(safe-area-inset-bottom),0.875rem)]">
            <div className="max-w-3xl mx-auto w-full flex items-center justify-between gap-3">
              <div className="text-xs font-medium text-ink-muted dark:text-ink-muted truncate">
                <span className="font-bold text-ink dark:text-ink tabular-nums">
                  {formatNum(selectedIds.size)}/{formatNum(overdueTasks.length)}
                </span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>
                  {t('journal.migrateTo')}{' '}
                  <strong className="text-ink dark:text-ink">
                    {batchTargetDate === todayStr
                      ? t('journal.jumpToday')
                      : batchTargetDate === tomorrowStr
                      ? t('journal.tomorrow')
                      : formatDateDisplay(batchTargetDate, {
                          showDayOfWeek: false,
                          includeYear: false,
                          lang: language,
                        })}
                  </strong>
                </span>
              </div>

              <button
                type="button"
                onClick={handleBatchMigrate}
                disabled={selectedIds.size === 0}
                className="min-h-[44px] px-5 sm:px-6 py-2.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-sm font-extrabold shadow-xs flex items-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                <span className="tabular-nums">
                  {t('journal.migrateSelected').replace('{count}', formatNum(selectedIds.size))}
                </span>
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
