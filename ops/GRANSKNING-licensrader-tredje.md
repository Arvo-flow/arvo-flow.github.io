commits: 1036702b245a6a5c1b80f7d74f624b81ff2d08d4
dom: BLOCKERAR

# Tredje blicken på PR #101: en tryckt rad hör till en radpost

Granskad: origin/main (b232a335) till 1036702b. Byggd av en annan session. Sonderna ligger i scratchpad `licens-lins3/`. `./kor.sh <fall>` kör
en tryckt PDF genom textlagret och hela handlern på båda träden; modellens svar är inmatat.

Regeln är riktig i grunden och lagar långt fler fel än den gör. Men T-1 motbevisar påstående (b), och felet är infört av PR:en.

## Blockerar

**T-1 [KUND], infört. Två rader med samma belopp: den andra får en främmande rads antal, fast modellen läste rätt och i tryckt ordning.**
`paraRader` tar de första raderna som «går ihop» och kapar listan vid antalet poster. Modellens antal används bara om *alla* poster i gruppen
hittar sin rad. Annars delas raderna ut i ordning, och ett rätt antal skrivs över. Det händer när en rad emellan råkar bära beloppet i en
annan kolumn, eller när en av raderna själv inte går ihop.

| Faktura (`a1`, `b1`), modellen läste varje antal rätt | main | 1036702b |
|---|---|---|
| A3: E3 till exakt listpris, 10 + 8 + 10. Kolumner exkl. och inkl. moms | «416,77 kr … era 28», «Rätt prissatt», 0 kr | «448,83 kr … era 26», **+8 006 kr påhittad besparing** |
| A4: samma, 5 + 4 + 5 | «era 14», 0 kr | «448,83 kr … era 13», **+4 003 kr påhittad** |
| A2: E3 à 500 kr, 9 + 3 + 9. Kolumner per månad och per kvartal | «500 kr … era 21», 16 779 kr netto | granskningskö, besparingen borta |
| A1, A7: samma till listpris (E3, Business Standard) | «Rätt prissatt» | granskningskö, «Osäkert underlag» |
| B1: E3, listpris 500, 10 % rabatt, 10 + 9 + 10. Brutto och netto | «450 kr … era 29», 9 251 kr | «466,07 kr … era 28», **13 252 kr** |
| B2: vanliga kolumner. E3 10 + 10 till listpris, 5 E5 à 833,54. Andra radens à-pris är tomt | «416,77 kr för era 20 E3», sant | «416,77 kr för era **10 E5** … under Microsofts eget listpris», falskt |
| Växel 10 + 8 + 10 à 129 kr, exkl. och inkl. moms (`c1`) | «129,00 kr … 28 licenser», ~45 % över | «138,92 kr … 26 licenser», ~56 % över |
| A5, motprov: 9 + 9 + 3 | rätt | rätt |

Varför A3 slår fel: på mittraden är 8 × 520,96 (à-pris inkl. moms) = 4 167,70, som är de två andras belopp. Den tredje posten får den raden. Mejlen
och rummet säger samma sak som fakturavyn (+8 006 kr), men rätt-storlekskortet räknar 28 platser bredvid texten «era 26».

*Utelämnar modellen en rad* räcker de vanligaste kolumnerna (Antal, À-pris, Belopp). E3 10, konsulttid 5 × 833,54 (utelämnad), E3 10, till
listpris: main «era 20», 0 kr; här «555,69 kr … era 15», **+20 010 kr påhittad** (`b1`, B4). PR-textens «0 av 108 700 tappas» håller alltså inte.

*Hur ofta* (`svep3.mjs`, 8 layouter, 40 000 fakturor per rutnät, modellen rätt, tryckt ordning, main rätt → här fel, och lagade):

| Rutnät | blev fel | lagades |
|---|---|---|
| ett à-pris, antal 1–15 | 57 poster (kvartal 35, inkl. moms 12, brutto 10) | 25 526 |
| ett à-pris, antal 1–60 | 3 | 24 069 |
| blandade runda priser, antal 1–15 | 3 | 3 970 |
| ett à-pris, antal 1–15, en rad utelämnad | 59 | 14 782 |

Går varje rad ihop i de vanliga kolumnerna, och modellen räknar upp alla, blev 0 fel. Det är ovanligt, men det är ett nytt fel åt ett håll där vi
påstår en besparing. Hos kunder är frekvensen inte mätt. I korpusen går 92 av 173 lästa rader ihop, så en rad som inte gör det är vanlig.

*Prövat förslag, inte granskat* (`f2/lib/fakturakolumner.js`, fyra rader): kapa inte listan; ge varje post raden med modellens antal; dela ut
i ordning bara när raderna är lika många som posterna, annars gäller mains rad; räkna bara utdelade rader som tagna; en ensam post med flera
möjliga rader får mains rad. FK 21 av 21, korpusen 0 fel av 173, alla fall i a1 och b1 rätt, 10+1 ger fortfarande 8 789 kr. Svep med rätt, tomt och fel antal
från modellen, i tryckt och blandad ordning: 0 poster blev fel, mot 20–22 per läge här. Kvar: 22 när modellen både utelämnar en rad och läser fel antal.

**T-2 [KUND] vid tvekan, gjort vanligare, smalt. Årskostnaden kan bli en tredjedel.** `extract.js` gör en faktura som modellen kallar kvartal till
månad när minst två rader har minst fem enheter. På «10 + 1» gav mains felläsning (10 och 10) just två sådana rader. Nu är antalen rätta, och skyddet slår
inte till. `e1`, månadsfaktura utan perioddatum där modellen sagt kvartal: mobil 10 + 1 à 349 kr, main 46 068 kr per år, här 15 356. Växel 10 + 1 à 129 kr, 17 028 mot
5 676. Motvikt: på en riktig kvartalsfaktura är det tvärtom, main skickar den till granskning och här blir den rätt (46 068 kr). Main var rätt av tur, och
domen vilar på T-1. Skriv in det som en egen punkt.

## Vakter, blockerar inte

**T-3 [VAKT], infört. Byggarens svep kan inte se T-1.** Antalen dras ur en fast lista utan 9, så «3 × månad = kvartal = 9 × à-pris» kan inte uppstå, och ingen layout
har à-pris inkl. moms. «0 av 139 000» är sant om rutnätet, inte om regeln (regel 13).
**T-4 [VAKT], infört. Fem av femton egna sabotage fäller 0 av 2 807 tester**, fast utfallet ändras (`sab.py`, antal av 20 000 slumpade fakturor):
· `storlek` utan `Math.abs`, så att krediteringar inte läses: 5 894.
· `reserv` utan `|| bar[0]`: 650.
· Raderna utan villkoret `kr > 0`: 92.
· `kvar[i]` i stället för `kvar.splice`: 63.
· `reserv` utan `!egna.includes(r)`: 31.
**T-5 [VAKT], infört. Arbetsordern bokför fem fel som lagade, men lagningen är struken.** `ops/ARBETSORDER-VAG1.md` rad 902–904 säger att E-1, E-2, E-4 och E-5 är
lagade i den här PR:en (GK-21) och E-6 (LN-12). `lib/licensniva.js` är oförändrad mot main, och LN-12 finns inte i `tests/`. E-6 står som öppen längre ned, de andra
fyra gör det inte. Då glöms de. Rätta före merge.
**T-6 [VAKT].** PR-texten säger «Läsaren lämnar det gamla valet bara när raden bevisligen är en annan posts». Den gör det också när två poster har samma belopp, och det är där T-1 sitter.

## Håller

- (a): stämmer med koden, med tillägget «eller när flera poster har samma belopp».
- (c): 60 000 slumpade fakturor med en enda post, med årskolumn, kvartal, moms, delsummor, radbrytning och tomma celler: 0 skiljer (`enpost.mjs`). Det följer också av koden.
- (d) för texterna i övrigt: diffen i `lib/`, `api/` och `agents/` är bara `lib/fakturakolumner.js`.
- `tom_cell` blir vanligare (25 008 → 28 055 i ett rutnät med tomma antalsceller), men på rader där cellen verkligen är tom. Ingen kod nollar ett antal på det.
- Korpusen genom den nya vägen (`korpus3.mjs`): 64 fakturor, 173 rader, 0 skiljer. Byggarens `mat.mjs` använder `antalForRad`, som PR:en inte ändrar.
- PR-textens tal: 8 789, 229,22 och 10 222 kr är omkörda och stämmer. Svepens summor (0 av 138 987, 4 490 av 4 908, 0 av 108 692, 115 av 130 435) stämmer med byggarens filer.
- Mobil med 20 likadana rader, bredband, kortterminal och el (`c1`, `g1`): inget nytt fel. Transaktionsraden i kortterminalen får rätt antal (1 200 i stället
  för 2). Elfakturorna gick till granskning på båda träden.
- Sviten: 2 807 tester, 0 fel, 0 avbrutna. Tio andra sabotage fällde.

## Inte prövat

Riktiga modellsvar, och hur ofta modellen utelämnar en rad eller läser fel period. Tabeller över två sidor (bara läst i koden). Skannade fakturor.
Fakturavyn i webbläsare. Månadsbriefen och prislarmen.
