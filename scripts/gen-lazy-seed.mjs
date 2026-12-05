// Vygeneruje migraci s aktuálními šablonami hlášek z docs/lazy-hlasky.md (jediný zdroj textů).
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
  'Návyk navíc': 'extra_habit',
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

// Kontrola gramatiky: žádná šablona nesmí mít číselnou proměnnou jako podmět
// slovesa, které se s číslem shoduje („Zbývá 2 návyky“).
for (const r of rows) {
  if (/(Zbývá|Zbývají|Čeká|Čekají|Zbylo|Chybí)\s+\{(zbyva|zmrazeni|serie|dny|nejdelsi)\}/.test(r.text)) {
    throw new Error(`Shoda s číslem: ${r.event} #${r.n}: ${r.text}`);
  }
}

// Tabulka lazy_message už v databázi existuje (migrace 20261128000100), proto se texty
// posílají novou migrací jako upsert podle (event, n).
// Spuštění: npm run lazy-seed -- <časové razítko migrace, např. 20261201000200>
const stamp = process.argv[2];
if (!/^\d{14}$/.test(stamp ?? '')) {
  console.error('Zadej časové razítko nové migrace: npm run lazy-seed -- 20261201000200');
  process.exit(1);
}
const q = (s) => `'${s.replace(/'/g, "''")}'`;
const sql = `-- VYGENEROVÁNO skriptem scripts/gen-lazy-seed.mjs z docs/lazy-hlasky.md, ručně neupravovat.
-- Aktualizace šablon hlášek Lazyho (${rows.length}).

insert into public.lazy_message (event, mood, n, text) values
${rows.map((r) => `  (${q(r.event)}, ${q(r.mood)}, ${r.n}, ${q(r.text)})`).join(',\n')}
on conflict (event, n) do update set mood = excluded.mood, text = excluded.text;
`;
const out = new URL(`../supabase/migrations/${stamp}_lazy_messages_update.sql`, import.meta.url);
writeFileSync(out, sql);
console.log(`ok, ${rows.length} hlášek → ${out.pathname.split('/').pop()}`);
