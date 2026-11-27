-- Fáze 3: adaptivní postup – úspěšnost, výběr dalšího návyku, check-iny,
-- odemykání, zmenšení a výměna, onboarding, zásobník nápadů, začít znovu.

-- ---------------------------------------------------------------------------
-- Schéma
-- ---------------------------------------------------------------------------
alter table public.settings add column offer_after_days smallint not null default 7;

-- Konkrétní podoba návyku (startovní z knihovny nebo vlastní, po zmenšení menší).
alter table public.habit add column target_text text check (char_length(target_text) <= 160);
-- Od kdy se počítá okno úspěšnosti (start, zmenšení, "nechat" u check-inu).
alter table public.habit add column window_from date;
alter table public.habit drop constraint if exists habit_shrunk_from_check;
alter table public.habit add constraint habit_shrunk_from_check check (char_length(shrunk_from) <= 160);
alter table public.habit add constraint habit_library_fk
  foreign key (library_habit_id) references public.library_habit (id);
update public.habit set window_from = started_on where window_from is null;

-- Zásobník nápadů: vlastní návyky, ke kterým se uživatel chce dostat.
create table public.habit_idea (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 1 and 80),
  type         public.habit_type not null default 'check',
  target_text  text check (char_length(target_text) <= 160),
  trigger_text text check (char_length(trigger_text) <= 120),
  created_at   timestamptz not null default now()
);
create index habit_idea_user_idx on public.habit_idea (user_id);

-- Pořadí priorit z onboardingu (knihovna nebo vlastní nápad).
create table public.habit_queue (
  id               bigint generated always as identity primary key,
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  library_habit_id uuid references public.library_habit (id),
  idea_id          uuid references public.habit_idea (id) on delete cascade,
  position         int not null,
  check (num_nonnulls(library_habit_id, idea_id) = 1)
);
create index habit_queue_user_idx on public.habit_queue (user_id, position);

-- Volba dalšího návyku: týden před odemčením (unlock) nebo při výměně (swap).
-- offers/chosen: {"library_habit_id": …} | {"idea_id": …} | {"name", "type", "target_text"}
create table public.next_habit_choice (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  kind              text not null check (kind in ('unlock', 'swap')),
  based_on_habit_id uuid references public.habit (id) on delete set null,
  offers            jsonb not null default '[]',
  chosen            jsonb,
  message_id        smallint references public.lazy_message (id),
  offered_on        date not null,
  planned_unlock_on date,
  status            text not null default 'open' check (status in ('open', 'done', 'cancelled'))
);
create unique index next_habit_choice_one_open on public.next_habit_choice (user_id) where status = 'open';

-- Check-iny: připravenost na nový návyk (ready), návyk nejde (shrink → swap).
create table public.check_in (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('ready', 'shrink', 'swap')),
  habit_id    uuid not null references public.habit (id) on delete cascade,
  asked_on    date not null,
  message_id  smallint references public.lazy_message (id),
  vars        jsonb not null default '{}',
  answer      text check (answer in ('yes', 'not_yet', 'shrink', 'swap', 'keep')),
  answered_on date
);
create unique index check_in_one_open on public.check_in (user_id) where answer is null;

-- Hláška na obrazovce může být připravená i na zítřek (den startu nového návyku).
alter table public.lazy_screen drop constraint lazy_screen_pkey;
alter table public.lazy_screen add primary key (user_id, local_date);

-- ---------------------------------------------------------------------------
-- Hlášky: výběr i z podmnožiny šablon (návrh zmenšení × výměny)
-- ---------------------------------------------------------------------------
drop function app.pick_message(uuid, text);
create function app.pick_message(p_user uuid, p_event text, p_ns smallint[] default null)
returns public.lazy_message
language plpgsql security definer set search_path = '' as $$
declare
  r public.lazy_message;
begin
  select m.* into r
  from public.lazy_message m
  where m.event = p_event
    and (p_ns is null or m.n = any (p_ns))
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

create or replace function app.set_screen(p_user uuid, p_date date, p_event text, p_vars jsonb, p_habit uuid default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.lazy_message := app.pick_message(p_user, p_event);
begin
  delete from public.lazy_screen where user_id = p_user and local_date < p_date - 2;
  insert into public.lazy_screen (user_id, local_date, event, message_id, habit_id, vars)
  values (p_user, p_date, p_event, m.id, p_habit, p_vars)
  on conflict (user_id, local_date) do update
    set event = excluded.event, message_id = excluded.message_id,
        habit_id = excluded.habit_id, vars = excluded.vars;
end $$;

-- Hláška návrhu zmenšení (1–5, 8, 9) a výměny (6, 7) podle docs/lazy-hlasky.md
create function app.struggle_ns(p_kind text) returns smallint[]
language sql immutable as $$
  select case when p_kind = 'swap' then '{6,7}'::smallint[] else '{1,2,3,4,5,8,9}'::smallint[] end
$$;

-- ---------------------------------------------------------------------------
-- Úspěšnost návyku: splněné dny / aktivní dny v klouzavém okně do p_until,
-- jen od window_from. Zmrazený den se počítá jako nesplněný (série ≠ statistika).
-- ---------------------------------------------------------------------------
create function app.habit_success(p_habit uuid, p_until date, p_days int)
returns table (active_days int, done_days int)
language sql stable security definer set search_path = '' as $$
  select count(*)::int, (count(*) filter (where l.done))::int
  from public.habit h
  cross join generate_series(p_until - (p_days - 1), p_until, interval '1 day') g(ts)
  join public.habit_period hp
    on hp.habit_id = h.id and hp.active_from <= g.ts::date and (hp.active_to is null or hp.active_to > g.ts::date)
  left join public.habit_log l on l.habit_id = h.id and l.local_date = g.ts::date
  where h.id = p_habit and g.ts::date >= coalesce(h.window_from, h.started_on)
$$;

-- Nejnovější návyk v učení: řídí se jím odemykání (starší neblokují).
-- Při stejném dni startu rozhoduje pozdější pořadí.
create function app.newest_learning(p_user uuid) returns public.habit
language sql stable security definer set search_path = '' as $$
  select h.* from public.habit h
  where h.user_id = p_user and h.state = 'learning'
  order by h.started_on desc nulls last, h.priority desc, h.created_at desc
  limit 1
$$;

-- Návrh zmenšené podoby: z knihovny, jinak polovina prvního čísla (jen když výsledek
-- je ≥ 5, kde se český tvar slova nemění: 20 kliků → 10 kliků). Jinak nic.
create function app.tiny_suggestion(p_habit uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select lh.tiny_version from public.library_habit lh
     where lh.id = h.library_habit_id and h.target_text = lh.start_version),
    (select regexp_replace(h.target_text, '\d+', (ceil(m[1]::int / 2.0))::int::text)
     from regexp_match(h.target_text, '(\d+)') m
     where m is not null and ceil(m[1]::int / 2.0) >= 5))
  from public.habit h where h.id = p_habit
$$;

-- ---------------------------------------------------------------------------
-- Nabídka 3 návyků: nejdřív pořadí z onboardingu, pak knihovna z jiných oblastí
-- než stávající návyky, pak zbytek knihovny. Vynechá, co uživatel už má.
-- ---------------------------------------------------------------------------
create function app.build_offers(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_out jsonb := '[]';
  r record;
begin
  for r in
    select q.library_habit_id, q.idea_id
    from public.habit_queue q
    where q.user_id = p_user
      and (q.library_habit_id is null or not exists (
            select 1 from public.habit h
            where h.user_id = p_user and h.state <> 'archived' and h.library_habit_id = q.library_habit_id))
    order by q.position
  loop
    exit when jsonb_array_length(v_out) >= 3;
    v_out := v_out || jsonb_build_array(jsonb_strip_nulls(
               jsonb_build_object('library_habit_id', r.library_habit_id, 'idea_id', r.idea_id)));
  end loop;

  for r in
    select lh.id
    from public.library_habit lh
    where not exists (select 1 from public.habit h
                      where h.user_id = p_user and h.state <> 'archived' and h.library_habit_id = lh.id)
      and not v_out @> jsonb_build_array(jsonb_build_object('library_habit_id', lh.id))
    order by exists (select 1 from public.habit h join public.library_habit l2 on l2.id = h.library_habit_id
                     where h.user_id = p_user and h.state <> 'archived' and l2.category = lh.category),
             lh.sort
  loop
    exit when jsonb_array_length(v_out) >= 3;
    v_out := v_out || jsonb_build_array(jsonb_build_object('library_habit_id', r.id));
  end loop;
  return v_out;
end $$;

-- Založí návyk z položky (knihovna / nápad ze zásobníku / vlastní). Začíná zítra.
create function app.create_habit_from(p_user uuid, p_item jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_prio int := coalesce((select max(priority) from public.habit where user_id = p_user), 0) + 1;
  lh public.library_habit;
  idea public.habit_idea;
  v_reminder time := nullif(p_item->>'reminder_time', '')::time;
begin
  if p_item ? 'library_habit_id' then
    select * into lh from public.library_habit where id = (p_item->>'library_habit_id')::uuid;
    if not found then raise exception 'Návyk v knihovně neexistuje'; end if;
    insert into public.habit (user_id, library_habit_id, name, type, target_text, trigger_text, reminder_time, priority)
    values (p_user, lh.id, lh.name, lh.default_type,
            coalesce(nullif(btrim(p_item->>'target_text'), ''), lh.start_version),
            nullif(btrim(p_item->>'trigger_text'), ''), v_reminder, v_prio)
    returning id into v_id;
    delete from public.habit_queue where user_id = p_user and library_habit_id = lh.id;
  elsif p_item ? 'idea_id' then
    select * into idea from public.habit_idea where id = (p_item->>'idea_id')::uuid and user_id = p_user;
    if not found then raise exception 'Nápad v zásobníku neexistuje'; end if;
    insert into public.habit (user_id, name, type, target_text, trigger_text, reminder_time, priority)
    values (p_user, idea.name, idea.type,
            coalesce(nullif(btrim(p_item->>'target_text'), ''), idea.target_text),
            coalesce(nullif(btrim(p_item->>'trigger_text'), ''), idea.trigger_text), v_reminder, v_prio)
    returning id into v_id;
    delete from public.habit_idea where id = idea.id;   -- z fronty zmizí kaskádou
  else
    if coalesce(btrim(p_item->>'name'), '') = '' then raise exception 'Chybí název návyku'; end if;
    insert into public.habit (user_id, name, type, target_text, trigger_text, reminder_time, priority)
    values (p_user, btrim(p_item->>'name'), coalesce((p_item->>'type')::public.habit_type, 'check'),
            nullif(btrim(p_item->>'target_text'), ''), nullif(btrim(p_item->>'trigger_text'), ''), v_reminder, v_prio)
    returning id into v_id;
  end if;
  return v_id;
end $$;

-- Začátek okna úspěšnosti: při prvním startu = started_on.
create or replace function app.habit_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if app.is_active_state(new.state) and new.started_on is null then
    new.started_on := app.local_today(new.user_id) + 1;
  end if;
  if new.window_from is null and new.started_on is not null then
    new.window_from := new.started_on;
  end if;
  return new;
end $$;

create function app.shrink(p_habit uuid, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  h public.habit;
begin
  if coalesce(btrim(p_text), '') = '' or char_length(p_text) > 160 then
    raise exception 'Napiš menší verzi návyku (nejvýš 160 znaků)';
  end if;
  select * into h from public.habit where id = p_habit;
  update public.habit
    set shrunk_from = coalesce(h.target_text, h.name),
        target_text = btrim(p_text),
        window_from = app.local_today(h.user_id)        -- okno 14 dní běží znovu
  where id = p_habit;
end $$;

-- ---------------------------------------------------------------------------
-- Vyhodnocení postupu po denní uzávěrce (jen server).
-- ---------------------------------------------------------------------------
create function app.evaluate_progress(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.settings;
  v_today date := app.local_today(p_user);
  v_closed date := v_today - 1;
  n public.habit;
  h record;
  st record;
  m public.lazy_message;
  v_kind text;
  v_rate numeric;
begin
  select * into s from public.settings where user_id = p_user;

  -- zvládnutý: stabilní návyk 66 dní od zavedení a ≥ 80 % za okno
  for h in
    select hb.id from public.habit hb
    where hb.user_id = p_user and hb.state = 'stable' and hb.started_on <= v_today - s.mastered_days
  loop
    select * into st from app.habit_success(h.id, v_closed, s.window_days);
    if st.active_days > 0 and st.done_days::numeric / st.active_days >= s.success_threshold then
      update public.habit set state = 'mastered' where id = h.id;
    end if;
  end loop;

  -- návyk, který nejde: < struggle_threshold po celém okně → zmenšit, po zmenšení vyměnit
  if not exists (select 1 from public.check_in where user_id = p_user and answer is null) then
    for h in
      select hb.id, hb.name, hb.shrunk_from from public.habit hb
      where hb.user_id = p_user and hb.state = 'learning'
      order by hb.priority
    loop
      select * into st from app.habit_success(h.id, v_closed, s.window_days);
      continue when st.active_days < s.window_days;
      v_rate := st.done_days::numeric / st.active_days;
      continue when v_rate >= s.struggle_threshold;
      v_kind := case when h.shrunk_from is null then 'shrink' else 'swap' end;
      m := app.pick_message(p_user, 'struggle', app.struggle_ns(v_kind));
      insert into public.check_in (user_id, kind, habit_id, asked_on, message_id, vars)
      values (p_user, v_kind, h.id, v_today, m.id,
              jsonb_build_object('navyk', h.name, 'uspesnost', round(v_rate * 100)));
      exit;
    end loop;
  end if;

  -- nejnovější návyk v učení řídí nabídku a odemčení
  n := app.newest_learning(p_user);
  if n.id is null then
    return;
  end if;
  select * into st from app.habit_success(n.id, v_closed, s.window_days);
  if st.active_days = 0 then
    return;
  end if;
  v_rate := st.done_days::numeric / st.active_days;

  -- týden předem: nabídka 3 návyků
  if st.active_days >= s.offer_after_days and v_rate >= s.success_threshold
     and not exists (select 1 from public.next_habit_choice where user_id = p_user and status = 'open')
     and not exists (select 1 from public.next_habit_choice
                     where user_id = p_user and based_on_habit_id = n.id and kind = 'unlock') then
    m := app.pick_message(p_user, 'next_offer');
    insert into public.next_habit_choice (user_id, kind, based_on_habit_id, offers, message_id, offered_on, planned_unlock_on)
    values (p_user, 'unlock', n.id, app.build_offers(p_user), m.id, v_today,
            greatest(v_today + 1, coalesce(n.window_from, n.started_on) + s.window_days));
  end if;

  -- odemčení: celé okno ≥ 80 % → "cítíš se na nový návyk?" ("ještě ne" → za 7 dní znovu)
  if st.active_days >= s.window_days and v_rate >= s.success_threshold
     and not exists (select 1 from public.check_in where user_id = p_user and answer is null)
     and not exists (select 1 from public.check_in
                     where habit_id = n.id and kind = 'ready'
                       and (answer = 'yes' or (answer = 'not_yet' and answered_on > v_today - s.checkin_retry_days))) then
    if not exists (select 1 from public.next_habit_choice where user_id = p_user and status = 'open') then
      m := app.pick_message(p_user, 'next_offer');
      insert into public.next_habit_choice (user_id, kind, based_on_habit_id, offers, message_id, offered_on, planned_unlock_on)
      values (p_user, 'unlock', n.id, app.build_offers(p_user), m.id, v_today, v_today);
    end if;
    m := app.pick_message(p_user, 'checkin_ready');
    insert into public.check_in (user_id, kind, habit_id, asked_on, message_id, vars)
    values (p_user, 'ready', n.id, v_today, m.id,
            jsonb_build_object('navyk', n.name, 'uspesnost', round(v_rate * 100)));
  end if;
end $$;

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
  perform app.evaluate_progress(p_user);
end $$;

-- ---------------------------------------------------------------------------
-- Akce uživatele (RPC)
-- ---------------------------------------------------------------------------
create function app.require_user() returns uuid
language plpgsql stable as $$
begin
  if auth.uid() is null then
    raise exception 'Nepřihlášen' using errcode = '28000';
  end if;
  return auth.uid();
end $$;

-- Onboarding: položky v pořadí priorit; prvních p_start začne zítra, zbytek je fronta.
create function public.start_onboarding(p_items jsonb, p_start int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := app.require_user();
  v_item jsonb;
  v_i int := 0;
  v_first uuid;
  v_id uuid;
  v_idea uuid;
begin
  if exists (select 1 from public.habit where user_id = v_user and state <> 'archived') then
    raise exception 'Návyky už máš; pro nový začátek použij Začít znovu v Profilu';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Vyber aspoň jeden návyk';
  end if;
  if p_start < 1 or p_start > jsonb_array_length(p_items) then
    raise exception 'Počet návyků na start musí být mezi 1 a %', jsonb_array_length(p_items);
  end if;

  delete from public.habit_queue where user_id = v_user;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_i := v_i + 1;
    if v_i <= p_start then
      v_id := app.create_habit_from(v_user, v_item);
      v_first := coalesce(v_first, v_id);
    elsif v_item ? 'library_habit_id' then
      insert into public.habit_queue (user_id, library_habit_id, position)
      values (v_user, (v_item->>'library_habit_id')::uuid, v_i);
    elsif v_item ? 'idea_id' then
      insert into public.habit_queue (user_id, idea_id, position)
      select v_user, id, v_i from public.habit_idea where id = (v_item->>'idea_id')::uuid and user_id = v_user;
    else
      insert into public.habit_idea (user_id, name, type, target_text, trigger_text)
      values (v_user, btrim(v_item->>'name'), coalesce((v_item->>'type')::public.habit_type, 'check'),
              nullif(btrim(v_item->>'target_text'), ''), nullif(btrim(v_item->>'trigger_text'), ''))
      returning id into v_idea;
      insert into public.habit_queue (user_id, idea_id, position) values (v_user, v_idea, v_i);
    end if;
  end loop;

  -- zítřejší hláška: "Dneska začíná …"
  perform app.set_screen(v_user, app.local_today(v_user) + 1, 'unlock', '{}'::jsonb, v_first);
end $$;

-- Výběr dalšího návyku. U výměny návyk hned startuje (od zítřka).
create function public.choose_next(p_choice uuid, p_item jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := app.require_user();
  c public.next_habit_choice;
  v_id uuid;
begin
  select * into c from public.next_habit_choice where id = p_choice and user_id = v_user and status = 'open';
  if not found then raise exception 'Nabídka už neplatí'; end if;
  if p_item ? 'library_habit_id' then
    if not exists (select 1 from public.library_habit where id = (p_item->>'library_habit_id')::uuid) then
      raise exception 'Návyk v knihovně neexistuje';
    end if;
  elsif p_item ? 'idea_id' then
    if not exists (select 1 from public.habit_idea where id = (p_item->>'idea_id')::uuid and user_id = v_user) then
      raise exception 'Nápad v zásobníku neexistuje';
    end if;
  elsif coalesce(btrim(p_item->>'name'), '') = '' then
    raise exception 'Napiš název vlastního návyku';
  end if;

  if c.kind = 'swap' then
    v_id := app.create_habit_from(v_user, p_item);
    update public.next_habit_choice set chosen = p_item, status = 'done' where id = c.id;
    perform app.set_screen(v_user, app.local_today(v_user) + 1, 'unlock', '{}'::jsonb, v_id);
  else
    update public.next_habit_choice set chosen = p_item where id = c.id;
  end if;
end $$;

create function public.answer_check_in(p_id uuid, p_answer text, p_text text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := app.require_user();
  v_today date := app.local_today(v_user);
  ci public.check_in;
  c public.next_habit_choice;
  s public.settings;
  v_id uuid;
begin
  select * into s from public.settings where user_id = v_user;
  select * into ci from public.check_in where id = p_id and user_id = v_user and answer is null;
  if not found then raise exception 'Check-in už je zodpovězený'; end if;

  if ci.kind = 'ready' then
    if p_answer = 'yes' then
      select * into c from public.next_habit_choice where user_id = v_user and status = 'open';
      if c.id is null or c.chosen is null then
        raise exception 'Nejdřív vyber, který návyk přibude';
      end if;
      -- do stabilních přejde návyk z check-inu a další návyky v učení, které mají ≥ 80 %;
      -- návyk, který nejde (třeba právě zmenšený), zůstává v učení. Zvolený začíná zítra.
      update public.habit h set state = 'stable'
      where h.user_id = v_user and h.state = 'learning'
        and (h.id = ci.habit_id or exists (
              select 1 from app.habit_success(h.id, v_today - 1, s.window_days) st
              where st.active_days > 0 and st.done_days::numeric / st.active_days >= s.success_threshold));
      v_id := app.create_habit_from(v_user, c.chosen);
      update public.next_habit_choice set status = 'done' where id = c.id;
      perform app.set_screen(v_user, v_today + 1, 'unlock', '{}'::jsonb, v_id);
    elsif p_answer <> 'not_yet' then
      raise exception 'Neplatná odpověď';
    end if;
  else
    if p_answer = 'shrink' and ci.kind = 'shrink' then
      perform app.shrink(ci.habit_id, p_text);
    elsif p_answer = 'swap' then
      update public.habit set state = 'paused' where id = ci.habit_id;
      update public.next_habit_choice set status = 'cancelled' where user_id = v_user and status = 'open';
      insert into public.next_habit_choice (user_id, kind, based_on_habit_id, offers, message_id, offered_on)
      values (v_user, 'swap', ci.habit_id, app.build_offers(v_user),
              (app.pick_message(v_user, 'next_offer')).id, v_today);
    elsif p_answer = 'keep' then
      update public.habit set window_from = v_today where id = ci.habit_id;
    else
      raise exception 'Neplatná odpověď';
    end if;
  end if;

  update public.check_in set answer = p_answer, answered_on = v_today where id = ci.id;
end $$;

create function public.shrink_habit(p_habit uuid, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := app.require_user();
begin
  if not exists (select 1 from public.habit where id = p_habit and user_id = v_user) then
    raise exception 'Návyk neexistuje';
  end if;
  perform app.shrink(p_habit, p_text);
end $$;

-- Začít znovu: vlastní návyky se uloží do zásobníku nápadů, pak se smaže historie.
-- Profil, nastavení, notifikace a zásobník zůstávají.
create function public.reset_my_data() returns void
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

  delete from public.check_in where user_id = v_user;
  delete from public.next_habit_choice where user_id = v_user;
  delete from public.habit_queue where user_id = v_user;
  delete from public.habit where user_id = v_user;          -- záznamy a úseky kaskádou
  delete from public.day_summary where user_id = v_user;
  delete from public.lazy_screen where user_id = v_user;
  delete from public.lazy_last_pick where user_id = v_user;
  delete from public.notification_log where user_id = v_user;
  update public.streak
    set current_length = 0, longest_length = 0, lost_on = null,
        freezes_available = least(s.start_freezes, s.max_freezes),
        last_closed_date = app.local_today(v_user) - 1, updated_at = now()
  where user_id = v_user;
  update public.settings set freezes_since = null where user_id = v_user;
end $$;

-- Úspěšnost všech návyků (pro seznam a detail).
create function public.get_habit_stats() returns table (habit_id uuid, active_days int, done_days int, window_days int)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := app.require_user();
  v_days int := (select s.window_days from public.settings s where s.user_id = v_user);
begin
  return query
    select h.id, st.active_days, st.done_days, v_days
    from public.habit h
    cross join lateral app.habit_success(h.id, app.local_today(v_user) - 1, v_days) st
    where h.user_id = v_user;
end $$;

-- ---------------------------------------------------------------------------
-- GET /today: přibývá onboarding, check-in, volba dalšího návyku, úspěšnost a cíl.
-- ---------------------------------------------------------------------------
create or replace function public.get_today() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := app.require_user();
  v_today date;
  s public.settings;
  v_active int;
  v_done int;
  v_required int;
  v_streak public.streak;
  v_first record;
  v_lazy jsonb;
  v_checkin jsonb;
  v_choice jsonb;
begin
  v_today := app.local_today(v_user);
  select * into s from public.settings where user_id = v_user;
  select * into v_streak from public.streak where user_id = v_user;

  select count(*), count(*) filter (where l.done) into v_active, v_done
  from app.active_habit_ids(v_user, v_today) a(habit_id)
  left join public.habit_log l on l.habit_id = a.habit_id and l.local_date = v_today;
  v_required := case when v_active = 0 then 0 else greatest(1, ceil(v_active * s.streak_ratio)::int) end;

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
           'event', ls.event, 'mood', m.mood,
           'text', app.render_message(m.text, ls.vars || case when h.id is null then '{}'::jsonb
                                                              else jsonb_build_object('navyk', h.name) end))
    into v_lazy
  from public.lazy_screen ls
  join public.lazy_message m on m.id = ls.message_id
  left join public.habit h on h.id = ls.habit_id
  where ls.user_id = v_user and ls.local_date = v_today;

  select jsonb_build_object(
           'id', ci.id, 'kind', ci.kind, 'mood', m.mood,
           'text', app.render_message(m.text, ci.vars),
           'habit', jsonb_build_object('id', h.id, 'name', h.name, 'target_text', h.target_text),
           'suggestion', case when ci.kind = 'shrink' then app.tiny_suggestion(h.id) end)
    into v_checkin
  from public.check_in ci
  join public.habit h on h.id = ci.habit_id
  left join public.lazy_message m on m.id = ci.message_id
  where ci.user_id = v_user and ci.answer is null;

  select jsonb_build_object(
           'id', c.id, 'kind', c.kind, 'chosen', c.chosen, 'planned_unlock_on', c.planned_unlock_on,
           'mood', m.mood,
           'text', app.render_message(m.text, jsonb_build_object(
                     'dny', greatest(1, coalesce(c.planned_unlock_on, v_today + 1) - v_today))),
           'offers', coalesce((
             select jsonb_agg(
               case when o ? 'library_habit_id' then
                 (select jsonb_build_object('library_habit_id', lh.id, 'name', lh.name, 'target_text', lh.start_version,
                         'category', lh.category, 'research_note', lh.research_note, 'evidence', lh.evidence,
                         'source_text', lh.source_text, 'source_url', lh.source_url)
                  from public.library_habit lh where lh.id = (o->>'library_habit_id')::uuid)
               else
                 (select jsonb_build_object('idea_id', i.id, 'name', i.name, 'target_text', i.target_text, 'category', 'Můj nápad')
                  from public.habit_idea i where i.id = (o->>'idea_id')::uuid)
               end order by ord)
             from jsonb_array_elements(c.offers) with ordinality x(o, ord)
           ), '[]'::jsonb))
    into v_choice
  from public.next_habit_choice c
  left join public.lazy_message m on m.id = c.message_id
  where c.user_id = v_user and c.status = 'open';

  return jsonb_build_object(
    'local_date', v_today,
    'editable_from', v_today - s.backfill_days,
    'onboarding_needed', not exists (select 1 from public.habit where user_id = v_user and state <> 'archived'),
    'streak', jsonb_build_object(
                'current', v_streak.current_length, 'longest', v_streak.longest_length,
                'freezes', v_streak.freezes_available, 'last_closed_date', v_streak.last_closed_date),
    'today', jsonb_build_object(
                'active_count', v_active, 'done_count', v_done, 'required_count', v_required,
                'met', v_active > 0 and v_done >= v_required),
    'lazy', v_lazy,
    'check_in', v_checkin,
    'choice', v_choice,
    'path', coalesce((
      select jsonb_agg(jsonb_build_object('date', d.local_date, 'status', d.status) order by d.local_date)
      from public.day_summary d
      where d.user_id = v_user and d.local_date >= v_today - 14 and d.local_date < v_today
    ), '[]'::jsonb),
    'habits', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', h.id, 'name', h.name, 'type', h.type, 'state', h.state, 'target_text', h.target_text,
               'trigger_text', h.trigger_text, 'reminder_time', h.reminder_time,
               'counts_today', exists (select 1 from app.active_habit_ids(v_user, v_today) a where a = h.id),
               'logs', (select coalesce(jsonb_object_agg(l.local_date, jsonb_build_object('done', l.done, 'note', l.note)), '{}')
                        from public.habit_log l
                        where l.habit_id = h.id and l.local_date >= v_today - s.backfill_days))
             order by h.priority, h.created_at)
      from public.habit h
      where h.user_id = v_user and h.state in ('learning', 'stable', 'mastered')
    ), '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------------
-- Ranní systémová notifikace: nejvýš jedna, podle důležitosti:
-- start nového návyku → check-in → nabídka dalšího návyku → použité zmrazení.
-- ---------------------------------------------------------------------------
create function app.morning_message(p_user uuid, p_date date) returns text
language plpgsql security definer set search_path = '' as $$
declare
  h public.habit;
  ci public.check_in;
  c public.next_habit_choice;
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

  if exists (select 1 from public.day_summary where user_id = p_user and local_date = p_date - 1 and status = 'frozen') then
    select * into v_streak from public.streak where user_id = p_user;
    m := app.pick_message(p_user, 'freeze_used');
    return app.render_message(m.text, jsonb_build_object(
             'serie', v_streak.current_length, 'zmrazeni', v_streak.freezes_available));
  end if;
  return null;
end $$;

create or replace function public.claim_notifications(p_secret text)
returns table (subscription_id bigint, endpoint text, p256dh text, auth text, title text, body text, url text, tag text)
language plpgsql security definer set search_path = '' as $$
declare
  u record;
  h record;
  m public.lazy_message;
  v_out jsonb := '[]';
  v_id bigint;
  v_left int;
  v_body text;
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

    if app.minutes_since(u.t, u.morning_notify_time) < c_window
       and not exists (select 1 from public.notification_log
                       where user_id = u.user_id and kind = 'morning' and local_date = u.d) then
      v_body := app.morning_message(u.user_id, u.d);
      if v_body is not null then
        insert into public.notification_log (user_id, kind, habit_id, local_date)
          values (u.user_id, 'morning', null, u.d)
          on conflict do nothing;
        v_out := v_out || jsonb_build_object('user_id', u.user_id, 'body', v_body, 'url', '', 'tag', 'morning');
      end if;
    end if;
  end loop;

  return query
    select ps.id, ps.endpoint, ps.p256dh, ps.auth, 'Lazy'::text, x.body, x.url, x.tag
    from jsonb_to_recordset(v_out) as x(user_id uuid, body text, url text, tag text)
    join public.push_subscription ps on ps.user_id = x.user_id;
end $$;

-- ---------------------------------------------------------------------------
-- Práva
-- ---------------------------------------------------------------------------
alter table public.habit_idea        enable row level security;
alter table public.habit_queue       enable row level security;
alter table public.next_habit_choice enable row level security;
alter table public.check_in          enable row level security;
revoke all on public.habit_idea, public.habit_queue, public.next_habit_choice, public.check_in from anon, authenticated;

grant select, insert, update, delete on public.habit_idea to authenticated;
create policy habit_idea_all on public.habit_idea for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.habit_queue, public.next_habit_choice, public.check_in to authenticated;
create policy habit_queue_select on public.habit_queue for select to authenticated
  using (user_id = (select auth.uid()));
create policy next_habit_choice_select on public.next_habit_choice for select to authenticated
  using (user_id = (select auth.uid()));
create policy check_in_select on public.check_in for select to authenticated
  using (user_id = (select auth.uid()));

-- cíl návyku (target_text) si uživatel upravuje sám
grant update (target_text) on public.habit to authenticated;

revoke execute on function public.start_onboarding(jsonb, int) from public, anon;
revoke execute on function public.choose_next(uuid, jsonb) from public, anon;
revoke execute on function public.answer_check_in(uuid, text, text) from public, anon;
revoke execute on function public.shrink_habit(uuid, text) from public, anon;
revoke execute on function public.reset_my_data() from public, anon;
revoke execute on function public.get_habit_stats() from public, anon;
grant execute on function public.start_onboarding(jsonb, int), public.choose_next(uuid, jsonb),
  public.answer_check_in(uuid, text, text), public.shrink_habit(uuid, text),
  public.reset_my_data(), public.get_habit_stats() to authenticated;
