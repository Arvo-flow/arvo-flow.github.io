commits: 3c9e5e3e5b33b924ae4dcfd451015a739b02aa4e
dom: BLOCKERAR

# Första blicken på PR #100, «Spärren»

**Domen i en mening:** inloggningen öppnar kvotspärren, men kunden som gjort tio analyser samma dag möter direkt nästa tak,
och rummet hen loggar in till säger att den första fakturan inte har kommit.

**Så mättes det.** De riktiga handlerna (`api/test-invoice`, `validate-magic`, `auth/request-magic-link`, `invoice-history`,
`kontor-ingest`) kördes bakom en lokal server med testkedjans stubbar (`tests/fakturakedjan/register.mjs`), och den byggda
sajten kördes i Chromium 158 mot dem. Magic-tokens och lagrade rader svarade ur minnet. IP-räknaren sattes till 0 från start (se V2).
Sonderna är borttagna. Ingen produktion, inget nät och inga riktiga nycklar användes.

## Blockerar

### F1 [KUND], infört: «Logga in för att fortsätta» är osant samma dag
Tio analyser på sidan, sedan den elfte filen, hela vägen i webbläsaren:
- Spärren: «Ni har använt era fria analyser. Logga in för att fortsätta.»
- Kvittot: «Öppna länken, så fortsätter ni där.»
- Länken öppnad: «✓ Inloggad som …». Filen är borta och väljs igen.
- Nästa analys: «**Taket på 10 analyser per dygn är nått här på sidan. Försök igen i morgon.**»

`FREE_SUCCESSFUL` och `RATE_LIMIT_MAX` är båda 10, och IP-taket frågar aldrig efter sessionen. Tio i ett svep är det flöde GK-03
säger är avsikten. **Motprov:** samma session från en annan IP ger 200, `auto`, och raden bär kundens adress.
GK-07 såg det inte, eftersom den bara laddar kvoträknaren och aldrig IP-räknaren.

### F2 [KUND], meningen införd på skärmen: «Försök igen i morgon» och «per dygn»
Taket räknar inte dygn. Varje analys förlänger fönstret med 24 timmar (`set(…, { ex: 24 h })`). Mätt med en KV som respekterar utgångstiden:
- Tio analyser kl. 15–16. Dagen efter kl. 09.00 och 14.00: 429 med «Försök igen i morgon» en gång till. Kl. 16.01 går det.
- Två analyser om dagen, tio minuter tidigare varje dag: 429 på dag 6, med noll analyser den dagen.
- **Motprov:** 26 timmar mellan passen ger 200 alla sju dagar.

Räkningen är förexisterande. Rutans «i morgon» är ny (main visade «Kontakta oss på …»), och inloggade som fortsätter når taket oftare.

### F3 [KUND], vanligare: cachen bär besökarens inloggning i avtalsklockans text
PR:en tar `gate` och `gateType` ur cachen. `contractClock.text` ligger kvar. Mätt på en faktura med bindningsslut:
- Anonym → spärr → inloggning → samma fil: svar ur cachen, **0 rader lagrade i rummet**, och kortet säger «Vi har ingen e-postadress
  kopplad till den här analysen, så ingen påminnelse kan skickas härifrån».
- **Motprov**, ny fil med samma session: 1 rad med adressen, och «Vi mejlar er 20 februari 2027 och 15 mars 2027».
- Omvänt: en anonym besökare med samma fil får den inloggades «Vi mejlar er …», med 0 rader lagrade. Det löftet har ingen mottagare.

Mekanismen finns på main. Där slutade spärren på /connect. Nu leder den till inloggning och en omladdad sida utan fil, så
kunden laddar upp samma faktura igen. Det är just den vägen som träffar cachen.

### F6 [KUND], vanligare: efter inloggningen är kundens tidigare analyser borta ur rummet, utan ett ord
Tre fakturor i en bunt, anonymt («3 av 3 klara»), sedan inloggning. `/portfolio` visar dörren för en ny kund: «INNAN FÖRSTA FAKTURAN».
- Klientens fråga (bara `session`): 0 analyser, `frånDennaEnhet` 0.
- **Motprov**, samma session plus rummets nyckel: 0 analyser, `frånDennaEnhet` **3**.

Rummet har en färdig mening för läget («N analyser till finns på den här datorn»). Den kan aldrig visas för en inloggad, eftersom
`loadOffice` utelämnar nyckeln när en session finns (`src/pages/Portfolio/index.js`). Filen är orörd av PR:en, men PR:en skickar
nu varje kund med tio analyser den vägen.

### F4 [KUND], förexisterande men i PR:ens eget syfte: bunten vid taket säger ingen väg
Tre filer över taket: «0 av 3 klara · 3 misslyckades», och «Misslyckades» på varje rad. Varken taket, «i morgon» eller vidarebefordran nämns.
Serverns text sparas i `inv.error` och renderas aldrig. Påståendet «Beskedet vid ett tak säger en väg som finns» gäller alltså en faktura, inte en bunt.

### F7 [KUND], infört, lätt (två stycken; klassade så vid tvekan)
- Den första fliken, där filen är vald, läser inte sessionen som länken gav i en annan flik. Den säger fortfarande «Logga in för att
  fortsätta» till en inloggad kund. En omladdning löser det.
- Efter ett misslyckat utskick (502), stäng rutan och öppna den igen: «Något gick fel. Försök igen om en stund.» visas innan något
  skickats. `gateLank` nollas när rutan öppnas, `gateFel` gör det inte.

## Blockerar inte: förexisterande [KUND], loggas

- **F8, tyngst: rummets filväljare skickar ingenting i Chromium.** `onPick` läser `e.target.files`, tömmer fältet och skickar sedan
  listan vidare. Listan är levande: 1 fil före tömningen, 0 efter. Vald via filväljaren: **0 anrop**, inget besked. **Motprov:** samma fil
  släppt på ytan ger 1 anrop. Raden är densamma på main. Den är synlig för kunder och bör gå före annat arbete, i en egen PR. Den
  stänger också den väg en inloggad kund annars hade haft förbi F1. Safari och Firefox är inte prövade.
- **F5:** rummets egen spärr säger «… eller aktivera ert konto — så fortsätter vi». Den vägen finns inte. Det är inloggningen som öppnar.
  Samma ord står i reservtexten för 429 (den är läst, inte körd).

## [VAKT]

- **V1:** eget sabotage: `AuthContext` sparar inte sessionen efter länken. Sviten 2794 av 2794 grön, sonderna `sparren` och `rumsnyckel` gröna.
  Verkan kontrollerad i webbläsaren: `session sparad: false`. Sonden lägger in sessionen själv, så steget länken → inloggad, hela PR:ens
  löfte, prövas av ingen.
- **V2:** testkedjans KV-stubbe svarar med en valutakurs på varje osatt nyckel som matchar `rate`, och `ratelimit:ip:` gör det. IP-taket
  slår därför aldrig till i kedjan om räknaren inte sätts. Det är så F1 kunde vara grön. Förexisterande.
- **V3:** formen `koppla (er|era|ert)? (fortnox|visma)` stryker sanna meningar ur modellens text («Ni behöver inte koppla Fortnox»,
  «koppla Fortnox till er bank») och släpper «Koppla din Fortnox», «Koppla in Fortnox», «Kopplar ni Fortnox» och «Anslut Fortnox».
- **V4 (läst, inte kört):** `api/fortnox/callback.mjs` skickar fortfarande fel till `/connect?error=…`, som nu blir startsidan utan besked. Ingen sida länkar dit.

## Prövat och håller

- En utgången session, en adress i kroppen (`email`, `userEmail`), fel `bypass` och en session som objekt: raden lagras utan adress.
  Motprov: en giltig session ger adressen. Ingen väg in i någon annans rum hittad.
- `gate` sparas inte i cachen. Commitens sha ingår i cachenyckeln, så gamla rader läses inte efter en deploy (nyckeln läst i koden).
- Bunten landar i rummet, anonymt under rummets nyckel. Ingen läser längre `bypass` ur `validate-magic`.
- Kvittot «Vi har skickat en inloggningslänk» visas inte när utskicket faller.
- Egna sabotage, ett i taget: spärren öppnas av en adress i kroppen (RN-07 föll, inte GK-07) · `gateType` kvar i cachen (GK-08) ·
  kvittot före felkontrollen (GK-06) · 429-rutan utan väg (sviten grön, sonden `sparren` röd med 4 kontroller).
- Hela sviten på den granskade commiten: 2794 gröna, 0 fel, 0 avbrutna. Sonden `sparren` grön.
- Atlassianraden och klickprismeningen: bara text är borttagen. `saas-devtools` nollas av kod efter modellen, och klickprisets tal räknas som förut (läst).

## Inte prövat

Riktigt inloggningsmejl, Safari och Firefox, globaltaket på skärmen, bunten som inloggad, och `screenshot-kundmeningar`.
