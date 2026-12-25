# Körplan: vägen till våg 1

> Skriven av arkitekten (Fable 5.2) den 11 november 2026, på grundarens order samma dag. Byggaren
> (Opus 5.5) kör planen enligt `ops/BYGGARRUTIN.md`. Varje vägval nedan är avgjort och motiverat, så
> byggaren behöver aldrig fråga. Avvik bara när en mätning motbevisar planen, och skriv då mätningen i
> samma commit.
>
> Planen ersätter lägestabellen i `ops/ARBETSORDER-VAG1.md`. Den filen står kvar som fyndliggare: varje
> granskningsfynd och varje loggat förexisterande fel står där. `ops/ARBETSORDER-LANSERING.md` punkt 4
> är steg S8 här.

## Nu

Byggaren skriver om det här blocket vid varje kontrollpunkt (rutinen, avsnitt 5). En session som
startar om läser blocket först.

- **Underlag till Fable, avgjort av byggaren 24 dec (Fable: 429, inga krediter, prövat igen samma kväll).** *Problemet:* PR #102 fälldes av fyra
  granskningar i rad (`ops/GRANSKNING-rabattrad.md`, `-andra.md`, `-tredje.md` och `-fjarde.md`), varje gång på en form där vi bara visste en del om vad en rabatt gäller. *Alternativen:*
  A stryk, rabatten räknas in bara på en namngiven nivå eller fakturans enda, allt annat som på main; B som A, men två nivåer får rätt summa och en
  text utan pris per nivå. *Beslutet:* A, och efter den tredje också: alla avdrag räknas in eller inget. Efter den fjärde utan undantag, och en kort lista säger vad som är en rabatt. *Skälen:* B är en ny text, och en fälld granskning lagas genom strykning. A har inget nytt påstående. B
  tas i den PR som också tystar besparingen vid en oklar rabatt.
- **Underlag till Fable, avgjort av byggaren 24 dec (Fable: 429, inga krediter).** *Problemet:* PR #101 fälldes av fyra granskningar. Varje gång hade
  byggaren en regel som bestämde vems en tryckt fakturarad är (à-pris, ordlista, tryckt ordning, redan tagen rad), och varje gång fanns en riktig faktura
  där den hade fel. *Beslutet:* regeln bestämmer inte det längre. Antalet är mains, eller modellens när main gett två poster samma rad och modellens antal
  står på en rad som går ihop till beloppet (`paraRader`, `lib/fakturakolumner.js`). Tjänsterna är strukna och får en egen PR. Rabatten får en egen PR
  direkt efter #101.
- **Läget 25 dec.** Mergade 23–25 dec: #96 (utskicken), #97 (ingen koppling lovas, menyn ryms), #98 (Skärmen, Grindens femte
  kontroll), #99 (formulären och E2E-larmet), #100 (spärren), #101 (antalet licenser från rätt rad), #102 (rabattraden) och #103 (en licens tillagd under
  perioden). Kön, en PR i taget: ett avdrag vi inte kan placera ger inget pris (RL-03, nu), en tjänst som namnger licensen är ingen licens (byggd), en delperiod som modellen
  kallar löpande (F-1), småfelen i rummet (byggd: `vantar-mobil`), berömmet över listpris (byggd: `vantar-berom`), rummets egen licensrad (byggd), bredbandet och modellens tal och text (tillsammans, byggd: `vantar-bredband`), dygnstaket (byggd: `vantar-tak`), fakturans period, Tele2 mobil och bredbandspriserna, löftessaneringen del 2, ekonomisystemens kategori,
  borttagning av en kund (byggd: `vantar-juridik`), avtals- och integritetstexten (byggd: `vantar-texter`). Sedan CTO-beslutets punkt 2–4. Privatspåret utreds i en egen chatt (`ops/PRIVATSPARET.md`).
- **Bredbandspriserna i boken är privatpriser (avläst 23 dec, probe-bredband-direct 51381411640).** Tele2:s katalog har två
  värden, `REGULAR` och `STUDENT`, och privatsidan läser `REGULAR`. Priset är dessutom en kampanj: «249 kr/mån i 12 mån,
  tidigare pris 449». Telias, Telenors, Tele2:s, Bredband2:s och Bahnhofs företagssidor visar inget fast fiberpris per
  hastighet; Telia visar «från 745» och «från 1 195». *Beslut:* bredband räknar ingen besparing förrän vi har ett företagspris
  per hastighet. PR:en tar modellens tal och text i samma steg, annars når modellens egna tal kunden oftare.
- **Underlag för ett kort Fable-pass, inloggningen och rummet (Fable kunde inte anropas 23 dec, kontots krediter slut;
  utlösare 4: PR #100 fälld två varv i rad, `ops/GRANSKNING-sparren.md` och `-andra.md`):** *Problemet:* när en kund loggar in
  efter att ha analyserat utan inloggning ska rummet och öppna flikar säga vems analyser och vilken adress som visas. *Alternativen:*
  A stryk räkningen och lyssnaren, en fast mening i rummet (omladdningen vid byte ströks efter tredje blicken); B räkna rader utan ägare på servern och
  erbjud att flytta in dem med ett klick; C stryk allt och logga. *Verkställt enligt byggregeln:* A. *Skälen:* räkningen kan
  inte veta vems analyserna är på en delad dator, och B är en ny skrivväg som en blockerande granskning inte ska lagas med.
  C lämnar en kund som loggat in framför ett tomt rum utan förklaring. *Frågan till Fable:* är B värt en egen PR när de första
  kunderna finns?
- **Underlag för ett kort Fable-pass, rummets dom över omätta rader (Fable kunde inte anropas 22 dec, kontots krediter
  slut; utlösare 4: PR #95 fälld två varv i rad, `ops/GRANSKNING-fortnoxpriser-andra.md` och `-tredje.md`):**
  *Problemet:* rummet satte en samlad poäng och sa «Allt är under kontroll. Era priser står sig» över de rader det kunnat
  mäta, bredvid rader det inte mätt. *Mätt med rummets egna funktioner:* Microsoft till listpris (8 029 kr/år) plus en rad
  utan poäng gav 88 och beröm för lön, Adobe (179 040 kr), molnväxel, bredband, el, kortterminal, Spiris och
  okategoriserat. Bara mobil var undantaget. Sju av fallen är likadana på main; lön gjorde PR:en likadan. *Alternativen:*
  A varje rad utan poäng stoppar den samlade poängen; B bara lön märks som mobil; C poängen gäller «de N avtal vi kunnat
  mäta» och säger det. *Beslutat under CTO-mandatet:* A. Regeln slutar vara en lista av kända skäl, den fällde ett enda
  test (LR-07), och den är en strykning. En faktura i granskning räknas också som omätt. *Priset:* i dag kan bara
  Microsoft-rader med läsbar nivå få poäng, så nästan inget rum får en samlad poäng, och ett rum med en mätt rad över
  listpris och en omätt rad säger det på raden i stället för i domen. *Frågan till Fable:* håller A, eller är C mer värt
  för kunden när fler kategorier kan mätas?
- **Underlag för ett kort Fable-pass, prisbeskedets spärr (Fable kunde inte anropas 22 dec, kontots kvot slut; utlösare
  4: två fällda granskningsvarv i rad, `ops/GRANSKNING-prisbesked-forsta.md` och `-andra.md`):** *Problemet:* Q-1
  [KUND], infört: de två nya prisformerna låg i `LOFTEN_UTAN_MEKANISM`, som också filtrerar modellens text
  (`kundensMotivering`, `kundensSteg`), och strök sanna leverantörsmeningar («Zettle tar ingen fast avgift»). *Alternativen:*
  A egen lista som bara skannar vår kod; B subjektkrav i mönstren; C ta bort mönstren. *Verkställt i väntan på svaret,
  enligt byggregeln (strykning):* mönstren är borttagna ur listan, så filtret är mains; KM-19 skannar vår egen kod
  (kundytorna och villkoren) med en egen lista i testet, och ett motprov kräver att modellens leverantörsmeningar står
  kvar. *Frågan till Fable:* håller det, eller ska formerna leva i registret som en egen lista (A)?
- **Underlag för ett kort Fable-pass, hårdvarujusteringen (Fable kunde inte anropas 25 nov, kontots kvot slut; eskaleringsregeln,
  utlösare 2: sömmen i api/test-invoice.mjs):** *Problemet:* `computeHardwareAdjustment` (lib/hardware-installments.js)
  räknar en egen, tredje besparing, `(annualCost − avbetalning) − responseSuggested`, som i fakturavyn ersätter svarets
  egna tal. Målpriset gäller på en kombinerad faktura bara primär(+sekundär)delen (api/test-invoice.mjs:2051-2055 och
  ~2149), och årskostnaden kan bära en `hardware`-rad när modellens projektion gör det (agents/test-invoice/extract.js
  ~985). *Mätt (`ops/GRANSKNING-hardvara-forsta.md`):* H-1 `rest·bb+mob+hw·ja` vyn +6 230 på grenen, +1 920 på main,
  svarets netto 3 648; H-2 projektionen 1 417 med avbetalningen ger «Ni betalar idag 17 004» på grenen, 11 616 på main.
  *Alternativen:* A stryk X-1-delen (mains tal, PR:en bär orden); B justeringen räknar aldrig en egen besparing
  (svarets brutto minus den avbetalning basen bar, «bar» mätt ur projektionen mot radsumman, annars inga justerade tal);
  C stryk de justerade talen helt (vyn visar svarets tal, justeringen bara upplysningen om skulden). *Verkställt i
  väntan på svaret:* A, enligt byggregeln (en blockerande granskning lagas genom strykning). *Frågan till Fable:* B
  eller C för X-1, och hur avgörs «årskostnaden bar avbetalningen»?
- **Underlag för ett kort Fable-pass (Fable kunde inte anropas 17 och 18 nov, kontots kvot slut; eskaleringsregeln):**
  *Problemet:* S1:s planvalsgrind (agents/recommender/recommend.js, höljet `planvalsgrind`) nollade det mobilbyte som
  sanitetsvakten i api/test-invoice.mjs prövade på main, så kombinerade mobilfakturor som main höll i granskning gick
  `auto`, och varje förexisterande fel på dem blev «vanligare» (Y-1, Z-2, Å-1; åtta blockeringar i rad). *Alternativen:*
  A stryk det enskilda felet (Å-1:s «engångsbelopp»); B håll fyndet borta från planvalsfakturor (strider mot K-2);
  C1 pröva grindens ogrindade byte i sanitetsvakten, så att mains beslut står kvar (regel 13); C2 deterministisk
  route för kombinerade planvalsfakturor som inte faktureras per månad. *Mätt 18 nov* genom mains och grenens
  handler, 266 fall: 18 gick `auto` på grenen och till granskning på main, fyra av dem per månad (comb-25, comb-46),
  så C2 återger inte mains mängd. *Verkställt:* C1 (se «Regel 13 tillämpad 18 nov» under S1): 266 av 266 fall har
  mains route, och de 238 `auto`-fallen är oförändrade mot f1f17f60. *Frågan till Fable:* håller C1 som sömdesign i
  api/test-invoice.mjs, eller ska mains prövning bo någon annanstans?
- **Hårdvaru-PR:en är mergad:** PR #90, merge-commit 514619f9 (18 dec). Fyra granskningsvarv, två Fable-beslut (A och
  A2, under «Beslut» i S1-avsnittet nedan och i `ops/ARBETSORDER-VAG1.md`). `npm run deploy` publicerade frontenden,
  och Vercels produktionsbygge av 514619f9 är READY. S1 är mergad sedan 18 nov (PR #89).
- **CTO-beslut 18 dec: ny ordning, kundvärde före backendputs.** Grundaren bad om en helhetsbild och gav mandatet att
  välja vägarna; kundsamtalen pausas på grundarens begäran «någon vecka». Underlaget, avläst samma kväll:
  · produktionen: 55 riktiga analyser och 0 kunder; 24 av 55 fick en prisjämförelse (44 %); 10–12 av 55 fick ett fynd
    (18–22 %), nästan bara i bredband, mobil och Microsoft-licenser; 16 okategoriserade, många utanför det vi prissätter
    (resor, hotell, grossister, konsulter); 3 av 52 par kund×leverantör har mer än en faktura, så den kollektiva
    sanningen bär inte; prisvaktens tabell med aktuella priser är tom (`probe-fyndgrad`, `probe-premiumtillgangar`,
    körningar 50384918752 och 50384923413);
  · marknaden (källor i sessionens genomgång): SaaS-kostnader är ett trångt och välfinansierat fält (Vertice med Vendr,
    Tropic, Zylo, Cledara, SpendHound, Ramp på väg till Sverige via Billhop; i Norden Zorah, Substly, Cardboard);
    fakturagranskning mot egen historik byggs av Watchdog, Plinto och Medius; Fortnox satsar 5 mdr kr på AI; ingen
    AI-tjänst hittad som oberoende bevakar ett småbolags mobil, bredband, el och licenser samtidigt;
  · Fables gränssnittsanalys: förtroendet rivs av texterna (villkor, fem arvodesbesked, adresser som inte tar emot
    mejl), och inget drar kunden tillbaka efter dag 1.
  *Beslutet:* backendputsen bryts; ribban för trovärdighet gäller det kunden ser. Ordningen: (1) löftessaneringen
  (Fables plan, punkt 1: ett arvodesbesked ur `ANSVARSGRANS.arvode`, villkor och integritetstext som säger vad systemet
  gör, inga löften om bevakning eller larm utan mekanik, Connect avroutas tills Fortnox finns); (2) rummets räknare vid
  källan i `lib/lagesregister.js`; (3) forensiken efter valutaomräkningen; (4) pilotflödet: dörren leder in i rummet,
  «Sedan förra fakturan» med fyndets livscykel, och «tre månader bakåt» per leverantör. Parkerat: bytesrälsen,
  Fortnox-kopplingen, kohortkortet, fler prisvakter. Prisbokens röda verifierare (Tele2 lägre live, Zoom och Adobe
  oläsbara) står i den säkra riktningen (boken högre än live underskattar en besparing) och tas i steg 10.
  **Rättelse 22 dec:** det gällde inte Fortnox (höjt) och Tele2 mobil (höjt i december), som stod i den farliga
  riktningen. De går därför före löftessaneringens del 2, i två PR:er (se «Prisboken låg för lågt» i arbetsordern).
  *Bedömning, medelsäker, prövas av piloten:* 1 995 kr/mån är mer än de flesta fynd sparar för ett småbolag; positionen
  som bär är den oberoende och verifierbara kostnadsvakten, och kanalen som bär är Fortnox-appen och redovisningsbyråer.
- **Fable:** tre analyser av gränssnittet, frontend och kontoret står i `ops/ANALYS-GRANSSNITT-FABLE.md`, med Opus
  avläsning av fynden. De förs in i stegen efter S1.
- **Nästa handling:** kön under «Läget 23 dec», sedan CTO-beslutets punkt 2–4. De mindre [VAKT]-punkterna (V-A, V-B, V-C, J-2, K-3,
  live-sonden som blir grön när analysen faller) tas där de rör samma kod.

## Målet

Våg 1 är fem kunder som får tillgång till produkten. Planen är klar när grinden i S9 är grön. Att
bjuda in kunderna är grundarens handling. Den står under «Grundarens åtgärder».

## Stegen

En PR i taget, i den här ordningen. Varje PR bär ett enda påstående.

| Steg | PR:ens påstående | Rör | Läge |
|---|---|---|---|
| S1 | c1: en mobilfaktura får inget byte, inget avstånd och ingen poäng i någon yta förrän abonnemanget är bekräftat | lib, api, agents, src | mergad 18 nov (PR #89) |
| S2 | Kundsynlighetssvepet: varje loggat förexisterande [KUND] läses av mot dagens ytor. Ingen PR | inga filer utom planen | medan S1:s lins rullar |
| S3 | Fakturavyns rubrik följer resultatets läge (Q-7) | src | byggd i S1: S1 gjorde resultat utan byte vanligare (stoppregeln) |
| S4 | Rummets bytesrad: «X % mer» räknas mot jämförelsepriset (C1-4), och golvet bär sitt analysdatum (K-5) | lib, src | efter S6 |
| S5 | c2: briefingsidan visar ett prislarm som ett prislarm (LA-K1) | lib, api, src | efter S4 |
| S6 | Mobil i blandade fakturor: spegelfallet, talet «per abonnemang», N-5 och ett läge per fakturadel | lib, api, src | direkt efter S1 (S2, Fable 13 nov) |
| S7 | Avtalstexten och integritetstexten säger vad systemet gör | src, scripts, tests | efter S6 |
| S8 | Live-verifieringen (LANSERING punkt 4) | inga | efter S7 |
| S9 | Våg 1-grinden | inga | sist |

Sekvensens numrering (steg 1–14) står i `ops/ARBETSORDER-LANSERING.md`. S1–S6 är steg 4–9 där, steg 10
(Tele2 bredband: kampanj eller listpris) har sin order där, och S7–S9 är steg 11–13.

Ordningen mellan S3–S6 följer hur många kunder som möter felet: fakturavyn först, sedan rummet,
briefingen och de blandade fakturorna. S2 kan flytta ett steg eller lägga till ett. Regeln står i S2.

---

## S1 · c1, mobilfakturan

### Beslut 11 nov: reservvägen tas nu, före sjunde blicken

Vägvalet 10 nov gav bredbandsdelen på kombinerade fakturor ett försök till och lade en stoppgräns
efter sjunde blicken. Arkitekten tar stoppgränsen nu. Skälen:

1. **Tre varv på samma form.** Rond 4, 5 och 6 blockerade alla på kombinerade fakturor. Bibelns regel 13
   säger att formen byts efter tre varv.
2. **Lagningen kräver ett nytt kundläge i fyra ytor.** Avläst i koden 11 nov: `fakturaLage`
   (`lib/lagesregister.js`) sätter fakturans poäng ur hela årskostnaden mot förslaget, och `radScore` ger
   samma analys ingen poäng i rummet. Ska bredbandsbytet stå kvar måste läget «byte utan poäng» byggas i
   fakturavyn, analysmejlet, aktiveringsmejlet och svarsmejlet. PR:en är redan 32 filer.
3. **Produktionen kör main.** a649404b finns inte på main (avläst 11 nov), så det grundaren stängde
   22 okt visas fortfarande för kunder. Varje rond till förlänger det.

**Kostnaden, öppet:** bredbandsdelen på en kombinerad mobil- och bredbandsfaktura visas inte förrän den
byggs på rätt nivå (A-2 under «Till arkitekten»). Det avviker från alternativet grundaren valde 4 nov,
där bredbandsdelen stod kvar. Besparingen försvinner inte ur produkten. Den byggs som egen del med egna
lägen och egen granskning.

### Påståendet

**En faktura vars kategori har `bytesmalMotKategorigolv` i prisboken (i dag mobil) får inget byte,
inget procentuellt avstånd och ingen poäng. Det gäller fakturasvaret, den lagrade raden, rummet och
varje mejl, oavsett vad modellen svarar, om antalet är avläst och om fakturan också bär bredband.**

Motprovet hör till påståendet: en bredbandsfaktura och en M365-faktura behåller sina byten, med samma
tal som på main.

### Instrumenten först

Båda byggs och pushas innan något lagas. De ska vara röda mot a649404b på de rader som anges. Ett
instrument som är grönt mot a649404b prövar inte det granskarna fann.

**Instrument A, fakturakedjan (`tests/fakturakedjan.mjs`, FV-01 och framåt).** Hela handlern i
`api/test-invoice.mjs` körs med bara nätverket stubbat. De fyra nätverkspaketen
(`@anthropic-ai/sdk`, `@vercel/kv`, `@neondatabase/serverless`, `resend`) byts mot stubbar genom en
laddarkrok, och handlern körs i en barnprocess så att stubbarna inte läcker in i resten av sviten.
Stubben svarar på de tvingade verktygen `extract_invoice`, `categorize` och `recommend`, och fångar
SQL-satserna så att den lagrade raden kan läsas.

Fallen:
- de kombinerade fixturerna i `tests/fixtures/03-combined.mjs` med mobil som primär del (sjätte
  blickens K1–K6 hör dit), var och en gånger modellens svar (ja, nej) gånger antalet (avläst, inte avläst);
- en ren mobilfaktura till listpris (349-planen) och en ren mobilfaktura under 1,15 × golvet;
- motprov: en ren bredbandsfaktura och IT-8821 (M365).

Invarianter för varje mobilfall:
- **FV-A1.** `shouldSwitch` är `false`, `savingPerYear` är 0, `suggestedAnnualCost` och
  `suggestedSupplier` är `null`, `recommendationType` är `'no_action'`, och `planvalsgrind` är satt.
- **FV-A2.** Svaret bär ingen sekundär besparing, och `[secondary-override]` slår inte till.
- **FV-A3.** `lage.matt` är `false`, `lage.score` och `lage.etikett` är `null`, `lage.harByte` är `false`.
- **FV-A4.** `reasoning` börjar med `PLANVALS_MENING`, ordagrant. Har fakturan en avläst bredbandsdel
  följer exakt en mening till (se «Texterna»), annars ingen. Texten bär inget tal.
- **FV-A5.** Den lagrade raden bär inget bytestal och ingen besparing.
- **FV-A6.** Rummet byggt ur den lagrade raden (`berikaRader` → `byggRum`) visar raden utan byte, utan
  procent och utan poäng, och rummet har ingen samlad poäng.
- **FV-A7.** Mejlen byggda ur samma svar bär inget procenttal, ingen poäng och inget bytesbelopp. Kan en
  mejlbyggare inte nås som ren funktion skrivs det i testet, med skälet.
- **FV-A8.** Samma analys ger samma dom i varje yta: A3, A6 och A7 säger samma sak.

Motproven: bredbandsfakturan och IT-8821 har `shouldSwitch: true`, och deras tal är lika med facit.

Väntat rött mot a649404b: A1 (modellens nej under tröskeln når aldrig grinden, H1-1 och H1-4), A2 och
A3 (sekundärvägen ger byte och poäng, H1-3) och A8.

**Instrument B, rummets tillståndsmatris (`tests/rumsmatris.mjs`, RM-01 och framåt).** Rader genereras
över kategori (mobil, bredband, saas-productivity, el, loneadmin), väg (auto, monitoring, review_queue),
underlag (finns, saknas), lagrat byte (ja, nej) och ett till tre rader per rum. Invarianter på
`byggRum` och radernas texter:
- **RM-R1.** En mobilrad bär aldrig procent, poäng eller byte.
- **RM-R2.** Visar någon rad ett byte räknas den som prissatt, och domen nämner ett byte. Visar ingen rad
  ett byte gör domen det inte.
- **RM-R3.** Ett rum med minst en rad utan dom har ingen samlad poäng, berömmer inte priserna och säger
  varken «Allt är under kontroll» eller «Inget byte rekommenderas».
- **RM-R4.** Tal som står bredvid varandra går att addera: räknarna summerar till antalet rader.
- **RM-R5.** Ingen text säger emot radens tillstånd. «Vi sätter varken avstånd eller poäng» står bara där
  poängen och procenten saknas. Ett procenttal om mobilabonnemang står aldrig på en mobilrad (H1-2).

### Lagningen

Alla beslut är fattade. Byggaren verkställer dem.

- **L1. Grinden flyttas till slutet av `recommend()`**, utanför varje gren och omedelbart före returen.
  I dag sitter den inne i den deterministiska grenen och nås bara när modellen svarat ja och en
  primärkomponent finns. Den gäller varje kategori med deklarationen och sätter exakt fälten i FV-A1.
- **L2. Ingen sekundär besparing räknas när primärkategorin har deklarationen.** Raden i
  `api/test-invoice.mjs` som i dag lyder `extracted.prispastaendeSparrat ? null : computeSecondarySaving(…)`
  får planvalsgrinden som ett villkor till. Formen är FX-16:s: en faktura som inte får bära ett
  bytespåstående får det inte tillbaka genom sidokanalen. `[secondary-override]` kan då inte slå till.
- **L3. Rummet håller inne varje lagrat byte på en rad i en sådan kategori.** Grenen `kvar: 'bredband'`
  i `undanhallBytePaOvissNiva` tas bort, och `BYTE_BREDBANDSDELEN` i `src/lib/rumstext.js` med den.
- **L4. `bytesdelar` tas bort helt.** Rummet läser inte delarna längre, och en lagring som ingen yta
  frågar ska inte nå produktionen. Det gäller `lib/bytesdelar.js`, kolumnen `bytesdelar_json` i
  `scripts/migrate.mjs`, posten i `VALFRIA_KOLUMNER`, fältet i de fyra rumsläsningarna, anropet i
  handlern, BD-01..04, PG-03 och rummen med lagrade delar i renderingssonden. MS-13 skrivs om så att
  den kräver påståendet ovan för kombinerade rader. Sök `bytesdelar` i hela trädet. Noll träffar kvar.
- **L5. Spegelfallet rörs inte här.** Mobil som sekundär del på en bredbandsfaktura
  (`lib/secondary-savings.js`) är förexisterande och blir inte vanligare. Det är S6.
- **L6. KM-09.** Sjätte blicken sa att testet flyttades till en bredbandsfaktura på en premiss som inte
  håller. Läs av: bär en mobilfaktura någon modelltext alls efter L1? Skriv svaret i testets kommentar.

### Texterna

Regeln är LT-11:s. En mening säger bara det koden gör, och den låses ordagrant i sviten.

- `PLANVALS_MENING` står oförändrad.
- **Bredbandsmeningen**, ny, läggs efter `PLANVALS_MENING` när koden själv har läst en bredbandsdel på
  fakturan: «Bredbandet på samma faktura har vi inte prissatt i den här analysen.» Villkoret är samma
  avläsning som sekundärvägen använder för att hitta delen. Meningen lovar ingenting om framtiden.
- **Rummets mening för ett indraget lagrat byte** tappar sin sista mening. Den lovade att en ny analys
  räknar bredbandsdelen för sig, och det gör den inte längre. Kvar: «Analysen av fakturan räknade fram
  ett byte som kan vara räknat mot det billigaste publicerade abonnemanget, så vi visar det inte här.»

### Facit, sabotage och rendering

- **Facit ändras bara genom ett deltabevis** (metoden från 18 aug). Ett skript tillåter exakt ett delta:
  en fixtur med mobil som primär del, vars byte på a649404b kom ur den sekundära delen, går från
  prissatt till tystad. Allt annat stoppar skriptet. Talen före och efter skrivs i commiten och i `Nu`.
- **Sabotage som måste fälla**, vart och ett med `assert s.count(old) == 1` och med kontroll att
  beteendet ändrades:
  1. grinden flyttas tillbaka in i den deterministiska grenen;
  2. planvalsvillkoret tas bort ur L2;
  3. rummets strykning gäller bara rader med underlag;
  4. `radScore` utan spärren för ett indraget byte;
  5. bredbandsmeningen visas alltid, och i ett andra sabotage aldrig;
  6. deklarationen tas bort ur prisboken för mobil;
  7. deklarationen läggs på bredband (motprovet ska då falla).
- **Rendering i 390 och 1600 px**, med produktionsfunktionerna: fakturavyn för en kombinerad faktura och
  för 349-planen, rummet med en nyanalyserad kombinerad rad och med en gammal lagrad rad, och som motprov
  ett bredbandsrum med byte. Titta på bilderna.
- **Bibeln rättas i samma commit som koden.** I stycket «GRUNDARBESLUT 2026-11-04, stäng av vid källan»
  ersätts meningarna om `bytesdelar_json` och om bredbandsdelen (MS-13) med: «Fakturavägen räknar inget
  byte alls på en mobilfaktura, inte heller på bredbandsdelen av en kombinerad faktura (arkitektbeslut
  2026-11-11, FV-A1, FV-A2). Rummet visar inget lagrat mobilbyte (MS-08).» Sätt in de test-ID:n som
  faktiskt bär påståendet.

### Byggt 11 nov (utfall)

- Instrumenten var röda mot a649404b: FV-A1 131 fall, FV-A2 124, FV-A3 124, FV-A4 150, FV-A5 164, FV-A6 120,
  FV-A7 124, FV-A8 44; RM-R1 200 rum, RM-R3 60, RM-R6 100. Efter lagningen gröna.
- **Funnet i renderingen, lagat i samma PR:** fakturavyn sa «Vi hittar inget publikt pris att byta ned till»
  ovanför planvalsmeningen, analysmejlet «inget verifierat jämförelsepris» och svarsmejlet «inget verifierat
  pris att byta ned till». Nu ett besked i lägesregistret (`PLANVAL_BESKED`, rubrik `planval`) som vyn och båda
  mejlen läser (FV-A3, FV-A7, FV-A9, SA-01b). Svarsmejlets kort byggs nu av en exporterad funktion
  (`svarsKort`), så att instrumentet prövar kortet i stället för en spegel.
- **S3 (Q-7) byggd här:** sidrubriken «Ni betalar för mycket» står bara före ett resultat och över ett byte
  (FV-A10). Skäl: S1 gör resultat utan byte vanligare, och stoppregeln lägger då felet i PR:en.
- **Facit oförändrat** (334 fixturer, 24 prissatta): korpusen kör `recommend()` utan sekundärvägen, och
  mobilfixturernas modellsvar är nej, så deltabeviset behövdes inte.
- **L6:** KM-09:s premiss mätt med motprov: 8 abonnemang à 299 kr gav modellens text på a649404b och
  planvalsmeningen nu.
- **Sabotage:** femton riktningar. Två fällde noll först: S4 (radens poängspärr för ett inhållet byte, ett
  skydd bakom ett skydd, nu borttagen) och S13 (svarsmejlets kort var speglat i instrumentet; nu fäller det
  FV-A7).

### Sjunde linsen

Uppdraget är påståendet. Linsen ska leta efter en väg där en mobilfaktura ändå får ett byte, ett
procenttal eller en poäng i någon yta, efter en icke-mobil faktura som förlorat något mot main, efter
ett fel i facitdeltat och efter en mening som är falsk för något fall den visas för.

Blockerar linsen:
- på en väg där en mobilfaktura får ett tal: lägg fallet i instrument A eller B, se det bli rött, laga,
  och kör en lins till;
- på något annat som grenen infört: laga bara det;
- en andra gång i rad: eskalera till Fable med båda domarna innan nästa lagning (eskaleringsregeln);
- en tredje gång på samma form efter den här omläggningen: eskalera till Fable, och gå vidare med S2 och
  med förarbetet till S3–S6 medan passet går. Det förarbetet är läsning och mätning, aldrig
  kodändringar på grenen.

### Efter merge

Ingen migrering behövs, eftersom kolumnen är borttagen. Läs av driftsättningen på Vercel för
mergecommiten. Kör `diag-live` mot produktionen med en mobilfaktura (`lage.matt: false`, inget byte) och
en bredbandsfaktura som motprov. Starta sedan om grenen från main.

---

### Arkitektbeslut 12 nov (Fable 5.2, eskaleringsregeln, utlösare 4: två blockeringar i rad)

**Underlaget:** den åttonde blicken fällde «Därför räknar vi ingen besparing» under ett fynd på 898 kr (K-2), och
lagningen fälldes av den nionde under fyndet «Leverantören skrev in höjningen själv · 4 800 kr/år» (N-1). Samma
dom fann «Övriga tjänster (…) analyseras via Fortnox/Visma» på 72 av 84 kombinerade mobilfall, mot 12 på main (N-2).

**Beslutet: den minsta sanna meningen (regel 13), som en regel för hela planvalsytan.** Ett planvalsbesked bär två
saker: skälet (produkten är okänd, listpriserna skiljer sig) och den enda handling koden avstår från (jämförelsen mot
listpris). Tre former är förbjudna:
1. «säger inget / hävdar inget om ert pris, prisläge eller prisnivå»: ett påstående om allt annat på sidan, som varje
   fynd ur kundens egna rader gör falskt;
2. «räknar ingen besparing», «lägger aldrig fram en besparing»: falskt bredvid ett fynd i kronor, hur det än avgränsas;
3. varje mening om vad som händer med en del någon annanstans eller senare («analyseras via Fortnox/Visma»,
   «förrän vi vet»).

**Skälen mot de andra alternativen:** villkorad text dubblar ytan som ska prövas (varje gren kan vara falsk för en
fyndtyp ingen räknat upp, vilket är hur N-1 uppstod); bara rubriken tappar skälet (oförklarad tystnad); att dölja
beskedet när ett fynd finns tar bort det just när kunden undrar varför mobilpriset inte bedöms. «Vi jämför inte ert
pris mot listpriset» beskriver en kodväg som grinden stänger, och inget fynd i `lib/forensics.js` är en
listprisjämförelse, så inget fynd kan motsäga meningen.

**Ordalaget, verkställt:**
- `PLANVAL_BESKED.text` (och spegeln i `src/lib/diagnos.js`): «Produkterna i kategorin har olika listpris, och vi vet
  inte vilken produkt ni har. Därför jämför vi inte ert pris mot listpriset.»
- `diagnosMening` i planvalsläget (aktiveringsmejlet): «Vi har läst er faktura, men vi vet inte vilken produkt ni har,
  och produkterna i kategorin har olika listpris. Därför jämför vi inte ert pris mot listpriset.»
- `PLANVALS_MENING`: bisatsen «så vi räknar ingen besparing på dem» struken.
- `BREDBAND_EJ_PRISSATT`: «Bredbandet på samma faktura har vi inte jämfört mot listpris i den här analysen.»
- Rummets planvalsrad: «… så vi jämför inte priset mot listpriset.»
- N-2, fakturavyn och prompten som beordrar modellen att skriva meningen ordagrant: «Övriga tjänster (X kr/år) har vi
  inte jämfört mot listpris i den här analysen.»
- Byggarens tillägg under samma regel: rummets rad med obekräftad nivå sa «så vi säger inget om avståndet förrän vi vet
  vilken produkt ni har» (form 1 och 3). Nu «… och vi vet inte vilken produkt ni har, så vi jämför inte ert pris mot det.»

**Beviskraven:** varje mening låst ordagrant (FV-A13, PG, FV-A4); förbudsregexen över varje planvalstext med de
fällda texterna som motprov (FV-A13); fyndmatrisen, alla fem fyndtyper i `lib/forensics.js` × ren och kombinerad
mobilfaktura × modellens ja och nej, genom handlern till fakturavyn, analys-, svars- och aktiveringsmejlet och rummet,
och ingen fyndtext nämner listpris (FV-A12); grep på meningarna i `src/`, `lib/`, `api/` och prompten.

**Utanför S1, oförändrat:** N-3 (rummets «det billigaste publicerade priset» utan bindningstid) och rummets
`bevakat_avtal`-mening («vi säger inget om prisnivån», en monitoring-rad) är förexisterande och loggade.

### Arkitektbeslut 13 nov (Fable 5.2, eskaleringsregeln: tredje blockeringen i rad)

**Underlaget:** den tionde blicken (`ops/GRANSKNING-s1-tionde.md`) fällde lagningen av N-2 (O-1, infört). Meningen
«Övriga tjänster (X kr/år) har vi inte jämfört mot listpris i den här analysen» visades för varje kombinerad faktura
utan sekundär besparing. På en bredbandsfaktura med en mobildel hade `computeSecondarySaving` jämfört delen och
returnerat null, eftersom bruttot låg under 500 kr. Det är tredje gången samma form återkommer (K-2, N-1, O-1): en
förklarande mening beskriver en kodväg, men villkoret som visar den släpper igenom andra.

**Beslutet:**
1. **Bara tal, inget verb om vad vi gjort.** `secondarySaving == null` har minst sex orsaker: planval, valutaspärr,
   inget antal, ingen hastighet, brutto under 500 kr och annan kategori. Ingen mening om vad koden gjort är sann för
   alla sex.
   - Fakturavyn: «Kombinerad faktura. {Kategori}: {P} kr/år. Övrigt på fakturan: {X} kr/år.»; utan P och utan X
     stryks respektive led.
   - Prompten: «Övrigt på fakturan: {X} kr/år.». Påståendet att delen inte jämförts separat är struket, och
     instrumentet till modellen säger inte längre «analysen avser».
   - Mot att stryka meningen: då redovisas inte X kr/år av fakturan, och det är oförklarad tystnad.
   - Mot ett läge per fakturadel nu: det är rätt arkitektur, men ny mekanik ovanpå en PR som fällts tre gånger.
2. **Regeln skärps.** En mening som förklarar vad koden gjort eller avstått från med en fakturadel får bara visas av
   ett villkor som läser ett fält skrivet av just den kodvägen. `secondarySaving == null` och
   `potentialMixedCategories` är inte sådana fält; där fältet saknas skrivs bara tal. «jämfört mot listpris» och
   «jämför inte» får bara stå i planvalsgrindens egna konstanter och deras speglar (FV-A15).
3. **Som mekanik, i en egen PR med S6:** `computeSecondarySaving` ska returnera ett läge i stället för `null`, till
   exempel `besparing`, `jamford_under_troskel`, `ej_jamford_planval`, `ej_jamford_sparr` eller `ej_matbar`, och vyn och
   prompten ska slå upp text per läge ur registret. Spegelfallet är den första konsumenten som behöver skillnaden.
4. **I den här PR:en:**
   - W-1: förbudslistan vidgad till omvänd ordföljd och fler former, med den tionde linsens släppta meningar som
     motprov.
   - `oviss_niva` har fått ett ordagrant lås.
   - Linsens fall A går genom handlern (FV-A16).
   W-2 och W-3 kräver en renderingsharness i sviten. De loggas framåt och byggs i samma PR som läget per fakturadel.
5. **N-5 («203 % över listpris» på hela den kombinerade fakturan) är synligt i en rendering.** Enligt avgränsningen
   22 okt går det före annat arbete, i egen PR. S6 flyttas därför till direkt efter S1:s merge, med N-5 och läget per
   fakturadel. N-4 («så bevakar vi att den försvinner») stryks i en egen enradig PR i samma kö.

### Arkitektbeslut 13 nov, andra (Fable 5.2, fjärde blockeringen i rad)

**Underlaget:** den elfte blicken (`ops/GRANSKNING-s1-elfte.md`) fällde 193dd2d8 (P-1, infört). Etiketten «Övrigt på
fakturan» stod två gånger i samma vy med två olika tal. Prompten räknade resten ur den andra kategorins rader
(`secondaryComponentMonthly × 12`). Vyn räknade årskostnaden minus primärdelen och tilläggen. Beslutet 13 nov sa
«bara tal» men inte vilket tal, så det fanns två källor (regel 1).

**Beslutet: en enda summa, i den här PR:en. S1 delas inte.**
- **Resten är `restAnnual`:** «Ni betalar idag» minus P, räknat ur exakt de två tal fakturavyn visar. Då är P + resten =
  «Ni betalar idag» per konstruktion, också med tilläggsrader, i EUR och med hårdvara. Fable angav `recommend.js` som
  plats. Byggaren räknar summan i `api/test-invoice.mjs`, eftersom «Ni betalar idag» hårdvarujusteras där, efter
  `recommend()`; invarianten är beslutets kärna, inte platsen.
- **Fakturavyn:** «Kombinerad faktura. {Kategori}: {P} kr/år. Resten av fakturan: {R} kr/år.» Vyn läser inte längre
  `nonPrimaryAnnual`, som behåller sin definition.
- **Prompten:** utan sekundär besparing beordrar den bara «Kombinerad faktura. {Kategori}: {P} kr/år.» Raden
  «Sekundär komponent (…): X kr/år» står inte i den grenen. Modellen har då inget tal för resten att citera
  (attribueringslåsets läxa: kod skriver talet).
- **Mot att bara ha en källa:** modellen bär då fortfarande ett tal som koden redan visar.
- **Mot två etiketter:** två tal med två etiketter går inte att addera (helhetskravet), och «kr+» är ett golv som
  kunden inte kan räkna hem.
- **Mot att dela S1:** «Kombinerad faktura.» utan P tar bort jämförelsebasen som main visar för icke-mobila fakturor.
- **Avläst:** grenen med sekundär besparing har samma tal i prompten och i vyn (5 388 kr/år på motprovet).

**Till S6, loggat:**
- Läget per fakturadel.
- Fel P när regexen missar en rad. Då är resten 0 och stryks.
- Promptens KRITISKT-instruktion förutsätter att mobilen är primär.
- Vakterna som beteendeprov (P-2: SA, SC och SE är verbformer som bara ett läge fångar).

**Byggregeln (gäller från 13 nov):** När samma PR fällts två varv i rad på en förklarande mening som PR:en själv
skrivit får lagningen bara stryka text eller ersätta den med tal som är en differens av två tal ytan redan visar.
Varje ny förklaring byggs i en egen PR, med ett läge som skrivs av kodvägen den beskriver. Skälet: K-2, N-1, O-1 och
P-1 var alla nya meningar i en lagning. Regel 13 sa detta efter tre varv, men bara om larmtext. Stoppregeln ändras
inte: [KUND] blockerar.

### Byggregeln tillämpad 13–14 nov (femte blockeringen)

Den tolfte blicken (`ops/GRANSKNING-s1-tolfte.md`) fällde 03fdefa7 (X-1, infört). Resten räknades som «Ni betalar
idag» − P. Men «Ni betalar idag» är fel när en avbetalning typad `hardware` dras av, fast den aldrig ingick i
årskostnaden (`agents/test-invoice/extract.js:883`, `lib/hardware-installments.js:55`). Resten blev då 2 028 kr där
den sanna är 3 228. Byggarens avvikelse från Fables plats (summan räknad efter hårdvarujusteringen) förde in felet.

Byggregeln avgör lagningen utan nytt Fable-pass. Lagningen får bara stryka text eller ersätta den med en differens av
två tal ytan redan visar, och inget par av tal i vyn ger rätt rest när «Ni betalar idag» själv är fel. Därför stryks
resten och `restAnnual`. Fakturavyn skriver «Kombinerad faktura. {Kategori}: {P} kr/år.», och prompten bär redan bara
P. Felet i hårdvarujusteringen fanns före S1, syns för kund och byggs i en egen PR direkt efter S1:s merge.

### Byggregeln tillämpad 14 nov (sjätte blockeringen)

Den trettonde blicken (`ops/GRANSKNING-s1-trettonde.md`) fällde 26375dfa på Y-1, ett [KUND] som S1 gjort vanligare.
Primärdelens tal P räknas som om radbeloppen gällde en månad, så en kvartals- eller årsfaktura med mobil som primär
del fick ett P som var 3 respektive 12 gånger för stort, större än hela fakturan. På main stoppade sanitetsvakten den
uppblåsta mobilbesparingen, fakturan gick till granskning och P visades aldrig. Med planvalsgrinden går fakturan
`auto`, och P nådde vyn. Byggregeln avgör lagningen: P stryks på en planvalsfaktura, som redan bär planvalsbeskedet.
Felet i P för andra kategorier fanns före S1 och hör till S6 (läge per fakturadel). FV-A4:s enstaka fel 14 nov gick
inte att återskapa i 21 körningar av filen och 7 av hela sviten (den trettonde linsen), och testet har tänder.

### Byggregeln tillämpad 17 nov (sjunde blockeringen)

Den fjortonde blicken (`ops/GRANSKNING-s1-fjortonde.md`) fällde dbfca75a på Z-2, ett [KUND] som S1 gjort vanligare.
Rummet skrev på en mobilrad «Ni betalar {perEnhet} kr per abonnemang/år», där perEnhet är radens hela årskostnad
delad med antalet abonnemang (`lib/prisunderlag.js:58`). På en kombinerad faktura bär talet bredbandets och
molnväxelns kostnad: 10 abonnemang för 10 470 kr och bredband för 2 097 kr per kvartal gav 5 027 kr, där mobildelen
är 4 188. Felet fanns på main för månadsfakturor; planvalsgrinden släpper kvartals- och årsfakturorna `auto`, som
main höll i granskning (avläst 17 nov genom båda handlerna: Q1 och Q3 `review_queue` på main 703dbb34, `auto` på
grenen).

**Fable kunde inte anropas** (kontots kvot för modellen slut, 17 nov). Underlaget som skickades: S6:s beslut
«har fakturan en sekundär del visar underlaget inget tal per abonnemang, om inte raden lagrar mobildelens egen
kostnad», grundarbeslutet 22 okt «visar neutralt vad kunden betalar», och tre alternativ: (A) inget underlag på en
rad i en planvalskategori, (B) handlerns regexar på `line_items_json` avgör om en sekundär del finns, (C) talet
visas bara när uppdelningen bevisar en enda löpande rad. Beslutet följer av två skrivna regler utan nytt
avvägande, och därför fattas det här:
- S6:s villkor kräver att raden lagrar mobildelens egen kostnad. Avläst i `storeAnalysis`: ingen kolumn bär den,
  och ingen bär en flagga för en kombinerad faktura. Villkoret är alltså aldrig uppfyllt för en lagrad rad i dag.
- B och C är nya läsvägar. Byggregeln tillåter bara strykning i en lagning efter två fällda varv i rad.

Därför A: `underlagForRad` ger inget underlag i en kategori med `bytesmalMotKategorigolv` (samma deklaration som
planvalsgrinden). Raden skriver planvalsmeningen utan tal och behåller årskostnaden; poängen, räknarna och den
samlade poängen är oförändrade (utanDom stoppar den samlade poängen, `arPrissatt` är false i båda fallen).
Grundarbeslutet 22 okt skrivs om i CLAUDE.md i samma commit: i en planvalskategori är ett tal per abonnemang inte ett
faktum om fakturan. Ett tal per abonnemang kommer tillbaka i S6, med mobildelens egen kostnad lagrad och ett läge
som skrivs av kodvägen den beskriver. Prövas av RM-R8, FV-A19, MS-01, MS-03, MS-04, MS-08 och
`scripts/screenshot-mobilscore.mjs`.

Samma commit lagar den fjortonde blickens två [VAKT]: renderingssonden fäller ett tal efter «Kombinerad faktura.»
med eller utan etikett (Z-1), och FV-A18:s årsfall är den trettonde linsens Q3 med fem abonnemang (Z-3).

### Regel 13 tillämpad 18 nov (åttonde blockeringen)

Den femtonde blicken (`ops/GRANSKNING-s1-femtonde.md`) fällde f1f17f60 på Å-1: fyndkortet «Hårdvaruavbetalning på en
löpande rad · 1 347 kr · engångsbelopp» och rummets «Vi fångade – kr/år» på en kombinerad mobilfaktura per kvartal.
Formen finns på main för månads- och årsfakturor; kvartalsfakturan höll main i granskning.

Y-1, Z-2 och Å-1 har samma rot, och den sitter i S1:s egen mekanik. Planvalsgrinden nollar mobilbytet, och det bytet
var just det tal sanitetsvakten i api/test-invoice.mjs prövade på main. När det försvann hade vakten inget att fälla,
och fakturor som main höll i granskning gick `auto`. Varje förexisterande fel på dem blev då vanligare, ett nytt fynd
per granskningsvarv. Att stryka nästa text hade inte stängt klassen. Bibelns regel 13 gör det: en ny prövning läggs
ovanpå mains, aldrig i stället för den, så länge mains tal bär något den nya inte prövar.

Fable kunde inte anropas (kvoten slut, 17 och 18 nov); underlaget står överst i «Nu». Valet mellan alternativen
avgjordes genom mätning, inte bedömning. Genom mains och grenens handler gick 18 av 266 fall `auto` på grenen och till
granskning på main, alla kombinerade mobilfakturor, och fyra av dem faktureras per månad. En regel på period (C2) hade
alltså inte återgett mains mängd. Verkställt är C1:
- Grinden bär det ogrindade bytet (beslut, belopp och mål) under en symbolnyckel, som följer med varje spridning och
  aldrig serialiseras (OG-01).
- Sanitetsvakten prövar det bytet på en planvalsfaktura, efter samma två finansiella grindar som main (mål lägre än
  årskostnaden, positiv besparing). Fälls det går fakturan till granskning med mains skäl och texter.
- Mätt efteråt: 266 av 266 fall har mains route, och de 238 `auto`-fallen är oförändrade mot f1f17f60 i varje fält.
  I de 18 återförda fallen är svaret, raden, läget, mejlen och rummets kort identiska med mains (rummet bär därutöver
  c1:s fält `ovissa`).
- Den första finansiella grinden har tänder: utan den går sex fall till granskning som main släpper `auto`, bland dem
  den trettonde linsens Q2, som nu är motprov i FV-A20.

Strykningarna av P (Y-1) och talet per abonnemang (Z-2) står kvar: de gäller planvalsfakturor som också main släpper
`auto`.

**Den sextonde blicken (18 nov) fällde lagningen på Ö-1**, ett fel i återgivningen av mains väg. Mellan `recommend()`
och sanitetsvakten ändrar main bytet på tre ställen, och lagningen återgav två: de två finansiella grindarna, men inte
valutagrinden. Valutagrinden river bytet när kursen inte är färsk, men dess spridning kopierade symbolen, så vakten
prövade ett byte som main aldrig prövar. En mobilfaktura i EUR eller USD med en kurs som inte är färsk gick då till
granskning där main analyserar den (16 av linsens 44 fall, och 3 av 4 med en sex dygn gammal kurs). Lagat: valutagrinden
river också det ogrindade bytet. Mätt efteråt med linsens instrument: 472 av 472 fall (linsens 266, 44, 150, 4 och 8)
har mains route, och `auto`-fallen är oförändrade mot a3a6e83f. Ö-2 [VAKT]: mains andra finansiella grind har nu ett
fall i FV-A20 (en negativ besparing, linsens E·neg). Läxan står i regel 13 redan: återge mains väg steg för steg, och
räkna stegen innan återgivningen kallas trogen; här var de tre.

**Den sjuttonde blicken (18 nov) fällde lagningen på Ä-1**, ett steg till som återgivningen saknade. Mains andra
finansiella grind är `prim + sek <= 0`, och main räknar den sekundära (bredbandets) besparingen också på en
mobilfaktura; grenen räknar bort den (FV-A2), och kopian prövade bara primärdelen. En kombinerad mobilfaktura där
modellen svarar ja med en negativ besparing och bredbandsraden bär sin hastighet gick då `auto`, där main håller den
(7 av linsens 27 fall). Den sextonde domens förklaring av E-fallen («sek=0 när primärdelen saknas») var fel: sek var 0
för att radtexten saknade «Mbit». Lagat: kopian räknar mains sekundära besparing, bara för granskningsbeslutet. Mätt
efteråt: 512 av 512 fall (linsernas 266, 44, 150, 4, 8, 27 och FV:s 13) har mains route, och `auto`-fallen är
oförändrade mot 37997d49. Stegen mellan `recommend()` och vakten på main är nu fyra och alla återgivna: valutagrinden,
sekundärvägen med dess överskrivning (som med modellens nej och en sekundär besparing ger ett byte med besparingen 0,
alltså 0 % och `auto` på båda; linsens `M·nej-…`), och de två finansiella grindarna. Å-1 är därmed förexisterande och inte vanligare; det syns för kund i dag på main och byggs i en egen PR direkt
efter S1:s merge (avgränsningen 22 okt). Å-2 [VAKT] är lagad i samma commit: renderingssonden läser stycket som bär
«Kombinerad faktura.» ur DOM:en och kräver att det inte säger något mer på en planvalsfaktura.

## S2 · Kundsynlighetssvepet

Ingen PR. Svepet läser av, med produktionsfunktionerna och en rendering per yta, om varje loggat
förexisterande [KUND] syns för en kund i dag. Det får göras medan S1:s lins rullar, eftersom det inte
ändrar någon spårad fil. Utfallet skrivs in här i planen efter att linsen lämnat sin dom.

| Fynd | Yta | Syns i dag? | Går till |
|---|---|---|---|
| Q-7 · rubriken «Ni betalar för mycket» utan villkor | fakturavyn | ja | byggd i S1 (9c2991d1) |
| C1-4 · «X % mer» räknat som andel av kundens pris | rummets bytesrad | ja, avläst på main: bredbandsbyte 699 → 319 kr/mån ger «54% mer», rätt tal (a−s)/s är 119 | S4 |
| K-5 · fryst golv bredvid dagens bokdatum | rummets bytesrad | läses av | S4 |
| LA-K1 · prishöjning visad som «Potentiell besparing» | briefingsidan | bara för beviljat premium; läses av | S5 |
| Spegelfallet · mobil som sekundär del räknas mot golvet | fakturavyn, mejlen | ja, avläst på main e5733f3a: bredbandsfaktura med «Jobbmobil XL (5 st)» 1 745 kr/mån gav `seatCount 1` och 17 712 kr/år brutto | S6, direkt efter S1 |
| «Per abonnemang» med bredbandets kostnad inräknad | rummets underlag | läses av | S6 |
| C1-3-resten · briefingen och dörren räknar mobilens avstånd | briefingen, dörren | ja: briefen sa «Räknat mot verifierat publikt listpris» om ett lagrat mobilbyte, dörren «Måttstocken vi väger mobilfakturor mot» | byggd i S1 (822e9d43, LB-03, DI-30) |
| F1-5, G1-4, G1-5 | rummet | läses av ur domfilerna | svepet avgör |
| H1-6 · en poäng mot billigaste planen lagras | lagringen | läses av: läser någon yta fältet? | svepet avgör |
| `api/send-analysis.mjs` svarar 400 på ett granskningssvar | mejlet | inte mätt | svepet avgör |
| Rummets bredbandsrad «Prissatta 0» (22 okt, syntetisk rad) | rummet | läses av mot en riktig rad | svepet avgör |

**Ordningen efter S1, avgjord av svepet 11 nov:** S6 (spegelfallet, en falsk besparing på 17 712 kr/år på
en bredbandsfaktura) före S4 (C1-4, fel procent i rätt riktning), sedan S5, S7, S8, S9. Kvar att läsa av:
K-5, LA-K1 (premiumkretsen i produktion, kräver en Actions-sond), F1-5, G1-4, G1-5, H1-6, send-analysis
400 på ett granskningssvar och rummets bredbandsrad.

Regeln: ett fel som en våg 1-kund kan möta i dag får en egen PR före S9, i ordning efter hur många
som möter det (fakturavyn, mejlen, rummet, briefingen, dörren). Ett fel som ingen yta visar står kvar
loggat och byggs efter S9. «Syns inte» är en avläsning med motprov, aldrig en bedömning.

## S3 · Fakturavyns rubrik följer läget (Q-7)

- **Påståendet:** rubriken ovanför ett resultat är en funktion av lägeskoden som API:t skickar. Den starka
  rubriken kräver ett visat byte.
- **Beslut:** ytan slår upp rubriken per kod, som rummet gör (lägesregistret dikterar). Före ett resultat
  får säljrubriken stå. En faktura till listpris, en faktura i granskning och en omätt faktura får aldrig
  «Ni betalar för mycket».
- **Bevis:** ett test som går igenom varje lägeskod och kräver en rubrik utan påstående läget inte bär.
  Rendering i 390 och 1600 px för listpris, granskning och byte (motprovet behåller den starka rubriken).
- **Lins:** Grinden kräver ingen för en ren `src`-ändring. Regel 8 är kontrollen.

## S4 · Rummets bytesrad (C1-4 och K-5)

- **Påståendet:** «X % mer» är (kundens pris − jämförelsepriset) ÷ jämförelsepriset, och ett lagrat golv
  visas med sitt analysdatum.
- **Beslut C1-4:** en funktion i lägesregistret äger talet. Sök MENINGEN, inte funktionen: rummet,
  fakturavyn, mejlen och briefingen. Varje ställe som skriver ett procenttal med ordet «mer» eller «över»
  läser samma funktion.
- **Beslut K-5:** raden visar det lagrade golvet med analysens datum («Samma nivå kostade vid analysen ·
  analyserad <datum>»). Golvet räknas inte om vid läsning. Fem granskningsvarv på c1 visade att en
  omräkning i efterhand säger fel.
- **Bevis:** grundarens exempel ger 30 %, inte 23 %. Sabotage: formeln tillbaka, och datumet bytt mot
  bokens. Rendering i 390 och 1600 px.

## S5 · c2, prislarmet på briefingsidan (LA-K1)

- **Påståendet:** en briefingrad som kommer ur ett prislarm visas som ett prislarm. Månadsbriefen är
  oförändrad.
- **Beslut:** bygget gjordes 5–9 nov och förlorades med containern. Det byggs om efter samma ritning:
  `lib/briefingslag.js` (`LARM_PREFIX`, `larmPeriod`, `briefingSlag`, `briefingManad`, `larmBriefingRad`
  med `totalSavingPotential: 0`, `briefingSvar`), läget `larm` i `src/lib/briefinglage.js`, omslaget
  «Prislarm» och etiketten «Prisändring» i `src/pages/Briefing/index.js`. Mätvärdesrutan visas bara när
  ett värde finns. Båda larmvägarna (`api/cron/run-price-alerts.mjs`, `scripts/notify-price-changes.mjs`)
  skriver samma rad genom samma funktion.
- **Bevis:** LB-01..04, renderingssond med motprov (månadsbriefen ser ut som förut). Sabotaget där
  endpointen skriver över summan måste fälla. Det fällde först noll förra gången.

## S6 · Mobil i blandade fakturor

- **Påståendet:** ingen väg räknar ett mobilbyte mot det billigaste abonnemanget, och inget tal «per
  abonnemang» bär en annan tjänsts kostnad.
- **Beslut, spegelfallet:** `lib/secondary-savings.js` räknar ingen sekundär del i en kategori med
  `bytesmalMotKategorigolv`. Samma deklaration, samma grind (regel 1). De 30 fixturerna flyttas genom ett
  deltabevis: bara den sekundära mobildelen försvinner, och bredbandets tal står orörda.
- **Beslut, «per abonnemang»:** har fakturan en sekundär del visar underlaget inget tal per abonnemang,
  om inte raden lagrar mobildelens egen kostnad. Läs av vad raden lagrar innan valet görs.
- **Bevis:** instrument A får fallen. Rendering av en kombinerad rad.

## S7 · Avtalstexten och integritetstexten

Avläst 11 nov: `/villkor` lovar ombudskap, fullmakt genom BankID, 24 timmars ångerrätt efter signering,
firmateckningskontroll och ansvar för en missad uppsägning. `/integritet` lovar att allt raderas inom 24
timmar vid avslut. Ingen kod gör något av detta, och analyser arkiveras utan att raderas (grundarbeslut
11 sep). Uppladdningsformuläret binder varje besökare till villkoren.

- **Påståendet:** varje mening i villkoren och integritetstexten beskriver något systemet gör i dag.
- **Golvet (regel 9, inte förhandlingsbart):** texten lovar ingen mekanik som saknas och tar inte betalt
  för något som inte kan beläggas.
- **Beslut:**
  1. Modellen är strikt förberedande (grundarorder 24 sep). Kunden signerar och säger upp själv. Arvo
     levererar analysen, underlaget och påminnelserna. Ombudskap, fullmakt, BankID-signering, ångerfrist,
     firmateckningskontroll och ansvaret för en missad uppsägning stryks.
  2. Besparingsavgiften: texten säger att den inte tas ut i dag. Avgiften förutsätter ett byte som Arvo
     utfört, och Arvo utför inga byten. När den tjänsten öppnar gäller nya villkor som kunden godkänner
     då. Skälet är golvet: arvodets utlösare saknar mekanism i en förberedande modell.
  3. Integritetstexten beskriver det som lagras och det som händer vid avslut. Varje påstående läses av
     mot koden först, också «Faktura-PDF lagras aldrig» (kön `ingest_jobs` bär PDF:er tills de betats av).
  4. Ett löfte om borttagning kräver en mekanism. Den byggs först: ett skript och ett arbetsflöde i
     miljön `produktion` som avidentifierar en kunds rader, med adressen som `sha256:<hex>`, torrkörning
     som förval och anonymiserade prispunkter orörda. Texten lovar sedan exakt det skriptet gör.
  5. Undantaget `AVTALSTEXT` i KM-05 tas bort, så att skanningen läser villkoren som varje annan kundyta.
- **Två PR:er:** mekanismen först, texterna sedan.
- **Lins:** en lins på texterna, med uppdraget «hitta ett löfte utan mekanik».

## S8 · Live-verifieringen (LANSERING punkt 4)

Allt körs mot produktionen efter att S1–S7 är mergade, genom arbetsflöden på main:
1. `probe-larmacceptans` DEL G (golvet live).
2. Kedjan som en ny kund: ett mejl till en rumsadress med en mobilfaktura, en kombinerad faktura, en
   M365-faktura, en bredbandsfaktura och en faktura i en tyst kategori. Läs av att varje analys lagras,
   att svarsmejlet levereras och att rummet visar varje rad (`probe-rumsadress`, `probe-rumsintag`,
   `probe-kvitto`).
3. Rummet och fakturavyn live i 390 och 1600 px, som en ny besökare ser dem.
4. Premiumkedjan på testytan: en beviljad testidentitet får brief och larm, och en obeviljad får inget
   (motprovet).
5. Larmen når en människa: senaste `[Review Queue]`-notisens status hos Resend.
6. Vilken värd serverar `arvoflow.se`, och är gh-pages-kopian (`arvo-flow.github.io/flow`) nåbar och
   inaktuell? Är den det är den en kundyta med gamla löften. Den ska då följa main automatiskt eller
   stängas.

## S9 · Våg 1-grinden

Grinden är grön när varje rad är avläst, med kommando och motprov:

| # | Krav |
|---|---|
| G1 | S1–S7 är mergade genom Grinden, och varje merge är avläst som driftsatt |
| G2 | S8 punkt 1–4 är gröna |
| G3 | Inget förexisterande [KUND] som en våg 1-kund kan möta står öppet (S2:s tabell) |
| G4 | Villkoren och integritetstexten skannas av KM-05 utan undantag |
| G5 | Granskningskön och offertförfrågningarna når en inkorg som finns (S8 punkt 5) |
| G6 | De nattliga jobben på main är gröna, eller klassade RÄTT RÖTT med grundarens åtgärd skriven |
| G7 | gh-pages-kopian följer main eller är stängd (S8 punkt 6) |

När grinden är grön skriver byggaren en rapport och ändrar `Nu` till «Våg 1 är öppen».

---

## Grundarens åtgärder

Det här kan inte göras härifrån. Inget av det stoppar bygget. G5 och G7 kan kräva det.

0. **Anthropic-saldot:** påfyllt av grundaren i december. Krediterna för Fable tog slut 22 dec, så eskaleringsregeln kan inte
   användas; underlagen ligger i «Nu». Slå gärna på automatisk påfyllning: platform.claude.com → Organization settings →
   Billing.
1. **`ARVO_ALERT_EMAIL` i Vercel** ska peka på en inkorg som finns. Mätt 29 sep: `arvoflow.se` har ingen
   MX-post, så varje notis till `team@arvoflow.se` studsade. Dagens läge läses av i S8.
2. **En kontaktadress som tar emot mejl**, för integritetstexten och villkoren (samma rot som punkt 1).
3. **`CRON_SECRET` som GitHub-hemlighet**, om den fortfarande saknas. Läses av i S8.
4. **gh-pages-kopian**, om S8 visar att den är nåbar och inaktuell.
5. **Bjuda in de fem kunderna** och bevilja premium (`bevilja-premium`) när grinden är grön.
6. **«Allow auto-merge» i repots inställningar** (Settings → General → Pull Requests), om PR:erna ska mergas av GitHub
   när Grinden är grön. Avläst 18 nov: GitHub nekade auto-merge på PR #89 med «Auto-merge is not enabled for this
   repository». Stoppar inget: byggaren mergar själv när Grindens fyra kontroller är gröna (CTO-mandatet, punkt 3).
7. **Regeln `main-2` i repots inställningar** (Settings → Rules → Rulesets) kräver fortfarande en godkänd review, avläst 22 dec,
   trots grundarordern 11 nov. Mergarna går igenom för att kontot får gå förbi regeln. Sätt «Required approvals» till 0 så
   att inställningen säger samma sak som ordern. De fyra kontrollerna i samma regel ska vara kvar, och «Skärmen» läggs till
   (den femte sedan 23 dec). Till dess läser agenten av den själv före varje merge.

## Till arkitekten

Grundarorder 11 nov: Fable kopplas in vid de tre frysta kontrollpunkterna (efter våg 1, sömdesignen för
`api/test-invoice.mjs`, en olöslig konflikt mot bibeln) och enligt eskaleringsregeln (`CLAUDE.md` överst,
`ops/BYGGARRUTIN.md` avsnitt 1). Här står frågor som väntar på en kontrollpunkt. A-2 är kontrollpunkt 2,
A-3 och A-4 hör till kontrollpunkt 1, och A-1 tas upp där.

- **A-1 · Bibeln är 2 975 rader** och läses in i varje tur. En kärna med regler, och historiken flyttad
  till `ops/`, sparar tokens och gör reglerna lättare att följa. Två tester läser bibeln ordagrant
  (PV-18 och RG-BIB).
- **A-2 · Kombinerade fakturor som två prissatta delar** (C1-3, rad-först fas 2–3, sömmen i
  `api/test-invoice.mjs`). Den första riktiga kombinerade fakturan i våg 1 lyfter punkten först i kön.
- **A-3 · Arvodets utlösare i en förberedande modell.** Affärsmodellens fråga. Tas vid kontrollpunkten
  efter våg 1, med verklig kunddata.
- **A-4 · Den frysta kontrollpunkten efter våg 1** (LANSERING, rollfördelningen).
