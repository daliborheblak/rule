-- Fáze 1 – jádro: profil, pravidla, návyky, plnění, denní souhrn, série.
-- KONCEPT ke schválení. Místa označená "OTÁZKA" čekají na rozhodnutí.

create schema if not exists app;          -- interní funkce, klient je nevolá
revoke all on schema app from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Výčty
-- ---------------------------------------------------------------------------
create type public.habit_type as enum ('check', 'check_note', 'quantity');

-- OTÁZKA: 6 stavů z diagramu životního cyklu není v textu analýzy.
-- Návrh: planned (zvolený, čeká na odemčení) → learning → stable → mastered;
--        paused (pozastavený / odložený při výměně), archived (ukončený uživatelem).
create type public.habit_state as enum ('planned', 'learning', 'stable', 'mastered', 'paused', 'archived');

-- 'skipped' = den bez aktivního návyku (viz OTÁZKA v app.close_day)
create type public.day_status as enum ('done', 'frozen', 'missed', 'skipped');

-- ---------------------------------------------------------------------------
-- Pomocné funkce
-- ---------------------------------------------------------------------------
create function app.is_valid_timezone(tz text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from pg_catalog.pg_timezone_names where name = tz)
$$;

create function app.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- profile (v analýze "user"; "user" je v PostgreSQL rezervované slovo
-- a auth.users už existuje, proto profile 1:1 k auth.users)
-- ---------------------------------------------------------------------------
create table public.profile (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  email          text not null,
  timezone       text not null default 'Europe/Prague' check (app.is_valid_timezone(timezone)),
  day_start_hour smallint not null default 3 check (day_start_hour between 0 and 6),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create trigger profile_touch before update on public.profile
  for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------------
-- settings – pravidla hry. Řádek na uživatele, výchozí hodnoty = defaulty sloupců.
-- Uživatel je jen čte; ladí se v databázi. Platí od další uzávěrky.
-- Sloupce dalších fází (zmrazení, check-iny, notifikace) jsou tu už teď,
-- logika je používá až v příslušné fázi.
-- ---------------------------------------------------------------------------
create table public.settings (
  user_id                 uuid primary key references auth.users (id) on delete cascade,
  streak_ratio            numeric(3,2) not null default 0.50 check (streak_ratio > 0 and streak_ratio <= 1),
  backfill_days           smallint     not null default 1 check (backfill_days between 0 and 7),
  success_threshold       numeric(3,2) not null default 0.80,
  struggle_threshold      numeric(3,2) not null default 0.50,
  window_days             smallint     not null default 14,
  max_freezes             smallint     not null default 2,
  start_freezes           smallint     not null default 2,
  freeze_refill_days      smallint     not null default 7,
  checkin_retry_days      smallint     not null default 7,
  mastered_days           smallint     not null default 66,
  evening_summary_time    time         not null default '21:00',
  morning_notify_time     time         not null default '08:00',
  updated_at              timestamptz  not null default now()
);
create trigger settings_touch before update on public.settings
  for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------------
-- habit
-- ---------------------------------------------------------------------------
create table public.habit (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  library_habit_id uuid,                               -- FK na library_habit přidá fáze 3
  name             text not null check (char_length(btrim(name)) between 1 and 80),
  type             public.habit_type not null default 'check',
  state            public.habit_state not null default 'learning',
  trigger_text     text check (char_length(trigger_text) <= 120),
  reminder_time    time,                               -- používá fáze 2
  priority         smallint not null default 0,
  started_on       date,                               -- první den, kdy se počítá (nastaví trigger)
  shrunk_from      text check (char_length(shrunk_from) <= 80),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, user_id)                                 -- kvůli složenému FK z habit_log
);
create index habit_user_idx on public.habit (user_id);
create trigger habit_touch before update on public.habit
  for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------------
-- habit_period – OTÁZKA: tabulka navíc proti analýze.
-- Úsek, kdy byl návyk aktivní (počítá se do laťky a úspěšnosti).
-- Bez ní nejde po pozastavení a obnovení zpětně zjistit, které dny byl návyk aktivní.
-- Spravuje ji jen trigger na habit, klient ji čte.
-- active_to je exkluzivní: návyk je aktivní ve dnech active_from <= d < active_to.
-- ---------------------------------------------------------------------------
create table public.habit_period (
  id          bigint generated always as identity primary key,
  habit_id    uuid not null,
  user_id     uuid not null,
  active_from date not null,
  active_to   date,
  foreign key (habit_id, user_id) references public.habit (id, user_id) on delete cascade,
  check (active_to is null or active_to > active_from)
);
create unique index habit_period_one_open on public.habit_period (habit_id) where active_to is null;
create index habit_period_user_idx on public.habit_period (user_id, active_from);

-- ---------------------------------------------------------------------------
-- habit_log – jediný zdroj pravdy o plnění. Idempotentní klíč (habit_id, local_date).
-- "Vrátit" odškrtnutí = done = false (řádek se nemaže).
-- ---------------------------------------------------------------------------
create table public.habit_log (
  habit_id   uuid not null,
  user_id    uuid not null default auth.uid(),
  local_date date not null,
  done       boolean not null default true,
  note       text check (char_length(note) <= 500),
  quantity   numeric(10,2),                          -- backlog, zatím nepoužito
  logged_at  timestamptz not null default now(),     -- čas klepnutí na zařízení (offline fronta)
  primary key (habit_id, local_date),
  foreign key (habit_id, user_id) references public.habit (id, user_id) on delete cascade
);
create index habit_log_user_date_idx on public.habit_log (user_id, local_date);

-- ---------------------------------------------------------------------------
-- day_summary – vzniká při uzávěrce, při doplnění včerejška se přepočítá.
-- ---------------------------------------------------------------------------
create table public.day_summary (
  user_id        uuid not null references auth.users (id) on delete cascade,
  local_date     date not null,
  active_count   smallint not null,
  done_count     smallint not null,
  required_count smallint not null,
  status         public.day_status not null,
  closed_at      timestamptz not null default now(),
  primary key (user_id, local_date)
);

-- ---------------------------------------------------------------------------
-- streak – odvozená hodnota, kdykoli přepočitatelná z day_summary.
-- ---------------------------------------------------------------------------
create table public.streak (
  user_id           uuid primary key references auth.users (id) on delete cascade,
  current_length    integer not null default 0,
  longest_length    integer not null default 0,
  freezes_available smallint not null default 0,     -- plní fáze 2
  last_closed_date  date not null,                   -- poslední uzavřený den
  updated_at        timestamptz not null default now()
);
