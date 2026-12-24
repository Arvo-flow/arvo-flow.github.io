# Privatspåret: överlämning till en egen chatt

Skriven 23 december 2026 på grundarens fråga: *«Hur får vi över dem i en annan chatt då?»* Filen är till för den session som
utreder om något av Arvo kan bli en produkt för privatpersoner. Den är underlag, inte ett beslut.

## Så används den

1. Öppna en ny chatt på samma repo. Koden, bibeln och den här filen följer då med av sig själva.
2. Skriv: *«Läs `ops/PRIVATSPARET.md` och hjälp mig utreda privatspåret. Ändra ingenting i företagsprodukten.»*
3. Privatspåret arbetar på en egen gren. Företagsprodukten byggs på sin gren och rörs inte därifrån.
4. Chattarna delar kontots kvot. Kör inte båda för fullt samtidigt.

Blir privatspåret en produkt får den ett eget repo, och det som ska återanvändas kopieras dit då. Tills dess räcker en utredning.

## Det som går att återanvända

Avläst i koden. Domen i sista kolumnen är en bedömning, inte en mätning.

| Del | Fil | Går det att använda? |
|---|---|---|
| Läsa en faktura och kontrollera att raderna går ihop | `agents/test-invoice/extract.js`, `lib/extraction-integrity.js`, `lib/pdf-textlager.js` | Ja. Privata fakturor har färre rader. Priserna är inklusive moms. |
| Hitta fel i kundens egna rader (avbetalning efter slutdatum, nya avgifter, höjningar) | `lib/forensics.js` | Ja. Den behöver inget marknadspris. |
| Räkna ut sista uppsägningsdag och påminna | `lib/contract-clock.js`, `lib/paminnelse.js` | Ja, nästan orört. |
| Ta emot fakturor per mejl till en egen adress | `lib/inkorgsadress.js`, `api/inbound-email.mjs` | Ja. |
| Priser med källa och datum, och vakter som läser om källan | `agents/recommender/branchindex.js`, `lib/verifiers/` | Metoden ja, talen nej. De är företagspriser exklusive moms. |
| Regeln att varje mening ska vara sann | `lib/lagesregister.js`, `lib/kundmeningar.js` | Ja. Den är det svåraste att bygga om från noll. |

Går inte att återanvända: programvarulicenser, löneadministration, växel, kortterminal, branschjämförelsen och Fortnoxdelarna.

## Vad som är annorlunda

- **Pengarna är mindre.** Konsumentverkets beräkning för 2027 är cirka 1 481 kr i månaden för internet och mobil, 1 090 kr för
  hushållsel och 830 kr för medietjänster [1]. Ett arvode på 20 procent av besparingen blir några hundralappar om året.
- **Lagen är en annan.** Konsumenter har ångerrätt vid distansavtal, priser ska visas inklusive moms och uppgifterna är
  privatpersoners. Detta är inte utrett.
- **Neutraliteten är fortfarande styrkan.** Arvo tar aldrig betalt av en leverantör. Hur de svenska jämförelsesajterna tar betalt är
  inte undersökt, och det måste läsas av innan vi säger att vi är annorlunda.

## Marknaden, ur sökningar 23 december

Uppgifterna kommer ur sökresultat. Kontrollera dem mot originalkällan innan de används i en text till kund.

- Anvisade elavtal var 8,2 procent av avtalen i oktober 2026 (SCB) [2]. De uppges försvinna 1 juli 2027 [3]. Omkring 400 000 avtal
  behöver då ersättas. Det är ett datum att bygga mot.
- 37 procent i EU svarade att de ibland betalar för prenumerationer de slutat använda [4]. Ingen svensk siffra hittades.
- Svenska Minna Technologies hjälpte bankernas kunder att hantera prenumerationer och köptes av Mastercard 2024 [5]. De sålde till
  bankerna, inte till hushållen.
- Amerikanska Rocket Money tar en månadsavgift och 35–60 procent av första årets besparing vid förhandling [6]. Modellen har fått kritik.
- Elbolag måste rapportera sina avtal till Elpriskollen hos Energimarknadsinspektionen [7]. Om uppgifterna går att hämta maskinellt är inte undersökt.

## Bedömningen (obekräftad)

Börja med ett enda problem: **avtal som blir dyrare utan att någon säger till.** Rabatten som tar slut, bindningen som löper ut,
elavtalet ingen valde. Där är avläsningen, klockan och påminnelsen redan byggda. Ta el, mobil och bredband först och lämna försäkring
till senare, för villkoren går inte att jämföra rad för rad.

Det som talar emot: hushåll laddar inte gärna upp fakturor, och besparingen per hushåll är liten. Vägen in avgör, inte analysen.

## Första steget: ett prov innan någon kod skrivs

Be 20 personer skicka sina fem senaste räkningar. Kör dem genom läsningen, granska för hand och räkna två saker: hur många som
skickade något, och hur många verifierade fynd varje hushåll fick. Under ett fynd på tre hushåll är idén för svag i den här formen.
Gränsen är satt i förväg så att utfallet inte bortförklaras efteråt. Radera räkningarna efter provet.

## Frågor för den nya chatten

1. Får vi läsa priser maskinellt ur Elpriskollen och motsvarande tjänst för telefoni?
2. Hur tar de svenska jämförelsesajterna betalt, och av vem?
3. Går det att få in räkningar utan uppladdning, till exempel via vidarebefordran?
4. Vad betalar någon för, när besparingen är några tusen om året?

## Källor

1. https://www.borskollen.se/nyheter/27/nya-siffror-sa-mycket-dyrare-blir-vardagen-2027
2. https://www.statistikdatabasen.scb.se/pxweb/sv/ssd/START__EN__EN0301__EN0301A/SSDManadElAvtalstyp/
3. https://www.privataaffarer.se/privatekonomi/elpriser/400-000-elavtal-forbjuds-jattarna-forlorar-gratispengar/
4. https://www.sverigeskonsumenter.se/media/5aejrqo2/vilseledande-webbdesign-i-medietja-nster.pdf
5. https://dealroom.co/companies/minna-technologies/
6. https://www.cnbc.com/select/rocket-money-review/
7. https://elpriskollen.se/sidor-engelska/about-elpriskollen.html
