-- VYGENEROVÁNO skriptem scripts/gen-library-seed.mjs z docs/knihovna-navyku.md, ručně neupravovat.
-- Knihovna návyků (11). Katalog je společný pro všechny uživatele, proto bez user_id.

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
  (1, 'Pohyb', 'Chůze, denní kroky', '7000 kroků / den', '3500 kroků / den', 'check', 'Víc kroků denně souvisí s nižší úmrtností; přínos se vyrovnává kolem 8 000–10 000 kroků u lidí pod 60 let', 'metaanalýza 15 kohort', 'Paluch 2022, Lancet Public Health', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9289978'),
  (2, 'Pohyb', 'Posilování', '20 kliků po ránu', '10 kliků po ránu', 'check', '30–60 minut týdně souvisí s o 10–20 % nižším rizikem úmrtí; víc už další přínos neukázalo', 'metaanalýza 16 kohort', 'Momma 2022, BJSM', 'https://pubmed.ncbi.nlm.nih.gov/35228201/'),
  (3, 'Pohyb', 'Sport', 'Jakákoliv sportovní aktivita přes den (klidně procházka či pár kliků / rychlejší intervaly)', null, 'check', 'U necvičících lidí byly 3 jedno- až dvouminutové úseky denně spojeny s o 38–40 % nižší celkovou úmrtností', 'observační, UK Biobank', 'Stamatakis 2022, Nature Medicine', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9800274'),
  (4, 'Spánek', 'Pravidelný čas ulehnutí', 'v posteli ve stejný čas ±30 minut', null, 'check', 'Pravidelnost spánku předpovídala úmrtnost silněji než jeho délka', 'observační, 60 977 lidí', 'Windred 2023, Sleep', 'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10782501/'),
  (5, 'Mysl', 'Meditace všímavosti', '2 minuty dechu po ránu', '1 minuta dechu po ránu', 'check', 'Malé až střední zlepšení úzkosti, deprese a bolesti', 'metaanalýza randomizovaných studií', 'Goyal 2014, JAMA Intern Med', 'https://pubmed.ncbi.nlm.nih.gov/24395196/'),
  (6, 'Mysl', 'Deník vděčnosti', '3 věci, za které jsem vděčný, před spaním', '2 věci, za které jsem vděčný, před spaním', 'check', 'Malý účinek na příznaky deprese a úzkosti, trvá i po skončení', 'metaanalýza 27 studií', 'Cregg a Cheavens 2020', 'https://link.springer.com/article/10.1007/s10902-020-00236-6'),
  (7, 'Mysl', 'Čas v přírodě', 'procházka venku', null, 'check', 'Aspoň 120 minut týdně souvisí s lepším zdravím a pohodou; nezáleží, jak se rozloží', 'průřezová, ~20 000 lidí', 'White 2019, Scientific Reports', 'https://ore.exeter.ac.uk/repository/handle/10871/37706?show=full'),
  (8, 'Digitální', 'Omezení sociálních sítí', 'žádné sítě před snídaní', null, 'check', 'Limit kolem 30 minut denně snížil osamělost a depresi; replikace z roku 2026 účinek nepotvrdila, většina lidí limit nedodržela', 'randomizované studie, rozporné', 'Hunt 2018, replikace 2026', 'https://techcrunch.com/2018/11/09/limiting-social-media-use-reduced-loneliness-and-depression-in-new-experiment'),
  (9, 'Výživa', 'Sklenice vody ráno', 'sklenice vody hned po probuzení', 'půl sklenice vody hned po probuzení', 'check', 'Častý návyk ve studii Lally 2010 o automatizaci; slouží spíš jako snadný první návyk než pro zdravotní přínos', 'k ověření', 'Lally a kol. 2010', null),
  (10, 'Výživa', 'Ovoce nebo zelenina k jídlu', '1 kus ovoce či zeleniny během dne', 'půl kusu ovoce či zeleniny během dne', 'check', 'Také použito ve studii Lally 2010', 'k ověření', 'Lally a kol. 2010', null),
  (11, 'Osobní', 'One hard thing a day', '1 drobná nepříjemná věc', null, 'check_note', 'Vlastní návyk; přímá studie k němu není', 'bez výzkumu', null, null);
