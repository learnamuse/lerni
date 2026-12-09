import React, { createContext, useContext } from 'react';
import type { Language } from '../types';
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  TRANSLATIONS,
  getLocaleMeta,
  isSupportedLocale,
  isRTL,
  toPersianDigits,
  localizeDigits,
  translate,
  type LocaleMeta,
  type TranslationKey,
  type TranslationDictionary,
} from '../locales';

export {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  TRANSLATIONS,
  TRANSLATIONS as translations,
  getLocaleMeta,
  isSupportedLocale,
  isRTL,
  toPersianDigits,
  localizeDigits,
  translate,
  type LocaleMeta,
  type TranslationKey,
  type TranslationDictionary,
};

const DEFAULT_PRESET_TRANSLATION_KEYS: Record<
  string,
  { labelKey: string; descKey: string; defaultEnLabel: string; defaultEnDesc: string }
> = {
  sprint_5: {
    labelKey: 'focus.modeSprint',
    descKey: 'focus.modeSprintDesc',
    defaultEnLabel: 'Dopamine Sprint',
    defaultEnDesc: '5 min burst',
  },
  burst_15: {
    labelKey: 'focus.modeBurst',
    descKey: 'focus.modeBurstDesc',
    defaultEnLabel: 'Focus Burst',
    defaultEnDesc: '15 min micro-task',
  },
  pomodoro_25: {
    labelKey: 'focus.modePomodoro',
    descKey: 'focus.modePomodoroDesc',
    defaultEnLabel: 'Pomodoro',
    defaultEnDesc: '25 min focus',
  },
  deep_45: {
    labelKey: 'focus.modeDeep',
    descKey: 'focus.modeDeepDesc',
    defaultEnLabel: 'Deep Immersion',
    defaultEnDesc: '45 min sustained flow',
  },
  flowmodoro: {
    labelKey: 'focus.modeFlow',
    descKey: 'focus.modeFlowDesc',
    defaultEnLabel: 'Flowmodoro',
    defaultEnDesc: 'Open hyperfocus count-up',
  },
  custom: {
    labelKey: 'focus.modeCustom',
    descKey: 'focus.modeCustomDesc',
    defaultEnLabel: 'Custom',
    defaultEnDesc: 'Set custom duration',
  },
};

export const getLocalizedFocusPreset = (
  preset: { id: string; label: string; desc?: string },
  lang: Language = DEFAULT_LOCALE
): { label: string; desc: string } => {
  const meta = DEFAULT_PRESET_TRANSLATION_KEYS[preset.id];
  if (!meta) {
    return {
      label: preset.label,
      desc: preset.desc || '',
    };
  }

  const allDefaultLabels = SUPPORTED_LOCALES.map(
    (loc) => TRANSLATIONS[loc.code]?.[meta.labelKey]
  ).filter(Boolean);
  const allDefaultDescs = SUPPORTED_LOCALES.map(
    (loc) => TRANSLATIONS[loc.code]?.[meta.descKey]
  ).filter(Boolean);

  const isDefaultLabel =
    preset.label === meta.defaultEnLabel || allDefaultLabels.includes(preset.label);
  const isDefaultDesc =
    !preset.desc ||
    preset.desc === meta.defaultEnDesc ||
    allDefaultDescs.includes(preset.desc);

  return {
    label: isDefaultLabel
      ? translate(lang, meta.labelKey, preset.label)
      : preset.label,
    desc: isDefaultDesc
      ? translate(lang, meta.descKey, preset.desc || '')
      : preset.desc || '',
  };
};

export const formatMinutes = (
  mins: number,
  lang: Language = DEFAULT_LOCALE
): string => {
  const meta = getLocaleMeta(lang);
  const numStr = localizeDigits(mins, lang);
  if (meta.numeralSystem === 'persian') {
    return `${numStr} ${translate(lang, 'habits.mins', 'min')}`;
  }
  return `${numStr}${translate(lang, 'focus.minsShort', 'm')}`;
};

export const getEnergyLabel = (
  level?: string,
  lang: Language = DEFAULT_LOCALE
): string => {
  if (!level) return '';
  if (level === 'low') return translate(lang, 'energy.low', 'Low');
  if (level === 'high') return translate(lang, 'energy.high', 'High');
  return translate(lang, 'energy.medium', 'Medium');
};

export interface WeekDayOption {
  day: number;
  short: string;
  full: string;
}

const ENGLISH_SHORT_DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const ENGLISH_FULL_DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const getWeekDayOptions = (
  lang: Language = DEFAULT_LOCALE
): WeekDayOption[] => {
  const startDay = getLocaleMeta(lang).weekStartDay;
  const options: WeekDayOption[] = [];
  for (let offset = 0; offset < 7; offset++) {
    const day = (startDay + offset) % 7;
    options.push({
      day,
      short: translate(lang, `habits.dayShort${day}`, ENGLISH_SHORT_DAYS[day]),
      full: translate(lang, `habits.dayFull${day}`, ENGLISH_FULL_DAYS[day]),
    });
  }
  return options;
};

export const getWeekdayPresetDays = (
  lang: Language = DEFAULT_LOCALE
): number[] => {
  return [...getLocaleMeta(lang).weekdayDays];
};

export const getWeekendPresetDays = (
  lang: Language = DEFAULT_LOCALE
): number[] => {
  return [...getLocaleMeta(lang).weekendDays];
};

export const isSameDaySet = (a: number[], b: number[]): boolean => {
  return a.length === b.length && b.every((d) => a.includes(d));
};

export const formatHabitDaysLabel = (
  activeDays?: number[],
  lang: Language = DEFAULT_LOCALE
): string | null => {
  if (!activeDays || activeDays.length === 0 || activeDays.length === 7) {
    return null;
  }
  const meta = getLocaleMeta(lang);
  if (isSameDaySet(activeDays, meta.weekdayDays)) {
    return translate(lang, 'habits.weekdays', 'Weekdays');
  }
  if (isSameDaySet(activeDays, meta.weekendDays)) {
    return translate(lang, 'habits.weekends', 'Weekends');
  }

  return getWeekDayOptions(lang)
    .filter((d) => activeDays.includes(d.day))
    .map((d) => d.short)
    .join(meta.commaSeparator);
};

interface I18nContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: TranslationKey | string, fallback?: string) => string;
  isRtl: boolean;
  localeMeta: LocaleMeta;
  localizeDigits: (value: number | string) => string;
  formatNumber: (value: number | string) => string;
}

const DEFAULT_META = getLocaleMeta(DEFAULT_LOCALE);

const I18nContext = createContext<I18nContextType>({
  language: DEFAULT_LOCALE,
  setLanguage: () => {},
  t: (key, fallback) => translate(DEFAULT_LOCALE, key, fallback),
  isRtl: DEFAULT_META.dir === 'rtl',
  localeMeta: DEFAULT_META,
  localizeDigits: (value) => localizeDigits(value, DEFAULT_LOCALE),
  formatNumber: (value) => localizeDigits(value, DEFAULT_LOCALE),
});

export const I18nProvider: React.FC<{
  language: Language;
  onLanguageChange: (lang: Language) => void;
  children: React.ReactNode;
}> = ({ language, onLanguageChange, children }) => {
  const safeLanguage = isSupportedLocale(language) ? language : DEFAULT_LOCALE;
  const localeMeta = getLocaleMeta(safeLanguage);
  const isRtl = localeMeta.dir === 'rtl';

  const t = (key: TranslationKey | string, fallback?: string): string => {
    return translate(safeLanguage, key, fallback);
  };

  const formatNum = (value: number | string): string => {
    return localizeDigits(value, safeLanguage);
  };

  return (
    <I18nContext.Provider
      value={{
        language: safeLanguage,
        setLanguage: onLanguageChange,
        t,
        isRtl,
        localeMeta,
        localizeDigits: formatNum,
        formatNumber: formatNum,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
};

export const useI18n = () => {
  return useContext(I18nContext);
};
