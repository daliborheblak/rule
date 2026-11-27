-- Fáze 2: zmrazení série, hlášky Lazyho na hlavní obrazovce, cesta série, Web Push.

-- ---------------------------------------------------------------------------
-- Schéma
-- ---------------------------------------------------------------------------

-- Zmrazení platí od další uzávěrky (pravidla se zpětně nepřepočítávají).
-- NULL = od začátku (noví uživatelé); stávajícím se nastaví níže.
alter table public.settings add column freezes_since date;

-- Den, kdy naposledy spadla nenulová série (pro hlášku "Ztracená série").
alter table public.streak add column lost_on date;

-- Poslední vybraná hláška na událost: stejná se neopakuje dvakrát po sobě.
create table public.lazy_last_pick (
  user_id    uuid not null references auth.users (id) on delete cascade,
  event      text not null,
  message_id smallint not null references public.lazy_message (id),
  primary key (user_id, event)
);

-- Hláška na hlavní obrazovce pro daný den. Proměnné se dosazují až při zobrazení.
create table public.lazy_screen (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  local_date date not null,
  event      text not null,
  message_id smallint not null references public.lazy_message (id),
  habit_id   uuid,
  vars       jsonb not null default '{}'
);

create table public.push_subscription (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint     text not null unique check (endpoint like 'https://%'),
  p256dh       text not null,
  auth         text not null,
  user_agent   text,
  created_at   timestamptz not null default now()
);

-- Ochrana proti dvojímu odeslání: jedna notifikace daného druhu na návyk a den.
create table public.notification_log (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('reminder', 'evening', 'morning')),
  habit_id   uuid,
  local_date date not null,
  sent_at    timestamptz not null default now(),
  unique nulls not distinct (user_id, kind, habit_id, local_date)
);

-- Interní konfigurace běhu: adresa Edge Functions a tajemství pro volání z cronu.
-- Tajemství vzniká náhodně v databázi a nikdy neopustí server.
create table app.runtime_config (
  key   text primary key,
  value text not null
);
insert into app.runtime_config (key, value)
  values ('cron_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));

-- ---------------------------------------------------------------------------
-- Hlášky: skloňování, dosazení proměnných, výběr bez opakování
-- ---------------------------------------------------------------------------
create function app.plural(n int, one text, few text, many text) returns text
language sql immutable as $$
  select n || ' ' || case when abs(n) = 1 then one when abs(n) between 2 and 4 then few else many end
$$;

create function app.render_message(p_text text, p_vars jsonb) returns text
language plpgsql immutable as $$
declare
  v text := p_text;
begin
  if p_vars ? 'navyk'     then v := replace(v, '{navyk}', coalesce(p_vars->>'navyk', '')); end if;
  if p_vars ? 'serie'     then v := replace(v, '{serie}', app.plural((p_vars->>'serie')::int, 'den', 'dny', 'dní')); end if;
  if p_vars ? 'nejdelsi'  then v := replace(v, '{nejdelsi}', app.plural((p_vars->>'nejdelsi')::int, 'den', 'dny', 'dní')); end if;
  if p_vars ? 'dny'       then v := replace(v, '{dny}', app.plural((p_vars->>'dny')::int, 'den', 'dny', 'dní')); end if;
  if p_vars ? 'zbyva'     then v := replace(v, '{zbyva}', app.plural((p_vars->>'zbyva')::int, 'návyk', 'návyky', 'návyků')); end if;
  if p_vars ? 'zmrazeni'  then v := replace(v, '{zmrazeni}', (p_vars->>'zmrazeni') || ' zmrazení'); end if;
  if p_vars ? 'uspesnost' then v := replace(v, '{uspesnost}', p_vars->>'uspesnost'); end if;
  if p_vars ? 'odznak'    then v := replace(v, '{odznak}', p_vars->>'odznak'); end if;
  if p_vars ? 'level'     then v := replace(v, '{level}', p_vars->>'level'); end if;
  return v;
end $$;

create function app.pick_message(p_user uuid, p_event text) returns public.lazy_message
language plpgsql security definer set search_path = '' as $$
declare
  r public.lazy_message;
begin
  select m.* into r
  from public.lazy_message m
  where m.event = p_event
    and m.id is distinct from (select lp.message_id from public.lazy_last_pick lp
                               where lp.user_id = p_user and lp.event = p_event)
  order by random()
  limit 1;
  if not found then
    raise exception 'Chybí hlášky pro událost %', p_event;
  end if;
  insert into public.lazy_last_pick (user_id, event, message_id) values (p_user, p_event, r.id)
    on conflict (user_id, event) do update set message_id = excluded.message_id;
  return r;
end $$;

create function app.set_screen(p_user uuid, p_date date, p_event text, p_vars jsonb, p_habit uuid default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.lazy_message := app.pick_message(p_user, p_event);
begin
  insert into public.lazy_screen (user_id, local_date, event, message_id, habit_id, vars)
  values (p_user, p_date, p_event, m.id, p_habit, p_vars)
  on conflict (user_id) do update
    set local_date = excluded.local_date, event = excluded.event, message_id = excluded.message_id,
        habit_id = excluded.habit_id, vars = excluded.vars;
end $$;

-- ---------------------------------------------------------------------------
-- Série se zmrazením. Přehrává se celá historie z day_summary, takže doplnění
-- včerejška zbytečně použité zmrazení vrátí.
--   splněný den  → série +1, řada splněných +1; každých freeze_refill_days dní v řadě +1 zmrazení (strop max_freezes)
--   nesplněný    → je-li zmrazení a série > 0: den zmrazený, zmrazení −1, řada splněných se vynuluje
--                  jinak: série 0, řada 0
--   bez návyků   → nic se nemění
-- ---------------------------------------------------------------------------
create or replace function app.recompute_streak(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.settings;
  r record;
  v_status public.day_status;
  v_free int;
  v_run int := 0;
  v_cur int := 0;
  v_longest int := 0;
  v_lost date;
begin
  select * into s from public.settings where user_id = p_user;
  v_free := least(s.start_freezes, s.max_freezes);

  for r in
    select local_date, active_count, done_count, required_count, status
    from public.day_summary where user_id = p_user order by local_date
  loop
    if r.active_count = 0 then
      v_status := 'skipped';
    elsif r.done_count >= r.required_count then
      v_status := 'done';
      v_cur := v_cur + 1;
      v_run := v_run + 1;
      v_longest := greatest(v_longest, v_cur);
      if v_run % s.freeze_refill_days = 0 and v_free < s.max_freezes then
        v_free := v_free + 1;
      end if;
    elsif v_free > 0 and v_cur > 0 and (s.freezes_since is null or r.local_date >= s.freezes_since) then
      -- zmrazení chrání jen běžící sérii; při nulové sérii se nešetří zbytečně
      v_status := 'frozen';
      v_free := v_free - 1;
      v_run := 0;
    else
      v_status := 'missed';
      if v_cur > 0 then
        v_lost := r.local_date;
      end if;
      v_cur := 0;
      v_run := 0;
    end if;

    if v_status <> r.status then
      update public.day_summary set status = v_status where user_id = p_user and local_date = r.local_date;
    end if;
  end loop;

  update public.streak
    set current_length = v_cur,
        longest_length = greatest(longest_length, v_longest),
        freezes_available = v_free,
        lost_on = v_lost,
        updated_at = now()
  where user_id = p_user;
end $$;

-- ---------------------------------------------------------------------------
-- habit_log: navíc hláška po odškrtnutí (splněný návyk / splněný den)
-- ---------------------------------------------------------------------------
create or replace function app.habit_log_after_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := app.local_today(new.user_id);
  v_ratio numeric;
  v_active int;
  v_done int;
  v_required int;
  v_counted boolean;
  v_streak int;
begin
  -- doplnění už uzavřeného dne: přepočet souhrnu a série
  if new.local_date <= (select last_closed_date from public.streak where user_id = new.user_id) then
    perform 1 from public.streak where user_id = new.user_id for update;
    perform app.close_day(new.user_id, new.local_date);
    perform app.recompute_streak(new.user_id);
  end if;

  if new.local_date <> v_today then
    return null;
  end if;

  if new.done and (tg_op = 'INSERT' or not old.done) then
    select streak_ratio into v_ratio from public.settings where user_id = new.user_id;
    select count(*), count(*) filter (where l.done), bool_or(a.habit_id = new.habit_id)
      into v_active, v_done, v_counted
    from app.active_habit_ids(new.user_id, v_today) a(habit_id)
    left join public.habit_log l on l.habit_id = a.habit_id and l.local_date = v_today;
    v_required := case when v_active = 0 then 0 else greatest(1, ceil(v_active * v_ratio)::int) end;

    if v_active > 0 and coalesce(v_counted, false) and v_done = v_required then
      -- právě teď se překročila laťka dne
      select current_length + 1 into v_streak from public.streak where user_id = new.user_id;
      perform app.set_screen(new.user_id, v_today, 'day_done', jsonb_build_object('serie', v_streak));
    else
      perform app.set_screen(new.user_id, v_today, 'habit_done', '{}'::jsonb, new.habit_id);
    end if;
  elsif tg_op = 'UPDATE' and old.done and not new.done then
    delete from public.lazy_screen
      where user_id = new.user_id and local_date = v_today and event in ('habit_done', 'day_done');
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- GET /today: přibývá hláška Lazyho, cesta série a stav dneška.
-- Hláška dne bez události: ztracená série → použité zmrazení → připomínka
-- prvního nesplněného návyku (rozhodnutí uživatele, fáze 2).
-- ---------------------------------------------------------------------------
create or replace function public.get_today() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_today date;
  v_backfill smallint;
  v_ratio numeric;
  v_active int;
  v_done int;
  v_required int;
  v_streak public.streak;
  v_first record;
  v_lazy jsonb;
begin
  if v_user is null then
    raise exception 'Nepřihlášen' using errcode = '28000';
  end if;
  v_today := app.local_today(v_user);
  select backfill_days, streak_ratio into v_backfill, v_ratio from public.settings where user_id = v_user;
  select * into v_streak from public.streak where user_id = v_user;

  select count(*), count(*) filter (where l.done) into v_active, v_done
  from app.active_habit_ids(v_user, v_today) a(habit_id)
  left join public.habit_log l on l.habit_id = a.habit_id and l.local_date = v_today;
  v_required := case when v_active = 0 then 0 else greatest(1, ceil(v_active * v_ratio)::int) end;

  -- hláška pro dnešek, pokud ještě žádná není
  if not exists (select 1 from public.lazy_screen where user_id = v_user and local_date = v_today) then
    if v_streak.lost_on = v_today - 1 then
      perform app.set_screen(v_user, v_today, 'streak_lost', jsonb_build_object('nejdelsi', v_streak.longest_length));
    elsif exists (select 1 from public.day_summary
                  where user_id = v_user and local_date = v_today - 1 and status = 'frozen') then
      perform app.set_screen(v_user, v_today, 'freeze_used',
        jsonb_build_object('serie', v_streak.current_length, 'zmrazeni', v_streak.freezes_available));
    else
      select h.id into v_first
      from public.habit h
      where h.user_id = v_user and h.state in ('learning', 'stable', 'mastered')
        and not exists (select 1 from public.habit_log l where l.habit_id = h.id and l.local_date = v_today and l.done)
      order by h.priority, h.created_at
      limit 1;
      if found then
        perform app.set_screen(v_user, v_today, 'reminder', '{}'::jsonb, v_first.id);
      end if;
    end if;
  end if;

  select jsonb_build_object(
           'event', ls.event,
           'mood', m.mood,
           'text', app.render_message(m.text, ls.vars || case when h.id is null then '{}'::jsonb else jsonb_build_object('navyk', h.name) end))
    into v_lazy
  from public.lazy_screen ls
  join public.lazy_message m on m.id = ls.message_id
  left join public.habit h on h.id = ls.habit_id
  where ls.user_id = v_user and ls.local_date = v_today;

  return jsonb_build_object(
    'local_date', v_today,
    'editable_from', v_today - v_backfill,
    'streak', jsonb_build_object(
                'current', v_streak.current_length, 'longest', v_streak.longest_length,
                'freezes', v_streak.freezes_available, 'last_closed_date', v_streak.last_closed_date),
    'today', jsonb_build_object(
                'active_count', v_active, 'done_count', v_done, 'required_count', v_required,
                'met', v_active > 0 and v_done >= v_required),
    'lazy', v_lazy,
    'path', coalesce((
      select jsonb_agg(jsonb_build_object('date', d.local_date, 'status', d.status) order by d.local_date)
      from public.day_summary d
      where d.user_id = v_user and d.local_date >= v_today - 14 and d.local_date < v_today
    ), '[]'::jsonb),
    'habits', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', h.id, 'name', h.name, 'type', h.type, 'state', h.state,
               'trigger_text', h.trigger_text, 'reminder_time', h.reminder_time,
               'counts_today', exists (select 1 from app.active_habit_ids(v_user, v_today) a where a = h.id),
               'logs', (select coalesce(jsonb_object_agg(l.local_date, jsonb_build_object('done', l.done, 'note', l.note)), '{}')
                        from public.habit_log l
                        where l.habit_id = h.id and l.local_date >= v_today - v_backfill))
             order by h.priority, h.created_at)
      from public.habit h
      where h.user_id = v_user and h.state in ('learning', 'stable', 'mastered')
    ), '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------------
-- Notifikace. Edge Function send-notifications volá claim_notifications():
-- funkce rozhodne, co je teď na řadě, zapíše to do notification_log (tím je
-- odeslání "zabrané" a neopakuje se) a vrátí hotové texty pro každé zařízení.
--   připomínka: v čase návyku (okno 30 min), jen nesplněné návyky
--   večer:      v evening_summary_time, jen když něco dnes není zapsané
--   ráno:       v morning_notify_time, nejvýš jedna systémová (fáze 2: použité zmrazení)
-- ---------------------------------------------------------------------------
create function app.minutes_since(p_now time, p_at time) returns int
language sql immutable as $$
  select ((floor(extract(epoch from (p_now - p_at)) / 60)::int % 1440) + 1440) % 1440
$$;

create function public.claim_notifications(p_secret text)
returns table (subscription_id bigint, endpoint text, p256dh text, auth text, title text, body text, url text, tag text)
language plpgsql security definer set search_path = '' as $$
declare
  u record;
  h record;
  m public.lazy_message;
  v_out jsonb := '[]';
  v_id bigint;
  v_left int;
  v_streak public.streak;
  c_window constant int := 30;
begin
  if p_secret is distinct from (select value from app.runtime_config where key = 'cron_secret') then
    raise exception 'Neplatné volání' using errcode = '28000';
  end if;

  for u in
    select p.user_id, app.local_today(p.user_id) as d, (now() at time zone p.timezone)::time as t,
           s.evening_summary_time, s.morning_notify_time
    from public.profile p
    join public.settings s on s.user_id = p.user_id
    where exists (select 1 from public.push_subscription ps where ps.user_id = p.user_id)
  loop
    -- připomínky návyků
    for h in
      select hb.id, hb.name
      from public.habit hb
      where hb.user_id = u.user_id
        and hb.state in ('learning', 'stable', 'mastered')
        and hb.reminder_time is not null
        and app.minutes_since(u.t, hb.reminder_time) < c_window
        and not exists (select 1 from public.habit_log l
                        where l.habit_id = hb.id and l.local_date = u.d and l.done)
    loop
      v_id := null;
      insert into public.notification_log (user_id, kind, habit_id, local_date)
        values (u.user_id, 'reminder', h.id, u.d)
        on conflict do nothing returning id into v_id;
      if v_id is not null then
        m := app.pick_message(u.user_id, 'reminder');
        v_out := v_out || jsonb_build_object('user_id', u.user_id,
          'body', app.render_message(m.text, jsonb_build_object('navyk', h.name)),
          'url', '?habit=' || h.id, 'tag', 'reminder-' || h.id);
      end if;
    end loop;

    -- večerní souhrn nezapsaných
    if app.minutes_since(u.t, u.evening_summary_time) < c_window then
      select count(*) into v_left
      from public.habit hb
      where hb.user_id = u.user_id and hb.state in ('learning', 'stable', 'mastered')
        and not exists (select 1 from public.habit_log l
                        where l.habit_id = hb.id and l.local_date = u.d and l.done);
      if v_left > 0 then
        v_id := null;
        insert into public.notification_log (user_id, kind, habit_id, local_date)
          values (u.user_id, 'evening', null, u.d)
          on conflict do nothing returning id into v_id;
        if v_id is not null then
          m := app.pick_message(u.user_id, 'evening');
          v_out := v_out || jsonb_build_object('user_id', u.user_id,
            'body', app.render_message(m.text, jsonb_build_object('zbyva', v_left)),
            'url', '', 'tag', 'evening');
        end if;
      end if;
    end if;

    -- ranní systémová: použité zmrazení
    if app.minutes_since(u.t, u.morning_notify_time) < c_window
       and exists (select 1 from public.day_summary ds
                   where ds.user_id = u.user_id and ds.local_date = u.d - 1 and ds.status = 'frozen') then
      v_id := null;
      insert into public.notification_log (user_id, kind, habit_id, local_date)
        values (u.user_id, 'morning', null, u.d)
        on conflict do nothing returning id into v_id;
      if v_id is not null then
        select * into v_streak from public.streak where user_id = u.user_id;
        m := app.pick_message(u.user_id, 'freeze_used');
        v_out := v_out || jsonb_build_object('user_id', u.user_id,
          'body', app.render_message(m.text, jsonb_build_object(
                    'serie', v_streak.current_length, 'zmrazeni', v_streak.freezes_available)),
          'url', '', 'tag', 'morning');
      end if;
    end if;
  end loop;

  return query
    select ps.id, ps.endpoint, ps.p256dh, ps.auth, 'Lazy'::text, x.body, x.url, x.tag
    from jsonb_to_recordset(v_out) as x(user_id uuid, body text, url text, tag text)
    join public.push_subscription ps on ps.user_id = x.user_id;
end $$;

-- Edge Function si při každém volání zapíše svou adresu (bere ji z vlastního prostředí),
-- aby ji cron znal bez ručního nastavování.
create function public.register_functions_url(p_url text) returns void
language sql security definer set search_path = '' as $$
  insert into app.runtime_config (key, value) values ('functions_url', p_url)
  on conflict (key) do update set value = excluded.value
$$;

-- Volá pg_cron; dokud se funkce nezaregistrovala, nedělá nic.
create function app.invoke_notifier() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text := (select value from app.runtime_config where key = 'functions_url');
  v_secret text := (select value from app.runtime_config where key = 'cron_secret');
begin
  if v_url is null then
    return;
  end if;
  perform net.http_post(
    url := v_url || '/send-notifications',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    timeout_milliseconds := 20000
  );
end $$;

-- ---------------------------------------------------------------------------
-- Práva
-- ---------------------------------------------------------------------------
alter table public.lazy_last_pick    enable row level security;
alter table public.lazy_screen       enable row level security;
alter table public.push_subscription enable row level security;
alter table public.notification_log  enable row level security;
revoke all on public.lazy_last_pick, public.lazy_screen, public.push_subscription, public.notification_log
  from anon, authenticated;

grant select, insert, update, delete on public.push_subscription to authenticated;
create policy push_subscription_all on public.push_subscription for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.notification_log to authenticated;
create policy notification_log_select on public.notification_log for select to authenticated
  using (user_id = (select auth.uid()));

-- čas večerního upozornění si uživatel nastavuje v profilu
grant update (evening_summary_time) on public.settings to authenticated;
create policy settings_update on public.settings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke execute on function public.claim_notifications(text) from public, anon, authenticated;
revoke execute on function public.register_functions_url(text) from public, anon, authenticated;
grant execute on function public.claim_notifications(text) to service_role;
grant execute on function public.register_functions_url(text) to service_role;

-- ---------------------------------------------------------------------------
-- Stávající uživatelé: zmrazení až od další uzávěrky, startovní zásoba hned.
-- ---------------------------------------------------------------------------
update public.settings s set freezes_since = st.last_closed_date + 1
  from public.streak st where st.user_id = s.user_id;
select app.recompute_streak(user_id) from public.streak;

-- ---------------------------------------------------------------------------
-- Plánovač notifikací (každých 5 minut)
-- ---------------------------------------------------------------------------
create extension if not exists pg_net with schema extensions;
select cron.schedule('send-notifications', '*/5 * * * *', $$select app.invoke_notifier()$$);
