import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  Star,
  Clock,
  Zap,
  ArrowLeft,
  Calendar as CalendarIcon,
  CheckSquare,
  CalendarClock,
  FileText,
  X,
  Minus,
} from 'lucide-react';
import { BujoEntry, BujoType, EnergyLevel, ENERGY_LEVELS, SpaceItem } from '../../types';
import { soundEngine } from '../../utils/audioSynth';
import { getTodayKey, shiftDate, getRelativeDayLabel } from '../../utils/dateUtils';
import { useI18n, getEnergyLabel, formatMinutes } from '../../utils/i18n';
import { FADE_TRANSITION } from '../../utils/motion';
import { MaterialExpressiveDatePicker } from '../common/MaterialExpressiveDatePicker';
import { MaterialExpressiveTimePicker } from '../common/MaterialExpressiveTimePicker';
import { SpaceItemPicker } from '../common/SpaceItemPicker';
import { useUiPrefs } from '../../utils/uiPrefs';

interface AddBujoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddEntry: (entry: BujoEntry) => void;
  defaultDate: string;
  currentEnergy?: EnergyLevel;
  spaceItems?: SpaceItem[];
  initialDraft?: Partial<BujoEntry> | null;
}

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
  const { t, language, localizeDigits } = useI18n();
  const { hideExtraInfo } = useUiPrefs();
  const todayStr = getTodayKey();
  const tomorrowStr = shiftDate(todayStr, 1);
  const nextWeekStr = shiftDate(todayStr, 7);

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

  // Sync fields cleanly only when modal transitions to open
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setTargetDate(initialDraft?.date || defaultDate || todayStr);
      setTargetTime(initialDraft?.time || '');
      setDurationMinutes(initialDraft?.durationMinutes ? String(initialDraft.durationMinutes) : '');
      setContent(initialDraft?.content || '');
      setType(initialDraft?.type || 'task');
      setEnergyCost(initialDraft?.energyCost || currentEnergy);
      setIsPriority(Boolean(initialDraft?.isPriority));
      setLinkedItemId(initialDraft?.linkedItemId);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 100);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialDraft, defaultDate, todayStr, currentEnergy]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  // Sync modal state with app for FAB animation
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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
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
  const dateShortcuts = [
    { label: t('date.today', 'Today'), value: todayStr },
    { label: t('date.tomorrow', 'Tomorrow'), value: tomorrowStr },
    { label: t('date.inOneWeek', '+1 Week'), value: nextWeekStr },
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          id="bujo-modal-fullscreen"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={FADE_TRANSITION}
          className="fixed inset-0 z-50 w-full h-full bg-canvas-soft dark:bg-canvas text-ink dark:text-ink flex flex-col overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label={t('journal.newEntryModalTitle')}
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
                <div className="w-9 h-9 rounded-xl bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent flex items-center justify-center shrink-0">
                  <Plus className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-base sm:text-lg font-bold text-ink dark:text-ink leading-tight truncate">
                    {t('journal.newEntryModalTitle')}
                  </h2>
                  {!hideExtraInfo && (
                    <p className="text-xs text-ink-muted dark:text-ink-muted font-medium hidden sm:block truncate">
                      {t('journal.newEntryModalSub')}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Scrollable Form Content */}
          <form
            id="add-bujo-form"
            onSubmit={handleSubmit}
            className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-8 py-5 sm:py-6"
          >
            <div className="max-w-2xl mx-auto space-y-4">
              {/* Card 1: Entry Type, Content & Priority */}
              <div className="bg-white dark:bg-surface border border-line dark:border-line rounded-[24px] p-4 sm:p-5 shadow-2xs space-y-3.5">
                {/* Entry Type Selector */}
                <div className="grid grid-cols-3 gap-2">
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
                        className={`min-h-[56px] p-2.5 sm:p-3 rounded-2xl border text-center transition-colors duration-150 ease-out flex flex-col items-center justify-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                          isSelected
                            ? 'bg-accent text-accent-fg border-accent shadow-xs font-bold'
                            : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted dark:hover:bg-surface-hover'
                        }`}
                      >
                        <TypeIcon className="w-4 h-4 shrink-0" />
                        <span className="text-xs font-bold leading-none whitespace-nowrap">
                          {t(item.typeKey)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Main Entry Input */}
                <div className="relative flex items-center">
                  <input
                    id="bujo-content-input"
                    ref={inputRef}
                    type="text"
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    onKeyDown={handleKeyDown}
                    aria-label={t('journal.entryContent')}
                    placeholder={t('journal.entryContent')}
                    className="w-full min-h-[52px] ps-4 pe-10 py-3 rounded-2xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line-strong text-[15px] font-medium text-ink dark:text-ink placeholder:text-[#79747E] dark:placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                  {content && (
                    <button
                      type="button"
                      onClick={() => {
                        setContent('');
                        inputRef.current?.focus();
                      }}
                      aria-label={t('journal.clear', 'Clear')}
                      className="absolute end-2.5 w-8 h-8 rounded-xl flex items-center justify-center text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-sunk dark:hover:bg-surface-hover transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Priority Toggle */}
                <div className="flex items-center">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setIsPriority(!isPriority);
                    }}
                    aria-pressed={isPriority}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap border transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      isPriority
                        ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 shadow-2xs'
                        : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted dark:hover:bg-surface-hover'
                    }`}
                  >
                    <Star className={`w-4 h-4 ${isPriority ? 'fill-amber-400 text-amber-500' : ''}`} />
                    <span>{t('journal.priorityStar', 'Priority Star')}</span>
                  </button>
                </div>
              </div>

              {/* Card 2: Schedule (Date, Time & Duration) */}
              <div className="bg-white dark:bg-surface border border-line dark:border-line rounded-[24px] p-4 sm:p-5 shadow-2xs space-y-4">
                {/* Date + Quick Date Presets & Time */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Date Field */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5">
                        <CalendarIcon className="w-3.5 h-3.5 text-accent-text dark:text-accent" />
                        <span>{t('journal.targetDate')}</span>
                      </label>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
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
                            className={`min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-bold border whitespace-nowrap transition-colors duration-150 ease-out cursor-pointer ${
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
                  </div>

                  {/* Time Field */}
                  <div className="space-y-2 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 min-h-[20px]">
                        <label className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-accent-text dark:text-accent" />
                          <span>{t('journal.timeOptional')}</span>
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
                            {t('journal.clear', 'Clear')}
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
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
                            className={`min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-bold border whitespace-nowrap tabular-nums transition-colors duration-150 ease-out cursor-pointer ${
                              targetTime === preset.val
                                ? 'bg-accent text-accent-fg border-accent shadow-2xs'
                                : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted dark:hover:bg-surface-hover'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <MaterialExpressiveTimePicker
                      value={targetTime}
                      onChange={(newTime) => setTargetTime(newTime)}
                      label={t('journal.selectTime')}
                      placeholder={t('journal.noTimeSet')}
                      buttonClassName="w-full justify-between"
                    />
                  </div>
                </div>

                {/* Duration Section (Spacious Full Row) */}
                <div className="pt-3 border-t border-line/70 dark:border-line space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-accent-text dark:text-accent" />
                      <span>{t('journal.durationOptional')}</span>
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
                        {t('journal.clear')}
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    {/* Presets */}
                    <div className="flex items-center gap-1.5 flex-wrap">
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
                        max="720"
                        step="5"
                        value={durationMinutes}
                        onChange={(e) => setDurationMinutes(e.target.value)}
                        placeholder={t('journal.mins')}
                        aria-label={t('journal.durationOptional')}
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
                    {t('journal.energyNeeded')}
                  </label>
                  <div className="grid grid-cols-3 rounded-2xl bg-surface-muted dark:bg-surface-sunk p-1 gap-1 border border-line dark:border-line">
                    {ENERGY_LEVELS.map((lvl) => (
                      <button
                        key={lvl.id}
                        type="button"
                        aria-pressed={energyCost === lvl.id}
                        onClick={() => {
                          setEnergyCost(lvl.id);
                          soundEngine.playPop();
                        }}
                        className={`min-h-[42px] px-2 py-1.5 rounded-xl text-xs font-bold transition-colors duration-150 ease-out flex items-center justify-center gap-1.5 cursor-pointer ${
                          energyCost === lvl.id
                            ? 'bg-accent text-accent-fg shadow-2xs'
                            : 'text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink'
                        }`}
                        title={getEnergyLabel(lvl.id, language)}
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

          {/* Sticky Bottom Action Bar */}
          <div className="shrink-0 sticky bottom-0 z-20 bg-canvas-soft/95 dark:bg-canvas/95 backdrop-blur-md px-4 sm:px-8 py-3.5 border-t border-line dark:border-surface-hover">
            <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
              {/* Live Summary Hint (desktop/tablet) */}
              <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-ink-muted dark:text-ink-muted tabular-nums truncate">
                <span>{getRelativeDayLabel(targetDate || todayStr, language)}</span>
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
                  form="add-bujo-form"
                  disabled={!content.trim()}
                  className="flex-1 sm:flex-initial min-h-[44px] px-6 py-2.5 rounded-2xl bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg font-bold text-xs sm:text-sm shadow-sm flex items-center justify-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>{t('journal.addEntryBtn')}</span>
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
