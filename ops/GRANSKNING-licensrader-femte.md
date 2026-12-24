commits: 534ee12edbf4eadd6f8179dfa70bb57242c48cd3
dom: MERGAS

# Femte blicken på PR #101: antalet är mains eller modellens, och det håller

Granskad: origin/main (b232a335) till 534ee12e. Byggd av en annan session. Sonderna ligger i scratchpad `licens-lins5/`. `./kor.sh <fall>` kör
en tryckt PDF genom textlagret och hela handlern på båda träden; modellens svar är inmatat.

Jag hittade inget nytt [KUND]-fel som PR:en inför. Ett redan loggat fel (E-6) blir lite vanligare i en smal form, se R-1. Fyra [VAKT].

## Påståendena

**(a) och (b) håller, och de följer av koden.** `par` börjar som mains rad. Den byts bara mot en rad där `r.antal === l.quantity`, alltså modellens
eget antal. Raderna väljs innan något antal skrivs. Är mains och modellens antal båda rätt för en post är svaret rätt för den posten.
`egenskap.mjs`, 3 × 300 000 helt slumpade tabeller (negativa, tomma, decimaler, text): varken mains eller modellens antal 0 gånger, båda rätt men fel här 0.

**(c) håller.** En ensam post är aldrig `delad`. 0 skillnader i samma körning, och byggarens 60 000 är omkörda: 0.

**(d) håller, med R-1.** `diff -rq` på `lib/`, `api/` och `agents/` ger bara `lib/fakturakolumner.js`.

## Formerna svepen saknade

Byggarens rutnät har ingen tom antalscell, ingen månadskolumn, ingen kreditering av en hel rad, ingen dubblerad post, ingen radbruten post och ingen
avgift lika stor som licensraden. `former.mjs` har alla, i sex kolumnuppsättningar, ibland med en utelämnad post eller summaraden som post.
Kolumnerna räknar fakturor där main läste varje antal rätt och minst ett blev fel här, och fakturor som blev helt rätt här.

| Modellen läser | fakturor | blev fel | rättades |
|---|---|---|---|
| rätt (två frön) | 108 000 | 0 | 15 759 |
| inget antal | 60 000 | 0 | 0 |
| alla antal som 1 | 60 000 | 8 | 5 347 |
| antalet månader i stället | 60 000 | 1 | 8 656 |
| 12 överallt | 60 000 | 1 | 1 |
| ett antal fel | 48 000 | 1 | 5 500 |
| varje antal från raden före | 84 000 | 54 | 432 |
| varje antal från raden efter | 24 000 | 23 | 1 433 |

De två sista kräver att modellen skjuter hela kolumnen ett steg. Där är vinsten minst. Hur ofta en riktig modell gör så är inte mätt.

*Genom hela handlern, mot det sanna nettot* (`m365gen.mjs`, `m365fel.mjs`, `jfrm.mjs`; bara fakturor där antalet skiljer sig):
· Modellen läser rätt, 2 200 fakturor: 874 närmare sanningen, 0 längre ifrån, 0 nya till granskning.
· Modellen läser fel på fyra sätt, 520 fakturor: 215 närmare, 1 längre ifrån (+4 008 kr påhittat) och 1 till granskning. Båda när varje antal kom från raden efter.

*Kategorierna* (`b1`, 18 fall: mobil, växel, kortterminal, löneadmin, Fortnox, Adobe, Google, Slack, bredband, el, skrivare, HubSpot, AWS): alla kundfält lika,
utom växel 10 + 1 à 129 kr. Main säger «70,95 kr för 20 växellicenser», här «129,00 kr för 11». Här är rätt.

*De förra granskningarnas fall* (a1, b1 och c1 ur varv 3 och 4, 44 fall): 39 som på main, 5 ändrade och alla fem rätt nu. Q-1 och T-1 är borta. Q-2 också, för en rad
kan bara tas av en post.

*Korpusen* (`korpus5.mjs`): 173 rader, sex sätt för modellen att läsa: 0 skiljer. Bara en faktura har två poster på samma rad, så korpusen prövar knappt regeln.

## Fynd

**R-1 [KUND], redan loggat (E-6), gjort vanligare i en smal form. Blockerar inte.** En tjänst som namnger nivån räknas som en licens. När tjänsten kostade lika mycket
som licensraden gav main den licensens antal, och det dolde felet. Nu får den sitt rätta antal 1, och E-6 slår till som för alla andra belopp.

| `c1.mjs`, `tjanstgen.mjs` | sant netto | main | här |
|---|---|---|---|
| E3 2 à 416,77 och «Supportavtal E3» 1 × 833,54 | 0 | «416,77 kr … era 4», 0 kr | «555,69 kr … era 3», **+4 010 kr** |
| E3 2 à 500 och «Service E3» 1 × 1 000 | 1 598 | «era 4», 3 196 kr | **7 197 kr** |
| E3 10 à 416,77 och «Supportavtal E3» 1 × 4 167,70 | 0 | «era 20», 0 kr | granskningskö |
| E3 10 à 500 och «Supportavtal E3» 1 × 500 | 7 990 | «275 kr … era 20», 0 kr | «era 11», 8 789 kr |
| motprov: E3 2 à 416,77 och «Supportavtal E3» 1 × 800 | 0 | +3 683 kr | +3 683 kr |

*Hur ofta.* 46 537 slumpade fakturor med en sådan tjänst: antalet skiljer sig i 150 (0,3 %). I 112 av dem går main från 0 kr till det sanna nettot plus högst 804 kr. Där
var main i median 8 002 kr fel. I 7 blir besparingen längre från sanningen än på main, och 31 går till granskning. I ett urval utan filter (150) säger
båda träden för mycket på samma 30. Felet bor i licensräkningen, inte i läsaren. Mains antal var fel också i de här fallen.
Därför är det inte «tydligt vanligare». Skriv in formen under E-6 i arbetsordern, så att nästa PR prövar en tjänst med samma belopp som licensraden.

**R-2 [VAKT], infört.** «23 kolumnuppsättningar» är 8 + 15, men fem av dem (std, moms, inkl, kvartal, ar) finns i båda rutnäten. Det är 18 olika. Talet står i PR-texten,
arbetsordern och commitmeddelandet.

**R-3 [VAKT], infört.** Ett av 22 egna sabotage ändrar utfallet men fäller 0 av 2 808 tester (`sab.py`, `sabhel.py`, `noop.py`): `belopp(l) === kr` bytt mot en tolerans på 1 kr.
Åtta till fäller 0 men ändrade inget i mina svep. Tretton fäller.

**R-4 [VAKT], infört.** «Modellen läser inga antal: 0 skiljer» är sant i rutnätet men följer inte av koden. `null * m` är 0, så en rad utan antal går ihop till ett belopp
under 1 kr. Då kan modellens tomma antal ersätta mains: 44–49 poster av 300 000 helt slumpade. Ett villkor på `rad.antal` i `garIhop` stänger det.

**R-5 [VAKT].** «Korpusen: 0 av 173 rader» är inget bevis för den nya regeln, för bara en faktura har två poster på samma rad. PR-texten borde säga det.

## Omkört och stämmer

- PR-tabellens tre rader: 8 789 kr, 229,22 mot 416,77 kr, och 10 222 mot 0 kr. Fakturavyn, rummet och mejlen säger samma sak.
- T-2: 46 068 på main, 15 356 här när modellen fel säger kvartal. Loggat.
- E-6 (3 998 kr) och rabattraden (7 990 kr): lika på båda träden. E-1 till E-6 står som kvar i arbetsordern.
- Byggarens summor: 0 av 340 000 (55 310), 0 av 85 000, 44 av 295 000 (46 025) ur hans filer. Två av filerna omkörda, samma utdata.
- FK-15, FK-16 och FK-17 faller alla på mains kod. FK-17 faller också på 48420f5f.
- Sviten: 2 808 tester, 0 fel, 0 avbrutna.

## Inte prövat

Riktiga modellsvar, och hur ofta modellen läser fel antal. Skannade fakturor. Radlistor över två sidor. Fakturavyn i webbläsare. Månadsbriefen och prislarmen.
