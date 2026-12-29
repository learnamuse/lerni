import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Brain, 
  Mic, 
  MicOff, 
  Plus, 
  Check, 
  Trash2, 
  Pencil,
  Pin, 
  Search, 
  BookOpen, 
  Wand2,
  X,
  ChevronDown,
  Clock,
  Filter,
  AlertCircle
} from 'lucide-react';
import { BrainDumpItem, EnergyLevel, ENERGY_LEVELS, BujoEntry, SpaceItem } from '../../types';
import { LerniMascot } from '../Mascot/LerniMascot';
import { soundEngine } from '../../utils/audioSynth';
import { useI18n, getEnergyLabel } from '../../utils/i18n';
import { EditBrainDumpModal } from './EditBrainDumpModal';
import { AddBujoModal } from '../BulletJournal/AddBujoModal';
import { getTodayKey } from '../../utils/dateUtils';
import { FADE_TRANSITION, FAST_FADE, COLLAPSE_TRANSITION, triggerCelebration, presetProps, listItemProps, collapseProps } from '../../utils/motion';
import { useUiPrefs } from '../../utils/uiPrefs';
import { FloatingInput, FloatingTextarea } from '../common/FloatingField';
import { useToast } from '../common/Toast';
import { useDialog } from '../common/useDialog';
import type { SettingsCategoryId } from '../SettingsSection';

interface BrainDumpProps {
  items: BrainDumpItem[];
  onUpdateItems: (items: BrainDumpItem[]) => void;
  onSendToJournal: (entry: Partial<BujoEntry>) => void;
  currentEnergy?: EnergyLevel;
  onOpenSettings?: (category?: SettingsCategoryId) => void;
  hasApiKey?: boolean;
  spaceItems?: SpaceItem[];
}

export const BrainDump: React.FC<BrainDumpProps> = ({
  items,
  onUpdateItems,
  onSendToJournal,
  currentEnergy = 'medium',
  onOpenSettings,
  hasApiKey = false,
  spaceItems = [],
}) => {
  const { t, language, localeMeta, localizeDigits } = useI18n();
  const { hideExtraInfo } = useUiPrefs();
  const [inputText, setInputText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'unprocessed' | 'processed' | 'pinned'>('all');
  const [isFilterExpanded, setIsFilterExpanded] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<BrainDumpItem | null>(null);
  const [journalTransferItem, setJournalTransferItem] = useState<BrainDumpItem | null>(null);
  const [expandedItemIds, setExpandedItemIds] = useState<Set<string>>(new Set());
  const { showToast } = useToast();
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  const addDialogRef = useDialog(isAddModalOpen, () => setIsAddModalOpen(false));

  // Listen for unified FAB click from App
  useEffect(() => {
    const handleFabClick = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (!customEvent.detail || customEvent.detail.section === 'braindump') {
        setIsAddModalOpen(true);
      }
    };
    window.addEventListener('app:fab-clicked', handleFabClick);
    return () => window.removeEventListener('app:fab-clicked', handleFabClick);
  }, []);

  // Sync modal state with App for FAB visibility
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('app:modal-state-change', { detail: { isOpen: isAddModalOpen } })
    );
  }, [isAddModalOpen]);

  const toggleExpandItem = (id: string) => {
    soundEngine.playPop();
    setExpandedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };
  
  // Voice Dictation state
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [speechError, setSpeechError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);
  const lastProcessedResultIndexRef = useRef<number>(-1);

  // AI Tidy Up state
  const [tidyResult, setTidyResult] = useState<{ summary?: string; items: any[] } | null>(null);
  const [missingKeyError, setMissingKeyError] = useState<string | null>(null);

  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Stop voice dictation cleanly whenever the Add Thought modal closes
  useEffect(() => {
    if (!isAddModalOpen) {
      if (isListening && recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
      }
      setIsListening(false);
      setInterimTranscript('');
    }
  }, [isAddModalOpen, isListening]);

  // Setup Speech Recognition
  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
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
      lastProcessedResultIndexRef.current = -1;
      setInterimTranscript('');
    };

    recognition.onresult = (event: any) => {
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
        setInputText((prev) => {
          const base = prev.trimEnd();
          return base ? `${base} ${finalized}` : finalized;
        });
      }

      setInterimTranscript(interimChunks.join(' '));
    };

    recognition.onerror = (event: any) => {
      console.warn('Speech recognition error', event.error);
      setIsListening(false);
      setInterimTranscript('');
      if (event.error === 'not-allowed') {
        setSpeechError(t('voiceAdd.micDenied', 'Microphone permission was denied.'));
      } else if (event.error !== 'aborted') {
        setSpeechError(t('braindump.voiceError', 'Voice dictation error. Please try typing.'));
      }
    };

    recognition.onend = () => {
      setIsListening(false);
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

  const toggleListening = () => {
    if (!recognitionRef.current) {
      setSpeechError(t('braindump.speechUnsupported', 'Speech recognition is not supported in this browser.'));
      return;
    }

    setSpeechError(null);
    if (isListening) {
      try {
        recognitionRef.current.stop();
      } catch {}
      setIsListening(false);
      setInterimTranscript('');
      soundEngine.playPop();
    } else {
      try {
        lastProcessedResultIndexRef.current = -1;
        setInterimTranscript('');
        recognitionRef.current.start();
        setIsListening(true);
        soundEngine.playGentleChime();
      } catch (err) {
        console.error(err);
        setIsListening(false);
        setInterimTranscript('');
      }
    }
  };

  const handleAddThought = () => {
    const combined = interimTranscript ? `${inputText.trimEnd()} ${interimTranscript.trim()}`.trim() : inputText.trim();
    if (!combined) return;

    soundEngine.playPop();
    const newItem: BrainDumpItem = {
      id: `bd-${Date.now()}`,
      content: combined,
      createdAt: Date.now(),
      isProcessed: false,
      isPinned: false,
    };

    onUpdateItems([newItem, ...items]);
    setInputText('');
    setInterimTranscript('');
    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      setIsListening(false);
    }
    setIsAddModalOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleAddThought();
    }
  };

  const handleTogglePin = (id: string) => {
    soundEngine.playPop();
    onUpdateItems(
      items.map((it) => (it.id === id ? { ...it, isPinned: !it.isPinned } : it))
    );
  };

  const handleToggleProcessed = (id: string) => {
    const item = items.find((it) => it.id === id);
    const willBeProcessed = item ? !item.isProcessed : true;

    if (willBeProcessed) {
      soundEngine.playGentleChime();
      triggerCelebration({
        particleCount: 30,
        spread: 50,
        origin: { y: 0.8 },
        colors: ['#7e57c2', '#9c27b0', '#ffb74d', '#4caf50']
      });
    } else {
      soundEngine.playPop();
    }

    onUpdateItems(
      items.map((it) => (it.id === id ? { ...it, isProcessed: !it.isProcessed } : it))
    );
  };

  const handleDeleteItem = (id: string) => {
    const index = items.findIndex((it) => it.id === id);
    if (index === -1) return;
    const removed = items[index];
    soundEngine.playPop();
    onUpdateItems(items.filter((it) => it.id !== id));
    showToast({
      message: t('braindump.deletedToast', 'Thought deleted'),
      action: {
        label: t('common.undo', 'Undo'),
        onClick: () => {
          const current = itemsRef.current;
          if (current.some((it) => it.id === removed.id)) return;
          const next = [...current];
          next.splice(Math.min(index, next.length), 0, removed);
          onUpdateItems(next);
        },
      },
    });
  };

  const handleConfirmSendToJournal = (entryData: Partial<BujoEntry>) => {
    if (!journalTransferItem) return;
    onSendToJournal(entryData);
    // Remove the item from Brain Dump completely
    onUpdateItems(items.filter((it) => it.id !== journalTransferItem.id));
    setJournalTransferItem(null);
    showToast(t('braindump.sentToJournalToast', 'Sent to your journal'));
  };

  // Local Tidy Up (Fast & Offline)
  const handleAITidyUp = () => {
    if (!hasApiKey) {
      soundEngine.playPop();
      setMissingKeyError(
        t('planner.noApiKeyError', 'Please add your API key in Settings to generate AI-powered features.')
      );
      return;
    }

    setMissingKeyError(null);
    const unprocessed = items.filter((i) => !i.isProcessed);

    if (unprocessed.length === 0) {
      soundEngine.playPop();
      showToast(t('braindump.noUnprocessed'));
      return;
    }

    soundEngine.playGentleChime();

    // Instant local grouping by content keywords
    const structuredItems = unprocessed.map((it) => {
      const text = it.content.toLowerCase();
      let type: 'task' | 'note' | 'event' = 'task';
      let energy: EnergyLevel = (currentEnergy as EnergyLevel) || 'low';

      if (/meet|call|appointment|doctor|dentist|birthday|party/i.test(text)) {
        type = 'event';
      } else if (/idea|think|maybe|note|quote|remember|read/i.test(text)) {
        type = 'note';
      } else if (/project|code|write|draft|email|work/i.test(text)) {
        type = 'task';
        energy = 'medium';
      }

      return {
        type,
        content: it.content,
        energyCost: energy,
        isPriority: it.isPinned,
      };
    });

    setTidyResult({
      summary: t('braindump.tidySummary', 'Organized {count} thoughts into actionable journal items:').replace(
        '{count}',
        localizeDigits(unprocessed.length)
      ),
      items: structuredItems,
    });
  };

  const handleImportTidyItem = (item: any) => {
    soundEngine.playGentleChime();
    onSendToJournal({
      content: item.content,
      type: item.type || 'task',
      status: 'open',
      energyCost: item.energyCost || 'low',
      isPriority: item.isPriority || false
    });
    // remove from Brain Dump
    onUpdateItems(items.filter((i) => i.content !== item.content));
    // remove imported from tidy result view
    setTidyResult((prev) => prev ? {
      ...prev,
      items: prev.items.filter((i) => i.content !== item.content)
    } : null);
  };

  const handleImportAllTidy = () => {
    if (!tidyResult?.items) return;
    soundEngine.playGentleChime();
    const tidyContents = new Set(tidyResult.items.map((i) => i.content));
    tidyResult.items.forEach((item) => {
      onSendToJournal({
        content: item.content,
        type: item.type || 'task',
        status: 'open',
        energyCost: item.energyCost || 'low',
        isPriority: item.isPriority || false
      });
    });
    // Remove imported items from Brain Dump
    onUpdateItems(items.filter((i) => !tidyContents.has(i.content)));
    setTidyResult(null);
    showToast(t('braindump.sentToJournalToast', 'Sent to your journal'));
  };

  // Filter and sort items:
  // 0: active pinned -> 1: active unpinned -> 2: checked pinned -> 3: checked unpinned
  const getBrainDumpSortTier = (item: BrainDumpItem): number => {
    if (!item.isProcessed) {
      return item.isPinned ? 0 : 1;
    }
    return item.isPinned ? 2 : 3;
  };

  const filteredItems = items
    .filter((item) => {
      if (filterMode === 'unprocessed' && item.isProcessed) return false;
      if (filterMode === 'processed' && !item.isProcessed) return false;
      if (filterMode === 'pinned' && !item.isPinned) return false;
      if (searchQuery.trim()) {
        return item.content.toLowerCase().includes(searchQuery.toLowerCase());
      }
      return true;
    })
    .sort((a, b) => {
      const tierDiff = getBrainDumpSortTier(a) - getBrainDumpSortTier(b);
      if (tierDiff !== 0) return tierDiff;
      return b.createdAt - a.createdAt;
    });

  const unprocessedCount = items.filter((i) => !i.isProcessed).length;

  const getFilterModeTitle = () => {
    switch (filterMode) {
      case 'unprocessed':
        return t('braindump.filterUnprocessed');
      case 'pinned':
        return t('braindump.filterPinned');
      case 'processed':
        return t('braindump.filterProcessed');
      case 'all':
      default:
        return t('braindump.filterAll');
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-4 pb-24 space-y-6">
      
      {/* Expandable Brain Dump Filters & Actions Top Panel */}
      <div className="bg-surface dark:bg-surface p-4 sm:p-5 rounded-card border border-line dark:border-line shadow-xs space-y-3">
        {/* Header Bar with Filter Summary & Actions */}
        <div className="flex items-center justify-between gap-3">
          <button
            id="btn-toggle-braindump-filters"
            onClick={() => {
              soundEngine.playPop();
              setIsFilterExpanded((prev) => !prev);
            }}
            className="flex items-center gap-2 group text-start cursor-pointer"
            aria-expanded={isFilterExpanded}
          >
            <div className="w-8 h-8 rounded-xl bg-surface-muted dark:bg-surface-sunk text-accent-text dark:text-accent flex items-center justify-center border border-line dark:border-line transition-colors duration-150 ease-out">
              <Filter className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs sm:text-sm font-bold text-ink dark:text-ink">
                  {getFilterModeTitle()}
                </span>
              </div>
              <p className="text-xs text-ink-muted dark:text-ink-muted">
                {searchQuery 
                  ? `${t('common.searchPrefix', 'Search:')} "${searchQuery}"` 
                  : `${localizeDigits(filteredItems.length)} ${filteredItems.length === 1 ? t('braindump.thoughtUnit') : t('braindump.thoughtsUnit')}`}
              </p>
            </div>
          </button>

          {/* Action Buttons & Expand Toggle */}
          <div className="flex items-center gap-2">
            {unprocessedCount > 0 && (
              <button
                id="btn-tidy-brain-dump"
                type="button"
                onClick={handleAITidyUp}
                className="min-h-11 px-3 sm:px-3.5 py-1.5 rounded-full bg-surface-muted dark:bg-surface-sunk hover:bg-surface-hover text-ink dark:text-ink border border-line dark:border-line font-bold text-xs shadow-xs flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
                title={t('braindump.tidyDump')}
              >
                <Wand2 className="w-3.5 h-3.5 text-accent-text dark:text-accent" />
                <span className="hidden sm:inline">{t('braindump.tidyDump')}</span>
                <span className="sm:hidden">{t('braindump.tidy')}</span>
              </button>
            )}

            <button
              onClick={() => {
                soundEngine.playPop();
                setIsFilterExpanded((prev) => !prev);
              }}
              type="button"
              aria-expanded={isFilterExpanded}
              className="min-w-11 min-h-11 justify-center p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl bg-surface-muted dark:bg-surface-sunk hover:bg-surface-hover dark:hover:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
              title={isFilterExpanded ? t('braindump.hide') : t('braindump.filters')}
              aria-label={isFilterExpanded ? t('braindump.hide') : t('braindump.filters')}
            >
              <span className="hidden sm:inline text-xs font-bold">{isFilterExpanded ? t('braindump.hide') : t('braindump.filters')}</span>
              <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isFilterExpanded ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {/* Expandable Filter Controls */}
        <AnimatePresence>
          {isFilterExpanded && (
            <motion.div
              {...collapseProps()}
              className="overflow-hidden"
            >
              <div className="pt-3 border-t border-line dark:border-line flex flex-wrap items-center justify-between gap-3">
                {/* Filter Pills */}
                <div className="flex items-center gap-1.5 bg-surface-muted dark:bg-surface p-1 rounded-full border border-line dark:border-line overflow-x-auto no-scrollbar max-w-full">
                  {[
                    { id: 'all', label: `${t('braindump.filterAll')} (${localizeDigits(items.length)})` },
                    { id: 'unprocessed', label: `${t('braindump.filterUnprocessed')} (${localizeDigits(unprocessedCount)})` },
                    { id: 'pinned', label: `${t('braindump.filterPinned')} (${localizeDigits(items.filter((i) => i.isPinned).length)})` },
                    { id: 'processed', label: t('braindump.filterProcessed') },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => {
                        setFilterMode(tab.id as any);
                        soundEngine.playPop();
                      }}
                      className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                        filterMode === tab.id
                          ? 'bg-accent text-accent-fg shadow-xs'
                          : 'text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-hover dark:hover:bg-surface-hover'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Search Bar */}
                <div className="flex-1 min-w-[180px] sm:max-w-xs">
                  <FloatingInput
                    type="text"
                    label={t('braindump.searchPlaceholder')}
                    labelBgClassName="bg-surface dark:bg-surface"
                    roundedClassName="rounded-full"
                    startIcon={<Search className="w-4 h-4" />}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    inputClassName="py-2 min-h-[40px] text-xs"
                    endAdornment={
                      searchQuery ? (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          aria-label={t('common.close', 'Clear search')}
                          className="p-1 rounded-full text-ink-soft hover:text-ink dark:hover:text-ink cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      ) : undefined
                    }
                  />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Add Thought Modal Window */}
      <AnimatePresence>
        {isAddModalOpen && (
          <div 
            id="add-thought-modal-overlay"
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setIsAddModalOpen(false);
              }
            }}
          >
            <motion.div aria-hidden="true" {...presetProps('backdrop')} onClick={() => setIsAddModalOpen(false)} className="absolute inset-0 -z-10 bg-black/40 backdrop-blur-xs" />
            <motion.div
              id="add-thought-modal-window"
              {...presetProps('dialog')}
              ref={addDialogRef}
              className="bg-surface-raised dark:bg-surface rounded-card p-5 sm:p-6 border border-line dark:border-line shadow-2xl w-full max-w-xl space-y-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="add-thought-title"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between pb-3 border-b border-line dark:border-line">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent-soft-bright flex items-center justify-center font-bold">
                    <Brain className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 id="add-thought-title" className="font-display text-base font-bold text-ink dark:text-ink">
                      {t('braindump.dropThought')}
                    </h3>
                    {!hideExtraInfo && (
                      <p className="text-xs text-ink-muted dark:text-ink-muted">
                        {t('braindump.freeWorkingMemory')}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  id="btn-close-add-thought-modal"
                  onClick={() => {
                    soundEngine.playPop();
                    setIsAddModalOpen(false);
                  }}
                  type="button"
                  className="min-w-11 min-h-11 inline-flex items-center justify-center p-1.5 rounded-full text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-muted dark:hover:bg-surface-hover transition-colors cursor-pointer"
                  aria-label={t('braindump.closeAddThought', 'Close add thought window')}
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              {/* Text Input Area */}
              <div className="relative pt-1">
                <FloatingTextarea
                  id="input-thought-content"
                  ref={inputRef}
                  autoFocus
                  label={t('braindump.thoughtContent')}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={handleKeyDown}
                  rows={4}
                  placeholder={t('braindump.thoughtInputPlaceholder')}
                  textareaClassName="resize-none"
                />

                {/* Listening indicator & live interim preview */}
                {isListening && (
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-danger-soft text-danger text-xs font-bold w-fit">
                      <Mic className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('braindump.listeningVoice')}</span>
                    </div>
                    {interimTranscript && (
                      <span className="text-xs italic text-ink-muted dark:text-ink-muted truncate max-w-full">
                        {interimTranscript}
                      </span>
                    )}
                  </div>
                )}

                {speechError && (
                  <p className="text-xs text-danger mt-1.5 font-medium" role="alert">
                    {speechError}
                  </p>
                )}
              </div>

              {/* Modal Controls Bar */}
              <div className="flex items-center justify-between pt-1">
                {/* Dictate Voice Button */}
                <button
                  id="btn-thought-dictate"
                  type="button"
                  onClick={toggleListening}
                  aria-pressed={isListening}
                  className={`min-h-11 px-3 py-2 rounded-full transition-colors duration-150 ease-out flex items-center gap-1.5 text-xs font-bold cursor-pointer ${
                    isListening
                      ? 'bg-danger text-danger-soft shadow-md'
                      : 'bg-surface-muted dark:bg-surface-muted text-accent-text-strong dark:text-accent-soft-bright hover:bg-accent-tint-done'
                  }`}
                  title={isListening ? t('braindump.stopDictating', 'Stop Dictating') : t('braindump.voiceDictation')}
                >
                  {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span>{isListening ? t('braindump.listening') : t('braindump.voiceDictation')}</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    id="btn-cancel-add-thought"
                    type="button"
                    onClick={() => setIsAddModalOpen(false)}
                    className="px-4 py-2 rounded-full text-xs font-bold text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-muted transition-colors cursor-pointer"
                  >
                    {t('common.cancel')}
                  </button>

                  <button
                    id="btn-submit-add-thought"
                    type="button"
                    onClick={handleAddThought}
                    disabled={!inputText.trim() && !interimTranscript.trim()}
                    className="px-5 py-2.5 rounded-full press bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg font-bold text-xs sm:text-sm shadow-md flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    <span>{t('braindump.dropThoughtBtn')}</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Missing API Key Banner */}
      <AnimatePresence>
        {missingKeyError && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FAST_FADE}
            className="p-4 rounded-2xl bg-warning-soft border border-warning-border text-xs text-warning flex items-center justify-between gap-3 shadow-xs"
          >
            <div className="flex items-start gap-2.5 flex-1">
              <AlertCircle className="w-4 h-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex-1 leading-relaxed">
                <span className="font-medium">{missingKeyError}</span>
                {onOpenSettings && (
                  <button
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
              onClick={() => setMissingKeyError(null)}
              className="min-w-11 min-h-11 inline-flex items-center justify-center p-1 rounded-full hover:bg-warning-border/50 text-warning transition-colors shrink-0 cursor-pointer"
              aria-label={t('common.close', 'Close')}
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* AI Tidy Results Review Dialog if active */}
      <AnimatePresence>
        {tidyResult && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={FADE_TRANSITION}
            className="bg-surface-raised dark:bg-surface rounded-card p-6 border-2 border-accent shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-accent text-accent-fg flex items-center justify-center font-bold" aria-hidden="true">
                  ✨
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-ink dark:text-ink">
                    {t('braindump.tidySuggestions')}
                  </h3>
                  <p className="text-xs text-ink-muted dark:text-ink-muted">
                    {tidyResult.summary || t('braindump.tidySub')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleImportAllTidy}
                  className="min-h-11 px-3.5 py-1.5 rounded-full press bg-accent hover:bg-accent-hover text-accent-fg font-bold text-xs shadow-xs flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{t('braindump.acceptAllTidy')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTidyResult(null)}
                  aria-label={t('common.close', 'Close')}
                  className="min-w-11 min-h-11 inline-flex items-center justify-center p-1.5 rounded-full text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-muted dark:hover:bg-surface-hover transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-80 overflow-y-auto pe-1">
              {tidyResult.items.map((it, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-2xl bg-surface-muted dark:bg-surface-muted border border-line dark:border-line-strong flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-accent text-accent-fg">
                        {it.type === 'task' ? t('journal.typeTask') : it.type === 'event' ? t('journal.typeEvent') : t('journal.typeNote')}
                      </span>
                      <span className="text-[11px] text-ink-muted dark:text-ink-muted flex items-center gap-1 font-semibold">
                        <span aria-hidden="true">{ENERGY_LEVELS.find((l) => l.id === it.energyCost)?.icon || '🤏'}</span>
                        <span className="capitalize">{getEnergyLabel(it.energyCost, language)}</span>
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-ink dark:text-ink leading-relaxed">
                      {it.content}
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-line/60 dark:border-line-strong">
                    <button
                      type="button"
                      onClick={() => handleImportTidyItem(it)}
                      className="min-h-11 px-3 py-1 rounded-full bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{t('braindump.addToJournal')}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>



      {/* Thoughts List */}
      {filteredItems.length === 0 ? (
        <div id="braindump-empty-state" className="text-center py-12 px-4 rounded-card bg-surface-raised/70 dark:bg-surface/50 border border-dashed border-line dark:border-line space-y-3">
          <LerniMascot pose="zen" size="md" className="mb-2 mx-auto" />
          <h3 className="font-display text-base font-bold text-ink dark:text-ink mb-1">
            {searchQuery ? t('braindump.noMatchingSearch') : t('braindump.mindClearTitle', 'Your mind is clear!')}
          </h3>
          {searchQuery ? (
            <p className="text-xs text-ink-muted dark:text-ink-muted max-w-sm mx-auto">
              {t('braindump.clearSearchFilter')}
            </p>
          ) : (
            !hideExtraInfo && (
              <p className="text-xs text-ink-muted dark:text-ink-muted max-w-sm mx-auto">
                {t('braindump.mindClearSub')}
              </p>
            )
          )}
          {!searchQuery && (
            <button
              id="btn-empty-drop-thought"
              onClick={() => {
                soundEngine.playPop();
                setIsAddModalOpen(true);
              }}
              className="px-5 py-2.5 rounded-full press bg-accent hover:bg-accent-hover text-accent-fg font-bold text-xs sm:text-sm shadow-sm inline-flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>{t('braindump.dropFirstThought')}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="relative space-y-3">
          <AnimatePresence mode="popLayout" initial={false}>
            {filteredItems.map((item, index) => {
              const isPinned = item.isPinned;
              const isProcessed = item.isProcessed;

              return (
                <motion.div
                  key={item.id}
                  {...listItemProps(index)}
                  onClick={() => toggleExpandItem(item.id)}
                  className={`p-4 sm:p-5 rounded-sheet transition-colors duration-150 ease-out border cursor-pointer select-none ${
                    isProcessed
                      ? 'bg-accent-card-done dark:bg-accent-card-done border-accent-border-soft dark:border-accent-border-soft shadow-xs'
                      : isPinned
                      ? 'bg-surface-raised dark:bg-surface-sunk border-2 border-accent shadow-xs'
                      : 'bg-surface-raised dark:bg-surface border-line dark:border-line hover:border-accent/60 shadow-2xs'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5 sm:gap-3">
                    
                    {/* Content & Metadata */}
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      
                      {/* Check off / Mark processed */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleProcessed(item.id);
                        }}
                        aria-pressed={isProcessed}
                        aria-label={t('braindump.toggleProcessedLabel', 'Processed: {title}').replace('{title}', item.content)}
                        className={`relative mt-0.5 w-5 h-5 shrink-0 rounded-full flex after:absolute after:-inset-3 after:content-[''] items-center justify-center transition ${
                          isProcessed
                            ? 'bg-accent text-accent-fg shadow-xs'
                            : 'border-2 border-ink-soft hover:border-accent'
                        }`}
                        title={isProcessed ? t('braindump.markAsActive', 'Mark as active thought') : t('braindump.markAsArchived', 'Mark as processed / archived')}
                      >
                        {isProcessed && <Check className="w-3 h-3 stroke-[3]" aria-hidden="true" />}
                      </button>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        {isPinned && (
                          <div>
                            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-warning-soft text-warning">
                              <span aria-hidden="true">📌 </span>{t('braindump.filterPinned')}
                            </span>
                          </div>
                        )}

                        <p className="text-sm font-medium leading-relaxed break-words text-ink dark:text-ink transition">
                          {item.content}
                        </p>
                      </div>

                    </div>

                    {/* Right: Expand / Collapse Down Arrow Button */}
                    <div className="shrink-0 self-start sm:self-center mt-0.5 sm:mt-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleExpandItem(item.id);
                        }}
                        type="button"
                        aria-expanded={expandedItemIds.has(item.id)}
                        className={`min-w-11 min-h-11 inline-flex items-center justify-center p-1.5 rounded-full transition ${
                          expandedItemIds.has(item.id)
                            ? 'bg-surface-muted dark:bg-surface-muted text-ink dark:text-ink'
                            : 'text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-muted hover:text-ink dark:hover:text-ink'
                        }`}
                        title={expandedItemIds.has(item.id) ? t('common.hideButtons', 'Hide buttons') : t('common.showButtons', 'Show buttons')}
                        aria-label={expandedItemIds.has(item.id) ? t('common.hideButtons', 'Hide buttons') : t('common.showButtons', 'Show buttons')}
                      >
                        <ChevronDown
                          className={`w-4 h-4 transition-transform duration-200 ${
                            expandedItemIds.has(item.id) ? 'rotate-180 text-accent-text dark:text-accent-soft-bright' : ''
                          }`}
                        />
                      </button>
                    </div>

                  </div>

                  {/* Downward Expandable Actions Area */}
                  <AnimatePresence>
                    {expandedItemIds.has(item.id) && (
                      <motion.div
                        {...collapseProps()}
                        onClick={(e) => e.stopPropagation()}
                        className="overflow-hidden cursor-default"
                      >
                        <div className="mt-3 pt-3 border-t border-line dark:border-line space-y-2.5">
                          {/* Time / Creation Indicator */}
                          <div className="flex items-center gap-1.5 text-xs text-ink-muted dark:text-ink-muted">
                            <Clock className="w-3.5 h-3.5 text-accent-text dark:text-accent" />
                            <span>
                              {t('braindump.recordedAt')} {localizeDigits(new Date(item.createdAt).toLocaleTimeString(localeMeta.bcp47, { hour: '2-digit', minute: '2-digit' }))}
                            </span>
                          </div>

                          {/* Actions Row */}
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            {/* Left: Quick Actions */}
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {/* Send to Bullet Journal */}
                              <button
                                onClick={() => {
                                  soundEngine.playPop();
                                  setJournalTransferItem(item);
                                }}
                                type="button"
                                className="min-h-11 px-3 py-1.5 rounded-full bg-surface-muted dark:bg-surface-muted hover:bg-accent-tint-hover text-accent-text-strong dark:text-accent-soft-bright text-xs font-bold flex items-center gap-1.5 transition shadow-2xs"
                                title={t('braindump.addToJournal')}
                              >
                                <BookOpen className="w-3.5 h-3.5" />
                                <span>{t('braindump.addToJournal')}</span>
                              </button>
                            </div>

                            {/* Right: Item Management Actions */}
                            <div className="flex items-center gap-1 ms-auto">
                              {/* Pin */}
                              <button
                                type="button"
                                onClick={() => handleTogglePin(item.id)}
                                aria-pressed={isPinned}
                                aria-label={isPinned ? t('braindump.unpin') : t('braindump.pin')}
                                className={`min-w-11 min-h-11 inline-flex items-center justify-center p-1.5 rounded-full transition ${
                                  isPinned ? 'text-accent bg-accent-tint dark:bg-accent-tint' : 'text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-muted'
                                }`}
                                title={isPinned ? t('braindump.unpin') : t('braindump.pin')}
                              >
                                <Pin className="w-4 h-4" aria-hidden="true" />
                              </button>

                              {/* Edit */}
                              <button
                                onClick={() => {
                                  soundEngine.playPop();
                                  setEditingItem(item);
                                }}
                                type="button"
                                aria-label={t('braindump.editThought', 'Edit thought')}
                                className="min-w-11 min-h-11 inline-flex items-center justify-center p-1.5 rounded-full text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-muted dark:hover:bg-surface-muted transition-colors"
                                title={t('braindump.editThought', 'Edit thought')}
                              >
                                <Pencil className="w-4 h-4" aria-hidden="true" />
                              </button>

                              {/* Delete */}
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(item.id)}
                                aria-label={t('braindump.deleteThought', 'Delete thought')}
                                className="min-w-11 min-h-11 inline-flex items-center justify-center p-1.5 rounded-full text-danger hover:bg-danger-soft transition-colors"
                                title={t('braindump.deleteThought', 'Delete thought')}
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      {/* Edit Brain Dump Item Modal */}
      <EditBrainDumpModal
        item={editingItem}
        isOpen={Boolean(editingItem)}
        onClose={() => setEditingItem(null)}
        onSave={(updatedItem) => {
          onUpdateItems(items.map((i) => (i.id === updatedItem.id ? updatedItem : i)));
        }}
      />

      {/* Send to Journal via Unified Manual Entry Modal */}
      <AddBujoModal
        isOpen={Boolean(journalTransferItem)}
        onClose={() => setJournalTransferItem(null)}
        onAddEntry={(newEntry) => handleConfirmSendToJournal(newEntry)}
        defaultDate={getTodayKey()}
        currentEnergy={currentEnergy}
        spaceItems={spaceItems}
        initialDraft={
          journalTransferItem
            ? {
                content: journalTransferItem.content,
                isPriority: Boolean(journalTransferItem.isPinned),
              }
            : null
        }
      />

    </div>
  );
};
