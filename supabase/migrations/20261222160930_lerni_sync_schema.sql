-- Lerni sync schema: one row per synced entity, owned by auth.uid().
-- Deletes are soft (deleted_at) so every device can observe them. updated_at is always
-- set by the server trigger, never trusted from the client.

create or replace function public.set_lerni_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.set_lerni_updated_at() from public, anon, authenticated;

create table public.habits (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

create table public.journal_entries (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  date text,
  type text,
  status text,
  is_priority boolean not null default false,
  content text,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

create table public.focus_sessions (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

create table public.space_items (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

create table public.time_tasks (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

create table public.time_logs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

create table public.day_plans (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

create table public.brain_dump_items (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

create table public.user_settings (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

-- Per-table indexes, updated_at triggers, strict RLS, and explicit grants
-- (this project has auto-grant for new tables turned off).
do $$
declare
  tbl text;
  tables text[] := array[
    'habits',
    'journal_entries',
    'focus_sessions',
    'space_items',
    'time_tasks',
    'time_logs',
    'day_plans',
    'brain_dump_items',
    'user_settings'
  ];
begin
  foreach tbl in array tables loop
    execute format(
      'create index %I on public.%I (user_id, updated_at)',
      tbl || '_user_updated_idx',
      tbl
    );

    execute format(
      'create trigger %I before insert or update on public.%I for each row execute function public.set_lerni_updated_at()',
      tbl || '_set_updated_at',
      tbl
    );

    execute format('alter table public.%I enable row level security', tbl);
    execute format(
      'alter table public.%I add constraint %I check (jsonb_typeof(data) = ''object'')',
      tbl,
      tbl || '_data_object'
    );
    execute format('revoke all on table public.%I from public, anon', tbl);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', tbl);

    execute format(
      'create policy %I on public.%I for select to authenticated using (auth.uid() = user_id)',
      tbl || '__select_own',
      tbl
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (auth.uid() = user_id)',
      tbl || '_insert_own',
      tbl
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)',
      tbl || '_update_own',
      tbl
    );
    execute format(
      'create policy %I on public.%I for delete to authenticated using (auth.uid() = user_id)',
      tbl || '_delete_own',
      tbl
    );
  end loop;
end
$$;
