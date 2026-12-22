commits: 4f20942269f6c37690c7dbc7bc7a641ce204e05c
dom: BLOCKERAR

# Andra blicken på Fortnox-priserna (PR #95, 4f209422 mot 29930eb0)

Bas 29930eb0, PR #95. Fyra [KUND] som PR:en infört eller gjort vanligare (K-1, K-2, K-3, K-5), och en ny mening på en
gammal utlösare (K-4). Prisbokens tal stämmer med källan. Felen sitter i vad ytorna säger om talen.

## Fynd

**K-1 [KUND], vanligare. Lönefakturans rubrik säger motsatsen till kortet under den.**
Fakturavyn för varje lönefaktura öppnar med «Inget byte — men en nivå att sänka. … Däremot ligger ni på en nivå
som har en billigare nivå under sig hos er nuvarande — talen står i underlaget.» Rakt under står «så vi lägger inte
fram något byte dit» och «Inte över Fortnox listpris» (render av grenens bygge: fallen över, nära, under, redan
Fortnox och två anställda; samma text i alla). Lönejämförelsen gäller en annan leverantör, och för en kund på eller
under golvet finns varken nivå, billigare pris eller tal i underlaget.
- Orsak: `lib/lagesregister.js` sätter `inget_byte_med_nivasankning` så snart svaret bär ett rätt-storleksobjekt,
  också när `aboveFloor` är false eller `alreadyFortnox` är true.
- Rubriken finns på main. PR:en gör den vanligare falsk: med golvet 199 + 25·n → 258 + 29·n går varje kund däremellan
  (20 anställda: 699–838 kr/mån) från «rubrik + ett belopp i kortet» till «rubrik + inget att sänka». Kört med
  `recommend()` + `fakturaLage()` på båda träden: 800 kr/mån, 20 anställda ger 1 212 kr/år på main och inget på grenen.
- Sonden `scripts/screenshot-loneadmin.mjs` renderar de här sidorna och är grön, eftersom den aldrig prövar rubriken.

**K-2 [KUND], vanligare. «Billigaste publicerade priset» och «Rätt prissatt» är falska för små bolag.**
Rummet skriver för en lönerad på eller under golvet: «Rätt prissatt. Priset ligger på eller under det billigaste
publicerade priset för löneadministration (Fortnox Lön med Fortnox Access)», och underlaget kallar golvet
«Billigaste publicerade pris» och tillägger «Det kräver att någon har förhandlat». Samma prislista, och grenens egen
fixtur rad 157–158, säljer **Enkel lön för 39 kr/anställd**, som «ingår alltid i Fortnox Access». Enkel lön med Access
kostar 29 + 39·n, alltså mindre än 258 + 29·n för varje bolag med högst 22 anställda (5 anställda: 224 mot 403 kr/mån).
Varken prisboken, motorn eller arbetsordern nämner Enkel lön.
- Kört genom `buildBranchAnchors` → `berikaRader` → `radMotivering`: 5 anställda, 380 kr/mån ger på main «Ni betalar
  17% mer än det billigaste publicerade priset», på grenen «[Rätt prissatt] Priset ligger på eller under det billigaste».
- Rutnät 1–60 anställda, steg om 10 kr/mån (18 330 fall): fall med högst 22 anställda där rummet säger «på eller under
  det billigaste» fast kunden betalar mer än Enkel lön med Access. **Main 92, grenen 190.** Nästan alla har 1–9 anställda.
- Ska Enkel lön inte räknas som jämförbar måste ordet «billigaste» bort och skälet stå i boken. Som det står är
  påståendet falskt mot källan det hänvisar till.

**K-3 [KUND], infört, litet. 41,90 kr kallas «Fortnox Löns publika listpris», men talet bär också Fortnox Access.**
Lön för 20 anställda är 229 + 29·20 = 809 kr/mån = 40,45 kr/anställd. 41,90 fås först när Access (29 kr/mån) läggs till.
- Grenen «inte över» (mejl och fakturavy): «Fortnox Lön kostar enligt publikt listpris 41,90 kr/anställd för er storlek»
  och «Ni betalar inte mer än Fortnox Löns publika listpris». Access nämns inte i meningen, och för 810–838 kr/mån är den
  falsk som den står. Kört med 830 kr/mån, 20 anställda.
- Rummets kort: «Fortnox Löns publika listpris vid er storlek är 41,90 kr/anställd/mån det första året», också utan
  Access. Kortets belopp står som «4 344 kr/år», medan fakturavyn och mejlet säger «4 344 kr det första året». Access
  kostar 9–199 kr/mån därefter, så beloppet är inte ett årsbelopp.
- Grenen «över» i fakturavyn och mejlet räknar upp Access och går att räkna hem.

**K-4 [KUND], ny mening på en gammal utlösare. «Ni har redan Fortnox Lön» sägs till kunder som inte har det.**
`FORTNOX = /fortnox/i` prövas mot varje radtext. Hogia-faktura med raderna «Hogia Lön» 1 500 kr och «Integration mot
Fortnox Bokföring» 99 kr (20 anställda) ger «Ni har redan Fortnox Lön, så det finns inget byte att lägga fram», och en
Fortnox-kund med «Enkel lön» får samma mening. Main sa «ni ligger redan på Fortnox Löns verifierade nivå» i samma fall,
alltså också fel. Frekvensen är oförändrad, men PR:en skrev om meningen till ett direkt påstående om kundens produkt, och
det är en av meningarna PR:en säger är sanna. Hogia är den lönekategori som nås utan modellanrop (`deterministicMatch`).

**K-5 [KUND], vanligare. Fakturavyn säger «inte över», rummet säger «över», om samma faktura och samma produkt.**
Rummet mäter varje rad mot bandets representant (5, 20 eller 100 anställda), fakturavyn mot kundens eget antal. En
Hogia-kund med 10 anställda och 500 kr/mån får i fakturavyn «Inte över Fortnox listpris» (listpriset är 548) och i rummet
«Ni betalar 19% mer än det billigaste publicerade priset … (Fortnox Lön med Fortnox Access) … priset är inte
konkurrenskraftigt». Main sa «över» på båda ställena för den kunden. Samma rutnät: 38 motsägelser på main, 52 på grenen
(1–3 och 10–13 anställda), eftersom den fasta delen växte från 199 till 258 kr. Den som betalar exakt listpriset med en
anställd får «256 % över» och poäng 15 (main 246 %). Boken nämner gränsen i en kommentar, men kunden får inte veta den.

## Vakter (blockerar inte)

- **V-1.** `fortnox-lon.mjs` säger i `blind` att en omskriven lönemening ger OLÄSBAR. Skrivs aviseringen «29 kr från 1/1
  2027» i stället för «fr o m» ger vakten DRIFT 29 → 25 på en oförändrad prislista (kört på hela sidtexten).
- **V-2.** Prisvaktens mönster `/29/` träffar «229». Med 31 kr/anställd på sidan svarar kontrollen fortfarande «finns».
  Svagheten fanns med `/25/`, men nu kan kontrollen inte falla så länge Lön kostar 229.
- **V-3.** `perEmployeeFran` läses av ingen kod, och datumet är hårdkodat i `lonListprisText`. Sabotage till 2026-01-01
  fällde 0 av 2 779.
- **V-4.** Pillret i fakturavyn («Inte över» utbytt mot «Över») och foten utan Access-förbehållet fällde båda 0 i sviten.
  Bara skärmdumpssonden kan se dem, och den körs inte i Grinden.

## Förexisterande, utanför PR:en (loggas)

- **[KUND] Kvartalsfakturor räknas som månadsfakturor** i `monthlyRecurring`, som bara delar årsfakturor. 2 400 kr per
  kvartal och 20 anställda (800 kr/mån, under listpris) ger «120,00 kr/anställd» och «skillnaden 18 744 kr det första
  året», mer än hela årskostnaden 9 600 kr. Main: 20 412 kr. Synligt i dag, inte vanligare. Går före annat arbete.
- **[KUND]** Analysmejlet för varje lönefaktura säger «Vi har inget verifierat jämförelsepris … så vi säger inget om er
  prisnivå» direkt ovanför jämförelsen med Fortnox listpris. Koden är orörd av PR:en.
- **[KUND]** Rummets dom säger «Ni ligger i nivå med verifierat listpris» bredvid «43 % över lägsta pris» och ett kort på
  4 344 kr (tröskeln 45–66 poäng i `marknadslage`), och kallar bytet av leverantör «en högre nivå än den under».
- **[KUND]** Marknadsankaret säger «mer än leverantörens eget listpris på 503 kr» till en Visma-kund. Priset är Fortnox.

## Prövat, och det höll

- Fixturen är ett ordagrant, sammanhängande utdrag ur sidtexten. Vakternas åtta kontroller är gröna mot hela sidan.
- Efter 1 januari utan avisering är vakten grön på 29 och röd på 31. Lön 249, Access 49 och en tappad lönemening blir röda.
- `headcount` och `currentTotalMonthly` finns i varje rad sedan 7dcf9be8 och 4ebd406f, så rummets omräkning når alla
  lagrade fynd. Ett lagrat Fortnox-paketbyte visas inte. `lead_finding_json`, briefen, prospektsidan och
  `listprisankare` bär inget lönetal.
- Inga gamla Fortnox-priser eller «Mellan» finns kvar i någon kundtext i src/, api/, lib/ eller agents/.
- Bokföringsfakturan utan byte är sann i fakturavy och svarsmejl för Fortnox Stor och Spiris Starta.
- Lönekortet för en kund över listpriset går att räkna hem, också för årsfakturor och med lönebesked.
- Sviten: 2 779 tester i fyra delar, 0 fail, 0 cancelled. Tolv egna sabotage: åtta fällde. Tre av de fyra som inte gjorde
  det står i V-3 och V-4. Det fjärde är cachenyckelns version, som inte behövs eftersom nyckeln också bär deployens sha.
- Inte prövat: byggarens motprov mot mains bygge, 390 px, och hur modellen kategoriserar lönefakturor från Visma.
