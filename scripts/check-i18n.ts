import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUPPORTED_LOCALES } from '../src/locales/index.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCALES_DIR = path.resolve(__dirname, '../src/locales');
const SOURCE_LOCALE = 'en';

interface Issue {
  locale: string;
  category: string;
  detail: string;
}

/**
 * Finds duplicate top-level keys in a flat JSON object string before JSON.parse
 * silently overwrites earlier occurrences.
 */
function findDuplicateJsonKeys(raw: string): string[] {
  const seen = new Set<string>();
  const duplicates: string[] = [];
  const keyPattern = /^\s*"((?:\\.|[^"\\])*)"\s*:/gm;
  let match: RegExpExecArray | null;
  while ((match = keyPattern.exec(raw)) !== null) {
    const key = JSON.parse(`"${match[1]}"`) as string;
    if (seen.has(key)) {
      duplicates.push(key);
    } else {
      seen.add(key);
    }
  }
  return duplicates;
}

/**
 * Extracts unique `{placeholder}` variable names from a translation string.
 */
function extractPlaceholders(value: string): string[] {
  const matches = value.match(/\{[a-zA-Z0-9_]+\}/g) ?? [];
  return Array.from(new Set(matches)).sort();
}

function loadLocaleJson(filePath: string, locale: string, issues: Issue[]): Record<string, string> | null {
  let raw: string;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    issues.push({
      locale,
      category: 'read_error',
      detail: `Failed to read ${path.basename(filePath)}: ${(err as Error).message}`,
    });
    return null;
  }

  for (const dup of findDuplicateJsonKeys(raw)) {
    issues.push({
      locale,
      category: 'duplicate_key',
      detail: `Duplicate key "${dup}"`,
    });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    issues.push({
      locale,
      category: 'invalid_json',
      detail: `Invalid JSON: ${(err as Error).message}`,
    });
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    issues.push({
      locale,
      category: 'invalid_shape',
      detail: 'Locale file must contain a flat JSON object mapping keys to strings.',
    });
    return null;
  }

  const dict: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof value !== 'string') {
      issues.push({
        locale,
        category: 'non_string_value',
        detail: `Key "${key}" must be a string (got ${Array.isArray(value) ? 'array' : typeof value}).`,
      });
      continue;
    }
    dict[key] = value;
  }
  return dict;
}

function main(): void {
  const issues: Issue[] = [];
  const warnings: string[] = [];

  if (!fs.existsSync(LOCALES_DIR)) {
    console.error(`Locales directory not found: ${LOCALES_DIR}`);
    process.exit(1);
  }

  const jsonFiles = fs
    .readdirSync(LOCALES_DIR)
    .filter((name) => name.endsWith('.json'))
    .sort();

  const sourcePath = path.join(LOCALES_DIR, `${SOURCE_LOCALE}.json`);
  const sourceDict = loadLocaleJson(sourcePath, SOURCE_LOCALE, issues);
  if (!sourceDict) {
    console.error(`Could not load source locale "${SOURCE_LOCALE}.json".`);
    process.exit(1);
  }

  const sourceKeys = Object.keys(sourceDict);
  const sourceKeySet = new Set(sourceKeys);
  const discoveredLocales = new Set(jsonFiles.map((f) => f.slice(0, -'.json'.length)));
  const registeredLocales = new Set(SUPPORTED_LOCALES.map((loc) => loc.code));

  for (const code of registeredLocales) {
    if (!discoveredLocales.has(code)) {
      issues.push({
        locale: code,
        category: 'missing_file',
        detail: `Registered in SUPPORTED_LOCALES, but src/locales/${code}.json does not exist.`,
      });
    }
  }

  for (const code of discoveredLocales) {
    if (!registeredLocales.has(code)) {
      warnings.push(
        `src/locales/${code}.json exists but "${code}" is not registered in SUPPORTED_LOCALES (src/locales/index.ts).`
      );
    }
  }

  for (const key of sourceKeys) {
    if (sourceDict[key].trim() === '') {
      issues.push({
        locale: SOURCE_LOCALE,
        category: 'empty_value',
        detail: `Empty value for "${key}"`,
      });
    }
  }

  for (const fileName of jsonFiles) {
    const locale = fileName.slice(0, -'.json'.length);
    if (locale === SOURCE_LOCALE) continue;

    const dict = loadLocaleJson(path.join(LOCALES_DIR, fileName), locale, issues);
    if (!dict) continue;

    const localeKeys = Object.keys(dict);
    const localeKeySet = new Set(localeKeys);

    for (const key of sourceKeys) {
      if (!localeKeySet.has(key)) {
        issues.push({
          locale,
          category: 'missing_key',
          detail: `Missing key "${key}"`,
        });
        continue;
      }

      if (sourceDict[key].trim() !== '' && dict[key].trim() === '') {
        issues.push({
          locale,
          category: 'empty_value',
          detail: `Empty translation for "${key}"`,
        });
      }

      const expectedVars = extractPlaceholders(sourceDict[key]);
      const actualVars = extractPlaceholders(dict[key]);
      if (expectedVars.join(',') !== actualVars.join(',')) {
        issues.push({
          locale,
          category: 'placeholder_mismatch',
          detail: `Key "${key}" expects placeholders [${expectedVars.join(', ')}] but found [${actualVars.join(', ')}]`,
        });
      }
    }

    for (const key of localeKeys) {
      if (!sourceKeySet.has(key)) {
        issues.push({
          locale,
          category: 'extra_key',
          detail: `Extra key "${key}" not present in ${SOURCE_LOCALE}.json`,
        });
      }
    }
  }

  for (const warning of warnings) {
    console.warn(`Warning: ${warning}`);
  }

  if (issues.length > 0) {
    const grouped = new Map<string, Issue[]>();
    for (const issue of issues) {
      const list = grouped.get(issue.locale) ?? [];
      list.push(issue);
      grouped.set(issue.locale, list);
    }

    console.error(`\ni18n check failed with ${issues.length} issue(s):`);
    for (const [locale, list] of grouped.entries()) {
      console.error(`\n[${locale}] (${list.length} issue${list.length === 1 ? '' : 's'})`);
      for (const item of list) {
        console.error(`  - (${item.category}) ${item.detail}`);
      }
    }
    process.exit(1);
  }

  console.log(
    `i18n check passed: ${jsonFiles.length} locale file(s), ${sourceKeys.length} keys verified.`
  );
}

main();
