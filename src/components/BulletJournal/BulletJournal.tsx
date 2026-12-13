import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Plus, 
  Sparkles, 
  Check, 
  ArrowRight, 
  Star, 
  Calendar as CalendarIcon, 
  Trash2, 
  Pencil,
  Play, 
  Filter, 
  Clock,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  X,
  Eye,
  EyeOff,
  Layers,
  Square,
  Hourglass,
  PenLine,
} from 'lucide-react';
import { BujoEntry, BujoType, BujoStatus, EnergyLevel, ENERGY_LEVELS, JournalCardFields, DEFAULT_JOURNAL_CARD_FIELDS, UserPreferences, SpaceItem } from '../../types';
import { getSpaceIconComponent, DEFAULT_SPACE_COLOR } from '../Spaces/spaceIcons';
import { storage } from '../../utils/storage';
import { soundEngine } from '../../utils/audioSynth';
import { 
  getTodayKey, 
  shiftDate, 
  formatDateDisplay, 
  getRelativeDayLabel 
} from '../../utils/dateUtils';
import { useI18n, getEnergyLabel, formatMinutes } from '../../utils/i18n';
import { JournalCalendar } from './JournalCalendar';
import { AddBujoModal } from './AddBujoModal';
import { EditBujoModal } from './EditBujoModal';
import { MigrateOverdueModal } from './MigrateOverdueModal';
import { UnstickModal, getLocalizedTaskTitle } from '../UnstickModal';
import { MaterialExpressiveDatePicker } from '../common/MaterialExpressiveDatePicker';
import { AddEntryModeChooser } from '../common/AddEntryModeChooser';
import { VoiceEntryModal } from '../common/VoiceEntryModal';
import { FADE_TRANSITION, FAST_FADE, COLLAPSE_TRANSITION, triggerCelebration, listItemProps, collapseProps } from '../../utils/motion';
import { useUiPrefs } from '../../utils/uiPrefs';
import { useToast } from '../common/Toast';

interface BulletJournalProps {
  entries: BujoEntry[];
  onUpdateEntries: (entries: BujoEntry[]) => void;
  onSendToFocusTimer: (taskTitle: string, minutes: number) => void;
  currentEnergy: EnergyLevel;
  onOpenSettings?: () => void;
  hasApiKey?: boolean;
  cardFields?: JournalCardFields;
  onUpdateCardFields?: (fields: JournalCardFields) => void;
  prefs?: UserPreferences;
  spaceItems?: SpaceItem[];
}

const TYPE_ICONS: Record<BujoType, React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>> = {
  task: Square,
  event: Hourglass,
  note: PenLine,
};

export const BulletJournal: React.FC<BulletJournalProps> = ({
  entries,
  onUpdateEntries,
  onSendToFocusTimer,
  currentEnergy,
  onOpenSettings,
  hasApiKey = false,
  cardFields,
  onUpdateCardFields,
  prefs,
  spaceItems = [],
}) => {
  const { t, language, localizeDigits } = useI18n();
  const { showToast } = useToast();
  const entriesRef = useRef(entries);
  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);
  const { hideExtraInfo } = useUiPrefs();
  const [localCardFields, setLocalCardFields] = useState<JournalCardFields>(cardFields || DEFAULT_JOURNAL_CARD_FIELDS);
  useEffect(() => {
    if (cardFields) {
      setLocalCardFields(cardFields);
    }
  }, [cardFields]);

  const effectiveCardFields = cardFields || localCardFields;
  const updateCardFields = (next: JournalCardFields) => {
    setLocalCardFields(next);
    onUpdateCardFields?.(next);
  };
  const toggleCardField = (field: keyof JournalCardFields) => {
    soundEngine.playPop();
    updateCardFields({
      ...effectiveCardFields,
      [field]: !effectiveCardFields[field],
    });
  };
  const allJournalFieldsVisible = Object.values(effectiveCardFields).every(Boolean);
  const allJournalFieldsHidden = Object.values(effectiveCardFields).every((v) => !v);
  const todayStr = getTodayKey();
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [journalView, setJournalView] = useState<'day' | 'calendar' | 'timeline'>('day');
  
  // Modals & Migration state
  const [isAddChooserOpen, setIsAddChooserOpen] = useState(false);
  const [isVoiceAddOpen, setIsVoiceAddOpen] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [manualDraft, setManualDraft] = useState<Partial<BujoEntry> | null>(null);
  const [editingEntry, setEditingEntry] = useState<BujoEntry | null>(null);
  const [unstickEntry, setUnstickEntry] = useState<BujoEntry | null>(null);
  const [isMigrateModalOpen, setIsMigrateModalOpen] = useState(false);
  const [migratingEntryId, setMigratingEntryId] = useState<string | null>(null);
  const [migrationNotice, setMigrationNotice] = useState<string | null>(null);

  const effectivePrefs: UserPreferences = useMemo(
    () =>
      prefs || {
        ...storage.getPreferences(),
        currentEnergy,
        language,
      },
    [prefs, currentEnergy, language]
  );

  // Keep FAB hidden whenever any add/edit modal is open
  useEffect(() => {
    const anyModalOpen =
      isAddChooserOpen ||
      isVoiceAddOpen ||
      isAddModalOpen ||
      Boolean(editingEntry) ||
      Boolean(unstickEntry) ||
      isMigrateModalOpen;
    window.dispatchEvent(
      new CustomEvent('app:modal-state-change', { detail: { isOpen: anyModalOpen } })
    );
  }, [isAddChooserOpen, isVoiceAddOpen, isAddModalOpen, editingEntry, unstickEntry, isMigrateModalOpen]);

  // Listen for unified FAB click from App -> open two-option chooser
  useEffect(() => {
    const handleFabClick = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (!customEvent.detail || customEvent.detail.section === 'journal') {
        setIsAddChooserOpen(true);
      }
    };
    window.addEventListener('app:fab-clicked', handleFabClick);
    return () => window.removeEventListener('app:fab-clicked', handleFabClick);
  }, []);
  const [expandedEntryIds, setExpandedEntryIds] = useState<Set<string>>(new Set());

  const toggleExpandEntry = (id: string) => {
    soundEngine.playPop();
    setExpandedEntryIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  // Filter state
  const [activeFilter, setActiveFilter] = useState<'all' | 'task' | 'note' | 'event' | 'priority'>('all');
  const [filterEnergy, setFilterEnergy] = useState<EnergyLevel | null>(null);
  const [filterSpaceItemId, setFilterSpaceItemId] = useState<string | null>(null);
  const [isFilterExpanded, setIsFilterExpanded] = useState(false);

  const spaceItemMap = useMemo(() => {
    const map = new Map<string, SpaceItem>();
    for (const item of spaceItems) {
      map.set(item.id, item);
    }
    return map;
  }, [spaceItems]);

  useEffect(() => {
    if (filterSpaceItemId && !spaceItemMap.has(filterSpaceItemId)) {
      setFilterSpaceItemId(null);
    }
  }, [filterSpaceItemId, spaceItemMap]);

  const handleSelectDate = (dateStr: string) => {
    setSelectedDate(dateStr);
  };

  // Add Rapid Log Entry from Modal
  const handleAddEntry = (newEntry: BujoEntry) => {
    onUpdateEntries([newEntry, ...entries]);
    // If the new entry belongs to another date, switch to that date in Day view
    if (newEntry.date && newEntry.date !== selectedDate && journalView === 'day') {
      setSelectedDate(newEntry.date);
    }
  };

  // Toggle Status: open <-> completed (migrated reopens to open)
  const handleToggleStatus = (entry: BujoEntry) => {
    let nextStatus: BujoStatus = 'completed';
    if (entry.status === 'completed' || entry.status === 'migrated') {
      nextStatus = 'open';
      soundEngine.playPop();
    } else {
      nextStatus = 'completed';
      soundEngine.playGentleChime();
      triggerCelebration({
        particleCount: 30,
        spread: 50,
        origin: { y: 0.8 },
        colors: ['#7e57c2', '#9c27b0', '#ffb74d', '#4caf50']
      });
    }

    const updated = entries.map((e) =>
      e.id === entry.id
        ? {
            ...e,
            status: nextStatus,
            completedAt: nextStatus === 'completed' ? Date.now() : undefined,
          }
        : e
    );
    onUpdateEntries(updated);
  };

  const handleTogglePriority = (id: string) => {
    const updated = entries.map((e) =>
      e.id === id ? { ...e, isPriority: !e.isPriority } : e
    );
    onUpdateEntries(updated);
    soundEngine.playPop();
  };

  const handleDeleteEntry = (id: string) => {
    const index = entries.findIndex((e) => e.id === id);
    if (index === -1) return;
    const removed = entries[index];
    onUpdateEntries(entries.filter((e) => e.id !== id));
    soundEngine.playPop();
    showToast({
      message: t('journal.deletedToast', 'Entry deleted'),
      action: {
        label: t('common.undo', 'Undo'),
        onClick: () => {
          const current = entriesRef.current;
          if (current.some((e) => e.id === removed.id)) return;
          const next = [...current];
          next.splice(Math.min(index, next.length), 0, removed);
          onUpdateEntries(next);
        },
      },
    });
  };

  // Migrate open task(s) to targetDate: mark original as 'migrated' and carry open copy forward
  const handleMigrateEntries = (entryIds: string[], targetDate: string) => {
    if (!entryIds.length || !targetDate) return;
    const idSet = new Set(entryIds);
    const now = Date.now();
    const newCopies: BujoEntry[] = [];
    let seq = 0;

    const updatedEntries = entries.map((entry) => {
      if (!idSet.has(entry.id) || entry.status !== 'open' || entry.date === targetDate) {
        return entry;
      }
      const cloned: BujoEntry = {
        ...entry,
        id: `bujo-mig-${now}-${seq}-${Math.random().toString(36).slice(2, 6)}`,
        date: targetDate,
        status: 'open',
        createdAt: now + seq,
        completedAt: undefined,
      };
      seq += 1;
      newCopies.push(cloned);
      return {
        ...entry,
        status: 'migrated' as BujoStatus,
      };
    });

    if (newCopies.length === 0) return;

    onUpdateEntries([...newCopies, ...updatedEntries]);
    soundEngine.playGentleChime();
    setMigratingEntryId(null);

    const itemWord = newCopies.length === 1 ? t('journal.item') : t('journal.items');
    const countLabel = localizeDigits(newCopies.length);
    const dateLabel = getRelativeDayLabel(targetDate, language);
    setMigrationNotice(
      t('journal.migratedFeedback')
        .replace('{count}', countLabel)
        .replace('{items}', itemWord)
        .replace('{date}', dateLabel)
    );
  };

  // Auto-dismiss migration confirmation notice
  useEffect(() => {
    if (!migrationNotice) return;
    const timer = window.setTimeout(() => setMigrationNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [migrationNotice]);

  // Overdue open tasks from previous days
  const overdueTasks = useMemo(
    () =>
      entries
        .filter((e) => e.type === 'task' && e.status === 'open' && e.date < todayStr)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [entries, todayStr]
  );

  const tomorrowStr = shiftDate(todayStr, 1);

  // Quick navigation helpers
  const handlePrevDay = () => {
    soundEngine.playPop();
    handleSelectDate(shiftDate(selectedDate, -1));
  };

  const handleNextDay = () => {
    soundEngine.playPop();
    handleSelectDate(shiftDate(selectedDate, 1));
  };

  const handleJumpToToday = () => {
    soundEngine.playPop();
    handleSelectDate(todayStr);
  };

  // Filter entries based on viewMode and active filters
  const dateFilteredEntries = entries.filter((e) => {
    if (journalView === 'day' || journalView === 'calendar') {
      return e.date === selectedDate;
    }
    return true;
  });

  const filteredEntries = dateFilteredEntries.filter((e) => {
    if (activeFilter === 'task' && e.type !== 'task') return false;
    if (activeFilter === 'note' && e.type !== 'note') return false;
    if (activeFilter === 'event' && e.type !== 'event') return false;
    if (activeFilter === 'priority' && !e.isPriority) return false;
    if (filterEnergy !== null && e.energyCost !== filterEnergy) return false;
    if (filterSpaceItemId !== null && e.linkedItemId !== filterSpaceItemId) return false;
    return true;
  });

  // Grouping for Timeline / All View
  const initialGrouped: Record<string, BujoEntry[]> = {};
  const entriesGroupedByDate = filteredEntries.reduce((acc, entry) => {
    if (!acc[entry.date]) acc[entry.date] = [];
    acc[entry.date].push(entry);
    return acc;
  }, initialGrouped);
  
  // Sort dates ascending (past to future)
  const sortedDates = Object.keys(entriesGroupedByDate).sort((a, b) => a.localeCompare(b));

  return (
    <div className="w-full max-w-5xl mx-auto px-4 pb-24 space-y-6">
      
      {/* Expandable Journal Navigation & Filters Top Panel */}
      <div className="bg-surface-raised dark:bg-surface p-4 sm:p-5 rounded-card border border-line dark:border-line shadow-xs space-y-3">
        {/* Header Summary Row & Expand Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            id="btn-toggle-bujo-filters"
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
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs sm:text-sm font-bold text-ink dark:text-ink">
                  {formatDateDisplay(selectedDate, { showDayOfWeek: true, includeYear: true, lang: language })}
                </span>
              </div>
              <p className="text-xs text-ink-muted dark:text-ink-muted">
                {journalView === 'day' ? getRelativeDayLabel(selectedDate, language) : journalView === 'calendar' ? t('journal.calendarView') : t('journal.allDates')}
              </p>
            </div>
          </button>

          {/* Quick Day Stepper & Expand Toggle */}
          <div className="flex items-center gap-2">
            {journalView === 'day' && (
              <div className="flex items-center gap-1">
                <button
                  id="btn-bujo-prev-day"
                  type="button"
                  onClick={handlePrevDay}
                  aria-label={t('journal.prevDay')}
                  className="min-w-11 min-h-11 inline-flex items-center justify-center p-2 rounded-xl bg-surface-muted dark:bg-surface-sunk hover:bg-accent-tint-hover dark:hover:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong transition-colors cursor-pointer"
                  title={t('journal.prevDay')}
                >
                  <ChevronLeft className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
                </button>
                {selectedDate !== todayStr && (
                  <button
                    id="btn-bujo-jump-today"
                    type="button"
                    onClick={handleJumpToToday}
                    className="min-h-11 px-3 py-1.5 rounded-xl press bg-accent hover:bg-accent-hover text-accent-fg text-xs font-bold shadow-xs transition-colors duration-150 ease-out cursor-pointer"
                  >
                    {t('journal.jumpToday')}
                  </button>
                )}
                <button
                  id="btn-bujo-next-day"
                  type="button"
                  onClick={handleNextDay}
                  aria-label={t('journal.nextDay')}
                  className="min-w-11 min-h-11 inline-flex items-center justify-center p-2 rounded-xl bg-surface-muted dark:bg-surface-sunk hover:bg-accent-tint-hover dark:hover:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong transition-colors cursor-pointer"
                  title={t('journal.nextDay')}
                >
                  <ChevronRight className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
                </button>
              </div>
            )}

            <button
              onClick={() => {
                soundEngine.playPop();
                setIsFilterExpanded((prev) => !prev);
              }}
              type="button"
              aria-expanded={isFilterExpanded}
              className="min-w-11 min-h-11 justify-center p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl bg-surface-muted dark:bg-surface-sunk hover:bg-surface-hover dark:hover:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
              title={isFilterExpanded ? t('journal.hideFilters') : t('journal.filters')}
              aria-label={isFilterExpanded ? t('journal.hideFilters') : t('journal.filters')}
            >
              <span className="hidden sm:inline text-xs font-bold">{isFilterExpanded ? t('journal.hideFilters') : t('journal.filters')}</span>
              <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isFilterExpanded ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {/* Expandable Navigation & Filter Controls */}
        <AnimatePresence>
          {isFilterExpanded && (
            <motion.div
              {...collapseProps()}
              className="overflow-hidden"
            >
              <div className="pt-3 border-t border-line dark:border-line space-y-3">
                {/* Row 1: Date Selector & View Mode Switcher */}
                <div className="flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-3">
                  {/* Date Selector (day stepper lives in the compact header) */}
                  <div className="flex items-center justify-center gap-1.5 flex-wrap w-full sm:w-auto">
                    {/* Material Expressive Date Picker Pill */}
                    <MaterialExpressiveDatePicker
                      id="input-bujo-selected-date"
                      value={selectedDate}
                      onChange={(newDate) => handleSelectDate(newDate)}
                      label={t('journal.targetDate')}
                    />
                  </div>

                  {/* View Mode Switcher: Daily Log / Calendar / All Dates */}
                  <div className="flex rounded-2xl bg-surface-muted dark:bg-surface-sunk p-1 gap-1 border border-line dark:border-line shrink-0 justify-center w-full sm:w-auto overflow-x-auto no-scrollbar">
                    <button
                      id="btn-bujo-view-day"
                      onClick={() => {
                        soundEngine.playPop();
                        setJournalView('day');
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                        journalView === 'day'
                          ? 'bg-accent text-accent-fg shadow-xs'
                          : 'text-ink-muted dark:text-ink-muted hover:text-ink'
                      }`}
                    >
                      <CalendarIcon className="w-3.5 h-3.5" />
                      <span>{t('journal.viewDaily')}</span>
                    </button>

                    <button
                      id="btn-bujo-view-calendar"
                      onClick={() => {
                        soundEngine.playPop();
                        setJournalView('calendar');
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                        journalView === 'calendar'
                          ? 'bg-accent text-accent-fg shadow-xs'
                          : 'text-ink-muted dark:text-ink-muted hover:text-ink'
                      }`}
                    >
                      <CalendarDays className="w-3.5 h-3.5" />
                      <span>{t('journal.viewCalendar')}</span>
                    </button>

                    <button
                      id="btn-bujo-view-timeline"
                      onClick={() => {
                        soundEngine.playPop();
                        setJournalView('timeline');
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                        journalView === 'timeline'
                          ? 'bg-accent text-accent-fg shadow-xs'
                          : 'text-ink-muted dark:text-ink-muted hover:text-ink'
                      }`}
                    >
                      <CalendarRange className="w-3.5 h-3.5" />
                      <span>{t('journal.viewTimeline')}</span>
                    </button>
                  </div>
                </div>

                {/* Row 2: Type Filters & Energy Filters */}
                <div className="pt-2 border-t border-line/70 dark:border-line/70 flex flex-wrap items-center justify-between gap-3">
                  {/* Type Tabs */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {[
                      { id: 'all', label: t('journal.filterAll'), emoji: '' },
                      { id: 'priority', label: t('journal.priority'), emoji: '⭐' },
                      { id: 'task', label: t('journal.filterTasks'), emoji: '⬜' },
                      { id: 'event', label: t('journal.filterEvents'), emoji: '⏳' },
                      { id: 'note', label: t('journal.filterNotes'), emoji: '✒️' },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        aria-pressed={activeFilter === tab.id}
                        onClick={() => {
                          soundEngine.playPop();
                          setActiveFilter(tab.id as any);
                        }}
                        className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                          activeFilter === tab.id
                            ? 'bg-accent text-accent-fg shadow-xs'
                            : 'bg-surface-muted dark:bg-surface-sunk text-ink-muted dark:text-ink-muted hover:bg-accent-tint dark:hover:bg-surface-hover hover:text-ink dark:hover:text-ink'
                        }`}
                      >
                        {tab.emoji && <span aria-hidden="true">{tab.emoji} </span>}
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {/* Energy Filter */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      onClick={() => {
                        soundEngine.playPop();
                        setFilterEnergy(null);
                      }}
                      className={`px-3 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                        filterEnergy === null
                          ? 'bg-accent text-accent-fg'
                          : 'bg-surface-muted dark:bg-surface-sunk text-ink-muted dark:text-ink-muted hover:bg-accent-tint dark:hover:bg-surface-hover hover:text-ink dark:hover:text-ink'
                      }`}
                    >
                      {t('journal.filterEnergy')}
                    </button>
                    {ENERGY_LEVELS.map((lvl) => (
                      <button
                        key={lvl.id}
                        onClick={() => {
                          soundEngine.playPop();
                          setFilterEnergy(filterEnergy === lvl.id ? null : lvl.id);
                        }}
                        className={`px-2.5 py-1 rounded-full text-xs font-bold flex items-center gap-1 transition cursor-pointer ${
                          filterEnergy === lvl.id
                            ? 'bg-accent text-accent-fg'
                            : 'bg-surface-muted dark:bg-surface-sunk text-ink-muted dark:text-ink-muted hover:bg-accent-tint dark:hover:bg-surface-hover hover:text-ink dark:hover:text-ink'
                        }`}
                      >
                        <span>{lvl.icon}</span>
                        <span className="capitalize">{getEnergyLabel(lvl.id, language)}</span>
                      </button>
                    ))}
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
                            : 'bg-surface-muted dark:bg-surface-sunk text-ink-muted dark:text-ink-muted hover:bg-accent-tint dark:hover:bg-surface-hover hover:text-ink dark:hover:text-ink'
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
                        { key: 'priority', label: t('cardFields.priority') },
                        { key: 'steps', label: t('cardFields.steps') },
                      ] as { key: keyof JournalCardFields; label: string }[]
                    ).map((item) => {
                      const isShown = effectiveCardFields[item.key];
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
                          priority: true,
                          steps: true,
                        });
                      }}
                      disabled={allJournalFieldsVisible}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        allJournalFieldsVisible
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
                          priority: false,
                          steps: false,
                        });
                      }}
                      disabled={allJournalFieldsHidden}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        allJournalFieldsHidden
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

      {/* Migration Confirmation Notice */}
      <AnimatePresence>
        {migrationNotice && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FAST_FADE}
            className="px-4 py-3 rounded-2xl bg-accent-tint dark:bg-accent-tint border border-accent/50 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-accent-text-strong dark:text-accent-soft-bright">
              <Check className="w-4 h-4 shrink-0 stroke-[2.5]" />
              <span>{migrationNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setMigrationNotice(null)}
              aria-label={t('common.close')}
              className="p-1 rounded-full text-accent-text dark:text-accent hover:bg-line dark:hover:bg-line transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Overdue Tasks Migration Banner */}
      <AnimatePresence>
        {overdueTasks.length > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FAST_FADE}
            className="p-4 sm:p-5 rounded-sheet bg-warning-soft border border-warning-border flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-surface-raised/70 dark:bg-canvas/40 text-warning flex items-center justify-center shrink-0 mt-0.5" aria-hidden="true">
                <ArrowRight className="w-4 h-4 rtl:rotate-180" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-sm font-extrabold text-ink dark:text-ink tabular-nums">
                  {overdueTasks.length === 1
                    ? t('journal.overdueBannerSingle')
                    : t('journal.overdueBannerPlural').replace(
                        '{count}',
                        localizeDigits(overdueTasks.length)
                      )}
                </h3>
                {!hideExtraInfo && (
                  <p className="text-xs text-ink-muted dark:text-ink-muted font-medium mt-0.5">
                    {t('journal.overdueBannerSub')}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <button
                id="btn-bujo-migrate-all-today"
                type="button"
                onClick={() =>
                  handleMigrateEntries(
                    overdueTasks.map((task) => task.id),
                    todayStr
                  )
                }
                className="min-h-11 px-4 py-2 rounded-full press bg-accent hover:bg-accent-hover text-accent-fg text-xs font-extrabold shadow-xs flex items-center gap-1.5 transition-colors duration-150 ease-out whitespace-nowrap cursor-pointer"
              >
                <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                <span>{t('journal.migrateAllToday')}</span>
              </button>

              <button
                id="btn-bujo-review-overdue"
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  setIsMigrateModalOpen(true);
                }}
                className="min-h-11 px-4 py-2 rounded-full bg-surface-raised dark:bg-surface-muted hover:bg-surface-muted dark:hover:bg-surface-hover text-ink dark:text-ink border border-warning-border text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
              >
                {t('journal.reviewMigrate')}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Embedded Month Calendar View if selected */}
      {journalView === 'calendar' && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={FADE_TRANSITION}
          className="space-y-4"
        >
          <JournalCalendar
            entries={entries}
            selectedDate={selectedDate}
            onSelectDate={(date) => handleSelectDate(date)}
          />

          {/* Current Date Banner below Calendar */}
          <div className="p-3.5 sm:p-4 rounded-2xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarIcon className="w-4 h-4 text-accent" />
              <span className="font-display text-sm font-bold text-ink dark:text-ink">
                {t('journal.entriesFor')} {formatDateDisplay(selectedDate, { showDayOfWeek: true, includeYear: true, lang: language })}
              </span>
            </div>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-surface-raised dark:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong">
              {localizeDigits(filteredEntries.length)} {filteredEntries.length === 1 ? t('journal.item') : t('journal.items')}
            </span>
          </div>
        </motion.div>
      )}



      {/* Bullet Journal Entries Display */}
      {journalView === 'timeline' ? (
        /* Timeline / All Dates Grouped View */
        <div className="space-y-6">
          {sortedDates.length === 0 ? (
            <div className="p-8 rounded-card bg-surface-raised dark:bg-surface border border-line dark:border-line text-center space-y-3">
              <span className="text-3xl" aria-hidden="true">🌱</span>
              <h4 className="font-display font-bold text-sm text-ink dark:text-ink">
                {t('journal.noEntriesTimelineTitle')}
              </h4>
              {!hideExtraInfo && (
                <p className="text-xs text-ink-muted dark:text-ink-muted max-w-sm mx-auto font-medium">
                  {t('journal.noEntriesTimelineSub')}
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  setIsAddChooserOpen(true);
                }}
                className="inline-flex items-center gap-1.5 min-h-11 px-4 py-2 rounded-full press bg-accent hover:bg-accent-hover text-accent-fg font-bold text-xs shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                <span>{t('journal.addEntryBtn')}</span>
              </button>
            </div>
          ) : (
            sortedDates.map((dateStr) => {
              const groupEntries = entriesGroupedByDate[dateStr] || [];

              return (
                <div key={dateStr} className="space-y-2.5">
                  {/* Date Section Header */}
                  <div className="flex items-center justify-between px-2">
                    <div className="flex items-center gap-2">
                      <CalendarIcon className="w-4 h-4 text-accent" />
                      <h3 className="font-display text-sm font-bold text-ink dark:text-ink">
                        {formatDateDisplay(dateStr, { showDayOfWeek: true, includeYear: true, lang: language })}
                      </h3>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-surface-muted dark:bg-surface-muted text-accent-text dark:text-accent font-bold">
                        {getRelativeDayLabel(dateStr, language)}
                      </span>
                    </div>
                  </div>

                  {/* Entry list for this date */}
                  <div className="relative space-y-2.5">
                    <AnimatePresence mode="popLayout" initial={false}>
                      {groupEntries.map((entry, index) => renderEntryCard(entry, index))}
                    </AnimatePresence>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* Day / Selected Date View */
        <div className="relative space-y-2.5">
          {filteredEntries.length === 0 ? (
            <div className="p-8 rounded-card bg-surface-raised dark:bg-surface border border-line dark:border-line text-center space-y-3">
              <span className="text-3xl" aria-hidden="true">🌱</span>
              <h4 className="font-display font-bold text-sm text-ink dark:text-ink">
                {t('journal.noEntriesDayTitle')} {formatDateDisplay(selectedDate, { showDayOfWeek: true, includeYear: false, lang: language })}
              </h4>
              {!hideExtraInfo && (
                <p className="text-xs text-ink-muted dark:text-ink-muted max-w-sm mx-auto font-medium">
                  {t('journal.noEntriesDaySub')}
                </p>
              )}
              <button
                onClick={() => {
                  soundEngine.playPop();
                  setIsAddChooserOpen(true);
                }}
                type="button"
                className="inline-flex items-center gap-1.5 min-h-11 px-4 py-2 rounded-full press bg-accent hover:bg-accent-hover text-accent-fg font-bold text-xs shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                <span>{t('journal.logEntryForDate')}</span>
              </button>
            </div>
          ) : (
            <AnimatePresence mode="popLayout" initial={false}>
              {filteredEntries.map((entry, index) => renderEntryCard(entry, index))}
            </AnimatePresence>
          )}
        </div>
      )}

      {/* Two-Option Add Mode Chooser */}
      <AddEntryModeChooser
        isOpen={isAddChooserOpen}
        mode="journal"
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

      {/* Voice-Assisted Entry Modal */}
      <VoiceEntryModal
        isOpen={isVoiceAddOpen}
        mode="journal"
        onClose={() => setIsVoiceAddOpen(false)}
        prefs={effectivePrefs}
        defaultDate={selectedDate}
        spaceItems={spaceItems}
        onSaveJournalEntry={handleAddEntry}
        onOpenManualJournal={(draft) => {
          setIsVoiceAddOpen(false);
          setManualDraft(draft);
          setIsAddModalOpen(true);
        }}
        onOpenSettings={onOpenSettings}
      />

      {/* Add Bujo Entry Modal */}
      <AddBujoModal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
          setManualDraft(null);
        }}
        onAddEntry={handleAddEntry}
        defaultDate={selectedDate}
        currentEnergy={currentEnergy}
        initialDraft={manualDraft}
        spaceItems={spaceItems}
      />

      {/* Edit Bujo Entry Modal */}
      <EditBujoModal
        entry={editingEntry}
        isOpen={Boolean(editingEntry)}
        onClose={() => setEditingEntry(null)}
        onSave={(updatedEntry) => {
          onUpdateEntries(entries.map((e) => (e.id === updatedEntry.id ? updatedEntry : e)));
        }}
        spaceItems={spaceItems}
      />

      {/* Unstick AI Modal */}
      <UnstickModal
        entry={unstickEntry}
        isOpen={Boolean(unstickEntry)}
        onClose={() => setUnstickEntry(null)}
        onUpdateEntry={(updated) => {
          onUpdateEntries(entries.map((e) => (e.id === updated.id ? updated : e)));
          setUnstickEntry(updated);
        }}
        onSendToFocusTimer={onSendToFocusTimer}
        hasApiKey={hasApiKey}
        onOpenSettings={onOpenSettings}
      />

      {/* Overdue Tasks Review & Migration Modal */}
      <MigrateOverdueModal
        isOpen={isMigrateModalOpen}
        onClose={() => setIsMigrateModalOpen(false)}
        overdueTasks={overdueTasks}
        onMigrateEntries={handleMigrateEntries}
        onCompleteEntry={handleToggleStatus}
        onDeleteEntry={handleDeleteEntry}
        spaceItems={spaceItems}
      />

    </div>
  );

  function renderEntryCard(entry: BujoEntry, index = 0) {
    const isTask = entry.type === 'task';
    const isCompleted = entry.status === 'completed';
    const isMigrated = entry.status === 'migrated';
    const isOverdue = isTask && entry.status === 'open' && entry.date < todayStr;
    const isMigratingThisCard = migratingEntryId === entry.id;
    const microSteps = entry.microSteps || [];
    const completedMicroStepsCount = microSteps.filter((s) => s.completed).length;
    const energyMeta = ENERGY_LEVELS.find((l) => l.id === entry.energyCost) || ENERGY_LEVELS[0];
    const linkedSpaceItem = entry.linkedItemId ? spaceItemMap.get(entry.linkedItemId) : undefined;
    const LinkedSpaceIcon = linkedSpaceItem ? getSpaceIconComponent(linkedSpaceItem.icon) : null;
    const linkedFieldEnabled = effectiveCardFields.linkedItem ?? true;

    const showPriorityInSummary = effectiveCardFields.priority && Boolean(entry.isPriority);
    const showStepsInSummary = effectiveCardFields.steps && microSteps.length > 0;
    const showEnergyInSummary = effectiveCardFields.energy;
    const showDateInSummary = Boolean(entry.date && journalView === 'timeline' && !allJournalFieldsHidden);
    const showLinkedItemInSummary = linkedFieldEnabled && Boolean(linkedSpaceItem);
    const showTimeInSummary = effectiveCardFields.time && Boolean(entry.time || entry.durationMinutes);
    const hasSummaryMetaRow =
      showEnergyInSummary ||
      showDateInSummary ||
      showLinkedItemInSummary ||
      showTimeInSummary ||
      isOverdue ||
      isMigrated;
    const hasSecondLine = showStepsInSummary || hasSummaryMetaRow;

    const hiddenPriority = !effectiveCardFields.priority && Boolean(entry.isPriority);
    const hiddenEnergy = !effectiveCardFields.energy;
    const hiddenLinkedItem = !linkedFieldEnabled && Boolean(linkedSpaceItem);
    const hiddenTime = !effectiveCardFields.time && Boolean(entry.time || entry.durationMinutes);
    const hiddenSteps = !effectiveCardFields.steps && microSteps.length > 0;
    const hasHiddenExpandedMeta =
      hiddenPriority || hiddenEnergy || hiddenLinkedItem || hiddenTime || hiddenSteps;

    return (
      <motion.div
        key={entry.id}
        {...listItemProps(index)}
        onClick={() => toggleExpandEntry(entry.id)}
        className={`group p-4 sm:p-5 rounded-sheet border transition-colors duration-150 ease-out cursor-pointer select-none ${
          isCompleted
            ? 'bg-accent-card-done dark:bg-accent-card-done border-accent-border-soft dark:border-accent-border-soft shadow-xs'
            : isMigrated
            ? 'bg-warning-soft border-warning-border'
            : 'bg-surface-raised dark:bg-surface border-line dark:border-line hover:border-accent/60 dark:hover:border-accent/40 shadow-xs'
        }`}
      >
        <div className={`flex justify-between gap-2.5 sm:gap-3 ${hasSecondLine ? 'items-start' : 'items-center'}`}>
          
          {/* Left: Bullet Key Icon & Text */}
          <div className={`flex gap-3 flex-1 min-w-0 ${hasSecondLine ? 'items-start' : 'items-center'}`}>
            
            {/* Interactive Key Symbol Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleToggleStatus(entry);
              }}
              aria-pressed={isCompleted}
              aria-label={t('journal.toggleDoneLabel', 'Done: {title}').replace('{title}', getLocalizedTaskTitle(entry.content, language))}
              className={`relative w-8 h-8 ${hasSecondLine ? 'mt-0.5' : ''} shrink-0 rounded-xl flex items-center justify-center font-bold text-sm transition after:absolute after:-inset-1.5 after:content-[''] ${
                isCompleted
                  ? 'bg-accent text-accent-fg shadow-md font-bold'
                  : isMigrated
                  ? 'bg-warning-soft text-warning border border-warning-border'
                  : 'bg-surface-muted dark:bg-surface-muted text-accent-text dark:text-accent hover:bg-accent-tint-hover'
              }`}
              title={
                isCompleted
                  ? t('journal.clickToUncheck')
                  : isMigrated
                  ? t('journal.clickToReopen')
                  : t('journal.clickToComplete')
              }
            >
              {(() => {
                if (isCompleted) return <Check className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />;
                if (isMigrated) return <ArrowRight className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />;
                const TypeIcon = TYPE_ICONS[entry.type] || Square;
                return <TypeIcon className="w-4 h-4" aria-hidden="true" />;
              })()}
            </button>

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                {showPriorityInSummary && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-danger-soft text-danger flex items-center gap-0.5 shrink-0">
                    <Star className="w-2.5 h-2.5 fill-current" />
                    {t('journal.priority')}
                  </span>
                )}

                <span className="text-sm font-bold leading-relaxed break-words text-ink dark:text-ink transition">
                  {getLocalizedTaskTitle(entry.content, language)}
                </span>
              </div>

              {/* Micro-steps status banner if shown in summary */}
              {showStepsInSummary && (
                <div className="mt-2 flex items-center gap-2 text-xs">
                  <span className="text-xs font-bold text-accent-text dark:text-accent">
                    {t('journal.microStepsDone')
                      .replace('{done}', localizeDigits(completedMicroStepsCount))
                      .replace('{total}', localizeDigits(microSteps.length))}
                  </span>
                  <div className="w-20 h-1.5 rounded-full bg-surface-muted dark:bg-line overflow-hidden">
                    <div
                      className="h-full bg-accent rounded-full"
                      style={{ width: `${(completedMicroStepsCount / microSteps.length) * 100}%` }}
                    />
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setUnstickEntry(entry);
                    }}
                    className="text-xs text-accent-text dark:text-accent font-bold hover:underline"
                  >
                    {t('journal.viewSteps')}
                  </button>
                </div>
              )}

              {/* Tags & Energy Meta & Date Badge */}
              {hasSummaryMetaRow && (
                <div className="flex items-center gap-2 mt-2 text-xs text-ink-muted dark:text-ink-muted flex-wrap font-medium">
                  {showEnergyInSummary && (
                    <span className="px-2 py-0.5 rounded-full bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent font-bold flex items-center gap-1">
                      <span>{energyMeta.icon}</span>
                      <span className="capitalize">{getEnergyLabel(energyMeta.id, language)}</span>
                    </span>
                  )}

                  {showDateInSummary && (
                    <span className="px-2 py-0.5 rounded-full bg-surface-muted dark:bg-surface-muted text-accent-text dark:text-accent font-semibold border border-line dark:border-line flex items-center gap-1">
                      <CalendarIcon className="w-3 h-3" />
                      <span>{getRelativeDayLabel(entry.date, language)}</span>
                    </span>
                  )}

                  {showLinkedItemInSummary && linkedSpaceItem && LinkedSpaceIcon && (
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

                  {/* Scheduled Time & Duration Badge */}
                  {showTimeInSummary && (
                    <span className={`px-2 py-0.5 rounded-full text-xs font-bold inline-flex items-center gap-1 shrink-0 ${
                      isCompleted
                        ? 'bg-accent-tint-done dark:bg-accent-tint-done text-accent-tint-fg dark:text-accent-tint-done-fg'
                        : 'bg-surface-muted dark:bg-surface-muted text-accent-text dark:text-accent-soft-bright border border-line dark:border-line'
                    }`}>
                      <Clock className="w-3 h-3" />
                      <span>
                        {entry.time ? localizeDigits(entry.time) : ''}
                        {entry.time && entry.durationMinutes ? ' • ' : ''}
                        {entry.durationMinutes ? formatMinutes(entry.durationMinutes, language) : ''}
                      </span>
                    </span>
                  )}

                  {isOverdue && (
                    <span className="text-danger font-bold inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>{t('journal.overdue')}</span>
                    </span>
                  )}

                  {isMigrated && (
                    <span className="text-warning font-bold">
                      {t('journal.migrated')}
                    </span>
                  )}
                </div>
              )}
            </div>

          </div>

          {/* Right: Expand / Collapse Down Arrow */}
          <div className={`shrink-0 ${hasSecondLine ? 'self-start sm:self-center mt-0.5 sm:mt-0' : 'self-center'}`}>
            <button
              onClick={(e) => {
                e.stopPropagation();
                toggleExpandEntry(entry.id);
              }}
              type="button"
              aria-expanded={expandedEntryIds.has(entry.id)}
              className={`min-w-11 min-h-11 inline-flex items-center justify-center p-1.5 rounded-full transition ${
                expandedEntryIds.has(entry.id)
                  ? 'bg-surface-muted dark:bg-surface-muted text-ink dark:text-ink'
                  : 'text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-muted hover:text-ink dark:hover:text-ink'
              }`}
              title={expandedEntryIds.has(entry.id) ? t('journal.hideButtons') : t('journal.showButtons')}
              aria-label={expandedEntryIds.has(entry.id) ? t('journal.hideButtons') : t('journal.showButtons')}
            >
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-200 ${
                  expandedEntryIds.has(entry.id) ? 'rotate-180 text-accent-text dark:text-accent' : ''
                }`}
              />
            </button>
          </div>

        </div>

        {/* Downward Expandable Details & Actions Area */}
        <AnimatePresence>
          {expandedEntryIds.has(entry.id) && (
            <motion.div
              {...collapseProps()}
              onClick={(e) => e.stopPropagation()}
              className="overflow-hidden cursor-default"
            >
              <div className="mt-3 pt-3 border-t border-line dark:border-line space-y-2.5">
                {/* Hidden Fields Revealed on Expand */}
                {hasHiddenExpandedMeta && (
                  <div className="space-y-1.5">
                    {(hiddenPriority || hiddenEnergy || hiddenLinkedItem || hiddenTime) && (
                      <div className="flex items-center gap-2 flex-wrap text-xs font-medium text-ink-muted dark:text-ink-muted">
                        {hiddenPriority && (
                          <span className="inline-flex items-center gap-1 font-bold text-danger">
                            <Star className="w-3 h-3 fill-current" />
                            <span>{t('journal.priority')}</span>
                          </span>
                        )}
                        {hiddenPriority && (hiddenEnergy || hiddenLinkedItem || hiddenTime) && (
                          <span aria-hidden="true" className="opacity-50">·</span>
                        )}
                        {hiddenEnergy && (
                          <span className="inline-flex items-center gap-1 font-semibold text-accent-text-strong dark:text-accent-soft-bright">
                            <span>{energyMeta.icon}</span>
                            <span>{getEnergyLabel(energyMeta.id, language)}</span>
                          </span>
                        )}
                        {hiddenEnergy && (hiddenLinkedItem || hiddenTime) && (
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
                        {hiddenLinkedItem && hiddenTime && (
                          <span aria-hidden="true" className="opacity-50">·</span>
                        )}
                        {hiddenTime && (
                          <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-accent-text dark:text-accent-soft-bright">
                            <Clock className="w-3 h-3" />
                            <span>
                              {entry.time ? localizeDigits(entry.time) : ''}
                              {entry.time && entry.durationMinutes ? ' • ' : ''}
                              {entry.durationMinutes ? formatMinutes(entry.durationMinutes, language) : ''}
                            </span>
                          </span>
                        )}
                      </div>
                    )}

                    {hiddenSteps && (
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-xs font-bold text-accent-text dark:text-accent">
                          {t('journal.microStepsDone')
                            .replace('{done}', localizeDigits(completedMicroStepsCount))
                            .replace('{total}', localizeDigits(microSteps.length))}
                        </span>
                        <div className="w-20 h-1.5 rounded-full bg-surface-muted dark:bg-line overflow-hidden">
                          <div
                            className="h-full bg-accent rounded-full"
                            style={{ width: `${(completedMicroStepsCount / microSteps.length) * 100}%` }}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setUnstickEntry(entry)}
                          className="text-xs text-accent-text dark:text-accent font-bold hover:underline cursor-pointer"
                        >
                          {t('journal.viewSteps')}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                {/* Left: Quick Actions */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {/* "Unstick Me" AI button on open tasks */}
                  {isTask && !isCompleted && !isMigrated && (
                    <button
                      type="button"
                      onClick={() => setUnstickEntry(entry)}
                      className="min-h-11 px-3 py-1.5 rounded-full bg-accent-tint dark:bg-accent-tint hover:bg-accent-tint-done text-accent-text-strong dark:text-accent-soft-bright text-xs font-bold flex items-center gap-1.5 transition-colors duration-150 ease-out shadow-2xs cursor-pointer"
                      title={t('unstick.subtitle')}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{t('journal.unstick')}</span>
                    </button>
                  )}

                  {/* Send to Timer */}
                  {isTask && !isCompleted && !isMigrated && (
                    <button
                      type="button"
                      onClick={() => onSendToFocusTimer(entry.content, entry.durationMinutes || 15)}
                      className="min-h-11 px-3 py-1.5 rounded-full bg-surface-muted dark:bg-surface-muted hover:bg-accent-tint-hover text-accent-text-strong dark:text-accent-soft-bright text-xs font-bold flex items-center gap-1.5 transition shadow-2xs"
                      title={`${t('focus.start')} (${formatMinutes(entry.durationMinutes || 15, language)})`}
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{t('journal.focus')} {entry.durationMinutes ? `(${formatMinutes(entry.durationMinutes, language)})` : ''}</span>
                    </button>
                  )}

                  {/* Migrate Task Quick Action */}
                  {isTask && !isCompleted && !isMigrated && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        setMigratingEntryId(isMigratingThisCard ? null : entry.id);
                      }}
                      aria-expanded={isMigratingThisCard}
                      className={`min-h-11 px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition shadow-2xs border ${
                        isMigratingThisCard
                          ? 'bg-warning-border text-warning border-warning-border'
                          : 'bg-warning-soft hover:bg-warning-border/50 text-warning border-warning-border'
                      }`}
                    >
                      <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                      <span>{t('journal.migrate')}</span>
                    </button>
                  )}
                </div>

                {/* Right: Entry Management Actions (Star, Edit, Delete) */}
                <div className="flex items-center gap-1 ms-auto">
                  {/* Priority Star Toggle */}
                  <button
                    type="button"
                    onClick={() => handleTogglePriority(entry.id)}
                    aria-pressed={!!entry.isPriority}
                    aria-label={t('journal.priorityStar')}
                    className={`min-w-11 min-h-11 inline-flex items-center justify-center p-1.5 rounded-full transition ${
                      entry.isPriority 
                        ? 'text-warning bg-warning-soft' 
                        : 'text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-muted'
                    }`}
                    title={t('journal.priorityStar')}
                  >
                    <Star className={`w-4 h-4 ${entry.isPriority ? 'fill-current' : ''}`} aria-hidden="true" />
                  </button>

                  {/* Edit */}
                  <button
                    onClick={() => {
                      soundEngine.playPop();
                      setEditingEntry(entry);
                    }}
                    type="button"
                    aria-label={t('common.edit')}
                    className="min-w-11 min-h-11 inline-flex items-center justify-center p-1.5 rounded-full text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-muted dark:hover:bg-surface-muted transition-colors"
                    title={t('common.edit')}
                  >
                    <Pencil className="w-4 h-4" aria-hidden="true" />
                  </button>

                  {/* Delete */}
                  <button
                    type="button"
                    onClick={() => handleDeleteEntry(entry.id)}
                    aria-label={t('common.delete')}
                    className="min-w-11 min-h-11 inline-flex items-center justify-center p-1.5 rounded-full text-danger hover:bg-danger-soft transition-colors"
                    title={t('common.delete')}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Inline Target Date Selector for Single-Task Migration */}
              {isTask && !isCompleted && !isMigrated && isMigratingThisCard && (
                <div className="mt-2.5 pt-2.5 border-t border-dashed border-line dark:border-line flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-ink-muted dark:text-ink-muted">
                    {t('journal.migrateTo')}
                  </span>

                  {entry.date !== todayStr && (
                    <button
                      type="button"
                      onClick={() => handleMigrateEntries([entry.id], todayStr)}
                      className="px-3 py-1.5 rounded-xl press bg-accent hover:bg-accent-hover text-accent-fg text-xs font-extrabold transition-colors cursor-pointer"
                    >
                      {t('journal.jumpToday')}
                    </button>
                  )}

                  {entry.date !== tomorrowStr && (
                    <button
                      type="button"
                      onClick={() => handleMigrateEntries([entry.id], tomorrowStr)}
                      className="px-3 py-1.5 rounded-xl bg-surface-muted dark:bg-surface-muted hover:bg-line text-ink dark:text-ink border border-line dark:border-line text-xs font-bold transition-colors cursor-pointer"
                    >
                      {t('journal.tomorrow')}
                    </button>
                  )}

                  <MaterialExpressiveDatePicker
                    value={entry.date < todayStr ? todayStr : shiftDate(entry.date, 1)}
                    onChange={(pickedDate) => {
                      if (pickedDate && pickedDate !== entry.date) {
                        handleMigrateEntries([entry.id], pickedDate);
                      }
                    }}
                    label={t('journal.targetDate')}
                    buttonClassName="py-1.5 px-2.5 rounded-xl text-xs"
                  />
                </div>
              )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    );
  }
};
