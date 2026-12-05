// Testy migrací v PGlite (Postgres ve WASM) bez Dockeru.
// Supabase auth, pg_cron a pg_net jsou nahrazené / vynechané.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';

const dir = new URL('../migrations/', import.meta.url);
const db = new PGlite();
const q = async (sql, p) => (await db.query(sql, p)).rows;
let failed = 0;
const ok = (cond, msg) => {
  console.log((cond ? 'OK   ' : 'FAIL ') + msg);
  if (!cond) failed++;
};

await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
  grant usage on schema public to authenticated;
`);
for (const f of fs.readdirSync(dir).sort()) {
  const sql = fs.readFileSync(new URL(f, dir), 'utf8')
    .split('\n').filter((l) => !/pg_cron|pg_net|cron\.schedule/.test(l)).join('\n');
  await db.exec(sql);
  console.log('migrace', f);
}

const asUser = async (uid, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try { return await fn(); }
  finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); }
};
const newUser = async (uid, email) => {
  await q(`insert into auth.users values ($1, $2)`, [uid, email]);
  return (await q(`select app.local_today($1) t`, [uid]))[0].t;
};
const addHabits = (uid, names) => asUser(uid, async () => {
  const ids = [];
  for (const n of names) ids.push((await q(`insert into habit (name) values ($1) returning id`, [n]))[0].id);
  return ids;
});
// posune historii: návyky aktivní od t-from, neuzavřeno od t-from-1
const rewind = async (uid, t, from) => {
  await q(`update habit_period set active_from = $2::date - $3::int where user_id = $1`, [uid, t, from]);
  await q(`update habit set started_on = $2::date - $3::int, window_from = $2::date - $3::int where user_id = $1`, [uid, t, from]);
  await q(`update streak set last_closed_date = $2::date - $3::int where user_id = $1`, [uid, t, from + 1]);
};
const logDays = async (uid, habitId, t, backs) => {
  for (const b of backs) await q(`insert into habit_log (habit_id, user_id, local_date) values ($1, $2, $3::date - $4::int)`, [habitId, uid, t, b]);
};
const summary = async (uid, t) =>
  (await q(`select (local_date - $2::date) d, status from day_summary where user_id = $1 order by local_date`, [uid, t]))
    .map((s) => `${s.d}:${s.status}`).join(' ');
const streak = async (uid) => (await q(`select * from streak where user_id = $1`, [uid]))[0];

// ===========================================================================
console.log('\n— Fáze 1: den, série, okno, RLS (bez zmrazení)');
const U = '11111111-1111-1111-1111-111111111111';
const t = await newUser(U, 'a@b.cz');
ok((await q(`select * from profile where user_id = $1`, [U])).length === 1, 'signup vytvoří profil');
await q(`update settings set start_freezes = 0 where user_id = $1`, [U]);
const ids = await asUser(U, async () => {
  const r = [];
  for (const n of ['Voda', 'Kliky', 'Těžká věc'])
    r.push((await q(`insert into habit (name, type) values ($1, $2) returning id`, [n, n === 'Těžká věc' ? 'check_note' : 'check']))[0].id);
  return r;
});
ok((await q(`select count(*)::int c from habit_period where user_id = $1 and active_from = $2::date + 1`, [U, t]))[0].c === 3,
  'nový návyk se počítá od zítřka');

await rewind(U, t, 5);
await q(`update streak set last_closed_date = $1::date - 7 where user_id = $2`, [t, U]);
const plan = { 5: 3, 4: 2, 3: 1, 2: 2, 1: 0 }; // splněno z 3, laťka 2
for (const [back, n] of Object.entries(plan))
  for (let i = 0; i < n; i++) await logDays(U, ids[i], t, [+back]);
await q(`select app.close_due_days()`);
ok((await summary(U, t)) === '-6:skipped -5:done -4:done -3:missed -2:done -1:missed', `souhrny dní (${await summary(U, t)})`);
let s = await streak(U);
ok(s.current_length === 0 && s.longest_length === 2, `série 0, nejdelší 2 (je ${s.current_length}/${s.longest_length})`);
ok(s.lost_on?.getTime() === new Date(t.getTime() - 864e5).getTime(), 'lost_on = včera');

await asUser(U, () => q(`insert into habit_log (habit_id, local_date) values ($1, $3::date - 1), ($2, $3::date - 1)`, [ids[0], ids[1], t]));
s = await streak(U);
ok(s.current_length === 2 && s.lost_on?.getTime() === new Date(t.getTime() - 3 * 864e5).getTime(), `doplnění včerejška vrátí sérii na 2 (je ${s.current_length})`);

let err = null;
try { await asUser(U, () => q(`insert into habit_log (habit_id, local_date) values ($1, $2::date - 2)`, [ids[2], t])); } catch (e) { err = e.message; }
ok(err === 'Tento den už nejde upravit', 'předevčírem nejde zapsat');

await asUser(U, async () => {
  const up = `on conflict (habit_id, local_date) do update set habit_id = excluded.habit_id, local_date = excluded.local_date,
              done = excluded.done, note = excluded.note, logged_at = excluded.logged_at`;
  await q(`insert into habit_log (habit_id, local_date, note) values ($1, $2, 'nová') ${up}`, [ids[2], t]);
  await q(`insert into habit_log (habit_id, local_date, note, logged_at) values ($1, $2, 'stará', now() - interval '1 hour') ${up}`, [ids[2], t]);
});
ok((await q(`select note from habit_log where habit_id = $1 and local_date = $2`, [ids[2], t]))[0].note === 'nová', 'starší zápis nepřepíše novější');

const U2 = '22222222-2222-2222-2222-222222222222';
await newUser(U2, 'c@d.cz');
await asUser(U2, async () => {
  ok((await q(`select * from habit_log`)).length === 0 && (await q(`select * from habit`)).length === 0, 'RLS: cizí data neviditelná');
  err = null; try { await q(`insert into habit_log (habit_id, local_date) values ($1, $2)`, [ids[0], t]); } catch (e) { err = e.message; }
  ok(err !== null, 'RLS/FK: zápis do cizího návyku selže');
  err = null; try { await q(`update streak set current_length = 99`); } catch (e) { err = e.message; }
  ok(err !== null, 'sérii klient nezmění');
  err = null; try { await q(`select claim_notifications('x')`); } catch (e) { err = e.message; }
  ok(err !== null, 'klient nesmí volat claim_notifications');
});

const today = await asUser(U, async () => {
  await q(`select set_habit_state($1, 'paused')`, [ids[1]]);
  return (await q(`select get_today() j`))[0].j;
});
ok(today.today.active_count === 2 && today.habits.length === 2, 'pozastavený návyk se dnes nepočítá');

await asUser(U, async () => {
  const tryIt = async (sql, p) => { try { await q(sql, p); return null; } catch (e) { return e.message; } };
  ok(await tryIt(`update habit set state = 'mastered' where id = $1`, [ids[0]]) !== null, 'klient nesmí přímo měnit stav návyku');
  ok(await tryIt(`select set_habit_state($1, 'mastered')`, [ids[0]]) !== null, 'zvládnutý nejde nastavit ručně');
  ok(await tryIt(`select set_habit_state($1, 'stable')`, [ids[1]]) !== null, 'pozastavený nejde přepnout na stabilní');
  ok(await tryIt(`insert into habit (name, started_on) values ('X', '2000-01-01')`) !== null, 'klient nevyplní started_on');
  ok(await tryIt(`insert into habit (name, state) values ('X', 'mastered')`) !== null, 'klient nevyplní stav při vložení');
});
await asUser(U2, async () => {
  let e = null; try { await q(`select set_habit_state($1, 'archived')`, [ids[0]]); } catch (x) { e = x.message; }
  ok(e !== null, 'cizí návyk nejde přepnout');
});
ok((await q(`select state from habit where id = $1`, [ids[0]]))[0].state === 'learning', 'stav cizího návyku se nezměnil');
{
  const S = '5a5a5a5a-5a5a-5a5a-5a5a-5a5a5a5a5a5a';
  await newUser(S, 's@b.cz');
  const [sh] = await addHabits(S, ['Stav']);
  await asUser(S, async () => {
    await q(`select set_habit_state($1, 'archived')`, [sh]);
    await q(`select set_habit_state($1, 'learning')`, [sh]);
  });
  ok((await q(`select state from habit where id = $1`, [sh]))[0].state === 'learning', 'ukončený návyk jde obnovit');
}
ok(today.path.length === 6 && today.path[5].status === 'done', `cesta série má uzavřené dny (${today.path.length})`);

// ===========================================================================
console.log('\n— Fáze 2: zmrazení');
const F = '33333333-3333-3333-3333-333333333333';
const tf = await newUser(F, 'f@f.cz');
const [fh] = await addHabits(F, ['Voda']);
await rewind(F, tf, 10);
await logDays(F, fh, tf, [10, 9, 8, 7, 6, 5, 4]); // 7 splněných, pak 3 nesplněné
await q(`select app.close_due_days()`);
s = await streak(F);
ok((await summary(F, tf)) === '-10:done -9:done -8:done -7:done -6:done -5:done -4:done -3:frozen -2:frozen -1:missed',
  `2 zmrazení, pak ztráta (${await summary(F, tf)})`);
ok(s.current_length === 0 && s.freezes_available === 0 && s.longest_length === 7, 'série 0, zmrazení 0, nejdelší 7');

await asUser(F, () => q(`insert into habit_log (habit_id, local_date) values ($1, $2::date - 1)`, [fh, tf]));
s = await streak(F);
ok(s.current_length === 8, `doplnění včerejška: série 8 přes zmrazené dny (je ${s.current_length})`);

await asUser(F, () => q(`insert into habit_log (habit_id, local_date) values ($1, $2::date - 1)
  on conflict (habit_id, local_date) do update set done = false, logged_at = now()`, [fh, tf]));
const G = '44444444-4444-4444-4444-444444444444';
const tg = await newUser(G, 'g@g.cz');
const [gh] = await addHabits(G, ['Voda']);
await rewind(G, tg, 9);
await logDays(G, gh, tg, [8, 7, 6, 5, 4, 3, 2]); // -9 nesplněn při nulové sérii, pak 7 splněných, -1 nesplněn
await q(`select app.close_due_days()`);
s = await streak(G);
ok((await summary(G, tg)).startsWith('-9:missed') && (await summary(G, tg)).endsWith('-1:frozen') && s.freezes_available === 1,
  `při nulové sérii se zmrazení nepoužije (${await summary(G, tg)}, zbývá ${s.freezes_available})`);

const R = '66666666-6666-6666-6666-666666666666';
const tr = await newUser(R, 'r@r.cz');
const [rh] = await addHabits(R, ['Voda']);
await rewind(R, tr, 9);
await logDays(R, rh, tr, [9, 7, 6, 5, 4, 3, 2, 1]); // splněno, zmrazeno, 7 splněných
await q(`select app.close_due_days()`);
s = await streak(R);
ok((await summary(R, tr)).startsWith('-9:done -8:frozen') && s.freezes_available === 2 && s.current_length === 8,
  `7 splněných dní v řadě doplní zmrazení (zbývá ${s.freezes_available}, série ${s.current_length})`);

const H = '55555555-5555-5555-5555-555555555555';
const th = await newUser(H, 'h@h.cz');
const [hh] = await addHabits(H, ['Voda']);
await rewind(H, th, 4);
await logDays(H, hh, th, [4, 2]);
await q(`update settings set freezes_since = $2::date - 1 where user_id = $1`, [H, th]);
await q(`select app.close_due_days()`);
ok((await summary(H, th)) === '-4:done -3:missed -2:done -1:frozen', `zmrazení až od freezes_since (${await summary(H, th)})`);

// ===========================================================================
console.log('\n— Fáze 2: hlášky');
ok((await q(`select count(*)::int c from lazy_message`))[0].c === 117, '117 šablon hlášek');
const r = (await q(`select app.render_message('{serie}|{nejdelsi}|{zbyva}|{zmrazeni}|„{navyk}“', $1) x`,
  [{ serie: 3, nejdelsi: 1, zbyva: 5, zmrazeni: 2, navyk: 'Voda' }]))[0].x;
ok(r === '3 dny|1 den|5 návyků|2 zmrazení|„Voda“', `dosazení a skloňování (${r})`);
let prev = null, repeated = false;
for (let i = 0; i < 30; i++) {
  const id = (await q(`select (app.pick_message($1, 'habit_done')).id`, [F]))[0].id;
  if (id === prev) repeated = true;
  prev = id;
}
ok(!repeated, 'stejná hláška se neopakuje dvakrát po sobě');

await addHabits(U2, ['Voda']);
const tl = await asUser(U2, async () => (await q(`select get_today() j`))[0].j);
ok(tl.lazy?.event === 'reminder' && tl.lazy.text.includes('„Voda“'), `bez události: připomínka prvního návyku (${tl.lazy?.text})`);
const again = await asUser(U2, async () => (await q(`select get_today() j`))[0].j);
ok(again.lazy.text === tl.lazy.text, 'hláška se při obnovení nemění');

// dohnané uzávěrky přidělily i odznak; tady se testuje ranní hláška bez události
await q(`delete from lazy_screen where user_id in ($1, $2)`, [F, G]);
const tlost = await asUser(F, async () => (await q(`select get_today() j`))[0].j);
ok(tlost.lazy?.event === 'streak_lost', `po ztrátě série: ${tlost.lazy?.event} – ${tlost.lazy?.text}`);

const tfz = await asUser(G, async () => {
  return (await q(`select get_today() j`))[0].j;
});
ok(tfz.lazy?.event === 'freeze_used', `po zmrazení: ${tfz.lazy?.event} – ${tfz.lazy?.text}`);

const after = await asUser(G, async () => {
  await q(`insert into habit_log (habit_id, local_date) values ($1, $2)`, [gh, tg]);
  return (await q(`select get_today() j`))[0].j;
});
ok(after.lazy?.event === 'day_done' && after.today.met, `splněná laťka dne: ${after.lazy?.text}`);
const undo = await asUser(G, async () => {
  await q(`update habit_log set done = false, logged_at = now() where habit_id = $1 and local_date = $2`, [gh, tg]);
  return (await q(`select get_today() j`))[0].j;
});
ok(undo.lazy?.event !== 'day_done' && !undo.today.met, `vrácení odškrtnutí zruší hlášku dne (${undo.lazy?.event})`);

// ===========================================================================
console.log('\n— Fáze 2: notifikace');
const secret = (await q(`select value from app.runtime_config where key = 'cron_secret'`))[0].value;
err = null; try { await q(`select * from claim_notifications('spatne')`); } catch (e) { err = e.message; }
ok(err === 'Neplatné volání', 'špatné tajemství odmítnuto');

await asUser(F, () => q(`insert into push_subscription (endpoint, p256dh, auth) values ('https://web.push.apple.com/x', 'k', 'a')`));
await q(`update habit set reminder_time = (now() at time zone 'Europe/Prague')::time - interval '2 minutes' where id = $1`, [fh]);
await q(`update settings set evening_summary_time = (now() at time zone 'Europe/Prague')::time - interval '1 minute',
         morning_notify_time = (now() at time zone 'Europe/Prague')::time + interval '2 hours' where user_id = $1`, [F]);
let rows = await q(`select * from claim_notifications($1)`, [secret]);
const rem = rows.find((x) => x.tag.startsWith('reminder-'));
const eve = rows.find((x) => x.tag === 'evening');
ok(rows.length === 2, `odeslat 2 notifikace (je ${rows.length})`);
ok(rem && rem.body.includes('Voda') && rem.url === `?habit=${fh}`, `připomínka: ${rem?.body}`);
// ne každá večerní šablona obsahuje {zbyva}; kontroluje se, že nic nezůstalo nedosazené
ok(eve && !eve.body.includes('{'), `večerní souhrn: ${eve?.body}`);
const evening = (await q(`select text from lazy_message where event = 'evening'`)).map((x) => x.text);
const rendered = await Promise.all(evening.map(async (txt) =>
  (await q(`select app.render_message($1, '{"zbyva": 2}') x`, [txt]))[0].x));
ok(rendered.every((x) => !x.includes('{')) && rendered.filter((x) => x.includes('2 návyky')).length === 8,
  'všech 9 večerních šablon se vykreslí, 8 z nich s počtem');
rows = await q(`select * from claim_notifications($1)`, [secret]);
ok(rows.length === 0, 'podruhé se nic neposílá');

await q(`insert into habit_log (habit_id, user_id, local_date) values ($1, $2, $3)`, [fh, F, tf]);
await q(`delete from notification_log where user_id = $1`, [F]);
rows = await q(`select * from claim_notifications($1)`, [secret]);
ok(rows.length === 0, 'splněný návyk se nepřipomíná a večer mlčí');

await asUser(G, () => q(`insert into push_subscription (endpoint, p256dh, auth) values ('https://web.push.apple.com/g', 'k', 'a')`));
await q(`update settings set morning_notify_time = (now() at time zone 'Europe/Prague')::time,
         evening_summary_time = (now() at time zone 'Europe/Prague')::time + interval '3 hours' where user_id = $1`, [G]);
rows = await q(`select * from claim_notifications($1)`, [secret]);
ok(rows.length === 1 && rows[0].tag === 'morning', `jedna ranní notifikace: ${rows[0]?.body}`);

// ===========================================================================
console.log('\n— Fáze 3: knihovna a onboarding');
const lib = Object.fromEntries((await q(`select name, id, sort from library_habit`)).map((r) => [r.name, r]));
ok(Object.keys(lib).length === 11, `knihovna má 11 návyků (${Object.keys(lib).length})`);
const rpc = (uid, sql, p) => asUser(uid, async () => (await q(sql, p))[0]);
const evaluate = (uid) => q(`select app.evaluate_progress($1)`, [uid]);
const onboard = (uid, items, start) => rpc(uid, `select start_onboarding($1::jsonb, $2)`, [JSON.stringify(items), start]);

const O = '77777777-7777-7777-7777-777777777777';
const to = await newUser(O, 'o@o.cz');
await onboard(O, [
  { library_habit_id: lib['Chůze, denní kroky'].id, target_text: '5000 kroků / den', reminder_time: '08:00' },
  { library_habit_id: lib['Posilování'].id },
  { name: 'Čtení', type: 'check' },
  { library_habit_id: lib['Meditace všímavosti'].id },
], 2);
let oh = await q(`select name, target_text, state, reminder_time from habit where user_id = $1 order by priority`, [O]);
ok(oh.length === 2 && oh[0].target_text === '5000 kroků / den' && oh[1].target_text === '20 kliků po ránu' && oh[0].reminder_time === '08:00:00',
  `onboarding: 2 návyky hned, vlastní cíl i startovní z knihovny (${oh.map((h) => h.target_text).join(', ')})`);
const oq = await q(`select coalesce(l.name, i.name) n from habit_queue q left join library_habit l on l.id = q.library_habit_id
                    left join habit_idea i on i.id = q.idea_id where q.user_id = $1 order by position`, [O]);
ok(oq.map((x) => x.n).join('|') === 'Čtení|Meditace všímavosti', `zbytek je pořadí priorit (${oq.map((x) => x.n).join('|')})`);
err = null; try { await onboard(O, [{ name: 'X' }], 1); } catch (e) { err = e.message; }
ok(err?.startsWith('Návyky už máš'), 'onboarding podruhé nejde');
ok((await rpc(O, `select get_today() j`)).j.onboarding_needed === false, 'po onboardingu už není potřeba');

const offers = (await q(`select app.build_offers($1) o`, [O]))[0].o;
ok(offers.length === 3 && offers[0].idea_id && offers[1].library_habit_id === lib['Meditace všímavosti'].id
   && offers[2].library_habit_id === lib['Pravidelný čas ulehnutí'].id,
  'nabídka: nejdřív pořadí, pak knihovna z jiné oblasti');

console.log('\n— Fáze 3: nabídka a odemčení');
await rewind(O, to, 8);
const [walk, push] = (await q(`select id from habit where user_id = $1 order by priority`, [O])).map((r) => r.id);
await logDays(O, push, to, [8, 7, 6, 5, 4, 3, 2, 1]);
await q(`select app.close_due_days()`);
let ch = (await rpc(O, `select get_today() j`)).j.choice;
ok(ch && ch.kind === 'unlock' && ch.offers.length === 3 && !ch.text.includes('{'),
  `po 7 dnech ≥ 80 % nabídka 3 návyků: ${ch?.text}`);
ok((await q(`select count(*)::int c from check_in where user_id = $1`, [O]))[0].c === 0, 'po 8 dnech ještě žádný check-in');
await rpc(O, `select choose_next($1, $2::jsonb)`, [ch.id, JSON.stringify({ idea_id: ch.offers[0].idea_id })]);
ch = (await rpc(O, `select get_today() j`)).j.choice;
ok(ch.chosen?.idea_id === ch.offers[0].idea_id, 'volbu jde uložit a do odemčení měnit');
const ideaName = ch.offers[0].name;
await rpc(O, `select start_choice_now($1)`, [ch.id]);
const on = await q(`select name, state, started_on - $2::date d from habit where user_id = $1 order by priority`, [O, to]);
ok(on.length === 3 && on[2].name === ideaName && on[2].state === 'learning' && on[2].d === 1 && on[1].state === 'learning',
  `přidat hned: zvolený návyk začíná zítra, starší zůstávají v učení (${on.map((h) => `${h.name}:${h.state}`).join(', ')})`);
ok((await rpc(O, `select get_today() j`)).j.choice == null, 'přidat hned: nabídka zmizí');
err = null; try { await rpc(O, `select start_choice_now($1)`, [ch.id]); } catch (e) { err = e.message; }
ok(err === 'Nabídka už neplatí', 'přidat hned podruhé nejde');

const Q = '88888888-8888-8888-8888-888888888888';
const tq = await newUser(Q, 'q@q.cz');
await onboard(Q, [{ name: 'Běhání' }, { library_habit_id: lib['Sklenice vody ráno'].id }], 2);
await rewind(Q, tq, 15);
const [qRun, qh] = (await q(`select id from habit where user_id = $1 order by priority`, [Q])).map((r) => r.id);
await logDays(Q, qh, tq, [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
await logDays(Q, qRun, tq, [14, 13, 12, 11, 10, 9, 8, 7]);  // 8/14 = 57 %: nejde ani nejde skvěle → zůstane v učení
await q(`select app.close_due_days()`);
let tq1 = (await rpc(Q, `select get_today() j`)).j;
ok(tq1.check_in?.kind === 'ready' && tq1.choice?.kind === 'unlock', `po 14 dnech ≥ 80 % check-in: ${tq1.check_in?.text}`);
err = null; try { await rpc(Q, `select answer_check_in($1, 'yes')`, [tq1.check_in.id]); } catch (e) { err = e.message; }
ok(err === 'Nejdřív vyber, který návyk přibude', '„ano“ bez zvoleného návyku nejde');
await rpc(Q, `select answer_check_in($1, 'not_yet')`, [tq1.check_in.id]);
await evaluate(Q);
ok((await q(`select count(*)::int c from check_in where user_id = $1`, [Q]))[0].c === 1, '„ještě ne“: další dotaz ne hned');
await q(`update check_in set answered_on = $2::date - 7 where user_id = $1`, [Q, tq]);
await evaluate(Q);
tq1 = (await rpc(Q, `select get_today() j`)).j;
ok(tq1.check_in?.kind === 'ready', '„ještě ne“: znovu za 7 dní');
await rpc(Q, `select choose_next($1, $2::jsonb)`, [tq1.choice.id, JSON.stringify({ library_habit_id: lib['Meditace všímavosti'].id })]);
await rpc(Q, `select answer_check_in($1, 'yes')`, [tq1.check_in.id]);
const qs = await q(`select name, state, started_on - $2::date d from habit where user_id = $1 order by priority`, [Q, tq]);
ok(qs[1].state === 'stable' && qs[2].name === 'Meditace všímavosti' && qs[2].state === 'learning' && qs[2].d === 1,
  'odemčeno: návyk z check-inu stabilní, nový začíná zítra');
ok(qs[0].state === 'learning', `návyk pod 80 % zůstává v učení (${qs[0].name}: ${qs[0].state})`);
ok((await q(`select event from lazy_screen where user_id = $1 and local_date = $2::date + 1`, [Q, tq]))[0]?.event === 'unlock',
  'zítra Lazy oznámí nový návyk');
const mm = (await q(`select app.morning_message($1, $2::date + 1) x`, [Q, tq]))[0].x;
ok(mm?.includes('„Meditace všímavosti“'), `ranní notifikace v den startu: ${mm}`);

console.log('\n— Fáze 3: návyk, který nejde');
const S = '99999999-9999-9999-9999-999999999999';
const ts = await newUser(S, 's@s.cz');
await onboard(S, [{ library_habit_id: lib['Posilování'].id }], 1);
await rewind(S, ts, 15);
const [sh] = (await q(`select id from habit where user_id = $1`, [S])).map((r) => r.id);
await logDays(S, sh, ts, [14, 9, 4]);
await q(`select app.close_due_days()`);
let sci = (await rpc(S, `select get_today() j`)).j.check_in;
const sciN = (await q(`select m.n from check_in c join lazy_message m on m.id = c.message_id where c.id = $1`, [sci?.id]))[0]?.n;
ok(sci?.kind === 'shrink' && sci.suggestion === '10 kliků po ránu' && [1, 2, 3, 4, 5, 8, 9].includes(sciN),
  `pod 50 %: návrh zmenšení s návrhem 50 % (${sci?.suggestion}) – ${sci?.text}`);
const msS = (await q(`select app.morning_message($1, $2) x`, [S, ts]))[0].x;
ok(msS === sci.text, 'ranní notifikace = text check-inu');
await rpc(S, `select answer_check_in($1, 'shrink', '8 kliků po ránu')`, [sci.id]);
let sr = (await q(`select target_text, shrunk_from, window_from - $2::date w from habit where id = $1`, [sh, ts]))[0];
ok(sr.target_text === '8 kliků po ránu' && sr.shrunk_from === '20 kliků po ránu' && sr.w === 0, 'zmenšeno na vlastní cíl, okno běží znovu');
await evaluate(S);
ok(!(await rpc(S, `select get_today() j`)).j.check_in, 'po zmenšení hned další check-in nepřijde');
await q(`update habit set window_from = $2::date - 14 where id = $1`, [sh, ts]);
await evaluate(S);
sci = (await rpc(S, `select get_today() j`)).j.check_in;
ok(sci?.kind === 'swap', `zmenšený stále pod 50 %: návrh výměny – ${sci?.text}`);
await rpc(S, `select answer_check_in($1, 'swap')`, [sci.id]);
const sch = (await rpc(S, `select get_today() j`)).j.choice;
ok((await q(`select state from habit where id = $1`, [sh]))[0].state === 'paused' && sch?.kind === 'swap', 'výměna: návyk pozastaven, nabídka');
await rpc(S, `select choose_next($1, $2::jsonb)`, [sch.id, JSON.stringify({ name: 'Protahování', target_text: '2 minuty' })]);
const sNew = await q(`select name, state from habit where user_id = $1 and state = 'learning'`, [S]);
ok(sNew.length === 1 && sNew[0].name === 'Protahování', 'vlastní návyk místo vyměněného začíná');

const K = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const tk = await newUser(K, 'k@k.cz');
await onboard(K, [{ name: 'Běh', target_text: '30 minut' }], 1);
await rewind(K, tk, 15);
await q(`select app.close_due_days()`);
const kci = (await rpc(K, `select get_today() j`)).j.check_in;
ok(kci?.kind === 'shrink' && kci.suggestion === '15 minut', `vlastní návyk: návrh poloviny (${kci?.suggestion})`);
await rpc(K, `select answer_check_in($1, 'keep')`, [kci.id]);
await evaluate(K);
ok(!(await rpc(K, `select get_today() j`)).j.check_in, '„nechat“: okno se posune, Lazy nevotravuje');
ok((await q(`select app.tiny_suggestion(id) x from habit where user_id = $1`, [K]))[0].x === '15 minut', 'polovina čísla');
await q(`update habit set target_text = '6 dřepů' where user_id = $1`, [K]);
ok((await q(`select app.tiny_suggestion(id) x from habit where user_id = $1`, [K]))[0].x === null, 'pod 5 bez návrhu (tvar slova by nesedl)');

console.log('\n— Fáze 3: zvládnutý návyk, statistiky, začít znovu');
const M = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const tm = await newUser(M, 'm@m.cz');
await onboard(M, [{ library_habit_id: lib['Chůze, denní kroky'].id }], 1);
await rewind(M, tm, 70);
await q(`update habit set state = 'stable' where user_id = $1`, [M]);
const [mh] = (await q(`select id from habit where user_id = $1`, [M])).map((r) => r.id);
await logDays(M, mh, tm, [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
await evaluate(M);
ok((await q(`select state from habit where id = $1`, [mh]))[0].state === 'mastered', 'po 66 dnech a ≥ 80 % zvládnutý');
const stats = await asUser(M, () => q(`select * from get_habit_stats()`));
ok(stats.length === 1 && stats[0].active_days === 14 && stats[0].done_days === 14, 'úspěšnost za 14 dní');

await rpc(U, `select reset_my_data()`);
const ideas = (await q(`select name from habit_idea where user_id = $1 order by name`, [U])).map((r) => r.name);
const ut = (await rpc(U, `select get_today() j`)).j;
ok((await q(`select count(*)::int c from habit where user_id = $1`, [U]))[0].c === 0 && ut.onboarding_needed
   && ut.streak.current === 0 && ut.streak.longest === 0 && ut.path.length === 0, 'začít znovu: vše smazáno, onboarding');
ok(ideas.join('|') === 'Kliky|Těžká věc|Voda', `vlastní návyky zůstaly v zásobníku (${ideas.join('|')})`);
await rpc(U, `select reset_my_data()`);
ok((await q(`select count(*)::int c from habit_idea where user_id = $1`, [U]))[0].c === 3, 'opakovaný reset nezdvojí nápady');
ok((await q(`select count(*)::int c from habit where user_id = $1`, [O]))[0].c === 3, 'reset se týká jen svého uživatele');

// ===========================================================================
console.log('\n— Fáze 4: odznaky, levely, milníky');
const B = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const tb = await newUser(B, 'b@b.cz');
await onboard(B, [{ name: 'Voda', type: 'check_note' }, { name: 'Kliky' }], 2);
await rewind(B, tb, 8);
const [bv, bk] = (await q(`select id from habit where user_id = $1 order by priority`, [B])).map((r) => r.id);
await logDays(B, bv, tb, [8, 7, 6, 5, 4, 3, 2, 1]);
await q(`update habit_log set note = 'poznámka ' || (local_date - $2::date) where habit_id = $1`, [bv, tb]);
await logDays(B, bk, tb, [8, 7, 6, 5, 4, 3, 2, 1]);
await q(`select app.close_due_days()`);
let bt = (await rpc(B, `select get_today() j`)).j;
const bBadges = (await q(`select name from user_badge where user_id = $1`, [B])).map((r) => r.name);
ok(bBadges.join('|') === 'Týden v řadě', `po 8 dnech odznak Týden v řadě (${bBadges.join('|')})`);
ok(bt.lazy?.event === 'badge' && bt.lazy.text.includes('Týden v řadě'), `Lazy oznámí odznak: ${bt.lazy?.text}`);
ok(bt.milestones?.badge?.name === 'Dva týdny v řadě' && bt.milestones.badge.threshold === 14, 'milník: nejbližší odznak 14 dní');
ok(bt.milestones?.unlock_on && bt.level === 1, `milník: den odemčení (${bt.milestones?.unlock_on}), level 1`);
const bm = (await q(`select app.morning_message($1, $2) x`, [B, tb]))[0].x;
ok(bm && !bm.includes('{'), `ranní notifikace: ${bm}`);

await q(`update habit set state = 'stable' where id = $1`, [bv]);
bt = (await rpc(B, `select get_today() j`)).j;
ok(bt.level === 2 && bt.lazy?.event === 'level' && bt.lazy.text.includes('2'), `stabilní návyk → level 2: ${bt.lazy?.text}`);
await q(`update habit set state = 'mastered' where id = $1`, [bv]);
bt = (await rpc(B, `select get_today() j`)).j;
ok((await q(`select name from user_badge where user_id = $1 and badge_code = 'mastered'`, [B]))[0]?.name === 'Zvládnuto: Voda'
   && bt.level === 2, 'zvládnutý → odznak „Zvládnuto: Voda“, level zůstává 2');
await q(`update habit set state = 'paused' where id = $1`, [bv]);
ok((await rpc(B, `select get_today() j`)).j.level === 1, 'pozastavený návyk se do levelu nepočítá');
ok((await q(`select count(*)::int c from user_badge where user_id = $1`, [B]))[0].c === 2, 'získané odznaky zůstávají');

console.log('\n— Fáze 4: statistiky a export');
const bs = (await rpc(B, `select get_stats() j`)).j;
const kWeeks = bs.habits.find((h) => h.name === 'Kliky').weeks;
ok(kWeeks.length === 12 && kWeeks.reduce((a, w) => a + w.active, 0) === 8 && kWeeks.reduce((a, w) => a + w.done, 0) === 8,
  `týdenní úspěšnost: 12 týdnů, 8 aktivních a 8 splněných dní`);
ok(bs.notes.length === 8 && bs.notes[0].note === 'poznámka -1' && bs.notes[0].habit === 'Voda', 'poznámky od nejnovější');
ok(bs.calendar.length === 8, `kalendář uzavřených dní (${bs.calendar.length})`);
ok(bs.badges.filter((b) => b.earned_on).length === 2 && bs.badges.some((b) => !b.earned_on && b.name === 'Rok v řadě'),
  'odznaky: získané i zbývající');
ok((await q(`select count(*)::int c from pg_proc where proname = 'export_my_data'`))[0].c === 0, 'export dat je odstraněný');
await asUser(U2, async () => {
  err = null; try { await q(`select get_today_base()`); } catch (e) { err = e.message; }
  ok(err !== null, 'get_today_base klient přímo nevolá');
});
await rpc(B, `select reset_my_data()`);
ok((await q(`select count(*)::int c from user_badge where user_id = $1`, [B]))[0].c === 0
   && (await rpc(B, `select get_today() j`)).j.level === 1, 'začít znovu smaže odznaky a level');

console.log(failed ? `\n${failed} testů selhalo` : '\nVše prošlo');
process.exitCode = failed ? 1 : 0;
