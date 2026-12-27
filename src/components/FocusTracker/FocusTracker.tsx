import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Play, 
  Pause, 
  RotateCcw, 
  Zap, 
  Timer, 
  CheckCircle2, 
  Sliders, 
  Radio, 
  Award,
  Clock,
  Plus,
  Pencil,
  Trash2,
  Check,
  AlertCircle,
  ArrowLeft,
  ArrowRight
} from 'lucide-react';
import { FocusTimerMode, FocusSession, AmbientSoundType, UserPreferences, FocusTab, DEFAULT_FOCUS_TAB_ORDER, FocusTimerPreset, DEFAULT_FOCUS_PRESETS, SpaceItem, TimeTask, TimeLog, TimeTrackerLaunchRequest, ActiveFocusTimerState } from '../../types';
import { getTodayDateString, storage } from '../../utils/storage';
import { soundEngine } from '../../utils/audioSynth';
import { useI18n, getLocalizedFocusPreset } from '../../utils/i18n';
import { TimeTracker } from './TimeTracker';
import { FADE_EASE, FADE_TRANSITION, FAST_FADE, triggerCelebration, presetProps, getMotionPresets, TRANSITION } from '../../utils/motion';
import { useUiPrefs } from '../../utils/uiPrefs';
import { FloatingInput } from '../common/FloatingField';

const normalizeSavedFocusTimer = (saved: ActiveFocusTimerState | null, fallbackMode: FocusTimerMode) => {
  const defaultCustomMinutes = 20;
  const defaultDurationSeconds = 5 * 60;
  if (!saved) {
    return {
      mode: fallbackMode,
      customMinutes: defaultCustomMinutes,
      durationSeconds: defaultDurationSeconds,
      secondsRemaining: defaultDurationSeconds,
      secondsElapsed: 0,
      isRunning: false,
      runAnchor: null as number | null,
      taskName: '',
      hasActiveState: false,
    };
  }

  const { durationSeconds } = saved;
  const now = Date.now();
  const hasAnchor = typeof saved.runAnchor === 'number' && Number.isFinite(saved.runAnchor);
  const isRunning = saved.isRunning && hasAnchor;
  const runAnchor = isRunning ? (saved.runAnchor as number) : null;
  let secondsElapsed = saved.secondsElapsed;
  let secondsRemaining = saved.secondsRemaining;

  if (isRunning && runAnchor !== null) {
    if (saved.mode === 'flowmodoro') {
      secondsElapsed = Math.max(0, Math.floor((now - runAnchor) / 1000));
      secondsRemaining = 0;
    } else {
      secondsRemaining = Math.max(0, Math.ceil((runAnchor - now) / 1000));
      secondsElapsed = Math.max(0, durationSeconds - secondsRemaining);
    }
  }

  return {
    mode: saved.mode,
    customMinutes: saved.customMinutes,
    durationSeconds,
    secondsRemaining,
    secondsElapsed,
    isRunning,
    runAnchor,
    taskName: saved.taskName,
    hasActiveState:
      isRunning ||
      secondsElapsed > 0 ||
      (saved.mode !== 'flowmodoro' && secondsRemaining < durationSeconds),
  };
};

interface FocusTrackerProps {
  sessions: FocusSession[];
  onAddSession: (session: FocusSession) => void;
  activeTaskAnchor?: string;
  activeTaskDuration?: number;
  onClearTaskAnchor?: () => void;
  ambientSound: AmbientSoundType;
  ambientVolume: number;
  onUpdatePrefs: (updated: Partial<UserPreferences>) => void;
  setIsRunningToNav?: (isRunning: boolean) => void;
  focusTabOrder?: FocusTab[];
  customFocusPresets?: FocusTimerPreset[];
  spaceItems?: SpaceItem[];
  onAddSpaceItem?: (item: SpaceItem) => void;
  timeTasks?: TimeTask[];
  timeLogs?: TimeLog[];
  onUpdateTimeTasks?: (tasks: TimeTask[]) => void;
  onUpdateTimeLogs?: (logs: TimeLog[]) => void;
  timeTrackerLaunchRequest?: TimeTrackerLaunchRequest | null;
  onConsumeTimeTrackerLaunchRequest?: () => void;
}

export const FocusTracker: React.FC<FocusTrackerProps> = ({
  sessions,
  onAddSession,
  activeTaskAnchor = '',
  activeTaskDuration,
  onClearTaskAnchor,
  ambientSound,
  ambientVolume,
  onUpdatePrefs,
  setIsRunningToNav,
  focusTabOrder,
  customFocusPresets,
  spaceItems = [],
  onAddSpaceItem,
  timeTasks,
  timeLogs,
  onUpdateTimeTasks,
  onUpdateTimeLogs,
  timeTrackerLaunchRequest,
  onConsumeTimeTrackerLaunchRequest,
}) => {
  const { t, language, isRtl, localizeDigits } = useI18n();
  const { hideExtraInfo } = useUiPrefs();

  const effectiveTabOrder: FocusTab[] = (focusTabOrder && focusTabOrder.length === 2)
    ? focusTabOrder
    : DEFAULT_FOCUS_TAB_ORDER;

  const [activeTab, setActiveTab] = useState<FocusTab>(() => {
    return (focusTabOrder && focusTabOrder[0]) ? focusTabOrder[0] : 'focus';
  });

  const hasManuallySelectedTab = useRef(false);

  const presetsList: FocusTimerPreset[] = (customFocusPresets && customFocusPresets.length > 0)
    ? customFocusPresets
    : DEFAULT_FOCUS_PRESETS;

  // Preset manager modal & form state
  const [showPresetManagerModal, setShowPresetManagerModal] = useState(false);
  const [editingPreset, setEditingPreset] = useState<FocusTimerPreset | null>(null);
  const [isCreatingNewPreset, setIsCreatingNewPreset] = useState(false);
  const [presetFormLabel, setPresetFormLabel] = useState('');
  const [presetFormMinutes, setPresetFormMinutes] = useState(25);
  const [presetFormIcon, setPresetFormIcon] = useState('⚡');
  const [presetFormDesc, setPresetFormDesc] = useState('');
  const [presetFormError, setPresetFormError] = useState<string | null>(null);
  const [presetSuccessMsg, setPresetSuccessMsg] = useState<string | null>(null);
  const [presetFormStep, setPresetFormStep] = useState(0);
  const presetSuccessTimerRef = useRef<number | null>(null);

  const showPresetSuccess = (msg: string, ms = 3000) => {
    if (presetSuccessTimerRef.current !== null) {
      window.clearTimeout(presetSuccessTimerRef.current);
    }
    setPresetSuccessMsg(msg);
    presetSuccessTimerRef.current = window.setTimeout(() => {
      setPresetSuccessMsg(null);
      presetSuccessTimerRef.current = null;
    }, ms);
  };

  useEffect(() => {
    return () => {
      if (presetSuccessTimerRef.current !== null) {
        window.clearTimeout(presetSuccessTimerRef.current);
      }
    };
  }, []);

  // Dispatch modal state change when preset manager full screen view opens/closes
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('app:modal-state-change', { detail: { isOpen: showPresetManagerModal } }));
    return () => {
      window.dispatchEvent(new CustomEvent('app:modal-state-change', { detail: { isOpen: false } }));
    };
  }, [showPresetManagerModal]);

  useEffect(() => {
    if (!showPresetManagerModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isCreatingNewPreset || editingPreset) {
          setEditingPreset(null);
          setIsCreatingNewPreset(false);
          setPresetFormError(null);
        } else {
          setShowPresetManagerModal(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showPresetManagerModal, isCreatingNewPreset, editingPreset]);

  const [restoredTimer] = useState(() =>
    normalizeSavedFocusTimer(storage.getActiveFocusTimer(), presetsList[0]?.id || 'sprint_5')
  );
  const [mode, setMode] = useState<FocusTimerMode>(restoredTimer.mode);
  const [customMinutes, setCustomMinutes] = useState(restoredTimer.customMinutes);
  const [durationSeconds, setDurationSeconds] = useState(restoredTimer.durationSeconds);
  const [secondsRemaining, setSecondsRemaining] = useState(restoredTimer.secondsRemaining);
  const [secondsElapsed, setSecondsElapsed] = useState(restoredTimer.secondsElapsed);
  const [isRunning, setIsRunning] = useState(restoredTimer.isRunning);
  const [taskName, setTaskName] = useState(() => restoredTimer.taskName || activeTaskAnchor || '');
  const runAnchorRef = useRef<number | null>(restoredTimer.runAnchor);
  const restoredDurationSignalRef = useRef<string | null>(
    restoredTimer.hasActiveState ? `${activeTaskAnchor}\u0000${activeTaskDuration ?? ''}` : null
  );
  const restoredAnchorRef = useRef<string | null>(
    restoredTimer.hasActiveState ? activeTaskAnchor : null
  );

  // If focusTabOrder changes externally (e.g. from settings) and no timer is running, update default active tab
  useEffect(() => {
    if (!isRunning && !hasManuallySelectedTab.current && !activeTaskAnchor) {
      setActiveTab(effectiveTabOrder[0]);
    }
  }, [effectiveTabOrder, isRunning, activeTaskAnchor]);

  // Checkpoint Reminder State (Anti-side-quest prompt)
  const [showCheckpoint, setShowCheckpoint] = useState(false);
  const checkpointTimerRef = useRef<number | null>(null);

  // Reflection Modal after session complete
  const [showReflectionModal, setShowReflectionModal] = useState(false);
  const [completedSessionDuration, setCompletedSessionDuration] = useState(0);
  const [reflectionRating, setReflectionRating] = useState(4);
  const [reflectionNote, setReflectionNote] = useState('');

  // Dynamically map presets to modes with bilingual localized fallbacks
  const modes: { id: FocusTimerMode; label: string; minutes: number; icon: string; desc: string; rawPreset: FocusTimerPreset }[] = presetsList.map((preset) => {
    const localized = getLocalizedFocusPreset(preset, language);
    return {
      id: preset.id as FocusTimerMode,
      label: localized.label,
      minutes: preset.minutes,
      icon: preset.icon,
      desc: localized.desc,
      rawPreset: preset,
    };
  });

  const sounds: { id: AmbientSoundType; label: string; icon: string; desc: string }[] = [
    { id: 'off', label: t('focus.soundOff'), icon: '🔇', desc: t('focus.soundOffDesc') },
    { id: 'brown', label: t('focus.soundBrown'), icon: '🔊', desc: t('focus.soundBrownDesc') },
    { id: 'pink', label: t('focus.soundPink'), icon: '🌧️', desc: t('focus.soundPinkDesc') },
    { id: 'binaural_40hz', label: t('focus.soundBinaural'), icon: '🧠', desc: t('focus.soundBinauralDesc') },
    { id: 'rain_hum', label: t('focus.soundRain'), icon: '🌿', desc: t('focus.soundRainDesc') },
  ];

  // Update task name if activeTaskAnchor changes (skip the initial prop when restoring a timer)
  useEffect(() => {
    if (restoredAnchorRef.current === activeTaskAnchor) return;
    restoredAnchorRef.current = null;
    if (activeTaskAnchor) {
      setTaskName(activeTaskAnchor);
      setActiveTab('focus');
    }
  }, [activeTaskAnchor]);

  // Switch to Time Tracker tab if a launch request from Spaces arrives
  useEffect(() => {
    if (timeTrackerLaunchRequest) {
      hasManuallySelectedTab.current = true;
      setActiveTab('tracker');
    }
  }, [timeTrackerLaunchRequest]);

  // Update timer mode and duration when activeTaskDuration is provided
  useEffect(() => {
    if (activeTaskDuration && activeTaskDuration > 0) {
      const durationSignal = `${activeTaskAnchor}\u0000${activeTaskDuration}`;
      if (restoredDurationSignalRef.current === durationSignal) return;
      restoredDurationSignalRef.current = null;
      runAnchorRef.current = null;
      const matched = modes.find((m) => m.minutes === activeTaskDuration && m.id !== 'flowmodoro' && m.id !== 'custom');
      if (matched) {
        setMode(matched.id);
        const sec = matched.minutes * 60;
        setDurationSeconds(sec);
        setSecondsRemaining(sec);
        setSecondsElapsed(0);
        setIsRunning(false);
      } else {
        setMode('custom');
        setCustomMinutes(activeTaskDuration);
        const sec = activeTaskDuration * 60;
        setDurationSeconds(sec);
        setSecondsRemaining(sec);
        setSecondsElapsed(0);
        setIsRunning(false);
      }
    }
  }, [activeTaskDuration, activeTaskAnchor]);

  // Set duration when mode changes
  const handleSelectMode = (newMode: FocusTimerMode) => {
    runAnchorRef.current = null;
    setMode(newMode);
    setIsRunning(false);
    if (newMode === 'custom') {
      const sec = customMinutes * 60;
      setDurationSeconds(sec);
      setSecondsRemaining(sec);
      setSecondsElapsed(0);
    } else {
      const selected = modes.find((m) => m.id === newMode);
      if (selected) {
        if (selected.minutes === 0 || selected.id === 'flowmodoro') {
          setDurationSeconds(0);
          setSecondsRemaining(0);
          setSecondsElapsed(0);
        } else {
          const sec = selected.minutes * 60;
          setDurationSeconds(sec);
          setSecondsRemaining(sec);
          setSecondsElapsed(0);
        }
      }
    }
    soundEngine.playPop();
  };

  // Preset Management Handlers
  const handleOpenAddPreset = () => {
    soundEngine.playPop();
    setEditingPreset(null);
    setIsCreatingNewPreset(true);
    setPresetFormStep(0);
    setPresetFormLabel('');
    setPresetFormMinutes(25);
    setPresetFormIcon('🎯');
    setPresetFormDesc('');
    setPresetFormError(null);
  };

  const handleOpenEditPreset = (preset: FocusTimerPreset) => {
    soundEngine.playPop();
    const localized = getLocalizedFocusPreset(preset, language);
    setEditingPreset(preset);
    setIsCreatingNewPreset(false);
    setPresetFormStep(0);
    setPresetFormLabel(localized.label);
    setPresetFormMinutes(preset.minutes);
    setPresetFormIcon(preset.icon || '⏱️');
    setPresetFormDesc(localized.desc);
    setPresetFormError(null);
  };

  const handleCancelPresetForm = () => {
    soundEngine.playPop();
    setEditingPreset(null);
    setIsCreatingNewPreset(false);
    setPresetFormStep(0);
    setPresetFormError(null);
  };

  const handleSavePresetForm = () => {
    const cleanLabel = presetFormLabel.trim();
    if (!cleanLabel) {
      setPresetFormError(t('focus.presetNameRequired', 'Please enter a preset name.'));
      return;
    }
    const cleanMins = Math.max(0, Math.min(360, Number(presetFormMinutes) || 0));
    const cleanIcon = presetFormIcon.trim() || '⏱️';
    const cleanDesc = presetFormDesc.trim() || undefined;

    let updatedList: FocusTimerPreset[];
    if (isCreatingNewPreset) {
      const newPreset: FocusTimerPreset = {
        id: `preset_${Date.now()}`,
        label: cleanLabel,
        minutes: cleanMins,
        icon: cleanIcon,
        desc: cleanDesc,
      };
      updatedList = [...presetsList, newPreset];
    } else if (editingPreset) {
      updatedList = presetsList.map((p) =>
        p.id === editingPreset.id
          ? {
              ...p,
              label: cleanLabel,
              minutes: cleanMins,
              icon: cleanIcon,
              desc: cleanDesc,
            }
          : p
      );
    } else {
      return;
    }

    soundEngine.playGentleChime();
    onUpdatePrefs({ customFocusPresets: updatedList });
    showPresetSuccess(t('focus.presetSaved', 'Preset saved successfully!'));
    setEditingPreset(null);
    setIsCreatingNewPreset(false);
    setPresetFormError(null);
  };

  const handleDeletePreset = (presetId: string) => {
    if (presetsList.length <= 1) {
      setPresetFormError(t('focus.presetKeepOneError', 'At least one preset must be kept.'));
      return;
    }
    soundEngine.playPop();
    const updatedList = presetsList.filter((p) => p.id !== presetId);
    onUpdatePrefs({ customFocusPresets: updatedList });
    if (mode === presetId) {
      const fallback = updatedList[0];
      handleSelectMode(fallback.id as FocusTimerMode);
    }
    showPresetSuccess(t('focus.presetRemoved', 'Preset removed.'));
    if (editingPreset?.id === presetId) {
      setEditingPreset(null);
      setIsCreatingNewPreset(false);
    }
  };

  const handleResetPresets = () => {
    soundEngine.playPop();
    onUpdatePrefs({ customFocusPresets: DEFAULT_FOCUS_PRESETS });
    showPresetSuccess(t('focus.presetsRestored', 'Presets restored to defaults.'));
    setEditingPreset(null);
    setIsCreatingNewPreset(false);
    setPresetFormError(null);
  };

  const handleCustomMinutesChange = (newMins: number) => {
    const clamped = Math.max(1, Math.min(180, newMins));
    setCustomMinutes(clamped);
    if (mode === 'custom' && !isRunning) {
      const sec = clamped * 60;
      setDurationSeconds(sec);
      setSecondsRemaining(sec);
      setSecondsElapsed(0);
    }
  };

  // Timer tick: derive display from absolute wall-clock anchor so throttled tabs don't drift
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    const syncFromAnchor = () => {
      const anchor = runAnchorRef.current;
      if (anchor === null) return;
      const now = Date.now();
      if (mode === 'flowmodoro') {
        setSecondsElapsed(Math.max(0, Math.floor((now - anchor) / 1000)));
      } else {
        const remaining = Math.max(0, Math.ceil((anchor - now) / 1000));
        setSecondsRemaining(remaining);
        setSecondsElapsed(Math.max(0, durationSeconds - remaining));
      }
    };

    if (isRunning) {
      syncFromAnchor();
      interval = setInterval(syncFromAnchor, 250);
    }

    if (setIsRunningToNav) {
      setIsRunningToNav(isRunning);
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isRunning, mode, durationSeconds]);

  // Persist active/paused timer state across remounts and reloads
  useEffect(() => {
    const isActive =
      isRunning ||
      secondsElapsed > 0 ||
      (mode !== 'flowmodoro' && secondsRemaining < durationSeconds);
    if (isActive) {
      storage.saveActiveFocusTimer({
        mode,
        customMinutes,
        durationSeconds,
        secondsRemaining,
        secondsElapsed,
        isRunning,
        runAnchor: isRunning ? runAnchorRef.current ?? undefined : undefined,
        taskName,
      });
    } else {
      storage.saveActiveFocusTimer(null);
    }
  }, [mode, customMinutes, durationSeconds, secondsRemaining, secondsElapsed, isRunning, taskName]);

  // Countdown completion
  useEffect(() => {
    if (isRunning && mode !== 'flowmodoro' && secondsRemaining <= 0) {
      handleSessionComplete();
    }
  }, [isRunning, mode, secondsRemaining]);

  // Optional 10-minute check-in for side quests (cancelled on pause/unmount)
  useEffect(() => {
    if (!isRunning) return;
    checkpointTimerRef.current = window.setTimeout(() => {
      setShowCheckpoint(true);
      soundEngine.playGentleChime();
    }, 10 * 60 * 1000);
    return () => {
      if (checkpointTimerRef.current) clearTimeout(checkpointTimerRef.current);
      checkpointTimerRef.current = null;
    };
  }, [isRunning]);

  // Ambient sound sync
  useEffect(() => {
    if (isRunning && ambientSound !== 'off') {
      soundEngine.setVolume(ambientVolume);
      soundEngine.playAmbient(ambientSound);
    } else {
      soundEngine.stopAmbient();
    }
    return () => {
      soundEngine.stopAmbient();
    };
  }, [isRunning, ambientSound, ambientVolume]);

  const handleTogglePlay = () => {
    soundEngine.playPop();
    const now = Date.now();
    if (!isRunning) {
      if (mode === 'flowmodoro') {
        runAnchorRef.current = now - secondsElapsed * 1000;
      } else {
        runAnchorRef.current = now + secondsRemaining * 1000;
      }
      setIsRunning(true);
    } else {
      const anchor = runAnchorRef.current;
      if (anchor !== null) {
        if (mode === 'flowmodoro') {
          setSecondsElapsed(Math.max(0, Math.floor((now - anchor) / 1000)));
        } else {
          const remaining = Math.max(0, Math.ceil((anchor - now) / 1000));
          setSecondsRemaining(remaining);
          setSecondsElapsed(Math.max(0, durationSeconds - remaining));
        }
      }
      runAnchorRef.current = null;
      setIsRunning(false);
    }
  };

  const handleReset = () => {
    soundEngine.playPop();
    runAnchorRef.current = null;
    setIsRunning(false);
    if (mode === 'flowmodoro') {
      setSecondsElapsed(0);
    } else {
      setSecondsRemaining(durationSeconds);
      setSecondsElapsed(0);
    }
    storage.saveActiveFocusTimer(null);
  };

  const handleSessionComplete = () => {
    setIsRunning(false);
    runAnchorRef.current = null;
    soundEngine.playGentleChime();
    triggerCelebration({
      particleCount: 50,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#7e57c2', '#9c27b0', '#ffb74d', '#4caf50']
    });

    const totalSeconds = mode === 'flowmodoro' ? secondsElapsed : durationSeconds;
    setCompletedSessionDuration(totalSeconds);
    if (mode === 'flowmodoro') {
      setSecondsElapsed(0);
    } else {
      setSecondsRemaining(durationSeconds);
      setSecondsElapsed(0);
    }
    storage.saveActiveFocusTimer(null);
    setShowReflectionModal(true);
  };

  const handleSaveReflection = () => {
    const newSession: FocusSession = {
      id: `fs-${Date.now()}`,
      timestamp: Date.now(),
      date: getTodayDateString(),
      durationSeconds: completedSessionDuration,
      mode,
      taskTitle: taskName.trim() || t('focus.defaultTaskLabel', 'Focus'),
      category: 'Focus',
      moodRating: reflectionRating,
      notes: reflectionNote.trim() || undefined,
    };

    onAddSession(newSession);
    setShowReflectionModal(false);
    setReflectionNote('');
    handleReset();
    if (onClearTaskAnchor) onClearTaskAnchor();
  };

  // Format MM:SS
  const formatTime = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    const str = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    return localizeDigits(str);
  };

  // Progress percentage
  const progressPct =
    mode === 'flowmodoro'
      ? Math.min(100, (secondsElapsed / 1800) * 100) // visual pulse
      : durationSeconds > 0
      ? ((durationSeconds - secondsRemaining) / durationSeconds) * 100
      : 0;

  // Stats today
  const today = getTodayDateString();
  const todaySessions = sessions.filter((s) => s.date === today);
  const totalFocusSecondsToday = todaySessions.reduce((acc, s) => acc + s.durationSeconds, 0);
  const totalFocusMinutesToday = Math.round(totalFocusSecondsToday / 60);

  return (
    <div className="w-full max-w-5xl mx-auto px-4 pb-20 space-y-6">
      
      {/* Top Panel: Focus / Tracker Toggle */}
      <div className="flex items-center justify-center pt-1">
        <div className="inline-flex items-center bg-surface-muted dark:bg-surface p-1.5 rounded-2xl border border-line dark:border-line shadow-xs">
          {effectiveTabOrder.map((tabId) => {
            const isFocus = tabId === 'focus';
            const Icon = isFocus ? Timer : Clock;
            const label = isFocus ? t('timer.tabFocus') : t('timer.tabTracker');
            const isCurrent = activeTab === tabId;

            return (
              <button
                key={tabId}
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  hasManuallySelectedTab.current = true;
                  setActiveTab(tabId);
                }}
                className={`relative px-5 sm:px-6 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 cursor-pointer ${
                  isCurrent
                    ? 'bg-accent text-accent-fg shadow-xs'
                    : 'text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {activeTab === 'tracker' ? (
        <TimeTracker
          setIsRunningToNav={setIsRunningToNav}
          spaceItems={spaceItems}
          onAddSpaceItem={onAddSpaceItem}
          tasks={timeTasks}
          timeLogs={timeLogs}
          onUpdateTasks={onUpdateTimeTasks}
          onUpdateLogs={onUpdateTimeLogs}
          launchRequest={timeTrackerLaunchRequest}
          onConsumeLaunchRequest={onConsumeTimeTrackerLaunchRequest}
        />
      ) : (
        <>
          {/* Visual Timer Hero Container */}
          <div className="p-6 sm:p-8 rounded-card bg-surface-raised dark:bg-surface border border-line dark:border-line shadow-xs relative overflow-hidden">
        
        {/* Calm Static Ambient Tint when running (zero looping motion) */}
        {isRunning && (
          <div
            className="absolute -top-20 -start-20 w-96 h-96 rounded-full bg-gradient-to-br from-accent to-accent-deep blur-3xl opacity-20 pointer-events-none -z-0"
          />
        )}

        <div className="relative z-10 w-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
          
          {/* Left Column (Desktop): Presets, Focus Modes & Custom Duration */}
          <div className="lg:col-span-6 space-y-4 flex flex-col justify-center order-2 lg:order-1">
            <div className="flex items-center justify-between px-1 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-ink-muted dark:text-ink-muted uppercase tracking-wider">
                  {t('focus.presetsAndModes')}
                </span>
                <button
                  type="button"
                  id="btn-focus-manage-presets"
                  onClick={() => {
                    soundEngine.playPop();
                    setShowPresetManagerModal(true);
                  }}
                  className="px-2.5 py-1 rounded-xl bg-surface-muted dark:bg-surface-sunk hover:bg-surface-hover dark:hover:bg-surface-hover text-accent-text dark:text-accent text-xs font-bold flex items-center gap-1.5 border border-line dark:border-line transition-colors duration-150 ease-out cursor-pointer shadow-2xs"
                  title={t('focus.managePresets', 'Manage Presets')}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>{t('focus.managePresets', 'Manage Presets')}</span>
                </button>
              </div>
              {!hideExtraInfo && (
                <div className="text-xs font-bold text-accent-text dark:text-accent">
                  {modes.find((m) => m.id === mode)?.desc || ''}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 w-full">
              {modes.map((m) => (
                <button
                  key={m.id}
                  onClick={() => handleSelectMode(m.id)}
                  className={`p-3 rounded-2xl text-xs font-bold transition flex flex-col items-center justify-between text-center min-h-[96px] gap-1.5 ${
                    mode === m.id
                      ? 'bg-accent text-accent-fg shadow-md border border-accent'
                      : 'bg-surface-muted dark:bg-surface-sunk hover:bg-accent-tint text-ink-muted dark:text-ink-muted border border-line dark:border-line'
                  }`}
                >
                  <span className="text-base" aria-hidden="true">{m.icon}</span>
                  <span className="leading-tight text-center">{m.label}</span>
                  {m.minutes > 0 ? (
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                      mode === m.id
                        ? 'bg-accent-fg/15 text-accent-fg'
                        : 'bg-surface-raised/80 dark:bg-surface-hover text-ink dark:text-ink border border-line dark:border-line-strong'
                    }`}>
                      {localizeDigits(m.minutes)}{t('focus.minsUnit')}
                    </span>
                  ) : (
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                      mode === m.id
                        ? 'bg-accent-fg/15 text-accent-fg'
                        : 'bg-surface-raised/80 dark:bg-surface-hover text-ink dark:text-ink border border-line dark:border-line-strong'
                    }`}>
                      {m.id === 'flowmodoro' ? t('focus.modeFlow') : t('focus.modeCustom')}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Custom Duration Controller (Active when Custom mode selected) */}
            <AnimatePresence initial={false}>
            {mode === 'custom' && (
              <motion.div
                key="custom-duration"
                {...presetProps('fadeUp')}
                className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3.5 rounded-2xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line w-full"
              >
                {/* Quick preset values */}
                <div className="flex items-center justify-center flex-wrap gap-1.5">
                  <span className="text-xs font-bold text-ink-muted dark:text-ink-muted me-1">
                    {t('focus.quick')}
                  </span>
                  {[10, 20, 30, 45, 60, 90].map((preset) => (
                    <button
                      key={preset}
                      onClick={() => {
                        soundEngine.playPop();
                        handleCustomMinutesChange(preset);
                      }}
                      className={`px-2.5 py-1 rounded-xl text-xs font-bold transition ${
                        customMinutes === preset
                          ? 'bg-accent text-accent-fg shadow-xs'
                          : 'bg-surface dark:bg-surface-hover text-ink-muted dark:text-ink-muted hover:bg-accent-tint'
                      }`}
                    >
                      {localizeDigits(preset)}{t('focus.minsUnit')}
                    </button>
                  ))}
                </div>

                {/* Stepper & manual input */}
                <div className="flex items-center justify-center gap-1.5">
                  <span className="text-xs font-bold text-ink-muted dark:text-ink-muted me-1">
                    {t('focus.duration')}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      handleCustomMinutesChange(customMinutes - 5);
                    }}
                    className="w-8 h-8 rounded-xl bg-surface dark:bg-surface-hover text-xs font-bold flex items-center justify-center hover:bg-accent-tint text-ink dark:text-ink border border-line dark:border-line"
                    title="-5"
                  >
                    -5
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={customMinutes}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (!isNaN(val)) handleCustomMinutesChange(val);
                    }}
                    className="w-14 text-center px-1.5 py-1 rounded-xl bg-surface dark:bg-surface-hover text-xs font-bold text-ink dark:text-ink border border-line dark:border-line focus:outline-none focus:ring-1 focus:ring-accent"
                  />
                  <span className="text-xs text-ink-muted dark:text-ink-muted font-semibold">{t('focus.minsUnit')}</span>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      handleCustomMinutesChange(customMinutes + 5);
                    }}
                    className="w-8 h-8 rounded-xl bg-surface dark:bg-surface-hover text-xs font-bold flex items-center justify-center hover:bg-accent-tint text-ink dark:text-ink border border-line dark:border-line"
                    title="+5"
                  >
                    +5
                  </button>
                </div>
              </motion.div>
            )}
            </AnimatePresence>
          </div>

          {/* Right Column (Desktop): Task Anchor, Timer Gauge Circle & Controls */}
          <div className="lg:col-span-6 flex flex-col items-center justify-center space-y-5 sm:space-y-6 order-1 lg:order-2">
            
            {/* Current Task Anchor Input */}
            <div className="w-full max-w-sm">
              <FloatingInput
                type="text"
                centerLabel
                label={t('focus.anchorTaskLabel', 'Task Anchor')}
                value={taskName}
                onChange={(e) => setTaskName(e.target.value)}
                placeholder={t('focus.anchorTaskPlaceholder')}
                inputClassName="text-center font-semibold py-2.5 min-h-[44px]"
              />
            </div>

            {/* Large Visual Liquid Gauge */}
            <div className="relative w-64 h-64 sm:w-72 sm:h-72 flex items-center justify-center">
              
              {/* Circular SVG Gauge */}
              <svg className="w-full h-full -rotate-90 transform" viewBox="0 0 100 100">
                {/* Background track */}
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  className="text-line dark:text-line"
                  strokeWidth="6"
                  stroke="currentColor"
                  fill="transparent"
                />
                {/* Active animated stroke */}
                <motion.circle
                  cx="50"
                  cy="50"
                  r="42"
                  strokeWidth="6"
                  strokeDasharray={263.89}
                  initial={false}
                  animate={{ strokeDashoffset: 263.89 - (263.89 * progressPct) / 100 }}
                  strokeLinecap="round"
                  className="text-accent"
                  stroke="currentColor"
                  fill="transparent"
                  transition={
                    getMotionPresets().reduced
                      ? TRANSITION.none
                      : isRunning
                      ? TRANSITION.tick
                      : TRANSITION.progress
                  }
                />
              </svg>

              {/* Time & State readout inside circle */}
              <div className="absolute flex flex-col items-center justify-center text-center">
                <div className="font-display font-black text-4xl sm:text-5xl text-ink dark:text-ink tracking-tight">
                  {mode === 'flowmodoro' ? formatTime(secondsElapsed) : formatTime(secondsRemaining)}
                </div>

                <div className="text-xs font-bold text-ink-muted dark:text-ink-muted mt-1 flex items-center gap-1">
                  <span>{isRunning ? `🔥 ${t('focus.flowActive')}` : `⏸️ ${t('focus.paused')}`}</span>
                </div>

                {taskName && (
                  <div className="text-xs font-semibold text-accent-text dark:text-accent mt-1 max-w-[170px] truncate">
                    "{taskName}"
                  </div>
                )}
              </div>

            </div>

            {/* Primary Controls */}
            <div className="flex items-center gap-4">
              <button
                aria-label={t('focus.reset')}
                onClick={handleReset}
                className="w-12 h-12 rounded-2xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line text-ink-muted dark:text-ink-muted hover:bg-surface-hover dark:hover:bg-surface-hover flex items-center justify-center shadow-xs transition-colors duration-150 ease-out cursor-pointer"
                title={t('focus.reset')}
              >
                <RotateCcw className="w-5 h-5" />
              </button>

              <button
                onClick={handleTogglePlay}
                className="px-8 py-3.5 rounded-full press bg-accent hover:bg-accent-hover text-accent-fg font-display font-bold text-base sm:text-lg shadow-md transition-colors duration-150 ease-out flex items-center gap-2.5 cursor-pointer"
              >
                {isRunning ? (
                  <>
                    <Pause className="w-5 h-5 fill-current" />
                    <span>{t('focus.pause')}</span>
                  </>
                ) : (
                  <>
                    <Play className="w-5 h-5 fill-current" />
                    <span>{secondsElapsed > 0 ? t('focus.resume') : t('focus.start')}</span>
                  </>
                )}
              </button>

              {/* Quick finish / Complete session early button */}
              {(isRunning || secondsElapsed > 30) && (
                <button
                  aria-label={t('focus.finish')}
                  onClick={handleSessionComplete}
                  className="press w-12 h-12 rounded-2xl bg-accent-tint dark:bg-surface-muted hover:bg-accent-tint-done dark:hover:bg-accent-tint-hover border border-accent/50 text-accent-text-strong dark:text-accent flex items-center justify-center shadow-xs transition-colors duration-150 ease-out cursor-pointer"
                  title={t('focus.finish')}
                >
                  <CheckCircle2 className="w-5 h-5" />
                </button>
              )}
            </div>

          </div>

        </div>

      </div>

      {/* Ambient Sound Synthesizer Card */}
      <div className="p-5 rounded-card bg-surface-raised dark:bg-surface border border-line dark:border-line space-y-4">
        <div className="flex items-center gap-2">
          <Radio className="w-4 h-4 text-accent" />
          <h3 className="font-display text-sm font-bold text-ink dark:text-ink">
            {t('focus.synthTitle')}
          </h3>
        </div>

        {/* Ambient Noise Option Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {sounds.map((snd) => (
            <button
              key={snd.id}
              onClick={() => {
                onUpdatePrefs({ ambientSound: snd.id });
                if (isRunning) {
                  soundEngine.playAmbient(snd.id);
                }
                soundEngine.playPop();
              }}
              className={`p-2.5 rounded-2xl border text-start transition flex flex-col justify-between ${
                ambientSound === snd.id
                  ? 'bg-accent-tint dark:bg-accent-tint border-accent text-accent-text-strong dark:text-accent font-bold shadow-xs'
                  : 'bg-surface-raised dark:bg-surface-sunk border-line dark:border-line text-ink-muted dark:text-ink-muted hover:bg-surface-muted'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-base" aria-hidden="true">{snd.icon}</span>
                {ambientSound === snd.id && isRunning && (
                  <span className="w-2 h-2 rounded-full bg-accent" />
                )}
              </div>
              <div className="text-xs font-bold truncate">{snd.label}</div>
              {!hideExtraInfo && (
                <div className="text-xs text-ink-muted dark:text-ink-muted line-clamp-1">
                  {snd.desc}
                </div>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Focus Daily Summary & History */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        
        {/* Minutes Today */}
        <div className="p-4 rounded-2xl bg-surface-raised dark:bg-surface border border-line dark:border-line flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent flex items-center justify-center font-bold">
            <Zap className="w-5 h-5 fill-current" />
          </div>
          <div>
            <div className="text-xs text-ink-muted dark:text-ink-muted font-medium">
              {t('focus.focusTimeToday')}
            </div>
            <div className="font-display text-lg font-bold text-ink dark:text-ink">
              {localizeDigits(totalFocusMinutesToday)} {t('focus.minsUnit')}
            </div>
          </div>
        </div>

        {/* Sessions Completed */}
        <div className="p-4 rounded-2xl bg-surface-raised dark:bg-surface border border-line dark:border-line flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent-tint dark:bg-accent-tint text-accent-text dark:text-accent flex items-center justify-center font-bold">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-ink-muted dark:text-ink-muted font-medium">
              {t('focus.completedSprints')}
            </div>
            <div className="font-display text-lg font-bold text-ink dark:text-ink">
              {localizeDigits(todaySessions.length)} {t('focus.sessionsUnit')}
            </div>
          </div>
        </div>

      </div>

      {/* Gentle Non-Shaming Checkpoint Modal */}
      <AnimatePresence>
        {showCheckpoint && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div aria-hidden="true" {...presetProps('backdrop')} className="absolute inset-0 -z-10 bg-black/40 backdrop-blur-xs" />
            <motion.div
              {...presetProps('dialog')}
              className="w-full max-w-md p-6 rounded-card bg-surface-raised dark:bg-surface border border-line dark:border-line shadow-2xl text-center space-y-4"
            >
              <span className="text-3xl" aria-hidden="true">⚓</span>
              <h3 className="font-display text-base font-bold text-ink dark:text-ink">
                {t('focus.checkpointTitle')}
              </h3>
              <p className="text-xs text-ink-muted dark:text-ink-muted leading-relaxed font-medium">
                {t('focus.checkpointBody').replace('{task}', taskName || t('focus.defaultTaskPrompt', 'your focus task'))}
                {!hideExtraInfo && (
                  <>
                    <br />
                    <span className="italic text-accent-text dark:text-accent">
                      {t('focus.checkpointSub')}
                    </span>
                  </>
                )}
              </p>

              <div className="flex justify-center gap-2 pt-2">
                <button
                  onClick={() => {
                    setShowCheckpoint(false);
                    soundEngine.playPop();
                  }}
                  className="px-5 py-2.5 rounded-full bg-surface-muted dark:bg-surface-sunk text-xs font-bold text-ink-muted dark:text-ink-muted hover:bg-accent-tint"
                >
                  {t('focus.onTrack')}
                </button>
                <button
                  onClick={() => {
                    setShowCheckpoint(false);
                    soundEngine.playGentleChime();
                  }}
                  className="px-6 py-2.5 rounded-full press bg-accent hover:bg-accent-hover text-accent-fg text-xs font-bold shadow-md"
                >
                  {t('focus.reanchor')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Post-Session Reflection Modal */}
      <AnimatePresence>
        {showReflectionModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div aria-hidden="true" {...presetProps('backdrop')} className="absolute inset-0 -z-10 bg-black/40 backdrop-blur-xs" />
            <motion.div
              {...presetProps('dialog')}
              className="w-full max-w-md p-6 rounded-card bg-surface-raised dark:bg-surface border border-line dark:border-line shadow-2xl space-y-4"
            >
              <div className="text-center space-y-1">
                <span className="text-3xl" aria-hidden="true">🎉</span>
                <h3 className="font-display text-lg font-bold text-ink dark:text-ink">
                  {t('focus.sessionCompleted')}
                </h3>
                <p className="text-xs text-ink-muted dark:text-ink-muted font-medium">
                  {t('focus.focusedFor')
                    .replace('{mins}', localizeDigits(Math.round(completedSessionDuration / 60)))
                    .replace('{task}', taskName || t('focus.defaultTaskLabel', 'Focus'))}
                </p>
              </div>

              {/* Mood / Flow Rating */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-ink dark:text-ink text-center">
                  {t('focus.reflectionPrompt')}
                </label>
                <div className="flex justify-center gap-2">
                  {[
                    { rating: 1, label: t('focus.rate1', '😫 Hard/Foggy') },
                    { rating: 2, label: t('focus.rate2', '😐 Okay') },
                    { rating: 3, label: t('focus.rate3', '🙂 Good') },
                    { rating: 4, label: t('focus.rate4', '⚡ Flowing') },
                    { rating: 5, label: t('focus.rate5', '🚀 Hyperfocus') },
                  ].map((r) => (
                    <button
                      key={r.rating}
                      onClick={() => setReflectionRating(r.rating)}
                      className={`p-2 rounded-xl text-xs transition flex flex-col items-center ${
                        reflectionRating === r.rating
                          ? 'bg-accent text-accent-fg font-bold shadow-xs'
                          : 'bg-surface-muted dark:bg-surface-sunk text-ink-muted dark:text-ink-muted'
                      }`}
                    >
                      <span>{r.label.split(' ')[0]}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick Win Note */}
              <div className="pt-1">
                <FloatingInput
                  type="text"
                  label={t('focus.winPrompt')}
                  value={reflectionNote}
                  onChange={(e) => setReflectionNote(e.target.value)}
                  placeholder={t('focus.winPlaceholder')}
                />
              </div>

              {/* Save */}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={handleSaveReflection}
                  className="w-full py-2.5 rounded-full press bg-accent hover:bg-accent-hover text-accent-fg font-bold text-xs shadow-md"
                >
                  {t('focus.saveWin')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Preset Manager Full-Screen View */}
      <AnimatePresence>
        {showPresetManagerModal && (
          <motion.div
            dir={isRtl ? 'rtl' : 'ltr'}
            {...presetProps('fullscreen')}
            className="fixed inset-0 z-50 bg-canvas dark:bg-canvas flex flex-col overflow-hidden"
          >
            {/* Top Navigation Bar */}
            <header className="h-16 sm:h-20 bg-surface-raised/95 dark:bg-surface/95 backdrop-blur-xs border-b border-line dark:border-line px-4 sm:px-8 flex items-center justify-between shrink-0 shadow-xs z-10">
              <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                <button
                  type="button"
                  id="btn-back-to-focus-timer"
                  onClick={() => {
                    if (isCreatingNewPreset || editingPreset) {
                      handleCancelPresetForm();
                    } else {
                      soundEngine.playPop();
                      setShowPresetManagerModal(false);
                      setEditingPreset(null);
                      setIsCreatingNewPreset(false);
                      setPresetFormError(null);
                    }
                  }}
                  className="flex items-center gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-2xl bg-surface-muted dark:bg-surface-sunk hover:bg-accent-tint-hover dark:hover:bg-surface-hover text-accent-text dark:text-accent font-bold text-xs sm:text-sm transition-colors duration-150 ease-out cursor-pointer shadow-xs shrink-0"
                >
                  <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
                  <span>
                    {(isCreatingNewPreset || editingPreset)
                      ? t('focus.backToPresets', 'Back to Presets')
                      : t('focus.backToTimer', 'Back to Focus Timer')}
                  </span>
                </button>

                <div className="hidden md:flex items-center gap-2.5 border-s border-line dark:border-line ps-3.5 min-w-0">
                  <div className="w-9 h-9 rounded-2xl bg-accent-tint dark:bg-accent-tint text-accent-text dark:text-accent flex items-center justify-center shadow-xs shrink-0">
                    <Sliders className="w-4.5 h-4.5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-ink dark:text-ink font-display truncate">
                      {t('focus.presetsTitle', 'Focus Timer Presets')}
                    </h2>
                    {!hideExtraInfo && (
                      <p className="text-xs text-ink-muted dark:text-ink-muted truncate">
                        {t('focus.managePresetsSub', 'Customize timer durations, emoji icons, and focus modes')}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Header Right Actions */}
              {!isCreatingNewPreset && !editingPreset && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleResetPresets}
                    className="px-3 sm:px-3.5 py-2 sm:py-2.5 rounded-xl bg-surface-muted dark:bg-surface-sunk hover:bg-surface-hover dark:hover:bg-surface-hover text-accent-text dark:text-accent text-xs sm:text-sm font-bold border border-line dark:border-line flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer shadow-xs"
                    title={t('focus.resetPresets', 'Reset to Defaults')}
                    aria-label={t('focus.resetPresets', 'Reset Defaults')}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{t('focus.resetPresets', 'Reset Defaults')}</span>
                  </button>

                  <button
                    type="button"
                    id="btn-add-new-preset-header"
                    onClick={handleOpenAddPreset}
                    className="px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl press bg-accent hover:bg-accent-hover text-accent-fg text-xs sm:text-sm font-bold shadow-xs flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    <span>{t('focus.addPreset', 'Add Preset')}</span>
                  </button>
                </div>
              )}
            </header>

            {/* Scrollable Full-Screen Content */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
              <div className="max-w-5xl mx-auto space-y-6">

                {/* Success feedback toast */}
                <AnimatePresence>
                  {presetSuccessMsg && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={FAST_FADE}
                      className="p-3.5 rounded-2xl bg-success-soft border border-success-border text-sm font-bold text-success flex items-center gap-2.5 shadow-sm"
                    >
                      <Check className="w-4 h-4 text-success shrink-0" />
                      <span>{presetSuccessMsg}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Error feedback toast */}
                <AnimatePresence>
                  {presetFormError && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={FAST_FADE}
                      className="p-3.5 rounded-2xl bg-danger-soft border border-danger-border text-sm font-bold text-danger flex items-center gap-2.5 shadow-sm"
                    >
                      <AlertCircle className="w-4 h-4 text-danger shrink-0" />
                      <span>{presetFormError}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* View 1: Form View when Creating or Editing */}
                {(isCreatingNewPreset || editingPreset) ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (presetFormStep < 3) {
                        if (presetFormStep === 0 && !presetFormLabel.trim()) {
                          setPresetFormError(t('focus.presetNameRequired', 'Please enter a preset name.'));
                          return;
                        }
                        setPresetFormError(null);
                        soundEngine.playPop();
                        setPresetFormStep((s) => s + 1);
                        return;
                      }
                      handleSavePresetForm();
                    }}
                    className="bg-surface-raised dark:bg-surface rounded-3xl p-5 sm:p-8 shadow-sm border border-line dark:border-line space-y-6"
                  >
                    <div className="flex items-center justify-between gap-3 pb-4 border-b border-line dark:border-line flex-wrap">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-accent-tint dark:bg-accent-tint text-accent-text dark:text-accent flex items-center justify-center text-lg shrink-0">
                          {presetFormIcon || '⏱️'}
                        </div>
                        <h3 className="font-bold text-base sm:text-lg text-ink dark:text-ink font-display">
                          {isCreatingNewPreset
                            ? t('focus.createPresetTitle', 'Create New Focus Preset')
                            : `${t('focus.editPresetTitle', 'Edit Preset')}${presetFormLabel ? `: ${presetFormLabel}` : ''}`}
                        </h3>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8">
                      {/* Left: Step-by-Step Form Controls */}
                      <div className="lg:col-span-7 flex flex-col justify-between space-y-5">
                        <div>
                          <AnimatePresence mode="wait">
                            {presetFormStep === 0 && (
                              <motion.div
                                key="focus-preset-step-0"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={FAST_FADE}
                                className="space-y-3"
                              >
                                <FloatingInput
                                  type="text"
                                  label={`${t('focus.presetName', 'Preset Name')} *`}
                                  value={presetFormLabel}
                                  onChange={(e) => {
                                    setPresetFormLabel(e.target.value);
                                    if (presetFormError) setPresetFormError(null);
                                  }}
                                  placeholder={t('focus.presetNamePlaceholder', 'e.g. Ultra Deep Work, Power Nap...')}
                                  inputClassName="font-semibold"
                                  required
                                  autoFocus
                                />
                                {presetFormError && (
                                  <p className="text-xs font-semibold text-danger">
                                    {presetFormError}
                                  </p>
                                )}
                              </motion.div>
                            )}

                            {presetFormStep === 1 && (
                              <motion.div
                                key="focus-preset-step-1"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={FAST_FADE}
                                className="space-y-3"
                              >
                                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
                                  <FloatingInput
                                    type="number"
                                    min={0}
                                    max={360}
                                    label={`${t('focus.presetMinutes', 'Duration (Minutes, 0 for Flowmodoro)')} *`}
                                    value={presetFormMinutes}
                                    onChange={(e) => setPresetFormMinutes(Math.max(0, parseInt(e.target.value, 10) || 0))}
                                    containerClassName="w-full sm:w-64 shrink-0"
                                    inputClassName="text-base font-mono text-center font-bold"
                                    required
                                    autoFocus
                                  />
                                  <span className="text-xs sm:text-sm text-ink-muted dark:text-ink-muted font-medium">
                                    {presetFormMinutes === 0
                                      ? `🚀 ${t('focus.flowCountdownNote', 'Open-ended count-up flowmodoro')}`
                                      : t('focus.minsCountdownNote', '{mins} minutes countdown timer').replace(
                                          '{mins}',
                                          localizeDigits(presetFormMinutes)
                                        )}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {[5, 15, 20, 25, 45, 60, 90, 0].map((mins) => (
                                    <button
                                      key={mins}
                                      type="button"
                                      onClick={() => {
                                        soundEngine.playPop();
                                        setPresetFormMinutes(mins);
                                      }}
                                      className={`px-2.5 py-1 rounded-xl text-xs font-bold transition cursor-pointer tabular-nums ${
                                        presetFormMinutes === mins
                                          ? 'bg-accent text-accent-fg shadow-xs'
                                          : 'bg-surface dark:bg-surface-muted text-ink-muted dark:text-ink-muted hover:bg-accent-tint border border-line dark:border-line-strong'
                                      }`}
                                    >
                                      {mins === 0
                                        ? t('focus.flowShort', 'Flow')
                                        : `${localizeDigits(mins)}${t('focus.minsShort', 'm')}`}
                                    </button>
                                  ))}
                                </div>
                              </motion.div>
                            )}

                            {presetFormStep === 2 && (
                              <motion.div
                                key="focus-preset-step-2"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={FAST_FADE}
                                className="space-y-3"
                              >
                                <label className="block text-xs sm:text-sm font-bold text-ink dark:text-ink">
                                  {t('focus.presetIcon', 'Emoji Icon')}
                                </label>
                                <div className="flex items-center gap-3">
                                  <input
                                    type="text"
                                    value={presetFormIcon}
                                    onChange={(e) => setPresetFormIcon(e.target.value)}
                                    maxLength={4}
                                    className="w-16 h-12 rounded-2xl bg-surface dark:bg-surface-muted border border-line dark:border-line-strong text-2xl text-center focus:outline-none focus:ring-2 focus:ring-accent shadow-inner"
                                  />
                                </div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  {['⚡', '🎯', '🍅', '🌊', '🚀', '⏱️', '🧘', '☕', '💡', '🔥', '🏆', '🧠', '📚', '💻', '🌿', '✨', '⭐', '🎨'].map((emoji) => (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={() => {
                                        soundEngine.playPop();
                                        setPresetFormIcon(emoji);
                                      }}
                                      className={`w-10 h-10 rounded-2xl text-lg flex items-center justify-center transition-colors duration-150 ease-out cursor-pointer ${
                                        presetFormIcon === emoji
                                          ? 'bg-accent shadow-md ring-2 ring-accent'
                                          : 'bg-surface dark:bg-surface-muted hover:bg-accent-tint dark:hover:bg-line-strong border border-line dark:border-line-strong'
                                      }`}
                                    >
                                      {emoji}
                                    </button>
                                  ))}
                                </div>
                              </motion.div>
                            )}

                            {presetFormStep === 3 && (
                              <motion.div
                                key="focus-preset-step-3"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={FAST_FADE}
                              >
                                <FloatingInput
                                  type="text"
                                  label={t('focus.presetDesc', 'Description (Optional)')}
                                  value={presetFormDesc}
                                  onChange={(e) => setPresetFormDesc(e.target.value)}
                                  placeholder={t('focus.presetDescPlaceholder', 'e.g. 60 min sustained deep flow')}
                                  autoFocus
                                />
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>

                        {/* Step Navigation Controls */}
                        <div className="flex items-center justify-between gap-2 pt-4 border-t border-line dark:border-line">
                          <button
                            type="button"
                            onClick={() => {
                              if (presetFormStep === 0) {
                                handleCancelPresetForm();
                              } else {
                                soundEngine.playPop();
                                setPresetFormStep((s) => s - 1);
                              }
                            }}
                            className="min-h-[42px] px-4 py-2 rounded-2xl border border-line dark:border-line bg-canvas-soft dark:bg-surface-muted hover:bg-surface-hover text-xs sm:text-sm font-bold text-ink-muted dark:text-ink-muted inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            {presetFormStep > 0 && <ArrowLeft className="w-4 h-4 rtl:rotate-180" />}
                            <span>
                              {presetFormStep === 0 ? t('common.cancel', 'Cancel') : t('common.back', 'Back')}
                            </span>
                          </button>

                          {presetFormStep < 3 && (
                            <button
                              type="button"
                              onClick={() => {
                                if (presetFormStep === 0 && !presetFormLabel.trim()) {
                                  setPresetFormError(t('focus.presetNameRequired', 'Please enter a preset name.'));
                                  return;
                                }
                                setPresetFormError(null);
                                soundEngine.playPop();
                                setPresetFormStep((s) => s + 1);
                              }}
                              className="min-h-[42px] px-5 py-2 rounded-2xl press bg-accent hover:bg-accent-hover text-accent-fg text-xs sm:text-sm font-bold shadow-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <span>{t('common.next', 'Next')}</span>
                              <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Right: Live Interactive Tile Preview */}
                      <div className="lg:col-span-5 flex flex-col justify-between p-5 sm:p-6 rounded-3xl bg-surface dark:bg-surface-sunk border border-line dark:border-line-strong">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wider text-accent-text dark:text-accent block mb-4">
                            {t('focus.livePreviewTitle', 'Live Tile Preview')}
                          </span>

                          {/* Preview Tile */}
                          <div className="max-w-[220px] mx-auto p-4 rounded-3xl bg-accent text-accent-fg shadow-md border border-accent flex flex-col items-center justify-between text-center min-h-[110px] gap-2">
                            <span className="text-2xl" aria-hidden="true">{presetFormIcon || '⏱️'}</span>
                            <span className="font-bold text-sm leading-tight">
                              {presetFormLabel.trim() || t('focus.presetName', 'Preset Name')}
                            </span>
                            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-accent-fg/15 text-accent-fg tabular-nums">
                              {presetFormMinutes === 0
                                ? t('focus.modeFlow', 'Flowmodoro')
                                : `${localizeDigits(presetFormMinutes)} ${t('focus.minsUnit')}`}
                            </span>
                          </div>

                          {presetFormDesc && (
                            <p className="text-center text-xs text-ink-muted dark:text-ink-muted mt-3 italic">
                              "{presetFormDesc}"
                            </p>
                          )}
                        </div>

                        {/* Form Save Button in Preview Column */}
                        <div className="pt-6 mt-6 border-t border-line dark:border-line-strong">
                          <button
                            type="button"
                            onClick={handleSavePresetForm}
                            disabled={!presetFormLabel.trim()}
                            className="w-full py-3 rounded-2xl press bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-xs sm:text-sm font-bold shadow-md transition-colors duration-150 ease-out flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <Check className="w-4 h-4 stroke-[3]" />
                            <span>
                              {isCreatingNewPreset && presetFormStep < 3 && presetFormLabel.trim()
                                ? t('common.saveNow', 'Save now')
                                : t('focus.savePreset', 'Save Preset')}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </form>
                ) : (
                  /* View 2: Presets Grid List */
                  <div className="space-y-6">
                    {/* Header Banner & Stats */}
                    <div className="bg-surface-raised dark:bg-surface rounded-3xl p-5 sm:p-6 shadow-sm border border-line dark:border-line space-y-1">
                      <div className="flex items-center gap-2">
                        <Sliders className="w-4 h-4 text-accent-text dark:text-accent shrink-0" />
                        <h3 className="font-bold text-base text-ink dark:text-ink font-display tabular-nums">
                          {t('focus.presetsConfiguredCount', '{count} Focus Presets Configured').replace(
                            '{count}',
                            localizeDigits(presetsList.length)
                          )}
                        </h3>
                      </div>
                      {!hideExtraInfo && (
                        <p className="text-xs text-ink-muted dark:text-ink-muted">
                          {t(
                            'focus.presetsManagerHint',
                            'Click any preset to activate it immediately in the timer, or use Edit/Delete to customize'
                          )}
                        </p>
                      )}
                    </div>

                    {/* Presets Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {presetsList.map((preset, idx) => {
                        const isCurrentActive = mode === preset.id;
                        const localized = getLocalizedFocusPreset(preset, language);
                        return (
                          <div
                            key={preset.id || idx}
                            className={`p-5 rounded-3xl border transition flex flex-col justify-between gap-4 ${
                              isCurrentActive
                                ? 'bg-accent/10 dark:bg-accent/15 border-accent ring-2 ring-accent/30 shadow-sm'
                                : 'bg-surface-raised dark:bg-surface border-line dark:border-line hover:border-accent/50 shadow-2xs'
                            }`}
                          >
                            <div className="space-y-3">
                              <div className="flex items-start justify-between gap-2">
                                <span className="w-12 h-12 rounded-2xl bg-surface-muted dark:bg-surface-muted border border-line dark:border-line-strong flex items-center justify-center text-2xl shrink-0 shadow-xs">
                                  {preset.icon || '⏱️'}
                                </span>

                                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                  {isCurrentActive && (
                                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-accent text-accent-fg flex items-center gap-1 shadow-2xs">
                                      <Check className="w-3 h-3 stroke-[3]" />
                                      <span>{t('focus.presetActiveBadge', 'Active')}</span>
                                    </span>
                                  )}
                                  <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-surface-muted dark:bg-surface-hover text-accent-text dark:text-accent border border-line dark:border-line-strong tabular-nums">
                                    {preset.minutes === 0
                                      ? t('focus.modeFlow', 'Flowmodoro')
                                      : `${localizeDigits(preset.minutes)} ${t('focus.minsUnit')}`}
                                  </span>
                                </div>
                              </div>

                              <div>
                                <h4 className="font-bold text-base text-ink dark:text-ink truncate">
                                  {localized.label}
                                </h4>
                                {localized.desc ? (
                                  <p className="text-xs text-ink-muted dark:text-ink-muted line-clamp-2 mt-1">
                                    {localized.desc}
                                  </p>
                                ) : (
                                  <p className="text-xs text-ink-muted dark:text-ink-soft mt-1 italic">
                                    {t('focus.noDescription', 'No description')}
                                  </p>
                                )}
                              </div>
                            </div>

                            {/* Card Footer Actions */}
                            <div className="pt-3 border-t border-line/80 dark:border-line flex items-center justify-between gap-2">
                              {isCurrentActive ? (
                                <span className="text-xs font-bold text-accent-text dark:text-accent flex items-center gap-1">
                                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                                  <span>{t('focus.currentMode', 'Current Mode')}</span>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleSelectMode(preset.id as FocusTimerMode);
                                    soundEngine.playGentleChime();
                                    showPresetSuccess(
                                      t('focus.presetActivated', 'Activated {name}!').replace('{name}', localized.label),
                                      2500
                                    );
                                  }}
                                  className="px-3 py-1.5 rounded-xl bg-surface-muted dark:bg-surface-hover hover:bg-accent-tint-hover dark:hover:bg-line-strong text-accent-text dark:text-accent border border-line dark:border-line-strong text-xs font-bold transition cursor-pointer shadow-2xs"
                                >
                                  {t('focus.setAsActive', 'Set as Active')}
                                </button>
                              )}

                              <div className="flex items-center gap-1.5">
                                <button
                                  aria-label={t('focus.editPreset', 'Edit Preset')}
                                  type="button"
                                  onClick={() => handleOpenEditPreset(preset)}
                                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-2 rounded-xl bg-surface dark:bg-surface-muted hover:bg-accent-tint dark:hover:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong transition cursor-pointer shadow-2xs"
                                  title={t('focus.editPreset', 'Edit Preset')}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>

                                <button
                                  aria-label={t('focus.deletePreset', 'Delete Preset')}
                                  type="button"
                                  onClick={() => handleDeletePreset(preset.id)}
                                  disabled={presetsList.length <= 1}
                                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-2 rounded-xl bg-surface dark:bg-surface-muted hover:bg-danger-soft text-ink-muted dark:text-ink/80 hover:text-danger border border-line-strong dark:border-line-strong disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer shadow-2xs"
                                  title={t('focus.deletePreset', 'Delete Preset')}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      </>
      )}

    </div>
  );
};
