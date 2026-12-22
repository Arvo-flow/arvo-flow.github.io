commits: f0ba69ebd71bae2a2551112aaf075c78a5ea057f
dom: MERGAS

# Femte blicken på Fortnox-priserna (PR #95, f0ba69eb)

Uppdraget var att hitta var det gröna är osant i lagningen av U-1, U-2 och U-3. Allt nedan är kört på f0ba69eb och
jämfört med main (29930eb0) och 7bbefe38 i samma fall, om inget annat står.

**Inget [KUND]. Tre [VAKT], alla om vakterna och inte om beteendet. U-1, U-2 och U-3 är stängda.**

## Fynd

**F5-1 · [VAKT], infört.** Ingen prövar att kreditnotans kod når `rumLage`. LR-07 matar `reasonCode: 'credit_note'` för
hand. Fyra sabotage på vägen dit fällde noll tester i sviten:
- `watchedCard` skickar `reasonCode: null`;
- `watchedCard` skickar ruttens namn;
- koden blir versaler;
- handlern lagrar ett annat skäl än svaret bär (`storeTriaged`, `api/test-invoice.mjs` rad 851).

Med det första sabotaget är U-2 tillbaka i den riktiga kedjan: Microsoft +160 % plus en kreditnota ger `lugn_omatt` utan
poäng i stället för `lugn_over_golvet` med 15. Koden är rätt i dag (se nedan). Lagas med ett test som går från lagrad rad
via `watchedCard` till `rumLage`.

**F5-2 · [VAKT], infört av f0ba69eb.** Årtalskravet i `AVISERAT` (`lib/verifiers/fortnox-lon.mjs`) gör en ny avisering utan
fyrsiffrigt årtal grön, så snart meningens eget tal är bokens. Så ser sidan ut efter årsskiftet. Kört på den sparade
prislistan med 29 kr i meningen: «(31 kr fr o m 1 januari)» och «(31 kr fr o m 1/1-28)» är röda med 31 kr på 7bbefe38 och
gröna på f0ba69eb. Kommentaren «En avisering med andra ord ger ett rött som läses av en människa» stämmer bara medan
meningen säger 25 kr. Vakten blir röd först när höjningen gäller. Åt andra hållet är ett höjt pris (35 kr) grönt vid
«(29 kr fr o m 1/1 2026)», «(29 kr från 2000 anställda)» och «(29 kr från 10 anställda, gäller t o m 2027)». Det gällde
också på 7bbefe38. Inget tal kunden läser i dag är fel.

**F5-3 · [VAKT], fanns på 7bbefe38.** Rubriken i `lugn_omatt` låses inte av sviten. «er position mot listpris kunde inte mätas»
tillbaka fällde noll tester, på båda commitsen. Sonden `screenshot-mobilscore` fäller det (kört mot ett saboterat bygge,
exit 1), men den körs inte i Grinden.

## Vad som prövades

- **Kreditnotan.** Fem negativa fakturor genom hela handlern (`tests/fakturakedjan/kor.mjs`): licens, försäkring, mobil, EUR
  och en med okänd kategori. De fyra första lagras med `credit_note`, och koden når `rumLage`. Den femte föll på mitt
  eget fall (kategorin fanns inte) och räknas inte. Tillsammans med en mätt rad:

  | rum | main | 7bbefe38 | f0ba69eb |
  |---|---|---|---|
  | Microsoft till listpris + kreditnota | 88, beröm | ingen poäng | 88, beröm |
  | Microsoft +160 % + kreditnota | 15, «Ni betalar mer …» | ingen poäng | 15, «Ni betalar mer …» |
  | Microsoft + faktura i granskning (NOK) | 88, beröm | ingen poäng | ingen poäng (avgjort beslut) |

  Räknare, chip, dom och poängkort säger samma sak i de renderade rummen med kreditnota (08, 20, 22, 33, 40, 43, 44).
- **Nivåmeningen.** De fyra korttyperna (Microsoft E3 och E5, Adobe med och utan antal, Spiris, lön) nämner alla alternativets
  listpris, så meningen är sann om kortet ovan. Den lästes i `lugn_battre`, `lugn_i_niva`, `lugn_over_golvet` och
  `lugn_omatt`, med kundens pris under, lika med och över listpris. Den säger inget om kundens pris och motsäger ingen dom.
  Bredvid «vi har inget bytesmål vi kan belägga» är spänningen densamma som på main.
- **Platsen som nyckel.** Fem förlopp med upp till två omläsningar i alla tre byggena: två kort med samma rubrik som får ett
  större över sig, sex kort som blir två, 0 → 4 → 0, ett öppet kravbrev medan korten under byter plats, och ett större fynd som tar över
  medan brevet är öppet. f0ba69eb visar exakt motorns lista i varje steg. 7bbefe38 visade fem kort där motorn hade två, och
  main tre. Rätt-storlekskorten bär aldrig ett brev, så platsnyckeln kan inte flytta ett öppet. Att panelen är öppen när ett
  nytt fynd tar över är likadant på main, och brevet är då det nya fyndets.
- **Den borttagna rubrikgrenen.** `lugn_omatt` utan `ovissa` nås bara i ett rum utan prissatta eller mottagna rader. Där visas
  tomma kontoret: rummet med bara en kreditnota är identiskt med mains bild, byte för byte (1600 px).
- **Hela rummet.** 19 rum renderade vid 390 och 1600 px i grenen och main: inga sidfel, ingen sidoskroll. Varje skillnad i
  texten mot main är PR:ens avsedda. Mellan 7bbefe38 och f0ba69eb skiljer motorns utfall bara i rummen med kreditnota.
- **Egna sabotage.** 24 som träffade, plus F5-3 en gång till på 7bbefe38. Fem fällde noll (F5-1 och F5-3), 19 fällde rätt
  test: LR-07 fyra, RS-10 sju, LR-10 tre, DL-09 ett och NV-04 fyra.
- **Sviten** på worktreen: 2 781 tester, 0 fail, 0 cancelled. Sonderna `loneadmin`, `rattstorlek`, `mobilscore`, `registret` och
  `intag`: exit 0.

Blindfläck: fakturorna är författade, inte lästa ur en PDF, och produktionen är inte avläst. Kreditnotor som lagrats utan
skäl skulle fortfarande ta bort poängen; om sådana rader finns vet jag inte.
