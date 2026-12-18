commits: 754d811282e181e59e57c2bc472c4111bd67b0dc
dom: BLOCKERAR

# Andra blicken på hårdvaru-PR:en (754d8112)

Domen: orden håller på svenska fakturor och justeringens tal är oförändrade mot main. Men räknaren i rummet har fått ett
tal som är fel när fakturan är i utländsk valuta: «12 kr på en faktura», fast raden är 126 kr. Main visade «– kr per år».
Felet är [KUND] och har kommit in med PR:en. Blockerar.

Instrument: grenen på 754d8112 och main på bd714beb (egen arbetskopia). Handlern kördes genom FV-instrumentet, en kopia
av `tests/fakturakedjan/kor.mjs` som också skriver ut den lagrade raden. Rummet byggdes som i api/invoice-history.mjs
(`refineFinding`, `byggUppdelning`, `buildBranchAnchors`, `berikaRader`, `byggRum`). Båda träden byggdes med
`CI=false npm run build` och renderades med Playwright i 390 och 1600 px. Sviten kördes med `node tests/run.mjs`.
Grannfallen är kloner av instrumentets fall.

## Fynd

### J-1 · [KUND], infört i räknaren: rummets «Fångad kostnad» visar fakturavalutans belopp som kronor

Fall `g·usd·fx·var·nej`: `rest·bb+mob·eur·nej` i USD, med raden «Foreign transaction fee» på 12 USD (`variable_usage`).
Det lagrade fyndet har `monthly` 12 (forensiken körs före valutaomräkningen). Den lagrade raden är 126 kr i
`line_items_json`.

- Grenen, renderad i 390 och 1600 px: «FÅNGAD KOSTNAD **12 kr** på en faktura» står som rummets rubriktal. Kortet
  säger «12 kr · på fakturan».
- Main, samma rum: «FÅNGAD KOSTNAD – kr per år», «Vi fångade – kr/år». Kortet säger «12 kr · engångsbelopp».
- `g·eur·hw·ja` (delbetalning på 39 EUR = 410 kr, `hardware`) ger samma bild: grenen «39 kr på en faktura»,
  main «– kr per år».

Mekanismen står i diffen. src/pages/Portfolio/index.js:1105 renderar `fmtNum(roomFinding.monthly)` med «kr» när
fyndet saknar årstal. Påstående (4) sa att räknaren visar «radens belopp». Det är sant för en faktura i SEK och falskt
för varje utländsk faktura. Detektorn `fx_surcharge` är byggd just för utländska fakturor («USD-fakturor bär dem på
engelska»), så den gruppen är detektorns huvudfall, inte ett kantfall. Roten, att kortet visar originalbeloppet som
«kr», är förexisterande och loggad (första blicken; ops/ARBETSORDER-VAG1.md). Talet i räknaren är däremot nytt i PR:en
och ligger inom PR:ens eget syfte. Inget test och ingen sond prövar räknaren på en utländsk faktura. Sonden prövar
bara SEK.

### J-2 · [VAKT]: H-4 står kvar, och ytornas ord fäller fortfarande inga tester i sviten

Varje sabotage skrevs med `assert s.count(old) == 1`, kördes mot hela sviten och återställdes från en sparad kopia.
Efter varje körning var `git status` ren.

| ID | Sabotage | Fällda (av 2 782) |
|---|---|---|
| S1 | `beloppsEnhet` → `'engångsbelopp'` för en rad som inte är löpande | 5 (FO, FV, två äldre forensiktester) |
| S2 | ersättningen av ett lagrat fynd utan rader → `else if (false)` | 1 (FO-15) |
| S3 | `fyndArstal = true` (Portfolio) | 0 |
| S4 | «som inte ingår i årsberäkningen ovan.» → «engångskostnader — ingår ej i årsberäkningen ovan.» | 0 |

S1 och S2 fäller tester, som commitmeddelandet säger. S3 och S4 fångas bara av renderingssonden, som inte ingår i
sviten. Byggaren har loggat det som H-4, att lagas framåt.

### J-3 · [VAKT]: körplanens «Senaste mekanikcommit på grenen» är inaktuell

ops/KORPLAN-VAG1.md:50 anger 97cb9d27 («dra bara av det årskostnaden bar …»). Mekaniken har sedan dess ändrats i
c1ffb2f4 och 754d8112 (`git log origin/main..754d8112 -- lib src api agents`).

## Förexisterande, utanför PR:en (blockerar inte, redan loggat)

- Fyndkortet visar originalvalutans belopp som «kr». Det gäller också i fakturavyn: `g·usd·fx·var·nej` ger
  «12 kr · på fakturan». Main visar samma tal med «engångsbelopp». Felet är loggat i arbetsordern.
- X-1 på en kvartalsfaktura. `hw·kvartal·ja` ger «Ni betalar idag 0 kr / år», «+0 kr» och «0 → 3 828». Den nya
  meningen «Fråga Tele2 om de kan ta över er hårdvaruskuld (32 328 kr)» innehåller också mains skuldtal, som är 3 gånger
  för högt (24 × 449 = 10 776). Main visar samma tal i «Om Tele2 absorberar er hårdvaruskuld (32 328 kr) …», under
  samma villkor. Felet är loggat som X-1 och väntar på sömdesignen.
- «talet står på raden i fyndet ovan» (Portfolio:1025) står också på main.

## Det som håller (avläst)

- Sviten på 754d8112: 2 782 tester, `# fail 0`, `# cancelled 0`.
- Påstående (6): `hardwareAdjustment` har samma värden på grenen som på main i 7 av 7 fall: g·eur·hw·ja,
  g·eur·otf·nej, hw·kvartal·ja, hw·kvartal·otf·ja, rest·bb+mob+hw·ja, en startavgift och en engångsavgift i modellens
  projektion. De jämförda fälten är `adjAnnualCost`, `hwAnnualCost`, `hwTotalRemaining`, `adjGross/Net/ArvoFee` och
  `breakEvenYears`. Detsamma gäller `netSaving`, `oneTimeFees` och `annualCost`. lib/hardware-installments.js och
  api/test-invoice.mjs ingår inte i diffen.
- Påstående (1) på SEK-fakturor:
  - Raden står «på fakturan» när den är typad `hardware`, `one_time_fee` eller `variable_usage`, när den är en
    startavgift och när den är en avgift i modellens projektion. Det gäller både i svaret och i rummet efter
    `refineFinding`.
  - Ett lagrat fynd utan sparade rader byts ut (FO-15, S2).
  - Suffixet har vanliga mellanslag (0 NBSP i lib/forensics.js).
  - Cachenyckeln innehåller `deploySha` (api/test-invoice.mjs:530), så inget gammalt «engångsbelopp» serveras ur KV
    efter en driftsättning.
- Påstående (2): renderade vyer (hw·kvartal·ja, g·eur·hw·ja, g·usd·fx·var·nej) innehåller inte «engång».
  «Inkl. 1 347 kr som inte ingår i årsberäkningen ovan» står där.
- Påstående (3): uppdelningen saknar etikett per rad, och noten står där. «Bara löpande rader räknas in i
  årskostnaden» stämmer bokstavligt (de räknade raderna är en delmängd av de löpande). Uppdelningen visas bara när de
  löpande raderna gånger multiplikatorn går jämnt upp mot `annual_cost` (lib/fakturarader.js). Meningen är svagare än
  mains «Poster som inte återkommer varje kvartal».
- Påstående (4) för SEK: domen säger «Vi fångade en kostnad», och räknaren säger «1 347 kr på en faktura». `acting`
  kräver `annualImpact > 0` eller `monthly > 0` (lib/lagesregister.js), så räknaren visar aldrig ett streck.
- Påstående (5): «Fråga Tele2 om de kan ta över er hårdvaruskuld (9 840 kr)» och «fråga Tele2 om de kan absorbera
  skulden vid avtalssignering» innehåller inget tal för utfallet. Ingen annan yta tar upp en övertagen skuld (grep i
  api/, src/).
- Mejlen (send-analysis, inbound-email, activate-intelligence) läser inte `leadFinding`, `metricText` eller
  `oneTimeFees` (grep).
- Vakterna mot `bd714be...HEAD` är gröna: claims-audit, pastaendevakt, hemlighetsvakt och commitkrav-intervall.
- Byggarens sond `scripts/screenshot-hardvara.mjs` (körd som en temporär kopia, sedan borttagen): grön på grenen. Mot
  mains bygge och handler är den röd på varje lagad kontroll, och motprovet med årstal är inte bland felen.
