# Arbetsorder: vägen till våg 1 (CTO-mandatet, 22 okt)

Grundaren gav 22 okt ett totalt CTO-mandat (CLAUDE.md, överst). Det här är körplanen. Den fortsätter
`ops/ARBETSORDER-LANSERING.md`, vars punkter 1, 2, 3 och 5 är klara. Varje steg är en egen fokuserad
PR som mergas genom Grinden. En uppgift och en granskningslins körs i taget.

> **11 nov: körplanen står i `ops/KORPLAN-VAG1.md`.** Grundaren satte samma dag rollfördelningen
> (arkitekten planerar, byggaren verkställer enligt `ops/BYGGARRUTIN.md`). Tabellen nedan är historik
> fram till 10 nov. Den här filen är fyndliggaren: varje granskningsfynd och varje loggat förexisterande
> fel står här.

## Läge

| Steg | Innehåll | Läge |
|---|---|---|
| a | PR #86: Tele2 +40 kr, en prisbok (majtabellen och seedarna bort), vakter framåt | mergad 23 okt (5e73c277) efter fem granskningsvarv |
| b | Databas och skript: majraderna i `supplier_prices` bort, död skrivning i `scripts/apply-price-proposals.mjs` bort | mergad 23 okt (PR #87, 4f8f2326). Körd på main 23 okt (40352850116): `supplier_prices` 46 → 0 rader, historiken 2 → 1 |
| T-2 | Licenstaket per nivårad, mains tak per plats kvar | mergad 3 nov (PR #88, 1677f2bd) efter tolv granskningsvarv; live på Vercel |
| c | Kunddelen: mobilscoren, dörrens kort, LA-K1, det frysta golvet i rummet (K-5) | c1 mobilscoren: sex granskningsvarv, alla BLOCKERAR; vägval 10 nov, se nedan. c2 (LA-K1) byggd men förlorad med containern, byggs om efter c1 |
| d | Arbetsorderns punkt 4: live-verifiering och rummet i 390 och 1600 px | efter c |

## c1 · mobilscoren (grundarbeslut 22 okt)

Mobil kräver ett bekräftat abonnemang innan rummet visar avstånd och score
(`kraverBekraftadNiva` i prisboken, med skälet i `kraverBekraftadNivaSkal`; MS-01, MS-02). Ingen kod läser
i dag ett mobilabonnemang ur fakturan, så varje mobilrad visar vad kunden betalar, det billigaste
publicerade priset och det näst billigaste abonnemanget, utan avstånd och utan poäng. Renderat i 390 och
1600 px med motprov (`scripts/screenshot-mobilscore.mjs`).
Fyra fel i samma kort, förexisterande och synliga för mobil, lagade i samma PR:
- **Medianens etikett.** Raden «Samma licens utan bindning» visade 3 588 kr för mobil, som är ett annat
  abonnemang. Etiketten deklareras nu i prisboken (`medianEtikett`) och visas bara där den finns (MS-03).
- **Marknadsankaret** jämförde kundens pris med medianen och kallade den «leverantörens eget listpris», för
  mobil ett annat abonnemang och för M365 Business Standard. Kategorier som kräver bekräftad nivå får inget
  ankarkort; deras fakta står i radens underlag (MS-06).
- **«Prissatta»** räknade rader vi uttryckligen inte dömer. En rad med obekräftad nivå räknas nu som mottagen
  (MS-07, RR-01).
- **«Dela avtalet, så låser vi jämförelsen»** hade ingen mekanik: ingen kod läser nivån ur ett avtal. Borta
  ur rummet och raden, också för M365 (MS-04, SK-14, LN-08). Texterna gäller nu både licenser och abonnemang.
Prislarmet för mobil är oförändrat, inget larm med eller utan spärren (MS-05). Prospektets ankare får raden
«Vilken nivå ni har vet vi inte — priset gäller den namngivna produkten» också för mobil, vilket är sant.

**Andra blicken på 1f595621: BLOCKERAR** (`ops/GRANSKNING-c1-mobilscore.md`). Lagat i samma PR:
- **C1-1 [KUND], infört.** Fakturavägen lagrar 349-planen till listpris med byte till 269-planen och
  9 600 kr. Rummet visade då poäng 66 och «23% mer» bredvid «Vi sätter varken avstånd eller poäng här».
  Ett lagrat byte på en rad med obekräftad nivå stryks nu vid läsning, och raden bär skälet
  (`bytetUndanhallet`, MS-08).
- **C1-2 [KUND], vanligare.** Med mobilraden utanför vägningen blev 100 abonnemang och en lönerad «Allt är
  under kontroll». Ett rum med en obekräftad rad sätter nu ingen samlad poäng och berömmer inte. När andra
  rader är mätta säger domen «Delvis mätt» och hur många som är prissatta (MS-09).
- [VAKT] C1-5 (ankarvalet prövas genom anrop, `src/lib/ankarval.js`), C1-6 (MS-08), C1-7 (1,1× rättat i
  kod, test och bibel) och C1-8 (nivågrenen prövad, MS-05:s titel).

**Andra blicken på lagningen 9395d8d7: BLOCKERAR** (`ops/GRANSKNING-c1-mobilscore-andra.md`). Lagat:
- **D1-1 [KUND], infört av lagningen.** Strykningen tog också korrekta M365-byten på rader där rummet inte
  läser nivån (IT-8821, Premium och Basic: 24 566 kr/år netto, räknat nivå för nivå). Den gäller nu bara där
  prisboken deklarerar att bytesmålet är kategorins golv (`bytesmalMotKategorigolv`, i dag mobil). IT-8821
  är motprov i MS-08 och i renderingssonden.
- **D1-2 [KUND], infört av lagningen.** Ett rum med en obekräftad mobilrad och ett bredbandsbyte visade
  «Delvis mätt · 0 av 2 fakturor prissatta» under «1 avtal kan skärpas». Med ett byte säger chippet nu
  «grundat på era bytesmål · ingen samlad poäng», och «Delvis mätt» skriver aldrig «0 av» (MS-10).
  Poängkortets etikett är åter mains: den skrev ut prisunderlagsrader som om de var raderna i poängen.
- [VAKT] D1-3 (MS-08 och MS-10 prövar lagningsriktningarna) och D1-4 (raden säger varför bytet saknas,
  `BYTE_UNDANHALLET` i `src/lib/rumstext.js`).
- **Förexisterande, oförändrat:** ett bredbandsbyte räknas som mottaget, inte prissatt, så rummet säger
  «Vägde 0 fakturor» och «0 prissatta» bredvid bytet (punkten «Rummets bredbandsrad» nedan).

**Tredje blicken på 88104b30: BLOCKERAR** (`ops/GRANSKNING-c1-mobilscore-tredje.md`). Lagat:
- **E1-1 [KUND].** IT-8821 behöll sitt byte men rummet sa «Prissatta 0» och «Vägde 0 fakturor» under det.
  En rad är nu prissatt när den har en dom: ett underlag med bekräftad jämförelse, eller ett byte som visas
  (`arPrissatt`). Bara rader utan dom stoppar den samlade poängen (`rum.ovissa`). Ett bredbandsbyte räknas
  därmed också som prissatt, så den förexisterande «Vägde 0 fakturor» bredvid ett bredbandsbyte är borta
  (MS-10, MS-11).
- **E1-2 [KUND].** På en kombinerad mobil- och bredbandsfaktura ströks hela bytet med en förklaring som
  sa att det var räknat mot den billigaste produkten. Raden lagrar bara summan, och en omräkning vid läsning
  hade gått förbi fakturavägens spärrar (valutaspärren m.fl.), så **beslutet är att hålla inne hela bytet
  tills fakturavägen skiljer delarna åt (C1-3)**. Förklaringen säger nu sanningen: att en annan tjänsts del,
  till exempel bredband, kan ingå i beloppet och inte går att skilja ut i efterhand (MS-11 låser texten).
  Kostnad, öppet: bredbandsdelen syns inte i rummet för sådana fakturor förrän C1-3 är byggd. Den syns i
  fakturavyn och mejlet.
- **E1-5 [KUND], förexisterande i en text grenen skrev.** En rad med obekräftad nivå och ett byte som står
  kvar sa «Vi sätter varken avstånd eller poäng här» bredvid sin poäng. Den raden har nu ett eget underlag:
  bytet är räknat mot listpriset för det som står på fakturan (MS-11).
- [VAKT] E1-3 (lagningsriktningarna fäller tester) och E1-4 (texterna låsta; kommentarerna och bibeln säger
  «helt eller delvis»).

**Fjärde blicken på 6d2ac35f: BLOCKERAR** (`ops/GRANSKNING-c1-mobilscore-fjarde.md`). Lagat:
- **F1-1 [KUND].** `arPrissatt` kallade ett elbyte prissatt «mot verifierat publikt listpris», men elbytet räknas
  mot Arvos eget säsongsindex. Ett byte räknas nu bara när kategorins prisbok är verifierad (`bytesmalVerifierat`,
  `source: 'real-public'`). Rubriken i `byte_omatt` och chippet utan poäng påstår ingen källa (MS-10, MS-12).
- **F1-2 [KUND].** Byggarbeslutet E1-2 var fel: bredbandsdelen går att skilja ut vid läsning, på kronan, med
  fakturavägens egna funktioner, och valutaspärren kan inte ha slagit till på en rad med lagrat byte (FX-15,
  FX-16). Bredbandsdelen räknas nu fram och står kvar, taklagd vid det lagrade bruttot; bara mobildelen hålls
  inne, och raden säger vilken del bytet gäller (MS-13). K1 5 952, K2 2 976, K3 2 976, K4 8 448 och K5 2 976 kr/år
  netto, granskarens tal.
- **F1-3 [KUND].** Underlaget på en rad med obekräftad nivå och ett byte påstår inte längre vad bytet är räknat mot,
  och raden får inget procenttal (MS-11).
- **F1-4, förexisterande, stängt i samma PR.** En mobilrad utan underlag (inget avläst antal) eller en bevakad
  mobilrad behöll sitt byte och sin poäng. Spärren hänger nu på kategorin, inte på underlaget (MS-08, MS-09).
- [VAKT] F1-6 (MS-11:s ordningskontroller kräver att båda grenarna finns) och F1-7 (kommentarer och bibel).
- **Förexisterande, oförändrat, loggat:** på en kombinerad rad räknar underlaget «Ni betalar X kr per
  abonnemang» med bredbandets kostnad inräknad (K3: 4 546 kr). Samma tal gav main «+38 %». Hör till C1-3.
  F1-5 (beröm i rum där bytesraden ligger 15–21 % över) står kvar som förexisterande.

**Femte blicken på d902f5c0: BLOCKERAR** (`ops/GRANSKNING-c1-mobilscore-femte.md`), och därmed ett byte av
väg. G1-1 (procenttal på en kombinerad rad utan antal), G1-2 (dagens bredbandspris avgjorde vad en gammal
analys innehöll) och G1-3 (extraktionens flagga sparas inte) har samma rot som varje varv före dem: rummet
räknade fram delarna av en lagrad besparing i efterhand. **Grundarbeslut 2026-11-04: stäng av vid källan.**
- **Planvalsgrinden** (`agents/recommender/recommend.js`): i en kategori med `bytesmalMotKategorigolv` räknas
  inget primärt byte, och kunden får en kodskriven mening (`PLANVALS_MENING`) i stället för modellens prosa
  (PG-01, PG-02). Korpusen: 131 → 24 prissatta, 163 → 270 tystade; alla 107 ändrade är mobil, «prissatt →
  tystad», inga andra kategorier rörde sig (mätt per fixtur med och utan grinden). Facit uppdaterat.
- **Bytets delar lagras** (`lib/bytesdelar.js`, kolumnen `bytesdelar_json`, migrering, valfri kolumn, egen
  skrivsats): primärt brutto, sekundär del och om grinden slog till (PG-03, BD-01..04).
- **Rummet läser delarna och räknar ingenting om:** en bredbandsdel som analysen lagrat står kvar exakt som
  lagrad (MS-13); en rad utan delar, med primär del, okänd version eller annan sekundär kategori visar inget
  byte och säger att det kan vara räknat mot det billigaste och att en ny analys räknar bredbandsdelen för sig
  (MS-08, MS-13). Domen säger inte «Inget byte rekommenderas» i ett rum utan samlad poäng.
- G1-1 och G1-2 är borta med rekonstruktionen. G1-3 kan inte uppstå: rummet antar aldrig att en faktura är
  kombinerad. G1-5 («1 av 1 prissatta» bredvid «kan inte bedöma allt») står kvar, låg vikt. G1-4 förexisterande.
- **Efter merge:** kör migreringen (`bytesdelar_json`); tills den körts läker rummets läsning kolumnen, och
  skrivningen faller tyst till «inga delar», som rummet visar som ett indraget byte. Gamla mobilrader visar
  inget byte förrän fakturan analyseras igen; mail-in-rader kan köas om (`koa-om-alla`).
- **Kvar, egen PR:** spegelfallet i `lib/secondary-savings.js` (mobil som sekundär del på en bredbandsfaktura,
  mot mobilens golv). 30 fixturer låser i dag det beteendet.

**Sjätte blicken på a649404b (5 nov): BLOCKERAR. Domfilen finns inte.** Granskaren lämnade sin dom, men
containern byttes ut innan filen hade committats. Fynden nedan är hämtade ur granskarens slutsvar i
sessionens transkript. De är en prövlista: vart och ett återskapas med en körning innan det räknas (sju
regler 18–20 okt, regel 1).
- **H1-1 [KUND], infört i a649404b.** En kombinerad mobil- och bredbandsfaktura där mobilen ligger under
  1,15 × golvet och modellen svarar nej når aldrig grinden. Delarna lagras då med `planvalsgrind: false`, och
  rummet håller inne bredbandsbytet (2 976 kr) som fakturavyn och mejlen visar. Raden säger att en ny analys
  räknar bredbandsdelen för sig, vilket den inte gör. 11 av 55 kombinerade fixturer med bredbandsdel hamnar
  där, och MS-13 kräver i dag det beteendet.
- **H1-2 [KUND], infört av grenen.** En kombinerad rad utan avläst antal får «Ni betalar 24% mer än det
  billigaste verifierade alternativet för mobilabonnemang» bredvid «Mobilabonnemangen bedömer vi inte».
  Talet är bredbandets andel av hela fakturan.
- **H1-3 [KUND], vanligare.** Grinden skickar varje kombinerad mobilfaktura genom `[secondary-override]`,
  där mobilens tillägg (växeln) faller ur förslaget. K1: poäng 36 «Kritisk» mot mains 60, pilen
  45 456 → 26 088 kr/år bredvid bruttot 7 440, «Verifierat pris 26 088» i mejlet och «Arvo branschindex
  (maj 2026)» om kundens egen mobilkostnad. 6 av 6 kombinerade fixturer med mobiltillägg går nu den vägen.
- **H1-4 [KUND], förexisterande:** två vägar runt grinden (kombinerat utan primärkomponent; mobil under
  tröskeln med modellens nej). **H1-5..H1-7 [VAKT]:** MS-13 låser H1-1, PG-03 prövar bara över tröskeln,
  KM-09 flyttades på en premiss som inte håller, en poäng mot billigaste planen lagras fortfarande, och
  commitmeddelandet säger mer än grinden gör.

**Förlorat med containern 5–9 nov, eftersom det aldrig pushades:** den lokala grenen `la-k1` (c2, LA-K1),
utkastet till K-5, de påbörjade lagningarna av H1-1..H1-3 och granskarnas sonder, bland dem den som kör hela
`api/test-invoice.mjs` med bara nätverket stubbat. c2 och lagningarna går att bygga om ur transkriptet.

**Utvärdering och vägval 10 nov (grundaren: «stanna upp och utvärdera»).**
- **Riktningen står.** Grinden vid källan, delarna lagrade vid analysen, rummet läser och räknar inte om.
  Sjätte blicken bekräftade att grundarens exempel (349-planen, «30 % över», 9 600 kr) är stängt i
  fakturavyn och att korpusens tal stämmer.
- **PR:en delas inte i två.** Källan och rummet hänger ihop genom regel 5: går källan först säger fakturavyn
  «vi jämför inte» medan rummet säger «30 % över»; går rummet först blir det C1-1 igen.
- **Arbetssättet var felet, och det ändras:**
  1. Instrumenten först. Granskarnas sonder byggs in i sviten: hela fakturahandlern med stubbat nätverk över
     K1–K6 × modellens ja/nej × med och utan antal, och rummets tillståndsmatris med invarianter. De ska vara
     röda på a649404b innan lagningen görs.
  2. I granskningsloopen lagas bara det som blockerar. Allt annat loggas här (avgränsningen 22 okt).
  3. Inget parallellt arbete på lokala grenar. Varje commit pushas direkt, och en dom committas och pushas
     i samma stund som den kommer.
  4. Stoppgräns. Rond 4, 5 och 6 blockerade alla på kombinerade fakturor (7 av de 9 senaste blockerande
     fynden). Blockerar sjunde blicken där igen stryks den sekundära delen på mobilfakturor vid källan, med en
     sann mening om att bredbandet på fakturan inte prissätts, och byggs rätt i C1-3 (rad-först). Ingen åttonde
     rond på samma form (regel 13).

**Omläggning 11 nov (arkitekten): stoppgränsen tas nu, före sjunde blicken.** Avläst i koden samma dag:
`fakturaLage` sätter fakturans poäng ur hela årskostnaden mot förslaget, medan `radScore` ger samma analys
ingen poäng i rummet. Att behålla bredbandsdelen kräver alltså ett nytt kundläge, «byte utan poäng», i
fakturavyn och tre mejl, ovanpå lagningarna av H1-1..H1-3. Rond 4, 5 och 6 föll alla på kombinerade
fakturor (regel 13). c1 får därför ett enda, totalt påstående: en mobilfaktura får inget byte, inget
avstånd och ingen poäng i någon yta. Ingen sekundär besparing räknas på en mobilfaktura, och `bytesdelar`
tas bort. Ordern står i `ops/KORPLAN-VAG1.md` (S1). **Kostnaden, öppet:** bredbandsdelen på en kombinerad
faktura visas inte förrän den byggs på rätt nivå (A-2 i körplanen). Det avviker från alternativet grundaren
valde 4 nov.

**Kvar, förexisterande [KUND], egna PR:er (ordningen står i körplanen, S2–S6):**
- **C1-3 · Fakturavyn, mejlen, briefingen och dörren räknar mobilens avstånd och byte mot det billigaste
  abonnemanget.** 349-planen till listpris får «Ni betalar 30 % över verifierat publikt listpris», poäng
  66 och ett byte till 269-planen. Det är grundarens exempel utanför rummet, och roten till C1-1. Bytet ska
  grindas på samma deklaration som rummet (`kraverBekraftadNiva`), på samma sätt som lfl-grinden för saas.
  Fakturavägen ska också lagra mobil- och bredbandsdelen var för sig, så att rummet kan visa bredbandsdelen
  (E1-2). Samma planval finns spegelvänt: en bredbandsfaktura med mobil som sekundär del räknar mobildelen mot
  kategorins golv (`lib/secondary-savings.js`).
- **C1-4 · Bytesradens «X% mer» räknas som andel av kundens pris** (`radLage`, (a−s)/a): 23 % där rätt
  tal är 30 %. Bibelns 85-fel.

## Förexisterande fynd, loggade enligt avgränsningen 22 okt

Ur andra blicken på uppföljningen (`ops/GRANSKNING-ssot-tele2.md`). Inget av dem blockerar PR #86.
Var och en byggs i en egen PR, med egen granskning.

- **V-1 · Standard 500 i Östersund: 399 i källan, 455 i boken. Stängt.** Talet når ingen kundtext
  (avläst med motprov). Nästa körning, 39768127034 på da9e24f0, gav 18 av 18 gröna, och Standard 500
  i Östersund stod åter på 455. Svaret 22 okt 10:06 var tillfälligt. Vakten skriver nu hela erbjudandet
  per adress (NV-10), så nästa avvikelse går att läsa.
- **Granskningen av lagningen (`ops/GRANSKNING-ssot-tele2-lagningen.md`):** L-1 (Basic-årssumman under
  taket) fångas i PR #86 av mains tröskel, inte av ett nivåberoende tak (LT-02). L-2 (Googles «30–40 %
  billigare») och L-3 (rummets «aldrig en nedgradering») är lagade, eftersom de satt i det kort PR:en
  skrev om. BI-14 låser alla `real-public`-alternativ mot sin bok, och KM-05 spärrar matchningslöftet.
  L-4–L-7 ([VAKT]) är lagade.
- **Tredje och fjärde granskningen (`-tredje.md`, `-fjarde.md`):** varje försök att härleda licenstaket
  ur prisboken gjorde ett fel vanligare. Ett tak per faktura på pris per plats, som bär tilläggen, kan
  inte skilja tillägg från en årssumma (L-1, T-1, F4-1). I PR #86 har prövningen därför exakt mains
  beteende (0 skillnader mot main i 10 miljoner anrop, femte granskningen). LT-01..04 låser trösklarna,
  inte namnuppslaget (F5-1). T-8 är lagat. T-5, T-6 och NV-03-delen av T-7 är skärpta men inte stängda:
  F4-3 (BI-14 är fortfarande en ordlista), F4-4 (KM-05 släpper «matchar er nivå — ingen nedgradering»)
  och F4-5 (NV-03 jämför två fält i samma objekt). De är [VAKT] och lagas framåt, med F5-1 (namnuppslaget
  olåst), F5-2 (vägen från anomali till `review_queue` oprövad) och F5-3 (kvartalssumman saknas i
  modulhuvudets BLIND).
- **T-2 · Licenstaket når nästan aldrig en riktig faktura. [KUND], förexisterande. Byggd i T-2-PR:en.**
  `lib/supplier-price-intel.js` gör två prövningar, och fakturan går till granskning om någon slår till.
  (1) Mains tak per plats, oförändrat och alltid (765,70 · 468 · 908,70 på mains exakta namn). (2) Ovanpå,
  bara i kategorin `saas-productivity`: varje löpande nivårad med antal mot sin egen nivå i prisboken.
  Över 2 × nivåns listpris per licens och månad går fakturan till granskning, oavsett leverantörsnamn.
  Priset är belopp ÷ antal, samma tal som kundens årskostnad. Eftersom (1) är mains fångar prövningen allt
  main fångade. Svepet mot main (LT-06, 407 568 fall: Microsofts licensfakturor med olika antal per rad,
  platser räknade på två sätt, produkter utanför boken, felläst projektion och antal, rader utan antal,
  Adobe med flera produkter, paketfakturor i sina kategorier, och Microsofts rader i kategorier utan
  radprövning): main hade rätt i 170 144, den nya prövningen i 222 372, och **noll** fall där main hade
  rätt och den nya fel. Utanför `saas-productivity` är utfallet mains, fall för fall. Talet gäller inom
  rutnätets prisaxel (Microsoft: årspris, månadspris, 1,15 × årspris; Adobe: teampris, 1,10 × teampris).
  **Kostnaden, öppet:** en korrekt licensrad över
  2 × nivåns månadspris går till granskning där main prissatte den (N-3); samma tal kan vara en
  kvartalssumma läst som månad. Fakturavyn ger vid en prisavvikelse en enda mening som inte nämner talet
  (LT-11). N-4 (SS-01 släppte ett rått prisseed) är lagat.
  **Tre försök föll först**, alla i granskning eller i en omkörning av en död granskares anteckningar:
  - 2ac67b6e höjde taken per plats och prissatte Office 365 E3 och Adobe-produkter lästa som kvartalssumma
    (`ops/GRANSKNING-t2-licenstaket.md`, T2-1).
  - ec21e155 hoppade över taket när varje rad var en prövad nivårad och prissatte en projektion läst ×12
    och ett halverat antal (LT-09). Granskaren dog på sessionsgränsen.
  - ea56bf42 körde radprövningen i varje kategori och skickade korrekta paketfakturor till granskning med
    fel skäl, och prövade en rad utan antal på à-priset (`ops/GRANSKNING-t2-licenstaket-lagningen.md`,
    L-1, L-3). Samma rutnät ger 96 försämringar mot ea56bf42.
  Lagat i samma PR: fakturavyn har ett eget besked för `price_anomaly` (L-2: «Vi stoppade prissättningen»
  i stället för «vår algoritm är inte tillräckligt säker på klassificeringen»), renderat i 390 och 1600 px
  med motprov (`scripts/screenshot-prisavvikelse.mjs`). Beskedet föll i fem granskningsvarv på samma form
  (N-1, P-1, Q-1, R-1, S-1/S-2) och är nu en enda mening som inte nämner talet (`src/lib/prisavvikelse.js`,
  LT-11, regel 13). Stoppet för en blandad faktura med en paketrad i `saas-productivity` (S-2) är mätt mot
  mains hela beslut: Dustin går till granskning också på main (sanitet 62 %), och Atea prissätts på main
  med ett falskt byte på 56 963 kr/år där paketraden räknas som E3-licenser; T2-2; T2-4; T2-5; T2-6; L-4; F5-1; F5-3; T-4.
  **Kvar, [KUND], förexisterande och inte vanligare:**
  - **Microsoft 365 E5 på månadsfakturering (769,42) och Adobe Creative Cloud Pro till listpris (985) går
    till granskning, som på main.** Ett tak per plats kan inte skilja dem från fel med samma tal. E5 kan
    prissättas först när projektionen och platsantalet prövas mot raderna (projektionskravet, som står i
    skugga). Adobe kräver en radläsare per Adobe-produkt; `detectAdobePlan` gissar en plan per faktura.
  - **F4-2:** «Microsoft 365 Business Basic EES (exkl. Teams)» läses inte som nivå, och en årssumma
    därav under mains tröskel (619,32 och 743,16) prissätts, som på main. Stängs när boken bär EES-priserna.
  - Ett tillägg läst som kvartals- eller årssumma hos en leverantör vars namn mains uppslag inte känner
    prissätts, som på main. Tilläggen saknar listpris i boken.
  - Fakturavyns generiska granskningstext («våra modeller är oense», «Koppla Fortnox / Visma») står kvar
    för de andra skälen. Den gäller inte `price_anomaly` längre.
  - **Q-7, sidans rubrik:** «Ni betalar för mycket. En faktura bevisar det.» står utan villkor ovanför
    varje resultat i fakturavyn, också ovanför «Det behöver inte betyda att priset är fel» och ovanför en
    faktura till listpris. Förexisterande på main. Egen PR: rubriken ska följa resultatets läge.
  **Kvar, [VAKT]:** F5-2 och L-5: vägen från anomali till `review_queue`, och att anropet körs utan mains
  gamla villkor, prövas inte genom handlern. Ur tolfte domen (`ops/GRANSKNING-t2-licenstaket-tionde.md`,
  MERGAS): U-1 (en gren före granskningsgrenen kan ta skälet utan att LT-11 fäller), U-2 (sondens
  BLIND-rad lovar mer än LT-04 prövar), U-3 (SS-01 läser inte `scripts/aggregate-invoice-benchmarks.mjs`)
  och U-6 (S-2-mätningen mot main har inget instrument i repot).
  **Jag vet inte än:** granskaren läste att `api/send-analysis.mjs` svarar 400 på varje granskningssvar,
  eftersom svaret saknar `recommendation`. Grenen rör inte filen. Vad kunden ser när den begär mejlet är
  inte mätt; det prövas i en egen PR.
- **Rummets bredbandsrad (steg c), observerat i renderingssonden 22 okt, med en syntetisk rad:**
  rummet sa «Prissatta 0» och «Vägde 0 fakturor mot verifierat publikt listpris» bredvid «Ni betalar
  mer än listpris» och Arvo Score 10. Raden saknade antal platser, så den kan vara en artefakt av
  sonden. Det prövas mot en riktig bredbandsrad.
- **K-5 · Rummets bytesbesked visar ett fryst golv bredvid dagens bokdatum.** Steg c. Golvet räknas
  vid läsning ur den lagrade hastigheten, eller så visas radens analysdatum.
- **K-6 · Tröskelfixturerna låser en tröskel över 432, inte 500.** En tvillingfixtur med gross ≥ 500.
- **K-7 · Prislarmets kundtal innehåller tilläggsrader.** Latent: `priceAlert` läses av ingen yta.
  Lagas innan en yta läser fältet.
- **V-3 · `dollarRader` sväljer belopp som står nära varandra och kapar tyst vid 24.**
- **V-4 · Creative Cloud Pro-priset har inget momsankare** i `lib/verifiers/adobe.mjs`.
- **V-5 · Två kategoristämplar landar på fel datumpost** (saas-finance och loneadmin), och
  price-audit läser det stämplade datumet i stället för körningens. Den öppna frågan om
  `fortnoxVerified` flyttas när Fortnox-vakten är röd prövas i samma steg. Blir svaret ja är det
  [KUND] och går före allt annat.
- **Historiken i `supplier_price_history`:** 2022-raden är raderad (steg b). 2026-raden läses i ett
  eget pass, se steg b nedan.
- **Tele2 bredband, 26 okt: Max-familjen −40 kr igen, bekräftat i två avläsningar** (verify-sources
  40352730578 kl. 15:47, alla tre adresser: 199/239/279/279 med 12 månaders bindning). Det är tredje
  svängningen på tio veckor: −40 den 18 aug, +40 den 19–21 okt, −40 den 26 okt. Boken står på
  239/279/319/319. Riktningen är den försiktiga: boken ligger över källan, så en besparing mot Tele2
  blir mindre, aldrig större. Innan boken följer källan prövas om Tele2:s API märker priset som
  kampanj. Bibelns regel från HubSpot gäller: det högsta priset i ett block är listpriset, och en
  kampanj kan bara ligga under. Följer boken varje svängning blir det 55 fixturer per kampanj.

- **Briefen säger «Räknat mot verifierat publikt listpris» om varje byte, också ett elbyte.** [KUND],
  förexisterande, utanför S1. Läst i koden, inte körd: `lib/briefing-generator.js` skriver meningen för
  varje rad med läget `byte`, men ett elbyte räknas mot Arvos eget säsongsindex (MS-12, `arPrissatt`).
  Briefen går bara till beviljat premium; om någon är beviljad i dag är inte avläst. Egen PR.
- **Dörrens brygga säger «Vi väger varje faktura mot verifierade publika listpriser».** [KUND],
  förexisterande, utanför S1. Läst i koden, inte körd: nitton kategorier tiger och mobil jämförs inte.
  Bryggan visas bara när marknadsankaret saknas (`lib/domain-intel.js`); hur ofta det sker är inte
  avläst. Egen PR.

- **Ur den åttonde blickens dom på S1 (`ops/GRANSKNING-s1-mobilfakturan.md`), lagas framåt:**
  · V-1 [VAKT]: `planvalsgrind` lämnar modellens `optimizationSaving` och `switchSteps` i svaret bredvid
    `no_action`. Ingen yta läser dem utan `optimize`. Instrumentets matris saknar modellens tredje svar.
  · V-3 [VAKT]: `savingsBreakdown: null` i grinden och `&& rek.shouldSwitch !== true` i `fakturaLage` kan
    inte observeras (sabotagen fällde 0). Antingen gör dem till det enda skyddet, eller ta bort dem.
  · V-4 [VAKT]: neon-stubben svarar med hela raden oavsett vilka kolumner satsen väljer, så FV-L ser inte en
    SELECT utan `category`. Stubben ska svara med satsens kolumner (IA-11:s form).
  · V-2 är byggd i e7512b82 (sonden öppnar «Hur vi räknar»).
  · K-1:s allmänna form, förexisterande och utanför S1: rummets «möjlig nettobesparing» summerar varje rads
    `net_saving`, också en bredbandsrad utan bytesflagga (minimigränsen nollar flaggan, inte beloppet). [KUND]
    om en sådan rad står bredvid ett byte; om det sker i produktionen är inte avläst. Egen PR.
  · Listprisnotisen «Priset baseras på verifierade offentliga listpriser … Vid genomfört byte bekräftas
    slutpriset i offert» står under «Hur vi räknar» på varje faktura utan byte i en listprisverifierad
    kategori, också där inget byte finns. Förexisterande, utanför S1 (S1 tog bort den för planval). Egen PR.

- **Ur den nionde blickens dom på S1 (`ops/GRANSKNING-s1-lagningen.md`):**
  · N-3 [KUND], förexisterande, utanför S1: rummets rad med obekräftad nivå säger «Det billigaste publicerade priset
    är 3 228 kr (Tele2 Företag mobilabonnemang)» utan bindningstiden, och prisboken namnger ett billigare publicerat
    abonnemang (Kollega). Samma ankare i prospektet. Egen PR.
  · Rummets `bevakat_avtal`-rad («Vi har inte jämfört priset, så vi säger inget om prisnivån») är Fables förbjudna
    form 1 på en monitoring-rad. Förexisterande, utanför S1. Egen PR.
  · V-5 är byggd i samma commit som Fables beslut (FV-A14).

- **Ur den tionde blickens dom på S1 (`ops/GRANSKNING-s1-tionde.md`):**
  · W-2 [VAKT]: FV-A12 prövar planvalskonstanterna, inte den renderade fakturavyn; en tillagd mening i vyns JSX
    fällde 0. W-3 [VAKT]: FV-A14 är en källtextvakt som `|| true` passerar. Båda kräver en renderingsharness i
    sviten och byggs i samma PR som läget per fakturadel (S6, Fables beslut 13 nov).
  · N-4 [KUND], förexisterande: fyndet `hardware_financing` (lib/forensics.js) lovar «Bekräfta slutdatum så bevakar
    vi att den försvinner»; ingen kod gör det. Enradig PR direkt efter S1.
  · N-5 [KUND], förexisterande och synligt: en kombinerad bredbandsfaktura får «203 % över listpris», räknat på hela
    fakturan (mobildelen inräknad) mot bredbandets jämförelsepris; underlaget går inte att räkna hem. Byggs i S6.
- **Ur Fables analyser av gränssnittet (`ops/ANALYS-GRANSSNITT-FABLE.md`), avlästa i koden 13 nov:** F1.2 (avtalsvarslet
  bokförs utan att Resends fel läses, `api/cron/send-reminders.mjs:156, 199, 234`) går först av dem, eftersom en
  missad tidsfrist är ett kundtal; därefter D-1 (dörrens fynd når aldrig rummet), F1.1 (ingen brief en tyst månad) och
  rummets ordning.

- **Ur den elfte blickens dom på S1 (`ops/GRANSKNING-s1-elfte.md`), till S6:**
  · P-2 [VAKT]: FV-A15, FV-A16 och förbudslistan låser ord, inte påståendet (fem sabotage fällde 0). Beviset är ett
    läge per fakturadel och den renderade vyn i sviten.
  · Fel P när regexen missar en mobilrad («Telia Jobbmobil 15 GB» ger P för hela fakturan). Main bär samma tal; efter
    S1 blir resten 0 och stryks, men P är fel.
  · Promptens KRITISKT-instruktion för en kombinerad faktura med sekundär besparing säger «BÅDE mobilkomponenten
    (primär) OCH bredbandskomponenten (sekundär)» också när bredbandet är primärt. Avläst i FV-fallet med mobildel
    449 kr. Förexisterande.

- **Ur den tolfte blickens dom på S1 (`ops/GRANSKNING-s1-tolfte.md`):**
  · **Hårdvarujusteringen [KUND], förexisterande, syns för kund; egen PR direkt efter S1.** En rad som extraktionen
    typar `hardware` räknas i engångsavgifterna och ingår aldrig i årskostnaden (`agents/test-invoice/extract.js:883`),
    men `computeHardwareAdjustment` drar av varje avbetalningsrad från årskostnaden (`lib/hardware-installments.js:55`).
    «Ni betalar idag» blir för lågt (10 416 kr/år där analysmejlet säger 11 616 kr/år för samma faktura), och den
    justerade besparingen, arvodet och nettot räknas på samma fel bas.
  · X-2 [VAKT]: FV-A17 prövade sin invariant bara där rutnätet nådde, och promptkravet läser bara de rader
    instrumentet filtrerar fram. Invarianten är struken med resten; promptkravet lagas framåt i S6.
  · FV-A4 föll en gång 14 nov, i den rena svitkörningen direkt efter sabotagen, och höll sedan i en full svit och fyra
    egna körningar. Felmeddelandet sparades inte; orsaken är okänd (obekräftad bedömning: tidsberoende under last,
    till exempel väntan på eld-och-glöm-anrop i kor.mjs). [VAKT] tills den återskapas.

- **Ur den trettonde blickens dom på S1 (`ops/GRANSKNING-s1-trettonde.md`):**
  · Primärdelens tal P räknas som om radbeloppen gällde en månad (`primaryComponentMonthly × 12`). På en kvartals- eller
    årsfaktura blir P 3 respektive 12 gånger för stort. S1 stryker P på planvalsfakturor (Y-1); för andra kategorier
    står felet kvar, förexisterande, och byggs i S6 med läget per fakturadel.
  · Y-2 [VAKT]: FV-A16 och FV-A17 läser bara `restAnnual`; svaret bär fortfarande `recommendation.nonPrimaryAnnual`
    (ingen yta läser det i dag). Byggs i S6.
  · Y-3 [VAKT]: promptens kommentar om resten är rättad i samma commit som Y-1.
  · FV-A4:s enstaka fel 14 nov gick inte att återskapa (21 körningar av filen, 7 av hela sviten, under last); testet
    fälls av ett sabotage. Punkten stängs som okänd, ingen åtgärd.

- **Ur den fjortonde blickens dom på S1 (`ops/GRANSKNING-s1-fjortonde.md`):**
  · Z-2 [KUND], vanligare (blockerade): rummets «Ni betalar {perEnhet} kr per abonnemang/år» bar de andra delarnas
    kostnad på en kombinerad mobilfaktura. Lagat 17 nov: en rad i en planvalskategori har inget prisunderlag (RM-R8,
    FV-A19). Förexisterande på main för månadsfakturor; lagningen täcker dem också. Ett tal per abonnemang kommer
    tillbaka i S6, med mobildelens egen kostnad lagrad.
  · Z-1 [VAKT], lagat i samma commit: renderingssonden fäller ett tal efter «Kombinerad faktura.» med eller utan
    etikett. Sabotaget P utan etikett fällde sonden i fyra fall och båda bredderna.
  · Z-3 [VAKT], lagat i samma commit: FV-A18:s årsfall är Q3 (fem abonnemang), som main håller i granskning och grenen
    släpper `auto` (avläst genom båda handlerna 17 nov).
  · Kvar till S6, förexisterande: spegelfallets tal per abonnemang i Marknadsankaret för en bredbandsrad med en
    mobildel (`customerCost` är radens hela årskostnad, `api/invoice-history.mjs` buildBranchAnchors). Inte avläst om
    någon kund ser det i dag.

- **Ur den femtonde blickens dom på S1 (`ops/GRANSKNING-s1-femtonde.md`):**
  · Å-1 [KUND] (blockerade som vanligare): fyndkortet «Hårdvaruavbetalning på en löpande rad · 1 347 kr ·
    engångsbelopp» om en delbetalning som löper i 36 månader (lib/forensics.js:242: en radtyp som inte är löpande får
    «engångsbelopp», och `hardware` är inte löpande), och rummets dom «Vi fångade – kr/år» med ett streck i stället för
    talet. Roten till att det blev vanligare är lagad 18 nov: planvalsgrinden släpper inget som mains sanitetsvakt
    håller (FV-A20, «Regel 13 tillämpad 18 nov» i körplanen). Kvar, förexisterande och synligt för kund på main för
    månads- och årsfakturor (avläst av linsen i mains renderade rum och fakturavy): byggs i en egen PR direkt efter S1,
    tillsammans med hårdvarujusteringen ovan.
  · Å-2 [VAKT], lagat 18 nov: renderingssonden läser stycket som bär «Kombinerad faktura.» ur DOM:en och kräver att det
    inte säger något mer på en planvalsfaktura; sabotaget P bakom etiketten utan kolon fäller den i fyra kontroller.
  · Förexisterande, utanför PR:en, avläst 18 nov: fakturavyns granskningsläge för `sanity_check_failed` säger «Vår
    algoritm är inte tillräckligt säker på klassificeringen» och «Koppla Fortnox / Visma för en komplett analys av hela
    er leverantörsreskontra». Skälet är en orimlig besparing, inte klassificeringen, och Fortnox är pausat. Texten är
    identisk på main (`git show origin/main:src/pages/TestaFaktura/index.js`), och efter lagningen av Å-1 når den samma
    fakturor som på main. Syns för kund i dag; egen PR, efter hårdvaruavbetalningen.

- **Hårdvaruavbetalningen, byggd 18 nov efter S1, lagad 25 nov efter första blicken (`ops/GRANSKNING-hardvara-forsta.md`):**
  · Första versionen ändrade också justeringens tal (X-1): «Ni betalar idag» drog bara av en avbetalning typad som
    abonnemang, i fakturans period. Första blicken blockerade: H-1 [KUND], vanligare — på en kombinerad faktura räknar
    justeringen mobildelen som besparing, eftersom målpriset bara gäller primärdelen (`rest·bb+mob+hw·ja`: vyn +6 230
    mot mains +1 920 och svarets egna 3 648); H-2 [KUND], infört — när modellens projektion bär avbetalningen blev
    «Ni betalar idag» 17 004 där main visade 11 616. Lagat enligt byggregeln (strykning): justeringens tal står som på
    main, och frågan om hur de ska räknas väntar på sömdesignen (Fable-underlaget överst i `Nu`, A-2). X-1 och H-1 är
    alltså kvar, förexisterande och synliga för kund på main.
  · Orden, kvar i PR:en, efter tre varv på samma form (bibeln, regel 13: den minsta sanna meningen): fyndkortet säger
    «… kr · på fakturan» om varje belopp som inte är löpande, också ett lagrat fynd utan sparade rader; fakturavyns
    summa säger «Inkl. N kr som inte ingår i årsberäkningen ovan»; rummets uppdelning har ingen etikett per rad, och
    noten säger «Bara löpande rader räknas in i årskostnaden». Varven: «engångsbelopp» om en avbetalning typad
    `hardware` (Å-1); samma avbetalning typad `one_time_fee` (H-3, första blicken); och lagningen av H-3 med
    ordlistan `AMORT_RE`, som kallade «Avbetalningsavgift», «Amortering lån» och «Restvärde leasing» för hårdvara
    (andra blickens skörd, omätt i domen, återskapat 18 dec). FO-13..15, FV-A21.
  · Andra blicken (på c1ffb2f4) dog på kontots femtimmarsgräns utan dom (regel 1: ogranskad). Dess skörd användes
    som prövlista: ordlistans träffar ovan, och fem sabotage mot etiketterna som fällde noll tester. Etiketterna
    finns inte längre.
  · Rummet skriver «Vi fångade – kr/år» när fyndet saknar årstal. Två lagningar av räknaren och domen (754d8112,
    44bf5e3f) blockerades av andra och tredje blicken och är backade enligt Fables beslut A2; punkten står som egen,
    förexisterande punkt nedan.
  · Fakturavyns «Om X absorberar er hårdvaruskuld uppgår nettobesparing till N» och «Om ja är besparingen N netto från
    dag ett» bar ett tal som inte går att räkna hem (svarets netto räknas med eller utan avbetalningen beroende på radtyp
    och projektion). Talet är strukket; frågan om skulden står kvar.
  · Renderingssond `scripts/screenshot-hardvara.mjs` (390 och 1600 px): grön; mot mains bygge och handler röd på varje
    lagad kontroll, motprovet med årstal grönt i båda.
  · Kvar från första blicken, [VAKT], lagas framåt: H-4 (sabotage mot ytornas text, rummets streck och räknaren
    fäller inga tester i sviten; renderingssonden fångar dem men ingår inte i sviten), H-5 (påståendevakten läser
    inte test-ID med «Å»; referensen i Portfolio är rättad till sonden).
  · Andra blicken på 754d8112 (`ops/GRANSKNING-hardvara-andra.md`): BLOCKERAR. J-1 [KUND], infört: rummets räknare
    visade fyndets radbelopp som «N kr på en faktura», och på en utländsk faktura står det i fakturans valuta («12 kr»
    för 126 kr). Lagat enligt Fables beslut 18 dec (körplanen): utan årstal visar räknaren antalet fakturor och domen
    inget tal (RR-19, sonden med ett USD-rum). J-2 [VAKT]: sabotage mot «som inte ingår i årsberäkningen ovan» fäller
    inget test i sviten, bara sonden; lagas framåt. J-3 [VAKT]: körplanens «Senaste mekanikcommit» var inaktuell; rättad.
  · Tredje blicken på 44bf5e3f (`ops/GRANSKNING-hardvara-tredje.md`): BLOCKERAR på K-1 [KUND], infört (räknarens
    underrad blev ett omdöme under «Fakturor i rummet»). Fables beslut A2: räknaren och domen åter mains, RR-19
    borttaget (körplanen). K-3 och K-4 [VAKT] (RR-19 låste stavningar; sonden sökte i hela sidan) faller bort med
    ändringen och är krav på nästa räknar-PR.
  · **Egen punkt, förexisterande [KUND], före annat arbete (läsningen 22 okt; synligheten inte avläst, räknas som
    synlig): rummets räknare och dom när fyndet saknar årstal.** Main visar «Fångad kostnad – kr per år» och «Vi fångade
    – kr/år». Lagas vid källan: ett läge i `lib/lagesregister.js` som etikett, tal och underrad slår upp tillsammans,
    så att de inte kan byta gren var för sig. Egen lins; tredje domens sabotage S2, S3, S4 och S5b ska fälla.
  · Fjärde blicken på f833d8d6 (`ops/GRANSKNING-hardvara-fjarde.md`): MERGAS. L-1 [KUND], förexisterande, utanför
    PR:en, egen punkt: el-varianten av fakturavyns summa kallar hela `oneTimeFees` «lagstadgade avgifter», också en
    påminnelseavgift («Inkl. 1 573 kr lagstadgade avgifter») och en laddboxavbetalning (250 kr); main säger samma.
    L-4 [VAKT]: kommentaren i lib/forensics.js säger att «på fakturan» är sant för varje rad, men på en utländsk faktura
    står beloppet i fakturans valuta; rättas i PR:en om forensiken före valutan (en mekanikfil ändras inte efter den
    granskade commiten). Körplanens och arbetsorderns rader om räknaren är rättade. L-5 [VAKT] (sabotage mot ytornas
    meningar fäller bara sonden) är H-4/J-2, kvar.
  · [INFRA] 18 dec: den nya containerns klon var grund, så MV-01/MV-02 föll på en commit som saknades
    («unknown revision»). `git fetch --unshallow` lagade det; inget i koden.
  · **Egen punkt, förexisterande [KUND] (Fables beslut 18 dec): forensiken före valutan.** Fyndbeloppen står i fakturans
    valuta, i fyndkortet och i lagrade fynd («39 kr · på fakturan» för en rad på 410 kr; «12 kr» för 126 kr), och via
    `annualImpact` också i rummets räknare och dom (K-2, tredje blicken: en USD-avgift på 12 per månad visas som
    «Fångad kostnad 144 kr per år», rätt är 1 512; samma på main). Den PR:en ska bära läsvägen för redan lagrade fynd
    och ett svep över SEK, EUR och USD.
  · Förexisterande, utanför PR:en (första blicken, [KUND]): fynd på en EUR- eller USD-faktura visar originalbeloppet
    som «kr» (forensiken körs före valutaomräkningen, api/test-invoice.mjs ~787 mot ~887; `adv·eur`: «39 kr» för en
    rad på 410 kr); en «Avbetalning …, månad X av Y» typad som abonnemang känns inte igen av justeringen
    (`detectHardwareInstallments` kräver `hardware` eller «delbetalning»), så skulden räknas som besparing (+7 958).

- **Läget på main 25 nov (fabrikssvepets steg 2, avläst i Actions och Vercel):**
  · **Analysmotorn är nere i produktionen: Anthropic-kontots saldo är slut.** Live-sonden (diag-live, körning
    45680544791, färsk analys) föll i extraktionen med `kod: saldo`, HTTP 400. Ingen kund har mött det de senaste sju
    dagarna: Vercels loggar har inget fakturaanrop och inga fel utom sondens eget (motprovet att loggen ser felet). Den
    nattliga hälsokontrollen har varit röd varje natt sedan minst 16 nov (äldre körningar är inte avlästa).
    Grundaråtgärd: fyll på saldot (platform.claude.com → Organization settings → Billing).
  · [VAKT] diag-live blev grön och skrev «✓ Färsk analys» när analysen föll; den ska fälla ett svar med `kod`/`error`.
    `api/health.mjs` prövar bara att nyckeln finns, inte att kontot kan analysera; timkontrollen ser alltså inte ett
    slut saldo.
  · E2E-testet (23 nov) föll på samma saldo; dess elva fällda påståenden följer av det.
  · Verifieringen av priskällorna (23 nov), fem röda: tele2-bredband DRIFT på 16 poster (live lägre på 12 månaders
    bindning än på 24, alltså troligen en kampanj; steg 10 i sekvensen prövar det, boken rörs inte före); tele2-mobil
    DRIFT median 299 → 289 (Obegränsad, inte prövad som kampanj); zoom och adobe OLÄSBAR (sidorna visar ett rabatterat
    förstaårspris bredvid listpriset, vakten hittar inte listpriset); villkorsbok DRIFT (Bahnhofs allmänna villkor
    omskrivna sedan 10 aug; klausulen ska läsas om).
  · [VAKT] Grinden blev röd vid pushen av S1:s merge till main (körning 44383862670, «Andra blicken»): merge-commiten
    räknas som en mekanikändring efter den granskade commiten. Ett falsklarm på en granskad merge.

- **Ur den sextonde blickens dom på S1 (`ops/GRANSKNING-s1-sextonde.md`):**
  · Ö-1 [KUND], infört av a3a6e83f (blockerade): valutagrindens spridning kopierade det ogrindade bytet, så en
    mobilfaktura i EUR eller USD med en kurs som inte är färsk gick till granskning där main analyserar den. Lagat 18 nov:
    valutagrinden river också det ogrindade bytet (FV-A20, valutafallen med ingen, gammal och färsk kurs).
  · Ö-2 [VAKT], lagat 18 nov: mains andra finansiella grind (positiv besparing) hade inget test; FV-A20 bär nu linsens
    fall med negativ besparing, och sabotaget mot grinden fäller det.

- **Ur den sjuttonde blickens dom på S1 (`ops/GRANSKNING-s1-sjuttonde.md`):**
  · Ä-1 [KUND], infört av S1 (blockerade): kopian av mains andra finansiella grind räknade inte med bredbandsdelens
    besparing, som main räknar också på en mobilfaktura. En kombinerad mobilfaktura där modellen svarar ja med en
    negativ besparing och bredbandsraden bär sin hastighet gick `auto` där main håller den. Lagat 18 nov: kopian räknar
    mains sekundära besparing, bara för granskningsbeslutet (FV-A20, `rest·neg·mbit·ja`).

- **Ur den artonde blickens dom på S1 (`ops/GRANSKNING-s1-artonde.md`, MERGAS på b13d10d8):** tre [VAKT], som mergas
  och lagas framåt i en egen PR efter S1:
  · V-A: gränsen i kopian av mains andra grind (`> 0` mot mains `<= 0`) har inget test. Sabotaget `> 0` → `>= 0`
    fällde 0 av 2 778 och ändrade beteendet för `S·noll` (summan exakt 0). Lagas med ett fall i FV-A20 där summan är 0.
  · V-B: valutavillkoret i `_mainsSekundar` (api/test-invoice.mjs) är ett skydd bakom valutagrinden, som redan river
    det ogrindade bytet när priset är spärrat. Sabotaget fällde 0 och ändrade inget i 81 fall. Lagas genom att raden
    tas bort eller får en kommentar om att den saknar egen tand (bibeln 10 sep).
  · V-C: stubben i tests/fakturakedjan/lagrade.mjs svarar med hela raden oavsett SELECT, så att `category` kan falla ur
    påminnelsens och enkätens sats utan att LB-01..03 ser det. Linsens projicerande stubbe (svarar bara med satsens
    kolumner) gav under sabotaget «7 680 kr/år» för den lagrade mobilraden. Lagas genom att stubben projicerar.
- **Ur Grinden på PR #89 (18 nov), [VAKT], lagad i PR:en:** Sviten var röd i CI på FV-A20
  (`valuta·EUR·ingen·ren·ja: route review_queue`) och grön lokalt. Instrumentet stubbade inte `fetch`, så
  valutafallen utan färsk kurs i KV hämtade en kurs från Riksbanken: i CI svarade den, här blockerades den.
  Återskapat med en `fetch` som svarar med en färsk kurs (samma fel, samma fall). Instrumentet stänger nu nätet
  för `fetch` (tests/fakturakedjan/kor.mjs). Kundbeteendet är oförändrat: med en färsk kurs går fallet till
  granskning också på main.

- **Löftessaneringen, del 1: prisbeskedet (CTO-beslutet 18 dec, punkt 1).** Inventeringen 18 dec (Fables 29 löftesfynd
  mot 514619f9): alla 29 står kvar, 27 fullt och 2 delvis. Arvodets tidpunkt beskrevs på elva sätt, två av dem i samma
  villkorsfil (§1.3 «efter Kundens första faktura från den nya leverantören» mot §3.2 «3 månader efter att det nya
  avtalet aktiverats»), och fem ytor sa «inga fasta avgifter» eller «vår enda intäkt är er besparing» bredvid Arvo
  Intelligence för 1 995 kr/mån. Nu ett besked: `ANSVARSGRANS.arvode` och de korta formerna i `PRISBESKED`
  (lib/kundmeningar.js, speglad i src/lib/loften.js); KM-05 fäller de gamla formerna i varje kundyta och KM-19 i
  villkoren. Renderingssond `scripts/screenshot-prisbesked.mjs` (startsidan, /bias, /villkor). Kvar till del 2–4:
  bevakningslöftena, villkorens ombud/BankID/ångerfrist, integritetens radering, Connect, kontaktadresserna
  (grundaråtgärd: en inkorg på arvoflow.se) och avtalsvarslet som bokförs utan att Resends fel läses (F1.2).
  · Första blicken (`ops/GRANSKNING-prisbesked-forsta.md`): BLOCKERAR. Lagat enligt byggregeln (strykning) 19 dec:
    P-1 [KUND, infört] villkorens sammanfattning «Vi tar ingen fast avgift» struken; P-2 «kontrakterad besparing» och
    «kontrakterade priser» på startsidan bytta mot «första årets besparing» och villkorens §1.2-definition, och min
    nya ingress «utgår bara på en besparing som faktiskt uppstår» struken (koden räknar på beräknad besparing, P-5);
    P-3 offertformulärets arvodesrad struken (kategorierna där har inget bytesarvode); P-4 «utan kostnad tills ni
    sparar» struken; P-6 [KUND, infört] FAQ:ns «vi jämför mot verifierade publika listpriser» (osant för el) ersatt med
    hänvisningen till «Hur vi räknar». Spärren och sondens lista känner nu igen formerna (P-9). P-7 (en form bruten
    över en radbrytning) och P-8 (ytornas egna kopior av tidpunkten följer inte registret) är [VAKT], kvar.
  · **Egen punkt, förexisterande [KUND] (P-5):** arvodeskörningen köar arvodet 90 dygn efter att ansökan lämnats in
    (`APPLIED_NEW`), inte tre månader efter att det nya avtalet aktiverats som villkorens §3.2 och registret säger, och
    räknar på den beräknade besparingen. Ett byte som aldrig aktiveras köas också (avläst av granskaren). Bytesrälsen
    är mode:stub, så ingen kund kan nå den i dag; lagas innan rälsen blir skarp.
  · Kvar till del 2 (bevakningslöftena): fakturavyns e-postgrind lovar att Arvo «sköter varje byte — från uppsägning
    till nytt avtal» och «hela er leverantörsreskontra».
  · Andra blicken (`ops/GRANSKNING-prisbesked-andra.md`): BLOCKERAR på Q-1 [KUND], infört (spärrformerna strök sanna
    leverantörsmeningar i modellens text). Lagat 22 dec enligt byggregeln: formerna ur `LOFTEN_UTAN_MEKANISM`, KM-19
    skannar vår kod med en egen lista och har ett motprov för leverantörsmeningarna (körplanen, Fable-underlaget).
    Q-2 [VAKT] (andra ordföljder, «inga avgifter») delvis: «tjänar bara pengar när» fälls nu; resten kvar.
  · **Egna punkter, förexisterande [KUND] (andra blicken på prisbeskedet):**
    - Q-3: fakturavyns «Hur vi räknar» visar «Arvos arvode −X kr/år», ett årligt arvode, där registret säger engångsavgift.
    - Q-4: /bias heter «Ett erbjudande. Inga val» och nämner bara bytesarvodet; Arvo Intelligence för 1 995 kr/mån står
      inte på sidan.
    - Q-5: founding member-mejlet lovar «ingen success-fee, inga avgifter» i sex månader; ingen knapp når formuläret,
      men endpointen tar emot vilket anrop som helst.
    - Q-6: villkorens §3.1 säger «realiserad besparing», §1.2 och startsidans FAQ räknar på skillnaden mellan avtalen,
      och arvodeskörningen räknar på den beräknade besparingen (P-5). En fråga om affärsmodellen (A-3), inte om ord.
  · Tredje blicken (`ops/GRANSKNING-prisbesked-tredje.md`, 79ef337c): **MERGAS**. Modellfiltret är identiskt med mains
    (27 av 27 former, 17 meningar samma utfall), Q-1 lagad, P-1/P-3/P-4/P-6 fortfarande strukna.
  · **Egna punkter ur tredje blicken, nästa PR (del 1b, går före annat arbete enligt 22 okt):**
    - R-1 [KUND], förexisterande inom syftet: /intelligence:217 och /aktivera:171 säger «Ni behåller 80% av allt vi
      sparar er», och bytesrutan i fakturavyn «Arvo tar 20 % av det» (TestaFaktura:2729). Registret säger 20 % av första
      årets besparing, en gång. Byggs ihop med Q-3, Q-4 och Q-5.
    - R-3 [VAKT]: KM-19 hoppar över registerfilerna, så en gammal form i `ANSVARSGRANS` eller `PRISBESKED` själva släpps;
      och en omskriven import (`./pages/Landing/index.js`) tar sidan ur skanningen utan att något fäller.
    - R-4 [KUND], förexisterande: villkoren kallar sig «hela avtalet» men säger att Intelligence «avtalas separat».
      Hör till villkorens omskrivning (del 3).
    - R-5 [VAKT]: raden ovan om del 1 säger att KM-05 fäller de gamla formerna; efter 79ef337c gör bara KM-19 det.
    - R-2 [VAKT]: modellfiltrets paritet med main bärs av tre meningar i KM-19; sex återinlagda former fällde inget.
  · **Del 1b (22 dec), byggd efter merge av #91:** R-1, Q-3, Q-4 och Q-5. Arvodet står aldrig som ett belopp per år:
    nettobesparingen heter «första året» (`PRISBESKED.nettoPeriod`) i fakturavyn (beräkningskedjan, intervallet,
    nivåoptimeringen, buntsummeringen), rummet, månadsbriefen, avtalspåminnelsen, utfallsmejlet, aktiveringsmejlet och
    elmotorns motivering, och kedjans arvode står «en gång». /intelligence och /aktivera säger registrets arvode i
    stället för «Ni behåller 80 %». /bias nämner båda priserna (`PRISBESKED.intelligence`, samma mening som villkoren
    3.1). Founding member-endpointen är struken: ingen routad sida nådde formuläret (`openModal` anropades aldrig,
    LandingJuli26 är inte routad), den skrev inget, och mejlet lovade sex gratis månader utan mekanism. R-2, R-3 och
    R-5 är lagade i KM-19 (fler motprov, registrets alla meningar, importen med eller utan /index).
  · Andra blicken på del 1b (`ops/GRANSKNING-prisbesked-1b-andra.md`, 5b2d223a): **MERGAS**. «Första året» är sant
    där PR:en skrev det; founding member-strykningen tog ingen funktion. **Del 1c, nästa PR, går före annat arbete:**
    - S-1 [KUND], förexisterande inom syftet: rummets radmärke (`src/lib/rumstext.js:57`) och bytesruta
      (`Portfolio:1673`) säger «+X kr/år» om nettot, under räknaren som säger «första året».
    - S-2 [KUND]: svarsmejlets ämne och kort (`api/inbound-email.mjs:314, 341–342`) säger nettot per år.
    - S-3 [KUND]: månadsbriefens omslag («Potentiell besparing X kr/år»), beställningsraden, mejlets hjältetal och ämne.
    - S-4 [KUND]: fakturavyns buntkort «−X kr/år», nivåbytets «spara ändå X kr/år», offertgrenens «≈ +X kr/år».
    - S-5 [VAKT]: KM-19 fäller inte de fyra rättade raderna i fakturavyn och rummet (JSX där talet och perioden står på
      olika rader); bara sonden ser dem.
    - S-6 [VAKT]: sondens rumskontroll är grön på main (ordet finns i räknarens undertext), och sonden körs inte i CI.
    - S-7 [VAKT]: `ops/YTKARTA.md` listar fortfarande `api/founding-member.mjs`.
  · **Del 1c (22 dec), byggd efter merge av #92:** S-1..S-4 och S-5..S-7. Nettot står «första året» också i rummets
    radmärke och bytesruta, svarsmejlets ämne och kort, månadsbriefens omslag, rad och mejl (ämne och hjältetal),
    briefingens insiktsmejl (`api/briefing.mjs`, funnen av den nya skanningen) och fakturavyns buntkort, offertgren och
    nivåbyte. KM-19 skannar varje rad där ett nettotal följs av «kr/år» eller formateras med `krPerAr` (mot main: 12
    träffar, på grenen 0); stilattribut skalas bort först, annars slutar fönstret vid deras «;». Sonden prövar själva
    nettotalet i fakturavyn och rummet (mot mains bygge: rummet rött). Ytkartan är genererad om.
    **Kvar, uttalat:** sonden körs inte i CI (regel 8 är ett steg före push); fakturavyns buntkort, offertgren och
    nivåbyte ligger inte på sondens bytesfall och bärs bara av KM-19-skanningen.
  · Andra blicken på del 1c (`ops/GRANSKNING-prisbesked-1c-andra.md`, dfab96c8): **MERGAS**. **Del 1d, nästa PR:**
    - T-1 [KUND], förexisterande: analysmejlets ämne (`api/send-analysis.mjs:515`) «Du kan spara X kr/år på …» om
      nettot. Namnet `net` saknades i skanningens lista.
    - T-2 [KUND], förexisterande: lagrade månadsbriefer från före 5b2d223a bär «kr/år netto» och «nettobesparing/år»,
      och `granskaLagradText` släpper dem; omslaget säger nu «första året» bredvid kortets «kr/år netto». Om någon
      sådan brief är läsbar i produktion är inte mätt.
    - T-3 [VAKT]: KM-19 fångar inte `formatKr(x)}/år`, «kr per år» eller nettotal under andra namn (`net`,
      `tierOptimizationNetSaving`); sex sabotage fällde 0.
    - T-4 [VAKT]: sonden ser inte rummets bytesruta (den renderas först när raden fälls ut).
    - T-5 [VAKT], beskrivning: `api/briefing.mjs` går till `ALERT_TO`, internt; commitens «insiktsmejl» är ingen kundyta.
    - T-6 [KUND], förexisterande: buntsummeringen visar «7 krk» för 7 296 kr (`TestaFaktura:1322`, `formatKr` + «k»).
  · **Del 1d (22 dec), byggd efter merge av #93:** T-1 (analysmejlets ämne säger «första året»), T-3 (KM-19 läser också `net`, nivåbytets och buntens netto, «}/år» och
    «kr per år»), T-4 (sonden fäller ut rummets rad och prövar bytesrutan; sabotaget gav rött i båda bredderna), T-6
    (buntsummeringen skriver hela beloppet). T-5 var en felbeskrivning i commiten: `api/briefing.mjs`-mejlet är internt.
  · Andra blicken på del 1d (`ops/GRANSKNING-prisbesked-1d-andra.md`, daeb5b37): **BLOCKERAR** på U-1. T-2 är struken,
    så `lib/kundmeningar.js` är åter mains. **Briefens egen PR (U-1, U-2, T-2), i den här ordningen:**
    - U-1 [KUND], förexisterande för de andra förbjudna formerna: `granskadeInsikter` ger 0 insikter och `null` i summa
      när något undanhålls, och `briefingLage` läser det som `lugn`: «Allt håller». Undanhållet behöver ett eget läge.
    - T-2 [KUND], förexisterande: först därefter får den lagrade formen «kr/år netto» undanhållas.
    - U-2 [KUND], förexisterande: en brief med bara en kostnadsökning visar «Potentiell besparing 0 kr» och «9 kr %».
    - Räckvidden i dag är troligen noll (`bevilja-premium.yml` har 0 körningar); databasen är inte läst.
    - U-3 [VAKT]: ingen sond renderar `/briefing` eller buntsummeringen, och sonden är grön också mot mains bygge fast dess
      huvud säger rött.
    - Tredje blicken (`ops/GRANSKNING-prisbesked-1d-tredje.md`, cbfec62d): **MERGAS**. V-1 [VAKT]: läget «undanhållet» ska
      också täcka när bara en DEL undanhålls (summan `null` ger «0 kr» ovanför ett kort på 18 400 kr, lika på main).
      V-2 [VAKT]: inget test bär ordningen «läget först, formen sedan»; bara den här raden gör det.
    - U-4 [VAKT]: KM-19 släpper `savingRange`, `</b>/år`, `adjNetSaving`, «om året» och «varje år».
  · **Nya punkter, funna under del 1b:**
    - [KUND] förexisterande: /bias regel 4 lovar «Vi publicerar vår rekommendationsstatistik kvartalsvis», och ingen
      kod publicerar något. Hör till del 2 (löften utan mekanism).
    - [KUND] förexisterande: /intelligence och /aktivera har «Regel 1: Arvo vaktar er för 1 995 kr/mån», men
      bevakningen slås på först när en grundare beviljat premium (`lib/premiumkrets.js`). Del 2.
    - [VAKT] regel 1: elmotiveringen i `api/test-invoice.mjs` räknar nettot med en egen `× 0.80` i stället för
      `lib/fee.js`. Talet är detsamma i dag (20 %), men det är en kopia av arvodessatsen.
    - [VAKT] nivåoptimeringens arvode (`tierOptimizationFee`): om ett nivåbyte hos samma leverantör alls utlöser
      arvodet är inte prövat mot villkoren (Nivå 1/2-gränsen). Hör till A-3.
- **Skrivbordsstudien 18 dec (källor i sessionen):** det som svider för småbolag är villkor, bindning och överraskningar
  (PTS 27 aug 2026 om fulsälj; Tele2:s smyghöjning av företagspriser, Realtid 30 sep 2026; Fortnox-höjningar som
  väcker ilska), och kostnaden är ofta okänd (Riksbanken 2025: var tredje kan inte uppskatta sina betalkostnader).
  Byrån är kanalen som finns (58 % lägger ut bokföringen, Wolters Kluwer/Ipsos mars 2026). Betalningsvilja för ett
  arvode på besparing: okänd. Underlag för kundsamtalen när de blir av.

- **Prisboken låg för lågt för Fortnox och Tele2 mobil (22 dec, avläst med `probe-fortnox-priser`, körning
  51114976856; `verify-sources` röd varje måndag 2 nov–21 dec).** För låga priser i boken överdriver besparingen, så
  det här gick före löftessaneringen. Två PR:er:
  · **PR A, Fortnox (byggd 22 dec).**
    - [KUND] Fortnox Lön: boken sa 199 + 25 kr/anställd. Källan säger 229 + 25, 29 per anställd från 1 januari 2027, och
      Fortnox Access, en baskostnad som «gäller samtliga kunder» (29 kr/mån för en ny kund det första året, därefter
      9–199). Vid 20 anställda är det 838 kr/mån, inte 699. En kund som betalar 800 fick «1 212 kr/år» och får nu inget
      byte (LB-02). Årstalet kallas «det första året», eftersom Access ändras därefter.
    - [KUND] Paketen Mini–Stor+ såldes till och med 30 nov och gäller bara befintliga kunder. Vi föreslog «gå ner till
      Mellan», ett paket som inte går att köpa. Fortnox stege är struken, också för lagrade fynd i rummet (FX-01, FX-02).
    - Rummets lönekort räknas om vid läsning mot dagens bok, så att ett lagrat golv inte visas (RS-04).
    - `scripts/screenshot-loneadmin.mjs` var en handskriven kopia av kortet med egna priser. Den renderar nu den byggda
      appen med svaret ur handlern, och motprovet mot mains bygge gav 37 röda kontroller.
    - **Andra blicken: BLOCKERAR, fem [KUND]** (`ops/GRANSKNING-fortnoxpriser-andra.md`). Talen stämde, meningarna om dem
      gjorde det inte. Lagat genom strykning:
      - K-1: rubriken «en nivå att sänka hos er nuvarande» stod på varje lönefaktura. Lönekortet jämför med ett annat
        system och har en egen rubrik (LR-06).
      - K-2 och K-5: **lönehantering är struken ur rummets listprisankare.** Rummet mätte mot bandets representant och
        kallade talet «det billigaste», medan samma prislista säljer Enkel lön billigare till bolag med högst 22 anställda.
        Rummet säger inget om prisläget; kortet räknar på kundens eget antal (BA-12).
      - K-3: 41,90 kr är Lön och Access. Båda namnges, och beloppet står som «första året», aldrig «kr/år» (RS-04, LB-03).
      - K-4: «Ni har redan Fortnox Lön» sades också när raden var en integration. Meningen säger nu vad koden läst.
      - Rummets mening «Vi har inget verifierat jämförelsepris för det ni själva betalar» ströks i fyra ytor: den stod under
        kort som jämförde fakturan med ett verifierat listpris. Där står nu att vi inte sätter någon samlad poäng. Löftet
        «vi hör av oss så snart ett mål går att styrka» försvann ur det omätta läget i samma rad. Kvittot «Vägde 0
        fakturor» visas inte (RR-19).
      - V-1 till V-4 lagade: avisering med andra ord, nattkontrollen `/29/` som inte kunde falla, datumet i boken, pillren.
    - **Tredje blicken: BLOCKERAR, två [KUND] till** (`ops/GRANSKNING-fortnoxpriser-tredje.md`), båda i lagningen:
      - T-1: rummet sa «Allt är under kontroll. Era priser står sig» över en lönefaktura 283 % över listpris. Samma sak
        gällde på main för sju kategorier till. Varje rad utan poäng, och varje faktura som väntar på granskning, stoppar
        nu den samlade poängen (LR-07; beslutet står i KORPLAN).
      - T-2: lönekortet (202 104 kr) sorterades som 0 och föll för gränsen på tre kort. Alla kort visas, störst först
        (LR-10).
      - T-3: «finns ett lägre listpris» heter «finns ett billigare alternativ till publikt listpris»: det är en annan nivå
        eller ett annat system.
      - V-1 till V-4: aviseringen läses bara med ett startdatum efter beloppet, och fallen ligger i sviten och i sonden.
    - **Fjärde blicken: BLOCKERAR, tre [KUND]** (`ops/GRANSKNING-fortnoxpriser-fjarde.md`), lagade genom strykning:
      - U-1: «ett billigare alternativ» är falskt för en kund med rabatt, eftersom motorerna för Microsoft, Adobe och
        Spiris aldrig läser kundens pris. Meningen säger nu bara att kortet visar ett alternativ och dess publika
        listpris, och den är låst ordagrant (RS-10).
      - U-2: en kreditnota räknades som en omätt kostnad och tog bort rummets dom. Den räknas inte (LR-07). «än» är
        struket ur de fyra meningarna om vad vi inte kan bedöma: en nätavgift får aldrig en jämförelse (DL-09).
      - U-3: två kort med samma rubrik gav ett spökkort när rummet fylldes på. Platsen är nyckeln, och sonden fyller på
        ett rum på riktigt (motbygget: 5 kort i stället för 4).
      - V-1 till V-5: aviseringen kräver ett startdatum med årtal, LR-10 bär åtta kort varav ett utan belopp, och den
        gren i rubriken som inte kunde nås är borttagen.
    - [KUND] sedan fa9ef94e, tystnad och inte osant: en lönefaktura långt över listpris med en rad «Integration mot Fortnox
      Bokföring» får inget lönekort, eftersom ordet Fortnox läses som att kunden redan har Fortnox Lön. Egen PR.
    - **Följd, öppet:** ingen kategori når längre Marknadsankaret. Lönehanteringen var den enda i listan utan krav på
      bekräftad nivå. Kortet står kvar i koden utan att visas; ta bort det eller ge det en källa i rummets egen PR.
  · **PR B, Tele2 mobil:** lägsta 24-månaderspriset är 299 kr/mån (boken 269) och det näst lägsta 349 (boken 299). Syns i
    bredbandsfakturor med mobil som sekundär del.
  · **Nya punkter, funna under PR A:**
    - [KUND] förexisterande, **går först av allt efter PR A: radbeloppet läses som ett månadsbelopp.** Granskaren fann det på
      lönefakturan. Mätt sedan genom hela handlern med samma årskostnad per månad, kvartal och år:
      - molnväxel: 129 kr per användare och månad blir 387 på en kvartalsfaktura och 1 548 på en årsfaktura;
      - el: årskostnaden 88 800 kr blir 266 400 och 1 065 600, och den påstådda besparingen följer med;
      - lön: 800 kr per månad visas som 2 400, med «18 744 kr» i skillnad på en årskostnad om 9 600;
      - en kombinerad bredbandsfaktura per kvartal eller år hamnar i granskning på delar som är 3 eller 12 gånger för stora;
      - delbetald hårdvara (× 12).
      Lagningen är byggd i en egen arbetskopia (`raderPerManad`, FP-01..05) och väntar på att PR A mergas. Samma PR:
      analysmejlets «Vi har inget verifierat jämförelsepris» ovanför en jämförelse, och kvittomejlets motsvarighet.
      Loggat utanför den: regeln i `extract.js` som gör «kvartal» till «månad» när datum saknas och två rader har antal ≥ 5,
      och tvåmånaders- och halvårsfakturor, som räknas som kvartal och år (den säkra riktningen).
    - [KUND] förexisterande, täckning: **en faktura från en leverantör vars namn bär «fortnox» eller «visma»
      kategoriseras deterministiskt som `faktura-tjanst`** (`agents/categorizer/categorize.js`, regel 3,
      `ACCOUNTING_SAAS_SUPPLIERS`), och den kategorin är inte reviderad. Mätt med `deterministicMatch`: «Fortnox Paket
      Stor», «Fortnox Lön», «Visma eEkonomi» och «Visma Lön» ger alla `faktura-tjanst`. Bokförings- och
      lönejämförelsen nås alltså nästan bara när fakturan kommer från en annan avsändare. Kunden får «Arvo har ännu
      inte verifierade prisdata», vilket är falskt för Fortnox Lön och Spiris. Egen PR, före steg 10: det är kundvärde.
    - [KUND] förexisterande: offertläget lovar «Vi gör en manuell genomgång» och «Vi återkommer med offerter inom 1–2
      arbetsdagar». Larmet går till en adress som inte tar emot mejl. Löftessaneringen del 2.
    - [VAKT] `stamplaKategori` (`lib/verifieringsstampel.js`) daterar blockets FÖRSTA `lastVerified`: Spiris gröna vakt
      stämplade `fortnoxVerified` med 2026-12-21 medan Fortnox egen vakt var röd, och `spirisVerified` står kvar på
      2026-06-17. Egen PR, närmast efter PR B.
    - [KUND] förexisterande, sett i bilden av T-1-rummet: en Microsoft-kund som betalar exakt listpris läser «Ni ligger 0 %
      under listpriset för er egen licensnivå. Det kräver att någon har förhandlat.» Samma rad säger «på eller under det
      billigaste publicerade priset för programvarulicenser» om Business Standard, fast Basic är billigare. Egen PR,
      tillsammans med faktureringsperioden.
    - [VAKT] `scripts/screenshot-rattstorlek.mjs` var röd på main sedan 23 sep: sonden skickade rum utan `rum`-läget och
      såg noll kort. Lagad i PR A. `scripts/screenshot-lagesregister.mjs` är också röd på main («Sista uppsägningsdag»
      syns inte); orsaken är inte undersökt.
    - Idé, inte byggd: «ert Fortnox-paket säljs inte längre och höjdes 1 december» är ett verkligt fynd för varje kund med
      ett av de åtta paketen. Det kräver att punkten om kategorin ovan är löst.

- **Avvisat mejl är inte skickat (byggt 22–23 dec, egen PR).** Resend kastar inte när ett mejl avvisas: svaret bär `error`.
  Mätt genom handlerna med ett avvisande svar, main mot grenen:
  · [KUND] tre påminnelser (`api/cron/send-reminders.mjs`: fakturaklockan, avtalets sista dag, utfallsenkäten) bokfördes som
    skickade, så kunden fick aldrig varslet och nästa körning försökte inte igen;
  · [KUND] inloggningslänken svarade «på väg», och spärren på fem minuter svarade «ok» på nästa försök utan att skicka;
  · [KUND] offertformuläret visade «Tack! Bekräftelse är skickad» innan servern svarat, också när den svarade nej;
  · [KUND] analysmejlet och anmälan svarade 200.
  Nu går alla 25 utskick i `api/`, `lib/` och `agents/` genom `lib/utskick.js` (17 av dem läste inte svaret på main; talen
  27 och tolv i den första versionen var fel, U1-10), och bara ett svar med mejl-id räknas som
  skickat (UT-01…05, sonden `scripts/screenshot-utskick.mjs` med mains bygge som motprov: 12 röda).
  *Uttalad blindfläck:* id:t betyder att Resend tagit emot mejlet, inte att det kom fram. En studs syns inte här. Larmet om en
  offertförfrågan går i dag till en adress som studsar (grundarens åtgärd 1), så kunden får «Tack!» fast ingen läser larmet.
  *Loggat utanför PR:en:*
  · [VAKT] `api/cron/run-price-alerts.mjs` markerar en körning som behandlad också när alla mejl föll. Antalet skrivs rätt (0),
    vägen anropas inte av något schema i dag, och den väg som körs (`scripts/notify-price-changes.mjs`) läser felet.
  · [KUND] förexisterande, litet: Connect-sidans väntelista läser inte svaret. Sidan avroutas i löftessaneringens del 2.
  · [KUND] förexisterande: offertformuläret lovar offerter «inom 1–2 arbetsdagar» och en manuell genomgång. Löftessaneringens
    del 2.
  *Andra blicken (`ops/GRANSKNING-utskick-forsta.md`): BLOCKERAR. Lagat i samma PR 23 dec:*
  · U1-1 och U1-3, «Beställ underlaget»: beskedet kommer ur beställningens svar, aldrig ur analysmejlets, så ett klick är
    en beställning. Adressfältet är alltid ett fält. Förut byttes det mot en text efter första tecknet, och adressen blev «k».
  · U1-2: nedladdningen går att försöka igen efter ett fel. · U1-4: e-postgrinden säger att mejlet inte gick, och analysen
    går att läsa ändå.
  · U1-7 och U1-8, inloggningen: spärren räknar bara länkar den själv skickat, och en länk vars mejl kan ha kommit fram tas
    inte bort (UT-06). · U1-9: anmälan larmar oss först, som offerten, och faller larmet får kunden inget löfte.
  · U1-11: UT-02 ser också `batch.send`, `emails.create` och direkta anrop, och räknar de sex svar som kastas.
  U1-3, U1-4 och U1-7 fanns före PR:en. De lagades här för att de står i samma formulär och samma spärr, och felläget från
  U1-1 hade annars ingen väg ut: adressen gick inte att rätta.
  · Hittat i skärmbilden: **de gröna knapparna blev tomma under pekaren** (inte menyns, vars text är ett eget element).
    Hover-lagret i `src/components/Button.js` låg ovanpå texten, sedan den visuella identiteten byttes. Pixlar i knappens mitt: 365 i vila och 0 under pekaren på main.
    Två rader CSS, egen commit (KN-01 och sonden).
  *Tredje varvet, efter den andra domen (`ops/GRANSKNING-utskick-andra.md`: BLOCKERAR, två sällsynta [KUND]):*
  · U2-1 och U2-5: adressfältet är låst medan det skickas, i alla formulär som skickar mejl, också menyns inloggning. Ett formulär som skickar
    nollställs inte när det stängs och öppnas igen. Beskedet nämner alltså adressen som skickades.
  · U2-2: feltexten är «Något gick fel. Försök igen om en stund.» Den gamla sa att beställningen uteblev, också när bara
    svaret tappades. Samma sak i e-postgrinden.
  · U2-3: `/intelligence` och `/aktivera` säger när mejlet till kunden inte gick. · U2-4: formulären går att rulla på en
    liggande telefon, och både beskedet och stängknappen nås.
  · Sonden kör nu dröjande och tappade svar, stängt och öppnat formulär och en liggande skärm. Den fäller den förra
    versionen på just de fem fynden.
  *Fjärde varvet, efter den tredje domen (`ops/GRANSKNING-utskick-tredje.md`: BLOCKERAR, en sällsynt [KUND]):*
  · U3-1: rummets inloggning sa «Vi kunde inte skicka länken» också när bara svaret tappats. Jag sökte den här gången
    meningen i hela kundytan och inte fyndets rad. Sju texter påstod att något inte skickats. De säger nu «Något gick fel» eller
    «kan ha uteblivit», och UT-05 fäller den gamla formen i alla åtta.
  · U3-2: fältet är låst medan det skickas, så ett anrop utan svar låste formuläret för gott. Nu avbryts det efter 45 s
    (`src/lib/tidsgrans.js`). · U3-5: sonden skriver vidare också när rutan öppnats igen, och prövar menyns nej, tappade svar
    och uteblivna svar. Fyra planterade fel syns i den, bland dem de två som granskaren fick förbi.
  *Loggat, egna PR:er:*
  · **[KUND] U3-3 och U3-4, förexisterande, lagade i den egna PR:en «Formulären»:** ett fel som kom medan rutan var stängd
    nådde aldrig kunden, och anmälans knapp stack ut ur kortet på telefoner. Rutorna nollställs nu när de stängs, aldrig när de
    öppnas. Sonden prövar båda.
  · **[VAKT] U2-6, lagat i den egna PR:en «Skärmen»:** sviten matchar källrader och var grön med 18 fel inlagda i
    formulären. Sexton renderingssonder körs nu i Grinden på varje PR (`scripts/skarmen.mjs`, SM-01..03). Tre av dem var
    röda utan att någon sett det: `tystnaden` (webbläsarens sökväg, och den läste aldrig skärmen), `lagesregister` (ett
    passerat datum) och `saasfinance-rightsizing` (krävde Fortnoxkortet som ströks 22 dec). · [VAKT] U2-7: ett kastat svar på samma rad som ett satt `true` syns inte i UT-02.
  · [KUND] U1-5: en avvisad månadsbrief skickas aldrig om, eftersom raden i `briefing_reports` skrivs före mejlet. Och
    `api/briefing.mjs` säger «Beställt» också när larmet till oss föll. Båda hör till briefens egen PR. Ingen får briefen i dag.
  · [KUND] U1-6: ett avvisat svarsmejl eller bulkkvitto i intaget räknas som besvarat. Vägvalet är öppet: en omleverans kör om
    analysen, och en adress som alltid avvisas får inte ge en evig slinga.
  · [KUND] liten: två samtidiga inloggningsförsök när Resend säger nej ger ett 502 och ett 200 på ett mejlförsök.
- **PR #96 är mergad** (17c1bbc7, 23 dec) efter fyra granskningsvarv. Fjärde blicken (`ops/GRANSKNING-utskick-fjarde.md`) loggade:
  · U4-1 [VAKT, gränsfall]: tidsgränsen på 45 s kan kasta ett ja om telefonen söver webbläsaren strax efter klicket.
  · U4-2 [VAKT]: sviten prövar ordet `tidsgrans()`, aldrig funktionen. 45 ms i stället för 45 s är grönt.
  · U4-3 [KUND], förexisterande: granskningslägets formulär säger «Vi kunde inte spara er adress» när bara svaret tappats och
    låser sig när det uteblir. Utfallsenkäten fastnar också. Egen PR.
  · U4-4 [KUND], förexisterande, synligt: Visma på `/connect` lovade ett svar som servern avvisade varje gång. Lagat i PR:en
    «Ingen koppling lovas». Rutten, spärrens «Koppla Fortnox» och låset i `lib/kundmeningar.js` följer med «Spärren».
- **Spärren efter tio analyser hade ingen väg ut (avläst 23 dec, egen PR «Spärren»).** [KUND], förexisterande. Efter tio
  lyckade analyser bad fakturasidan om en adress, sparade den bara i webbläsaren och skickade kunden till Fortnoxkopplingen,
  som är pausad. Ingen kod satte det värde som öppnar spärren, och en inloggning räknades inte: i webbläsaren skickade en
  inloggad kund ingen analys alls. Servern sparade dessutom spärren med fakturan i cachen.
  · Nu skickar rutan en inloggningslänk (samma väg som menyn), och en inloggad kund spärras varken av sidan eller servern
    (GK-06..08). En ändrad session öppnar ingenting. Rutan går att stänga.
  · En bunt fakturor skickades utan rummets nyckel, så den kom aldrig in i rummet. Nu bär varje faktura nyckeln och
    inloggningen (GK-09).
  · Taket per dygn hänvisade till en adress som inte tar emot mejl. Nu säger det «i morgon», eller vidarebefordran (GK-10).
  · Sond: `scripts/screenshot-sparren.mjs`, röd på main i varje fall.
  *Loggat, egna PR:er:*
  · [VAKT], mätt 23 dec: `lib/prose-guard.js` loggar tal i modellens text som inte står i prompten. Jag trodde först att de
    var påhittade. I 115 riktiga texter ur 13 veckors E2E-loggar är de avrundningar (210,29 → 210, 9 588 → 9 600), delningar
    per månad (4 788 / 12 = 399) och elpriser med två decimaler. Ett tal, «600», gick inte att spåra, eftersom loggen inte
    sparar meningen. Att stryka hade alltså tagit sanna meningar från kunden. Vakten ska förstå en riktig avrundning och
    logga meningen.
  · [VAKT]: `e2e.yml` har varit röd 13 av 13 veckor på fem krav som ändrats sedan de skrevs (skrivarleasing och CRM är
    grindade, planvalsgrinden, granskningsläget för överlicenser och molnväxeln). Ärende #74 har 29 kommentarer som ingen läst.
  · [VAKT]: en faktura som svarar ur cachen lagras inte i rummet när den är prissatt, bara när den är triagerad. *Stängt för en
    ny besökare av GK-12: cachen delas inte längre.*
  *Första blicken blockerade (`ops/GRANSKNING-sparren.md`, 3c9e5e3e). Felen satt i stegen efter spärren. Lagat 23 dec:*
  · F1: IP-taket är också tio per dygn och frågade aldrig efter inloggningen, så «Logga in för att fortsätta» var osant samma dag.
    Taket gäller nu bara den som inte är inloggad; rummets egen uppladdning har aldrig haft det (GK-11).
  · F2: varje analys förlängde fönstret 24 timmar, så «i morgon» kunde vara osant. Taken räknar svenska kalenderdygn (GK-11).
  · F3: cachen bar den förra besökarens inloggning i avtalsklockans text, och ingen rad lagrades. Cachen delas inte mellan
    besökare (GK-12). Priset är en ny körning när samma fil kommer från en annan besökare.
  · F6: rummet nämnde inte analyserna från före inloggningen. Enhetens nyckel följer nu med, och meningen säger hur de kommer hit.
  · F4 (bunten säger skälet), F7 (första fliken märker inloggningen, och ett gammalt fel visas inte igen) och F5 (rummets
    spärr säger «logga in»).
  · F8, förexisterande: rummets filväljare skickade ingenting i Chromium, eftersom fillistan tömdes innan den lästes. Den togs med
    här, för PR:en gjordes ändå om och felet stänger vägen in för varje kund. Safari och Firefox är inte prövade.
  · V1 och V2: sonden öppnar nu en riktig länk i en andra flik och väljer en fil i rummet, och KV-stubben döljer inte längre räknaren.
  · Loggat, [KUND] liten, förexisterande: på en delad dator tar den som laddar upp samma PDF över raden, eftersom raden är unik per
    enhet och fil och adressen skrivs över (`lib/invoice-store.js`, tre `ON CONFLICT`). Den första ägaren ser den då inte längre.
  *Andra blicken blockerade också (`ops/GRANSKNING-sparren-andra.md`, d6f95eb2). Fem av sju fel kom ur två tillägg i lagningen
  ovan, och tilläggen är strukna 23 dec (beslutet står i körplanen, «Nu»):*
  · G1, G5, G6: rummet frågar åter bara efter kontot, som på main. Räkningen av datorns analyser visas inte för en inloggad. I
    stället står en fast mening utan tal: fakturor som laddats upp utan inloggning syns inte i rummet.
  · G2, G7: ingen flik byter identitet av sig själv. Fakturasidan tar emot en inloggning när ingen är inloggad där. Rummet laddas
    om när någon loggar in eller ut i en annan flik, efter att filerna är skickade.
  · G3: ett anrop som inte når fram, eller ger en felsida, förklaras på svenska.
  · G4: taket för alla går igenom rummets uppladdning som ett tak, inte som ett serverfel (GK-13).
  · V1–V4: globaltaket i svensk tid, två anonyma besökare med samma fil och räknarens livslängd har tester (GK-11..13).
    KV-stubben har fått utgångstider, och sonden prövar inloggning, kontobyte och utloggning med rummet öppet.
  *Tredje blicken blockerade på lagningen av lagningen (`ops/GRANSKNING-sparren-tredje.md`, f8743166). Omladdningen är struken:*
  · H2, H6: rummet laddas inte om av sig självt. Fliken visar den som var inloggad när rummet öppnades, med rätt adress och rader,
    precis som på main.
  · H3: meningen är nu en fråga, och den visas bara i rum med högst tio fakturor. Rummet visar de 30 senaste, och en omladdad
    faktura behåller sin gamla plats.
  · H1: orsaken följer med taket till rummet, så «Dagskvot nådd» står bara när ett tak är nått (GK-13).
  · V1, V2: räknarnas livslängd prövas sju och sexton timmar senare samma dygn (GK-11, GK-13). Sonden prövar gränsen tio.
  · *Loggat, förexisterande, egna PR:er:*
    1. [KUND]: globaltaket räknas före biljetten, så 200 ogiltiga anrop stänger analysen för alla till midnatt. Går först.
    2. [KUND]: en inloggad kund har inget eget tak, varken på fakturasidan eller i rummet. Ett konto kan ta hela dygnets utrymme.
    3. [KUND] liten: när inloggningen gått ut (90 dagar) står kundens namn kvar i rummet, och rummet är tomt utan förklaring.
    4. [KUND] liten: vid taket för alla svarar mejlvägen inte att det gäller till i morgon. Tas med punkt 1.
    5. [KUND]: öppnas Bos länk till rummet där Anna är inloggad visar rummet Bos namn med Annas adress (8 av 8, även på main).
    6. [KUND], synligt i dag, mätt 23 dec i sonden: har ingen faktura fått ett pris visar rummet «Innan första fakturan» och inget av
       skälen, fast mejlet säger «skälet står i ert rum». Lagat i samma PR efter fjärde blicken, se J1.
  *Fjärde blicken blockerade på rådet i rummet (`ops/GRANSKNING-sparren-fjarde.md`, 49cb580a):*
  · J1: den som följde rådet och laddade upp en faktura som inte fick något pris såg den aldrig, och rådet stod kvar. Orsaken var
    punkt 6. Rummet visar nu mottagna fakturor och deras skäl också när ingen har fått ett pris, så rådet går att följa. Sonden följer
    det från ett tomt rum till en synlig faktura; den förra versionen är röd i båda bredderna.
  · Fler kunder ser nu korten, så deras löften utan kod är strukna i samma steg: «Vakten håller dem under uppsikt», «Vi bevakar er
    nättariff och larmar vid förändring», «Vi återkommer», «så bygger vi en ärlig jämförelse» och «En människa läser om
    fakturan» (larmet studsar, mätt 29 sep). BK-14 prövar varje skäl och kategori. «Bevakat» hette «Inte prissatt» i rummet till sjätte versionen (N3 nedan).
  · V1: sonden prövar ett rum med en adress men utan inloggning. Då ställs ingen fråga.
  · *Loggat:* J2 [KUND] förexisterande: en gammal anonym rumsflik säger «Logga in» efter inloggning i en annan flik. J3 [KUND]
    förexisterande, sällsynt: «Försök igen i morgon» vid inloggning mitt i en bunt eller med utgången session. J4: beskedet vid
    dygnets tak säger inte att en inloggning hjälper direkt; tas med dygnstakets PR.
  *Femte blicken blockerade på korten i rummet (`ops/GRANSKNING-sparren-femte.md`, f964e825). Roten var att korten valdes på
  leverantörens namn före skälet. Lagat genom strykning:*
  · N1 och N6: de tre namnlistorna (elnät, webbhotell, internationell SaaS) är borta. Bara skälet och kategorin väljer kort. BK-16
    prövar 13 namn mot varje skäl. «Vattenfall Försäljning AB» och «Neonskyltar i Malmö AB» fick förr «Elnätet går inte att byta».
  · N2: en försäkringsfaktura stoppas före kategoriseringen och får nu försäkringsbeskedet på skälet. Nätavgiften får elnätskortet
    vilket nätbolag det än är. Reservkortet säger «Vi har läst fakturan men är inte säkra nog på underlaget» i stället för «Skälet är
    tekniskt, och vi översätter det hellre inte», så kvittots «Skälet står på varje faktura» stämmer (BK-07, BK-17).
  · N3: radarns rad och sektionen heter «Prissättning stoppad» (RR-12). De mottagna raderna har inte heller fått ett pris.
  · N4: BK-14 läser också kvittot, BK-16 använder verkliga namn, och sondens rum bär granskarens fall med texter skrivna för hand.
  · N5: valutakortet nämner ingen valuta och ingen prislista, så en dansk och en norsk faktura kan stå i samma grupp.
  · *Nytt, loggat, förexisterande [KUND], egen PR:* på mobil klipps radens årskostnad i innehavet när besparingen är lång
    («184 680 kr/å» bredvid «+25 662 kr första året», 390 px). Sett i sondens bild 24 dec.
  *Sjätte blicken blockerade på ett bundet avtal som laddas upp två gånger (`ops/GRANSKNING-sparren-sjatte.md`, 85ce2a97):*
  · P1: den andra uppladdningen svarar ur cachen, och cacheträffen skrev om avtalets rad till en stoppad faktura. Kunden förlorade
    «Avtalsbevakad» och årskostnaden och fick «Osäkert underlag». Cacheträffen skriver nu bara stoppade fakturor, och en rad som
    redan skrivits om läses rätt (GK-17 laddar upp två gånger genom handlern, RU-02).
  · P4: korttexterna är låsta ordagrant (BK-18). Vid låsningen rättades ett kort: «Fakturans egna tal stämmer inte» stod också när
    felet var vårt, som på Slacks och Salesforces dollarfakturor. Nu gäller det talen vi läste.
  · *Loggat, förexisterande [KUND], nästa PR (bara `src/`):* P2, intagets lista säger «Granskas» om stoppade fakturor, «Prissatt» om
    mottagna och «Utanför vårt område» om en kreditnota. P3, rummet utan pris lovar jämförelse mot listpris för telefoni.
  · *Loggat, förexisterande [KUND], egen PR före bredbandet, mätt 24 dec med rummets egna funktioner:* en Microsoft-rad 20 % över
    listpris ger poäng 69, och 67 räknas som «Bättre än listpris». Rummet säger då «Allt är under kontroll. Era priser står sig mot
    verifierat listpris» medan raden säger «Ni betalar 20 % mer» (`marknadslage` i `lib/lagesregister.js`).
  *Sjunde blicken: P1 är lagad, men två texter var falska (`ops/GRANSKNING-sparren-sjunde.md`, 1c3aaa1b):*
  · Q1 och Q4: en rad utan slutdatum, eller med ett som passerat, hänvisade till en avtalsklocka som inte visas. Raden är nu
    «Avtalsbevakad» bara när den har en klocka. Annars döms den som andra rader (GK-18, genom rummets egen handler).
  · *Loggat, förexisterande [KUND], egen PR:* en bevakad licensrad har en poäng (92) men texten säger «Vi har inte jämfört priset».
  · Q2: kortet «Våra kontroller sa emot varandra» sa att leverantörskontrollen svarat också när den inte gjort det (Dustin,
    Atea, Nets). Texten säger nu «Två av våra kontroller», som är sant i båda fallen (BK-18).
  · Q6: korten per kategori är låsta ordagrant (BK-18), och elens fasta avtal laddas upp två gånger i GK-17.
  · *Loggat, förexisterande [KUND], egen PR:* Q3, svaret sparas i cachen också när lagringen föll, så fakturan når inte rummet på
    sex timmar. Q5, samma fil med ett annat antal anställda och tillbaka: svaret och rummet säger olika saker.
  *Åttonde blicken blockerade på två saker (`ops/GRANSKNING-sparren-attonde.md`, 13f79a23):*
  · Å-1: samma faktura fick ett pris utloggad och «Våra kontroller sa emot varandra» efter inloggningen. Kategorin läses andra gången
    ur det frysta beslutet, och där räknades en närstående kategori som en konflikt. Nu ställer båda vägarna frågan till samma
    funktion (`kategorikonflikt`, GK-19 laddar upp samma fil utloggad och inloggad).
  · Å-2: «mer än det billigaste publicerade priset» om kundens egen licensnivå. Texten säger nu «listpriset för er nivå» (LR-08).
  · Å-3 och Å-4: en prissatt rad med klocka och villkoret för rutan «Bindningstiden är okänd» har fått test (LR-08, GK-18).
  · *Loggat, förexisterande [KUND], egen PR:* bytestexten säger «det billigaste verifierade alternativet» också när målet är listpriset
    för kundens egen nivå. Avfall kallas offertprissatt fast kommunernas taxor är publika. Ett elavtal med fast pris «kan inte sägas
    upp i förtid» i fakturavyn, medan rummets klocka säger att uppsägningstiden avgör.
  *Nionde blicken blockerade på tre saker (`ops/GRANSKNING-sparren-nionde.md`, 6d671835):*
  · N-1: «er kostnad har stigit med 25 %» försvann när kunden loggade in och körde samma fil igen, för fakturan jämfördes med sig
    själv. Frågan mot historiken utesluter nu samma fil (GK-20).
  · N-2: «Det billigaste publicerade priset är 1 606 kr (Business Standard)», fast boken har Business Basic för hälften. Raden, märket
    och rutan säger nu vilken produkts listpris talet är, aldrig «det billigaste» (LR-08).
  · N-3: E3 till exakt listpris blev «20 % över listpris» i rummet när fakturan också bar Teams Phone. En licensrad med ett tillägg
    i årskostnaden får nu ingen procent och ingen poäng (GK-21). Lagat genom strykning.
  *Tionde blicken blockerade på tre saker (`ops/GRANSKNING-sparren-tionde.md`, bc428b51):*
  · T-1, infört av lagningen ovan: en licensrad med ett byte och ett tillägg föll till reservformeln för poäng, där tillägget ligger i
    nämnaren. Dubbla listpriset plus ett driftavtal gick från 15 till 75. Raden får nu ingen poäng alls, och rummet säger «1 avtal kan
    skärpas» (GK-21).
  · T-2: ett tillägg för en del av månaden syntes inte, för lagningen räknade upp radtyper. Nu jämförs årskostnaden med nivåns egna
    rader (`kostnadenBarMer`), så att varje orsak till en högre kostnad räknas. En öresrad tystar inte längre raden (del av T-4).
  · T-3: varje inloggning ger en egen körning, och en äldre faktura jämfördes då med en nyare: «stigit med 25 %» när priset sjunkit.
    Frågan tar nu bara fakturor som fanns innan filen först lästes (GK-20). Körd mot en riktig Postgres.
  · *Loggat:* T-4, en rad utan familjenamn («E3 extra licenser») eller en avgift över en promille av kostnaden tystar licensraden.
    *Förexisterande, utanför PR:en:* en tillagd E3-licens med fel antal gav dubbel årskostnad och «67 % över» i granskarens sond.
  *Elfte blicken: MERGAS (`ops/GRANSKNING-sparren-elfte.md`, 7761ab1e). PR #100 mergad 24 dec.* Dess fynd fanns alla redan på main:
  · *Kvar, egen PR om tjänster, E-1, E-2, E-4 och E-5:* `kostnadenBarMer` räknar en migrering eller backup som nämner nivån som licensen,
    och en kreditering tystar raden. Ett försök i PR #101 vilade på en ordlista, fälldes av två granskningar och ströks.
  · *Kvar, samma PR, E-6 [KUND]:* «Supportavtal Microsoft 365 E3» räknas som en elfte licens och ger 3 998 kr i påhittad besparing.
  · *Kvar, E-3 [KUND]:* två nivåer på samma faktura och ett driftavtal ger bättre poäng än utan driftavtal (33 → 73). Hör till nästa rad.
  · *Senare, egen PR:* räkna licensraden för sig i rummet med samma funktion som fakturavyn, så att raden får sin jämförelse tillbaka.
  *Kvar:* V3 (formen «koppla Fortnox» stryker sanna meningar ur modellens text; den vägen stängs av nästa PR) och V4
  (`api/fortnox/callback.mjs` skickar fel till `/connect`; ingen sida länkar dit).

- **Den veckovisa E2E-körningen är grön (51329611010, cb3c726c, 23 dec): 37 av 37, ärende #74 stängt.** Utskriften av
  kundtexten visade ett fel som ingen svit sett. [KUND], förexisterande, synligt i dag, egen PR direkt efter «Spärren»:
  modellens text bedömer priser vi inte mätt. «… ligger väl i linje med vad ett företagsbredband på den hastigheten normalt
  kostar», «en rimlig nivå för en anslutning i den klassen» och «Ert avtal är korrekt prissatt» stod på fakturor där vi
  saknar jämförelsepris. Kundmeningsfiltret (KM-12) känner andra formuleringar av samma beröm.
  **Mätt vidare samma dag med märkord och ovanliga tal i varje fält modellen fyller, genom hela handlern. Felet är större än texten:**
  · *Talen.* `recommend()` börjar med modellens svar, och koden skriver bara över det när den har ett pris. En bredbandsfaktura utan
    läsbar hastighet fick modellens egen besparing, vårt arvode på den och ordet «verifierat listpris».
  · *Namnet.* På bredband kom leverantörens namn från modellen och priset från Tele2: «3 828 kr/år hos Bahnhof Företag».
  · *Utfallet.* Samma faktura (260 kr, 100 Mbit/s) fick poängen 85 eller ingen poäng, beroende på modellens ja eller nej.
  Lagningen är byggd och ligger som nästa PR: resultatet börjar tomt och bara koden fyller det. Mot main, 564 fakturor: ingen byter
  väg, och tolv byten försvinner. Alla tolv vilade på modellens eget pris.
- **Bredbandspriserna, avlästa 23 dec (`probe-bredband-direct`, körning 51333616179), underlag för bredbandssteget:** Max kostar
  199/239/239 kr med 12 månaders bindning på Götgatan, mot bokens 239/279/319. Hastigheten är 1200/1200, inte 1200/100. Standard
  kostar 279–543 kr i Sundbyberg och 399–487 kr i Östersund. **Öppet:** priserna kommer ur Tele2:s katalog `REGULAR`, och katalogen
  `BUSINESS` svarar 400. Om `REGULAR` är privatutbudet jämför vi företag med priser de kanske inte får köpa till. Avgörs i steget.
- **PR A är mergad:** PR #95, merge-commit bb636c51 (22 dec), efter fem granskningsvarv. Femte blicken loggade tre [VAKT]
  (`ops/GRANSKNING-fortnoxpriser-femte.md`): F5-1 (inget test går från lagrad kreditnota via `watchedCard` till `rumLage`),
  F5-2 (en ny avisering utan årtal blir grön efter årsskiftet) och F5-3 (rubriken i `lugn_omatt` låses bara av sonden).
- **Antalet licenser lästes från fel fakturarad (funnet 24 dec, ur ett fall som tionde blicken på PR #100 loggade).** [KUND],
  förexisterande sedan 8 sep, egen PR. Kolumnläsaren hittar en rad på dess belopp, men tog första raden där *någon* cell bar talet,
  också à-priset. En vanlig form, «10 × 500» följt av «1 × 500», gav antalet 10 på båda raderna. Mätt genom hela handlern på main:
  · 20 % över listpris: «275 kr för era 20 E3-licenser … under Microsofts» pris, och ingen besparing. Nu 11 licenser à 500 kr och
    8 789 kr netto.
  · Till listpris: «229,22 kr för era 20 E3-licenser». Nu 11 à 416,77 kr.
  · Två rader med samma belopp men olika antal: en påhittad besparing på 10 222 kr. Nu ingen.
  Korpusens 64 lästa fakturor bär inget sådant fall (0 av 173 rader fel, före och efter), så ingen tidigare mätning kunde visa det.
  **Regeln.** Första raden som bär beloppet gäller, som på main. Har två poster fått samma rad gäller modellens antal, om det står på en rad som
  går ihop till beloppet (antal × à-pris). Har flera poster samma belopp ska varje antal ha sin egen rad (`paraRader`, FK-15 till FK-17).
  Antalet blir alltså alltid mains eller modellens, och läste båda rätt kan det inte bli fel.
  *Så kom den till: fyra fällda varv på PR #101* (`ops/GRANSKNING-licensrader.md`, `-andra.md`, `-tredje.md`, `-fjarde.md`). Varje varv fällde en
  regel som bestämde *vems* en rad är: ur à-priset (L-1, V-1), ur en ordlista över tjänster (L-3, V-3), ur tryckt ordning (T-1) och ur att en
  annan post redan tagit raden (Q-1, 20 006 kr i påhittad besparing på en faktura med rabatt- och bruttokolumn). Den femte regeln frågar inte det. Den
  frågar bara om main gett två poster samma rad, och väljer sedan mellan två antal som redan finns. Fable svarade 429 efter andra varvet, så
  byggaren har avgjort båda gångerna; underlaget står i `ops/KORPLAN-VAG1.md`.
  *Mätt mot main, hela fakturor genom läsaren, 24 dec* (byggarens och fjärde granskarens rutnät, 18 olika kolumnuppsättningar, 1–8 rader):
  · Modellen läser rätt, även i annan ordning eller när den hoppar över en rad: 0 av 340 000 fakturor blir fel, 55 310 rättas helt.
  · Modellen läser inga antal: 0 av 85 000 skiljer sig från main.
  · Modellen läser fel, vart tredje antal eller alla: 44 av 295 000 blir fel som var rätt, 46 025 rättas. Då är modellens fel antal tryckt på en annan
    rad som råkar gå ihop till samma belopp.
  · En ensam radpost: 0 av 60 000 skiljer. Korpusen: 0 av 173 rader i 64 fakturor, men bara en faktura har två poster på samma rad.
  · Alla fall ur de fyra granskningarna genom hela handlern: samma svar som på main, eller det rätta.
  *Femte blicken: MERGAS (`ops/GRANSKNING-licensrader-femte.md`, 534ee12e).* Hela handlern på 2 200 fakturor: 874 närmare sanningen, 0 längre ifrån när
  modellen läser rätt. R-3 (otestad likhet på beloppet) och R-4 (en rad utan antal gick ihop till belopp under en krona) är lagade i rabattens PR.
  *Sabotage:* 14 av 14 fäller på hela sviten. FK-17 kör 6 000 fakturor i sex kolumnuppsättningar, och den förra regeln faller på den.
  *Blind, som på main:* läser modellen fel när main också gör det står felet kvar. En avgift utan tryckt antal, lika stor som licensens à-pris, får
  licensens antal.
  *Loggat, förexisterande [KUND], egna PR:er:*
  · En tjänst som namnger nivån räknas som en licens: «Supportavtal Microsoft 365 E3 1 × 833» bredvid 10 E3 till listpris ger 11 licenser
    och 3 998 kr i påhittad besparing. Kostar tjänsten lika mycket som licensraden dolde mains felläsning felet; efter #101 syns det också där:
    2 E3 till listpris och «Supportavtal E3» på 833,54 kr ger 4 010 kr (R-1, 0,3 % av fakturorna med en sådan tjänst). Går därför näst efter
    rabatten, före kön. En ordlista håller inte. Nästa försök kräver tre samtidiga tecken: raden börjar med ett tjänsteord,
    en annan rad bär samma nivå utan tjänsteord, och styckpriset ligger långt från den radens.
  · En rabattrad räknades inte in i licenspriset. Lagat i nästa PR, punkten nedan.
  · **Periodregeln vilar på antalet (tredje blickens T-2).** Säger modellen «kvartal» om en månadsfaktura utan datum rättar `extract.js` det
    bara när minst två rader bär fem enheter eller fler. Med det felaktiga antalet 10 på båda raderna slog regeln till av misstag. Med det
    rätta antalet, 10 och 1, gör den inte det, och årskostnaden blir 15 356 kr i stället för 46 068. Åt andra hållet blir en verklig
    kvartalsfaktura med 10 och 1 licenser rätt först nu. Regeln ska läsa fakturans period, inte gissa ur antalet. Egen PR.
- **En rabatt på en licensfaktura räknades inte in i licenspriset (funnet 24 dec, vid genomgången av tjänsteraderna i PR #101).** [KUND],
  förexisterande, egen PR. Raden låg som en tjänst bredvid licensen, alltså lika stor på båda sidor av jämförelsen. Namngav den nivån räknades
  den i stället som en licens. Mätt genom hela handlern, tio E3 à 500 kr och en rabatt på 832 kr (netto listpris):
  · «Rabatt»: «Ni betalar 500 kr» och «+7 990 kr första året». Nu 416,80 kr och inget byte.
  · «Rabatt Microsoft 365 E3»: «378,91 kr för era 11 E3-licenser … under Microsofts eget listpris». Nu 416,80 kr för tio.
  · E3 till listpris och «Rabatt 10 %»: «inget påslag, men heller ingen rabatt». Nu 375,07 kr, «Ert pris är efter rabatt».
  · 600 kr och 500 kr i rabatt: 17 590 kr netto. Nu 12 790 kr, räknat på 550 kr per licens.
  *Regeln:* en löpande minusrad som säger att den är en rabatt och inget mer sänker licensens pris, men bara när vi vet vilken licens varje minusrad på
  fakturan gäller. Raden bär ordet, eventuellt en procentsats och eventuellt licensens namn. Namnger den ingen licens gäller den fakturans enda nivå,
  om fakturan inte bär något annat. Är en enda minusrad något annat, också en licens mindre, räknas alla som på main. Texten nämner rabatten bara vid ett pris som bär den, och räknar modellens periodbelopp inte in rabatten gäller de tryckta priserna
  (RB-01 till RB-04).
  *Andra blicken: BLOCKERAR (`ops/GRANSKNING-rabattrad.md`, 78dedb09).* En tredje gren räknade en oklar rabatt helt på licenserna. Fakturavyn sa
  «vi hävdar ingen riktning» medan rummet sa «Rätt prissatt», 94 poäng, på ett tryckt pris 20 % över listpris (RA-1), och etiketten blev «Optimalt 85»
  (RA-3). Rummet läser årskostnaden och får aldrig veta att rabatten är oklar. Grenen är struken i stället för utbyggd, och `lib/licensniva.js` är som på main.
  *Tredje blicken: BLOCKERAR (`ops/GRANSKNING-rabattrad-andra.md`, 0e0538f0).* En rabatt utan namn på två nivåer delades efter kostnad, och sedan drog
  texten slutsatser om varje nivå som det tryckta priset sa emot (RB3-1). «Microsoft 365 E3 (rabatterat pris)» −3 st lästes som en rabatt (RB3-2). En
  rabatt för en del av perioden höjde priset när à-priset saknade minus (RB3-3). Alla tre är strukna: de formerna räknas som på main.
  *Fjärde blicken: BLOCKERAR (`ops/GRANSKNING-rabattrad-tredje.md`, 4d1c8118).* Med en namngiven och en onämnd rabatt på samma faktura räknades bara den
  namngivna in. Kunden på listpris fick «+4 149 kr» där main sa noll (RB4-1), och «Kreditering rabatt november» lästes som en löpande rabatt (RB4-2).
  Nu räknas alla avdrag in eller inget. Byggaren fann samma fel en gång till, i regeln om
  periodbeloppet: den lyfte ut rabatten och lät krediteringen stå kvar. **Läxan: mina svep la högst en rabatt per faktura, så felet syntes inte.**
  *Femte blicken: BLOCKERAR (`ops/GRANSKNING-rabattrad-fjarde.md`, f2165693).* «Allt eller inget» hade ett undantag: en minusrad med negativt antal och en
  nivå i namnet antogs vara färre licenser. «3-årsrabatt Business Standard» −30 st föll där, och en kund under listpris fick «+30 388 kr» där main sa noll
  (RB5-1). «Discount adjustment November» lästes som en löpande rabatt (RB5-2). Undantaget och listan över rättelseord är strukna. I stället säger en kort
  lista vad som är en rabatt. **Läxan: en lista över vad något inte är missade en form i varje granskning. En lista över vad det är missar åt det säkra
  hållet, för då gäller mains svar.** Och svepen gav aldrig ett avdrag ett negativt antal.
  *Priset för regeln:* «Volume discount», «Rabatt november» och «Rabatt E3» utan produktnamn räknas som på main, och en licens mindre på fakturan gör att
  rabatten bredvid också gör det.
  *Sjätte blicken: MERGAS (`ops/GRANSKNING-rabattrad-femte.md`, f7eac82d), mergad 25 dec.* Här stod «Ingen kund får ett sämre svar än i dag». Det var
  fel (RB6-4): två förexisterande fel syns oftare när rabatten räknas rätt. Det ena är RB6-1, lagat nedan. Det andra är supportavtalet som räknas som en
  licens (nästa PR).
  *Mätt mot det rätta svaret (`rab5/svep8.mjs`, tre frön, 36 000 fakturor, 69 av dem dubbletter, med noll till tre avdrag, också med negativa antal):* i de 5 494 där vi vet
  vad varje avdrag gäller var besparingen fel i 3 156 på main och i 0 nu. I 20 782 (ingen rabatt, delperiod, licenser mindre, ett avdrag vi inte kan
  placera) är tal och text mains, utom att «men heller ingen rabatt» inte står när en rabatt gör det. I 4 216 räknar periodbeloppet inte in ett oklart
  avdrag: 1 198 kommer närmare det rätta, ingen längre bort. 5 508 kvartalsfakturor räknas inte med:
  periodregeln i `extract.js` läser dem som månadsfakturor, på main också (T-2, loggad).
  *Struket före granskning:* en regel som gjorde om «engångs» till löpande för rabatter. Den hade gjort «Rabatt iPhone −500» löpande och sänkt
  årskostnaden med 6 000 kr. Den riktiga modellen kallade tre av tre rabatter på abonnemangsfakturor löpande (`teach-loop/results.json`,
  `test-snapshots/bredband-3.json`).
  *Kvar, [KUND], förexisterande, egen PR efter rummets egen licensrad (E-3, T-4, C1-4):* E3 10 à 500 kr, support och «Rabatt −832» ger +7 990 kr,
  fast rabatten kan ta hela skillnaden. Två nivåer och en rabatt utan namn ger också en för hög besparing. Rätt svar är att inte hävda den, och
  det kräver att rummet, etiketten och texten läser samma funktion.
  *Loggat ur fjärde blicken:* en rabatt med slutdatum («Kampanjrabatt, mån 8 av 12») sänker dagens pris men också årskostnaden, på main med (RB4-4).
  Räknar modellen in förbrukning, engångsavgift eller moms i nästa period blir licenspriset för högt, med och utan rabatt. Båda [KUND], egna PR:er.
  *Loggat ur tredje blicken:* «Rabatt Microsoft 365 E3 och Business Standard» läggs helt på Business Standard (RB3-5, [KUND], förexisterande).
  *Blind, som på main:* en rabatt modellen kallar engångs räknas inte in, en rabatt som inte kallar sig rabatt inte heller, och en kreditering med
  positivt antal som namnger nivån räknas som en licens till.
  *Loggat, egen PR (se nedan):* tio E3 à 500 kr och en rad med «−1 st» är nio licenser, men svaret blir «225 kr för era 20 E3-licenser».
  *Loggat, [KUND], förexisterande, egen PR:* E3 till exakt listpris och ett supportavtal ger «Skillnaden ligger helt i fakturerat à-pris …
  62 016 kr i dag mot 62 012 kr». Fyra kronor om året är vår egen avrundning, inte en skillnad.
- **En licens tillagd under perioden fick licensradens antal (RB6-1, förexisterande [KUND], PR #103).** Tio E3 à 440 kr och två tillagda i en halv
  månad: beloppet 440 kr är också licensens à-pris, så kolumnläsaren slog upp fel rad. Kunden fick «för era 20 E3-licenser» och +4 460 kr. Nu tolv
  licenser och +2 676 kr.
  *Regeln* (`kanVaraPostens`, `lib/fakturakolumner.js`) är samma som i #101: delar två poster en tryckt rad gäller modellens antal, om det står på en rad som
  kan vara postens. #101 krävde att raden gick ihop (antal gånger pris är beloppet), och en delperiod gör aldrig det. Där räcker nu modellens antal på en
  rad med beloppet (FK-18). Allt annat läses som förut.
  *Andra blicken (46696076): BLOCKERAR (`ops/GRANSKNING-delperiod.md`).* Delperioden höll. PR:en läste också ett tryckt «−1 st», och då räknades en
  rabatt med antalet −1 som en licens mindre: 10 E3 till listpris efter «Introduktionsrabatt» fick +4 004 kr (D-1), och «Rabatt E3» −1 bredvid en borttagen
  licens +4 002 kr (D-2). På main skyddade läsarens fel mot det. *Lagat genom att stryka minusregeln.* Raden läses som på main (FK-19). Granskarens
  prövning av en ordlista (fixB) lämnade 26 av 54 kvar.
  *Läxan:* ett läsfel kan skydda mot nästa fel i kedjan. Mät hela vägen till kunden, och ge avdragen varje antal svepet kan ge dem, också −1.
  *Mätt på läsaren (`las1/svep-fix.mjs`, tre frön, 57 273 fakturor):* minst ett fel antal i 17 091 förut och 11 765 nu. Läser modellen rätt blir ingen av
  22 744 sämre. Läser den fel antal blev 4 av 11 806 sämre.
  *Mätt genom hela kedjan på granskarens fakturor (`las1/slut.mjs`, 1 450 med facit):* av de 696 med en delperiod hade 161 en påhittad besparing förut och 7 nu.
  De 7 är supportavtalet som räknas som en licens (nästa PR). De 754 utan delperiod får exakt samma svar som på main. 6 hamnar längre från det rätta: där
  försvann en för hög besparing, och den rätta ligger under femprocentsgränsen. De 75 riktiga fakturorna i `test-pdfs` läses som förut.
  *Kvar, som förut:* säger modellen inte att raden är en del av perioden, eller läser den antalet fel, får raden licensradens antal.
  *Loggat, [KUND], förexisterande, egen PR:* «−1 st» är en licens mindre, men svaret blir «225 kr för era 20 E3-licenser» (sedan RL-03: inget pris alls). Kallar modellen raden
  engångspost blir det «era 10» och +7 990 kr, där 7 191 är rätt. Rättas i läsaren och `recommend.js` tillsammans: ett negativt antal får bara
  minska licenserna när raden bevisat är samma licens, och en rabatt ska förbli en rabatt också bredvid en borttagen licens.
  *Tredje blicken (a21feeeb): MERGAS (`ops/GRANSKNING-delperiod-andra.md`).* V-1 och V-2 (tre sabotage som sviten missade) är lagade i FK-18. V-3: en delperiod går ihop
  när à-priset är tryckt för delperioden; då läses den som förut.
  *Loggat, [KUND], förexisterande, egen PR (F-1):* kallar modellen delperioden löpande räknas alla licenser men bara delperiodens belopp. Fem E3 à 500 kr och fem tillagda
  för 500 kr blir «300 kr för era 10 … under Microsofts eget listpris», och kunden betalar över listpris. `aggregateLineItems` räknar bara upp en delperiod till fullt pris när
  den är en engångspost. Hur ofta modellen gör så är inte mätt.
- **Ett avdrag vi inte kan placera ger inget pris och ingen besparing (RL-03, förexisterande [KUND], egen PR).** Tio E3 till listpris efter «Introduktionsrabatt E3» −1 fick
  +4 004 kr: avdraget räknades som en licens mindre. Med ett supportavtal på samma faktura gav «Rabatt» −832 kr +7 994 kr.
  *Regeln* (`oklartAvdrag`, `computeLikeForLikeSaasTarget`): ett avdrag är placerat när det är en rabatt vi vet gäller licensen (RB), licensradens eget namn till dess à-pris
  (licenser mindre) eller namnger en annan rad på fakturan. En öresavrundning räknas inte. Annars vet vi inte. Namnger det licensen, eller ligger någon nivå över listpris, visar vi
  inget pris per licens, inget antal och ingen besparing. Fakturavyn, rummet och tre mejl säger samma skäl, ur registret (`UTAN_JAMFORELSE`, `lib/lagesregister.js`).
  *Andra blicken: BLOCKERAR (`ops/GRANSKNING-oklart-avdrag.md`, 39842a4e).* O-1: svarade modellen med egna belopp utan att be om ett byte nådde de kunden («12 000 kr i möjlig
  nettobesparing»). O-2: «Rabatt supportavtal» bredvid «Supportavtal 2026», och en öresavrundning, tystade en rätt besparing. O-3: licensrevisionens kort räknade på ett pris per
  licens som texten sa inte gick att läsa. *Lagat:* `avdragsgrind` ligger runt hela `recommend()` och bygger svaret på nytt av det som inte rör priset. Avdraget placeras på ord, åt
  båda håll, i stället för på hela radens text. Granskarens 65 fall är omkörda: alla fynden är rätta.
  *Mätt genom hela kedjan (`okl2/g.mjs`, 2 550 fakturor med facit, omkört efter lagningen med samma tal):* 334 hade en för hög besparing förut och 23 nu. De 23 är supportavtalet som räknas som en
  licens (nästa PR). 1 449 fakturor tystnar. Ingen av dem i rutnätet hade rätt besparing förut: 311 hade en för hög, och 1 013 fick «ni ligger under listpris», falskt för 261.
  På alla 1 449 säger ytorna samma sak.
  *Kostnaden:* 385 av de tystade har rätt till en besparing på minst 500 kr och får ingen. 158 av dem hade en för hög förut, och 227 hade ingen. Fyndet kan byggas när vi kan fråga
  kunden vad avdraget gäller. En tjänst som modellen kallar överflödig (`optimize`) visas inte heller på en sådan faktura.
  *Loggat, [KUND], förexisterande (O-4), tas med F-1:* ett avdrag utan antal som namnger licensen går förbi regeln, och rummet säger «på eller under listpriset».
  *Kvar, som förut:* ett avdrag som modellen kallat engångs. Nedväxlingskortet räknar licenserna på raderna, också när antalet är oklart (V-5). En lagrad analys behåller sitt byte i rummet.
- **Avläst 22 dec: GitHubs regel `main-2` kräver fortfarande en godkänd review.** PR #95 gick igenom för att kontot får gå
  förbi regeln. Grundarordern 11 nov säger att kravet är borttaget. Agenten ändrar inte inställningen; den står under
  grundarens åtgärder i `ops/KORPLAN-VAG1.md` (punkt 7).

## Steg b, avläst underlag (22 okt)

`probe-undersokning` (39760703487, main 25682b28): 46 rader i `supplier_prices` står som aktuella,
alla med `last_verified` i maj. Det är exakt seedblocket som PR #86 tar bort ur repot. Ingen tabell
pekar på `supplier_prices`. Att markera raderna som inaktuella kan krocka med det unika indexet
(leverantör, produkt, nivå, is_current), så raderna raderas. Efter PR #86 läser ingen kundväg tabellen.
Skrivaren som finns kvar är `scripts/apply-price-proposals.mjs`, och den tas bort i samma steg.

## Steg b, utfört underlag (23 okt)

- **Historikraden från 2022 är falsk.** «Microsoft 365 Business Standard 12,50 → 14,00, 2022-03-01»
  hänvisar till Microsofts post 2021-08-19. Avläst 23 okt listar posten sex produkter (Business Basic,
  Business Premium, Office 365 E1, E3 och E5, Microsoft 365 E3) och inte Business Standard. Raden är
  struken ur `scripts/seed-price-history.mjs` och raderas ur produktionen av `stada-prisdata`.
- **2026-raden ($150 → $168 per år, 2026-07-01) är obekräftad.** Postens priser står i en bild som
  textläsningen inte ser. Raden når ingen kund i dag: prognosen kräver tre höjningar. Den läses mot
  Microsofts planprislista i ett eget pass. Den hör inte till licensprövningen och togs därför inte
  med i T-2-PR:en.
- **`lib/price-db.js`:** `upsertPrice` och fem läsare utan anropare är borttagna i T-2-PR:en (SS-03).
  Ingen kod i `lib/` frågar längre `supplier_prices`.

