import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';


// Testy migrací v PGlite (Postgres ve WASM) bez Dockeru. auth schéma a pg_cron jsou nahrazené.
const dir = new URL('../migrations/', import.meta.url);
const db = new PGlite();
const q = async (sql, p) => (await db.query(sql, p)).rows;
const ok = (cond, msg) => { console.log((cond ? 'OK   ' : 'FAIL ') + msg); if (!cond) process.exitCode = 1; };

await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
  grant usage on schema public to authenticated;
`);
for (const f of fs.readdirSync(dir).sort()) {
  let sql = fs.readFileSync(new URL(f, dir), 'utf8');
  sql = sql.split('\n').filter(l => !/pg_cron|cron\.schedule/.test(l)).join('\n');
  await db.exec(sql);
  console.log('migrace', f);
}

const U = '11111111-1111-1111-1111-111111111111';
await q(`insert into auth.users values ($1, 'a@b.cz')`, [U]);
const [{ t }] = await q(`select app.local_today($1) t`, [U]);
ok((await q(`select * from profile`)).length === 1, 'signup vytvoří profil');
ok((await q(`select last_closed_date from streak`))[0].last_closed_date.getTime() === new Date(t.getTime() - 864e5).getTime(), 'last_closed = včera');

// jako přihlášený uživatel
const asUser = async (fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${U}', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); }
};
const ids = await asUser(async () => {
  const r = [];
  for (const n of ['Voda', 'Kliky', 'Těžká věc']) r.push((await q(`insert into habit (name, type) values ($1, $2) returning id`, [n, n === 'Těžká věc' ? 'check_note' : 'check']))[0].id);
  return r;
});
ok((await q(`select count(*)::int c from habit_period where active_from = $1::date + 1`, [t]))[0].c === 3, 'nový návyk se počítá od zítřka');

// posun do minulosti: aktivní 5 dní zpět, neuzavřeno 6 dní
await q(`update habit_period set active_from = $1::date - 5`, [t]);
await q(`update streak set last_closed_date = $1::date - 7`, [t]);
// dny -5..-1: splněno 3,2,1,2,0 (laťka 2 ze 3)
const plan = { 5: 3, 4: 2, 3: 1, 2: 2, 1: 0 };
for (const [back, n] of Object.entries(plan))
  for (let i = 0; i < n; i++) await q(`insert into habit_log (habit_id, user_id, local_date) values ($1, $2, $3::date - $4::int)`, [ids[i], U, t, +back]);
await q(`select app.close_due_days()`);
const sums = await q(`select (local_date - $1::date) d, done_count, required_count, status from day_summary order by local_date`, [t]);
console.log(sums.map(s => `${s.d}:${s.done_count}/${s.required_count}:${s.status}`).join('  '));
let s = (await q(`select * from streak`))[0];
ok(s.current_length === 0 && s.longest_length === 2, `série po uzávěrce 0, nejdelší 2 (je ${s.current_length}/${s.longest_length})`);
ok(sums[0].status === 'skipped', 'den bez aktivních návyků = skipped');

// doplnění včerejška jako uživatel → přepočet
await asUser(() => q(`insert into habit_log (habit_id, local_date) values ($1, $3::date - 1), ($2, $3::date - 1)`, [ids[0], ids[1], t]));
s = (await q(`select * from streak`))[0];
ok(s.current_length === 2, `doplnění včerejška vrátí sérii na 2 (je ${s.current_length})`);

// mimo okno
let err = null;
try { await asUser(() => q(`insert into habit_log (habit_id, local_date) values ($1, $2::date - 2)`, [ids[2], t])); } catch (e) { err = e.message; }
ok(err === 'Tento den už nejde upravit', 'předevčírem nejde zapsat');

// upsert: starší logged_at prohraje
await asUser(async () => {
  await q(`insert into habit_log (habit_id, local_date, note) values ($1, $2, 'nová') on conflict (habit_id, local_date) do update set done = excluded.done, note = excluded.note, logged_at = excluded.logged_at`, [ids[2], t]);
  await q(`insert into habit_log (habit_id, local_date, note, logged_at) values ($1, $2, 'stará', now() - interval '1 hour') on conflict (habit_id, local_date) do update set habit_id = excluded.habit_id, local_date = excluded.local_date, done = excluded.done, note = excluded.note, logged_at = excluded.logged_at`, [ids[2], t]);
});
ok((await q(`select note from habit_log where habit_id = $1 and local_date = $2`, [ids[2], t]))[0].note === 'nová', 'starší zápis nepřepíše novější');

// cizí uživatel nic nevidí
const U2 = '22222222-2222-2222-2222-222222222222';
await q(`insert into auth.users values ($1, 'c@d.cz')`, [U2]);
await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${U2}', false);`);
ok((await q(`select * from habit_log`)).length === 0 && (await q(`select * from habit`)).length === 0, 'RLS: cizí data neviditelná');
err = null; try { await q(`insert into habit_log (habit_id, local_date) values ($1, $2)`, [ids[0], t]); } catch (e) { err = e.message; }
ok(err !== null, 'RLS/FK: zápis do cizího návyku selže');
err = null; try { await q(`update streak set current_length = 99`); } catch (e) { err = e.message; }
ok(err !== null, 'sérii klient nezmění');
await db.exec(`reset role;`);

// get_today + pozastavení
const today = await asUser(async () => {
  await q(`update habit set state = 'paused' where id = $1`, [ids[1]]);
  return (await q(`select get_today() j`))[0].j;
});
console.log(JSON.stringify(today.today), 'streak', JSON.stringify(today.streak), 'habits', today.habits.length);
ok(today.today.active_count === 2 && today.habits.length === 2, 'pozastavený návyk se dnes nepočítá');
ok((await q(`select active_to - $2::date d from habit_period where habit_id = $1`, [ids[1], t]))[0].d === 0, 'úsek uzavřen dneškem');
