import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  getTodayKey,
  shiftDate,
  formatDateDisplay,
  getRelativeDayLabel,
} from '../../utils/dateUtils';
import { soundEngine } from '../../utils/audioSynth';
import { useI18n } from '../../utils/i18n';
import { MaterialExpressiveDatePicker } from './MaterialExpressiveDatePicker';

interface CompactDateStepperProps {
  value: string; // YYYY-MM-DD
  onChange: (newDate: string) => void;
  subtitle?: string; // Overrides relative day label (e.g. "Calendar View", "All Dates")
  showSteppers?: boolean; // Hide prev/next/today outside daily view
  pickerLabel?: string;
  prevAriaLabel?: string;
  nextAriaLabel?: string;
  jumpTodayLabel?: string;
  datePickerId?: string;
  prevButtonId?: string;
  nextButtonId?: string;
  jumpTodayId?: string;
}

export const CompactDateStepper: React.FC<CompactDateStepperProps> = ({
  value,
  onChange,
  subtitle,
  showSteppers = true,
  pickerLabel,
  prevAriaLabel,
  nextAriaLabel,
  jumpTodayLabel,
  datePickerId,
  prevButtonId,
  nextButtonId,
  jumpTodayId,
}) => {
  const { t, language } = useI18n();
  const todayStr = getTodayKey();
  const isToday = value === todayStr;

  const resolvedPrevLabel = prevAriaLabel ?? t('journal.prevDay', 'Previous Day');
  const resolvedNextLabel = nextAriaLabel ?? t('journal.nextDay', 'Next Day');
  const resolvedJumpLabel = jumpTodayLabel ?? t('journal.jumpToday', 'Today');
  const resolvedPickerLabel = pickerLabel ?? t('journal.targetDate', 'Select Date');
  const resolvedSubtitle = subtitle ?? getRelativeDayLabel(value, language);

  const handleStep = (delta: number) => {
    soundEngine.playPop();
    onChange(shiftDate(value, delta));
  };

  const handleJumpToday = () => {
    soundEngine.playPop();
    onChange(todayStr);
  };

  return (
    <div className="flex items-center gap-2 flex-wrap min-w-0">
      <div className="inline-flex items-center bg-canvas dark:bg-canvas p-1 rounded-2xl border border-line dark:border-line-strong">
        {showSteppers && (
          <button
            id={prevButtonId}
            type="button"
            onClick={() => handleStep(-1)}
            aria-label={resolvedPrevLabel}
            title={resolvedPrevLabel}
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-2 rounded-xl text-ink dark:text-ink hover:bg-surface-raised dark:hover:bg-surface-muted transition-colors cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
          </button>
        )}

        <MaterialExpressiveDatePicker
          id={datePickerId}
          value={value}
          onChange={onChange}
          label={resolvedPickerLabel}
          renderTrigger={({ onClick, id }) => (
            <button
              id={id}
              type="button"
              onClick={onClick}
              aria-label={resolvedPickerLabel}
              title={resolvedPickerLabel}
              className="group min-w-[116px] sm:min-w-[144px] min-h-[44px] px-1.5 sm:px-3 py-1 rounded-xl text-center flex flex-col items-center justify-center hover:bg-surface-raised dark:hover:bg-surface-muted transition-colors cursor-pointer"
            >
              <span className="text-xs font-bold uppercase tracking-wider rtl:normal-case rtl:tracking-normal text-ink-muted dark:text-ink-muted group-hover:text-accent-text dark:group-hover:text-accent transition-colors leading-tight">
                {resolvedSubtitle}
              </span>
              <span className="font-display font-bold text-sm text-ink dark:text-ink whitespace-nowrap leading-tight mt-0.5">
                {formatDateDisplay(value, { showDayOfWeek: false, includeYear: true, lang: language })}
              </span>
            </button>
          )}
        />

        {showSteppers && (
          <button
            id={nextButtonId}
            type="button"
            onClick={() => handleStep(1)}
            aria-label={resolvedNextLabel}
            title={resolvedNextLabel}
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-2 rounded-xl text-ink dark:text-ink hover:bg-surface-raised dark:hover:bg-surface-muted transition-colors cursor-pointer shrink-0"
          >
            <ChevronRight className="w-4 h-4 rtl:rotate-180" aria-hidden="true" />
          </button>
        )}
      </div>

      {showSteppers && !isToday && (
        <button
          id={jumpTodayId}
          type="button"
          onClick={handleJumpToday}
          className="min-h-[44px] px-3 py-2 rounded-xl bg-canvas dark:bg-canvas text-xs font-bold text-accent-text dark:text-accent border border-line dark:border-line-strong hover:bg-accent-tint-hover transition-colors cursor-pointer whitespace-nowrap"
        >
          {resolvedJumpLabel}
        </button>
      )}
    </div>
  );
};
