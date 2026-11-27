-- Fáze 4: odznaky, levely, milníky na cestě, statistiky, export.

-- ---------------------------------------------------------------------------
-- Odznaky: katalog (společný) a získané (per uživatel)
-- ---------------------------------------------------------------------------
create table public.badge (
  code      text primary key,
  kind      text not null check (kind in ('streak', 'mastered')),
  threshold int,                   -- délka série u kind = streak
  name      text not null,         -- u mastered šablona s {habit}
  sort      smallint not null
);
insert into public.badge (code, kind, threshold, name, sort) values
  ('streak_7',   'streak',   7,   'Týden v řadě', 1),
  ('streak_14',  'streak',   14,  'Dva týdny v řadě', 2),
  ('streak_30',  'streak',   30,  'Měsíc v řadě', 3),
  ('streak_66',  'streak',   66,  '66 dní: návyk naskakuje sám', 4),
  ('streak_100', 'streak',   100, 'Stovka', 5),
  ('streak_365', 'streak',   365, 'Rok v řadě', 6),
  ('mastered',   'mastered', null, 'Zvládnuto: {habit}', 7);

create table public.user_badge (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  badge_code text not null references public.badge (code),
  habit_id   uuid references public.habit (id) on delete set null,
  name       text not null,        -- název v okamžiku získání (u zvládnutého s názvem návyku)
  earned_on  date not null,
  unique nulls not distinct (user_id, badge_code, habit_id)
);
create index user_badge_user_idx on public.user_badge (user_id, earned_on);

-- Level = 1 + počet stabilních a zvládnutých návyků; uložený kvůli hlášce "Nový level".
alter table public.streak add column level int not null default 1;

create function app.compute_level(p_user uuid) returns int
language sql stable security definer set search_path = '' as $$
  select 1 + count(*)::int from public.habit where user_id = p_user and state in ('stable', 'mastered')
$$;

-- Nový level → hláška na hlavní obrazovce. Pokles (pozastavení) se jen tiše zapíše.
create function app.update_level(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_new int := app.compute_level(p_user);
  v_old int := (select level from public.streak where user_id = p_user);
begin
  if v_new is distinct from v_old then
    update public.streak set level = v_new where user_id = p_user;
    if v_new > v_old then
      perform app.set_screen(p_user, app.local_today(p_user), 'level', jsonb_build_object('level', v_new));
    end if;
  end if;
end $$;

-- Odznaky za sérii: podle nejdelší dosažené série (získaný odznak se nebere zpět).
create function app.award_streak_badges(p_user uuid, p_announce boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b record;
  v_longest int := (select longest_length from public.streak where user_id = p_user);
begin
  for b in
    select * from public.badge
    where kind = 'streak' and threshold <= v_longest
      and not exists (select 1 from public.user_badge ub where ub.user_id = p_user and ub.badge_code = badge.code)
    order by threshold
  loop
    insert into public.user_badge (user_id, badge_code, name, earned_on)
    values (p_user, b.code, b.name, app.local_today(p_user));
    if p_announce then
      perform app.set_screen(p_user, app.local_today(p_user), 'badge', jsonb_build_object('odznak', b.name));
    end if;
  end loop;
end $$;

-- Změna stavu návyku: zvládnutý → odznak; každá změna → přepočet levelu.
create function app.habit_after_state() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  if new.state = 'mastered' and old.state <> 'mastered'
     and not exists (select 1 from public.user_badge where user_id = new.user_id and badge_code = 'mastered' and habit_id = new.id) then
    v_name := replace((select name from public.badge where code = 'mastered'), '{habit}', new.name);
    insert into public.user_badge (user_id, badge_code, habit_id, name, earned_on)
    values (new.user_id, 'mastered', new.id, v_name, app.local_today(new.user_id));
    perform app.set_screen(new.user_id, app.local_today(new.user_id), 'badge', jsonb_build_object('odznak', v_name));
  end if;
  perform app.update_level(new.user_id);
  return null;
end $$;

create trigger habit_after_state after update of state on public.habit
  for each row when (old.state is distinct from new.state)
  execute function app.habit_after_state();

create or replace function app.close_due_days_for(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_last date;
  v_until date := app.local_today(p_user) - 1;
  d date;
begin
  select last_closed_date into v_last from public.streak where user_id = p_user for update;
  if v_last >= v_until then
    return;
  end if;
  d := v_last + 1;
  while d <= v_until loop
    perform app.close_day(p_user, d);
    d := d + 1;
  end loop;
  update public.streak set last_closed_date = v_until where user_id = p_user;
  perform app.recompute_streak(p_user);
  perform app.award_streak_badges(p_user);
  perform app.evaluate_progress(p_user);
end $$;

-- ---------------------------------------------------------------------------
-- Ranní notifikace: start → check-in → nabídka → nový odznak → použité zmrazení
-- ---------------------------------------------------------------------------
create or replace function app.morning_message(p_user uuid, p_date date) returns text
language plpgsql security definer set search_path = '' as $$
declare
  h public.habit;
  ci public.check_in;
  c public.next_habit_choice;
  ub public.user_badge;
  v_streak public.streak;
  m public.lazy_message;
begin
  select * into h from public.habit
  where user_id = p_user and started_on = p_date and state in ('learning', 'stable', 'mastered')
  order by priority limit 1;
  if found then
    m := app.pick_message(p_user, 'unlock');
    return app.render_message(m.text, jsonb_build_object('navyk', h.name));
  end if;

  select * into ci from public.check_in where user_id = p_user and answer is null and asked_on = p_date;
  if found then
    return app.render_message((select text from public.lazy_message where id = ci.message_id), ci.vars);
  end if;

  select * into c from public.next_habit_choice where user_id = p_user and status = 'open' and offered_on = p_date;
  if found then
    return app.render_message((select text from public.lazy_message where id = c.message_id),
             jsonb_build_object('dny', greatest(1, coalesce(c.planned_unlock_on, p_date + 1) - p_date)));
  end if;

  select * into ub from public.user_badge where user_id = p_user and earned_on = p_date order by id desc limit 1;
  if found then
    m := app.pick_message(p_user, 'badge');
    return app.render_message(m.text, jsonb_build_object('odznak', ub.name));
  end if;

  if exists (select 1 from public.day_summary where user_id = p_user and local_date = p_date - 1 and status = 'frozen') then
    select * into v_streak from public.streak where user_id = p_user;
    m := app.pick_message(p_user, 'freeze_used');
    return app.render_message(m.text, jsonb_build_object(
             'serie', v_streak.current_length, 'zmrazeni', v_streak.freezes_available));
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- GET /today: navíc level a milníky na cestě (nejbližší odznak, odemčení).
-- Základní obsah zůstává v get_today_base.
-- ---------------------------------------------------------------------------
alter function public.get_today() rename to get_today_base;
revoke execute on function public.get_today_base() from public, anon, authenticated;

create function public.get_today() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := app.require_user();
  v_base jsonb := public.get_today_base();
  v_streak public.streak;
  v_badge record;
  v_unlock date;
begin
  select * into v_streak from public.streak where user_id = v_user;
  select b.name, b.threshold into v_badge
  from public.badge b
  where b.kind = 'streak'
    and not exists (select 1 from public.user_badge ub where ub.user_id = v_user and ub.badge_code = b.code)
  order by b.threshold limit 1;
  select planned_unlock_on into v_unlock
  from public.next_habit_choice where user_id = v_user and status = 'open' and kind = 'unlock';

  return v_base || jsonb_build_object(
    'level', v_streak.level,
    'milestones', jsonb_build_object(
      'badge', case when v_badge.name is null then null
                    else jsonb_build_object('name', v_badge.name, 'threshold', v_badge.threshold) end,
      'unlock_on', v_unlock));
end $$;

-- ---------------------------------------------------------------------------
-- Statistiky: kalendář, týdenní úspěšnost návyků, poznámky, odznaky.
-- ---------------------------------------------------------------------------
create function public.get_stats(p_weeks int default 12) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := app.require_user();
  v_today date := app.local_today(v_user);
  v_from date := (date_trunc('week', v_today) - make_interval(weeks => p_weeks - 1))::date;
begin
  return jsonb_build_object(
    'local_date', v_today,
    'level', (select level from public.streak where user_id = v_user),
    'calendar', coalesce((
      select jsonb_agg(jsonb_build_object('date', d.local_date, 'status', d.status,
                                          'done', d.done_count, 'active', d.active_count) order by d.local_date)
      from public.day_summary d where d.user_id = v_user and d.local_date >= v_from), '[]'::jsonb),
    'habits', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', h.id, 'name', h.name, 'state', h.state,
               'weeks', (
                 select jsonb_agg(jsonb_build_object('week', w.ws::date, 'active', w.active, 'done', w.done) order by w.ws)
                 from (
                   select ws, count(hp.habit_id) as active, count(l.habit_id) filter (where l.done) as done
                   from generate_series(v_from, v_today, interval '1 week') ws
                   cross join generate_series(0, 6) o
                   left join public.habit_period hp
                     on hp.habit_id = h.id and hp.active_from <= (ws::date + o)
                     and (hp.active_to is null or hp.active_to > ws::date + o)
                     and ws::date + o < v_today
                   left join public.habit_log l
                     on hp.habit_id is not null and l.habit_id = h.id and l.local_date = ws::date + o
                   group by ws
                 ) w))
             order by h.priority)
      from public.habit h
      where h.user_id = v_user and h.state <> 'archived'), '[]'::jsonb),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object('date', l.local_date, 'habit_id', l.habit_id, 'habit', h.name, 'note', l.note)
                       order by l.local_date desc, h.priority)
      from public.habit_log l join public.habit h on h.id = l.habit_id
      where l.user_id = v_user and l.done and l.note is not null and btrim(l.note) <> ''), '[]'::jsonb),
    'badges', coalesce((
      select jsonb_agg(x order by x->>'sort', x->>'earned_on')
      from (
        select jsonb_build_object('code', b.code, 'name', coalesce(ub.name, b.name), 'kind', b.kind,
                                  'threshold', b.threshold, 'earned_on', ub.earned_on, 'sort', b.sort) x
        from public.badge b
        left join public.user_badge ub on ub.badge_code = b.code and ub.user_id = v_user
        where b.kind = 'streak' or ub.id is not null
      ) s), '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------------
-- Export vlastních dat (JSON) – vše, co patří uživateli.
-- ---------------------------------------------------------------------------
create function public.export_my_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := app.require_user();
begin
  return jsonb_build_object(
    'exported_at', now(),
    'app', 'RULE',
    'profile', (select to_jsonb(p) - 'user_id' from public.profile p where p.user_id = v_user),
    'settings', (select to_jsonb(s) - 'user_id' from public.settings s where s.user_id = v_user),
    'streak', (select to_jsonb(s) - 'user_id' from public.streak s where s.user_id = v_user),
    'habits', coalesce((select jsonb_agg(to_jsonb(h) - 'user_id' order by h.priority) from public.habit h where h.user_id = v_user), '[]'),
    'habit_periods', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id' order by x.id) from public.habit_period x where x.user_id = v_user), '[]'),
    'habit_logs', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id' order by x.local_date) from public.habit_log x where x.user_id = v_user), '[]'),
    'day_summaries', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id' order by x.local_date) from public.day_summary x where x.user_id = v_user), '[]'),
    'ideas', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id') from public.habit_idea x where x.user_id = v_user), '[]'),
    'queue', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id' order by x.position) from public.habit_queue x where x.user_id = v_user), '[]'),
    'choices', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id' order by x.offered_on) from public.next_habit_choice x where x.user_id = v_user), '[]'),
    'check_ins', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id' order by x.asked_on) from public.check_in x where x.user_id = v_user), '[]'),
    'badges', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id' order by x.earned_on) from public.user_badge x where x.user_id = v_user), '[]')
  );
end $$;

-- ---------------------------------------------------------------------------
-- Začít znovu: navíc smaže odznaky a vrátí level na 1.
-- ---------------------------------------------------------------------------
create or replace function public.reset_my_data() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := app.require_user();
  s public.settings;
begin
  select * into s from public.settings where user_id = v_user;
  insert into public.habit_idea (user_id, name, type, target_text, trigger_text)
  select v_user, h.name, h.type, h.target_text, h.trigger_text
  from public.habit h
  where h.user_id = v_user and h.library_habit_id is null
    and not exists (select 1 from public.habit_idea i where i.user_id = v_user and lower(i.name) = lower(h.name));

  delete from public.user_badge where user_id = v_user;
  delete from public.check_in where user_id = v_user;
  delete from public.next_habit_choice where user_id = v_user;
  delete from public.habit_queue where user_id = v_user;
  delete from public.habit where user_id = v_user;
  delete from public.day_summary where user_id = v_user;
  delete from public.lazy_screen where user_id = v_user;
  delete from public.lazy_last_pick where user_id = v_user;
  delete from public.notification_log where user_id = v_user;
  update public.streak
    set current_length = 0, longest_length = 0, lost_on = null, level = 1,
        freezes_available = least(s.start_freezes, s.max_freezes),
        last_closed_date = app.local_today(v_user) - 1, updated_at = now()
  where user_id = v_user;
  update public.settings set freezes_since = null where user_id = v_user;
end $$;

-- ---------------------------------------------------------------------------
-- Práva a stávající data
-- ---------------------------------------------------------------------------
alter table public.badge      enable row level security;
alter table public.user_badge enable row level security;
revoke all on public.badge, public.user_badge from anon, authenticated;
grant select on public.badge, public.user_badge to authenticated;
create policy badge_select on public.badge for select to authenticated using (true);
create policy user_badge_select on public.user_badge for select to authenticated
  using (user_id = (select auth.uid()));

revoke execute on function public.get_stats(int) from public, anon;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.get_today(), public.get_stats(int), public.export_my_data() to authenticated;
revoke execute on function public.get_today() from public, anon;

-- stávající uživatelé: level a už dosažené odznaky (bez hlášky)
update public.streak st set level = app.compute_level(st.user_id);
select app.award_streak_badges(user_id, false) from public.streak;
insert into public.user_badge (user_id, badge_code, habit_id, name, earned_on)
select h.user_id, 'mastered', h.id, replace('Zvládnuto: {habit}', '{habit}', h.name), app.local_today(h.user_id)
from public.habit h where h.state = 'mastered'
on conflict do nothing;
