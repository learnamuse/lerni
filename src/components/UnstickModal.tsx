import React, { useState, useEffect, useId } from 'react';
import { motion, AnimatePresence, useIsPresent } from 'motion/react';
import { ArrowLeft, Sparkles, Play, CheckCircle2, Circle, RefreshCw, AlertCircle } from 'lucide-react';
import { BujoEntry, Language, MicroStep } from '../types';
import { soundEngine } from '../utils/audioSynth';
import { DEFAULT_LOCALE, translate, useI18n } from '../utils/i18n';
import { FADE_TRANSITION, FAST_FADE, triggerCelebration, useMotionPresets, presence } from '../utils/motion';
import { useUiPrefs } from '../utils/uiPrefs';
import { FloatingInput } from './common/FloatingField';
import { useDialog } from './common/useDialog';
import type { SettingsCategoryId } from './SettingsSection';

interface UnstickModalProps {
  entry: BujoEntry | null;
  isOpen: boolean;
  onClose: () => void;
  onUpdateEntry: (updated: BujoEntry) => void;
  onSendToFocusTimer: (taskTitle: string, minutes: number) => void;
  hasApiKey?: boolean;
  onOpenSettings?: (category?: SettingsCategoryId) => void;
}

const STARTER_TASK_KEYS: Record<string, string> = {
  'Send reply to schedule dental cleaning': 'starter.task.dentalReply',
  '3:00 PM Focus sprint with body double': 'starter.task.focusSprint',
  'Brown noise in Focus Tracker made writing feel 50% easier today!': 'starter.task.brownNoiseNote',
  'Put clean laundry from dryer into basket': 'starter.task.cleanLaundry',
};

const STARTER_STEP_KEYS: Record<string, string> = {
  'Open email app or tab': 'starter.step.openEmail',
  'Find dentist email and click Reply': 'starter.step.findDentistEmail',
  'Hit Send and close the tab': 'starter.step.hitSend',
  'Open the space or file for "Send reply to schedule dental cleaning"': 'starter.step.openDentalSpace',
  'Do the first 2 minutes of "Send reply to schedule dental cleaning"': 'starter.step.first2MinDental',
  'Review what you touched and pause': 'starter.step.reviewPause',
  'Open a blank page and type 1 ugly draft sentence': 'starter.step.uglyDraft',
  'Write for 3 uninterrupted minutes': 'starter.step.write3Min',
  'Pick up just 3 items or clear 1 small surface': 'starter.step.pick3Items',
  'Put on upbeat music and do a 3-minute quick sprint': 'starter.step.musicSprint',
  'Find the phone number, link, or paperwork': 'starter.step.findContactInfo',
  'Dial or open the portal': 'starter.step.dialPortal',
};

const STARTER_TIP_KEYS: Record<string, string> = {
  'Just open it, do not read other emails.': 'starter.tip.justOpenEmail',
  'Use a 1-sentence template: "Tuesday at 10am works for me, thank you!"': 'starter.tip.oneSentenceTemplate',
  'Dopamine win unlocked.': 'starter.tip.dopamineWin',
  'Just sit down and look at it. No obligation to write or do anything yet.': 'starter.tip.justSitLook',
  'Doing 1% is infinitely better than 0%. Set a gentle pace.': 'starter.tip.onePercent',
  'Acknowledge your effort. You overcame task initiation friction!': 'starter.tip.ackEffort',
  'Lower your standards completely. Permitted to be messy.': 'starter.tip.lowerStandards',
  'Do not edit while typing. Let thoughts flow.': 'starter.tip.noEditTyping',
  'Focus solely on this tiny square foot of space.': 'starter.tip.tinySquareFoot',
  'Stop whenever the 3 minutes end.': 'starter.tip.stopAt3Min',
  "Just locate the info. Don't start the call yet.": 'starter.tip.locateInfoOnly',
  'Take a deep breath and relax your shoulders.': 'starter.tip.deepBreathShoulders',
};

const resolveLang = (langOrIsPersian: Language | boolean): Language =>
  typeof langOrIsPersian === 'boolean'
    ? langOrIsPersian
      ? 'fa'
      : DEFAULT_LOCALE
    : langOrIsPersian;

export const getLocalizedTaskTitle = (
  content: string,
  langOrIsPersian: Language | boolean = DEFAULT_LOCALE
): string => {
  const key = STARTER_TASK_KEYS[content];
  if (!key) return content;
  return translate(resolveLang(langOrIsPersian), key, content);
};

export const getLocalizedStepTitle = (
  title: string,
  langOrIsPersian: Language | boolean = DEFAULT_LOCALE
): string => {
  const key = STARTER_STEP_KEYS[title];
  if (!key) return title;
  return translate(resolveLang(langOrIsPersian), key, title);
};

export const getLocalizedStepTip = (
  tip: string | undefined,
  langOrIsPersian: Language | boolean = DEFAULT_LOCALE
): string | undefined => {
  if (!tip) return tip;
  const key = STARTER_TIP_KEYS[tip];
  if (!key) return tip;
  return translate(resolveLang(langOrIsPersian), key, tip);
};

const UnstickModalInner: React.FC<UnstickModalProps> = ({
  entry,
  isOpen,
  onClose,
  onUpdateEntry,
  onSendToFocusTimer,
  hasApiKey = false,
  onOpenSettings,
}) => {
  const { t, language, isRtl, localizeDigits } = useI18n();
  const { hideExtraInfo } = useUiPrefs();

  const [affirmation, setAffirmation] = useState('');
  const [contextInput, setContextInput] = useState('');
  const [missingKeyError, setMissingKeyError] = useState<string | null>(null);

  // Sync affirmation when modal opens or language changes
  useEffect(() => {
    if (isOpen) {
      setAffirmation(t('unstick.affirmation'));
      setMissingKeyError(null);
    }
  }, [isOpen, language, t]);

  const titleId = useId();
  const isPresent = useIsPresent();
  const m = useMotionPresets();
  const dialogRef = useDialog(isOpen && !!entry && isPresent, onClose);

  if (!isOpen || !entry) return null;

  const handleGenerateMicroSteps = () => {
    if (!hasApiKey) {
      soundEngine.playPop();
      setMissingKeyError(
        t('planner.noApiKeyError', 'Please add your API key in Settings to generate AI-powered features.')
      );
      return;
    }

    setMissingKeyError(null);
    soundEngine.playGentleChime();

    // Instant local heuristic task decomposition
    const taskName = getLocalizedTaskTitle(entry.content.trim(), language);
    const quotedTask = `${t('unstick.quoteOpen', '"')}${taskName}${t('unstick.quoteClose', '"')}`;
    const isWriting = /write|email|essay|draft|message|text|نویس|ایمیل|پیام|مقاله|نامه/i.test(entry.content) || /write|email|essay|draft|message|text|نویس|ایمیل|پیام|مقاله|نامه/i.test(taskName);
    const isCleaning = /clean|tidy|wash|dishes|laundry|organize|تمیز|شست|مرتب|ظرف|لباس|اتاق/i.test(entry.content) || /clean|tidy|wash|dishes|laundry|organize|تمیز|شست|مرتب|ظرف|لباس|اتاق/i.test(taskName);
    const isCallOrAdmin = /call|schedule|book|pay|bill|form|tax|dental|cleaning|تماس|زنگ|پرداخت|قبض|فرم|ثبت|اداری|دندان/i.test(entry.content) || /call|schedule|book|pay|bill|form|tax|تماس|زنگ|پرداخت|قبض|فرم|ثبت|اداری/i.test(taskName);

    let step1Title = t('unstick.heuristic.defaultStep1Title', `Open the space or file for ${quotedTask}`).replace('{quotedTask}', quotedTask);
    let step1Tip = t('unstick.heuristic.defaultStep1Tip', 'Just sit down and look at it. No obligation to write or do anything yet.');
    let step2Title = t('unstick.heuristic.defaultStep2Title', `Do the first 2 minutes of ${quotedTask}`).replace('{quotedTask}', quotedTask);
    let step2Tip = t('unstick.heuristic.defaultStep2Tip', 'Doing 1% is infinitely better than 0%. Set a gentle pace.');
    const step3Title = t('unstick.heuristic.defaultStep3Title', 'Review what you touched and pause');
    const step3Tip = t('unstick.heuristic.defaultStep3Tip', 'Acknowledge your effort. You overcame task initiation friction!');

    if (isWriting) {
      step1Title = t('unstick.heuristic.writingStep1Title', 'Open a blank page and type 1 ugly draft sentence');
      step1Tip = t('unstick.heuristic.writingStep1Tip', 'Lower your standards completely. Permitted to be messy.');
      step2Title = t('unstick.heuristic.writingStep2Title', 'Write for 3 uninterrupted minutes');
      step2Tip = t('unstick.heuristic.writingStep2Tip', 'Do not edit while typing. Let thoughts flow.');
    } else if (isCleaning) {
      step1Title = t('unstick.heuristic.cleaningStep1Title', 'Pick up just 3 items or clear 1 small surface');
      step1Tip = t('unstick.heuristic.cleaningStep1Tip', 'Focus solely on this tiny square foot of space.');
      step2Title = t('unstick.heuristic.cleaningStep2Title', 'Put on upbeat music and do a 3-minute quick sprint');
      step2Tip = t('unstick.heuristic.cleaningStep2Tip', 'Stop whenever the 3 minutes end.');
    } else if (isCallOrAdmin) {
      step1Title = t('unstick.heuristic.adminStep1Title', `Find the phone number, link, or paperwork for ${quotedTask}`).replace('{quotedTask}', quotedTask);
      step1Tip = t('unstick.heuristic.adminStep1Tip', "Just locate the info. Don't start the call yet.");
      step2Title = t('unstick.heuristic.adminStep2Title', `Dial or open the portal for ${quotedTask}`).replace('{quotedTask}', quotedTask);
      step2Tip = t('unstick.heuristic.adminStep2Tip', 'Take a deep breath and relax your shoulders.');
    }

    const localMicroSteps: MicroStep[] = [
      {
        id: `ms-${Date.now()}-1`,
        title: step1Title,
        completed: false,
        durationMinutes: 1,
        energyCost: 'low',
        tip: step1Tip,
      },
      {
        id: `ms-${Date.now()}-2`,
        title: step2Title,
        completed: false,
        durationMinutes: 2,
        energyCost: 'low',
        tip: step2Tip,
      },
      {
        id: `ms-${Date.now()}-3`,
        title: step3Title,
        completed: false,
        durationMinutes: 1,
        energyCost: 'low',
        tip: step3Tip,
      },
    ];

    setAffirmation(t('unstick.affirmation'));
    onUpdateEntry({
      ...entry,
      microSteps: localMicroSteps,
    });
  };

  const handleToggleStep = (stepId: string) => {
    if (!entry.microSteps) return;
    const updatedSteps = entry.microSteps.map((s) => {
      if (s.id !== stepId) return s;
      const isNowCompleted = !s.completed;
      if (isNowCompleted) {
        soundEngine.playGentleChime();
        triggerCelebration({
          particleCount: 20,
          spread: 40,
          origin: { y: 0.7 },
        });
      } else {
        soundEngine.playPop();
      }
      return { ...s, completed: isNowCompleted };
    });

    const allCompleted = updatedSteps.every((s) => s.completed);

    onUpdateEntry({
      ...entry,
      microSteps: updatedSteps,
      status: allCompleted ? 'completed' : entry.status,
    });
  };

  const microSteps = entry.microSteps || [];
  const completedCount = microSteps.filter((s) => s.completed).length;

  return (
    <motion.div
      {...presence(m.fullscreen)}
      dir={isRtl ? 'rtl' : 'ltr'}
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 bg-surface dark:bg-canvas-soft flex flex-col overflow-hidden text-start"
    >
      {/* Top Header Bar */}
      <div className="w-full bg-surface-muted dark:bg-surface border-b border-line dark:border-line px-4 sm:px-8 py-3.5 flex items-center justify-between shrink-0 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.back', 'Back')}
            className="p-2 -ms-2 min-w-11 min-h-11 rounded-xl text-ink-muted dark:text-ink-muted hover:bg-line dark:hover:bg-line-strong transition-colors flex items-center gap-1.5 font-medium text-sm cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5 rtl:rotate-180" aria-hidden="true" />
            <span className="hidden sm:inline">{t('common.back', 'Back')}</span>
          </button>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-accent text-accent-fg flex items-center justify-center shadow-xs shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 id={titleId} className="font-display text-base sm:text-lg font-bold text-ink dark:text-ink">
                {t('unstick.title')}
              </h2>
              {!hideExtraInfo && (
                <p className="text-xs text-ink-muted dark:text-ink-muted font-medium">
                  {t('unstick.subtitle')}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 sm:py-8">
        <div className="max-w-2xl mx-auto w-full space-y-5">
          {/* Task Spotlight Banner */}
          <div className="p-4 rounded-2xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line">
            <div className="text-xs font-bold uppercase tracking-wider text-accent-text dark:text-accent mb-1">
              {t('unstick.stickyTask')}
            </div>
            <div className="text-base font-bold text-ink dark:text-ink">
              {getLocalizedTaskTitle(entry.content, language)}
            </div>
          </div>

          {/* Affirmation Note if present */}
          {affirmation && (
            <div className="p-3.5 rounded-2xl bg-accent-tint/60 dark:bg-accent-tint border border-accent/50 dark:border-accent-text flex items-center gap-2.5 text-xs text-accent-text-strong dark:text-accent">
              <span className="text-lg" aria-hidden="true">💖</span>
              <p className="font-semibold italic leading-relaxed">
                {`${t('unstick.quoteOpen', '"')}${affirmation}${t('unstick.quoteClose', '"')}`}
              </p>
            </div>
          )}

          {/* Missing API Key Banner */}
          <AnimatePresence>
            {missingKeyError && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={FAST_FADE}
                className="p-4 rounded-2xl bg-warning-soft border border-warning-border text-xs text-warning flex items-start gap-2.5 shadow-xs"
              >
                <AlertCircle className="w-4 h-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
                <div className="flex-1 leading-relaxed">
                  <span className="font-medium">{missingKeyError}</span>
                  {onOpenSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSettings('ai');
                      }}
                      className="mx-2 font-bold underline text-accent-text dark:text-accent hover:opacity-80 transition-opacity cursor-pointer"
                    >
                      {t('planner.openSettingsLink', 'Go to Settings')}
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* If no microsteps generated yet, show Generate Button */}
          {microSteps.length === 0 ? (
          <div className="space-y-4 text-center py-4">
            {!hideExtraInfo && (
              <p className="text-xs text-ink-muted dark:text-ink-muted max-w-md mx-auto font-medium">
                {t('unstick.desc')}
              </p>
            )}

            <div className="text-start pt-1">
              <FloatingInput
                type="text"
                label={t('unstick.optionalNote')}
                labelBgClassName="bg-surface dark:bg-canvas-soft"
                roundedClassName="rounded-2xl"
                value={contextInput}
                onChange={(e) => setContextInput(e.target.value)}
                placeholder={t('unstick.notePlaceholder')}
                inputClassName="text-xs sm:text-sm"
              />
            </div>

            <button
              type="button"
              onClick={handleGenerateMicroSteps}
              className="w-full py-3.5 rounded-full press bg-accent hover:bg-accent-hover text-accent-fg font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-colors duration-150 ease-out cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{t('unstick.sliceBtn')}</span>
            </button>
          </div>
        ) : (
          /* Micro-Steps List */
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-ink dark:text-ink">
                {t('unstick.microActions')} (
                {t('unstick.doneCount')
                  .replace('{done}', localizeDigits(completedCount))
                  .replace('{total}', localizeDigits(microSteps.length))}
                )
              </span>
              <button
                onClick={handleGenerateMicroSteps}
                className="text-accent-text dark:text-accent font-bold hover:underline flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{t('unstick.regenerate')}</span>
              </button>
            </div>

            <div className="space-y-2">
              {microSteps.map((step, idx) => (
                <div
                  key={step.id}
                  className={`p-3.5 rounded-2xl border transition ${
                    step.completed
                      ? 'bg-accent-card-done dark:bg-accent-card-done border-accent-border-soft dark:border-accent-border-soft shadow-xs'
                      : 'bg-surface-raised dark:bg-surface-sunk border-line dark:border-line'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => handleToggleStep(step.id)}
                      aria-pressed={step.completed}
                      className="flex items-start gap-2.5 text-start flex-1 min-w-0 min-h-11"
                    >
                      <div className="mt-0.5 text-accent-text dark:text-accent">
                        {step.completed ? (
                          <CheckCircle2 className="w-5 h-5 fill-accent text-accent-fg" />
                        ) : (
                          <Circle className="w-5 h-5 text-ink-soft" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent">
                            {t('unstick.step')} {localizeDigits(idx + 1)}
                          </span>
                          <span className="text-xs font-bold text-ink-muted dark:text-ink-muted">
                            ~{localizeDigits(step.durationMinutes)} {t('unstick.min')}
                          </span>
                        </div>
                        <div
                          className={`text-xs sm:text-sm font-bold mt-1 transition ${
                            step.completed
                              ? 'text-accent-text-strong dark:text-accent-tint-done-fg'
                              : 'text-ink dark:text-ink'
                          }`}
                        >
                          {getLocalizedStepTitle(step.title, language)}
                        </div>
                        {step.tip && (
                          <div className="text-xs text-ink-muted dark:text-ink-muted mt-1 font-medium italic">
                            <span aria-hidden="true">💡</span> {t('unstick.tip')}: {getLocalizedStepTip(step.tip, language)}
                          </div>
                        )}
                      </div>
                    </button>

                    {!step.completed && (
                      <button
                        type="button"
                        onClick={() => {
                          onSendToFocusTimer(getLocalizedStepTitle(step.title, language), step.durationMinutes || 3);
                          onClose();
                        }}
                        className="px-3 py-1.5 min-h-11 min-w-11 justify-center rounded-full bg-accent-tint dark:bg-accent-tint hover:bg-accent-tint-done text-accent-text-strong dark:text-accent text-xs font-bold flex items-center gap-1 shrink-0 transition-colors duration-150 ease-out cursor-pointer"
                        title={t('unstick.startTimerTip')}
                        aria-label={t('unstick.startTimerTip')}
                      >
                        <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                        <span className="hidden sm:inline">{t('unstick.timer')}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        </div>
      </div>
    </motion.div>
  );
};

export const UnstickModal: React.FC<UnstickModalProps> = (props) => (
  <AnimatePresence>
    {props.isOpen && props.entry && <UnstickModalInner {...props} />}
  </AnimatePresence>
);
