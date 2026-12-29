import React, { useState, useEffect, useRef, useMemo, useId } from 'react';
import { motion, AnimatePresence, useIsPresent } from 'motion/react';
import {
  X,
  Check,
  Zap,
  Sun,
  Clock,
  Moon,
  Sparkles,
  Heart,
  CalendarDays,
  ArrowLeft,
  ArrowRight,
  Minus,
  Plus,
} from 'lucide-react';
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
import { FADE_TRANSITION, FAST_FADE, useMotionPresets, presence } from '../../utils/motion';
import { FloatingInput } from '../common/FloatingField';
import { useDialog } from '../common/useDialog';

interface EditHabitModalProps {
  habit: Habit | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (updatedHabit: Habit) => void;
  spaceItems?: SpaceItem[];
}

type EditHabitStepId =
  | 'name'
  | 'bucket'
  | 'days'
  | 'time'
  | 'duration'
  | 'energy'
  | 'space'
  | 'fallback';

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

const EditHabitModalInner: React.FC<EditHabitModalProps> = ({
  habit,
  isOpen,
  onClose,
  onSave,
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
  const [unstickTip, setUnstickTip] = useState('');
  const [linkedItemId, setLinkedItemId] = useState<string | undefined>(undefined);
  const titleId = useId();
  const isPresent = useIsPresent();
  const m = useMotionPresets();
  const dialogRef = useDialog(isOpen && !!habit && isPresent, onClose);

  const inputRef = useRef<HTMLInputElement>(null);

  const stepIds = useMemo<EditHabitStepId[]>(() => {
    const ids: EditHabitStepId[] = ['name', 'bucket', 'days', 'time', 'duration', 'energy'];
    if (spaceItems.length > 0) ids.push('space');
    ids.push('fallback');
    return ids;
  }, [spaceItems.length]);

  const currentStepId = stepIds[Math.min(step, stepIds.length - 1)];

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
    { id: 'morning', label: t('habits.bucketMorning'), icon: <Sun className="w-4 h-4 text-warning" aria-hidden="true" /> },
    { id: 'midday', label: t('habits.bucketMidday'), icon: <Clock className="w-4 h-4 text-success" aria-hidden="true" /> },
    { id: 'evening', label: t('habits.bucketEvening'), icon: <Moon className="w-4 h-4 text-accent-text" aria-hidden="true" /> },
    { id: 'anytime', label: t('habits.bucketAnytime'), icon: <Sparkles className="w-4 h-4 text-accent" /> },
  ];

  useEffect(() => {
    if (habit && isOpen) {
      setStep(0);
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
    }
  }, [habit, isOpen]);

  useEffect(() => {
    if (isOpen && currentStepId === 'name') {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 80);
      return () => clearTimeout(timer);
    }
  }, [isOpen, currentStepId]);

  if (!isOpen || !habit) return null;

  const isLastStep = step >= stepIds.length - 1;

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

    const updated: Habit = {
      ...habit,
      title: title.trim(),
      timeBucket,
      time: targetTime.trim() ? targetTime.trim() : undefined,
      durationMinutes:
        parsedDuration && !isNaN(parsedDuration) && parsedDuration > 0 ? parsedDuration : undefined,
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
    <motion.div
      {...presence(m.backdrop)}
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-x-0 top-[var(--vv-top,0px)] bottom-[var(--vv-bottom,0px)] z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs"
    >
      <motion.div
        {...presence(m.dialog)}
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md p-5 sm:p-6 rounded-card bg-surface dark:bg-surface border border-line dark:border-line shadow-2xl space-y-5 max-h-full overflow-y-auto text-start"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3 border-b border-line dark:border-line">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent flex items-center justify-center shrink-0">
              <Sparkles className="w-4.5 h-4.5" />
            </div>
            <h3 id={titleId} className="font-display text-base sm:text-lg font-bold text-ink dark:text-ink truncate">
              {t('habits.editHabitTitle')}
            </h3>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.playPop();
              onClose();
            }}
            aria-label={t('common.close', 'Close')}
            className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center rounded-full hover:bg-surface-muted dark:hover:bg-surface-muted text-ink-muted dark:text-ink-muted transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <AnimatePresence mode="wait">
          {currentStepId === 'name' && (
            <motion.div
              key="edit-habit-name"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FAST_FADE}
              className="pt-1"
            >
              <FloatingInput
                ref={inputRef}
                type="text"
                label={t('habits.habitName')}
                labelBgClassName="bg-surface dark:bg-surface"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('habits.namePlaceholder', 'e.g. 1 Glass of Water, Stretch for 20s...')}
              />
            </motion.div>
          )}

          {currentStepId === 'bucket' && (
            <motion.div
              key="edit-habit-bucket"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FAST_FADE}
              className="space-y-3"
            >
              <label className="text-sm font-bold text-ink dark:text-ink block">
                {t('habits.timeOfDayAnchor')}
              </label>
              <div className="grid grid-cols-2 gap-2">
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
                      className={`min-h-[52px] p-3 rounded-2xl border text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer ${
                        isSelected
                          ? 'bg-accent text-accent-fg border-accent shadow-xs'
                          : 'bg-surface-raised dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted'
                      }`}
                    >
                      <span>{b.icon}</span>
                      <span className="truncate">{b.label}</span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}

          {currentStepId === 'days' && (
            <motion.div
              key="edit-habit-days"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FAST_FADE}
              className="space-y-3"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-sm font-bold text-ink dark:text-ink flex items-center gap-1.5">
                  <CalendarDays className="w-4 h-4 text-accent-text dark:text-accent" />
                  <span>{t('habits.activeDaysLabel', 'Repeat Days')}</span>
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setActiveDays(ALL_DAYS);
                    }}
                    className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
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
                    className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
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
                    className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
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
                      className={`min-h-[42px] rounded-2xl text-xs font-bold transition-colors flex items-center justify-center cursor-pointer border ${
                        isSelected
                          ? 'bg-accent text-accent-fg border-accent shadow-xs'
                          : 'bg-surface-raised dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:border-accent/50'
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
              key="edit-habit-time"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FAST_FADE}
              className="space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <label className="text-sm font-bold text-ink dark:text-ink flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-accent-text dark:text-accent" />
                  <span>{t('habits.timeOptional', 'Preferred Time (Optional)')}</span>
                </label>
                {targetTime && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setTargetTime('');
                    }}
                    className="text-xs font-bold text-ink-muted dark:text-ink-muted hover:text-danger cursor-pointer"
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
              key="edit-habit-duration"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FAST_FADE}
              className="space-y-3"
            >
              <div className="flex items-center justify-between">
                <label className="text-sm font-bold text-ink dark:text-ink flex items-center gap-1.5">
                  <Zap className="w-4 h-4 text-accent-text dark:text-accent" />
                  <span>{t('habits.durationOptional', 'Duration (Optional)')}</span>
                </label>
                {durationMinutes && (
                  <button
                    type="button"
                    onClick={() => {
                      setDurationMinutes('');
                      soundEngine.playPop();
                    }}
                    className="text-xs text-ink-muted dark:text-ink-muted hover:text-danger font-bold cursor-pointer"
                  >
                    {t('habits.clear', 'Clear')}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {[5, 10, 15, 25, 45].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setDurationMinutes(durationMinutes === String(mins) ? '' : String(mins));
                    }}
                    className={`min-h-11 px-3 py-1 rounded-xl text-xs font-bold border transition-colors cursor-pointer tabular-nums ${
                      durationMinutes === String(mins)
                        ? 'bg-accent text-accent-fg border-accent'
                        : 'bg-surface-raised dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted'
                    }`}
                  >
                    {`${localizeDigits(mins)}${t('habits.minsShortSuffix', 'm')}`}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center gap-1.5 bg-canvas-soft dark:bg-surface-sunk p-1 rounded-2xl border border-line dark:border-line">
                <button
                  type="button"
                  onClick={() => handleAdjustDuration(-5)}
                  className="min-w-11 min-h-11 px-2.5 rounded-xl text-xs font-bold bg-surface-raised dark:bg-surface-hover text-ink-muted dark:text-ink-muted border border-line dark:border-line-strong hover:bg-surface-muted transition-colors flex items-center justify-center gap-0.5 cursor-pointer"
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
                  className="w-16 min-h-11 px-2 py-1 rounded-xl bg-surface-raised dark:bg-surface border border-line dark:border-line-strong text-xs font-bold text-ink dark:text-ink text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-accent"
                />

                <button
                  type="button"
                  onClick={() => handleAdjustDuration(5)}
                  className="min-w-11 min-h-11 px-2.5 rounded-xl text-xs font-bold bg-surface-raised dark:bg-surface-hover text-ink-muted dark:text-ink-muted border border-line dark:border-line-strong hover:bg-surface-muted transition-colors flex items-center justify-center gap-0.5 cursor-pointer"
                  aria-label={t('common.increaseBy5Mins', 'Increase by 5 mins')}
                >
                  <Plus className="w-3 h-3" />
                  <span>{localizeDigits(5)}</span>
                </button>
              </div>
            </motion.div>
          )}

          {currentStepId === 'energy' && (
            <motion.div
              key="edit-habit-energy"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FAST_FADE}
              className="space-y-3"
            >
              <label className="text-sm font-bold text-ink dark:text-ink block">
                {t('habits.energyNeeded')}
              </label>
              <div className="flex rounded-2xl bg-surface-muted dark:bg-surface-sunk p-1.5 gap-1.5 border border-line dark:border-line">
                {ENERGY_LEVELS.map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => {
                      setEnergyCost(lvl.id);
                      soundEngine.playPop();
                    }}
                    className={`flex-1 min-h-[48px] py-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                      energyCost === lvl.id
                        ? 'bg-accent text-accent-fg shadow-xs'
                        : 'text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink'
                    }`}
                  >
                    <span aria-hidden="true">{lvl.icon}</span>
                    <span className="capitalize">{getEnergyLabel(lvl.id, language)}</span>
                  </button>
                ))}
              </div>
            </motion.div>
          )}

          {currentStepId === 'space' && (
            <motion.div
              key="edit-habit-space"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FAST_FADE}
            >
              <SpaceItemPicker
                spaceItems={spaceItems}
                selectedItemId={linkedItemId}
                onChange={setLinkedItemId}
              />
            </motion.div>
          )}

          {currentStepId === 'fallback' && (
            <motion.div
              key="edit-habit-fallback"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FAST_FADE}
              className="pt-1"
            >
              <FloatingInput
                type="text"
                label={t('habits.fallbackHeader')}
                labelBgClassName="bg-surface dark:bg-surface"
                startIcon={<Heart className="w-3.5 h-3.5 text-accent" />}
                value={unstickTip}
                onChange={(e) => setUnstickTip(e.target.value)}
                placeholder={t('habits.fallbackPlaceholder', 'e.g. Just take 1 single sip. Stopping is 100% fine.')}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Modal Actions */}
        <div className="flex items-center justify-between gap-2 pt-3 border-t border-line dark:border-line">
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
            className="min-h-[42px] px-4 py-2 rounded-full text-xs font-bold text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-muted inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {step > 0 && <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />}
            <span>{step === 0 ? t('common.cancel') : t('common.back', 'Back')}</span>
          </button>

          <div className="flex items-center gap-2">
            {!isLastStep && (
              <button
                type="button"
                onClick={() => {
                  if (!title.trim()) return;
                  soundEngine.playPop();
                  setStep((s) => s + 1);
                }}
                disabled={!title.trim()}
                className="min-h-[42px] px-4 py-2 rounded-full border border-line dark:border-line bg-surface-muted dark:bg-surface-sunk hover:bg-surface-hover disabled:opacity-40 text-xs font-bold text-ink dark:text-ink inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <span>{t('common.next', 'Next')}</span>
                <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </button>
            )}

            <button
              type="button"
              onClick={() => handleSubmit()}
              disabled={!title.trim()}
              className="min-h-[42px] px-5 py-2 rounded-full press bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg font-bold text-xs sm:text-sm shadow-md flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
            >
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>{t('habits.saveHabitBtn')}</span>
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};

export const EditHabitModal: React.FC<EditHabitModalProps> = (props) => (
  <AnimatePresence>
    {props.isOpen && props.habit && <EditHabitModalInner {...props} />}
  </AnimatePresence>
);
