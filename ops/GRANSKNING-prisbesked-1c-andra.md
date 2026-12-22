commits: dfab96c880e740891b77828c6093c12ed93ba463
dom: MERGAS

# Andra blicken på prisbeskedet, del 1c (dfab96c8)

Granskningen gäller `git diff origin/main...dfab96c8` (bas d953ed13). Uppdraget var att hitta var det gröna är osant. Inget är lagat här.

## Domen

**MERGAS.** PR:en har inte infört något [KUND] och inte gjort något vanligare: varje rad den ändrat säger nu ett sant förstaårsnetto, och mains bygge säger «kr/år» på samma ställen (avläst). Påstående 1 är ändå falskt i en yta: analysmejlets ämne säger nettot per år (T-1). Påstående 2 är för brett: skanningen fäller inte den vanligaste formen i fakturavyn (T-3).

- 6 fynd: 3 förexisterande [KUND] (T-1, T-2, T-6) och 3 [VAKT] (T-3, T-4, T-5).

## Fynden

**T-1 [KUND], förexisterande, utanför PR:en (inte infört, inte vanligare): analysmejlets ämne säger nettot per år.**
- `api/send-analysis.mjs:515`: `Du kan spara ${formatKr(net)}/år`, där `net = result.recommendation.netSaving`.
- Avläst genom handlern med Resends anrop fångat (bytessvaret motprov·bredband, nettot 3 648): ämnet blev «Du kan spara 3 648 kr/år på Telia Sverige AB – Arvo». Motprov: samma svar utan byte gav «Din Arvo-analys: Telia Sverige AB».
- Kroppen och PDF:en säger «+3 648 kr» utan period (PDF:ens textlager via pdfjs; motprovet «8 388 kr/år» hittas där).
- Raden är likadan på main. PR:ens sökning gick på nettots namn, och `net` var inte ett av dem (regel 8: sök meningen). Ytan står inte i arbetsordern.

**T-2 [KUND], förexisterande, inte vanligare: lagrade månadsbriefer bär «kr/år netto», och omslaget säger nu «första året» bredvid.**
- Generatorn skrev «Byte från X: Y kr/år netto» och etiketten «nettobesparing/år» fram till 5b2d223a (`git show 822e9d43:lib/briefing-generator.js:86, 89`). Briefer från 1 okt, 1 nov och 1 dec bär alltså den formen i `briefing_reports.insights`.
- `granskaLagradText` släpper båda (`ren: true`, avläst).
- Renderat i grenens bygge med en lagrad insikt i den gamla formen: omslaget «Potentiell besparing 18 400 kr första året», kortet «Byte från Telia: 18 400 kr/år netto» och «18 400 kr nettobesparing/år». Mains bygge säger «kr/år» på alla tre.
- Samma form som S-1 i 1b-domen (räknaren rättad, märket inte), som klassades förexisterande och inte vanligare.
- Om en sådan brief finns och går att läsa i produktion är inte mätt (ingen `DATABASE_URL` här). Länken gäller 30 dygn, så en brief från 1 dec kan läsas till omkring 31 dec.

**T-3 [VAKT]: KM-19:s nettoskanning är blind för den vanligaste formen i fakturavyn, för «per år» och för andra namn.**
- Formen `formatKr(x)}/år` står på 15 rader i `TestaFaktura/index.js`. Enheten «kr» ligger i formateraren, och skanningen kräver «kr/år» i källtexten.
- Sabotage, var för sig, mot `tests/kundmeningar.mjs`:
  - KS2: buntkortet `−{formatKr(netSaving)}/år` fällde 0.
  - KS3: offertgrenen «kr per år» fällde 0.
  - KS4: nivåbytets `tierOptimizationNetSaving` med «kr/år» fällde 0.
  - KS8: `${formatKr(net)} kr/år` i analysmejlet fällde 0.
  - KS9: `${formatKr(result.recommendation.netSaving)}/år` fällde 0.
  - KS11: rummets märke «kr per år» fällde 0, i hela sviten.
- KS2, KS3 och KS4 samtidigt: hela sviten 2 785 av 2 785, `# fail 0`, `# cancelled 0`; `claims-audit` exit 0.
- Motprov: KS1 (buntkortet åter `krPerAr`), KS5 (briefens omslag åter «kr/år») och KS7 (bytesrutan åter «kr/år») fällde 1 test vardera.
- Arbetsordern säger att buntkortet, offertgrenen och nivåbytet «bärs bara av KM-19-skanningen». Mot de formerna bärs de inte.
- Radbrytning (KS6, 0 fällda) är P-7:s form och räknas inte igen.

**T-4 [VAKT]: sondens rumskontroll ser inte bytesrutan.**
- Rutan finns inte i DOM:en förrän raden fälls ut. Sabotage PS2 (bytesrutan åter «+X kr/år», ombyggt paket): sonden gav exit 0.
- Sondens huvud säger att nettotalet «aldrig» står per år «någonstans i vyn». KM-19 fäller den bokstavliga formen (KS7), men inte «per år» eller en formaterare följd av `/år` (T-3).

**T-5 [VAKT], beskrivningen: «briefingens insiktsmejl» är ingen kundyta.** `api/briefing.mjs` skickar mejlet till `ALERT_TO` (`:14`, `:161`). Commiten och arbetsordern räknar det som den trettonde kundytan. Ändringen är ofarlig.

**T-6 [KUND], förexisterande, utanför PR:en: buntsummeringen visar «7 krk».** `TestaFaktura/index.js:1322` skriver `formatKr(Math.round(totalNetSaving / 1000))}k`. Renderat i grenens bygge med två bytessvar: «7 krk Nettobesparing första året» för 7 296 kr. 1b-domen nämnde felet, men det står inte i arbetsordern.

## Det som håller (avläst)

- **Sviten på dfab96c8:** 2 785 av 2 785, `# fail 0`, `# cancelled 0`, exit 0. **Bygget:** `CI=false npm run build`, exit 0.
- **KM-19:s tal:** en kopia av nettoskanningen ger 12 träffar på main och 0 på grenen, som commiten säger. Utan stilborttagningen ger den 11 på main (`generate-briefings.mjs:198` faller bort), så borttagningen behövs. Undantaget för andra årstal slår till en gång på grenen, för listpriset i `inbound-email.mjs:365`, och det är rätt.
- **Commitens sabotage:** svarsmejlets ämne åter «kr/år» fällde 2 tester (KS10), som commiten säger.
- **Sonden:** grön mot grenens bygge och röd mot mains bygge. I mains rum fäller både kravet och nettokontrollen («+3 648 kr/år»). Fakturavyns nettokontroll kan fälla: PS1 (kedjans netto åter `/år`) gav 2 fel. Regexen `3\s?648\s*kr\s*(\/\s*år|per år)` matchar hårt och smalt mellanslag samt «kr / år», och den matchar inte «första året».
- **«Första året» är sant där PR:en skrev det:**
  - Månadsbriefens summa är summan av `lage.params.netSaving` för bytesinsikter (`lib/briefing-generator.js:79–100, 137–139`).
  - `netSaving` är radens `net_saving` (`lib/lagesregister.js:188`), och nettot är brutto minus `feeOf` (`lib/fee.js`).
  - Renderat på grenen: rummets märke och utfällda bytesruta «+3 648 kr första året», briefens omslag och beställningsrad «18 400 kr första året», nivåbytets «spara ändå 3 648 kr första året», buntkortet «−3 648 kr första året».
  - Svarsmejlets ämne och kort samt briefmejlets hjältetal säger «första året» (anropade funktioner).
  - Offertgrenen är läst i koden, inte renderad.
  - Mains bygge och mains funktioner säger «kr/år» på samtliga.
- **Etiketterna «Potentiell besparing» och «Möjlig besparing» över ett netto** visar ett tal som är lägre än bruttot. I de renderade vyerna står inget annat tal med samma namn.
- **Ytkartan:** `node scripts/ytkarta.mjs` ger ingen diff (86 ytor). S-7 är stängd.

Skripten, sabotagen och utfallen finns i scratchpadens `lins-pris1c/` (`m/`, `sab/`, `anteckningar.md`). Varje sabotage återställdes från en egen kopia och jämfördes med `cmp`. `git status --porcelain` var tomt före domfilen.
