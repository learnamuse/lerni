# Lerni Agent Guidelines

Lerni is an offline-first React + TypeScript + Vite productivity app. Local data works without login. Supabase cloud sync is optional.

Read the relevant code before editing. Do not revert or overwrite unrelated work.

## Supabase Boundaries

- Keep all Supabase/client access inside:
  - `src/lib/supabase.ts`
  - `src/services/`
  - `src/sync/`
  - `src/types/` (including sync types)
- Do not import `@supabase/supabase-js` or access Supabase directly from UI components, pages, or unrelated utilities.
- UI components should use existing hooks/controllers such as `useAuth` and `useSync`.
- Do not log, print, expose, or commit secrets, session tokens, access tokens, API keys, or `.env.local` values.
- Never use or request a Supabase service-role key in client code.
- Do not weaken, remove, or bypass Supabase Auth, RLS, or session checks.
- Do not change the linked Supabase project, schema, RLS policies, functions, triggers, or data unless the task explicitly requires it.
- Any database change requires:
  1. A read-only dry run first.
  2. A plain-English explanation of the exact impact.
  3. Explicit user approval before applying it.
- Never run destructive database operations.
- Create migration files under `supabase/migrations` only when requested. Do not push or apply migrations to production without explicit approval.
- Do not run remote Supabase commands unless the task requires it and the user approves.

## Sync Contract

- Sync is manual only. Do not add automatic sync, background polling, visibility-change sync, reconnect sync, or startup sync.
- Preserve:
  - Per-user local-cache isolation.
  - Soft-delete handling.
  - Server-controlled `updated_at`.
  - Conflict/merge behavior in `src/sync/merge.ts`.
- Never sync device-local AI configuration or secrets. `LOCAL_ONLY_PREFS_KEYS` in `src/sync/localCache.ts` must continue to exclude AI provider, API keys, model, base URL, and custom endpoint settings.
- Preserve legacy habit streak sanitization in `src/utils/storage.ts` and `src/sync/localCache.ts`.
- If changing sync or storage behavior, update `scripts/check-sync.ts` and run `npm run test:sync`.

## Product Behavior to Preserve

- Habit streaks were removed completely. Do not reintroduce `streakCount`. Keep `totalCompletions` / “Total wins”.
- Settings preference changes are draft-only until Save; Cancel discards them. Do not reintroduce immediate `onUpdatePrefs` writes from individual controls. Basic → Advanced AI setup migration must keep working.
- Focus timer uses wall-clock anchors and persists across remounts and reloads.
- Planner async generation guards against stale date and plan results.
- Habit AI fallback handlers read fresh habits via `habitsRef`.
- Tapping the “Local only” sync button opens Settings → Account & Sync on desktop and mobile.
- All other existing manual-sync status behavior stays intact.

## Implementation and Verification

- Use existing project patterns and components. Avoid new dependencies unless clearly necessary.
- Keep English and Persian RTL locale strings in sync:
  - `src/locales/en.json`
  - `src/locales/fa.json`
- Preserve accessibility, keyboard behavior, and touch targets.
- Before editing, identify callers, tests, fixtures, config, and exports affected by the change.
- Run these checks for code changes:
  - `npm run lint`
  - `npm run test:sync`
  - `npm run build`
  - `git diff --check`
- Manually verify UI changes in a browser when practical. State what was not tested.
- Do not commit or push unless explicitly asked.
- If a task touches Supabase boundaries, sync semantics, auth, or remote data, explain the planned changes and ask before making risky changes.
- Before coding, state which files or areas you expect to touch and whether the change affects Supabase, auth, sync, local storage, or AI provider configuration.
