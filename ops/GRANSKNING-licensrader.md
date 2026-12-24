commits: 4e0737d33c6e702e716d48654bc4fc389f490158
dom: BLOCKERAR

# Första blicken på PR #101

Granskad: origin/main (b232a335) till 4e0737d3. Granskaren har inte byggt något av det. Varje fall är kört på båda träden med samma
instrument. Sonderna ligger i scratchpad under `licens-lins/`. `kor.sh` kör en riktig PDF genom textlagret och hela handlern;
modellens svar är inmatat.

## Blockerar

**L-1 [KUND], infört. Läsaren tappar antal som main läste rätt.** `./kor.sh l1`. Två layouter:
· Radens nettobelopp har kolumner till höger («Antal | À-pris | Netto | Moms | Totalt», också på engelska). Beloppet räknas inte:
  `rad_ej_funnen`.
· En enda licensrad och en summarad med valutan i egen cell («Netto | SEK | 4 167,70»). `olast` antar att en summarad har högst två
  celler: `flertydig`.
Main lät pappret rätta modellen. Nu står modellens fel kvar.

| Fall | main | 4e0737d3 |
|---|---|---|
| B3: 10 E3 till listpris, modellen läste 9 | «416,77 kr … era 10», 0 kr | «463,08 kr … era 9», 4 004 kr i påhittad besparing |
| A5: 10 E3 à 500, modellen läste 15 | 7 990 kr | «333,33 kr … era 15», «Rätt prissatt», 0 kr |
| A2: 10 E3 à 500, modellen gav inget antal | 7 990 kr | 0 kr, «Mottagen» |

Bredden (`node slumpk.mjs 7 25`, 13 layouter, 2 244 rader): läste modellen rätt blev 0 rader sämre och 63 bättre. Gav modellen inget
antal, eller ett för mycket, var main rätt och grenen fel på 910 rader av 2 181.
Hur vanligt det är hos kunder är obekräftat. I test-pdfs/ står beloppet sist på alla 64 läsbara fakturor, och där tappas ingen rad.

**L-2 [KUND], infört. `TJANST` stryker verkliga licensrader.** Orden söks var som helst i raden, också i avdelning, driftställe och
villkor. `./kor.sh n1`:

| Fakturans rader | main | 4e0737d3 |
|---|---|---|
| E3 – Avd. Ekonomi 5 + E3 – Avd. Support 5, à 500 | «era 10», 7 990 kr | «era 5», 3 995 kr |
| E3, driftställe Malmö 5 + Lund 5, à 500 | 7 990 kr | 0 kr, «Nivå ej bekräftad» |
| E3, monthly installment, 10 à 500 | 7 990 kr | 0 kr, «Nivå ej bekräftad» |
| E3 (migrerat från E1), 10 à 500 | 7 990 kr | 0 kr, «Nivå ej bekräftad» |
| E5 (inkl. Teams Phone), 10 à 800 | 15 246 kr | 0 kr, «Nivå ej bekräftad» |

Motprov: Avd. Ekonomi + Avd. Sälj ger 7 990 kr på båda. I de fyra tysta fallen säger rummet «vi vet inte vilken produkt ni har», och
mejlet att vi saknar verifierat pris. Nivån står på raden, och priset finns i boken.
Fler rader som tappar nivån (`node namn.mjs`): «– konsulter», «Avdelning Drift», «Konsultbolaget AB», «Fastighetsförvaltning AB»,
«uppstartsdatum», «installerad på».

**L-3 [KUND], infört, den lättaste av de tre.** `kostnadenBarMer` räknar inte en rad som modellen märkt `is_addon`. Är det en
licensrad (prorata eller extra licenser) tystnar en ren licensfaktura: 0 av 420 på main, 420 av 420 här (`node kbm.mjs`). Då är (d)
inte sant. Prompten säger `is_addon:false` för en sådan rad, och de inspelade svaren följer den, så frekvensen är obekräftad.

## Vakter, blockerar inte

**L-4 [VAKT], infört.** Byggarens korpusprov tar radens sista tal som belopp och skickar inget antal från modellen. Det kan alltså inte
se L-1. «173 rader läses som förut» är sant och säger inget om de layouterna.
**L-5 [VAKT], infört.** Egna sabotage på nya rader som fäller 0 av 2 808 test, fast beteendet ändras (`sabhel.py`, `noop.mjs`):
· `beloppstal` utan jämförelsen mot antalet, och utan jämförelsen mot à-priset;
· `kostnadenBarMer` utan `!r?.is_addon`;
· `kostnadenBarMer` med `namndNiva` i stället för `radensNiva`, så att «Supportavtal Microsoft 365 E3» åter döljs;
· «support» som helt ord i `TJANST`.
Tio andra sabotage fällde. LN-12 saknar en licensrad som bär ett av orden, och därför syntes inte L-2.
**L-6 [VAKT], infört.** Kommentaren i `lib/supplier-price-intel.js` säger att `namndNiva` är «samma läsare som like-for-like». Det är den
inte längre: like-for-like använder `radensNiva`.

## Förexisterande, loggas

· Tjänster utanför listan räknas som licenser på båda träden: Serviceavtal, Administrationsavgift, Molndrift, Helpdesk, «Back-up».
  «Serviceavtal Microsoft 365 E3» 833 kr bredvid 10 E3 till listpris ger «era 11» och 3 998 kr på båda (`./kor.sh t1`, S3).
· Marginalerna i `kostnadenBarMer` (en halv krona per rad, 0,25 %) fäller inget test när de ändras.

## Det som höll

· (c) Prisprövningen: `namndNiva` är mains gamla `radensNiva` ordagrant, och LT-10 fäller ett sabotage.
· Supportavtal, backup och migrering som nämner nivån räknas inte längre som licenser (t1: S1, S2, S5, S6). Två rader med samma
  belopp får rätt antal (S7), och prorataraden 12 i stället för 20 (S11).
· 12 000 slumpade fakturor genom rummets poäng (`slump2.mjs`, `slumpj.mjs`): 11 295 lika, 31 talar nu, 674 tystare, 0 med ett nytt
  tal. Alla 674 har en tjänsterad som nämner nivån, och main låg för högt på 615 av dem. Av 5 766 rena licensfakturor är 0 tystare.
  Generatorn har inga avdelningsnamn, så den ser inte L-2.
· Sviten: 2 808 test, 0 fel, 0 avbrutna.

## Förslag, provkört där det sägs

· L-1: bär ingen `belopp`-rad ett läst antal, sök som main men utan antals- och à-priskolumnen. Låt `olast` kräva en siffra i radens
  antalscell. Provkört i en kopia: 5 tappade av 2 181 i stället för 910, alla 63 rättade kvar, FK 21 av 21, korpusen oförändrad, och
  alla nio fall i l1 rätt. Det behöver ändå en egen granskning.
· L-2: kräv att tjänsteordet står före produktnamnet, inte var som helst i raden. Inte provkört.

## Inte prövat

Riktiga modellsvar, och hur ofta modellen läser fel antal. Skannade fakturor. Mobilfakturor med många abonnemang, negativa belopp och
radbrutna rader genom hela handlern. Månadsbriefen och rätt-storlekskorten kördes inte för sig. Webbläsaren.
