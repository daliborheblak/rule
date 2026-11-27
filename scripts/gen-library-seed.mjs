// Vygeneruje migraci s knihovnou návyků z docs/knihovna-navyku.md (řádky s Volba = Zařadit).
// Spuštění: npm run library-seed
import { readFileSync, writeFileSync } from 'node:fs';

// Zmenšená verze = návrh 50 % startovní podoby; uživatel ji při zmenšení může přepsat.
// U návyků bez čísla zůstává prázdná a uživatel si ji napíše sám.
const TINY = {
  'Chůze, denní kroky': '3500 kroků / den',
  'Posilování': '10 kliků po ránu',
  'Meditace všímavosti': '1 minuta dechu po ránu',
  'Deník vděčnosti': '2 věci, za které jsem vděčný, před spaním',
  'Sklenice vody ráno': 'půl sklenice vody hned po probuzení',
  'Ovoce nebo zelenina k jídlu': 'půl kusu ovoce či zeleniny během dne',
};
const TYPE = { 'odškrtnutí': 'check', 's poznámkou': 'check_note' };

const md = readFileSync(new URL('../docs/knihovna-navyku.md', import.meta.url), 'utf8');
const clean = (s) => s.replace(/&#32;/g, ' ').replace(/\\~/g, '~').replace(/\s+/g, ' ').trim();

const rows = [];
for (const line of md.split(/\r?\n/)) {
  if (!line.startsWith('|') || line.includes('---') || line.includes('| Oblast |')) continue;
  const cells = line.split('|').slice(1, -1).map(clean);
  if (cells.length !== 8) throw new Error(`Řádek nemá 8 sloupců: ${line}`);
  const [category, name, start, record, research, evidence, source, choice] = cells;
  if (choice !== 'Zařadit') continue;
  const type = TYPE[record];
  if (!type) throw new Error(`Neznámý typ záznamu „${record}“ u ${name}`);
  const links = [...source.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)];
  rows.push({
    category, name, start, type, research, evidence,
    source_text: links.length ? links.map((m) => m[1]).join(', ') : source === '–' ? null : source,
    source_url: links[0]?.[2] ?? null,
    tiny: TINY[name] ?? null,
  });
}
for (const k of Object.keys(TINY)) if (!rows.some((r) => r.name === k)) throw new Error(`TINY: návyk „${k}“ v knihovně není`);

const q = (s) => (s === null || s === undefined ? 'null' : `'${String(s).replace(/'/g, "''")}'`);
const sql = `-- VYGENEROVÁNO skriptem scripts/gen-library-seed.mjs z docs/knihovna-navyku.md, ručně neupravovat.
-- Knihovna návyků (${rows.length}). Katalog je společný pro všechny uživatele, proto bez user_id.

create table public.library_habit (
  id              uuid primary key default gen_random_uuid(),
  sort            smallint not null unique,
  category        text not null,
  name            text not null unique,
  start_version   text not null,           -- podoba, se kterou návyk začíná
  tiny_version    text,                    -- návrh zmenšené podoby (50 %), lze přepsat
  default_type    public.habit_type not null,
  research_note   text not null,
  evidence        text not null,
  source_text     text,
  source_url      text
);

alter table public.library_habit enable row level security;
revoke all on public.library_habit from anon, authenticated;
grant select on public.library_habit to authenticated;
create policy library_habit_select on public.library_habit for select to authenticated using (true);

insert into public.library_habit
  (sort, category, name, start_version, tiny_version, default_type, research_note, evidence, source_text, source_url) values
${rows.map((r, i) => `  (${i + 1}, ${q(r.category)}, ${q(r.name)}, ${q(r.start)}, ${q(r.tiny)}, ${q(r.type)}, ${q(r.research)}, ${q(r.evidence)}, ${q(r.source_text)}, ${q(r.source_url)})`).join(',\n')};
`;
writeFileSync(new URL('../supabase/migrations/20261129000100_library.sql', import.meta.url), sql);
console.log(`ok, ${rows.length} návyků v knihovně`);
