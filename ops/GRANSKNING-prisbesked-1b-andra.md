commits: 5b2d223a6b7cfd73bf46befb23cd611e60f5bd1d
dom: MERGAS

# Andra blicken på prisbeskedet, del 1b (5b2d223a)

Granskningen gäller `git diff origin/main...5b2d223a` (bas 87e47da1). Uppdraget var att hitta var det gröna är osant. Inget är lagat här.

## Domen

**MERGAS.** PR:en har inte infört något [KUND] och inte gjort något vanligare. Varje rad den ändrat säger nu sant, och modellens text filtreras som på main (avläst). Påstående 1 är ändå falskt. Nettot står fortfarande per år i rummet, svarsmejlet, månadsbriefen och fakturavyn. I tre av ytorna står samma tal nu både som «första året» och som «kr/år» i samma vy (S-1, S-3, S-4). Felen är förexisterande och ligger inom PR:ens syfte. Domen följer uppdragets regel: bara ett [KUND] som PR:en infört eller gjort vanligare blockerar. Fynden ska loggas som egna punkter.

- 7 fynd: 4 förexisterande [KUND] inom PR:ens syfte (S-1 till S-4) och 3 [VAKT] (S-5 till S-7).

## Fynden

**S-1 [KUND], förexisterande och inte vanligare: rummet säger nettot per år på två ställen, under en räknare som nu säger «första året».**
- Det gäller radens märke, `src/lib/rumstext.js:57` (`MARKE.byte`, «+X kr/år» ur `netSaving`), och bytesrutan, `src/pages/Portfolio/index.js:1673` («Ni behåller · efter Arvos arvode · 20 % av första årets besparing · +X kr/år»).
- Avläst i DOM:en (`m2`, PR:ens bygge, sondens lagrade bredbandsrad):
  - räknaren: «Möjlig nettobesparing 3 648 kr första året … Från år två är hela besparingen er»;
  - märket: «+3 648 kr/år»;
  - bytesrutan: «Ni behåller … +3 648 kr/år».
- Mot mains bygge är märket och bytesrutan identiska, och räknaren sa «per år». PR:en bytte bara räknaren, så samma tal står nu med två perioder i samma vy.

**S-2 [KUND], förexisterande: svarsmejlet säger nettot per år.**
- Ämnesraden, `api/inbound-email.mjs:314`: «Er analys: Telia — 3 648 kr/år i möjlig nettobesparing». Kortet, `:341–342`: «Möjlig nettobesparing +3 648 kr/år».
- Avläst med `buildReplySubject` och `replyHtml` på grenen (`m1`). Motprov: ett svar utan byte ger inget tal.
- PR:en rör inte filen. Commitens sökning («kr/år netto», «nettobesparing … kr/år») missar två former: omvänd ordföljd, och etikett och tal på olika rader (regel 8: sök meningen).

**S-3 [KUND], förexisterande: månadsbriefen säger summan av nettona per år, på samma sida som kortet som nu säger «första året».**
- Sidan, avläst i DOM:en (`m2`, 390 px, svaret i preview-briefings form):
  - omslaget (`src/pages/Briefing/index.js:253`): «Potentiell besparing 18 400 kr/år»;
  - raden efter beställning (`:386`): «Potentiell besparing: 18 400 kr/år»;
  - kortet: «18 400 kr netto första året».
- Mejlet:
  - hjältetalet (`api/cron/generate-briefings.mjs:198`): «3 648 kr/år», avläst med `buildHookEmail`;
  - ämnesraden (`:114`): «möjlig besparing … kr/år», läst i koden.
- Talet är `totalSavingPotential`, summan av `estimatedNetSaving` (`lib/briefing-generator.js:136–139`). Omslaget och raden efter beställning står likadant på main.
- Hur många kunder som når briefen i dag är inte mätt, eftersom den bara går till den beviljade premiumkretsen.

**S-4 [KUND], förexisterande: fakturavyn säger nettot per år i två av de block som PR:en säger är rättade.**
- Bunten: varje fakturas kort, `src/pages/TestaFaktura/index.js:1358` (`krPerAr(netSaving)`), säger «−3 648 kr/år» under summeringen «Nettobesparing första året».
  - Avläst i `m2` med två filer och handlarens bytessvar.
  - Summeringen visar också «7 krk» för 7 296 kr. Det står så på main också.
- Licensoptimeringen, `:2650`: «Är ni osäkra — behåll Premium och spara ändå 3 648 kr/år.» står direkt ovanför «Totalt … ca +8 448 kr netto första året».
  - Avläst i `m2`, med nivåbytets fält inlagda i bytessvaret. Fallet är alltså konstruerat.
- Offertgrenen, `:1727`: «≈ +{netSaving} kr/år» under «Möjlig besparing». Läst i koden, inte renderad.

**S-5 [VAKT]: Grinden vaktar inte PR:ens rättelser i fakturavyn och rummet.**
- Fyra sabotage lade tillbaka den gamla formen i PR:ens egna rader:
  - S1: rummets räknare åter «per år»;
  - S2: kedjans arvode åter `krPerAr`;
  - S3: rummets dom åter «kr/år i möjlig nettobesparing»;
  - S4: kedjans netto åter `krPerAr`.
- Var för sig fällde de 0 tester i KM-19. Med alla fyra samtidigt gick hela sviten igenom: 2 785 av 2 785, `# fail 0`, `# cancelled 0`. `claims-audit` gav exit 0.
- Motprovet S5, «Ni behåller 80%» åter på /aktivera, fälls av KM-19 (1 test).
- Formen i KM-19 kräver «nettobesparing» före «kr/år» på samma rad. Bara sonden ser rättelserna, och den körs inte i något arbetsflöde (grep i `.github`).

**S-6 [VAKT]: sonden är grön på fel grund i rummet och för kedjans netto.**
- Sonden ger exit 0 mot PR:ens bygge, medan rummet visar «+3 648 kr/år» (S-1).
- Rummets krav «första året» uppfylls redan av räknarens undertext «20% av första årets besparing». Ordet finns i mains rum (`m2b`), så kravet kan inte fälla.
- S4 ensam («Er nettobesparing första året» följt av «+3 648 kr/år») gav inget fel. S1, S2 och S3 fälldes.

**S-7 [VAKT]: `ops/YTKARTA.md:39` och `:47` listar fortfarande `api/founding-member.mjs`.** Kartan skrivs av `scripts/ytkarta.mjs` och har inte körts om.

## Det som håller (avläst)

- **Sviten på 5b2d223a:** 2 785 av 2 785 godkända, `# fail 0`, `# cancelled 0`, exit 0.
- **Bygget:** `CI=false npm run build`, exit 0.
- **Sonden:** grön mot PR:ens bygge och röd mot mains bygge (22 fel och en slutrad).
- **Där PR:en skrivit «första året» är talet nettot för ett år:**
  - `netSaving = grossSaving − feeOf(grossSaving)` (`api/test-invoice.mjs:2049–2050`);
  - intervallet är ±12 eller ±25 % av nettot (`:2242`);
  - nivåbytets netto räknas med `netOf` (`:2059`);
  - rummets räknare summerar `net_saving` (`lib/lagesregister.js:323`);
  - kedjan säger «Bruttobesparing 4 560 kr/år», «Arvos arvode, en gång −912 kr» och «Er nettobesparing första året +3 648 kr» (sonden);
  - elmotorn säger «ca 28 397 kr första året» (`m3`), och meningen går oförändrad genom `kundensMotivering`. På main stod «kr/år».
- **Påstående 2 och 3:** sonden hittar registrets mening på /intelligence, /aktivera, /bias och /villkor vid 390 och 1600 px. KM-19 fäller «80 %» (S5) och kräver Intelligence-meningen i villkoren.
- **Påstående 4:**
  - `openModal` definieras på main men anropas aldrig (grep).
  - Ingen routad sida nämner «founding», varken på main eller på grenen (`m5`, 10 sidor × 2 bredder).
  - Inloggningsmodalen öppnas, skickar till `request-magic-link` och visar svaret på 9 sidor, likadant på båda byggena. Inga sidfel.
  - Endpointen skickade två mejl och skrev inget till databasen (läst). Utanför testerna och ops nämns den bara i `LandingJuli26`, som inte är routad.
- **Påstående 5:** 16 meningar och 3 bytessteg ger samma utfall på grenen och på main (`m4`). `LOFTEN_UTAN_MEKANISM` är oförändrad, och motprovet stryks på båda.

Skripten, sabotagen och utfallen finns i scratchpadens `lins-pris1b/` (`m/`, `sab/`, `anteckningar.md`). Ett eget instrumentfel är redovisat där: en kopia på basnamn skrev över de andra. Det rättades från de unika kopiorna, och trädet var rent efteråt (`git status --porcelain` gav 0 rader).
