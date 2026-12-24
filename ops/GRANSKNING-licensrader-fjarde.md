commits: 48420f5f76926d7809cc6ff060b6e4620b960da9
dom: BLOCKERAR

# Fjärde blicken på PR #101: raden som «bevisligen är en annan posts» är ibland postens egen

Granskad: origin/main (b232a335) till 48420f5f. Byggd av en annan session. Sonderna ligger i scratchpad `licens-lins4/`. `./kor.sh a1` (b1, c1)
kör en tryckt PDF genom textlagret och hela handlern på båda träden; modellens svar är inmatat.

T-1 är lagad, och regeln rättar långt fler fel än den gör. Men Q-1 motbevisar påstående (a) och (b), och felet är infört av PR:en.

## Blockerar

**Q-1 [KUND], infört. Modellen läser varje antal rätt, main läser varje antal rätt, och ett antal blir fel här.**

| Faktura, alla antal rätt lästa | main | 48420f5f |
|---|---|---|
| A1: E3 20 + 10 + 5 à 833,54, 50 % rabatt = exakt listpris. Kolumner Antal, À-pris, Rabatt, Brutto, Netto | «416,77 kr … era 35», «Rätt prissatt», 0 kr | «486,23 kr … era 30», **+20 006 kr påhittad besparing** |
| A3: E3 25 + 20 + 16 à 520,96, 20 % rabatt = listpris | «era 61», 0 kr | «446,01 kr … era 57», **+15 994 kr påhittad** |
| A2: E3 10 + 8 à 500 med 20 % rabatt, och 10 utan rabatt | «435,71 kr … era 28», «5 % över listpris», 0 kr | «469,23 kr … era 26», **+13 094 kr** |
| B5: Business Standard 10 + 5 à 267,64 med 50 %, och 10 utan | «era 25», 12 840 kr | «era 20», **19 263 kr** |
| C1: E3 9 + 3 + 1 till listpris. Kolumner Antal, Belopp, Per kvartal, inget à-pris | «era 13», «Rätt prissatt» | granskningskö, «Osäkert underlag» |
| C2: samma à 500 kr | 10 387 kr | granskningskö, besparingen borta |
| A6: E3 5 à 416,77, 5 à 520,96 och 4 à 416,77. Netto, Moms, Totalt | «era 14», 5 004 kr | «era 13», **9 005 kr** |
| A7: E3 10 à 416,77, 10 à 520,96 och 8 à 416,77. Exkl. och inkl. moms | «era 28», 10 007 kr | «era 26», **18 010 kr** |
| B1: växel 20 + 10 + 5 à 178, 50 % rabatt | «89,00 kr … 35 växellicenser» | «103,83 kr … 30 växellicenser» |
| B6: som A1, men modellen gav inga antal | 0 kr | **+20 006 kr påhittad** |
| motprov A4: som A1 utan bruttokolumn. A5: 20 + 10 + 4 | rätt | rätt |

På A1 säger fakturavyn, rummet och mejlet samma fel (+20 006 kr). Rätt-storlekskortet räknar 35 platser bredvid texten «era 30».

*Varför.* `radensBelopp` tar antal × ett tal för radens belopp. I A1 är det bruttot, 10 × 833,54 = 8 335,40. Det är också nettot på raden med 20.
När 20-postens belopp söks tas 10-raden (`sakra`, sista raden i loopen), fast 20-posten redan har sin egen rad. Sedan är 10-postens egen rad
«en annans», och den får raden med 5. I A2, A6 och A7 tas raden i stället av `medAntal(egna)`, eftersom två poster har samma antal.

*Hur ofta* (`svep.mjs`, `freq.mjs`; 20 000 fakturor per rad, modellen rätt, tryckt ordning):

| Kolumner | helt rätt på main → fel här | fel på main → helt rätt här | fler fel / färre fel |
|---|---|---|---|
| Brutto, Rabatt, Netto. 50 % på alla rader, vanliga antal (1–50) | 60 av 14 438 | 0 | 520 / 142 |
| samma, 20, 25 eller 50 % på en del av raderna | 53 av 15 535 | 1 513 | 101 / 1 889 |
| Antal, Belopp, Per kvartal, ett à-pris | 41 av 17 709 | 0 | 154 / 0 |

I första och tredje raden gör PR:en alltså fler fel än den lagar. I de vanliga kolumnerna (Antal, À-pris, Belopp) hittade jag 0 fel på 140 000 fakturor
(modellen rätt); där lagas mellan 1 679 och 7 669 per 20 000.
Hos kunder är frekvensen inte mätt. I test-pdfs/ har 0 av 92 tabeller en rabatt- eller bruttokolumn, och 3 saknar à-pris.

*Prövat förslag, inte granskat* (`f2/lib/fakturakolumner.js`, två rader):
· Är mains rad läsbar och lika med modellens antal, behåll den. Då kan en rad som både main och modellen läser rätt aldrig bli fel, per konstruktion.
· Ta `sakra` bara när ingen annan ledig rad med antal bär beloppet.
Utfall: A1–A3, B5, B6, C1 och C2 blir som på main, och 10 + 1 ger fortfarande 8 789 kr. FK 21 av 21. Svep med rätt, tomt och för högt antal: 0
fakturor förstörda och 0 med fler fel. Priset: lite färre lagade när modellen läser fel (566 → 526 och 481 → 458 av 2 500), lika många när den läser rätt.

## Mindre fynd

**Q-2 [KUND] vid tvekan, infört, smalt. Licensen får en avgifts antal när modellen läst fel.** E3 10 à 416,77 och «Installation 1 × 4 167,70».
Läste modellen licensens antal som 1: main «416,77 kr … era 10», «Rätt prissatt»; här granskningskö (`b1`, B8). À 500 kr försvinner 7 990 kr netto (B7).
Läste den 11 är båda rätt (B9). Byggarens mått «fakturor helt rätt på main» kan inte visa det, eftersom main ger installationen antalet 10. Kvar också
i mitt förslag. Domen vilar på Q-1.

**Q-3 [VAKT], infört. Beviset mot (b) fanns i byggarens egen körning.** `enpost-ex.mjs` på 48420f5f skriver «en post, skiljer: 0 av 60000» och därunder
«modellen rätt, main rätt, ny fel: 4», till exempel 9, 3 och 1 utan läsbart à-pris (C1). Samma rad står i `rad4/e-v2.txt`. PR-texten citerar bara den första.
**Q-4 [VAKT]. Formen som saknades i svepet.** Rabattlayouten hade alltid en nettopriskolumn, och då går raden ihop på två sätt och tas inte. Rabatten var högst
25 %. Ingen layout saknade à-pris. «0 i tio lägen» är omkört i sex av lägena och stämmer, men bara om rutnätet (regel 13).
**Q-5 [VAKT], infört. Sex av 28 egna sabotage fäller 0 test i `tests/fakturakolumner.mjs`, `fakturakedjan.mjs` och `antalsdoktrinen.mjs`** (`sab.py`). Fyra av dem ändrar utfallet (`noop.py`):
`medAntal(egna)` i stället för `sakra`, `medAntal(lediga)` i stället för `egna` i `egen`, `annans` på vilken rad som helst, och `medAntal` utan nullkravet.
De andra två, vidare toleranser, ändrade inget i mina svep.
**Q-6 [VAKT]. Orden stämmer inte.** Kommentaren, PR-texten och `ops/ARBETSORDER-VAG1.md` säger «bevisligen en annan posts». I A1 är raden postens egen.

## Håller

- (c): följer av koden. Med en post är `tagna` tom och `lika` ett. Byggarens 60 000 är omkörda: 0 skiljer.
- (d) för diffen: bara `lib/fakturakolumner.js` i `lib/`, `api/` och `agents/`. Resultatcachen bär deployens commit, så inget gammalt svar serveras.
- T-1 är lagad: byggarens rutnät i sex lägen (åtta körningar) ger 0 förstörda fakturor. Är vart tredje antal fel ger ett av tre lägen 1 av 20 000.
- PR-tabellens två första rader och T-2:s tal (15 356, 46 068) är omkörda och stämmer. T-2 är loggad.
- T-5 är rättad: E-1, E-2, E-4, E-5 och E-6 står som kvar i arbetsordern.
- Ett tomt antal (`tom_cell`) nollar inget: ingen kod utanför läsaren agerar på det.
- Mobil, Adobe och löneadmin i rabattfallen (B2–B4): hela svaret är lika på båda träden, fält för fält. Bredband, kortterminal och mobil med 20
  likadana rader: samma text och samma tal. Växeln ändras (B1).
- Sviten: 2 807 tester, 0 fel, 0 avbrutna.

## Inte prövat

Riktiga modellsvar, och vilket à-pris och belopp modellen ger på en faktura med brutto och netto. Två valutor. El (min faktura gav inget
svar på något av träden). Skannade fakturor. Fakturavyn i webbläsare. Månadsbriefen och prislarmen. Raden 10 222 kr i PR-tabellen är inte omkörd.
