commits: 0e0538f0a8bdbdd0e8217ff111b8a1a1f3469f87
dom: BLOCKERAR

# Tredje blicken på PR #102: rabatten på en licensfaktura

Granskat mot `origin/main` = f376bcdf. Varje fall är kört på båda. «Kedjan» är hela handlern i `api/test-invoice.mjs`
med nätet stubbat (kopia av `kor-l.mjs`), och sedan rummet och mejlen ur samma svar.

**Tre [KUND] som PR:en inför.** Grundregeln håller i övrigt: besparingen är rätt i de former svepen täcker.

## RB3-1 [KUND], infört: den fördelade rabatten ger ett omdöme om en enskild nivå som det tryckta priset säger emot

Två nivåer, inget annat, en rabatt utan namn. Texten säger att fördelningen är vår. Sedan drar den en slutsats om varje
nivå som om fördelningen vore fakturans.

E3 10 à 600, Business Standard 10 à 138 (listpris 133,82), «Rabatt −500», genom kedjan:

| | besparing, netto | meningen |
|---|---|---|
| main | 17 992 | «Business Standard: 10 licenser à 138 kr mot årsavtalspriset 133,82 kr. Skillnaden ligger helt i fakturerat à-pris» |
| PR | 13 192 | «Business Standard: 10 licenser à 128,65 kr efter rabatt … **Gapet bärs av era E3-licenser; övriga nivåer ligger på eller under Microsofts publika årsavtalspris**» |

Det tryckta priset ligger över listpris. Gäller rabatten E3 är meningen falsk. Fakturan säger inte vilket.

E3 10 à 430 (listpris 416,77), Business Standard 10 à 133,82, «Rabatt −500»:
· main: «Ni betalar 430 kr … Ert à-pris ligger alltså 1 588 kr per år över Microsofts eget listpris».
· PR: «Ni betalar 391,87 kr … **Ni ligger alltså under Microsofts eget listpris** … inget publikt pris som är lägre än ert».
Meningarna står också i analysmejlet och aktiveringsmejlet. Rummet säger «Nivå ej bekräftad» på båda, så där är det rätt.

Mätt i ett rutnät (`tva.mjs`): 5 760 fakturor med två nivåer, tryckt pris 0–20 % över listpris, rabatt 3–15 %.

| Mening som det tryckta priset säger emot | main | PR |
|---|---|---|
| «Ni ligger alltså under Microsofts eget listpris» | 0 | 1 943 |
| «övriga nivåer ligger på eller under …» | 0 | 767 |

Det är RA-2:s och RA-7:s form, kvar i tvånivåfallet. Den nya totala besparingen är rätt. Det är omdömet per nivå som inte går
att belägga. RB-02 kräver fördelningsmeningen men prövar inte meningarna efter den.

## RB3-2 [KUND], infört: färre licenser läses som en rabatt när produktnamnet bär ordet «rabatt»

`arRabattrad` frågar bara om beloppet är negativt och om namnet bär ordet. En minusrad med antal −3 och licensens eget
à-pris är tre licenser mindre, inte en rabatt.

«Microsoft 365 E3 (rabatterat pris)» 10 à 450 och samma rad −3 à 450, genom kedjan:

| | licenser | pris | netto | rummet |
|---|---|---|---|---|
| main | 7 | 450 kr | 2 233 | «+2 233 kr första året» |
| PR | **10** | **315 kr** | **0** | **«Rätt prissatt»** |

PR:ens text: «Ni betalar 315 kr … för era 10 E3-licenser … Ert pris är efter rabatt. Ni ligger alltså under Microsofts eget
listpris». Kunden har sju licenser och betalar över listpris. Alla led är falska, och en riktig besparing försvinner.
Samma utfall i 10 av 10 prövade fall: två namn («(rabatterat pris)», «enligt rabattavtal, uppsagda») gånger fem tryckta former
(«-3», «-3 st», «−3», utan rubrik, rubriken «Licenser»). Main är rätt i alla tio, så den loggade bristen i kolumnläsaren
(«−1 st») förklarar det inte.

RB-04 heter «en licens mindre är ingen rabatt». Testet prövar «E3» −1 och «E3 (rabatterat från 500)» +5 var för sig, aldrig
tillsammans. Fakturan har ingen rabattrad, så påstående e («exakt samma tal som main») faller också.

## RB3-3 [KUND], infört: en delperiodsrabatt med positivt à-pris höjer licenspriset

`runRate` räknar en delperiodsrad som antal × à-pris. Är beloppet minus men à-priset skrivet utan minus blir rabatten ett
påslag på licensen. På main låg raden bredvid licenserna och rörde inte priset.

E3 10 à 416,77 och «Rabatt» −208 (halva perioden, à-pris 416, `is_prorata`, engångstypad som prompten kräver), genom kedjan:
· main: 416,77 kr, «exakt Microsofts listpris», inget byte.
· PR: «Ni betalar **458,37 kr** … Ert pris är efter rabatt», byte, **+3 997 kr netto**.
Med E3 à 500 och −416 (à-pris 832) går besparingen från 7 990 till 15 978, och priset «efter rabatt» är 583,20, över det tryckta.
Namngiven och per licens (10 à 83,20): main 0, PR +15 958.

**Villkoret, öppet:** det krävs att modellen skriver à-priset utan minustecken. Hur ofta den gör det är obekräftat. Med
minustecken blir priset i stället 378,98 mot rätta 416,80 («under listpris», rummet «Rätt prissatt», main 454,62 och +7 266).
Den halvan hör till den loggade posten om delperiodsrabatter, men meningen «efter rabatt … under listpris» är ny. Felet ger en
falsk besparing åt vårt håll, så det klassas som [KUND].

## Loggas, blockerar inte

· **RB3-4 [VAKT], PR-texten.** «Den säger aldrig «heller ingen rabatt» när en rabatt står på fakturan» är för starkt. E3 till
  listpris och en rabatt typad `one_time_fee` eller `variable_usage` ger fortfarande meningen, som på main. Meningen i
  sig är förexisterande.
· **RB3-5 [KUND], förexisterande.** «Rabatt Microsoft 365 E3 och Business Standard» läggs helt på Business Standard
  (`radensNiva` tar första träffen). PR: 20 à 119 «efter rabatt», E3 orörd på 500. Main: 21 à 113,33. Totalen är rätt i PR:en
  (5 145 netto) och fel på main (3 860).
· **RB3-6 [VAKT].** (c) väljer rader efter närmaste avstånd till 12, 4 eller 1 gånger raderna. En delperiodsrad som modellen typat
  löpande, och ett periodbelopp som inte räknar upp den, kan få fel val. 1 006 respektive 1 005 av 20 000 fakturor med oklar
  rabatt fick då ett annat tal än main. Typas raden som prompten kräver: 0 av 40 000. Det krävs alltså två läsfel.

## Prövat och håller

· **e.** Eget svep, 40 000 fakturor utan rabattrad (elva produktnamn, delperiod, minusantal, antal noll och tomt, tjänster,
  krediteringar, noll-rader, fyra perioder): 0 skiljer i tal eller text. Undantaget är RB3-2.
· **b.** 40 000 fakturor med oklar rabatt bredvid något annat: 0 skiljer. Med noll-rad, engångsrad, Office 365 och öresavrundning.
· **Byggarens svep, tre egna frön, 45 000 fakturor:** besparingen fel i 0 på PR:en där svaret är känt (19 668 på main).
  Svepet dömer besparingen, inte meningarna. Därför syns inte RB3-1.
· **c.** Två rabatter där modellen räknat in en, belopp med moms, kvartal, år, USD: ingen högre besparing än main. Namngiven rabatt, en tjänst
  och ett periodbelopp utan rabatten ger 7 990 mot mains 2 443. Det följer regeln, och årskostnaden är densamma.
· **f.** Kolumnläsaren, 60 000 slumpade tryckta fakturor: inget antal ändras. Bara skälet byter namn, och bara när en rad har beloppet 0.
· **PR-tabellen** återskapad genom kedjan: 7 990/416,80, 378,91 för 11/416,80 för 10, 375,07, 17 590/12 790.
· **Sviten:** 2 812 tester, 0 fel, 0 avbrutna (`node tests/run.mjs`).
· **Tio egna sabotage** (lika delar, minuspris, engångsrad, bara tolv perioder, felbudget, glömd fördelning, delperiod i kronor,
  «discount», tecknet, `garIhop`): alla tio fäller.

## Inte prövat

Riktiga fakturor med rabattrad genom den riktiga modellen, hur ofta den skriver minusrader i formerna i RB3-2 och RB3-3,
fakturavyns utseende i en webbläsare, och byggarens egna 37 sabotage (bara mina tio är körda).
