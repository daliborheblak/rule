# Habit tracker s lenochodem Lazy – business analýza

Nov 27, 2026 · @Dalibor

## Vize a cílový uživatel

Gamifikovaná seberozvojová aplikace ve stylu Duolinga, která pomáhá zavádět nové návyky postupně, jeden po druhém, podle toho, co funguje ve výzkumu.

- **Uživatel:** zatím jen autor sám pro sebe. Do budoucna možné sdílení nebo prodej, proto by návrh neměl prodej vylučovat.
- **Řešený problém:** když člověk začne s pěti návyky najednou, dlouhodobě mu nevydrží žádný. Aplikace proto dávkuje návyky tak, aby se každý stihl zautomatizovat, než přijde další.

## Výzkumné principy

Aplikace stojí na třech ověřených principech; konkrétní zdroje pro knihovnu návyků je ještě potřeba dohledat.

- **Čas na automatizaci:** studie University College London (Lally a kol.) zjistila, že návyk se zautomatizuje v průměru zhruba za 66 dní, s velkým rozptylem mezi lidmi. Proto postup podle plnění, ne podle kalendáře.
- **Malé začátky (Tiny Habits, BJ Fogg):** nový návyk začíná v co nejmenší podobě, aby šel splnit i ve špatný den.
- **Navázání na existující návyk (habit stacking):** každý návyk má spouštěč, například „po ranní kávě“.
- **Poznatky z Duolinga:** série je nejsilnější motivační prvek; snížení laťky na jednu lekci denně zvedlo počet uživatelů se sérií 7+ dní o víc než 40 %. Zmrazení série prodlužuje série a 2 zmrazení stačí (3 už přinesla jen malý rozdíl).

## Adaptivní přidávání návyků a zpětnovazební cyklus

Další návyk se odemkne, až aktuální návyky plníš aspoň v 80 % dní za poslední 2 týdny, a ty potvrdíš, že se na něj cítíš.

**Odemčení nového návyku**

1. Aplikace průběžně počítá úspěšnost každého návyku za posledních 14 dní.
2. Když se blíží hranice 80 %, přijde check-in: „Cítíš se na nový návyk?“ Odpověď „ještě ne“ odemčení odloží.
3. Týden před odemčením si vybereš, který návyk přibude (viz další sekce).
4. V den odemčení přijde oznámení a návyk se přidá.

**Když návyk nejde**

1. Aplikace pozná dlouhodobě nízkou úspěšnost (přesná hranice je otevřená otázka).
2. Nejdřív navrhne návyk zmenšit, například 5 minut běhu místo 20.
3. Když nepomůže ani zmenšení, navrhne návyk odložit a zaměřit se na jiný, který bude fungovat líp.

## Knihovna návyků a výběr dalšího návyku

Aplikace obsahuje knihovnu návyků podložených výzkumem, ale nikdy nevybírá za uživatele.

- **Úvodní nastavení:** při prvním spuštění knihovna nabídne základní návyky a uživatel z nich vybere a seřadí několik prvních podle priority.
- **Výběr týden předem:** týden před odemčením aplikace nabídne 3 návyky z knihovny a možnost zadat vlastní návyk. Uživatel si zvolí, ke kterému míří.
- **Potvrzení v den odemčení:** oznámení připomene zvolený návyk a dovolí volbu ještě změnit.
- **Vlastní návyky:** lze přidat kdykoli místo nabídky z knihovny.

## Typy návyků a zaznamenávání

Při zakládání návyku se volí jeho typ, který určuje, jak se zaznamenává. Většina návyků se jen odškrtne.

| Typ | Jak se zaznamenává | Příklad |
| --- | --- | --- |
| Odškrtnutí | jedno klepnutí „hotovo“ | sklenice vody ráno |
| Odškrtnutí s poznámkou | „hotovo“ + krátký text | One hard thing a day: co to bylo za těžkou věc |
| Množství nebo čas (později) | číslo, např. minuty nebo počet | 20 kliků |

Každý návyk má navíc čas připomínky a volitelný spouštěč („po ranní kávě“).

## Gamifikace

Jádrem motivace je série dní v řadě s nízkou laťkou, doplněná drzým avatarem, odznaky a levely.

- **Série:** pro udržení série stačí málo. Laťka roste s počtem návyků v portfoliu; doporučení je, aby stačilo splnit většinu návyků, ne všechny, aby jeden špatný den u nového návyku nezničil sérii.
- **Zmrazení série:** možnost nechat si sérii zmrazit na vynechaný den, nejvýš 2 zmrazení připravená najednou.
- **Odznaky:** za vytrvalost v čase, například první měsíc bez přerušení.
- **Levely:** podle počtu zvládnutých (zautomatizovaných) návyků.
- **Avatar Lazy:** lenochod s drzou, popichující povahou, jediný avatar aplikace. Komentuje plnění, připomíná a popichuje podobně jako sova v Duolingu.

## Hlavní obrazovka, statistiky a připomínky

Hlavní obrazovka ukazuje jen to podstatné pro dnešek; statistiky jsou schované v samostatné sekci.

**Hlavní obrazovka**

- Avatar Lazy s aktuální hláškou.
- Série zobrazená jako **cesta**: každý den je jedno políčko, splněné dny jsou vybarvené, dnešní políčko zůstává prázdné, dokud není splněno.
- Na cestě jsou vidět **milníky před uživatelem**: den odemčení dalšího návyku a nejbližší odznak.
- Seznam dnešních návyků k odškrtnutí.

**Statistiky (samostatná sekce)**

- Kalendář s historií plnění.
- Úspěšnost každého návyku v čase.
- Přehled zapsaných poznámek, například všech těžkých věcí z „One hard thing a day“.

**Připomínky**

Každý návyk má vlastní připomínku navázanou na svůj čas a spouštěč; posílá je Lazy v drzém tónu.

## Platforma, backlog a otevřené otázky

První verze je webová aplikace pro iPhone jako PWA přidaná na plochu, protože jen tak na iPhonu fungují notifikace. Způsob ukládání dat zatím není rozhodnutý.

**Backlog (mimo první verzi)**

- Nativní mobilní aplikace.
- Sázka na sérii: vsadit si na udržení série, se stále viditelnou připomínkou sázky.
- Návyky typu množství nebo čas.
- Sdílení nebo prodej aplikace dalším uživatelům.

**Otevřené otázky**

- [ ] Přesná pravidla série: kolik návyků musí být splněno pro udržení série při daném počtu návyků?
- [ ] Jak se zmrazení získávají (automaticky, za odznaky, za body)?
- [ ] Od jaké úspěšnosti a po jaké době aplikace navrhne zmenšení nebo výměnu návyku?
- [ ] Které návyky a zdroje tvoří úvodní knihovnu?
- [ ] Vzhled Lazyho a sada jeho hlášek.
- [ ] Kde se budou ukládat data (rozhodne vývojář).
