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
import { FADE_TRANSITION, FAST_FADE, COLLAPSE_TRANSITION, triggerCelebration } from '../../utils/motion';
import { useUiPrefs } from '../../utils/uiPrefs';

interface BrainDumpProps {
  items: BrainDumpItem[];
  onUpdateItems: (items: BrainDumpItem[]) => void;
  onSendToJournal: (entry: Partial<BujoEntry>) => void;
  currentEnergy?: EnergyLevel;
  onOpenSettings?: () => void;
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
    soundEngine.playPop();
    onUpdateItems(items.filter((it) => it.id !== id));
  };

  const handleConfirmSendToJournal = (entryData: Partial<BujoEntry>) => {
    if (!journalTransferItem) return;
    onSendToJournal(entryData);
    // Remove the item from Brain Dump completely
    onUpdateItems(items.filter((it) => it.id !== journalTransferItem.id));
    setJournalTransferItem(null);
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
      alert(t('braindump.noUnprocessed'));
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
      <div className="bg-surface dark:bg-surface p-4 sm:p-5 rounded-[28px] border border-line dark:border-line shadow-xs space-y-3">
        {/* Header Bar with Filter Summary & Actions */}
        <div className="flex items-center justify-between gap-3">
          <button
            id="btn-toggle-braindump-filters"
            onClick={() => {
              soundEngine.playPop();
              setIsFilterExpanded((prev) => !prev);
            }}
            className="flex items-center gap-2 group text-left cursor-pointer"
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
              <p className="text-[11px] text-ink-muted dark:text-ink-muted">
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
                onClick={handleAITidyUp}
                className="px-3 sm:px-3.5 py-1.5 rounded-full bg-surface-muted dark:bg-surface-sunk hover:bg-surface-hover text-ink dark:text-ink border border-line dark:border-line font-bold text-xs shadow-xs flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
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
              className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl bg-surface-muted dark:bg-surface-sunk hover:bg-surface-hover dark:hover:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
              title={isFilterExpanded ? t('braindump.hide') : t('braindump.filters')}
              aria-label={isFilterExpanded ? t('braindump.hide') : t('braindump.filters')}
            >
              <span className="hidden sm:inline text-[11px] font-bold">{isFilterExpanded ? t('braindump.hide') : t('braindump.filters')}</span>
              <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isFilterExpanded ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {/* Expandable Filter Controls */}
        <AnimatePresence>
          {isFilterExpanded && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={COLLAPSE_TRANSITION}
              className="overflow-hidden"
            >
              <div className="pt-3 border-t border-line dark:border-line flex flex-wrap items-center justify-between gap-3">
                {/* Filter Pills */}
                <div className="flex items-center gap-1.5 bg-surface-muted dark:bg-surface p-1 rounded-full border border-line dark:border-line overflow-x-auto max-w-full">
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
                      className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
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
                <div className="relative flex-1 min-w-[180px] sm:max-w-xs">
                  <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-soft" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('braindump.searchPlaceholder')}
                    className="w-full pl-9 pr-7 py-1.5 rounded-full bg-white dark:bg-canvas border border-line dark:border-line text-xs text-ink dark:text-ink focus:outline-none focus:border-accent"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label={t('common.close', 'Clear search')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-soft hover:text-ink dark:hover:text-ink cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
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
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setIsAddModalOpen(false);
              }
            }}
          >
            <motion.div
              id="add-thought-modal-window"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FADE_TRANSITION}
              className="bg-white dark:bg-surface rounded-[28px] p-5 sm:p-6 border border-line dark:border-line shadow-2xl w-full max-w-xl space-y-4"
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
                  className="p-1.5 rounded-full text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-muted dark:hover:bg-surface-hover transition-colors cursor-pointer"
                  aria-label="Close add thought window"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Text Input Area */}
              <div className="relative">
                <textarea
                  id="input-thought-content"
                  ref={inputRef}
                  autoFocus
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={handleKeyDown}
                  rows={4}
                  placeholder={t('braindump.thoughtInputPlaceholder')}
                  className="w-full p-3.5 rounded-2xl bg-surface-muted dark:bg-surface-sunk text-ink dark:text-ink placeholder-ink-soft dark:placeholder-ink-soft text-sm resize-none focus:outline-none focus:ring-2 focus:ring-accent leading-relaxed font-medium"
                />

                {/* Listening indicator & live interim preview */}
                {isListening && (
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#FEE1DC] dark:bg-[#3E1C18] text-[#B3261E] dark:text-[#F2B8B5] text-xs font-bold w-fit">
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
                  <p className="text-xs text-[#B3261E] dark:text-[#F2B8B5] mt-1.5 font-medium">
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
                  className={`px-3 py-2 rounded-full transition-colors duration-150 ease-out flex items-center gap-1.5 text-xs font-bold cursor-pointer ${
                    isListening
                      ? 'bg-[#B3261E] text-white shadow-md'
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
                    className="px-5 py-2.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg font-bold text-xs sm:text-sm shadow-md flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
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
            className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3 shadow-xs"
          >
            <div className="flex items-start gap-2.5 flex-1">
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">
                <span className="font-medium">{missingKeyError}</span>
                {onOpenSettings && (
                  <button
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
              onClick={() => setMissingKeyError(null)}
              className="p-1 rounded-full hover:bg-amber-200/50 dark:hover:bg-amber-900/50 text-amber-700 dark:text-amber-300 transition-colors shrink-0 cursor-pointer"
              aria-label={t('common.close', 'Close')}
            >
              <X className="w-4 h-4" />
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
            className="bg-white dark:bg-surface rounded-[28px] p-6 border-2 border-accent shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-accent text-accent-fg flex items-center justify-center font-bold">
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
                  onClick={handleImportAllTidy}
                  className="px-3.5 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-accent-fg font-bold text-xs shadow-xs flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{t('braindump.acceptAllTidy')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTidyResult(null)}
                  aria-label={t('common.close', 'Close')}
                  className="p-1.5 rounded-full text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-muted dark:hover:bg-surface-hover transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-1">
              {tidyResult.items.map((it, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-2xl bg-surface-muted dark:bg-surface-muted border border-line dark:border-line-strong flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-accent text-accent-fg">
                        {it.type === 'task' ? t('journal.typeTask') : it.type === 'event' ? t('journal.typeEvent') : t('journal.typeNote')}
                      </span>
                      <span className="text-[10px] text-ink-muted dark:text-ink-muted flex items-center gap-1 font-semibold">
                        <span>{ENERGY_LEVELS.find((l) => l.id === it.energyCost)?.icon || '🤏'}</span>
                        <span className="capitalize">{getEnergyLabel(it.energyCost, language)}</span>
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-ink dark:text-ink leading-relaxed">
                      {it.content}
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-line/60 dark:border-line-strong">
                    <button
                      onClick={() => handleImportTidyItem(it)}
                      className="px-2.5 py-1 rounded-full bg-accent text-accent-fg text-[11px] font-bold hover:bg-accent-hover flex items-center gap-1"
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
        <div id="braindump-empty-state" className="text-center py-12 px-4 rounded-[28px] bg-white/70 dark:bg-surface/50 border border-dashed border-line dark:border-line space-y-3">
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
              className="px-5 py-2.5 rounded-full bg-accent hover:bg-accent-hover text-accent-fg font-bold text-xs sm:text-sm shadow-sm inline-flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>{t('braindump.dropFirstThought')}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <AnimatePresence>
            {filteredItems.map((item) => {
              const isPinned = item.isPinned;
              const isProcessed = item.isProcessed;

              return (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={FAST_FADE}
                  onClick={() => toggleExpandItem(item.id)}
                  className={`p-4 sm:p-5 rounded-[24px] transition-colors duration-150 ease-out border cursor-pointer select-none ${
                    isProcessed
                      ? 'bg-accent-card-done dark:bg-accent-card-done border-accent-border-soft dark:border-accent-border-soft shadow-xs'
                      : isPinned
                      ? 'bg-white dark:bg-surface-sunk border-2 border-accent shadow-xs'
                      : 'bg-white dark:bg-surface border-line dark:border-line hover:border-accent/60 shadow-2xs'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5 sm:gap-3">
                    
                    {/* Content & Metadata */}
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      
                      {/* Check off / Mark processed */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleProcessed(item.id);
                        }}
                        className={`mt-0.5 w-5 h-5 shrink-0 rounded-full flex items-center justify-center transition-all ${
                          isProcessed
                            ? 'bg-accent text-accent-fg shadow-xs'
                            : 'border-2 border-ink-soft hover:border-accent'
                        }`}
                        title={isProcessed ? t('braindump.markAsActive', 'Mark as active thought') : t('braindump.markAsArchived', 'Mark as processed / archived')}
                      >
                        {isProcessed && <Check className="w-3 h-3 stroke-[3]" />}
                      </button>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        {isPinned && (
                          <div>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF8E1] text-[#B45309]">
                              📌 {t('braindump.filterPinned')}
                            </span>
                          </div>
                        )}

                        <p className="text-sm font-medium leading-relaxed break-words text-ink dark:text-ink transition-all">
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
                        className={`p-1.5 rounded-full transition-all ${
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
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={COLLAPSE_TRANSITION}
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
                                className="px-3 py-1.5 rounded-full bg-surface-muted dark:bg-surface-muted hover:bg-accent-tint-hover text-accent-text-strong dark:text-accent-soft-bright text-xs font-bold flex items-center gap-1.5 transition-all shadow-2xs"
                                title={t('braindump.addToJournal')}
                              >
                                <BookOpen className="w-3.5 h-3.5" />
                                <span>{t('braindump.addToJournal')}</span>
                              </button>
                            </div>

                            {/* Right: Item Management Actions */}
                            <div className="flex items-center gap-1 ml-auto">
                              {/* Pin */}
                              <button
                                onClick={() => handleTogglePin(item.id)}
                                className={`p-1.5 rounded-full transition-all ${
                                  isPinned ? 'text-accent bg-accent-tint dark:bg-accent-tint' : 'text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-muted'
                                }`}
                                title={isPinned ? t('braindump.unpin') : t('braindump.pin')}
                              >
                                <Pin className="w-4 h-4" />
                              </button>

                              {/* Edit */}
                              <button
                                onClick={() => {
                                  soundEngine.playPop();
                                  setEditingItem(item);
                                }}
                                className="p-1.5 rounded-full text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink hover:bg-surface-muted dark:hover:bg-surface-muted transition-colors"
                                title={t('braindump.editThought', 'Edit thought')}
                              >
                                <Pencil className="w-4 h-4" />
                              </button>

                              {/* Delete */}
                              <button
                                onClick={() => handleDeleteItem(item.id)}
                                className="p-1.5 rounded-full text-[#B3261E] hover:bg-[#FEE1DC] dark:hover:bg-[#3E1C18] transition-colors"
                                title={t('braindump.deleteThought', 'Delete thought')}
                              >
                                <Trash2 className="w-4 h-4" />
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
