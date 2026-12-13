import React, { useState, useEffect, useId } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, HeartHandshake, Check } from 'lucide-react';
import { soundEngine } from '../utils/audioSynth';
import { useI18n } from '../utils/i18n';
import { FADE_TRANSITION, getRuntimeMotionState, usePrefersReducedMotion, presetProps } from '../utils/motion';
import { useUiPrefs } from '../utils/uiPrefs';
import { useDialog } from './common/useDialog';

interface GroundingModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type GroundingTab = 'box' | 'relax_478' | 'sensory';

export const GroundingModal: React.FC<GroundingModalProps> = ({ isOpen, onClose }) => {
  const { t, isRtl, localizeDigits } = useI18n();
  const { hideExtraInfo } = useUiPrefs();
  const osReduced = usePrefersReducedMotion();
  const reduceMotion = osReduced || getRuntimeMotionState().reduceMotion;
  const [tab, setTab] = useState<GroundingTab>('box');

  // 4-7-8 Breathing state: 'inhale' (4s), 'hold' (7s), 'exhale' (8s)
  const [relaxPhase, setRelaxPhase] = useState<'inhale' | 'hold' | 'exhale'>('inhale');
  const [relaxCounter, setRelaxCounter] = useState(4);
  const [isRelaxActive, setIsRelaxActive] = useState(false);

  // Box Breathing state: 'inhale' (4s), 'hold1' (4s), 'exhale' (4s), 'hold2' (4s)
  const [boxPhase, setBoxPhase] = useState<'inhale' | 'hold_in' | 'exhale' | 'hold_out'>('inhale');
  const [boxCounter, setBoxCounter] = useState(4);
  const [isBoxActive, setIsBoxActive] = useState(false);

  // 5-4-3-2-1 Sensory Checklist
  const [sensoryChecked, setSensoryChecked] = useState<Record<number, boolean>>({});

  // Stop breathing timers when the modal closes (it stays mounted, so intervals and sounds would keep running)
  useEffect(() => {
    if (!isOpen) {
      setIsRelaxActive(false);
      setIsBoxActive(false);
    }
  }, [isOpen]);

  // 4-7-8 Timer
  useEffect(() => {
    let timer: any = null;
    if (isRelaxActive && tab === 'relax_478') {
      timer = setInterval(() => {
        setRelaxCounter((prev) => {
          if (prev <= 1) {
            if (relaxPhase === 'inhale') {
              setRelaxPhase('hold');
              soundEngine.playPop();
              return 7;
            } else if (relaxPhase === 'hold') {
              setRelaxPhase('exhale');
              soundEngine.playPop();
              return 8;
            } else {
              setRelaxPhase('inhale');
              soundEngine.playPop();
              return 4;
            }
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isRelaxActive, relaxPhase, tab]);

  // Box Breathing Timer (4 - 4 - 4 - 4)
  useEffect(() => {
    let timer: any = null;
    if (isBoxActive && tab === 'box') {
      timer = setInterval(() => {
        setBoxCounter((prev) => {
          if (prev <= 1) {
            if (boxPhase === 'inhale') {
              setBoxPhase('hold_in');
              soundEngine.playPop();
              return 4;
            } else if (boxPhase === 'hold_in') {
              setBoxPhase('exhale');
              soundEngine.playPop();
              return 4;
            } else if (boxPhase === 'exhale') {
              setBoxPhase('hold_out');
              soundEngine.playPop();
              return 4;
            } else {
              setBoxPhase('inhale');
              soundEngine.playPop();
              return 4;
            }
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isBoxActive, boxPhase, tab]);

  const titleId = useId();
  const dialogRef = useDialog(isOpen, onClose);

  const SENSORY_STEPS = [
    { 
      num: 5, 
      label: t('grounding.sensory5Label', '5 things you can SEE around you'), 
      icon: '👁️', 
      desc: t('grounding.sensory5Desc', 'Look at shapes, textures, light on the wall') 
    },
    { 
      num: 4, 
      label: t('grounding.sensory4Label', '4 things you can physically TOUCH'), 
      icon: '✋', 
      desc: t('grounding.sensory4Desc', 'Your chair, your sleeve, smooth phone glass, your feet on floor') 
    },
    { 
      num: 3, 
      label: t('grounding.sensory3Label', '3 things you can HEAR right now'), 
      icon: '👂', 
      desc: t('grounding.sensory3Desc', 'Air conditioner hum, distance cars, your own breath') 
    },
    { 
      num: 2, 
      label: t('grounding.sensory2Label', '2 things you can SMELL'), 
      icon: '👃', 
      desc: t('grounding.sensory2Desc', 'Coffee, fabric, air in the room') 
    },
    { 
      num: 1, 
      label: t('grounding.sensory1Label', '1 thing you can TASTE or FEEL inside'), 
      icon: '👅', 
      desc: t('grounding.sensory1Desc', 'Sip of water or feeling of relaxation') 
    },
  ];

  const secLabel = `${localizeDigits(4)}${t('grounding.secShort', 's')}`;
  const boxStepItems = [
    { id: 'inhale', label: t('grounding.boxStep1', '1. Inhale'), time: secLabel },
    { id: 'hold_in', label: t('grounding.boxStep2', '2. Hold'), time: secLabel },
    { id: 'exhale', label: t('grounding.boxStep3', '3. Exhale'), time: secLabel },
    { id: 'hold_out', label: t('grounding.boxStep4', '4. Hold'), time: secLabel },
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          {...presetProps('fullscreen')}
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
            className="min-h-[44px] min-w-[44px] px-2.5 -ms-2 rounded-xl text-ink-muted dark:text-ink-muted hover:bg-line dark:hover:bg-line-strong transition-colors flex items-center justify-center gap-1.5 font-medium text-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ArrowLeft className="w-5 h-5 rtl:rotate-180" aria-hidden="true" />
            <span className="hidden sm:inline">{t('common.back', 'Back')}</span>
          </button>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-accent text-accent-fg flex items-center justify-center shadow-xs shrink-0">
              <HeartHandshake className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id={titleId} className="font-display text-base sm:text-lg font-bold text-ink dark:text-ink truncate">
                {t('grounding.title', 'Nervous System Grounding')}
              </h2>
              {!hideExtraInfo && (
                <p className="text-xs text-ink-muted dark:text-ink-muted font-medium">
                  {t('grounding.sub', 'Down-regulate when in freeze, panic, or overwhelm')}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Body */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 sm:py-8 flex flex-col items-center">
        <div className="w-full max-w-2xl space-y-6">
          {/* Tab Toggle - 3 Options: Box Breathing, 4-7-8 Breathing, Sensory Reset */}
          <div
            role="tablist"
            aria-label={t('grounding.title', 'Nervous System Grounding')}
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:grid sm:grid-cols-3 rounded-2xl bg-surface-muted dark:bg-surface-sunk p-1.5 border border-line dark:border-line shadow-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'box'}
              onClick={(e) => {
                setTab('box');
                soundEngine.playPop();
                e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              }}
              className={`min-h-[44px] flex-1 min-w-max py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition whitespace-nowrap text-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                tab === 'box'
                  ? 'bg-accent text-accent-fg shadow-xs'
                  : 'text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink'
              }`}
            >
              {t('grounding.tabBox', '📦 Box (4-4-4-4)')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'relax_478'}
              onClick={(e) => {
                setTab('relax_478');
                soundEngine.playPop();
                e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              }}
              className={`min-h-[44px] flex-1 min-w-max py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition whitespace-nowrap text-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                tab === 'relax_478'
                  ? 'bg-accent text-accent-fg shadow-xs'
                  : 'text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink'
              }`}
            >
              {t('grounding.tabRelax', '🫁 4-7-8 Relax')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'sensory'}
              onClick={(e) => {
                setTab('sensory');
                soundEngine.playPop();
                e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              }}
              className={`min-h-[44px] flex-1 min-w-max py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition whitespace-nowrap text-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                tab === 'sensory'
                  ? 'bg-accent text-accent-fg shadow-xs'
                  : 'text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink'
              }`}
            >
              {t('grounding.tabSensory', '🌿 5-4-3-2-1 Reset')}
            </button>
          </div>

        {/* 1. Box Breathing Technique (4s Inhale, 4s Hold, 4s Exhale, 4s Hold) */}
        {tab === 'box' && (
          <div className="py-2 flex flex-col items-center justify-center space-y-5">
            {/* Box Phase Flow Indicators */}
            <div className="grid grid-cols-4 gap-1.5 w-full max-w-sm text-center">
              {boxStepItems.map((step) => {
                const isActiveStep = boxPhase === step.id && isBoxActive;
                return (
                  <div
                    key={step.id}
                    className={`py-1.5 px-1 rounded-xl border text-xs font-bold transition ${
                      isActiveStep
                        ? 'bg-accent text-accent-fg border-accent shadow-xs'
                        : 'bg-surface-muted dark:bg-surface-sunk border-line dark:border-line text-ink-muted dark:text-ink-muted'
                    }`}
                  >
                    <div>{step.label}</div>
                    <div className="text-xs opacity-80">{step.time}</div>
                  </div>
                );
              })}
            </div>

            {/* Animated Box Visual Sphere (only moves when user starts breathing, respects reduced motion) */}
            <div className="relative w-56 h-56 flex items-center justify-center">
              {/* Outer boundary frame */}
              <div className="absolute inset-4 rounded-3xl border-2 border-dashed border-accent/40 dark:border-accent/30 pointer-events-none" />

              <motion.div
                animate={
                  !isBoxActive || reduceMotion
                    ? { scale: 1, borderRadius: '50%' }
                    : {
                        scale:
                          boxPhase === 'inhale'
                            ? [1, 1.35]
                            : boxPhase === 'hold_in'
                            ? 1.35
                            : boxPhase === 'exhale'
                            ? [1.35, 1]
                            : 1,
                        borderRadius: boxPhase === 'hold_in' || boxPhase === 'hold_out' ? '28px' : '50%',
                      }
                }
                transition={{
                  duration: !isBoxActive || reduceMotion ? 0.15 : 4,
                  ease: 'easeInOut',
                }}
                className="w-32 h-32 bg-gradient-to-tr from-accent-deep via-accent to-accent-hover opacity-95 shadow-xl flex items-center justify-center text-accent-fg"
              />

              <div className="absolute text-center z-10">
                <div className="font-display font-black text-4xl text-accent-fg">
                  {`${localizeDigits(boxCounter)}${t('grounding.secShort', 's')}`}
                </div>
                <div className="text-xs font-bold uppercase tracking-wider mt-1 px-2.5 py-0.5 rounded-full bg-black/45 text-white backdrop-blur-xs">
                  {boxPhase === 'inhale'
                    ? t('grounding.boxInhaleLabel', 'Inhale Slowly')
                    : boxPhase === 'hold_in'
                    ? t('grounding.boxHoldInLabel', 'Hold Full')
                    : boxPhase === 'exhale'
                    ? t('grounding.boxExhaleLabel', 'Exhale Gently')
                    : t('grounding.boxHoldOutLabel', 'Hold Empty')}
                </div>
              </div>
            </div>

            {/* Instruction */}
            {!hideExtraInfo && (
              <p className="text-xs text-center text-ink-muted dark:text-ink-muted max-w-sm font-medium leading-relaxed">
                {t('grounding.boxDesc', 'Box Breathing (equal 4-count rhythm) calms acute panic, regulates heart-rate variability, and restores cognitive control.')}
              </p>
            )}

            {/* Controls */}
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setIsBoxActive(!isBoxActive);
                  soundEngine.playPop();
                }}
                className="px-7 py-2.5 rounded-full press bg-accent hover:bg-accent-hover text-accent-fg font-bold text-xs shadow-md transition-colors duration-150 ease-out cursor-pointer"
              >
                {isBoxActive 
                  ? t('grounding.boxPause', 'Pause Box Breathing') 
                  : t('grounding.boxStart', 'Start Box Breathing (4-4-4-4)')}
              </button>
            </div>
          </div>
        )}

        {/* 2. 4-7-8 Relaxing Breath Mode */}
        {tab === 'relax_478' && (
          <div className="py-2 flex flex-col items-center justify-center space-y-5">
            {/* Functional Breathing Guide (only moves when user starts it, respects reduced motion) */}
            <div className="relative w-56 h-56 flex items-center justify-center">
              <motion.div
                animate={
                  !isRelaxActive || reduceMotion
                    ? { scale: 1 }
                    : {
                        scale:
                          relaxPhase === 'inhale'
                            ? [1, 1.38]
                            : relaxPhase === 'hold'
                            ? 1.38
                            : [1.38, 1],
                      }
                }
                transition={{
                  duration:
                    !isRelaxActive || reduceMotion
                      ? 0.15
                      : relaxPhase === 'inhale'
                      ? 4
                      : relaxPhase === 'hold'
                      ? 7
                      : 8,
                  ease: 'easeInOut',
                }}
                className="w-36 h-36 rounded-full bg-gradient-to-tr from-accent-text via-accent to-accent-text opacity-90 shadow-2xl flex items-center justify-center text-white"
              />

              <div className="absolute text-center text-white z-10 drop-shadow">
                <div className="font-display font-black text-3xl">
                  {`${localizeDigits(relaxCounter)}${t('grounding.secShort', 's')}`}
                </div>
                <div className="text-xs font-bold uppercase tracking-widest mt-1">
                  {relaxPhase === 'inhale'
                    ? t('grounding.relaxInhaleLabel', 'Inhale (4s)')
                    : relaxPhase === 'hold'
                    ? t('grounding.relaxHoldLabel', 'Hold (7s)')
                    : t('grounding.relaxExhaleLabel', 'Slow Exhale (8s)')}
                </div>
              </div>
            </div>

            {/* Instruction */}
            {!hideExtraInfo && (
              <p className="text-xs text-center text-ink-muted dark:text-ink-muted max-w-sm font-medium leading-relaxed">
                {t('grounding.relaxDesc', 'The 4-7-8 rhythm stimulates the vagus nerve to pull your brain out of fight-or-flight freeze.')}
              </p>
            )}

            {/* Controls */}
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setIsRelaxActive(!isRelaxActive);
                  soundEngine.playPop();
                }}
                className="px-6 py-2.5 rounded-full press bg-accent hover:bg-accent-hover text-accent-fg font-bold text-xs shadow-md transition-colors duration-150 ease-out cursor-pointer"
              >
                {isRelaxActive ? t('grounding.relaxPause', 'Pause Breathing') : t('grounding.relaxStart', 'Start 4-7-8 Breathing')}
              </button>
            </div>
          </div>
        )}

        {/* 3. 5-4-3-2-1 Sensory Grounding Mode */}
        {tab === 'sensory' && (
          <div className="space-y-3">
            {!hideExtraInfo && (
              <p className="text-xs text-ink-muted dark:text-ink-muted font-medium">
                {t('grounding.sensoryIntro', 'Take your time with each sensory anchor. Click the box once you notice it:')}
              </p>
            )}

            <div className="space-y-2">
              {SENSORY_STEPS.map((step) => {
                const isDone = Boolean(sensoryChecked[step.num]);
                return (
                  <button
                    key={step.num}
                    type="button"
                    aria-pressed={isDone}
                    onClick={() => {
                      setSensoryChecked((prev) => ({ ...prev, [step.num]: !prev[step.num] }));
                      soundEngine.playPop();
                    }}
                    className={`w-full p-3.5 rounded-2xl border text-start transition flex items-start gap-3 ${
                      isDone
                        ? 'bg-accent-tint dark:bg-accent-tint border-accent dark:border-accent-text'
                        : 'bg-surface-raised dark:bg-surface-sunk border-line dark:border-line'
                    }`}
                  >
                    <span className="text-xl mt-0.5" aria-hidden="true">{step.icon}</span>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-ink dark:text-ink">
                        {step.label}
                      </div>
                      {!hideExtraInfo && (
                        <div className="text-xs text-ink-muted dark:text-ink-muted mt-0.5 font-medium">
                          {step.desc}
                        </div>
                      )}
                    </div>
                    <div
                      className={`w-5 h-5 rounded-lg flex items-center justify-center mt-1 transition ${
                        isDone ? 'bg-accent text-accent-fg' : 'border border-line-strong'
                      }`}
                    >
                      {isDone && <Check className="w-3.5 h-3.5" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        </div>
      </div>
    </motion.div>
      )}
    </AnimatePresence>
  );
};

