commits: 79ef337c60c14f55b91f34c3af6fc376d3b0cdae
dom: MERGAS

# Tredje blicken på prisbeskedet (79ef337c, F2.1)

Granskningen gäller 79ef337c mot `origin/main` (merge-bas 514619f9). Uppdraget var att hitta var det gröna är osant. Inget är lagat här.

## Domen

**MERGAS.** PR:en har inte infört någon [KUND] och inte gjort något befintligt [KUND] vanligare, och modellens text filtreras som på main (avläst). Påstående 1, att varje kundyta säger samma sak, är ändå falskt. /intelligence och /aktivera säger «Ni behåller 80% av allt vi sparar er», och både KM-19 och sonden släpper meningen (R-1, förexisterande).

- 5 fynd: 2 förexisterande [KUND] utanför PR:en (R-1 och R-4) och 3 [VAKT] (R-2, R-3 och R-5).
- Q-1 är lagad. P-1, P-3, P-4 och P-6 är fortfarande strukna.

## Fynden

**R-1 [KUND], förexisterande och inte vanligare, men inom PR:ens syfte: /intelligence och /aktivera säger «Ni behåller 80% av allt vi sparar er».**
- Meningen står i `src/pages/Intelligence/index.js:217` och `src/pages/Aktivera/index.js:171` («Regel 2»). Den säger att arvodet är 20 % av all besparing, utan slutdatum. Andra kundytor säger annat:
  - registret: 20 % av första årets besparing, som en engångsavgift;
  - startsidans kort: «Från år två tillfaller hela besparingen er»;
  - villkorens §3.2: «Fr.o.m. år 2 tillfaller hela besparingen Kunden».
- Avläst i DOM:en på PR:ens bygge (`m4-dom.mjs`, 1600 px): /intelligence och /aktivera visar meningen, och startsidan och /villkor visar meningen om år två.
- Knappen «Aktivera bevakningen» i rummets bytesruta leder till /aktivera (`Portfolio:1695`). Kunden kommer alltså dit med ett klick från PR:ens rad «efter Arvos arvode · 20 % av första årets besparing» (`Portfolio:1672`).
- KM-19 skannar båda filerna men släpper meningen (`m3-km19-skanning.mjs`, 290 filer). Motprovet «Inga fasta avgifter.» fälls av samma instrument. Sonden läser bara startsidan, /bias och /villkor, och dess BLIND-rad nämner inte de två sidorna.
- Meningen står likadant på main (`git show origin/main`, samma rader). Fables gränssnittsanalys har redan sett den (`ops/ANALYS-GRANSSNITT-FABLE.md:130`). Inget i diffen gör att den visas oftare. Den ska loggas som en egen punkt.
- Samma klass på en annan rad: fakturavyns bytesruta säger «Ni sparar X/år — Arvo tar 20 % av det» (`TestaFaktura:2729`) utan att säga att arvodet bara gäller första året. Raden stod så på main.

**R-2 [VAKT]: påstående 2 hålls fast av tre meningar, inte av mains lista.**
- Påståendet är sant (avläst, `m1-filter.mjs`). Följande är identiskt med main:
  - `LOFTEN_UTAN_MEKANISM` (27 av 27), `KOHORTPASTAENDE` och `PROVENIENS_OCH_ENHET`;
  - källtexten i `kundensMotivering`, `kundensSteg` och `arLofteUtanMekanism`.
  - 17 meningar ger samma utfall på båda. Motprovet: en lista med en extra form ger «olika».
- S1 lade tillbaka sex av de gamla formerna i `LOFTEN_UTAN_MEKANISM`, bland dem «inga fasta avgifter», «börjat gälla» och «första faktura från den nya leverantören». Hela sviten förblev grön (0 av 2 784 föll).
- Med sabotaget stryks «Lunar Business har inga fasta avgifter.» och två bytessteg (`m2-sab1-beteende.mjs`). KM-19:s motprov prövar bara tre meningar (Zettle, «efter genomfört byte» och «kontrakterade priser») och inget bytessteg.
- Commitmeddelandets «en prisform åter i modellfiltret → 1 test föll» gäller alltså bara de tre formerna.

**R-3 [VAKT]: KM-19 hoppar över registerfilerna helt, och den märker inte när en sida faller ur skanningen.**
- S3c: meningen «Vi tar betalt först när pengarna landat.» lades in i `ANSVARSGRANS.niAgerar` och i spegeln. Hela sviten förblev grön (0 föll).
  - Texten visas på startsidan (FAQ:n och kortet), i fakturavyn, i rummet och i bekräftelse- och aktiveringsmejlet (grep).
  - KM-19 prövar bara tre poster i registret: `arvode`, `arvodeKort` och `neutralitet`.
  - Motprovet S3d: samma mening i startsidans kod fälls av KM-19.
- S4: startsidan importerades som `'./pages/Landing/index.js'`, och «Inga fasta avgifter» lades in i dess kod. Inget test föll.
  - Mönstret som hittar de routade sidorna missar den importen.
  - Premisskontrollen gäller bara villkoren, och `filer.length > 200` är ett totaltal som inte märker att en sida saknas.
  - KM-05 använder samma logik. Sonden hade sett startsidan, men inte fakturavyn, rummet, /intelligence eller /aktivera.

**R-4 [KUND], förexisterande: villkoren kallar sig «hela avtalet» men säger att Intelligence «avtalas separat».**
- Raderna är `Villkor:20` och `:90-92`. PR:en skrev om båda styckena.
- Att villkoren är hela avtalet var falskt redan på main. Där såldes Intelligence för 1 995 kr/mån utanför villkoren, och villkoren sa «Inga fasta avgifter». Med PR:en får läsaren veta vad Intelligence kostar, och motsägelsen syns nu i själva dokumentet.
- Fyndet hör till omskrivningen av villkoren i del 2–4.

**R-5 [VAKT]: arbetsorderns mening om vakterna stämmer inte efter lagningen.**
- `ops/ARBETSORDER-VAG1.md` säger «KM-05 fäller de gamla formerna i varje kundyta och KM-19 i villkoren».
- Efter 79ef337c är det bara KM-19 som fäller formerna. I S3d föll KM-19, men inte KM-05.

**Loggas, förexisterande och utanför PR:en:** `make-blueprints/arvo-outreach-writer.json:81` instruerar en modell att skriva kalla mejl med «Inga fasta avgifter, success-fee». Jag har inte kontrollerat om blueprinten används.

## Det som håller (avläst)

- Sviten på 79ef337c: 2 784 tester, 2 784 godkända, `# fail 0`, `# cancelled 0`, exit 0.
- Påstående 2 stämmer (R-2, första punkten). Q-1 är lagad: meningarna om Zettle och Lunar, «kontrakterade priser» och «Efter genomfört byte» står kvar, precis som på main.
- Bygget går igenom (`CI=false npm run build`, exit 0), och sonden är grön mot PR:ens bygge. Sabotaget «Inga fasta\n avgifter», brutet över en radbrytning i /bias, gjorde sonden röd (2 fel) medan KM-19 förblev grön (P-7, redan loggad).
- KM-19 kan fälla (S3d). Spegeln är lika registret (sviten).
- Mejlet och PDF:en, med och utan byte (`m5`):
  - sidfoten och bytesraden använder `PRISBESKED.arvodeKort`;
  - leverantörsmeningarna i motiveringen står kvar;
  - PDF:en är en sida, och sidfoten ryms på en rad.
- DOM:en (`m4`): startsidan och /bias visar «första årets besparing» och «engångsavgift». /villkor visar «engångsavgift» och «Fr.o.m. år 2».
- P-1, P-3 och P-4 är fortfarande strukna. «ingen fast avgift» och «utan kostnad tills» finns inte i routad kod (grep). De finns bara kvar i `LandingJuli26`, som inte är routad.

Skript och utfall finns i scratchpadens `lins-pris3/`.
