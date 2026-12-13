import React, { useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft } from 'lucide-react';
import { UserPreferences, SensoryState, EnergyLevel, ENERGY_LEVELS, Chronotype } from '../types';
import { soundEngine } from '../utils/audioSynth';
import { useI18n } from '../utils/i18n';
import { FADE_TRANSITION, presetProps } from '../utils/motion';
import { useUiPrefs } from '../utils/uiPrefs';
import { useDialog } from './common/useDialog';

interface EnergyStatusModalProps {
  isOpen: boolean;
  onClose: () => void;
  prefs: UserPreferences;
  onUpdatePrefs: (updated: Partial<UserPreferences>) => void;
}

export const SENSORY_STATES: {
  id: SensoryState;
  labelKey: string;
  defaultLabel: string;
  icon: string;
  descKey: string;
  defaultDesc: string;
}[] = [
  { id: 'balanced', labelKey: 'sensory.balanced', defaultLabel: 'Balanced', icon: '🌱', descKey: 'sensory.balancedDesc', defaultDesc: 'Ready for normal pacing' },
  { id: 'low_energy', labelKey: 'sensory.low', defaultLabel: 'Low Energy', icon: '🪫', descKey: 'sensory.lowDesc', defaultDesc: 'Energy saving mode' },
  { id: 'brain_fog', labelKey: 'sensory.fog', defaultLabel: 'Brain Fog', icon: '🌫️', descKey: 'sensory.fogDesc', defaultDesc: 'Need micro-steps & low text' },
  { id: 'overwhelmed', labelKey: 'sensory.overwhelmed', defaultLabel: 'Overwhelmed', icon: '🌀', descKey: 'sensory.overwhelmedDesc', defaultDesc: 'Sensory overload / pause' },
  { id: 'hyperfocus', labelKey: 'sensory.hyper', defaultLabel: 'Hyperfocus', icon: '⚡', descKey: 'sensory.hyperDesc', defaultDesc: 'Deep in the zone' },
];

const CHRONOTYPES: { id: Chronotype; labelKey: string; defaultLabel: string; icon: string; descKey: string; defaultDesc: string }[] = [
  { id: 'morning', labelKey: 'chronotype.morning', defaultLabel: 'Morning Lark', icon: '🌅', descKey: 'chronotype.morningDesc', defaultDesc: 'Early peak energy' },
  { id: 'balanced', labelKey: 'chronotype.balanced', defaultLabel: 'Balanced', icon: '☀️', descKey: 'chronotype.balancedDesc', defaultDesc: 'Midday focus flow' },
  { id: 'afternoon', labelKey: 'chronotype.afternoon', defaultLabel: 'Afternoon Wave', icon: '🌤️', descKey: 'chronotype.afternoonDesc', defaultDesc: 'Peak focus in PM' },
  { id: 'evening', labelKey: 'chronotype.evening', defaultLabel: 'Night Owl', icon: '🌙', descKey: 'chronotype.eveningDesc', defaultDesc: 'Late peak energy' },
];

export const EnergyStatusModal: React.FC<EnergyStatusModalProps> = ({
  isOpen,
  onClose,
  prefs,
  onUpdatePrefs,
}) => {
  const { t, isRtl } = useI18n();
  const { hideExtraInfo } = useUiPrefs();

  // Prevent background scroll while energy check-in modal is open
  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen]);

  const titleId = useId();
  const dialogRef = useDialog(isOpen, onClose);

  const handleEnergyChange = (level: EnergyLevel) => {
    soundEngine.playPop();
    onUpdatePrefs({ currentEnergy: level });
  };

  const getEnergyLabel = (level: EnergyLevel) => {
    if (level === 'low') return t('header.lowEnergy', 'Low Energy');
    if (level === 'high') return t('header.highEnergy', 'High Energy');
    return t('header.medEnergy', 'Medium Energy');
  };

  const currentEnergyMeta = ENERGY_LEVELS.find((l) => l.id === prefs.currentEnergy) || ENERGY_LEVELS[1];
  const currentEnergyName = getEnergyLabel(prefs.currentEnergy);
  const currentSensoryMeta = SENSORY_STATES.find((s) => s.id === prefs.sensoryState) || SENSORY_STATES[0];

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          id="status-window-fullscreen"
          {...presetProps('fullscreen')}
          dir={isRtl ? 'rtl' : 'ltr'}
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="fixed inset-0 z-[60] bg-surface dark:bg-canvas-soft flex flex-col overflow-hidden text-start"
        >
          {/* Top Bar */}
          <div className="w-full bg-surface-muted dark:bg-surface border-b border-line dark:border-line px-4 sm:px-8 py-3.5 flex items-center justify-between shrink-0 shadow-xs">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                aria-label={t('common.back', 'Back')}
                className="min-h-11 min-w-11 p-2 -ms-2 rounded-xl text-ink-muted dark:text-ink-muted hover:bg-line dark:hover:bg-line-strong transition-colors flex items-center gap-1.5 font-medium text-sm cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5 rtl:rotate-180" aria-hidden="true" />
                <span className="hidden sm:inline">{t('common.back', 'Back')}</span>
              </button>
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-accent-tint dark:bg-accent-tint border border-accent/50 flex items-center justify-center text-xl shrink-0 shadow-xs" aria-hidden="true">
                  ⚡
                </div>
                <div>
                  <h2 id={titleId} className="font-display font-bold text-base sm:text-lg text-ink dark:text-ink">
                    {t('header.energyModalTitle', 'Check in on your current battery')}
                  </h2>
                  {!hideExtraInfo && (
                    <p className="text-xs text-ink-muted dark:text-ink-muted">
                      {t('header.energyModalSub', 'Tasks and schedule advice adapt to your current energy level.')}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Main Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 sm:py-8">
            <div className="max-w-3xl mx-auto w-full space-y-8">
              {/* 1. Energy Level Section */}
              <section className="space-y-3">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-ink dark:text-ink flex items-center gap-2">
                    <span>🔋</span>
                    <span>{t('energyModal.batteryTitle', 'Internal Battery Level (Energy)')}</span>
                  </h3>
                  {!hideExtraInfo && (
                    <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                      {t('energyModal.batterySub', 'Dictates task pacing')}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {ENERGY_LEVELS.map((lvl) => {
                    const isSelected = prefs.currentEnergy === lvl.id;
                    const label = lvl.id === 'low' ? t('header.lowEnergy') : lvl.id === 'medium' ? t('header.medEnergy') : t('header.highEnergy');
                    const desc = lvl.id === 'low'
                      ? t('energyModal.lowDesc', 'Gentle 2-min starter steps & micro-effort')
                      : lvl.id === 'medium'
                      ? t('energyModal.medDesc', 'Standard flow with structured pacing')
                      : t('energyModal.highDesc', 'Deep focus & high cognitive tasks');

                    return (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() => handleEnergyChange(lvl.id)}
                        aria-pressed={isSelected}
                        className={`p-4 sm:p-5 rounded-2xl flex flex-col items-center sm:items-start text-center sm:text-start gap-2 border transition-colors duration-150 ease-out cursor-pointer ${
                          isSelected
                            ? 'bg-accent text-accent-fg border-accent shadow-md font-bold ring-2 ring-accent/30'
                            : 'bg-surface-muted dark:bg-surface-sunk text-ink dark:text-ink border-line-strong dark:border-line-strong hover:bg-surface-hover dark:hover:bg-surface-hover'
                        }`}
                      >
                        <div className="text-3xl" aria-hidden="true">{lvl.icon}</div>
                        <div className={`font-bold text-sm ${isSelected ? 'text-accent-fg' : 'text-ink dark:text-ink'}`}>{label}</div>
                        {!hideExtraInfo && (
                          <div className={`text-xs leading-relaxed ${isSelected ? 'text-accent-fg/85 font-medium' : 'text-ink-muted dark:text-ink-muted'}`}>
                            {desc}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 2. Sensory State Section */}
              <section className="space-y-3 pt-6 border-t border-line dark:border-line">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-ink dark:text-ink flex items-center gap-2">
                    <span>🧠</span>
                    <span>{t('energyModal.sensoryTitle', 'Current Mind & Sensory State')}</span>
                  </h3>
                  {!hideExtraInfo && (
                    <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                      {t('energyModal.sensorySub', 'Adapts UI pressure')}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {SENSORY_STATES.map((st) => {
                    const isSelected = prefs.sensoryState === st.id;
                    const label = t(st.labelKey as any, st.defaultLabel);
                    const desc = t(st.descKey as any, st.defaultDesc);
                    return (
                      <button
                        key={st.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          onUpdatePrefs({ sensoryState: st.id });
                          soundEngine.playPop();
                        }}
                        className={`p-3.5 rounded-2xl text-start text-xs transition flex items-start gap-3 border cursor-pointer ${
                          isSelected
                            ? 'bg-accent-tint-done dark:bg-accent-tint-done text-accent-text-strong dark:text-accent-tint-done-fg font-bold border-accent shadow-xs'
                            : 'bg-surface-muted dark:bg-surface-sunk text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-hover dark:hover:bg-surface-hover'
                        }`}
                      >
                        <span className="text-2xl shrink-0 mt-0.5" aria-hidden="true">{st.icon}</span>
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-ink dark:text-ink">{label}</div>
                          {!hideExtraInfo && (
                            <div className="text-xs opacity-80 mt-0.5 leading-relaxed">{desc}</div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 3. Chronotype Section */}
              <section className="space-y-3 pt-6 border-t border-line dark:border-line">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-ink dark:text-ink flex items-center gap-2">
                    <span>🕰️</span>
                    <span>{t('energyModal.chronotypeTitle', 'Peak Chronotype (Biological Rhythm)')}</span>
                  </h3>
                  {!hideExtraInfo && (
                    <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                      {t('energyModal.chronotypeSub', 'Shapes AI schedule')}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {CHRONOTYPES.map((ct) => {
                    const isSelected = (prefs.chronotype || 'balanced') === ct.id;
                    const label = t(ct.labelKey as any, ct.defaultLabel);
                    const desc = t(ct.descKey as any, ct.defaultDesc);
                    return (
                      <button
                        key={ct.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          onUpdatePrefs({ chronotype: ct.id });
                          soundEngine.playPop();
                        }}
                        className={`p-3.5 rounded-2xl text-start text-xs transition flex items-start gap-3 border cursor-pointer ${
                          isSelected
                            ? 'bg-accent-tint-done dark:bg-accent-tint-done text-accent-text-strong dark:text-accent-tint-done-fg font-bold border-accent shadow-xs'
                            : 'bg-surface-muted dark:bg-surface-sunk text-ink-muted dark:text-ink-muted border-line dark:border-line hover:bg-surface-hover dark:hover:bg-surface-hover'
                        }`}
                      >
                        <span className="text-2xl shrink-0 mt-0.5" aria-hidden="true">{ct.icon}</span>
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-ink dark:text-ink">{label}</div>
                          {!hideExtraInfo && (
                            <div className="text-xs opacity-80 mt-0.5 leading-relaxed">{desc}</div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>

          {/* Bottom Live Summary Strip */}
          <div className="w-full border-t border-line dark:border-line bg-surface-muted/95 dark:bg-surface/95 backdrop-blur-xs px-4 sm:px-8 py-3 flex items-center justify-center shrink-0">
            <div className="text-xs text-ink-muted dark:text-ink-muted font-medium flex items-center gap-2">
              <span>{currentEnergyMeta.icon}</span>
              <span className="font-bold text-ink dark:text-ink">{currentEnergyName}</span>
              <span aria-hidden="true">·</span>
              <span>{currentSensoryMeta.icon}</span>
              <span>{t(currentSensoryMeta.labelKey as any, currentSensoryMeta.defaultLabel)}</span>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
