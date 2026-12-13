import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Sprout, 
  Check, 
  Flame, 
  Trash2, 
  Pencil,
  Sun, 
  Moon, 
  Clock, 
  Award,
  ChevronDown,
  Filter,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Sparkles,
  Hourglass,
  Eye,
  EyeOff,
  Layers
} from 'lucide-react';
import { Habit, TimeBucket, EnergyLevel, ENERGY_LEVELS, isHabitActiveOnDate, UserPreferences, HabitCardFields, DEFAULT_HABIT_CARD_FIELDS, SpaceItem } from '../../types';
import { 
  getTodayKey, 
  shiftDate, 
  formatDateDisplay, 
  getRelativeDayLabel 
} from '../../utils/dateUtils';
import { soundEngine } from '../../utils/audioSynth';
import { useI18n, getEnergyLabel, formatHabitDaysLabel } from '../../utils/i18n';
import { storage } from '../../utils/storage';
import { generateTenSecondHabitFallback } from '../../utils/aiScheduler';
import { AddHabitModal } from './AddHabitModal';
import { EditHabitModal } from './EditHabitModal';
import { MaterialExpressiveDatePicker } from '../common/MaterialExpressiveDatePicker';
import { AddEntryModeChooser } from '../common/AddEntryModeChooser';
import { VoiceEntryModal } from '../common/VoiceEntryModal';
import { getSpaceIconComponent, DEFAULT_SPACE_COLOR } from '../Spaces/spaceIcons';
import { FADE_EASE, FAST_FADE, COLLAPSE_TRANSITION, triggerCelebration, listItemProps, TRANSITION, collapseProps } from '../../utils/motion';
import { useToast } from '../common/Toast';

interface HabitTrackerProps {
  habits: Habit[];
  onUpdateHabits: (habits: Habit[]) => void;
  currentEnergy: EnergyLevel;
  prefs?: UserPreferences;
  onOpenSettings?: () => void;
  cardFields?: HabitCardFields;
  onUpdateCardFields?: (fields: HabitCardFields) => void;
  spaceItems?: SpaceItem[];
}

export const HabitTracker: React.FC<HabitTrackerProps> = ({
  habits,
  onUpdateHabits,
  currentEnergy,
  prefs,
  onOpenSettings,
  cardFields,
  onUpdateCardFields,
  spaceItems = [],
}) => {
  const { t, language, localizeDigits } = useI18n();
  const { showToast } = useToast();
  const habitsRef = useRef(habits);
  useEffect(() => {
    habitsRef.current = habits;
  }, [habits]);
  const [localCardFields, setLocalCardFields] = useState<HabitCardFields>(
    cardFields || prefs?.habitCardFields || DEFAULT_HABIT_CARD_FIELDS
  );
  useEffect(() => {
    const incoming = cardFields || prefs?.habitCardFields;
    if (incoming) {
      setLocalCardFields(incoming);
    }
  }, [cardFields, prefs?.habitCardFields]);

  const effectiveCardFields = cardFields || prefs?.habitCardFields || localCardFields;
  const updateCardFields = (next: HabitCardFields) => {
    setLocalCardFields(next);
    onUpdateCardFields?.(next);
  };
  const toggleCardField = (field: keyof HabitCardFields) => {
    soundEngine.playPop();
    updateCardFields({
      ...effectiveCardFields,
      [field]: !effectiveCardFields[field],
    });
  };
  const allHabitFieldsVisible = Object.values(effectiveCardFields).every(Boolean);
  const allHabitFieldsHidden = Object.values(effectiveCardFields).every((v) => !v);
  const todayStr = getTodayKey();
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [showAllHabits, setShowAllHabits] = useState<boolean>(false);

  const [isAddChooserOpen, setIsAddChooserOpen] = useState(false);
  const [isVoiceAddOpen, setIsVoiceAddOpen] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [manualDraft, setManualDraft] = useState<Partial<Habit> | null>(null);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [selectedHabitForUnstick, setSelectedHabitForUnstick] = useState<Habit | null>(null);
  const [generatingFallbackHabitId, setGeneratingFallbackHabitId] = useState<string | null>(null);
  const [filterEnergy, setFilterEnergy] = useState<EnergyLevel | null>(null);
  const [filterSpaceItemId, setFilterSpaceItemId] = useState<string | null>(null);
  const [isFilterExpanded, setIsFilterExpanded] = useState(false);
  const [expandedHabitIds, setExpandedHabitIds] = useState<Set<string>>(new Set());

  const spaceItemMap = useMemo(() => {
    const map = new Map<string, SpaceItem>();
    for (const item of spaceItems) {
      map.set(item.id, item);
    }
    return map;
  }, [spaceItems]);

  // Clear Space filter if that Space is deleted
  useEffect(() => {
    if (filterSpaceItemId && !spaceItemMap.has(filterSpaceItemId)) {
      setFilterSpaceItemId(null);
    }
  }, [filterSpaceItemId, spaceItemMap]);

  const effectivePrefs: UserPreferences = useMemo(
    () =>
      prefs || {
        ...storage.getPreferences(),
        currentEnergy,
        language,
      },
    [prefs, currentEnergy, language]
  );

  // Keep FAB hidden whenever any chooser/add/edit modal is open
  useEffect(() => {
    const anyModalOpen =
      isAddChooserOpen ||
      isVoiceAddOpen ||
      isAddModalOpen ||
      Boolean(editingHabit);
    window.dispatchEvent(
      new CustomEvent('app:modal-state-change', { detail: { isOpen: anyModalOpen } })
    );
  }, [isAddChooserOpen, isVoiceAddOpen, isAddModalOpen, editingHabit]);

  // Listen for unified FAB click from App -> open two-option chooser
  useEffect(() => {
    const handleFabClick = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (!customEvent.detail || customEvent.detail.section === 'habits') {
        setIsAddChooserOpen(true);
      }
    };
    window.addEventListener('app:fab-clicked', handleFabClick);
    return () => window.removeEventListener('app:fab-clicked', handleFabClick);
  }, []);

  const bucketInfo: Record<TimeBucket, { title: string; icon: React.ReactNode; desc: string }> = {
    morning: {
      title: t('habits.bucketMorning'),
      icon: <Sun className="w-4 h-4 text-warning" aria-hidden="true" />,
      desc: t('habits.bucketMorningDesc')
    },
    midday: {
      title: t('habits.bucketMidday'),
      icon: <Clock className="w-4 h-4 text-success" aria-hidden="true" />,
      desc: t('habits.bucketMiddayDesc')
    },
    evening: {
      title: t('habits.bucketEvening'),
      icon: <Moon className="w-4 h-4 text-accent-text" aria-hidden="true" />,
      desc: t('habits.bucketEveningDesc')
    },
    anytime: {
      title: t('habits.bucketAnytime'),
      icon: <Sprout className="w-4 h-4 text-accent" />,
      desc: t('habits.bucketAnytimeDesc')
    }
  };

  const toggleExpandHabit = (id: string) => {
    soundEngine.playPop();
    setExpandedHabitIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
        if (selectedHabitForUnstick?.id === id) setSelectedHabitForUnstick(null);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  // Date navigation helpers
  const handlePrevDay = () => {
    soundEngine.playPop();
    setSelectedDate((prev) => shiftDate(prev, -1));
  };

  const handleNextDay = () => {
    soundEngine.playPop();
    setSelectedDate((prev) => shiftDate(prev, 1));
  };

  const handleJumpToToday = () => {
    soundEngine.playPop();
    setSelectedDate(todayStr);
  };

  // Toggle Completion for selectedDate
  const handleToggleHabit = (habitId: string) => {
    const updated = habits.map((h) => {
      if (h.id !== habitId) return h;
      const isCompletedOnDate = h.completedDates.includes(selectedDate);
      const newCompleted = isCompletedOnDate
        ? h.completedDates.filter((d) => d !== selectedDate)
        : [...h.completedDates, selectedDate];

      const newTotal = isCompletedOnDate ? Math.max(0, h.totalCompletions - 1) : h.totalCompletions + 1;
      const newStreak = isCompletedOnDate ? Math.max(0, h.streakCount - 1) : h.streakCount + 1;

      if (!isCompletedOnDate) {
        soundEngine.playGentleChime();
        triggerCelebration({
          particleCount: 30,
          spread: 50,
          origin: { y: 0.8 },
          colors: ['#7e57c2', '#9c27b0', '#ffb74d', '#4caf50']
        });
      } else {
        soundEngine.playPop();
      }

      return {
        ...h,
        completedDates: newCompleted,
        totalCompletions: newTotal,
        streakCount: newStreak,
      };
    });

    onUpdateHabits(updated);
  };

  const handleDeleteHabit = (habitId: string) => {
    const index = habits.findIndex((h) => h.id === habitId);
    if (index === -1) return;
    const removed = habits[index];
    onUpdateHabits(habits.filter((h) => h.id !== habitId));
    soundEngine.playPop();
    showToast({
      message: t('habits.deletedToast', 'Habit removed'),
      action: {
        label: t('common.undo', 'Undo'),
        onClick: () => {
          const current = habitsRef.current;
          if (current.some((h) => h.id === removed.id)) return;
          const next = [...current];
          next.splice(Math.min(index, next.length), 0, removed);
          onUpdateHabits(next);
        },
      },
    });
  };

  // 10-Second Low Barrier Fallback (Unstick) Handler with AI Generation & Persistence
  const handleTriggerTenSecFallback = async (habit: Habit) => {
    soundEngine.playPop();

    // If already saved on the habit, simply toggle the drawer open or closed!
    // This avoids calling AI repeatedly or regenerating every time section expands
    if (habit.unstickTip && habit.unstickTip.trim()) {
      setSelectedHabitForUnstick(selectedHabitForUnstick?.id === habit.id ? null : habit);
      return;
    }

    // If not generated yet, generate with AI and persist immediately to storage
    const activePrefs = prefs || storage.getPreferences();
    setGeneratingFallbackHabitId(habit.id);

    try {
      const generatedTip = await generateTenSecondHabitFallback(
        habit.title,
        habit.energyCost,
        activePrefs
      );

      const updatedHabits = habits.map((h) =>
        h.id === habit.id ? { ...h, unstickTip: generatedTip } : h
      );
      onUpdateHabits(updatedHabits);
      setSelectedHabitForUnstick({ ...habit, unstickTip: generatedTip });
      soundEngine.playGentleChime();
    } catch (err) {
      console.error('Failed to generate 10-second fallback:', err);
    } finally {
      setGeneratingFallbackHabitId(null);
    }
  };

  const handleRegenerateFallback = async (habit: Habit) => {
    soundEngine.playPop();
    const activePrefs = prefs || storage.getPreferences();
    setGeneratingFallbackHabitId(habit.id);

    try {
      const generatedTip = await generateTenSecondHabitFallback(
        habit.title,
        habit.energyCost,
        activePrefs
      );

      const updatedHabits = habits.map((h) =>
        h.id === habit.id ? { ...h, unstickTip: generatedTip } : h
      );
      onUpdateHabits(updatedHabits);
      setSelectedHabitForUnstick({ ...habit, unstickTip: generatedTip });
      soundEngine.playGentleChime();
    } catch (err) {
      console.error('Failed to regenerate 10-second fallback:', err);
    } finally {
      setGeneratingFallbackHabitId(null);
    }
  };

  // Habits scheduled for the selected date
  const dateScheduledHabits = habits.filter((h) => isHabitActiveOnDate(h, selectedDate));
  const baseHabits = showAllHabits ? habits : dateScheduledHabits;

  // Filter habits by energy & space
  const filteredHabits = baseHabits.filter((h) => {
    if (filterEnergy !== null && h.energyCost !== filterEnergy) return false;
    if (filterSpaceItemId !== null && h.linkedItemId !== filterSpaceItemId) return false;
    return true;
  });

  const totalCompletionsOnDate = baseHabits.filter((h) => h.completedDates.includes(selectedDate)).length;
  const habitCompletionRate = baseHabits.length > 0 ? Math.round((totalCompletionsOnDate / baseHabits.length) * 100) : 0;

  return (
    <div className="w-full max-w-5xl mx-auto px-4 pb-20 space-y-6">
      
      {/* Expandable Habit Date Navigation, Progress & Filters Top Panel */}
      <div className="bg-surface dark:bg-surface p-4 sm:p-5 rounded-card border border-line dark:border-line shadow-xs space-y-3">
        {/* Header Bar with Date Summary, Progress & Quick Date Stepper */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            id="btn-toggle-habit-filters"
            onClick={() => {
              soundEngine.playPop();
              setIsFilterExpanded((prev) => !prev);
            }}
            className="flex items-center gap-2.5 group text-start cursor-pointer"
            aria-expanded={isFilterExpanded}
          >
            <div className="w-8 h-8 rounded-xl bg-surface-muted dark:bg-surface-sunk text-accent-text dark:text-accent flex items-center justify-center border border-line dark:border-line transition-colors duration-150 ease-out shrink-0">
              <Filter className="w-4 h-4" />
            </div>
            
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs sm:text-sm font-bold text-ink dark:text-ink">
                  {formatDateDisplay(selectedDate, { showDayOfWeek: true, includeYear: true, lang: language })}
                </span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-surface-muted dark:bg-surface-sunk text-accent-text dark:text-accent font-bold">
                  {getRelativeDayLabel(selectedDate, language)}
                </span>
              </div>

              <div className="flex items-center gap-2 text-xs text-ink-muted dark:text-ink-muted font-medium mt-0.5">
                <span>
                  <strong className="text-ink dark:text-ink">
                    {localizeDigits(totalCompletionsOnDate)}/{localizeDigits(baseHabits.length)}
                  </strong>{' '}
                  {selectedDate === todayStr ? t('habits.nurturedToday') : t('habits.nurturedOnDate', 'nurtured')} ({localizeDigits(habitCompletionRate)}%)
                </span>
                <div className="w-16 sm:w-24 h-1.5 rounded-full bg-surface-muted dark:bg-surface-sunk overflow-hidden border border-line dark:border-line">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: habitCompletionRate / 100 }}
                    transition={TRANSITION.progress}
                    className="h-full w-full bg-accent rounded-full ltr:origin-left rtl:origin-right"
                  />
                </div>
              </div>
            </div>
          </button>

          {/* Quick Date Stepper & Expand Toggle */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handlePrevDay}
                className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-xl bg-surface-muted dark:bg-surface-sunk hover:bg-accent-tint-hover dark:hover:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong transition-colors cursor-pointer"
                title={t('journal.prevDay')}
                aria-label={t('journal.prevDay')}
              >
                <ChevronLeft className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
              </button>
              {selectedDate !== todayStr && (
                <button
                  type="button"
                  onClick={handleJumpToToday}
                  className="min-h-11 px-3 rounded-xl press bg-accent hover:bg-accent-hover text-accent-fg text-xs font-bold shadow-xs transition-colors duration-150 ease-out cursor-pointer"
                >
                  {t('journal.jumpToday')}
                </button>
              )}
              <button
                type="button"
                onClick={handleNextDay}
                className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-xl bg-surface-muted dark:bg-surface-sunk hover:bg-accent-tint-hover dark:hover:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong transition-colors cursor-pointer"
                title={t('journal.nextDay')}
                aria-label={t('journal.nextDay')}
              >
                <ChevronRight className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
              </button>
            </div>

            {/* Expand Toggle Button */}
            <button
              onClick={() => {
                soundEngine.playPop();
                setIsFilterExpanded((prev) => !prev);
              }}
              aria-expanded={isFilterExpanded}
              className="min-w-11 min-h-11 justify-center p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl bg-surface-muted dark:bg-surface-sunk hover:bg-surface-hover dark:hover:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong text-xs font-semibold flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
              title={isFilterExpanded ? t('habits.hideFilters') : t('habits.filters')}
              aria-label={isFilterExpanded ? t('habits.hideFilters') : t('habits.filters')}
            >
              <span className="hidden sm:inline text-xs font-bold">{isFilterExpanded ? t('habits.hideFilters') : t('habits.filters')}</span>
              <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isFilterExpanded ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {/* Expandable Date Picker & Energy Filter Controls */}
        <AnimatePresence>
          {isFilterExpanded && (
            <motion.div
              {...collapseProps()}
              className="overflow-hidden"
            >
              <div className="pt-3 border-t border-line dark:border-line space-y-3 text-xs">
                {/* Row 1: Date Picker & Scheduled vs All Habits Switch */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="flex items-center justify-center gap-1.5 flex-wrap w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={handlePrevDay}
                      aria-label={t('journal.prevDay')}
                      className="min-w-11 min-h-11 inline-flex items-center justify-center p-2 rounded-xl bg-surface-muted dark:bg-surface-sunk hover:bg-accent-tint-hover dark:hover:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong transition-colors cursor-pointer"
                      title={t('journal.prevDay')}
                    >
                      <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
                    </button>

                    <MaterialExpressiveDatePicker
                      id="input-habits-selected-date"
                      value={selectedDate}
                      onChange={(newDate) => setSelectedDate(newDate)}
                      label={t('journal.targetDate')}
                    />

                    <button
                      type="button"
                      onClick={handleNextDay}
                      aria-label={t('journal.nextDay')}
                      className="min-w-11 min-h-11 inline-flex items-center justify-center p-2 rounded-xl bg-surface-muted dark:bg-surface-sunk hover:bg-accent-tint-hover dark:hover:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong transition-colors cursor-pointer"
                      title={t('journal.nextDay')}
                    >
                      <ChevronRight className="w-4 h-4 rtl:rotate-180" />
                    </button>

                    {selectedDate !== todayStr && (
                      <button
                        type="button"
                        onClick={handleJumpToToday}
                        className="min-h-11 px-3 py-1.5 rounded-xl press bg-accent hover:bg-accent-hover text-accent-fg text-xs font-bold shadow-xs transition-colors duration-150 ease-out cursor-pointer"
                      >
                        {t('journal.jumpToday')}
                      </button>
                    )}
                  </div>

                  {/* Scheduled for Day vs All Habits Toggle */}
                  <div className="flex rounded-2xl bg-surface-muted dark:bg-surface-sunk p-1 gap-1 border border-line dark:border-line shrink-0">
                    <button
                      onClick={() => {
                        soundEngine.playPop();
                        setShowAllHabits(false);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                        !showAllHabits
                          ? 'bg-accent text-accent-fg shadow-xs'
                          : 'text-ink-muted dark:text-ink-muted hover:text-ink'
                      }`}
                    >
                      {t('habits.showScheduledOnly', 'Scheduled for Day')}
                    </button>
                    <button
                      onClick={() => {
                        soundEngine.playPop();
                        setShowAllHabits(true);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                        showAllHabits
                          ? 'bg-accent text-accent-fg shadow-xs'
                          : 'text-ink-muted dark:text-ink-muted hover:text-ink'
                      }`}
                    >
                      {t('habits.showAllHabits', 'All Habits')}
                    </button>
                  </div>
                </div>

                {/* Row 2: Energy Filter Controls */}
                <div className="pt-2 border-t border-line/70 dark:border-line/70 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      onClick={() => {
                        soundEngine.playPop();
                        setFilterEnergy(null);
                      }}
                      className={`px-3 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                        filterEnergy === null
                          ? 'bg-accent text-accent-fg'
                          : 'bg-surface-muted dark:bg-surface-sunk text-ink-muted dark:text-ink-muted border border-line dark:border-line hover:bg-surface-hover dark:hover:bg-surface-hover hover:text-ink dark:hover:text-ink'
                      }`}
                    >
                      {t('habits.allEnergy')}
                    </button>
                    {ENERGY_LEVELS.map((lvl) => (
                      <button
                        key={lvl.id}
                        onClick={() => {
                          soundEngine.playPop();
                          setFilterEnergy(lvl.id === filterEnergy ? null : lvl.id);
                        }}
                        className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1 transition cursor-pointer ${
                          filterEnergy === lvl.id
                            ? 'bg-accent text-accent-fg'
                            : 'bg-surface-muted dark:bg-surface-sunk text-ink-muted dark:text-ink-muted border border-line dark:border-line hover:bg-surface-hover dark:hover:bg-surface-hover hover:text-ink dark:hover:text-ink'
                        }`}
                      >
                        <span>{lvl.icon}</span>
                        <span className="capitalize">{getEnergyLabel(lvl.id, language)}</span>
                      </button>
                    ))}
                  </div>

                  <div className="text-xs text-ink-muted dark:text-ink-muted font-medium">
                    {t('habits.showingCount')
                      .replace('{count}', localizeDigits(filteredHabits.length))
                      .replace('{total}', localizeDigits(habits.length))}
                  </div>
                </div>

                {/* Row 2.5: Space Filter */}
                {spaceItems.length > 0 && (
                  <div className="pt-2.5 border-t border-line/70 dark:border-line/70">
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playPop();
                          setFilterSpaceItemId(null);
                        }}
                        aria-pressed={filterSpaceItemId === null}
                        className={`px-3 py-1 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors duration-150 ease-out cursor-pointer ${
                          filterSpaceItemId === null
                            ? 'bg-accent text-accent-fg shadow-xs'
                            : 'bg-surface-muted dark:bg-surface-sunk text-ink-muted dark:text-ink-muted border border-line dark:border-line hover:bg-accent-tint dark:hover:bg-surface-hover hover:text-ink dark:hover:text-ink'
                        }`}
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>{t('journal.filterSpaceAll', 'All Spaces')}</span>
                      </button>

                      {spaceItems.map((item) => {
                        const isSelected = filterSpaceItemId === item.id;
                        const ItemIcon = getSpaceIconComponent(item.icon);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              soundEngine.playPop();
                              setFilterSpaceItemId(isSelected ? null : item.id);
                            }}
                            aria-pressed={isSelected}
                            className={`px-2.5 py-1 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors duration-150 ease-out cursor-pointer ${
                              isSelected
                                ? 'bg-accent text-accent-fg shadow-2xs'
                                : 'bg-canvas dark:bg-surface-sunk text-ink dark:text-ink border border-line dark:border-line hover:bg-surface-muted'
                            }`}
                          >
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{
                                backgroundColor: isSelected
                                  ? 'var(--app-accent-fg, #0F2600)'
                                  : item.color || DEFAULT_SPACE_COLOR,
                              }}
                              aria-hidden="true"
                            />
                            <ItemIcon className="w-3 h-3 opacity-80 shrink-0" />
                            <span>{item.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Row 3: Card Field Visibility Controls */}
                <div className="pt-2.5 border-t border-line/70 dark:border-line/70 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-bold text-ink-muted dark:text-ink-muted me-1 inline-flex items-center gap-1">
                      <Eye className="w-3.5 h-3.5 text-accent-text dark:text-accent" />
                      <span>{t('cardFields.title')}:</span>
                    </span>

                    {(
                      [
                        { key: 'energy', label: t('cardFields.energy') },
                        { key: 'time', label: t('cardFields.time') },
                        { key: 'linkedItem', label: t('cardFields.linkedItem') },
                        { key: 'schedule', label: t('cardFields.schedule') },
                        { key: 'stats', label: t('cardFields.stats') },
                      ] as { key: keyof HabitCardFields; label: string }[]
                    ).map((item) => {
                      const isShown = effectiveCardFields[item.key] ?? true;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => toggleCardField(item.key)}
                          aria-pressed={isShown}
                          className={`px-2.5 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                            isShown
                              ? 'bg-accent text-accent-fg shadow-2xs'
                              : 'bg-surface-muted dark:bg-surface-sunk text-ink-muted dark:text-ink-muted border border-line dark:border-line opacity-80 hover:opacity-100'
                          }`}
                        >
                          {isShown ? (
                            <Eye className="w-3 h-3 shrink-0" />
                          ) : (
                            <EyeOff className="w-3 h-3 shrink-0 opacity-65" />
                          )}
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        updateCardFields({
                          energy: true,
                          time: true,
                          linkedItem: true,
                          schedule: true,
                          stats: true,
                        });
                      }}
                      disabled={allHabitFieldsVisible}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        allHabitFieldsVisible
                          ? 'text-accent-text dark:text-accent bg-accent-tint dark:bg-accent-tint'
                          : 'text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-sunk'
                      }`}
                    >
                      {t('cardFields.showAll')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        updateCardFields({
                          energy: false,
                          time: false,
                          linkedItem: false,
                          schedule: false,
                          stats: false,
                        });
                      }}
                      disabled={allHabitFieldsHidden}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        allHabitFieldsHidden
                          ? 'text-accent-text dark:text-accent bg-accent-tint dark:bg-accent-tint'
                          : 'text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-sunk'
                      }`}
                    >
                      {t('cardFields.minimal')}
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Empty state if no habits scheduled for this day of the week */}
      {filteredHabits.length === 0 && (
        <div className="p-8 rounded-card bg-surface dark:bg-surface border border-line dark:border-line text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-accent-tint dark:bg-accent-tint text-accent-text dark:text-accent flex items-center justify-center mx-auto">
            <Sprout className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-ink dark:text-ink">
            {habits.length === 0 ? t('habits.empty') : t('habits.noHabitsForDay', 'No habits scheduled for this day of the week.')}
          </p>
          {habits.length > 0 && !showAllHabits && (
            <button
              onClick={() => {
                soundEngine.playPop();
                setShowAllHabits(true);
              }}
              className="px-4 py-2 rounded-xl bg-surface-muted dark:bg-surface-muted hover:bg-accent-tint-hover text-accent-text dark:text-accent text-xs font-bold transition-colors cursor-pointer"
            >
              {t('habits.showAllHabitsBtn', 'Show all habits anyway')}
            </button>
          )}
        </div>
      )}

      {/* Habit Groups by Time of Day */}
      {(['morning', 'midday', 'evening', 'anytime'] as TimeBucket[]).map((bucket) => {
        const bucketHabits = filteredHabits.filter((h) => h.timeBucket === bucket);
        if (bucketHabits.length === 0) return null;

        const info = bucketInfo[bucket];

        return (
          <section key={bucket} className="space-y-3">
            <div className="flex items-center gap-2 px-1">
              <div className="w-8 h-8 rounded-xl bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent-soft-bright flex items-center justify-center">
                {info.icon}
              </div>
              <h3 className="font-display text-sm sm:text-base font-bold text-ink dark:text-ink">
                {info.title}
              </h3>
            </div>

            <div className="relative grid grid-cols-1 md:grid-cols-2 gap-3">
              <AnimatePresence mode="popLayout" initial={false}>
              {bucketHabits.map((habit, index) => {
                const isCompletedOnDate = habit.completedDates.includes(selectedDate);
                const habitEnergyMeta = ENERGY_LEVELS.find((l) => l.id === habit.energyCost) || ENERGY_LEVELS[0];
                const repeatDaysBadge = formatHabitDaysLabel(habit.activeDays, language);
                const linkedSpaceItem = habit.linkedItemId ? spaceItemMap.get(habit.linkedItemId) : undefined;
                const LinkedSpaceIcon = linkedSpaceItem ? getSpaceIconComponent(linkedSpaceItem.icon) : null;
                const linkedFieldEnabled = effectiveCardFields.linkedItem ?? true;

                const showEnergyInSummary = effectiveCardFields.energy;
                const showLinkedItemInSummary = linkedFieldEnabled && Boolean(linkedSpaceItem);
                const showTimeInSummary = effectiveCardFields.time && Boolean(habit.time || habit.durationMinutes);
                const showScheduleInSummary = effectiveCardFields.schedule && Boolean(repeatDaysBadge);
                const showStatsInSummary = effectiveCardFields.stats;
                const hasSummaryMetaRow =
                  showEnergyInSummary ||
                  showLinkedItemInSummary ||
                  showTimeInSummary ||
                  showScheduleInSummary ||
                  showStatsInSummary;

                const hiddenEnergy = !effectiveCardFields.energy;
                const hiddenLinkedItem = !linkedFieldEnabled && Boolean(linkedSpaceItem);
                const hiddenTime = !effectiveCardFields.time && Boolean(habit.time || habit.durationMinutes);
                const hiddenSchedule = !effectiveCardFields.schedule && Boolean(repeatDaysBadge);
                const hiddenStats = !effectiveCardFields.stats;
                const isExpanded = expandedHabitIds.has(habit.id);

                return (
                  <motion.div
                    key={habit.id}
                    {...listItemProps(index)}
                    onClick={() => toggleExpandHabit(habit.id)}
                    className={`group relative p-4 rounded-2xl border transition-colors duration-150 ease-out cursor-pointer select-none flex flex-col ${
                      !isExpanded ? 'justify-center' : ''
                    } ${
                      isCompletedOnDate
                        ? 'bg-accent-card-done dark:bg-accent-card-done border-accent-border-soft dark:border-accent-border-soft shadow-xs'
                        : 'bg-surface-raised dark:bg-surface border-line dark:border-line hover:border-accent/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      
                      {/* Left: Checkbox & Info */}
                      <div className={`flex gap-3.5 flex-1 min-w-0 ${hasSummaryMetaRow ? 'items-start sm:items-center' : 'items-center'}`}>
                        {/* Expressive Checkbox */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleHabit(habit.id);
                          }}
                          type="button"
                          aria-pressed={isCompletedOnDate}
                          aria-label={t('habits.toggleDoneLabel', 'Done: {title}').replace('{title}', habit.title)}
                          className={`relative w-9 h-9 shrink-0 ${hasSummaryMetaRow ? 'mt-0.5 sm:mt-0' : ''} rounded-xl flex after:absolute after:-inset-1 after:content-[''] items-center justify-center transition-colors duration-150 ease-out cursor-pointer ${
                            isCompletedOnDate
                              ? 'bg-accent text-accent-fg shadow-md font-bold'
                              : 'bg-surface-muted dark:bg-surface-muted text-accent-text dark:text-accent-soft-bright hover:bg-accent-tint-hover border border-line dark:border-line'
                          }`}
                          title={isCompletedOnDate ? t('habits.markNotCompleted') : t('habits.markCompleted')}
                        >
                          {isCompletedOnDate ? (
                            <Check className="w-5 h-5 stroke-[2.5]" aria-hidden="true" />
                          ) : (
                            <Check className="w-4 h-4 opacity-0 group-hover:opacity-40 transition-opacity" aria-hidden="true" />
                          )}
                        </button>

                        <div className="flex-1 min-w-0">
                          <h4 className="text-sm font-medium break-words leading-snug text-ink dark:text-ink transition">
                            {habit.title}
                          </h4>

                          {hasSummaryMetaRow && (
                            <div className="flex items-center gap-1.5 flex-wrap mt-1">
                              {/* Energy Badge */}
                              {showEnergyInSummary && (
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 transition-colors shrink-0 ${
                                  isCompletedOnDate
                                    ? 'bg-accent-tint-done dark:bg-accent-tint-done text-accent-tint-fg dark:text-accent-tint-done-fg'
                                    : 'bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent-soft-bright'
                                }`}>
                                  <span>{habitEnergyMeta.icon}</span>
                                  <span>{getEnergyLabel(habit.energyCost, language)}</span>
                                </span>
                              )}

                              {/* Linked Space Badge */}
                              {showLinkedItemInSummary && linkedSpaceItem && LinkedSpaceIcon && (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink dark:text-ink shrink-0">
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{
                                      backgroundColor: linkedSpaceItem.color || DEFAULT_SPACE_COLOR,
                                    }}
                                    aria-hidden="true"
                                  />
                                  <LinkedSpaceIcon className="w-3 h-3 opacity-80 shrink-0" />
                                  <span>{linkedSpaceItem.title}</span>
                                </span>
                              )}

                              {/* Scheduled Time & Duration Badge */}
                              {showTimeInSummary && (
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 shrink-0 ${
                                  isCompletedOnDate
                                    ? 'bg-accent-tint-done dark:bg-accent-tint-done text-accent-tint-fg dark:text-accent-tint-done-fg'
                                    : 'bg-surface-muted dark:bg-surface-sunk text-accent-text dark:text-accent-soft-bright border border-line dark:border-line'
                                }`}>
                                  <Clock className="w-2.5 h-2.5" />
                                  <span>
                                    {habit.time ? localizeDigits(habit.time) : ''}
                                    {habit.time && habit.durationMinutes ? ' • ' : ''}
                                    {habit.durationMinutes ? `${localizeDigits(habit.durationMinutes)} ${t('habits.mins', 'min')}` : ''}
                                  </span>
                                </span>
                              )}

                              {/* Specific Days of Week Badge */}
                              {showScheduleInSummary && repeatDaysBadge && (
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 shrink-0 ${
                                  isCompletedOnDate
                                    ? 'bg-accent-tint-done dark:bg-accent-tint-done text-accent-tint-fg dark:text-accent-tint-done-fg'
                                    : 'bg-surface-muted dark:bg-surface-sunk text-accent-text dark:text-accent-soft-bright border border-line dark:border-line'
                                }`}>
                                  <CalendarDays className="w-2.5 h-2.5" />
                                  <span>{repeatDaysBadge}</span>
                                </span>
                              )}

                              {/* Optional Streak & Wins Summary */}
                              {showStatsInSummary && (
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1.5 shrink-0 tabular-nums ${
                                  isCompletedOnDate
                                    ? 'bg-accent-tint-done dark:bg-accent-tint-done text-accent-tint-fg dark:text-accent-tint-done-fg'
                                    : 'bg-surface-muted dark:bg-surface-sunk text-accent-ink-badge dark:text-accent-soft-bright border border-line dark:border-line'
                                }`}>
                                  <span className="inline-flex items-center gap-0.5">
                                    <Flame className="w-2.5 h-2.5 text-warning fill-warning-border" aria-hidden="true" />
                                    {localizeDigits(habit.streakCount)}
                                  </span>
                                  <span aria-hidden="true" className="opacity-50">·</span>
                                  <span className="inline-flex items-center gap-0.5">
                                    <Award className="w-2.5 h-2.5 text-warning" aria-hidden="true" />
                                    {localizeDigits(habit.totalCompletions)}
                                  </span>
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Right: Expand / Collapse Down Arrow */}
                      <div className={`shrink-0 ${hasSummaryMetaRow ? 'self-start sm:self-center mt-1 sm:mt-0' : 'self-center'}`}>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleExpandHabit(habit.id);
                          }}
                          type="button"
                          aria-expanded={expandedHabitIds.has(habit.id)}
                          className={`min-w-11 min-h-11 inline-flex items-center justify-center p-1.5 rounded-full transition ${
                            expandedHabitIds.has(habit.id)
                              ? 'bg-surface-muted dark:bg-surface-muted text-ink dark:text-ink'
                              : 'text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-muted hover:text-ink dark:hover:text-ink'
                          }`}
                          title={expandedHabitIds.has(habit.id) ? t('habits.hideDetails') : t('habits.showDetails')}
                          aria-label={expandedHabitIds.has(habit.id) ? t('habits.hideDetails') : t('habits.showDetails')}
                        >
                          <ChevronDown
                            className={`w-4 h-4 transition-transform duration-200 ${
                              expandedHabitIds.has(habit.id) ? 'rotate-180 text-accent-text dark:text-accent-soft-bright' : ''
                            }`}
                          />
                        </button>
                      </div>

                    </div>

                    {/* Downward Expandable Details & Actions Area */}
                    <AnimatePresence>
                      {expandedHabitIds.has(habit.id) && (
                        <motion.div
                          {...collapseProps()}
                          onClick={(e) => e.stopPropagation()}
                          className="overflow-hidden cursor-default"
                        >
                          <div className="mt-3 pt-3 border-t border-line dark:border-line space-y-2.5">
                            {/* Hidden Card Fields Revealed on Expand */}
                            {(hiddenEnergy || hiddenLinkedItem || hiddenTime || hiddenSchedule) && (
                              <div className="flex items-center gap-2 flex-wrap text-xs font-medium text-ink-muted dark:text-ink-muted">
                                {hiddenEnergy && (
                                  <span className="inline-flex items-center gap-1 font-semibold text-accent-text-strong dark:text-accent-soft-bright">
                                    <span>{habitEnergyMeta.icon}</span>
                                    <span>{getEnergyLabel(habit.energyCost, language)}</span>
                                  </span>
                                )}
                                {hiddenEnergy && (hiddenLinkedItem || hiddenTime || hiddenSchedule) && (
                                  <span aria-hidden="true" className="opacity-50">·</span>
                                )}
                                {hiddenLinkedItem && linkedSpaceItem && LinkedSpaceIcon && (
                                  <span className="inline-flex items-center gap-1.5 font-semibold text-ink dark:text-ink">
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{
                                        backgroundColor: linkedSpaceItem.color || DEFAULT_SPACE_COLOR,
                                      }}
                                      aria-hidden="true"
                                    />
                                    <LinkedSpaceIcon className="w-3 h-3 opacity-80 shrink-0" />
                                    <span>{linkedSpaceItem.title}</span>
                                  </span>
                                )}
                                {hiddenLinkedItem && (hiddenTime || hiddenSchedule) && (
                                  <span aria-hidden="true" className="opacity-50">·</span>
                                )}
                                {hiddenTime && (
                                  <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-accent-text dark:text-accent-soft-bright">
                                    <Clock className="w-3 h-3" />
                                    <span>
                                      {habit.time ? localizeDigits(habit.time) : ''}
                                      {habit.time && habit.durationMinutes ? ' • ' : ''}
                                      {habit.durationMinutes
                                        ? `${localizeDigits(habit.durationMinutes)} ${t('habits.mins', 'min')}`
                                        : ''}
                                    </span>
                                  </span>
                                )}
                                {hiddenTime && hiddenSchedule && (
                                  <span aria-hidden="true" className="opacity-50">·</span>
                                )}
                                {hiddenSchedule && repeatDaysBadge && (
                                  <span className="inline-flex items-center gap-1 font-semibold text-accent-text dark:text-accent-soft-bright">
                                    <CalendarDays className="w-3 h-3" />
                                    <span>{repeatDaysBadge}</span>
                                  </span>
                                )}
                              </div>
                            )}

                            {/* Streak & Lifetime wins (shown here when hidden from summary header) */}
                            {hiddenStats && (
                              <div className={`flex items-center gap-3 text-xs font-medium transition-colors tabular-nums ${
                                isCompletedOnDate
                                  ? 'text-accent-ink-badge dark:text-accent-ink-badge'
                                  : 'text-ink-muted dark:text-ink-muted'
                              }`}>
                                <span className="flex items-center gap-1 font-bold text-accent-ink-badge dark:text-accent-soft-bright">
                                  <Flame className="w-3.5 h-3.5 text-warning fill-warning-border" aria-hidden="true" />
                                  {t('habits.dayStreak').replace('{count}', localizeDigits(habit.streakCount))}
                                </span>
                                <span>•</span>
                                <span className="flex items-center gap-1 font-semibold">
                                  <Award className="w-3.5 h-3.5 text-warning" aria-hidden="true" />
                                  {t('habits.totalWins').replace('{count}', localizeDigits(habit.totalCompletions))}
                                </span>
                              </div>
                            )}

                            {/* Actions Bar: 10-Second Fallback & Management */}
                            <div className="flex items-center justify-between flex-wrap gap-2 pt-0.5">
                              {/* Left: 10-Second Fallback Button */}
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => handleTriggerTenSecFallback(habit)}
                                  disabled={generatingFallbackHabitId === habit.id}
                                  className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition shadow-2xs cursor-pointer ${
                                    selectedHabitForUnstick?.id === habit.id
                                      ? 'bg-accent text-accent-fg'
                                      : 'bg-surface-muted dark:bg-surface-muted hover:bg-accent-tint-hover dark:hover:bg-line-strong text-accent-text dark:text-accent-soft-bright'
                                  }`}
                                  title={habit.unstickTip ? t('habits.secFallback') : t('habits.generateSecFallback', 'Generate 10s Fallback with AI')}
                                  aria-label={habit.unstickTip ? t('habits.secFallback') : t('habits.generateSecFallback', 'Generate 10s Fallback with AI')}
                                >
                                  {generatingFallbackHabitId === habit.id ? (
                                    <>
                                      <Hourglass className="w-3.5 h-3.5 opacity-80" />
                                      <span>{t('habits.generatingFallback', 'Generating with AI...')}</span>
                                    </>
                                  ) : (
                                    <>
                                      <ShieldCheck className="w-3.5 h-3.5" />
                                      <span>{t('habits.secFallback')}</span>
                                      {!habit.unstickTip && (
                                        <Sparkles className="w-3 h-3 text-accent-text dark:text-accent" />
                                      )}
                                    </>
                                  )}
                                </button>
                              </div>

                              {/* Right: Edit & Delete */}
                              <div className="flex items-center gap-1 ms-auto">

                                <button
                                  onClick={() => {
                                    soundEngine.playPop();
                                    setEditingHabit(habit);
                                  }}
                                  type="button"
                                  className="min-w-11 min-h-11 inline-flex items-center justify-center p-1.5 rounded-full hover:bg-surface-muted dark:hover:bg-surface-muted text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink transition cursor-pointer"
                                  title={t('habits.editHabit')}
                                  aria-label={t('habits.editHabit')}
                                >
                                  <Pencil className="w-4 h-4" aria-hidden="true" />
                                </button>

                                <button
                                  onClick={() => handleDeleteHabit(habit.id)}
                                  type="button"
                                  className="min-w-11 min-h-11 inline-flex items-center justify-center p-1.5 rounded-full hover:bg-danger-soft text-danger transition cursor-pointer"
                                  title={t('habits.removeHabit')}
                                  aria-label={t('habits.removeHabit')}
                                >
                                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                                </button>
                              </div>
                            </div>

                            {/* Unstick / Fallback Drawer Inside Expanded Section */}
                            {selectedHabitForUnstick?.id === habit.id && (selectedHabitForUnstick.unstickTip || habit.unstickTip) && (
                              <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                transition={FAST_FADE}
                                className="mt-3 p-3.5 rounded-2xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line text-xs text-accent-text-strong dark:text-accent-tint-done-fg"
                              >
                                <div className="flex items-center justify-between mb-1.5 gap-2">
                                  <span className="font-bold flex items-center gap-1 text-xs text-accent-text-strong dark:text-accent-soft-bright">
                                    <ShieldCheck className="w-3.5 h-3.5 text-accent-text dark:text-accent" />
                                    {t('habits.fallbackTitle')}
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => handleRegenerateFallback(habit)}
                                      disabled={generatingFallbackHabitId === habit.id}
                                      className="text-xs font-bold text-accent-text dark:text-accent-soft-bright hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                      title={t('habits.regenerateFallbackTip', 'Regenerate fallback with AI')}
                                    >
                                      {generatingFallbackHabitId === habit.id ? (
                                        <Hourglass className="w-3 h-3 opacity-80" />
                                      ) : (
                                        <Sparkles className="w-3 h-3" />
                                      )}
                                      <span>{t('habits.regenerateFallback', 'Regenerate')}</span>
                                    </button>
                                    <span className="text-ink-muted dark:text-ink-muted">•</span>
                                    <button
                                      type="button"
                                      onClick={() => setSelectedHabitForUnstick(null)}
                                      className="text-xs font-bold text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink cursor-pointer"
                                    >
                                      {t('common.close')}
                                    </button>
                                  </div>
                                </div>
                                <p className="leading-relaxed text-ink dark:text-accent-tint-done-fg font-medium">
                                  {habit.unstickTip || selectedHabitForUnstick.unstickTip}
                                </p>
                              </motion.div>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                );
              })}
              </AnimatePresence>
            </div>
          </section>
        );
      })}

      {/* Two-Option Add Mode Chooser */}
      <AddEntryModeChooser
        isOpen={isAddChooserOpen}
        mode="habit"
        onClose={() => setIsAddChooserOpen(false)}
        onSelectManual={() => {
          setIsAddChooserOpen(false);
          setManualDraft(null);
          setIsAddModalOpen(true);
        }}
        onSelectVoice={() => {
          setIsAddChooserOpen(false);
          setIsVoiceAddOpen(true);
        }}
      />

      {/* Voice-Assisted Habit Modal */}
      <VoiceEntryModal
        isOpen={isVoiceAddOpen}
        mode="habit"
        onClose={() => setIsVoiceAddOpen(false)}
        prefs={effectivePrefs}
        spaceItems={spaceItems}
        onSaveHabit={(newHabit) => {
          onUpdateHabits([...habits, newHabit]);
        }}
        onOpenManualHabit={(draft) => {
          setIsVoiceAddOpen(false);
          setManualDraft(draft);
          setIsAddModalOpen(true);
        }}
        onOpenSettings={onOpenSettings}
      />

      {/* Add Habit Modal */}
      <AddHabitModal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
          setManualDraft(null);
        }}
        onAddHabit={(newHabit) => {
          onUpdateHabits([...habits, newHabit]);
        }}
        initialDraft={manualDraft}
        spaceItems={spaceItems}
      />

      {/* Edit Habit Modal */}
      <EditHabitModal
        habit={editingHabit}
        isOpen={Boolean(editingHabit)}
        onClose={() => setEditingHabit(null)}
        onSave={(updatedHabit) => {
          onUpdateHabits(habits.map((h) => (h.id === updatedHabit.id ? updatedHabit : h)));
        }}
        spaceItems={spaceItems}
      />

    </div>
  );
};

