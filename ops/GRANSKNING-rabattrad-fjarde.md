commits: f2165693244f6b7e9d3fc6c29fde1a5e98dbb3c1
dom: BLOCKERAR

# Femte blicken på PR #102 (rabattraden)

RB4-1, RB4-2, RB3-1 till RB3-3 och RA-1 till RA-7 är borta. Men «alla avdrag eller inget» gäller inte när ett avdrag har minus i antalet och namnger
nivån. Då dras licenser bort i stället, och kunden får en besparing som main inte gav.

«Kedjan» är hela handlern i `api/test-invoice.mjs` med stubbat nät, plus rum och mejl. Jag körde den mot origin/main (f376bcdf) och mot PR:en.
Sonderna ligger i `/tmp/claude-0/s/901035417913/scratchpad/rabatt-lins4/`.

## RB5-1 · [KUND], infört, blockerar

`agents/recommender/recommend.js:762`: `arRabattrad(l) || !(l.quantity < 0 && nivaAv(l))`. En minusrad med negativt antal och en nivå i namnet
antas vara färre licenser och räknas inte som ett avdrag. Undantaget prövar inte om raden är en licens. «10 % rabatt Microsoft 365 E3», «3-årsrabatt …»,
«Volume discount …», «Avtalad rabatt …» och en rabatt för en del av perioden faller alla där. De andra rabatterna räknas in, och den här drar bort licenser.

Genom kedjan (`./kor.sh g1`, `./kor.sh g2`, `node jmf.mjs`):

| Faktura | Rätt besparing | main | PR:en |
|---|---|---|---|
| C1: 20 E5 à 641,18 och 30 Business Standard à 133,82 (listpris), «Partnerrabatt E5» −20 × 32, «3-årsrabatt Business Standard» −30 × 7 | 0, kunden ligger under listpris | inget byte, 0 kr | **«+30 388 kr första året»**, «Ert pris är efter rabatt» |
| C2: 20 E3 à 450 och 30 Business Standard à 140, två rabatter ned till listpris, «Partnerrabatt E3» −20 × 33,23 och «10 % rabatt Business Standard» −30 × 6,18 | 0 | inget byte, 0 kr | **«+38 540 kr första året»**. Texten skriver 416,77 kr mot listpris 416,77 kr |
| A1: 10 E3 à 500, «Rabatt E3» 1 × −400, «10 % rabatt E3» −1 × 432 | 4 kr | 416,80 kr för 10, «Rätt prissatt» | **463,11 kr för 9, «+4 004 kr första året»** |

(Raderna heter «Microsoft 365 …» i alla tre.) C1, C2 och A1 ger samma svar med den tryckta tabellen i PDF:en. A1 är prövad i fyra tryckta former
av antalet. Rummet, fakturavyn och mejlet visar samma besparing.

**Motprov.** Heter båda raderna i C2 «Partnerrabatt» blir det inget byte (C3). En ensam «Volume discount E3» −1 × 832 ger samma tal i båda. En ensam
«10 % rabatt Business Standard» −30 ger +44 924 kr på båda (C4), alltså förexisterande. PR:en flyttar in det felet på fakturor med två rabatter, där main teg.

**Hur ofta inom formen** (`node svepA.mjs <1|2|3> 12000`, bara licenser och 1–3 rabatter, antal 1, −1, tomt, ±licenserna):

| 36 000 fakturor | närmare rätt svar än main | längre bort | nytt byte utan täckning |
|---|---|---|---|
| PR:en | 7 685 | **326** | **128** |
| med lagningen nedan | 5 142 | 1 | 0 |

Halva namnen i svepet har inte rabatt som första ord. Talen säger att felet nås, inte hur vanligt det är hos kunder. Den frekvensen är inte mätt.

**Varför det gröna inte såg det.** `rab4/svep7.mjs:13` ger ett avdrag antalet 1, 1, tomt eller licensernas, aldrig ett negativt. RB-03 prövar −1 bara på
«Kreditering» utan nivå och på en nivå som inte finns på fakturan. Och mitt sabotage S4, som är lagningen nedan, fäller noll tester: ingen vakt håller raden.

**Förslag, prövat i en kopia:** undantaget gäller bara när raden har samma à-pris som en licensrad på samma nivå:
`!(l.quantity < 0 && nivaAv(l) && lines.some((p) => p.amount > 0 && nivaAv(p) === nivaAv(l) && p.unitPrice === l.unitPrice))`. RB-01 till RB-04 är gröna,
svep7 (frö 91, 8 983 fakturor) ger samma tabell som PR:en, och A1, C1 och C2 ger mains tal genom kedjan. Den enda fakturan som ändå blev sämre är inte utredd.
Svepet och RB-03 behöver negativt antal på avdragen, med nivån på fakturan.

## RB5-2 · [KUND], infört, sällsynt

Spärrorden mot rättelser täcker inte engelska och inte «föregående period». 10 E3 à 500 kr och en rad på −832 kr (`./kor.sh g3`): «Discount adjustment
November», «Discount correction October» och «Rabatt föregående period» ger «416,80 kr … Ert pris är efter rabatt» och inget byte. Main säger 500 kr och
+7 990 kr, vilket är rätt om raden rättar en tidigare faktura. Samma form som RB4-2. Felet döljer en besparing, det hittar inte på en.
Den lagas i samma varv, eftersom koden redan läser «discount» och «credit».

## [VAKT]

- **RB5-3.** PR-texten säger 30 069 fakturor. Delarna 6 858 + 19 652 + 3 627 blir 30 137. Skillnaden är 68 och påverkar inget resultat.

## Prövat, och det höll

- Sviten i mitt träd: 2 816 tester, 0 fel, 0 avbrutna. PR-texten säger 2 812. Skillnaden på fyra är inte utredd.
- Byggarens tal ur `s7-5/6/7.txt`: 6 858 (main fel i 3 464, PR:en i 0), 19 652 (0 skillnader), 3 627 (1 467 närmare, 0 längre bort). Ett nytt frö (91): 0 fel.
- PR-textens fyra tabellrader ger de tryckta talen genom kedjan.
- De tidigare granskarnas fakturor kördes om, 13 filer genom kedjan. Inget av de lagade felen är tillbaka.
- Utan rabattrad: 150 fakturor genom kedjan, hela utdatan jämförd (krediteringar, färre licenser, delperioder, tjänster, engångsrader), 0 skillnader.
- 150 slumpade fakturor genom kedjan med känt svar: inget nytt falskt byte, inget nytt beröm över listpris, rum och fakturavy överens. Falska byten 10 på main, 6 här.
- Kvartal, år, USD, moms i periodbeloppet, rabatt lika stor som eller större än licenserna, rabatt med fler enheter än licenserna: inget nytt fel utöver de loggade.
- Elva egna sabotage. Tio fäller (RB-02, RB-03, RB-04, FK-16). S4 fäller noll, se RB5-1.

## Inte prövat

- Hur ofta riktiga fakturor bär två rabatter med minus i antalet, och hur den riktiga modellen läser dem.
- PDF-rapporten och skärmen i webbläsare.
- Andra kategorier än `saas-productivity` i eget svep. De är prövade med enstaka fakturor (mobil, bredband, el, Adobe, Slack, Fortnox, Google): som på main.
- Lagningsförslaget mot hela sviten.
