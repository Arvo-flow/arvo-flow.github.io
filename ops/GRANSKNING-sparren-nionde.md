commits: 6d6718356507c58420a1c6d073b40aa3f58fbc0d
dom: BLOCKERAR

# Nionde blicken på PR #100, «Spärren»

Tre [KUND] som PR:en infört eller gjort vanligare: N-1, N-2 och N-3. N-1 är den tunga: den ligger på PR:ens egen resa.

- Sviten på 6d671835: 2803 tester, 0 fel, 0 avbrutna.
- Sonderna kör produktionens egna handlers med nätverkspaketen stubbade. Main är cb3c726c, uppackad bredvid.
- Sonderna ligger i granskarens katalog `nionde/`, inte i repot.

## N-1 [KUND], gjort vanligare av PR:en · smyghöjningen försvinner när kunden loggar in

Samma fil, samma modellsvar, samma webbläsare. Utloggad: «Vi noterade att er kostnad hos Telia stigit med 25 % …».
Efter inloggningen är meningen borta. Påstående (a) är alltså falskt.

- **Mekanismen.** Uppslaget i `api/test-invoice.mjs` (~1318–1340) tar den senaste `auto`-raden med samma rumsnyckel, kategori
  och leverantör. Det utesluter inte den egna filen. Första körningen lagrade fakturan. Andra körningen jämför fakturan med
  sig själv och får 0 %.
- **Varför PR:en.** Uppslaget är detsamma på main. Där svarar den delade cachen i 6 timmar (0 modellanrop, samma text). Med tömd
  cache tappar main meningen också. PR:ens nyckel per besökare (GK-12) gör varje inloggning till en ny körning.
- **Resan är PR:ens egen.** Spärren slår till på den höjda fakturan, kunden loggar in och kör samma fil igen.
- **Åt andra hållet.** Läser modellen samma fil 10 % högre efter inloggningen får kunden «stigit med 10 % sedan vår senaste
  analys (1 månad sedan)», mätt mot samma faktura några sekunder tidigare. Main svarar ur cachen utan den meningen.

`F1=1 F2=1.25 TRAD=<träd> node --import reg.mjs hojning.mjs sparr`. KV-stubben serialiserar, databasstubben svarar på
historikfrågan, och modellstubben skriver promptens beordrade mening ordagrant. Bredband, förra månadens faktura är 25 % lägre:

```
grenen  utloggad  gate true   cachad false  «… stigit med 25 % sedan vår senaste analys (1 månad sedan). Byt till …»
grenen  inloggad  gate false  cachad false  «Byt till …»
main    inloggad  gate true   cachad true   «… stigit med 25 % sedan vår senaste analys (1 månad sedan). Byt till …»
main, tömd cache  gate true   cachad false  «Byt till …»
```

Rätt drag: `AND pdf_hash <> ${pdfHash}` i uppslaget. Prövat i en kopia: meningen står kvar efter inloggningen, och den falska
höjningen försvinner. Testet ska köra förra fakturan, den höjda utloggad och samma fil inloggad, och kräva samma text.

Obekräftat: hur ofta den riktiga modellen läser samma fil mer än 7 % olika, och att den alltid lyder ordern (prompten säger
«Du MÅSTE»). För Microsoft-licenser skriver koden texten, så meningen syns inte där.

## N-2 [KUND], förexisterande text som PR:en gör vanligare · «Det billigaste publicerade priset är 1 606 kr» är falskt mot boken

En licensrad utan bekräftad nivå säger «Ni betalar 803 kr … Det billigaste publicerade priset är 1 606 kr (Microsoft 365
Business Standard)». Samma prisbok har Microsoft 365 Business Basic för 66,91 kr i månaden, 803 kr om året, verifierat 22 dec.
Påstående (b) säger att raden annars jämförs med «det billigaste publicerade priset». Talet är inte det billigaste.

- Texten är densamma på main (`oviss_niva` i `src/lib/rumstext.js`, och rutan «Billigaste publicerade pris»).
- PR:en gör den vanligare. Ett avtal som löpt ut visar nu pristexten i stället för «Avtalsbevakad» (GK-18, samma mekanism som
  i Å-2), när rummet också har en vanlig licensrad. Bunten skickar rumsnyckeln (GK-09), så dess fakturor blir rader i rummet.
- LR-08 låser orden men prövar dem inte mot boken.

`utgatt.mjs`, rummets handler, en E3-rad och ett utgånget avtal på «Business Basic», 10 st för 66,91 kr:

```
grenen  «Nivå ej bekräftad» Ni betalar 803 kr per användare/år … Det billigaste publicerade priset är 1 606 kr (Microsoft 365 Business Standard) …
main    «Avtalsbevakad» … Vi har inte jämfört priset, så vi säger inget om prisnivån.
```

Rätt drag: säg vad talet är («listpriset för Microsoft 365 Business Standard är 1 606 kr»). Samma ord i rutan.

## N-3 [KUND], talet är förexisterande, orden är nya i 6d671835 · «20 % över listpris» på en kund som betalar exakt listpris

E3 för 416,77 kr, 10 st, plus en rad som inte är en licensnivå. Fakturavyn säger att kunden betalar listpris. Rummet säger att
kunden ligger över det (`kor.mjs` med `tillagg.json`):

| tilläggsrad | fakturavyn | rummet, grenen | märket på main |
|---|---|---|---|
| Teams Phone 10 × 84 kr | «Optimalt», 85 poäng, 416,77 mot 416,77 | «20 % över listpris» | «20 % över lägsta pris» |
| Visio 2 × 157 kr | «exakt Microsofts listpris» | «8 % över listpris» | «8 % över lägsta pris» |
| Supportavtal 500 kr | «exakt Microsofts listpris» | «12 % över listpris» | «12 % över lägsta pris» |

- **Mekanismen.** `byggPrisunderlag` delar hela årskostnaden, med tilläggen, på antalet licenser.
- Talet och rutans mening «samma produkt, högre pris» är likadana på main. Mains märke var också osant.
- Men 6d671835 skriver den falska jämförelsen på två nya ställen: i märket, som alltid syns, och i radens text. Nu säger två ytor
  rakt emot varandra med samma ord. Därför räknas den som vanligare, enligt regeln om tvekan.

Rätt drag: jämför bara nivåradens egna belopp, eller låt en rad med tillägg stå utan procent.

## Vad som höll

- **`kategorikonflikt` mot det gamla uttrycket:** 30 kategorier × 27 svar, 810 par, 0 skillnader. Motprov: mains frysta uttryck
  skiljer sig i 62 par. `RELATED` är oförändrad.
- **Första mot andra körningen av samma fil, två besökare, den andra inloggad:** varje fält i svaret jämfört, utom tider och
  spärr. Alla kategorier × 7 validatorsvar × 5 säkerheter × 3 leverantörer: 2 940 fall, 0 skillnader. Motprov: med det gamla
  frysta uttrycket skiljer sig 189. `licensePending`, `confidence` och `subType` ingår. Fallen saknar tidigare fakturor;
  med en sådan faller N-1.
- **Frysta beslut skrivna av mains kod:** 1 176 fall, 0 skillnader mot ett beslut skrivet av grenen.
- **Bekräftad nivå utan tillägg:** alla fem nivåer × årspris och månadspris × 1–10 platser genom hela kedjan, och Standard och E3
  under, på, 8 % och 40 % över. Text, märke och ruta jämför med rätt nivå och rätt tal ur boken.
- **Övriga talande kategorier:** ingen får ett tal i radens text. Texterna är desamma som på main.
- **Prisboken:** en ny körning av samma fil ger ingen ny datapunkt (`ON CONFLICT (pdf_hash, category) DO NOTHING`, läst).

## Sabotage mot den sista commitens rader

2803 tester per körning i en kopia. Strängen fanns exakt en gång. MV-01..03 faller alltid i kopian, för den saknar git.

| sabotage | fällde |
|---|---|
| S1 «uncategorized» räknas som konflikt | GK-19 |
| S2 närstående räknas som konflikt | GK-19 |
| S3 den frysta vägen byter plats på argumenten | GK-19 |
| S4 den frysta vägen ser aldrig en konflikt | GK-19 |
| S5 `nivaBekraftad` alltid falsk | GK-18, LR-08 |
| S6 `nivaBekraftad` alltid sann | LR-08, SK-08 |
| S7 märket `nara_golvet` säger alltid «lägsta pris» | LR-08 |
| S8 texten `pa_eller_under_golvet` säger alltid «billigaste» | LR-08 |

Alla åtta fällde. Å-5 är stängd.

- **N-4 [VAKT], infört.** GK-19 prövar bara kategorin, utan en tidigare faktura. Därför syntes inte N-1.

## Loggat, blockerar inte

- **[KUND], förexisterande, redan i arbetsordern (C1-4):** bytesraden säger «17% mer» medan rutan säger «20 % över» om samma rad.

## Inte prövat

Den byggda sidan i webbläsare och byggarens två sonder (bara källan är läst), riktiga modellsvar, produktionsdatan, hur vanliga
tilläggsrader och omkörningar är hos riktiga kunder, few-shot-exemplen som första körningen kan spara till den andra, och
commitarna före 13f79a23 rad för rad.
