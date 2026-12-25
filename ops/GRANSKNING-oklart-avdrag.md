commits: 39842a4e0961614673be85bf8ece600727d851f0
dom: BLOCKERAR

# Andra blicken på PR #104: ett avdrag vi inte kan placera

Regeln gör rätt på de flesta fakturor. Två saker håller inte: modellens egna tal kan nå kunden (O-1), och
rätta besparingar försvinner för avdrag som går att placera (O-2). Båda är införda av PR:en.

Allt nedan är mätt genom hela kedjan, från PDF och handler till mejl och rum, med samma faktura och samma
modellsvar mot `origin/main` (c3e9e35f) och mot 39842a4e. Sonderna ligger i
`/tmp/claude-0/s/901035417913/scratchpad/okl-lins/`. Körning: `./kor.sh s4; KORT=1 node visa.mjs s4; node mejl.mjs s4`.
Modellens svar är fejkade i sonden. Ingen riktig modell är körd.

## O-1 · [KUND], infört. Modellens egna tal når kunden

Vid oklart avdrag blir `suggestedAnnualCost = annualCost`. Överpriset i `recommend.js` rad 2281 blir då noll, och
`shouldSwitch` tvingas inte till sant. På main tvingades det, och då skrev koden över modellens tal. Nu hoppas det
blocket över när modellen svarar `shouldSwitch: false`. Oklart-grenen (rad 2604) hjälper inte: den kräver
`!(result.savingPerYear > 0)`. Har modellen ett eget sparbelopp sätts varken flaggan eller den kodskrivna texten.

| Faktura | Modellens svar | main | PR:en |
|---|---|---|---|
| 10 E3 à 463,08, iPhone 8 000, «Rabatt» −463 | inget byte, `savingPerYear` 15 000, mål 40 000 | byte, netto 4 448 kr | «12 000 kr i möjlig nettobesparing», «25 % över verifierat publikt listpris», arvode 3 000 kr |
| 10 E3 à 463,08, Planner 10 à 25, «Rabatt» −150 | `optimize`, 3 000 kr | byte, netto 4 448 kr | «2 400 kr», och analysmejlet säger «Vi har inget verifierat jämförelsepris». Avdraget nämns inte |
| första fakturan | inget byte, 0 kr, `suggestedAnnualCost` 50 012 | byte, netto 4 448 kr | aktiveringsmejlet: «Optimalt 85/100. Ni betalar mindre än en procent över verifierat publikt listpris», följt av «Vi säger inte om ni ligger över eller under det» |

- Motprov: samma modellsvar på fakturan utan avdrag ger byte och 4 448 kr i båda träden (`s3`, `spar·iphone·utan`).
- Motprov: svarar modellen noll och inget mål blir PR:en rätt (`s3`, `noll·iphone+Rabatt`).
- Det händer när årskostnaden ligger högst 15 procent över nivåns listpris gånger antalet. Över det tvingar en annan regel `shouldSwitch`.
- Svarsformen är en instruktion, inte en gissning. `prompt.js` rad 249–251 säger `shouldSwitch: false` och
  `savingPerYear = optimizationSaving` för funktioner som ingår i licensen. Rad 239 vill ha ett svar även utan byte.
  Hur ofta en riktig modell svarar så är inte mätt. Tredje raden bryter mot promptens regel om NULL och är ovanligare.
- Det fäller b) (12 000 mot 4 448) och c) (ytorna säger olika skäl).

**Lagning:** nolla `shouldSwitch`, `savingPerYear`, `suggestedAnnualCost`, `overpaymentPercent`, `optimizationSaving` och
`recommendationType` när `likeForLikeTarget.oklartAvdrag` är sant, före varje steg som läser dem. Sätt flaggan och texten utan
villkoret på modellens belopp. Lås det med ett test där modellen svarar med ett eget belopp. Nuvarande tester
matar ett modellsvar som inte fäller detta.

## O-2 · [KUND], infört. Rätta besparingar försvinner för avdrag vi kan placera

Alla fyra är 10 E3 à 500, utom den sista (25 E3 à 500,10). Körning: `./kor.sh s1; KORT=1 node visa.mjs s1`.

| Rad på fakturan | Avdrag | main | PR:en |
|---|---|---|---|
| Teams Phone | «Rabatt Teams Phone» −100 | 7 990 | 7 990 |
| Microsoft Teams Phone Standard | «Rabatt Teams Phone» −100 | 7 990 | 0 |
| Supportavtal 2026 | «Rabatt supportavtal» −100 | 7 990 | 0 |
| (ingen) | «Öresavrundning» −0,50, typad löpande | 19 999 | 0 |

`gallerAnnat` kräver att avdraget innehåller hela den andra radens text. En rad med ett ord till, till exempel ett årtal,
räcker för att den ska falla. Kunden läser «vi kan inte säkert säga vad det gäller» om ett avdrag som säger det.
En öresavrundning är inget avdrag, och femtio öre kan inte flytta ett pris per licens.

- Det fäller d), och PR-textens «Ingen av dem hade rätt besparing förut» gäller bara byggarens rutnät.
- Öresavrundning typad som engångspost ger samma svar som på main. Hur extraktionen typar den är obekräftat.
  Prompten nämner den inte.
- Riktningen är försiktig: kunden får för lite, aldrig för mycket. Men besparingen är rätt på main och borta här.

**Lagning:** jämför orden åt båda håll. Placera avdraget när dess ord, utan rabattorden, finns på en annan rad och inte
på licensraden. Räkna inte ett belopp under en krona som ett avdrag.

## O-3 · [KUND], motsägelsen är införd, talet är förexisterande

Licensrevisionens kort räknar vidare på ett pris per licens. 10 E3 à 500, Supportavtal 1 000, «Rabatt» −832,30, sex anställda
(`s3`, `shelf·support+Rabatt`): svaret bär `perSeatMonthly: 516.8` och 24 806 kr. Bedömningen ovanför säger nu «Vad ni betalar per licens
går inte att läsa ur fakturan». Efter kundens svar skriver kortet «à 516.8 kr/plats/mån» och «i verifierat svinn».
Main har samma tal men inte meningen. Läst i svaret och i `TestaFaktura/index.js` rad 2346–2385, inte renderat.

**Lagning:** visa inget kronbelopp i kortet när `oklartAvdrag` är sant. Frågan om antalet kan stå kvar.

## Förexisterande, blockerar inte

- **O-4 · [KUND].** Ett avdrag utan antal som namnger licensen går förbi regeln. 10 E3 à 500 med «Kreditering Microsoft 365 E3»
  −832,30 utan antal: rummet säger «Priset ligger på eller under listpriset», poäng 88, i båda träden (`s1`, `utan-antal`).
- **O-5 · [KUND].** «Rabatt licenser» −832 bredvid en rad som heter «Licens» räknas som placerat, fast licenserna är E3-raderna.
  7 994 kr i båda träden (`s1`, `licens-ord`).

## Det som höll

- Snabbsviten: 2 819 tester, 0 fel, 0 avbrutna.
- Åtta egna sabotage, varje sträng funnen exakt en gång, alla fällde: nivåspärren i `gallerAnnat` 2, `length > 3` 1, `rader.includes` 1,
  `billedUnitMonthly == null` 1, utan `farreLicenser` 2, utan `gallerAnnat` 1, rummets fråga 2, serialiseringen 1.
- Oklart avdrag på årsfaktura, i euro och på E5 (över och under listpris): inget byte, rummet utan poäng, rätt skäl.
- Kombinerad faktura med bredband: inget byte och inget kvitto.
- Utan avdrag, kvartalsfaktura och en faktura där hela licensen krediteras: samma svar som på main.
- De 15 från granskning till `auto` är 15 i byggarens utdata, alla med rubriken `oklart_avdrag`. Fyra är lästa: rätt text och rummet utan poäng.
- Talen i PR-text, commit och arbetsorder säger samma sak. Rutnäten är inte körda om.

## Inte prövat

En riktig modell, en riktig PDF med rabatt på Microsoftlicenser, fakturavyn renderad med O-1 och O-3, och byggarens rutnät på nytt.
