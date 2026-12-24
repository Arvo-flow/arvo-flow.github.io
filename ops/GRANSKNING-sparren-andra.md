commits: d6f95eb27082a059ed10d846d11a017399f217c1
dom: BLOCKERAR

# Andra blicken på PR #100, «Spärren»

**Domen i en mening:** vägen ut ur spärren fungerar nu hela vägen, men två av lagningens egna sömmar säger fel sak till kunden:
rummet visar en annan identitets adress efter inloggning i en annan flik, och meningen om «analyser till» är osann för vissa konton.

**Alla sju blockerar enligt stoppregeln.** G1, G2, G3, G6 och G7 är införda av lagningen, G4 och G5 har blivit vanligare genom den.
G1 och G2 väger tyngst. G6 och G7 är lätta och klassade [KUND] vid tvekan.

**Instrumentet.** De riktiga handlerna och den byggda sajten bakom en lokal server, med en riktig Postgres 16 (repots migreringar),
en KV med utgångstid och ställbar klocka, och repots stubbar för modellen och mejlen. Inget nät, ingen produktion.

### G1 [KUND], infört: rummet säger att kundens egna analyser «inte hör till» kunden, och rådet löser det inte
`frånDennaEnhet` = enhetens 30 senaste minus kontots 30 senaste (`limit = 30` i båda läsningarna). Har kontot fler än 30 rader
räknas kundens egna äldre rader som någon annans. Alla rader nedan bär `kund@example.se`:
- 10 inloggade uppladdningar på dator A: 0. Efter 25 till från dator B: **5**. Efter 30: **10**.
- Rummet säger då «10 analyser till finns på den här datorn — de hör inte till kund@example.se … Ladda upp fakturorna igen här,
  så hamnar de i rummet». De hör till kontot.
- Rådet följt, samma 10 uppladdade igen: fortfarande **10**, och raderna syns inte (`created_at` flyttas inte vid omladdning).
- **Motprov**, mains fråga (bara `session`): 0. Meningen kunde inte visas för en inloggad kund där.
- På skärmen, 390 och 1600 px: 40 rader på kontot ger rutan med 10. **Motprov:** 10 rader på kontot ger ingen ruta.
- Mejlintaget räknas likadant: tio uppladdningar (0) och sedan trettio vidarebefordrade fakturor ger **10**.

### G2 [KUND], infört: efter inloggning i en annan flik visar rummet enhetens adress som kontots, och fakturorna dit försvinner
`storage`-lyssnaren loggar in den öppna fliken utan omladdning. Rummet behåller då adressen det redan hade
(`if (data.inkorg) setInkorg(…)`, och `adressBegard` är redan satt). Mätt i Chromium, 390 och 1600 px:
- Rummet öppet som anonym, adress `faktura+q2mo…`. Inloggning via länken (den leder till `/testa-faktura`), tillbaka till rummet.
- Rummet: «Inloggad som ny1600@…», samma adress `faktura+q2mo…`, «Allt som kommer till er adress hamnar i det här rummet» och
  «Fakturorna hamnar ändå här i rummet».
- Serverns svar för kontot: ingen adress. En faktura till den visade adressen (mejlintagets identitet, `adress:q2mo…` utan ägare)
  lagras: **0 rader** i kontots rum, och den räknas inte heller i «till finns på den här datorn».
- En vidarebefordringsregel till den adressen skickar alltså varje faktura förbi kontot, utan kvitto.
- **Kontobyte är värre.** Annas rum är öppet, Bo loggar in i en annan flik: fliken säger «Inloggad som bo@…» och visar **Annas**
  adress med «Kvitton och svar på det som kommer hit går till anna@…». En faktura från Bo till den adressen: Annas rum 1 rad, **Bos 0**.
- Efter utloggning i den andra fliken står Annas adress kvar i en flik som inte längre är inloggad.
- **Motprov**, mains bygge, samma steg: fliken förblir i sin egen identitet (Anna med Annas adress, anonym med enhetens). Felet
  finns bara med lyssnaren. En omladdning ger kontots egen adress.

### G3 [KUND], infört: bunten skriver ut webbläsarens engelska felkod som skäl
Buntens skälruta visar `inv.error`, och `catch`-grenen lägger `err.message` där. Två filer, 390 och 1600 px:
- Nätet nere: rutan säger «**Failed to fetch**».
- Serverns kala felsida (504, vanlig text): «**Unexpected token 'A', "An error o"... is not valid JSON**».
- **Motprov**, mains bygge: ingetdera visas (bara «Misslyckades»). Med ett JSON-svar (401) visas rätt mening på grenen.
Påståendet «en bunt säger varför den föll» är osant när anropet inte ger JSON.

### G4 [KUND], vanligare: vid globaltaket säger rummet «försök igen om en stund», fast servern säger «i morgon»
Inloggad kund, tre filer via filväljaren, `ANALYSIS_DAILY_CAP=2`, 390 och 1600 px:
- `/api/test-invoice` svarar 429 «Analysen är pausad för dygnet … Försök igen i morgon». `/api/kontor-ingest` gör om det till 502 med
  samma text, och `failReason(502)` slänger texten: «**Tillfälligt serverfel** · Något gick fel på vår sida — försök igen om en stund.»
- **Motprov:** samma tak på fakturasidan ger rätt mening i bunten.
Texten är äldre än PR:en. Den nås oftare nu: filväljaren skickar (F8, på main 0 anrop), och inloggade har inget IP-tak.

### G5 [KUND], vanligare: på en delad dator tar det nya rådet kollegans rader
Meningen räknar varje rad på datorn som inte är kontots, också en inloggad kollegas. Bo har 3 analyser i sitt rum. Anna, på samma dator:
«3 analyser till finns på den här datorn … Ladda upp fakturorna igen här, så hamnar de i rummet.»
- Anna följer rådet med samma fakturor (samma bolag): Annas rum 3 rader, **Bos rum 0**. Bo får nu samma mening och råd.
Överskrivningen är äldre och loggad av byggaren som liten. Det nya är att rummet ber kunden göra den. Meningen vet inte om
analyserna är «från före inloggningen» eller någon annans.
- **Motprov**, mains fråga: `frånDennaEnhet` 0 för en inloggad, så rådet visades aldrig.

### G6 [KUND], infört, lätt: utgången session visar enhetens rader under kontots namn
Annas session har gått ut (90 dagar), och Bo har laddat upp på samma dator. Rummet säger «Inloggad som anna@…» och visar Bos fakturor.
**Motprov**, mains bygge: «Innan första fakturan», inga rader. Nyckeln följer nu med också när sessionen inte gäller, och servern faller
då tillbaka på enheten (`email` saknas i svaret, men sidan läser namnet ur webbläsaren).

### G7 [KUND], infört, lätt: svaret som kommer efter inloggningen öppnar spärren igen
En anonym analys pågår när kunden loggar in i en annan flik. Kommer svaret sedan med spärren öppnas «Ni har använt era fria analyser.
Logga in …» för den som redan är inloggad (sessionen finns i fliken). Mätt i Chromium med serverns svar fördröjt och stubbat.
Krysset stänger rutan, och resultatet ligger under. Den riktiga servern ger svaret på analys 11, med resultatet i (mätt).
Samma form som F7:s första del, i ett smalare fönster.

## [VAKT], egna sabotage (hela sviten, 2796 tester, ett i taget, `assert s.count(old) == 1`, filen återställd)
- **V1:** globaltaket tillbaka i UTC: **0 föll**. «I morgon» i globaltakets text har alltså inget test.
- **V2:** cachenyckeln bara på e-post, så att alla anonyma delar svar: **0 föll**. GK-12 prövar bara anonym mot inloggad.
- **V3:** IP-räknaren lever en minut i stället för 26 timmar, så att taket släpper efter en minuts paus: **0 föll**. Stubben struntar i utgångstiden.
- Föll som de skulle: cachen bara på rumsnyckeln (GK-12), IP-taket i UTC (GK-11) och IP-taket åter för inloggade (GK-11, UK-14).
- Sviten såg inte tre till, men sonden `sparren` (den körs i Skärmen) föll på alla: `storage`-lyssnaren borta (7 röda), rumsnyckeln borta
  ur rummets fråga (4) och filväljarens levande lista tillbaka (4).
- **V4:** sonden prövar lyssnaren bara på fakturasidan, aldrig i rummet. Därför är G2 grön.

## F1–F8, mätta igen
- **F1 borta.** Tio analyser, elfte filen, länken, tillbaka till första fliken: spärren är stängd, filen kvar, analys 11 går. 390 och 1600 px.
  IP-räknaren står kvar på 10.
- **F2 borta.** Fullt kl. 15.30: 429 till 23.59 svensk tid, 200 kl. 00.01. Samma vid båda klockbytena 2027 (28 mars, 31 oktober).
  Globaltaket likadant. **Motprov**, main: globaltaket ger fortfarande 429 kl. 00.01.
- **F3 borta.** Anonym och sedan inloggad med samma fil: ny analys, 1 rad i rummet, «Vi mejlar er …». Anonym igen: «Vi har ingen
  e-postadress …». Andra gången inloggad: ur cachen, samma text, fortfarande 1 rad. En utgången session får den anonyma texten.
- **F4 borta för tak och svar i JSON** (även tre olika skäl i samma bunt, 390 och 1600 px), kvar som G3 för övriga fel.
- **F5 borta.** Rummets spärr: «Logga in för att fortsätta, eller vidarebefordra resten till …».
- **F6 borta i grundfallet:** «10 analyser till finns på den här datorn», och rådet fungerar (1 kvar → 0, även med bara magic-länk).
  Se G1 och G5 för de konton där meningen inte är sann.
- **F7 borta:** första fliken släpper spärren, och ett gammalt fel visas inte när rutan öppnas igen. Se G7.
- **F8 borta.** Filväljaren skickar tre av tre filer. **Motprov**, main: 0 anrop.

## Loggas, blockerar inte
- **Inget IP-tak för inloggade är ett medvetet val, och kostnaden är delad.** En session från en IP: 25 av 25 analyser gick. Det som stoppar
  är globaltaket, 200 per dygn, som då slår mot alla kunder. Main hade samma väg genom `api/kontor-ingest` (25 av 25), så hålet är
  förexisterande. Ett tak per konto stänger det.
- **Förexisterande [KUND]:** globaltaket räknas före biljetten. Med taket 2 räckte två anrop med ogiltig biljett (401) för att nästa kund
  skulle få 429. Samma på main. Den som skickar 200 sådana anrop stänger analysen för alla till midnatt. Egen PR.

## Prövat och håller
- Med giltig session och enhetens nyckel ger `api/invoice-history` ingen annans rader, fallna filer eller adress, bara antalet. Mätt med fyra
  fallna jobb på samma dator: Anna ser sitt, Bo sina två, den anonyma enhetens. «Försök igen» som Anna köar om bara Annas jobb.
- Hela sviten: 2796 gröna, 0 fel, 0 avbrutna. Sonden `sparren` grön, och bilderna är sedda vid 390 och 1600 px.

## Inte prövat
Riktigt inloggningsmejl, Safari och Firefox, och globaltaket i mejlintagets kö.
