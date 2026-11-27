# RULE – habit tracker s lenochodem Lazy

Aplikace se jmenuje **RULE** (název v UI, manifestu, e-mailech). Lazy je jen avatar uvnitř aplikace, ne její název.

Osobní gamifikovaná PWA pro postupné zavádění návyků (styl Duolingo). Zatím pro jednoho uživatele (iPhone), ale data a kód musí počítat s více uživateli.

## Podklady (čti před prací)

- `docs/business-analyza.md` – co a proč (vize, funkce, gamifikace)
- `docs/technicka-analyza.md` – jak (stack, datový model, pravidla, API, fáze, hraniční případy)
- `docs/knihovna-navyku.md` – návrhy návyků do knihovny se zdroji
- `docs/lazy-hlasky.md` – tone of voice avatara Lazy a 108 hlášek

Když se podklady a tento soubor rozcházejí, platí `docs/technicka-analyza.md`. Na nejasnosti se zeptej, nic nedomýšlej.

## Stack (potvrzeno)

- Klient: PWA, React + TypeScript (Vite), vlastní service worker, Web Push (VAPID)
- Backend: Supabase – PostgreSQL s row-level security, Edge Functions (TypeScript), pg_cron
- Přihlášení: Supabase Auth, jednorázový kód e-mailem přes vlastní SMTP (Gmail, heslo aplikace). Vestavěný e-mail Supabase nestačí: bez vlastního SMTP nejde upravit šablonu a e-mail obsahuje jen odkaz, který se na iPhonu otevře v Safari mimo PWA. Šablona Magic Link musí obsahovat `{{ .Token }}`.
- Hosting: GitHub Pages (jen statické soubory, veškerá serverová logika v Supabase)

## Potvrzená pravidla

- Další návyk se odemkne, když nejnovější návyk má ≥ 80 % úspěšnost za 14 dní a uživatel v check-inu potvrdí; starší návyky neblokují.
- Týden před odemčením nabídka 3 návyků z knihovny + vlastní; volba měnitelná do odemčení.
- Návyk „nejde“: < 50 % po 14 dnech → návrh zmenšení; po dalších 14 dnech stále pod → návrh výměny. Rozhoduje vždy uživatel.
- Odpověď „ještě ne“ na check-in → další dotaz za 7 dní.
- Série: den splněný, když `done ≥ max(1, ceil(active × 0,5))`. Zmrazení: start 2, strop 2, +1 za 7 splněných dní v řadě, použije se automaticky, ale jen při běžící sérii (> 0); zmrazený den vynuluje počítadlo 7 dní.
- „Zvládnutý“ návyk: 66 dní od zavedení a ≥ 80 %.
- Den končí ve 3:00 místního času; včerejšek lze doplnit do 24 h po uzávěrce.
- Notifikace: připomínky podle času každého návyku; ostatní systémové nejvýš jednou denně ráno; večer (21:00, nastavitelné) jedno souhrnné upozornění jen na nezapsané návyky.
- Pravidla hry jsou konfigurační hodnoty v tabulce `settings`, ne konstanty v kódu.

## Zásady pro kód

- Pravidla (série, úspěšnost, odemykání) se počítají jen na serveru; klient zobrazuje.
- Plnění se ukládá jako místní kalendářní den (`local_date`), zápis je idempotentní (`habit_id` + `local_date`).
- Každá tabulka má `user_id`, přístup vynucuje RLS.
- UI i hlášky česky; hlášky Lazyho jen ze šablon v `docs/lazy-hlasky.md`, čísla skloňovat (1 den, 3 dny, 7 dní).
- Tajné klíče (VAPID private key, service role) nikdy do klienta ani do repozitáře.

## Postup

Stavět po fázích z technické analýzy, každou dotáhnout do použitelného stavu:

1. Jádro: přihlášení, PWA na ploše, ruční návyky, odškrtávání s poznámkou, denní uzávěrka, série bez zmrazení.
2. Připomínky a Lazy: Web Push, připomínky, hlášky, cesta série, zmrazení.
3. Adaptivní postup: knihovna, onboarding, úspěšnost, check-iny, výběr a odemykání, zmenšení a výměna.
4. Gamifikace a přehledy: odznaky, levely, milníky, statistiky, offline fronta. Export dat se nedělá (zrušeno uživatelem).

Začni fází 1: nejdřív navrhni strukturu repozitáře a SQL migrace a nech si je odsouhlasit.
