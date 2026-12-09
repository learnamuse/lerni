import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Play,
  Square,
  Plus,
  Clock,
  Layers,
  Trash2,
  Edit2,
  Calendar,
  Check,
  X,
  RotateCcw,
  ChevronDown,
  AlertTriangle,
} from 'lucide-react';
import {
  TimeTask,
  TimeLog,
  ActiveTimeTrackerState,
  SpaceItem,
  SpaceIconId,
  TimeTrackerLaunchRequest,
} from '../../types';
import { storage, getTodayDateString, getPastDateString } from '../../utils/storage';
import { soundEngine } from '../../utils/audioSynth';
import { useI18n } from '../../utils/i18n';
import { FADE_TRANSITION } from '../../utils/motion';
import { useUiPrefs } from '../../utils/uiPrefs';
import { SpaceItemPicker } from '../common/SpaceItemPicker';
import {
  SPACE_COLOR_SWATCHES,
  SPACE_ICON_OPTIONS,
  DEFAULT_SPACE_COLOR,
  getSpaceContrastColor,
  getSpaceIconComponent,
} from '../Spaces/spaceIcons';

interface TimeTrackerProps {
  setIsRunningToNav?: (isRunning: boolean) => void;
  spaceItems?: SpaceItem[];
  onAddSpaceItem?: (item: SpaceItem) => void;
  tasks?: TimeTask[];
  timeLogs?: TimeLog[];
  onUpdateTasks?: (tasks: TimeTask[]) => void;
  onUpdateLogs?: (logs: TimeLog[]) => void;
  launchRequest?: TimeTrackerLaunchRequest | null;
  onConsumeLaunchRequest?: () => void;
}

const UNASSIGNED_KEY = '__none__';
const UNASSIGNED_COLOR = '#94A3B8';

export const TimeTracker: React.FC<TimeTrackerProps> = ({
  setIsRunningToNav,
  spaceItems = [],
  onAddSpaceItem,
  tasks: controlledTasks,
  timeLogs: controlledTimeLogs,
  onUpdateTasks,
  onUpdateLogs,
  launchRequest,
  onConsumeLaunchRequest,
}) => {
  const { t, localizeDigits, isRtl } = useI18n();
  const { hideExtraInfo } = useUiPrefs();

  // Data states (use lifted props when available, with local fallback)
  const [localTasks, setLocalTasks] = useState<TimeTask[]>(() => storage.getTimeTasks());
  const [localTimeLogs, setLocalTimeLogs] = useState<TimeLog[]>(() => storage.getTimeLogs());

  const tasks = controlledTasks ?? localTasks;
  const timeLogs = controlledTimeLogs ?? localTimeLogs;

  const spaceMap = useMemo(() => {
    const map = new Map<string, SpaceItem>();
    for (const s of spaceItems) {
      map.set(s.id, s);
    }
    return map;
  }, [spaceItems]);

  const taskMap = useMemo(() => {
    const map = new Map<string, TimeTask>();
    for (const tk of tasks) {
      map.set(tk.id, tk);
    }
    return map;
  }, [tasks]);

  // Active Timer state
  const [selectedSpaceId, setSelectedSpaceId] = useState<string>(() => {
    const saved = storage.getActiveTimeTracker();
    if (saved && saved.spaceId !== undefined) return saved.spaceId || '';
    return spaceItems[0]?.id || '';
  });
  const [selectedTaskId, setSelectedTaskId] = useState<string>(() => {
    const saved = storage.getActiveTimeTracker();
    return saved?.taskId || '';
  });
  const [customTaskTitle, setCustomTaskTitle] = useState<string>(() => {
    const saved = storage.getActiveTimeTracker();
    return saved?.taskTitle || '';
  });
  const [memoNote, setMemoNote] = useState<string>(() => {
    const saved = storage.getActiveTimeTracker();
    return saved?.description || '';
  });

  const [isRunning, setIsRunning] = useState<boolean>(() => {
    const saved = storage.getActiveTimeTracker();
    return saved ? saved.isRunning : false;
  });
  const [startTime, setStartTime] = useState<number>(() => {
    const saved = storage.getActiveTimeTracker();
    return saved ? saved.startTime : Date.now();
  });
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  // Filter states
  const [historyFilter, setHistoryFilter] = useState<'today' | 'yesterday' | 'thisWeek' | 'allTime'>('today');
  const [spaceFilter, setSpaceFilter] = useState<string>('all');

  // Inline quick add inputs per Space card (keyed by spaceId or UNASSIGNED_KEY)
  const [inlineTaskInputs, setInlineTaskInputs] = useState<Record<string, string>>({});

  // Task Create/Edit Modal
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TimeTask | null>(null);
  const [taskTitleInput, setTaskTitleInput] = useState('');
  const [taskSpaceInput, setTaskSpaceInput] = useState<string | undefined>(undefined);

  // Quick New Space Modal
  const [isNewSpaceModalOpen, setIsNewSpaceModalOpen] = useState(false);
  const [newSpaceTitleInput, setNewSpaceTitleInput] = useState('');
  const [newSpaceIconInput, setNewSpaceIconInput] = useState<SpaceIconId>('Briefcase');
  const [newSpaceColorInput, setNewSpaceColorInput] = useState<string>(DEFAULT_SPACE_COLOR);

  // Manual entry modal
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualSpaceId, setManualSpaceId] = useState('');
  const [manualTaskId, setManualTaskId] = useState('');
  const [manualDate, setManualDate] = useState(getTodayDateString());
  const [manualMinutes, setManualMinutes] = useState(30);
  const [manualDescription, setManualDescription] = useState('');

  // Edit Log modal
  const [editingLog, setEditingLog] = useState<TimeLog | null>(null);
  const [editLogSpaceId, setEditLogSpaceId] = useState('');
  const [editLogTaskId, setEditLogTaskId] = useState('');
  const [editLogDurationMins, setEditLogDurationMins] = useState(30);
  const [editLogDate, setEditLogDate] = useState('');
  const [editLogDesc, setEditLogDesc] = useState('');

  // Delete confirmation modals
  const [taskToDelete, setTaskToDelete] = useState<TimeTask | null>(null);
  const [logToDelete, setLogToDelete] = useState<TimeLog | null>(null);

  useEffect(() => {
    if (spaceFilter !== 'all' && spaceFilter !== UNASSIGNED_KEY && !spaceMap.has(spaceFilter)) {
      setSpaceFilter('all');
    }
  }, [spaceFilter, spaceMap]);

  useEffect(() => {
    if (selectedSpaceId && !spaceMap.has(selectedSpaceId)) {
      setSelectedSpaceId(spaceItems[0]?.id || '');
      setSelectedTaskId('');
    }
  }, [spaceItems, spaceMap, selectedSpaceId]);

  // Handle launch requests from Spaces Detail view
  useEffect(() => {
    if (!launchRequest) return;
    const matchedTask = launchRequest.taskId ? taskMap.get(launchRequest.taskId) : undefined;
    const targetSpaceId =
      launchRequest.spaceId && spaceMap.has(launchRequest.spaceId)
        ? launchRequest.spaceId
        : matchedTask?.spaceId && spaceMap.has(matchedTask.spaceId)
        ? matchedTask.spaceId
        : '';

    setSelectedSpaceId(targetSpaceId);
    setSelectedTaskId(matchedTask ? matchedTask.id : '');
    setCustomTaskTitle(matchedTask ? matchedTask.title : '');
    setMemoNote('');

    if (launchRequest.autoStart !== false) {
      soundEngine.playPop();
      setStartTime(Date.now());
      setElapsedSeconds(0);
      setIsRunning(true);
    }
    onConsumeLaunchRequest?.();
  }, [launchRequest, spaceMap, taskMap, onConsumeLaunchRequest]);

  // Escape key handling for modals
  useEffect(() => {
    const hasOpenModal =
      isTaskModalOpen ||
      isNewSpaceModalOpen ||
      isManualModalOpen ||
      Boolean(editingLog) ||
      Boolean(taskToDelete) ||
      Boolean(logToDelete);
    if (!hasOpenModal) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (logToDelete) setLogToDelete(null);
      else if (taskToDelete) setTaskToDelete(null);
      else if (editingLog) setEditingLog(null);
      else if (isManualModalOpen) setIsManualModalOpen(false);
      else if (isNewSpaceModalOpen) setIsNewSpaceModalOpen(false);
      else if (isTaskModalOpen) setIsTaskModalOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isTaskModalOpen, isNewSpaceModalOpen, isManualModalOpen, editingLog, taskToDelete, logToDelete]);

  // Sync modal state with app for FAB animation
  useEffect(() => {
    const anyModal =
      isTaskModalOpen ||
      isNewSpaceModalOpen ||
      isManualModalOpen ||
      Boolean(editingLog) ||
      Boolean(taskToDelete) ||
      Boolean(logToDelete);
    window.dispatchEvent(new CustomEvent('app:modal-state-change', { detail: { isOpen: anyModal } }));
  }, [isTaskModalOpen, isNewSpaceModalOpen, isManualModalOpen, editingLog, taskToDelete, logToDelete]);

  // Sync Timer interval
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    if (isRunning) {
      const initialElapsed = Math.max(0, Math.floor((Date.now() - startTime) / 1000));
      setElapsedSeconds(initialElapsed);

      interval = setInterval(() => {
        const sec = Math.max(0, Math.floor((Date.now() - startTime) / 1000));
        setElapsedSeconds(sec);
      }, 1000);
    }

    if (setIsRunningToNav) {
      setIsRunningToNav(isRunning);
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isRunning, startTime, setIsRunningToNav]);

  // Persist active tracker state on change
  useEffect(() => {
    if (isRunning) {
      const activeState: ActiveTimeTrackerState = {
        spaceId: selectedSpaceId || undefined,
        taskId: selectedTaskId || undefined,
        taskTitle: customTaskTitle || undefined,
        description: memoNote || undefined,
        startTime,
        isRunning: true,
      };
      storage.saveActiveTimeTracker(activeState);
    } else {
      storage.saveActiveTimeTracker(null);
    }
  }, [isRunning, selectedSpaceId, selectedTaskId, customTaskTitle, memoNote, startTime]);

  const handleUpdateTasks = (newTasks: TimeTask[]) => {
    if (onUpdateTasks) {
      onUpdateTasks(newTasks);
    } else {
      setLocalTasks(newTasks);
      storage.saveTimeTasks(newTasks);
    }
  };

  const handleUpdateLogs = (newLogs: TimeLog[]) => {
    if (onUpdateLogs) {
      onUpdateLogs(newLogs);
    } else {
      setLocalTimeLogs(newLogs);
      storage.saveTimeLogs(newLogs);
    }
  };

  const resolveLogSpaceId = (log: TimeLog): string | undefined => {
    if (log.spaceId && spaceMap.has(log.spaceId)) return log.spaceId;
    if (log.taskId) {
      const matched = taskMap.get(log.taskId);
      if (matched?.spaceId && spaceMap.has(matched.spaceId)) return matched.spaceId;
    }
    return undefined;
  };

  // Start Tracker
  const handleStartTimer = () => {
    soundEngine.playPop();
    const now = Date.now();
    setStartTime(now);
    setElapsedSeconds(0);
    setIsRunning(true);
  };

  // Stop and Save Tracker Entry
  const handleStopAndSave = () => {
    soundEngine.playGentleChime();
    const finalElapsed =
      elapsedSeconds > 0
        ? elapsedSeconds
        : Math.max(1, Math.floor((Date.now() - startTime) / 1000));
    setIsRunning(false);

    if (finalElapsed >= 5) {
      const activeTask = selectedTaskId ? taskMap.get(selectedTaskId) : undefined;
      const effectiveTaskTitle = activeTask ? activeTask.title : customTaskTitle.trim() || undefined;
      const effectiveSpaceId = selectedSpaceId || activeTask?.spaceId || undefined;

      const newLog: TimeLog = {
        id: `tlog-${Date.now()}`,
        spaceId: effectiveSpaceId,
        taskId: selectedTaskId || undefined,
        taskTitle: effectiveTaskTitle,
        description: memoNote.trim() || undefined,
        startTime,
        endTime: Date.now(),
        durationSeconds: finalElapsed,
        date: getTodayDateString(),
        createdAt: Date.now(),
      };

      handleUpdateLogs([newLog, ...timeLogs]);
    }

    setElapsedSeconds(0);
    setMemoNote('');
    setCustomTaskTitle('');
    storage.saveActiveTimeTracker(null);
  };

  // Discard running timer
  const handleDiscard = () => {
    soundEngine.playPop();
    setIsRunning(false);
    setElapsedSeconds(0);
    storage.saveActiveTimeTracker(null);
  };

  // Quick Start Timer for a Space directly (no specific task required)
  const handleStartForSpace = (spaceId?: string) => {
    soundEngine.playPop();
    setSelectedSpaceId(spaceId || '');
    setSelectedTaskId('');
    setCustomTaskTitle('');
    setMemoNote('');
    const now = Date.now();
    setStartTime(now);
    setElapsedSeconds(0);
    setIsRunning(true);
  };

  // Quick Start Timer for a specific task
  const handleStartForTask = (task: TimeTask) => {
    soundEngine.playPop();
    setSelectedSpaceId(task.spaceId || '');
    setSelectedTaskId(task.id);
    setCustomTaskTitle(task.title);
    setMemoNote('');
    const now = Date.now();
    setStartTime(now);
    setElapsedSeconds(0);
    setIsRunning(true);
  };

  // Resume a past log
  const handleResumeLog = (log: TimeLog) => {
    soundEngine.playPop();
    const resolvedSpace = resolveLogSpaceId(log) || '';
    setSelectedSpaceId(resolvedSpace);
    setSelectedTaskId(log.taskId || '');
    setCustomTaskTitle(log.taskTitle || '');
    setMemoNote(log.description || '');
    const now = Date.now();
    setStartTime(now);
    setElapsedSeconds(0);
    setIsRunning(true);
  };

  // Open modal to add or edit a task
  const handleOpenNewTaskModal = (defaultSpaceId?: string) => {
    soundEngine.playPop();
    setEditingTask(null);
    setTaskTitleInput('');
    const preferredSpace =
      defaultSpaceId !== undefined
        ? defaultSpaceId || undefined
        : spaceFilter !== 'all' && spaceFilter !== UNASSIGNED_KEY
        ? spaceFilter
        : selectedSpaceId || undefined;
    setTaskSpaceInput(preferredSpace);
    setIsTaskModalOpen(true);
  };

  const handleOpenEditTaskModal = (task: TimeTask) => {
    soundEngine.playPop();
    setEditingTask(task);
    setTaskTitleInput(task.title);
    setTaskSpaceInput(task.spaceId);
    setIsTaskModalOpen(true);
  };

  const handleSaveTaskModal = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = taskTitleInput.trim();
    if (!trimmed) return;
    soundEngine.playGentleChime();

    if (editingTask) {
      const updated = tasks.map((tk) =>
        tk.id === editingTask.id
          ? { ...tk, title: trimmed, spaceId: taskSpaceInput }
          : tk
      );
      handleUpdateTasks(updated);
      if (selectedTaskId === editingTask.id) {
        setCustomTaskTitle(trimmed);
        setSelectedSpaceId(taskSpaceInput || '');
      }
    } else {
      const newTask: TimeTask = {
        id: `ttask-${Date.now()}`,
        spaceId: taskSpaceInput,
        title: trimmed,
        createdAt: Date.now(),
      };
      handleUpdateTasks([...tasks, newTask]);
    }

    setIsTaskModalOpen(false);
    setEditingTask(null);
    setTaskTitleInput('');
  };

  const handleAddInlineTask = (targetSpaceKey: string) => {
    const raw = (inlineTaskInputs[targetSpaceKey] || '').trim();
    if (!raw) return;
    soundEngine.playGentleChime();
    const spaceId = targetSpaceKey === UNASSIGNED_KEY ? undefined : targetSpaceKey;
    const newTask: TimeTask = {
      id: `ttask-${Date.now()}`,
      spaceId,
      title: raw,
      createdAt: Date.now(),
    };
    handleUpdateTasks([...tasks, newTask]);
    setInlineTaskInputs((prev) => ({ ...prev, [targetSpaceKey]: '' }));
  };

  const handleConfirmDeleteTask = (taskId: string) => {
    soundEngine.playPop();
    handleUpdateTasks(tasks.filter((tk) => tk.id !== taskId));
    if (selectedTaskId === taskId) {
      setSelectedTaskId('');
      setCustomTaskTitle('');
    }
    setTaskToDelete(null);
  };

  // Quick Create Space right from Time Tracker
  const handleOpenNewSpaceModal = () => {
    soundEngine.playPop();
    setNewSpaceTitleInput('');
    setNewSpaceIconInput('Briefcase');
    setNewSpaceColorInput(DEFAULT_SPACE_COLOR);
    setIsNewSpaceModalOpen(true);
  };

  const handleCreateSpace = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!onAddSpaceItem || !newSpaceTitleInput.trim()) return;
    const newSpace: SpaceItem = {
      id: `space-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: newSpaceTitleInput.trim(),
      icon: newSpaceIconInput,
      color: newSpaceColorInput,
      createdAt: Date.now(),
    };
    soundEngine.playGentleChime();
    onAddSpaceItem(newSpace);
    setSelectedSpaceId(newSpace.id);
    setSelectedTaskId('');
    setIsNewSpaceModalOpen(false);
  };

  // Manual Log Save
  const handleSaveManualLog = () => {
    if (manualMinutes <= 0) return;
    soundEngine.playGentleChime();

    const task = manualTaskId ? taskMap.get(manualTaskId) : undefined;
    const resolvedSpaceId = manualSpaceId || task?.spaceId || undefined;
    const now = Date.now();
    const durSec = manualMinutes * 60;

    const newLog: TimeLog = {
      id: `tlog-${Date.now()}`,
      spaceId: resolvedSpaceId,
      taskId: manualTaskId || undefined,
      taskTitle: task ? task.title : undefined,
      description: manualDescription.trim() || undefined,
      startTime: now - durSec * 1000,
      endTime: now,
      durationSeconds: durSec,
      date: manualDate || getTodayDateString(),
      createdAt: now,
    };

    handleUpdateLogs([newLog, ...timeLogs]);
    setIsManualModalOpen(false);
    setManualDescription('');
    setManualMinutes(30);
  };

  // Edit Log Save
  const handleSaveEditLog = () => {
    if (!editingLog || editLogDurationMins <= 0) return;
    soundEngine.playGentleChime();

    const task = editLogTaskId ? taskMap.get(editLogTaskId) : undefined;
    const updatedLogs = timeLogs.map((l) =>
      l.id === editingLog.id
        ? {
            ...l,
            spaceId: editLogSpaceId || undefined,
            taskId: editLogTaskId || undefined,
            taskTitle: task ? task.title : l.taskId ? undefined : l.taskTitle,
            description: editLogDesc.trim() || undefined,
            durationSeconds: editLogDurationMins * 60,
            date: editLogDate || l.date,
          }
        : l
    );

    handleUpdateLogs(updatedLogs);
    setEditingLog(null);
  };

  const handleConfirmDeleteLog = (logId: string) => {
    soundEngine.playPop();
    handleUpdateLogs(timeLogs.filter((l) => l.id !== logId));
    setLogToDelete(null);
  };

  // Format Seconds to HH:MM:SS
  const formatSeconds = (totalSeconds: number) => {
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;

    if (hrs > 0) {
      const str = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      return localizeDigits(str);
    }
    const str = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    return localizeDigits(str);
  };

  // Format Duration into readable string (e.g. 1h 25m)
  const formatDurationReadable = (durationSec: number) => {
    const hrs = Math.floor(durationSec / 3600);
    const mins = Math.round((durationSec % 3600) / 60);

    if (hrs > 0) {
      return `${localizeDigits(hrs)} ${t('tracker.hoursUnit')} ${localizeDigits(mins)} ${t('tracker.minsUnit')}`;
    }
    return `${localizeDigits(mins)} ${t('tracker.minsUnit')}`;
  };

  // Stats
  const today = getTodayDateString();
  const yesterday = getPastDateString(1);
  const sevenDaysAgo = getPastDateString(7);

  const todayLogs = timeLogs.filter((l) => l.date === today);
  const totalTodaySeconds = todayLogs.reduce((acc, l) => acc + l.durationSeconds, 0);

  const weekLogs = timeLogs.filter((l) => l.date >= sevenDaysAgo && l.date <= today);
  const totalWeekSeconds = weekLogs.reduce((acc, l) => acc + l.durationSeconds, 0);

  const unassignedTasks = useMemo(
    () => tasks.filter((tk) => !tk.spaceId || !spaceMap.has(tk.spaceId)),
    [tasks, spaceMap]
  );

  const hasUnassignedLogs = useMemo(
    () => timeLogs.some((l) => !resolveLogSpaceId(l)),
    [timeLogs, spaceMap, taskMap]
  );

  // Filtered logs for history section
  const filteredLogs = timeLogs.filter((l) => {
    const resolvedSpace = resolveLogSpaceId(l);
    if (spaceFilter === UNASSIGNED_KEY) {
      if (resolvedSpace) return false;
    } else if (spaceFilter !== 'all') {
      if (resolvedSpace !== spaceFilter) return false;
    }

    if (historyFilter === 'today') return l.date === today;
    if (historyFilter === 'yesterday') return l.date === yesterday;
    if (historyFilter === 'thisWeek') return l.date >= sevenDaysAgo;
    return true;
  });

  const activeFilteredTotalSeconds = filteredLogs.reduce((acc, l) => acc + l.durationSeconds, 0);

  // Space breakdown distribution for filtered logs
  const spaceDistribution = useMemo(() => {
    if (activeFilteredTotalSeconds <= 0) return [];
    const buckets: { id: string; title: string; color: string; seconds: number; percentage: number }[] = [];

    for (const sp of spaceItems) {
      const spSecs = filteredLogs
        .filter((l) => resolveLogSpaceId(l) === sp.id)
        .reduce((acc, l) => acc + l.durationSeconds, 0);
      if (spSecs > 0) {
        buckets.push({
          id: sp.id,
          title: sp.title,
          color: sp.color || DEFAULT_SPACE_COLOR,
          seconds: spSecs,
          percentage: (spSecs / activeFilteredTotalSeconds) * 100,
        });
      }
    }

    const generalSecs = filteredLogs
      .filter((l) => !resolveLogSpaceId(l))
      .reduce((acc, l) => acc + l.durationSeconds, 0);
    if (generalSecs > 0) {
      buckets.push({
        id: UNASSIGNED_KEY,
        title: t('tracker.noSpace', 'General'),
        color: UNASSIGNED_COLOR,
        seconds: generalSecs,
        percentage: (generalSecs / activeFilteredTotalSeconds) * 100,
      });
    }

    return buckets;
  }, [spaceItems, filteredLogs, activeFilteredTotalSeconds, t]);

  const selectedSpace = selectedSpaceId ? spaceMap.get(selectedSpaceId) : undefined;
  const availableTasks = useMemo(() => {
    if (!selectedSpaceId) {
      return unassignedTasks;
    }
    return tasks.filter((tk) => tk.spaceId === selectedSpaceId);
  }, [tasks, unassignedTasks, selectedSpaceId]);

  const visibleSpaceCards = useMemo(() => {
    if (spaceFilter === UNASSIGNED_KEY) return [];
    if (spaceFilter !== 'all') {
      const target = spaceMap.get(spaceFilter);
      return target ? [target] : [];
    }
    return spaceItems;
  }, [spaceItems, spaceMap, spaceFilter]);

  const showUnassignedCard =
    (spaceFilter === 'all' && unassignedTasks.length > 0) || spaceFilter === UNASSIGNED_KEY;

  const renderSpaceBadge = (spaceId?: string) => {
    if (!spaceId) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line text-ink-muted dark:text-ink-muted shrink-0">
          <Clock className="w-3 h-3 opacity-75" />
          <span>{t('tracker.noSpace', 'General')}</span>
        </span>
      );
    }
    const space = spaceMap.get(spaceId);
    if (!space) return null;
    const SpaceIcon = getSpaceIconComponent(space.icon);
    const spaceColor = space.color || DEFAULT_SPACE_COLOR;
    const spaceIconColor = getSpaceContrastColor(spaceColor);
    return (
      <span
        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line text-ink dark:text-ink max-w-[180px] shrink-0"
        title={space.title}
      >
        <span
          className="w-4 h-4 rounded-md flex items-center justify-center shrink-0 shadow-2xs"
          style={{ backgroundColor: spaceColor, color: spaceIconColor }}
          aria-hidden="true"
        >
          <SpaceIcon className="w-2.5 h-2.5" />
        </span>
        <span className="truncate">{space.title}</span>
      </span>
    );
  };

  const SelectedSpaceIcon = selectedSpace ? getSpaceIconComponent(selectedSpace.icon) : Layers;
  const selectedSpaceColor = selectedSpace?.color || DEFAULT_SPACE_COLOR;
  const selectedSpaceIconColor = selectedSpace
    ? getSpaceContrastColor(selectedSpaceColor)
    : undefined;

  return (
    <div className="w-full space-y-6">
      {/* 1. Hero Stopwatch Card */}
      <div className="p-6 sm:p-8 rounded-[28px] bg-white dark:bg-surface border border-line dark:border-line shadow-xs relative overflow-hidden">
        {isRunning && (
          <div
            className="absolute -top-24 -right-24 w-96 h-96 rounded-full blur-3xl opacity-15 pointer-events-none -z-0"
            style={{ backgroundColor: selectedSpace?.color || 'var(--app-accent, #80D141)' }}
          />
        )}

        <div className="relative z-10 flex flex-col items-center text-center space-y-6">
          {/* Space & Task Selector Bar */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 max-w-2xl w-full">
            {/* Space Picker Dropdown */}
            <div className="relative inline-flex items-center rounded-full bg-surface-muted dark:bg-surface-sunk border border-line-strong dark:border-line-strong ps-2 pe-7 py-1.5 shadow-2xs">
              <span
                className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 me-2"
                style={
                  selectedSpace
                    ? { backgroundColor: selectedSpaceColor, color: selectedSpaceIconColor }
                    : undefined
                }
                aria-hidden="true"
              >
                <SelectedSpaceIcon
                  className={`w-3.5 h-3.5 ${
                    selectedSpace ? '' : 'text-ink-muted dark:text-ink-muted'
                  }`}
                />
              </span>
              <select
                value={selectedSpaceId}
                disabled={isRunning}
                aria-label={t('tracker.selectSpace', 'Select Space')}
                onChange={(e) => {
                  soundEngine.playPop();
                  setSelectedSpaceId(e.target.value);
                  setSelectedTaskId('');
                  setCustomTaskTitle('');
                }}
                className={`text-xs font-bold bg-transparent text-ink dark:text-ink appearance-none pe-2 focus:outline-none cursor-pointer ${
                  isRunning ? 'opacity-80 cursor-not-allowed' : ''
                }`}
              >
                <option value="" className="text-ink dark:text-ink bg-surface dark:bg-surface">
                  {t('tracker.noSpace', 'General (No Space)')}
                </option>
                {spaceItems.map((sp) => (
                  <option
                    key={sp.id}
                    value={sp.id}
                    className="text-ink dark:text-ink bg-surface dark:bg-surface"
                  >
                    {sp.title}
                  </option>
                ))}
              </select>
              <div className="absolute end-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-ink-muted dark:text-ink-muted">
                <ChevronDown className="w-3.5 h-3.5" />
              </div>
            </div>

            {/* Task Picker Dropdown */}
            {availableTasks.length > 0 && (
              <div className="relative inline-block max-w-xs sm:max-w-md">
                <select
                  value={selectedTaskId}
                  disabled={isRunning}
                  aria-label={t('tracker.selectTask')}
                  onChange={(e) => {
                    soundEngine.playPop();
                    setSelectedTaskId(e.target.value);
                    const matched = availableTasks.find((tk) => tk.id === e.target.value);
                    setCustomTaskTitle(matched ? matched.title : '');
                  }}
                  className={`text-xs font-medium px-4 py-2 rounded-full border transition-all cursor-pointer appearance-none pe-8 ps-3.5 bg-white dark:bg-surface-sunk border-line-strong dark:border-line-strong text-ink dark:text-ink focus:outline-none focus:ring-2 focus:ring-accent truncate max-w-full ${
                    isRunning ? 'opacity-85 cursor-not-allowed' : 'hover:bg-surface-muted'
                  }`}
                >
                  <option value="">{t('tracker.selectTask')}</option>
                  {availableTasks.map((tk) => (
                    <option key={tk.id} value={tk.id}>
                      {tk.title}
                    </option>
                  ))}
                </select>
                <div className="absolute end-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-ink-muted dark:text-ink-muted">
                  <ChevronDown className="w-3.5 h-3.5" />
                </div>
              </div>
            )}
          </div>

          {/* Running Digital Counter Display */}
          <div className="space-y-2">
            <div className="font-display font-black text-5xl sm:text-6xl md:text-7xl text-ink dark:text-ink tracking-tight tabular-nums">
              {formatSeconds(elapsedSeconds)}
            </div>

            <div className="flex items-center justify-center gap-2 flex-wrap text-xs font-bold text-ink-muted dark:text-ink-muted">
              {isRunning ? (
                <span className="inline-flex items-center gap-1.5 text-accent-text dark:text-accent">
                  <span className="w-2 h-2 rounded-full bg-accent" />
                  {t('tracker.runningNow')}
                </span>
              ) : (
                <span>{t('focus.paused')}</span>
              )}
              {renderSpaceBadge(selectedSpaceId || undefined)}
              {(selectedTaskId || customTaskTitle) && (
                <span className="text-ink dark:text-ink truncate max-w-[240px]">
                  · {taskMap.get(selectedTaskId)?.title || customTaskTitle}
                </span>
              )}
            </div>
          </div>

          {/* Primary Tracker Controls */}
          <div className="flex items-center justify-center gap-3 sm:gap-4 flex-wrap">
            {isRunning ? (
              <>
                <button
                  type="button"
                  onClick={handleStopAndSave}
                  className="px-8 py-3.5 rounded-full bg-accent hover:bg-accent-hover text-accent-fg font-display font-bold text-base sm:text-lg shadow-md flex items-center gap-2.5 transition-colors duration-150 ease-out cursor-pointer"
                >
                  <Square className="w-5 h-5 fill-current" />
                  <span>{t('tracker.stopTracking')}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDiscard}
                  className="w-12 h-12 rounded-full bg-surface-muted dark:bg-surface-sunk text-ink-muted dark:text-ink-muted hover:bg-[#FEE2E2] hover:text-[#EF4444] border border-line-strong dark:border-line-strong flex items-center justify-center transition-colors duration-150 ease-out cursor-pointer"
                  title={t('tracker.discardTimer', 'Discard timer')}
                >
                  <RotateCcw className="w-5 h-5" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleStartTimer}
                  className="px-9 py-3.5 rounded-full bg-accent hover:bg-accent-hover text-accent-fg font-display font-bold text-base sm:text-lg shadow-md flex items-center gap-2.5 transition-colors duration-150 ease-out cursor-pointer"
                >
                  <Play className="w-5 h-5 fill-current" />
                  <span>{t('tracker.startTracking')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    setManualSpaceId(selectedSpaceId);
                    setManualTaskId(selectedTaskId);
                    setManualDate(getTodayDateString());
                    setIsManualModalOpen(true);
                  }}
                  className="px-5 py-3 rounded-full bg-white dark:bg-surface-sunk border border-line-strong dark:border-line-strong text-xs font-bold text-ink dark:text-ink hover:bg-surface-muted dark:hover:bg-surface-hover flex items-center gap-2 transition-colors duration-150 ease-out shadow-xs cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('tracker.manualEntry')}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 2. Overview Stats (Today, This Week, Spaces) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Tracked Today */}
        <div className="p-4 rounded-2xl bg-white dark:bg-surface border border-line dark:border-line flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent flex items-center justify-center font-bold">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-ink-muted dark:text-ink-muted font-medium">
              {t('tracker.trackedToday')}
            </div>
            <div className="font-display text-lg font-bold text-ink dark:text-ink">
              {formatDurationReadable(totalTodaySeconds)}
            </div>
          </div>
        </div>

        {/* Tracked This Week */}
        <div className="p-4 rounded-2xl bg-white dark:bg-surface border border-line dark:border-line flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#E0E7FF] dark:bg-[#1E1B4B] text-[#3B82F6] dark:text-[#93C5FD] flex items-center justify-center font-bold">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-ink-muted dark:text-ink-muted font-medium">
              {t('tracker.trackedThisWeek')}
            </div>
            <div className="font-display text-lg font-bold text-ink dark:text-ink">
              {formatDurationReadable(totalWeekSeconds)}
            </div>
          </div>
        </div>

        {/* Active Spaces Count */}
        <div className="p-4 rounded-2xl bg-white dark:bg-surface border border-line dark:border-line flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FCE7F3] dark:bg-[#500724] text-[#EC4899] dark:text-[#F472B6] flex items-center justify-center font-bold">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-ink-muted dark:text-ink-muted font-medium">
              {t('spaces.title', 'Spaces')}
            </div>
            <div className="font-display text-lg font-bold text-ink dark:text-ink">
              {localizeDigits(spaceItems.length)}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Time Breakdown & History Section */}
      <div className="p-5 sm:p-6 rounded-[28px] bg-white dark:bg-surface border border-line dark:border-line space-y-5">
        {/* Header & Filter Controls */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-accent" />
            <h3 className="font-display text-base font-bold text-ink dark:text-ink">
              {t('tracker.timeLogs')}
            </h3>
          </div>

          <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
            {/* Period Filters */}
            <div className="flex items-center bg-surface-muted dark:bg-surface-sunk p-1 rounded-2xl border border-line dark:border-line">
              {(['today', 'yesterday', 'thisWeek', 'allTime'] as const).map((filterKey) => (
                <button
                  key={filterKey}
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    setHistoryFilter(filterKey);
                  }}
                  className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    historyFilter === filterKey
                      ? 'bg-accent text-accent-fg shadow-xs'
                      : 'text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink'
                  }`}
                >
                  {t(`tracker.${filterKey}`)}
                </button>
              ))}
            </div>

            {/* Space Filter */}
            {(spaceItems.length > 0 || hasUnassignedLogs || unassignedTasks.length > 0) && (
              <select
                value={spaceFilter}
                onChange={(e) => {
                  soundEngine.playPop();
                  setSpaceFilter(e.target.value);
                }}
                aria-label={t('journal.filterSpaceAll', 'All Spaces')}
                className="text-xs font-bold px-3 py-1.5 rounded-xl bg-white dark:bg-surface-sunk border border-line dark:border-line text-ink dark:text-ink focus:outline-none focus:ring-1 focus:ring-accent"
              >
                <option value="all">{t('journal.filterSpaceAll', 'All Spaces')}</option>
                {spaceItems.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.title}
                  </option>
                ))}
                {(hasUnassignedLogs || unassignedTasks.length > 0) && (
                  <option value={UNASSIGNED_KEY}>
                    {t('tracker.noSpace', 'General (No Space)')}
                  </option>
                )}
              </select>
            )}
          </div>
        </div>

        {/* Visual Space Distribution Bar */}
        {spaceDistribution.length > 0 && (
          <div className="space-y-2 p-3 rounded-2xl bg-white dark:bg-surface-sunk border border-line dark:border-line">
            <div className="flex items-center justify-between text-[11px] font-bold text-ink-muted dark:text-ink-muted">
              <span>{t('tracker.timeDistribution')}</span>
              <span>{formatDurationReadable(activeFilteredTotalSeconds)}</span>
            </div>

            <div className="h-3.5 w-full rounded-full bg-surface-muted dark:bg-surface-muted flex overflow-hidden">
              {spaceDistribution.map((item) => (
                <div
                  key={item.id}
                  style={{
                    width: `${item.percentage}%`,
                    backgroundColor: item.color,
                  }}
                  title={`${item.title}: ${formatDurationReadable(item.seconds)} (${Math.round(
                    item.percentage
                  )}%)`}
                  className="h-full transition-all"
                />
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {spaceDistribution.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-1.5 text-xs font-medium text-ink dark:text-ink"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span>{item.title}</span>
                  <span className="text-[10px] text-ink-muted dark:text-ink-muted font-bold">
                    ({localizeDigits(Math.round(item.percentage))}%)
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Time Log Entries List */}
        {filteredLogs.length === 0 ? (
          <div className="text-center py-8 space-y-1">
            <div className="text-2xl">⏳</div>
            <div className="text-sm font-bold text-ink dark:text-ink">
              {t('tracker.noLogs')}
            </div>
            {!hideExtraInfo && (
              <div className="text-xs text-ink-muted dark:text-ink-muted">
                {t('tracker.noLogsDesc')}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {filteredLogs.map((log) => {
              const resolvedSpaceId = resolveLogSpaceId(log);

              return (
                <div
                  key={log.id}
                  className="p-3 sm:p-3.5 rounded-2xl bg-white dark:bg-surface-sunk border border-line dark:border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all hover:border-accent/50"
                >
                  <div className="flex items-start sm:items-center gap-2.5 flex-wrap min-w-0 flex-1">
                    {renderSpaceBadge(resolvedSpaceId)}

                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-ink dark:text-ink break-words">
                        {log.taskTitle || log.description || t('tracker.activeTimer')}
                      </div>
                      {log.taskTitle && log.description && (
                        <div className="text-[11px] text-ink-muted dark:text-ink-muted break-words mt-0.5">
                          {log.description}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Duration & Action Buttons */}
                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-line/50 dark:border-line/50">
                    <div className="text-end">
                      <div className="text-xs font-bold text-ink dark:text-ink">
                        {formatDurationReadable(log.durationSeconds)}
                      </div>
                      <div className="text-[10px] text-ink-muted dark:text-ink-muted">
                        {localizeDigits(log.date)}
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleResumeLog(log)}
                        className="p-1.5 rounded-xl bg-surface-muted dark:bg-surface-muted text-accent-text dark:text-accent hover:bg-accent hover:text-accent-fg transition-colors cursor-pointer"
                        title={t('tracker.continueTask')}
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playPop();
                          setEditingLog(log);
                          setEditLogSpaceId(resolvedSpaceId || '');
                          setEditLogTaskId(log.taskId || '');
                          setEditLogDurationMins(Math.max(1, Math.round(log.durationSeconds / 60)));
                          setEditLogDate(log.date);
                          setEditLogDesc(log.description || '');
                        }}
                        className="p-1.5 rounded-xl hover:bg-surface-muted dark:hover:bg-surface-hover text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink transition-colors cursor-pointer"
                        title={t('common.edit')}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setLogToDelete(log)}
                        className="p-1.5 rounded-xl hover:bg-[#FEE2E2] dark:hover:bg-[#451A1A] text-ink-muted dark:text-ink-muted hover:text-[#EF4444] dark:hover:text-[#F2B8B5] transition-colors cursor-pointer"
                        title={t('common.delete')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Spaces & Tasks Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap px-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Layers className="w-4 h-4 text-accent" />
            <h3 className="font-display text-base font-bold text-ink dark:text-ink">
              {t('tracker.spacesAndTasks', 'Spaces & Tasks')}
            </h3>
            {spaceFilter !== 'all' &&
              renderSpaceBadge(spaceFilter === UNASSIGNED_KEY ? undefined : spaceFilter)}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {spaceFilter !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  setSpaceFilter('all');
                }}
                className="px-3 py-1.5 rounded-full bg-surface-muted dark:bg-surface-sunk border border-line-strong dark:border-line-strong text-xs font-bold text-ink dark:text-ink hover:bg-surface-hover dark:hover:bg-surface-hover transition-colors cursor-pointer"
              >
                {t('journal.filterSpaceAll', 'All Spaces')}
              </button>
            )}

            {onAddSpaceItem && (
              <button
                type="button"
                onClick={handleOpenNewSpaceModal}
                className="px-3.5 py-1.5 rounded-full bg-white dark:bg-surface-sunk border border-line-strong dark:border-line-strong text-xs font-bold text-ink dark:text-ink hover:bg-surface-muted dark:hover:bg-surface-hover flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('spaces.addSpace', 'New Space')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleOpenNewTaskModal()}
              className="px-3.5 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-accent-fg text-xs font-bold shadow-xs flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('tracker.addTask')}</span>
            </button>
          </div>
        </div>

        {/* Spaces & Tasks Cards Grid */}
        {visibleSpaceCards.length === 0 && !showUnassignedCard ? (
          <div className="text-center py-8 px-4 rounded-[24px] bg-white dark:bg-surface border border-dashed border-line dark:border-line space-y-2.5">
            <div className="text-sm font-bold text-ink dark:text-ink">
              {t('spaces.emptyTitle', 'No spaces yet')}
            </div>
            {!hideExtraInfo && (
              <p className="text-xs text-ink-muted dark:text-ink-muted max-w-md mx-auto">
                {t(
                  'tracker.noSpacesHint',
                  'Create a Space to organize your tasks and tracked time, or add a general task.'
                )}
              </p>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleSpaceCards.map((sp) => {
              const sTasks = tasks.filter((tk) => tk.spaceId === sp.id);
              const sLogs = timeLogs.filter((l) => resolveLogSpaceId(l) === sp.id);
              const sTotalSecs = sLogs.reduce((acc, l) => acc + l.durationSeconds, 0);
              const SpaceIcon = getSpaceIconComponent(sp.icon);
              const spaceColor = sp.color || DEFAULT_SPACE_COLOR;
              const iconColor = getSpaceContrastColor(spaceColor);

              return (
                <div
                  key={sp.id}
                  className="p-5 rounded-[24px] bg-white dark:bg-surface border border-line dark:border-line space-y-4 flex flex-col justify-between"
                >
                  {/* Space Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div
                        className="w-10 h-10 rounded-2xl flex items-center justify-center font-bold shadow-xs shrink-0"
                        style={{ backgroundColor: spaceColor, color: iconColor }}
                      >
                        <SpaceIcon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="text-sm font-bold text-ink dark:text-ink leading-tight break-words">
                          {sp.title}
                        </h4>
                        <div className="text-[11px] text-ink-muted dark:text-ink-muted mt-1">
                          {t('tracker.totalTracked')}:{' '}
                          <span className="font-bold text-ink dark:text-ink">
                            {formatDurationReadable(sTotalSecs)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleStartForSpace(sp.id)}
                      className="px-2.5 py-1.5 rounded-xl bg-accent-tint hover:bg-accent text-accent-text-strong dark:text-accent-soft-bright hover:text-accent-fg border border-accent-border-soft text-[11px] font-bold inline-flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
                      title={t('tracker.startTracking')}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>{t('tracker.startForTask')}</span>
                    </button>
                  </div>

                  {/* Tasks inside Space */}
                  <div className="space-y-2.5 flex-1">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted dark:text-ink-muted">
                      {t('tracker.tasks')} ({localizeDigits(sTasks.length)})
                    </div>

                    {sTasks.length === 0 ? (
                      <div className="text-xs text-ink-muted dark:text-ink-muted italic py-1">
                        {t('tracker.noTasks')}
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-60 overflow-y-auto pe-1">
                        {sTasks.map((task) => {
                          const taskLogs = timeLogs.filter((l) => l.taskId === task.id);
                          const taskSecs = taskLogs.reduce((acc, l) => acc + l.durationSeconds, 0);

                          return (
                            <div
                              key={task.id}
                              className="p-2.5 rounded-xl border flex items-center justify-between gap-2.5 transition-all bg-white dark:bg-surface-sunk border-line dark:border-line hover:border-accent/50"
                            >
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: spaceColor }}
                                />
                                <span className="text-xs font-medium text-ink dark:text-ink break-words leading-relaxed">
                                  {task.title}
                                </span>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                {taskSecs > 0 && (
                                  <span className="text-[10px] font-bold text-ink-muted dark:text-ink-muted px-1.5 py-0.5 rounded-md bg-surface-muted dark:bg-surface-muted whitespace-nowrap">
                                    {formatDurationReadable(taskSecs)}
                                  </span>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleOpenEditTaskModal(task)}
                                  className="p-1.5 rounded-lg hover:bg-surface-muted dark:hover:bg-surface-muted text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink transition-colors cursor-pointer"
                                  title={t('tracker.editTask')}
                                  aria-label={t('tracker.editTask')}
                                >
                                  <Edit2 className="w-3 h-3" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setTaskToDelete(task)}
                                  className="p-1.5 rounded-lg hover:bg-[#FEE2E2] dark:hover:bg-[#451A1A] text-ink-muted dark:text-ink-muted hover:text-[#EF4444] dark:hover:text-[#F2B8B5] transition-colors cursor-pointer"
                                  title={t('tracker.deleteTask')}
                                  aria-label={t('tracker.deleteTask')}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleStartForTask(task)}
                                  className="px-2.5 py-1 rounded-lg bg-accent-tint hover:bg-accent text-accent-text-strong dark:text-accent-soft-bright hover:text-accent-fg border border-accent-border-soft text-[11px] font-bold flex items-center gap-1 transition-all whitespace-nowrap cursor-pointer"
                                  title={t('tracker.startForTask')}
                                >
                                  <Play className="w-2.5 h-2.5 fill-current" />
                                  <span>{t('tracker.startForTask')}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Quick Inline Add Task into this Space */}
                  <div className="flex items-center gap-2 pt-2 border-t border-line dark:border-line">
                    <input
                      type="text"
                      value={inlineTaskInputs[sp.id] || ''}
                      onChange={(e) =>
                        setInlineTaskInputs((prev) => ({ ...prev, [sp.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddInlineTask(sp.id);
                        }
                      }}
                      placeholder={t('tracker.taskName')}
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-surface dark:bg-surface-sunk border border-line dark:border-line text-xs text-ink dark:text-ink placeholder:text-[#79747E] dark:placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddInlineTask(sp.id)}
                      disabled={!(inlineTaskInputs[sp.id] || '').trim()}
                      className="px-3 py-2 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-xs font-bold inline-flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
                      aria-label={t('tracker.addTask')}
                      title={t('tracker.addTask')}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t('tracker.addTask')}</span>
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Optional General (No Space) Tasks Card */}
            {showUnassignedCard && (
              <div className="p-5 rounded-[24px] bg-white dark:bg-surface border border-line dark:border-line space-y-4 flex flex-col justify-between">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-2xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line flex items-center justify-center text-ink-muted dark:text-ink-muted shrink-0">
                      <Clock className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="text-sm font-bold text-ink dark:text-ink leading-tight">
                        {t('tracker.noSpace', 'General (No Space)')}
                      </h4>
                      <div className="text-[11px] text-ink-muted dark:text-ink-muted mt-1">
                        {t('tracker.totalTracked')}:{' '}
                        <span className="font-bold text-ink dark:text-ink">
                          {formatDurationReadable(
                            timeLogs
                              .filter((l) => !resolveLogSpaceId(l))
                              .reduce((acc, l) => acc + l.durationSeconds, 0)
                          )}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleStartForSpace(undefined)}
                    className="px-2.5 py-1.5 rounded-xl bg-accent-tint hover:bg-accent text-accent-text-strong dark:text-accent-soft-bright hover:text-accent-fg border border-accent-border-soft text-[11px] font-bold inline-flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
                    title={t('tracker.startTracking')}
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>{t('tracker.startForTask')}</span>
                  </button>
                </div>

                <div className="space-y-2.5 flex-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted dark:text-ink-muted">
                    {t('tracker.tasks')} ({localizeDigits(unassignedTasks.length)})
                  </div>

                  {unassignedTasks.length === 0 ? (
                    <div className="text-xs text-ink-muted dark:text-ink-muted italic py-1">
                      {t('tracker.noTasks')}
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-60 overflow-y-auto pe-1">
                      {unassignedTasks.map((task) => {
                        const taskLogs = timeLogs.filter((l) => l.taskId === task.id);
                        const taskSecs = taskLogs.reduce((acc, l) => acc + l.durationSeconds, 0);

                        return (
                          <div
                            key={task.id}
                            className="p-2.5 rounded-xl border flex items-center justify-between gap-2.5 transition-all bg-white dark:bg-surface-sunk border-line dark:border-line hover:border-accent/50"
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: UNASSIGNED_COLOR }}
                              />
                              <span className="text-xs font-medium text-ink dark:text-ink break-words leading-relaxed">
                                {task.title}
                              </span>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {taskSecs > 0 && (
                                <span className="text-[10px] font-bold text-ink-muted dark:text-ink-muted px-1.5 py-0.5 rounded-md bg-surface-muted dark:bg-surface-muted whitespace-nowrap">
                                  {formatDurationReadable(taskSecs)}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => handleOpenEditTaskModal(task)}
                                className="p-1.5 rounded-lg hover:bg-surface-muted dark:hover:bg-surface-muted text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink transition-colors cursor-pointer"
                                title={t('tracker.editTask')}
                              >
                                <Edit2 className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setTaskToDelete(task)}
                                className="p-1.5 rounded-lg hover:bg-[#FEE2E2] dark:hover:bg-[#451A1A] text-ink-muted dark:text-ink-muted hover:text-[#EF4444] dark:hover:text-[#F2B8B5] transition-colors cursor-pointer"
                                title={t('tracker.deleteTask')}
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStartForTask(task)}
                                className="px-2.5 py-1 rounded-lg bg-accent-tint hover:bg-accent text-accent-text-strong dark:text-accent-soft-bright hover:text-accent-fg border border-accent-border-soft text-[11px] font-bold flex items-center gap-1 transition-all whitespace-nowrap cursor-pointer"
                                title={t('tracker.startForTask')}
                              >
                                <Play className="w-2.5 h-2.5 fill-current" />
                                <span>{t('tracker.startForTask')}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-line dark:border-line">
                  <input
                    type="text"
                    value={inlineTaskInputs[UNASSIGNED_KEY] || ''}
                    onChange={(e) =>
                      setInlineTaskInputs((prev) => ({
                        ...prev,
                        [UNASSIGNED_KEY]: e.target.value,
                      }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddInlineTask(UNASSIGNED_KEY);
                      }
                    }}
                    placeholder={t('tracker.taskName')}
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-surface dark:bg-surface-sunk border border-line dark:border-line text-xs text-ink dark:text-ink placeholder:text-[#79747E] dark:placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddInlineTask(UNASSIGNED_KEY)}
                    disabled={!(inlineTaskInputs[UNASSIGNED_KEY] || '').trim()}
                    className="px-3 py-2 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-xs font-bold inline-flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
                    aria-label={t('tracker.addTask')}
                    title={t('tracker.addTask')}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('tracker.addTask')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal: Add / Edit Time Task */}
      <AnimatePresence>
        {isTaskModalOpen && (
          <div
            dir={isRtl ? 'rtl' : 'ltr'}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs text-start"
          >
            <motion.form
              onSubmit={handleSaveTaskModal}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FADE_TRANSITION}
              className="w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 sm:p-6 rounded-[28px] bg-white dark:bg-surface border border-line dark:border-line shadow-2xl space-y-5"
              role="dialog"
              aria-modal="true"
              aria-label={editingTask ? t('tracker.editTask') : t('tracker.addTask')}
            >
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-lg font-bold text-ink dark:text-ink">
                  {editingTask ? t('tracker.editTask') : t('tracker.addTask')}
                </h3>
                <button
                  type="button"
                  onClick={() => setIsTaskModalOpen(false)}
                  aria-label={t('common.close', 'Close')}
                  className="w-8 h-8 rounded-full bg-surface-muted dark:bg-surface-sunk hover:bg-line dark:hover:bg-line text-ink-muted dark:text-ink-muted flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-ink dark:text-ink block">
                  {t('tracker.taskName')} *
                </label>
                <input
                  type="text"
                  autoFocus
                  value={taskTitleInput}
                  onChange={(e) => setTaskTitleInput(e.target.value)}
                  placeholder={t('tracker.taskName')}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface dark:bg-surface-sunk border border-line dark:border-line text-xs font-semibold text-ink dark:text-ink placeholder:text-[#79747E] dark:placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              <SpaceItemPicker
                spaceItems={spaceItems}
                selectedItemId={taskSpaceInput}
                onChange={setTaskSpaceInput}
              />

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsTaskModalOpen(false)}
                  className="px-4 py-2.5 rounded-full bg-surface-muted dark:bg-surface-sunk border border-line-strong dark:border-line-strong text-xs font-bold text-ink dark:text-ink hover:bg-surface-hover dark:hover:bg-surface-hover cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={!taskTitleInput.trim()}
                  className="px-6 py-2.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-xs font-bold shadow-md cursor-pointer"
                >
                  {editingTask ? t('common.save') : t('tracker.addTask')}
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Modal: Quick New Space from Time Tracker */}
      <AnimatePresence>
        {isNewSpaceModalOpen && onAddSpaceItem && (
          <div
            dir={isRtl ? 'rtl' : 'ltr'}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs text-start"
          >
            <motion.form
              onSubmit={handleCreateSpace}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FADE_TRANSITION}
              className="w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 sm:p-6 rounded-[28px] bg-white dark:bg-surface border border-line dark:border-line shadow-2xl space-y-5"
              role="dialog"
              aria-modal="true"
              aria-label={t('spaces.addSpace', 'New Space')}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: newSpaceColorInput,
                      color: getSpaceContrastColor(newSpaceColorInput),
                    }}
                  >
                    {React.createElement(getSpaceIconComponent(newSpaceIconInput), {
                      className: 'w-4.5 h-4.5',
                    })}
                  </div>
                  <h3 className="font-display text-lg font-bold text-ink dark:text-ink">
                    {t('spaces.addSpace', 'New Space')}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsNewSpaceModalOpen(false)}
                  aria-label={t('common.close', 'Close')}
                  className="w-8 h-8 rounded-full bg-surface-muted dark:bg-surface-sunk hover:bg-line dark:hover:bg-line text-ink-muted dark:text-ink-muted flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-ink dark:text-ink block">
                  {t('spaces.spaceNameLabel', 'Space Name')} *
                </label>
                <input
                  type="text"
                  autoFocus
                  value={newSpaceTitleInput}
                  onChange={(e) => setNewSpaceTitleInput(e.target.value)}
                  placeholder={t('spaces.spaceTitlePlaceholder')}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface dark:bg-surface-sunk border border-line dark:border-line text-xs font-semibold text-ink dark:text-ink placeholder:text-[#79747E] dark:placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              <div className="space-y-2">
                <span className="text-xs font-bold text-ink dark:text-ink block">
                  {t('spaces.spaceIconLabel', 'Icon')}
                </span>
                <div className="grid grid-cols-8 gap-1.5">
                  {SPACE_ICON_OPTIONS.map((opt) => {
                    const IconComp = opt.icon;
                    const isSelected = newSpaceIconInput === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          soundEngine.playPop();
                          setNewSpaceIconInput(opt.id);
                        }}
                        aria-label={opt.ariaLabel}
                        title={opt.ariaLabel}
                        className={`h-9 rounded-xl flex items-center justify-center border transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-transparent shadow-xs'
                            : 'bg-surface dark:bg-surface-sunk border-line dark:border-line text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink'
                        }`}
                        style={
                          isSelected
                            ? {
                                backgroundColor: newSpaceColorInput,
                                color: getSpaceContrastColor(newSpaceColorInput),
                              }
                            : undefined
                        }
                      >
                        <IconComp className="w-4 h-4" />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-bold text-ink dark:text-ink block">
                  {t('spaces.spaceColorLabel', 'Color')}
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  {SPACE_COLOR_SWATCHES.map((swatch) => {
                    const isSelected = newSpaceColorInput === swatch;
                    return (
                      <button
                        key={swatch}
                        type="button"
                        onClick={() => {
                          soundEngine.playPop();
                          setNewSpaceColorInput(swatch);
                        }}
                        className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                          isSelected
                            ? 'ring-2 ring-offset-2 ring-ink dark:ring-ink ring-offset-white dark:ring-offset-surface'
                            : 'hover:opacity-90'
                        }`}
                        style={{
                          backgroundColor: swatch,
                          color: getSpaceContrastColor(swatch),
                        }}
                        aria-label={swatch}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewSpaceModalOpen(false)}
                  className="px-4 py-2.5 rounded-full bg-surface-muted dark:bg-surface-sunk border border-line-strong dark:border-line-strong text-xs font-bold text-ink dark:text-ink cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={!newSpaceTitleInput.trim()}
                  className="px-6 py-2.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-xs font-bold shadow-md cursor-pointer"
                >
                  {t('spaces.createSpace', 'Add Space')}
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Modal: Manual Time Entry */}
      <AnimatePresence>
        {isManualModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FADE_TRANSITION}
              className="w-full max-w-md p-6 rounded-[28px] bg-white dark:bg-surface border border-line dark:border-line shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold text-ink dark:text-ink">
                  {t('tracker.manualEntry')}
                </h3>
                <button
                  type="button"
                  onClick={() => setIsManualModalOpen(false)}
                  aria-label={t('common.close', 'Close')}
                  className="w-8 h-8 rounded-full bg-surface-muted dark:bg-surface-sunk hover:bg-line dark:hover:bg-line text-ink-muted dark:text-ink-muted flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Space Select */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-ink dark:text-ink">
                  {t('tracker.selectSpace', 'Select Space')}
                </label>
                <select
                  value={manualSpaceId}
                  onChange={(e) => {
                    setManualSpaceId(e.target.value);
                    setManualTaskId('');
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-surface-sunk border border-line dark:border-line text-xs text-ink dark:text-ink focus:outline-none focus:ring-1 focus:ring-accent"
                >
                  <option value="">{t('tracker.noSpace', 'General (No Space)')}</option>
                  {spaceItems.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.title}
                    </option>
                  ))}
                </select>
              </div>

              {/* Task Select */}
              {tasks.filter((tk) => (manualSpaceId ? tk.spaceId === manualSpaceId : !tk.spaceId))
                .length > 0 && (
                <div className="space-y-1">
                  <label className="text-xs font-bold text-ink dark:text-ink">
                    {t('tracker.taskOptional')}
                  </label>
                  <select
                    value={manualTaskId}
                    onChange={(e) => setManualTaskId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-surface-sunk border border-line dark:border-line text-xs text-ink dark:text-ink focus:outline-none focus:ring-1 focus:ring-accent"
                  >
                    <option value="">{t('tracker.selectTask')}</option>
                    {tasks
                      .filter((tk) => (manualSpaceId ? tk.spaceId === manualSpaceId : !tk.spaceId))
                      .map((tk) => (
                        <option key={tk.id} value={tk.id}>
                          {tk.title}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {/* Date & Duration (Mins) */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-ink dark:text-ink">
                    {t('tracker.date')}
                  </label>
                  <input
                    type="date"
                    value={manualDate}
                    onChange={(e) => setManualDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-surface-sunk border border-line dark:border-line text-xs text-ink dark:text-ink focus:outline-none focus:ring-1 focus:ring-accent"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-ink dark:text-ink">
                    {t('tracker.durationMinutes')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={manualMinutes}
                    onChange={(e) => setManualMinutes(parseInt(e.target.value, 10) || 0)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-surface-sunk border border-line dark:border-line text-xs text-ink dark:text-ink focus:outline-none focus:ring-1 focus:ring-accent"
                  />
                </div>
              </div>

              {/* Note / Memo */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-ink dark:text-ink">
                  {t('tracker.description')}
                </label>
                <input
                  type="text"
                  value={manualDescription}
                  onChange={(e) => setManualDescription(e.target.value)}
                  placeholder={t('tracker.descriptionPlaceholder', 'e.g. Reviewed user feedback notes')}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-surface-sunk border border-line dark:border-line text-xs text-ink dark:text-ink focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              {/* Submit Buttons */}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsManualModalOpen(false)}
                  className="px-4 py-2.5 rounded-full bg-surface-muted dark:bg-surface-sunk border border-line-strong dark:border-line-strong text-xs font-bold text-ink dark:text-ink cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleSaveManualLog}
                  disabled={manualMinutes <= 0}
                  className="px-6 py-2.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-50 text-accent-fg text-xs font-bold shadow-md cursor-pointer"
                >
                  {t('tracker.saveEntry')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal: Edit Time Log */}
      <AnimatePresence>
        {editingLog && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FADE_TRANSITION}
              className="w-full max-w-md p-6 rounded-[28px] bg-white dark:bg-surface border border-line dark:border-line shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold text-ink dark:text-ink">
                  {t('tracker.editLog')}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingLog(null)}
                  aria-label={t('common.close', 'Close')}
                  className="w-8 h-8 rounded-full bg-surface-muted dark:bg-surface-sunk hover:bg-line dark:hover:bg-line text-ink-muted dark:text-ink-muted flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Space Select */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-ink dark:text-ink">
                  {t('tracker.selectSpace', 'Select Space')}
                </label>
                <select
                  value={editLogSpaceId}
                  onChange={(e) => {
                    setEditLogSpaceId(e.target.value);
                    setEditLogTaskId('');
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-surface-sunk border border-line dark:border-line text-xs text-ink dark:text-ink focus:outline-none focus:ring-1 focus:ring-accent"
                >
                  <option value="">{t('tracker.noSpace', 'General (No Space)')}</option>
                  {spaceItems.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.title}
                    </option>
                  ))}
                </select>
              </div>

              {/* Task Select */}
              {tasks.filter((tk) => (editLogSpaceId ? tk.spaceId === editLogSpaceId : !tk.spaceId))
                .length > 0 && (
                <div className="space-y-1">
                  <label className="text-xs font-bold text-ink dark:text-ink">
                    {t('tracker.taskOptional')}
                  </label>
                  <select
                    value={editLogTaskId}
                    onChange={(e) => setEditLogTaskId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-surface-sunk border border-line dark:border-line text-xs text-ink dark:text-ink focus:outline-none focus:ring-1 focus:ring-accent"
                  >
                    <option value="">{t('tracker.selectTask')}</option>
                    {tasks
                      .filter((tk) => (editLogSpaceId ? tk.spaceId === editLogSpaceId : !tk.spaceId))
                      .map((tk) => (
                        <option key={tk.id} value={tk.id}>
                          {tk.title}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {/* Date & Duration */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-ink dark:text-ink">
                    {t('tracker.date')}
                  </label>
                  <input
                    type="date"
                    value={editLogDate}
                    onChange={(e) => setEditLogDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-surface-sunk border border-line dark:border-line text-xs text-ink dark:text-ink focus:outline-none focus:ring-1 focus:ring-accent"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-ink dark:text-ink">
                    {t('tracker.durationMinutes')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={editLogDurationMins}
                    onChange={(e) => setEditLogDurationMins(parseInt(e.target.value, 10) || 0)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-surface-sunk border border-line dark:border-line text-xs text-ink dark:text-ink focus:outline-none focus:ring-1 focus:ring-accent"
                  />
                </div>
              </div>

              {/* Description */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-ink dark:text-ink">
                  {t('tracker.description')}
                </label>
                <input
                  type="text"
                  value={editLogDesc}
                  onChange={(e) => setEditLogDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-surface-sunk border border-line dark:border-line text-xs text-ink dark:text-ink focus:outline-none focus:ring-1 focus:ring-accent"
                />
              </div>

              {/* Submit Buttons */}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingLog(null)}
                  className="px-4 py-2.5 rounded-full bg-surface-muted dark:bg-surface-sunk border border-line-strong dark:border-line-strong text-xs font-bold text-ink dark:text-ink cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleSaveEditLog}
                  className="px-6 py-2.5 rounded-full bg-accent hover:bg-accent-hover text-accent-fg text-xs font-bold shadow-md cursor-pointer"
                >
                  {t('common.save')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal: Delete Task Confirmation */}
      <AnimatePresence>
        {taskToDelete && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FADE_TRANSITION}
              className="w-full max-w-sm p-6 rounded-[28px] bg-white dark:bg-surface border border-line dark:border-line shadow-2xl space-y-5"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-[#FEE2E2] dark:bg-[#451A1A] text-[#EF4444] dark:text-[#F2B8B5] flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h4 className="font-display text-base font-bold text-ink dark:text-ink">
                    {t('tracker.deleteTask')}
                  </h4>
                  <p className="text-xs text-ink-muted dark:text-ink-muted leading-relaxed">
                    {t('spaces.deleteTimeTaskConfirm', 'Delete this time tracker task?')}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-surface dark:bg-surface-sunk border border-line dark:border-line">
                <div className="text-xs font-bold text-ink dark:text-ink truncate">
                  {taskToDelete.title}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTaskToDelete(null)}
                  className="px-4 py-2 rounded-full bg-surface-muted dark:bg-surface-sunk border border-line-strong dark:border-line-strong text-xs font-bold text-ink dark:text-ink cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmDeleteTask(taskToDelete.id)}
                  className="px-5 py-2 rounded-full bg-[#EF4444] hover:bg-[#DC2626] text-white text-xs font-bold shadow-md flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t('common.delete')}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal: Delete Log Confirmation */}
      <AnimatePresence>
        {logToDelete && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FADE_TRANSITION}
              className="w-full max-w-sm p-6 rounded-[28px] bg-white dark:bg-surface border border-line dark:border-line shadow-2xl space-y-5"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-[#FEE2E2] dark:bg-[#451A1A] text-[#EF4444] dark:text-[#F2B8B5] flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h4 className="font-display text-base font-bold text-ink dark:text-ink">
                    {t('tracker.deleteLog')}
                  </h4>
                  <p className="text-xs text-ink-muted dark:text-ink-muted leading-relaxed">
                    {t('tracker.deleteLogConfirm')}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-surface dark:bg-surface-sunk border border-line dark:border-line space-y-1">
                <div className="text-xs font-bold text-ink dark:text-ink truncate">
                  {logToDelete.taskTitle || logToDelete.description || t('tracker.activeTimer')}
                </div>
                <div className="text-[11px] text-ink-muted dark:text-ink-muted">
                  {formatDurationReadable(logToDelete.durationSeconds)} •{' '}
                  {localizeDigits(logToDelete.date)}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLogToDelete(null)}
                  className="px-4 py-2 rounded-full bg-surface-muted dark:bg-surface-sunk border border-line-strong dark:border-line-strong text-xs font-bold text-ink dark:text-ink cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmDeleteLog(logToDelete.id)}
                  className="px-5 py-2 rounded-full bg-[#EF4444] hover:bg-[#DC2626] text-white text-xs font-bold shadow-md flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t('common.delete')}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
