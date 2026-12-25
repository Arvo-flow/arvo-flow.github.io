commits: a21feeeba8b61d86e57b82e5e752111eb6638e0b
dom: MERGAS

# Tredje blicken på PR #103 (en licens tillagd under perioden)

Main är f1e66559, PR:en a21feeeb, den förra versionen 46696076. Kundfallen kördes genom hela kedjan i alla tre träden. Sonderna ligger i
`/tmp/claude-0/s/901035417913/scratchpad/las-lins2/` (`./kor.sh <fall>; node dom.mjs <fall>; node visa.mjs <fall>`). «Falsk» är mer än 200 kr över
rätt nettobesparing. «Rätt» är räknat ur vad varje rad är.

**Kort:** D-1 till D-3 är borta, och en faktura utan flaggad delperiod får samma svar som på main. Läsaren blev aldrig sämre när modellen läste antalen rätt.
Hos kunden håller påståendet c) inte helt: på några fakturor skyddade läsarens fel mot nästa fel i kedjan. De felen finns på main och blev inte vanligare
i mina fakturor. Därför blockerar de inte.

## Påståendena

| | Mätt | Svar |
|---|---|---|
| a) regeln | `node s4.mjs 3`, uttömmande: varje följd av 2–3 rader ur 13 radtyper på 440 kr, varje mängd flaggor, med och utan momskolumn | håller |
| b) utan delperiod som på main | samma sond: 0 av 3 744 skiljer när modellen läser rätt, 0 av 45 360 när den läser ett antal fel. Kedjan: 754 av 754 lika, hela svaret med rummet och mejlen | håller |
| b) grannens antal | modellen rätt: 0 poster förstörda i 24 960 fall (269 880 med upp till fyra rader), 11 024 rättade | håller |
| c) i läsaren | samma tal. Modellen läser ett antal fel (rätt flaggor): 13 180 poster rättade, 955 förstörda | håller som det står |
| c) hos kunden | se F-1 och F-2 | håller inte helt |
| d) som 46696076 för delperioder | 0 skillnader i läsaren på fakturor utan minusantal, 0 av 900 i kedjan (`d-1` till `d-3`) | håller |

Falsk besparing, main → PR, fakturor med delperiod: de 696 i de 1 450 omkörda, 161 → **7**. Nya fakturor (`s1`, 840 stycken): 104 → **31**, varav 4 nya (F-2).
D-1 och D-2 med delperiod i samma grupp: 0 nya. PR-textens tabell stämmer på kronan.

## F-1 · [KUND], förexisterande. En delperiod som modellen typar löpande ger «ni ligger under listpris» till den som betalar över

Modellen flaggar raden och läser antalet rätt, men sätter `recurring_subscription` i stället för `one_time_fee` (prompten säger tvärtom). Då räknas alla
licenser, men bara delperiodens belopp. Fakturan är en Installation 1 × 500,12, sedan E3 (tillagda) 5 st = 500,12 och 5 E3 à 500,12
(`node s5.mjs; ./kor.sh s5; node dom.mjs s5; node under.mjs`):

| Fakturan | main | PR | Rätt |
|---|---|---|---|
| med Installation först | +4 804 kr, «500,12 kr … era 6» | **0 kr**, «300 kr … era 10 … under Microsofts eget listpris», rummet «Rätt prissatt» | +8 002 kr |
| samma utan Installation (`s6`) | 0 kr, «300,11 kr … era 10 … under» | samma | +8 002 kr |

Main räddades av att alla rader med beloppet fick den första radens etta. Felet är alltså detsamma som på main, men det syns på en radföljd till.
**Vanligare? Nej.** I 149 slumpade fakturor av formen (priset över listpris) gick den falska meningen från 99 till 63: 2 nya, 38 borta. 2 tappade en besparing, 20 fick en.
I sond 5, där var fjärde faktura är byggd för felet, 123 → 116 av 188 (29 nya, 36 borta).
Rummets beröm är 53 → 53 i de slumpade, men 87 → 116 i sond 5.
Riktningen är en missad besparing, aldrig en påhittad. **Loggas**, egen PR: `aggregateLineItems` räknar bara upp delperioden till fullt pris när den är en engångspost.

## F-2 · [KUND], redan loggat. Tjänsten som namnger licensen räknas som en licens

`node s3.mjs; ./kor.sh s3; node dom.mjs s3`: E3, E5 och Premium på eller strax under listpris, två tillagda och ett supportavtal. Rätt är 0 kr.

| 144 med delperiod | main | PR | samma fakturor utan delperiod |
|---|---|---|---|
| falsk besparing | 45 (112 090 kr) | **27 (77 633 kr)** | 29 (87 298 kr) på båda |

I 11 av de 144 blir den falska besparingen större än på main, 289 till 927 kr. En av dem är ny: 5 E5 à 621,94, 2 tillagda och Supportavtal 833 kr, 0 → 553 kr.
I `s1` är 4 nya: supportavtalet kostar exakt à-priset, och svaret blir 398 till 1 205 kr för högt där main sa 0 (3) eller nästan rätt (1). Sammantaget
**ovanligare**, och nu lika vanligt som utan delperiod. PR:en som är byggd för tjänsten bör gå direkt efter.

## [VAKT]

- **V-1, infört.** Två sabotage gör en rätt läst post fel, och hela sviten (2 818) är grön:
  · `kanVaraPostens` kräver att delperiodens rad *inte* går ihop. 10 E3 och «1 × 440» med falsk flagga: 10, 1 → 10, 10.
  · `delad` räknar inte en grannpost som är en delperiod. «1 licens halv månad = 440», 10 E3 och 2 E3: 1, 10, 2 → 1, 10, 1.
  Inget test har en falsk flagga på en vanlig licens, eller en delperiod som står först och äger första raden.
- **V-2, förexisterande (#101).** `lika` jämför beloppet utan tecken. Med tecken (`Number(l.amount) === kr`) blir «10 E3, 1 E3, rabatt 1 × −440» 10, 1, 10.
  `tests/fakturakolumner.mjs` fäller inte det.
- **V-3, infört, i texten.** «En licens för en del av perioden går aldrig ihop» (kommentaren, arbetsordern, PR-texten) gäller bara när à-priset är tryckt för hela
  perioden. «2 × 220,00 = 440,00» går ihop, och då krävs grannarnas rader. Med en «Startavgift» 440 kr utan antal blir det 10, 10, 10 på båda (`v2.mjs`).
  Det är som på main, men saknas under «Kvar, som förut».
- **V-4.** De 75 riktiga PDF:erna läses lika (omkört), men bara 14 har en sparad modelläsning. De visar att inget gick sönder, inte att felet är rättat.

## Egna sabotage

Tio mot de nya raderna, varje sträng fanns exakt en gång, filen återställd och jämförd. Två fällde. Av de åtta andra förstör tre poster som var rätt (V-1, V-2).
Fem förstör ingen när modellen läser rätt: sant värde i stället för `true`, beloppets tolerans 50, sista raden i stället för första, delperioden utan grannarnas
rader också när raden går ihop, och grannen som följer med delperioden. Byggarens tretton: 13 fällde, 25 tester, som commiten säger.

## Prövat utan fynd

- **Två delperioder på olika nivå, samma belopp** (2 E3 och 3 E5, eller 2 Standard och 2 E3): båda får sitt antal. Main: 13 274 kr, PR: 5 321 kr, rätt: ungefär 5 330.
- **Delperiod med antal 1 och rabatt 1 × −440**, i båda ordningarna: main 20 933 kr, PR 0 kr. Rätt ligger under femprocentsgränsen.
- **Rabatt med antal 1, −1 och tomt, borttagen licens, falsk flagga på rabatt och startavgift**, blandad ordning (`s1`): inga nya falska besparingar.
- **Byte av plan, delperiod utan à-pris, delperiodens à-pris från modellen, borttagen delperiod**: lika eller närmare rätt.
- **Mobil, extra data med falsk flagga, bredband, Nets, Telia växel, Adobe, Slack, Fortnox**: rätt årskostnad eller som förut, inget nytt byte.
- **Rummet och svarsmejlet**: priset per användare blir rätt (8 800 → 5 280 kr/år) och samma årskostnad står i båda.
- **Talen**: 57 273, 17 091 → 11 765, 22 744, 4 av 11 806, 161 → 7, 6 längre bort och 754 av 754 stämmer. Snabbsviten: 2 818 gröna, 0 avbrutna.

## Inte prövat

Riktiga modellsvar på en delperiod (hur ofta raden typas löpande i F-1 vet jag inte), produktionen, fakturavyn i en webbläsare och kvartalsfakturor.
