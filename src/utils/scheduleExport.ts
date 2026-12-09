import { DayPlan, Language, ScheduleBlock } from '../types';
import { formatDateDisplay } from './dateUtils';
import { DEFAULT_LOCALE, formatMinutes, localizeDigits, translate } from './i18n';

export interface ScheduleExportResult {
  filename: string;
  content: string;
}

const pad = (n: number): string => String(n).padStart(2, '0');

const formatEnergyText = (energy: string, lang: Language): string => {
  switch (energy) {
    case 'high':
      return translate(lang, 'scheduleExport.energyHigh', 'HIGH ENERGY (Deep Focus)');
    case 'medium':
      return translate(lang, 'scheduleExport.energyMedium', 'MEDIUM ENERGY (Steady Flow)');
    case 'low':
      return translate(lang, 'scheduleExport.energyLow', 'LOW ENERGY (Low Demand)');
    default:
      return translate(lang, 'scheduleExport.energyBalanced', 'BALANCED');
  }
};

const formatBlockType = (
  type: ScheduleBlock['type'],
  isBreak: boolean | undefined,
  lang: Language
): string => {
  if (isBreak || type === 'break' || type === 'micro_reset') {
    return translate(lang, 'scheduleExport.typeBreak', 'REST / BREAK');
  }
  switch (type) {
    case 'task':
      return translate(lang, 'scheduleExport.typeTask', 'TASK');
    case 'event':
      return translate(lang, 'scheduleExport.typeEvent', 'EVENT');
    case 'habit':
      return translate(lang, 'scheduleExport.typeHabit', 'HABIT');
    default:
      return translate(lang, 'scheduleExport.typeActivity', 'ACTIVITY');
  }
};

export const generateScheduleText = (
  plan: DayPlan,
  lang: Language = DEFAULT_LOCALE
): ScheduleExportResult => {
  const now = new Date();
  const hours = pad(now.getHours());
  const minutes = pad(now.getMinutes());
  const seconds = pad(now.getSeconds());
  const exportTimestamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${hours}:${minutes}:${seconds}`;

  const planDateFormatted = formatDateDisplay(plan.date, {
    showDayOfWeek: true,
    includeYear: true,
    lang,
  });
  const filename = `lerni_schedule_${plan.date}_${hours}-${minutes}-${seconds}.txt`;

  const divider = '='.repeat(78);
  const thinDivider = '-'.repeat(78);

  const lines: string[] = [];

  lines.push(divider);
  lines.push(`  ${translate(lang, 'scheduleExport.headerTitle', 'LERNI COMPANION - DAILY ENERGY & FOCUS SCHEDULE')}`);
  lines.push(divider);
  lines.push(
    translate(lang, 'scheduleExport.planDateLabel', 'Plan Date: {date} [{iso}]')
      .replace('{date}', planDateFormatted)
      .replace('{iso}', plan.date)
  );
  lines.push(
    translate(lang, 'scheduleExport.exportedAtLabel', 'Exported At: {timestamp}')
      .replace('{timestamp}', exportTimestamp)
  );
  lines.push(
    translate(lang, 'scheduleExport.totalFocusLabel', 'Total Focus Time: {duration}')
      .replace('{duration}', formatMinutes(plan.totalFocusMinutes, lang))
  );
  lines.push(
    translate(lang, 'scheduleExport.totalBreakLabel', 'Total Restorative Breaks: {duration}')
      .replace('{duration}', formatMinutes(plan.totalBreakMinutes, lang))
  );
  lines.push(thinDivider);

  if (plan.summary) {
    lines.push('');
    lines.push(translate(lang, 'scheduleExport.dailySummaryHeading', 'DAILY SUMMARY & STRATEGY:'));
    lines.push(plan.summary);
    lines.push(thinDivider);
  }

  if (plan.predictedEnergyRhythm) {
    lines.push('');
    lines.push(translate(lang, 'scheduleExport.energyRhythmHeading', 'PREDICTED ENERGY RHYTHM:'));
    lines.push(
      `  • ${translate(lang, 'scheduleExport.morningLabel', 'Morning')}: ${formatEnergyText(plan.predictedEnergyRhythm.morning, lang)}`
    );
    lines.push(
      `  • ${translate(lang, 'scheduleExport.afternoonLabel', 'Afternoon')}: ${formatEnergyText(plan.predictedEnergyRhythm.afternoon, lang)}`
    );
    lines.push(
      `  • ${translate(lang, 'scheduleExport.eveningLabel', 'Evening')}: ${formatEnergyText(plan.predictedEnergyRhythm.evening, lang)}`
    );
    if (plan.predictedEnergyRhythm.rhythmNote) {
      lines.push(
        `  • ${translate(lang, 'scheduleExport.rhythmGuideLabel', 'Rhythm Guide: {note}').replace('{note}', plan.predictedEnergyRhythm.rhythmNote)}`
      );
    }
    lines.push(thinDivider);
  }

  lines.push('');
  lines.push(divider);
  lines.push(`  ${translate(lang, 'scheduleExport.timelineHeading', 'DAILY TIMELINE & ACTION BLOCKS')}`);
  lines.push(divider);
  lines.push('');

  plan.scheduleBlocks.forEach((block, idx) => {
    const isBreak = block.isBreak || block.type === 'break' || block.type === 'micro_reset';
    const duration = formatMinutes(block.durationMinutes, lang);
    const typeLabel = formatBlockType(block.type, isBreak, lang);
    const energyLabel = formatEnergyText(block.energyDemand, lang);
    const checkMark = block.completed ? '[✓]' : '[ ]';

    lines.push(
      `[${localizeDigits(block.startTime, lang)} - ${localizeDigits(block.endTime, lang)}]  (${duration})  |  ${typeLabel}  |  ${energyLabel}`
    );
    lines.push(`  ${checkMark} ${block.title}`);

    if (block.executiveRationale) {
      lines.push(
        `    ${translate(lang, 'scheduleExport.strategyLabel', 'Strategy / Why: {text}').replace('{text}', block.executiveRationale)}`
      );
    }

    if (block.microStarterSteps && block.microStarterSteps.length > 0) {
      lines.push(`    ${translate(lang, 'scheduleExport.starterStepsLabel', 'Starter Micro-Steps:')}`);
      block.microStarterSteps.forEach((step, stepIdx) => {
        lines.push(`      [ ] ${stepIdx + 1}. ${step}`);
      });
    }

    if (idx < plan.scheduleBlocks.length - 1) {
      lines.push('');
      lines.push(thinDivider);
      lines.push('');
    }
  });

  if (plan.pacingAdvice && plan.pacingAdvice.length > 0) {
    lines.push('');
    lines.push(divider);
    lines.push(`  ${translate(lang, 'scheduleExport.pacingHeading', 'PACING ADVICE & SENSORY REMINDERS')}`);
    lines.push(divider);
    plan.pacingAdvice.forEach((advice, aIdx) => {
      lines.push(`  ${aIdx + 1}. ${advice}`);
    });
  }

  lines.push('');
  lines.push(divider);
  lines.push(`  ${translate(lang, 'scheduleExport.footerNote', 'Generated with Lerni - Gentle, Neuroinclusive Companion')}`);
  lines.push(divider);

  return {
    filename,
    content: lines.join('\n') + '\n',
  };
};

export const downloadScheduleAsText = (plan: DayPlan, lang: Language = DEFAULT_LOCALE): string => {
  const { filename, content } = generateScheduleText(plan, lang);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return filename;
};
