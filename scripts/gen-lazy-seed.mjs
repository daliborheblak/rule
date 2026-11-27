// Vygeneruje migraci se šablonami hlášek z docs/lazy-hlasky.md (jediný zdroj textů).
// Spuštění: node scripts/gen-lazy-seed.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const EVENTS = {
  'Připomínka návyku': 'reminder',
  'Splněný návyk': 'habit_done',
  'Splněný den': 'day_done',
  'Večerní upozornění na nezapsané návyky': 'evening',
  'Použité zmrazení': 'freeze_used',
  'Ztracená série': 'streak_lost',
  'Nový odznak': 'badge',
  'Nový level': 'level',
  'Check-in: připravenost na nový návyk': 'checkin_ready',
  'Nabídka dalšího návyku (týden předem)': 'next_offer',
  'Odemčení nového návyku': 'unlock',
  'Návrh zmenšení nebo výměny': 'struggle',
};
const MOODS = { popichující: 'teasing', spokojená: 'content', oslavující: 'celebrating', spící: 'sleeping', klidná: 'calm' };

const md = readFileSync(new URL('../docs/lazy-hlasky.md', import.meta.url), 'utf8');
const rows = [];
let current = null;
for (const line of md.split(/\r?\n/)) {
  const head = line.match(/^\*\*(.+?)\*\* · nálada (\S+)/);
  if (head) {
    const event = EVENTS[head[1]];
    const mood = MOODS[head[2]];
    if (!event || !mood) throw new Error(`Neznámá sekce nebo nálada: ${line}`);
    current = { event, mood };
    continue;
  }
  const item = line.match(/^(\d+)\. (.+)$/);
  if (item && current) rows.push({ ...current, n: Number(item[1]), text: item[2].trim() });
}

const counts = {};
for (const r of rows) counts[r.event] = (counts[r.event] ?? 0) + 1;
for (const e of Object.values(EVENTS)) if (counts[e] !== 9) throw new Error(`Událost ${e} má ${counts[e] ?? 0} hlášek, čekám 9`);

const q = (s) => `'${s.replace(/'/g, "''")}'`;
const sql = `-- VYGENEROVÁNO skriptem scripts/gen-lazy-seed.mjs z docs/lazy-hlasky.md, ručně neupravovat.
-- Šablony hlášek Lazyho (${rows.length}). Katalog je společný pro všechny uživatele, proto bez user_id.

create type public.lazy_mood as enum ('content', 'teasing', 'calm', 'celebrating', 'sleeping');

create table public.lazy_message (
  id    smallint generated always as identity primary key,
  event text not null,
  mood  public.lazy_mood not null,
  n     smallint not null,
  text  text not null,
  unique (event, n)
);

alter table public.lazy_message enable row level security;
revoke all on public.lazy_message from anon, authenticated;
grant select on public.lazy_message to authenticated;
create policy lazy_message_select on public.lazy_message for select to authenticated using (true);

insert into public.lazy_message (event, mood, n, text) values
${rows.map((r) => `  (${q(r.event)}, ${q(r.mood)}, ${r.n}, ${q(r.text)})`).join(',\n')};
`;
writeFileSync(new URL('../supabase/migrations/20261128000100_lazy_messages.sql', import.meta.url), sql);
console.log(`ok, ${rows.length} hlášek`);
