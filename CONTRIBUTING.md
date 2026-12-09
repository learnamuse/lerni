# Contributing to Lerni Localizations

Thank you for helping make **Lerni** accessible in more languages! Every interface string for a language lives in a **single flat JSON file** under `src/locales/`, so native speakers and translators can contribute without touching React or TypeScript code.

---

## Improving an Existing Translation

1. Open the JSON file for your language in `src/locales/`:
   - `src/locales/en.json` — English (source reference)
   - `src/locales/fa.json` — Persian (فارسی)
2. Edit the translated string values directly in that single file.
3. **Important rules:**
   - **Do not rename or delete JSON keys.** Every key must remain identical to `src/locales/en.json`.
   - **Keep `{placeholder}` tokens intact.** Variables inside curly braces such as `{count}`, `{date}`, `{mins}`, `{name}`, `{task}`, or `{model}` are substituted dynamically at runtime—preserve their exact spelling, even when you move them to fit natural grammar in your language.
   - **Keep JSON valid.** Avoid trailing commas and escape double quotes (`\"`) inside values if needed.
4. Test your changes locally (see [Verifying Your Changes](#verifying-your-changes)) and open a pull request.

---

## Adding a New Language

Adding a brand-new language takes three simple steps:

### 1. Create the translation file

Copy `src/locales/en.json` to `src/locales/<code>.json` (for example, `src/locales/es.json`, `src/locales/fr.json`, `src/locales/de.json`, or `src/locales/ar.json`), and translate the string values into your language.

> Missing keys automatically fall back to English at runtime, though full parity with `en.json` is strongly recommended.

### 2. Register the language in `src/locales/index.ts`

Open `src/locales/index.ts` and:
1. Import your JSON file at the top of the file:
   ```ts
   import es from './es.json';
   ```
2. Add an entry to `SUPPORTED_LOCALES`:
   ```ts
   {
     code: 'es',
     nativeName: 'Español',
     englishName: 'Spanish',
     dir: 'ltr',
     directionLabel: 'Left-to-Right (LTR)',
     bcp47: 'es-ES',
     speechLang: 'es-ES',
     calendar: 'gregorian',
     numeralSystem: 'latin',
     weekStartDay: 1,
     weekdayDays: [1, 2, 3, 4, 5],
     weekendDays: [0, 6],
     commaSeparator: ', ',
   }
   ```
3. Add your dictionary to `TRANSLATIONS`:
   ```ts
   export const TRANSLATIONS: Record<string, TranslationDictionary> = {
     en,
     fa,
     es,
   };
   ```

The Settings language selector renders options directly from `SUPPORTED_LOCALES`, and `Language` in `src/types.ts` accepts any registered locale code—no component edits are required.

### `LocaleMeta` Field Reference

| Field | Description |
| --- | --- |
| `code` | Locale identifier matching `src/locales/<code>.json` (e.g., `'en'`, `'fa'`, `'es'`). |
| `nativeName` | Language name written in its own script, shown in Settings (e.g., `'Español'`). |
| `englishName` | Language name in English, used for reference and AI prompts (e.g., `'Spanish'`). |
| `dir` | Text direction of the UI (`'ltr'` or `'rtl'`). |
| `directionLabel` | Direction subtitle shown under `nativeName` in Settings (e.g., `'Left-to-Right (LTR)'`). |
| `bcp47` | BCP 47 tag for browser `Intl` date/time formatting (e.g., `'es-ES'`). |
| `speechLang` | Speech recognition tag for voice dictation (e.g., `'es-ES'`). |
| `calendar` | Calendar system used by date pickers and date displays (`'gregorian'` or `'jalali'`). |
| `numeralSystem` | Digit glyphs rendered in timers, dates, and counters (`'latin'` or `'persian'`). |
| `weekStartDay` | First day of the week in calendars and habit pickers (`0` = Sunday, `1` = Monday, `6` = Saturday). |
| `weekdayDays` | Standard workweek days using JS `Date.getDay()` indices (`0` = Sun … `6` = Sat). |
| `weekendDays` | Standard weekend days using JS `Date.getDay()` indices (`0` = Sun … `6` = Sat). |
| `commaSeparator` | Separator used when joining short items (e.g., `', '` or `'، '`). |

---

## Verifying Your Changes

Before submitting a pull request, run typechecking and a production build from the project root:

```bash
npm run lint
npm run build
```

You can also run a quick Node check to verify JSON syntax, key parity with `en.json`, and matching `{placeholder}` variables across all locale files:

```bash
node -e '
const fs = require("fs");
const path = require("path");
const dir = "src/locales";
const en = JSON.parse(fs.readFileSync(path.join(dir, "en.json"), "utf8"));
const enKeys = Object.keys(en);
const getVars = (s) => (s.match(/\{[a-zA-Z0-9_]+\}/g) || []).sort().join(",");
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "en.json")) {
  const dict = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
  const missing = enKeys.filter((k) => !(k in dict));
  const extra = Object.keys(dict).filter((k) => !(k in en));
  const mismatched = enKeys.filter((k) => k in dict && getVars(en[k]) !== getVars(dict[k]));
  console.log(file, { missing: missing.length, extra: extra.length, mismatched });
  if (missing.length || extra.length || mismatched.length) process.exitCode = 1;
}
'
```
