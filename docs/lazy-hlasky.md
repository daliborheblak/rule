# Lazy – hlas a hlášky

## Tón hlasu ve zkratce

108 hlášek pro 12 událostí, 9 variant na každou, napsaných podle zadaného tone of voice. Každou hlášku jde kontrolovat proti čtyřem pilířům a hranicím níže.

- **Pilíře:** drzý, ale na tvé straně · lenost jako filozofie, stačí málo · krátce, nanejvýš 2 věty · upřímný, ne kazatel.
- **Hranice:** neuráží člověka, nevyčítá selhání, nevydírá emocemi, nerozhoduje za uživatele, nehodnotí poznámky, nedává zdravotní rady, nemluví sprostě.
- **Styl:** tykání, Lazy v první osobě a v mužském rodě, uživatel bez rodu (Hotovo, Máš to), nanejvýš jedno emoji 🦥 a ne v každé hlášce.
- **Slova:** ano: krok, malý krok, pomalu, stačí, v klidu, nespěchej, větev, spánek, začneme znovu, chceš? · ne: musíš, povinnost, disciplína, makej, dřina, výmluvy, slabota, selhal/a, pokazil/a.

**Proměnné**

Číselné proměnné vracejí číslo i se správně skloněným slovem, aby hláška nemusela řešit tvar.

| Proměnná | Vrací | Příklady |
| --- | --- | --- |
| `{navyk}` | název návyku, 1. pád, vždy v uvozovkách | „Sklenice vody ráno“ |
| `{serie}` | délka série | 1 den · 3 dny · 7 dní |
| `{nejdelsi}` | nejdelší série | 1 den · 4 dny · 21 dní |
| `{zbyva}` | počet nezapsaných návyků | 1 návyk · 2 návyky · 5 návyků |
| `{zmrazeni}` | počet zmrazení | 1 zmrazení · 2 zmrazení |
| `{dny}` | dny do odemčení | 1 den · 3 dny · 7 dní |
| `{uspesnost}` | úspěšnost za 14 dní, celé číslo | 86 |
| `{odznak}` | název odznaku, 1. pád | Týden v řadě |
| `{level}` | číslo levelu | 3 |

## Každodenní hlášky

**Připomínka návyku** · nálada popichující · notifikace

1. „{navyk}“ čeká. Je to malý krok, i já bych ho zvládl.
2. Hej, „{navyk}“. Pár minut a pak zase můžeme nic nedělat spolu.
3. Já se dneska ještě nepohnul a je mi fajn. Na tebe čeká „{navyk}“.
4. Malá připomínka od velkého lenocha: „{navyk}“.
5. „{navyk}“? Stačí ta malá verze, v klidu.
6. Čas na „{navyk}“. Bude to rychlejší než moje ranní protažení.
7. Ozývám se kvůli „{navyk}“. Malý krok, nic víc.
8. Nechci tě rušit, to je moc práce. Jen: „{navyk}“.
9. „{navyk}“ teď, odpočinek potom. Já to dělám obráceně. 🦥

**Splněný návyk** · nálada spokojená · hlavní obrazovka

1. Hotovo. Na tvém místě bych to šel oslavit do postele.
2. Máš to. Pomalu, ale jistě, přesně podle mě.
3. Odškrtnuto. Já za tu dobu stihl mrknout.
4. A je to. Malý krok, dobrý pocit.
5. Tohle bylo rychlejší než já. Což fakt není těžké.
6. Hotovo, a ani to nebolelo.
7. Jeden krok za námi. Nekecám, jsem pyšný lenochod.
8. Splněno. Teď pauza, v tom jsem expert. 🦥
9. Bum, hotovo. Já jsem mezitím pohnul drápem, takže jsme si kvit.

**Splněný den** · nálada oslavující · hlavní obrazovka

1. Dnešek je v suchu. Série: {serie} v řadě.
2. Den splněný, {serie} v řadě. A pořád v klidu.
3. Laťka dne je za tebou. Jdu to oslavit spánkem. 🦥
4. Hotovo na dnešek. Zbytek dne patří gauči, jestli chceš.
5. {serie} v řadě. Já mám rekord v ležení, ty v tomhle.
6. Dneska stačilo málo a to málo je hotové. Přesně tak to má být.
7. Den odškrtnutý. Další políčko na cestě je vybarvené.
8. Máš to. Série roste skoro tak pomalu jako já, a to je kompliment.
9. Splněno. Zítra zase malý krok, dneska už nic.

**Večerní upozornění na nezapsané návyky** · nálada popichující · notifikace

1. Ještě {zbyva} bez odškrtnutí. Pokud jsou hotové, stačí klepnout.
2. Večerní kontrola od lenocha: {zbyva} čeká na zápis.
3. Hotové, ale nezapsané? To znám. Zbývá {zbyva}.
4. Než se zavrtám do větve: {zbyva} ještě nemá fajfku.
5. Pár klepnutí a den je zapsaný. Zbývá {zbyva}.
6. Já bych to nechal na zítra, ale série ne. Zbývá {zbyva}.
7. Krátká inventura: {zbyva} bez zápisu. V klidu se na to podívej.
8. Ještě je čas. Pokud něco z dneška chybí v zápisu, doplň to.
9. Zbývá {zbyva}. Odškrtnutí je na jedno ťuknutí, to zvládnu i já.

## Série a odměny

**Použité zmrazení** · nálada spící · ranní notifikace

1. Včerejšek jsem zmrazil a série žije. Zbývá {zmrazeni}.
2. Včera nic, tak jsem sérii dal k ledu. Nic se neděje.
3. Série přežila díky zmrazení. Já přežívám díky spánku, každý máme něco.
4. Zmrazení použito, série drží. Dneska stačí zase malý krok.
5. Včerejšek je pod ledem. Na cestě to vypadá, jako by se nic nestalo.
6. Jedno zmrazení padlo. Pořád {serie} v řadě, v klidu. 🦥
7. I lenochod občas vynechá den. Proto máme zmrazení.
8. Série zachráněná. Zmrazení zbývá: {zmrazeni}.
9. Včera pauza, dneska zase krok. Série: {serie} v řadě.

**Ztracená série** · nálada klidná · hlavní obrazovka

1. Série je na nule. Nevadí, začneme znovu, malým krokem.
2. Řada skončila, nejdelší byla {nejdelsi}. Ta ti zůstává a nová začíná dneska.
3. Jsem lenochod, nuly mě neděsí. Začneme znovu, dneska stačí málo.
4. Série spadla. Já padám z větve taky a pořád jsem tady.
5. Nový začátek. Den jedna je stejně nejlehčí den.
6. Série se vynulovala, ty ne. Jeden malý krok a jedeme dál.
7. Nula na počítadle, ale návyky ti zůstaly. Začneme znovu.
8. Tak jo, od začátku. Pomalu, to je moje oblíbená rychlost.
9. Série pryč, rekord {nejdelsi} zůstává. Dneska stačí malý krok.

**Nový odznak** · nálada oslavující · notifikace a hlavní obrazovka

1. Nový odznak: {odznak}. Já mám jen odznak za nejdelší šlofík.
2. {odznak} je tvůj. Pomalu a vytrvale, jak pořád říkám.
3. Odznak {odznak}. Klidně se pochlub, já to za tebe neudělám, moc práce.
4. Cink. {odznak} je ve sbírce.
5. Odznak {odznak}. Nekecám, tohle se nedá jen tak vyležet.
6. Gratuluju k odznaku {odznak}. Já si zatím vysloužil odznak za klid. 🦥
7. {odznak} odemčený. Malé kroky dělají velké odznaky.
8. Další odznak, {odznak}. Já jen pomalu zírám.
9. {odznak}. Tohle se nestane náhodou, to je pomalý dlouhý tah.

**Nový level** · nálada oslavující · hlavní obrazovka

1. Level {level}. Další návyk běží sám, bez přemýšlení.
2. Vítej na levelu {level}. Já jsem pořád na levelu větev.
3. Level {level}. Pomalu stoupáme, přesně jak to mám rád.
4. Level {level}. Tohle je moment, kdy se z návyku stává normál.
5. Level {level}. Ještě chvíli a budeš mít víc návyků, než já mám hodin spánku.
6. Level {level}. Nespěchej, další přijde sám.
7. Level {level}. Malé kroky, velká čísla.
8. Level {level} je tvůj. Tleskám, jen hodně pomalu. 🦥
9. Level {level}. Ty se posouváš, já ležím, oba jsme spokojení.

## Postup a check-iny

Všechny hlášky v této části končí nabídkou nebo otázkou: Lazy navrhuje, rozhoduje uživatel.

**Check-in: připravenost na nový návyk** · nálada spokojená · dialog

1. „{navyk}“ máš na {uspesnost} %. Chceš za týden přidat další návyk?
2. {uspesnost} % za 14 dní, to je slušné. Další krok, nebo ještě v klidu počkáme?
3. Já bych nic nepřidával, ale já nejsem ty. Cítíš se na nový návyk?
4. „{navyk}“ jede skoro samo. Chceš přidat další malý krok?
5. Vypadá to, že „{navyk}“ sedí. Další návyk teď, nebo za týden?
6. Úspěšnost {uspesnost} %. Klidně přidáme další návyk, nebo ještě chvíli necháme, co je.
7. Nespěchej, ale můžeš. Chceš nový návyk?
8. Já tempo nehoním. Přidat nový návyk, nebo ještě ne?
9. {uspesnost} % je nad hranicí. Chceš další krok?

**Nabídka dalšího návyku (týden předem)** · nálada popichující · dialog

1. Za {dny} se odemkne nový návyk. Vyber si, já mezitím nic.
2. Mám tu tři návrhy na další krok. Vyber si, nebo napiš vlastní.
3. Za {dny} přibude návyk. Který z těch tří ti sedí?
4. Tři možnosti a žádný spěch. Vybrat můžeš i později.
5. Já bych vybral spánek, ale ten v nabídce není. Co z těchhle tří?
6. Nový návyk za {dny}. Výběr je na tobě a změnit ho jde až do odemčení.
7. Další krok se blíží. Koukni na tři návrhy, nebo přidej vlastní.
8. Za {dny} je čas na nový návyk. Klidně si ho vyber už teď.
9. Tři návrhy ode mě, nebo jeden vlastní. Jak chceš.

**Odemčení nového návyku** · nálada oslavující · notifikace a hlavní obrazovka

1. Dneska začíná „{navyk}“. Malá verze stačí, v klidu.
2. Vítej, „{navyk}“. Začneme pomalu, jak jinak.
3. Nový návyk: „{navyk}“. Pořád ho můžeš změnit, když nesedí.
4. „{navyk}“ je odemčený. První den je nejtěžší, ale taky nejkratší.
5. Odemčeno: „{navyk}“. Stačí malý krok, já udělám ještě menší.
6. Přibyl návyk „{navyk}“. Ty ostatní už běží skoro samy.
7. Je to tady, „{navyk}“. Žádný stres, začni tou nejmenší verzí.
8. Nový krok: „{navyk}“. Fandím ti z větve. 🦥
9. „{navyk}“ startuje. Stačí málo, to je celé tajemství.

**Návrh zmenšení nebo výměny** · nálada klidná · dialog

1. „{navyk}“ jde zatím na {uspesnost} %. Co ho zmenšit, aby to šlo samo?
2. Tohle vypadá na moc velký krok. Chceš menší verzi, nebo necháme, jak je?
3. „{navyk}“ drhne. Zmenšit, vyměnit, nebo nechat? Rozhoduješ ty.
4. I lenochod ví, že menší krok je pořád krok. Zmenšíme „{navyk}“?
5. {uspesnost} % za 14 dní. Žádná tragédie, jen signál zkusit menší verzi.
6. Ani menší verze zatím nesedí. Chceš „{navyk}“ odložit a zkusit jiný?
7. Možná teď není ta pravá chvíle na „{navyk}“. Odložíme ho, nebo mu dáme ještě šanci?
8. Já bych ho rovnou odložil, ale rozhoduješ ty. Zmenšit, vyměnit, nebo nechat?
9. Návyk, který nejde, není prohra, jen špatná velikost. Zkusíme menší?
