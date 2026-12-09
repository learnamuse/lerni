import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Check, Zap, Sun, Clock, Moon, Sparkles, Heart, HelpCircle, CalendarDays } from 'lucide-react';
import { Habit, EnergyLevel, TimeBucket, ENERGY_LEVELS, SpaceItem } from '../../types';
import { soundEngine } from '../../utils/audioSynth';
import {
  useI18n,
  getEnergyLabel,
  getWeekDayOptions,
  getWeekdayPresetDays,
  getWeekendPresetDays,
  isSameDaySet,
} from '../../utils/i18n';
import { MaterialExpressiveTimePicker } from '../common/MaterialExpressiveTimePicker';
import { SpaceItemPicker } from '../common/SpaceItemPicker';
import { FADE_TRANSITION, COLLAPSE_TRANSITION } from '../../utils/motion';
import { useUiPrefs } from '../../utils/uiPrefs';

interface EditHabitModalProps {
  habit: Habit | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (updatedHabit: Habit) => void;
  spaceItems?: SpaceItem[];
}

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

export const EditHabitModal: React.FC<EditHabitModalProps> = ({
  habit,
  isOpen,
  onClose,
  onSave,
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
  const [unstickTip, setUnstickTip] = useState('');
  const [linkedItemId, setLinkedItemId] = useState<string | undefined>(undefined);
  const [showUnstickHelp, setShowUnstickHelp] = useState(false);

  const dayOptions = getWeekDayOptions(language);
  const weekdayPresetDays = getWeekdayPresetDays(language);
  const weekendPresetDays = getWeekendPresetDays(language);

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

  const timeBuckets: { id: TimeBucket; label: string; icon: React.ReactNode }[] = [
    { id: 'morning', label: t('habits.bucketMorning'), icon: <Sun className="w-4 h-4 text-amber-500" /> },
    { id: 'midday', label: t('habits.bucketMidday'), icon: <Clock className="w-4 h-4 text-emerald-500" /> },
    { id: 'evening', label: t('habits.bucketEvening'), icon: <Moon className="w-4 h-4 text-teal-500" /> },
    { id: 'anytime', label: t('habits.bucketAnytime'), icon: <Sparkles className="w-4 h-4 text-accent" /> },
  ];

  useEffect(() => {
    if (habit && isOpen) {
      setTitle(habit.title);
      setTimeBucket(habit.timeBucket);
      setTargetTime(habit.time || '');
      setDurationMinutes(habit.durationMinutes ? String(habit.durationMinutes) : '');
      setActiveDays(
        habit.activeDays && habit.activeDays.length > 0 ? habit.activeDays : ALL_DAYS
      );
      setEnergyCost(habit.energyCost);
      setUnstickTip(habit.unstickTip || '');
      setLinkedItemId(habit.linkedItemId);
      setShowUnstickHelp(false);
    }
  }, [habit, isOpen]);

  if (!isOpen || !habit) return null;

  const handleAdjustDuration = (delta: number) => {
    soundEngine.playPop();
    const cur = parseInt(durationMinutes || '0', 10);
    const next = cur + delta;
    if (next <= 0) {
      setDurationMinutes('');
    } else {
      setDurationMinutes(String(next));
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!title.trim()) return;

    const parsedDuration = durationMinutes ? parseInt(durationMinutes, 10) : undefined;
    const normalizedDays = activeDays.length === 7 || activeDays.length === 0 ? undefined : [...activeDays].sort((a, b) => a - b);

    const updated: Habit = {
      ...habit,
      title: title.trim(),
      timeBucket,
      time: targetTime.trim() ? targetTime.trim() : undefined,
      durationMinutes: parsedDuration && !isNaN(parsedDuration) && parsedDuration > 0 ? parsedDuration : undefined,
      activeDays: normalizedDays,
      energyCost,
      unstickTip: unstickTip.trim() || undefined,
      linkedItemId: linkedItemId || undefined,
    };

    onSave(updated);
    soundEngine.playGentleChime();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={FADE_TRANSITION}
        className="w-full max-w-lg p-5 sm:p-6 rounded-[28px] bg-surface dark:bg-surface border border-line dark:border-line shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3 border-b border-line dark:border-line">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent flex items-center justify-center text-xl shadow-xs">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base sm:text-lg font-bold text-ink dark:text-ink">
                {t('habits.editHabitTitle')}
              </h3>
              {!hideExtraInfo && (
                <p className="text-xs text-ink-muted dark:text-ink-muted font-medium">
                  {t('habits.tweakRoutine')}
                </p>
              )}
            </div>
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

        {/* Title & Repeat Days */}
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-bold text-ink dark:text-ink">
              {t('habits.habitName')}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('habits.namePlaceholder', 'e.g. 1 Glass of Water, Stretch for 20s...')}
              className="w-full px-4 py-2.5 rounded-2xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line text-sm text-ink dark:text-ink focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5 text-accent-text dark:text-accent" />
                <span>{t('habits.activeDaysLabel', 'Repeat Days')}</span>
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    setActiveDays(ALL_DAYS);
                  }}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                    activeDays.length === 7
                      ? 'bg-accent text-accent-fg'
                      : 'bg-surface-muted dark:bg-surface-sunk text-ink-muted dark:text-ink-muted border border-line dark:border-line'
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
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                    isSameDaySet(activeDays, weekdayPresetDays)
                      ? 'bg-accent text-accent-fg'
                      : 'bg-surface-muted dark:bg-surface-sunk text-ink-muted dark:text-ink-muted border border-line dark:border-line'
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
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                    isSameDaySet(activeDays, weekendPresetDays)
                      ? 'bg-accent text-accent-fg'
                      : 'bg-surface-muted dark:bg-surface-sunk text-ink-muted dark:text-ink-muted border border-line dark:border-line'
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
                    onClick={() => toggleDay(item.day)}
                    title={item.full}
                    className={`py-2 rounded-2xl text-xs font-bold transition-all flex items-center justify-center cursor-pointer border ${
                      isSelected
                        ? 'bg-accent text-accent-fg border-accent shadow-xs'
                        : 'bg-white dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:border-accent/50'
                    }`}
                  >
                    {item.short}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Time Bucket */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-ink dark:text-ink">
            {t('habits.timeOfDayAnchor')}
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {timeBuckets.map((b) => {
              const isSelected = timeBucket === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setTimeBucket(b.id);
                    soundEngine.playPop();
                  }}
                  className={`p-2.5 rounded-2xl border text-xs font-bold transition-all flex items-center gap-2 ${
                    isSelected
                      ? 'bg-accent text-accent-fg border-accent shadow-xs'
                      : 'bg-white dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted'
                  }`}
                >
                  <span>{b.icon}</span>
                  <span className="truncate">{b.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Energy Cost */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1">
            <Zap className="w-3.5 h-3.5 text-accent" />
            <span>{t('habits.energyNeeded')}</span>
          </label>
          <div className="flex rounded-2xl bg-surface-muted dark:bg-surface-sunk p-1 gap-1 border border-line dark:border-line">
            {ENERGY_LEVELS.map((lvl) => (
              <button
                key={lvl.id}
                type="button"
                onClick={() => {
                  setEnergyCost(lvl.id);
                  soundEngine.playPop();
                }}
                className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 ${
                  energyCost === lvl.id
                    ? 'bg-accent text-accent-fg shadow-xs'
                    : 'text-ink-muted dark:text-ink-muted'
                }`}
              >
                <span>{lvl.icon}</span>
                <span className="capitalize">{getEnergyLabel(lvl.id, language)}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Optional Time & Duration Row (Smart Planner Integration) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {/* Preferred Time */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-accent-text dark:text-accent" />
              <span>{t('habits.timeOptional', 'Preferred Time (Optional)')}</span>
            </label>
            <MaterialExpressiveTimePicker
              value={targetTime}
              onChange={(newTime) => setTargetTime(newTime)}
              label={t('habits.selectTime', 'Select Preferred Time')}
              placeholder={t('habits.noTimeSet', 'No specific time')}
              buttonClassName="w-full justify-between"
            />
          </div>

          {/* Duration */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1">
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
                  className="text-[10px] text-ink-muted dark:text-ink-muted hover:text-[#B3261E] font-medium cursor-pointer"
                >
                  {t('habits.clear', 'Clear')}
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {/* -5 and +5 Steppers */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleAdjustDuration(-5)}
                  className="px-2 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-surface-muted text-ink-muted dark:text-ink-muted border border-line dark:border-line hover:bg-surface-muted transition-colors duration-150 ease-out cursor-pointer"
                  title={t('common.decreaseBy5Mins', 'Decrease by 5 mins')}
                >
                  {t('common.minus5', '-5')}
                </button>
                <button
                  type="button"
                  onClick={() => handleAdjustDuration(5)}
                  className="px-2 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-surface-muted text-ink-muted dark:text-ink-muted border border-line dark:border-line hover:bg-surface-muted transition-colors duration-150 ease-out cursor-pointer"
                  title={t('common.increaseBy5Mins', 'Increase by 5 mins')}
                >
                  {t('common.plus5', '+5')}
                </button>
              </div>

              {/* Number Input */}
              <div className="w-16 min-w-[55px]">
                <input
                  type="number"
                  min="1"
                  max="360"
                  step="5"
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  placeholder={t('habits.mins', 'min')}
                  className="w-full px-2 py-1.5 rounded-xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line text-xs font-bold text-ink dark:text-ink text-center focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              {/* Quick Presets */}
              <div className="flex items-center gap-1">
                {[5, 10, 15, 30].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setDurationMinutes(String(mins));
                    }}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer tabular-nums ${
                      durationMinutes === String(mins)
                        ? 'bg-accent text-accent-fg'
                        : 'bg-white dark:bg-surface-muted text-ink-muted dark:text-ink-muted border border-line dark:border-line hover:bg-surface-muted'
                    }`}
                  >
                    {`${localizeDigits(mins)}${t('habits.minsShortSuffix', 'm')}`}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {!hideExtraInfo && (
          <p className="text-[10px] text-ink-muted dark:text-ink-muted -mt-1">
            💡 {t('habits.smartPlannerNote', 'Used by the Smart Planner to place this habit into your daily schedule')}
          </p>
        )}

        {/* Link to Space (Optional) */}
        <SpaceItemPicker
          spaceItems={spaceItems}
          selectedItemId={linkedItemId}
          onChange={setLinkedItemId}
        />

        {/* 10-Second Low Barrier Fallback (Unstick Tip) */}
        <div className="p-3.5 rounded-2xl bg-accent-tint/70 dark:bg-accent-tint border border-accent/50 dark:border-accent/30">
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold text-accent-text-strong dark:text-accent-soft-bright flex items-center gap-1">
              <Heart className="w-3.5 h-3.5 text-accent" />
              <span>{t('habits.fallbackHeader')}</span>
            </label>
            <button
              type="button"
              onClick={() => {
                soundEngine.playPop();
                setShowUnstickHelp(!showUnstickHelp);
              }}
              className="p-1 rounded-full text-accent-text dark:text-accent-soft-bright hover:bg-surface-hover dark:hover:bg-accent-tint-done transition-colors"
              title="Toggle description"
              aria-label="Toggle description"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>

          <AnimatePresence>
            {showUnstickHelp && (
              <motion.p
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={COLLAPSE_TRANSITION}
                className="text-[11px] text-ink-muted dark:text-ink-muted mb-2 leading-relaxed font-medium overflow-hidden"
              >
                {t('habits.fallbackExplain')}
              </motion.p>
            )}
          </AnimatePresence>

          <input
            type="text"
            value={unstickTip}
            onChange={(e) => setUnstickTip(e.target.value)}
            placeholder={t('habits.fallbackPlaceholder', 'e.g. Just take 1 single sip. Stopping is 100% fine.')}
            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-surface border border-accent/50 text-xs text-ink dark:text-ink focus:outline-none focus:ring-2 focus:ring-accent"
          />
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
            disabled={!title.trim()}
            className="px-6 py-2.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg font-bold text-xs sm:text-sm shadow-md flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
          >
            <Check className="w-4 h-4 stroke-[2.5]" />
            <span>{t('habits.saveHabitBtn')}</span>
          </button>
        </div>

      </motion.div>
    </div>
  );
};
