commits: f833d8d66a1a0f4d637461a3f9dacce7ed0ab584
dom: MERGAS

# Fjärde blicken på hårdvaru-PR:en (f833d8d6)

Domen: rummets räknare och dom renderas likadant som på main i båda bredderna, och PR:ens ord är sanna i varje läge
jag prövat. Det enda undantaget är fall där beloppet eller etiketten var fel redan på main. PR:en har inte infört något
[KUND]-fel och inte gjort något vanligare, så den mergas.

Instrument: grenen på f833d8d6 och main (bd714beb) i en egen arbetskopia, som är borttagen efteråt. Handlern kördes
genom FV-instrumentet, i en temporär kopia av `tests/fakturakedjan/kor.mjs` som också skriver ut den lagrade raden. Varje
träd kördes med sina egna moduler. Fallen var kloner av instrumentets egna fall. Rummet byggdes som i
api/invoice-history.mjs (`refineFinding`, `byggUppdelning`, `buildBranchAnchors`, `berikaRader`, `byggRum`). Båda träden
byggdes med `CI=false npm run build` och renderades med Playwright i 390 och 1600 px. Räknaren lästes ur `.tally-k`:s
förälder och domen ur «Arvo bedömer»:s förälder. Sviten kördes med `node tests/run.mjs`. Varje sabotage skrevs med
`assert s.count(old) == 1` och återställdes från en kopia. `git status` var ren efteråt.

## Fynd

### L-1 · [KUND], förexisterande, utanför PR:en: el-varianten kallar hela summan «lagstadgade avgifter»

`oneTimeFees` är summan av `one_time_fee` och `hardware` (agents/test-invoice/extract.js:883). Etiketten väljs på
`elSkatterKr > 0` (src/pages/TestaFaktura/index.js:2124). Prompten typar påminnelseavgift och fakturaavgift som
`one_time_fee` (extract.js:107-108).
- **`el·skatt+paminnelse`:** energiskatt 1 493 kr, elcertifikat 20 kr och påminnelseavgift 60 kr ger «Inkl. 1 573 kr
  lagstadgade avgifter — ingår ej i årsberäkningen ovan.» Påminnelseavgiften är inte lagstadgad.
- **`el·skatt+hw`:** «Delbetalning laddbox, månad 3 av 36» på 250 kr, typad `hardware`, ger «Inkl. 1 763 kr
  lagstadgade avgifter …». Samma vy säger «250 kr · på fakturan».
- **Motprovet `el·skatt`:** «Inkl. 1 513 kr lagstadgade avgifter» är rätt.

Main renderar exakt samma text i alla tre fallen (390 och 1600 px). PR:en ändrar inte villkoret, alltså blir felet inte
vanligare. Det finns inte loggat i ops/ (grep «lagstadgade»: 0 träffar). Det ska in i arbetsordern som en egen punkt.
Hårdvarufallet har samma form som Å-1: en avbetalning som får en falsk etikett.

### L-2 · [KUND], förexisterande, utanför PR:en, loggat: fyndets belopp står i fakturans valuta

Det gäller `usd·fx·var·nej`, där bredband och mobil är en bytesfaktura, och `usdmob·fx·var·farsk`/`·gammal`, en
mobilfaktura utan byte. Båda har raden «Foreign transaction fee» på 12 USD, typad `variable_usage`.
- Fyndkortet säger «12 kr · på fakturan», både i fakturavyn och i rummet.
- Den lagrade raden är 126 kr, och samma vy säger «Exkl. rörliga avgifter (126 kr denna period)».
- Main säger «12 kr · engångsbelopp».

Talet och valutan är desamma som på main. PR:en byter bara enhetsordet, så felet blir inte vanligare. Felet är loggat
som «forensiken före valutan» (ops/ARBETSORDER-VAG1.md).

### L-3 · [KUND], förexisterande, utanför PR:en, loggat: rummets räknare och dom när fyndet saknar årstal

K-1-rummet och USD-mobilrummet säger «FÅNGAD KOSTNAD – kr per år», «Vi fångade – kr/år värt att åtgärda» och «talet
står på raden i fyndet ovan». Det är identiskt med main (se «Det som håller»). Felet är loggat som en egen punkt före
annat arbete.

### L-4 · [VAKT]: tre texter i PR:en påstår mer än som är sant

- **lib/forensics.js:25-26** säger att «på fakturan» är «sant för varje rad vi läst, oavsett radtyp». Det är inte sant
  för en rad i utländsk valuta (L-2).
- **ops/KORPLAN-VAG1.md:46** säger att «rummets dom och räknare skriver inget streck när fyndet saknar årstal». Efter
  A2 skriver de «– kr per år» och «– kr/år», avläst i rendering.
- **ops/ARBETSORDER-VAG1.md:414** säger att rummet «nu» skriver «Vi fångade en kostnad» och att räknaren visar radens
  belopp. Båda är backade av A2.

### L-5 · [VAKT], kvar och loggat (H-4, J-2): ytornas ord fäller inga tester i sviten

| Sabotage | Fällda |
|---|---|
| Rummets not åter «Poster som inte återkommer …» och vyns mening åter «engångskostnader — ingår ej …», tillsammans | 0 av 2 782 |
| `beloppsEnhet` ger «engångsbelopp» | 5 |
| ersättningen av ett lagrat fynd utan rader avstängd | 1 (FO-15) |

Byggarens sond fångar ytorna, men den ingår inte i sviten.

## Utanför klasserna (kosmetiskt, inget ord eller tal är fel)

Vid 1600 px står beloppen för raderna under «Ingår inte i årstakten» 14 px innanför de löpande raderna (högerkant 1 314
mot 1 328). `.u-rad` är ett rutnät med tre kolumner (src/pages/Kontoret/styles.js:835), och raden har nu två spann. Vid
390 px har raderna samma kant.

## Det som håller (avläst)

- **Sviten på f833d8d6:** 2 782 tester, `# fail 0`, `# cancelled 0`, exit 0.
- **Diffen mot main** i src/, lib/, api/ och agents/ rör tre filer. I src/pages/Portfolio/index.js rör den bara
  uppdelningen (rad 1584-1596). Räknaren (`Tally`) och domen (`DOMTEXT`/`Verdict`) är orörda i källan.
- **Räknaren och domen är mains.** Varje träd kördes med sina egna lagrade rader. I alla rum och båda bredderna var
  `innerText` för räknaren, domen och h1 identisk mellan grenen och main. Rummen var:
  - K-1-rummet: en Tele2-mobilfaktura med «Delbetalning iPhone 15 Pro, månad 12 av 36» typad `hardware`, och samma rum
    utan sparade rader;
  - USD-rummen: bredband plus mobil med byte, och samma rum utan sparade rader;
  - USD-mobilrummen utan byte, med färsk och med gammal kurs, och samma rum utan sparade rader;
  - ett bredbandsrum med flera fynd.
  
  För K-1-rummet och USD-mobilrummet var också `innerHTML` (utan klasser) identiskt, sha256 lika i båda bredderna.
  Motprovet är att instrumentet skiljer rummen åt: K-1 ger «Fångad kostnad – kr», och flerfyndsrummet ger «Möjlig
  nettobesparing 3 648 kr».
- **Fakturavyn, 14 fall i båda träden och båda bredderna:**

  | Fall | Grenen | Main | Läsning |
  |---|---|---|---|
  | K-1 | «Inkl. 449 kr som inte ingår i årsberäkningen ovan.», «449 kr · på fakturan» | «Inkl. 449 kr engångskostnader — ingår ej …» | grenen sann |
  | prorata | «Inkl. 50 kr som inte ingår …» | samma påstående | sant: delbeloppet ingår inte, raden räknas med fullt pris, 99 kr/mån i projektionen |
  | fast månadsavgift typad engångs | «Inkl. 49 kr som inte ingår …» | «engångskostnader» | grenen sann, main falsk |
  | elfaktura utan `el_skatter_kr` | «Inkl. 1 513 kr som inte ingår …» | «engångskostnader» | grenen sann |
  | flera fynd | «Inkl. 478 kr …» (29 + 449), fyndet «29 kr · på fakturan» | — | sant |
  | engångsfaktura med en löpande rad | «29 kr · per faktura» | samma | oförändrat |
  | `oneTimeFees` 0 (USD) | ingen Inkl.-rad | — | — |

  Flerfyndsfallet säger också «Fråga Tele2 om de kan ta över er hårdvaruskuld (10 776 kr).» Det är 24 × 449, utan tal
  för utfallet. Main sa där «… uppgår nettobesparing till 3 648 kr/år». Orden «engångs», «uppgår nettobesparing» och
  «Om ja är» står inte i någon av grenens 28 vyer.
- **Rummets uppdelning:** «Ingår inte i årstakten» och noten visas bara när de löpande raderna gånger multiplikatorn går
  ihop med `annual_cost` (lib/fakturarader.js:97). Då är «Bara löpande rader räknas in i årskostnaden» sann. Avläst:
  K-1 är 3 490 × 12 = 41 880, och flerfyndsrummet är 699 × 12 = 8 388. Prorata-rummet visar ingen uppdelning.
- **Ett lagrat fynd utan rader:** mains lagrade «449 kr · engångsbelopp» blir «449 kr · på fakturan» på grenen. Main
  behåller «engångsbelopp».
- **Mejlen:** FV-instrumentets analys-, svars- och aktiveringsmejl bär inget av orden i de 14 fallen. send-analysis,
  inbound-email och activate-intelligence läser inte `metricText`, `oneTimeFees` eller `leadFinding` (grep).
- **Vakterna mot bd714be...HEAD:** claims-audit, hemlighetsvakt, pastaendevakt och commitkrav-intervall är gröna.
  Byggarens sond `scripts/screenshot-hardvara.mjs` är grön på grenen. Den kördes som en temporär kopia, som är
  borttagen.
- **Ej prövat:** en modellprojektion som bär en engångsavgift i läget `auto`. Fallet gick till `review_queue` i båda
  träden, och där visas ingen Inkl.-rad. Inte heller prövat är en faktura med bara belopp inklusive moms.
