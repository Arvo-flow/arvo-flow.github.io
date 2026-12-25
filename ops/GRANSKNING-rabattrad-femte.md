commits: f7eac82d8d519d73f720817af2baefd25ec2f8f1
dom: MERGAS

# Sjätte blicken på PR #102 (rabattraden)

Jag hittade inget nytt [KUND]-fel som PR:en inför. RB5-1, RB5-2, RB4-1, RB4-2, RB3-1 till RB3-3 och RA-1 till RA-7 är borta.
Ett förexisterande [KUND]-fel i kolumnläsaren (RB6-1) var inte loggat. PR:en gör att det oftare syns som en för hög besparing när
rabatten namnger licensen. Varför det inte blockerar står där, och det är en bedömning.

«Kedjan» är hela handlern i `api/test-invoice.mjs` med stubbat nät, plus rum och mejl. Jag körde den mot origin/main (f376bcdf) och mot PR:en.
Sonderna ligger i `/tmp/claude-0/s/901035417913/scratchpad/rabatt-lins5/`.

## RB6-1 · [KUND], förexisterande, inte loggat. Blockerar inte

Kolumnläsaren (`lib/fakturakolumner.js`) letar upp radens antal på beloppet. En licens som lagts till under perioden kan ha ett belopp som är lika med
licensens à-pris: två licenser i en halv månad, tre i tio dagar. Då träffar läsaren den första licensraden och ger delperiodsraden dess antal.
Kunden får «för era 20 E3-licenser» i stället för 12, och årskostnaden blir nästan dubbelt så hög. Så är det på main, utan rabatt också.

`node e2.mjs; ./kor.sh e2; node jmf.mjs e2` (netto första året):

| Faktura | rätt | main | PR:en |
|---|---|---|---|
| D: 10 E3 à 440, 2 i en halv månad, ingen rabatt | 2 676 | 4 460, «era 20» | 4 460, «era 20» |
| E, motprov: samma i 14 dagar | 2 676 | 2 676, «era 12» | 2 676, «era 12» |
| A: 40 E5 à 673,24, 2 i en halv månad, «Rabatt E5» −1 346 | 0 | 5 457, «era 81» | **11 612**, «era 80» |
| C: samma, bara «Rabatt» | 0 | 24 534 | 11 612 |
| F: 10 E3 à 440, 2 i en halv månad, «Rabatt E3» −280 | 0 | 0, «era 21», rummet «70 % över listpris» | **1 772**, «era 20» |

På main räknades en namngiven rabatt som en licens till. Det sänkte priset och dolde ofta felet. Nu syns det, som på fakturor utan rabatt.

*Hur ofta.*
- Alla 300 med just det här sammanträffandet (`node h.mjs 1 h1`, `2 h2`, `hd2.mjs`): namngiven rabatt ger en falsk besparing i 4 av 154 på main och 20 här.
  En rabatt utan namn ger 42 av 146 på main och 21 här. Tillsammans 46 på main och 41 här.
- Slumpade dagar och antal, bara namngiven rabatt (`hrn.mjs`, 1 000 fakturor med en delperiodslicens): 1 falsk besparing på main, 5 här.
- Alla 176 med sammanträffandet och en namngiven rabatt har fel antal och samma felaktiga årskostnad i båda träden.

*Varför det inte blockerar.* Felet bor i läsaren, PR:en ändrar inte det uppslaget, och samma fakturor visar redan fel tal på main. Det är samma mått som gällde för
R-1 i #101 och för tjänsten som namnger nivån (B1, 0 → 3 998 kr). Den som i stället räknar falska besparingar vid namngiven rabatt får «vanligare».
Hela rabatträttningen väger tyngre: på 1 269 fakturor med namngiven rabatt och en vanlig delperiod var besparingen fel i 481 på main. Här är den
fel i 9, och alla 9 ligger på gränsen vid 5 %, där mitt facit och koden räknar gränsen olika.

**Gör så här:** logga felet i `ops/ARBETSORDER-VAG1.md` och under «Kvar» i PR-texten. Laga det i en egen PR, i läsaren, före eller med tjänsteraderna.

## Redan loggat, men syns oftare

- **Rummets «Bättre än listpris».** 245 fakturor med pris över listpris genom kedjan: domen berömmer 80 rum på main och 101 här (`bl.mjs`). De nya är fakturor där
  main sa «inte satt» och kunden nu får ett riktigt byte. Samma faktura utan rabattrad ger samma etikett på main (B1 och B2 i `e1.mjs`).
  «Allt är under kontroll» på pris över listpris går åt andra hållet: 25 rum på main, 7 här.
- **Fel periodbelopp från modellen.** Räknar modellen in en av två rabatter blir priset varken det tryckta eller nettot: 10 E3 à 500, «Rabatt E3» −400,
  «Kampanjrabatt E3» −432, periodbelopp 4 600 ger 0 kr på main och 4 150 här (D1 i `e1.mjs`, rätt är inget byte). Med rabatter utan namn 12 966 på main och 4 150 här.
  I svepet: sämre än main i 12 av cirka 1 750 sådana fakturor.

## [VAKT]

- **RB6-2.** Två egna sabotage fäller noll i hela snabbsviten (2 816 tester). `Number(l.amount) > 0` till `>= 0` i regeln om «bara licenser»: ingen vakt prövar
  en engångsrad på 0 kr bredvid en rabatt utan namn. `<=` till `<` i valet mellan med och utan rabatt: ingen vakt prövar lika avstånd.
- **RB6-3.** PR-texten säger 35 931 skilda fakturor. Delarna 5 494, 20 782, 4 216 och 5 508 blir 36 000. 69 dubbletter räknas i delarna. Samma form som RB5-3.
- **RB6-4.** Arbetsordern säger «Ingen kund får ett sämre svar än i dag». Det stämmer inte: PR-textens egen rad om tjänsten (0 → 3 998 kr) och RB6-1 säger emot.
- **RB6-5.** Byggarens svep går förbi kolumnläsaren. Därför kunde de inte se RB6-1. Svepet genom kedjan behöver en delperiodslicens.

## Prövat, och det höll

- Snabbsviten i mitt träd: 2 816 tester, 0 fel, 0 avbrutna.
- **(a), (b), (e), former som byggarens svep saknar** (`svepB.mjs`, 75 000 fakturor: två rader på samma nivå, delperiodslicens, nollrader, Office 365, Copilot, utan ören,
  rabatt typad engångs, förbrukning eller delperiod, «Rabatt återförd»): 11 183 utan minusrad och cirka 29 000 med ett annat minus bredvid ger exakt mains tal och text.
- **(c)** (`svepC.mjs`): 1 060 fakturor med en oklar rabatt utanför periodbeloppet, 0 sämre än main.
- **(d), meningarna** (`svepT.mjs`, 12 000 fakturor mot facit: antal, pris, riktning, «efter rabatt», «övriga nivåer», «inget publikt pris som är lägre»): 0 fel här. Main har
  fel pris i 6 633.
- Byggarens eget svep med sex nya frön, cirka 109 000 fakturor: 0 fel där svaret är känt, 0 längre bort, 0 nya falska byten.
- **Hela kedjan**, 1 590 slumpade fakturor med facit, månad, kvartal och år: fel besparing i 378 på main och 64 här. De flesta av de 64 är byten under 5 %, som inte
  läggs fram. Två blev sämre, och båda har RB6-1:s form. Rummet och mejlet visar fakturavyns belopp i alla 163 prövade byten. 0 nya «Rätt prissatt» eller «Optimalt» över listpris.
- 34 fakturor från andra leverantörer än Microsoft, i åtta kategorier, med och utan rabatt: hela utdatan lika.
- Tidigare granskares fall, 17 filer genom kedjan. Inget av de lagade felen är tillbaka. PR-textens fyra tabellrader ger de tryckta talen.
- 19 egna sabotage: 16 fäller, två är RB6-2, ett ändrar inget beteende.

## Inte prövat

- Hur ofta riktiga fakturor har RB6-1:s form, och hur den riktiga modellen läser rabatter och periodbelopp.
- PDF-rapporten och skärmen i webbläsare.
- Den ordinarie sviten (`node tests/run.mjs`) och byggarens 82 sabotage.
- Andra kategorier i eget svep.
