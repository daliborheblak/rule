-- Stav návyku a serverová pole mění jen server.
-- Dřív šlo z klienta nastavit state = 'mastered'/'stable' (odznak a level bez splnění
-- pravidel) a při vložení vyplnit started_on, window_from, shrunk_from apod.

-- Vložení: jen pole, která uživatel zadává ve formuláři. Ostatní mají výchozí hodnotu
-- nebo je doplní trigger.
revoke insert on public.habit from authenticated;
grant insert (name, type, target_text, trigger_text, reminder_time, priority) on public.habit to authenticated;

-- Úprava: stav už ne přímo, jen přes set_habit_state.
revoke update (state) on public.habit from authenticated;

-- Přechody, které smí udělat uživatel sám:
--   aktivní (učení, stabilní, zvládnutý) → pozastavený
--   pozastavený nebo ukončený → v učení (obnovení)
--   cokoli kromě ukončeného → ukončený
-- Stabilní a zvládnutý nastavuje jen server podle pravidel.
create function public.set_habit_state(p_habit uuid, p_state public.habit_state) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := app.require_user();
  v_old public.habit_state;
begin
  select state into v_old from public.habit where id = p_habit and user_id = v_user for update;
  if not found then
    raise exception 'Návyk neexistuje';
  end if;
  if v_old = p_state then
    return;
  end if;
  if not (
       (p_state = 'paused'   and app.is_active_state(v_old))
    or (p_state = 'learning' and v_old in ('paused', 'archived'))
    or (p_state = 'archived')
  ) then
    raise exception 'Tuhle změnu stavu nejde udělat ručně';
  end if;
  update public.habit set state = p_state where id = p_habit;
end $$;

revoke all on function public.set_habit_state(uuid, public.habit_state) from public, anon;
grant execute on function public.set_habit_state(uuid, public.habit_state) to authenticated;
