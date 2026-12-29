import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  Star,
  Clock,
  Zap,
  ArrowLeft,
  ArrowRight,
  Calendar as CalendarIcon,
  CheckSquare,
  CalendarClock,
  FileText,
  X,
  Minus,
  Check,
  Circle,
} from 'lucide-react';
import { BujoEntry, BujoType, EnergyLevel, ENERGY_LEVELS, SpaceItem } from '../../types';
import { soundEngine } from '../../utils/audioSynth';
import { getTodayKey, shiftDate, getRelativeDayLabel } from '../../utils/dateUtils';
import { useI18n, getEnergyLabel, formatMinutes } from '../../utils/i18n';
import { FADE_TRANSITION, FAST_FADE, presetProps } from '../../utils/motion';
import { MaterialExpressiveDatePicker } from '../common/MaterialExpressiveDatePicker';
import { MaterialExpressiveTimePicker } from '../common/MaterialExpressiveTimePicker';
import { SpaceItemPicker } from '../common/SpaceItemPicker';
import { getSpaceIconComponent } from '../Spaces/spaceIcons';
import { FloatingInput } from '../common/FloatingField';
import { useDialog } from '../common/useDialog';

interface AddBujoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddEntry: (entry: BujoEntry) => void;
  defaultDate: string;
  currentEnergy?: EnergyLevel;
  spaceItems?: SpaceItem[];
  initialDraft?: Partial<BujoEntry> | null;
}

type BujoStepId =
  | 'type'
  | 'content'
  | 'priority'
  | 'date'
  | 'time'
  | 'duration'
  | 'energy'
  | 'space';

const TYPE_META: Record<
  BujoType,
  { icon: React.ComponentType<{ className?: string }>; typeKey: string }
> = {
  task: { icon: CheckSquare, typeKey: 'journal.typeTask' },
  event: { icon: CalendarClock, typeKey: 'journal.typeEvent' },
  note: { icon: FileText, typeKey: 'journal.typeNote' },
};

export const AddBujoModal: React.FC<AddBujoModalProps> = ({
  isOpen,
  onClose,
  onAddEntry,
  defaultDate,
  currentEnergy = 'low',
  spaceItems = [],
  initialDraft,
}) => {
  const { t, language, isRtl, localizeDigits } = useI18n();
  const todayStr = getTodayKey();
  const tomorrowStr = shiftDate(todayStr, 1);
  const nextWeekStr = shiftDate(todayStr, 7);

  const [step, setStep] = useState(0);
  const [content, setContent] = useState('');
  const [type, setType] = useState<BujoType>('task');
  const [targetDate, setTargetDate] = useState<string>(defaultDate || todayStr);
  const [targetTime, setTargetTime] = useState<string>('');
  const [durationMinutes, setDurationMinutes] = useState<string>('');
  const [energyCost, setEnergyCost] = useState<EnergyLevel>(currentEnergy);
  const [isPriority, setIsPriority] = useState(false);
  const [linkedItemId, setLinkedItemId] = useState<string | undefined>(undefined);

  const inputRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);

  const stepIds = useMemo<BujoStepId[]>(() => {
    const ids: BujoStepId[] = [
      'type',
      'content',
      'priority',
      'date',
      'time',
      'duration',
      'energy',
    ];
    if (spaceItems.length > 0) ids.push('space');
    return ids;
  }, [spaceItems.length]);

  const currentStepId = stepIds[Math.min(step, stepIds.length - 1)];

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setStep(0);
      setTargetDate(initialDraft?.date || defaultDate || todayStr);
      setTargetTime(initialDraft?.time || '');
      setDurationMinutes(initialDraft?.durationMinutes ? String(initialDraft.durationMinutes) : '');
      setContent(initialDraft?.content || '');
      setType(initialDraft?.type || 'task');
      setEnergyCost(initialDraft?.energyCost || currentEnergy);
      setIsPriority(Boolean(initialDraft?.isPriority));
      setLinkedItemId(initialDraft?.linkedItemId);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialDraft, defaultDate, todayStr, currentEnergy]);

  useEffect(() => {
    if (isOpen && currentStepId === 'content') {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 80);
      return () => clearTimeout(timer);
    }
  }, [isOpen, currentStepId]);

  const dialogRef = useDialog<HTMLDivElement>(isOpen, () => {
    if (document.querySelector('[data-datepicker-open="true"]')) return;
    onClose();
  });

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('app:modal-state-change', { detail: { isOpen } })
    );
  }, [isOpen]);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!content.trim()) return;

    const parsedDuration = durationMinutes ? parseInt(durationMinutes, 10) : undefined;

    const newEntry: BujoEntry = {
      id: `bujo-${Date.now()}`,
      date: targetDate || todayStr,
      time: targetTime.trim() ? targetTime.trim() : undefined,
      durationMinutes:
        parsedDuration && !isNaN(parsedDuration) && parsedDuration > 0 ? parsedDuration : undefined,
      type,
      status: 'open',
      content: content.trim(),
      energyCost,
      isPriority,
      linkedItemId: linkedItemId || undefined,
      createdAt: Date.now(),
    };

    onAddEntry(newEntry);
    soundEngine.playGentleChime();
    onClose();
  };

  const canAdvanceCurrentStep = currentStepId !== 'content' || Boolean(content.trim());
  const isLastStep = step >= stepIds.length - 1;

  const handleNext = () => {
    if (!canAdvanceCurrentStep || isLastStep) return;
    soundEngine.playPop();
    setStep((s) => Math.min(stepIds.length - 1, s + 1));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if ((e.metaKey || e.ctrlKey) && content.trim()) {
        handleSubmit();
      } else if (!isLastStep && content.trim()) {
        handleNext();
      } else if (isLastStep && content.trim()) {
        handleSubmit();
      }
    }
  };

  const handleAdjustDuration = (delta: number) => {
    soundEngine.playPop();
    const cur = parseInt(durationMinutes || '0', 10);
    const next = cur + delta;
    if (next <= 0) {
      setDurationMinutes('');
    } else {
      setDurationMinutes(String(Math.min(720, next)));
    }
  };

  const parsedDurationPreview = durationMinutes ? parseInt(durationMinutes, 10) : 0;
  const activeEnergyMeta = ENERGY_LEVELS.find((l) => l.id === energyCost) || ENERGY_LEVELS[0];
  const selectedSpace = useMemo(
    () => spaceItems.find((item) => item.id === linkedItemId) || null,
    [spaceItems, linkedItemId]
  );
  const SelectedSpaceIcon = selectedSpace ? getSpaceIconComponent(selectedSpace.icon) : null;
  const dateShortcuts = [
    { label: t('date.today', 'Today'), value: todayStr },
    { label: t('date.tomorrow', 'Tomorrow'), value: tomorrowStr },
    { label: t('date.inOneWeek', '+1 Week'), value: nextWeekStr },
  ];

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAdvanceCurrentStep) return;
    if (!isLastStep) {
      handleNext();
      return;
    }
    handleSubmit();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          ref={dialogRef}
          id="bujo-modal-fullscreen"
          dir={isRtl ? 'rtl' : 'ltr'}
          {...presetProps('fullscreen')}
          className="fixed inset-x-0 top-[var(--vv-top,0px)] bottom-[var(--vv-bottom,0px)] z-50 w-full bg-canvas-soft dark:bg-canvas text-ink dark:text-ink flex flex-col overflow-hidden text-start"
          role="dialog"
          aria-modal="true"
          aria-label={t('journal.newEntryModalTitle')}
        >
          {/* Sticky Header */}
          <div className="shrink-0 sticky top-0 z-20 bg-canvas-soft/95 dark:bg-canvas/95 backdrop-blur-xs px-4 sm:px-8 py-3.5 border-b border-line dark:border-surface-hover flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  onClose();
                }}
                className="min-w-11 min-h-[44px] px-2.5 -ms-2 rounded-xl text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-sunk dark:hover:bg-surface-sunk transition-colors flex items-center justify-center gap-1.5 font-bold text-sm shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                aria-label={t('common.back', 'Back')}
              >
                <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
                <span className="hidden sm:inline whitespace-nowrap">{t('common.back', 'Back')}</span>
              </button>

              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent flex items-center justify-center shrink-0">
                  <Plus className="w-5 h-5 stroke-[2.5]" />
                </div>
                <h2 className="font-display text-base sm:text-lg font-bold text-ink dark:text-ink leading-tight truncate">
                  {t('journal.newEntryModalTitle')}
                </h2>
              </div>
            </div>

            {!isLastStep && content.trim() && (
              <button
                type="button"
                onClick={() => handleSubmit()}
                className="min-h-11 px-3.5 py-2 rounded-xl bg-accent-tint dark:bg-accent-tint hover:bg-accent hover:text-accent-fg text-accent-text-strong dark:text-accent text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>{t('common.saveNow', 'Save now')}</span>
              </button>
            )}
          </div>

          {/* Centered Single-Decision Step Area */}
          <form
            id="add-bujo-form"
            onSubmit={handleFormSubmit}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-8 py-4 sm:py-10 flex flex-col items-center"
          >
            <div className="w-full max-w-lg my-auto">
              <AnimatePresence mode="wait">
                {currentStepId === 'type' && (
                  <motion.div
                    key="bujo-step-type"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={FAST_FADE}
                    className="bg-surface-raised dark:bg-surface border border-line dark:border-line rounded-card p-5 sm:p-6 shadow-2xs space-y-4"
                  >
                    <h3 className="text-sm font-bold text-ink dark:text-ink">
                      {t('journal.entryType')}
                    </h3>
                    <div className="grid grid-cols-3 gap-2.5">
                      {(Object.keys(TYPE_META) as BujoType[]).map((tKey) => {
                        const item = TYPE_META[tKey];
                        const TypeIcon = item.icon;
                        const isSelected = type === tKey;
                        return (
                          <button
                            key={tKey}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => {
                              setType(tKey);
                              soundEngine.playPop();
                            }}
                            className={`min-h-[76px] p-3 rounded-2xl border text-center transition-colors duration-150 ease-out flex flex-col items-center justify-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                              isSelected
                                ? 'bg-accent text-accent-fg border-accent shadow-xs font-bold'
                                : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted dark:hover:bg-surface-hover'
                            }`}
                          >
                            <TypeIcon className="w-5 h-5 shrink-0" />
                            <span className="text-xs sm:text-sm font-bold leading-none whitespace-nowrap">
                              {t(item.typeKey)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}

                {currentStepId === 'content' && (
                  <motion.div
                    key="bujo-step-content"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={FAST_FADE}
                    className="bg-surface-raised dark:bg-surface border border-line dark:border-line rounded-card p-5 sm:p-6 shadow-2xs"
                  >
                    <FloatingInput
                      id="bujo-content-input"
                      ref={inputRef}
                      type="text"
                      label={t('journal.entryContent')}
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                      onKeyDown={handleKeyDown}
                      inputClassName="min-h-[54px] text-[15px]"
                      endAdornment={
                        content ? (
                          <button
                            type="button"
                            onClick={() => {
                              setContent('');
                              inputRef.current?.focus();
                            }}
                            aria-label={t('journal.clear', 'Clear')}
                            className="w-8 h-8 rounded-xl flex items-center justify-center text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-sunk dark:hover:bg-surface-hover transition-colors cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        ) : undefined
                      }
                    />
                  </motion.div>
                )}

                {currentStepId === 'priority' && (
                  <motion.div
                    key="bujo-step-priority"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={FAST_FADE}
                    className="bg-surface-raised dark:bg-surface border border-line dark:border-line rounded-card p-5 sm:p-6 shadow-2xs space-y-4"
                  >
                    <h3 className="text-sm font-bold text-ink dark:text-ink">
                      {t('journal.priority')}
                    </h3>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        aria-pressed={!isPriority}
                        onClick={() => {
                          soundEngine.playPop();
                          setIsPriority(false);
                        }}
                        className={`min-h-[64px] px-4 py-3 rounded-2xl border flex items-center justify-center gap-2 text-xs sm:text-sm font-bold transition-colors duration-150 ease-out cursor-pointer ${
                          !isPriority
                            ? 'bg-accent text-accent-fg border-accent shadow-xs'
                            : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted dark:hover:bg-surface-hover'
                        }`}
                      >
                        <Circle className="w-4 h-4 shrink-0" />
                        <span>{t('voiceAdd.noPriority', 'Standard')}</span>
                      </button>

                      <button
                        type="button"
                        aria-pressed={isPriority}
                        onClick={() => {
                          soundEngine.playPop();
                          setIsPriority(true);
                        }}
                        className={`min-h-[64px] px-4 py-3 rounded-2xl border flex items-center justify-center gap-2 text-xs sm:text-sm font-bold transition-colors duration-150 ease-out cursor-pointer ${
                          isPriority
                            ? 'bg-warning-soft text-warning border-warning-border shadow-xs'
                            : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted dark:hover:bg-surface-hover'
                        }`}
                      >
                        <Star className={`w-4 h-4 shrink-0 ${isPriority ? 'fill-warning-border text-warning' : ''}`} />
                        <span>{t('journal.priorityStar', 'Priority Star')}</span>
                      </button>
                    </div>
                  </motion.div>
                )}

                {currentStepId === 'date' && (
                  <motion.div
                    key="bujo-step-date"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={FAST_FADE}
                    className="bg-surface-raised dark:bg-surface border border-line dark:border-line rounded-card p-5 sm:p-6 shadow-2xs space-y-4"
                  >
                    <h3 className="text-sm font-bold text-ink dark:text-ink flex items-center gap-2">
                      <CalendarIcon className="w-4 h-4 text-accent-text dark:text-accent" />
                      <span>{t('journal.targetDate')}</span>
                    </h3>

                    <div className="flex items-center gap-2 flex-wrap">
                      {dateShortcuts.map((shortcut) => {
                        const isActive = targetDate === shortcut.value;
                        return (
                          <button
                            key={shortcut.value}
                            type="button"
                            onClick={() => {
                              soundEngine.playPop();
                              setTargetDate(shortcut.value);
                            }}
                            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap transition-colors duration-150 ease-out cursor-pointer ${
                              isActive
                                ? 'bg-accent text-accent-fg border-accent shadow-2xs'
                                : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted dark:hover:bg-surface-hover'
                            }`}
                          >
                            {shortcut.label}
                          </button>
                        );
                      })}
                    </div>

                    <MaterialExpressiveDatePicker
                      value={targetDate}
                      onChange={(newDate) => setTargetDate(newDate)}
                      label={t('journal.selectDate')}
                      buttonClassName="w-full justify-between"
                    />
                  </motion.div>
                )}

                {currentStepId === 'time' && (
                  <motion.div
                    key="bujo-step-time"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={FAST_FADE}
                    className="bg-surface-raised dark:bg-surface border border-line dark:border-line rounded-card p-5 sm:p-6 shadow-2xs space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-ink dark:text-ink flex items-center gap-2">
                        <Clock className="w-4 h-4 text-accent-text dark:text-accent" />
                        <span>{t('journal.timeOptional')}</span>
                      </h3>
                      {targetTime && (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playPop();
                            setTargetTime('');
                          }}
                          className="text-xs font-bold text-ink-muted dark:text-ink-muted hover:text-danger transition-colors cursor-pointer"
                        >
                          {t('journal.clear', 'Clear')}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {[
                        { label: t('journal.hourPreset1', '9:00'), val: '09:00' },
                        { label: t('journal.hourPreset2', '13:00'), val: '13:00' },
                        { label: t('journal.hourPreset3', '18:00'), val: '18:00' },
                      ].map((preset) => (
                        <button
                          key={preset.val}
                          type="button"
                          onClick={() => {
                            soundEngine.playPop();
                            setTargetTime(targetTime === preset.val ? '' : preset.val);
                          }}
                          className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap tabular-nums transition-colors duration-150 ease-out cursor-pointer ${
                            targetTime === preset.val
                              ? 'bg-accent text-accent-fg border-accent shadow-2xs'
                              : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted dark:hover:bg-surface-hover'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    <MaterialExpressiveTimePicker
                      value={targetTime}
                      onChange={(newTime) => setTargetTime(newTime)}
                      label={t('journal.selectTime')}
                      placeholder={t('journal.noTimeSet')}
                      buttonClassName="w-full justify-between"
                    />
                  </motion.div>
                )}

                {currentStepId === 'duration' && (
                  <motion.div
                    key="bujo-step-duration"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={FAST_FADE}
                    className="bg-surface-raised dark:bg-surface border border-line dark:border-line rounded-card p-5 sm:p-6 shadow-2xs space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-ink dark:text-ink flex items-center gap-2">
                        <Zap className="w-4 h-4 text-accent-text dark:text-accent" />
                        <span>{t('journal.durationOptional')}</span>
                      </h3>
                      {durationMinutes && (
                        <button
                          type="button"
                          onClick={() => {
                            setDurationMinutes('');
                            soundEngine.playPop();
                          }}
                          className="text-xs text-ink-muted dark:text-ink-muted hover:text-danger font-bold transition-colors cursor-pointer"
                        >
                          {t('journal.clear')}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {[15, 25, 45, 60, 90].map((mins) => {
                        const isActive = durationMinutes === String(mins);
                        return (
                          <button
                            key={mins}
                            type="button"
                            onClick={() => {
                              setDurationMinutes(isActive ? '' : String(mins));
                              soundEngine.playPop();
                            }}
                            className={`min-h-11 px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors duration-150 ease-out tabular-nums whitespace-nowrap cursor-pointer ${
                              isActive
                                ? 'bg-accent text-accent-fg border-accent shadow-2xs'
                                : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted dark:hover:bg-surface-hover'
                            }`}
                          >
                            {`${localizeDigits(mins)}${t('habits.minsShortSuffix', 'm')}`}
                          </button>
                        );
                      })}
                    </div>

                    <div className="inline-flex items-center gap-2 bg-canvas-soft dark:bg-surface-sunk p-1.5 rounded-2xl border border-line dark:border-line">
                      <button
                        type="button"
                        onClick={() => handleAdjustDuration(-5)}
                        className="min-w-11 min-h-11 px-3 rounded-xl text-xs font-bold bg-surface-raised dark:bg-surface-hover text-ink-muted dark:text-ink-muted border border-line dark:border-line-strong hover:bg-surface-muted transition-colors flex items-center justify-center gap-0.5 cursor-pointer"
                        aria-label={t('common.decreaseBy5Mins', 'Decrease by 5 mins')}
                      >
                        <Minus className="w-3.5 h-3.5" />
                        <span>{localizeDigits(5)}</span>
                      </button>

                      <input
                        type="number"
                        min="1"
                        max="720"
                        step="5"
                        value={durationMinutes}
                        onChange={(e) => setDurationMinutes(e.target.value)}
                        placeholder={t('journal.mins')}
                        aria-label={t('journal.durationOptional')}
                        className="w-20 min-h-11 px-2 py-1 rounded-xl bg-surface-raised dark:bg-surface border border-line dark:border-line-strong text-sm font-bold text-ink dark:text-ink text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-accent"
                      />

                      <button
                        type="button"
                        onClick={() => handleAdjustDuration(5)}
                        className="min-w-11 min-h-11 px-3 rounded-xl text-xs font-bold bg-surface-raised dark:bg-surface-hover text-ink-muted dark:text-ink-muted border border-line dark:border-line-strong hover:bg-surface-muted transition-colors flex items-center justify-center gap-0.5 cursor-pointer"
                        aria-label={t('common.increaseBy5Mins', 'Increase by 5 mins')}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{localizeDigits(5)}</span>
                      </button>
                    </div>
                  </motion.div>
                )}

                {currentStepId === 'energy' && (
                  <motion.div
                    key="bujo-step-energy"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={FAST_FADE}
                    className="bg-surface-raised dark:bg-surface border border-line dark:border-line rounded-card p-5 sm:p-6 shadow-2xs space-y-4"
                  >
                    <h3 className="text-sm font-bold text-ink dark:text-ink">
                      {t('journal.energyNeeded')}
                    </h3>
                    <div className="grid grid-cols-3 rounded-2xl bg-surface-muted dark:bg-surface-sunk p-1.5 gap-1.5 border border-line dark:border-line">
                      {ENERGY_LEVELS.map((lvl) => (
                        <button
                          key={lvl.id}
                          type="button"
                          aria-pressed={energyCost === lvl.id}
                          onClick={() => {
                            setEnergyCost(lvl.id);
                            soundEngine.playPop();
                          }}
                          className={`min-h-[56px] px-2 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors duration-150 ease-out flex flex-col sm:flex-row items-center justify-center gap-1.5 cursor-pointer ${
                            energyCost === lvl.id
                              ? 'bg-accent text-accent-fg shadow-2xs'
                              : 'text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink'
                          }`}
                          title={getEnergyLabel(lvl.id, language)}
                        >
                          <span className="text-base">{lvl.icon}</span>
                          <span className="capitalize whitespace-nowrap">
                            {getEnergyLabel(lvl.id, language)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}

                {currentStepId === 'space' && (
                  <motion.div
                    key="bujo-step-space"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={FAST_FADE}
                    className="bg-surface-raised dark:bg-surface border border-line dark:border-line rounded-card p-5 sm:p-6 shadow-2xs"
                  >
                    <SpaceItemPicker
                      spaceItems={spaceItems}
                      selectedItemId={linkedItemId}
                      onChange={setLinkedItemId}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </form>

          {/* Sticky Bottom Action Bar */}
          <div className="shrink-0 sticky bottom-0 z-20 bg-canvas-soft/95 dark:bg-canvas/95 backdrop-blur-xs px-4 sm:px-8 py-3.5 border-t border-line dark:border-surface-hover">
            <div className="max-w-lg mx-auto flex items-center justify-between gap-3">
              <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-ink-muted dark:text-ink-muted tabular-nums min-w-0">
                <span className="shrink-0">{getRelativeDayLabel(targetDate || todayStr, language)}</span>
                {targetTime && (
                  <>
                    <span aria-hidden="true" className="shrink-0">·</span>
                    <span className="shrink-0">{localizeDigits(targetTime)}</span>
                  </>
                )}
                {parsedDurationPreview > 0 && !isNaN(parsedDurationPreview) && (
                  <>
                    <span aria-hidden="true" className="shrink-0">·</span>
                    <span className="shrink-0">{formatMinutes(parsedDurationPreview, language)}</span>
                  </>
                )}
                <span aria-hidden="true" className="shrink-0">·</span>
                <span className="shrink-0">{activeEnergyMeta.icon}</span>
                {selectedSpace && SelectedSpaceIcon && (
                  <>
                    <span aria-hidden="true" className="shrink-0">·</span>
                    <span className="inline-flex items-center gap-1 min-w-0 max-w-[140px]" title={selectedSpace.title}>
                      <SelectedSpaceIcon className="w-3.5 h-3.5 shrink-0 text-accent-text dark:text-accent" aria-hidden="true" />
                      <span className="truncate">{selectedSpace.title}</span>
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2.5 w-full sm:w-auto justify-between sm:justify-end">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    if (step === 0) {
                      onClose();
                    } else {
                      setStep((s) => s - 1);
                    }
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-2xl border border-line dark:border-line bg-surface-raised dark:bg-surface hover:bg-surface-muted dark:hover:bg-surface-muted text-ink-muted dark:text-ink-muted font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
                >
                  {step > 0 && <ArrowLeft className="w-4 h-4 rtl:rotate-180" />}
                  <span>
                    {step === 0 ? t('common.cancel', 'Cancel') : t('common.back', 'Back')}
                  </span>
                </button>

                {!isLastStep ? (
                  <button
                    type="button"
                    onClick={handleNext}
                    disabled={!canAdvanceCurrentStep}
                    className="flex-1 sm:flex-initial min-h-[44px] px-6 py-2.5 rounded-2xl press bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg font-bold text-xs sm:text-sm shadow-sm flex items-center justify-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
                  >
                    <span>{t('common.next', 'Next')}</span>
                    <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSubmit()}
                    disabled={!content.trim()}
                    className="flex-1 sm:flex-initial min-h-[44px] px-6 py-2.5 rounded-2xl press bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg font-bold text-xs sm:text-sm shadow-sm flex items-center justify-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    <span>{t('journal.addEntryBtn')}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
