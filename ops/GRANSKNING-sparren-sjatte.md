commits: 85ce2a972de5e5c78eb7082c83a4adbee8cb6c16
dom: BLOCKERAR

# Sjätte blicken på PR #100, «Spärren»

Ett fynd blockerar (P1). Femte blickens N1, N2, N3, N5 och N6 är lagade. Två förexisterande fel loggas och
blockerar inte (P2, P3). En vakt är svagare än den låter (P4).

## Så prövades det

- Hela handlern i `api/test-invoice.mjs` kördes med nätet stubbat, som en besökare utan intern nyckel. 37 fakturor, var
  och en uppladdad två gånger. Kortet byggdes ur den lagrade raden med `delaRummet` och `watchedCard`. Databasstubben
  skriver över raden på (fingeravtryck, PDF), som produktionens `ON CONFLICT`. Samma körning gjordes på main (cb3c726c)
  för 35 av dem.
- Nio rum renderades ur båda byggena, i 390 och 1600 px, och texterna lästes.
- En webbläsare gick hela vägen: rummet, filväljaren, handlern, rummet igen. På grenen och på main.
- Sviten: 2799 gröna, 0 röda. Sonden `tystnaden`: grön. Tolv egna sabotage, filerna återställda.

## Blockerar

**P1 [KUND], infört. Ett bundet avtal får «Osäkert underlag» när samma faktura laddas upp igen.**

Fakturan: Telenor, 10 abonnemang, bundet i 300 dagar, tre månaders uppsägning. Kunden är inte inloggad och väljer filen
i rummet två gånger. Avläst på skärmen:

| | Grenen | Main, filväljaren | Main, dra och släpp |
|---|---|---|---|
| Första gången | «Avtalsbevakad» i innehavet | ingenting skickas | «Avtalsbevakad» i innehavet |
| Andra gången | «En faktura utan prisjämförelse. Prissättning stoppad · 1 faktura. Osäkert underlag. Mottagen — men vi stoppade prissättningen. Vi har läst fakturan men är inte säkra nog på underlaget för att sätta en siffra på den.» | ingenting skickas | «Innan första fakturan» |

Den falska meningen är «Vi har läst fakturan men är inte säkra nog på underlaget för att sätta en siffra på den.»
Underlaget är läst och ingen kontroll har slagit till. Samma svar bär avtalsklockan. Skälet är att avtalet är bundet.
Kunden förlorar också raden «Avtalsbevakad» och årskostnaden ur rummet.

- **Orsaken.** Andra gången svarar cachen (rad 592–613). `storeTriaged` körs för varje rutt utom `auto`, alltså också för
  `monitoring`. Svaret har inget skäl, så `triage_reason` blir ordet `monitoring`. `delaRummet` räknar då raden som
  stoppad, och `watchedCard` ger reservkortet.
- **Var.** Alla tre vägar till `monitoring` som prövades: mobil, bredband och bundet elavtal med fast pris.
- **Varför infört och inte bara gammalt.** Cachefelet finns på main. Men meningen är skriven i 85ce2a97. Mains reservkort
  sa att skälet var tekniskt och att vi inte ville göra ett påstående om avtalet. Det nya kortet påstår ett skäl, och det
  är fel. Kommentaren ovanför säger «Meningen är sann varje gång vi stoppat, vilken kod raden än bär».
- **Varför vanligare.** På main skickade rummets filväljare ingenting. PR:en lagade den. Main visade inget kort alls i ett
  rum utan pris. PR:en visar det.
- **Gräns.** Gäller besökare utan inloggning, och inloggade på analyssidan, inom sex timmar och samma driftsättning.
  Mejlade fakturor och inloggad uppladdning i rummet går förbi cachen och är inte drabbade.
- **Motprov.** 32 av de 37 fakturorna ger samma kort eller samma rad båda gångerna, och två andra gav inget kort alls
  (okänd kategori, svar 422). Bara de tre med bundet avtal byter.

Beviskrav för lagningen: ett test som laddar upp samma bundna faktura två gånger genom handlern och kräver att raden står
kvar i innehavet. Sabotaget S10 nedan visar att ingen vakt läser den vägen i dag.

## Loggas, blockerar inte

**P2 [KUND], förexisterande. Intagets lista säger emot rummet.** Listan «Intaget · senaste dygnet» visas för mejlade
fakturor. I ett rum med nio fakturor stod det i samma vy:
- «vattenfall.pdf · Granskas», «dansk.pdf · Granskas» och «dhl.pdf · Granskas» under «Prissättning stoppad · 4 fakturor».
  Ingen granskar dem. PR:en strök samma löfte ur korten och ur kvittot, men inte här.
- «Prissatt» på fyra fakturor, där radarn säger «Prissatta 1» och innehavet säger «4 mottagna, inte prissatta».
- «Utanför vårt område» på en kreditnota från Telia.

Orden står i `DOM` i `src/components/InkorgPanel.js`. Filen är orörd av PR:en, och main visar samma ord i samma rum. Hör
hemma i arbetsordern.

**P3 [KUND], förexisterande. «Börja med det vi prissätter direkt mot verifierat publikt listpris — IT-licenser, telefoni,
lön eller el.»** Meningen står i rummet utan pris (`src/pages/Portfolio/index.js`, rad 2124). Mobil jämförs inte mot
listpris: 10 Tele2-abonnemang gav «vi jämför inte priset mot listpriset». Main visar samma mening i samma rum.

## Vakten

**P4 [VAKT]. Kortens motiveringar är inte låsta.** Åtta sabotage av tolv fällde 0 av 2799 tester:
- S1 kreditnotan: «Posten är en löpande utgift. Vi räknar den som en kostnad.»
- S2 beloppskontrollen: «Leverantören tar ut för höga belopp.»
- S3 nätkortet: «Elnätet är reglerat, men ni kan byta nätbolag.»
- S4 valutakortet: «Leverantören säljer bara i utländsk valuta och har inga priser i kronor.» Det är N5 i nya ord.
- S5 radsumman: «Leverantören har räknat fel.»
- S9 reservkortet: tillägget «leverantören har skrivit fel».
- S12 «Ej prissatt kategori»: «Priset ligger lågt mot marknaden.»
- S10 cacheträffens skäl borttaget i `api/test-invoice.mjs`.

De sju första samtidigt: sonden `tystnaden` är grön. Den hämtar motiveringen ur samma `watchedCard` som den prövar.
De fyra andra fällde var sitt test: `a.route === 'unsupported'` (BK-17), mönstret `insurance` (BK-17), etiketten (RR-12)
och `monitoring` bland de stoppade rutterna (RU-02).

## Höll

- **N1, N6.** Vattenfalls elhandel, «Neonskyltar i Malmö AB» och «Kontorsgiganten.se» får kort efter skälet, inte namnet.
- **N2.** `insurance` ger «Utanför mandatet». `natavgift` ger «Elnätet går inte att byta», också ur cachen.
- **N3.** Radarn 9 = 1 + 4 + 4, innehavet «1 prissatt · 4 mottagna, inte prissatta», sektionen 4. Talen går ihop i alla fem rum som har
  en radar.
- **N5.** En dansk och en norsk faktura delar ett kort utan valutakod.
- Reservkortet är sant för låg säkerhet, saknad säkerhet, saknad leverantör, inga rader, `price_anomaly`,
  `sanity_check_failed` och `el_data_missing`.
- Ett rum med en, två eller fem stoppade fakturor säger inte emot sig självt, i 390 och 1600 px.
- Det enda sanna besked main hade och grenen saknar: en nätfaktura som läses osäkert får inte längre «Elnätet går inte att
  byta». Det nya kortet är sant, bara mindre nyttigt.

## Inte prövat

Produktionens databas och verkliga fakturor. Hur ofta en kund laddar upp samma bundna avtal två gånger vet jag inte.
