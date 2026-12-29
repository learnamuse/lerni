import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  Mic,
  Square,
  Sparkles,
  Hourglass,
  Check,
  PenLine,
  AlertCircle,
  Settings,
  Eraser,
} from 'lucide-react';
import {
  BujoEntry,
  Habit,
  UserPreferences,
  SpaceItem,
  hasActiveAiKey,
} from '../../types';
import {
  parseVoiceToBujoEntry,
  parseVoiceToHabit,
  ParsedVoiceBujoDraft,
  ParsedVoiceHabitDraft,
} from '../../utils/aiScheduler';
import { getTodayKey, getRelativeDayLabel } from '../../utils/dateUtils';
import { getTodayDateString } from '../../utils/storage';
import { soundEngine } from '../../utils/audioSynth';
import {
  useI18n,
  getEnergyLabel,
  formatMinutes,
  formatHabitDaysLabel,
} from '../../utils/i18n';
import { SpaceItemPicker } from './SpaceItemPicker';
import { FADE_TRANSITION, FAST_FADE, presetProps } from '../../utils/motion';
import { useUiPrefs } from '../../utils/uiPrefs';
import { FloatingTextarea } from './FloatingField';
import { useDialog } from './useDialog';
import type { SettingsCategoryId } from '../SettingsSection';

interface VoiceEntryModalProps {
  isOpen: boolean;
  mode: 'journal' | 'habit';
  onClose: () => void;
  prefs: UserPreferences;
  defaultDate?: string;
  defaultLinkedItemId?: string;
  spaceItems?: SpaceItem[];
  onSaveJournalEntry?: (entry: BujoEntry) => void;
  onOpenManualJournal?: (draft: Partial<BujoEntry>) => void;
  onSaveHabit?: (habit: Habit) => void;
  onOpenManualHabit?: (draft: Partial<Habit>) => void;
  onOpenSettings?: (category?: SettingsCategoryId) => void;
}

export const VoiceEntryModal: React.FC<VoiceEntryModalProps> = ({
  isOpen,
  mode,
  onClose,
  prefs,
  defaultDate,
  defaultLinkedItemId,
  spaceItems = [],
  onSaveJournalEntry,
  onOpenManualJournal,
  onSaveHabit,
  onOpenManualHabit,
  onOpenSettings,
}) => {
  const { t, language, isRtl, localeMeta, localizeDigits } = useI18n();
  const { hideExtraInfo } = useUiPrefs();
  const todayStr = getTodayKey();
  const aiConfigured = hasActiveAiKey(prefs);

  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [isMissingKeyError, setIsMissingKeyError] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const [journalDraft, setJournalDraft] = useState<ParsedVoiceBujoDraft | null>(null);
  const [habitDraft, setHabitDraft] = useState<ParsedVoiceHabitDraft | null>(null);

  const recognitionRef = useRef<any>(null);
  const lastProcessedResultIndexRef = useRef<number>(-1);
  const ignoreResultsRef = useRef<boolean>(false);
  const interimRef = useRef<string>('');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const aiRequestIdRef = useRef<number>(0);
  const isOpenRef = useRef<boolean>(isOpen);
  isOpenRef.current = isOpen;
  const mountedRef = useRef<boolean>(true);

  const appendSpeechChunk = (existing: string, incoming: string): string => {
    const base = existing.trimEnd();
    const next = incoming.trim();
    if (!next) return base;
    if (!base) return next;

    const baseLower = base.toLowerCase();
    const nextLower = next.toLowerCase();

    if (baseLower === nextLower || baseLower.endsWith(` ${nextLower}`) || baseLower.endsWith(nextLower)) {
      return base;
    }

    const baseWords = base.split(/\s+/);
    const nextWords = next.split(/\s+/);
    const maxOverlap = Math.min(baseWords.length, nextWords.length);
    for (let overlap = maxOverlap; overlap >= 1; overlap--) {
      const baseTail = baseWords.slice(baseWords.length - overlap).join(' ').toLowerCase();
      const nextHead = nextWords.slice(0, overlap).join(' ').toLowerCase();
      if (baseTail === nextHead) {
        const remaining = nextWords.slice(overlap).join(' ');
        return remaining ? `${base} ${remaining}` : base;
      }
    }

    return `${base} ${next}`;
  };

  const stopListeningCleanly = (abortImmediately = false) => {
    ignoreResultsRef.current = true;
    if (recognitionRef.current) {
      try {
        if (abortImmediately) {
          recognitionRef.current.abort();
        } else {
          recognitionRef.current.stop();
        }
      } catch {}
    }
    setIsListening(false);
    interimRef.current = '';
    setInterimTranscript('');
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      aiRequestIdRef.current += 1;
    };
  }, []);

  // Reset state when modal opens/closes
  useEffect(() => {
    if (!isOpen) {
      aiRequestIdRef.current += 1;
      stopListeningCleanly(true);
      setTranscript('');
      setInterimTranscript('');
      setSpeechError(null);
      setAiError(null);
      setIsMissingKeyError(false);
      setIsProcessing(false);
      setJournalDraft(null);
      setHabitDraft(null);
    }
  }, [isOpen]);

  // Keep textarea scrolled to latest speech while dictating
  useEffect(() => {
    if (isListening && textareaRef.current) {
      textareaRef.current.scrollTop = textareaRef.current.scrollHeight;
    }
  }, [transcript, interimTranscript, isListening]);

  const dialogRef = useDialog<HTMLDivElement>(isOpen, () => {
    stopListeningCleanly(true);
    onClose();
  });

  // Web Speech API setup using the deduplicated index tracking pattern
  useEffect(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      recognitionRef.current = null;
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.lang = localeMeta.speechLang || 'en-US';

    recognition.onstart = () => {
      ignoreResultsRef.current = false;
      lastProcessedResultIndexRef.current = -1;
      interimRef.current = '';
      setInterimTranscript('');
    };

    recognition.onresult = (event: any) => {
      if (ignoreResultsRef.current) return;

      const startIndex = Math.max(event.resultIndex ?? 0, 0);
      const finalChunks: string[] = [];
      const interimChunks: string[] = [];

      for (let i = startIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const rawText = result?.[0]?.transcript || '';

        if (result?.isFinal) {
          if (i > lastProcessedResultIndexRef.current) {
            lastProcessedResultIndexRef.current = i;
            const cleaned = rawText.trim();
            if (cleaned) {
              finalChunks.push(cleaned);
            }
          }
        } else if (rawText.trim()) {
          interimChunks.push(rawText.trim());
        }
      }

      if (finalChunks.length > 0) {
        const finalized = finalChunks.join(' ');
        setTranscript((prev) => appendSpeechChunk(prev, finalized));
      }

      const nextInterim = interimChunks.join(' ');
      interimRef.current = nextInterim;
      setInterimTranscript(nextInterim);
    };

    recognition.onerror = (event: any) => {
      console.warn('Voice entry speech recognition error', event.error);
      setIsListening(false);
      interimRef.current = '';
      setInterimTranscript('');
      if (event.error === 'not-allowed') {
        setSpeechError(t('voiceAdd.micDenied', 'Microphone permission was denied.'));
      } else if (event.error !== 'aborted') {
        setSpeechError(t('voiceAdd.speechError', 'Voice dictation error. Please try typing below.'));
      }
    };

    recognition.onend = () => {
      if (!ignoreResultsRef.current && interimRef.current.trim()) {
        const leftover = interimRef.current.trim();
        setTranscript((prev) => appendSpeechChunk(prev, leftover));
      }
      ignoreResultsRef.current = false;
      setIsListening(false);
      interimRef.current = '';
      setInterimTranscript('');
      lastProcessedResultIndexRef.current = -1;
    };

    recognitionRef.current = recognition;

    return () => {
      recognition.onstart = null;
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      try {
        recognition.abort();
      } catch {}
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }
    };
  }, [localeMeta.speechLang]);

  const toggleRecording = () => {
    if (!recognitionRef.current) {
      setSpeechError(
        t('voiceAdd.speechUnsupported', 'Speech recognition is not supported in this browser.')
      );
      return;
    }

    setSpeechError(null);
    setAiError(null);
    setIsMissingKeyError(false);

    if (isListening) {
      const pendingInterim = (interimRef.current || interimTranscript).trim();
      stopListeningCleanly(true);
      if (pendingInterim) {
        setTranscript((prev) => appendSpeechChunk(prev, pendingInterim));
      }
      soundEngine.playPop();
    } else {
      try {
        ignoreResultsRef.current = false;
        lastProcessedResultIndexRef.current = -1;
        interimRef.current = '';
        setInterimTranscript('');
        recognitionRef.current.start();
        setIsListening(true);
        soundEngine.playGentleChime();
      } catch (err) {
        console.error(err);
        setIsListening(false);
        interimRef.current = '';
        setInterimTranscript('');
      }
    }
  };

  const getCombinedTranscript = () => {
    return interimTranscript.trim()
      ? appendSpeechChunk(transcript, interimTranscript)
      : transcript.trim();
  };

  const handleGenerateWithAi = async () => {
    const combined = getCombinedTranscript();
    if (!combined || isProcessing) return;

    if (isListening) {
      stopListeningCleanly(true);
      setTranscript(combined);
    }

    const requestId = ++aiRequestIdRef.current;
    const isStale = () =>
      !mountedRef.current || !isOpenRef.current || aiRequestIdRef.current !== requestId;

    setAiError(null);
    setIsMissingKeyError(false);
    setIsProcessing(true);
    soundEngine.playPop();

    try {
      if (mode === 'journal') {
        const parsed = await parseVoiceToBujoEntry(combined, {
          todayDate: todayStr,
          defaultDate: defaultDate || todayStr,
          spaceItems,
          prefs,
        });
        if (isStale()) return;
        setJournalDraft({
          ...parsed,
          linkedItemId: parsed.linkedItemId || defaultLinkedItemId,
        });
      } else {
        const parsed = await parseVoiceToHabit(combined, { spaceItems, prefs });
        if (isStale()) return;
        setHabitDraft({
          ...parsed,
          linkedItemId: parsed.linkedItemId || defaultLinkedItemId,
        });
      }
      soundEngine.playGentleChime();
    } catch (err: any) {
      if (isStale()) return;
      const msg = String(err?.message || '');
      if (msg === 'MISSING_AI_KEY') {
        setIsMissingKeyError(true);
        setAiError(t('voiceAdd.missingKeyBody'));
      } else {
        setAiError(
          msg || t('voiceAdd.aiExtractError', 'Could not extract fields from voice note.')
        );
      }
    } finally {
      if (mountedRef.current && aiRequestIdRef.current === requestId) {
        setIsProcessing(false);
      }
    }
  };

  const handleSaveDirect = () => {
    if (mode === 'journal' && journalDraft && onSaveJournalEntry) {
      const entry: BujoEntry = {
        id: `bujo-${Date.now()}`,
        date: journalDraft.date || defaultDate || todayStr,
        time: journalDraft.time,
        durationMinutes: journalDraft.durationMinutes,
        type: journalDraft.type,
        status: 'open',
        content: journalDraft.content,
        energyCost: journalDraft.energyCost,
        isPriority: journalDraft.isPriority,
        linkedItemId: journalDraft.linkedItemId ?? defaultLinkedItemId,
        createdAt: Date.now(),
      };
      onSaveJournalEntry(entry);
      soundEngine.playGentleChime();
      onClose();
    } else if (mode === 'habit' && habitDraft && onSaveHabit) {
      const habit: Habit = {
        id: `habit-${Date.now()}`,
        title: habitDraft.title,
        timeBucket: habitDraft.timeBucket,
        time: habitDraft.time,
        durationMinutes: habitDraft.durationMinutes,
        activeDays: habitDraft.activeDays,
        energyCost: habitDraft.energyCost,
        unstickTip: habitDraft.unstickTip,
        linkedItemId: habitDraft.linkedItemId ?? defaultLinkedItemId,
        color: '#80D141',
        createdAt: getTodayDateString(),
        completedDates: [],
        totalCompletions: 0,
      };
      onSaveHabit(habit);
      soundEngine.playGentleChime();
      onClose();
    }
  };

  const handleOpenInManualForm = (useAiDraft: boolean) => {
    soundEngine.playPop();
    const combined = getCombinedTranscript();
    if (mode === 'journal' && onOpenManualJournal) {
      if (useAiDraft && journalDraft) {
        onOpenManualJournal({
          content: journalDraft.content,
          type: journalDraft.type,
          date: journalDraft.date,
          time: journalDraft.time,
          durationMinutes: journalDraft.durationMinutes,
          energyCost: journalDraft.energyCost,
          isPriority: journalDraft.isPriority,
          linkedItemId: journalDraft.linkedItemId ?? defaultLinkedItemId,
        });
      } else {
        onOpenManualJournal({
          content: combined,
          date: defaultDate || todayStr,
          ...(defaultLinkedItemId ? { linkedItemId: defaultLinkedItemId } : {}),
        });
      }
    } else if (mode === 'habit' && onOpenManualHabit) {
      if (useAiDraft && habitDraft) {
        onOpenManualHabit({
          title: habitDraft.title,
          timeBucket: habitDraft.timeBucket,
          time: habitDraft.time,
          durationMinutes: habitDraft.durationMinutes,
          activeDays: habitDraft.activeDays,
          energyCost: habitDraft.energyCost,
          unstickTip: habitDraft.unstickTip,
          linkedItemId: habitDraft.linkedItemId ?? defaultLinkedItemId,
        });
      } else {
        onOpenManualHabit({
          title: combined,
          ...(defaultLinkedItemId ? { linkedItemId: defaultLinkedItemId } : {}),
        });
      }
    }
  };

  const formatHabitDaysText = (activeDays?: number[]) =>
    formatHabitDaysLabel(activeDays, language) || t('habits.everyDay', 'Every Day');

  const getBucketLabel = (bucket: string) => {
    if (bucket === 'morning') return t('habits.bucketMorning');
    if (bucket === 'midday') return t('habits.bucketMidday');
    if (bucket === 'evening') return t('habits.bucketEvening');
    return t('habits.bucketAnytime');
  };

  const getTypeLabel = (type: string) => {
    if (type === 'event') return t('journal.typeEvent');
    if (type === 'note') return t('journal.typeNote');
    return t('journal.typeTask');
  };

  const bullets =
    mode === 'journal'
      ? [
          t('voiceAdd.journalBullet1'),
          t('voiceAdd.journalBullet2'),
          t('voiceAdd.journalBullet3'),
          t('voiceAdd.journalBullet4'),
        ]
      : [
          t('voiceAdd.habitBullet1'),
          t('voiceAdd.habitBullet2'),
          t('voiceAdd.habitBullet3'),
          t('voiceAdd.habitBullet4'),
        ];

  const hasDraft = (mode === 'journal' && Boolean(journalDraft)) || (mode === 'habit' && Boolean(habitDraft));
  const combinedText = getCombinedTranscript();

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          ref={dialogRef}
          id={`voice-entry-modal-${mode}`}
          dir={isRtl ? 'rtl' : 'ltr'}
          {...presetProps('fullscreen')}
          className="fixed inset-x-0 top-[var(--vv-top,0px)] bottom-[var(--vv-bottom,0px)] z-50 w-full bg-canvas-soft dark:bg-canvas text-ink dark:text-ink flex flex-col overflow-hidden text-start"
          role="dialog"
          aria-modal="true"
          aria-label={mode === 'journal' ? t('voiceAdd.journalTitle') : t('voiceAdd.habitTitle')}
        >
          {/* Header with single Back dismiss control */}
          <div className="shrink-0 sticky top-0 z-20 bg-canvas-soft/95 dark:bg-canvas/95 backdrop-blur-xs px-4 sm:px-8 py-3.5 border-b border-line dark:border-surface-hover flex items-center justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playPop();
                  stopListeningCleanly();
                  onClose();
                }}
                className="min-w-[44px] min-h-[44px] px-2 -ms-2 rounded-xl text-ink-muted dark:text-ink-muted hover:bg-surface-sunk dark:hover:bg-surface-sunk transition-colors flex items-center justify-center gap-1.5 font-medium text-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                aria-label={t('common.back', 'Back')}
              >
                <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
                <span className="hidden sm:inline">{t('common.back', 'Back')}</span>
              </button>
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-accent text-accent-fg flex items-center justify-center shrink-0">
                  <Mic className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-base sm:text-lg font-bold text-ink dark:text-ink leading-tight truncate">
                    {mode === 'journal' ? t('voiceAdd.journalTitle') : t('voiceAdd.habitTitle')}
                  </h2>
                  {!hideExtraInfo && (
                    <p className="text-xs text-ink-muted dark:text-ink-muted font-medium hidden sm:block truncate">
                      {mode === 'journal' ? t('voiceAdd.journalSub') : t('voiceAdd.habitSub')}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-8 py-5 sm:py-6">
            <div className="max-w-2xl mx-auto space-y-4 sm:space-y-5">
              {!hasDraft ? (
                <>
                  {/* Concise "What to say" bullet guide + example */}
                  {!hideExtraInfo && (
                    <div className="p-4 sm:p-5 rounded-2xl bg-surface-raised dark:bg-surface border border-line dark:border-line space-y-2.5">
                      <h3 className="text-sm font-bold text-ink dark:text-ink">
                        {t('voiceAdd.whatToSay')}
                      </h3>
                      <ul className="list-disc ps-5 space-y-1 text-xs sm:text-sm text-ink-muted dark:text-ink-muted leading-relaxed">
                        {bullets.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                      <p className="text-xs sm:text-xs text-ink-soft dark:text-ink-soft pt-1.5 border-t border-surface-muted dark:border-surface-hover italic leading-relaxed">
                        {mode === 'journal' ? t('voiceAdd.journalExample') : t('voiceAdd.habitExample')}
                      </p>
                    </div>
                  )}

                  {speechError && (
                    <div className="p-3.5 rounded-2xl bg-danger-soft border border-danger-border text-xs sm:text-sm text-danger flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{speechError}</span>
                    </div>
                  )}

                  {/* Editable Transcript Field */}
                  <div className="space-y-2 pt-1">
                    {isListening && (
                      <div className="flex items-center justify-end">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-accent-text dark:text-accent">
                          <Mic className="w-3.5 h-3.5" />
                          <span>{t('voiceAdd.listeningStatus', 'Listening...')}</span>
                        </span>
                      </div>
                    )}

                    <FloatingTextarea
                      ref={textareaRef}
                      id={`voice-transcript-${mode}`}
                      rows={5}
                      label={t('voiceAdd.transcriptLabel')}
                      labelBgClassName="bg-canvas-soft dark:bg-canvas"
                      value={
                        interimTranscript
                          ? appendSpeechChunk(transcript, interimTranscript)
                          : transcript
                      }
                      onChange={(e) => {
                        interimRef.current = '';
                        setInterimTranscript('');
                        setTranscript(e.target.value);
                        if (aiError) setAiError(null);
                      }}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && combinedText && !isProcessing) {
                          e.preventDefault();
                          handleGenerateWithAi();
                        }
                      }}
                      placeholder={t('voiceAdd.transcriptPlaceholder')}
                      containerClassName={
                        isListening ? 'border-accent ring-2 ring-accent/40' : ''
                      }
                      textareaClassName="text-sm sm:text-base resize-y"
                    />

                    {/* Helper & Clear Action Row Directly Below the Text Box */}
                    {((isListening && !hideExtraInfo) || transcript || interimTranscript) && (
                      <div className="flex items-center justify-between gap-3 pt-1">
                        {isListening && !hideExtraInfo ? (
                          <div className="text-xs text-ink-muted dark:text-ink-muted font-medium min-w-0 truncate">
                            {t('voiceAdd.listeningHint', 'Speak naturally — your words appear in the box above.')}
                          </div>
                        ) : (
                          <span aria-hidden="true" />
                        )}

                        {(transcript || interimTranscript) && (
                          <button
                            id={`btn-voice-clear-${mode}`}
                            type="button"
                            onClick={() => {
                              soundEngine.playPop();
                              interimRef.current = '';
                              setTranscript('');
                              setInterimTranscript('');
                              setAiError(null);
                              textareaRef.current?.focus();
                            }}
                            className="ms-auto min-h-[40px] px-3.5 py-2 rounded-xl bg-surface-raised dark:bg-surface border border-line dark:border-line hover:bg-danger-soft hover:border-danger-border text-xs font-bold text-ink-muted dark:text-ink-muted hover:text-danger flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            <Eraser className="w-3.5 h-3.5" />
                            <span>{t('voiceAdd.clearText')}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Unconfigured AI helper notice or runtime AI error */}
                  {(!aiConfigured || aiError) && (
                    <div
                      role="alert"
                      className="p-4 rounded-2xl bg-warning-soft border border-warning-border space-y-2.5 text-xs sm:text-sm text-warning"
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-warning" />
                        <div className="space-y-1 flex-1">
                          {isMissingKeyError || !aiConfigured ? (
                            <>
                              <p className="font-bold">{t('voiceAdd.missingKeyTitle')}</p>
                              <p className="opacity-90 leading-relaxed">{t('voiceAdd.missingKeyBody')}</p>
                            </>
                          ) : (
                            <p className="font-medium leading-relaxed">{aiError}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {onOpenSettings && (isMissingKeyError || !aiConfigured) && (
                          <button
                            type="button"
                            onClick={() => {
                              soundEngine.playPop();
                              stopListeningCleanly();
                              onClose();
                              onOpenSettings('ai');
                            }}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-surface-raised dark:bg-surface-sunk border border-warning-border text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5 cursor-pointer hover:bg-surface-muted"
                          >
                            <Settings className="w-3.5 h-3.5" />
                            <span>{t('voiceAdd.openSettings')}</span>
                          </button>
                        )}
                        {combinedText && (
                          <button
                            type="button"
                            onClick={() => handleOpenInManualForm(false)}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:bg-accent-hover"
                          >
                            <PenLine className="w-3.5 h-3.5" />
                            <span>{t('voiceAdd.useInManual')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                /* Phase B: Structured AI Preview Card */
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={FAST_FADE}
                  className="p-5 sm:p-6 rounded-2xl bg-surface-raised dark:bg-surface border border-line dark:border-line space-y-5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-bold text-accent-text dark:text-accent">
                      {t('voiceAdd.previewTitle')}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playPop();
                        setJournalDraft(null);
                        setHabitDraft(null);
                      }}
                      className="text-xs font-semibold text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink cursor-pointer px-2 py-1"
                    >
                      {t('voiceAdd.rerecord')}
                    </button>
                  </div>

                  {mode === 'journal' && journalDraft && (
                    <div className="space-y-4">
                      <h3 className="font-display text-lg sm:text-xl font-bold text-ink dark:text-ink leading-snug">
                        {journalDraft.content}
                      </h3>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3 pt-3 border-t border-line dark:border-line text-xs sm:text-sm">
                        <div>
                          <div className="text-xs text-ink-muted dark:text-ink-muted">
                            {t('voiceAdd.fieldType')}
                          </div>
                          <div className="font-bold text-ink dark:text-ink mt-0.5">
                            {getTypeLabel(journalDraft.type)}
                          </div>
                        </div>

                        <div>
                          <div className="text-xs text-ink-muted dark:text-ink-muted">
                            {t('voiceAdd.fieldDate')}
                          </div>
                          <div className="font-bold text-ink dark:text-ink mt-0.5 tabular-nums">
                            {getRelativeDayLabel(journalDraft.date, language)}
                          </div>
                        </div>

                        {journalDraft.time && (
                          <div>
                            <div className="text-xs text-ink-muted dark:text-ink-muted">
                              {t('voiceAdd.fieldTime')}
                            </div>
                            <div className="font-bold text-ink dark:text-ink mt-0.5 tabular-nums">
                              {localizeDigits(journalDraft.time)}
                            </div>
                          </div>
                        )}

                        {journalDraft.durationMinutes && (
                          <div>
                            <div className="text-xs text-ink-muted dark:text-ink-muted">
                              {t('voiceAdd.fieldDuration')}
                            </div>
                            <div className="font-bold text-ink dark:text-ink mt-0.5 tabular-nums">
                              {formatMinutes(journalDraft.durationMinutes, language)}
                            </div>
                          </div>
                        )}

                        <div>
                          <div className="text-xs text-ink-muted dark:text-ink-muted">
                            {t('voiceAdd.fieldEnergy')}
                          </div>
                          <div className="font-bold text-ink dark:text-ink mt-0.5">
                            {getEnergyLabel(journalDraft.energyCost, language)}
                          </div>
                        </div>

                        <div>
                          <div className="text-xs text-ink-muted dark:text-ink-muted">
                            {t('voiceAdd.fieldPriority')}
                          </div>
                          <div className="font-bold text-ink dark:text-ink mt-0.5">
                            {journalDraft.isPriority ? t('voiceAdd.yesPriority') : t('voiceAdd.noPriority')}
                          </div>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-line dark:border-line">
                        <SpaceItemPicker
                          spaceItems={spaceItems}
                          selectedItemId={journalDraft.linkedItemId}
                          onChange={(nextId) =>
                            setJournalDraft((prev) =>
                              prev ? { ...prev, linkedItemId: nextId } : prev
                            )
                          }
                        />
                      </div>
                    </div>
                  )}

                  {mode === 'habit' && habitDraft && (
                    <div className="space-y-4">
                      <h3 className="font-display text-lg sm:text-xl font-bold text-ink dark:text-ink leading-snug">
                        {habitDraft.title}
                      </h3>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3 pt-3 border-t border-line dark:border-line text-xs sm:text-sm">
                        <div>
                          <div className="text-xs text-ink-muted dark:text-ink-muted">
                            {t('voiceAdd.fieldBucket')}
                          </div>
                          <div className="font-bold text-ink dark:text-ink mt-0.5">
                            {getBucketLabel(habitDraft.timeBucket)}
                          </div>
                        </div>

                        <div>
                          <div className="text-xs text-ink-muted dark:text-ink-muted">
                            {t('voiceAdd.fieldDays')}
                          </div>
                          <div className="font-bold text-ink dark:text-ink mt-0.5">
                            {formatHabitDaysText(habitDraft.activeDays)}
                          </div>
                        </div>

                        {habitDraft.time && (
                          <div>
                            <div className="text-xs text-ink-muted dark:text-ink-muted">
                              {t('voiceAdd.fieldTime')}
                            </div>
                            <div className="font-bold text-ink dark:text-ink mt-0.5 tabular-nums">
                              {localizeDigits(habitDraft.time)}
                            </div>
                          </div>
                        )}

                        {habitDraft.durationMinutes && (
                          <div>
                            <div className="text-xs text-ink-muted dark:text-ink-muted">
                              {t('voiceAdd.fieldDuration')}
                            </div>
                            <div className="font-bold text-ink dark:text-ink mt-0.5 tabular-nums">
                              {formatMinutes(habitDraft.durationMinutes, language)}
                            </div>
                          </div>
                        )}

                        <div>
                          <div className="text-xs text-ink-muted dark:text-ink-muted">
                            {t('voiceAdd.fieldEnergy')}
                          </div>
                          <div className="font-bold text-ink dark:text-ink mt-0.5">
                            {getEnergyLabel(habitDraft.energyCost, language)}
                          </div>
                        </div>
                      </div>

                      {habitDraft.unstickTip && (
                        <div className="pt-3 border-t border-line dark:border-line text-xs sm:text-sm">
                          <div className="text-xs font-bold text-accent-text dark:text-accent mb-1">
                            {t('voiceAdd.fieldUnstickTip')}
                          </div>
                          <p className="text-ink-muted dark:text-ink-muted leading-relaxed">
                            {habitDraft.unstickTip}
                          </p>
                        </div>
                      )}

                      {spaceItems.length > 0 && (
                        <div className="pt-3 border-t border-line dark:border-line">
                          <SpaceItemPicker
                            spaceItems={spaceItems}
                            selectedItemId={habitDraft.linkedItemId}
                            onChange={(nextId) =>
                              setHabitDraft((prev) =>
                                prev ? { ...prev, linkedItemId: nextId } : prev
                              )
                            }
                          />
                        </div>
                      )}
                    </div>
                  )}
                  {combinedText && (
                    <div className="pt-3 border-t border-line dark:border-line text-xs text-ink-soft dark:text-ink-soft italic leading-relaxed">
                      “{combinedText}”
                    </div>
                  )}
                </motion.div>
              )}
            </div>
          </div>

          {/* Sticky Bottom Action Bar (Thumb Zone Below Text Box) */}
          <div className="shrink-0 sticky bottom-0 z-20 bg-canvas-soft/95 dark:bg-canvas/95 backdrop-blur-xs px-4 sm:px-8 py-3 border-t border-line dark:border-surface-hover flex items-center justify-between gap-2.5">
            {!hasDraft ? (
              <>
                <button
                  id={`btn-voice-record-${mode}`}
                  type="button"
                  onClick={toggleRecording}
                  disabled={isProcessing}
                  className={`min-h-[48px] px-4 sm:px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors duration-150 ease-out cursor-pointer whitespace-nowrap disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    isListening
                      ? 'flex-[1.2] sm:flex-none bg-danger-soft text-danger border border-danger-border'
                      : !combinedText
                      ? 'flex-[1.25] sm:flex-none press bg-accent hover:bg-accent-hover text-accent-fg shadow-md'
                      : 'flex-1 sm:flex-none bg-surface-raised dark:bg-surface-sunk border border-line dark:border-line hover:bg-surface-muted dark:hover:bg-surface-hover text-ink dark:text-ink'
                  }`}
                >
                  {isListening ? (
                    <>
                      <Square className="w-4 h-4 fill-current shrink-0" />
                      <span className="sm:hidden">{t('voiceAdd.stopShort', 'Stop')}</span>
                      <span className="hidden sm:inline">{t('voiceAdd.stopRecording')}</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4 shrink-0" />
                      <span>{t('voiceAdd.startRecording')}</span>
                    </>
                  )}
                </button>

                {!aiConfigured && combinedText ? (
                  <button
                    id={`btn-voice-manual-${mode}`}
                    type="button"
                    onClick={() => handleOpenInManualForm(false)}
                    className="flex-[1.25] sm:flex-none min-h-[48px] px-4 sm:px-6 py-2.5 rounded-xl press bg-accent hover:bg-accent-hover text-accent-fg shadow-md font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors duration-150 ease-out cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <PenLine className="w-4 h-4 shrink-0" />
                    <span className="sm:hidden">{t('voiceAdd.editShort', 'Edit')}</span>
                    <span className="hidden sm:inline">{t('voiceAdd.useInManual')}</span>
                  </button>
                ) : !aiConfigured && onOpenSettings ? (
                  <button
                    id={`btn-voice-settings-${mode}`}
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      stopListeningCleanly();
                      onClose();
                      onOpenSettings('ai');
                    }}
                    className="flex-1 sm:flex-none min-h-[48px] px-4 sm:px-5 py-2.5 rounded-xl bg-surface-raised dark:bg-surface-sunk border border-warning-border hover:bg-surface-muted text-ink dark:text-ink font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors duration-150 ease-out cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <Settings className="w-4 h-4 shrink-0" />
                    <span>{t('voiceAdd.openSettings')}</span>
                  </button>
                ) : (
                  <button
                    id={`btn-voice-generate-${mode}`}
                    type="button"
                    onClick={handleGenerateWithAi}
                    disabled={!aiConfigured || !combinedText || isProcessing}
                    className={`min-h-[48px] px-4 sm:px-6 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors duration-150 ease-out cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      aiConfigured && combinedText && !isListening
                        ? 'flex-[1.25] sm:flex-none press bg-accent hover:bg-accent-hover text-accent-fg shadow-md'
                        : 'flex-1 sm:flex-none bg-surface-sunk dark:bg-surface-sunk text-ink-muted dark:text-ink-muted'
                    }`}
                  >
                    {isProcessing ? (
                      <>
                        <Hourglass className="w-4 h-4 shrink-0 opacity-80" />
                        <span className="sm:hidden">{t('voiceAdd.generatingShort', 'Generating...')}</span>
                        <span className="hidden sm:inline">{t('voiceAdd.generating')}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4 shrink-0" />
                        <span className="sm:hidden">{t('voiceAdd.generateShort', 'Generate')}</span>
                        <span className="hidden sm:inline">{t('voiceAdd.generateBtn')}</span>
                      </>
                    )}
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleOpenInManualForm(true)}
                  className="flex-1 sm:flex-none min-h-[48px] px-4 py-2.5 rounded-xl bg-surface-raised dark:bg-surface-sunk border border-line dark:border-line hover:bg-surface-muted text-ink dark:text-ink font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <PenLine className="w-4 h-4" />
                  <span>{t('voiceAdd.editDetails')}</span>
                </button>
                <button
                  id={`btn-voice-save-${mode}`}
                  type="button"
                  onClick={handleSaveDirect}
                  className="flex-1 sm:flex-none min-h-[48px] px-6 py-2.5 rounded-xl press bg-accent hover:bg-accent-hover text-accent-fg font-bold text-xs sm:text-sm shadow-md flex items-center justify-center gap-1.5 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Check className="w-4 h-4 stroke-[2.5]" />
                  <span>{mode === 'journal' ? t('voiceAdd.saveJournal') : t('voiceAdd.saveHabit')}</span>
                </button>
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
