import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  Sparkles,
  Clock,
  Zap,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Sunrise,
  Sun,
  Moon,
  RotateCw,
  X,
  Minus,
  Check,
} from 'lucide-react';
import { Habit, EnergyLevel, TimeBucket, ENERGY_LEVELS, SpaceItem } from '../../types';
import { getTodayDateString } from '../../utils/storage';
import { soundEngine } from '../../utils/audioSynth';
import {
  useI18n,
  getEnergyLabel,
  formatMinutes,
  getWeekDayOptions,
  getWeekdayPresetDays,
  getWeekendPresetDays,
  isSameDaySet,
  formatHabitDaysLabel,
} from '../../utils/i18n';
import { MaterialExpressiveTimePicker } from '../common/MaterialExpressiveTimePicker';
import { SpaceItemPicker } from '../common/SpaceItemPicker';
import { FADE_TRANSITION, FAST_FADE } from '../../utils/motion';
import { FloatingInput } from '../common/FloatingField';

interface AddHabitModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddHabit: (habit: Habit) => void;
  initialDraft?: Partial<Habit> | null;
  spaceItems?: SpaceItem[];
}

type HabitStepId =
  | 'name'
  | 'bucket'
  | 'days'
  | 'time'
  | 'duration'
  | 'energy'
  | 'space';

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

export const AddHabitModal: React.FC<AddHabitModalProps> = ({
  isOpen,
  onClose,
  onAddHabit,
  initialDraft,
  spaceItems = [],
}) => {
  const { t, language, isRtl, localizeDigits } = useI18n();
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState('');
  const [timeBucket, setTimeBucket] = useState<TimeBucket>('morning');
  const [targetTime, setTargetTime] = useState<string>('');
  const [durationMinutes, setDurationMinutes] = useState<string>('');
  const [activeDays, setActiveDays] = useState<number[]>(ALL_DAYS);
  const [energyCost, setEnergyCost] = useState<EnergyLevel>('low');
  const [unstickTip, setUnstickTip] = useState<string | undefined>(undefined);
  const [linkedItemId, setLinkedItemId] = useState<string | undefined>(undefined);

  const inputRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);

  const stepIds = useMemo<HabitStepId[]>(() => {
    const ids: HabitStepId[] = ['name', 'bucket', 'days', 'time', 'duration', 'energy'];
    if (spaceItems.length > 0) ids.push('space');
    return ids;
  }, [spaceItems.length]);

  const currentStepId = stepIds[Math.min(step, stepIds.length - 1)];

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setStep(0);
      setTitle(initialDraft?.title || '');
      setTimeBucket(initialDraft?.timeBucket || 'morning');
      setTargetTime(initialDraft?.time || '');
      setDurationMinutes(initialDraft?.durationMinutes ? String(initialDraft.durationMinutes) : '');
      setActiveDays(
        initialDraft?.activeDays && initialDraft.activeDays.length > 0
          ? initialDraft.activeDays
          : ALL_DAYS
      );
      setEnergyCost(initialDraft?.energyCost || 'low');
      setUnstickTip(initialDraft?.unstickTip);
      setLinkedItemId(initialDraft?.linkedItemId);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialDraft]);

  useEffect(() => {
    if (isOpen && currentStepId === 'name') {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 80);
      return () => clearTimeout(timer);
    }
  }, [isOpen, currentStepId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const dayOptions = getWeekDayOptions(language);
  const weekdayPresetDays = getWeekdayPresetDays(language);
  const weekendPresetDays = getWeekendPresetDays(language);

  const bucketOptions: {
    id: TimeBucket;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'morning', label: t('habits.bucketMorning'), icon: Sunrise },
    { id: 'midday', label: t('habits.bucketMidday'), icon: Sun },
    { id: 'evening', label: t('habits.bucketEvening'), icon: Moon },
    { id: 'anytime', label: t('habits.bucketAnytime'), icon: RotateCw },
  ];

  const toggleDay = (day: number) => {
    soundEngine.playPop();
    setActiveDays((prev) => {
      if (prev.includes(day)) {
        if (prev.length <= 1) return prev;
        return prev.filter((d) => d !== day);
      }
      return [...prev, day].sort((a, b) => a - b);
    });
  };

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('app:modal-state-change', { detail: { isOpen } })
    );
  }, [isOpen]);

  const handleAdjustDuration = (delta: number) => {
    soundEngine.playPop();
    const cur = parseInt(durationMinutes || '0', 10);
    const next = cur + delta;
    if (next <= 0) {
      setDurationMinutes('');
    } else {
      setDurationMinutes(String(Math.min(360, next)));
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!title.trim()) return;

    const parsedDuration = durationMinutes ? parseInt(durationMinutes, 10) : undefined;
    const normalizedDays =
      activeDays.length === 7 || activeDays.length === 0
        ? undefined
        : [...activeDays].sort((a, b) => a - b);

    const newHabit: Habit = {
      id: `habit-${Date.now()}`,
      title: title.trim(),
      timeBucket,
      time: targetTime.trim() ? targetTime.trim() : undefined,
      durationMinutes:
        parsedDuration && !isNaN(parsedDuration) && parsedDuration > 0 ? parsedDuration : undefined,
      activeDays: normalizedDays,
      energyCost,
      unstickTip,
      linkedItemId: linkedItemId || undefined,
      color: '#80D141',
      createdAt: getTodayDateString(),
      completedDates: [],
      streakCount: 0,
      totalCompletions: 0,
    };

    onAddHabit(newHabit);
    soundEngine.playGentleChime();
    setTitle('');
    setTargetTime('');
    setDurationMinutes('');
    setActiveDays(ALL_DAYS);
    setUnstickTip(undefined);
    setLinkedItemId(undefined);
    onClose();
  };

  const isLastStep = step >= stepIds.length - 1;
  const canAdvance = Boolean(title.trim());

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAdvance) return;
    if (!isLastStep) {
      soundEngine.playPop();
      setStep((s) => s + 1);
      return;
    }
    handleSubmit();
  };

  const isEveryDay = activeDays.length === 7;
  const isWeekdays = isSameDaySet(activeDays, weekdayPresetDays);
  const isWeekends = isSameDaySet(activeDays, weekendPresetDays);

  const cadencePreview =
    formatHabitDaysLabel(activeDays, language) || t('habits.everyDay', 'Every Day');
  const activeBucketLabel =
    bucketOptions.find((b) => b.id === timeBucket)?.label || t('habits.bucketMorning');
  const parsedDurationPreview = durationMinutes ? parseInt(durationMinutes, 10) : 0;
  const activeEnergyMeta = ENERGY_LEVELS.find((l) => l.id === energyCost) || ENERGY_LEVELS[0];

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          id="habit-modal-fullscreen"
          dir={isRtl ? 'rtl' : 'ltr'}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={FADE_TRANSITION}
          className="fixed inset-0 z-50 w-full h-full bg-canvas-soft dark:bg-canvas text-ink dark:text-ink flex flex-col overflow-hidden text-start"
          role="dialog"
          aria-modal="true"
          aria-label={t('habits.createMicroHabit')}
        >
          {/* Sticky Header */}
          <div className="shrink-0 sticky top-0 z-20 bg-canvas-soft/95 dark:bg-canvas/95 backdrop-blur-md px-4 sm:px-8 py-3.5 border-b border-line dark:border-surface-hover flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  onClose();
                }}
                className="min-w-[44px] min-h-[44px] px-2.5 -ms-2 rounded-xl text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-sunk dark:hover:bg-surface-sunk transition-colors flex items-center justify-center gap-1.5 font-bold text-sm shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                aria-label={t('common.back', 'Back')}
              >
                <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
                <span className="hidden sm:inline whitespace-nowrap">{t('common.back', 'Back')}</span>
              </button>
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent-soft-bright flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <h2 className="font-display text-base sm:text-lg font-bold text-ink dark:text-ink leading-tight truncate">
                  {t('habits.createMicroHabit')}
                </h2>
              </div>
            </div>

            {!isLastStep && title.trim() && (
              <button
                type="button"
                onClick={() => handleSubmit()}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-accent-tint dark:bg-accent-tint hover:bg-accent hover:text-accent-fg text-accent-text-strong dark:text-accent text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>{t('common.saveNow', 'Save now')}</span>
              </button>
            )}
          </div>

          {/* Centered Single-Decision Step Area */}
          <form
            id="add-habit-form"
            onSubmit={handleFormSubmit}
            className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-8 py-6 sm:py-10 flex items-center justify-center"
          >
            <div className="w-full max-w-lg">
              <AnimatePresence mode="wait">
                {currentStepId === 'name' && (
                  <motion.div
                    key="habit-step-name"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={FAST_FADE}
                    className="bg-white dark:bg-surface border border-line dark:border-line rounded-[28px] p-5 sm:p-6 shadow-2xs"
                  >
                    <FloatingInput
                      id="habit-title-input"
                      ref={inputRef}
                      type="text"
                      required
                      label={t('habits.habitName')}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      inputClassName="min-h-[54px] text-[15px]"
                      endAdornment={
                        title ? (
                          <button
                            type="button"
                            onClick={() => {
                              setTitle('');
                              inputRef.current?.focus();
                            }}
                            aria-label={t('habits.clear', 'Clear')}
                            className="w-8 h-8 rounded-xl flex items-center justify-center text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-sunk dark:hover:bg-surface-hover transition-colors cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        ) : undefined
                      }
                    />
                  </motion.div>
                )}

                {currentStepId === 'bucket' && (
                  <motion.div
                    key="habit-step-bucket"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={FAST_FADE}
                    className="bg-white dark:bg-surface border border-line dark:border-line rounded-[28px] p-5 sm:p-6 shadow-2xs space-y-4"
                  >
                    <h3 className="text-sm font-bold text-ink dark:text-ink">
                      {t('habits.timeOfDayAnchor')}
                    </h3>
                    <div className="grid grid-cols-2 gap-2.5">
                      {bucketOptions.map((option) => {
                        const BucketIcon = option.icon;
                        const isSelected = timeBucket === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => {
                              soundEngine.playPop();
                              setTimeBucket(option.id);
                            }}
                            className={`min-h-[58px] px-3.5 py-2.5 rounded-2xl border text-start flex items-center gap-2.5 transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                              isSelected
                                ? 'bg-accent text-accent-fg border-accent shadow-2xs font-bold'
                                : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted dark:hover:bg-surface-hover font-semibold'
                            }`}
                          >
                            <BucketIcon className="w-4 h-4 shrink-0" />
                            <span className="text-xs sm:text-sm leading-tight truncate">{option.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}

                {currentStepId === 'days' && (
                  <motion.div
                    key="habit-step-days"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={FAST_FADE}
                    className="bg-white dark:bg-surface border border-line dark:border-line rounded-[28px] p-5 sm:p-6 shadow-2xs space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h3 className="text-sm font-bold text-ink dark:text-ink flex items-center gap-2">
                        <CalendarDays className="w-4 h-4 text-accent-text dark:text-accent" />
                        <span>{t('habits.activeDaysLabel', 'Repeat Days')}</span>
                      </h3>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playPop();
                            setActiveDays(ALL_DAYS);
                          }}
                          className={`min-h-[32px] px-2.5 py-1 rounded-xl text-xs font-bold border whitespace-nowrap transition-colors duration-150 ease-out cursor-pointer ${
                            isEveryDay
                              ? 'bg-accent text-accent-fg border-accent shadow-2xs'
                              : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted'
                          }`}
                        >
                          {t('habits.everyDay', 'Every Day')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playPop();
                            setActiveDays(weekdayPresetDays);
                          }}
                          className={`min-h-[32px] px-2.5 py-1 rounded-xl text-xs font-bold border whitespace-nowrap transition-colors duration-150 ease-out cursor-pointer ${
                            isWeekdays
                              ? 'bg-accent text-accent-fg border-accent shadow-2xs'
                              : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted'
                          }`}
                        >
                          {t('habits.weekdays', 'Weekdays')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playPop();
                            setActiveDays(weekendPresetDays);
                          }}
                          className={`min-h-[32px] px-2.5 py-1 rounded-xl text-xs font-bold border whitespace-nowrap transition-colors duration-150 ease-out cursor-pointer ${
                            isWeekends
                              ? 'bg-accent text-accent-fg border-accent shadow-2xs'
                              : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted'
                          }`}
                        >
                          {t('habits.weekends', 'Weekends')}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-7 gap-2">
                      {dayOptions.map((item) => {
                        const isSelected = activeDays.includes(item.day);
                        return (
                          <button
                            key={item.day}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => toggleDay(item.day)}
                            title={item.full}
                            className={`min-h-[46px] rounded-2xl text-xs sm:text-sm font-bold transition-colors duration-150 ease-out flex items-center justify-center cursor-pointer border ${
                              isSelected
                                ? 'bg-accent text-accent-fg border-accent shadow-2xs'
                                : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted dark:hover:bg-surface-hover'
                            }`}
                          >
                            {item.short}
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}

                {currentStepId === 'time' && (
                  <motion.div
                    key="habit-step-time"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={FAST_FADE}
                    className="bg-white dark:bg-surface border border-line dark:border-line rounded-[28px] p-5 sm:p-6 shadow-2xs space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-ink dark:text-ink flex items-center gap-2">
                        <Clock className="w-4 h-4 text-accent-text dark:text-accent" />
                        <span>{t('habits.timeOptional', 'Preferred Time (Optional)')}</span>
                      </h3>
                      {targetTime && (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playPop();
                            setTargetTime('');
                          }}
                          className="text-xs font-bold text-ink-muted dark:text-ink-muted hover:text-[#B3261E] dark:hover:text-[#F2B8B5] transition-colors cursor-pointer"
                        >
                          {t('habits.clear', 'Clear')}
                        </button>
                      )}
                    </div>
                    <MaterialExpressiveTimePicker
                      value={targetTime}
                      onChange={(newTime) => setTargetTime(newTime)}
                      label={t('habits.selectTime', 'Select Preferred Time')}
                      placeholder={t('habits.noTimeSet', 'No specific time')}
                      buttonClassName="w-full justify-between"
                    />
                  </motion.div>
                )}

                {currentStepId === 'duration' && (
                  <motion.div
                    key="habit-step-duration"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={FAST_FADE}
                    className="bg-white dark:bg-surface border border-line dark:border-line rounded-[28px] p-5 sm:p-6 shadow-2xs space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-ink dark:text-ink flex items-center gap-2">
                        <Zap className="w-4 h-4 text-accent-text dark:text-accent" />
                        <span>{t('habits.durationOptional', 'Duration (Optional)')}</span>
                      </h3>
                      {durationMinutes && (
                        <button
                          type="button"
                          onClick={() => {
                            setDurationMinutes('');
                            soundEngine.playPop();
                          }}
                          className="text-xs text-ink-muted dark:text-ink-muted hover:text-[#B3261E] dark:hover:text-[#F2B8B5] font-bold transition-colors cursor-pointer"
                        >
                          {t('habits.clear', 'Clear')}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {[5, 10, 15, 25, 45].map((mins) => {
                        const isActive = durationMinutes === String(mins);
                        return (
                          <button
                            key={mins}
                            type="button"
                            onClick={() => {
                              soundEngine.playPop();
                              setDurationMinutes(isActive ? '' : String(mins));
                            }}
                            className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors duration-150 ease-out tabular-nums whitespace-nowrap cursor-pointer ${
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
                        className="min-w-[44px] min-h-[40px] px-3 rounded-xl text-xs font-bold bg-white dark:bg-surface-hover text-ink-muted dark:text-ink-muted border border-line dark:border-line-strong hover:bg-surface-muted transition-colors flex items-center justify-center gap-0.5 cursor-pointer"
                        aria-label={t('common.decreaseBy5Mins', 'Decrease by 5 mins')}
                      >
                        <Minus className="w-3.5 h-3.5" />
                        <span>{localizeDigits(5)}</span>
                      </button>

                      <input
                        type="number"
                        min="1"
                        max="360"
                        step="5"
                        value={durationMinutes}
                        onChange={(e) => setDurationMinutes(e.target.value)}
                        placeholder={t('habits.mins', 'min')}
                        aria-label={t('habits.durationOptional', 'Duration (Optional)')}
                        className="w-20 min-h-[40px] px-2 py-1 rounded-xl bg-white dark:bg-surface border border-line dark:border-line-strong text-sm font-bold text-ink dark:text-ink text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-accent"
                      />

                      <button
                        type="button"
                        onClick={() => handleAdjustDuration(5)}
                        className="min-w-[44px] min-h-[40px] px-3 rounded-xl text-xs font-bold bg-white dark:bg-surface-hover text-ink-muted dark:text-ink-muted border border-line dark:border-line-strong hover:bg-surface-muted transition-colors flex items-center justify-center gap-0.5 cursor-pointer"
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
                    key="habit-step-energy"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={FAST_FADE}
                    className="bg-white dark:bg-surface border border-line dark:border-line rounded-[28px] p-5 sm:p-6 shadow-2xs space-y-4"
                  >
                    <h3 className="text-sm font-bold text-ink dark:text-ink">
                      {t('habits.energyNeeded')}
                    </h3>
                    <div className="grid grid-cols-3 rounded-2xl bg-surface-muted dark:bg-surface-sunk p-1.5 gap-1.5 border border-line dark:border-line">
                      {ENERGY_LEVELS.map((lvl) => (
                        <button
                          key={lvl.id}
                          type="button"
                          aria-pressed={energyCost === lvl.id}
                          onClick={() => {
                            soundEngine.playPop();
                            setEnergyCost(lvl.id);
                          }}
                          className={`min-h-[56px] px-2 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors duration-150 ease-out flex flex-col sm:flex-row items-center justify-center gap-1.5 cursor-pointer ${
                            energyCost === lvl.id
                              ? 'bg-accent text-accent-fg shadow-2xs'
                              : 'text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink'
                          }`}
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
                    key="habit-step-space"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={FAST_FADE}
                    className="bg-white dark:bg-surface border border-line dark:border-line rounded-[28px] p-5 sm:p-6 shadow-2xs"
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

          {/* Bottom Sticky Action Bar */}
          <div className="shrink-0 sticky bottom-0 z-20 bg-canvas-soft/95 dark:bg-canvas/95 backdrop-blur-md px-4 sm:px-8 py-3.5 border-t border-line dark:border-surface-hover">
            <div className="max-w-lg mx-auto flex items-center justify-between gap-3">
              <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-ink-muted dark:text-ink-muted tabular-nums truncate">
                <span className="truncate">{cadencePreview}</span>
                <span aria-hidden="true">·</span>
                <span className="truncate">{activeBucketLabel}</span>
                {targetTime && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{localizeDigits(targetTime)}</span>
                  </>
                )}
                {parsedDurationPreview > 0 && !isNaN(parsedDurationPreview) && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formatMinutes(parsedDurationPreview, language)}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{activeEnergyMeta.icon}</span>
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
                  className="min-h-[44px] px-4 py-2 rounded-2xl border border-line dark:border-line bg-white dark:bg-surface hover:bg-surface-muted dark:hover:bg-surface-muted text-ink-muted dark:text-ink-muted font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
                >
                  {step > 0 && <ArrowLeft className="w-4 h-4 rtl:rotate-180" />}
                  <span>
                    {step === 0 ? t('common.cancel', 'Cancel') : t('common.back', 'Back')}
                  </span>
                </button>

                {!isLastStep ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (!canAdvance) return;
                      soundEngine.playPop();
                      setStep((s) => s + 1);
                    }}
                    disabled={!canAdvance}
                    className="flex-1 sm:flex-initial min-h-[44px] px-6 py-2.5 rounded-2xl bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-xs sm:text-sm font-bold shadow-sm flex items-center justify-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
                  >
                    <span>{t('common.next', 'Next')}</span>
                    <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSubmit()}
                    disabled={!title.trim()}
                    className="flex-1 sm:flex-initial min-h-[44px] px-6 py-2.5 rounded-2xl bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-xs sm:text-sm font-bold shadow-sm flex items-center justify-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    <span>{t('habits.plantHabit')}</span>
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
