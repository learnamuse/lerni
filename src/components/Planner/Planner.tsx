import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Sparkles,
  Clock,
  Zap,
  Play,
  Calendar,
  AlertCircle,
  Hourglass,
  ListTodo,
  ChevronDown,
  ChevronUp,
  X,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Download,
  Check,
  Copy,
  ClipboardPaste,
  Star,
  ListChecks,
  Scale,
  Bot,
  Loader2,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  BujoEntry,
  Habit,
  FocusSession,
  UserPreferences,
  DayPlan,
  ScheduleBlock,
  SchedulingConstraint,
  PlannerCardFields,
  DEFAULT_PLANNER_CARD_FIELDS,
  hasActiveAiKey,
} from '../../types';
import { storage } from '../../utils/storage';
import { getTodayKey, getRelativeDayLabel } from '../../utils/dateUtils';
import { soundEngine } from '../../utils/audioSynth';
import { copyTextToClipboard } from '../../utils/clipboard';
import { FloatingTextarea } from '../common/FloatingField';
import {
  optimizeDailySchedule,
  generateStarterStepsForBlock,
  OptimizationResult,
  AiResponseError,
  derivePaceFromSensoryState,
  buildChatbotPlanningPrompt,
  parseScheduleFromAiResponse,
} from '../../utils/aiScheduler';
import { MaterialExpressiveTimePicker } from '../common/MaterialExpressiveTimePicker';
import { CompactDateStepper } from '../common/CompactDateStepper';
import { useDialog } from '../common/useDialog';
import { useI18n, formatMinutes } from '../../utils/i18n';
import { downloadScheduleAsText } from '../../utils/scheduleExport';
import { FADE_TRANSITION, FAST_FADE, COLLAPSE_TRANSITION, presetProps, collapseProps } from '../../utils/motion';
import { useUiPrefs } from '../../utils/uiPrefs';
import type { SettingsCategoryId } from '../SettingsSection';

interface PlannerProps {
  entries: BujoEntry[];
  habits: Habit[];
  focusSessions: FocusSession[];
  prefs: UserPreferences;
  onSendToFocusTimer: (taskTitle: string, minutes?: number) => void;
  onOpenSettings: (category?: SettingsCategoryId) => void;
  onGeneratingChange?: (generating: boolean) => void;
  cardFields?: PlannerCardFields;
  onUpdateCardFields?: (fields: PlannerCardFields) => void;
}

export const Planner: React.FC<PlannerProps> = ({
  entries,
  habits,
  focusSessions,
  prefs,
  onSendToFocusTimer,
  onOpenSettings,
  onGeneratingChange,
  cardFields,
  onUpdateCardFields,
}) => {
  const { t, language, isRtl, localizeDigits } = useI18n();
  const { hideExtraInfo } = useUiPrefs();
  const [localCardFields, setLocalCardFields] = useState<PlannerCardFields>(
    cardFields || prefs?.plannerCardFields || DEFAULT_PLANNER_CARD_FIELDS
  );
  useEffect(() => {
    const incoming = cardFields || prefs?.plannerCardFields;
    if (incoming) {
      setLocalCardFields(incoming);
    }
  }, [cardFields, prefs?.plannerCardFields]);
  const effectiveCardFields = cardFields || prefs?.plannerCardFields || localCardFields;
  const updateCardFields = (next: PlannerCardFields) => {
    setLocalCardFields(next);
    onUpdateCardFields?.(next);
  };
  const toggleCardField = (field: keyof PlannerCardFields) => {
    soundEngine.playPop();
    updateCardFields({
      ...effectiveCardFields,
      [field]: !effectiveCardFields[field],
    });
  };
  const allPlannerFieldsVisible = Object.values(effectiveCardFields).every(Boolean);
  const allPlannerFieldsHidden = Object.values(effectiveCardFields).every((v) => !v);
  const [selectedDate, setSelectedDate] = useState<string>(getTodayKey());
  const [dayPlan, setDayPlan] = useState<DayPlan | null>(() => storage.getDayPlan(getTodayKey()));
  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;
  const dayPlanRef = useRef<DayPlan | null>(dayPlan);
  dayPlanRef.current = dayPlan;
  const planVersionRef = useRef(0);
  const generateRequestIdRef = useRef(0);
  const handleSelectDate = (nextDate: string) => {
    selectedDateRef.current = nextDate;
    setSelectedDate(nextDate);
  };
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationStep, setGenerationStep] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [downloadToast, setDownloadToast] = useState<string | null>(null);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [configStep, setConfigStep] = useState(0);
  const [generatingStepBlockIds, setGeneratingStepBlockIds] = useState<Set<string>>(() => new Set());
  const [starterStepErrors, setStarterStepErrors] = useState<Record<string, { code: string | null; message: string }>>({});
  const [isPromptCopied, setIsPromptCopied] = useState(false);
  const [manualCopyPrompt, setManualCopyPrompt] = useState<string | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const [isHeaderExpanded, setIsHeaderExpanded] = useState(false);
  const configModalRef = useDialog<HTMLDivElement>(showConfigModal, () => setShowConfigModal(false));
  const importModalRef = useDialog<HTMLDivElement>(showImportModal, () => {
    setShowImportModal(false);
    setImportError(null);
  });
  const importTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const copyFeedbackTimerRef = useRef<number | null>(null);
  const downloadToastTimerRef = useRef<number | null>(null);
  const generatingStepBlockIdsRef = useRef<Set<string>>(new Set());

  // Listen for unified FAB click from App
  useEffect(() => {
    const handleFabClick = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (!customEvent.detail || customEvent.detail.section === 'planner') {
        setConfigStep(0);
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
    if (!showImportModal) return;
    const rafId = window.requestAnimationFrame(() => {
      importTextareaRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [showImportModal]);

  // Planning Configuration state (persisted locally across sessions/tabs)
  const [initialPlannerConfig] = useState(() => storage.getPlannerConfig());
  const [dayStartTime, setDayStartTime] = useState(initialPlannerConfig.dayStartTime);
  const [dayEndTime, setDayEndTime] = useState(initialPlannerConfig.dayEndTime);
  const [includeBacklog, setIncludeBacklog] = useState(initialPlannerConfig.includeBacklog);
  const [includeStarterSteps, setIncludeStarterSteps] = useState(initialPlannerConfig.includeStarterSteps);
  const [schedulingConstraint, setSchedulingConstraint] = useState<SchedulingConstraint>(
    initialPlannerConfig.schedulingConstraint
  );
  const [oneTimeInstructions, setOneTimeInstructions] = useState(
    initialPlannerConfig.oneTimeInstructions
  );
  const hasMountedPlannerConfigRef = useRef(false);

  useEffect(() => {
    if (!hasMountedPlannerConfigRef.current) {
      hasMountedPlannerConfigRef.current = true;
      return;
    }
    storage.savePlannerConfig({
      dayStartTime,
      dayEndTime,
      includeBacklog,
      includeStarterSteps,
      schedulingConstraint,
      oneTimeInstructions,
    });
  }, [
    dayStartTime,
    dayEndTime,
    includeBacklog,
    includeStarterSteps,
    schedulingConstraint,
    oneTimeInstructions,
  ]);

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
    planVersionRef.current += 1;
    const saved = storage.getDayPlan(selectedDate);
    dayPlanRef.current = saved;
    setDayPlan(saved);
    setErrorMessage(null);
    setErrorCode(null);
    setExpandedBlockIds(new Set());
    setExpandedSteps({});
    setCompletedMicroSteps({});
    setStarterStepErrors({});
    setIsHeaderExpanded(false);
    setManualCopyPrompt(null);
    setIsPromptCopied(false);
  }, [selectedDate]);

  useEffect(() => {
    return () => {
      if (copyFeedbackTimerRef.current !== null) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
      if (downloadToastTimerRef.current !== null) {
        window.clearTimeout(downloadToastTimerRef.current);
      }
    };
  }, []);

  const backlogCandidates = useMemo(() => {
    return entries.filter(
      (e) => e.date < selectedDate && e.status === 'open' && (e.isPriority || e.type === 'task')
    );
  }, [entries, selectedDate]);

  type PlannerConfigStepId = 'start' | 'end' | 'goal' | 'starterSteps' | 'backlog' | 'instructions' | 'externalAi';

  const plannerStepIds = useMemo<PlannerConfigStepId[]>(() => {
    const ids: PlannerConfigStepId[] = ['start', 'end', 'goal', 'starterSteps'];
    if (backlogCandidates.length > 0) ids.push('backlog');
    ids.push('instructions', 'externalAi');
    return ids;
  }, [backlogCandidates.length]);

  const safeConfigStep = Math.min(configStep, plannerStepIds.length - 1);
  const activeConfigStep = plannerStepIds[safeConfigStep];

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
    setManualCopyPrompt(null);
    setIsPromptCopied(false);
    setConfigStep(0);
    setShowConfigModal(true);
  };

  // Generate / Optimize Schedule with AI
  const handleGenerateSchedule = async () => {
    const requestId = ++generateRequestIdRef.current;
    const requestDate = selectedDate;
    const requestPlanVersion = planVersionRef.current;
    const isStale = () =>
      generateRequestIdRef.current !== requestId ||
      selectedDateRef.current !== requestDate ||
      planVersionRef.current !== requestPlanVersion;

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
    setErrorCode(null);
    soundEngine.playPop();

    const step1 = t('planner.step1', 'Analyzing journal tasks & cognitive demand...');
    const step2 = t('planner.step2', 'Predicting energy rhythms & sensory constraints...');
    const step3 = includeStarterSteps
      ? t('planner.step3', 'Synthesizing restorative buffers & starter steps...')
      : t('planner.step3Fast', 'Synthesizing restorative buffers & time blocks...');

    setGenerationStep(step1);
    await new Promise((r) => setTimeout(r, 450));

    setGenerationStep(step2);
    await new Promise((r) => setTimeout(r, 450));

    setGenerationStep(step3);

    try {
      if (isStale()) return;

      const activeChronotype = prefs.chronotype || 'balanced';
      const assumedPace = derivePaceFromSensoryState(prefs.sensoryState, prefs.currentEnergy);
      const combinedInstructions = [
        prefs.plannerCustomInstructions?.trim(),
        oneTimeInstructions.trim(),
      ].filter(Boolean).join('\n');

      const result: OptimizationResult = await optimizeDailySchedule({
        targetDate: requestDate,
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
        includeStarterSteps,
      });

      if (isStale()) return;

      planVersionRef.current += 1;
      dayPlanRef.current = result.plan;
      storage.saveDayPlan(result.plan);
      setDayPlan(result.plan);
      setExpandedSteps({});
      setCompletedMicroSteps({});
      setStarterStepErrors({});
      soundEngine.playGentleChime();
    } catch (err: any) {
      if (isStale()) return;
      console.error(err);
      if (err instanceof AiResponseError) {
        setErrorCode(err.code);
        const briefMessage =
          err.code === 'EMPTY_RESPONSE'
            ? err.message && err.message !== 'Empty response received from AI model.'
              ? err.message
              : t('planner.errorEmptyResponse', 'The AI model returned an empty response. No schedule was generated.')
            : err.code === 'CORRUPTED_RESPONSE'
            ? t('planner.errorCorruptedResponse', 'The AI model returned an invalid or corrupted schedule. No schedule was generated.')
            : err.code === 'TOKEN_LIMIT'
            ? t('planner.errorTokenLimit', 'The AI model ran out of output tokens before finishing. Try fewer tasks or another model.')
            : err.code === 'CONTENT_FILTER'
            ? t('planner.errorContentFilter', 'The response was blocked by the provider safety filter.')
            : err.code === 'RATE_LIMIT'
            ? t('planner.errorRateLimit', 'OpenRouter rate limit reached (429). Wait a moment and try again.')
            : err.message || t('planner.genError', 'Could not generate schedule.');
        setErrorMessage(briefMessage);
      } else {
        setErrorCode(null);
        setErrorMessage(err?.message || t('planner.genError', 'Could not generate schedule.'));
      }
    } finally {
      if (generateRequestIdRef.current === requestId) {
        setIsGenerating(false);
        onGeneratingChange?.(false);
        setGenerationStep('');
      }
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
      setStarterStepErrors((prev) => ({
        ...prev,
        [block.id]: {
          code: 'NO_API_KEY',
          message: t('planner.noApiKeyError', 'Please add your API key in Settings to generate AI-powered features.'),
        },
      }));
      return;
    }

    if (generatingStepBlockIdsRef.current.has(block.id)) return;

    const requestDate = selectedDate;
    const requestPlanVersion = planVersionRef.current;
    const isStale = () =>
      selectedDateRef.current !== requestDate || planVersionRef.current !== requestPlanVersion;

    // Generate steps on-demand
    generatingStepBlockIdsRef.current.add(block.id);
    setGeneratingStepBlockIds(new Set(generatingStepBlockIdsRef.current));
    setStarterStepErrors((prev) => {
      if (!prev[block.id]) return prev;
      const next = { ...prev };
      delete next[block.id];
      return next;
    });
    soundEngine.playPop();

    try {
      const steps = await generateStarterStepsForBlock(block.title, (block.energyDemand as any) || 'medium', prefs);

      if (isStale()) return;
      const currentPlan = dayPlanRef.current;
      if (!currentPlan) return;

      const updatedBlocks = currentPlan.scheduleBlocks.map((b) =>
        b.id === block.id ? { ...b, microStarterSteps: steps } : b
      );
      const updatedPlan: DayPlan = {
        ...currentPlan,
        scheduleBlocks: updatedBlocks,
      };
      dayPlanRef.current = updatedPlan;
      storage.saveDayPlan(updatedPlan);
      setDayPlan(updatedPlan);

      setExpandedSteps((prev) => ({
        ...prev,
        [block.id]: true,
      }));
      soundEngine.playGentleChime();
    } catch (err: any) {
      console.error('Error generating starter steps:', err);
      if (isStale()) return;
      if (err instanceof AiResponseError) {
        const briefMessage =
          err.code === 'EMPTY_RESPONSE'
            ? err.message && err.message !== 'Empty response received from AI model.'
              ? err.message
              : t('planner.starterStepsEmptyError', 'The AI model returned an empty response for starter steps. Try again.')
            : err.code === 'CORRUPTED_RESPONSE'
            ? t('planner.starterStepsCorruptedError', 'Could not read starter steps from the AI model. Try again.')
            : err.code === 'TOKEN_LIMIT'
            ? t('planner.errorTokenLimit', 'The AI model ran out of output tokens before finishing. Try fewer tasks or another model.')
            : err.code === 'CONTENT_FILTER'
            ? t('planner.errorContentFilter', 'The response was blocked by the provider safety filter.')
            : err.code === 'RATE_LIMIT'
            ? t('planner.errorRateLimit', 'OpenRouter rate limit reached (429). Wait a moment and try again.')
            : err.message || t('planner.starterStepsError', 'Could not generate starter steps. Please try again.');
        setStarterStepErrors((prev) => ({
          ...prev,
          [block.id]: { code: err.code, message: briefMessage },
        }));
      } else {
        setStarterStepErrors((prev) => ({
          ...prev,
          [block.id]: {
            code: null,
            message: err?.message || t('planner.starterStepsError', 'Could not generate starter steps. Please try again.'),
          },
        }));
      }
    } finally {
      generatingStepBlockIdsRef.current.delete(block.id);
      setGeneratingStepBlockIds(new Set(generatingStepBlockIdsRef.current));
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
    planVersionRef.current += 1;
    dayPlanRef.current = null;
    storage.deleteDayPlan(selectedDate);
    setDayPlan(null);
    setExpandedSteps({});
    setCompletedMicroSteps({});
    setStarterStepErrors({});
  };

  // Download human-readable schedule as .txt file with date + time in filename
  const handleDownloadSchedule = () => {
    if (!dayPlan) return;
    soundEngine.playGentleChime();
    const exportedFilename = downloadScheduleAsText(dayPlan, language);
    if (downloadToastTimerRef.current !== null) {
      window.clearTimeout(downloadToastTimerRef.current);
    }
    setDownloadToast(exportedFilename);
    downloadToastTimerRef.current = window.setTimeout(() => {
      setDownloadToast(null);
      downloadToastTimerRef.current = null;
    }, 4500);
  };

  // Copy full prompt formatted for external chatbots (ChatGPT, Claude, DeepSeek, etc.)
  const handleCopyPlanningPrompt = async () => {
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
      includeStarterSteps,
    }, language);

    const copied = await copyTextToClipboard(prompt, configModalRef.current);
    if (copyFeedbackTimerRef.current !== null) {
      window.clearTimeout(copyFeedbackTimerRef.current);
    }

    if (copied) {
      soundEngine.playGentleChime();
      setManualCopyPrompt(null);
      setIsPromptCopied(true);
      setCopyToast(t('planner.copyPromptSuccess', 'Planning prompt copied! Paste it into ChatGPT, Claude, or any chatbot.'));
      copyFeedbackTimerRef.current = window.setTimeout(() => {
        setIsPromptCopied(false);
        setCopyToast(null);
      }, 3500);
    } else {
      soundEngine.playPop();
      setIsPromptCopied(false);
      setCopyToast(null);
      setManualCopyPrompt(prompt);
    }
  };

  // Import schedule response from external AI chatbot
  const handleImportAiResponse = () => {
    if (!importText.trim()) return;
    try {
      soundEngine.playGentleChime();
      const parsedPlan = parseScheduleFromAiResponse(importText, selectedDate);
      const plan: DayPlan = { ...parsedPlan, date: selectedDate };
      planVersionRef.current += 1;
      dayPlanRef.current = plan;
      storage.saveDayPlan(plan);
      setDayPlan(plan);
      setExpandedSteps({});
      setCompletedMicroSteps({});
      setStarterStepErrors({});
      setShowImportModal(false);
      setShowConfigModal(false);
      setImportText('');
      setImportError(null);
      if (downloadToastTimerRef.current !== null) {
        window.clearTimeout(downloadToastTimerRef.current);
      }
      setDownloadToast(t('planner.importSuccess', 'Schedule imported successfully!'));
      downloadToastTimerRef.current = window.setTimeout(() => {
        setDownloadToast(null);
        downloadToastTimerRef.current = null;
      }, 4500);
    } catch (err: any) {
      soundEngine.playPop();
      setImportError(err?.message || t('planner.importInvalidError', 'Could not find a valid schedule in the pasted text.'));
    }
  };

  const getEnergyBadgeText = (demand?: string) => {
    if (demand === 'high') {
      return { icon: '💪', label: t('energy.high', 'High') };
    }
    if (demand === 'low') {
      return { icon: '🤏', label: t('energy.low', 'Low') };
    }
    return { icon: '👍', label: t('energy.med', 'Med') };
  };

  return (
    <div id="planner-section" aria-busy={isGenerating} className="w-full max-w-5xl mx-auto px-4 sm:px-6 pb-24 space-y-6">
      
      {/* Top Banner: Date Navigation & Chevron-Style Expandable Area */}
      <section className="p-4 sm:p-5 rounded-card bg-surface-raised dark:bg-surface border border-line dark:border-surface-hover shadow-2xs transition">
        <div className="flex items-center justify-between gap-2 sm:gap-3">
          {/* Date Selector with Next / Prev & Calendar Picker */}
          <CompactDateStepper
            value={selectedDate}
            onChange={(newDate) => handleSelectDate(newDate)}
            pickerLabel={t('journal.targetDate', 'Select Date')}
            prevAriaLabel={t('planner.prevDay', 'Previous Day')}
            nextAriaLabel={t('planner.nextDay', 'Next Day')}
            jumpTodayLabel={t('planner.jumpToday', 'Jump to Today')}
            datePickerId="input-planner-selected-date"
          />

          {/* Chevron Expand Button */}
          <button
            type="button"
            id="btn-toggle-planner-header-actions"
            onClick={() => {
              soundEngine.playPop();
              setIsHeaderExpanded((prev) => !prev);
            }}
            className={`min-w-11 min-h-11 p-2.5 rounded-2xl border transition cursor-pointer flex items-center justify-center shrink-0 ${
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
              {...collapseProps()}
              className="overflow-hidden"
            >
              <div className="pt-4 mt-4 border-t border-line dark:border-surface-hover space-y-3">
                <div className="flex items-center gap-2.5 flex-wrap">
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
                    className="px-3.5 py-2 rounded-xl bg-danger-soft hover:bg-danger-border/50 text-danger border border-danger-border text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    title={t('planner.clearPlan', 'Clear Plan')}
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>{t('planner.clearPlan', 'Clear Plan')}</span>
                  </button>
                </div>

                {/* Card Field Visibility Controls */}
                <div className="pt-2.5 border-t border-line/70 dark:border-line/70 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-bold text-ink-muted dark:text-ink-muted me-1 inline-flex items-center gap-1">
                      <Eye className="w-3.5 h-3.5 text-accent-text dark:text-accent" />
                      <span>{t('cardFields.title')}:</span>
                    </span>

                    {(
                      [
                        { key: 'time', label: t('cardFields.time') },
                        { key: 'duration', label: t('cardFields.duration', 'Duration') },
                        { key: 'energy', label: t('cardFields.energy') },
                        { key: 'blockType', label: t('cardFields.blockType', 'Type') },
                      ] as { key: keyof PlannerCardFields; label: string }[]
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
                          time: true,
                          duration: true,
                          energy: true,
                          blockType: true,
                        });
                      }}
                      disabled={allPlannerFieldsVisible}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        allPlannerFieldsVisible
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
                          time: false,
                          duration: false,
                          energy: false,
                          blockType: false,
                        });
                      }}
                      disabled={allPlannerFieldsHidden}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        allPlannerFieldsHidden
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
      </section>

      {/* Global Status / Progress & Feedback Notifications */}
      <AnimatePresence>
        {isGenerating && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FAST_FADE}
            role="status"
            aria-live="polite"
            className="p-4 rounded-2xl bg-gradient-to-r from-accent-tint to-canvas-soft dark:from-surface dark:to-canvas-soft border border-accent/50 text-xs font-bold text-accent-text-strong dark:text-accent flex items-center gap-3 shadow-xs"
          >
            <Loader2 aria-hidden="true" className="w-4 h-4 shrink-0 text-accent-text dark:text-accent motion-safe:animate-spin" />
            <span>{generationStep || t('planner.synthesizingDefault', 'Synthesizing energy-aware daily schedule...')}</span>
          </motion.div>
        )}

        {errorMessage && (
          <motion.div
            id="planner-api-key-alert"
            role="alert"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FAST_FADE}
            className="p-4 rounded-2xl bg-warning-soft border border-warning-border text-xs text-warning flex items-center justify-between gap-3 shadow-xs"
          >
            <div className="flex items-start gap-2.5 flex-1">
              <AlertCircle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">
                {errorCode && (
                  <span dir="ltr" className="font-mono font-bold me-1.5 px-1.5 py-0.5 rounded-md bg-warning-border/40 text-warning inline-block">
                    {errorCode}
                  </span>
                )}
                <span className="font-medium">{errorMessage}</span>
                {(/quota|api key|کلید|تنظیمات/i.test(errorMessage) || !hasActiveAiKey(prefs)) && (
                  <button
                    id="btn-planner-go-to-settings"
                    type="button"
                    onClick={() => onOpenSettings('ai')}
                    className="mx-2 font-bold underline text-accent-text dark:text-accent hover:opacity-80 transition-opacity cursor-pointer"
                  >
                    {t('planner.openSettingsLink', 'Go to Settings')}
                  </button>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setErrorMessage(null);
                setErrorCode(null);
              }}
              className="p-1 rounded-full hover:bg-warning-border/50 text-warning transition-colors shrink-0 cursor-pointer"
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
            className="p-3.5 rounded-2xl bg-success-soft border border-success-border text-xs text-success flex items-center justify-between gap-3 shadow-xs"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-xl bg-success-border/50 flex items-center justify-center shrink-0">
                <Check className="w-4 h-4 text-success stroke-[2.5]" />
              </div>
              <div className="min-w-0">
                <span className="font-bold">{t('planner.downloadSuccess', 'Schedule exported to .txt successfully!')}</span>
                <span className="block text-xs opacity-80 font-mono truncate mt-0.5">
                  {downloadToast}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDownloadToast(null)}
              className="p-1 rounded-full hover:bg-success-border/50 text-success transition-colors shrink-0 cursor-pointer"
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
                    className="px-2.5 py-1 rounded-xl text-xs font-bold text-ink-muted dark:text-accent-ink-badge bg-canvas dark:bg-canvas hover:bg-accent-tint-hover dark:hover:bg-accent-tint-hover border border-line dark:border-line-strong flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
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

                const showTimeInSummary = effectiveCardFields.time;
                const showDurationInSummary = effectiveCardFields.duration;
                const showEnergyInSummary = effectiveCardFields.energy;
                const showTypeInSummary = effectiveCardFields.blockType && isBreak;
                const hasSummaryMetaRow =
                  showTimeInSummary ||
                  showDurationInSummary ||
                  showEnergyInSummary ||
                  showTypeInSummary;

                const hiddenTime = !effectiveCardFields.time;
                const hiddenDuration = !effectiveCardFields.duration;
                const hiddenEnergy = !effectiveCardFields.energy;
                const hiddenType = !effectiveCardFields.blockType && isBreak;
                const hasHiddenExpandedMeta =
                  hiddenTime || hiddenDuration || hiddenEnergy || hiddenType;

                return (
                  <motion.div
                    key={block.id || idx}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={FAST_FADE}
                    className={`p-4 sm:p-5 rounded-sheet border transition ${
                      isBreak
                        ? 'bg-accent-tint/60 dark:bg-accent-tint/40 border-accent/35'
                        : block.energyDemand === 'high'
                        ? 'bg-surface-raised dark:bg-surface border-accent/80 shadow-2xs'
                        : 'bg-surface-raised dark:bg-surface border-line dark:border-surface-hover shadow-2xs'
                    }`}
                  >
                    {/* Collapsed Top Header: Time, Duration, Energy Level, Title, and Chevron */}
                    <div
                      onClick={() => toggleExpandBlock(block.id)}
                      className="flex items-center justify-between gap-3 cursor-pointer select-none group"
                    >
                      <div className="space-y-1.5 flex-1 min-w-0">
                        {/* Time & Badges */}
                        {hasSummaryMetaRow && (
                          <div className="flex items-center gap-2 flex-wrap">
                            {showTimeInSummary && (
                              <span className="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent">
                                {timeStart} - {timeEnd}
                              </span>
                            )}
                            {showDurationInSummary && (
                              <span className="text-xs text-ink-muted dark:text-ink-soft">
                                ({durationFormatted})
                              </span>
                            )}

                            {/* Energy Badge - energy emoji followed by Low/Med/High */}
                            {showEnergyInSummary && (
                              <span className="px-2 py-0.5 rounded-full bg-surface-muted dark:bg-surface-muted text-ink-muted dark:text-accent text-xs font-semibold border border-line dark:border-line flex items-center gap-1">
                                <span aria-hidden="true">{energyMeta.icon}</span>
                                <span>{energyMeta.label}</span>
                              </span>
                            )}

                            {showTypeInSummary && (
                              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-surface-raised/85 dark:bg-surface-sunk border border-accent/40 text-accent-text-strong dark:text-accent">
                                {t('planner.restBreak', 'Restorative Break')}
                              </span>
                            )}
                          </div>
                        )}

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
                          className={`p-1.5 rounded-full transition cursor-pointer ${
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
                          {...collapseProps()}
                          onClick={(e) => e.stopPropagation()}
                          className="overflow-hidden cursor-default"
                        >
                          <div className="mt-3 pt-3 border-t border-line dark:border-line space-y-3">
                            {/* Any metadata hidden on the collapsed card still appears when expanded */}
                            {hasHiddenExpandedMeta && (
                              <div className="flex items-center gap-2 flex-wrap">
                                {hiddenTime && (
                                  <span className="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent">
                                    {timeStart} - {timeEnd}
                                  </span>
                                )}
                                {hiddenDuration && (
                                  <span className="text-xs text-ink-muted dark:text-ink-soft">
                                    ({durationFormatted})
                                  </span>
                                )}
                                {hiddenEnergy && (
                                  <span className="px-2 py-0.5 rounded-full bg-surface-muted dark:bg-surface-muted text-ink-muted dark:text-accent text-xs font-semibold border border-line dark:border-line flex items-center gap-1">
                                    <span aria-hidden="true">{energyMeta.icon}</span>
                                    <span>{energyMeta.label}</span>
                                  </span>
                                )}
                                {hiddenType && (
                                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-surface-raised/85 dark:bg-surface-sunk border border-accent/40 text-accent-text-strong dark:text-accent">
                                    {t('planner.restBreak', 'Restorative Break')}
                                  </span>
                                )}
                              </div>
                            )}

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
                                  className="px-3 py-1.5 rounded-full bg-surface-muted dark:bg-surface-muted hover:bg-accent-tint-hover text-accent-text-strong dark:text-accent-soft-bright text-xs font-bold flex items-center gap-1.5 transition shadow-2xs cursor-pointer"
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
                                  disabled={generatingStepBlockIds.has(block.id)}
                                  className="px-3 py-1.5 rounded-full bg-accent-tint dark:bg-accent-tint hover:bg-accent-tint-done text-accent-text-strong dark:text-accent-soft-bright text-xs font-bold flex items-center gap-1.5 transition shadow-2xs disabled:opacity-75 cursor-pointer"
                                  title={t('planner.helpMeStartTitle', 'Generate gentle 2-minute starter steps')}
                                >
                                  {generatingStepBlockIds.has(block.id) ? (
                                    <Hourglass className="w-3.5 h-3.5 text-accent-text dark:text-accent opacity-80" />
                                  ) : (
                                    <Sparkles className="w-3.5 h-3.5 text-accent-text dark:text-accent" />
                                  )}
                                  <span>
                                    {generatingStepBlockIds.has(block.id)
                                      ? t('planner.generatingShort', 'Generating...')
                                      : t('planner.helpMeStart', 'Help me start')}
                                  </span>
                                  {block.microStarterSteps && block.microStarterSteps.length > 0 && (
                                    isStepsOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                            </div>

                            {starterStepErrors[block.id] && (
                              <div
                                role="alert"
                                className="p-3 rounded-xl bg-warning-soft border border-warning-border text-xs text-warning flex flex-wrap items-center justify-between gap-2"
                              >
                                <div className="flex items-start gap-2 flex-1 min-w-0">
                                  <AlertCircle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                                  <div className="leading-relaxed">
                                    {starterStepErrors[block.id].code && starterStepErrors[block.id].code !== 'NO_API_KEY' && (
                                      <span dir="ltr" className="font-mono font-bold me-1.5 px-1.5 py-0.5 rounded-md bg-warning-border/40 text-warning inline-block">
                                        {starterStepErrors[block.id].code}
                                      </span>
                                    )}
                                    <span className="font-medium">{starterStepErrors[block.id].message}</span>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {starterStepErrors[block.id].code === 'NO_API_KEY' ? (
                                    <button
                                      type="button"
                                      onClick={() => onOpenSettings('ai')}
                                      className="min-h-[40px] px-3 py-1 rounded-lg bg-surface-raised dark:bg-surface border border-warning-border text-xs font-bold text-ink dark:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
                                    >
                                      {t('planner.goToSettings', 'Open Settings')}
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleHelpMeStart(block)}
                                      disabled={generatingStepBlockIds.has(block.id)}
                                      className="min-h-[40px] px-3 py-1 rounded-lg bg-surface-raised dark:bg-surface border border-warning-border text-xs font-bold text-ink dark:text-ink hover:bg-surface-muted disabled:opacity-50 transition-colors cursor-pointer"
                                    >
                                      {t('common.retry', 'Retry')}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setStarterStepErrors((prev) => {
                                        const next = { ...prev };
                                        delete next[block.id];
                                        return next;
                                      })
                                    }
                                    aria-label={t('common.close', 'Close')}
                                    className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-warning hover:bg-warning-border/30 transition-colors cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* Expandable 2-Minute Micro Starter Steps */}
                            <AnimatePresence>
                              {isStepsOpen && block.microStarterSteps && (
                                <motion.div
                                  {...collapseProps()}
                                  className="overflow-hidden mt-2 pt-2 border-t border-line/70 dark:border-line-strong/70"
                                >
                                  <div className="space-y-1.5 bg-canvas dark:bg-canvas p-3 rounded-2xl border border-line dark:border-line-strong">
                                    <div className="text-xs font-bold text-accent-text dark:text-accent flex items-center gap-1">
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
                                                : 'bg-surface-raised dark:bg-surface text-ink dark:text-ink hover:bg-canvas'
                                            }`}
                                          >
                                            <span className="w-4 h-4 rounded-md border border-accent flex items-center justify-center text-xs font-bold shrink-0">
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
        <section className="p-8 sm:p-10 rounded-[32px] bg-surface-raised dark:bg-surface border border-line dark:border-surface-hover text-center space-y-4">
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
              className="px-5 py-2.5 rounded-xl press bg-accent hover:bg-accent-hover text-accent-fg font-bold text-xs flex items-center gap-2 shadow-xs transition-colors duration-150 ease-out cursor-pointer"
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
              className="px-4 py-2.5 rounded-xl bg-surface-raised dark:bg-surface-sunk hover:bg-surface-hover dark:hover:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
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
            ref={configModalRef}
            id="planner-config-fullscreen"
            {...presetProps('fullscreen')}
            dir={isRtl ? 'rtl' : 'ltr'}
            className="fixed inset-x-0 top-[var(--vv-top,0px)] bottom-[var(--vv-bottom,0px)] z-50 w-full bg-canvas-soft dark:bg-canvas text-ink dark:text-ink flex flex-col overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label={t('planner.modalTitle', 'Step back and hand it over to me')}
          >
            {/* Header */}
            <div className="shrink-0 sticky top-0 z-20 bg-canvas-soft/95 dark:bg-canvas/95 backdrop-blur-xs px-4 sm:px-8 py-3.5 border-b border-line dark:border-surface-hover">
              <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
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
                      <h2 className="font-display text-base sm:text-lg font-bold text-ink dark:text-ink leading-tight truncate min-w-0">
                        {t('planner.modalTitle', 'Step back and hand it over to me')}
                      </h2>
                      {!hideExtraInfo && (
                        <p className="text-[11px] font-semibold text-ink-muted dark:text-ink-soft tabular-nums">
                          {t('planner.stepProgress', 'Step {current} of {total}')
                            .replace('{current}', localizeDigits(safeConfigStep + 1))
                            .replace('{total}', localizeDigits(plannerStepIds.length))}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="shrink-0 flex items-center justify-end">
                  {safeConfigStep < plannerStepIds.length - 1 ? (
                    <button
                      type="button"
                      onClick={handleGenerateSchedule}
                      disabled={isGenerating || !isTimeRangeValid}
                      aria-busy={isGenerating}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-accent-tint dark:bg-accent-tint hover:bg-accent hover:text-accent-fg disabled:opacity-40 text-accent-text-strong dark:text-accent text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {isGenerating ? <Loader2 aria-hidden="true" className="w-3.5 h-3.5 motion-safe:animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      <span>{dayPlan ? t('planner.reoptimize', 'Re-optimize Schedule') : t('planner.startPlanning', 'Start Planning')}</span>
                    </button>
                  ) : (
                    <span className="min-h-[40px] inline-flex items-center px-3 rounded-xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line text-[11px] font-bold text-ink-muted dark:text-ink-soft tabular-nums whitespace-nowrap">
                      {localizeDigits(safeConfigStep + 1)}/{localizeDigits(plannerStepIds.length)}
                    </span>
                  )}
                </div>
              </div>

              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[3px] bg-line/60 dark:bg-surface-hover overflow-hidden"
              >
                <div
                  className="h-full bg-accent transition-all duration-200 ease-out"
                  style={{ width: `${Math.round(((safeConfigStep + 1) / plannerStepIds.length) * 100)}%` }}
                />
              </div>
            </div>

            {/* Scrollable Form Content */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-8 py-6">
              <div className="max-w-xl mx-auto">
                <AnimatePresence mode="wait">
                  {activeConfigStep === 'start' && (
                    <motion.div
                      key="planner-step-start"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={FAST_FADE}
                      className="bg-surface-raised dark:bg-surface border border-line dark:border-line rounded-sheet p-4 sm:p-5 shadow-2xs space-y-3"
                    >
                      <span className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-accent-text dark:text-accent" />
                        <span>{t('planner.startTime', 'Start Time')}</span>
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
                    </motion.div>
                  )}

                  {activeConfigStep === 'end' && (
                    <motion.div
                      key="planner-step-end"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={FAST_FADE}
                      className="bg-surface-raised dark:bg-surface border border-line dark:border-line rounded-sheet p-4 sm:p-5 shadow-2xs space-y-3"
                    >
                      <span className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-accent-text dark:text-accent" />
                        <span>{t('planner.endTime', 'End Time')}</span>
                      </span>
                      <MaterialExpressiveTimePicker
                        value={dayEndTime}
                        onChange={(newTime) => setDayEndTime(newTime || '18:00')}
                        label={t('planner.endTime', 'End Time')}
                        placeholder={localizeDigits('18:00')}
                        allowClear={false}
                        buttonClassName="w-full justify-between"
                      />
                      {!isTimeRangeValid && (
                        <p className="text-xs font-semibold text-danger">
                          {t('planner.endAfterStartError', 'End time must be after start')}
                        </p>
                      )}
                    </motion.div>
                  )}

                  {activeConfigStep === 'goal' && (
                    <motion.div
                      key="planner-step-goal"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={FAST_FADE}
                      className="bg-surface-raised dark:bg-surface border border-line dark:border-line rounded-sheet p-4 sm:p-5 shadow-2xs space-y-3"
                    >
                      <span className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-accent-text dark:text-accent" />
                        <span>{t('planner.constraintTitle', 'Task Scheduling Goal')}</span>
                      </span>
                      <div className="grid grid-cols-1 gap-2" role="radiogroup" aria-label={t('planner.constraintTitle', 'Task Scheduling Goal')}>
                        {[
                          {
                            id: 'all_priority' as const,
                            Icon: Star,
                            title: t('planner.constraintAllPriority', 'All priority tasks must be done in this range'),
                          },
                          {
                            id: 'all_tasks' as const,
                            Icon: ListChecks,
                            title: t('planner.constraintAllTasks', 'All tasks must be done in this range'),
                          },
                          {
                            id: 'balanced' as const,
                            Icon: Scale,
                            title: t('planner.constraintBalanced', 'Balanced capacity (fit comfortably based on energy)'),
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
                              className={`min-h-[52px] p-3.5 rounded-2xl text-start transition-colors duration-150 ease-out flex items-center gap-3 border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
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
                              <div className="min-w-0 flex-1 font-bold text-xs sm:text-[13px] leading-snug text-ink dark:text-ink">
                                {opt.title}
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
                    </motion.div>
                  )}

                  {activeConfigStep === 'starterSteps' && (
                    <motion.div
                      key="planner-step-starter-steps"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={FAST_FADE}
                      className="bg-surface-raised dark:bg-surface border border-line dark:border-line rounded-sheet p-4 sm:p-5 shadow-2xs"
                    >
                      <button
                        type="button"
                        id="btn-planner-toggle-starter-steps"
                        role="switch"
                        aria-checked={includeStarterSteps}
                        onClick={() => {
                          soundEngine.playPop();
                          setIncludeStarterSteps((prev) => !prev);
                        }}
                        className="w-full flex items-center justify-between gap-3 text-start cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-deep rounded-xl p-1 -m-1"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent flex items-center justify-center shrink-0">
                            <Zap className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 space-y-0.5">
                            <span className="block text-xs sm:text-sm font-bold text-ink dark:text-ink">
                              {t('planner.includeStarterSteps', 'Generate "Help me start" when planning')}
                            </span>
                            <span className="block text-xs text-ink-muted dark:text-ink-soft leading-snug">
                              {includeStarterSteps
                                ? t('planner.starterStepsWhenPlanning', 'Included now for each task while planning.')
                                : t('planner.starterStepsOnDemand', 'On demand — generated only when you tap "Help me start".')}
                            </span>
                          </div>
                        </div>

                        <div
                          aria-hidden="true"
                          className={`w-11 h-6 rounded-full p-0.5 border-2 transition-colors duration-150 shrink-0 flex items-center ${
                            includeStarterSteps ? 'bg-accent border-accent-deep' : 'bg-surface-muted border-ink-soft'
                          }`}
                        >
                          <div
                            className={`w-4 h-4 rounded-full shadow-xs transition-transform duration-150 ${
                              includeStarterSteps
                                ? 'bg-white translate-x-5 rtl:-translate-x-5'
                                : 'bg-ink-soft translate-x-0'
                            }`}
                          />
                        </div>
                      </button>
                    </motion.div>
                  )}

                  {activeConfigStep === 'backlog' && (
                    <motion.div
                      key="planner-step-backlog"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={FAST_FADE}
                      className="bg-surface-raised dark:bg-surface border border-line dark:border-line rounded-sheet p-4 sm:p-5 shadow-2xs"
                    >
                      <button
                        type="button"
                        role="switch"
                        aria-checked={includeBacklog}
                        onClick={() => {
                          soundEngine.playPop();
                          setIncludeBacklog((prev) => !prev);
                        }}
                        className="w-full flex items-center justify-between gap-3 text-start cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-deep rounded-xl p-1 -m-1"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-[#F2EFFA] dark:bg-[#272235] text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                            <ListTodo className="w-4 h-4" />
                          </div>
                          <span className="text-xs sm:text-sm font-bold text-ink dark:text-ink">
                            {t('planner.includeBacklog', 'Include Priority Backlog Tasks')}
                          </span>
                        </div>

                        <div
                          aria-hidden="true"
                          className={`w-11 h-6 rounded-full p-0.5 border-2 transition-colors duration-150 shrink-0 flex items-center ${
                            includeBacklog ? 'bg-accent border-accent-deep' : 'bg-surface-muted border-ink-soft'
                          }`}
                        >
                          <div
                            className={`w-4 h-4 rounded-full shadow-xs transition-transform duration-150 ${
                              includeBacklog
                                ? 'bg-white translate-x-5 rtl:-translate-x-5'
                                : 'bg-ink-soft translate-x-0'
                            }`}
                          />
                        </div>
                      </button>
                    </motion.div>
                  )}

                  {activeConfigStep === 'instructions' && (
                    <motion.div
                      key="planner-step-instructions"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={FAST_FADE}
                      className="bg-surface-raised dark:bg-surface border border-line dark:border-line rounded-sheet p-4 sm:p-5 shadow-2xs space-y-3"
                    >
                      <FloatingTextarea
                        label={
                          <span className="inline-flex items-center gap-1">
                            <Sparkles className="w-3 h-3 text-accent-text dark:text-accent" />
                            <span>{t('planner.oneTimeInstructions', 'One-Time Custom Instructions')}</span>
                          </span>
                        }
                        value={oneTimeInstructions}
                        onChange={(e) => setOneTimeInstructions(e.target.value)}
                        placeholder={t('planner.oneTimeInstructionsPlaceholder', 'e.g. Schedule gym after 4 PM, keep morning meeting-free, break down math homework...')}
                        rows={3}
                        textareaClassName="pe-10 resize-none"
                        endAdornment={
                          oneTimeInstructions ? (
                            <button
                              type="button"
                              onClick={() => {
                                soundEngine.playPop();
                                setOneTimeInstructions('');
                              }}
                              aria-label={t('planner.clearBtn', 'Clear')}
                              title={t('planner.clearBtn', 'Clear')}
                              className="p-1.5 rounded-lg text-ink-muted hover:text-ink dark:text-ink-soft dark:hover:text-ink hover:bg-surface-muted dark:hover:bg-surface-hover cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          ) : undefined
                        }
                      />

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
                            className="min-h-[40px] px-2.5 py-1 rounded-xl bg-canvas-soft dark:bg-surface-muted hover:bg-accent-tint dark:hover:bg-surface-hover border border-line dark:border-line-strong text-xs font-medium text-ink-muted dark:text-ink-muted transition-colors cursor-pointer"
                          >
                            + {chip}
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  )}

                  {activeConfigStep === 'externalAi' && (
                    <motion.div
                      key="planner-step-external"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={FAST_FADE}
                      className="bg-surface-raised dark:bg-surface border border-line dark:border-line rounded-sheet p-4 sm:p-5 shadow-2xs space-y-3"
                    >
                      <span className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5">
                        <Bot className="w-4 h-4 text-accent-text dark:text-accent" />
                        <span>{t('planner.externalChatbotTitle', 'External AI Chatbot Workflow')}</span>
                      </span>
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
                          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-surface-raised dark:bg-surface-sunk hover:bg-surface-hover dark:hover:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong text-xs font-bold flex items-center justify-center gap-2 transition-colors duration-150 ease-out shadow-2xs cursor-pointer"
                          title={t('planner.importChatbotResponse', 'Import AI Response')}
                        >
                          <ClipboardPaste className="w-4 h-4 text-accent-text dark:text-accent" />
                          <span>{t('planner.importChatbotResponse', 'Import AI Response')}</span>
                        </button>
                      </div>

                      {isPromptCopied && (
                        <div
                          role="status"
                          className="p-3 rounded-xl bg-accent-tint dark:bg-accent-tint border border-accent/60 text-xs font-bold text-accent-text-strong dark:text-accent flex items-center gap-2"
                        >
                          <Check className="w-4 h-4 shrink-0 stroke-[2.5]" />
                          <span>{t('planner.copyPromptSuccess', 'Planning prompt copied! Paste it into ChatGPT, Claude, or any chatbot.')}</span>
                        </div>
                      )}

                      {manualCopyPrompt && (
                        <div className="space-y-2 pt-2 border-t border-line dark:border-line">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-warning">
                              {t('planner.manualCopyFallbackHint', 'Clipboard access was blocked. Select and copy the prompt below:')}
                            </span>
                            <button
                              type="button"
                              onClick={() => setManualCopyPrompt(null)}
                              aria-label={t('common.close', 'Close')}
                              className="p-1 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted cursor-pointer shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <textarea
                            readOnly
                            value={manualCopyPrompt}
                            rows={6}
                            onFocus={(e) => e.currentTarget.select()}
                            onClick={(e) => e.currentTarget.select()}
                            aria-label={t('planner.copyPrompt', 'Copy Prompt for Chatbot')}
                            className="w-full p-3 rounded-xl bg-canvas-soft dark:bg-surface-sunk border border-line dark:border-line-strong text-xs font-mono text-ink dark:text-ink resize-y focus:outline-none focus:ring-2 focus:ring-accent"
                          />
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Bottom Sticky Action Bar */}
            <div className="shrink-0 sticky bottom-0 z-20 bg-canvas-soft/95 dark:bg-canvas/95 backdrop-blur-xs px-4 sm:px-8 py-3.5 border-t border-line dark:border-surface-hover">
              <div className="max-w-xl mx-auto flex items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playPop();
                    if (safeConfigStep === 0) {
                      setShowConfigModal(false);
                    } else {
                      setConfigStep(Math.max(0, safeConfigStep - 1));
                    }
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-2xl border border-line dark:border-line bg-surface-raised dark:bg-surface text-xs sm:text-sm font-bold text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-sunk inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {safeConfigStep > 0 && <ArrowLeft className="w-4 h-4 rtl:rotate-180" />}
                  <span>
                    {safeConfigStep === 0 ? t('common.cancel', 'Cancel') : t('common.back', 'Back')}
                  </span>
                </button>

                {safeConfigStep < plannerStepIds.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (activeConfigStep === 'end' && !isTimeRangeValid) return;
                      soundEngine.playPop();
                      setConfigStep(Math.min(plannerStepIds.length - 1, safeConfigStep + 1));
                    }}
                    disabled={activeConfigStep === 'end' && !isTimeRangeValid}
                    className="min-h-[44px] px-5 py-2.5 rounded-2xl press bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg font-bold text-xs sm:text-sm shadow-md inline-flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
                  >
                    <span>{t('common.next', 'Next')}</span>
                    <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                  </button>
                ) : (
                  <button
                    type="button"
                    id="btn-planner-start-planning"
                    onClick={handleGenerateSchedule}
                    disabled={isGenerating || !isTimeRangeValid}
                    aria-busy={isGenerating}
                    className="min-h-[44px] px-6 py-2.5 rounded-2xl press bg-accent hover:bg-accent-hover text-accent-fg text-xs sm:text-sm font-bold shadow-md flex items-center justify-center gap-2 transition-colors duration-150 ease-out disabled:opacity-50 cursor-pointer"
                  >
                    {isGenerating ? <Loader2 aria-hidden="true" className="w-4 h-4 motion-safe:animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    <span>{dayPlan ? t('planner.reoptimize', 'Re-optimize Schedule') : t('planner.startPlanning', 'Start Planning')}</span>
                  </button>
                )}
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
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <motion.div aria-hidden="true" {...presetProps('backdrop')} className="absolute inset-0 -z-10 bg-black/45 backdrop-blur-xs" />
            <motion.div
              ref={importModalRef}
              {...presetProps('dialog')}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl max-h-[90vh] bg-surface-raised dark:bg-surface border border-line dark:border-line rounded-card shadow-2xl overflow-hidden flex flex-col"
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
                  <h3 className="font-display text-base font-bold text-ink dark:text-ink truncate min-w-0">
                    {t('planner.importModalTitle', 'Import Schedule from AI Chatbot')}
                  </h3>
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
                <FloatingTextarea
                  ref={importTextareaRef}
                  dir="ltr"
                  label={t('planner.importTextareaLabel', 'AI Response or JSON')}
                  value={importText}
                  onChange={(e) => {
                    setImportText(e.target.value);
                    if (importError) setImportError(null);
                  }}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && importText.trim()) {
                      e.preventDefault();
                      handleImportAiResponse();
                    }
                  }}
                  placeholder={t('planner.importPlaceholder', 'Paste the chatbot response or JSON block here...')}
                  rows={8}
                  textareaClassName="text-xs font-mono text-left placeholder:font-sans resize-none"
                />

                {!hideExtraInfo && (
                  <p className="text-xs text-ink-muted dark:text-ink-soft leading-relaxed">
                    {t('planner.importFormatHint', 'Paste the full JSON reply (or markdown code block) from your AI chatbot.')}{' '}
                    <kbd dir="ltr" className="inline-block px-1.5 py-0.5 rounded bg-surface-muted dark:bg-line border border-line dark:border-line-strong text-[11px] font-mono">
                      ⌘/Ctrl + Enter
                    </kbd>
                  </p>
                )}

                {importError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-danger-soft border border-danger-border text-xs text-danger flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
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
                  className="min-h-[44px] px-5 py-2 rounded-xl press bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-xs font-bold transition-colors shadow-xs cursor-pointer flex items-center gap-1.5"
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
