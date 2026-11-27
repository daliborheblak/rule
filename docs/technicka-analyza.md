# Habit tracker s lenochodem Lazy – technická analýza

Nov 27, 2026 · @Dalibor

Aplikaci doporučuji postavit jako PWA s malým serverem a databází: bez serveru na iPhonu nejdou naplánované připomínky. Dokument navazuje na [business analýzu](https://claude.ai/artifact/67q2T2q6Jzo64h72F4cguk); kde business analýza nechává otázku otevřenou, je tu konkrétní návrh označený jako **návrh**.

## Doporučené řešení a stack

Jedna kódová báze v TypeScriptu: PWA klient, tenké serverové API, PostgreSQL a plánovač, který rozesílá push notifikace. Konkrétní produkty jsou příklady; vývojář může zvolit ekvivalent.

| Vrstva | Doporučení | Proč |
| --- | --- | --- |
| Klient | PWA v Reactu a TypeScriptu (např. Next.js nebo Vite) | jedna aplikace pro web i plochu iPhonu; později lze zabalit do nativní aplikace |
| Service worker | vlastní, ručně psaný | přijímá push, drží aplikaci dostupnou offline |
| API | Supabase: čtení a zápis přímo přes row-level security, pravidla hry v Edge Functions (TypeScript) | veškerá pravidla (série, odemykání) se počítají na serveru, klient jen zobrazuje |
| Databáze | Supabase (PostgreSQL), potvrzeno | relační data, snadné dotazy na úspěšnost za 14 dní |
| Plánovač | pg\_cron v Supabase volá Edge Function: každých 5 minut + denní uzávěrka | připomínky a přepočet série běží, i když je aplikace zavřená |
| Notifikace | Web Push (VAPID) | jediná cesta, jak PWA na iPhonu doručí notifikaci |
| Přihlášení | Supabase Auth, jednorázový kód e-mailem | odkaz z e-mailu by se na iPhonu otevřel v Safari, ne v nainstalované PWA |
| Hosting | GitHub Pages pro PWA (jen statické soubory); veškerá serverová logika běží v Supabase | nulová správa serveru, pro jednoho uživatele v bezplatném tarifu |

Pravidla hry (hranice 80 %, okno 14 dní, počet zmrazení) jsou konfigurační hodnoty v databázi, ne konstanty v kódu, aby šla ladit bez nasazení.

**Hosting na GitHubu:** GitHub Pages umí jen statické soubory, žádné serverové funkce ani plánovač. To nevadí, protože API, plánovač i push běží v Supabase; Pages jen doručí PWA přes HTTPS. Plánovač přes GitHub Actions se nedoporučuje, naplánované běhy mívají zpoždění.

**E-maily pro přihlášení:** vestavěný e-mail Supabase posílá jen na adresy členů týmu projektu a v omezeném počtu za hodinu ([Supabase](https://supabase.com/docs/guides/deployment/going-into-prod), [diskuze](https://github.com/orgs/supabase/discussions/15896)). Pro jediného uživatele, který je zároveň vlastníkem projektu, to stačí. Před otevřením dalším lidem se v Supabase nastaví vlastní SMTP, například Resend, Amazon SES, Postmark nebo Brevo; všechny potřebují vlastní doménu.

## Architektura

&#91;embedded content: architektura · 6 komponent ve 3 zónách\]

Telefon mluví jen s API; plánovač na serveru čte z databáze, co je potřeba připomenout, a přes push službu Apple to doručí service workeru, i když je aplikace zavřená.

## Datový model

Čtrnáct tabulek; každá nese `user_id`, takže přechod na více uživatelů nevyžaduje změnu schématu. Jediným zdrojem pravdy o plnění je `habit_log`, série a úspěšnost se z něj dají kdykoli přepočítat.

| Tabulka | Klíčová pole | Poznámka |
| --- | --- | --- |
| `user` | id, email, timezone, day\_start\_hour | časové pásmo a hodina, kdy začíná nový den |
| `settings` | success\_threshold (0.8), window\_days (14), streak\_ratio, max\_freezes (2), struggle\_threshold | laditelná pravidla hry |
| `library_habit` | id, name, tiny\_version, category, research\_note, source\_url, default\_type | knihovna ověřených návyků; `tiny_version` je zmenšená podoba |
| `habit` | id, library\_habit\_id (volitelné), name, type, state, trigger\_text, reminder\_time, priority, started\_on, shrunk\_from | návyk uživatele; `type` = check / check\_note / quantity |
| `habit_log` | habit\_id, local\_date, done, note, quantity, logged\_at | unikátní dvojice (habit\_id, local\_date); zápis je idempotentní |
| `day_summary` | local\_date, active\_count, done\_count, required\_count, status | status = splněno / zmrazeno / nesplněno; vzniká při denní uzávěrce |
| `streak` | current\_length, longest\_length, freezes\_available, last\_closed\_date | odvozená hodnota, uložená kvůli rychlosti |
| `next_habit_choice` | offered\_ids (3), chosen\_library\_id nebo custom\_name, offered\_on, planned\_unlock\_on, status | volba dalšího návyku týden předem, měnitelná do odemčení |
| `check_in` | kind (ready / struggling), habit\_id, asked\_on, answer | otázky „cítíš se na nový návyk?“ a návrhy zmenšení či výměny |
| `badge`, `user_badge` | code, name, rule; earned\_on | definice odznaků a jejich získání |
| `push_subscription`, `notification_log` | endpoint, keys; habit\_id, kind, sent\_at | zařízení pro push a ochrana proti dvojímu odeslání |
| `lazy_message` | event, tone, text, min\_streak | šablony hlášek podle události |

Datum plnění se ukládá jako místní kalendářní den (`local_date`), ne jako časové razítko, aby cestování ani změna času neposunuly splněný den.

## Životní cyklus návyku

Návyk prochází šesti stavy; přechody vyhodnocuje server při denní uzávěrce a každý zásadní krok potvrzuje uživatel v check-inu.

&#91;embedded content: životní cyklus návyku · 6 stavů\]

Horní řada je běžná cesta, spodní řada zpětnovazební cyklus pro návyk, který nejde. Hodnota 50 % je potvrzená.

**Výběr dalšího návyku (týden předem)**

1. Návyk v učení má za sebou aspoň 7 dní a dosavadní úspěšnost aspoň 80 %.
2. Server založí `next_habit_choice` se 3 návrhy: nejdřív podle priorit z onboardingu, pak z jiných kategorií knihovny; návyky, které už uživatel má, vynechá.
3. Uživatel zvolí jeden z nich nebo zadá vlastní. Volbu lze měnit až do odemčení.

**Odemčení**

1. Návyk v učení má aspoň 14 aktivních dní a úspěšnost v okně aspoň 80 %.
2. Server založí check-in „cítíš se na nový návyk?“ a připomene zvolený návyk s možností ho změnit.
3. Odpověď „ano“: návyk v učení přejde do stavu stabilní, zvolený návyk začíná další den v učení.
4. Odpověď „ještě ne“: další dotaz za 7 dní, stav se nemění.

**Když návyk nejde**

1. Po 14 dnech je úspěšnost pod `struggle_threshold` → check-in s volbami zmenšit, vyměnit, nechat.
2. Zmenšit: návyk se nahradí svou `tiny_version` (nebo vlastním textem), původní podoba se uloží do `shrunk_from` a okno 14 dní běží znovu.
3. Zmenšená verze je po dalších 14 dnech stále pod hranicí → Lazy navrhne výměnu: návyk se pozastaví a uživatel vybírá jiný stejně jako při odemčení.
4. Úspěšnost mezi oběma hranicemi neznamená žádnou akci; okno se posouvá dál a Lazy jen popichuje.

**Rozhodnutí z fáze 3 (potvrzeno uživatelem)**

- Sloupec „Malá verze na start“ v knihovně je startovní podoba návyku. Zmenšená verze je návrh 50 % startovní podoby (`tiny_version`, u vlastních návyků polovina prvního čísla, pokud vyjde aspoň 5); uživatel cíl při startu i při zmenšení vždy může přepsat. Konkrétní podoba návyku je v `habit.target_text`.
- Onboarding: výběr z knihovny i ze zásobníku nápadů, seřazení podle priority a volba, kolika návyky začít hned (zbytek je fronta pro nabídky). Nejnovější návyk = naposledy zahájený, při shodě poslední v pořadí.
- „Ano“ na check-in připravenosti: do stavu stabilní přejde návyk z check-inu a další návyky v učení s úspěšností ≥ 80 %; návyk, který nejde, zůstává v učení.
- „Nechat“ u návyku, který nejde: okno úspěšnosti se posune na dnešek, další dotaz nejdřív za 14 dní.
- Začít znovu (Profil): smaže návyky, záznamy, sérii a zmrazení natrvalo; vlastní návyky se předtím uloží do zásobníku nápadů (`habit_idea`).
- Ranní systémová notifikace (nejvýš jedna): start nového návyku → check-in → nabídka dalšího návyku → nový odznak → použité zmrazení.

**Rozhodnutí z fáze 4 (potvrzeno uživatelem)**

- Názvy odznaků (tabulka `badge`, lze měnit bez kódu): 7 „Týden v řadě“, 14 „Dva týdny v řadě“, 30 „Měsíc v řadě“, 66 „66 dní: návyk naskakuje sám“, 100 „Stovka“, 365 „Rok v řadě“, zvládnutý návyk „Zvládnuto: <název>“. Odznak za sérii se uděluje podle nejdelší dosažené série a nebere se zpět.
- Level = 1 + počet stabilních a zvládnutých návyků; Lazy oznámí jen zvýšení.
- Statistiky: kalendář (12 týdnů), úspěšnost návyků po týdnech jako sloupce s čarou 80 %, poznámky s filtrem podle návyku, odznaky.
- Offline: poslední stav obrazovky Dnes drží aplikace v úložišti telefonu a odškrtnutí bez připojení ve frontě v IndexedDB (ne v service workeru); fronta se odešle při otevření nebo návratu připojení s původním časem klepnutí.

## Série, zmrazení, odznaky a levely

Série se vyhodnocuje jednou denně při uzávěrce dne na serveru; klient ji nikdy nepočítá sám.

**Denní uzávěrka** (ve 3:00 místního času, aby se počítalo i odškrtnutí po půlnoci)

1. Spočítej aktivní návyky dne (`active_count`) a splněné (`done_count`).
2. Urči laťku: `required_count = max(1, ceil(active_count × streak_ratio))`. **Potvrzeno:** `streak_ratio = 0,5`, tedy 1 ze 2, 2 ze 3, 2 ze 4, 3 z 5 návyků.
3. `done_count ≥ required_count` → den je splněný, série +1.
4. Jinak, pokud je k dispozici zmrazení → den je zmrazený, zmrazení −1, série se nemění.
5. Jinak → série se vynuluje; `longest_length` zůstává.

**Zmrazení**

- Uživatel začíná se 2 zmrazeními, strop je 2.
- Za každých 7 splněných dní v řadě se 1 zmrazení doplní.
- Použije se automaticky při uzávěrce, jen když série běží (> 0); při nulové sérii se šetří. Lazy to ráno oznámí.
- Zmrazený den není splněný: počítadlo 7 splněných dní v řadě se vynuluje.

**Úspěšnost návyku**

`úspěšnost = splněné dny / dny, kdy byl návyk aktivní`, v klouzavém okně posledních 14 uzavřených dní. Zmrazený den se do úspěšnosti počítá jako nesplněný: zmrazení chrání sérii, ne statistiku.

**Levely a odznaky (návrh)**

- Level = 1 + počet návyků ve stavu stabilní nebo zvládnutý.
- Odznaky za délku série: 7, 14, 30, 66, 100 a 365 dní.
- Odznak za každý zvládnutý návyk (66 dní od zavedení).
- Odznaky se vyhodnocují při uzávěrce a zapisují do `user_badge`; nejbližší nezískaný odznak se kreslí jako milník na cestě.

## Připomínky a push notifikace na iPhonu

Připomínky posílá server přes Web Push; iPhone je doručí jen aplikaci přidané na plochu, na iOS 16.4 a novějším ([OneSignal](https://documentation.onesignal.com/docs/en/web-push-for-ios), [MobiLoud](https://www.mobiloud.com/blog/progressive-web-apps-ios)).

**Omezení iOS, se kterými návrh počítá**

- Systémová žádost o povolení se zobrazí až po klepnutí na tlačítko uvnitř aplikace otevřené z plochy. Onboarding proto má dva kroky: návod „Přidat na plochu“ a pak tlačítko „Zapnout připomínky“.
- Když uživatel klepne na „Nepovolit“, iOS se podruhé nezeptá. Aplikace musí fungovat i bez notifikací a ukázat, jak je zapnout dodatečně.
- Odebrání ikony z plochy smaže data aplikace v telefonu i odběr notifikací. Data proto musí žít na serveru, ne jen v telefonu.
- Aplikace na ploše má úložiště oddělené od Safari, takže přihlášení musí proběhnout přímo v ní.
- PWA na iPhonu neumí práci na pozadí. Naplánovat připomínku lokálně nejde, čas hlídá server.
- Odznak s číslem na ikoně je podporovaný; lze jím ukazovat počet dnes nesplněných návyků.

**Jak připomínka vznikne**

1. Cron každých 5 minut vybere návyky, jejichž `reminder_time` v časovém pásmu uživatele právě nastal.
2. Vynechá návyky dnes už splněné a ty, které mají dnešní záznam v `notification_log`.
3. Vybere hlášku Lazyho pro událost „připomínka“ a odešle push na všechna zařízení z `push_subscription`.
4. Zapíše odeslání do `notification_log`. Odpověď 410 od push služby znamená zrušený odběr, záznam zařízení se smaže.
5. Klepnutí na notifikaci otevře aplikaci přímo na daném návyku.

**Další notifikace** (stejný mechanismus, jiná událost): check-in „cítíš se na nový návyk?“, výběr dalšího návyku týden předem, den odemčení, použité zmrazení, nový odznak. Posílají se ráno v jednom pevném čase, nejvýš jednu denně, aby nepřehlušily připomínky návyků. Večer (návrh 21:00, nastavitelné v profilu) navíc odejde jedno souhrnné upozornění, pokud některý dnešní návyk není zapsaný: Lazy vyzve k doplnění toho, co je splněné, ale neodškrtnuté. Když je zapsáno vše, neposílá se nic.

## Lazy: systém hlášek

V první verzi Lazy mluví předem napsanými šablonami vybíranými podle události; generování hlášek umělou inteligencí je možné rozšíření, ne nutnost.

- **Výběr hlášky:** server podle události a kontextu (délka série, název návyku, počet zbývajících návyků) vybere náhodnou šablonu z `lazy_message` a doplní proměnné, například `{habit}` a `{streak}`. Stejná hláška se neopakuje dvakrát po sobě.
- **Události:** připomínka, splněný návyk, splněný den, hrozící ztráta série, použité zmrazení, ztracená série, nový odznak, nový level, check-in, nabídka dalšího návyku, odemčení návyku, návrh zmenšení nebo výměny.
- **Rozsah:** návrh je 8–10 šablon na událost, tedy zhruba 100–120 textů. Tón je drzý a popichující, nikdy ponižující; hranici tónu je potřeba sepsat jako krátká pravidla pro autora textů.
- **Vzhled:** Lazy jako sada SVG ilustrací ve 4–5 náladách (spokojený, popichující, zklamaný, oslavující, spící při zmrazení). Nálada se volí ze stejné události jako hláška.
- **Kde se zobrazuje:** nahoře na hlavní obrazovce, v notifikacích a v dialozích (check-in, výběr návyku).

## Obrazovky a API

Sedm obrazovek a jedenáct volání API pokrývá celou první verzi.

| Obrazovka | Obsah | Hlavní akce |
| --- | --- | --- |
| Onboarding | návod „Přidat na plochu“, přihlášení, povolení notifikací, výběr a seřazení prvních návyků z knihovny | založit portfolio |
| Dnes (hlavní) | Lazy s hláškou, cesta série s milníky, dnešní návyky | odškrtnout; u typu s poznámkou zapsat text |
| Detail návyku | spouštěč, čas připomínky, úspěšnost za 14 dní, stav | upravit, zmenšit, pozastavit |
| Výběr dalšího návyku | 3 návrhy z knihovny + vlastní návyk | zvolit; do odemčení změnit |
| Check-in | otázka Lazyho (připravenost, nebo návyk, který nejde) | ano / ještě ne; zmenšit / vyměnit / nechat |
| Statistiky | kalendář plnění, úspěšnost návyků v čase, seznam poznámek | filtrovat podle návyku |
| Profil | level, odznaky, zmrazení, nastavení | upravit čas začátku dne, notifikace |

| Volání | Účel |
| --- | --- |
| `GET /today` | vše pro hlavní obrazovku jedním dotazem: návyky, série, cesta, milníky, hláška |
| `PUT /habits/{id}/log/{date}` | odškrtnout nebo vrátit, s poznámkou či množstvím; idempotentní |
| `GET /habits`, `POST /habits`, `PATCH /habits/{id}` | portfolio, vlastní návyk, úpravy a změna stavu |
| `GET /library` | knihovna návyků pro onboarding a nabídky |
| `GET /next-choice`, `PUT /next-choice` | aktuální nabídka tří návyků a volba uživatele |
| `POST /check-ins/{id}/answer` | odpověď na check-in |
| `GET /stats` | data pro kalendář, grafy a seznam poznámek |
| `POST /push/subscribe` | uložení odběru notifikací ze zařízení |

Cesta na hlavní obrazovce se kreslí z `day_summary`: uzavřené dny podle stavu (splněno, zmrazeno), dnešní políčko prázdné do splnění laťky. Milníky dopředu server dopočítá: plánované odemčení z `next_habit_choice` a nejbližší odznak podle délky série.

## Hraniční případy: čas, offline, synchronizace

Nejvíc chyb v aplikacích se sérií vzniká kolem půlnoci, časových pásem a práce bez připojení; tady jsou pravidla, která je řeší.

- **Hranice dne:** den končí v `day_start_hour` (3:00), ne o půlnoci. Odškrtnutí v 0:30 patří ještě k předchozímu dni.
- **Časové pásmo:** výchozí Europe/Prague v profilu. Při cestování se pásmo nemění samo; aplikace nabídne přepnutí, když se pásmo telefonu liší.
- **Zpětné doplnění:** včerejší den lze doplnit do 24 hodin po uzávěrce. Server pak přepočítá `day_summary` a sérii z `habit_log`; pokud se použilo zmrazení zbytečně, vrátí ho.
- **Offline:** service worker drží aplikaci a poslední data z `GET /today`. Odškrtnutí bez připojení se uloží do fronty v IndexedDB a odešle při dalším otevření aplikace; na iPhonu to nejde na pozadí.
- **Dvojí zápis:** zápis je `PUT` s klíčem (návyk, den), takže opakované odeslání z fronty nic nezdvojí. Při konfliktu vyhrává novější `logged_at`.
- **Návyk přidaný uprostřed dne:** do laťky a úspěšnosti se počítá až od následujícího dne.
- **Pozastavený nebo vyměněný návyk:** historie zůstává, od dne změny se nepočítá do `active_count`.
- **Změna pravidel:** úprava hodnot v `settings` platí od další uzávěrky, uzavřené dny se zpětně nepřepočítávají.
- **Výpadek cronu:** uzávěrka je idempotentní a zpracuje všechny neuzavřené dny od `last_closed_date`, takže zmeškaný běh nic nerozbije.

## Bezpečnost a připravenost na více uživatelů

Aplikace je pro jednoho uživatele, ale staví se tak, aby otevření dalším lidem bylo konfigurací, ne přepisem.

- **Přihlášení:** Supabase Auth s jednorázovým kódem e-mailem, dlouhá relace v zabezpečené cookie. V první verzi je registrace omezená na jeden povolený e-mail.
- **Oddělení dat:** každá tabulka má `user_id` a každý dotaz podle něj filtruje, ideálně vynuceně na úrovni databáze (row-level security).
- **Tajné klíče:** soukromý VAPID klíč a přístup k databázi jen na serveru, v proměnných prostředí.
- **Vstupy:** poznámky a vlastní názvy návyků se validují na délku a při zobrazení escapují.
- **Zálohy:** denní automatická záloha databáze. Export vlastních dat byl na přání uživatele zrušen.
- **Co by přibylo při prodeji:** otevřená registrace, platby, souhlasy a zpracování osobních údajů podle GDPR, lokalizace hlášek a správa knihovny. Nic z toho nemění datový model.

## Fáze dodání

Čtyři fáze, každá končí verzí, kterou lze denně používat; pořadí jde od jádra k motivačním prvkům.

1. **Jádro:** přihlášení, PWA na ploše, ruční založení návyků, odškrtávání včetně poznámky, denní uzávěrka a série bez zmrazení. Cíl: začít sbírat data.
2. **Připomínky a Lazy:** Web Push, připomínky navázané na návyky, hlášky Lazyho, cesta série na hlavní obrazovce, zmrazení.
3. **Adaptivní postup:** knihovna návyků, onboarding s prioritizací, výpočet úspěšnosti, check-iny, výběr dalšího návyku týden předem, odemykání, návrh zmenšení a výměny.
4. **Gamifikace a přehledy:** odznaky, levely, milníky na cestě, statistiky, offline fronta (export dat zrušen).

Mimo první verzi zůstává backlog z business analýzy: nativní aplikace, sázka na sérii, návyky s množstvím nebo časem a otevření dalším uživatelům. Datový model s nimi počítá (pole `quantity`, `user_id`).

## Předpoklady a otevřené otázky

Tam, kde business analýza nechala otázku otevřenou, tento dokument zvolil výchozí hodnotu. Všechny jsou konfigurační, ale před stavbou je dobré je potvrdit.

**Potvrzená pravidla**

- [ ] Laťka série: polovina aktivních návyků zaokrouhlená nahoru (`streak_ratio = 0,5`).
- [ ] Zmrazení: start se 2, doplnění 1 za každých 7 splněných dní, strop 2, automatické použití.
- [ ] Odemčení se řídí úspěšností nejnovějšího návyku. Starší návyky, které spadnou pod hranici, odemčení neblokují (potvrzeno).
- [ ] Návyk „nejde“ při úspěšnosti pod 50 % po 14 dnech; nejdřív zmenšení, po dalších 14 dnech výměna.
- [ ] Odpověď „ještě ne“ na check-in odloží další dotaz o 7 dní.
- [ ] „Zvládnutý“ návyk: 66 dní od zavedení a úspěšnost aspoň 80 %.
- [ ] Den končí ve 3:00; včerejšek lze doplnit do 24 hodin.
- [ ] Systémové notifikace nejvýš jednou denně ráno; večer jedno souhrnné upozornění na nezapsané návyky (potvrzeno; čas 21:00 je návrh).

**Co je potřeba dodat mimo vývoj**

- [ ] Obsah knihovny: seznam návyků, jejich zmenšené verze a zdroje z výzkumu.
- [ ] Ilustrace Lazyho v 4–5 náladách a zhruba 100–120 hlášek včetně pravidel tónu.
- [ ] Služby: Supabase a GitHub Pages potvrzeny; e-maily zatím vestavěné v Supabase, vlastní SMTP až pro další uživatele.

Návrhy obsahu knihovny k výběru: Knihovna návyků – návrhy

Hlas Lazyho a sada hlášek: Lazy – hlas a hlášky
