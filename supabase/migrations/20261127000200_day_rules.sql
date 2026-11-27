-- Fáze 1 – pravidla dne a série (bez zmrazení). Počítá se jen na serveru.
-- KONCEPT ke schválení.
--
-- OTÁZKA (odchylka od analýzy): pravidla dne a série jsou PL/pgSQL funkce v databázi,
-- ne Edge Functions. Důvod: doplnění včerejška musí přepočítat souhrn a sérii
-- ve stejné transakci jako zápis (trigger), uzávěrka je idempotentní a zamyká řádek
-- série, pg_cron ji volá přímo bez HTTP. Edge Functions přijdou ve fázi 2 na Web Push.

-- ---------------------------------------------------------------------------
-- Místní "dnes": den začíná v day_start_hour (3:00), odškrtnutí v 0:30 patří ke včerejšku.
-- ---------------------------------------------------------------------------
create function app.local_today(p_user uuid) returns date
language sql stable security definer set search_path = '' as $$
  select ((now() at time zone p.timezone) - make_interval(hours => p.day_start_hour))::date
  from public.profile p
  where p.user_id = p_user
$$;

-- Byl návyk v daný den aktivní?
create function app.active_habit_ids(p_user uuid, p_date date) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select hp.habit_id
  from public.habit_period hp
  where hp.user_id = p_user
    and hp.active_from <= p_date
    and (hp.active_to is null or hp.active_to > p_date)
$$;

-- ---------------------------------------------------------------------------
-- Nový uživatel: profil, pravidla a série se založí automaticky.
-- Registrace je omezená vypnutím signupu v Supabase (Auth → Sign In / Providers
-- → "Allow new users to sign up" = off) a ručním založením povoleného e-mailu.
-- ---------------------------------------------------------------------------
create function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profile (user_id, email) values (new.id, coalesce(new.email, ''));
  insert into public.settings (user_id) values (new.id);
  insert into public.streak (user_id, last_closed_date)
    values (new.id, app.local_today(new.id) - 1);   -- první uzavíraný den = den registrace
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_new_user();

-- ---------------------------------------------------------------------------
-- Úseky aktivity návyku. Návyk přidaný nebo obnovený během dne se počítá
-- až od následujícího dne; pozastavený se nepočítá už ode dne změny.
-- ---------------------------------------------------------------------------
create function app.is_active_state(s public.habit_state) returns boolean
language sql immutable as $$
  select s in ('learning', 'stable', 'mastered')
$$;

create function app.habit_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if app.is_active_state(new.state) and new.started_on is null then
    new.started_on := app.local_today(new.user_id) + 1;
  end if;
  return new;
end $$;

create function app.habit_after_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := app.local_today(new.user_id);
  was_active boolean := tg_op = 'UPDATE' and app.is_active_state(old.state);
  is_active  boolean := app.is_active_state(new.state);
begin
  if is_active and not was_active then
    insert into public.habit_period (habit_id, user_id, active_from)
      values (new.id, new.user_id, v_today + 1);
  elsif was_active and not is_active then
    -- úsek, který ještě nezačal, zmizí; jinak se uzavře dneškem (exkluzivně)
    delete from public.habit_period
      where habit_id = new.id and active_to is null and active_from > v_today;
    update public.habit_period set active_to = v_today
      where habit_id = new.id and active_to is null;
  end if;
  return null;
end $$;

create trigger habit_before_insert before insert on public.habit
  for each row execute function app.habit_before_write();
create trigger habit_before_update before update of state on public.habit
  for each row execute function app.habit_before_write();
create trigger habit_after_insert after insert on public.habit
  for each row execute function app.habit_after_write();
create trigger habit_after_update after update of state on public.habit
  for each row execute function app.habit_after_write();

-- ---------------------------------------------------------------------------
-- Uzávěrka jednoho dne: laťka = max(1, ceil(active × streak_ratio)).
-- ---------------------------------------------------------------------------
create function app.close_day(p_user uuid, p_date date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ratio    numeric;
  v_active   int;
  v_done     int;
  v_required int;
  v_status   public.day_status;
begin
  select streak_ratio into v_ratio from public.settings where user_id = p_user;

  select count(*), count(*) filter (where l.done)
    into v_active, v_done
  from app.active_habit_ids(p_user, p_date) a(habit_id)
  left join public.habit_log l on l.habit_id = a.habit_id and l.local_date = p_date;

  -- OTÁZKA: den bez jediného aktivního návyku (např. den registrace, vše pozastavené).
  -- Návrh: 'skipped' – sérii nepřeruší ani neprodlouží. Doslovné pravidlo max(1, …)
  -- by takový den počítalo jako nesplněný a sérii vynulovalo.
  if v_active = 0 then
    v_required := 0;
    v_status := 'skipped';
  else
    v_required := greatest(1, ceil(v_active * v_ratio)::int);
    v_status := case when v_done >= v_required then 'done' else 'missed' end;
    -- fáze 2: při 'missed' a dostupném zmrazení → 'frozen'
  end if;

  insert into public.day_summary (user_id, local_date, active_count, done_count, required_count, status)
  values (p_user, p_date, v_active, v_done, v_required, v_status)
  on conflict (user_id, local_date) do update
    set active_count = excluded.active_count,
        done_count = excluded.done_count,
        required_count = excluded.required_count,
        status = excluded.status,
        closed_at = now();
end $$;

-- Série se přehrává z day_summary (levné, a zpětné doplnění se tak propíše správně).
create function app.recompute_streak(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_cur int := 0;
  v_longest int := 0;
begin
  for r in select status from public.day_summary where user_id = p_user order by local_date loop
    if r.status = 'done' then
      v_cur := v_cur + 1;
      v_longest := greatest(v_longest, v_cur);
    elsif r.status = 'missed' then
      v_cur := 0;
    end if;                                   -- 'skipped' a 'frozen' sérii nemění
  end loop;

  update public.streak
    set current_length = v_cur,
        longest_length = greatest(longest_length, v_longest),
        updated_at = now()
  where user_id = p_user;
end $$;

-- Uzavře všechny neuzavřené dny uživatele (idempotentní, dohoní výpadek cronu).
create function app.close_due_days_for(p_user uuid) returns void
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
end $$;

-- Volá pg_cron každých 5 minut; uzavře jen uživatele, kterým už prošla 3:00.
create function app.close_due_days() returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in
    select s.user_id from public.streak s
    where s.last_closed_date < app.local_today(s.user_id) - 1
  loop
    perform app.close_due_days_for(r.user_id);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- habit_log: povolené okno, "novější logged_at vyhrává", přepočet doplněného dne.
-- ---------------------------------------------------------------------------
create function app.habit_log_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_today date;
  v_backfill smallint;
begin
  if tg_op = 'UPDATE' then
    if new.habit_id <> old.habit_id or new.local_date <> old.local_date or new.user_id <> old.user_id then
      raise exception 'Klíč záznamu nelze měnit' using errcode = 'check_violation';
    end if;
    if new.logged_at < old.logged_at then
      return null;                            -- starší zápis (např. z offline fronty) prohrává
    end if;
  end if;

  new.logged_at := least(new.logged_at, now());

  if auth.uid() is not null then              -- service role (import, testy) okno neřeší
    v_today := app.local_today(new.user_id);
    select backfill_days into v_backfill from public.settings where user_id = new.user_id;
    if new.local_date > v_today or new.local_date < v_today - v_backfill then
      raise exception 'Tento den už nejde upravit' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

create function app.habit_log_after_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.local_date <= (select last_closed_date from public.streak where user_id = new.user_id) then
    perform 1 from public.streak where user_id = new.user_id for update;
    perform app.close_day(new.user_id, new.local_date);
    perform app.recompute_streak(new.user_id);
  end if;
  return null;
end $$;

create trigger habit_log_before before insert or update on public.habit_log
  for each row execute function app.habit_log_before_write();
create trigger habit_log_after after insert or update on public.habit_log
  for each row execute function app.habit_log_after_write();

-- ---------------------------------------------------------------------------
-- RPC pro hlavní obrazovku (GET /today): vše jedním voláním.
-- ---------------------------------------------------------------------------
create function public.get_today() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_today date;
  v_backfill smallint;
  v_ratio numeric;
  v_active int;
  v_done int;
  v_result jsonb;
begin
  if v_user is null then
    raise exception 'Nepřihlášen' using errcode = '28000';
  end if;
  v_today := app.local_today(v_user);
  select backfill_days, streak_ratio into v_backfill, v_ratio from public.settings where user_id = v_user;

  select count(*), count(*) filter (where l.done) into v_active, v_done
  from app.active_habit_ids(v_user, v_today) a(habit_id)
  left join public.habit_log l on l.habit_id = a.habit_id and l.local_date = v_today;

  select jsonb_build_object(
    'local_date', v_today,
    'editable_from', v_today - v_backfill,
    'streak', (select jsonb_build_object(
                 'current', s.current_length, 'longest', s.longest_length,
                 'freezes', s.freezes_available, 'last_closed_date', s.last_closed_date)
               from public.streak s where s.user_id = v_user),
    'today', jsonb_build_object(
                 'active_count', v_active, 'done_count', v_done,
                 'required_count', case when v_active = 0 then 0
                                        else greatest(1, ceil(v_active * v_ratio)::int) end),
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
  ) into v_result;
  return v_result;
end $$;
