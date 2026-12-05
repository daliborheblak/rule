-- Vybraný další návyk jde přidat hned, nemusí čekat na den odemčení.
-- Návyk začíná zítra jako při běžném odemčení. Starší návyky do stabilních
-- nepřecházejí (nemají za sebou celé okno), stane se to při dalším odemčení.
-- Je-li už otevřený check-in „cítíš se na nový návyk?“, jde o běžné odemčení
-- a platí odpověď „ano“.
create function public.start_choice_now(p_choice uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := app.require_user();
  c public.next_habit_choice;
  v_ready uuid;
  v_id uuid;
begin
  select * into c from public.next_habit_choice
  where id = p_choice and user_id = v_user and status = 'open' and kind = 'unlock' for update;
  if not found then raise exception 'Nabídka už neplatí'; end if;
  if c.chosen is null then raise exception 'Nejdřív vyber, který návyk přibude'; end if;

  select id into v_ready from public.check_in where user_id = v_user and kind = 'ready' and answer is null;
  if v_ready is not null then
    perform public.answer_check_in(v_ready, 'yes');
    return;
  end if;

  v_id := app.create_habit_from(v_user, c.chosen);
  update public.next_habit_choice set status = 'done' where id = c.id;
  perform app.set_screen(v_user, app.local_today(v_user) + 1, 'unlock', '{}'::jsonb, v_id);
end $$;

revoke all on function public.start_choice_now(uuid) from public, anon;
grant execute on function public.start_choice_now(uuid) to authenticated;
