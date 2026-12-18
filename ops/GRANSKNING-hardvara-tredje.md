commits: 44bf5e3f7338fe87eee1c290a8f8dbfe8a6bc6e5
dom: BLOCKERAR

# Tredje blicken på hårdvaru-PR:en (44bf5e3f)

Domen: rummets räknare och dom visar inte längre ett radbelopp utan årstal, och RR-19 och sonden fäller den lagning
som återinför det. Men underraden följde inte med etiketten. «Inget leverantörsbyte krävs» står nu under «Fakturor
i rummet N fakturor», alltså som ett omdöme om rummets fakturor. Det är [KUND] och infört av 44bf5e3f, så PR:en
blockeras. Fyndet har en annan form än J-1: det är ett omdöme, inte ett belopp i rummets rubrik.

Instrument: grenen på 44bf5e3f. Jämförelsebyggen på 754d8112 och main (bd714beb) i en egen arbetskopia, som är
borttagen efteråt. Rummen byggdes som i `scripts/screenshot-hardvara.mjs`, med `refineFinding`, `byggUppdelning`,
`buildBranchAnchors`, `berikaRader` och `byggRum`. Varje träd byggdes med `CI=false npm run build` och renderades med
Playwright i 390 och 1600 px. Sonderna var temporära kopior och är borttagna. Sviten kördes med `node tests/run.mjs`.
Varje sabotage skrevs med `assert s.count(old) == 1` och återställdes från en kopia. `git status` var ren efter varje
körning.

## Fynd

### K-1 · [KUND], infört: underraden «Inget leverantörsbyte krävs» står nu under ett antal fakturor

Etiketten och talet bytte gren (`acting && fyndArstal`). Underraden står kvar på `acting`
(src/pages/Portfolio/index.js:1113). Rummet nedan har en Tele2-mobilfaktura med avbetalningen «Delbetalning iPhone 15
Pro, månad 12 av 36» (449 kr, `hardware`). Läget är `fynd` och `ovissa` är true, eftersom abonnemanget inte är
bekräftat. Rummet renderades i 390 och 1600 px.

- **Grenen:** Index-kortet säger «Vi kan inte bedöma allt ni betalar mot listpris än, så vi sätter ingen samlad
  poäng». Kortet bredvid säger «FAKTUROR I RUMMET 1 faktura · Inget leverantörsbyte krävs — kostnaden åtgärdas
  direkt mot fakturan. Se fyndet ovan.»
- **Samma rum utan fyndet, på grenen:** «FAKTUROR I RUMMET 1 faktura · Vi kan inte bedöma allt ni betalar mot
  listpris än, så vi sätter ingen samlad poäng.»
- **754d8112:** «FÅNGAD KOSTNAD 449 kr på en faktura · Inget leverantörsbyte krävs …»
- **Main:** «FÅNGAD KOSTNAD – kr per år · Inget leverantörsbyte krävs …»

Före 44bf5e3f gällde meningen alltså den fångade kostnaden. Nu står den i den plats där kortet säger något om rummets
fakturor, och de andra grenarna använder platsen för just det. En avbetalningsrad på fakturan gör att kortet slutar
säga «vi kan inte bedöma» och i stället säger att inget byte krävs, trots att mobilbytet hålls inne för att
abonnemanget är obekräftat. MS-13 strök «Inget byte rekommenderas i dag» av samma skäl. Fables beslut löd «räknaren
visar antalet fakturor (samma gren som utan fynd)», men underraden fick inte samma gren. Varken RR-19 eller sonden
prövar underraden, och sonden är grön på grenen.

**Obs för lagningen, prövat (P1, inte ett sabotage):** att flytta underraden rakt till utan-fynd-grenen
(`: acting && fyndArstal`) ger i samma rum «Ni ligger i nivå med verifierat listpris — inga byten på bordet just nu».
Det är falskt, eftersom `omatt` och `berom` är falska i läget `fynd`.

### K-2 · [KUND], förexisterande, utanför PR:en: med årstal når fakturans valuta räknaren och domen

Fallet: en USD-faktura med raden «Foreign transaction fee» typad `recurring_subscription`. Forensiken gav `monthly`
12 USD, och den lagrade raden är 126 kr. `refineFinding` räknar `annualImpact = monthly × perAr` = 144
(lib/forensics.js:310).

- **Grenen och main (bd714beb), 390 och 1600 px:** «FÅNGAD KOSTNAD 144 kr per år» och «Vi fångade 144 kr/år värt att
  åtgärda». Rätt tal är 1 512 kr/år.

PR:en ändrar inte `annualImpact` (`git diff bd714beb HEAD -- lib/forensics.js` rör bara `metricText`). Felet blir
alltså inte vanligare. Fable avgränsade beslutet till fynd utan årstal. Det här fyndet ska därför inte utlösa
stoppvillkoret, och att backa till mains rendering hade inte lagat det. Arbetsorderns egen punkt («forensiken före
valutan») nämner fyndkortet och lagrade fynd. Den behöver också nämna rummets räknare och dom med årstal, och svepet
över SEK, EUR och USD ska pröva dem. Att ingen kund ser felet i dag är inte avläst, så felet räknas som synligt
(avgränsningen 22 okt).

### K-3 · [VAKT]: RR-19 låser stavningar, inte att källan inte kan rendera beloppet

Testets kommentar säger «här låses att källan inte kan rendera beloppet». Sabotagen mot hela sviten (2 783 tester):

| ID | Sabotage | Fällda |
|---|---|---|
| S1 | räknaren åter som på 754d8112 (etikett och tal) | 1 (RR-19) |
| S1b | bara talet åter, etiketten kvar | 1 (RR-19) |
| S5 | domen bär `fmtNum(roomFinding?.monthly)` på nästa rad | 1 (RR-19) |
| S6 | etiketten i dubbla citattecken, utan årstalsvillkor | 1 (RR-19, premissen) |
| S2 | J-1 åter via `rum.fynd.monthly`, etiketten `acting && (fyndArstal \|\| acting)` | 0 |
| S3 | talet utan `fyndArstal`, etiketten kvar («– kr per år») | 0 |
| S4 | domen bär `{roomFinding?.metricText}` | 0 |
| S5b | domen bär `fmtNum(roomFinding?.annualImpact)` på nästa rad | 0 |

S2, S3 och S5b fångas av sonden, men sonden ingår inte i sviten (H-4/J-2-familjen).

### K-4 · [VAKT]: sonden ser inte fakturans valuta i domen när beloppet kommer som `metricText`

Med S4 byggd säger USD-rummets dom «Vi fångade en kostnad på en faktura (12 kr · på fakturan).» Sonden är ändå grön
i 390 och 1600 px. Den söker i hela sidans text, och fyndkortet bär redan «12 kr · på fakturan». Mönstret
`12 kr ?(på en faktura|per år|\/ ?år)` träffar inte heller den formen. Kontrollen av domen behöver läsa domens
element.

## Det som håller (avläst)

- Sviten på 44bf5e3f: 2 783 tester, `# fail 0`, `# cancelled 0`, exit 0.
- Etiketten och talet har samma villkor. «Fångad kostnad» visas bara när `annualImpact` är större än 0, och aldrig
  utan belopp eller med ett streck. Sonden på grenen är grön. Motprovet med årstal ger «Fångad kostnad 5 388 kr per
  år», och rummen utan årstal har ingen «Fångad kostnad».
- Utan årstal når inget belopp och inget streck räknaren eller domen. SEK- och USD-rummet ger «Vi fångade en kostnad
  på en faktura» och «Fakturor i rummet 1 faktura». Det gäller i båda bredderna.
- Räknarens tal är `counts.fakturor`, samma källa som radarn (`radarRader(counts)`). Avläst: «Fakturor 1 · Prissatta
  0 · Mottagna 1» bredvid «Fakturor i rummet 1 faktura». Talen går ihop.
- Meningen är sökt, inte bara funktionen. `annualImpact` och `.monthly` med «kr» renderas bara i Portfolio (räknaren
  och domen) och i FindingCard. TestaFaktura renderar fyndet bara genom FindingCard. Mejlen (send-analysis,
  inbound-email) läser inte fyndet.
- RR-19 fäller ett återinfört radbelopp (S1, S1b, S5) och blir inte grön av tomhet (S6).
- Sonden ser USD-rummets «12 kr» när radbeloppet återinförs. S1 och S1b gav rött i båda rummen, i 390 och 1600 px. I
  S1b stod etiketten kvar, så det var «12 kr»-mönstret som slog till.
