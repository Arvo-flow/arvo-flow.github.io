commits: fa9ef94ed45268e2216301b06eb7aa4ef72b19ce
dom: BLOCKERAR

# Tredje blicken på PR #95 (Fortnox-priserna)

Påståendet som prövades: «K-1 till K-5 är stängda, ingen ny osann mening nådde kunden genom lagningen, och ingen kund fick det sämre i ett
fall där förra versionen var rätt.» De fem meningarna är borta, men de två sista leden håller inte: T-1 och T-2 är infört av lagningen.
Varje fall är kört i tre träd: main 29930eb0, 4f209422 och fa9ef94e.

## T-1 [KUND, infört] Rummet säger «Allt är under kontroll · Era priser står sig» över en lönefaktura långt över listpris
Rummet: Microsoft 365 Business Standard, 5 användare till listpris (8 029 kr/år), och Hogia Lön, 100 anställda för 12 099 kr/mån
(145 188 kr/år) med raden «Integration mot Fortnox Bokföring». Byggt med `buildBranchAnchors → berikaRader → byggRum` i alla tre
träden, och renderat i 4f209422:s och fa9ef94e:s egna byggen (390 och 1600 px; main är beräknat, inte renderat):

| | dom | poäng | lönerad |
|---|---|---|---|
| main 29930eb0 | `lugn_over_golvet` | 19 | 348 % över |
| 4f209422 | «Ni betalar mer än verifierat listpris» | 19 | 283 % över (12 099 mot 3 158: rätt) |
| fa9ef94e | «Allt är under kontroll. Håll kursen. Era priser står sig mot verifierat listpris … ni behöver inte göra något» | 88 | «Vi sätter ingen poäng …» |

Samma utfall för en lagrad lönerad utan `rattstorlek_json` (Visma, 100 anställda, 12 000 kr/mån). Mekanismen: BRANCH_ANCHOR_UNIT
saknar lön, så raden får aldrig poäng, och `ovissa` stoppar bara poängen när raden har ett KORT. Kortet uteblir när ordet Fortnox
står på fakturan. Då finns varken poäng, kort eller spärr, fast motorn vet priset: fakturavyn visar i samma läge staplarna mot
Fortnox listpris. LR-07 låser spärren bara för rader med kort.

## T-2 [KUND, infört] Det största fyndet faller bort ur rummet när lönekortet inte längre bär `annualImpact`
Lagningen av K-3 bytte `annualImpact` mot `metricText`. `rumLage` sorterar korten på `annualImpact || 0` och behåller tre. Ett rum med
M365 E3 (4 956 kr/år), Adobe (8 832), Spiris (3 600) och Visma Lön, 100 anställda för 20 000 kr/mån:
- main och 4f209422: lönekortet först, 207 612 respektive 202 104 kr, och löneraden «641 %» respektive «533 % över lägsta pris».
- fa9ef94e: Adobe, M365, Spiris. Lönekortet är borta, löneraden säger «Vi sätter ingen poäng», och domen säger «för 3 avtal finns ett
  lägre listpris» (det är 4). Skillnaden på 202 104 kr finns inte någonstans i rummet (renderat, 390 och 1600 px).
Med färre kort står lönekortet alltid sist, även när beloppet är störst.

## T-3 [KUND, infört, avgör inte ensamt] «Men för 1 avtal finns ett lägre listpris» i ett rum som just sagt att priset håller
Microsoft 365 E3, 10 användare till listpris (renderat): «Era priser står sig mot verifierat listpris … Men för 1 avtal finns ett lägre
listpris … om er användning ryms där», och raden under: «på eller under det billigaste publicerade priset … (Microsoft 365 E3)». E3 har inget
lägre listpris. Det lägre gäller en annan nivå (Business Premium), och det sa 4f209422: «på en högre nivå än den under … ryms i den lägre
nivån». Meningen byttes för lönekortets skull men gäller nu också Microsoft, Adobe och Spiris. Kortet ovanför namnger båda nivåerna,
så detta är en tolkningsfråga; meningen kan säga att det lägre listpriset gäller en annan nivå eller ett annat system.

## Vakterna, blockerar inte
- **V-1 [VAKT, infört].** `AVISERAT` tar första kronbeloppet i parentesen, vad det än gäller. Med prislistans egen text och priset ändrat till
  35 kr: «+ 35 kr/mån … (29 kr t o m 31/12 2027)» och «35 … (29 kr för befintliga kunder)» ger GRÖNT på fa9ef94e och RÖTT på 4f209422.
  Åt andra hållet: «29 … (39 kr/mån med Enkel lön)» och «29 … (58 kr är minsta debitering)» ger falskt rött. Nattkontrollen på 29 kr
  ströks i samma PR, så veckovakten är ensam om talet.
- **V-2 [VAKT].** Rättstorlekskortens ordning vänd, och ett kort i stället för tre: 0 röda tester i båda fallen. Därför syntes inte T-2.
- **V-3 [VAKT].** Poängkortets spärr `!standing.satt` bytt mot `!standing.satt && ovissa`: 0 röda. Ett rum med bara el hade då sagt «Ni ligger
  över verifierat listpris».
- **V-4 [VAKT].** LR-07:s motprov prövar bara lön UNDER listpris utan kort. Fallet i T-1, över listpris utan kort, prövas inte i någon svit
  och inte i sonden (screenshot-loneadmin har integrationsfakturan i fakturavyn men inte i rummet).

## Prövat utan fynd
- K-1 till K-5: de gamla meningarna finns inte kvar i fakturavyn, motiveringen eller kortet (sonden i eget bygge, bilderna lästa).
- Rubrikkoden `lonejamforelse`: fakturavyn har en gren, mejlen och `diagnosMening` jämför bara mot `planval` och får ingen okänd kod.
- Byte + kort (bredband, M365), hårdvarufynd + kort, E5 med bekräftad nivå + kort, två lönekort: dom, chip, poängkort och räknare går ihop. Poängen
  försvinner, också för ett kort på 12 kr (4f209422: 88). Det är det deklarerade valet och ingen mening blir falsk.
- Rum med bara el eller molnväxel, och lön under listpris: meningarna håller.
- Prospektsidan och dörren läser aldrig lön ur `BRANCH_ANCHOR_UNIT` (bara mobil och Microsoft), och briefen läser den inte alls.
- MS-06, MS-09, BA-12, BL-07, MG-05, RR-11, DL-09 och SK-08 lästa: motproven prövar fortfarande något. Av mina 16 sabotage
  fällde 12 minst ett test. De fyra som fällde noll är två i V-2, ett i V-3 och nivåmeningens ord, som kravtexten i screenshot-loneadmin bär.
- Sviten på fa9ef94e: 2780 tests (delad körning, några räknas dubbelt), 0 fail, 0 cancelled. Sonderna loneadmin, mobilscore och rattstorlek
  gröna i eget bygge.
- De kända punkterna i arbetsordern: jag såg ingen som PR:en gör vanligare.
