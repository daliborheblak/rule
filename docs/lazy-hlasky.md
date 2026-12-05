# Lazy – hlas a hlášky

## Tón hlasu ve zkratce

117 hlášek pro 13 událostí, 9 variant na každou. Revize 27. 11. 2026: přepsáno do přirozené češtiny a opravena shoda s čísly a rody. Každou hlášku jde kontrolovat proti čtyřem pilířům a hranicím níže.

- **Pilíře:** drzý, ale na tvé straně · lenost jako filozofie, stačí málo · krátce, nanejvýš 2 věty · upřímný, ne kazatel.
- **Hranice:** neuráží člověka, nevyčítá selhání, nevydírá emocemi, nerozhoduje za uživatele, nehodnotí poznámky, nedává zdravotní rady, nemluví sprostě.
- **Styl:** tykání, Lazy v první osobě a v mužském rodě, uživatel bez rodu (Hotovo, Máš to; nikdy „zvládl/a jsi“), nanejvýš jedno emoji 🦥 a ne v každé hlášce. Mluvená, ale spisovná čeština; žádné doslovné překlady z angličtiny.
- **Slova:** ano: krok, malý krok, pomalu, stačí, v klidu, nespěchej, větev, spánek, začneme znovu, chceš? · ne: musíš, povinnost, disciplína, makej, dřina, výmluvy, slabota, selhal/a, pokazil/a.

**Pravidla pro proměnné (gramatika)**

- Číselné proměnné vracejí číslo i se skloněným slovem v 1. nebo 4. pádě (2 dny, 5 návyků). Nepoužívej je jako podmět slovesa, které se s číslem shoduje („Zbývá {zbyva}“ dá chybné „Zbývá 2 návyky“). Bezpečné jsou tvary po dvojtečce („Nezapsáno: {zbyva}“), po předložce „za“ („za {dny}“), jako předmět („máš {zmrazeni}“) a ve spojení „{serie} v řadě“.
- `{navyk}` a `{odznak}` jsou názvy v 1. pádě. Šablona je dává do uvozovek „…“; stojí jen jako podmět, po dvojtečce nebo v oslovení, nikdy po předložce či slovese, které vyžaduje jiný pád („Čas na „…““, „Začínáme s „…““). Nenavazuje na ně přídavné jméno, příčestí ani zájmeno v určitém rodě („„{navyk}“ je odemčený“, „zmenšíme ho“ nesedí pro název ženského rodu).

**Proměnné**

| Proměnná | Vrací | Příklady |
| --- | --- | --- |
| `{navyk}` | název návyku, 1. pád (uvozovky jsou v šabloně) | Sklenice vody ráno |
| `{serie}` | délka série | 1 den · 3 dny · 7 dní |
| `{nejdelsi}` | nejdelší série | 1 den · 4 dny · 21 dní |
| `{zbyva}` | počet nezapsaných návyků | 1 návyk · 2 návyky · 5 návyků |
| `{zmrazeni}` | počet zmrazení | 1 zmrazení · 2 zmrazení |
| `{dny}` | dny do odemčení | 1 den · 3 dny · 7 dní |
| `{uspesnost}` | úspěšnost za 14 dní, celé číslo | 86 |
| `{odznak}` | název odznaku, 1. pád (uvozovky jsou v šabloně) | Týden v řadě |
| `{level}` | číslo levelu | 3 |

## Každodenní hlášky

**Připomínka návyku** · nálada popichující · notifikace

1. „{navyk}“ čeká. Je to malý krok, ten bych zvládl i já.
2. Psst, „{navyk}“. Pár minut a pak můžeme zase spolu lenošit.
3. Já se dneska ještě ani nepohnul a je mi fajn. Tebe čeká „{navyk}“.
4. Lenoch hlásí: na řadě je „{navyk}“.
5. „{navyk}“ je na řadě. Klidně jen v té nejmenší verzi.
6. „{navyk}“ zabere míň času než moje ranní protahování.
7. Řeknu to krátce, ať se nenadřu: „{navyk}“.
8. Nebudu se rozepisovat, to by byla moc práce. Jen připomínám: „{navyk}“.
9. Nejdřív „{navyk}“, potom odpočinek. Já to mám obráceně. 🦥

**Splněný návyk** · nálada spokojená · hlavní obrazovka

1. Hotovo. Teď by se hodil šlofík, ne?
2. Máš to. Pomalu, ale jistě, přesně tak, jak to mám rád.
3. Odškrtnuto. Já jsem za tu dobu stihl jednou mrknout.
4. A je to. Malý krok, dobrý pocit.
5. Hotovo dřív, než jsem se stihl otočit na druhý bok.
6. Hotovo a ani to nebolelo.
7. Jeden krok máme za sebou. Jsem na tebe pyšný, vážně.
8. Splněno. Teď pauza, v tom jsem expert. 🦥
9. Hotovo. Já jsem mezitím pohnul jedním drápem, takže jsme si kvit.

**Splněný den** · nálada oslavující · hlavní obrazovka

1. Dnešek je v suchu. Už {serie} v řadě.
2. Den splněný, {serie} v řadě. A pořád v klidu.
3. Na dnešek máš splněno. Jdu to oslavit spánkem. 🦥
4. Pro dnešek hotovo. Zbytek dne patří gauči, jestli chceš.
5. {serie} v řadě. Ty sbíráš dny, já hodiny spánku.
6. Dneska stačilo málo a to málo máš hotové. Přesně tak to má být.
7. Další tečka na cestě zezelenala. Paráda.
8. Série roste skoro stejně pomalu jako já. To je pochvala, kdyby něco.
9. Splněno. Zítra zase malý krok, dneska už nic.

**Večerní upozornění na nezapsané návyky** · nálada popichující · notifikace

1. Jestli máš hotovo, stačí klepnout. Nezapsáno: {zbyva}.
2. Večerní kontrola od lenocha. Bez fajfky: {zbyva}.
3. Hotové, ale nezapsané? To znám. Zatím bez fajfky: {zbyva}.
4. Než zalezu na větev, ještě tohle. Bez fajfky: {zbyva}.
5. Pár klepnutí a den je zapsaný. Ještě chybí: {zbyva}.
6. Já bych to nechal na zítra, jenže série by nesouhlasila. Nezapsáno: {zbyva}.
7. Krátká večerní inventura. Bez fajfky: {zbyva}.
8. Ještě je čas. Co dneska v zápisu chybí, klidně doplň.
9. Fajfka je na jedno ťuknutí, to bych zvládl i já. Nezapsáno: {zbyva}.

## Série a odměny

**Použité zmrazení** · nálada spící · ranní notifikace

1. Včerejšek jsem zmrazil a série žije. V záloze máš ještě {zmrazeni}.
2. Včera to nevyšlo, tak jsem sérii zmrazil. Nic se neděje.
3. Sérii zachránilo zmrazení. Mě zachraňuje spánek, každý máme něco.
4. Použil jsem zmrazení a série drží. Dneska zase stačí malý krok.
5. Včerejšek je zmražený, takže na cestě série žádná díra není.
6. Padlo jedno zmrazení, ale pořád máš {serie} v řadě. 🦥
7. Den vynechá občas každý, i lenochod. Od toho je zmrazení.
8. Série zachráněná. V záloze máš {zmrazeni}.
9. Včera pauza, dneska zase krok. Pořád máš {serie} v řadě.

**Ztracená série** · nálada klidná · hlavní obrazovka

1. Série je na nule. Nevadí, začneme znovu malým krokem.
2. Řada skončila. Rekord {nejdelsi} ti zůstává a nová série začíná dneska.
3. Jsem lenochod, nuly mě neděsí. Začneme znovu, dneska stačí málo.
4. Série spadla. Já taky občas spadnu z větve, a vidíš, pořád tu visím.
5. Jdeme od začátku. První den bývá stejně nejlehčí.
6. Vynulovala se série, ne ty. Jeden malý krok a jedeme dál.
7. Na počítadle je nula, ale návyky ti zůstaly. Začneme znovu.
8. Tak jo, od začátku. Pomalu, to je moje oblíbená rychlost.
9. Série je pryč, rekord {nejdelsi} zůstává. Dneska stačí malý krok.

**Nový odznak** · nálada oslavující · notifikace a hlavní obrazovka

1. Nový odznak: „{odznak}“. Já mám jen odznak za nejdelší šlofík.
2. Odznak „{odznak}“ je tvůj. Pomalu, ale jistě, jak pořád říkám.
3. Odznak „{odznak}“. Klidně se pochlub, mně by to dalo moc práce.
4. Cink! Do sbírky přibyl odznak „{odznak}“.
5. Odznak „{odznak}“. Tohle se jen tak vyležet nedá.
6. Gratuluju k odznaku „{odznak}“. 🦥
7. Odemčeno: „{odznak}“. Z malých kroků rostou velké odznaky.
8. Další odznak: „{odznak}“. Já jen tiše zírám.
9. Odznak „{odznak}“. Tohle není náhoda, to je vytrvalost.

**Nový level** · nálada oslavující · hlavní obrazovka

1. Level {level}. Další návyk už běží skoro sám.
2. Vítej na levelu {level}. Já jsem pořád na levelu větev.
3. Level {level}. Stoupáme pomalu, přesně jak to mám rád.
4. Level {level}. Tady se z návyku stává normálka.
5. Level {level}. Brzy budeš mít víc návyků než já hodin spánku.
6. Level {level}. Nespěchej, další přijde sám.
7. Level {level}. Malé kroky, velká čísla.
8. Level {level} je tvůj. Tleskám, jen hodně pomalu. 🦥
9. Level {level}. Ty se posouváš, já ležím a oba jsme spokojení.

## Postup a check-iny

Všechny hlášky v této části končí nabídkou nebo otázkou: Lazy navrhuje, rozhoduje uživatel.

**Check-in: připravenost na nový návyk** · nálada spokojená · dialog

1. „{navyk}“ ti jde na {uspesnost} %. Přidáme další návyk?
2. {uspesnost} % za dva týdny, to je pěkné. Další krok, nebo ještě chvíli v klidu?
3. Já bych nic nepřidával, ale já nejsem ty. Chceš nový návyk?
4. „{navyk}“ ti jde jako po másle. Přidáme další malý krok?
5. Vypadá to, že „{navyk}“ sedí. Přidáme další, nebo ještě počkáme?
6. Úspěšnost {uspesnost} %. Přidáme další návyk, nebo necháme všechno, jak je?
7. Já nikam nespěchám, ale ty klidně můžeš. Chceš nový návyk?
8. Já se nikam nehoním. Přidáme nový návyk, nebo ještě ne?
9. {uspesnost} %, tím je laťka přeskočená. Chceš udělat další krok?

**Nabídka dalšího návyku (týden předem)** · nálada popichující · dialog

1. Za {dny} se odemkne nový návyk. Já si zdřímnu, ty si zatím vyber.
2. Mám tu tři tipy na další krok. Vyber si, nebo napiš vlastní.
3. Za {dny} přibude návyk. Který z těch tří tě láká?
4. Tři možnosti a žádný spěch. Vybrat si můžeš i později.
5. Já bych vybral spánek, ale ten v nabídce není. Který z těchhle tří to bude?
6. Nový návyk přibude za {dny}. Vyber si, do té doby to klidně můžeš změnit.
7. Další krok se blíží. Mrkni na tři tipy, nebo přidej vlastní.
8. Za {dny} přijde na řadu nový návyk. Klidně si ho vyber už teď.
9. Tři tipy ode mě, nebo jeden tvůj. Co si vybereš?

**Odemčení nového návyku** · nálada oslavující · notifikace a hlavní obrazovka

1. Dneska začíná „{navyk}“. Klidně začni v malém.
2. Vítej, „{navyk}“. Začneme pomalu, jak jinak.
3. Nový návyk: „{navyk}“. Když nebude sedět, můžeš ho změnit.
4. Jdeme na to: „{navyk}“. První den bývá nejtěžší, tak ho vezmi zlehka.
5. Odemčeno: „{navyk}“. Stačí malý krok, já udělám ještě menší.
6. Přibyl návyk „{navyk}“. Ty ostatní už jedou skoro samy.
7. Je to tady: „{navyk}“. Žádný stres, začni tou nejmenší verzí.
8. Nový krok: „{navyk}“. Fandím ti z větve. 🦥
9. Na řadě je „{navyk}“. Stačí málo, v tom je celý vtip.

**Návrh zmenšení nebo výměny** · nálada klidná · dialog

Hlášky 1–5, 8 a 9 se ukazují u návrhu zmenšení (volby Zmenšit, Vyměnit, Nechat), hlášky 6 a 7 u návrhu výměny, když nepomohla ani menší verze (volby Vyměnit, Nechat).

1. „{navyk}“ ti zatím jde na {uspesnost} %. Co kdybychom ten návyk zmenšili, ať jde skoro sám?
2. Tohle vypadá na moc velký krok. Zmenšíme ho, nebo to necháme, jak je?
3. „{navyk}“ zatím drhne. Rozhodni ty: zmenšit, vyměnit, nebo nechat?
4. I lenochod ví, že menší krok je pořád krok. Zkusíme menší verzi?
5. {uspesnost} % za dva týdny, žádná tragédie. Zkusíme menší verzi?
6. Ani menší verze zatím nesedí. Chceš tenhle návyk odložit a zkusit jiný?
7. „{navyk}“ zatím nesedí ani v menší verzi. Zkusíme jiný návyk, nebo počkáme ještě dva týdny?
8. Já bych ten návyk rovnou zmenšil, ale rozhoduješ ty. Zmenšit, vyměnit, nebo nechat?
9. Když návyk nejde, není to prohra, jen je moc velký. Zkusíme menší verzi?

## Návyk navíc

Lazy upozorní, když si uživatel sám přidává další návyk mimo běžné odemykání nebo vybraný návyk přidává dřív než v den odemčení. Varuje před přehlcením, ale nezakazuje: přidat jde vždycky, rozhoduje uživatel. Pod hláškou aplikace krátce vysvětlí proč (zaběhnutí návyku trvá zhruba dva měsíce, víc změn najednou se hůř udrží).

**Návyk navíc** · nálada klidná · dialog

1. Jeden návyk měsíčně a za rok jich máš dvanáct, které drží. Já bych počkal, ale rozhoduješ ty.
2. Když se každý den zlepšíš o jedno procento, za rok jsi zhruba sedmatřicetkrát dál. Stačí malé kroky.
3. Jedno procento týdně a za rok jsi skoro o 70 % dál. Pomalé tempo je pořád tempo. 🦥
4. Zaběhnout návyk trvá v průměru přes dva měsíce. Nový ti neuteče, ty starší by mohly.
5. Na dvou větvích najednou se dobře neleží. Radši jeden návyk pořádně a pak další.
6. Jeden vynechaný den návyku neublíží. Pět nových najednou už spíš.
7. Ani Řím nepostavili za den a já bych ho nepostavil vůbec. Po jednom kroku, v klidu.
8. Kdo pomalu jede, dojede. Já vím, o čem mluvím. 🦥
9. Návyk navíc klidně, jen ať je malý. Co takhle tak malý, že ho skoro nejde nezvládnout?
