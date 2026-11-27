-- Fáze 1 – přístupová práva (RLS) a plánovač. KONCEPT ke schválení.
-- Zásada: klient čte vše svoje; zapisuje jen habit, habit_log a vybraná pole profilu.
-- day_summary, streak, habit_period a settings mění jen server.

alter table public.profile      enable row level security;
alter table public.settings     enable row level security;
alter table public.habit        enable row level security;
alter table public.habit_period enable row level security;
alter table public.habit_log    enable row level security;
alter table public.day_summary  enable row level security;
alter table public.streak       enable row level security;

revoke all on public.profile, public.settings, public.habit, public.habit_period,
              public.habit_log, public.day_summary, public.streak
  from anon, authenticated;

-- profile: čtení, úprava jen časového pásma a začátku dne
grant select on public.profile to authenticated;
grant update (timezone, day_start_hour) on public.profile to authenticated;
create policy profile_select on public.profile for select to authenticated
  using (user_id = (select auth.uid()));
create policy profile_update on public.profile for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- settings, habit_period, day_summary, streak: jen čtení
grant select on public.settings, public.habit_period, public.day_summary, public.streak to authenticated;
create policy settings_select on public.settings for select to authenticated
  using (user_id = (select auth.uid()));
create policy habit_period_select on public.habit_period for select to authenticated
  using (user_id = (select auth.uid()));
create policy day_summary_select on public.day_summary for select to authenticated
  using (user_id = (select auth.uid()));
create policy streak_select on public.streak for select to authenticated
  using (user_id = (select auth.uid()));

-- habit: čtení, založení, úprava; mazání ne (historie zůstává, místo smazání stav archived)
grant select, insert on public.habit to authenticated;
grant update (name, type, state, trigger_text, reminder_time, priority) on public.habit to authenticated;
create policy habit_select on public.habit for select to authenticated
  using (user_id = (select auth.uid()));
create policy habit_insert on public.habit for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy habit_update on public.habit for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- habit_log: čtení a upsert; mazání ne ("vrátit" = done false)
-- update na celou tabulku: upsert z PostgREST posílá v SET i klíčové sloupce;
-- jejich skutečnou změnu blokuje trigger app.habit_log_before_write
grant select, insert, update on public.habit_log to authenticated;
create policy habit_log_select on public.habit_log for select to authenticated
  using (user_id = (select auth.uid()));
create policy habit_log_insert on public.habit_log for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy habit_log_update on public.habit_log for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- vlastnictví návyku navíc hlídá složený FK (habit_id, user_id) → habit (id, user_id)

revoke execute on function public.get_today() from public, anon;
grant execute on function public.get_today() to authenticated;

-- ---------------------------------------------------------------------------
-- Plánovač: denní uzávěrka. Běží každých 5 minut, uzavře jen uživatele po 3:00
-- jejich místního času; zmeškaný běh dožene při dalším spuštění.
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule('close-due-days', '*/5 * * * *', $$select app.close_due_days()$$);
