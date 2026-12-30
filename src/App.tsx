/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { Plus, Sparkles, Loader2 } from 'lucide-react';
import { Habit, BujoEntry, FocusSession, UserPreferences, BrainDumpItem, ActiveSection, DEFAULT_NAV_ORDER, hasActiveAiKey, SpaceItem, SensoryTier, TimeTask, TimeLog, TimeTrackerLaunchRequest } from './types';
import { storage, getTodayDateString } from './utils/storage';
import { useAuth } from './hooks/useAuth';
import { useSync } from './hooks/useSync';
import { useAppUpdate } from './hooks/useAppUpdate';
import { hasSeenWelcome, markWelcomeSeen } from './utils/welcome';
import { WelcomeScreen } from './components/WelcomeScreen';
import { AppUpdateBanner } from './components/common/AppUpdateBanner';
import { soundEngine } from './utils/audioSynth';
import { applyThemeToDocument, DEFAULT_ACCENT_COLOR } from './utils/themeColors';
import { I18nProvider, DEFAULT_LOCALE, getLocaleMeta, isRTL, translate } from './utils/i18n';
import { isLocaleLoaded, loadLocale } from './locales';
import { UiPrefsProvider } from './utils/uiPrefs';
import { usePrefersReducedMotion, setRuntimeMotionState, getMotionPresets, presence, TRANSITION } from './utils/motion';
import { Navigation } from './components/Navigation';
import type { SettingsCategoryId } from './components/SettingsSection';

// Code-split sections & modals: each view (and its heavy deps such as aiScheduler)
// is fetched on demand so the initial bundle only carries the app shell.
const loadBrainDump = () => import('./components/BrainDump/BrainDump');
const loadHabitTracker = () => import('./components/HabitTracker/HabitTracker');
const loadBulletJournal = () => import('./components/BulletJournal/BulletJournal');
const loadPlanner = () => import('./components/Planner/Planner');
const loadFocusTracker = () => import('./components/FocusTracker/FocusTracker');
const loadSpaceItemsView = () => import('./components/Spaces/SpaceItemsView');
const loadSettingsSection = () => import('./components/SettingsSection');
const loadParalysisBusterModal = () => import('./components/ParalysisBusterModal');
const loadGroundingModal = () => import('./components/GroundingModal');
const loadEnergyStatusModal = () => import('./components/EnergyStatusModal');

const BrainDump = lazy(() => loadBrainDump().then((m) => ({ default: m.BrainDump })));
const HabitTracker = lazy(() => loadHabitTracker().then((m) => ({ default: m.HabitTracker })));
const BulletJournal = lazy(() => loadBulletJournal().then((m) => ({ default: m.BulletJournal })));
const Planner = lazy(() => loadPlanner().then((m) => ({ default: m.Planner })));
const FocusTracker = lazy(() => loadFocusTracker().then((m) => ({ default: m.FocusTracker })));
const SpaceItemsView = lazy(() => loadSpaceItemsView().then((m) => ({ default: m.SpaceItemsView })));
const SettingsSection = lazy(() => loadSettingsSection().then((m) => ({ default: m.SettingsSection })));
const ParalysisBusterModal = lazy(() => loadParalysisBusterModal().then((m) => ({ default: m.ParalysisBusterModal })));
const GroundingModal = lazy(() => loadGroundingModal().then((m) => ({ default: m.GroundingModal })));
const EnergyStatusModal = lazy(() => loadEnergyStatusModal().then((m) => ({ default: m.EnergyStatusModal })));

const PREFETCH_LOADERS = [
  loadPlanner, loadBulletJournal, loadHabitTracker, loadSpaceItemsView, loadBrainDump,
  loadSettingsSection, loadParalysisBusterModal, loadGroundingModal, loadEnergyStatusModal,
];

/** Returns true once `flag` has been true at least once (keeps modals mounted for exit animations). */
function useLatch(flag: boolean): boolean {
  const [latched, setLatched] = useState(flag);
  if (flag && !latched) setLatched(true);
  return latched || flag;
}

export default function App() {
  const [prefs, setPrefs] = useState<UserPreferences>(() => storage.getPreferences());
  const [brainDumpItems, setBrainDumpItems] = useState<BrainDumpItem[]>(() => storage.getBrainDumpItems());
  const [habits, setHabits] = useState<Habit[]>(() => storage.getHabits());
  const [bujoEntries, setBujoEntries] = useState<BujoEntry[]>(() => storage.getBujoEntries());
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>(() => storage.getFocusSessions());
  const [spaceItems, setSpaceItems] = useState<SpaceItem[]>(() => storage.getSpaceItems());
  const [timeTasks, setTimeTasks] = useState<TimeTask[]>(() => storage.getTimeTasks());
  const [timeLogs, setTimeLogs] = useState<TimeLog[]>(() => storage.getTimeLogs());
  const auth = useAuth();
  const sync = useSync(auth.user);
  const appUpdate = useAppUpdate();
  const [welcomeSeen, setWelcomeSeen] = useState(hasSeenWelcome);
  const showWelcome = auth.configured && !welcomeSeen && !auth.user;

  // Signed-in users skip the welcome and never see it again after signing out.
  useEffect(() => {
    if (auth.user && !welcomeSeen) {
      markWelcomeSeen();
      setWelcomeSeen(true);
    }
  }, [auth.user, welcomeSeen]);

  const handleContinueOffline = () => {
    auth.clearFeedback();
    markWelcomeSeen();
    setWelcomeSeen(true);
  };

  const [activeSection, setActiveSection] = useState<ActiveSection>(() => {
    const saved = storage.getPreferences();
    return (saved.navOrder && saved.navOrder[0]) ? saved.navOrder[0] : 'planner';
  });
  type ViewPhase = 'non-focus' | 'exiting-to-focus' | 'focus' | 'exiting-from-focus';
  const [viewPhase, setViewPhase] = useState<ViewPhase>(() =>
    activeSection === 'focus' ? 'focus' : 'non-focus'
  );
  const activeSectionRef = useRef<ActiveSection>(activeSection);
  activeSectionRef.current = activeSection;
  const viewPhaseRef = useRef<ViewPhase>(viewPhase);
  viewPhaseRef.current = viewPhase;

  const [previousSection, setPreviousSection] = useState<ActiveSection>('planner');
  const settingsDirtyRef = useRef(false);
  const pendingNavTargetRef = useRef<ActiveSection | null>(null);
  const [settingsDiscardRequestId, setSettingsDiscardRequestId] = useState(0);
  const [settingsCategoryRequest, setSettingsCategoryRequest] = useState<{
    category: SettingsCategoryId | null;
    id: number;
  }>({ category: null, id: 0 });
  const [activeTaskAnchor, setActiveTaskAnchor] = useState<string>('');
  const [activeTaskDuration, setActiveTaskDuration] = useState<number | undefined>(undefined);
  const [timeTrackerLaunchRequest, setTimeTrackerLaunchRequest] = useState<TimeTrackerLaunchRequest | null>(null);
  const [isFocusRunning, setIsFocusRunning] = useState<boolean>(false);
  const [isPlannerGenerating, setIsPlannerGenerating] = useState<boolean>(false);

  // Modals
  const [isParalysisOpen, setIsParalysisOpen] = useState(false);
  const [isGroundingOpen, setIsGroundingOpen] = useState(false);
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [isSubModalOpen, setIsSubModalOpen] = useState(false);
  const [isSpaceDetailOpen, setIsSpaceDetailOpen] = useState(false);

  // Listen for section full-screen modal state changes to hide/show FAB smoothly
  useEffect(() => {
    const handleModalState = (e: Event) => {
      const customEvent = e as CustomEvent;
      setIsSubModalOpen(Boolean(customEvent.detail?.isOpen));
    };
    window.addEventListener('app:modal-state-change', handleModalState);
    return () => window.removeEventListener('app:modal-state-change', handleModalState);
  }, []);

  const isAnyModalOpen = isSubModalOpen || isParalysisOpen || isGroundingOpen || isStatusModalOpen;

  // Warm the remaining section/modal chunks once the browser is idle so later navigation is instant.
  useEffect(() => {
    // One at a time: a burst of parallel chunk requests is what makes the CDN time out on a cold cache.
    let cancelled = false;
    const prefetch = async () => {
      for (const load of PREFETCH_LOADERS) {
        if (cancelled) return;
        await load().catch(() => {});
      }
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(() => { void prefetch(); }, { timeout: 3000 });
      return () => { cancelled = true; w.cancelIdleCallback?.(id); };
    }
    const timer = window.setTimeout(() => { void prefetch(); }, 1500);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, []);

  const hasOpenedParalysis = useLatch(isParalysisOpen);
  const hasOpenedGrounding = useLatch(isGroundingOpen);
  const hasOpenedStatus = useLatch(isStatusModalOpen);

  // Sync dark theme & dynamic accent colors on document element
  useEffect(() => {
    const isDark = prefs.theme === 'dark';
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    const accentColor = prefs.accentColor || DEFAULT_ACCENT_COLOR;
    applyThemeToDocument(accentColor, isDark);
    // The in-app theme overrides the OS scheme: sync every theme-color meta (light/dark media variants)
    const themeMetas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    const themeColor = isDark
      ? getComputedStyle(document.documentElement).getPropertyValue('--app-canvas').trim() || '#121B11'
      : accentColor;
    themeMetas.forEach((meta) => meta.setAttribute('content', themeColor));
  }, [prefs.theme, prefs.accentColor]);

  // Sync Language & RTL direction on document element
  useEffect(() => {
    const activeLang = prefs.language || DEFAULT_LOCALE;
    const meta = getLocaleMeta(activeLang);
    document.documentElement.dir = isRTL(activeLang) ? 'rtl' : 'ltr';
    document.documentElement.lang = meta.bcp47 || activeLang;
  }, [prefs.language]);

  const osPrefersReducedMotion = usePrefersReducedMotion();
  const configuredSensoryTier: SensoryTier = prefs.sensoryTier || 'calm';
  const effectiveReduceMotion = Boolean(prefs.reduceMotion) || osPrefersReducedMotion || configuredSensoryTier === 'minimal';
  const effectiveSensoryTier: SensoryTier = effectiveReduceMotion ? 'minimal' : configuredSensoryTier;
  const motionPresets = getMotionPresets({ reduceMotion: effectiveReduceMotion, sensoryTier: effectiveSensoryTier });

  // Sync motion & sensory tier globally for CSS, MotionConfig, and non-React feedback helpers
  useEffect(() => {
    document.documentElement.dataset.reduceMotion = effectiveReduceMotion ? 'true' : 'false';
    document.documentElement.dataset.sensoryTier = effectiveSensoryTier;
    setRuntimeMotionState({
      reduceMotion: effectiveReduceMotion,
      sensoryTier: effectiveSensoryTier,
    });
  }, [effectiveReduceMotion, effectiveSensoryTier]);

  // Sync sound effects preference
  useEffect(() => {
    soundEngine.setEffectsEnabled(prefs.soundEffectsEnabled ?? true);
  }, [prefs.soundEffectsEnabled]);

  // Sync compact interface preference on root element
  useEffect(() => {
    document.documentElement.dataset.hideExtraInfo = prefs.hideExtraInfo ? 'true' : 'false';
  }, [prefs.hideExtraInfo]);

  // Safety fallback so viewPhase never stalls when reducedMotion/tab background skips a callback
  useEffect(() => {
    if (viewPhase === 'exiting-to-focus') {
      const timer = window.setTimeout(() => {
        if (viewPhaseRef.current === 'exiting-to-focus') {
          setViewPhase(activeSectionRef.current === 'focus' ? 'focus' : 'non-focus');
        }
      }, effectiveReduceMotion ? 0 : 240);
      return () => window.clearTimeout(timer);
    }
    if (viewPhase === 'exiting-from-focus') {
      const timer = window.setTimeout(() => {
        if (viewPhaseRef.current === 'exiting-from-focus') {
          setViewPhase('non-focus');
        }
      }, effectiveReduceMotion ? 0 : 240);
      return () => window.clearTimeout(timer);
    }
  }, [viewPhase, effectiveReduceMotion]);

  const navigateToSection = (next: ActiveSection) => {
    if (next === activeSectionRef.current) return;
    if (activeSectionRef.current === 'settings' && settingsDirtyRef.current) {
      pendingNavTargetRef.current = next;
      setSettingsDiscardRequestId((prev) => prev + 1);
      return;
    }
    if (next !== 'spaces') {
      setIsSpaceDetailOpen(false);
    }

    const currentPhase = viewPhaseRef.current;

    if (next === 'focus') {
      setActiveSection('focus');
      if (currentPhase === 'exiting-from-focus') {
        setViewPhase('focus');
      } else if (currentPhase === 'non-focus') {
        setViewPhase('exiting-to-focus');
      }
      return;
    }

    setActiveSection(next);
    if (currentPhase === 'focus') {
      setViewPhase('exiting-from-focus');
    } else if (currentPhase === 'exiting-to-focus') {
      setViewPhase('non-focus');
    }
  };

  // Persist State
  const handleUpdatePrefs = (updated: Partial<UserPreferences>) => {
    const apply = () =>
      setPrefs((prev) => {
        const next = { ...prev, ...updated };
        storage.savePreferences(next);
        return next;
      });
    // Switching to a language whose dictionary is not loaded yet: keep the current language on
    // screen until it arrives, then switch everything at once (calls stay in order).
    if (updated.language && !isLocaleLoaded(updated.language)) {
      void loadLocale(updated.language).then(apply);
    } else {
      apply();
    }
  };

  const handleSendSingleToJournal = (entry: Partial<BujoEntry>) => {
    const newEntry: BujoEntry = {
      id: `bujo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      date: entry.date || getTodayDateString(),
      type: entry.type || 'task',
      status: entry.status || 'open',
      content: entry.content || '',
      energyCost: entry.energyCost || 'low',
      isPriority: entry.isPriority || false,
      createdAt: Date.now(),
      linkedItemId: entry.linkedItemId,
    };
    // Functional update: callers (e.g. "import all" in Brain Dump) may call this several times
    // in one tick; using the closed-over bujoEntries would keep only the last entry.
    setBujoEntries((prev) => {
      const next = [newEntry, ...prev];
      storage.saveBujoEntries(next);
      return next;
    });
  };

  const handleUpdateBrainDump = (newItems: BrainDumpItem[]) => {
    setBrainDumpItems(newItems);
    storage.saveBrainDumpItems(newItems);
  };

  const handleUpdateHabits = (newHabits: Habit[]) => {
    setHabits(newHabits);
    storage.saveHabits(newHabits);
  };

  const handleUpdateBujoEntries = (newEntries: BujoEntry[]) => {
    setBujoEntries(newEntries);
    storage.saveBujoEntries(newEntries);
  };

  const handleUpdateSpaceItems = (newItems: SpaceItem[]) => {
    setSpaceItems(newItems);
    storage.saveSpaceItems(newItems);
  };

  const handleUpdateTimeTasks = (newTasks: TimeTask[]) => {
    setTimeTasks(newTasks);
    storage.saveTimeTasks(newTasks);
  };

  const handleUpdateTimeLogs = (newLogs: TimeLog[]) => {
    setTimeLogs(newLogs);
    storage.saveTimeLogs(newLogs);
  };

  const handleAddSpaceItem = (item: SpaceItem) => {
    handleUpdateSpaceItems([item, ...spaceItems]);
  };

  const handleUpdateSingleSpaceItem = (updated: SpaceItem) => {
    handleUpdateSpaceItems(spaceItems.map((item) => (item.id === updated.id ? updated : item)));
  };

  const handleDeleteSpaceItem = (id: string, deleteLinkedEntries = false) => {
    handleUpdateSpaceItems(spaceItems.filter((item) => item.id !== id));
    if (bujoEntries.some((entry) => entry.linkedItemId === id)) {
      handleUpdateBujoEntries(
        deleteLinkedEntries
          ? bujoEntries.filter((entry) => entry.linkedItemId !== id)
          : bujoEntries.map((entry) =>
              entry.linkedItemId === id ? { ...entry, linkedItemId: undefined } : entry
            )
      );
    }
    if (habits.some((habit) => habit.linkedItemId === id)) {
      handleUpdateHabits(
        deleteLinkedEntries
          ? habits.filter((habit) => habit.linkedItemId !== id)
          : habits.map((habit) =>
              habit.linkedItemId === id ? { ...habit, linkedItemId: undefined } : habit
            )
      );
    }

    const deletedTaskIds = new Set(
      deleteLinkedEntries
        ? timeTasks.filter((task) => task.spaceId === id).map((task) => task.id)
        : []
    );

    if (timeTasks.some((task) => task.spaceId === id)) {
      handleUpdateTimeTasks(
        deleteLinkedEntries
          ? timeTasks.filter((task) => task.spaceId !== id)
          : timeTasks.map((task) =>
              task.spaceId === id ? { ...task, spaceId: undefined } : task
            )
      );
    }

    let timeLogsChanged = false;
    const nextTimeLogs: TimeLog[] = [];
    for (const log of timeLogs) {
      if (log.spaceId === id) {
        timeLogsChanged = true;
        if (!deleteLinkedEntries) {
          nextTimeLogs.push({ ...log, spaceId: undefined });
        }
        continue;
      }
      if (deleteLinkedEntries && log.taskId && deletedTaskIds.has(log.taskId)) {
        timeLogsChanged = true;
        nextTimeLogs.push({ ...log, taskId: undefined });
        continue;
      }
      nextTimeLogs.push(log);
    }
    if (timeLogsChanged) {
      handleUpdateTimeLogs(nextTimeLogs);
    }
  };

  const handleAddFocusSession = (session: FocusSession) => {
    const next = [session, ...focusSessions];
    setFocusSessions(next);
    storage.saveFocusSessions(next);
  };

  const handleSendToFocusTimer = (taskTitle: string, minutes: number = 15) => {
    setActiveTaskAnchor(taskTitle);
    setActiveTaskDuration(minutes);
    navigateToSection('focus');
  };

  const handleStartTimeTracker = (spaceId?: string, taskId?: string, autoStart: boolean = true) => {
    setTimeTrackerLaunchRequest({
      requestId: Date.now(),
      spaceId,
      taskId,
      autoStart,
    });
    navigateToSection('focus');
  };

  const handleOpenSettings = (category?: SettingsCategoryId) => {
    if (activeSection !== 'settings') {
      setPreviousSection(activeSection);
    }
    setSettingsCategoryRequest((prev) => ({ category: category ?? null, id: prev.id + 1 }));
    navigateToSection('settings');
  };

  const [dataVersion, setDataVersion] = useState(0);

  const handleReloadAllData = () => {
    const nextPrefs = storage.getPreferences();
    // An imported backup may use a language that is not loaded yet.
    void loadLocale(nextPrefs.language).then(() => setPrefs(storage.getPreferences()));
    setPrefs(nextPrefs);
    setBrainDumpItems(storage.getBrainDumpItems());
    setHabits(storage.getHabits());
    setBujoEntries(storage.getBujoEntries());
    setFocusSessions(storage.getFocusSessions());
    setSpaceItems(storage.getSpaceItems());
    setTimeTasks(storage.getTimeTasks());
    setTimeLogs(storage.getTimeLogs());
    setTimeTrackerLaunchRequest(null);
    setDataVersion((prev) => prev + 1);
  };

  // Pulled remote rows were written to localStorage; refresh React state from it.
  useEffect(() => {
    if (sync.remoteVersion > 0) handleReloadAllData();
  }, [sync.remoteVersion]);

  const lang = prefs.language || DEFAULT_LOCALE;

  const fabConfig = useMemo(() => {
    switch (activeSection) {
      case 'planner':
        return {
          id: 'fab-generate-schedule',
          label: translate(lang, 'fab.generateSchedule', 'Generate schedule with AI'),
          visibleLabel: isPlannerGenerating
            ? translate(lang, 'a11y.fabGenerating', 'Generating…')
            : translate(lang, 'a11y.fabGenerateShort', 'Generate'),
          icon: isPlannerGenerating ? (
            <Loader2 className="w-5 h-5 text-accent-fg opacity-80 motion-safe:animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="w-6 h-6 stroke-[2.2]" />
          ),
          iconKey: isPlannerGenerating ? 'loading' : 'sparkles',
        };
      case 'journal':
        return {
          id: 'fab-add-bujo-entry',
          label: translate(lang, 'fab.addJournal', 'New Entry'),
          icon: <Plus className="w-6 h-6 stroke-[2.5]" />,
          iconKey: 'plus',
        };
      case 'habits':
        return {
          id: 'fab-add-habit',
          label: translate(lang, 'fab.addHabit', 'New Habit'),
          icon: <Plus className="w-6 h-6 stroke-[2.5]" />,
          iconKey: 'plus',
        };
      case 'spaces':
        if (isSpaceDetailOpen) {
          return {
            id: 'fab-add-space-entry',
            label: translate(lang, 'fab.addSpaceEntry', 'Add Entry'),
            icon: <Plus className="w-6 h-6 stroke-[2.5]" />,
            iconKey: 'plus',
          };
        }
        return {
          id: 'fab-add-space',
          label: translate(lang, 'fab.addSpace', 'New Space'),
          icon: <Plus className="w-6 h-6 stroke-[2.5]" />,
          iconKey: 'plus',
        };
      case 'braindump':
        return {
          id: 'fab-add-thought',
          label: translate(lang, 'fab.addThought', 'Drop Thought'),
          icon: <Plus className="w-6 h-6 stroke-[2.5]" />,
          iconKey: 'plus',
        };
      default:
        return null;
    }
  }, [activeSection, isPlannerGenerating, isSpaceDetailOpen, lang]);

  const handleFabClick = () => {
    soundEngine.playPop();
    const target =
      activeSection === 'spaces' && isSpaceDetailOpen ? 'space-detail' : activeSection;
    window.dispatchEvent(
      new CustomEvent('app:fab-clicked', { detail: { section: activeSection, target } })
    );
  };

  return (
    <MotionConfig reducedMotion={effectiveReduceMotion ? 'always' : 'user'} transition={TRANSITION.base}>
      <I18nProvider
        language={prefs.language || 'en'}
        onLanguageChange={(lang) => handleUpdatePrefs({ language: lang })}
      >
        <UiPrefsProvider hideExtraInfo={Boolean(prefs.hideExtraInfo)}>
        <div className={`min-h-dvh transition-colors duration-200 ease-out ${prefs.theme === 'dark' ? 'dark bg-canvas text-ink' : 'bg-canvas text-ink'}`}>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-[max(env(safe-area-inset-top),0.75rem)] focus:start-3 focus:z-[60] focus:px-4 focus:py-3 focus:rounded-xl focus:bg-surface-raised focus:text-ink focus:font-bold focus:shadow-xl focus:border focus:border-line"
        >
          {translate(lang, 'a11y.skipToContent', 'Skip to main content')}
        </a>
        {/* Main Workspace Layout with Desktop Navigation Rail & Content Area */}
        <div className="flex-1 md:flex w-full">
          <Navigation
            activeSection={activeSection}
            onChangeSection={navigateToSection}
            onOpenSettings={handleOpenSettings}
            isFocusRunning={isFocusRunning}
            navOrder={prefs.navOrder || DEFAULT_NAV_ORDER}
            currentEnergy={prefs.currentEnergy}
            onOpenStatus={() => setIsStatusModalOpen(true)}
            onOpenParalysisBuster={() => setIsParalysisOpen(true)}
            onOpenGrounding={() => setIsGroundingOpen(true)}
            sync={sync}
            updateAvailable={appUpdate.updateAvailable}
          />

          {/* Main Content Area */}
          <main id="main-content" tabIndex={-1} className="focus:outline-none flex-1 min-w-0 relative pt-[max(env(safe-area-inset-top),1rem)] sm:pt-6 pb-36 sm:pb-32 md:pb-24">
            <AnimatePresence
              mode="wait"
              onExitComplete={() => {
                if (viewPhaseRef.current === 'exiting-to-focus' && activeSectionRef.current === 'focus') {
                  setViewPhase('focus');
                }
              }}
            >
              {viewPhase === 'non-focus' && activeSection === 'planner' && (
                <motion.div
                  key={`planner-${dataVersion}`}
                  {...presence(motionPresets.section)}
                >
                  <Suspense fallback={null}>
                  <Planner
                    key={`planner-inner-${dataVersion}`}
                    entries={bujoEntries}
                    habits={habits}
                    focusSessions={focusSessions}
                    prefs={prefs}
                    onSendToFocusTimer={handleSendToFocusTimer}
                    onOpenSettings={handleOpenSettings}
                    onGeneratingChange={setIsPlannerGenerating}
                    cardFields={prefs.plannerCardFields}
                    onUpdateCardFields={(plannerCardFields) => handleUpdatePrefs({ plannerCardFields })}
                  />
                  </Suspense>
                </motion.div>
              )}

              {viewPhase === 'non-focus' && activeSection === 'journal' && (
                <motion.div
                  key="journal"
                  {...presence(motionPresets.section)}
                >
                  <Suspense fallback={null}>
                  <BulletJournal
                    entries={bujoEntries}
                    onUpdateEntries={handleUpdateBujoEntries}
                    onSendToFocusTimer={handleSendToFocusTimer}
                    currentEnergy={prefs.currentEnergy}
                    onOpenSettings={handleOpenSettings}
                    hasApiKey={hasActiveAiKey(prefs)}
                    cardFields={prefs.journalCardFields}
                    onUpdateCardFields={(journalCardFields) => handleUpdatePrefs({ journalCardFields })}
                    prefs={prefs}
                    spaceItems={spaceItems}
                  />
                  </Suspense>
                </motion.div>
              )}

              {viewPhase === 'non-focus' && activeSection === 'habits' && (
                <motion.div
                  key="habits"
                  {...presence(motionPresets.section)}
                >
                  <Suspense fallback={null}>
                  <HabitTracker
                    habits={habits}
                    onUpdateHabits={handleUpdateHabits}
                    currentEnergy={prefs.currentEnergy}
                    prefs={prefs}
                    onOpenSettings={handleOpenSettings}
                    cardFields={prefs.habitCardFields}
                    onUpdateCardFields={(habitCardFields) => handleUpdatePrefs({ habitCardFields })}
                    spaceItems={spaceItems}
                  />
                  </Suspense>
                </motion.div>
              )}

              {viewPhase === 'non-focus' && activeSection === 'spaces' && (
                <motion.div
                  key="spaces"
                  {...presence(motionPresets.section)}
                >
                  <Suspense fallback={null}>
                  <SpaceItemsView
                    items={spaceItems}
                    bujoEntries={bujoEntries}
                    habits={habits}
                    timeTasks={timeTasks}
                    timeLogs={timeLogs}
                    currentEnergy={prefs.currentEnergy}
                    prefs={prefs}
                    onOpenSettings={handleOpenSettings}
                    onAddItem={handleAddSpaceItem}
                    onUpdateItem={handleUpdateSingleSpaceItem}
                    onDeleteItem={handleDeleteSpaceItem}
                    onUpdateBujoEntries={handleUpdateBujoEntries}
                    onUpdateHabits={handleUpdateHabits}
                    onUpdateTimeTasks={handleUpdateTimeTasks}
                    onSendToFocusTimer={handleSendToFocusTimer}
                    onStartTimeTracker={handleStartTimeTracker}
                    onDetailViewChange={setIsSpaceDetailOpen}
                  />
                  </Suspense>
                </motion.div>
              )}

              {viewPhase === 'non-focus' && activeSection === 'braindump' && (
                <motion.div
                  key="braindump"
                  {...presence(motionPresets.section)}
                >
                  <Suspense fallback={null}>
                  <BrainDump
                    items={brainDumpItems}
                    onUpdateItems={handleUpdateBrainDump}
                    onSendToJournal={handleSendSingleToJournal}
                    currentEnergy={prefs.currentEnergy}
                    onOpenSettings={handleOpenSettings}
                    hasApiKey={hasActiveAiKey(prefs)}
                    spaceItems={spaceItems}
                  />
                  </Suspense>
                </motion.div>
              )}

              {viewPhase === 'non-focus' && activeSection === 'settings' && (
                <motion.div
                  key="settings"
                  {...presence(motionPresets.section)}
                >
                  <Suspense fallback={null}>
                  <SettingsSection
                    prefs={prefs}
                    onUpdatePrefs={handleUpdatePrefs}
                    onReloadAllData={handleReloadAllData}
                    initialCategory={settingsCategoryRequest.category ?? undefined}
                    categoryRequestId={settingsCategoryRequest.id}
                    auth={auth}
                    sync={sync}
                    appUpdate={appUpdate}
                    onDirtyChange={(dirty) => {
                      settingsDirtyRef.current = dirty;
                    }}
                    discardRequestId={settingsDiscardRequestId}
                    onCancelDiscard={() => {
                      pendingNavTargetRef.current = null;
                    }}
                    onBack={() => {
                      const fallback = (prefs.navOrder && prefs.navOrder[0]) ? prefs.navOrder[0] : 'planner';
                      const target = pendingNavTargetRef.current ?? (previousSection !== 'settings' ? previousSection : fallback);
                      pendingNavTargetRef.current = null;
                      settingsDirtyRef.current = false;
                      navigateToSection(target);
                    }}
                  />
                  </Suspense>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Keep FocusTracker mounted to preserve timer state, countdown, and audio in background */}
            <motion.div
              id="focus-section-container"
              initial={false}
              animate={{ opacity: viewPhase === 'focus' ? 1 : 0 }}
              transition={effectiveReduceMotion ? TRANSITION.none : TRANSITION.base}
              onAnimationComplete={() => {
                if (viewPhaseRef.current === 'exiting-from-focus') {
                  setViewPhase('non-focus');
                }
              }}
              className={viewPhase === 'focus' || viewPhase === 'exiting-from-focus' ? 'block' : 'hidden'}
              aria-hidden={viewPhase !== 'focus'}
              inert={viewPhase !== 'focus'}
            >
              <Suspense fallback={null}>
              <FocusTracker
                key={`focus-${dataVersion}`}
                sessions={focusSessions}
                onAddSession={handleAddFocusSession}
                activeTaskAnchor={activeTaskAnchor}
                activeTaskDuration={activeTaskDuration}
                onClearTaskAnchor={() => {
                  setActiveTaskAnchor('');
                  setActiveTaskDuration(undefined);
                }}
                ambientSound={prefs.ambientSound}
                ambientVolume={prefs.ambientVolume}
                onUpdatePrefs={handleUpdatePrefs}
                setIsRunningToNav={setIsFocusRunning}
                focusTabOrder={prefs.focusTabOrder}
                customFocusPresets={prefs.customFocusPresets}
                spaceItems={spaceItems}
                onAddSpaceItem={handleAddSpaceItem}
                timeTasks={timeTasks}
                timeLogs={timeLogs}
                onUpdateTimeTasks={handleUpdateTimeTasks}
                onUpdateTimeLogs={handleUpdateTimeLogs}
                timeTrackerLaunchRequest={timeTrackerLaunchRequest}
                onConsumeTimeTrackerLaunchRequest={() => setTimeTrackerLaunchRequest(null)}
              />
              </Suspense>
            </motion.div>
          </main>
        </div>

        {/* Unified Floating Action Button (FAB) anchored to the inline-end bottom corner; extended (icon + label) on md+ */}
        <AnimatePresence>
          {fabConfig && !isAnyModalOpen && (
            <motion.button
              id={fabConfig.id}
              type="button"
              {...presence(motionPresets.fadeUp)}
              {...motionPresets.press}
              onClick={handleFabClick}
              disabled={activeSection === 'planner' && isPlannerGenerating}
              className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] md:bottom-8 end-5 md:end-8 z-30 h-14 min-w-14 md:px-5 gap-2 rounded-2xl bg-accent hover:bg-accent-hover text-accent-fg flex items-center justify-center shadow-xl border border-accent-edge select-none touch-manipulation cursor-pointer disabled:opacity-80 transition-colors duration-150 ease-out"
              aria-label={fabConfig.label}
              aria-busy={fabConfig.id === 'fab-generate-schedule' && isPlannerGenerating ? true : undefined}
              title={fabConfig.label}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={fabConfig.iconKey}
                  initial={{ opacity: 0, scale: motionPresets.reduced ? 1 : 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: motionPresets.reduced ? 1 : 0.8 }}
                  transition={TRANSITION.fast}
                  className="flex items-center justify-center"
                >
                  {fabConfig.icon}
                </motion.div>
              </AnimatePresence>
              <span aria-hidden="true" className="hidden md:inline text-sm font-bold whitespace-nowrap">
                {fabConfig.visibleLabel ?? fabConfig.label}
              </span>
            </motion.button>
          )}
        </AnimatePresence>

        {/* Modals (lazy; mounted after first open so exit animations still play) */}
        <Suspense fallback={null}>
        {hasOpenedParalysis && (
        <ParalysisBusterModal
          isOpen={isParalysisOpen}
          onClose={() => setIsParalysisOpen(false)}
          entries={bujoEntries}
          habits={habits}
          currentEnergy={prefs.currentEnergy}
          onStartFocus={handleSendToFocusTimer}
        />
        )}

        {hasOpenedGrounding && (
        <GroundingModal
          isOpen={isGroundingOpen}
          onClose={() => setIsGroundingOpen(false)}
        />
        )}

        {hasOpenedStatus && (
        <EnergyStatusModal
          isOpen={isStatusModalOpen}
          onClose={() => setIsStatusModalOpen(false)}
          prefs={prefs}
          onUpdatePrefs={handleUpdatePrefs}
        />
        )}
        </Suspense>

        {showWelcome && (
          <WelcomeScreen auth={auth} onContinueOffline={handleContinueOffline} />
        )}

        <AppUpdateBanner
          visible={appUpdate.updateAvailable && !appUpdate.bannerDismissed && activeSection !== 'settings'}
          isApplying={appUpdate.isApplying}
          onUpdate={appUpdate.applyUpdate}
          onDismiss={appUpdate.dismissBanner}
        />

        </div>
        </UiPrefsProvider>
      </I18nProvider>
    </MotionConfig>
  );
}
