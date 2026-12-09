import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  Sparkles,
  Clock,
  Zap,
  ArrowLeft,
  CalendarDays,
  Sunrise,
  Sun,
  Moon,
  RotateCw,
  X,
  Minus,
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
import { FADE_TRANSITION } from '../../utils/motion';
import { useUiPrefs } from '../../utils/uiPrefs';

interface AddHabitModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddHabit: (habit: Habit) => void;
  initialDraft?: Partial<Habit> | null;
  spaceItems?: SpaceItem[];
}

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

export const AddHabitModal: React.FC<AddHabitModalProps> = ({
  isOpen,
  onClose,
  onAddHabit,
  initialDraft,
  spaceItems = [],
}) => {
  const { t, language, localizeDigits } = useI18n();
  const { hideExtraInfo } = useUiPrefs();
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

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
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
      setTimeout(() => {
        inputRef.current?.focus();
      }, 100);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialDraft]);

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

  // Sync modal state with app for FAB animation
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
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
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={FADE_TRANSITION}
          className="fixed inset-0 z-50 w-full h-full bg-canvas-soft dark:bg-canvas text-ink dark:text-ink flex flex-col overflow-hidden"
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
                <div className="min-w-0">
                  <h2 className="font-display text-base sm:text-lg font-bold text-ink dark:text-ink leading-tight truncate">
                    {t('habits.createMicroHabit')}
                  </h2>
                  {!hideExtraInfo && (
                    <p className="text-xs text-ink-muted dark:text-ink-muted font-medium hidden sm:block truncate">
                      {t('habits.keepTiny')}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Scrollable Form Content */}
          <form
            id="add-habit-form"
            onSubmit={handleSubmit}
            className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-8 py-5 sm:py-6"
          >
            <div className="max-w-2xl mx-auto space-y-4">
              {/* Card 1: Habit Name & Time Window */}
              <div className="bg-white dark:bg-surface border border-line dark:border-line rounded-[24px] p-4 sm:p-5 shadow-2xs space-y-4">
                {/* Habit Title Input */}
                <div className="relative flex items-center">
                  <input
                    id="habit-title-input"
                    ref={inputRef}
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    aria-label={t('habits.habitName')}
                    placeholder={t('habits.habitName')}
                    className="w-full min-h-[52px] ps-4 pe-10 py-3 rounded-2xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line-strong text-[15px] font-medium text-ink dark:text-ink placeholder:text-[#79747E] dark:placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                  {title && (
                    <button
                      type="button"
                      onClick={() => {
                        setTitle('');
                        inputRef.current?.focus();
                      }}
                      aria-label={t('habits.clear', 'Clear')}
                      className="absolute end-2.5 w-8 h-8 rounded-xl flex items-center justify-center text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-sunk dark:hover:bg-surface-hover transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Time of Day Anchor (2x2 Grid) */}
                <div className="space-y-2">
                  <label className="text-xs font-bold text-ink dark:text-ink block">
                    {t('habits.timeOfDayAnchor')}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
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
                          className={`min-h-[46px] px-3 py-2 rounded-2xl border text-start flex items-center gap-2.5 transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                            isSelected
                              ? 'bg-accent text-accent-fg border-accent shadow-2xs font-bold'
                              : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted dark:hover:bg-surface-hover font-semibold'
                          }`}
                        >
                          <BucketIcon className="w-4 h-4 shrink-0" />
                          <span className="text-xs leading-tight truncate">{option.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Card 2: Schedule (Repeat Days, Preferred Time & Duration) */}
              <div className="bg-white dark:bg-surface border border-line dark:border-line rounded-[24px] p-4 sm:p-5 shadow-2xs space-y-4">
                {/* Repeat Days of Week */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5">
                      <CalendarDays className="w-3.5 h-3.5 text-accent-text dark:text-accent" />
                      <span>{t('habits.activeDaysLabel', 'Repeat Days')}</span>
                    </label>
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

                  <div className="grid grid-cols-7 gap-1.5">
                    {dayOptions.map((item) => {
                      const isSelected = activeDays.includes(item.day);
                      return (
                        <button
                          key={item.day}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => toggleDay(item.day)}
                          title={item.full}
                          className={`min-h-[42px] rounded-2xl text-xs font-bold transition-colors duration-150 ease-out flex items-center justify-center cursor-pointer border ${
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
                </div>

                {/* Preferred Time */}
                <div className="pt-3 border-t border-line/70 dark:border-line space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-accent-text dark:text-accent" />
                      <span>{t('habits.timeOptional', 'Preferred Time (Optional)')}</span>
                    </label>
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
                </div>

                {/* Duration Section (Spacious Full Row) */}
                <div className="pt-3 border-t border-line/70 dark:border-line space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-accent-text dark:text-accent" />
                      <span>{t('habits.durationOptional', 'Duration (Optional)')}</span>
                    </label>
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

                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    {/* Quick Micro-Habit Presets */}
                    <div className="flex items-center gap-1.5 flex-wrap">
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
                            className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors duration-150 ease-out tabular-nums whitespace-nowrap cursor-pointer ${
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

                    {/* Stepper + Direct Input */}
                    <div className="flex items-center gap-1.5 bg-canvas-soft dark:bg-surface-sunk p-1 rounded-2xl border border-line dark:border-line">
                      <button
                        type="button"
                        onClick={() => handleAdjustDuration(-5)}
                        className="min-w-[36px] min-h-[34px] px-2 rounded-xl text-xs font-bold bg-white dark:bg-surface-hover text-ink-muted dark:text-ink-muted border border-line dark:border-line-strong hover:bg-surface-muted transition-colors flex items-center justify-center gap-0.5 cursor-pointer"
                        aria-label={t('common.decreaseBy5Mins', 'Decrease by 5 mins')}
                      >
                        <Minus className="w-3 h-3" />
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
                        className="w-16 min-h-[34px] px-2 py-1 rounded-xl bg-white dark:bg-surface border border-line dark:border-line-strong text-xs font-bold text-ink dark:text-ink text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-accent"
                      />

                      <button
                        type="button"
                        onClick={() => handleAdjustDuration(5)}
                        className="min-w-[36px] min-h-[34px] px-2 rounded-xl text-xs font-bold bg-white dark:bg-surface-hover text-ink-muted dark:text-ink-muted border border-line dark:border-line-strong hover:bg-surface-muted transition-colors flex items-center justify-center gap-0.5 cursor-pointer"
                        aria-label={t('common.increaseBy5Mins', 'Increase by 5 mins')}
                      >
                        <Plus className="w-3 h-3" />
                        <span>{localizeDigits(5)}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Card 3: Energy & Space Context */}
              <div className="bg-white dark:bg-surface border border-line dark:border-line rounded-[24px] p-4 sm:p-5 shadow-2xs space-y-4">
                {/* Energy Cost */}
                <div className="space-y-2">
                  <label className="text-xs font-bold text-ink dark:text-ink block">
                    {t('habits.energyNeeded')}
                  </label>
                  <div className="grid grid-cols-3 rounded-2xl bg-surface-muted dark:bg-surface-sunk p-1 gap-1 border border-line dark:border-line">
                    {ENERGY_LEVELS.map((lvl) => (
                      <button
                        key={lvl.id}
                        type="button"
                        aria-pressed={energyCost === lvl.id}
                        onClick={() => {
                          soundEngine.playPop();
                          setEnergyCost(lvl.id);
                        }}
                        className={`min-h-[42px] px-2 py-1.5 rounded-xl text-xs font-bold transition-colors duration-150 ease-out flex items-center justify-center gap-1.5 cursor-pointer ${
                          energyCost === lvl.id
                            ? 'bg-accent text-accent-fg shadow-2xs'
                            : 'text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink'
                        }`}
                      >
                        <span>{lvl.icon}</span>
                        <span className="capitalize whitespace-nowrap">
                          {getEnergyLabel(lvl.id, language)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Space Assignment */}
                <div className="pt-3 border-t border-line/70 dark:border-line">
                  <SpaceItemPicker
                    spaceItems={spaceItems}
                    selectedItemId={linkedItemId}
                    onChange={setLinkedItemId}
                  />
                </div>
              </div>
            </div>
          </form>

          {/* Bottom Sticky Action Bar */}
          <div className="shrink-0 sticky bottom-0 z-20 bg-canvas-soft/95 dark:bg-canvas/95 backdrop-blur-md px-4 sm:px-8 py-3.5 border-t border-line dark:border-surface-hover">
            <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
              {/* Live Summary Hint (desktop/tablet) */}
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

              <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    onClose();
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-2xl border border-line dark:border-line bg-white dark:bg-surface hover:bg-surface-muted dark:hover:bg-surface-muted text-ink-muted dark:text-ink-muted font-bold text-xs sm:text-sm transition-colors duration-150 ease-out cursor-pointer"
                >
                  {t('common.cancel', 'Cancel')}
                </button>

                <button
                  type="submit"
                  form="add-habit-form"
                  disabled={!title.trim()}
                  className="flex-1 sm:flex-initial min-h-[44px] px-6 py-2.5 rounded-2xl bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-xs sm:text-sm font-bold shadow-sm flex items-center justify-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>{t('habits.plantHabit')}</span>
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
