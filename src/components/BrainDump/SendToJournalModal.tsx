import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { 
  X, 
  Zap, 
  Star, 
  Plus,
  Clock
} from 'lucide-react';
import { BrainDumpItem, BujoEntry, BujoType, EnergyLevel, ENERGY_LEVELS, SpaceItem } from '../../types';
import { soundEngine } from '../../utils/audioSynth';
import { getTodayKey } from '../../utils/dateUtils';
import { useI18n, getEnergyLabel } from '../../utils/i18n';
import { FADE_TRANSITION } from '../../utils/motion';
import { MaterialExpressiveDatePicker } from '../common/MaterialExpressiveDatePicker';
import { MaterialExpressiveTimePicker } from '../common/MaterialExpressiveTimePicker';
import { SpaceItemPicker } from '../common/SpaceItemPicker';

interface SendToJournalModalProps {
  item: BrainDumpItem | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (entryData: Partial<BujoEntry>) => void;
  currentEnergy?: EnergyLevel;
  spaceItems?: SpaceItem[];
}

export const SendToJournalModal: React.FC<SendToJournalModalProps> = ({
  item,
  isOpen,
  onClose,
  onConfirm,
  currentEnergy = 'low',
  spaceItems = [],
}) => {
  const { t, language, localizeDigits } = useI18n();
  const todayStr = getTodayKey();

  const TYPE_CONFIG: Record<BujoType, { symbol: string; label: string; desc: string }> = {
    task: { symbol: '⬜', label: t('journal.typeTask'), desc: t('journal.typeTaskDesc') },
    event: { symbol: '⏳', label: t('journal.typeEvent'), desc: t('journal.typeEventDesc') },
    note: { symbol: '✒️', label: t('journal.typeNote'), desc: t('journal.typeNoteDesc') },
  };

  const [content, setContent] = useState('');
  const [type, setType] = useState<BujoType>('task');
  const [targetDate, setTargetDate] = useState<string>(todayStr);
  const [targetTime, setTargetTime] = useState<string>('');
  const [durationMinutes, setDurationMinutes] = useState<string>('');
  const [energyCost, setEnergyCost] = useState<EnergyLevel>(currentEnergy);
  const [isPriority, setIsPriority] = useState(false);
  const [linkedItemId, setLinkedItemId] = useState<string | undefined>(undefined);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && item) {
      setContent(item.content);
      setIsPriority(Boolean(item.isPinned));
      setTargetDate(todayStr);
      setTargetTime('');
      setDurationMinutes('');
      setEnergyCost(currentEnergy);
      setLinkedItemId(undefined);

      // Guess a sensible initial type from keywords
      const text = item.content.toLowerCase();
      if (/meet|call|appointment|doctor|dentist|birthday|party/i.test(text)) {
        setType('event');
      } else if (/idea|think|maybe|note|quote|remember|read/i.test(text)) {
        setType('note');
      } else {
        setType('task');
      }

      setTimeout(() => {
        inputRef.current?.focus();
      }, 100);
    }
  }, [isOpen, item, todayStr, currentEnergy]);

  if (!isOpen || !item) return null;

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!content.trim()) return;

    const parsedDuration = durationMinutes ? parseInt(durationMinutes, 10) : undefined;

    soundEngine.playGentleChime();
    onConfirm({
      content: content.trim(),
      type: type,
      date: targetDate || todayStr,
      time: targetTime.trim() ? targetTime.trim() : undefined,
      durationMinutes: parsedDuration && !isNaN(parsedDuration) && parsedDuration > 0 ? parsedDuration : undefined,
      energyCost: energyCost,
      isPriority: isPriority,
      linkedItemId: linkedItemId || undefined,
    });

    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleAdjustDuration = (delta: number) => {
    soundEngine.playPop();
    const cur = parseInt(durationMinutes || '0', 10);
    const next = cur + delta;
    if (next <= 0) {
      setDurationMinutes('');
    } else {
      setDurationMinutes(String(next));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={FADE_TRANSITION}
        className="w-full max-w-lg p-5 sm:p-6 rounded-[28px] bg-white dark:bg-surface border border-line dark:border-line shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3 border-b border-line dark:border-line">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent flex items-center justify-center font-bold text-lg">
              <Plus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base sm:text-lg font-bold text-ink dark:text-ink">
                {t('journal.sendToJournalTitle', 'Send to Bullet Journal')}
              </h3>
              <p className="text-xs text-ink-muted dark:text-ink-muted font-medium">
                {t('journal.sendToJournalSub', 'Turn your thought into a structured journal entry')}
              </p>
            </div>
          </div>

          <button
            onClick={() => {
              soundEngine.playPop();
              onClose();
            }}
            className="p-2 rounded-full hover:bg-surface-muted dark:hover:bg-surface-muted text-ink-muted dark:text-ink-muted transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Entry Type Selector */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-ink dark:text-ink">
            {t('journal.entryType')}
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(TYPE_CONFIG) as BujoType[]).map((tKey) => {
              const itemType = TYPE_CONFIG[tKey];
              const isSelected = type === tKey;
              return (
                <button
                  key={tKey}
                  type="button"
                  onClick={() => {
                    setType(tKey);
                    soundEngine.playPop();
                  }}
                  className={`p-2.5 rounded-2xl border text-center transition-all flex flex-col items-center gap-1 ${
                    isSelected
                      ? 'bg-accent text-accent-fg border-accent shadow-xs font-bold'
                      : 'bg-white dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted'
                  }`}
                >
                  <span className="text-base">{itemType.symbol}</span>
                  <span className="text-xs font-bold leading-none">{itemType.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Content Input with Priority Star */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-ink dark:text-ink">
              {t('journal.entryContent')}
            </label>
            <button
              type="button"
              onClick={() => {
                setIsPriority(!isPriority);
                soundEngine.playPop();
              }}
              className={`px-2.5 py-0.5 rounded-full text-xs font-bold flex items-center gap-1 transition-colors ${
                isPriority
                  ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800'
                  : 'bg-surface-muted dark:bg-surface-muted text-ink-muted dark:text-ink-muted'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isPriority ? 'fill-amber-400 text-amber-500' : ''}`} />
              <span>{t('journal.priorityStar')}</span>
            </button>
          </div>

          <input
            ref={inputRef}
            type="text"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t('journal.editBeforeSendPlaceholder', 'Edit text before sending to journal...')}
            className="w-full px-4 py-3 rounded-2xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line text-sm text-ink dark:text-ink focus:outline-none focus:ring-2 focus:ring-accent"
          />
        </div>

        {/* Date Selection Strip with Material Expressive Picker */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-ink dark:text-ink block">
            {t('journal.targetDate')}
          </label>
          <MaterialExpressiveDatePicker
            value={targetDate}
            onChange={(newDate) => setTargetDate(newDate)}
            label={t('journal.targetDate')}
            buttonClassName="w-full justify-between"
          />
        </div>

        {/* Optional Time & Duration Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {/* Optional Time with Material Expressive Picker */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-accent-text dark:text-accent" />
              <span>{t('journal.timeOptional')}</span>
            </label>
            <MaterialExpressiveTimePicker
              value={targetTime}
              onChange={(newTime) => setTargetTime(newTime)}
              label={t('journal.timeOptional')}
              placeholder={t('journal.noTimeSet')}
              buttonClassName="w-full justify-between"
            />
          </div>

          {/* Optional Duration with -5 / +5 and presets */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1">
                <Zap className="w-3.5 h-3.5 text-accent-text dark:text-accent" />
                <span>{t('journal.durationOptional')}</span>
              </label>
              {durationMinutes && (
                <button
                  type="button"
                  onClick={() => {
                    setDurationMinutes('');
                    soundEngine.playPop();
                  }}
                  className="text-[10px] text-ink-muted dark:text-ink-muted hover:text-[#B3261E] font-medium"
                >
                  {t('journal.clear')}
                </button>
              )}
            </div>
            
            <div className="flex items-center gap-1 flex-wrap">
              {/* -5 and +5 Steppers */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleAdjustDuration(-5)}
                  className="px-2 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-surface-muted text-ink-muted dark:text-ink-muted border border-line dark:border-line hover:bg-surface-muted transition-colors duration-150 ease-out"
                  title={t('common.decreaseBy5Mins', 'Decrease by 5 mins')}
                >
                  {t('common.minus5', '-5')}
                </button>
                <button
                  type="button"
                  onClick={() => handleAdjustDuration(5)}
                  className="px-2 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-surface-muted text-ink-muted dark:text-ink-muted border border-line dark:border-line hover:bg-surface-muted transition-colors duration-150 ease-out"
                  title={t('common.increaseBy5Mins', 'Increase by 5 mins')}
                >
                  {t('common.plus5', '+5')}
                </button>
              </div>

              {/* Number Input */}
              <div className="w-16 min-w-[55px]">
                <input
                  type="number"
                  min="1"
                  max="720"
                  step="5"
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  placeholder={t('journal.mins')}
                  className="w-full px-2 py-1.5 rounded-xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line text-xs font-bold text-ink dark:text-ink text-center focus:outline-none focus:ring-2 focus:ring-accent"
                />
              </div>

              {/* Presets */}
              <div className="flex items-center gap-1">
                {[15, 25, 45, 60].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => {
                      setDurationMinutes(String(mins));
                      soundEngine.playPop();
                    }}
                    className={`px-1.5 py-1.5 rounded-xl text-[10px] font-bold border transition-colors duration-150 ease-out ${
                      durationMinutes === String(mins)
                        ? 'bg-accent text-accent-fg border-accent'
                        : 'bg-white dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted'
                    }`}
                  >
                    {`${localizeDigits(mins)}${t('habits.minsShortSuffix', 'm')}`}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Energy Cost Row */}
        <div className="space-y-1.5 pt-1">
          <label className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1">
            <Zap className="w-3.5 h-3.5 text-accent" />
            <span>{t('journal.energyNeeded')}</span>
          </label>
          <div className="flex rounded-2xl bg-surface-muted dark:bg-surface-sunk p-1 gap-1 border border-line dark:border-line">
            {ENERGY_LEVELS.map((lvl) => (
              <button
                key={lvl.id}
                type="button"
                onClick={() => {
                  setEnergyCost(lvl.id);
                  soundEngine.playPop();
                }}
                className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 ${
                  energyCost === lvl.id
                    ? 'bg-accent text-accent-fg shadow-xs'
                    : 'text-ink-muted dark:text-ink-muted'
                }`}
                title={`${getEnergyLabel(lvl.id, language)}`}
              >
                <span>{lvl.icon}</span>
                <span className="capitalize">
                  {getEnergyLabel(lvl.id, language)}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Work / Study Item Assignment */}
        <SpaceItemPicker
          spaceItems={spaceItems}
          selectedItemId={linkedItemId}
          onChange={setLinkedItemId}
        />

        {/* Modal Actions */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-line dark:border-line">
          <button
            type="button"
            onClick={() => {
              soundEngine.playPop();
              onClose();
            }}
            className="px-4 py-2.5 rounded-full text-xs font-bold text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-muted transition-colors"
          >
            {t('common.cancel')}
          </button>

          <button
            type="button"
            onClick={() => handleSubmit()}
            disabled={!content.trim()}
            className="px-6 py-2.5 rounded-full bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg font-bold text-xs sm:text-sm shadow-md flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>{t('braindump.addToJournal')}</span>
          </button>
        </div>

      </motion.div>
    </div>
  );
};
