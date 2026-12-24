commits: f964e825713ccb5dfbe2857a0a1f76d481558afd
dom: BLOCKERAR

# Femte blicken på PR #100, «Spärren»

J1 är stängd som väg: fakturan syns i rummet i båda bredderna. Men påståendet «med sitt skäl» håller inte för tre
klasser, och radarn fick ett tal som säger emot innehavet i samma vy.

Så prövades det: `api/kontor-ingest.mjs`, `api/test-invoice.mjs` och `api/invoice-history.mjs` kördes som de är, mot en
lokal Postgres med repots migreringar. Modellen, KV och Resend var stubbade. Rummet lästes i den byggda sajten i 390
och 1600 px. Samma fakturor kördes genom ett träd med mains kod som motprov.

## Blockerande

**N1 [KUND], vanligare. En elhandelsfaktura från Vattenfall eller E.ON får kortet «Elnätet går inte att byta».**
`api/invoice-history.mjs`, grenen `/ellevio|vattenfall|e\.?on|…/.test(sup)`, väljer kort på leverantörens namn och inte
på skälet.
- Vattenfall Försäljning AB och E.ON Energilösningar AB, «Elhandel», `el_invoice_type: elhandel`, utan avläst kWh →
  `review_queue`, `el_data_missing`. Rummet: «Reglerad nätkostnad · Elnätet går inte att byta · Elnätsavgiften är en
  reglerad monopolkostnad utan marknad att byta till. → Ingen åtgärd behövs.» Samma kort vid konfidens 0,60.
- Elhandel går att byta. Motprov: samma Vattenfall-faktura med 3 000 kWh → `auto`, läget `byte`. Tibber med samma skäl
  får reservkortet. Ellevio med `natavgift` får elnätskortet, och det är rätt.
- `e\.?on` träffar också mitt i ett ord: «Neonskyltar i Malmö AB» (`no_benchmark`) får samma elnätskort.
- Varför vanligare: på main visades kortet bara i ett rum som hade en prissatt eller mottagen faktura. Samma faktura
  gav där «Innan första fakturan». På grenen visas kortet, i 390 och 1600 px. Commiten skrev också om kortets text, och
  «Ingen åtgärd behövs» är ny.

**N2 [KUND], vanligare (kortet) och infört (kvittot). «Skälet är tekniskt» när skälet är känt och inte tekniskt.**
- If Skadeförsäkring, `outOfScopeReason: insurance` → «Mottagen — men vi stoppade prissättningen · Skälet är tekniskt,
  och vi översätter det hellre inte …». Skälet är tillståndet. Fakturasidan säger det om samma faktura:
  «Försäkringsförmedling kräver tillstånd från Finansinspektionen.» Karantänen läser kategorin, och den här utgången
  sker före kategoriseringen. Trygg-Hansa, som får en kategori, visas i samma rum som «Utanför mandatet».
- Göteborg Energi Nät, `natavgift` → samma kort. Fakturasidan: «Nätavgift — reglerat monopol, kan inte förhandlas.»
  Grenen söker `elnat` i skälet, och koden heter `natavgift`. Bara nätbolag på namnlistan får rätt kort.
- Det nya kvittot «Skälet står på varje faktura här i rummet.» visades i det anonyma rummet bredvid försäkringskortet,
  som säger att vi inte berättar skälet. Den nya meningen «skälet står nedan» i sektionen säger samma sak.
- Svarsmejlets ämne «skälet står i ert rum» leder till samma kort (läst i koden, inte kört).

**N3 [KUND], infört. Radarn räknar «Inte prissatta» fel.** `src/lib/holdings.js` bytte «Bevakade» mot «Inte prissatta»,
men talet är bara de stoppade raderna. De mottagna är också utan pris.
- Atea, HubSpot, Sector Alarm och en NOK-faktura: radarn «Fakturor 4 · Prissatta 0 · Mottagna 3 · **Inte prissatta 1**».
  Innehavet i samma vy: «0 prissatta · 3 mottagna, inte prissatta». Rätt tal är 4.
- Tele2-mobil och en NOK-faktura: «Fakturor 2 · Prissatta 0 · Mottagna 1 · Inte prissatta 1». Varje mobilfaktura utan
  bekräftat abonnemang är «mottagen» sedan S1. Hur ofta läget uppstår hos kunder är inte mätt.
- Motprov, main: «Bevakade 1». Etiketten var vag, men den sa inte emot innehavet.

## Loggas, blockerar inte

- **N4 [VAKT].** Fyra sabotage samtidigt gav gröna svar: radaretiketten tillbaka till «Bevakade», kvittot «Vi tittar på
  dem och återkommer», elnätskortet «Vi har sagt upp avtalet åt er» och reservkortet «Ert pris är marknadsmässigt». Tio
  av Skärmens sonder (sparren, tystnaden, intag, lagesregister, registret, rumsnyckel, kundmeningar, premiumgrind,
  mobilscore, prisbesked) var gröna. Sviten fällde bara MV-01..03, som faller likadant i en osaboterad kopia utan `.git`.
  BK-14 prövar bara «Leverantör AB», så namngrenarna körs aldrig i den. Den läser inte kvittot.
- **N5 [KUND], förexisterande.** Fakturor i olika valutor slås ihop under första kortets valuta. Dansk Revision (DKK) och
  Nordic Hosting (NOK) → «2 fakturor · Internationell SaaS · Leverantörens publika listpris finns bara i DKK». En revisor
  är inte SaaS, och ingen kod har läst leverantörens listpris. Kortet når nu fler rum, så strikt läst är också det
  vanligare. Det avgör inte domen, men det hör till samma genomgång av korten.
- **N6 [KUND], förexisterande.** «Kontorsgiganten.se» får webbhotellskortet, för att grenen läser `.se` i slutet av
  namnet. Samma rotorsak som N1.

## Höll

- Vägen i J1, inloggad, 390 och 1600 px: en, två och tre fakturor utan pris syns efter omladdning. Singular och plural
  stämmer, och ingen vy är bredare än skärmen.
- En köad faktura bredvid en utan pris: intaget och kortet visas båda. En som föll: «Försök igen» finns kvar.
- Anonymt rum med bara opriserade fakturor: korten, inloggningsrutan och dörrarna finns. Avslöjandet visas inte där.
- Kreditnota, radsumma, volymstyrt pris och okänd kategori får kort som stämmer med skälet.
- Sviten på f964e825: 2797 gröna, 0 fel. Sonderna sparren och tystnaden är gröna på den rena commiten.

Inte prövat: Safari och Firefox, en riktig modell, och det mottagna mejlet i sin helhet.
