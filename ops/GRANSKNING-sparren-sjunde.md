commits: 1c3aaa1bea120ceaf4dca59ed81da0071a131398
dom: BLOCKERAR

# Sjunde blicken på PR #100, «Spärren»

**P1 är lagad.** Samma faktura en andra och tredje gång ändrar inte vad rummet visar. Men andra halvan av påståendet håller
inte: två texter i rummet är falska för fakturor som når dem (Q1, Q2). Båda är små att laga. Q2 väger tyngst, för den gäller
nya fakturor. Q1 gäller bara gamla rader.

## Så prövades det

- Hela `api/test-invoice.mjs` och hela `api/invoice-history.mjs` kördes mot en egen databas i minnet som följer
  produktionens SQL (`ON CONFLICT`, båda sorters `UPDATE`), inte mot byggarens stubbe. Modellen och KV var stubbade.
- 52 fakturor, utloggad och inloggad, tre uppladdningar var: 104 sekvenser. Samma körning på main (cb3c726c) och på 85ce2a97.
- Rummet lästes i den byggda sajten, för grenen och för main.
- Sviten på 1c3aaa1b: 2801 tester, 0 fel, 0 avbrutna. Sonderna `tystnaden` och `sparren` är gröna.
- Tio egna sabotage i en kopia av trädet, hela sviten varje gång.

## Blockerar

**Q1 [KUND], infört i 1c3aaa1b. En gammal rad utan slutdatum säger att datumen står i avtalsklockan, och ingen klocka finns.**

`delaRummet` räknar nu varje rad med rutten `monitoring` som ett bevakat avtal, också den som saknar slutdatum och årskostnad.
Avläst på skärmen när raden öppnas:

- «Avtalsbevakad». «Avtalet är tidsbundet och bevakas — datumen står i avtalsklockan.»
- Direkt under: «Bindningstiden är okänd. Fakturan visar inte när ert avtal löper ut. Ladda upp avtalet …»

De två rutorna säger emot varandra. Fakturan visade slutdatumet, vi sparade det inte. Ingen påminnelse kan heller skickas:
`api/cron/send-reminders` väljer på `contract_end_date`.

- **Hur raden uppstår.** På main delades cachen mellan alla besökare. Samma PDF från en andra webbläsare inom sex timmar svarar
  ur cachen, och `storeTriaged` skapar en ny rad utan kostnad och datum. Mains egen kod skrev raderna i provet: bredband, mobil
  och el med fast pris, alla tre.
- **Vad main och 85ce2a97 visar för samma rad.** 85ce2a97: det stoppade kortet «Osäkert underlag». Main: samma form av kort, och
  i ett rum utan pris inget kort alls. De beskeden var också fel. Men meningen om avtalsklockan bredvid «Bindningstiden är okänd»
  kan den här raden bara få sedan 1c3aaa1b.
- **Gräns.** Grenen skapar inga nya sådana rader, och en ny uppladdning lagar raden (mätt: kostnad och klocka kom tillbaka). Hur
  många som finns i produktion vet jag inte. Bibelns mätning 24 september hade 43 analyser och ingen med rutten `monitoring`.
- **Motprov.** Den som laddat upp sin egen faktura två gånger på main har kostnad och datum kvar i raden. Den visas rätt på
  grenen, med klocka.
- **Beviskrav.** Ett test med en rad `monitoring` utan slutdatum, som kräver att texten inte lovar ett datum eller en bevakning.
  RU-02 prövar bara vilken lista raden hamnar i.

**Q2 [KUND], vanligare. «Vår leverantörskontroll och vår kategorisering gav olika svar» är falskt när leverantörskontrollen inte
svarat.**

Kortet delas av två skäl, och meningen stämmer bara för det ena.

- `fingerprint_mismatch`: leverantören är känd och kategorin stämmer inte. Meningen är sann.
- `categorization_conflict`: sätts bara när leverantörskontrollen INTE känner leverantören (`_fpCheck.matched` är falskt). Det
  är två kategoriseringar som är oense. Kontrollen svarade `{"matched":false}`, alltså ingenting.
- **Mätt genom hela handlern**, trettio leverantörer med en osäker kategori: tolv fick det första skälet, åtta det andra.
  Bland de åtta: Dustin, Atea, Advania, Nets och Worldline. Bibeln har fallet i produktion: Dustin, 5 september.
- **Varför vanligare.** Texten är densamma på main. Men i ett rum utan pris visar main inget kort («Innan första fakturan»),
  och grenen visar det. Båda avlästa på skärmen. Samma grund som N1 i femte domen.
- **BK-18 låser meningen för båda skälen**, så testet håller nu den falska varianten kvar.
- **Beviskrav.** En mening som är sann för båda skälen, eller en per skäl, och BK-18 efter det.

## Loggas, blockerar inte

- **Q3 [KUND], sällsynt. En faktura som inte kunde lagras går inte att få in i rummet på sex timmar.** Svaret cachas även när
  databasen felat. Nästa uppladdning svarar ur cachen och skriver ingen rad: rummet är tomt båda gångerna (mätt, med ett fel vid
  den första lagringen). Så är det redan på main för varje prissatt faktura. PR:en lägger till bundna avtal, som main i stället
  bokförde som en stoppad faktura. Strikt läst är det också vanligare, men det kräver ett databasfel och får inte avgöra domen.
  Roten är att svaret cachas trots att lagringen föll. Det är också svaret på frågan om något main bokförde försvinner:
  det gör det bara i det här läget, och för en arkiverad rad som laddas upp igen inom sex timmar.
- **Q4 [KUND], förexisterande.** Ett bundet avtal vars slutdatum har passerat säger «bevakas — datumen står i avtalsklockan» utan
  att någon klocka visas. Samma text på main och på grenen (avläst). Lagas texten i Q1 på klockan i stället för på rutten
  försvinner båda.
- **Q5 [KUND], förexisterande.** Byter samma fil rutt när kunden ändrar antalet anställda, och kunden sedan går tillbaka, säger
  svaret ur cachen «bundet» eller «prissatt» medan rummet står kvar på «Osäkert underlag». Samma utfall på main i alla tre
  sekvenserna (bunden–stoppad–bunden, stoppad–bunden–stoppad–bunden, prissatt–stoppad–prissatt).
- **Q6 [VAKT]. Tre sabotage fällde noll tester.** «MV» faller i varje kopia utan `.git`, också osaboterad, och räknas inte.
  - Försäkringskortet: «Er premie ser normal ut.» 0.
  - Offertkortet: «Ert avtal ser rimligt ut.» 0.
  - Elens fastprisavtal lagrat som `review_queue`: 0. GK-17 prövar bara bredband.
  BK-18 heter «varje korts text är låst ordagrant», men korten ur `lib/tystnadsskal.js` är inte med.

## Höll

- **P1.** Mobil, bredband, Microsoft och el med fast pris: raden, årskostnaden och klockan står kvar alla tre gångerna. Motprovet:
  på main och 85ce2a97 går alla tolv bundna sekvenser till ett stoppat kort. 100 av 104 sekvenser gav exakt samma svar från
  rummet. De fyra andra (DKK, NOK) byter bara en intern skälkod som inte visas.
- **Cachen per besökare.** Besökare B med samma PDF får en egen analys och en hel rad. Utloggad till inloggad: en rad, med klocka.
- **Radsummekortet** är sant för allt som når det i dag. Det nås bara av Ring 1, i kronor och i dollar.
- **Reservkortet** är sant för låg och saknad säkerhet, saknad leverantör, inga rader, `price_anomaly`, `sanity_check_failed`
  och `el_data_missing`. Kreditnota, nätavgift, valuta, orimligt belopp och volymstyrt pris får kort som stämmer.
- **Sju sabotage fällde rätt test:** cachen skriver bundna igen, stoppade bokförs inte, och cachens skäl borta (GK-17);
  `monitoring`-undantaget borta (RU-02); volymkortets text (BK-14); radsummekortet för fel skäl (BK-07); avtalstexten (KM-05).

## Inte prövat

Produktionens databas, en riktig modell, Safari och Firefox. Resten av PR:en lästes bara översiktligt.
