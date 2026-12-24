commits: bc428b51a932325ab2fc985c9b974bdb9e845575
dom: BLOCKERAR

# Tionde blicken på PR #100

Tre [KUND] som PR:en infört eller gjort vanligare: T-1, T-2 och T-3. T-1 är den tunga, och den sista commiten införde den.

- Sviten på bc428b51: 2805 tester, 0 fel, 0 avbrutna.
- Main är cb3c726c och commiten före lagningen är 6d671835, båda uppackade bredvid. Sonderna kör produktionens egna handlers med
  nätverkspaketen stubbade. De ligger i granskarens katalog `tionde/`, inte i repot.

## T-1 [KUND], infört av bc428b51 · en kund som betalar över listpris får «Bättre än listpris» när fakturan bär ett tillägg

Tio Business Standard, 40 % över listpris, plus Teams Phone. Handlern föreslår ett byte. Rummet, renderat vid 390 och 1600 px (`rit.mjs`):

| | main | bc428b51 |
|---|---|---|
| Rubriken | «Ni betalar mer än listpris — 1 avtal drar mest» | «Sammantaget står ni starkt — men 1 avtal kostar mer än de borde» |
| Arvo Score | 24, «Sammanvägt svagt» | 70, «Sammanvägt starkt» |
| Raden | «Ni betalar 20% mer än …» | samma mening |

- **Mekanismen.** `underlagForRad` svarar null när raden har ett tillägg, så `arvoScore` blir null. Raden bär ett byte, och då faller
  `radScore` till reservformeln `100 − 1,5 × besparing/årskostnad`. Tillägget ligger kvar i nämnaren. Ju större tillägg, desto bättre poäng.
- **Påstående (c) är alltså falskt** för varje licensrad med ett byte: den får fortfarande en poäng, och poängen vänder domen.
- **Mätt genom hela handlern** (`fall1.mjs` → `tests/fakturakedjan/kor.mjs`): fem nivåer, månadspris och 40 % påslag, Teams Phone och
  supportavtal ger 20 fall med byte. Alla 20 fick en bättre dom: 9 från «Sämre» till «Bättre», 6 från «Sämre» till «I nivå», 5 från
  «I nivå» till «Bättre». På 6d671835 är poängen densamma som på main i alla 20.
- **Ytterfallet** (`fall3.mjs`): dubbla listpriset plus ett driftavtal på 5 000 kr/mån. Main 15 «Sämre än listpris», grenen 75 «Bättre
  än listpris». Utan driftavtalet: 25 «Sämre» på båda.
- Det är inte den redan loggade punkten «20 % över listpris räknas som Bättre». Den gäller 69 poäng utan tillägg. Här händer det vid
  40 och 100 % också, och main sa rätt riktning.
- **Sviten är blind:** grinden begränsad till rader utan byte (`&& !a?.should_switch`) fäller 0 tester, fast den ändrar alla fallen ovan.

Rätt drag: antingen räknas poängen ur nivåradens eget belopp, eller så får en rad med tillägg ingen poäng alls, inte heller ur
reservformeln. Då säger rummet «ingen samlad poäng». Lås det med ett fall som har både byte och tillägg.

## T-2 [KUND], resten av N-3, orden är PR:ens · «20 % över listpris» på en E3 till exakt listpris, när tillägget är prorata

`fall2.mjs`, E3 10 × 416,77 kr plus Teams Phone tillagt mitt i månaden (`one_time_fee`, `is_prorata: true`):

- fakturavyn, båda träden: «Optimalt», 85 poäng, 416,77 mot 416,77.
- rummet, bc428b51: «20 % över listpris», «Ni betalar 20% mer än listpriset för er nivå (Microsoft 365 E3)».
- rummet, main: «20 % över lägsta pris», «… än det billigaste publicerade priset …». Samma tal, också osant.

- **Mekanismen.** `medTillagg` räknar bara `recurring_subscription`. Men `annualCost` räknar in prorata-rader till fullt pris
  (`agents/test-invoice/extract.js:961`), och prompten säger att tillagda licenser ALLTID ska typas så (rad 119–121).
- Klassen är densamma som nionde blicken gav N-3: talet är förexisterande, meningen «över listpris» är ny. N-3 är stängd för löpande
  tillägg och öppen för prorata.
- **Sviten är blind:** samma villkor med `|| r?.is_prorata` fäller 0 tester.

## T-3 [KUND], gjort vanligare av PR:en, sällsynt · omkörning efter inloggning jämför åt fel håll i tiden

Historikfrågan tar den senast lagrade andra filen, inte den som fanns före den här. `ordning.mjs`:

- **Priset sjönk.** September 125, oktober 100. Kunden loggar in och kör september igen: «Vi noterade att er kostnad hos Telia stigit med
  25 % sedan vår senaste analys». Första körningen sa det inte, och kostnaden sjönk.
- **Samma faktura som två filer.** September 100, oktober 125 digital, sedan skannad. Den digitala körs om inloggad: höjningen är borta.
- **Main** svarar ur den delade cachen i sex timmar, med första svaret, i båda fallen. Utan cache säger main samma sak som grenen i det
  första fallet (mätt). PR:ens nyckel per besökare gör varje inloggning till en ny körning.
- Samma utfall på 6d671835. Den sista commiten införde det inte.

Rätt drag: jämför bara med rader som är äldre än filens egen första rad. Det bör stänga båda fallen (obekräftat).

## Loggas, blockerar inte

- **T-4, infört, sann text:** en ren licenskund tystnar när en rad inte nämner familjen. «E3 extra licenser», «Microsoft E3 – nya
  användare», en löpande «Faktureringsavgift» 39 kr eller «Öresutjämning» 1 kr ger «Mottagen» och inget samlat läge. Main: «Rätt
  prissatt» eller «1 % över», 87–88 poäng. Samma för ett tillägg som krediteras på samma faktura. Meningen är sann, men «en licens utan
  tillägg döms som förut» är det inte. Hur extraktionen typar en öresrad är inte mätt.
- **T-5 [VAKT]:** fyra av mina sex sabotage fällde 0 tester: de två ovan, en nollrad räknad som tillägg (`>= 0`), och historikfrågan
  med äldsta raden i stället för senaste (`ASC`, raden är mains). Motprov som fällde: tillägg under 500 kr (GK-21), och kategorin i
  stället för produkten i raden (LR-08, SK-08).
- **Förexisterande, lika på main:** E3 10 st plus prorata E3 2 st gav årskostnad 100 056 kr i sonden, ungefär det dubbla, och «67 % över».
  Orsaken är inte utredd. Den kan ligga i sondens PDF.

## Vad som höll

- **Påstående (a) på huvudresan.** Höjd faktura, spärren, inloggning, samma fil: «stigit med 25 %» båda gångerna. Läst 10 % högre andra
  gången: ingen mening. Motprov på 6d671835: båda faller. Hashen i frågan är samma som lagras, och kolumnen är `NOT NULL`.
- **Påstående (b).** Alla kategorier i prisboken körda med högt och lågt pris: bara `saas-productivity` får ett tal i raden, och där
  namnges produkten. Övriga får inget tal. «Ett listpris i samma kategori» är sant där det kan visas.
- **Påstående (c) för rader utan byte och med löpande tillägg:** varken procent eller poäng, domen `lugn_omatt`, räknaren
  «prissatta» 0, och kvittot «Vägde N fakturor» uteblir. Licensen ensam, med rabatt, engångsavgift, hårdvara, rörlig förbrukning,
  nollrad eller på två rader döms som på main.
- Marknadsankaret visas inte för licenser, så inget annat kort jämför den tystade raden.

## Inte prövat

Riktig databas, riktig modell och riktiga fakturor. Mejlen är bara lästa ur sonden: den sista commiten ändrar dem inte. Resten av PR:en
(spärren, uppladdningsrutan, bevakade kort, `/connect`) är läst i diffen men inte omkörd, eftersom nio tidigare granskningar kört den.
