import React, { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Star } from 'lucide-react';
import { BujoEntry } from '../../types';
import { 
  getMonthCalendarMatrix, 
  getJalaliMonthCalendarMatrix,
  getMonthName, 
  getJalaliMonthName,
  getTodayKey, 
  formatDateDisplay,
  gregorianToJalali,
  getGregorianWeekdayLabels,
  JALALI_WEEKDAYS_SHORT,
  JALALI_WEEKDAYS_LONG
} from '../../utils/dateUtils';
import { soundEngine } from '../../utils/audioSynth';
import { useI18n } from '../../utils/i18n';

interface JournalCalendarProps {
  entries: BujoEntry[];
  selectedDate: string;
  onSelectDate: (dateStr: string) => void;
}

export const JournalCalendar: React.FC<JournalCalendarProps> = ({
  entries,
  selectedDate,
  onSelectDate,
}) => {
  const { t, language, localeMeta, localizeDigits } = useI18n();
  const isJalali = localeMeta.calendar === 'jalali';
  const todayStr = getTodayKey();

  const getInitialView = (dateStr: string, jalali: boolean) => {
    const [gy, gm, gd] = (dateStr || todayStr).split('-').map((n) => parseInt(n, 10));
    if (jalali) {
      const { jy, jm } = gregorianToJalali(gy, gm, gd);
      return { year: jy, month: jm }; // 1..12
    }
    const d = new Date(gy, gm - 1, gd);
    return { year: d.getFullYear(), month: d.getMonth() }; // 0..11
  };

  const [viewYear, setViewYear] = useState<number>(() => getInitialView(selectedDate, isJalali).year);
  const [viewMonth, setViewMonth] = useState<number>(() => getInitialView(selectedDate, isJalali).month);

  useEffect(() => {
    const next = getInitialView(selectedDate, isJalali);
    setViewYear(next.year);
    setViewMonth(next.month);
  }, [isJalali, selectedDate]);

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

  const handleJumpToToday = () => {
    soundEngine.playPop();
    const todayTarget = getInitialView(todayStr, isJalali);
    setViewYear(todayTarget.year);
    setViewMonth(todayTarget.month);
    onSelectDate(todayStr);
  };

  // Group entries by date
  type DateMeta = { total: number; tasks: number; openTasks: number; completedTasks: number; events: number; notes: number; hasPriority: boolean };
  const initialEntriesByDate: Record<string, DateMeta> = {};
  const entriesByDate = entries.reduce((acc, entry) => {
    if (!acc[entry.date]) {
      acc[entry.date] = { total: 0, tasks: 0, openTasks: 0, completedTasks: 0, events: 0, notes: 0, hasPriority: false };
    }
    acc[entry.date].total += 1;
    if (entry.type === 'task') {
      acc[entry.date].tasks += 1;
      if (entry.status === 'open') {
        acc[entry.date].openTasks += 1;
      } else if (entry.status === 'completed') {
        acc[entry.date].completedTasks += 1;
      }
    } else if (entry.type === 'event') {
      acc[entry.date].events += 1;
    } else if (entry.type === 'note') {
      acc[entry.date].notes += 1;
    }
    if (entry.isPriority) {
      acc[entry.date].hasPriority = true;
    }
    return acc;
  }, initialEntriesByDate);

  const calendarDays = isJalali
    ? getJalaliMonthCalendarMatrix(viewYear, viewMonth)
    : getMonthCalendarMatrix(viewYear, viewMonth);

  const weekdays = isJalali ? JALALI_WEEKDAYS_SHORT : getGregorianWeekdayLabels(language, 'short');
  const weekdaysTitles = isJalali ? JALALI_WEEKDAYS_LONG : getGregorianWeekdayLabels(language, 'long');

  const headerMonthTitle = isJalali
    ? `${getJalaliMonthName(viewMonth)} ${localizeDigits(viewYear)}`
    : getMonthName(viewYear, viewMonth, language, { calendar: 'gregorian' });

  return (
    <div className="p-4 sm:p-5 rounded-sheet bg-surface-raised dark:bg-surface border border-line dark:border-line shadow-xs space-y-4">
      
      {/* Calendar Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent flex items-center justify-center font-bold">
            <CalendarIcon className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-display text-sm sm:text-base font-bold text-ink dark:text-ink">
              {headerMonthTitle}
            </h3>
            <p className="text-xs text-ink-muted dark:text-ink-muted font-medium">
              {t('calendar.selectedPrefix', 'Selected:')}{' '}
              <span className="font-bold text-ink dark:text-ink">
                {formatDateDisplay(selectedDate, { showDayOfWeek: true, includeYear: false, lang: language })}
              </span>
            </p>
          </div>
        </div>

        {/* Navigation & Jump to Today */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleJumpToToday}
            className="min-h-11 px-3 py-1 rounded-full text-xs font-bold bg-surface-muted dark:bg-surface-muted text-accent-text-strong dark:text-accent hover:bg-accent-tint-hover dark:hover:bg-surface-hover transition-colors border border-line-strong dark:border-line-strong cursor-pointer"
          >
            {t('date.today', 'Today')}
          </button>

          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label={t('calendar.prevMonth', 'Previous Month')}
            className="min-w-11 min-h-11 inline-flex items-center justify-center p-1.5 rounded-xl bg-surface-muted dark:bg-surface-muted text-ink dark:text-ink hover:bg-surface-hover dark:hover:bg-surface-hover border border-line-strong dark:border-line-strong transition-colors cursor-pointer"
            title={t('calendar.prevMonth', 'Previous Month')}
          >
            <ChevronLeft className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleNextMonth}
            aria-label={t('calendar.nextMonth', 'Next Month')}
            className="min-w-11 min-h-11 inline-flex items-center justify-center p-1.5 rounded-xl bg-surface-muted dark:bg-surface-muted text-ink dark:text-ink hover:bg-surface-hover dark:hover:bg-surface-hover border border-line-strong dark:border-line-strong transition-colors cursor-pointer"
            title={t('calendar.nextMonth', 'Next Month')}
          >
            <ChevronRight className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Weekday Labels */}
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold text-ink-muted dark:text-ink-muted pb-1 border-b border-line/70 dark:border-line/70">
        {weekdays.map((day, idx) => (
          <div key={day} className="py-1" title={weekdaysTitles[idx]}>
            {day}
          </div>
        ))}
      </div>

      {/* Calendar Day Cells */}
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {calendarDays.map((calDay) => {
          const isSelected = calDay.dateStr === selectedDate;
          const meta = entriesByDate[calDay.dateStr];
          const hasEntries = Boolean(meta && meta.total > 0);
          const allTasksHandled = Boolean(meta && meta.tasks > 0 && meta.openTasks === 0);

          return (
            <button
              key={calDay.dateStr}
              type="button"
              aria-pressed={isSelected}
              aria-current={calDay.isToday ? 'date' : undefined}
              aria-label={formatDateDisplay(calDay.dateStr, { showDayOfWeek: true, includeYear: true, lang: language })}
              onClick={() => {
                soundEngine.playPop();
                onSelectDate(calDay.dateStr);
              }}
              className={`min-h-[46px] sm:min-h-[52px] p-1.5 rounded-2xl flex flex-col items-center justify-between transition-colors duration-150 ease-out relative border text-center ${
                isSelected
                  ? 'bg-accent text-accent-fg border-accent shadow-md font-bold z-10'
                  : calDay.isToday
                  ? 'bg-accent-tint dark:bg-accent-tint text-accent-text-strong dark:text-accent border-accent/60 font-bold'
                  : calDay.isCurrentMonth
                  ? 'bg-surface-raised dark:bg-surface text-ink dark:text-ink border-line dark:border-line hover:border-accent/50 hover:bg-canvas'
                  : 'bg-transparent text-ink-muted/40 dark:text-ink-muted/30 border-transparent hover:border-line dark:hover:border-line'
              }`}
            >
              {/* Day Number */}
              <div className="flex items-center justify-center gap-0.5 text-xs font-semibold">
                <span>{localizeDigits(isJalali && calDay.persianDayNumber ? calDay.persianDayNumber : calDay.dayNumber)}</span>
                {meta?.hasPriority && (
                  <Star className={`w-2.5 h-2.5 fill-current ${isSelected ? 'text-accent-fg' : 'text-warning'}`} aria-hidden="true" />
                )}
              </div>

              {/* Badges / Dots for Entries */}
              <div className="flex items-center justify-center gap-1 mt-0.5 w-full">
                {hasEntries ? (
                  <div className="flex items-center gap-0.5 flex-wrap justify-center">
                    {/* Tasks indicator */}
                    {meta.tasks > 0 && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isSelected
                            ? 'bg-accent-fg'
                            : allTasksHandled
                            ? 'bg-accent-text dark:bg-accent'
                            : 'bg-warning'
                        }`}
                        title={t('calendar.tasksDoneTooltip', '{done}/{total} tasks done')
                          .replace('{done}', localizeDigits(meta.completedTasks))
                          .replace('{total}', localizeDigits(meta.tasks))}
                      />
                    )}
                    {/* Events indicator */}
                    {meta.events > 0 && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isSelected ? 'bg-accent-fg' : 'bg-calendar-event'
                        }`}
                        title={t('calendar.eventsCountTooltip', '{count} event(s)').replace(
                          '{count}',
                          localizeDigits(meta.events)
                        )}
                      />
                    )}
                    {/* Notes indicator */}
                    {meta.notes > 0 && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isSelected ? 'bg-accent-fg' : 'bg-calendar-note'
                        }`}
                        title={t('calendar.notesCountTooltip', '{count} note(s)').replace(
                          '{count}',
                          localizeDigits(meta.notes)
                        )}
                      />
                    )}
                  </div>
                ) : (
                  <span className="w-1.5 h-1.5 opacity-0" />
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Legend & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line/70 dark:border-line/70 text-xs text-ink-muted dark:text-ink-muted">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-warning" aria-hidden="true" /> {t('calendar.legendPending', 'Pending Task')}
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-accent-text dark:bg-accent" aria-hidden="true" /> {t('calendar.legendComplete', 'Complete')}
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-calendar-event" aria-hidden="true" /> {t('calendar.legendEvent', 'Event')}
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-calendar-note" aria-hidden="true" /> {t('calendar.legendNote', 'Note')}
          </span>
        </div>

        <button
          onClick={() => {
            soundEngine.playPop();
            handleJumpToToday();
          }}
          className="text-accent-text dark:text-accent font-bold hover:underline"
        >
          {t('calendar.jumpToTodayWithDate', 'Jump to Today ({date})').replace(
            '{date}',
            formatDateDisplay(todayStr, { showDayOfWeek: false, includeYear: false, lang: language })
          )}
        </button>
      </div>

    </div>
  );
};

