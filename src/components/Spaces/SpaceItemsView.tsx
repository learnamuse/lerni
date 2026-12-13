import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Layers,
  Plus,
  Search,
  X,
  ArrowLeft,
  ArrowRight,
  Check,
  BookOpenText,
  ChevronDown,
  ChevronRight,
  Sprout,
  Clock,
} from 'lucide-react';
import { SpaceItem, SpaceIconId, BujoEntry, Habit, EnergyLevel, UserPreferences, TimeTask, TimeLog } from '../../types';
import { soundEngine } from '../../utils/audioSynth';
import { useI18n } from '../../utils/i18n';
import { FADE_TRANSITION, FAST_FADE, COLLAPSE_TRANSITION } from '../../utils/motion';
import { useUiPrefs } from '../../utils/uiPrefs';
import {
  SPACE_COLOR_SWATCHES,
  SPACE_ICON_OPTIONS,
  DEFAULT_SPACE_COLOR,
  getSpaceIconComponent,
  getSpaceContrastColor,
} from './spaceIcons';
import { SpaceDetailView } from './SpaceDetailView';
import { FloatingInput } from '../common/FloatingField';

interface SpaceItemsViewProps {
  items: SpaceItem[];
  bujoEntries: BujoEntry[];
  habits?: Habit[];
  timeTasks?: TimeTask[];
  timeLogs?: TimeLog[];
  currentEnergy?: EnergyLevel;
  prefs?: UserPreferences;
  onOpenSettings?: () => void;
  onAddItem: (item: SpaceItem) => void;
  onUpdateItem: (item: SpaceItem) => void;
  onDeleteItem: (id: string, deleteLinkedEntries?: boolean) => void;
  onUpdateBujoEntries?: (entries: BujoEntry[]) => void;
  onUpdateHabits?: (habits: Habit[]) => void;
  onUpdateTimeTasks?: (tasks: TimeTask[]) => void;
  onSendToFocusTimer?: (taskTitle: string, minutes: number) => void;
  onStartTimeTracker?: (spaceId?: string, taskId?: string, autoStart?: boolean) => void;
  onDetailViewChange?: (isDetailOpen: boolean) => void;
}

export const SpaceItemsView: React.FC<SpaceItemsViewProps> = ({
  items,
  bujoEntries,
  habits = [],
  timeTasks = [],
  timeLogs = [],
  currentEnergy = 'low',
  prefs,
  onOpenSettings,
  onAddItem,
  onUpdateItem,
  onDeleteItem,
  onUpdateBujoEntries,
  onUpdateHabits,
  onUpdateTimeTasks,
  onSendToFocusTimer,
  onStartTimeTracker,
  onDetailViewChange,
}) => {
  const { t, isRtl, localizeDigits } = useI18n();
  const { hideExtraInfo } = useUiPrefs();

  const [selectedSpaceId, setSelectedSpaceId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterIcon, setFilterIcon] = useState<'all' | SpaceIconId>('all');
  const [isHeaderExpanded, setIsHeaderExpanded] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SpaceItem | null>(null);

  // Modal form state
  const [modalStep, setModalStep] = useState(0);
  const [titleInput, setTitleInput] = useState('');
  const [iconInput, setIconInput] = useState<SpaceIconId>('Briefcase');
  const [colorInput, setColorInput] = useState<string>(DEFAULT_SPACE_COLOR);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  const sortedSpaces = useMemo(
    () => [...items].sort((a, b) => b.createdAt - a.createdAt),
    [items]
  );

  // Distinct icons currently used across Spaces so the user can optionally filter by visual icon
  const usedIcons = useMemo(() => {
    const seen = new Set<SpaceIconId>();
    for (const item of sortedSpaces) {
      if (item.icon) seen.add(item.icon);
    }
    return Array.from(seen);
  }, [sortedSpaces]);

  // Reset icon filter if the filtered icon no longer exists
  useEffect(() => {
    if (filterIcon !== 'all' && !usedIcons.includes(filterIcon)) {
      setFilterIcon('all');
    }
  }, [filterIcon, usedIcons]);

  // Collapse header controls when no spaces exist
  useEffect(() => {
    if (sortedSpaces.length === 0 && isHeaderExpanded) {
      setIsHeaderExpanded(false);
    }
  }, [sortedSpaces.length, isHeaderExpanded]);

  // Read-only counts of Journal entries and Habits linked to each Space
  const linkedCountsByItemId = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const entry of bujoEntries) {
      if (entry.linkedItemId) {
        counts[entry.linkedItemId] = (counts[entry.linkedItemId] || 0) + 1;
      }
    }
    return counts;
  }, [bujoEntries]);

  const linkedHabitCountsByItemId = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const habit of habits) {
      if (habit.linkedItemId) {
        counts[habit.linkedItemId] = (counts[habit.linkedItemId] || 0) + 1;
      }
    }
    return counts;
  }, [habits]);

  // Read-only counts of Time Tracker tasks and tracked seconds per Space
  const timeStatsByItemId = useMemo(() => {
    const taskMap = new Map<string, TimeTask>();
    for (const tk of timeTasks) taskMap.set(tk.id, tk);

    const taskCounts: Record<string, number> = {};
    const trackedSeconds: Record<string, number> = {};

    for (const tk of timeTasks) {
      if (tk.spaceId) {
        taskCounts[tk.spaceId] = (taskCounts[tk.spaceId] || 0) + 1;
      }
    }

    for (const log of timeLogs) {
      const targetSpaceId = log.spaceId || (log.taskId ? taskMap.get(log.taskId)?.spaceId : undefined);
      if (targetSpaceId) {
        trackedSeconds[targetSpaceId] = (trackedSeconds[targetSpaceId] || 0) + log.durationSeconds;
      }
    }

    return { taskCounts, trackedSeconds };
  }, [timeTasks, timeLogs]);

  const selectedSpace = useMemo(
    () => (selectedSpaceId ? sortedSpaces.find((s) => s.id === selectedSpaceId) || null : null),
    [sortedSpaces, selectedSpaceId]
  );

  // Clear selectedSpaceId if that Space was deleted
  useEffect(() => {
    if (selectedSpaceId && !selectedSpace) {
      setSelectedSpaceId(null);
    }
  }, [selectedSpaceId, selectedSpace]);

  // Notify parent when detail view opens/closes so New Space FAB hides inside a Space
  useEffect(() => {
    onDetailViewChange?.(Boolean(selectedSpace));
    return () => {
      onDetailViewChange?.(false);
    };
  }, [selectedSpace, onDetailViewChange]);

  const filteredSpaces = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedSpaces.filter((item) => {
      if (filterIcon !== 'all' && item.icon !== filterIcon) return false;
      if (!q) return true;
      return item.title.toLowerCase().includes(q);
    });
  }, [sortedSpaces, searchQuery, filterIcon]);

  // Open modal when FAB is clicked on Spaces section
  useEffect(() => {
    const handleFabClick = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail?.section === 'spaces') {
        openCreateModal();
      }
    };
    window.addEventListener('app:fab-clicked', handleFabClick);
    return () => window.removeEventListener('app:fab-clicked', handleFabClick);
  }, []);

  // Hide FAB & lock background scroll when full-screen modal is open
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('app:modal-state-change', { detail: { isOpen: isModalOpen } })
    );
    if (!isModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        soundEngine.playPop();
        setIsModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [isModalOpen]);

  const openCreateModal = () => {
    setEditingItem(null);
    setModalStep(0);
    setTitleInput('');
    setIconInput('Briefcase');
    setColorInput(DEFAULT_SPACE_COLOR);
    setIsModalOpen(true);
    setTimeout(() => titleInputRef.current?.focus(), 80);
  };

  const openEditModal = (item: SpaceItem) => {
    soundEngine.playPop();
    setEditingItem(item);
    setModalStep(0);
    setTitleInput(item.title);
    setIconInput(item.icon || 'Compass');
    setColorInput(item.color || DEFAULT_SPACE_COLOR);
    setIsModalOpen(true);
    setTimeout(() => titleInputRef.current?.focus(), 80);
  };

  const handleSave = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanTitle = titleInput.trim();
    if (!cleanTitle) return;

    if (editingItem) {
      onUpdateItem({
        ...editingItem,
        title: cleanTitle,
        icon: iconInput,
        color: colorInput,
      });
    } else {
      const newItem: SpaceItem = {
        id: `space-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle,
        icon: iconInput,
        color: colorInput,
        createdAt: Date.now(),
      };
      onAddItem(newItem);
    }

    soundEngine.playGentleChime();
    setIsModalOpen(false);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (modalStep < 2) {
      if (!titleInput.trim()) return;
      soundEngine.playPop();
      setModalStep((s) => s + 1);
      return;
    }
    handleSave();
  };

  const formatNum = (n: number) => localizeDigits(n);

  const countLabel =
    sortedSpaces.length === 1
      ? t('spaces.itemCountSingle', '1 space')
      : t('spaces.itemCountPlural', '{count} spaces').replace(
          '{count}',
          formatNum(sortedSpaces.length)
        );

  const activeFilterIconOption =
    filterIcon !== 'all' ? SPACE_ICON_OPTIONS.find((o) => o.id === filterIcon) : undefined;

  const summarySubline = searchQuery.trim()
    ? `${t('common.searchPrefix', 'Search:')} "${searchQuery.trim()}" · ${formatNum(filteredSpaces.length)}`
    : filterIcon !== 'all'
    ? `${activeFilterIconOption?.ariaLabel || filterIcon} · ${formatNum(filteredSpaces.length)}/${formatNum(sortedSpaces.length)}`
    : countLabel;

  const formatTrackedSummary = (seconds: number) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.round((seconds % 3600) / 60);
    if (hrs > 0) {
      return `${formatNum(hrs)} ${t('tracker.hoursUnit')} ${formatNum(mins)} ${t('tracker.minsUnit')}`;
    }
    return `${formatNum(mins)} ${t('tracker.minsUnit')}`;
  };

  const PreviewIcon = getSpaceIconComponent(iconInput);
  const previewContrast = getSpaceContrastColor(colorInput);

  return (
    <>
      {selectedSpace ? (
        <SpaceDetailView
          space={selectedSpace}
          allSpaces={sortedSpaces}
          bujoEntries={bujoEntries}
          habits={habits}
          timeTasks={timeTasks}
          timeLogs={timeLogs}
          currentEnergy={currentEnergy}
          prefs={prefs}
          onOpenSettings={onOpenSettings}
          onBack={() => setSelectedSpaceId(null)}
          onEditSpace={openEditModal}
          onDeleteSpace={(id, deleteLinked) => {
            setSelectedSpaceId(null);
            onDeleteItem(id, deleteLinked);
          }}
          onUpdateBujoEntries={onUpdateBujoEntries}
          onUpdateHabits={onUpdateHabits}
          onUpdateTimeTasks={onUpdateTimeTasks}
          onSendToFocusTimer={onSendToFocusTimer}
          onStartTimeTracker={onStartTimeTracker}
        />
      ) : (
        <div id="spaces-view" className="w-full max-w-5xl mx-auto px-4 pb-24 space-y-5">
      {/* Expandable Spaces Summary, Search & Icon Filter Top Panel */}
      <div className="bg-white dark:bg-surface p-4 sm:p-5 rounded-[28px] border border-line dark:border-line shadow-xs space-y-3">
        {/* Header Summary Row & Expand Toggle */}
        <div className="flex items-center justify-between gap-3">
          {sortedSpaces.length > 0 ? (
            <button
              id="btn-toggle-spaces-filters"
              type="button"
              onClick={() => {
                soundEngine.playPop();
                setIsHeaderExpanded((prev) => !prev);
              }}
              className="flex items-center gap-2.5 group text-start cursor-pointer min-w-0 flex-1"
              aria-expanded={isHeaderExpanded}
            >
              <div className="w-8 h-8 rounded-xl bg-surface-muted dark:bg-surface-sunk text-accent-text dark:text-accent flex items-center justify-center border border-line dark:border-line transition-colors duration-150 ease-out shrink-0">
                <Layers className="w-4 h-4" />
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h1 className="font-display text-xs sm:text-sm font-bold text-ink dark:text-ink leading-tight">
                    {t('spaces.title', 'Spaces')}
                  </h1>
                </div>
                <p className="text-[11px] text-ink-muted dark:text-ink-muted truncate">
                  {summarySubline}
                </p>
              </div>
            </button>
          ) : (
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-8 h-8 rounded-xl bg-surface-muted dark:bg-surface-sunk text-accent-text dark:text-accent flex items-center justify-center border border-line dark:border-line shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-xs sm:text-sm font-bold text-ink dark:text-ink leading-tight">
                  {t('spaces.title', 'Spaces')}
                </h1>
                <p className="text-[11px] text-ink-muted dark:text-ink-muted truncate">
                  {summarySubline}
                </p>
              </div>
            </div>
          )}

          {sortedSpaces.length > 0 && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playPop();
                setIsHeaderExpanded((prev) => !prev);
              }}
              className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl bg-surface-muted dark:bg-surface-sunk hover:bg-surface-hover dark:hover:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong text-xs font-semibold flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
              title={isHeaderExpanded ? t('spaces.hideFilters', 'Hide') : t('spaces.filters', 'Filters')}
              aria-label={isHeaderExpanded ? t('spaces.hideFilters', 'Hide') : t('spaces.filters', 'Filters')}
              aria-expanded={isHeaderExpanded}
            >
              <span className="hidden sm:inline text-[11px] font-bold">
                {isHeaderExpanded ? t('spaces.hideFilters', 'Hide') : t('spaces.filters', 'Filters')}
              </span>
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-200 ${
                  isHeaderExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>
          )}
        </div>

        {/* Expandable Search & Icon Filter Controls */}
        <AnimatePresence>
          {sortedSpaces.length > 0 && isHeaderExpanded && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={COLLAPSE_TRANSITION}
              className="overflow-hidden"
            >
              <div className="pt-3 border-t border-line dark:border-line space-y-2.5">
                <FloatingInput
                  label={t('spaces.searchPlaceholder', 'Search spaces...')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  startIcon={<Search className="w-4 h-4" />}
                  labelBgClassName="bg-white dark:bg-surface"
                  endAdornment={
                    searchQuery ? (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label={t('common.close', 'Clear')}
                        className="p-1.5 rounded-lg text-ink-soft hover:text-ink dark:hover:text-ink cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    ) : undefined
                  }
                />

                {usedIcons.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        setFilterIcon('all');
                      }}
                      aria-pressed={filterIcon === 'all'}
                      className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors duration-150 ease-out cursor-pointer ${
                        filterIcon === 'all'
                          ? 'bg-accent text-accent-fg shadow-2xs'
                          : 'bg-canvas dark:bg-canvas text-ink-muted dark:text-ink-muted border border-line dark:border-line hover:bg-surface-muted dark:hover:bg-surface-sunk'
                      }`}
                    >
                      {t('common.all', 'All')}
                    </button>

                    {usedIcons.map((iconId) => {
                      const FilterIconComp = getSpaceIconComponent(iconId);
                      const opt = SPACE_ICON_OPTIONS.find((o) => o.id === iconId);
                      const isActive = filterIcon === iconId;
                      return (
                        <button
                          key={iconId}
                          type="button"
                          onClick={() => {
                            soundEngine.playPop();
                            setFilterIcon(isActive ? 'all' : iconId);
                          }}
                          aria-pressed={isActive}
                          aria-label={opt?.ariaLabel || iconId}
                          title={opt?.ariaLabel || iconId}
                          className={`min-h-[34px] min-w-[38px] px-2.5 py-1 rounded-xl flex items-center justify-center shrink-0 transition-colors duration-150 ease-out cursor-pointer ${
                            isActive
                              ? 'bg-accent text-accent-fg shadow-2xs'
                              : 'bg-canvas dark:bg-canvas text-ink-muted dark:text-ink-muted border border-line dark:border-line hover:bg-surface-muted dark:hover:bg-surface-sunk'
                          }`}
                        >
                          <FilterIconComp className="w-4 h-4" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Spaces List / Empty State */}
      {filteredSpaces.length === 0 ? (
        <div
          id="spaces-empty"
          className="text-center py-12 px-5 rounded-[28px] bg-white/80 dark:bg-surface/60 border border-dashed border-line dark:border-line space-y-3"
        >
          <div className="w-12 h-12 rounded-2xl bg-surface-muted dark:bg-surface-muted text-accent-text dark:text-accent flex items-center justify-center mx-auto">
            <Layers className="w-6 h-6" />
          </div>
          <h3 className="font-display text-base font-bold text-ink dark:text-ink">
            {searchQuery || filterIcon !== 'all'
              ? t('spaces.noSearchResults', 'No matching spaces found')
              : t('spaces.emptyTitle', 'No spaces yet')}
          </h3>
          {searchQuery || filterIcon !== 'all' ? (
            <p className="text-xs text-ink-muted dark:text-ink-muted max-w-md mx-auto leading-relaxed">
              {t('braindump.clearSearchFilter', 'Try clearing the search filter.')}
            </p>
          ) : (
            !hideExtraInfo && (
              <p className="text-xs text-ink-muted dark:text-ink-muted max-w-md mx-auto leading-relaxed">
                {t(
                  'spaces.emptySub',
                  'Create spaces with your own name, icon, and color — for jobs, courses, hobbies, or personal projects.'
                )}
              </p>
            )
          )}
          {!searchQuery && filterIcon === 'all' && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playPop();
                openCreateModal();
              }}
              className="min-h-[40px] px-5 py-2 rounded-full bg-accent hover:bg-accent-hover text-accent-fg text-xs font-extrabold shadow-xs inline-flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>{t('spaces.addSpace', 'New Space')}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <AnimatePresence>
            {filteredSpaces.map((item) => {
              const linkedJournalCount = linkedCountsByItemId[item.id] || 0;
              const linkedHabitCount = linkedHabitCountsByItemId[item.id] || 0;
              const linkedTimeCount = timeStatsByItemId.taskCounts[item.id] || 0;
              const spaceTrackedSecs = timeStatsByItemId.trackedSeconds[item.id] || 0;
              const totalLinkedCount = linkedJournalCount + linkedHabitCount + linkedTimeCount;
              const accent = item.color || DEFAULT_SPACE_COLOR;
              const iconColor = getSpaceContrastColor(accent);
              const ItemIcon = getSpaceIconComponent(item.icon);

              return (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={FAST_FADE}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    soundEngine.playPop();
                    setSelectedSpaceId(item.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      soundEngine.playPop();
                      setSelectedSpaceId(item.id);
                    }
                  }}
                  className="group bg-white dark:bg-surface p-4 sm:p-5 rounded-[24px] border border-line dark:border-line hover:border-accent/60 dark:hover:border-accent/40 shadow-xs flex flex-col justify-between gap-3 cursor-pointer transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div
                        className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 shadow-2xs"
                        style={{ backgroundColor: accent, color: iconColor }}
                        aria-hidden="true"
                      >
                        <ItemIcon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="font-display text-sm sm:text-base font-bold text-ink dark:text-ink break-words leading-snug group-hover:text-accent-text dark:group-hover:text-accent-soft-bright transition-colors">
                          {item.title}
                        </h3>

                        <div className="flex items-center gap-2 flex-wrap mt-1 text-xs text-ink-muted dark:text-ink-muted font-medium">
                          {totalLinkedCount === 0 && spaceTrackedSecs === 0 ? (
                            <span>{t('spaces.noLinkedJournal', 'No entries')}</span>
                          ) : (
                            <>
                              {linkedJournalCount > 0 && (
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  <BookOpenText className="w-3.5 h-3.5 opacity-75" />
                                  <span>
                                    {linkedJournalCount === 1
                                      ? t('spaces.linkedJournalSingle', '1 journal entry')
                                      : t('spaces.linkedJournalPlural', '{count} journal entries').replace(
                                          '{count}',
                                          formatNum(linkedJournalCount)
                                        )}
                                  </span>
                                </span>
                              )}
                              {linkedJournalCount > 0 && linkedHabitCount > 0 && (
                                <span aria-hidden="true">·</span>
                              )}
                              {linkedHabitCount > 0 && (
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  <Sprout className="w-3.5 h-3.5 opacity-75" />
                                  <span>
                                    {linkedHabitCount === 1
                                      ? t('spaces.linkedHabitSingle', '1 habit')
                                      : t('spaces.linkedHabitPlural', '{count} habits').replace(
                                          '{count}',
                                          formatNum(linkedHabitCount)
                                        )}
                                  </span>
                                </span>
                              )}
                              {(linkedJournalCount > 0 || linkedHabitCount > 0) && (linkedTimeCount > 0 || spaceTrackedSecs > 0) && (
                                <span aria-hidden="true">·</span>
                              )}
                              {(linkedTimeCount > 0 || spaceTrackedSecs > 0) && (
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  <Clock className="w-3.5 h-3.5 opacity-75" />
                                  <span>
                                    {linkedTimeCount > 0 && (
                                      linkedTimeCount === 1
                                        ? t('spaces.linkedTimeSingle', '1 tracker item')
                                        : t('spaces.linkedTimePlural', '{count} tracker items').replace(
                                            '{count}',
                                            formatNum(linkedTimeCount)
                                          )
                                    )}
                                    {linkedTimeCount > 0 && spaceTrackedSecs > 0 ? ' · ' : ''}
                                    {spaceTrackedSecs > 0 ? formatTrackedSummary(spaceTrackedSecs) : ''}
                                  </span>
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Navigation chevron */}
                    <ChevronRight
                      className="w-4 h-4 text-ink-soft dark:text-ink-soft shrink-0 rtl:rotate-180 pointer-events-none"
                      aria-hidden="true"
                    />
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
        </div>
      )}

      {/* Full-Screen Add / Edit Space Modal */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isModalOpen && (
              <motion.div
                id="space-item-modal"
                dir={isRtl ? 'rtl' : 'ltr'}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={FADE_TRANSITION}
                className="fixed inset-0 z-50 w-full h-full bg-canvas-soft dark:bg-canvas text-ink dark:text-ink flex flex-col overflow-hidden text-start"
                role="dialog"
                aria-modal="true"
                aria-label={
                  editingItem
                    ? t('spaces.editSpace', 'Edit Space')
                    : t('spaces.addSpace', 'New Space')
                }
              >
                {/* Sticky Header */}
                <div className="shrink-0 sticky top-0 z-20 bg-canvas-soft/95 dark:bg-canvas/95 backdrop-blur-md px-4 sm:px-8 py-3.5 border-b border-line dark:border-surface-hover flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        setIsModalOpen(false);
                      }}
                      className="min-w-[44px] min-h-[44px] px-2 -ms-2 rounded-xl text-ink-muted dark:text-ink-muted hover:bg-surface-sunk dark:hover:bg-surface-sunk transition-colors flex items-center justify-center gap-1.5 font-medium text-sm cursor-pointer"
                      aria-label={t('common.back', 'Back')}
                    >
                      <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
                      <span className="hidden sm:inline">{t('common.back', 'Back')}</span>
                    </button>

                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors duration-150 ease-out"
                        style={{ backgroundColor: colorInput, color: previewContrast }}
                      >
                        <PreviewIcon className="w-5 h-5" />
                      </div>
                      <h2 className="font-display text-base sm:text-lg font-bold text-ink dark:text-ink leading-tight truncate min-w-0">
                        {editingItem
                          ? t('spaces.editSpace', 'Edit Space')
                          : t('spaces.addSpace', 'New Space')}
                      </h2>
                    </div>
                  </div>

                  {!editingItem && modalStep < 2 && titleInput.trim() && (
                    <button
                      type="button"
                      onClick={() => handleSave()}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-accent-tint dark:bg-accent-tint hover:bg-accent hover:text-accent-fg text-accent-text-strong dark:text-accent text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>{t('common.saveNow', 'Save now')}</span>
                    </button>
                  )}
                </div>

                {/* Form Content */}
                <form
                  onSubmit={handleFormSubmit}
                  className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-8 py-6"
                >
                  <div className="max-w-xl mx-auto">
                    <AnimatePresence mode="wait">
                      {modalStep === 0 && (
                        <motion.div
                          key="space-step-name"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={FAST_FADE}
                          className="bg-white dark:bg-surface border border-line dark:border-line rounded-[24px] p-4 sm:p-5 shadow-2xs"
                        >
                          <FloatingInput
                            ref={titleInputRef}
                            id="space-title-input"
                            type="text"
                            label={t('spaces.spaceNameLabel', 'Space Name')}
                            value={titleInput}
                            onChange={(e) => setTitleInput(e.target.value)}
                            placeholder={t(
                              'spaces.spaceTitlePlaceholder',
                              'e.g., Product Redesign, Cognitive Psychology, Home Renovation...'
                            )}
                            required
                          />
                        </motion.div>
                      )}

                      {modalStep === 1 && (
                        <motion.div
                          key="space-step-icon"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={FAST_FADE}
                          className="bg-white dark:bg-surface border border-line dark:border-line rounded-[24px] p-4 sm:p-5 shadow-2xs space-y-3"
                        >
                          <span className="text-xs font-bold text-ink dark:text-ink block">
                            {t('spaces.spaceIconLabel', 'Icon')}
                          </span>
                          <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                            {SPACE_ICON_OPTIONS.map((opt) => {
                              const IconComp = opt.icon;
                              const isSelected = iconInput === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  aria-label={opt.ariaLabel}
                                  aria-pressed={isSelected}
                                  title={opt.ariaLabel}
                                  onClick={() => {
                                    soundEngine.playPop();
                                    setIconInput(opt.id);
                                  }}
                                  className={`h-11 rounded-2xl flex items-center justify-center border transition-colors duration-150 ease-out cursor-pointer ${
                                    isSelected
                                      ? 'border-transparent shadow-xs'
                                      : 'bg-canvas-soft dark:bg-surface-muted border-line dark:border-line text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-hover hover:text-ink dark:hover:text-ink'
                                  }`}
                                  style={
                                    isSelected
                                      ? { backgroundColor: colorInput, color: previewContrast }
                                      : undefined
                                  }
                                >
                                  <IconComp className="w-5 h-5" />
                                </button>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}

                      {modalStep === 2 && (
                        <motion.div
                          key="space-step-color"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={FAST_FADE}
                          className="bg-white dark:bg-surface border border-line dark:border-line rounded-[24px] p-4 sm:p-5 shadow-2xs space-y-3"
                        >
                          <span className="text-xs font-bold text-ink dark:text-ink block">
                            {t('spaces.spaceColorLabel', 'Color')}
                          </span>
                          <div className="flex items-center gap-2.5 flex-wrap">
                            {SPACE_COLOR_SWATCHES.map((swatch) => {
                              const isSelected = colorInput === swatch;
                              const checkColor = getSpaceContrastColor(swatch);
                              return (
                                <button
                                  key={swatch}
                                  type="button"
                                  aria-label={swatch}
                                  aria-pressed={isSelected}
                                  onClick={() => {
                                    soundEngine.playPop();
                                    setColorInput(swatch);
                                  }}
                                  className={`w-10 h-10 rounded-full flex items-center justify-center transition-shadow duration-150 ease-out cursor-pointer ${
                                    isSelected
                                      ? 'ring-2 ring-offset-2 ring-ink dark:ring-ink ring-offset-white dark:ring-offset-surface'
                                      : 'hover:opacity-90'
                                  }`}
                                  style={{ backgroundColor: swatch, color: checkColor }}
                                >
                                  {isSelected && <Check className="w-4 h-4 stroke-[3]" />}
                                </button>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </form>

                {/* Sticky Footer */}
                <div className="shrink-0 sticky bottom-0 z-20 bg-canvas-soft/95 dark:bg-canvas/95 backdrop-blur-md px-4 sm:px-8 py-3.5 border-t border-line dark:border-surface-hover">
                  <div className="max-w-xl mx-auto flex items-center justify-between gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        if (modalStep === 0) {
                          setIsModalOpen(false);
                        } else {
                          setModalStep((s) => s - 1);
                        }
                      }}
                      className="min-h-[44px] px-4 py-2 rounded-2xl border border-line dark:border-line bg-white dark:bg-surface text-xs sm:text-sm font-bold text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-sunk inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {modalStep > 0 && <ArrowLeft className="w-4 h-4 rtl:rotate-180" />}
                      <span>
                        {modalStep === 0 ? t('common.cancel', 'Cancel') : t('common.back', 'Back')}
                      </span>
                    </button>

                    <div className="flex items-center gap-2">
                      {modalStep < 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (modalStep === 0 && !titleInput.trim()) return;
                            soundEngine.playPop();
                            setModalStep((s) => s + 1);
                          }}
                          disabled={modalStep === 0 && !titleInput.trim()}
                          className={`min-h-[44px] px-5 py-2.5 rounded-2xl font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer disabled:opacity-40 ${
                            editingItem
                              ? 'border border-line dark:border-line bg-white dark:bg-surface hover:bg-surface-muted text-ink dark:text-ink'
                              : 'bg-accent hover:bg-accent-hover text-accent-fg shadow-md'
                          }`}
                        >
                          <span>{t('common.next', 'Next')}</span>
                          <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                        </button>
                      )}

                      {(modalStep === 2 || Boolean(editingItem)) && (
                        <button
                          id="btn-save-space-item"
                          type="button"
                          onClick={() => handleSave()}
                          disabled={!titleInput.trim()}
                          className="min-h-[44px] px-6 py-2.5 rounded-2xl bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg font-bold text-xs sm:text-sm shadow-md flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
                        >
                          <Check className="w-4 h-4 stroke-[2.5]" />
                          <span>
                            {editingItem
                              ? t('spaces.saveSpace', 'Save Space')
                              : t('spaces.createSpace', 'Add Space')}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
};
