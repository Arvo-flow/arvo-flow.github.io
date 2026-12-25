commits: 4d1c81184ef5b7d37386f2bc24e64f01a8f7962f
dom: BLOCKERAR

# Fjärde blicken på PR #102 (rabattraden)

Separat granskare utan byggarens sammanhang. Jämfört med main `f376bcdf`. Varje tal nedan är kört, båda träden bredvid varandra.
Kedjan betyder hela handlern med stubbat nät, plus rum och mejl. Sonderna ligger i sessionens skrapkatalog, `rabatt-lins3/`.

**Domen i en mening:** en rabatt för sig räknas rätt, men står en namngiven och en onämnd rabatt på samma faktura räknas bara den ena in, och
kunden får en besparing som inte finns, även där main sa noll.

## Blockerar

### RB4-1 [KUND], infört: två rabatter, bara den ena räknas in

«Rabatt Microsoft 365 E3» dras från E3. «Rabatt» utan namn lämnas bredvid när fakturan har två nivåer eller något annat än licenser. Licenserna ser då
dyrare ut än de är. På main räknades den namngivna raden som en licens till. Det är fel, men felet drog åt andra hållet och tog ofta ut det andra.

Alla rader utom N1 bär bara licenser och rabatter. Facit är alltså känt: summan mot listan. (`./kor.sh c1`, `./kor.sh c3`, hela kedjan)

| Faktura, per månad | Rätt netto | main | PR |
|---|---|---|---|
| A1: 10 E3 à 500, 10 Business Standard à 133,82, «Rabatt Microsoft 365 E3» −400, «Rabatt» −432 | 0 | inget byte, 0 kr | **byte, +4 149 kr** |
| A5: samma, tre rabatter (−400 på E3, −100 på BS, −332 utan namn) | 0 | inget byte, 0 kr | **byte, +3 189 kr** |
| N3: 25 E3 à 480, 40 BS à 140, «Partnerrabatt … E3» −600, «Volymrabatt 7 %» −1 227 | 9 | +7 787 kr | **+11 788 kr** |
| A3: 10 E3 à 600, 10 BS à 138, −500 på E3, «Kampanjrabatt» −832 | 5 204 | +9 190 kr | **+13 192 kr** |
| N1: 10 E3 à 500, startavgift 2 000 (engångs), −400 på E3, «Rabatt» −432 | 0 om rabatten gäller licensen | 0 kr, «Rätt prissatt» | **byte, +4 150 kr** |
| A1n: 10 E3 à 500, nollrad («Avtalsperiod december 2026», 0 kr), −400 på E3, «Rabatt» −432 | 0 | 0 kr, «Rätt prissatt» | **byte, +4 150 kr** |

Alla ytor säger det. A1 i PR:en: texten «Ni betalar 460 kr … Ert pris är efter rabatt … 5 186 kr utan att en enda funktion ändras», rummet
«+4 149 kr första året», analysmejlet «Din nettobesparing +4 149 kr».

Så ofta, inom formen (`node flera.mjs 1 15000 bada`, 15 000 fakturor med bara licenser, två eller tre nivåer, en namngiven och en onämnd rabatt):
- Byte utan täckning (facit under 500 kr): 4 662 på main, 6 301 i PR:en. I 1 639 av dem sa main inget byte.
- Längre från facit än main: 10 316. Närmare: 75.
- Motprov, samma sond: bara en namngiven rabatt ger 0 fel i PR:en mot 10 452 på main. Bara en onämnd ger 0 skillnader mot main.

Hur vanlig formen är på verkliga fakturor är inte mätt. Den första granskarens fall C8 är samma form: 4 215 kr på main, 8 217 kr nu.
PR-textens «Annars räknas raden precis som på main» håller alltså rad för rad, men inte för fakturan.

**Varför det gröna inte såg det.** `rabatt2/svep5.mjs` lägger högst en rabatt per faktura. RB-01 har två rabatter, men på en nivå och utan något annat.

**Möjlig lagning, prövad i en egen kopia:** placera rabatterna bara när alla på fakturan kan placeras, annars ingen. Då ger samma 15 000 fakturor
0 skillnader mot main, en ensam namngiven rabatt har fortfarande 0 fel, och A1, A3 och A5 går tillbaka till mains svar genom hela kedjan.
Snabbsviten ger samma utfall som för en orörd kopia av PR:en (bara MV-01 till MV-03 faller i båda, för att kopian inte är ett git-repo). Det är en strykning, inte en ny text.

### RB4-2 [KUND], infört, sannolikt sällsynt: en kreditering av en rabatt läses som en rabatt

Namnregeln godtar ordet «rabatt» på andra plats. «Kreditering rabatt november» och «Korrigering rabatt oktober» räknas därför som en löpande rabatt.
Commiten säger själv att en kreditering rättar något äldre. (`./kor.sh c3`, K1 och K2)

| Faktura | main | PR |
|---|---|---|
| K1: 10 E3 à 500, «Kreditering rabatt november» −832 | «500 kr», +7 990 kr | «416,80 kr … Ert pris är efter rabatt», «Rätt prissatt» |
| K2: 10 E3 à 416,77, «Korrigering rabatt oktober» −500 | «416,77 kr» | «366,77 kr … Ert pris är efter rabatt» |
| K3, motprov: «Kreditering: rabatt november» (kolon) −832 | «500 kr», +7 990 kr | samma som main |

Priset är 500 kr, inte 416,80. Det kräver att modellen kallar krediteringen löpande. Så är två andra krediteringar typade i `test-snapshots/tele2-kreditfaktura.json`
(«Kreditering: abonnemangsavgift apr 2026», «Kreditering: feldebiterad trafikavgift apr 2026»), men för en licensfaktura är det inte mätt.
Riktningen är att en besparing göms, inte att en hittas på. Lagas lämpligen i samma commit: första ordet får inte vara en kreditering eller rättelse.

## Blockerar inte

- **RB4-3 [VAKT], infört.** Inget test låser vad som gäller när en rabatt kan placeras och en annan inte. Lagningen ovan och dagens kod är lika gröna.
- **RB4-4, observation: tidsbegränsade rabatter får beröm.** «Kampanjrabatt (mån 8 av 12)» −832 på 10 E3 à 500: main +7 990 kr, PR «Rätt prissatt».
  Meningarna är sanna om dagens pris, och årskostnaden är lika fel på båda. Men alla tre löpande rabatterna i `teach-loop/results.json` är av den sorten
  («mån 8 av 12», «mån 3 av 24», «36 månader»), och modellen räknade in alla tre i nästa periods belopp. Regel (c) fångar dem alltså inte. Logga.
- **Tjänster som namnger nivån (E-6, R-1), redan loggat.** Blir inte vanligare totalt, men byter plats. 10 E3 à 500, «Supportavtal Microsoft 365 E3» 833
  och «Rabatt Microsoft 365 E3» −832: 0 kr på main, +3 998 kr nu. Byten utan täckning (`node e6.mjs`): med namngiven rabatt 1 294 → 1 677 av 4 051, med
  onämnd 2 672 → 1 667 av 4 067.
- **Fel periodbelopp, förexisterande.** Räknar modellen in förbrukning, engångsavgift eller moms i nästa period blir priset för högt. Med namngiven rabatt
  tog mains extra licens ut en del av det. Byten utan täckning, namngiven rabatt: 1 199 → 1 667 av 3 934 (förbrukning), 1 938 → 2 272 av 4 079
  (engångsavgift), 1 945 → 2 503 av 3 959 (moms). Med onämnd rabatt blir de färre. Regel (c) är inte orsaken: samma antal utan den. Felet hör till
  periodbeloppet. I repots sparade läsningar avviker det från de löpande raderna i 6 av 105, ingen av dem en licensfaktura.
  En faktura med moms i raderna är samma sak: +10 006 kr på båda utan rabatt, och med namngiven rabatt 6 005 → 10 006 kr (`./kor.sh c4`).
- **Namnregeln missar** «10 % rabatt», «10 % rabatt Microsoft 365 E3» och «Rabatter». Allt blir som på main, även «heller ingen rabatt».
- **RB3-5, loggad,** ger högre tal än main: «Rabatt Microsoft 365 E3 och Business Standard», 3 860 → 5 145 kr.
- **En nollrad räknas som «annat».** En ensam onämnd rabatt blir då som på main (+7 990 kr). Ingen försämring.

## Prövat och håller

- **(e)** 60 000 slumpade fakturor utan rabattrad, 42 508 med en jämförelse, med krediteringar, delperioder, tomma antal, tillägg, moms i periodbeloppet
  och namn som «Rabattavtal» och «rabatterat pris»: 0 skillnader i tal och text (`node utan.mjs`).
- **(b), en onämnd rabatt för sig på två nivåer:** 15 000 fakturor, 0 skillnader i besparingen.
- **(a) och (d):** 15 000 fakturor med en ensam namngiven rabatt gav 0 fel mot facit. I kedjefallen stod rabattmeningen bara vid ett pris som räknat in
  en minusrad. I RB4-2, och när rabatten egentligen gäller en tjänst, är det fel minusrad.
- **(c):** en tillfällig rabatt som periodbeloppet inte räknar in ger det tryckta priset, utan rabattmening (main 599,81 kr, PR 500 kr).
- **(f)** De två tidigare granskarnas fall är omkörda genom kedjan, 104 stycken. RB3-1, RB3-2, RB3-3, RA-1 och RA-3 ger mains svar. C8 är det enda jag såg
  bli sämre mot main utan att det redan är loggat.
- USD, kvartal, år, rabatt lika stor som eller större än licenserna, licens utan antal och med antal 0: rätt, eller som på main.
- **Beröm:** 108 fall med känt pris genom kedjan. Där priset låg mer än 2 % över listpris sa main under eller exakt på listpris i 34 av 60. PR:en gör det i 20 och
  sätter «Optimalt» i 4. Alla de fyra bär en rabatt på en tjänst där raden också namnger nivån.
- **Sabotage:** 13 egna, 11 fällde. De två som inte fällde ändrar inget utfall jag hittat: lika avstånd i valet i (c), och ett tryckt antal 0 i kolumnläsaren.
- **PR-textens tal:** 38 232, 17 721, 20 511, 10 692 och 17 719 stämmer mot svepets utfallsfiler. Snabbsviten på grenen: 2 816 tester, 0 fel.

## Inte prövat

Riktiga modellanrop, riktiga PDF:er med två rabatter, produktionen, renderad vy, och andra licensfamiljer än Microsoft 365 utöver (e).
