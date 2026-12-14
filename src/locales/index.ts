// English is bundled: it is the fallback for every missing key and the source of TranslationKey.
// Other locales are separate chunks loaded on demand (see loadLocale), so a user only downloads
// the dictionary they use.
import en from './en.json';
import type { Language } from '../types';

export interface LocaleMeta {
  /** Locale identifier matching the JSON filename in `src/locales/<code>.json`. */
  code: Language;
  /** Language name in its own script (e.g., "English", "فارسی (Persian)", "Español"). */
  nativeName: string;
  /** English name for reference and AI prompts (e.g., "English", "Persian", "Spanish"). */
  englishName: string;
  /** Text direction of the interface. */
  dir: 'ltr' | 'rtl';
  /** Human-readable direction label shown under the language button in Settings. */
  directionLabel: string;
  /** BCP 47 tag for browser date/number formatting (e.g., "en-US", "fa-IR"). */
  bcp47: string;
  /** Speech recognition locale tag for voice dictation (e.g., "en-US", "fa-IR"). */
  speechLang: string;
  /** Calendar system used by date pickers and displays. */
  calendar: 'gregorian' | 'jalali';
  /** Digit glyphs rendered in timers, dates, and counters. */
  numeralSystem: 'latin' | 'persian';
  /** First day of the week in calendars and habit pickers (0 = Sunday, 6 = Saturday). */
  weekStartDay: 0 | 1 | 6;
  /** Standard workweek days (JS Date.getDay(): 0 = Sun ... 6 = Sat). */
  weekdayDays: number[];
  /** Standard weekend days (JS Date.getDay(): 0 = Sun ... 6 = Sat). */
  weekendDays: number[];
  /** List separator used when joining short items (e.g., ", " or "، "). */
  commaSeparator: string;
}

export type TranslationKey = keyof typeof en;
export type TranslationDictionary = Record<string, string>;

export const DEFAULT_LOCALE: Language = 'en';

/**
 * Contributor Registry
 * --------------------
 * To add a new language:
 *   1. Copy `src/locales/en.json` to `src/locales/<code>.json` and translate the values.
 *   2. Add an entry to `SUPPORTED_LOCALES` and a loader to `LOCALE_LOADERS` below.
 */
export const SUPPORTED_LOCALES: LocaleMeta[] = [
  {
    code: 'en',
    nativeName: 'English',
    englishName: 'English',
    dir: 'ltr',
    directionLabel: 'Left-to-Right (LTR)',
    bcp47: 'en-US',
    speechLang: 'en-US',
    calendar: 'gregorian',
    numeralSystem: 'latin',
    weekStartDay: 0,
    weekdayDays: [1, 2, 3, 4, 5],
    weekendDays: [0, 6],
    commaSeparator: ', ',
  },
  {
    code: 'fa',
    nativeName: 'فارسی (Persian)',
    englishName: 'Persian',
    dir: 'rtl',
    directionLabel: 'راست‌به‌چپ (RTL)',
    bcp47: 'fa-IR',
    speechLang: 'fa-IR',
    calendar: 'jalali',
    numeralSystem: 'persian',
    weekStartDay: 6,
    weekdayDays: [6, 0, 1, 2, 3],
    weekendDays: [4, 5],
    commaSeparator: '، ',
  },
];

/** Loaded dictionaries. Starts with English only; loadLocale() adds the others. */
export const TRANSLATIONS: Record<string, TranslationDictionary> = {
  en,
};

const LOCALE_LOADERS: Record<string, () => Promise<{ default: TranslationDictionary }>> = {
  fa: () => import('./fa.json'),
};

const pendingLoads: Record<string, Promise<void>> = {};

export const isLocaleLoaded = (lang?: string): boolean =>
  !!lang && Object.prototype.hasOwnProperty.call(TRANSLATIONS, lang);

/**
 * Loads a locale's dictionary into TRANSLATIONS. Resolves (never rejects) once it is available,
 * or immediately if it is already loaded or unknown; on a network failure the UI falls back to
 * English and a later call retries.
 */
export const loadLocale = (lang?: string): Promise<void> => {
  if (!lang || isLocaleLoaded(lang) || !LOCALE_LOADERS[lang]) return Promise.resolve();
  if (!pendingLoads[lang]) {
    pendingLoads[lang] = LOCALE_LOADERS[lang]()
      .then((mod) => {
        TRANSLATIONS[lang] = mod.default;
      })
      .catch(() => {})
      .finally(() => {
        delete pendingLoads[lang];
      });
  }
  return pendingLoads[lang];
};

const LOCALE_META_MAP: Record<string, LocaleMeta> = Object.fromEntries(
  SUPPORTED_LOCALES.map((locale) => [locale.code, locale])
);

export const isSupportedLocale = (lang: unknown): lang is string => {
  return typeof lang === 'string' && Object.prototype.hasOwnProperty.call(LOCALE_META_MAP, lang);
};

export const getLocaleMeta = (lang?: Language): LocaleMeta => {
  if (lang && LOCALE_META_MAP[lang]) {
    return LOCALE_META_MAP[lang];
  }
  return LOCALE_META_MAP[DEFAULT_LOCALE];
};

export const isRTL = (lang?: Language): boolean => {
  return getLocaleMeta(lang).dir === 'rtl';
};

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export const toPersianDigits = (value: number | string): string => {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[0-9]/g, (digit) => PERSIAN_DIGITS[Number(digit)]);
};

export const localizeDigits = (value: number | string, lang?: Language): string => {
  if (value === null || value === undefined) return '';
  const meta = getLocaleMeta(lang);
  const str = String(value);
  if (meta.numeralSystem === 'persian') {
    return toPersianDigits(str);
  }
  return str;
};

export const translate = (
  lang: Language | undefined,
  key: TranslationKey | string,
  fallback?: string
): string => {
  const dict = (lang && TRANSLATIONS[lang]) || TRANSLATIONS[DEFAULT_LOCALE];
  const value = dict[key] ?? TRANSLATIONS[DEFAULT_LOCALE][key];
  if (value !== undefined) return value;
  return fallback ?? String(key);
};
