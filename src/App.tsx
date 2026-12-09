/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import { Plus, Sparkles, Hourglass } from 'lucide-react';
import { Habit, BujoEntry, FocusSession, UserPreferences, BrainDumpItem, ActiveSection, DEFAULT_NAV_ORDER, hasActiveAiKey, SpaceItem, SensoryTier, TimeTask, TimeLog, TimeTrackerLaunchRequest } from './types';
import { storage, getTodayDateString } from './utils/storage';
import { soundEngine } from './utils/audioSynth';
import { applyThemeToDocument, DEFAULT_ACCENT_COLOR } from './utils/themeColors';
import { I18nProvider, DEFAULT_LOCALE, getLocaleMeta, isRTL, translate } from './utils/i18n';
import { UiPrefsProvider } from './utils/uiPrefs';
import { usePrefersReducedMotion, setRuntimeMotionState, FADE_TRANSITION, FAST_FADE } from './utils/motion';
import { Navigation } from './components/Navigation';
import { BrainDump } from './components/BrainDump/BrainDump';
import { HabitTracker } from './components/HabitTracker/HabitTracker';
import { BulletJournal } from './components/BulletJournal/BulletJournal';
import { Planner } from './components/Planner/Planner';
import { FocusTracker } from './components/FocusTracker/FocusTracker';
import { SpaceItemsView } from './components/Spaces/SpaceItemsView';
import { SettingsSection } from './components/SettingsSection';
import { ParalysisBusterModal } from './components/ParalysisBusterModal';
import { GroundingModal } from './components/GroundingModal';
import { EnergyStatusModal } from './components/EnergyStatusModal';

export default function App() {
  const [prefs, setPrefs] = useState<UserPreferences>(() => storage.getPreferences());
  const [brainDumpItems, setBrainDumpItems] = useState<BrainDumpItem[]>(() => storage.getBrainDumpItems());
  const [habits, setHabits] = useState<Habit[]>(() => storage.getHabits());
  const [bujoEntries, setBujoEntries] = useState<BujoEntry[]>(() => storage.getBujoEntries());
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>(() => storage.getFocusSessions());
  const [spaceItems, setSpaceItems] = useState<SpaceItem[]>(() => storage.getSpaceItems());
  const [timeTasks, setTimeTasks] = useState<TimeTask[]>(() => storage.getTimeTasks());
  const [timeLogs, setTimeLogs] = useState<TimeLog[]>(() => storage.getTimeLogs());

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

  // Sync dark theme & dynamic accent colors on document element
  useEffect(() => {
    const isDark = prefs.theme === 'dark';
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    applyThemeToDocument(prefs.accentColor || DEFAULT_ACCENT_COLOR, isDark);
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
    setPrefs((prev) => {
      const next = { ...prev, ...updated };
      storage.savePreferences(next);
      return next;
    });
  };

  const handleSendSingleToJournal = (entry: Partial<BujoEntry>) => {
    const newEntry: BujoEntry = {
      id: `bujo-${Date.now()}`,
      date: entry.date || getTodayDateString(),
      type: entry.type || 'task',
      status: entry.status || 'open',
      content: entry.content || '',
      energyCost: entry.energyCost || 'low',
      isPriority: entry.isPriority || false,
      createdAt: Date.now(),
      linkedItemId: entry.linkedItemId,
    };
    handleUpdateBujoEntries([newEntry, ...bujoEntries]);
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

    if (timeTasks.some((task) => task.spaceId === id)) {
      handleUpdateTimeTasks(
        deleteLinkedEntries
          ? timeTasks.filter((task) => task.spaceId !== id)
          : timeTasks.map((task) =>
              task.spaceId === id ? { ...task, spaceId: undefined } : task
            )
      );
    }

    if (timeLogs.some((log) => log.spaceId === id)) {
      handleUpdateTimeLogs(
        deleteLinkedEntries
          ? timeLogs.filter((log) => log.spaceId !== id)
          : timeLogs.map((log) =>
              log.spaceId === id ? { ...log, spaceId: undefined } : log
            )
      );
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

  const handleOpenSettings = () => {
    if (activeSection !== 'settings') {
      setPreviousSection(activeSection);
    }
    navigateToSection('settings');
  };

  const [dataVersion, setDataVersion] = useState(0);

  const handleReloadAllData = () => {
    setPrefs(storage.getPreferences());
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

  const lang = prefs.language || DEFAULT_LOCALE;

  const fabConfig = useMemo(() => {
    switch (activeSection) {
      case 'planner':
        return {
          id: 'fab-generate-schedule',
          label: translate(lang, 'fab.generateSchedule', 'Generate schedule with AI'),
          icon: isPlannerGenerating ? (
            <Hourglass className="w-5 h-5 text-accent-fg opacity-80" />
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
        if (isSpaceDetailOpen) return null;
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
    window.dispatchEvent(
      new CustomEvent('app:fab-clicked', { detail: { section: activeSection } })
    );
  };

  return (
    <MotionConfig reducedMotion={effectiveReduceMotion ? 'always' : 'user'}>
      <I18nProvider
        language={prefs.language || 'en'}
        onLanguageChange={(lang) => handleUpdatePrefs({ language: lang })}
      >
        <UiPrefsProvider hideExtraInfo={Boolean(prefs.hideExtraInfo)}>
        <div className={`min-h-screen transition-colors duration-200 ease-out ${prefs.theme === 'dark' ? 'dark bg-canvas text-ink' : 'bg-canvas text-ink'}`}>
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
          />

          {/* Main Content Area */}
          <main id="main-content" className="flex-1 min-w-0 relative pt-[max(env(safe-area-inset-top),1rem)] sm:pt-6 pb-36 sm:pb-32 md:pb-24">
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
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={FADE_TRANSITION}
                >
                  <Planner
                    key={`planner-inner-${dataVersion}`}
                    entries={bujoEntries}
                    habits={habits}
                    focusSessions={focusSessions}
                    prefs={prefs}
                    onSendToFocusTimer={handleSendToFocusTimer}
                    onOpenSettings={handleOpenSettings}
                    onGeneratingChange={setIsPlannerGenerating}
                  />
                </motion.div>
              )}

              {viewPhase === 'non-focus' && activeSection === 'journal' && (
                <motion.div
                  key="journal"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={FADE_TRANSITION}
                >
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
                </motion.div>
              )}

              {viewPhase === 'non-focus' && activeSection === 'habits' && (
                <motion.div
                  key="habits"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={FADE_TRANSITION}
                >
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
                </motion.div>
              )}

              {viewPhase === 'non-focus' && activeSection === 'spaces' && (
                <motion.div
                  key="spaces"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={FADE_TRANSITION}
                >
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
                </motion.div>
              )}

              {viewPhase === 'non-focus' && activeSection === 'braindump' && (
                <motion.div
                  key="braindump"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={FADE_TRANSITION}
                >
                  <BrainDump
                    items={brainDumpItems}
                    onUpdateItems={handleUpdateBrainDump}
                    onSendToJournal={handleSendSingleToJournal}
                    currentEnergy={prefs.currentEnergy}
                    onOpenSettings={handleOpenSettings}
                    hasApiKey={hasActiveAiKey(prefs)}
                    spaceItems={spaceItems}
                  />
                </motion.div>
              )}

              {viewPhase === 'non-focus' && activeSection === 'settings' && (
                <motion.div
                  key="settings"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={FADE_TRANSITION}
                >
                  <SettingsSection
                    prefs={prefs}
                    onUpdatePrefs={handleUpdatePrefs}
                    onReloadAllData={handleReloadAllData}
                    onBack={() => {
                      const fallback = (prefs.navOrder && prefs.navOrder[0]) ? prefs.navOrder[0] : 'planner';
                      navigateToSection(previousSection !== 'settings' ? previousSection : fallback);
                    }}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {/* Keep FocusTracker mounted to preserve timer state, countdown, and audio in background */}
            <motion.div
              id="focus-section-container"
              initial={false}
              animate={{ opacity: viewPhase === 'focus' ? 1 : 0 }}
              transition={effectiveReduceMotion ? { duration: 0 } : FADE_TRANSITION}
              onAnimationComplete={() => {
                if (viewPhaseRef.current === 'exiting-from-focus') {
                  setViewPhase('non-focus');
                }
              }}
              className={viewPhase === 'focus' || viewPhase === 'exiting-from-focus' ? 'block' : 'hidden'}
              aria-hidden={viewPhase !== 'focus'}
            >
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
            </motion.div>
          </main>
        </div>

        {/* Unified Floating Action Button (FAB) anchored to Bottom Right (LTR) or Bottom Left (RTL) */}
        <AnimatePresence>
          {fabConfig && !isAnyModalOpen && (
            <motion.button
              id={fabConfig.id}
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FADE_TRANSITION}
              onClick={handleFabClick}
              disabled={activeSection === 'planner' && isPlannerGenerating}
              className={`fixed bottom-24 sm:bottom-8 z-30 w-14 h-14 rounded-2xl bg-accent hover:bg-accent-hover text-accent-fg flex items-center justify-center shadow-xl border border-accent-edge select-none touch-manipulation cursor-pointer disabled:opacity-80 transition-colors duration-150 ease-out ${
                isRTL(prefs.language)
                  ? 'left-5 sm:left-8 right-auto'
                  : 'right-5 sm:right-8 left-auto'
              }`}
              aria-label={fabConfig.label}
              title={fabConfig.label}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={fabConfig.iconKey}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={FAST_FADE}
                  className="flex items-center justify-center"
                >
                  {fabConfig.icon}
                </motion.div>
              </AnimatePresence>
            </motion.button>
          )}
        </AnimatePresence>

        {/* Modals */}
        <ParalysisBusterModal
          isOpen={isParalysisOpen}
          onClose={() => setIsParalysisOpen(false)}
          entries={bujoEntries}
          habits={habits}
          currentEnergy={prefs.currentEnergy}
          onStartFocus={handleSendToFocusTimer}
        />

        <GroundingModal
          isOpen={isGroundingOpen}
          onClose={() => setIsGroundingOpen(false)}
        />

        <EnergyStatusModal
          isOpen={isStatusModalOpen}
          onClose={() => setIsStatusModalOpen(false)}
          prefs={prefs}
          onUpdatePrefs={handleUpdatePrefs}
        />

        </div>
        </UiPrefsProvider>
      </I18nProvider>
    </MotionConfig>
  );
}
