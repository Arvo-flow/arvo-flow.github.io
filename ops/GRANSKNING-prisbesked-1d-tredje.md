commits: cbfec62d2bb8b77038ce7a3b395eed49db0ac0e2
dom: MERGAS

# Tredje blicken på prisbeskedet, del 1d (cbfec62d)

Granskningen gäller `git diff origin/main...cbfec62d` (bas 56c6d964). Uppdraget var att hitta var det gröna är osant. Inget är lagat här. U-1 till U-4 från andra blicken räknas inte igen.

## Domen

**MERGAS**: strykningen är fullständig, `/briefing` svarar som main i alla prövade fall, och de fyra återstående ändringarna håller. Inget nytt [KUND]. Två [VAKT], båda om arbetsordern och sviten.

## Fynden

**V-1 [VAKT], beskrivning: arbetsorderns U-1 täcker ett av tre fall.**
- Raden säger att `granskadeInsikter` ger «0 insikter och `null` i summa när något undanhålls», och att `briefingLage` läser det som `lugn`. Det gäller bara när allt undanhålls.
- Mätt genom handlern med en förbjuden och en tillåten insikt: `insightCount` 1, summa `null`. Renderat i 390 px säger omslaget «Potentiell besparing 0 kr första året» ovanför ett kort på 18 400 kr. Det är lika på main och grenen, alltså förexisterande och utanför PR:en.
- Följden: bygger man briefens PR efter raden, med ett läge bara för noll insikter, står «0 kr» kvar. Andra blickens tabell bär alla tre fallen, raden gör det inte.

**V-2 [VAKT]: inget i sviten hindrar att T-2 kommer tillbaka före sitt läge.**
- Sabotage: T-2-mönstret åter i `granskaLagradText` ger 2 785 av 2 785, `# fail 0`, `# cancelled 0`. Ordningen «läget först, formen sedan» bärs alltså bara av arbetsordern. Roten är densamma som i U-3.
- Arbetsorderns U-3 tappar en del av andra blickens fynd: sonden är grön mot mains bygge (mätt igen, exit 0), fast dess huvud säger att mains bygge ska ge röda kontroller.

## Det som håller (avläst)

- **Sviten på cbfec62d:** 2 785 av 2 785, `# fail 0`, `# cancelled 0`. Talet i commiten stämmer. **Bygget:** exit 0. `claims-audit`, `price-audit`, `sifferrevisor`, `bedomningskrav`, `hemlighetsvakt`, `pastaendevakt`, `prissattningsgrad`, `scopvakt` och commitkravet mot PR:ens intervall: exit 0. Ytkartan ger ingen diff.
- **Strykningen:** `git diff origin/main cbfec62d` är tom för `lib/`, `api/briefing.mjs` och `src/pages/Briefing`. Ingen kod, test eller kommentar nämner T-2 om briefer (övriga T-2 i trädet är licenstaket, PR #88). Arbetsordern säger att T-2 är struken och hör till briefens egen PR. Bara den äldre commiten daeb5b37 påstår att den är byggd.
- **`/briefing` genom den riktiga handlern, `lib/db.js` utbytt:** U-1:s tre fall ger 18 400 kr och 1, 2 respektive 1 insikt, byte för byte som main. Motprov: samma skript mot daeb5b37 ger `null` och 0, 1 och 0. Åtta fall till (GET och POST) skiljer sig bara i `takenAt`.
- **`/briefing` renderad** i 390 och 1600 px, sex fall: texten är identisk med mains bygge.
- **Ämnet:** genom handlern «Du kan spara 3 648 kr första året på Telia Sverige AB – Arvo», main «3 648 kr/år». Utan byte bär ämnet inget tal.
- **Buntsumman:** renderad i 320, 390 och 1600 px «7 296 kr», main «7 krk». Också 248 640 och 2 469 120 kr ryms, utan sidspill.
- **KM-19, ett sabotage per ändring i hela sviten:** ämnet, utvecklarverktyget, buntsumman med «k», buntetiketten «/år», nivåbytet «kr per år» och buntkortet «/år» fällde 1 test var. Motprovet utan sabotage gav 0.
- **Sonden:** grön på grenens bygge. Bytesrutan åter «kr/år» i ett ombyggt paket gav rött i båda bredderna.
- **Commitmeddelandet:** syskonlistan (briefing, prospect, generate-prospect, reveal) är hela mängden anropare i `api/`, och de fem sabotagen fällde som det står. `bevilja-premium.yml` har 0 körningar (Actions-API:t, avläst igen); databasen är inte läst.
- **Ingen PR är öppen än.** PR-texten får inte ta över daeb5b37:s påstående om äldre briefer.

Skripten, sabotagen och utfallen finns i scratchpadens `lins-pris1d3/`.
