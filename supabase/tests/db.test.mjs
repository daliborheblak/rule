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
  await q(`update habit set state = 'paused' where id = $1`, [ids[1]]);
  return (await q(`select get_today() j`))[0].j;
});
ok(today.today.active_count === 2 && today.habits.length === 2, 'pozastavený návyk se dnes nepočítá');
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
ok((await q(`select count(*)::int c from lazy_message`))[0].c === 108, '108 šablon hlášek');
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
await q(`update settings set morning_notify_time = (now() at time zone 'Europe/Prague')::time where user_id = $1`, [G]);
rows = await q(`select * from claim_notifications($1)`, [secret]);
ok(rows.length === 1 && rows[0].tag === 'morning', `ranní zmrazení: ${rows[0]?.body}`);

console.log(failed ? `\n${failed} testů selhalo` : '\nVše prošlo');
process.exitCode = failed ? 1 : 0;
