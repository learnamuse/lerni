import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { useDialog } from '../common/useDialog';
import {
  ArrowLeft,
  ArrowRight,
  BookOpenText,
  Sprout,
  Plus,
  Pencil,
  Trash2,
  Play,
  Check,
  Unlink,
  Star,
  Clock,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  X,
} from 'lucide-react';
import {
  BujoEntry,
  BujoType,
  EnergyLevel,
  ENERGY_LEVELS,
  Habit,
  SpaceItem,
  UserPreferences,
  TimeTask,
  TimeLog,
  isHabitActiveOnDate,
} from '../../types';
import { storage } from '../../utils/storage';
import {
  DEFAULT_SPACE_COLOR,
  getSpaceContrastColor,
  getSpaceIconComponent,
} from './spaceIcons';
import { soundEngine } from '../../utils/audioSynth';
import {
  useI18n,
  getEnergyLabel,
  formatMinutes,
  formatHabitDaysLabel,
} from '../../utils/i18n';
import { getRelativeDayLabel } from '../../utils/dateUtils';
import { useTodayKey } from '../../utils/useTodayKey';
import { getLocalizedTaskTitle } from '../UnstickModal';
import { AddBujoModal } from '../BulletJournal/AddBujoModal';
import { EditBujoModal } from '../BulletJournal/EditBujoModal';
import { AddHabitModal } from '../HabitTracker/AddHabitModal';
import { EditHabitModal } from '../HabitTracker/EditHabitModal';
import { AddEntryModeChooser } from '../common/AddEntryModeChooser';
import { VoiceEntryModal } from '../common/VoiceEntryModal';
import { FloatingInput, FloatingSelect } from '../common/FloatingField';
import {
  FADE_TRANSITION,
  FAST_FADE,
  COLLAPSE_TRANSITION,
  triggerCelebration,
  presetProps, collapseProps } from '../../utils/motion';
import { useUiPrefs } from '../../utils/uiPrefs';
import { useToast } from '../common/Toast';

interface SpaceDetailViewProps {
  space: SpaceItem;
  allSpaces: SpaceItem[];
  bujoEntries: BujoEntry[];
  habits: Habit[];
  timeTasks?: TimeTask[];
  timeLogs?: TimeLog[];
  currentEnergy?: EnergyLevel;
  prefs?: UserPreferences;
  onOpenSettings?: () => void;
  onBack: () => void;
  onEditSpace: (space: SpaceItem) => void;
  onDeleteSpace: (id: string, deleteLinkedEntries?: boolean) => void;
  onUpdateBujoEntries?: (entries: BujoEntry[]) => void;
  onUpdateHabits?: (habits: Habit[]) => void;
  onUpdateTimeTasks?: (tasks: TimeTask[]) => void;
  onSendToFocusTimer?: (taskTitle: string, minutes: number) => void;
  onStartTimeTracker?: (spaceId?: string, taskId?: string, autoStart?: boolean) => void;
}

const TYPE_SYMBOLS: Record<BujoType, string> = {
  task: '⬜',
  event: '⏳',
  note: '✒️',
};

export const SpaceDetailView: React.FC<SpaceDetailViewProps> = ({
  space,
  allSpaces,
  bujoEntries,
  habits,
  timeTasks = [],
  timeLogs = [],
  currentEnergy = 'low',
  prefs,
  onOpenSettings,
  onBack,
  onEditSpace,
  onDeleteSpace,
  onUpdateBujoEntries,
  onUpdateHabits,
  onUpdateTimeTasks,
  onSendToFocusTimer,
  onStartTimeTracker,
}) => {
  const { t, language, isRtl, localizeDigits } = useI18n();
  const { showToast } = useToast();
  const { hideExtraInfo } = useUiPrefs();
  const todayStr = useTodayKey();
  const bujoEntriesRef = useRef(bujoEntries);
  const habitsRef = useRef(habits);
  const timeTasksRef = useRef(timeTasks);
  useEffect(() => {
    bujoEntriesRef.current = bujoEntries;
  }, [bujoEntries]);
  useEffect(() => {
    habitsRef.current = habits;
  }, [habits]);
  useEffect(() => {
    timeTasksRef.current = timeTasks;
  }, [timeTasks]);
  const commitBujoEntries = (next: BujoEntry[]) => {
    if (!onUpdateBujoEntries) return;
    bujoEntriesRef.current = next;
    onUpdateBujoEntries(next);
  };
  const commitHabits = (next: Habit[]) => {
    if (!onUpdateHabits) return;
    habitsRef.current = next;
    onUpdateHabits(next);
  };
  const commitTimeTasks = (next: TimeTask[]) => {
    if (!onUpdateTimeTasks) return;
    timeTasksRef.current = next;
    onUpdateTimeTasks(next);
  };

  const effectivePrefs: UserPreferences = useMemo(
    () =>
      prefs || {
        ...storage.getPreferences(),
        currentEnergy,
        language,
      },
    [prefs, currentEnergy, language]
  );

  type SpaceFilterTab = 'all' | BujoType | 'habits' | 'time';
  const [activeTab, setActiveTab] = useState<SpaceFilterTab>('all');
  const [confirmDeleteSpace, setConfirmDeleteSpace] = useState(false);
  const [confirmDeleteEntryId, setConfirmDeleteEntryId] = useState<string | null>(null);
  const [confirmDeleteHabitId, setConfirmDeleteHabitId] = useState<string | null>(null);
  const [confirmDeleteTimeTaskId, setConfirmDeleteTimeTaskId] = useState<string | null>(null);
  const [expandedEntryIds, setExpandedEntryIds] = useState<Set<string>>(new Set());
  const [expandedHabitIds, setExpandedHabitIds] = useState<Set<string>>(new Set());
  const [expandedTimeTaskIds, setExpandedTimeTaskIds] = useState<Set<string>>(new Set());
  const [inlineTimeTaskInput, setInlineTimeTaskInput] = useState('');

  const toggleExpandEntry = (id: string) => {
    soundEngine.playPop();
    setExpandedEntryIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
        setConfirmDeleteEntryId((curr) => (curr === id ? null : curr));
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleExpandHabit = (id: string) => {
    soundEngine.playPop();
    setExpandedHabitIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
        setConfirmDeleteHabitId((curr) => (curr === id ? null : curr));
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleExpandTimeTask = (id: string) => {
    soundEngine.playPop();
    setExpandedTimeTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
        setConfirmDeleteTimeTaskId((curr) => (curr === id ? null : curr));
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const [isAddChooserOpen, setIsAddChooserOpen] = useState(false);
  const [isBujoChooserOpen, setIsBujoChooserOpen] = useState(false);
  const [isVoiceBujoOpen, setIsVoiceBujoOpen] = useState(false);
  const [manualBujoDraft, setManualBujoDraft] = useState<Partial<BujoEntry> | null>(null);
  const [isAddBujoOpen, setIsAddBujoOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<BujoEntry | null>(null);
  const [isHabitChooserOpen, setIsHabitChooserOpen] = useState(false);
  const [isVoiceHabitOpen, setIsVoiceHabitOpen] = useState(false);
  const [manualHabitDraft, setManualHabitDraft] = useState<Partial<Habit> | null>(null);
  const [isAddHabitOpen, setIsAddHabitOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);

  // Quick Add / Edit / Link Time Tracker Tasks inside SpaceDetailView
  const [isAddTimeModalOpen, setIsAddTimeModalOpen] = useState(false);
  const [timeModalMode, setTimeModalMode] = useState<'task' | 'link'>('task');
  const [newTaskTitleInput, setNewTaskTitleInput] = useState('');

  const [editingTimeTask, setEditingTimeTask] = useState<TimeTask | null>(null);
  const [editTimeTaskStep, setEditTimeTaskStep] = useState<0 | 1>(0);
  const [editTimeTaskTitle, setEditTimeTaskTitle] = useState('');
  const [editTimeTaskSpaceId, setEditTimeTaskSpaceId] = useState('');

  const formatNum = (n: number) => localizeDigits(n);

  const formatTrackedDuration = (durationSec: number) => {
    const hrs = Math.floor(durationSec / 3600);
    const mins = Math.round((durationSec % 3600) / 60);
    if (hrs > 0) {
      return `${formatNum(hrs)} ${t('tracker.hoursUnit')} ${formatNum(mins)} ${t('tracker.minsUnit')}`;
    }
    return `${formatNum(mins)} ${t('tracker.minsUnit')}`;
  };

  const parseTimeMinutes = (timeStr?: string): number | null => {
    if (!timeStr) return null;
    const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
    if (!match) return null;
    const h = Number(match[1]);
    const m = Number(match[2]);
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return h * 60 + m;
  };

  const getEntrySortTimestamp = (entry: BujoEntry): number => {
    if (entry.date && /^\d{4}-\d{2}-\d{2}$/.test(entry.date)) {
      const [y, m, d] = entry.date.split('-').map(Number);
      const mins = parseTimeMinutes(entry.time);
      if (mins !== null) {
        return new Date(y, m - 1, d, Math.floor(mins / 60), mins % 60, 0, 0).getTime();
      }
      // Untimed entries default to end of their calendar day so timed entries on the same day sort accurately before them
      return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
    }
    return entry.createdAt;
  };

  const isEntryOverdue = (entry: BujoEntry, nowMinutes: number): boolean => {
    if (entry.status !== 'open' || (entry.type !== 'task' && entry.type !== 'event')) {
      return false;
    }
    if (entry.date < todayStr) return true;
    if (entry.date === todayStr) {
      const mins = parseTimeMinutes(entry.time);
      return mins !== null && mins < nowMinutes;
    }
    return false;
  };

  const linkedEntries = useMemo(() => {
    const now = new Date();
    const nowMs = now.getTime();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();

    const getTier = (entry: BujoEntry): number => {
      if (entry.status === 'completed') return 3;
      if (isEntryOverdue(entry, nowMinutes)) return 0;
      if ((entry.type === 'task' || entry.type === 'event') && entry.status === 'open') return 1;
      return 2; // Active notes & migrated entries
    };

    return bujoEntries
      .filter((entry) => entry.linkedItemId === space.id)
      .sort((a, b) => {
        const tierA = getTier(a);
        const tierB = getTier(b);
        if (tierA !== tierB) return tierA - tierB;

        const timeA = getEntrySortTimestamp(a);
        const timeB = getEntrySortTimestamp(b);

        if (tierA === 0 || tierA === 1) {
          // Tier 0 (Overdue) & Tier 1 (Upcoming): chronological ascending -> overdue earliest..latest, then closest upcoming
          if (timeA !== timeB) return timeA - timeB;
          if (a.isPriority !== b.isPriority) return a.isPriority ? -1 : 1;
          return a.createdAt - b.createdAt;
        }

        if (tierA === 2) {
          // Notes / migrated: closest to today/now first
          const distA = Math.abs(timeA - nowMs);
          const distB = Math.abs(timeB - nowMs);
          if (distA !== distB) return distA - distB;
          return b.createdAt - a.createdAt;
        }

        // Tier 3 (Completed): most recently completed first
        const doneA = a.completedAt || timeA;
        const doneB = b.completedAt || timeB;
        if (doneA !== doneB) return doneB - doneA;
        return b.createdAt - a.createdAt;
      });
  }, [bujoEntries, space.id, todayStr]);

  const linkedHabits = useMemo(() => {
    const bucketDefaultMinutes: Record<Habit['timeBucket'], number> = {
      morning: 9 * 60,
      midday: 13 * 60,
      evening: 19 * 60,
      anytime: 24 * 60,
    };

    const getHabitMinutes = (habit: Habit): number => {
      const parsed = parseTimeMinutes(habit.time);
      return parsed !== null ? parsed : bucketDefaultMinutes[habit.timeBucket] ?? 24 * 60;
    };

    return habits
      .filter((habit) => habit.linkedItemId === space.id)
      .sort((a, b) => {
        const aDone = a.completedDates.includes(todayStr) ? 1 : 0;
        const bDone = b.completedDates.includes(todayStr) ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;

        const aActiveToday = isHabitActiveOnDate(a, todayStr) ? 0 : 1;
        const bActiveToday = isHabitActiveOnDate(b, todayStr) ? 0 : 1;
        if (aActiveToday !== bActiveToday) return aActiveToday - bActiveToday;

        const minsA = getHabitMinutes(a);
        const minsB = getHabitMinutes(b);
        if (minsA !== minsB) return minsA - minsB;

        return a.title.localeCompare(b.title);
      });
  }, [habits, space.id, todayStr]);

  const spaceTimeTasks = useMemo(
    () =>
      timeTasks
        .filter((tk) => tk.spaceId === space.id)
        .sort((a, b) => b.createdAt - a.createdAt),
    [timeTasks, space.id]
  );

  const spaceTaskIds = useMemo(
    () => new Set(spaceTimeTasks.map((tk) => tk.id)),
    [spaceTimeTasks]
  );

  const totalSpaceTrackedSeconds = useMemo(
    () =>
      timeLogs.reduce((acc, log) => {
        if (log.spaceId === space.id || (log.taskId && spaceTaskIds.has(log.taskId))) {
          return acc + log.durationSeconds;
        }
        return acc;
      }, 0),
    [timeLogs, spaceTaskIds, space.id]
  );

  const linkedTimeCount = spaceTimeTasks.length;

  const taskEntries = useMemo(
    () => linkedEntries.filter((entry) => entry.type === 'task'),
    [linkedEntries]
  );
  const eventEntries = useMemo(
    () => linkedEntries.filter((entry) => entry.type === 'event'),
    [linkedEntries]
  );
  const noteEntries = useMemo(
    () => linkedEntries.filter((entry) => entry.type === 'note'),
    [linkedEntries]
  );

  const displayedEntries = useMemo(() => {
    if (activeTab === 'task') return taskEntries;
    if (activeTab === 'event') return eventEntries;
    if (activeTab === 'note') return noteEntries;
    if (activeTab === 'all') return linkedEntries;
    return [];
  }, [activeTab, linkedEntries, taskEntries, eventEntries, noteEntries]);

  const totalLinkedCount = linkedEntries.length + linkedHabits.length + linkedTimeCount;
  const accent = space.color || DEFAULT_SPACE_COLOR;
  const iconColor = getSpaceContrastColor(accent);
  const SpaceIcon = getSpaceIconComponent(space.icon);

  const formatBucketLabel = (bucket: Habit['timeBucket']) => {
    if (bucket === 'morning') return t('habits.bucketMorning');
    if (bucket === 'midday') return t('habits.bucketMidday');
    if (bucket === 'evening') return t('habits.bucketEvening');
    return t('habits.bucketAnytime');
  };

  const handleToggleEntryStatus = (entry: BujoEntry) => {
    if (!onUpdateBujoEntries) return;
    const isCompleted = entry.status === 'completed';
    const nextStatus = isCompleted ? 'open' : 'completed';

    if (nextStatus === 'completed') {
      soundEngine.playGentleChime();
      triggerCelebration({
        particleCount: 30,
        spread: 50,
        origin: { y: 0.7 },
        colors: ['#7e57c2', '#03a9f4', '#4caf50', '#ffb74d'],
      });
    } else {
      soundEngine.playPop();
    }

    commitBujoEntries(
      bujoEntriesRef.current.map((item) =>
        item.id === entry.id
          ? {
              ...item,
              status: nextStatus,
              completedAt: nextStatus === 'completed' ? Date.now() : undefined,
            }
          : item
      )
    );
  };

  const handleUnlinkEntry = (entryId: string) => {
    if (!onUpdateBujoEntries) return;
    soundEngine.playPop();
    commitBujoEntries(
      bujoEntriesRef.current.map((item) =>
        item.id === entryId ? { ...item, linkedItemId: undefined } : item
      )
    );
  };

  const handleDeleteEntry = (entryId: string) => {
    if (!onUpdateBujoEntries) return;
    const latest = bujoEntriesRef.current;
    const index = latest.findIndex((item) => item.id === entryId);
    if (index === -1) return;
    const removed = latest[index];
    soundEngine.playPop();
    setConfirmDeleteEntryId(null);
    commitBujoEntries(latest.filter((item) => item.id !== entryId));
    showToast({
      message: t('journal.deletedToast', 'Entry deleted'),
      action: {
        label: t('common.undo', 'Undo'),
        onClick: () => {
          const current = bujoEntriesRef.current;
          if (current.some((item) => item.id === removed.id)) return;
          const next = [...current];
          next.splice(Math.min(index, next.length), 0, removed);
          commitBujoEntries(next);
        },
      },
    });
  };

  const handleToggleHabitToday = (habitId: string) => {
    if (!onUpdateHabits) return;
    const updated = habitsRef.current.map((h) => {
      if (h.id !== habitId) return h;
      const uniqueCompleted = Array.from(new Set(h.completedDates));
      const isCompletedToday = uniqueCompleted.includes(todayStr);
      const nextCompleted = isCompletedToday
        ? uniqueCompleted.filter((d) => d !== todayStr)
        : [...uniqueCompleted, todayStr];

      if (!isCompletedToday) {
        soundEngine.playGentleChime();
        triggerCelebration({
          particleCount: 30,
          spread: 50,
          origin: { y: 0.8 },
          colors: ['#7e57c2', '#9c27b0', '#ffb74d', '#4caf50'],
        });
      } else {
        soundEngine.playPop();
      }

      return {
        ...h,
        completedDates: nextCompleted,
        totalCompletions: isCompletedToday
          ? Math.max(0, h.totalCompletions - 1)
          : Math.max(nextCompleted.length, h.totalCompletions + 1),
      };
    });
    commitHabits(updated);
  };

  const handleUnlinkHabit = (habitId: string) => {
    if (!onUpdateHabits) return;
    soundEngine.playPop();
    commitHabits(
      habitsRef.current.map((h) => (h.id === habitId ? { ...h, linkedItemId: undefined } : h))
    );
  };

  const handleDeleteHabit = (habitId: string) => {
    if (!onUpdateHabits) return;
    const latest = habitsRef.current;
    const index = latest.findIndex((h) => h.id === habitId);
    if (index === -1) return;
    const removed = latest[index];
    soundEngine.playPop();
    setConfirmDeleteHabitId(null);
    commitHabits(latest.filter((h) => h.id !== habitId));
    showToast({
      message: t('habits.deletedToast', 'Habit removed'),
      action: {
        label: t('common.undo', 'Undo'),
        onClick: () => {
          const current = habitsRef.current;
          if (current.some((h) => h.id === removed.id)) return;
          const next = [...current];
          next.splice(Math.min(index, next.length), 0, removed);
          commitHabits(next);
        },
      },
    });
  };

  // Time Tracker Handlers inside SpaceDetailView
  const handleUnlinkTimeTask = (taskId: string) => {
    if (!onUpdateTimeTasks) return;
    soundEngine.playPop();
    commitTimeTasks(
      timeTasksRef.current.map((tk) => (tk.id === taskId ? { ...tk, spaceId: undefined } : tk))
    );
  };

  const handleDeleteTimeTask = (taskId: string) => {
    if (!onUpdateTimeTasks) return;
    const latest = timeTasksRef.current;
    const index = latest.findIndex((tk) => tk.id === taskId);
    if (index === -1) return;
    const removed = latest[index];
    soundEngine.playPop();
    setConfirmDeleteTimeTaskId(null);
    commitTimeTasks(latest.filter((tk) => tk.id !== taskId));
    showToast({
      message: t('tracker.taskDeletedToast', 'Task deleted'),
      action: {
        label: t('common.undo', 'Undo'),
        onClick: () => {
          const current = timeTasksRef.current;
          if (current.some((tk) => tk.id === removed.id)) return;
          const next = [...current];
          next.splice(Math.min(index, next.length), 0, removed);
          commitTimeTasks(next);
        },
      },
    });
  };

  const handleAddInlineTimeTask = () => {
    if (!onUpdateTimeTasks) return;
    const title = inlineTimeTaskInput.trim();
    if (!title) return;
    soundEngine.playGentleChime();
    const newTask: TimeTask = {
      id: `ttask-${Date.now()}`,
      spaceId: space.id,
      title,
      createdAt: Date.now(),
    };
    commitTimeTasks([...timeTasksRef.current, newTask]);
    setInlineTimeTaskInput('');
  };

  const handleOpenAddTimeModal = () => {
    soundEngine.playPop();
    setTimeModalMode('task');
    setNewTaskTitleInput('');
    setIsAddTimeModalOpen(true);
  };

  const handleCreateTimeTaskFromModal = (andStart: boolean) => {
    if (!onUpdateTimeTasks || !newTaskTitleInput.trim()) return;
    soundEngine.playGentleChime();
    const newTask: TimeTask = {
      id: `ttask-${Date.now()}`,
      spaceId: space.id,
      title: newTaskTitleInput.trim(),
      createdAt: Date.now(),
    };
    commitTimeTasks([...timeTasksRef.current, newTask]);
    setIsAddTimeModalOpen(false);
    setNewTaskTitleInput('');
    if (andStart && onStartTimeTracker) {
      onStartTimeTracker(space.id, newTask.id, true);
    }
  };

  const handleOpenEditTimeTask = (task: TimeTask) => {
    soundEngine.playPop();
    setEditTimeTaskStep(0);
    setEditingTimeTask(task);
    setEditTimeTaskTitle(task.title);
    setEditTimeTaskSpaceId(task.spaceId || '');
  };

  const handleSaveEditTimeTask = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editingTimeTask || !onUpdateTimeTasks || !editTimeTaskTitle.trim()) return;
    soundEngine.playGentleChime();
    commitTimeTasks(
      timeTasksRef.current.map((tk) =>
        tk.id === editingTimeTask.id
          ? {
              ...tk,
              title: editTimeTaskTitle.trim(),
              spaceId: editTimeTaskSpaceId || undefined,
            }
          : tk
      )
    );
    setEditingTimeTask(null);
  };

  const addChooserDialogRef = useDialog<HTMLDivElement>(isAddChooserOpen, () =>
    setIsAddChooserOpen(false)
  );
  const addTimeDialogRef = useDialog<HTMLDivElement>(
    Boolean(isAddTimeModalOpen && onUpdateTimeTasks),
    () => setIsAddTimeModalOpen(false)
  );
  const editTimeDialogRef = useDialog<HTMLFormElement>(
    Boolean(editingTimeTask && onUpdateTimeTasks),
    () => setEditingTimeTask(null)
  );

  // Listen for unified FAB click inside Space detail view
  useEffect(() => {
    const handleFabClick = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail?.target !== 'space-detail') return;
      const available = [
        onUpdateBujoEntries ? 'bujo' : null,
        onUpdateHabits ? 'habit' : null,
        onUpdateTimeTasks ? 'time' : null,
      ].filter(Boolean) as ('bujo' | 'habit' | 'time')[];
      if (available.length === 0) return;
      if (available.length === 1) {
        if (available[0] === 'bujo') setIsBujoChooserOpen(true);
        else if (available[0] === 'habit') setIsHabitChooserOpen(true);
        else handleOpenAddTimeModal();
        return;
      }
      setIsAddChooserOpen(true);
    };
    window.addEventListener('app:fab-clicked', handleFabClick);
    return () => window.removeEventListener('app:fab-clicked', handleFabClick);
  }, [onUpdateBujoEntries, onUpdateHabits, onUpdateTimeTasks]);

  // Hide unified FAB whenever any chooser or modal inside Space detail view is open
  const anySpaceModalOpen =
    isAddChooserOpen ||
    isBujoChooserOpen ||
    isVoiceBujoOpen ||
    isAddBujoOpen ||
    Boolean(editingEntry) ||
    isHabitChooserOpen ||
    isVoiceHabitOpen ||
    isAddHabitOpen ||
    Boolean(editingHabit) ||
    isAddTimeModalOpen ||
    Boolean(editingTimeTask);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('app:modal-state-change', { detail: { isOpen: anySpaceModalOpen } })
    );
    return () => {
      window.dispatchEvent(
        new CustomEvent('app:modal-state-change', { detail: { isOpen: false } })
      );
    };
  }, [anySpaceModalOpen]);

  const isBottomSheet =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    !window.matchMedia('(min-width: 640px)').matches;

  const journalCountText =
    linkedEntries.length === 1
      ? t('spaces.linkedJournalSingle', '1 journal entry')
      : t('spaces.linkedJournalPlural', '{count} journal entries').replace(
          '{count}',
          formatNum(linkedEntries.length)
        );

  const habitCountText =
    linkedHabits.length === 1
      ? t('spaces.linkedHabitSingle', '1 habit')
      : t('spaces.linkedHabitPlural', '{count} habits').replace(
          '{count}',
          formatNum(linkedHabits.length)
        );

  const timeCountText =
    linkedTimeCount === 1
      ? t('spaces.linkedTimeSingle', '1 tracker item')
      : t('spaces.linkedTimePlural', '{count} tracker items').replace(
          '{count}',
          formatNum(linkedTimeCount)
        );

  const showJournalSection = activeTab !== 'habits' && activeTab !== 'time' && displayedEntries.length > 0;
  const showHabitSection =
    (activeTab === 'all' || activeTab === 'habits') && linkedHabits.length > 0;
  const showTimeSection =
    (activeTab === 'all' || activeTab === 'time') &&
    (linkedTimeCount > 0 || totalSpaceTrackedSeconds > 0);

  const isCurrentViewEmpty =
    (totalLinkedCount === 0 && totalSpaceTrackedSeconds === 0) ||
    (!showJournalSection && !showHabitSection && !showTimeSection);

  const journalSectionTitle =
    activeTab === 'task'
      ? t('journal.filterTasks', 'Tasks')
      : activeTab === 'event'
      ? t('journal.filterEvents', 'Events')
      : activeTab === 'note'
      ? t('journal.filterNotes', 'Notes')
      : t('spaces.journalEntriesHeading', 'Journal Entries');

  return (
    <motion.div
      id="space-detail-view"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={FAST_FADE}
      className="w-full max-w-5xl mx-auto px-4 pb-24 space-y-5"
    >
      {/* Top Space Header Card */}
      <div className="bg-surface-raised dark:bg-surface p-4 sm:p-5 rounded-card border border-line dark:border-line shadow-xs space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <button
              id="btn-space-detail-back"
              type="button"
              onClick={() => {
                soundEngine.playPop();
                onBack();
              }}
              className="min-w-[44px] min-h-[44px] px-2.5 -ms-1.5 rounded-xl text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-muted dark:hover:bg-surface-muted transition-colors flex items-center justify-center gap-1.5 text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              aria-label={t('common.back', 'Back')}
            >
              <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
              <span className="hidden sm:inline whitespace-nowrap">
                {t('spaces.backToSpaces', 'Spaces')}
              </span>
            </button>

            <div
              className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 shadow-2xs"
              style={{ backgroundColor: accent, color: iconColor }}
              aria-hidden="true"
            >
              <SpaceIcon className="w-5 h-5" />
            </div>

            <div className="min-w-0 flex-1">
              <h1 className="font-display text-base sm:text-xl font-bold text-ink dark:text-ink truncate leading-tight">
                {space.title}
              </h1>
              <div className="flex items-center gap-2 text-xs text-ink-muted dark:text-ink-muted font-medium mt-0.5 tabular-nums flex-wrap">
                {totalLinkedCount === 0 && totalSpaceTrackedSeconds === 0 ? (
                  <span>{t('spaces.noLinkedJournal', 'No entries')}</span>
                ) : (
                  <>
                    {linkedEntries.length > 0 && <span>{journalCountText}</span>}
                    {linkedEntries.length > 0 && linkedHabits.length > 0 && (
                      <span aria-hidden="true">·</span>
                    )}
                    {linkedHabits.length > 0 && <span>{habitCountText}</span>}
                    {(linkedEntries.length > 0 || linkedHabits.length > 0) &&
                      (linkedTimeCount > 0 || totalSpaceTrackedSeconds > 0) && (
                        <span aria-hidden="true">·</span>
                      )}
                    {(linkedTimeCount > 0 || totalSpaceTrackedSeconds > 0) && (
                      <span>
                        {linkedTimeCount > 0 ? timeCountText : t('spaces.timeTrackerHeading', 'Time Tracker')}
                        {totalSpaceTrackedSeconds > 0
                          ? ` (${formatTrackedDuration(totalSpaceTrackedSeconds)})`
                          : ''}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onEditSpace(space)}
              aria-label={t('common.edit', 'Edit')}
              title={t('common.edit', 'Edit')}
              className="min-w-[44px] min-h-[44px] rounded-xl text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-muted dark:hover:bg-surface-muted flex items-center justify-center transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Pencil className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playPop();
                setConfirmDeleteSpace((prev) => !prev);
              }}
              aria-label={t('common.delete', 'Delete')}
              title={t('common.delete', 'Delete')}
              className="min-w-[44px] min-h-[44px] rounded-xl text-danger hover:bg-danger-soft flex items-center justify-center transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Inline Delete Confirmation */}
        <AnimatePresence>
          {confirmDeleteSpace && (
            <motion.div
              {...collapseProps()}
              className="overflow-hidden"
            >
              {totalLinkedCount > 0 ? (
                <div className="pt-3 border-t border-line dark:border-line space-y-2.5">
                  <p className="text-xs font-semibold text-danger">
                    {totalLinkedCount === 1
                      ? t(
                          'spaces.deleteConfirmWithLinksSingle',
                          'Delete "{title}"? It has 1 linked entry.'
                        ).replace('{title}', space.title)
                      : t(
                          'spaces.deleteConfirmWithLinksPlural',
                          'Delete "{title}"? It has {count} linked entries.'
                        )
                          .replace('{title}', space.title)
                          .replace('{count}', formatNum(totalLinkedCount))}
                  </p>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        setConfirmDeleteSpace(false);
                        onDeleteSpace(space.id, false);
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-muted dark:bg-surface-muted hover:bg-surface-hover dark:hover:bg-line border border-line dark:border-line-strong text-xs font-bold text-ink dark:text-ink transition-colors cursor-pointer"
                    >
                      {t('spaces.deleteSpaceOnly', 'Delete space only (keep entries)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        setConfirmDeleteSpace(false);
                        onDeleteSpace(space.id, true);
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#B3261E] hover:bg-[#9B1F18] text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                      {t('spaces.deleteSpaceAndEntries', 'Delete space & entries')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSpace(false)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-muted transition-colors cursor-pointer"
                    >
                      {t('common.cancel', 'Cancel')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="pt-3 border-t border-line dark:border-line flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-medium text-danger">
                    {t('spaces.deleteConfirm', 'Delete "{title}"?').replace('{title}', space.title)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSpace(false)}
                      className="min-h-[38px] px-3 py-1 rounded-xl bg-surface-muted dark:bg-surface-muted text-xs font-bold text-ink-muted dark:text-ink-muted cursor-pointer"
                    >
                      {t('common.cancel', 'Cancel')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        setConfirmDeleteSpace(false);
                        onDeleteSpace(space.id, false);
                      }}
                      className="min-h-[38px] px-3 py-1 rounded-xl bg-[#B3261E] text-white text-xs font-bold cursor-pointer"
                    >
                      {t('common.delete', 'Delete')}
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Filter Tabs */}
        <div className="pt-3 border-t border-line dark:border-line">
          {/* Segmented Filter Tabs */}
          <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-surface-muted dark:bg-canvas border border-line dark:border-line overflow-x-auto no-scrollbar max-w-full">
            {(
              [
                { id: 'all', label: t('spaces.tabAll', 'All'), count: totalLinkedCount },
                { id: 'task', label: t('journal.filterTasks', 'Tasks'), count: taskEntries.length },
                { id: 'event', label: t('journal.filterEvents', 'Events'), count: eventEntries.length },
                { id: 'note', label: t('journal.filterNotes', 'Notes'), count: noteEntries.length },
                { id: 'habits', label: t('spaces.tabHabits', 'Habits'), count: linkedHabits.length },
                { id: 'time', label: t('spaces.tabTime', 'Time Tracker'), count: linkedTimeCount },
              ] as const
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    setActiveTab(tab.id);
                  }}
                  aria-pressed={isActive}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors duration-150 ease-out cursor-pointer ${
                    isActive
                      ? 'bg-accent text-accent-fg shadow-2xs'
                      : 'text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="tabular-nums opacity-80">{formatNum(tab.count)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Empty State */}
      {isCurrentViewEmpty ? (
        <div className="text-center py-12 px-5 rounded-card bg-surface-raised/80 dark:bg-surface/60 border border-dashed border-line dark:border-line space-y-3">
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto shadow-2xs"
            style={{ backgroundColor: accent, color: iconColor }}
          >
            <SpaceIcon className="w-6 h-6" />
          </div>
          <h2 className="font-display text-base font-bold text-ink dark:text-ink">
            {totalLinkedCount === 0
              ? t('spaces.detailEmptyTitle', 'No entries')
              : t('spaces.detailTabEmpty', 'No matching entries here')}
          </h2>
          {totalLinkedCount === 0 && !hideExtraInfo && (
            <p className="text-xs text-ink-muted dark:text-ink-muted max-w-md mx-auto leading-relaxed">
              {t(
                'spaces.detailEmptySub',
                'Link Journal entries or Habits to this space, or create a new one here.'
              )}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Linked Journal Entries Section */}
          {showJournalSection && (
            <section className="space-y-2.5">
              <div className="flex items-center gap-2 px-1">
                <BookOpenText className="w-4 h-4 text-accent-text dark:text-accent" />
                <h2 className="font-display text-sm sm:text-base font-bold text-ink dark:text-ink">
                  {journalSectionTitle}
                </h2>
                <span className="text-xs font-semibold text-ink-muted dark:text-ink-muted tabular-nums">
                  {formatNum(displayedEntries.length)}
                </span>
              </div>

              <div className="space-y-2">
                {displayedEntries.map((entry) => {
                  const isCompleted = entry.status === 'completed';
                  const isMigrated = entry.status === 'migrated';
                  const now = new Date();
                  const nowMinutes = now.getHours() * 60 + now.getMinutes();
                  const isOverdue = isEntryOverdue(entry, nowMinutes);
                  const energyMeta =
                    ENERGY_LEVELS.find((l) => l.id === entry.energyCost) || ENERGY_LEVELS[0];
                  const isConfirmingDelete = confirmDeleteEntryId === entry.id;
                  const isExpanded = expandedEntryIds.has(entry.id);
                  const hasEntryActions = Boolean((onSendToFocusTimer && !isCompleted) || onUpdateBujoEntries);

                  return (
                    <div
                      key={entry.id}
                      onClick={() => {
                        if (hasEntryActions) toggleExpandEntry(entry.id);
                      }}
                      className={`p-3.5 sm:p-4 rounded-2xl border transition-colors duration-150 ease-out select-none ${
                        hasEntryActions ? 'cursor-pointer' : ''
                      } ${
                        isCompleted
                          ? 'bg-accent-card-done dark:bg-accent-card-done border-accent-border-soft dark:border-accent-border-soft'
                          : isMigrated
                          ? 'bg-warning-soft border-warning-border'
                          : 'bg-surface-raised dark:bg-surface border-line dark:border-line hover:border-accent/60 dark:hover:border-accent/40'
                      }`}
                    >
                      <div className="flex items-start sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleEntryStatus(entry);
                            }}
                            disabled={!onUpdateBujoEntries}
                            aria-label={
                              isCompleted
                                ? t('journal.clickToUncheck')
                                : isMigrated
                                ? t('journal.clickToReopen')
                                : t('journal.clickToComplete')
                            }
                            title={
                              isCompleted
                                ? t('journal.clickToUncheck')
                                : isMigrated
                                ? t('journal.clickToReopen')
                                : t('journal.clickToComplete')
                            }
                            className={`w-9 h-9 shrink-0 rounded-xl flex items-center justify-center font-mono font-bold text-sm transition-colors cursor-pointer ${
                              isCompleted
                                ? 'bg-accent text-accent-fg shadow-xs'
                                : isMigrated
                                ? 'bg-warning-soft text-warning'
                                : 'bg-surface-muted dark:bg-surface-muted text-accent-text dark:text-accent hover:bg-accent-tint-hover'
                            }`}
                          >
                            {isCompleted
                              ? '✓'
                              : isMigrated
                              ? '→'
                              : TYPE_SYMBOLS[entry.type] || '⬜'}
                          </button>

                          <div className="min-w-0 flex-1 text-start">
                            <p
                              className={`text-sm font-bold leading-snug break-words ${
                                isCompleted
                                  ? 'text-accent-text-strong dark:text-accent-tint-done-fg'
                                  : 'text-ink dark:text-ink'
                              }`}
                            >
                              {getLocalizedTaskTitle(entry.content, language)}
                            </p>

                            <div className="flex items-center gap-2 flex-wrap mt-1 text-xs text-ink-muted dark:text-ink-muted font-medium tabular-nums">
                              <span>{getRelativeDayLabel(entry.date, language)}</span>

                              {(entry.time || entry.durationMinutes) && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="w-3 h-3 opacity-80" />
                                    <span>
                                      {entry.time ? localizeDigits(entry.time) : ''}
                                      {entry.time && entry.durationMinutes ? ' • ' : ''}
                                      {entry.durationMinutes
                                        ? formatMinutes(entry.durationMinutes, language)
                                        : ''}
                                    </span>
                                  </span>
                                </>
                              )}

                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <span aria-hidden="true">{energyMeta.icon}</span>
                                <span>{getEnergyLabel(entry.energyCost, language)}</span>
                              </span>

                              {entry.isPriority && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1 font-bold text-danger">
                                    <Star className="w-3 h-3 fill-current" />
                                    <span>{t('journal.priority')}</span>
                                  </span>
                                </>
                              )}

                              {isOverdue && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-bold text-danger">
                                    {t('journal.overdue')}
                                  </span>
                                </>
                              )}

                              {isMigrated && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-bold text-warning">
                                    {t('journal.migrated')}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Expand / Collapse Chevron */}
                        {hasEntryActions && (
                          <div className="shrink-0 self-start sm:self-center mt-0.5 sm:mt-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleExpandEntry(entry.id);
                              }}
                              aria-expanded={isExpanded}
                              aria-label={isExpanded ? t('journal.hideButtons') : t('journal.showButtons')}
                              title={isExpanded ? t('journal.hideButtons') : t('journal.showButtons')}
                              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                                isExpanded
                                  ? 'bg-surface-muted dark:bg-surface-muted text-ink dark:text-ink'
                                  : 'text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-muted hover:text-ink dark:hover:text-ink'
                              }`}
                            >
                              <ChevronDown
                                className={`w-4 h-4 transition-transform duration-200 ${
                                  isExpanded ? 'rotate-180 text-accent-text dark:text-accent' : ''
                                }`}
                              />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Expandable Actions & Confirmation Area */}
                      <AnimatePresence>
                        {isExpanded && hasEntryActions && (
                          <motion.div
                            {...collapseProps()}
                            onClick={(e) => e.stopPropagation()}
                            className="overflow-hidden cursor-default"
                          >
                            <div className="mt-3 pt-3 border-t border-line dark:border-line space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                {/* Left: Quick Focus Action */}
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {onSendToFocusTimer && !isCompleted && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        soundEngine.playPop();
                                        onSendToFocusTimer(
                                          entry.content,
                                          entry.durationMinutes || 15
                                        );
                                      }}
                                      aria-label={t('spaces.startFocus', 'Start Focus Timer')}
                                      title={t('spaces.startFocus', 'Start Focus Timer')}
                                      className="px-3 py-1.5 rounded-full bg-surface-muted dark:bg-surface-muted hover:bg-accent-tint-hover text-accent-text-strong dark:text-accent-soft-bright text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
                                    >
                                      <Play className="w-3.5 h-3.5 fill-current" />
                                      <span>
                                        {t('journal.focus', 'Focus')}{' '}
                                        {entry.durationMinutes
                                          ? `(${formatMinutes(entry.durationMinutes, language)})`
                                          : ''}
                                      </span>
                                    </button>
                                  )}
                                </div>

                                {/* Right: Entry Management Actions */}
                                {onUpdateBujoEntries && (
                                  <div className="flex items-center gap-1 ms-auto">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        soundEngine.playPop();
                                        setEditingEntry(entry);
                                      }}
                                      aria-label={t('common.edit', 'Edit')}
                                      title={t('common.edit', 'Edit')}
                                      className="min-w-[36px] min-h-[36px] p-1.5 rounded-full text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-muted dark:hover:bg-surface-muted flex items-center justify-center transition-colors cursor-pointer"
                                    >
                                      <Pencil className="w-4 h-4" />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleUnlinkEntry(entry.id)}
                                      aria-label={t('spaces.unlinkEntry', 'Remove from space')}
                                      title={t('spaces.unlinkEntry', 'Remove from space')}
                                      className="min-w-[36px] min-h-[36px] p-1.5 rounded-full text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-muted dark:hover:bg-surface-muted flex items-center justify-center transition-colors cursor-pointer"
                                    >
                                      <Unlink className="w-4 h-4" />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        soundEngine.playPop();
                                        setConfirmDeleteEntryId(isConfirmingDelete ? null : entry.id);
                                      }}
                                      aria-label={t('common.delete', 'Delete')}
                                      title={t('common.delete', 'Delete')}
                                      className={`min-w-[36px] min-h-[36px] p-1.5 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                                        isConfirmingDelete
                                          ? 'bg-danger-soft text-danger'
                                          : 'text-danger hover:bg-danger-soft'
                                      }`}
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                )}
                              </div>

                              {isConfirmingDelete && (
                                <div className="pt-2.5 border-t border-dashed border-line dark:border-line flex items-center justify-between gap-2 flex-wrap">
                                  <span className="text-xs font-medium text-danger">
                                    {t('journal.deleteConfirm', 'Delete this entry?')}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteEntryId(null)}
                                      className="min-h-[34px] px-3 py-1 rounded-xl bg-surface-muted dark:bg-surface-muted text-xs font-bold text-ink-muted dark:text-ink-muted cursor-pointer"
                                    >
                                      {t('common.cancel', 'Cancel')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteEntry(entry.id)}
                                      className="min-h-[34px] px-3 py-1 rounded-xl bg-[#B3261E] text-white text-xs font-bold cursor-pointer"
                                    >
                                      {t('common.delete', 'Delete')}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Linked Habits Section */}
          {showHabitSection && (
            <section className="space-y-2.5">
              <div className="flex items-center gap-2 px-1">
                <Sprout className="w-4 h-4 text-accent-text dark:text-accent" />
                <h2 className="font-display text-sm sm:text-base font-bold text-ink dark:text-ink">
                  {t('spaces.habitsHeading', 'Habits')}
                </h2>
                <span className="text-xs font-semibold text-ink-muted dark:text-ink-muted tabular-nums">
                  {formatNum(linkedHabits.length)}
                </span>
              </div>

              <div className="space-y-2">
                {linkedHabits.map((habit) => {
                  const isCompletedToday = habit.completedDates.includes(todayStr);
                  const energyMeta =
                    ENERGY_LEVELS.find((l) => l.id === habit.energyCost) || ENERGY_LEVELS[0];
                  const repeatDays = formatHabitDaysLabel(habit.activeDays, language);
                  const isConfirmingDelete = confirmDeleteHabitId === habit.id;
                  const isExpanded = expandedHabitIds.has(habit.id);
                  const hasHabitActions = Boolean(onSendToFocusTimer || onUpdateHabits);

                  return (
                    <div
                      key={habit.id}
                      onClick={() => {
                        if (hasHabitActions) toggleExpandHabit(habit.id);
                      }}
                      className={`p-3.5 sm:p-4 rounded-2xl border transition-colors duration-150 ease-out select-none ${
                        hasHabitActions ? 'cursor-pointer' : ''
                      } ${
                        isCompletedToday
                          ? 'bg-accent-card-done dark:bg-accent-card-done border-accent-border-soft dark:border-accent-border-soft'
                          : 'bg-surface-raised dark:bg-surface border-line dark:border-line hover:border-accent/60 dark:hover:border-accent/40'
                      }`}
                    >
                      <div className="flex items-start sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleHabitToday(habit.id);
                            }}
                            disabled={!onUpdateHabits}
                            aria-label={
                              isCompletedToday
                                ? t('habits.markNotCompleted')
                                : t('habits.markCompleted')
                            }
                            title={
                              isCompletedToday
                                ? t('habits.markNotCompleted')
                                : t('habits.markCompleted')
                            }
                            className={`w-9 h-9 shrink-0 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                              isCompletedToday
                                ? 'bg-accent text-accent-fg shadow-xs'
                                : 'bg-surface-muted dark:bg-surface-muted text-accent-text dark:text-accent-soft-bright hover:bg-accent-tint-hover border border-line dark:border-line'
                            }`}
                          >
                            <Check
                              className={`w-5 h-5 stroke-[2.5] ${
                                isCompletedToday ? 'opacity-100' : 'opacity-30'
                              }`}
                            />
                          </button>

                          <div className="min-w-0 flex-1 text-start">
                            <p
                              className={`text-sm font-bold leading-snug break-words ${
                                isCompletedToday
                                  ? 'text-accent-text-strong dark:text-accent-tint-done-fg'
                                  : 'text-ink dark:text-ink'
                              }`}
                            >
                              {habit.title}
                            </p>

                            <div className="flex items-center gap-2 flex-wrap mt-1 text-xs text-ink-muted dark:text-ink-muted font-medium tabular-nums">
                              <span>{formatBucketLabel(habit.timeBucket)}</span>

                              {(habit.time || habit.durationMinutes) && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="w-3 h-3 opacity-80" />
                                    <span>
                                      {habit.time ? localizeDigits(habit.time) : ''}
                                      {habit.time && habit.durationMinutes ? ' • ' : ''}
                                      {habit.durationMinutes
                                        ? `${formatNum(habit.durationMinutes)} ${t('habits.mins', 'min')}`
                                        : ''}
                                    </span>
                                  </span>
                                </>
                              )}

                              {repeatDays && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1">
                                    <CalendarDays className="w-3 h-3 opacity-80" />
                                    <span>{repeatDays}</span>
                                  </span>
                                </>
                              )}

                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <span aria-hidden="true">{energyMeta.icon}</span>
                                <span>{getEnergyLabel(habit.energyCost, language)}</span>
                              </span>

                              {isCompletedToday && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-semibold text-accent-ink-badge dark:text-accent-soft-bright">
                                    {t('spaces.completedToday', 'Done today')}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Expand / Collapse Chevron */}
                        {hasHabitActions && (
                          <div className="shrink-0 self-start sm:self-center mt-0.5 sm:mt-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleExpandHabit(habit.id);
                              }}
                              aria-expanded={isExpanded}
                              aria-label={isExpanded ? t('journal.hideButtons') : t('journal.showButtons')}
                              title={isExpanded ? t('journal.hideButtons') : t('journal.showButtons')}
                              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                                isExpanded
                                  ? 'bg-surface-muted dark:bg-surface-muted text-ink dark:text-ink'
                                  : 'text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-muted hover:text-ink dark:hover:text-ink'
                              }`}
                            >
                              <ChevronDown
                                className={`w-4 h-4 transition-transform duration-200 ${
                                  isExpanded ? 'rotate-180 text-accent-text dark:text-accent' : ''
                                }`}
                              />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Expandable Actions & Confirmation Area */}
                      <AnimatePresence>
                        {isExpanded && hasHabitActions && (
                          <motion.div
                            {...collapseProps()}
                            onClick={(e) => e.stopPropagation()}
                            className="overflow-hidden cursor-default"
                          >
                            <div className="mt-3 pt-3 border-t border-line dark:border-line space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                {/* Left: Quick Focus Action */}
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {onSendToFocusTimer && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        soundEngine.playPop();
                                        onSendToFocusTimer(
                                          habit.title,
                                          habit.durationMinutes || 10
                                        );
                                      }}
                                      aria-label={t('spaces.startFocus', 'Start Focus Timer')}
                                      title={t('spaces.startFocus', 'Start Focus Timer')}
                                      className="px-3 py-1.5 rounded-full bg-surface-muted dark:bg-surface-muted hover:bg-accent-tint-hover text-accent-text-strong dark:text-accent-soft-bright text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
                                    >
                                      <Play className="w-3.5 h-3.5 fill-current" />
                                      <span>
                                        {t('journal.focus', 'Focus')}{' '}
                                        {habit.durationMinutes
                                          ? `(${formatNum(habit.durationMinutes)} ${t('habits.mins', 'min')})`
                                          : ''}
                                      </span>
                                    </button>
                                  )}
                                </div>

                                {/* Right: Habit Management Actions */}
                                {onUpdateHabits && (
                                  <div className="flex items-center gap-1 ms-auto">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        soundEngine.playPop();
                                        setEditingHabit(habit);
                                      }}
                                      aria-label={t('common.edit', 'Edit')}
                                      title={t('common.edit', 'Edit')}
                                      className="min-w-[36px] min-h-[36px] p-1.5 rounded-full text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-muted dark:hover:bg-surface-muted flex items-center justify-center transition-colors cursor-pointer"
                                    >
                                      <Pencil className="w-4 h-4" />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleUnlinkHabit(habit.id)}
                                      aria-label={t('spaces.unlinkEntry', 'Remove from space')}
                                      title={t('spaces.unlinkEntry', 'Remove from space')}
                                      className="min-w-[36px] min-h-[36px] p-1.5 rounded-full text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-muted dark:hover:bg-surface-muted flex items-center justify-center transition-colors cursor-pointer"
                                    >
                                      <Unlink className="w-4 h-4" />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        soundEngine.playPop();
                                        setConfirmDeleteHabitId(isConfirmingDelete ? null : habit.id);
                                      }}
                                      aria-label={t('common.delete', 'Delete')}
                                      title={t('common.delete', 'Delete')}
                                      className={`min-w-[36px] min-h-[36px] p-1.5 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                                        isConfirmingDelete
                                          ? 'bg-danger-soft text-danger'
                                          : 'text-danger hover:bg-danger-soft'
                                      }`}
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                )}
                              </div>

                              {isConfirmingDelete && (
                                <div className="pt-2.5 border-t border-dashed border-line dark:border-line flex items-center justify-between gap-2 flex-wrap">
                                  <span className="text-xs font-medium text-danger">
                                    {t('habits.deleteConfirm')}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteHabitId(null)}
                                      className="min-h-[34px] px-3 py-1 rounded-xl bg-surface-muted dark:bg-surface-muted text-xs font-bold text-ink-muted dark:text-ink-muted cursor-pointer"
                                    >
                                      {t('common.cancel', 'Cancel')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteHabit(habit.id)}
                                      className="min-h-[34px] px-3 py-1 rounded-xl bg-[#B3261E] text-white text-xs font-bold cursor-pointer"
                                    >
                                      {t('common.delete', 'Delete')}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Linked Time Tracker Section */}
          {showTimeSection && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap px-1">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-accent-text dark:text-accent" />
                  <h2 className="font-display text-sm sm:text-base font-bold text-ink dark:text-ink">
                    {t('spaces.timeTrackerHeading', 'Time Tracker')}
                  </h2>
                  <span className="text-xs font-semibold text-ink-muted dark:text-ink-muted tabular-nums">
                    {formatNum(linkedTimeCount)}
                  </span>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                  {totalSpaceTrackedSeconds > 0 && (
                    <span className="text-xs font-bold text-ink-muted dark:text-ink-muted tabular-nums">
                      {t('tracker.totalTracked')}:{' '}
                      <span className="text-ink dark:text-ink">
                        {formatTrackedDuration(totalSpaceTrackedSeconds)}
                      </span>
                    </span>
                  )}

                  {onStartTimeTracker && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        onStartTimeTracker(space.id, undefined, true);
                      }}
                      className="px-3 py-1.5 rounded-full bg-accent-tint hover:bg-accent text-accent-text-strong dark:text-accent-soft-bright hover:text-accent-fg border border-accent-border-soft text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>{t('tracker.startTracking')}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                {spaceTimeTasks.map((task) => {
                  const taskSecs = timeLogs
                    .filter((l) => l.taskId === task.id)
                    .reduce((acc, l) => acc + l.durationSeconds, 0);
                  const isExpanded = expandedTimeTaskIds.has(task.id);
                  const isConfirmingDelete = confirmDeleteTimeTaskId === task.id;
                  const hasActions = Boolean(onStartTimeTracker || onUpdateTimeTasks);

                  return (
                    <div
                      key={task.id}
                      onClick={() => {
                        if (hasActions) toggleExpandTimeTask(task.id);
                      }}
                      className={`p-3.5 sm:p-4 rounded-2xl border bg-surface-raised dark:bg-surface border-line dark:border-line hover:border-accent/60 dark:hover:border-accent/40 transition-colors duration-150 ease-out select-none ${
                        hasActions ? 'cursor-pointer' : ''
                      }`}
                    >
                      <div className="flex items-start sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div
                            className="w-9 h-9 shrink-0 rounded-xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line flex items-center justify-center"
                            aria-hidden="true"
                          >
                            <Clock
                              className="w-4 h-4"
                              style={{ color: accent }}
                            />
                          </div>

                          <div className="min-w-0 flex-1 text-start">
                            <p className="text-sm font-bold text-ink dark:text-ink leading-snug break-words">
                              {task.title}
                            </p>

                            {taskSecs > 0 && (
                              <div className="flex items-center gap-2 flex-wrap mt-1 text-xs text-ink-muted dark:text-ink-muted font-medium tabular-nums">
                                <span>{formatTrackedDuration(taskSecs)}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        {hasActions && (
                          <div className="shrink-0 self-start sm:self-center mt-0.5 sm:mt-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleExpandTimeTask(task.id);
                              }}
                              aria-expanded={isExpanded}
                              aria-label={isExpanded ? t('journal.hideButtons') : t('journal.showButtons')}
                              title={isExpanded ? t('journal.hideButtons') : t('journal.showButtons')}
                              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                                isExpanded
                                  ? 'bg-surface-muted dark:bg-surface-muted text-ink dark:text-ink'
                                  : 'text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-muted hover:text-ink dark:hover:text-ink'
                              }`}
                            >
                              <ChevronDown
                                className={`w-4 h-4 transition-transform duration-200 ${
                                  isExpanded ? 'rotate-180 text-accent-text dark:text-accent' : ''
                                }`}
                              />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Expandable Task Actions */}
                      <AnimatePresence>
                        {isExpanded && hasActions && (
                          <motion.div
                            {...collapseProps()}
                            onClick={(e) => e.stopPropagation()}
                            className="overflow-hidden cursor-default"
                          >
                            <div className="mt-3 pt-3 border-t border-line dark:border-line space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {onStartTimeTracker && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        soundEngine.playPop();
                                        onStartTimeTracker(space.id, task.id, true);
                                      }}
                                      className="px-3 py-1.5 rounded-full bg-surface-muted dark:bg-surface-muted hover:bg-accent-tint-hover text-accent-text-strong dark:text-accent-soft-bright text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
                                    >
                                      <Play className="w-3.5 h-3.5 fill-current" />
                                      <span>{t('tracker.startTracking')}</span>
                                    </button>
                                  )}
                                </div>

                                {onUpdateTimeTasks && (
                                  <div className="flex items-center gap-1 ms-auto">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditTimeTask(task)}
                                      aria-label={t('common.edit', 'Edit')}
                                      title={t('common.edit', 'Edit')}
                                      className="min-w-[36px] min-h-[36px] p-1.5 rounded-full text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-muted dark:hover:bg-surface-muted flex items-center justify-center transition-colors cursor-pointer"
                                    >
                                      <Pencil className="w-4 h-4" />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleUnlinkTimeTask(task.id)}
                                      aria-label={t('spaces.unlinkEntry', 'Remove from space')}
                                      title={t('spaces.unlinkEntry', 'Remove from space')}
                                      className="min-w-[36px] min-h-[36px] p-1.5 rounded-full text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-muted dark:hover:bg-surface-muted flex items-center justify-center transition-colors cursor-pointer"
                                    >
                                      <Unlink className="w-4 h-4" />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        soundEngine.playPop();
                                        setConfirmDeleteTimeTaskId(isConfirmingDelete ? null : task.id);
                                      }}
                                      aria-label={t('common.delete', 'Delete')}
                                      title={t('common.delete', 'Delete')}
                                      className={`min-w-[36px] min-h-[36px] p-1.5 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                                        isConfirmingDelete
                                          ? 'bg-danger-soft text-danger'
                                          : 'text-danger hover:bg-danger-soft'
                                      }`}
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                )}
                              </div>

                              {isConfirmingDelete && (
                                <div className="pt-2.5 border-t border-dashed border-line dark:border-line flex items-center justify-between gap-2 flex-wrap">
                                  <span className="text-xs font-medium text-danger">
                                    {t('spaces.deleteTimeTaskConfirm', 'Delete this time tracker task?')}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteTimeTaskId(null)}
                                      className="min-h-[34px] px-3 py-1 rounded-xl bg-surface-muted dark:bg-surface-muted border border-line dark:border-line-strong text-xs font-bold text-ink dark:text-ink cursor-pointer"
                                    >
                                      {t('common.cancel', 'Cancel')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteTimeTask(task.id)}
                                      className="min-h-[34px] px-3 py-1 rounded-xl bg-[#B3261E] text-white text-xs font-bold cursor-pointer"
                                    >
                                      {t('common.delete', 'Delete')}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}

                {/* Quick inline Add Task inside this Space */}
                {onUpdateTimeTasks && (
                  <div className="flex items-center gap-2 pt-1">
                    <FloatingInput
                      type="text"
                      label={t('tracker.taskTitleLabel', 'Task Title')}
                      labelBgClassName="bg-canvas-soft dark:bg-canvas"
                      value={inlineTimeTaskInput}
                      onChange={(e) => setInlineTimeTaskInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddInlineTimeTask();
                        }
                      }}
                      placeholder={t(
                        'tracker.taskTitlePlaceholder',
                        'e.g., Draft quarterly report, Deep study session...'
                      )}
                      roundedClassName="rounded-xl"
                      containerClassName="flex-1 min-w-0"
                      inputClassName="py-2.5 min-h-[42px] text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddInlineTimeTask}
                      disabled={!inlineTimeTaskInput.trim()}
                      className="min-h-[42px] px-3.5 py-2.5 rounded-xl press bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t('tracker.addTask')}</span>
                    </button>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Space Entry Type Chooser Sheet (opened by unified FAB) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isAddChooserOpen && (
              <div
                ref={addChooserDialogRef}
                dir={isRtl ? 'rtl' : 'ltr'}
                className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 text-start"
                role="dialog"
                aria-modal="true"
                aria-label={t('fab.addSpaceEntry', 'Add Entry')}
              >
                <motion.div
                  {...presetProps('backdrop')}
                  onClick={() => {
                    soundEngine.playPop();
                    setIsAddChooserOpen(false);
                  }}
                  className="fixed inset-0 bg-black/45 backdrop-blur-xs"
                />

                <motion.div
                  id="space-entry-type-chooser"
                  {...presetProps(isBottomSheet ? 'sheet' : 'dialog')}
                  className="relative z-10 w-full sm:max-w-md rounded-t-card sm:rounded-card bg-canvas-soft dark:bg-canvas border border-line dark:border-line shadow-2xl p-4 sm:p-5 pb-[max(env(safe-area-inset-bottom),1rem)] sm:pb-5"
                >
                  <div className="space-y-2.5">
                    {onUpdateBujoEntries && (
                      <button
                        id="space-chooser-journal"
                        type="button"
                        onClick={() => {
                          soundEngine.playPop();
                          setIsAddChooserOpen(false);
                          setIsBujoChooserOpen(true);
                        }}
                        className="press w-full min-h-[76px] p-4 rounded-2xl bg-surface-raised dark:bg-surface border border-line dark:border-line hover:border-accent dark:hover:border-accent/70 text-start flex items-center gap-3.5 transition-colors duration-150 ease-out cursor-pointer"
                      >
                        <div className="w-12 h-12 rounded-2xl bg-surface-muted dark:bg-surface-muted text-accent-text dark:text-accent flex items-center justify-center shrink-0">
                          <BookOpenText className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0 font-display text-base font-bold text-ink dark:text-ink">
                          {t('spaces.addJournalEntry', 'Journal entry')}
                        </div>
                        <ChevronRight className="w-5 h-5 text-ink-muted dark:text-ink-muted shrink-0 rtl:rotate-180" />
                      </button>
                    )}

                    {onUpdateHabits && (
                      <button
                        id="space-chooser-habit"
                        type="button"
                        onClick={() => {
                          soundEngine.playPop();
                          setIsAddChooserOpen(false);
                          setIsHabitChooserOpen(true);
                        }}
                        className="press w-full min-h-[76px] p-4 rounded-2xl bg-surface-raised dark:bg-surface border border-line dark:border-line hover:border-accent dark:hover:border-accent/70 text-start flex items-center gap-3.5 transition-colors duration-150 ease-out cursor-pointer"
                      >
                        <div className="w-12 h-12 rounded-2xl bg-surface-muted dark:bg-surface-muted text-accent-text dark:text-accent flex items-center justify-center shrink-0">
                          <Sprout className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0 font-display text-base font-bold text-ink dark:text-ink">
                          {t('spaces.addHabit', 'Habit')}
                        </div>
                        <ChevronRight className="w-5 h-5 text-ink-muted dark:text-ink-muted shrink-0 rtl:rotate-180" />
                      </button>
                    )}

                    {onUpdateTimeTasks && (
                      <button
                        id="space-chooser-time"
                        type="button"
                        onClick={() => {
                          setIsAddChooserOpen(false);
                          handleOpenAddTimeModal();
                        }}
                        className="press w-full min-h-[76px] p-4 rounded-2xl bg-surface-raised dark:bg-surface border border-line dark:border-line hover:border-accent dark:hover:border-accent/70 text-start flex items-center gap-3.5 transition-colors duration-150 ease-out cursor-pointer"
                      >
                        <div className="w-12 h-12 rounded-2xl bg-surface-muted dark:bg-surface-muted text-accent-text dark:text-accent flex items-center justify-center shrink-0">
                          <Clock className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0 font-display text-base font-bold text-ink dark:text-ink">
                          {t('spaces.addTimeTracker', 'Time tracker')}
                        </div>
                        <ChevronRight className="w-5 h-5 text-ink-muted dark:text-ink-muted shrink-0 rtl:rotate-180" />
                      </button>
                    )}
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Modals for Adding / Editing Linked Journal Entries & Habits */}
      {onUpdateBujoEntries && (
        <>
          <AddEntryModeChooser
            isOpen={isBujoChooserOpen}
            mode="journal"
            onClose={() => setIsBujoChooserOpen(false)}
            onSelectManual={() => {
              setIsBujoChooserOpen(false);
              setManualBujoDraft({
                linkedItemId: space.id,
                ...(activeTab === 'task' || activeTab === 'event' || activeTab === 'note'
                  ? { type: activeTab }
                  : {}),
              });
              setIsAddBujoOpen(true);
            }}
            onSelectVoice={() => {
              setIsBujoChooserOpen(false);
              setIsVoiceBujoOpen(true);
            }}
          />

          <VoiceEntryModal
            isOpen={isVoiceBujoOpen}
            mode="journal"
            onClose={() => setIsVoiceBujoOpen(false)}
            prefs={effectivePrefs}
            defaultDate={todayStr}
            defaultLinkedItemId={space.id}
            spaceItems={allSpaces}
            onSaveJournalEntry={(newEntry) => {
              commitBujoEntries([newEntry, ...bujoEntriesRef.current]);
            }}
            onOpenManualJournal={(draft) => {
              setIsVoiceBujoOpen(false);
              setManualBujoDraft({
                ...draft,
                linkedItemId: draft.linkedItemId ?? space.id,
              });
              setIsAddBujoOpen(true);
            }}
            onOpenSettings={onOpenSettings}
          />

          <AddBujoModal
            isOpen={isAddBujoOpen}
            onClose={() => {
              setIsAddBujoOpen(false);
              setManualBujoDraft(null);
            }}
            onAddEntry={(newEntry) => {
              commitBujoEntries([newEntry, ...bujoEntriesRef.current]);
            }}
            defaultDate={todayStr}
            currentEnergy={currentEnergy}
            spaceItems={allSpaces}
            initialDraft={
              manualBujoDraft || {
                linkedItemId: space.id,
                ...(activeTab === 'task' || activeTab === 'event' || activeTab === 'note'
                  ? { type: activeTab }
                  : {}),
              }
            }
          />

          <EditBujoModal
            entry={editingEntry}
            isOpen={Boolean(editingEntry)}
            onClose={() => setEditingEntry(null)}
            onSave={(updatedEntry) => {
              commitBujoEntries(
                bujoEntriesRef.current.map((e) => (e.id === updatedEntry.id ? updatedEntry : e))
              );
            }}
            spaceItems={allSpaces}
          />
        </>
      )}

      {onUpdateHabits && (
        <>
          <AddEntryModeChooser
            isOpen={isHabitChooserOpen}
            mode="habit"
            onClose={() => setIsHabitChooserOpen(false)}
            onSelectManual={() => {
              setIsHabitChooserOpen(false);
              setManualHabitDraft({ linkedItemId: space.id });
              setIsAddHabitOpen(true);
            }}
            onSelectVoice={() => {
              setIsHabitChooserOpen(false);
              setIsVoiceHabitOpen(true);
            }}
          />

          <VoiceEntryModal
            isOpen={isVoiceHabitOpen}
            mode="habit"
            onClose={() => setIsVoiceHabitOpen(false)}
            prefs={effectivePrefs}
            defaultLinkedItemId={space.id}
            spaceItems={allSpaces}
            onSaveHabit={(newHabit) => {
              commitHabits([...habitsRef.current, newHabit]);
            }}
            onOpenManualHabit={(draft) => {
              setIsVoiceHabitOpen(false);
              setManualHabitDraft({
                ...draft,
                linkedItemId: draft.linkedItemId ?? space.id,
              });
              setIsAddHabitOpen(true);
            }}
            onOpenSettings={onOpenSettings}
          />

          <AddHabitModal
            isOpen={isAddHabitOpen}
            onClose={() => {
              setIsAddHabitOpen(false);
              setManualHabitDraft(null);
            }}
            onAddHabit={(newHabit) => {
              commitHabits([...habitsRef.current, newHabit]);
            }}
            initialDraft={manualHabitDraft || { linkedItemId: space.id }}
            spaceItems={allSpaces}
          />

          <EditHabitModal
            habit={editingHabit}
            isOpen={Boolean(editingHabit)}
            onClose={() => setEditingHabit(null)}
            onSave={(updatedHabit) => {
              commitHabits(
                habitsRef.current.map((h) => (h.id === updatedHabit.id ? updatedHabit : h))
              );
            }}
            spaceItems={allSpaces}
          />
        </>
      )}

      {/* Modal: Quick Add / Link Time Tracker Task inside Space */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isAddTimeModalOpen && onUpdateTimeTasks && (
              <div
                dir={isRtl ? 'rtl' : 'ltr'}
                className="fixed inset-0 z-50 flex items-center justify-center p-4 text-start"
              >
                <motion.div aria-hidden="true" {...presetProps('backdrop')} className="absolute inset-0 -z-10 bg-black/45 backdrop-blur-xs" />
                <motion.div
                  ref={addTimeDialogRef}
                  {...presetProps('dialog')}
                  className="w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 sm:p-6 rounded-card bg-surface-raised dark:bg-surface border border-line dark:border-line shadow-2xl space-y-5"
                  role="dialog"
                  aria-modal="true"
                  aria-label={t('spaces.addTimeTrackerTitle', 'Time Tracker')}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-2xs"
                        style={{ backgroundColor: accent, color: iconColor }}
                      >
                        <Clock className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-display text-base sm:text-lg font-bold text-ink dark:text-ink truncate">
                          {t('spaces.addTimeTrackerTitle', 'Time Tracker')}
                        </h3>
                        <p className="text-xs text-ink-muted dark:text-ink-muted truncate">
                          {space.title}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsAddTimeModalOpen(false)}
                      aria-label={t('common.close', 'Close')}
                      className="w-8 h-8 rounded-full bg-surface-muted dark:bg-surface-sunk hover:bg-line dark:hover:bg-line text-ink-muted dark:text-ink-muted flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Mode Switcher */}
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-surface-muted dark:bg-canvas border border-line dark:border-line">
                    {(
                      [
                        { id: 'task', label: t('spaces.newTimeTaskTab', 'New Task') },
                        { id: 'link', label: t('spaces.linkExistingTab', 'Link Existing') },
                      ] as const
                    ).map((modeTab) => {
                      const isActive = timeModalMode === modeTab.id;
                      return (
                        <button
                          key={modeTab.id}
                          type="button"
                          onClick={() => {
                            soundEngine.playPop();
                            setTimeModalMode(modeTab.id);
                          }}
                          className={`py-2 px-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-accent text-accent-fg shadow-2xs'
                              : 'text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink'
                          }`}
                        >
                          {modeTab.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Mode 1: New Task inside this Space */}
                  {timeModalMode === 'task' && (
                    <div className="space-y-4 pt-1">
                      <FloatingInput
                        id="space-new-time-task-title"
                        type="text"
                        autoFocus
                        label={`${t('tracker.taskTitleLabel', 'Task Title')} *`}
                        value={newTaskTitleInput}
                        onChange={(e) => setNewTaskTitleInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && newTaskTitleInput.trim()) {
                            e.preventDefault();
                            handleCreateTimeTaskFromModal(false);
                          }
                        }}
                        placeholder={t(
                          'tracker.taskTitlePlaceholder',
                          'e.g., Draft quarterly report, Deep study session...'
                        )}
                      />

                      <div className="flex items-center justify-end gap-2 flex-wrap pt-2">
                        <button
                          type="button"
                          onClick={() => handleCreateTimeTaskFromModal(false)}
                          disabled={!newTaskTitleInput.trim()}
                          className="px-4 py-2.5 rounded-full bg-surface-muted dark:bg-surface-sunk border border-line-strong dark:border-line-strong text-xs font-bold text-ink dark:text-ink hover:bg-surface-hover dark:hover:bg-surface-hover disabled:opacity-40 transition-colors cursor-pointer"
                        >
                          {t('tracker.addTask')}
                        </button>
                        {onStartTimeTracker && (
                          <button
                            type="button"
                            onClick={() => handleCreateTimeTaskFromModal(true)}
                            disabled={!newTaskTitleInput.trim()}
                            className="px-5 py-2.5 rounded-full press bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-xs font-bold shadow-sm inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>{t('spaces.createAndStartTimer', 'Add & Start Timer')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Mode 2: Link Existing Time Tracker Tasks to this Space */}
                  {timeModalMode === 'link' && (
                    <div className="space-y-3 max-h-[55vh] overflow-y-auto pe-1">
                      {timeTasks.length === 0 ? (
                        <p className="text-xs text-ink-muted dark:text-ink-muted py-4 text-center">
                          {t('tracker.noTasks')}
                        </p>
                      ) : (
                        timeTasks.map((tk) => {
                          const isLinkedHere = tk.spaceId === space.id;
                          const currentOwnerSpace =
                            tk.spaceId && tk.spaceId !== space.id
                              ? allSpaces.find((sp) => sp.id === tk.spaceId)
                              : undefined;
                          return (
                            <button
                              key={tk.id}
                              type="button"
                              onClick={() => {
                                soundEngine.playPop();
                                commitTimeTasks(
                                  timeTasksRef.current.map((item) =>
                                    item.id === tk.id
                                      ? { ...item, spaceId: isLinkedHere ? undefined : space.id }
                                      : item
                                  )
                                );
                              }}
                              className={`w-full p-2.5 rounded-xl border flex items-center justify-between gap-2.5 text-start cursor-pointer transition-colors ${
                                isLinkedHere
                                  ? 'bg-accent-tint dark:bg-accent-tint border-accent'
                                  : 'bg-surface dark:bg-surface-sunk border-line dark:border-line hover:border-accent/50'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold text-ink dark:text-ink truncate">
                                  {tk.title}
                                </div>
                                <div className="text-xs text-ink-muted dark:text-ink-muted truncate">
                                  {currentOwnerSpace
                                    ? currentOwnerSpace.title
                                    : isLinkedHere
                                    ? space.title
                                    : t('tracker.noSpace', 'General (No Space)')}
                                </div>
                              </div>
                              <span
                                className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                                  isLinkedHere
                                    ? 'bg-accent text-accent-fg'
                                    : 'border border-line-strong dark:border-line-strong'
                                }`}
                              >
                                {isLinkedHere && <Check className="w-3 h-3 stroke-[3]" />}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Modal: Edit Linked Time Task inside Space */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {editingTimeTask && onUpdateTimeTasks && (
              <div
                dir={isRtl ? 'rtl' : 'ltr'}
                className="fixed inset-0 z-50 flex items-center justify-center p-4 text-start"
              >
                <motion.div aria-hidden="true" {...presetProps('backdrop')} className="absolute inset-0 -z-10 bg-black/45 backdrop-blur-xs" />
                <motion.form
                  ref={editTimeDialogRef}
                  role="dialog"
                  aria-modal="true"
                  aria-label={t('tracker.editTask')}
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (editTimeTaskStep === 0 && allSpaces.length > 0) {
                      if (!editTimeTaskTitle.trim()) return;
                      soundEngine.playPop();
                      setEditTimeTaskStep(1);
                      return;
                    }
                    handleSaveEditTimeTask(e);
                  }}
                  {...presetProps('dialog')}
                  className="w-full max-w-md p-5 sm:p-6 rounded-card bg-surface-raised dark:bg-surface border border-line dark:border-line shadow-2xl space-y-5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-ink dark:text-ink">
                      {t('tracker.editTask')}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setEditingTimeTask(null)}
                      aria-label={t('common.close', 'Close')}
                      className="w-8 h-8 rounded-full bg-surface-muted dark:bg-surface-sunk hover:bg-line dark:hover:bg-line text-ink-muted dark:text-ink-muted flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <AnimatePresence mode="wait">
                    {editTimeTaskStep === 0 && (
                      <motion.div
                        key="space-edit-time-task-step-0"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={FAST_FADE}
                      >
                        <FloatingInput
                          id="space-edit-time-task-title"
                          type="text"
                          autoFocus
                          label={t('tracker.taskTitleLabel', 'Task Title')}
                          value={editTimeTaskTitle}
                          onChange={(e) => setEditTimeTaskTitle(e.target.value)}
                          placeholder={t(
                            'tracker.taskTitlePlaceholder',
                            'e.g., Draft quarterly report, Deep study session...'
                          )}
                        />
                      </motion.div>
                    )}

                    {editTimeTaskStep === 1 && allSpaces.length > 0 && (
                      <motion.div
                        key="space-edit-time-task-step-1"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={FAST_FADE}
                      >
                        <FloatingSelect
                          label={t('tracker.taskSpace', 'Space')}
                          value={editTimeTaskSpaceId}
                          onChange={(e) => setEditTimeTaskSpaceId(e.target.value)}
                        >
                          <option value="">{t('tracker.noSpace', 'General (No Space)')}</option>
                          {allSpaces.map((sp) => (
                            <option key={sp.id} value={sp.id}>
                              {sp.title}
                            </option>
                          ))}
                        </FloatingSelect>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-line dark:border-line">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        if (editTimeTaskStep === 0) {
                          setEditingTimeTask(null);
                        } else {
                          setEditTimeTaskStep(0);
                        }
                      }}
                      className="min-h-[40px] px-4 py-2 rounded-full bg-surface-muted dark:bg-surface-sunk border border-line-strong dark:border-line-strong text-xs font-bold text-ink dark:text-ink inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {editTimeTaskStep === 1 && <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />}
                      <span>
                        {editTimeTaskStep === 0 ? t('common.cancel') : t('common.back', 'Back')}
                      </span>
                    </button>

                    <div className="flex items-center gap-2">
                      {editTimeTaskStep === 0 && allSpaces.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!editTimeTaskTitle.trim()) return;
                            soundEngine.playPop();
                            setEditTimeTaskStep(1);
                          }}
                          disabled={!editTimeTaskTitle.trim()}
                          className="min-h-[40px] px-4 py-2 rounded-full border border-line-strong dark:border-line-strong bg-surface-muted dark:bg-surface-sunk hover:bg-surface-hover disabled:opacity-40 text-xs font-bold text-ink dark:text-ink inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>{t('common.next', 'Next')}</span>
                          <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSaveEditTimeTask()}
                        disabled={!editTimeTaskTitle.trim()}
                        className="min-h-[40px] px-5 py-2 rounded-full press bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-xs font-bold shadow-sm inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>{t('common.save')}</span>
                      </button>
                    </div>
                  </div>
                </motion.form>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </motion.div>
  );
};
