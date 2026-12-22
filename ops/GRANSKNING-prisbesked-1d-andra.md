commits: daeb5b37cd80e9553305f79e03f6c33ca862e489
dom: BLOCKERAR

# Andra blicken på prisbeskedet, del 1d (daeb5b37)

Granskningen gäller `git diff origin/main...daeb5b37` (bas 56c6d964). Uppdraget var att hitta var det gröna är osant. Inget är lagat här.

## Domen

**BLOCKERAR** på U-1: en brief vars insikter undanhålls enligt T-2 säger «Allt håller» och «Inget kräver er uppmärksamhet», där mains sida visar en möjlig besparing på 18 400 kr. De andra fyra påståendena håller.

- 4 fynd: U-1 [KUND], gjort vanligare av PR:en. U-2 [KUND], förexisterande. U-3 och U-4 [VAKT].

## Fynden

**U-1 [KUND], gjort vanligare av PR:en: T-2 byter ett fel periodord mot en falsk dom.**
- Mätt genom den riktiga handlern (`api/briefing.mjs`, bara `lib/db.js` utbytt) och renderat i grenens och mains bygge. Den lagrade insikten har den form generatorn skrev före 5b2d223a. Texterna är desamma i 390 och 1600 px.

| Lagrad brief | Grenen | Main |
|---|---|---|
| Bara den gamla bytesinsikten | «Månadens dom: Allt håller», «Inget kräver er uppmärksamhet», «Ingenting krävde ett drag den här månaden … ni behöver inte göra något» | «Potentiell besparing 18 400 kr första året» och kortet |
| Den gamla insikten och en kostnadsökning | «Potentiell besparing **0 kr** första året», «1 besparingsinsikt» | 18 400 kr, två insikter |
| Den gamla insikten, underlaget redan beställt | omslaget «Potentiell besparing **0 kr** första året», slutkortet «Potentiell besparing: 18 400 kr första året» | 18 400 kr på båda |

- Motprov: samma insikt i dagens form ger 18 400 kr och kortet i grenen.
- Mekanismen: `granskadeInsikter` ger 0 insikter och summan `null`. `briefingLage` läser det som `lugn`, alltså som att vi inte fann något. Undanhållet och tomt är samma svar till sidan.
- Generatorn skickar ingen brief utan insikter (`generate-briefings.mjs`, `insightCount === 0` hoppas över), och prislarmets brief bär alltid en. Det lugna omslaget på en månadsbrief nås därför bara när något undanhållits. Mejlet som ledde dit sa «möjlig besparing 18 400 kr/år» och «Ett av era avtal är värt en titt».
- Vägen fanns på main för andra förbjudna former. PR:en lägger till den form som varje bytesinsikt från före 22 dec bär.
- **Räckvidden i dag är troligen noll.** `bevilja-premium.yml` har 0 körningar (Actions-API:t), och bara det skriptet sätter `premium_beviljad_at`. Då har ingen månadsbrief gått ut sedan premiumgrinden. Obekräftat: skriptet kan ha körts utanför Actions, och tabellen är inte läst (ingen `DATABASE_URL` här).
- Varför det ändå blockerar: regeln räknar en mekanism i diffen som «vanligare». Dessutom blir sidan sämre än mains i de tre fall där ändringen får effekt. Utan den nya raden i `granskaLagradText` visar sidan mains text, alltså T-2 som det stod.

**U-2 [KUND], förexisterande, utanför PR:en: en brief med bara en kostnadsökning visar «0 kr».**
- Omslaget säger «Potentiell besparing 0 kr första året» och «1 besparingsinsikt», och kortet säger «9 kr % högre kostnad» (procenttalet får enheten kr). Det är lika på main och grenen.
- Generatorn skriver sådana briefer i dag. Felet står inte i arbetsordern. LA-K1 gäller prislarmen.

**U-3 [VAKT]: inget prövar vad kunden ser efter T-2 eller T-6.**
- T-2-testet kräver att insikten undanhålls, inte vad sidan säger då. Därför var U-1 grönt.
- Sonden renderar varken `/briefing` eller buntsummeringen. Den är grön också mot mains bygge, fast dess huvud säger att mains bygge ska ge röda kontroller.
- Testets insikt bär båda formerna. Tas den ena halvan av mönstret bort (KS17, KS18) fäller det 0.

**U-4 [VAKT]: KM-19 släpper fortfarande former av nettot per år.**
- KS8 (`savingRange.high` med «kr/år»), KS9 (`{formatKr(netSaving)}</b>/år`), KS14 (`adjNetSaving` med `/år`), KS11 («om året») och KS12 («varje år») fällde 0 var för sig.
- KS8, KS9, KS14 och buntsumman med «kr k» samtidigt: hela sviten 2 786 av 2 786, `# fail 0`, `# cancelled 0`. `claims-audit` fällde buntsumman (÷1000) men inte de andra tre.
- PR:ens påstående 4 nämner inte de formerna och är sant som det står.

## Det som håller (avläst)

- **Sviten på daeb5b37:** 2 786 av 2 786, `# fail 0`, `# cancelled 0`, exit 0. **Bygget:** `CI=false npm run build`, exit 0. `claims-audit`, `price-audit`, `sifferrevisor` och `bedomningskrav`: exit 0. Ytkartan ger ingen diff.
- **Påstående 1:** ämnet genom handlern med Resends anrop fångat är «Du kan spara 3 648 kr första året på Telia Sverige AB – Arvo». Main säger «3 648 kr/år». Motprov: utan byte bär ämnet inget tal.
- **Påstående 2, undanhållandet:** formen fälls, dagens form står kvar, och modellens text filtreras inte (KS16 och KS20 fällde 1 var; KS19, summan, fällde KM-16). I dörrens och prospektets producenter (`domain-intel`, `business-intel`, `score-leads`, `listprisankare`) förekommer inte ordet «netto» i koden, så inget sant faller i dag. Mönstret saknar ordgräns och fäller också «kr/år nettoomsättning», men ingen producent skriver det.
- **Påstående 3:** två bytesfakturor renderade i 320, 390 och 1600 px: «7 296 kr». Också 248 640 kr och 2 469 120 kr ryms i rutan (två rader i 390 px), utan sidspill.
- **Påstående 4:** formerna PR:en nämner fällde 1 test var: ämnet (KS1), buntkortet `}/år` (KS2), offertgrenen (KS3), nivåbytet (KS4), «krk» (KS5), rummets märke och bytesruta med «kr per år» (KS6, KS7) och `} / år` med hårt mellanslag (KS10).
- **Påstående 5:** bytesrutan åter «kr/år» i ett ombyggt paket gav rött i båda bredderna. Utan klicket på raden blir sonden röd («Ni behåller» saknas), så kontrollen kan inte bli grön av en hopfälld rad.
- **Nettot per år någon annanstans:** jag fann inget i de routade kundytorna, mejlen eller PDF:en. Genomsökningen gick på nettots alla namn i koden. Rummet och fakturavyn är dessutom renderade. «Möjlig årlig besparing» i fakturavyn gäller tillståndspliktiga kategorier, där arvodet är 0 och talet är bruttot (`api/test-invoice.mjs:2051`). `src/pages/ArvoScore` bär formen men är inte routad.

Skripten, sabotagen och utfallen finns i scratchpadens `lins-pris1d/` (`skript/`, `sab/`, `anteckningar.md`). Varje sabotage återställdes från en egen kopia och jämfördes med `cmp`. `git status --porcelain` var tomt före domfilen.
