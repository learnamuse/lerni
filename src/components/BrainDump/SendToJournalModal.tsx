import React, { useState, useEffect, useRef, useMemo, useId } from 'react';
import { motion, AnimatePresence, useIsPresent } from 'motion/react';
import {
  X,
  Zap,
  Star,
  Plus,
  Clock,
  Calendar as CalendarIcon,
  CheckSquare,
  CalendarClock,
  FileText,
  Check,
  ArrowLeft,
  ArrowRight,
  Minus,
  Circle,
} from 'lucide-react';
import { BrainDumpItem, BujoEntry, BujoType, EnergyLevel, ENERGY_LEVELS, SpaceItem } from '../../types';
import { soundEngine } from '../../utils/audioSynth';
import { getTodayKey, shiftDate } from '../../utils/dateUtils';
import { useI18n, getEnergyLabel } from '../../utils/i18n';
import { FADE_TRANSITION, FAST_FADE, useMotionPresets, presence } from '../../utils/motion';
import { MaterialExpressiveDatePicker } from '../common/MaterialExpressiveDatePicker';
import { MaterialExpressiveTimePicker } from '../common/MaterialExpressiveTimePicker';
import { SpaceItemPicker } from '../common/SpaceItemPicker';
import { FloatingInput } from '../common/FloatingField';
import { useDialog } from '../common/useDialog';

interface SendToJournalModalProps {
  item: BrainDumpItem | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (entryData: Partial<BujoEntry>) => void;
  currentEnergy?: EnergyLevel;
  spaceItems?: SpaceItem[];
}

type BujoStepId =
  | 'type'
  | 'content'
  | 'priority'
  | 'date'
  | 'time'
  | 'duration'
  | 'energy'
  | 'space';

const TYPE_META: Record<
  BujoType,
  { icon: React.ComponentType<{ className?: string }>; typeKey: string }
> = {
  task: { icon: CheckSquare, typeKey: 'journal.typeTask' },
  event: { icon: CalendarClock, typeKey: 'journal.typeEvent' },
  note: { icon: FileText, typeKey: 'journal.typeNote' },
};

const SendToJournalModalInner: React.FC<SendToJournalModalProps> = ({
  item,
  isOpen,
  onClose,
  onConfirm,
  currentEnergy = 'low',
  spaceItems = [],
}) => {
  const { t, language, isRtl, localizeDigits } = useI18n();
  const todayStr = getTodayKey();
  const tomorrowStr = shiftDate(todayStr, 1);
  const nextWeekStr = shiftDate(todayStr, 7);

  const [step, setStep] = useState(0);
  const [content, setContent] = useState('');
  const [type, setType] = useState<BujoType>('task');
  const [targetDate, setTargetDate] = useState<string>(todayStr);
  const [targetTime, setTargetTime] = useState<string>('');
  const [durationMinutes, setDurationMinutes] = useState<string>('');
  const [energyCost, setEnergyCost] = useState<EnergyLevel>(currentEnergy);
  const [isPriority, setIsPriority] = useState(false);
  const [linkedItemId, setLinkedItemId] = useState<string | undefined>(undefined);
  const titleId = useId();
  const isPresent = useIsPresent();
  const m = useMotionPresets();
  const dialogRef = useDialog(isOpen && !!item && isPresent, onClose);

  const inputRef = useRef<HTMLInputElement>(null);

  const stepIds = useMemo<BujoStepId[]>(() => {
    const ids: BujoStepId[] = [
      'type',
      'content',
      'priority',
      'date',
      'time',
      'duration',
      'energy',
    ];
    if (spaceItems.length > 0) ids.push('space');
    return ids;
  }, [spaceItems.length]);

  const currentStepId = stepIds[Math.min(step, stepIds.length - 1)];

  useEffect(() => {
    if (isOpen && item) {
      setStep(0);
      setContent(item.content);
      setIsPriority(Boolean(item.isPinned));
      setTargetDate(todayStr);
      setTargetTime('');
      setDurationMinutes('');
      setEnergyCost(currentEnergy);
      setLinkedItemId(undefined);

      const text = item.content.toLowerCase();
      if (/meet|call|appointment|doctor|dentist|birthday|party/i.test(text)) {
        setType('event');
      } else if (/idea|think|maybe|note|quote|remember|read/i.test(text)) {
        setType('note');
      } else {
        setType('task');
      }
    }
  }, [isOpen, item, todayStr, currentEnergy]);

  useEffect(() => {
    if (isOpen && currentStepId === 'content') {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 80);
      return () => clearTimeout(timer);
    }
  }, [isOpen, currentStepId]);

  if (!isOpen || !item) return null;

  const isLastStep = step >= stepIds.length - 1;
  const canAdvanceCurrentStep = currentStepId !== 'content' || Boolean(content.trim());

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!content.trim()) return;

    const parsedDuration = durationMinutes ? parseInt(durationMinutes, 10) : undefined;

    soundEngine.playGentleChime();
    onConfirm({
      content: content.trim(),
      type,
      date: targetDate || todayStr,
      time: targetTime.trim() ? targetTime.trim() : undefined,
      durationMinutes:
        parsedDuration && !isNaN(parsedDuration) && parsedDuration > 0 ? parsedDuration : undefined,
      energyCost,
      isPriority,
      linkedItemId: linkedItemId || undefined,
    });

    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if ((e.metaKey || e.ctrlKey) && content.trim()) {
        handleSubmit();
      } else if (!isLastStep && content.trim()) {
        soundEngine.playPop();
        setStep((s) => s + 1);
      } else if (isLastStep && content.trim()) {
        handleSubmit();
      }
    }
  };

  const handleAdjustDuration = (delta: number) => {
    soundEngine.playPop();
    const cur = parseInt(durationMinutes || '0', 10);
    const next = cur + delta;
    if (next <= 0) {
      setDurationMinutes('');
    } else {
      setDurationMinutes(String(Math.min(720, next)));
    }
  };

  const dateShortcuts = [
    { label: t('date.today', 'Today'), value: todayStr },
    { label: t('date.tomorrow', 'Tomorrow'), value: tomorrowStr },
    { label: t('date.inOneWeek', '+1 Week'), value: nextWeekStr },
  ];

  return (
    <motion.div
      {...presence(m.backdrop)}
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs text-start"
    >
      <motion.div
        {...presence(m.dialog)}
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md p-5 sm:p-6 rounded-card bg-surface-raised dark:bg-surface border border-line dark:border-line shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-line dark:border-line">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent flex items-center justify-center shrink-0">
              <Plus className="w-5 h-5" />
            </div>
            <h3 id={titleId} className="font-display text-base sm:text-lg font-bold text-ink dark:text-ink truncate">
              {t('journal.sendToJournalTitle', 'Send to Bullet Journal')}
            </h3>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isLastStep && content.trim() && (
              <button
                type="button"
                onClick={() => handleSubmit()}
                className="min-h-11 px-3 py-1.5 rounded-xl bg-accent-tint dark:bg-accent-tint hover:bg-accent hover:text-accent-fg text-accent-text-strong dark:text-accent text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>{t('common.saveNow', 'Save now')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                soundEngine.playPop();
                onClose();
              }}
              aria-label={t('common.close', 'Close')}
              className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center rounded-full hover:bg-surface-muted dark:hover:bg-surface-muted text-ink-muted dark:text-ink-muted transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <AnimatePresence mode="wait">
          {currentStepId === 'type' && (
            <motion.div
              key="send-bujo-type"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FAST_FADE}
              className="space-y-3"
            >
              <label className="text-sm font-bold text-ink dark:text-ink block">
                {t('journal.entryType')}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(TYPE_META) as BujoType[]).map((tKey) => {
                  const itemType = TYPE_META[tKey];
                  const TypeIcon = itemType.icon;
                  const isSelected = type === tKey;
                  return (
                    <button
                      key={tKey}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        setType(tKey);
                        soundEngine.playPop();
                      }}
                      className={`min-h-[68px] p-2.5 rounded-2xl border text-center transition-colors flex flex-col items-center justify-center gap-1.5 cursor-pointer ${
                        isSelected
                          ? 'bg-accent text-accent-fg border-accent shadow-xs font-bold'
                          : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted'
                      }`}
                    >
                      <TypeIcon className="w-4 h-4 shrink-0" />
                      <span className="text-xs font-bold leading-none">{t(itemType.typeKey)}</span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}

          {currentStepId === 'content' && (
            <motion.div
              key="send-bujo-content"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FAST_FADE}
              className="pt-1"
            >
              <FloatingInput
                ref={inputRef}
                type="text"
                label={t('journal.entryContent')}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={t('journal.editBeforeSendPlaceholder', 'Edit text before sending to journal...')}
              />
            </motion.div>
          )}

          {currentStepId === 'priority' && (
            <motion.div
              key="send-bujo-priority"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FAST_FADE}
              className="space-y-3"
            >
              <label className="text-sm font-bold text-ink dark:text-ink block">
                {t('journal.priority')}
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  aria-pressed={!isPriority}
                  onClick={() => {
                    soundEngine.playPop();
                    setIsPriority(false);
                  }}
                  className={`min-h-[56px] px-3 py-2.5 rounded-2xl border flex items-center justify-center gap-2 text-xs font-bold transition-colors cursor-pointer ${
                    !isPriority
                      ? 'bg-accent text-accent-fg border-accent shadow-2xs'
                      : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted'
                  }`}
                >
                  <Circle className="w-4 h-4 shrink-0" />
                  <span>{t('voiceAdd.noPriority', 'Standard')}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={isPriority}
                  onClick={() => {
                    soundEngine.playPop();
                    setIsPriority(true);
                  }}
                  className={`min-h-[56px] px-3 py-2.5 rounded-2xl border flex items-center justify-center gap-2 text-xs font-bold transition-colors cursor-pointer ${
                    isPriority
                      ? 'bg-warning-soft text-warning border-warning-border shadow-2xs'
                      : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted'
                  }`}
                >
                  <Star className={`w-4 h-4 shrink-0 ${isPriority ? 'fill-warning-border text-warning' : ''}`} />
                  <span>{t('journal.priorityStar')}</span>
                </button>
              </div>
            </motion.div>
          )}

          {currentStepId === 'date' && (
            <motion.div
              key="send-bujo-date"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FAST_FADE}
              className="space-y-3"
            >
              <label className="text-sm font-bold text-ink dark:text-ink flex items-center gap-1.5">
                <CalendarIcon className="w-4 h-4 text-accent-text dark:text-accent" />
                <span>{t('journal.targetDate')}</span>
              </label>
              <div className="flex items-center gap-1.5 flex-wrap">
                {dateShortcuts.map((shortcut) => (
                  <button
                    key={shortcut.value}
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setTargetDate(shortcut.value);
                    }}
                    className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold border whitespace-nowrap transition-colors cursor-pointer ${
                      targetDate === shortcut.value
                        ? 'bg-accent text-accent-fg border-accent shadow-2xs'
                        : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted'
                    }`}
                  >
                    {shortcut.label}
                  </button>
                ))}
              </div>
              <MaterialExpressiveDatePicker
                value={targetDate}
                onChange={(newDate) => setTargetDate(newDate)}
                label={t('journal.targetDate')}
                buttonClassName="w-full justify-between"
              />
            </motion.div>
          )}

          {currentStepId === 'time' && (
            <motion.div
              key="send-bujo-time"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FAST_FADE}
              className="space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <label className="text-sm font-bold text-ink dark:text-ink flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-accent-text dark:text-accent" />
                  <span>{t('journal.timeOptional')}</span>
                </label>
                {targetTime && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setTargetTime('');
                    }}
                    className="text-xs font-bold text-ink-muted dark:text-ink-muted hover:text-danger cursor-pointer"
                  >
                    {t('journal.clear', 'Clear')}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { label: t('journal.hourPreset1', '9:00'), val: '09:00' },
                  { label: t('journal.hourPreset2', '13:00'), val: '13:00' },
                  { label: t('journal.hourPreset3', '18:00'), val: '18:00' },
                ].map((preset) => (
                  <button
                    key={preset.val}
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setTargetTime(targetTime === preset.val ? '' : preset.val);
                    }}
                    className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold border whitespace-nowrap tabular-nums transition-colors cursor-pointer ${
                      targetTime === preset.val
                        ? 'bg-accent text-accent-fg border-accent shadow-2xs'
                        : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <MaterialExpressiveTimePicker
                value={targetTime}
                onChange={(newTime) => setTargetTime(newTime)}
                label={t('journal.timeOptional')}
                placeholder={t('journal.noTimeSet')}
                buttonClassName="w-full justify-between"
              />
            </motion.div>
          )}

          {currentStepId === 'duration' && (
            <motion.div
              key="send-bujo-duration"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FAST_FADE}
              className="space-y-3"
            >
              <div className="flex items-center justify-between">
                <label className="text-sm font-bold text-ink dark:text-ink flex items-center gap-1.5">
                  <Zap className="w-4 h-4 text-accent-text dark:text-accent" />
                  <span>{t('journal.durationOptional')}</span>
                </label>
                {durationMinutes && (
                  <button
                    type="button"
                    onClick={() => {
                      setDurationMinutes('');
                      soundEngine.playPop();
                    }}
                    className="text-xs text-ink-muted dark:text-ink-muted hover:text-danger font-bold cursor-pointer"
                  >
                    {t('journal.clear')}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {[15, 25, 45, 60, 90].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => {
                      setDurationMinutes(durationMinutes === String(mins) ? '' : String(mins));
                      soundEngine.playPop();
                    }}
                    className={`min-h-11 px-3 py-1 rounded-xl text-xs font-bold border transition-colors duration-150 ease-out tabular-nums cursor-pointer ${
                      durationMinutes === String(mins)
                        ? 'bg-accent text-accent-fg border-accent'
                        : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-muted'
                    }`}
                  >
                    {`${localizeDigits(mins)}${t('habits.minsShortSuffix', 'm')}`}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center gap-1.5 bg-canvas-soft dark:bg-surface-sunk p-1 rounded-2xl border border-line dark:border-line">
                <button
                  type="button"
                  onClick={() => handleAdjustDuration(-5)}
                  className="min-w-[40px] min-h-11 px-2.5 rounded-xl text-xs font-bold bg-surface-raised dark:bg-surface-hover text-ink-muted dark:text-ink-muted border border-line dark:border-line-strong hover:bg-surface-muted transition-colors flex items-center justify-center gap-0.5 cursor-pointer"
                  aria-label={t('common.decreaseBy5Mins', 'Decrease by 5 mins')}
                >
                  <Minus className="w-3 h-3" />
                  <span>{localizeDigits(5)}</span>
                </button>

                <input
                  type="number"
                  min="1"
                  max="720"
                  step="5"
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  placeholder={t('journal.mins')}
                  aria-label={t('journal.durationOptional')}
                  className="w-16 min-h-11 px-2 py-1 rounded-xl bg-surface-raised dark:bg-surface border border-line dark:border-line-strong text-xs font-bold text-ink dark:text-ink text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-accent"
                />

                <button
                  type="button"
                  onClick={() => handleAdjustDuration(5)}
                  className="min-w-[40px] min-h-11 px-2.5 rounded-xl text-xs font-bold bg-surface-raised dark:bg-surface-hover text-ink-muted dark:text-ink-muted border border-line dark:border-line-strong hover:bg-surface-muted transition-colors flex items-center justify-center gap-0.5 cursor-pointer"
                  aria-label={t('common.increaseBy5Mins', 'Increase by 5 mins')}
                >
                  <Plus className="w-3 h-3" />
                  <span>{localizeDigits(5)}</span>
                </button>
              </div>
            </motion.div>
          )}

          {currentStepId === 'energy' && (
            <motion.div
              key="send-bujo-energy"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FAST_FADE}
              className="space-y-3"
            >
              <label className="text-sm font-bold text-ink dark:text-ink block">
                {t('journal.energyNeeded')}
              </label>
              <div className="flex rounded-2xl bg-surface-muted dark:bg-surface-sunk p-1.5 gap-1.5 border border-line dark:border-line">
                {ENERGY_LEVELS.map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => {
                      setEnergyCost(lvl.id);
                      soundEngine.playPop();
                    }}
                    className={`flex-1 min-h-[48px] py-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                      energyCost === lvl.id
                        ? 'bg-accent text-accent-fg shadow-xs'
                        : 'text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink'
                    }`}
                    title={getEnergyLabel(lvl.id, language)}
                  >
                    <span aria-hidden="true">{lvl.icon}</span>
                    <span className="capitalize">
                      {getEnergyLabel(lvl.id, language)}
                    </span>
                  </button>
                ))}
              </div>
            </motion.div>
          )}

          {currentStepId === 'space' && (
            <motion.div
              key="send-bujo-space"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={FAST_FADE}
            >
              <SpaceItemPicker
                spaceItems={spaceItems}
                selectedItemId={linkedItemId}
                onChange={setLinkedItemId}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Modal Actions */}
        <div className="flex items-center justify-between gap-2 pt-3 border-t border-line dark:border-line">
          <button
            type="button"
            onClick={() => {
              soundEngine.playPop();
              if (step === 0) {
                onClose();
              } else {
                setStep((s) => s - 1);
              }
            }}
            className="min-h-[42px] px-4 py-2 rounded-full text-xs font-bold text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-muted inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {step > 0 && <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />}
            <span>{step === 0 ? t('common.cancel') : t('common.back', 'Back')}</span>
          </button>

          {!isLastStep ? (
            <button
              type="button"
              onClick={() => {
                if (!canAdvanceCurrentStep) return;
                soundEngine.playPop();
                setStep((s) => s + 1);
              }}
              disabled={!canAdvanceCurrentStep}
              className="min-h-[42px] px-6 py-2.5 rounded-full press bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg font-bold text-xs sm:text-sm shadow-md inline-flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
            >
              <span>{t('common.next', 'Next')}</span>
              <ArrowRight className="w-4 h-4 rtl:rotate-180" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleSubmit()}
              disabled={!content.trim()}
              className="min-h-[42px] px-6 py-2.5 rounded-full press bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg font-bold text-xs sm:text-sm shadow-md flex items-center gap-1.5 transition-colors duration-150 ease-out cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>{t('braindump.addToJournal')}</span>
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};

export const SendToJournalModal: React.FC<SendToJournalModalProps> = (props) => (
  <AnimatePresence>
    {props.isOpen && props.item && <SendToJournalModalInner {...props} />}
  </AnimatePresence>
);
