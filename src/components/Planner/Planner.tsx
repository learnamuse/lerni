import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Sparkles,
  Clock,
  Zap,
  Play,
  Calendar,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Hourglass,
  ListTodo,
  ChevronDown,
  ChevronUp,
  X,
  Trash2,
  ArrowLeft,
  Download,
  Check,
  Copy,
  ClipboardPaste,
  Star,
  ListChecks,
  Scale,
  Bot,
} from 'lucide-react';
import {
  BujoEntry,
  Habit,
  FocusSession,
  UserPreferences,
  DayPlan,
  ScheduleBlock,
  SchedulingConstraint,
  hasActiveAiKey,
  isHabitActiveOnDate,
} from '../../types';
import { storage } from '../../utils/storage';
import { getTodayKey, shiftDate, formatDateDisplay, getRelativeDayLabel } from '../../utils/dateUtils';
import { soundEngine } from '../../utils/audioSynth';
import {
  optimizeDailySchedule,
  generateStarterStepsForBlock,
  OptimizationResult,
  derivePaceFromSensoryState,
  buildChatbotPlanningPrompt,
  parseScheduleFromAiResponse,
} from '../../utils/aiScheduler';
import { MaterialExpressiveTimePicker } from '../common/MaterialExpressiveTimePicker';
import { useI18n, formatMinutes } from '../../utils/i18n';
import { downloadScheduleAsText } from '../../utils/scheduleExport';
import { FADE_TRANSITION, FAST_FADE, COLLAPSE_TRANSITION } from '../../utils/motion';
import { useUiPrefs } from '../../utils/uiPrefs';

interface PlannerProps {
  entries: BujoEntry[];
  habits: Habit[];
  focusSessions: FocusSession[];
  prefs: UserPreferences;
  onSendToFocusTimer: (taskTitle: string, minutes?: number) => void;
  onOpenSettings: () => void;
  onGeneratingChange?: (generating: boolean) => void;
}

export const Planner: React.FC<PlannerProps> = ({
  entries,
  habits,
  focusSessions,
  prefs,
  onSendToFocusTimer,
  onOpenSettings,
  onGeneratingChange,
}) => {
  const { t, language, isRtl, localizeDigits } = useI18n();
  const { hideExtraInfo } = useUiPrefs();
  const [selectedDate, setSelectedDate] = useState<string>(getTodayKey());
  const [dayPlan, setDayPlan] = useState<DayPlan | null>(() => storage.getDayPlan(getTodayKey()));
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationStep, setGenerationStep] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [downloadToast, setDownloadToast] = useState<string | null>(null);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [generatingStepsBlockId, setGeneratingStepsBlockId] = useState<string | null>(null);
  const [isPromptCopied, setIsPromptCopied] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const [isHeaderExpanded, setIsHeaderExpanded] = useState(false);

  // Listen for unified FAB click from App
  useEffect(() => {
    const handleFabClick = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (!customEvent.detail || customEvent.detail.section === 'planner') {
        setShowConfigModal(true);
      }
    };
    window.addEventListener('app:fab-clicked', handleFabClick);
    return () => window.removeEventListener('app:fab-clicked', handleFabClick);
  }, []);

  // Sync modal state with app for FAB animation
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('app:modal-state-change', { detail: { isOpen: showConfigModal } })
    );
  }, [showConfigModal]);

  useEffect(() => {
    if (!showConfigModal && !showImportModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showImportModal) {
          setShowImportModal(false);
          setImportError(null);
        } else if (showConfigModal) {
          setShowConfigModal(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showConfigModal, showImportModal]);

  // Planning Configuration state
  const [dayStartTime, setDayStartTime] = useState('09:00');
  const [dayEndTime, setDayEndTime] = useState('18:00');
  const [includeBacklog, setIncludeBacklog] = useState(true);
  const [schedulingConstraint, setSchedulingConstraint] = useState<SchedulingConstraint>('all_priority');
  const [oneTimeInstructions, setOneTimeInstructions] = useState('');

  // Micro-steps expansion tracking
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});
  const [completedMicroSteps, setCompletedMicroSteps] = useState<Record<string, Record<number, boolean>>>({});
  
  // Track expandable schedule blocks (collapsed by default for clean, calm scan, matching Journal expandable items)
  const [expandedBlockIds, setExpandedBlockIds] = useState<Set<string>>(new Set());

  const toggleExpandBlock = (blockId: string) => {
    soundEngine.playPop();
    setExpandedBlockIds((prev) => {
      const next = new Set(prev);
      if (next.has(blockId)) {
        next.delete(blockId);
      } else {
        next.add(blockId);
      }
      return next;
    });
  };

  // Sync plan whenever selectedDate changes
  useEffect(() => {
    const saved = storage.getDayPlan(selectedDate);
    setDayPlan(saved);
    setErrorMessage(null);
    setExpandedBlockIds(new Set());
    setIsHeaderExpanded(false);
  }, [selectedDate]);

  const backlogCandidates = useMemo(() => {
    return entries.filter(
      (e) => e.date < selectedDate && e.status === 'open' && (e.isPriority || e.type === 'task')
    );
  }, [entries, selectedDate]);

  const selectedDayOpenEntriesCount = useMemo(() => {
    return entries.filter((e) => e.date === selectedDate && e.status === 'open').length;
  }, [entries, selectedDate]);

  const selectedDayHabitsCount = useMemo(() => {
    return habits.filter((h) => !h.isArchived && isHabitActiveOnDate(h, selectedDate)).length;
  }, [habits, selectedDate]);

  const windowMinutes = useMemo(() => {
    const [sh, sm] = dayStartTime.split(':').map(Number);
    const [eh, em] = dayEndTime.split(':').map(Number);
    if (Number.isNaN(sh) || Number.isNaN(sm) || Number.isNaN(eh) || Number.isNaN(em)) return 0;
    return eh * 60 + em - (sh * 60 + sm);
  }, [dayStartTime, dayEndTime]);

  const isTimeRangeValid = windowMinutes > 0;

  // Open planning modal
  const handleOpenConfigModal = () => {
    soundEngine.playPop();
    setShowConfigModal(true);
  };

  // Generate / Optimize Schedule with AI
  const handleGenerateSchedule = async () => {
    const hasUserApiKey = hasActiveAiKey(prefs);
    if (!hasUserApiKey) {
      soundEngine.playPop();
      setShowConfigModal(false);
      setErrorMessage(
        t('planner.noApiKeyError', 'Please add your API key in Settings to generate AI-powered features.')
      );
      return;
    }

    setIsGenerating(true);
    onGeneratingChange?.(true);
    setShowConfigModal(false);
    setErrorMessage(null);
    soundEngine.playPop();

    const step1 = t('planner.step1', 'Analyzing journal tasks & cognitive demand...');
    const step2 = t('planner.step2', 'Predicting energy rhythms & sensory constraints...');
    const step3 = t('planner.step3', 'Synthesizing restorative buffers & starter steps...');

    setGenerationStep(step1);
    await new Promise((r) => setTimeout(r, 450));

    setGenerationStep(step2);
    await new Promise((r) => setTimeout(r, 450));

    setGenerationStep(step3);

    try {
      const activeChronotype = prefs.chronotype || 'balanced';
      const assumedPace = derivePaceFromSensoryState(prefs.sensoryState, prefs.currentEnergy);
      const combinedInstructions = [
        prefs.plannerCustomInstructions?.trim(),
        oneTimeInstructions.trim(),
      ].filter(Boolean).join('\n');

      const result: OptimizationResult = await optimizeDailySchedule({
        targetDate: selectedDate,
        entries,
        habits,
        focusSessions,
        prefs,
        chronotype: activeChronotype,
        pace: assumedPace,
        schedulingConstraint,
        customInstructions: combinedInstructions || undefined,
        dayStartTime,
        dayEndTime,
        includeBacklog,
      });

      storage.saveDayPlan(result.plan);
      setDayPlan(result.plan);
      soundEngine.playGentleChime();

      if (result.message && result.source === 'heuristic_fallback') {
        setErrorMessage(`Note: ${result.message}`);
      }
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err.message || t('planner.genError', 'Could not generate schedule.'));
    } finally {
      setIsGenerating(false);
      onGeneratingChange?.(false);
      setGenerationStep('');
    }
  };

  // Generate 2-minute starter steps on demand when "Help me start" is pressed
  const handleHelpMeStart = async (block: ScheduleBlock) => {
    // If steps already exist, toggle open/close
    if (block.microStarterSteps && block.microStarterSteps.length > 0) {
      soundEngine.playPop();
      setExpandedSteps((prev) => ({
        ...prev,
        [block.id]: !prev[block.id],
      }));
      return;
    }

    const hasUserApiKey = hasActiveAiKey(prefs);
    if (!hasUserApiKey) {
      soundEngine.playPop();
      setErrorMessage(
        t('planner.noApiKeyError', 'Please add your API key in Settings to generate AI-powered features.')
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // Generate steps on-demand
    setGeneratingStepsBlockId(block.id);
    soundEngine.playPop();

    try {
      const steps = await generateStarterStepsForBlock(block.title, (block.energyDemand as any) || 'medium', prefs);
      
      if (dayPlan) {
        const updatedBlocks = dayPlan.scheduleBlocks.map((b) =>
          b.id === block.id ? { ...b, microStarterSteps: steps } : b
        );
        const updatedPlan: DayPlan = {
          ...dayPlan,
          scheduleBlocks: updatedBlocks,
        };
        storage.saveDayPlan(updatedPlan);
        setDayPlan(updatedPlan);
      }

      setExpandedSteps((prev) => ({
        ...prev,
        [block.id]: true,
      }));
      soundEngine.playGentleChime();
    } catch (err) {
      console.error('Error generating starter steps:', err);
      // Fallback steps
      const fallbackSteps = [
        t('planner.fallbackStep1', 'Open the workspace or notes for "{task}".').replace('{task}', block.title),
        t('planner.fallbackStep2', 'Set a 2-minute timer and write just one line or sentence.'),
        t('planner.fallbackStep3', 'Give yourself permission to pause or continue gently.'),
      ];

      if (dayPlan) {
        const updatedBlocks = dayPlan.scheduleBlocks.map((b) =>
          b.id === block.id ? { ...b, microStarterSteps: fallbackSteps } : b
        );
        const updatedPlan: DayPlan = {
          ...dayPlan,
          scheduleBlocks: updatedBlocks,
        };
        storage.saveDayPlan(updatedPlan);
        setDayPlan(updatedPlan);
      }

      setExpandedSteps((prev) => ({
        ...prev,
        [block.id]: true,
      }));
    } finally {
      setGeneratingStepsBlockId(null);
    }
  };

  // Toggle single micro starter step completion
  const handleToggleMicroStep = (blockId: string, stepIndex: number) => {
    soundEngine.playPop();
    setCompletedMicroSteps((prev) => {
      const blockSteps = { ...(prev[blockId] || {}) };
      blockSteps[stepIndex] = !blockSteps[stepIndex];
      return {
        ...prev,
        [blockId]: blockSteps,
      };
    });
  };

  // Clear plan (deletes stored plan directly without blocking modal)
  const handleClearPlan = () => {
    soundEngine.playPop();
    storage.deleteDayPlan(selectedDate);
    setDayPlan(null);
  };

  // Download human-readable schedule as .txt file with date + time in filename
  const handleDownloadSchedule = () => {
    if (!dayPlan) return;
    soundEngine.playGentleChime();
    const exportedFilename = downloadScheduleAsText(dayPlan, language);
    setDownloadToast(exportedFilename);
    setTimeout(() => {
      setDownloadToast(null);
    }, 4500);
  };

  // Copy full prompt formatted for external chatbots (ChatGPT, Claude, DeepSeek, etc.)
  const handleCopyPlanningPrompt = async () => {
    soundEngine.playGentleChime();
    const activeChronotype = prefs.chronotype || 'balanced';
    const assumedPace = derivePaceFromSensoryState(prefs.sensoryState, prefs.currentEnergy);
    const combinedInstructions = [
      prefs.plannerCustomInstructions?.trim(),
      oneTimeInstructions.trim(),
    ].filter(Boolean).join('\n');

    const prompt = buildChatbotPlanningPrompt({
      targetDate: selectedDate,
      entries,
      habits,
      focusSessions,
      prefs,
      chronotype: activeChronotype,
      pace: assumedPace,
      schedulingConstraint,
      customInstructions: combinedInstructions || undefined,
      dayStartTime,
      dayEndTime,
      includeBacklog,
    }, language);

    try {
      await navigator.clipboard.writeText(prompt);
      setIsPromptCopied(true);
      setCopyToast(t('planner.copyPromptSuccess', 'Planning prompt copied! Paste it into ChatGPT, Claude, or any chatbot.'));
      setTimeout(() => setIsPromptCopied(false), 2500);
      setTimeout(() => setCopyToast(null), 4500);
    } catch (err) {
      console.error('Clipboard copy error:', err);
    }
  };

  // Import schedule response from external AI chatbot
  const handleImportAiResponse = () => {
    if (!importText.trim()) return;
    try {
      soundEngine.playGentleChime();
      const plan = parseScheduleFromAiResponse(importText, selectedDate);
      storage.saveDayPlan(plan);
      setDayPlan(plan);
      setShowImportModal(false);
      setShowConfigModal(false);
      setImportText('');
      setImportError(null);
      setDownloadToast(t('planner.importSuccess', 'Schedule imported successfully!'));
      setTimeout(() => setDownloadToast(null), 4500);
    } catch (err: any) {
      soundEngine.playPop();
      setImportError(err?.message || t('planner.importInvalidError', 'Could not find a valid schedule in the pasted text.'));
    }
  };

  const isToday = selectedDate === getTodayKey();

  const getEnergyBadgeText = (demand?: string) => {
    if (demand === 'high') {
      return { icon: '💪', label: t('energy.high', 'High') };
    }
    if (demand === 'low') {
      return { icon: '🤏', label: t('energy.low', 'Low') };
    }
    return { icon: '🤌', label: t('energy.med', 'Med') };
  };

  return (
    <div id="planner-section" className="w-full max-w-5xl mx-auto px-4 sm:px-6 pb-24 space-y-6">
      
      {/* Top Banner: Date Navigation & Chevron-Style Expandable Area */}
      <section className="p-4 sm:p-5 rounded-[28px] bg-white dark:bg-surface border border-line dark:border-surface-hover shadow-2xs transition-all">
        <div className="flex items-center justify-between gap-3">
          
          {/* Date Selector with Next / Prev */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center bg-canvas dark:bg-canvas p-1 rounded-2xl border border-line dark:border-line-strong">
              <button
                type="button"
                onClick={() => setSelectedDate((prev) => shiftDate(prev, -1))}
                className="p-2 rounded-xl text-ink dark:text-ink hover:bg-white dark:hover:bg-surface-muted transition-colors cursor-pointer"
                title={t('planner.prevDay', 'Previous Day')}
              >
                <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
              </button>

              <div className="px-3 py-1 text-center min-w-[140px]">
                <div className="text-xs font-bold uppercase tracking-wider text-ink-muted dark:text-ink-muted">
                  {getRelativeDayLabel(selectedDate, language)}
                </div>
                <div className="font-display font-bold text-sm text-ink dark:text-ink">
                  {formatDateDisplay(selectedDate, { showDayOfWeek: false, includeYear: true, lang: language })}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedDate((prev) => shiftDate(prev, 1))}
                className="p-2 rounded-xl text-ink dark:text-ink hover:bg-white dark:hover:bg-surface-muted transition-colors cursor-pointer"
                title={t('planner.nextDay', 'Next Day')}
              >
                <ChevronRight className="w-4 h-4 rtl:rotate-180" />
              </button>
            </div>

            {!isToday && (
              <button
                type="button"
                onClick={() => setSelectedDate(getTodayKey())}
                className="px-3 py-2 rounded-xl bg-canvas dark:bg-canvas text-xs font-bold text-accent-text dark:text-accent border border-line dark:border-line-strong hover:bg-accent-tint-hover transition-colors cursor-pointer"
              >
                {t('planner.jumpToday', 'Jump to Today')}
              </button>
            )}
          </div>

          {/* Chevron Expand Button */}
          <button
            type="button"
            id="btn-toggle-planner-header-actions"
            onClick={() => {
              soundEngine.playPop();
              setIsHeaderExpanded((prev) => !prev);
            }}
            className={`p-2.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-center shrink-0 ${
              isHeaderExpanded
                ? 'bg-accent-tint dark:bg-accent-tint border-accent text-accent-text-strong dark:text-accent shadow-2xs'
                : 'bg-surface-muted dark:bg-surface-sunk border-line-strong dark:border-line-strong text-ink dark:text-ink hover:bg-accent-tint-hover dark:hover:bg-surface-hover'
            }`}
            aria-expanded={isHeaderExpanded}
            aria-label={
              isHeaderExpanded
                ? t('planner.collapseOptions', 'Collapse options')
                : t('planner.expandOptions', 'Expand options')
            }
            title={
              isHeaderExpanded
                ? t('planner.collapseOptions', 'Collapse options')
                : t('planner.scheduleOptions', 'Schedule options')
            }
          >
            <ChevronDown className={`w-5 h-5 transition-transform duration-150 ease-out ${isHeaderExpanded ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {/* Chevron-Style Expandable Area: Download .txt and Clear Plan buttons */}
        <AnimatePresence>
          {isHeaderExpanded && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={COLLAPSE_TRANSITION}
              className="overflow-hidden"
            >
              <div className="pt-4 mt-4 border-t border-line dark:border-surface-hover flex items-center gap-2.5 flex-wrap">
                {/* Download Plan as Text File Button */}
                <button
                  type="button"
                  id="btn-download-schedule-txt"
                  onClick={handleDownloadSchedule}
                  disabled={!dayPlan || dayPlan.scheduleBlocks.length === 0}
                  className="px-3.5 py-2 rounded-xl bg-accent-tint dark:bg-accent-tint hover:bg-accent-tint-done dark:hover:bg-accent-tint-done text-accent-text-strong dark:text-accent border border-accent/50 text-xs font-bold flex items-center gap-2 transition-colors duration-150 ease-out cursor-pointer shadow-2xs disabled:opacity-40 disabled:cursor-not-allowed"
                  title={t('planner.downloadTxtTitle', 'Download schedule as a readable text file for sharing or offline use')}
                >
                  <Download className="w-4 h-4" />
                  <span>{t('planner.downloadTxt', 'Download .txt')}</span>
                </button>

                {/* Clear All Plans / Clear Schedule Button */}
                <button
                  type="button"
                  id="btn-clear-plan"
                  onClick={handleClearPlan}
                  disabled={!dayPlan}
                  className="px-3.5 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/50 text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  title={t('planner.clearPlan', 'Clear Plan')}
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{t('planner.clearPlan', 'Clear Plan')}</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* Global Status / Progress & Feedback Notifications */}
      <AnimatePresence>
        {isGenerating && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FAST_FADE}
            className="p-4 rounded-2xl bg-gradient-to-r from-accent-tint to-canvas-soft dark:from-surface dark:to-canvas-soft border border-accent/50 text-xs font-bold text-accent-text-strong dark:text-accent flex items-center gap-3 shadow-xs"
          >
            <Hourglass className="w-4 h-4 shrink-0 text-accent-text dark:text-accent opacity-80" />
            <span>{generationStep || t('planner.synthesizingDefault', 'Synthesizing energy-aware daily schedule...')}</span>
          </motion.div>
        )}

        {errorMessage && (
          <motion.div
            id="planner-api-key-alert"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FAST_FADE}
            className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3 shadow-xs"
          >
            <div className="flex items-start gap-2.5 flex-1">
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">
                <span className="font-medium">{errorMessage}</span>
                {(/quota|api key|کلید|تنظیمات/i.test(errorMessage) || !hasActiveAiKey(prefs)) && (
                  <button
                    id="btn-planner-go-to-settings"
                    type="button"
                    onClick={onOpenSettings}
                    className="mx-2 font-bold underline text-accent-text dark:text-accent hover:opacity-80 transition-opacity cursor-pointer"
                  >
                    {t('planner.openSettingsLink', 'Go to Settings')}
                  </button>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="p-1 rounded-full hover:bg-amber-200/50 dark:hover:bg-amber-900/50 text-amber-700 dark:text-amber-300 transition-colors shrink-0 cursor-pointer"
              aria-label={t('common.close', 'Close')}
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}

        {downloadToast && (
          <motion.div
            id="planner-download-success-toast"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FAST_FADE}
            className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-300 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-100 flex items-center justify-between gap-3 shadow-xs"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-xl bg-emerald-100 dark:bg-emerald-900/60 flex items-center justify-center shrink-0">
                <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-300 stroke-[2.5]" />
              </div>
              <div className="min-w-0">
                <span className="font-bold">{t('planner.downloadSuccess', 'Schedule exported to .txt successfully!')}</span>
                <span className="block text-[11px] opacity-80 font-mono truncate mt-0.5">
                  {downloadToast}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDownloadToast(null)}
              className="p-1 rounded-full hover:bg-emerald-200/50 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 transition-colors shrink-0 cursor-pointer"
              aria-label={t('common.close', 'Close')}
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
        {copyToast && (
          <motion.div
            id="planner-copy-toast"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FAST_FADE}
            className="p-3.5 rounded-2xl bg-accent-tint dark:bg-accent-tint border border-accent text-xs text-accent-text-strong dark:text-accent flex items-center justify-between gap-3 shadow-xs"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-xl bg-accent text-accent-fg flex items-center justify-center shrink-0">
                <Check className="w-4 h-4 stroke-[2.5]" />
              </div>
              <div className="min-w-0">
                <span className="font-bold">{copyToast}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCopyToast(null)}
              className="p-1 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-accent-text-strong dark:text-accent transition-colors shrink-0 cursor-pointer"
              aria-label={t('common.close', 'Close')}
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Generated Schedule Details or Pre-Generation Guide State */}
      {dayPlan ? (
        <div className="space-y-6">
          
          {/* Time-Blocked Schedule */}
          <section className="space-y-3">
            <div className="flex items-center justify-between px-1 flex-wrap gap-2">
              <h3 className="font-display text-base font-bold text-ink dark:text-ink flex items-center gap-2">
                <span>{t('planner.schedule', 'Schedule')}</span>
              </h3>
              <div className="flex items-center gap-2 flex-wrap">
                {dayPlan.scheduleBlocks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      const areAllOpen = dayPlan.scheduleBlocks.every((b) => expandedBlockIds.has(b.id));
                      if (areAllOpen) {
                        setExpandedBlockIds(new Set());
                      } else {
                        setExpandedBlockIds(new Set(dayPlan.scheduleBlocks.map((b) => b.id)));
                      }
                    }}
                    className="px-2.5 py-1 rounded-xl text-xs font-bold text-ink-muted dark:text-accent-ink-badge bg-canvas dark:bg-canvas hover:bg-accent-tint-hover dark:hover:bg-accent-tint-hover border border-line dark:border-line-strong flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
                  >
                    {dayPlan.scheduleBlocks.every((b) => expandedBlockIds.has(b.id)) ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {dayPlan.scheduleBlocks.every((b) => expandedBlockIds.has(b.id))
                        ? t('planner.collapseAll', 'Collapse All')
                        : t('planner.expandAll', 'Expand All')}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  id="btn-download-schedule-section"
                  onClick={handleDownloadSchedule}
                  className="px-2.5 py-1 rounded-xl text-xs font-bold text-accent-text-strong dark:text-accent bg-canvas dark:bg-canvas hover:bg-accent-tint-hover dark:hover:bg-accent-tint-hover border border-line dark:border-line-strong flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer shadow-2xs"
                  title={t('planner.downloadTxtTitle', 'Download schedule as a readable text file for sharing or offline use')}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('planner.downloadTxt', 'Download .txt')}</span>
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {dayPlan.scheduleBlocks.map((block, idx) => {
                const isBreak = block.isBreak || block.type === 'break' || block.type === 'micro_reset';
                const isExpanded = expandedBlockIds.has(block.id);
                const isStepsOpen = expandedSteps[block.id] ?? false;
                const blockStepStatus = completedMicroSteps[block.id] || {};
                const energyMeta = getEnergyBadgeText(block.energyDemand);

                const timeStart = localizeDigits(block.startTime);
                const timeEnd = localizeDigits(block.endTime);
                const durationFormatted = formatMinutes(block.durationMinutes, language);

                return (
                  <motion.div
                    key={block.id || idx}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={FAST_FADE}
                    className={`p-4 sm:p-5 rounded-[24px] border transition-all ${
                      isBreak
                        ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900/50'
                        : block.energyDemand === 'high'
                        ? 'bg-white dark:bg-surface border-accent/80 shadow-2xs'
                        : 'bg-white dark:bg-surface border-line dark:border-surface-hover shadow-2xs'
                    }`}
                  >
                    {/* Collapsed Top Header: Time, Duration, Energy Level, Title, and Chevron */}
                    <div
                      onClick={() => toggleExpandBlock(block.id)}
                      className="flex items-center justify-between gap-3 cursor-pointer select-none group"
                    >
                      <div className="space-y-1.5 flex-1 min-w-0">
                        {/* Time & Badges */}
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent">
                            {timeStart} - {timeEnd}
                          </span>
                          <span className="text-xs text-ink-muted dark:text-ink-soft">
                            ({durationFormatted})
                          </span>

                          {/* Energy Badge - energy emoji followed by Low/Med/High */}
                          <span className="px-2 py-0.5 rounded-full bg-surface-muted dark:bg-surface-muted text-ink-muted dark:text-accent text-[11px] font-semibold border border-line dark:border-line flex items-center gap-1">
                            <span>{energyMeta.icon}</span>
                            <span>{energyMeta.label}</span>
                          </span>

                          {isBreak && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200">
                              {t('planner.restBreak', 'Restorative Break')}
                            </span>
                          )}
                        </div>

                        {/* Title of that time box / entry */}
                        <div className="font-display text-sm sm:text-base font-bold text-ink dark:text-ink truncate">
                          {block.title}
                        </div>
                      </div>

                      {/* Right: Expand / Collapse Down Arrow (Journal style) */}
                      <div className="shrink-0 self-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleExpandBlock(block.id);
                          }}
                          className={`p-1.5 rounded-full transition-all cursor-pointer ${
                            isExpanded
                              ? 'bg-surface-muted dark:bg-surface-muted text-ink dark:text-ink'
                              : 'text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-muted hover:text-ink dark:hover:text-ink'
                          }`}
                          title={isExpanded ? t('journal.hideButtons') : t('journal.showButtons')}
                          aria-label={isExpanded ? t('journal.hideButtons') : t('journal.showButtons')}
                        >
                          <ChevronDown
                            className={`w-4 h-4 transition-transform duration-200 ${
                              isExpanded ? 'rotate-180 text-accent-text dark:text-accent' : ''
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {/* Downward Expandable Area: Description and Bottom Buttons */}
                    <AnimatePresence>
                      {isExpanded && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={COLLAPSE_TRANSITION}
                          onClick={(e) => e.stopPropagation()}
                          className="overflow-hidden cursor-default"
                        >
                          <div className="mt-3 pt-3 border-t border-line dark:border-line space-y-3">
                            {/* Description of the task */}
                            {block.executiveRationale && (
                              <div className="text-xs text-ink-muted dark:text-ink-muted leading-relaxed">
                                {block.executiveRationale}
                              </div>
                            )}

                            {/* Buttons at the bottom of the entry */}
                            <div className="flex items-center gap-2 flex-wrap pt-0.5">
                              {!isBreak && (
                                <button
                                  type="button"
                                  onClick={() => onSendToFocusTimer(block.title, block.durationMinutes)}
                                  className="px-3 py-1.5 rounded-full bg-surface-muted dark:bg-surface-muted hover:bg-accent-tint-hover text-accent-text-strong dark:text-accent-soft-bright text-xs font-bold flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
                                  title={t('planner.focusBtnTitle', 'Start Focus Timer for this block')}
                                >
                                  <Play className="w-3.5 h-3.5 fill-current text-accent-text dark:text-accent" />
                                  <span>{t('planner.focusBtn', 'Focus')}</span>
                                </button>
                              )}

                              {!isBreak && (
                                <button
                                  type="button"
                                  onClick={() => handleHelpMeStart(block)}
                                  disabled={generatingStepsBlockId === block.id}
                                  className="px-3 py-1.5 rounded-full bg-accent-tint dark:bg-accent-tint hover:bg-accent-tint-done text-accent-text-strong dark:text-accent-soft-bright text-xs font-bold flex items-center gap-1.5 transition-all shadow-2xs disabled:opacity-75 cursor-pointer"
                                  title={t('planner.helpMeStartTitle', 'Generate gentle 2-minute starter steps')}
                                >
                                  {generatingStepsBlockId === block.id ? (
                                    <Hourglass className="w-3.5 h-3.5 text-accent-text dark:text-accent opacity-80" />
                                  ) : (
                                    <Sparkles className="w-3.5 h-3.5 text-accent-text dark:text-accent" />
                                  )}
                                  <span>
                                    {generatingStepsBlockId === block.id
                                      ? t('planner.generatingShort', 'Generating...')
                                      : t('planner.helpMeStart', 'Help me start')}
                                  </span>
                                  {block.microStarterSteps && block.microStarterSteps.length > 0 && (
                                    isStepsOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                            </div>

                            {/* Expandable 2-Minute Micro Starter Steps */}
                            <AnimatePresence>
                              {isStepsOpen && block.microStarterSteps && (
                                <motion.div
                                  initial={{ height: 0, opacity: 0 }}
                                  animate={{ height: 'auto', opacity: 1 }}
                                  exit={{ height: 0, opacity: 0 }}
                                  transition={COLLAPSE_TRANSITION}
                                  className="overflow-hidden mt-2 pt-2 border-t border-line/70 dark:border-line-strong/70"
                                >
                                  <div className="space-y-1.5 bg-canvas dark:bg-canvas p-3 rounded-2xl border border-line dark:border-line-strong">
                                    <div className="text-[11px] font-bold text-accent-text dark:text-accent flex items-center gap-1">
                                      <Zap className="w-3 h-3" />
                                      <span>{t('planner.adhdSteps', 'ADHD Initiation Steps (Break through task paralysis):')}</span>
                                    </div>
                                    <div className="space-y-1.5 pt-1">
                                      {block.microStarterSteps.map((step, sIdx) => {
                                        const isDone = blockStepStatus[sIdx] ?? false;
                                        return (
                                          <button
                                            key={sIdx}
                                            type="button"
                                            onClick={() => handleToggleMicroStep(block.id, sIdx)}
                                            className={`w-full text-start p-2 rounded-xl flex items-center gap-2 text-xs transition-colors cursor-pointer ${
                                              isDone
                                                ? 'bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent line-through'
                                                : 'bg-white dark:bg-surface text-ink dark:text-ink hover:bg-canvas'
                                            }`}
                                          >
                                            <span className="w-4 h-4 rounded-md border border-accent flex items-center justify-center text-[10px] font-bold shrink-0">
                                              {isDone ? '✓' : localizeDigits(sIdx + 1)}
                                            </span>
                                            <span className="flex-1">{step}</span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                  </motion.div>
                );
              })}
            </div>
          </section>

        </div>
      ) : (
        /* Empty / Pre-Generation Guide State */
        <section className="p-8 sm:p-10 rounded-[32px] bg-white dark:bg-surface border border-line dark:border-surface-hover text-center space-y-4">
          <div className="w-16 h-16 rounded-3xl bg-accent-tint dark:bg-accent-tint border border-accent/50 mx-auto flex items-center justify-center text-accent-text-strong dark:text-accent">
            <Calendar className="w-8 h-8" />
          </div>

          <div className="space-y-1.5 max-w-md mx-auto">
            <h3 className="font-display text-lg font-bold text-ink dark:text-ink">
              {t('planner.emptyTitle', 'No Schedule Planned for {day}').replace(
                '{day}',
                getRelativeDayLabel(selectedDate, language)
              )}
            </h3>
            {!hideExtraInfo && (
              <p className="text-xs text-ink-muted dark:text-ink-soft leading-relaxed">
                {t(
                  'planner.emptyDesc',
                  'Structure your day with energy-aware AI scheduling, or copy the prompt into ChatGPT or Claude and paste the response back here.'
                )}
              </p>
            )}
          </div>

          <div className="flex items-center justify-center gap-3 flex-wrap pt-1">
            <button
              type="button"
              onClick={handleOpenConfigModal}
              className="px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg font-bold text-xs flex items-center gap-2 shadow-xs transition-colors duration-150 ease-out cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{t('planner.planSchedule', 'Plan Schedule')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playPop();
                setShowImportModal(true);
              }}
              className="px-4 py-2.5 rounded-xl bg-white dark:bg-surface-sunk hover:bg-surface-hover dark:hover:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
            >
              <ClipboardPaste className="w-4 h-4 text-accent-text dark:text-accent" />
              <span>{t('planner.importChatbotResponse', 'Import AI Response')}</span>
            </button>
          </div>
        </section>
      )}

      {/* Planning & Rhythm Options Full-Screen Window */}
      <AnimatePresence>
        {showConfigModal && (
          <motion.div
            id="planner-config-fullscreen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FADE_TRANSITION}
            dir={isRtl ? 'rtl' : 'ltr'}
            className="fixed inset-0 z-50 w-full h-full bg-canvas-soft dark:bg-canvas text-ink dark:text-ink flex flex-col overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label={t('planner.modalTitle', 'Step back and hand it over to me')}
          >
            {/* Header */}
            <div className="shrink-0 sticky top-0 z-20 bg-canvas-soft/95 dark:bg-canvas/95 backdrop-blur-md px-4 sm:px-8 py-3.5 border-b border-line dark:border-surface-hover">
              <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setShowConfigModal(false);
                    }}
                    className="min-w-[44px] min-h-[44px] px-2.5 -ms-2 rounded-xl text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-sunk dark:hover:bg-surface-sunk transition-colors flex items-center justify-center gap-1.5 font-bold text-sm shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    aria-label={t('common.back', 'Back')}
                  >
                    <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
                    <span className="hidden sm:inline whitespace-nowrap">{t('common.back', 'Back')}</span>
                  </button>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent-soft-bright flex items-center justify-center shrink-0">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-display text-base sm:text-lg font-bold text-ink dark:text-ink leading-tight truncate">
                        {t('planner.modalTitle', 'Step back and hand it over to me')}
                      </h2>
                      <p className="text-xs text-ink-muted dark:text-ink-soft font-medium truncate">
                        {formatDateDisplay(selectedDate, { showDayOfWeek: true, includeYear: true, lang: language })}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Scrollable Form Content */}
            <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-8 py-5 sm:py-6">
              <div className="max-w-2xl mx-auto space-y-4">
                {/* Day Readiness Context Line */}
                <div className="px-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-ink-muted dark:text-ink-muted">
                  <span className="font-semibold">
                    {t('planner.openItemsSummary', '{entries} open entries · {habits} active habits')
                      .replace('{entries}', localizeDigits(selectedDayOpenEntriesCount))
                      .replace('{habits}', localizeDigits(selectedDayHabitsCount))}
                  </span>
                  {backlogCandidates.length > 0 && (
                    <span className="text-ink-muted dark:text-ink-soft">
                      {t('planner.backlogQueueCount', '{count} backlog tasks queued').replace(
                        '{count}',
                        localizeDigits(backlogCandidates.length)
                      )}
                    </span>
                  )}
                </div>

                {/* No API Key Callout */}
                {!hasActiveAiKey(prefs) && (
                  <div className="p-4 rounded-2xl bg-accent-tint/75 dark:bg-accent-tint/50 border border-accent/60 text-xs text-accent-text-strong dark:text-accent-tint-done-fg flex items-start gap-2.5 shadow-2xs">
                    <Sparkles className="w-4 h-4 text-accent-text dark:text-accent shrink-0 mt-0.5" />
                    <div className="flex-1 leading-relaxed">
                      <span className="font-semibold">
                        {t('planner.noKeyChatbotAlternative', 'No API key? You can copy the planning prompt to use ChatGPT, Claude, or DeepSeek for free, then import the response here.')}
                      </span>{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setShowConfigModal(false);
                          onOpenSettings();
                        }}
                        className="font-bold underline text-accent-text dark:text-accent hover:opacity-80 cursor-pointer"
                      >
                        {t('planner.openSettingsLink', 'Go to Settings')}
                      </button>
                    </div>
                  </div>
                )}

                {/* Card 1: Active Time Range */}
                <div className="bg-white dark:bg-surface border border-line dark:border-line rounded-[24px] p-4 sm:p-5 shadow-2xs space-y-3.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-accent-text dark:text-accent" />
                      <span>{t('planner.activeRange', 'Time Range')}</span>
                    </label>
                    {isTimeRangeValid ? (
                      <span className="text-xs font-semibold text-ink-muted dark:text-ink-soft" dir="ltr">
                        {t('planner.rangeSummary', '{start} – {end} · {duration}')
                          .replace('{start}', localizeDigits(dayStartTime))
                          .replace('{end}', localizeDigits(dayEndTime))
                          .replace('{duration}', formatMinutes(windowMinutes, language))}
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-red-600 dark:text-red-400">
                        {t('planner.endAfterStartError', 'End time must be after start')}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <span className="text-xs text-ink-muted dark:text-ink-soft font-semibold block">
                        {t('planner.startTime', 'Start Time')}
                      </span>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 min-w-0">
                          <MaterialExpressiveTimePicker
                            value={dayStartTime}
                            onChange={(newTime) => setDayStartTime(newTime || '08:30')}
                            label={t('planner.startTime', 'Start Time')}
                            placeholder={localizeDigits('08:30')}
                            allowClear={false}
                            buttonClassName="w-full justify-between"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const now = new Date();
                            const hh = String(now.getHours()).padStart(2, '0');
                            const mm = String(now.getMinutes()).padStart(2, '0');
                            setDayStartTime(`${hh}:${mm}`);
                            soundEngine.playPop();
                          }}
                          className="min-h-[44px] px-3.5 rounded-xl bg-surface-muted dark:bg-surface-hover hover:bg-surface-hover dark:hover:bg-line-strong text-accent-text-strong dark:text-accent-tint-done-fg text-xs font-bold transition-colors duration-150 ease-out flex items-center gap-1.5 cursor-pointer shrink-0 border border-line dark:border-line-strong"
                          title={t('planner.setNowTitle', 'Set to current time')}
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>{t('planner.now', 'Now')}</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-xs text-ink-muted dark:text-ink-soft font-semibold block">
                        {t('planner.endTime', 'End Time')}
                      </span>
                      <MaterialExpressiveTimePicker
                        value={dayEndTime}
                        onChange={(newTime) => setDayEndTime(newTime || '18:00')}
                        label={t('planner.endTime', 'End Time')}
                        placeholder={localizeDigits('18:00')}
                        allowClear={false}
                        buttonClassName="w-full justify-between"
                      />
                    </div>
                  </div>
                </div>

                {/* Card 2: Scheduling Goal & Backlog */}
                <div className="bg-white dark:bg-surface border border-line dark:border-line rounded-[24px] p-4 sm:p-5 shadow-2xs space-y-4">
                  <div className="space-y-2.5">
                    <label className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-accent-text dark:text-accent" />
                      <span>{t('planner.constraintTitle', 'Task Scheduling Goal')}</span>
                    </label>
                    <div className="grid grid-cols-1 gap-2" role="radiogroup" aria-label={t('planner.constraintTitle', 'Task Scheduling Goal')}>
                      {[
                        {
                          id: 'all_priority' as const,
                          Icon: Star,
                          title: t('planner.constraintAllPriority', 'All priority tasks must be done in this range'),
                          desc: t('planner.goalPriorityDesc', 'Guarantees all starred & urgent tasks are scheduled'),
                        },
                        {
                          id: 'all_tasks' as const,
                          Icon: ListChecks,
                          title: t('planner.constraintAllTasks', 'All tasks must be done in this range'),
                          desc: t('planner.goalAllDesc', 'Fits all pending items by optimizing block sizes'),
                        },
                        {
                          id: 'balanced' as const,
                          Icon: Scale,
                          title: t('planner.constraintBalanced', 'Balanced capacity (fit comfortably based on energy)'),
                          desc: t('planner.goalBalancedDesc', 'Schedules comfortably without cognitive overload'),
                        },
                      ].map((opt) => {
                        const isSelected = schedulingConstraint === opt.id;
                        const GoalIcon = opt.Icon;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            onClick={() => {
                              soundEngine.playPop();
                              setSchedulingConstraint(opt.id);
                            }}
                            className={`min-h-[56px] p-3.5 rounded-2xl text-start transition-colors duration-150 ease-out flex items-center gap-3 border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                              isSelected
                                ? 'bg-accent-tint/85 dark:bg-accent-tint border-accent text-accent-text-strong dark:text-accent-tint-done-fg shadow-2xs'
                                : 'bg-canvas-soft dark:bg-surface-sunk border-line dark:border-line text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-hover'
                            }`}
                          >
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                                isSelected
                                  ? 'bg-accent text-accent-fg'
                                  : 'bg-surface-sunk dark:bg-line text-accent-text dark:text-accent'
                              }`}
                            >
                              <GoalIcon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="font-bold text-xs sm:text-[13px] leading-snug text-ink dark:text-ink">
                                {opt.title}
                              </div>
                              {!hideExtraInfo && (
                                <div className="text-xs text-ink-muted dark:text-ink-soft mt-0.5 leading-snug">
                                  {opt.desc}
                                </div>
                              )}
                            </div>
                            <div
                              className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                                isSelected
                                  ? 'bg-accent border-accent text-accent-fg'
                                  : 'border-line-strong dark:border-line-strong'
                              }`}
                            >
                              {isSelected && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Priority Backlog Toggle */}
                  <div className="pt-3.5 border-t border-surface-muted dark:border-surface-hover">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={includeBacklog}
                      onClick={() => {
                        soundEngine.playPop();
                        setIncludeBacklog((prev) => !prev);
                      }}
                      className="w-full flex items-center justify-between gap-3 text-start cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-xl p-1 -m-1"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#F2EFFA] dark:bg-[#272235] text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0 mt-0.5">
                          <ListTodo className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-bold text-ink dark:text-ink">
                            {t('planner.includeBacklog', 'Include Priority Backlog Tasks')}
                          </div>
                          {!hideExtraInfo && (
                            <p className="text-xs text-ink-muted dark:text-ink-soft leading-relaxed">
                              {t(
                                'planner.backlogIncludeDetail',
                                'Pulls {count} unfinished priority or overdue tasks into the optimization pass.'
                              ).replace('{count}', localizeDigits(backlogCandidates.length))}
                            </p>
                          )}
                        </div>
                      </div>

                      <div
                        className={`w-11 h-6 rounded-full p-0.5 transition-colors duration-150 shrink-0 ${
                          includeBacklog ? 'bg-accent' : 'bg-line dark:bg-line-strong'
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform duration-150 ${
                            includeBacklog
                              ? 'translate-x-5 rtl:-translate-x-5'
                              : 'translate-x-0'
                          }`}
                        />
                      </div>
                    </button>
                  </div>
                </div>

                {/* Card 3: One-Time Instructions & External Chatbot Option */}
                <div className="bg-white dark:bg-surface border border-line dark:border-line rounded-[24px] p-4 sm:p-5 shadow-2xs space-y-4">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-accent-text dark:text-accent" />
                        <span>{t('planner.oneTimeInstructions', 'One-Time Custom Instructions')}</span>
                      </label>
                      {oneTimeInstructions && (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playPop();
                            setOneTimeInstructions('');
                          }}
                          className="text-xs font-semibold text-ink-muted hover:text-ink dark:text-ink-soft dark:hover:text-ink cursor-pointer px-1.5 py-0.5 rounded-lg hover:bg-surface-muted dark:hover:bg-surface-hover"
                        >
                          {t('planner.clearBtn', 'Clear')}
                        </button>
                      )}
                    </div>

                    <textarea
                      value={oneTimeInstructions}
                      onChange={(e) => setOneTimeInstructions(e.target.value)}
                      placeholder={t('planner.oneTimeInstructionsPlaceholder', 'e.g. Schedule gym after 4 PM, keep morning meeting-free, break down math homework...')}
                      rows={3}
                      className="w-full p-3.5 rounded-2xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line-strong text-xs sm:text-[13px] text-ink dark:text-ink placeholder:text-[#79747E] dark:placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-accent resize-none transition-all leading-relaxed"
                    />

                    {/* Quick Starter Chips */}
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        t('planner.quickChip1', 'Include lunch break'),
                        t('planner.quickChip2', 'Keep morning lighter'),
                        t('planner.quickChip3', 'Group similar tasks'),
                      ].map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => {
                            soundEngine.playPop();
                            setOneTimeInstructions((prev) =>
                              prev.trim() ? `${prev.trim()}, ${chip}` : chip
                            );
                          }}
                          className="min-h-[32px] px-2.5 py-1 rounded-xl bg-canvas-soft dark:bg-surface-muted hover:bg-accent-tint dark:hover:bg-surface-hover border border-line dark:border-line-strong text-xs font-medium text-ink-muted dark:text-ink-muted transition-colors cursor-pointer"
                        >
                          + {chip}
                        </button>
                      ))}
                    </div>

                    {!hideExtraInfo && prefs.plannerCustomInstructions?.trim() && (
                      <p className="text-xs text-ink-muted dark:text-ink-soft">
                        {t(
                          'planner.savedInstructionsIncluded',
                          'Your saved default instructions from Settings are automatically included.'
                        )}
                      </p>
                    )}
                  </div>

                  {/* External Chatbot Prompt / Import Section */}
                  <div className="pt-3.5 border-t border-surface-muted dark:border-surface-hover space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5">
                        <Bot className="w-4 h-4 text-accent-text dark:text-accent" />
                        <span>{t('planner.externalChatbotTitle', 'External AI Chatbot Workflow')}</span>
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        id="btn-planner-copy-prompt"
                        onClick={handleCopyPlanningPrompt}
                        className="min-h-[44px] px-4 py-2.5 rounded-xl bg-accent-tint dark:bg-accent-tint hover:bg-accent-tint-done dark:hover:bg-accent-tint-done text-accent-text-strong dark:text-accent border border-accent/60 text-xs font-bold flex items-center justify-center gap-2 transition-colors duration-150 ease-out cursor-pointer"
                        title={t('planner.copyPrompt', 'Copy Prompt for Chatbot')}
                      >
                        {isPromptCopied ? <Check className="w-4 h-4 text-accent-text dark:text-accent" /> : <Copy className="w-4 h-4" />}
                        <span>
                          {isPromptCopied
                            ? t('planner.promptCopiedBtn', 'Prompt Copied!')
                            : t('planner.copyPromptShort', 'Copy Prompt')}
                        </span>
                      </button>

                      <button
                        type="button"
                        id="btn-planner-import-modal-open"
                        onClick={() => {
                          soundEngine.playPop();
                          setShowImportModal(true);
                        }}
                        className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white dark:bg-surface-sunk hover:bg-surface-hover dark:hover:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong text-xs font-bold flex items-center justify-center gap-2 transition-colors duration-150 ease-out shadow-2xs cursor-pointer"
                        title={t('planner.importChatbotResponse', 'Import AI Response')}
                      >
                        <ClipboardPaste className="w-4 h-4 text-accent-text dark:text-accent" />
                        <span>{t('planner.importChatbotResponse', 'Import AI Response')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Sticky Action Bar */}
            <div className="shrink-0 sticky bottom-0 z-20 bg-canvas-soft/95 dark:bg-canvas/95 backdrop-blur-md px-4 sm:px-8 py-3.5 border-t border-line dark:border-surface-hover">
              <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
                <div className="hidden sm:flex items-center gap-2 text-xs text-ink-muted dark:text-ink-soft font-medium truncate">
                  <span dir="ltr">
                    {`${localizeDigits(dayStartTime)}–${localizeDigits(dayEndTime)}`}
                  </span>
                  <span>·</span>
                  <span>
                    {schedulingConstraint === 'all_priority'
                      ? t('planner.shortPriority', 'Priority first')
                      : schedulingConstraint === 'all_tasks'
                        ? t('planner.shortAll', 'All tasks')
                        : t('planner.shortBalanced', 'Balanced')}
                  </span>
                </div>

                <div className="flex items-center gap-2.5 flex-1 sm:flex-initial justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setShowConfigModal(false);
                    }}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold text-ink-muted dark:text-ink-muted hover:bg-surface-sunk dark:hover:bg-surface-sunk transition-colors cursor-pointer"
                  >
                    {t('common.cancel', 'Cancel')}
                  </button>

                  <button
                    type="button"
                    id="btn-planner-start-planning"
                    onClick={handleGenerateSchedule}
                    disabled={isGenerating || !isTimeRangeValid}
                    className="flex-1 sm:flex-initial min-h-[44px] px-6 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg text-xs font-bold shadow-sm flex items-center justify-center gap-2 transition-colors duration-150 ease-out disabled:opacity-50 cursor-pointer"
                  >
                    {isGenerating ? <Hourglass className="w-4 h-4 opacity-80" /> : <Sparkles className="w-4 h-4" />}
                    <span>{dayPlan ? t('planner.reoptimize', 'Re-optimize Schedule') : t('planner.startPlanning', 'Start Planning')}</span>
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Import Schedule from AI Chatbot Modal */}
      <AnimatePresence>
        {showImportModal && (
          <div
            onClick={() => {
              setShowImportModal(false);
              setImportError(null);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FADE_TRANSITION}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl max-h-[90vh] bg-white dark:bg-surface border border-line dark:border-line rounded-[28px] shadow-2xl overflow-hidden flex flex-col"
              role="dialog"
              aria-modal="true"
              aria-label={t('planner.importModalTitle', 'Import Schedule from AI Chatbot')}
            >
              {/* Header */}
              <div className="p-5 border-b border-line dark:border-line flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-accent-tint dark:bg-accent-tint border border-accent/50 flex items-center justify-center text-accent-text-strong dark:text-accent shrink-0">
                    <ClipboardPaste className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-bold text-ink dark:text-ink truncate">
                      {t('planner.importModalTitle', 'Import Schedule from AI Chatbot')}
                    </h3>
                    {!hideExtraInfo && (
                      <p className="text-xs text-ink-muted dark:text-ink-soft truncate">
                        {t('planner.importModalDesc', 'Paste the response from ChatGPT, Claude, DeepSeek, or any AI tool to instantly load your schedule into Lerni.')}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    setShowImportModal(false);
                    setImportError(null);
                  }}
                  className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 text-ink-muted dark:text-ink-muted transition-colors cursor-pointer shrink-0"
                  aria-label={t('common.close', 'Close')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 space-y-3.5 overflow-y-auto">
                {!hideExtraInfo && (
                  <div className="text-xs text-ink-muted dark:text-ink-muted bg-canvas dark:bg-canvas p-3.5 rounded-2xl border border-line dark:border-line-strong space-y-1.5">
                    <div className="font-bold text-ink dark:text-ink">
                      {t('planner.guideTitle', 'Quick 3-Step Guide:')}
                    </div>
                    <ol className="list-decimal list-inside space-y-1 leading-relaxed">
                      <li>{t('planner.guideStep1', 'Click "Copy Prompt" in the planning settings.')}</li>
                      <li>{t('planner.guideStep2', 'Paste it into ChatGPT, Claude, or DeepSeek.')}</li>
                      <li>{t('planner.guideStep3', 'Copy the chatbot response or JSON block and paste it below.')}</li>
                    </ol>
                  </div>
                )}

                <textarea
                  value={importText}
                  onChange={(e) => {
                    setImportText(e.target.value);
                    if (importError) setImportError(null);
                  }}
                  placeholder={t('planner.importPlaceholder', 'Paste the chatbot response or JSON block here...')}
                  rows={8}
                  className="w-full p-3.5 rounded-2xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line-strong text-xs font-mono text-ink dark:text-ink placeholder:font-sans placeholder:text-[#79747E] dark:placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-accent resize-none"
                  autoFocus
                />

                {importError && (
                  <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900/60 text-xs text-red-800 dark:text-red-200 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                    <span>{importError}</span>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="p-4 border-t border-line dark:border-line bg-canvas-soft dark:bg-canvas flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    setShowImportModal(false);
                    setImportError(null);
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold text-ink-muted dark:text-ink-muted hover:bg-surface-sunk dark:hover:bg-surface-sunk transition-colors cursor-pointer"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="button"
                  id="btn-submit-import-schedule"
                  onClick={handleImportAiResponse}
                  disabled={!importText.trim()}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-xs font-bold transition-colors shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <ClipboardPaste className="w-4 h-4" />
                  <span>{t('planner.importSubmit', 'Import Schedule')}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
};
