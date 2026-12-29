import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Calendar as CalendarIcon, 
  ChevronLeft, 
  ChevronRight, 
  X, 
  Check
} from 'lucide-react';
import { 
  shiftDate, 
  formatDateDisplay, 
  getMonthName, 
  getJalaliMonthName,
  getMonthCalendarMatrix,
  getJalaliMonthCalendarMatrix,
  gregorianToJalali,
  getGregorianWeekdayLabels,
  JALALI_WEEKDAYS_SHORT,
  JALALI_WEEKDAYS_LONG
} from '../../utils/dateUtils';
import { useTodayKey } from '../../utils/useTodayKey';
import { soundEngine } from '../../utils/audioSynth';
import { useI18n } from '../../utils/i18n';
import { FADE_TRANSITION, presetProps } from '../../utils/motion';

interface MaterialExpressiveDatePickerProps {
  value: string; // YYYY-MM-DD
  onChange: (newDate: string) => void;
  label?: string;
  showQuickPresets?: boolean;
  presetMode?: 'future' | 'past';
  className?: string;
  buttonClassName?: string;
  id?: string;
  placeholder?: string;
  renderTrigger?: (props: { onClick: () => void; id?: string }) => React.ReactNode;
}

export const MaterialExpressiveDatePicker: React.FC<MaterialExpressiveDatePickerProps> = ({
  value,
  onChange,
  label,
  showQuickPresets = true,
  presetMode = 'future',
  className = '',
  buttonClassName = '',
  id,
  placeholder = 'Select date',
  renderTrigger
}) => {
  const { t, language, isRtl, localeMeta, localizeDigits } = useI18n();
  const isJalali = localeMeta.calendar === 'jalali';
  const [isOpen, setIsOpen] = useState(false);
  const todayStr = useTodayKey();
  const selectedDateStr = value || todayStr;

  // Selected date temporary state while modal is open
  const [tempDate, setTempDate] = useState<string>(selectedDateStr);
  
  const getInitialView = (dateStr: string, jalali: boolean) => {
    const [gy, gm, gd] = (dateStr || todayStr).split('-').map((n) => parseInt(n, 10));
    if (jalali) {
      const { jy, jm } = gregorianToJalali(gy, gm, gd);
      return { year: jy, month: jm }; // 1..12
    }
    const d = new Date(gy, gm - 1, gd);
    return { year: d.getFullYear(), month: d.getMonth() }; // 0..11
  };

  // Navigation state for calendar month/year
  const [viewYear, setViewYear] = useState<number>(() => getInitialView(selectedDateStr, isJalali).year);
  const [viewMonth, setViewMonth] = useState<number>(() => getInitialView(selectedDateStr, isJalali).month);
  const [isYearPickerOpen, setIsYearPickerOpen] = useState<boolean>(false);

  useEffect(() => {
    if (value) {
      setTempDate(value);
      const target = getInitialView(value, isJalali);
      setViewYear(target.year);
      setViewMonth(target.month);
    }
  }, [value, isOpen, isJalali]);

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
    const cur = value || todayStr;
    setTempDate(cur);
    const target = getInitialView(cur, isJalali);
    setViewYear(target.year);
    setViewMonth(target.month);
    setIsYearPickerOpen(false);
    setIsOpen(true);
  };

  const handleClose = () => {
    soundEngine.playPop();
    setIsOpen(false);
  };

  const handleConfirm = () => {
    soundEngine.playGentleChime();
    onChange(tempDate);
    setIsOpen(false);
  };

  const handleSelectDay = (dateStr: string) => {
    soundEngine.playPop();
    setTempDate(dateStr);
  };

  const handlePrevMonth = () => {
    soundEngine.playPop();
    if (isJalali) {
      if (viewMonth === 1) {
        setViewMonth(12);
        setViewYear((prev) => prev - 1);
      } else {
        setViewMonth((prev) => prev - 1);
      }
    } else {
      if (viewMonth === 0) {
        setViewMonth(11);
        setViewYear((prev) => prev - 1);
      } else {
        setViewMonth((prev) => prev - 1);
      }
    }
  };

  const handleNextMonth = () => {
    soundEngine.playPop();
    if (isJalali) {
      if (viewMonth === 12) {
        setViewMonth(1);
        setViewYear((prev) => prev + 1);
      } else {
        setViewMonth((prev) => prev + 1);
      }
    } else {
      if (viewMonth === 11) {
        setViewMonth(0);
        setViewYear((prev) => prev + 1);
      } else {
        setViewMonth((prev) => prev + 1);
      }
    }
  };

  const calendarDays = isJalali
    ? getJalaliMonthCalendarMatrix(viewYear, viewMonth)
    : getMonthCalendarMatrix(viewYear, viewMonth);

  // Year options for fast jump
  const yearRange = Array.from({ length: 21 }, (_, i) => viewYear - 10 + i);

  // Quick preset dates
  const yesterdayStr = shiftDate(todayStr, -1);
  const tomorrowStr = shiftDate(todayStr, 1);
  const nextTwoDaysStr = shiftDate(todayStr, 2);
  const nextWeekStr = shiftDate(todayStr, 7);
  const quickPresets =
    presetMode === 'past'
      ? [
          { label: t('date.today', 'Today'), date: todayStr },
          { label: t('date.yesterday', 'Yesterday'), date: yesterdayStr },
        ]
      : [
          { label: t('date.today', 'Today'), date: todayStr },
          { label: t('date.tomorrow', 'Tomorrow'), date: tomorrowStr },
          { label: t('date.inTwoDays', '+2 Days'), date: nextTwoDaysStr },
          { label: t('date.inOneWeek', '+1 Week'), date: nextWeekStr },
        ];

  const monthTitle = isJalali
    ? `${getJalaliMonthName(viewMonth)} ${localizeDigits(viewYear)}`
    : getMonthName(viewYear, viewMonth, language, { calendar: 'gregorian' });

  const weekdays = isJalali ? JALALI_WEEKDAYS_SHORT : getGregorianWeekdayLabels(language, 'narrow');
  const weekdaysTitles = isJalali ? JALALI_WEEKDAYS_LONG : getGregorianWeekdayLabels(language, 'long');

  return (
    <div className={`relative inline-block ${className}`}>
      {/* Trigger Button (Material 3 Expressive Outlined / Tonal Chip or Custom Trigger) */}
      {renderTrigger ? (
        renderTrigger({ onClick: handleOpen, id })
      ) : (
        <button
          id={id}
          type="button"
          onClick={handleOpen}
          className={`flex items-center gap-2 px-3 py-2 rounded-2xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line hover:border-accent dark:hover:border-accent text-xs font-bold text-ink dark:text-ink transition-colors duration-150 ease-out cursor-pointer shadow-2xs group ${buttonClassName}`}
        >
          <CalendarIcon className="w-3.5 h-3.5 text-accent-text dark:text-accent shrink-0" />
          <span className="truncate">
            {value
              ? formatDateDisplay(value, { showDayOfWeek: true, includeYear: true, lang: language })
              : placeholder}
          </span>
          {value === todayStr && (
            <span className="px-1.5 py-0.5 rounded-md bg-accent/20 text-accent-text-strong dark:text-accent-soft-bright text-xs font-bold shrink-0">
              {t('date.today', 'Today')}
            </span>
          )}
        </button>
      )}

      {/* Material 3 Expressive Date Picker Dialog (portaled above other modals) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isOpen && (
              <div
                dir={isRtl ? 'rtl' : 'ltr'}
                data-datepicker-open="true"
                onClick={handleClose}
                className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4"
              >
                <motion.div aria-hidden="true" {...presetProps('backdrop')} className="absolute inset-0 -z-10 bg-black/45 backdrop-blur-xs" />
                <motion.div
                  {...presetProps('dialog')}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-sm sm:max-w-md rounded-card bg-surface-raised dark:bg-surface border border-line dark:border-line shadow-2xl overflow-hidden flex flex-col text-start"
                >
              {/* MD3 Expressive Header */}
              <div className="px-6 pt-5 pb-4 bg-surface-muted dark:bg-surface-sunk border-b border-line dark:border-line">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-widest text-ink-muted dark:text-ink-muted">
                    {label || t('date.selectDateTitle', 'Select Date')}
                  </span>
                  <button
                    type="button"
                    onClick={handleClose}
                    aria-label={t('common.close', 'Close')}
                    className="p-1 rounded-full text-ink-muted dark:text-ink-muted hover:bg-line dark:hover:bg-line transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                
                {/* Prominent Large Date Headline */}
                <div className="mt-1">
                  <h3 className="font-display text-xl sm:text-2xl font-extrabold text-ink dark:text-ink tracking-tight">
                    {formatDateDisplay(tempDate, {
                      showDayOfWeek: true,
                      includeYear: true,
                      lang: language
                    })}
                  </h3>
                </div>

                {/* Quick Presets Bar */}
                {showQuickPresets && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-3">
                    {quickPresets.map((preset) => {
                      const isSelected = tempDate === preset.date;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            handleSelectDay(preset.date);
                            const target = getInitialView(preset.date, isJalali);
                            setViewYear(target.year);
                            setViewMonth(target.month);
                          }}
                          className={`px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap transition-colors duration-150 ease-out cursor-pointer ${
                            isSelected
                              ? 'bg-accent text-accent-fg shadow-xs'
                              : 'bg-surface-raised dark:bg-surface-muted text-ink-muted dark:text-ink-muted border border-line dark:border-line hover:bg-surface-muted dark:hover:bg-surface-hover hover:text-ink dark:hover:text-ink'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* MD3 Calendar Body */}
              <div className="p-4 sm:p-5">
                {/* Month & Year Navigation Toolbar */}
                <div className="flex items-center justify-between mb-3 px-1">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playPop();
                      setIsYearPickerOpen(!isYearPickerOpen);
                    }}
                    className="px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold text-ink dark:text-ink hover:bg-surface-muted dark:hover:bg-surface-muted transition-colors flex items-center gap-1.5"
                  >
                    <span>{monthTitle}</span>
                    <span className="text-xs text-accent-text dark:text-accent">
                      {isYearPickerOpen ? '▲' : '▼'}
                    </span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      aria-label={t('calendar.prevMonth', 'Previous Month')}
                      type="button"
                      onClick={handlePrevMonth}
                      className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-1.5 rounded-full hover:bg-surface-muted dark:hover:bg-surface-hover text-ink dark:text-ink transition-colors cursor-pointer"
                      title={t('calendar.prevMonth', 'Previous Month')}
                    >
                      <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
                    </button>
                    <button
                      aria-label={t('calendar.nextMonth', 'Next Month')}
                      type="button"
                      onClick={handleNextMonth}
                      className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-1.5 rounded-full hover:bg-surface-muted dark:hover:bg-surface-hover text-ink dark:text-ink transition-colors cursor-pointer"
                      title={t('calendar.nextMonth', 'Next Month')}
                    >
                      <ChevronRight className="w-4 h-4 rtl:rotate-180" />
                    </button>
                  </div>
                </div>

                {isYearPickerOpen ? (
                  /* Year Selector Grid */
                  <div className="grid grid-cols-3 gap-2 max-h-56 overflow-y-auto p-2 no-scrollbar">
                    {yearRange.map((yr) => (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => {
                          setViewYear(yr);
                          setIsYearPickerOpen(false);
                          soundEngine.playPop();
                        }}
                        className={`py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                          yr === viewYear
                            ? 'bg-accent text-accent-fg shadow-xs font-extrabold'
                            : 'bg-surface-raised dark:bg-surface-muted text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-hover hover:text-ink dark:hover:text-ink'
                        }`}
                      >
                        {localizeDigits(yr)}
                      </button>
                    ))}
                  </div>
                ) : (
                  /* Days of Week Header and Calendar Matrix */
                  <div>
                    <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
                      {weekdays.map((day, idx) => (
                        <div
                          key={idx}
                          title={weekdaysTitles[idx]}
                          className="text-xs font-bold text-ink-muted dark:text-ink-muted py-1"
                        >
                          {day}
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-7 gap-1">
                      {calendarDays.map((d, index) => {
                        const isSelected = d.dateStr === tempDate;
                        const isToday = d.dateStr === todayStr;

                        return (
                          <button
                            key={index}
                            type="button"
                            onClick={() => handleSelectDay(d.dateStr)}
                            className={`h-9 w-full rounded-2xl flex flex-col items-center justify-center text-xs font-bold transition-colors duration-150 ease-out relative ${
                              isSelected
                                ? 'bg-accent text-accent-fg font-extrabold shadow-md z-10'
                                : d.isCurrentMonth
                                ? 'text-ink dark:text-ink hover:bg-surface-muted dark:hover:bg-surface-muted'
                                : 'text-ink-soft dark:text-ink-muted opacity-40 hover:opacity-80'
                            }`}
                          >
                            <span>{localizeDigits(isJalali && d.persianDayNumber ? d.persianDayNumber : d.dayNumber)}</span>
                            {isToday && !isSelected && (
                              <span className="w-1 h-1 rounded-full bg-accent absolute bottom-1" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* MD3 Dialog Actions */}
              <div className="flex items-center justify-end gap-2 px-5 py-3.5 bg-surface-muted/60 dark:bg-surface-sunk/60 border-t border-line dark:border-line">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 rounded-full text-xs font-bold text-ink dark:text-ink bg-surface-raised dark:bg-surface-muted border border-line-strong dark:border-line-strong hover:bg-surface-hover dark:hover:bg-surface-hover transition-colors cursor-pointer"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  className="px-5 py-2 rounded-full press bg-accent hover:bg-accent-hover text-accent-fg text-xs font-bold shadow-xs flex items-center gap-1.5 transition"
                >
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>{t('date.confirmDate', 'Select Date')}</span>
                </button>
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

