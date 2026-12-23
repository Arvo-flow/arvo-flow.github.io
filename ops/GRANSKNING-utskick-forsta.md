commits: f6b1ddc4bc82b40c8ae1b4fa4abceae2e3710031
dom: BLOCKERAR

# Andra blicken på utskicken (f6b1ddc4)

Prövat: `git diff bb636c51 f6b1ddc4`, med mains bygge och mains handlers som motprov i varje körning.

**Domen.** Bokföringen i backend håller: ett nej från Resend räknas inte som skickat, och när mejlet går svarar de prövade
handlerna som på main. Men påståendet «kunden får veta när det inte gick» är falskt i två av fakturavyns formulär, och det
är grenens nya felsvar som tar kunden dit. U1-1 är infört och U1-2 vanligare, så de blockerar. U1-8 och U1-9 är också
införda och bör lagas i samma varv.

## Fynd

**U1-1 · [KUND] · infört. «Beställ underlaget» säger ingenting när analysmejlet avvisas, och varje nytt klick beställer en gång till.**
`src/pages/TestaFaktura/index.js` (`submitModalEmail`) kör `/api/send-confirmation` och `/api/send-analysis` i samma
`Promise.all`. Vid ett avvisat mejl till kunden svarar den första 200 `{ok:true, bekraftelseSkickad:false}` (larmet till oss
gick) och den andra nu 500. Då sätts läget till `idle`, som inte har någon text. Kört i webbläsaren mot grenens bygge:
- grenen: modalen står kvar med samma knapp och utan ett ord om fel, fast beställningen är mottagen. Andra klicket ger
  `send-confirmation: 2, send-analysis: 2`, alltså ett larm till för samma beställning. Föll bara analysmejlet får kunden
  också bekräftelsen en gång till;
- main, samma avvisning: «Vi har tagit emot er beställning av ett besparingsunderlag.», ett anrop av varje.
Grenen byter en sann mening mot tystnad i det formulär där kunden beställer. Handlern skriver dessutom `bekraftelseSkickad`
just för det här läget, och ingen läser fältet.

**U1-2 · [KUND] · vanligare. «Ladda ner er analys» säger «Något gick fel — försök igen», men knappen gör ingenting.**
`submitDownload` släpper bara läget `idle`; efter ett fel är läget `error`. På main nåddes det bara när PDF:en eller nätet
föll, eftersom ett avvisat mejl gav 200. Nu går varje avvisat mejl dit. Kört mot grenens bygge: ett klick ger felet, två
klick till (det sista med en ny, rätt adress) ger fortfarande `send-analysis: 1`. Knappen är aktiv hela tiden. Kunden
måste stänga och öppna fönstret för att komma vidare, och inget säger det.

**U1-3 · [KUND] · förexisterande, utanför PR:en. Den som skriver sin adress i «Beställ underlaget» får inte skriva klart den.**
Hittat när U1-1 kördes med tangentbord i stället för ifyllt fält. Modalen byter fältet mot «Bekräftelse till: …» så snart
`modalEmail` är icke-tom, alltså efter första bokstaven. Kört på båda byggena: `kund@example.se` skrivet tecken för tecken ger
«Bekräftelse till: k», inget fält kvar, och båda anropen går med adressen `k`. Handlern svarar 400, och modalen säger inget.
Det gäller varje kund som inte lämnat adressen i grinden på samma sidvisning. Synligt i dag, så det går före annat arbete i en
egen PR.

**U1-4 · [KUND] · förexisterande, utanför PR:en. Grinden «Ange din e-post — vi skickar analysen direkt» tiger när mejlet avvisas.**
`submitGate` sväljer felet (`catch { /* non-fatal */ }`) och stänger. Kört på båda byggena: grinden är borta och ingen text
nämner felet. Anropet svarar nu 500 på grenen, men ingen läser det. Arbetsordern loggar det inte.

**U1-5 · [KUND] · förexisterande, inte loggat. En avvisad månadsbrief räknas fortfarande som levererad.**
`api/cron/generate-briefings.mjs` skriver raden i `briefing_reports` före mejlet, och nästa körning hoppar över den som har en
rad. Kört två gånger genom handlern, först med ett avvisande svar, sedan med ett ja: `sent=0 · ok:false`, därefter
`skipped:true` och inget mejl. Samma utfall på main, där den första körningen dessutom sa `sent=1`. Det är påminnelsernas fel i
en annan cron. Saknas `RESEND_API_KEY` svarar körningen `sent=1` utan ett enda mejl, på båda träden. Ingen kund träffas i dag
enligt bibeln (ingen är beviljad premium), men arbetsordern säger att alla utskick är täckta.

**U1-6 · [KUND] · förexisterande, inte loggat. Ett avvisat svarsmejl på en inskickad faktura räknas som besvarat.**
`api/inbound-email.mjs` anropar `skicka(...)` för svarsmejlet och bulkkvittot utan att läsa svaret, och kör sedan
`markeraSlutfort()` under kommentaren «svarsmailet har gått iväg». Kört genom handlern: avvisat svar ger 200 och `done=true`,
och en omleverans svarar «redan hanterad» utan mejl. Samma på main. Den som skickar till den gemensamma adressen får alltså
aldrig något besked.

**U1-7 · [KUND] · förexisterande, inte loggat. «En inloggningslänk är på väg» sägs fortfarande utan att något skickats.**
Femminutersspärren räknar varje rad i `magic_tokens` för adressen, också dem som svarsmejlet, månadsbriefen och prislarmen
skapar. Kört på båda träden med en rad `inbound-email-reply` eller `briefing:2026-11`: 200 `{ok:true}`, 0 mejl. Den som just
vidarebefordrat en faktura och sedan loggar in får beskedet utan länken. Grenen tar bara bort sin egen rad. Två samtidiga
försök när Resend säger nej ger 502 och 200 på ett mejlförsök (main: 200 och 200).

**U1-8 · [KUND] · infört, sällsynt. Länken i ett mejl som kom fram kan vara död.**
SDK:n svarar `{data:null, error}` också när svaret tappas på vägen («Unable to fetch data»), fast Resend kan ha tagit emot
mejlet. Då tar grenen bort raden och säger «Vi kunde inte skicka länken». Kört med det svaret: länken i mejlet finns inte i
tabellen på grenen, men finns på main. `DELETE` tar i övrigt bara sin egen rad: villkoret är den nya, slumpade nyckeln.

**U1-9 · [KUND] · infört. När bekräftelsen på en Intelligence-anmälan avvisas får vi inte längre larmet.**
`api/activate-intelligence.mjs` svarar 500 före det interna larmet. Kört med ett nej bara till kunden: main skickar till
kunden och till oss, grenen bara till kunden, och raden i `intelligence_activations` är redan skriven. Kunden ser «Något gick
fel — försök igen», varje försök skriver en rad till, och den som ger upp finns i tabellen utan att någon vet det. Offerten
fick larmet först i samma PR; anmälan fick det inte.

**U1-10 · [VAKT] · infört. «Alla 27 utskick» är 25, och «tolv som aldrig läste svaret» är 17.**
UT-02:s mönster träffar 27 gånger, men två av träffarna är `lib/utskick.js` självt: definitionen `skicka(resend, …)` och
`emails.send` inuti den. Räknat per fil: 25 utskick på grenen (12 `kravSkickat`, 13 `skicka`), och lika många på main. Där
läste 8 svaret (intagets 4, bekräftelsens 2, prislarmet, prospektmejlet), och 17 läste det inte. Talen står i arbetsordern,
commitmeddelandet och huvudet i `lib/utskick.js`.

**U1-11 · [VAKT] · infört. UT-02 går att gå förbi, och flera av de nya svaren prövas inte av sviten.**
Egna sabotage, ett i taget mot `tests/utskick.mjs` och i fem grupper mot hela sviten. Inget av dessa fällde ett test:
- `batch.send(`, `emails.create(` (SDK:ns alias, finns i 6.12.3) och `fetch` mot api.resend.com i `api/briefing.mjs`;
- inloggningen svarar «ok» igen vid databasfel och utan databas, fast commiten nämner båda som syskonfall. Beteendet är
  rätt i dag: 502 i båda, kört;
- månadsbriefen räknas som skickad fast mejlet föll, prospektets `emailSent` alltid sant, adminlänkens `mejlat` alltid sant;
- offertformulärets och kontoradens feltexter borttagna, och «mottagen» utbytt mot «Bekräftelse är skickad». Texterna
  prövas bara av sonden, som inte ingår i sviten.
UT-02 ser inte heller ett `skicka()` vars svar kastas. Det är formen i U1-6.
Motprov: `post.emails.send(` (annat variabelnamn) fälldes av UT-02, offertens larm av UT-04 och bekräftelsens kvitto av KM-11.

## Prövat utan fynd

- **När mejlet går** (riktiga SDK:n med stubbat nät): inloggning, analys, anmälan och Outlook-kopplingen ger samma statuskod,
  mottagare och ordning som main. Offerten har larmet före kvittot, som beskrivet, och skickar inget dubbelt.
- **Resends svarsform** stämmer med stubben: 403 ger `{data:null, error}`, 200 ger `{data:{id}, error:null}`.
- **Påminnelserna:** en adress som alltid avvisas stoppar inte nästa kund, och bara den skickade raden bokförs. Den försöks
  varje dag tills fristen gått (31 försök i en simulering). Cronen svarar 200 med `errors: 1`.
- **Inloggningen:** 502 går inte att använda för att räkna upp adresser, eftersom varje giltig adress får ett mejl. Den går inte
  heller att bomba med, eftersom raden bara tas bort när mejlet inte gått. Nytt försök efter ett nej skickar i menyn och rummet.
- **Utan `RESEND_API_KEY`:** inloggningen svarar 502 (main: «ok»). Anmälan och Outlook-kopplingen kraschar vid laddning,
  påminnelserna hoppar över. De tre är lika på main.
- **/intelligence och /aktivera** visar felet och går att skicka om, på båda byggena.
- **Sonden** `scripts/screenshot-utskick.mjs`: grön på grenen, 12 röda på mains bygge, som påstått. Den kraschar sedan på main.
- **Sviten:** 2782 av 2782 gröna, 0 avbrutna.
- **Observation:** en felskriven adress i rummet ger nu «Försök igen om en stund». Det hjälper inte den kunden, men är sannare
  än mains «på väg».

## Inte prövat

- Verkliga avvisningar och hastighetsgränser hos Resend. Beställningen ger tre mejl i samma ögonblick, så en gräns skulle
  träffa just U1-1. Obekräftat.
- Prislarmet, prospektmejlet, adminlänken och benchmarklarmet genom sina handlers i den här omgången med riktiga SDK:n;
  adminlänken är körd med stubben, de andra lästa i diffen.
- Bulk och dagsgränsen i intaget; de är lästa, och det körda fallet är en faktura till den gemensamma adressen.
- Om larmadressen `hej@arvoflow.se` (U1-9) tar emot mejl. Studsar den, som `team@`, märks U1-9 inte i dag.
