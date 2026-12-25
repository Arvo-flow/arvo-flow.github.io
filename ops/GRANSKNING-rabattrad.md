commits: 78dedb09176b7a5fe32b3e1a33e7b41162698c6c
dom: BLOCKERAR

# Andra blicken på PR #102 (rabattrad)

Alla fall är körda genom hela handlern, main (f376bcdf) bredvid PR:en. Varje rad i fallen är skriven som `antal × à-pris`.
Kommando: `./kor.sh <namn>` i `scratchpad/rabatt-lins/`. Fallets fil står inom parentes. Leverantören är Microsoft, listpris E3 416,77 och Business Standard 133,82.

Räkningen av rabatten håller. Det som faller är vad kunden får läsa när rabatten är oviss, och var meningen om rabatten står.

## Blockerar: [KUND], infört av PR:en

**RA-1 · Rummet berömmer ett pris som fakturavyn säger att vi inte kan bedöma.** (`a1` A7, `a3` C1)
E3 10 × 500, «Startavgift» 2 000 (engångs), «Rabatt» −1 500 (löpande).
- main: rummet «+7 990 kr första året», 79 poäng.
- PR: rummet «Rätt prissatt», 94 poäng, «Priset ligger på eller under listpriset för er nivå». Fakturavyn: «vi hävdar ingen riktning». Mejlet: «vi säger inget om er prisnivå».
- Gäller rabatten startavgiften kostar licensen 500 kr, 20 % över listpris. Samma utfall när raden heter «Rabatt startavgift».
- Hur ofta (`sv`, `rakna.mjs`): 216 fakturor med licens, engångsrad och löpande rabatt. «Rätt prissatt» trots tryckt pris 10–20 % över listpris: main 0, PR 120.
- Orsak: `kostnadenBarMer` läser årskostnaden, och en engångsrad ingår inte där. Rummet får aldrig veta att rabatten är `oviss`.
- PR-textens «nu får raden ingen procent och ingen poäng» stämmer för en löpande tjänst, inte för en engångsrad.

**RA-2 · En andra licensnivå sägs ligga «på eller under» listpris när rabatten är oviss.** (`a1` A1, `a3` C6)
E3 10 × 600, Business Standard 10 × 138, «Supportavtal» 1 000, «Rabatt» −500.
- main: «Skillnaden ligger helt i fakturerat à-pris» (sant).
- PR: «Business Standard: 10 licenser à 128,65 kr … övriga nivåer ligger på eller under Microsofts publika årsavtalspris». Tryckt pris är 138 kr.
- Bryter mot PR:ens egen regel: på eller under listpris sägs ingen riktning. `lflPrisgap` följer den, `buildLikeForLikeReasoning` frågar inte.
- 9 av 54 ovissa tvånivåfakturor i `f1` (`rf.mjs`), main 0.

**RA-3 · «Optimalt», 85 poäng, på en oviss rabatt.** (`a4` D1)
E3 10 × 500, «Supportavtal» 1 000, «Rabatt» −825.
- main: «Förbättringsläge», 76 poäng.
- PR: fakturavyn och aktiveringsmejlet «Optimalt 85». Aktiveringsmejlets rubrikmening: «Ni betalar mindre än en procent över verifierat publikt listpris». Förbehållet står först i bedömningen under. Gäller rabatten supporten är det 20 %.
- `g1`, 108 fakturor med tryckt pris 10–30 % över och en rabatt ned till strax över listpris: main 0, PR 54.

**RA-4 · «Rabatten på fakturan är inräknad» står vid ett pris den inte ingår i.** (`a2` B1, B2)
Business Standard 50 × 133,82, E3 5 × 500, «Rabatt Microsoft 365 E3» −500.
- main: «exakt Microsofts listpris — inget återförsäljarpåslag, men heller ingen rabatt» (sant om Business Standard).
- PR: «Ni betalar 133,82 kr … Rabatten på fakturan är inräknad. Ni betalar alltså exakt Microsofts listpris när rabatten är inräknad.» 133,82 är tryckt pris. Rabatten gäller E3.
- 81 av 81 fakturor i `f1` där rabatten namnger den andra nivån.

**RA-5 · «… förrän ert eget à-pris går att läsa ur fakturaraderna» när à-priset står tryckt och lästes.** (`a1` A7, A9)
E3 10 × 416,77, «Supportavtal» 1 000, «Rabatt» −100. main: «Ni betalar 416,77 kr». Meningen skrevs för delperiodsrader utan à-pris. PR:en visar den för en ny klass fakturor.

**RA-6 · Fel skäl.** (`a2` B7)
E3 10 × 500, en delperiodsrad utan à-pris, «Rabatt Microsoft 365 E3» −832.
- main: «fakturan bär en delperiodsrad utan à-pris» (det verkliga skälet).
- PR: «fakturan bär en rabatt, och vi kan inte räkna ut vad en licens kostar efter den». Rabatten är känd och hör till E3.

**RA-7 · «Ni betalar 500 kr … Rabatten på fakturan är inräknad» fast den inte är det.** (`a2` B4)
E3 10 × 500, «Kampanjrabatt» −832, och modellens projektion är 5 000 kr. Då är 500 kr priset utan rabatt.
Talen är bättre än på main (599,81 kr och +17 572 kr, nu 500 kr och +7 990 kr). Meningen är ny och falsk. Obekräftat hur ofta modellen projicerar så.

## [VAKT], blockerar inte

- **V-1** Ingen test prövar rummet eller etiketten vid `oviss` rabatt med en engångsrad. Därför är sviten grön med RA-1 och RA-3.
- **V-2** 40 000-svepet mäter bara «Rabatt» utan namn, alltid med projektion `null`, och aldrig rummet eller mejlen. Texten jämförs bara utan rabattrad. RA-1 till RA-7 ligger utanför det.
- **V-3** Eget sabotage S4 fäller 0 tester: hela rabattens avrundningsfel på varje nivå i stället för nivåns andel (`felBudget(item) * andel` → `felBudget(item)`).
- **V-4** «Besparingen kan bli för låg men aldrig för hög» stämmer inte när ett vanligt ord delas med tjänsten: «Rabatt enligt avtal» och «Avtal support»,
  «Rabatt december» och «Support december», «Rabatt Microsoft-avtal» och «Microsoft Teams Phone». E3 10 × 500 med −832 ger +7 990 kr, ingen mening om rabatten (`a2` B10–B12). Talet är lika på main.

## Förexisterande, loggas

- Tre öre över listpris (416,80 kr): fakturavyn «ovanligt, och värt att ta upp», rummet «Rätt prissatt» (B5). Samma form på main för en licens à 416,80 kr, men PR-textens första exempel hamnar där nu.
- En delperiodsrabatt räknas inte upp till full period: 441,82 kr i stället för 450 (B8). main 490,91.

## Prövat och håller

- Faktura utan rabattrad: 182 fakturor genom hela handlern, 0 skiljer (`d1`, `jmf.mjs`). Motprov: 12 av 36 skiljer när raden heter något med rabatt (`d2`).
- Löpande minusrad utan ordet rabatt: samma tal och text. Rummet blir försiktigare när den döljer en support (`e1` G1).
- Mobil, bredband, Adobe, Slack, Fortnox, Google Workspace och el med rabattrad: identiskt med main (`a4`). El gick till granskning i båda.
- Löpande tjänst och oviss rabatt på eller under listpris: rummet säger «Mottagen», utan poäng (A9, `e1` G2).
- «Rabatt Microsoft 365 E5» utan E5 på fakturan blir oviss. Rabatt med antal 10 eller 1 blir aldrig en licens (A4, A8, B9).
- 13 av 14 egna sabotage fäller. S13 (`garIhop` utan läst antal) fälls av FK-16. Snabbsviten utan sabotage: 2 816 tester, 0 fel.

## Inte prövat

Skärmbilden av rummet och fakturavyn, en skarp modelläsning av en faktura med rabatt, fakturor i USD eller inklusive moms utöver byggarens egen körning, och byggarens 36 sabotage.
