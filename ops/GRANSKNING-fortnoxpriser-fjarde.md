commits: 7bbefe38180abda822a10a31f4a05b0f45e03807
dom: BLOCKERAR

# Fjärde blicken på Fortnox-priserna (PR #95, 7bbefe38)

Prövat påstående: «T-1, T-2 och T-3 är stängda, och `git diff fa9ef94e 7bbefe38` ger inget rum en osann mening eller ett
tappat fynd som det inte hade på main.» T-1 och T-2 är stängda i de fall tredje blicken körde. T-3 är inte det: den nya
meningen är falsk i ett annat fall. Den nya regeln räknar också kreditnotor som omätta kostnader.

Alla rum är byggda med trädets egen kod (motorn → `berikaRader` → `byggRum`) och renderade i trädets eget bygge, på main
(29930eb0), fa9ef94e och 7bbefe38, vid 390 och 1600 px.

## [KUND] som blockerar

### U-1 · «finns ett billigare alternativ till publikt listpris» är falskt för en kund med rabatt. Infört i 7bbefe38.

Motorerna för Microsoft, Adobe och Spiris jämför listpris med listpris och läser aldrig vad kunden betalar. Kortet säger
därför «listprisskillnad». Domen säger nu «billigare» om samma kort.

| Faktura | Kunden betalar | Alternativets listpris | Kort |
|---|---|---|---|
| Spiris Skala, kampanj 50 % (genom `recommend()`) | 274,50 kr/mån | Driva 349 | ja |
| Spiris Växa, 30 % rabatt | 524,30 kr/mån | Skala 549 | ja |
| Microsoft 365 E3, 10 användare | 200 kr/anv | Business Premium 210,29 | ja |
| Adobe team, 5 licenser | 350 kr/lic | Single App 381 | ja |

- 7bbefe38: «Men för 1 avtal finns ett billigare alternativ till publikt listpris.» Alternativet är dyrare i alla fyra fallen.
- I Microsoft-rummet står meningen direkt efter «Era priser står sig mot verifierat listpris», poäng 96.
- main, samma fall: «1 avtal ligger på en högre nivå än den under — listprisskillnaden står i kortet ovan». Sant.
- fa9ef94e, samma fall: «finns ett lägre listpris». Sant för Microsoft, Adobe och Spiris. T-3 gällde lönekortet.
- Motprov: vid fullt listpris är meningen sann för alla tre, och för lönekortet, som läser kundens eget pris.

Det är en mening för två sorters jämförelse. Lönekortet jämför kundens pris, de tre andra gör det inte. Varje ord som
ställer alternativet mot kundens pris («billigare», «lägre än ni betalar») blir falskt för någon av dem.

### U-2 · En kreditnota tar bort rummets dom. Infört i 7bbefe38.

`watched.length > 0` räknar varje triagerad rad, inte bara dem som väntar på granskning. Kreditnotan är en av dem.

| Rum: Microsoft 365, 20 användare, 160 % över listpris, plus en kreditnota | Dom | Poäng |
|---|---|---|
| main | «Ni betalar mer än verifierat listpris» | 15 |
| fa9ef94e | «Ni betalar mer än verifierat listpris» | 15 |
| 7bbefe38 | «Vi kan inte bedöma allt ni betalar mot listpris än … hävdar ingenting om er samlade prisnivå» | ingen |

Meningen är falsk: rummets enda kostnad är bedömd. Kreditkortet i samma rum säger «ingen kostnad att prissätta … Vi räknar
den aldrig som en kostnad.» Domen över listpris är ett tappat fynd mot main; talet står kvar på raden. Kreditnotan prissätts
aldrig, så «än» infrias inte, och rummet får aldrig en poäng så länge den ligger kvar.
Vid exakt listpris plus kreditnota: main 88, 7bbefe38 ingen poäng och samma falska mening.

Beslutet i KORPLAN är «en faktura i granskning räknas också som omätt». En kreditnota är inte det. Beslutet i övrigt är inte
prövat. Reglerad nätavgift (`natavgift`) stoppar också poängen. Där är meningen sann, men «än» lovar en jämförelse som
kortet säger inte finns.

### U-3 · Samma kort visas två gånger när rummet fylls på. Förexisterande, vanligare genom 7bbefe38.

Korten renderas med `key={f.title}` (`src/pages/Portfolio/index.js:989`). Två löneleverantörer ger samma rubrik,
«Lönehantering → Fortnox Lön», och det gör också två Adobe- eller E3-leverantörer. Rummet läses om var fjärde sekund medan
fakturor analyseras, och då blir ett gammalt kort kvar på sidan.

| Rum som fylls på med ett Adobe-kort | main | fa9ef94e | 7bbefe38 |
|---|---|---|---|
| E3, E5, Adobe och två lönekort | 3 kort, domen 3 | 3 kort, domen 3 | **7 kort, domen 6** (lönekortet på 25 944 kr två gånger) |

- Felet finns på main när två av de tre första korten delar rubrik (två lönekort plus E3: 4 kort, domen 3, i alla tre träden).
- Nytt i 7bbefe38: gränsen på tre är borta, så kort fyra och nedåt kan dubbleras. Mekanismen ligger alltså i diffen.
- Motprov: olika rubriker ger rätt antal i alla tre träden, och ett rum som laddas färdigt visar rätt (åtta kort, domen 8).

## [VAKT], blockerar inte

- **V-1 · Aviseringen läses fortfarande på fel grund.** `från\s+\d` matchar ett antal. «35 kr/mån … (29 kr från 10 anställda)»,
  «(29 kr från 3 anställda)» och «(29 kr/mån från 25 anställda)» ger GRÖNT på ett höjt pris. Rött på main, grönt på fa9ef94e.
  Tredje blickens tre fall är stängda. «från och med» och «f.o.m.» ger rött, som en människa läser.
- **V-2 · LR-10 låser inte «varje kort».** Ett tak på fyra kort (`.slice(0, 4)` i `rumLage`) fäller 0 tester.
- **V-3 · Ordningen för ett kort utan belopp är olåst.** Adobe utan antal först i stället för sist fäller 0 tester.
- **V-4 · Orden i nivåmeningen är olåsta i sviten.** «ett lägre listpris» tillbaka fäller 0 tester; bara sonderna läser orden.
- **V-5 · Rubriken i det omätta läget är olåst**, och grenen «kunde inte mätas» nås inte längre av ett rum med rader. Att alltid
  ta den fäller 0 tester. Kommentaren om `ovissa` i Portfolio (rad 685) beskriver den gamla regeln.

## Prövat utan fynd

- **Sviten:** tests 2781, fail 0, cancelled 0 (fyra delar, några räknas dubbelt).
- **Egna sabotage:** 15, varav 11 fällde (LR-07, LR-10, RS-10, NV-04, DL-11, MS-09 till MS-12, RM-R3). De fyra andra är V-2 till V-5.
- **Rum:** byte plus omätta rader, fynd plus omätt rad, mätt över listpris plus granskning, två mätta rader, T-1-rummet. Räknare,
  chip, poängkort, h1, dom och kort säger samma sak. Rum med enbart granskning och tomt rum visar det tomma kontoret, som på main.
- **Åtta kort, ett utan belopp:** ingen sidoskroll vid 390 eller 1600 px, inga sidfel, störst först och Adobe utan antal sist.
  Bilderna är lästa. Vid 390 px börjar domen 3 107 px ner.
- **Andra konsumenter:** `lage`, `ovissa`, `berom`, `nivaer` och rummets poäng läses bara av `api/invoice-history.mjs`, Portfolio och
  sonderna. Mejl, brief, aktivering och admin läser dem inte (grep).
- **Sonder i eget bygge:** loneadmin, mobilscore, rattstorlek, registret, intag, hardvara, prisbesked och tystnaden gröna (tystnaden
  med maskinens egen webbläsare i stället för sin hårdkodade sökväg).
- **T-1-rummet, anmärkning:** main sa «348 % över lägsta pris» på löneraden. Nu säger varken raden, domen eller ett kort att
  kunden ligger över Fortnox listpris. Det infördes i fa9ef94e och är oförändrat här. Tystnaden är inte osann.
- **Kända punkter i arbetsordern, en är vanligare genom diffen:** «Vi vaktar era avtal» (löftessaneringen del 2) är nu h1 och rubrik
  i varje rum med en triagerad rad, till exempel Microsoft till listpris plus en kreditnota eller en nätavgift. Main och
  fa9ef94e sa där «Allt är under kontroll». De övriga kända meningarna är inte vanligare i rummen ovan.
