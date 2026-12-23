commits: f87431663ca8cec067658193a7c0d336db4ee0b8
dom: BLOCKERAR

# Tredje blicken på PR #100, «Spärren»

**Fyra [KUND] blockerar: H1, H2, H3 och H6. Alla är införda av den här lagningen.** H2 väger tyngst. H3 är ovanligt, H1 och H6 är sällsynta.
G1–G7 är borta i de fall som förra domen beskrev. Två egna misstankar föll när jag prövade dem, och de står längst ner.

Mätt med de riktiga handlarna, en lokal Postgres 16, KV i minnet, AI-stegen som stubbar och den byggda sajten i Chromium. Motprovet är
origin/main (cb3c726c) i samma uppställning.

### H1 [KUND], infört: när räknaren (KV) inte går att nå säger rummet «Dagskvot nådd»
- **Kört:** inloggad kund långt under taket (en faktura på kontot), KV:s räknare kastar fel, en PDF i rummet. Rubriken blir «Dagskvot nådd», och
  under den står «Vi kan inte verifiera kvoten just nu. Det är vårt fel, inte ert — försök om en stund.» Samma vid 390 och 1600 px.
- **Motprov:** main säger «Tillfälligt serverfel · Något gick fel på vår sida — försök igen om en stund», vilket är sant.
- **Orsak:** den nya raden i `api/kontor-ingest.mjs` skickar varje 429 vidare, men `code` följer inte med. `api/test-invoice.mjs` svarar
  429 både när taket är nått och när KV är nere, och rummet sätter rubriken på statuskoden.
- **Hur vanligt:** bara vid ett avbrott hos KV, men då för varje kund som laddar upp i rummet.

### H2 [KUND], infört: rummet laddas om även när samma kund öppnar en ny länk, och skälet till en fil som föll försvinner
- **Kört:** en inloggad kund laddar upp tre filer i rummet, och den andra faller (504). Under tiden öppnar kunden en ny inloggningslänk för
  samma adress i en annan flik. När bunten är klar laddas rummet om direkt. Filnamnet och «Tog för lång tid» är borta, och inget i rummet
  säger att en faktura saknas: två av tre rader finns.
- **Kört 2:** skälet «Filen är större än 6 MB» står redan på skärmen när länken öppnas. Det försvinner också.
- **Motprov:** utan länken står skälet kvar. På main sker ingen omladdning, och skälet står kvar. Samma vid 390 och 1600 px.
- **Orsak:** lyssnaren jämför sessionens värde, och varje ny länk ger ett nytt värde även för samma adress. Identiteten har inte bytts.
  Uppladdningar i rummet skapar inget jobb, så `ingestFailed` kan inte visa dem efteråt.
- **Hur vanligt:** kräver en fil som fallit och en länk öppnad i samma webbläsare. Svarsmejlet på en vidarebefordrad faktura bär en sådan
  länk, så en kund som både mejlar och laddar upp kan hamna här.

### H3 [KUND], infört, ovanligt: rådet «Saknar ni någon, ladda upp den igen» hjälper inte alla konton som får det
- **Kört:** tio fakturor laddas upp anonymt, sedan fler på kontot. Kunden följer rådet och laddar upp de tio igen inloggad.

| Rader på kontot | Meningen visas | Av de tio syns efteråt |
|---|---|---|
| 15 (motprov) | ja | 10 |
| 25 | ja | 5 |
| 29 | ja | 1 |

- **Orsak:** raden flyttas till kontot men behåller sitt gamla `created_at`, och rummet visar de 30 nyaste. Villkoret `< 30` räknar raderna före
  uppladdningen, inte efter. När gränsen passeras försvinner även meningen, så kunden får ingen förklaring.
- **Motprov:** main har varken meningen eller rådet.
- **Hur vanligt:** kräver 21–29 rader på kontot och äldre fakturor uppladdade utan inloggning. Min bedömning är att det är få kunder i dag. Det är inte mätt.

### H6 [KUND], infört, sällsynt: omladdningen avbryter en andra bunt
- **Kört:** två filer släpps i rummet och strax därefter fem till, medan de första analyseras. Samma kund öppnar en ny länk. Rummet laddas om
  när den första bunten är klar: 4 av 7 filer skickades, 3 rader finns, och inget säger att resten saknas. Samma vid 390 och 1600 px.
- **Motprov:** utan länken skickas 7 av 7. Zonen tar emot pekaren medan den arbetar (`pointer-events: auto`).
- **Orsak:** `uploading` är en ja/nej-flagga som första bunten släcker. Samma rot som H2.

## G1–G7, mätta igen
- **G1:** räkningen «hör inte till …» är borta för den som har en session. Rådet håller upp till 20 rader, se H3.
- **G2:** anonym → Anna, Anna → Bo och utloggning i en annan flik ger rätt namn och rätt adress efter en omladdning. Main visar fel adress.
- **G3:** «Vi nådde inte servern …» för en fil och för två, ingen engelska.
- **G4:** taket för alla visas som «Dagskvot nådd … Försök igen i morgon» i rummet, inloggad och anonym. Se H1 för grannfallet.
- **G5:** Annas rum räknar inte längre Bos rader. Att raderna flyttas om hon laddar upp samma papper är förexisterande och redan loggat.
- **G6:** utgången session visar inga av enhetens rader under kontots namn.
- **G7:** ett svar med `gate: true` som kommer efter inloggningen öppnar inte spärren. Motprovet utan inloggning öppnar den.
- **Omladdningen slingar inte:** två olika länkar samtidigt i två rumsflikar ger två laddningar var, oförändrat efter sju sekunder.

## [VAKT], egna sabotage (`assert s.count(old) == 1`, varje fil återställd)
Hela sviten fällde noll för alla tre:
- **V1:** räknarens livslängd per IP från 26 till 4 timmar.
- **V2:** livslängden för taket för alla från 48 timmar till 60 sekunder.
- **V3:** villkoret `< 30` framför den nya meningen borttaget. Sonden `sparren` är också grön.

Och i sonden:
- **V4:** väntan på «Försök igen» och på avtalsuppladdningen borttagen före omladdningen. Sonden är grön.

**KV-stubben:** med mains stubbe faller bara GK-10 och GK-11, så inget annat test har blivit grönt av de nya utgångstiderna. V1 och V2 visar
att stubben kan låta tiden gå ut men att inget test mäter de verkliga livslängderna.

## Loggas, blockerar inte
- **Förexisterande [KUND]:** öppnas Bos länk till rummet i en webbläsare där Anna är inloggad visar rummet Bos namn med Annas adress. 8 av 8 på
  grenen och 8 av 8 på main. Adressen hör till Annas konto, så Bos mejlade
  fakturor bör hamna där. Den följden är inte mätt. Förra domen mätte bara andra flikar, inte länkens egen. Egen PR.
- **Förexisterande [KUND]:** med en session som gått ut (90 dagar) säger menyn «Logga ut», men analysen sparas inte på kontot och inget säger det.
  Servern svarar `gate: true`, och `oppnaSparren` tiger eftersom den bara ser att en session finns. Main visar samma skärm.

## Prövat och föll
- **H4, struken:** «syns inte här» vore osant om avtalsdatumet sparats med adressen på fakturasidan. Jag återskapade det via API:t, men formuläret
  (`ContractWatchCard`) renderas ingenstans och finns inte i det byggda paketet. Ingen kund kan hamna där i dag.
- **H5, omklassad:** jag antecknade först den utgångna sessionen som införd. Mot main är kundens skärm densamma, så den är loggad ovan.

Hela sviten på ett rent träd: 2797 gröna, 0 fel, 0 avbrutna. Sonden `sparren` är grön.

## Inte prövat
Safari och Firefox, riktiga inloggningsmejl, ett verkligt KV-avbrott, och KV-stubbens `del`, `incrby` och `mget` mot utgångstiderna.
