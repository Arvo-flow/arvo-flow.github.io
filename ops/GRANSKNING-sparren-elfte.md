commits: 7761ab1efe3915a1ad5798f5264e843004d992d8
dom: MERGAS

# Elfte blicken på PR #100

Granskad mot `origin/main` = cb3c726c och mot commiten före lagningen, bc428b51. Jag har inte byggt något av det.
Sonderna ligger i `scratchpad/elfte-lins/`. «main / förra / gren» är de tre träden, i den ordningen.

**Kort:** Påstående (a) är inte helt sant. Tre sorters fakturor får fortfarande en för hög procent eller en bättre dom av ett
tillägg. Alla tre ger exakt samma procent, poäng och rumsdom på main, så PR:en har varken infört dem eller gjort dem
vanligare. Inget [KUND] är infört eller vanligare. (b) håller för varje vanlig form, med tre tystare undantag. (c) håller.

## Fynd

**E-1 [KUND], förexisterande. Ett tillägg göms av en engångsavgift som namnger nivån.** `kostnadenBarMer` räknar varje
`one_time_fee` med nivåns namn som licensens egen kostnad. En engångsavgift ingår inte i årskostnaden om den inte är
`is_prorata`. «Egen» blir för stor, och tillägget ryms i skillnaden.
`./kor.sh fall4 && node visa5.mjs fall4 main forra gren` (hela handlern och rummet):

| faktura | main | förra | gren |
|---|---|---|---|
| E3 till listpris + Teams Phone + «Migrering till Microsoft 365 E3» 5 000 | 20 % över, 69, «Bättre än listpris» | ingen poäng | 20 % över, 69, «Bättre än listpris» |
| Business Standard till listpris + driftavtal 500 + «Uppstartsavgift Microsoft 365 Business Standard» | 37 % över, 52 | ingen poäng | 37 % över, 52 |
| Motprov: samma E3, «Migrering» utan nivå | (som ovan) | ingen poäng | ingen poäng |

Den sista commiten öppnade alltså fallet igen jämfört med bc428b51. Mot main är det oförändrat.

**E-2 [KUND], förexisterande. En tilläggsrad som namnger nivån räknas som licensen.** «Teams Phone, tillägg till Microsoft
365 E3» ger «20 % över» och 69 i alla tre träden. «Backup för Microsoft 365 Business Standard» ger 26 % och 63 i alla tre.
Raderna bär `is_addon: true`, men funktionen läser inte fältet.

**E-3 [KUND], förexisterande. Två nivåer och ett driftavtal ger bättre poäng.** Standard till dubbla listpriset och E3 till 700 kr
ger 33 och «Sämre än listpris». Med ett driftavtal på 9 000 kr blir det 73 och «Bättre än listpris», i alla tre träden.
Spärren gäller bara när en enda nivå är läst (`golv != null`).

**E-4 [KUND i form, men texten är sann], infört, blockerar inte. Tre rena licensfall tystnar.** Raden säger «Vi sätter ingen
poäng på priset för den här raden». `node svep.mjs`, 990 fakturor per form, tysta på main / förra / gren:
- En engångskreditering som namnger nivån: 0 / 0 / 900.
- Modellens projektion 1 % över radsumman: 0 / 0 / 990. Hur ofta det händer är inte mätt.
- Period `null` i raden: 0 / 0 / alla. «unknown» görs till månad före lagringen och döms som förut.

**E-5 [VAKT]. Sviten ser inte gränserna i `kostnadenBarMer`.** Strängen fanns exakt en gång i varje fall, och filerna är
återställda. Fällda tester, utöver tre MV-tester som är röda i en uppackad kopia utan git:
- 0 fällda: bara `is_prorata`-avgifter räknas (S1), `is_addon` räknas inte (S2), marginalen per rad borttagen (S5),
  marginalen 2,5 % i stället för 0,25 % (S6).
- 1 fälld var: okänd period döms (S3), procentmarginalen borttagen (S4), `radScore` utan spärren (S7), `<=` i historikfrågan
  (S8), underlaget utan spärren (S9).

**E-6 [KUND], förexisterande.** «Supportavtal Microsoft 365 E3» 833 kr läses som en E3-licens och ger ett byte på 3 998 kr i
fakturavyn och rummet. Samma tal i alla tre träden.

**Lagning som jag har provkört för E-1, E-2 och E-4:s kreditering:** räkna bara rader som inte är `is_addon` och som är
`recurring_subscription`, eller `one_time_fee` med `is_prorata`. Då tystnar E-1 och E-2, krediteringen blir «Rätt prissatt»
igen, och kvartal, år och tillagda licenser är oförändrade. Den hör till nästa PR, med de tre fallen som test. Pröva då också
en tillagd licens som modellen märkt `is_addon` («Prorata tillägg» i `cloudreseller-norden.pdf`): den raden skulle tystna.

## Varför E-1, E-2 och E-3 inte blockerar

Tionde blicken blockerade på T-2 för att «över listpris» var en ny mening. Den premissen håller inte. Main skriver redan i
rutan under raden: «Ni ligger X % över listpriset för er egen licensnivå — samma produkt, högre pris»
(`src/pages/Portfolio/index.js` rad 1505 på main), och A1 har `nivaBekraftad = true` där (`node a1.mjs`).

Jag prövade också om någon annan faktura blir sämre. 12 000 slumpade Microsoft-fakturor med tillägg, rabatter,
engångsavgifter, krediteringar och rader som namnger nivån, genom `aggregateLineItems` → `berikaRader` → `byggRum`
(`slump2.mjs`, `slumpj2.mjs`):

| jämförelse | samma tal | tystare | annat tal | rummet får bättre dom |
|---|---|---|---|---|
| main → gren | 9 081 | 2 919 | **0** | **0** |
| förra → gren | 9 899 | 1 915 | 186 | 115 |
| main → förra (motprov) | 10 137 | 1 119 | 744 | 603 |

Motprovet visar att instrumentet ser T-1. Bland fakturor med en nivå och utan tillagda licenser hade main för hög procent i
1 821 av 7 081, förra i 613 och gren i 528. PR:en gör felet ovanligare. Andelarna gäller mitt rutnät, inte verkliga kunder.
Ingen av de sju M365-fakturorna i `test-pdfs/` bär en rad av typen i E-1 eller E-2.

## Det som höll

- **(b)** Fem nivåer, sex priser, tre perioder och elva antal (1–999): 0 av 990 tysta för licensen ensam, som textrad, i USD, med
  rabatt, med startavgift och med tillagda licenser. 0 av 810 för två och fem rader. En öresrad tystar 24 av 990 (990 på
  förra). Projektion ur avrundat à-pris tystar 24 av 990.
- **T-1 är stängd.** Dubbla listpriset plus driftavtal: 15 / 75 / ingen poäng, rummet «1 avtal kan skärpas».
- **Rum med flera rader.** En ren E3 och en rad med tillägg ger ingen samlad poäng och inget beröm. Räknarna går ihop
  (1 prissatt, 1 mottagen, 2 fakturor). Texterna för rubrik, poängkort och kvitto har jag läst i koden, och de stämmer med
  de lägena.
- **Fakturavyn mot rummet.** E3 + Teams Phone: fakturavyn 85 «Optimalt», rummet ingen poäng. På main sa rummet «20 % över».
  Ytorna säger alltså emot varandra mindre än förut.
- **(c)** Historikfrågan körd mot en riktig Postgres (`pg0.mjs`, `pg2.mjs`): stoppad först och prissatt sedan, omvänd ordning, egen
  rad arkiverad, två filer på exakt samma tid, två samtidiga lagringar. Ingen faktura jämfördes med sig själv eller med en som
  kom senare. Hela handlern: ett sänkt pris ger ingen «stigit»-mening efter inloggning, och en höjning står kvar. Main
  ger «stigit med 25 %» på det sänkta priset när svaret inte ligger i cachen.
- **Byggarens fall** (`fall1`–`fall3`) ger samma utfall som ordern beskriver.
- **Sviten:** 2 805 tester, 0 fel, 0 avbrutna.

## Inte prövat

- Renderingssonderna och webbläsaren. Jag har läst koden och kört textuppslagen, inte sett skärmen.
- Produktionens lagrade rader: hur många som bär `billing_period` null, och hur ofta modellens projektion avviker.
- Resten av PR:en (spärren, taket, det tomma rummet, inloggningen) har jag läst i diffen men inte angripit på nytt.
- Mejlens text för samma faktura.
