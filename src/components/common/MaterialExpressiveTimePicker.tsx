import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Clock,
  X,
  Check,
  Keyboard,
  Clock3,
} from 'lucide-react';
import { soundEngine } from '../../utils/audioSynth';
import { useI18n } from '../../utils/i18n';
import { FADE_TRANSITION, presetProps } from '../../utils/motion';

interface MaterialExpressiveTimePickerProps {
  value: string; // "HH:mm" in 24h format e.g. "14:30", or ""
  onChange: (newTime: string) => void;
  label?: string;
  placeholder?: string;
  allowClear?: boolean;
  className?: string;
  buttonClassName?: string;
  id?: string;
}

export const MaterialExpressiveTimePicker: React.FC<MaterialExpressiveTimePickerProps> = ({
  value,
  onChange,
  label,
  placeholder,
  allowClear = true,
  className = '',
  buttonClassName = '',
  id,
}) => {
  const { t, isRtl, localizeDigits } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const [activeUnit, setActiveUnit] = useState<'hour' | 'minute'>('hour');
  const [viewMode, setViewMode] = useState<'dial' | 'presets'>('dial');

  // Internal time breakdown state
  // 12-hour format internally for MD3 expressive picker
  const [hour12, setHour12] = useState<number>(12);
  const [minute, setMinute] = useState<number>(0);
  const [period, setPeriod] = useState<'AM' | 'PM'>('AM');

  const resolvedLabel = label || t('timePicker.selectTime', 'Select Time');
  const resolvedPlaceholder = placeholder || t('timePicker.placeholder', 'Set time');
  const amLabel = t('timePicker.am', 'AM');
  const pmLabel = t('timePicker.pm', 'PM');

  // Parse 24-hour HH:mm string
  const parse24Hour = (timeStr: string) => {
    if (!timeStr || !timeStr.includes(':')) {
      const now = new Date();
      let h = now.getHours();
      const m = (Math.round(now.getMinutes() / 5) * 5) % 60;
      const p: 'AM' | 'PM' = h >= 12 ? 'PM' : 'AM';
      h = h % 12 || 12;
      return { h, m, p };
    }
    const [hStr, mStr] = timeStr.split(':');
    const h24 = parseInt(hStr, 10);
    const m = parseInt(mStr, 10) || 0;
    const p: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
    const h = h24 % 12 || 12;
    return { h, m, p };
  };

  // Convert 12h + period to 24h HH:mm string
  const to24HourStr = (h: number, m: number, p: 'AM' | 'PM'): string => {
    let h24 = h % 12;
    if (p === 'PM') h24 += 12;
    const hPad = h24 < 10 ? `0${h24}` : `${h24}`;
    const mPad = m < 10 ? `0${m}` : `${m}`;
    return `${hPad}:${mPad}`;
  };

  // Format localized time with HH:mm always LTR while period label follows document reading direction
  const renderTimeDisplay = (h: number, m: number, p: 'AM' | 'PM', padHour = false) => {
    const hStr = padHour && h < 10 ? `0${h}` : `${h}`;
    const mPad = m < 10 ? `0${m}` : `${m}`;
    const timeNums = localizeDigits(`${hStr}:${mPad}`);
    const periodLabel = p === 'AM' ? amLabel : pmLabel;
    return (
      <span className="inline-flex items-center gap-1 tabular-nums">
        <span dir="ltr">{timeNums}</span>
        <span>{periodLabel}</span>
      </span>
    );
  };

  useEffect(() => {
    if (value) {
      const { h, m, p } = parse24Hour(value);
      setHour12(h);
      setMinute(m);
      setPeriod(p);
    }
  }, [value, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.stopImmediatePropagation();
        soundEngine.playPop();
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen]);

  const handleOpen = () => {
    soundEngine.playPop();
    const { h, m, p } = parse24Hour(value);
    setHour12(h);
    setMinute(m);
    setPeriod(p);
    setActiveUnit('hour');
    setIsOpen(true);
  };

  const handleClose = () => {
    soundEngine.playPop();
    setIsOpen(false);
  };

  const handleConfirm = () => {
    soundEngine.playGentleChime();
    const time24 = to24HourStr(hour12, minute, period);
    onChange(time24);
    setIsOpen(false);
  };

  const handleClear = () => {
    soundEngine.playPop();
    onChange('');
    setIsOpen(false);
  };

  const handleSetCurrentTime = () => {
    soundEngine.playPop();
    const now = new Date();
    let h = now.getHours();
    const m = (Math.round(now.getMinutes() / 5) * 5) % 60;
    const p: 'AM' | 'PM' = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    setHour12(h);
    setMinute(m);
    setPeriod(p);
  };

  const adjustMinutes = (delta: number) => {
    soundEngine.playPop();
    let total = (hour12 % 12) * 60 + minute + (period === 'PM' ? 720 : 0) + delta;
    total = (total + 1440) % 1440;
    const h24 = Math.floor(total / 60);
    const newM = total % 60;
    const newP: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
    const newH = h24 % 12 || 12;
    setHour12(newH);
    setMinute(newM);
    setPeriod(newP);
  };

  // Clock Dial Geometry
  const dialRef = useRef<HTMLDivElement>(null);
  const RADIUS = 88; // radius of clock face
  const CENTER = 110; // center offset in 220px box

  const handleDialClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dialRef.current) return;
    const rect = dialRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left - CENTER;
    const y = e.clientY - rect.top - CENTER;

    // Calculate angle in degrees from top (12 o'clock = 0 deg)
    let angle = Math.atan2(y, x) * (180 / Math.PI) + 90;
    if (angle < 0) angle += 360;

    soundEngine.playPop();

    if (activeUnit === 'hour') {
      // 12 hours -> 30 deg per hour
      let h = Math.round(angle / 30) % 12;
      if (h === 0) h = 12;
      setHour12(h);
      // Auto-advance to minute selection in MD3 style
      setActiveUnit('minute');
    } else {
      // 60 minutes -> 6 deg per minute
      const m = Math.round(angle / 6) % 60;
      setMinute(m);
    }
  };

  // Compute angle of active hand
  const currentAngle = activeUnit === 'hour' ? (hour12 % 12) * 30 : minute * 6;
  const parsedTrigger = value ? parse24Hour(value) : null;

  return (
    <div className={`relative inline-block ${className}`}>
      {/* Trigger Button (Material 3 Expressive Outlined / Tonal Chip) */}
      <div className="flex items-center gap-1">
        <button
          id={id}
          type="button"
          onClick={handleOpen}
          className={`flex items-center gap-2 px-3 py-2 rounded-2xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line hover:border-accent dark:hover:border-accent text-xs font-bold text-ink dark:text-ink transition-colors duration-150 ease-out cursor-pointer shadow-2xs group ${buttonClassName}`}
        >
          <Clock className="w-3.5 h-3.5 text-accent-text dark:text-accent shrink-0" />
          <span>{parsedTrigger ? renderTimeDisplay(parsedTrigger.h, parsedTrigger.m, parsedTrigger.p) : resolvedPlaceholder}</span>
        </button>

        {value && allowClear && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              soundEngine.playPop();
              onChange('');
            }}
            className="p-1.5 rounded-full text-ink-muted dark:text-ink-muted hover:text-danger hover:bg-surface-muted dark:hover:bg-surface-sunk transition-colors cursor-pointer"
            title={t('timePicker.clearTime', 'Clear time')}
            aria-label={t('timePicker.clearTime', 'Clear time')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Material 3 Expressive Time Picker Dialog (portaled above modals) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isOpen && (
              <div
                dir={isRtl ? 'rtl' : 'ltr'}
                onClick={handleClose}
                className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4"
              >
                <motion.div aria-hidden="true" {...presetProps('backdrop')} className="absolute inset-0 -z-10 bg-black/40 backdrop-blur-xs" />
                <motion.div
                  {...presetProps('dialog')}
                  onClick={(e) => e.stopPropagation()}
                  role="dialog"
                  aria-modal="true"
                  aria-label={resolvedLabel}
                  className="w-full max-w-xs sm:max-w-sm rounded-card bg-surface-raised dark:bg-surface border border-line dark:border-line shadow-2xl overflow-hidden flex flex-col text-start"
                >
                  {/* MD3 Header */}
                  <div className="px-6 pt-5 pb-3 bg-surface-muted dark:bg-surface-sunk border-b border-line dark:border-line">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-extrabold uppercase tracking-widest rtl:tracking-normal text-ink-muted dark:text-ink-muted">
                        {resolvedLabel}
                      </span>
                      <button
                        type="button"
                        onClick={handleClose}
                        aria-label={t('common.close', 'Close')}
                        className="p-1 rounded-full text-ink dark:text-ink hover:bg-surface-hover dark:hover:bg-surface-hover transition-colors cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* MD3 Segmented Time Display */}
                    <div className="flex items-center justify-center gap-2.5 pt-1 pb-1">
                      {/* Hour : Minute stay left-to-right (HH : MM) in all locales */}
                      <div dir="ltr" className="flex items-center gap-2">
                        {/* Hour Box */}
                        <button
                          type="button"
                          aria-label={t('timePicker.hourUnit', 'Hour')}
                          aria-pressed={activeUnit === 'hour'}
                          onClick={() => {
                            soundEngine.playPop();
                            setActiveUnit('hour');
                            setViewMode('dial');
                          }}
                          className={`px-4 py-2 rounded-2xl text-3xl font-extrabold font-display tabular-nums transition-colors duration-150 ease-out cursor-pointer ${
                            activeUnit === 'hour'
                              ? 'bg-accent text-accent-fg shadow-md ring-2 ring-accent'
                              : 'bg-surface-raised dark:bg-surface-muted text-ink dark:text-ink border border-line dark:border-line'
                          }`}
                        >
                          {localizeDigits(hour12 < 10 ? `0${hour12}` : `${hour12}`)}
                        </button>

                        <span className="text-2xl font-black text-ink-muted dark:text-ink-muted">
                          :
                        </span>

                        {/* Minute Box */}
                        <button
                          type="button"
                          aria-label={t('timePicker.minuteUnit', 'Minute')}
                          aria-pressed={activeUnit === 'minute'}
                          onClick={() => {
                            soundEngine.playPop();
                            setActiveUnit('minute');
                            setViewMode('dial');
                          }}
                          className={`px-4 py-2 rounded-2xl text-3xl font-extrabold font-display tabular-nums transition-colors duration-150 ease-out cursor-pointer ${
                            activeUnit === 'minute'
                              ? 'bg-accent text-accent-fg shadow-md ring-2 ring-accent'
                              : 'bg-surface-raised dark:bg-surface-muted text-ink dark:text-ink border border-line dark:border-line'
                          }`}
                        >
                          {localizeDigits(minute < 10 ? `0${minute}` : `${minute}`)}
                        </button>
                      </div>

                      {/* AM / PM Segmented Switcher */}
                      <div className="flex flex-col gap-1">
                        <button
                          type="button"
                          aria-pressed={period === 'AM'}
                          onClick={() => {
                            soundEngine.playPop();
                            setPeriod('AM');
                          }}
                          className={`px-2.5 py-1 rounded-xl text-xs font-black transition cursor-pointer ${
                            period === 'AM'
                              ? 'bg-accent text-accent-fg shadow-xs'
                              : 'bg-surface-raised dark:bg-surface-muted text-ink dark:text-ink border border-line-strong dark:border-line-strong hover:bg-surface-hover dark:hover:bg-surface-hover'
                          }`}
                        >
                          {amLabel}
                        </button>
                        <button
                          type="button"
                          aria-pressed={period === 'PM'}
                          onClick={() => {
                            soundEngine.playPop();
                            setPeriod('PM');
                          }}
                          className={`px-2.5 py-1 rounded-xl text-xs font-black transition cursor-pointer ${
                            period === 'PM'
                              ? 'bg-accent text-accent-fg shadow-xs'
                              : 'bg-surface-raised dark:bg-surface-muted text-ink dark:text-ink border border-line-strong dark:border-line-strong hover:bg-surface-hover dark:hover:bg-surface-hover'
                          }`}
                        >
                          {pmLabel}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* MD3 Body (Interactive Dial or Keypad/Preset Grid) */}
                  <div className="p-4 flex flex-col items-center">
                    {/* View Switcher Bar */}
                    <div className="flex items-center justify-between w-full mb-3 px-1">
                      <span className="text-xs font-bold text-ink-muted dark:text-ink-muted">
                        {activeUnit === 'hour'
                          ? t('timePicker.tapHour', 'Tap Hour on Clock')
                          : t('timePicker.tapMinute', 'Tap Minute on Clock')}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playPop();
                            setViewMode(viewMode === 'dial' ? 'presets' : 'dial');
                          }}
                          className="px-2 py-1 rounded-xl text-xs font-bold bg-surface-muted dark:bg-surface-muted text-accent-text dark:text-accent border border-line dark:border-line hover:bg-accent-tint-hover transition-colors flex items-center gap-1 cursor-pointer"
                        >
                          {viewMode === 'dial' ? (
                            <>
                              <Keyboard className="w-3 h-3" />
                              <span>{t('timePicker.presets', 'Presets')}</span>
                            </>
                          ) : (
                            <>
                              <Clock3 className="w-3 h-3" />
                              <span>{t('timePicker.clockDial', 'Clock Dial')}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {viewMode === 'dial' ? (
                      /* MD3 Radial Clock Face (explicitly LTR so radial angle & pointer stay clockwise) */
                      <div
                        ref={dialRef}
                        dir="ltr"
                        onClick={handleDialClick}
                        className="relative w-[220px] h-[220px] rounded-full bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line shadow-inner select-none cursor-pointer flex items-center justify-center"
                      >
                        {/* Center Pivot Point */}
                        <div className="absolute w-2.5 h-2.5 rounded-full bg-accent z-20" />

                        {/* Clock Arm / Pointer */}
                        <div
                          className="absolute top-[calc(50%-1px)] left-1/2 origin-left pointer-events-none z-10 bg-accent"
                          style={{
                            width: `${RADIUS}px`,
                            height: '2px',
                            transform: `rotate(${currentAngle - 90}deg)`,
                          }}
                        >
                          {/* Outer Selection Disk centered on the tip of the arm */}
                          <div className="absolute -right-4 -top-[15px] w-8 h-8 rounded-full bg-accent flex items-center justify-center text-xs font-black text-accent-fg shadow-md" />
                        </div>

                        {/* Clock Face Numbers */}
                        {activeUnit === 'hour'
                          ? [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h, i) => {
                              const angle = (i * 30 - 90) * (Math.PI / 180);
                              const x = CENTER + RADIUS * Math.cos(angle) - 12;
                              const y = CENTER + RADIUS * Math.sin(angle) - 12;
                              const isSelected = hour12 === h;

                              return (
                                <div
                                  key={h}
                                  style={{ left: `${x}px`, top: `${y}px` }}
                                  className={`absolute w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold tabular-nums transition-colors pointer-events-none ${
                                    isSelected
                                      ? 'text-accent-fg font-black z-20'
                                      : 'text-ink dark:text-ink'
                                  }`}
                                >
                                  {localizeDigits(h)}
                                </div>
                              );
                            })
                          : [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((m, i) => {
                              const angle = (i * 30 - 90) * (Math.PI / 180);
                              const x = CENTER + RADIUS * Math.cos(angle) - 12;
                              const y = CENTER + RADIUS * Math.sin(angle) - 12;
                              const isSelected = minute === m;

                              return (
                                <div
                                  key={m}
                                  style={{ left: `${x}px`, top: `${y}px` }}
                                  className={`absolute w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold tabular-nums transition-colors pointer-events-none ${
                                    isSelected
                                      ? 'text-accent-fg font-black z-20'
                                      : 'text-ink dark:text-ink'
                                  }`}
                                >
                                  {localizeDigits(m < 10 ? `0${m}` : m)}
                                </div>
                              );
                            })}
                      </div>
                    ) : (
                      /* MD3 Quick Presets Grid */
                      <div className="w-full space-y-3">
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            onClick={handleSetCurrentTime}
                            className="px-2 py-2 rounded-xl text-xs font-bold bg-surface-raised dark:bg-surface-muted text-ink dark:text-ink border border-line dark:border-line hover:bg-surface-muted dark:hover:bg-line transition-colors cursor-pointer"
                          >
                            {t('timePicker.now', 'Now')}
                          </button>

                          {(
                            [
                              { h: 9, m: 0, p: 'AM' },
                              { h: 12, m: 0, p: 'PM' },
                              { h: 2, m: 30, p: 'PM' },
                              { h: 5, m: 0, p: 'PM' },
                              { h: 8, m: 0, p: 'PM' },
                            ] as const
                          ).map((item, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                setHour12(item.h);
                                setMinute(item.m);
                                setPeriod(item.p);
                                soundEngine.playPop();
                              }}
                              className="px-2 py-2 rounded-xl text-xs font-bold bg-surface-raised dark:bg-surface-muted text-ink dark:text-ink border border-line dark:border-line hover:bg-surface-muted dark:hover:bg-line transition-colors flex items-center justify-center cursor-pointer"
                            >
                              {renderTimeDisplay(item.h, item.m, item.p, true)}
                            </button>
                          ))}
                        </div>

                        {/* Step Increments */}
                        <div className="flex items-center justify-center gap-1.5 pt-1">
                          {[-15, -5, +5, +15].map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => adjustMinutes(d)}
                              className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-surface-muted dark:bg-surface-sunk text-accent-text dark:text-accent border border-line dark:border-line hover:bg-accent-tint-hover inline-flex items-center gap-0.5 tabular-nums cursor-pointer"
                            >
                              <span dir="ltr">
                                {d > 0 ? `+${localizeDigits(d)}` : `-${localizeDigits(Math.abs(d))}`}
                              </span>
                              <span>{t('focus.minsShort', 'm')}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* MD3 Dialog Actions */}
                  <div className="flex items-center justify-between px-5 py-3.5 bg-surface-muted/60 dark:bg-surface-sunk/60 border-t border-line dark:border-line">
                    <div>
                      {value && allowClear && (
                        <button
                          type="button"
                          onClick={handleClear}
                          className="px-3 py-1.5 rounded-full text-xs font-bold text-danger hover:bg-danger-soft transition-colors cursor-pointer"
                        >
                          {t('timePicker.clear', 'Clear')}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleClose}
                        className="px-3.5 py-2 rounded-full text-xs font-bold text-ink dark:text-ink bg-surface-raised dark:bg-surface-muted border border-line-strong dark:border-line-strong hover:bg-surface-hover dark:hover:bg-surface-hover transition-colors cursor-pointer"
                      >
                        {t('common.cancel', 'Cancel')}
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirm}
                        className="px-4 py-2 rounded-full press bg-accent hover:bg-accent-hover text-accent-fg text-xs font-bold shadow-xs flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>{t('timePicker.setTime', 'Set Time')}</span>
                      </button>
                    </div>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
};
