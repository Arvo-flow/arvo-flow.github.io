commits: 13f79a2307b8f2e442cc95a203433d51f1362784
dom: BLOCKERAR

# Åttonde blicken på PR #100, «Spärren»

Två [KUND] som PR:en gör vanligare: Å-1 och Å-2. Å-1 är den tunga.

- Sviten på 13f79a23: 2802 tester, 0 fel, 0 avbrutna.
- Sonderna nedan kör produktionens egna handlers med nätverkspaketen stubbade (`tests/fakturakedjan`). Main är cb3c726c, uppackad bredvid.

## Å-1 [KUND], gjort vanligare av PR:en · samma faktura får motsatt besked efter inloggningen

Kunden laddar upp en faktura och får ett pris. Spärren säger «Logga in för att fortsätta». Kunden loggar in, laddar upp samma
fil, och får «Vi blev inte överens med oss själva om vad fakturan är». Den prissatta raden i rummet skrivs över.

**Mekanismen.** Kategoribeslutet fryses på dokumentet i 30 dygn (`lib/kategoribeslut.js`). Vid första körningen dömer
`lib/category-validator.js`, som räknar en närstående kategori och svaret «uncategorized» som enighet. Vid nästa körning räknas
konflikten om i `api/test-invoice.mjs:1185` som `validatorKategori !== categorized.category`, utan de två undantagen.
Felet finns på main. Där delar besökarna cachat svar i 6 timmar, så den andra uppladdningen når det inte. PR:en gör cachen
personlig (GK-12, d6f95eb2). Då når varje ny besökare och varje inloggning det frysta beslutet.

`node --import reg.mjs vagen.mjs <träd> <validatorns svar>`, bredband från en okänd leverantör, kategorins säkerhet 0,7:

| validatorn svarar | | anonym | samma fil, inloggad |
|---|---|---|---|
| bredband (motprov) | grenen | auto, 3 648 kr | auto, 3 648 kr |
| mobil (närstående) | grenen | auto, 3 648 kr | **review_queue / categorization_conflict, inget pris** |
| mobil | main | auto, 3 648 kr | auto, 3 648 kr (cache) |
| uncategorized (vet inte) | grenen | auto, 3 648 kr | **review_queue / categorization_conflict, inget pris** |
| uncategorized | main | auto, 3 648 kr | auto, 3 648 kr (cache) |

- Det gäller också två anonyma besökare med samma fil (`frys.mjs`, raden «granne»).
- Det kräver en leverantör utanför leverantörsregistret och en säkerhet under 0,8. För «licens» från en okänd leverantör är
  säkerheten alltid 0,78 (`categorize.js:256`). Validatorsvaret `saas-productivity` gav `volume_data_required` först och
  `categorization_conflict` sedan. På main var svaren lika. Hur ofta det händer i verkligheten är inte mätt.
- Raden skrivs över i `storeTriaged`: besparingen nollas och `should_switch` blir falskt (`lib/invoice-store.js:82–85`).
- **Påstående b faller på den här vägen.** Kortet säger «Två av våra kontroller gav olika svar om vilken sorts kostnad det här
  är». När validatorn svarat «uncategorized» har den inte svarat alls, och vid första körningen räknades de två som eniga.

Rätt drag: samma domare i båda körningarna. Spara validatorns utfall (konflikt ja/nej) i beslutet, eller låt den frysta grenen
fråga samma funktion som `validateCategory`. Testet ska ladda upp samma fil som två besökare, med ett närstående svar och med
«uncategorized», och kräva samma rutt.

## Å-2 [KUND], texten är förexisterande men gjord vanligare av 13f79a23 · «det billigaste priset» är kundens egen nivå

E3 för 500 kr per plats, bunden 300 dagar, genom handlern. Rummet läses 310 dagar senare (`e3.mjs`):

- Grenen: «20 % över lägsta pris» · «Ni betalar 20% mer än det billigaste publicerade priset för programvarulicenser / saas
  (Microsoft 365 E3)».
- Main: «Avtalsbevakad» · «… Vi har inte jämfört priset, så vi säger inget om prisnivån».

E3 kostar 5 001 kr per år. Samma prisbok har Business Standard för 1 606 kr. Meningen och märket är alltså falska för varje
bekräftad nivå utom den lägsta. Rutan under raden säger rätt: «Listpris för er nivå». Texterna (`over_golvet`, `nara_golvet`,
`pa_eller_under_golvet` i `src/lib/rumstext.js`) finns på main för vanliga rader. Den sista commiten ger dem också till avtal
som löpt ut. Mains text var också osann där, så raden är bättre än förut. Men den nya meningen är en ny osann mening på den.
Rätt drag: välj ord efter `nivaBekraftad`, till exempel «listpriset för er nivå (Microsoft 365 E3)».

## Vad som höll

**a · bundna avtal.** `matris3.mjs`: 76 fall, 19 radtyper × löpt ut/framåt × med och utan lagrat skäl, genom rummets handler, på grenen och
main. Typerna är alla talande kategorier, mobil, el med fast pris, tysta kategorier, okategoriserad, lagrat byte och bekräftad
eller okänd licensnivå.
- «Avtalsbevakad» följer klockan i varje fall. Utan klocka blir raden `omatt`, sitt prisläge eller `byte`.
- Poäng, rummets dom och räknarna är desamma som på main i 38 av 38 fall utan lagrat skäl. Med skäl skiljer sig alla 38,
  för där stod raden som ett stoppat kort på main (motprovet). Rad, märke och räknare är överens.
- Raden ritar sin egen klocka när den fälls ut, även när ett annat avtal brådskar mer (Portfolio, `eyebrow="Avtalsklockan"`).
- Vägen `monitoring` sätts bara när det finns ett framtida slutdatum. Mejlet, fakturavyn och intaget säger alltså sant när de skrivs.

**b · kortet om kontrollerna.** Avläst i `api/test-invoice.mjs`: `fingerprint_mismatch` är leverantörsregistret mot kategoriseraren,
och en färsk `categorization_conflict` är validatorn mot kategoriseraren. Meningen är sann i båda. Den faller på den frysta vägen (Å-1).
Beskeden för de volymstyrda kategorierna, försäkring och restposterna stämmer med sina deklarerade skäl.

**c · rutan.** «Vi har inget slutdatum för ert avtal» säger inget om fakturan och visas bara när slutdatumet saknas.

## Sabotage mot de ändrade raderna (2802 tester per körning, strängen fanns exakt en gång)

| sabotage | fällde |
|---|---|
| S1 `radLage` utan klockvillkoret | GK-18 |
| S2 `radLage` läser slutdatumet i stället för klockan | GK-18, LR-08, MS-08 |
| S3 varje rad med klocka blir «Avtalsbevakad», även en prissatt | **inget** |
| S4 den gamla meningen om leverantörskontrollen | BK-18 |
| S5 «Fakturan visar inte när ert avtal löper ut» | GK-18 |
| S6 rutan visas också när slutdatumet finns | **inget** |
| S7 raden ritar inte sin egen klocka | **inget** i sviten; sonden `lagesregister` bör fånga det (läst, inte kört) |
| S8 den frysta vägen räknar aldrig en konflikt | **inget** |
| S9 bundna avtal skrivs igen ur cachen | GK-17, UK-20b |
| S10 ett lagrat skäl stoppar ett bundet avtal | RU-02, och hela GK-gruppen avbryts |

- **Å-3 [VAKT], infört.** S3: inget test har en vanlig prissatt rad med klocka. Den raden hade kunnat säga «Vi har inte jämfört priset».
- **Å-4 [VAKT], förexisterande.** S6: villkoret för rutan vaktas inte. GK-18 läser bara texten.
- **Å-5 [VAKT], förexisterande.** S8: ingen provar den frysta konfliktgrenen. Det är därför Å-1 inte syntes.

## Loggat, blockerar inte

- **Redan loggat, men vanligare efter PR:en:** «Bättre än listpris» på en rad 20 % över listpris. En bunden licensfaktura som
  laddats upp två gånger var på main ett stoppat kort. Nu står den i innehavet (GK-17), och rummets dom blir `lugn_battre`, 69 poäng.
- **[KUND], förexisterande:** avfall får «inte på en publik prislista» (`lib/tystnadsskal.js`). Prisbokens egen källa för kategorin är
  kommunala taxor, som är publika. PR:en ändrar inte texten.
- **[KUND], förexisterande:** ett elavtal med fast pris «kan inte sägas upp i förtid» i fakturavyn. I rummet säger klockan att
  uppsägningstiden avgör sista dagen, eftersom rummet räknar klockan utan `fastpris`.

## Inte prövat

Den byggda sidan i webbläsare (bara källan är läst), riktiga modellsvar, produktionsdatan, hur ofta säkerheten är under 0,8 hos
riktiga kunder, och commitarna före 13f79a23 rad för rad utöver backenddiffen.
