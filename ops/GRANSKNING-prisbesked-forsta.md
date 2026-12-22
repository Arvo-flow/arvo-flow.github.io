commits: 387294dfe7c77a40b7974bd459ae9007c93b8399
dom: BLOCKERAR

# Första blicken på prisbeskedet (387294df, F2.1)

Granskningen gäller 387294df mot `origin/main` (514619f9). Uppdraget var att hitta var det gröna är osant. Inget är lagat här.

## Domen

**BLOCKERAR.** PR:ens påstående, att ingen kundyta säger «inga fasta avgifter» eller ger ett annat arvodesbesked, är falskt på dess egna sidor. Villkoren bär i dag både «Vi tar ingen fast avgift» och PR:ens nya «1 995 kr/mån» (P-1). KM-19 och sonden är gröna eftersom de inte känner igen formen.

- 9 fynd: 6 [KUND] (P-1 till P-6) och 3 [VAKT] (P-7 till P-9).
- P-1 och P-6 är införda av PR:en. P-2, P-3 och P-4 ligger inom PR:ens syfte, på rader eller sidor som PR:en skrev om. P-5 är förexisterande och ligger utanför PR:en.

## Fynden

**P-1 [KUND], infört av PR:en: villkoren säger «Vi tar ingen fast avgift» på samma sida som «1 995 kr/mån».**
- Sammanfattningen överst i `src/pages/Villkor/index.js` (rad 39) står kvar: «**Besparingsarvode.** Vi tar ingen fast avgift.»
- PR:en strök «Inga fasta avgifter» ur ingressen och §3.1 och skrev in «Arvo Intelligence … kostar 1 995 kr/mån och avtalas separat» i §3.1. Före PR:en var villkoren eniga med sig själva om att det inte fanns några avgifter. Nu motsäger avtalstexten sig själv.
- Avläst i DOM:en på PR:ens bygge (`m2-dom.mjs`, 1600 px): /villkor bär både «Vi tar ingen fast avgift» och «1 995 kr/mån och avtalas separat».
- Spärren släpper formen (`m1-regex.mjs`). Motprovet «Inga fasta avgifter.» fälls.
- KM-19 säger «villkoren säger något annat om arvodet eller avgifterna än registret» och är grön. Sonden är grön (exit 0).

**P-2 [KUND], inom PR:ens syfte: underlaget för arvodet beskrivs på två oförenliga sätt.**
- Startsidan säger «20 % *av kontrakterad besparing*» direkt ovanför PR:ens nya rad «Arvodet: 20 % av första årets besparing …». FAQ:n svarar «Vår fee baseras på kontrakterade priser vid avtalssignering», och rubriken säger «dokumenterad i avtal».
- Villkoren säger något annat. §3.1, omskriven av PR:en, säger «realiserad besparing — den skillnad som faktiskt uppstår». Den nya ingressen säger «utgår bara på en besparing som faktiskt uppstår». §3.3 i samma fil låter hela avgiften förfalla när kunden avslutar det nya avtalet i förtid, alltså när besparingen inte uppstår.
- Koden räknar på den beräknade besparingen från förberedelsen (`switcharvode.js`: `arsbesparing`).
- PR:en tog bort FAQ:ns brygga mellan de två («visar era fakturor senare att besparingen inte landat, justerar vi arvodet»). Spärren fäller «kontrakterade besparing» men släpper «kontrakterad besparing» och «kontrakterade priser» (`m1-regex.mjs`). Allt det här är avläst i DOM:en.

**P-3 [KUND], inom PR:ens syfte och på en rad PR:en skrev om: offertflödet lovar ett arvode som Bias och offertmejlet säger inte finns.**
- `TestaFaktura` rad 1842: offertformuläret i `requiresQuote`-grenen visar nu `ANSVARSGRANS_TEXT.arvode` («Genomför ni bytet utgår ett arvode om 20 % …»).
- Följande kategorier är oreviderade och når dit (`m4-offert.mjs`): skrivarleasing, leasing-bil, utrustningsleasing, larm-bevakning och båda försäkringskategorierna.
- Bias, också omskriven av PR:en, säger för Företagsleasing och Företagsförsäkring «Ingår i prenumerationen». Offertmejlet för samma inskick säger «**Ingen bytesavgift.** Skrivarleasing byts inte av oss».
- Förexisterande i sak: raden sa 20 % även på main.

**P-4 [KUND], inom PR:ens syfte (e-postgrinden som PR:en skrev om): «utan kostnad tills ni sparar».**
- `TestaFaktura` rad 2955, i grinden `saving_limit`.
- Raden betyder detsamma som den redan spärrade «fakturerar aldrig förrän ni sparar». Spärrens skäl är «Intelligence faktureras månadsvis oavsett besparing».
- Spärren släpper den (`m1-regex.mjs`).
- Förexisterande.

**P-5 [KUND], förexisterande, utanför PR:en: koden räknar inte arvodets tidpunkt och underlag som texten säger.**
- `arvodeskoen` köar arvodet 90 dygn efter `applied_new` («New supplier received our application»), inte tre månader efter `live`.
- Mätt i `m3-karens.mjs`:
  - Ett byte som blev aktivt 60 dygn efter ansökan köas 30 dygn efter aktiveringen.
  - Ett byte som aldrig aktiverats köas.
  - Ett byte där ansökan och aktiveringen sker samma dag köas på dygn 90, två dagar före tre kalendermånader.
  - Motprovet: dygn 88 hålls.
- I den förberedande modellen finns ingen mekanism som ser aktiveringen.
- Texten följer avtalets §3.2, som stod så redan på main. Felet sitter i koden, som PR:en inte rör. Arvodeskörningen bygger ett underlag och fakturerar inte (avläst i `lib/arvodeskorning.js`). Liggarens storlek är inte ommätt här.
- Fyndet loggas i arbetsordern.

**P-6 [KUND], infört av PR:en (omskriven mening): «Vi jämför mot verifierade publika listpriser … och vi räknar aldrig en besparing vi inte kan belägga».**
- Meningen är startsidans nya FAQ-svar.
- Den är osann för el, som samma sida räknar till underlagskategorierna:
  - `BRANCHINDEX.el.source` är `'estimated'`.
  - `computeElRecommendation` ger ett byte mot Arvos eget index (EL-REC-13: grossSaving 500 → shouldSwitch).
  - Fakturavyns bytesruta skriver själv «Pris ej verifierat mot publik lista».
- Föregångaren («verifierade marknadsdata — … ramavtalsdata och faktiska operatörspriser») överdrev också.

**P-7 [VAKT]: KM-05 och KM-19 läser rad för rad, och en form som bryts över en JSX-radbrytning syns inte.**
- S1a: «syns i era\n egna böcker» i Bias → KM-05 grön (20/20). Motprovet S1b, samma form på en rad → KM-05 röd.
- S2a: «Inga fasta\n avgifter» i villkoren → KM-19 grön. Motprovet S2b, på en rad → KM-19 röd.
- Sonden normaliserar blanktecken (`replace(/\s+/g, ' ')`, avläst i koden men inte körd med en radbrytning) och bör alltså se radbrytningarna, men bara på sina tre sidor.

**P-8 [VAKT]: «säger samma sak» är obundet.**
- S3: registret och spegeln ändrades konsekvent, «tre» → «sex månader». Hela sviten blev grön (2 783 av 2 783).
- Kopior som inte följer med: Bias (åtta tabellrader och brödtexten), villkorens §3.2, rummets «20 % av första årets besparing» och startsidans FAQ-svar 3.
- Sondens krav är literaler, inte `PRISBESKED_TEXT` (avläst, rad 151–153). Efter en ändring av registret skulle sonden alltså fälla startsidan, som följer registret, men inte Bias, som inte gör det (slutsatsen är dragen ur koden, inte körd).
- KM-19:s krav på «3 månader efter att det nya avtalet aktiverats» i villkoren stod uppfyllt redan på main.

**P-9 [VAKT]: sondens och spärrens lista över gamla former är för smal.**
- Den saknar «ingen fast avgift», «kontrakterad besparing», «kontrakterade priser» och «utan kostnad tills ni sparar».
- Sonden är grön på PR:ens bygge medan P-1 och P-2 står i DOM:en på dess egna sidor.

**Loggas, förexisterande och utanför prisbeskedet:**
- Samma `saving_limit`-modal (P-4) säger att Arvo «sköter varje byte — från uppsägning till nytt avtal», lovar «hela er leverantörsreskontra» och skriver «identifierat besparingar». Ingen av formerna fälls av spärren: dess mönster kräver «hela bytet», «hela reskontran» och «identifierad(e)».

## Det som håller (avläst)

- Sviten på 387294df: 2 783 tester, 2 783 pass, `# fail 0`, `# cancelled 0`, exit 0.
- Bygget (`CI=false npm run build`) går igenom. Sonden är grön mot PR:ens bygge. Motprovet mot mains bygge är inte omkört här.
- KM-05 och KM-19 kan fälla: S1b och S2b gav ett fällt test var.
- PDF:en har en sida på main och på PR:en, med och utan byte. Sidfoten med det längre beskedet ryms på en rad (pdftotext, pdftoppm).
- Mejlets arvodesrad visas bara med byte (`harByte` kräver `suggestedAnnualCost > 0`). Ingen modelltext i `agents/` bär ett arvodesbesked.
- «1 995 kr/mån och avtalas separat» stämmer med premiumgrinden: premium är en beviljad rad, och grundaren hör av sig (`LOFTEN.intelligenceAnmalan`). Det finns ingen fakturering (`lib/premiumkrets.js`, BLIND).
- Registrets egna meningar fälls inte av spärren (`m1-regex.mjs`), och spegeln är lika registret.

Instrumentfel under granskningen: mitt första sabotageskript gjorde å och ö till mojibake (`unicode_escape`). S1b blev då falskt grönt och S2 träffade noll ställen. Skriptet rättades, och alla fyra kördes om. Skript och utfall finns i scratchpadens `lins-pris1/`.
