commits: 8b46986fa19749141c32f4d91432f29db6b5e143
dom: BLOCKERAR

# Andra blicken på PR #101: licensraderna

Granskad: origin/main (b232a335) till 8b46986f. Byggd av en annan session. Varje fall nedan är kört genom hela handlern på båda
träden, med egna tryckta fakturor där det behövs. Sonderna ligger i scratchpad `licens-lins2/`.

Tre fynd är [KUND] och införda av PR:en. V-1 och V-2 motbevisar påståendena (a) och (b). V-3 är smalare och motbevisar (d).
Hur ofta fallen finns på riktiga fakturor är inte mätt. Korpusen och de inspelade svaren bär inget av dem.

## Fynd som blockerar

**V-1 [KUND], infört. Ett antal som main läste rätt tappas (påstående a).** Det sker på två sätt.

*Radens eget belopp tas för ett à-pris.* `arApris` säger ja när antal × talet står på raden. Med en kolumn för månad och en för år är
12 licenser × månadsbeloppet lika med årsbeloppet. Rätt rad väljs då bort, och summaraden, som saknar antal, väljs. Samma sak händer med
3 licenser och en kvartalskolumn, och med 36 licenser och ett avtalsvärde. Då står modellens fel kvar. Kolumner: Antal, À-pris, Per månad, Per år.

| Faktura (`b1`, `y2`, `w`) | main | 8b46986f |
|---|---|---|
| 12 E3 till exakt listpris, modellen läste 10 | «416,77 kr … era 12», «Rätt prissatt», 0 kr | «500,12 kr … era 10», **8 000 kr påhittad besparing** |
| 12 E3 à 500 kr, modellen läste 15 | 9 588 kr netto | «400 kr … era 15», «under listpris», 0 kr |
| 3 Business Standard till listpris, månad och kvartal, modellen läste 2 | «Rätt prissatt», 0 kr | «200,73 kr … era 2», **1 280 kr påhittad besparing** |
| 12 E3 till listpris, modellen gav inget antal | «Rätt prissatt» | «Mottagen», ingen jämförelse |
| motprov: 11 E3 till listpris, modellen läste 10 | rätt | rätt |

*Modellens antal står på en rad som inte är en licensrad.* Bär en summerings- eller momsrad samma belopp, och råkar modellens fel stå i
dess antalskolumn, väljs den raden. Main tog licensraden, som står först.
- 2 E3 à 500 kr, sedan «Antal artiklar 1 … 1 000,00», modellen läste 1: main 1 598 kr netto, här granskningskö (`w`, W3).
- 24 E3 till listpris, sedan «Moms % 25 | 10 002,48», modellen läste 25: main «416,77 kr … era 24», här «400,10 kr … era 25 … under
  Microsofts eget listpris» (W2).

Svep (`svep.mjs`, nio layouter, 2 000 fakturor per layout, modellens antal i fem lägen): 446 tappade med årskolumn, 573 med kvartal, 627 med
avtalsvärde och 310–326 i de sex andra layouterna, av cirka 21 300 prov per layout. Utan momsrad och «Antal rader» (`svep-ren.mjs`, tre frön):
171–188, 202–208 och 210–217, mot 14–20 i de andra. Resten där är à-priser på högst 1 kr.
Granskarens tidigare svep hade månad och år inte som layout, och därför visade det 0 tappade.

*Prövat förslag, inte granskat:* låt ett tal som är antal × ett annat tal på raden vara radens belopp, aldrig dess à-pris. I min kopia
(`gren-f/`, frö 7) går de tappade från 188, 208 och 217 till 19, 20 och 21, och de rättade blir inte färre (591, 604, 546 till 600, 629, 556). Den andra vägen kräver att
en rad utan à-pris inte kan vinna på modellens antal. Det har jag inte prövat.

**V-2 [KUND], infört. Licensrader tappar sin nivå (påstående b).** Samma form som L-2, men i radens början. `TJANST` stryker raden när ett av
orden står först, också när det är en avdelning, ett avtalsnummer eller själva beställningen av licensen. LN-12 tillåter «Support – …»,
«Drift: …» och «Avdelning Drift, …», men inte samma form med listans andra ord.

| Rad(er) (`b1`, `b3`) | main | 8b46986f |
|---|---|---|
| «Ekonomi – Microsoft 365 E3» 5 + «Helpdesk – Microsoft 365 E3» 5, à 500 kr | «era 10», 7 990 kr | **«era 5», 3 995 kr** |
| «Helpdesk: Microsoft 365 E3» 10 à 500 kr | 7 990 kr | «Nivå ej bekräftad», 0 kr |
| «Onboarding av ny användare: Microsoft 365 E3» 10 till listpris | «Rätt prissatt» | «Nivå ej bekräftad» |
| «Uppstart av ny licens Microsoft 365 E3» 10 à 500 kr | 7 990 kr | «Nivå ej bekräftad», 0 kr |
| «Migrering till årsavtal: Microsoft 365 E3» 10 à 500 kr | 7 990 kr | «Nivå ej bekräftad», 0 kr |
| «Supportavtal 4711: Microsoft 365 E3 licens» 10 à 500 kr | 7 990 kr | «Nivå ej bekräftad», 0 kr |
| «Driftavtal – Microsoft 365 E3 licens per användare» 10 till listpris | «Rätt prissatt» | «Nivå ej bekräftad» |
| motprov: «Support: Microsoft 365 E3» 5 + «Ekonomi: …» 5, à 500 kr | 7 990 kr | 7 990 kr |

`namn.mjs` har 26 sådana rader. Alla 26 tappas. 11 motprov är lika. Exemplen är mina, inte avlästa ur kundfakturor. De inspelade svarens 114
beskrivningar läses lika på båda träden, så korpusen kan varken visa felet eller fria regeln.
På den första raden säger ytorna emot varandra: texten «era 5 E3-licenser», rätt-storlekskortet 10 platser. På main sa båda 10.

**V-3 [KUND] vid tvekan, infört, smalt. En ren licens tystnar (påstående d).** `kostnadenBarMer` räknar inte längre en licensrad av typen
`one_time_fee` utan `is_prorata`. Ger modellen ändå en projektion för nästa period, räknar `extract.js` årskostnaden på projektionen, och raden
ingår alltså i kostnaden. «Microsoft 365 E3 årslicens» till listpris: main «Rätt prissatt», här «Mottagen». À 6 000 kr per år: main «20 % över
listpris», här «Mottagen» (`b1`, O1 och O3). Med typen `recurring_subscription` är träden lika. Felet kräver att modellen både väljer fel typ och
ger en projektion. Jag bedömer det som ovanligare än V-1 och V-2 (obekräftat), och ingen osann mening visas. Byggarens svep (0 av 4 620) hade inget sådant fall.

## Håller

- (c): `namndNiva` är mains `radensNiva` tecken för tecken, och prisprövningen använder den.
- Korpusen: 92 PDF:er med tabell, 4 990 uppslag med påhittade antal. 57 skiljer. Ett gäller en rads eget
  belopp och blir rätt här (Visma, 3 st à 15 kr). De andra är uppslag på ett à-pris.
- Byggarens svep går att köra om. `slumpk`, tre frön: 0 tappade, 568 rättade. `slump2`/`slumpj`, 12 000 fakturor: för höga procenttal 1 721 → 1 275,
  för låga 329 → 329, rena licensfakturor 0 av 5 766 tystare. `kbm`: 0 av 4 620.
- PR-textens tabell: rad 1, 2, 4 och 5 är omkörda och stämmer. 10 222 kr har jag bara läst i tidigare körningar, inte kört.
- Sviten: 2 808 tester, 0 fel, 0 avbrutna.
- Egna sabotage: 13. Tolv fällde ett test var (FK-15, FK-16, GK-21, LN-12). Ett fällde inget, se V-4.

## Blockerar inte

**V-4 [VAKT], infört.** Toleransen i `arApris` tio gånger vidare (0,005 → 0,05) fäller 0 test i de tre berörda filerna.

**V-5, loggas.** På en faktura med bara en tjänsterad («Supportavtal Microsoft 365 E3») blir like-for-like utan licensrader. Då skrivs ingen
kodskriven text, och modellens egen text når kunden. Prompten säger då «Kundens à-pris … går inte att läsa … Hävda ingen riktning», men också «100 %
ÖVER verifierat listpris». Mains text var falsk (3 996 kr i besparing), så det är ingen försämring. Rätt-storlekskortet räknar fortfarande
tjänsteraden som E3 på båda träden (10 platser, 24 778 kr per år för en ren backup), eftersom det har en egen nivåläsare.

**V-6, loggas, förexisterande.** 10 E3 till listpris och ett driftavtal ger texten «416,77 kr … listpris 416,77 kr. Skillnaden ligger helt i
fakturerat à-pris» på båda träden. Fakturan med supportavtal får nu samma text, i stället för mains «era 11».

## Inte prövat

- Hur ofta fallen i V-1, V-2 och V-3 finns hos kunder.
- Mobilfakturor, fakturor i annan valuta och tabeller över två sidor genom handlern.
- Månadsbriefen, aktiveringsmejlet och prislarmen (`lib/price-alert.js` läser samma nivå).
- Fakturavyn i webbläsare. Jag har läst svaret, rummets rader och svarsmejlet.
