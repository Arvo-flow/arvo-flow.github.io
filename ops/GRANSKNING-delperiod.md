commits: 46696076aa2af9eb1db29ed28879ed33e562c093
dom: BLOCKERAR

# Andra blicken på PR #103 (en licens tillagd under perioden)

Main är f1e66559, PR:en 46696076. Kundfallen kördes genom hela kedjan i båda träden. Sonderna ligger i
`/tmp/claude-0/s/901035417913/scratchpad/las-lins/` (`./kor.sh <fall>; node visa.mjs <fall>`). «Rätt» är räknat ur vad varje rad är.

**Kort:** delperioden (FK-18) är rätt byggd, och jag fann inget fel i den. Minusraden (FK-19) blockerar. Kedjan efter läsaren räknar en rad med
antalet −1 och licensens namn som en licens mindre, också när raden är en rabatt. På main skyddade läsarens fel mot det: raden fick tio.

## D-1 · [KUND], infört. En rabatt med antalet −1 blir en licens mindre, och kunden får en påhittad besparing

Kravet: rabattens belopp är licensens à-pris, antalet −1 är tryckt, och namnet står inte i `RABATTRAD` (recommend.js:633).
`node c3.mjs; ./kor.sh c3; node visa.mjs c3`

| Fakturan | main | PR | Rätt |
|---|---|---|---|
| 10 E3 à 463,08 + «Introduktionsrabatt Microsoft 365 E3» −1 × 463,08 (= listpris) | 0 kr, «208,39 kr … era 20» | **+4 004 kr**, «463,08 kr … era 9» | 0 kr, 10 st |
| samma med «Fri licens Microsoft 365 E3» | 0 kr | **+4 004 kr** | 0 kr |
| 10 E3 à 500 + «Introduktionsrabatt …» −1 × 500 | 0 kr | **+7 191 kr**, «era 9» | 3 190 kr |

Svep (`r1.mjs`, 750 fakturor): i de 85 där beloppet är à-priset går påhittad besparing från 0 till **62** (198 251 kr). I de 665 andra är det 311 på
båda. Main har alltså redan felet när beloppet är ett annat; PR:en för in det där main teg.

## D-2 · [KUND], infört. Med en borttagen licens på fakturan räknas också en vanlig «Rabatt Microsoft 365 E3» −1 som en licens

`recommend.js:767` läser rabattraden som en rabatt bara när alla avdrag är rabatter. Nu när «−1 st» får sitt antal blir båda raderna licenser mindre.
`node c4.mjs; ./kor.sh c4; node visa.mjs c4`

| 10 E3 à 500, «E3 (borttagen)» −1 × 500 och | main | PR | Rätt |
|---|---|---|---|
| «Rabatt Microsoft 365 E3» −1 × 749 (= listpris) | 0 kr, «era 19» | **+4 002 kr**, «468,88 kr … era 8» | 0 kr, 9 st |
| «Rabatt Microsoft 365 E3» −1 × 450 | 0 kr | **+6 872 kr**, «era 8» | 2 871 kr |
| motprov: samma rabatt med antalet 1 | 0 kr | 0 kr, «era 10» | – |

Svep (`m1.mjs`, 900 fakturor), påhittad besparing main → PR:

| Form | n | main | PR |
|---|---|---|---|
| borttagen + känd rabatt −1 | 117 | 0 | **54** (177 695 kr) |
| borttagen + främmande rabatt eller fri licens −1 | 106 | 0 | **45** (127 282 kr) |
| delperiod + främmande rabatt eller fri licens −1 | 52 | 0 | **38** (100 783 kr) |
| främmande rabatt eller fri licens −1 | 42 | 0 | **12** (26 703 kr) |
| delperiod, ensam eller med tjänst eller känd rabatt | 298 | 129 | **0** |
| borttagen, borttagen + delperiod, borttagen + rabatt med antal 1 eller utan antal | 285 | 0 | 0 |

## D-3 · [KUND], infört. En minusrad med en nivå som annars inte finns på fakturan drar ned målpriset

10 E3 à 416,77 (listpris) och «Microsoft 365 E5» −1 × 416,77 (`c3`, R5): main 0 kr. PR **+2 155 kr**, med texten «416,77 kr» mot listpriset «416,77 kr».
Nivån E5 får −1 licens och ett negativt målpris. Formen är konstruerad. Mains text är också fel («−41,68 kr … era 10 E5-licenser»), men main lovar inget.

**Varför D-1 till D-3 blockerar.** Samma form fällde #102 (RB5-1): en minusrad med licensens namn antas vara färre licenser, på fakturor där main teg.
Påståendet «ingen faktura blir sämre när modellen läser rätt» gäller läsaren, inte kunden.
*Obekräftat:* hur ofta en rabatt trycks så. Av de 75 i `test-pdfs` har en ett tryckt minusantal (Tele2, −3 st, en kreditering). Prompten ber modellen
kalla krediteringar för engångsposter, och då når de aldrig licensräkningen. De löpande minusraderna bör alltså oftast vara rabatter.

## Två lagningar jag provade i egna kopior

- **fixA: minusgrenen i `egetAntal` avstängd** (första `if`-satsen), delperioden kvar. Påhittad besparing 0 i varje grupp där main hade 0. I de 500
  fakturorna med delperiod, utan borttagen licens och utan främmande minusrabatt är svaret detsamma som PR:ens. I de 552 utan delperiod är det mains.
  Alla 17 fallen i `c1` är lika med main. Priset: «−1 st» blir «225 kr för era 20 E3-licenser» som förut. FK-19 och FK-17 faller och måste skrivas om.
- **fixB: samma gren, men inte om namnet bär rabatt, discount, kampanj, «fri » eller justering.** D-1 blir 0 av 33. D-2 är kvar: borttagen + känd rabatt
  −1 ger 26 av 54, som i PR:en. En ordlista missar dessutom nästa namn, som i #102.
- **Mitt förslag: fixA här.** Minusraden i en egen PR, tillsammans med recommend.js: ett negativt antal ska bara minska licenserna när raden är
  bevisat samma licens, och en känd rabatt ska förbli en rabatt också bredvid en borttagen licens. Det sista är inte provat.
- fixA kördes på `r1-1`, `m-1`, `m-2`, `d-1`, `c1` och `c2`, fixB på `r1-1`, `m-1` och `m-2`. Hela sviten är inte körd mot någon av dem.

## [VAKT]

- **V-1, infört.** Byggarens svep kunde inte se D-1 och D-2. I `las1/kedja.mjs` har rabatten alltid antalet 1 och namnet «Rabatt …». I `las1/svep.mjs`
  är den 1 eller tom. Samma lucka som arbetsordern själv skrev om #102: «svepen gav aldrig ett avdrag ett negativt antal».
- **V-2, infört.** Inget test har en minusrad med antalskolumnen efter beloppet. Sabotaget `(rad.minustal ?? []).slice(1)` i `minusrad` fäller 0 tester
  och ger fler fel antal i 138 av 9 908 fakturor.
- **V-3, infört.** PR-textens fjärde rad säger «9 licenser» men inte att kunden nu också får +7 191 kr (rätt tal). Den gäller bara när modellen kallar
  raden löpande. Följer modellen prompten (engångspost) är svaret «era 10» och +7 990 kr på båda. Det senare är ett förexisterande [KUND].

## Egna sabotage

18 stycken mot de nya raderna (`sab.py`, varje sträng fanns exakt en gång, filen återställd och jämförd). 13 fällde. De fem som inte gjorde det:
- `minustal` utan första cellen: V-2.
- Beloppets tolerans 0,5 → 50, och `is_prorata` före `garIhop`: utfallet ändras i 4 och 19 av 9 900 fakturor, aldrig till det sämre. Inget fynd.
- `is_prorata === true` → sant värde, och `minus.antal &&` borttaget: jag ser ingen indata som skiljer dem åt. Läst, inte mätt.

## Prövat utan fynd

- **Läsaren** (`fuzz.mjs`, 40 000 fakturor, nio uppsättningar: rabattkolumn, brutto/netto, period, antal sist, moms, utan à-pris, radbruten, valuta;
  «2 st», «440,00 kr», «500,00−», «(500,00)», sista raden på sida två). Modellen läser rätt: 0 sämre. Utan flagga och utan minus: 0 skiljer från main.
  En falsk delperiodsflagga: 0 sämre. Modellen läser ett antal fel: 22 sämre och 6 837 bättre.
- **Delperioden genom kedjan** (`d1.mjs`, 900 fakturor): påhittad besparing 89 → 23. De 23 är supportavtalet som räknas som en licens (loggat). I 19
  hamnar PR:en längre från rätt svar: 16 är lägre än rätt, och 3 är supportavtalet, 488 till 957 kr högre än på main.
- **Falska flaggor** på rabatt, startavgift, installation och licensrad (`c2`, C3–C6): lika på båda.
- **Andra kategorier** (`k1`, tolv leverantörer): inget nytt fel tal. Telia växel med «−1» går från ett fel pris till «kan inte säkert läsa».
  Nets +2 terminaler: 33 408 → 10 445 kr, Adobe +2: granskningskön → rätt årskostnad.
- **Hel kreditfaktura**: stoppas på båda. **Kreditering med antal 1 och negativt belopp**: «era 11» på båda, förexisterande.
- **PR-textens tabell**: de fyra raderna stämmer. **Snabbsviten**: 2 818 gröna, 0 avbrutna.

## Inte prövat

Riktiga modellsvar på en minusrad eller en delperiod, produktionen, mejlen och rummet i en webbläsare, och byggarens egna svep omkörda (jag läste dem och
byggde egna).
