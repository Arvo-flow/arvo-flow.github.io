commits: 706edbb02b84367f97bbfbb96af5d72088057254
dom: BLOCKERAR

# Andra blicken på prisbeskedet (706edbb0, F2.1)

Granskningen gäller 706edbb0 mot `origin/main` (514619f9). Uppdraget var att hitta var det gröna är osant. Inget är lagat här.

## Domen

**BLOCKERAR.** Ytorna säger nu samma sak om arvodet, men PR:ens nya spärrformer ligger i `LOFTEN_UTAN_MEKANISM`. Samma lista filtrerar modellens text innan kunden läser den, så sanna meningar om leverantörer stryks ur fakturavyn och analysmejlet (Q-1). Main stryker dem inte.

- 6 fynd: 1 [KUND] infört av PR:en (Q-1), 1 [VAKT] (Q-2) och 4 förexisterande [KUND] utanför PR:en (Q-3 till Q-6).
- Första blickens P-1, P-3, P-4 och P-6 är lagade genom strykning. P-2 är lagad på startsidan. Resten av P-2 står i Q-6.

## Fynden

**Q-1 [KUND], infört av PR:en: spärren stryker sanna meningar ur modelltexten.**
- `kundensMotivering` och `kundensSteg` stryker varje mening som matchar `LOFTEN_UTAN_MEKANISM` (`lib/kundmeningar.js:54`, `:70`). De körs vid modellens utgång (`recommend.js:2128`), i analysmejlet och dess PDF (`send-analysis.mjs:284`, `:436`) och i aktiveringsmejlet (`activate-intelligence.mjs:147`).
- PR:ens två nya former är skrivna mot Arvos eget arvode men träffar också meningar om leverantörer. Mätt med `m4-motivering.mjs`: fyra sanna meningar ströks alla på PR:en och ingen på main. Motprovsmeningen står kvar på båda.
  - «Zettle tar ingen fast avgift, bara 1,85 % per transaktion.» stryks.
  - «Fakturan ligger 12 % över era kontrakterade priser.» stryks. Kvar står «Det tyder på en prishöjning.», utan sin grund.
  - «Efter genomfört byte betalar ni 5 400 kr/år i stället för 22 000 kr/år.» stryks, och motiveringen blir `null`.
  - «Lunar Business har inga fasta avgifter.» stryks.
- Mejlvägen är avläst: `htmlEmail` med motiveringen «Efter genomfört byte …» skickar ett mejl utan meningen.
- 387294df ströks två av fyra av dessa meningar. 706edbb0:s former («ingen fast avgift», «kontrakterad\w* (besparing|priser)») lade till de två andra.
- `kundensSteg` stryker också «först när det nya avtalet börjat gälla» och «första faktura från den nya leverantören» (`m1-sanna.mjs`). Bytesstegen visas inte i någon routad yta (avläst), så bara motiveringen når kunden.
- Hur ofta det händer i produktion är inte mätt. Loggraden `[kundmening] strök` (`recommend.js:2130`) kan mäta det.
- Klassen följer prejudikatet från 24 sep: «filtret strök sanna överbetalningsmeningar» var [KUND] (KM-12).

**Q-2 [VAKT]: spärren och sonden känner bara ordföljden.**
- Sabotage gjordes med en kopia och `count == 1`:
  - Villkorens sammanfattning åter med «Vi tar ingen fast avgift.»: KM-19 fäller (1).
  - Startsidan åter med «av kontrakterad besparing»: KM-05 fäller (1).
  - Fakturavyns grind med «Inga avgifter.»: 0 fällda.
  - /bias med «Vi tjänar bara pengar när du sparar.»: 0 fällda.
- Det finns en verklig förekomst i en skannad fil: `api/founding-member.mjs:44` «ingen success-fee, inga avgifter» passerar (se Q-5).
- Sondens `GAMLA` bär samma literaler. Den är alltså blind för samma varianter på sina tre sidor. Det är en slutsats ur koden och inte kört.

**Q-3 [KUND], förexisterande, utanför PR:en: fakturavyn visar arvodet som ett årligt belopp.**
- «Hur vi räknar» visar «Arvos arvode −X kr/år» (`TestaFaktura:213`, `krPerAr`). Registret säger att arvodet är en engångsavgift.
- Raden ser likadan ut på main.
- Rummets «Ni behåller +X kr/år» står nu bredvid PR:ens «20 % av första årets besparing». Talet och enheten är desamma som på main.

**Q-4 [KUND], förexisterande: /bias säger «Ett erbjudande. Inga val, inga krångel.» och nämner bara arvodet.**
- «1 995» finns inte i `Bias/index.js` (grep). Det enda som antyder en prenumeration är «Ingår i prenumerationen».
- Startsidan säger «två lager». Rubriken på /bias står som på main.

**Q-5 [KUND], förexisterande: founding member-mejlet lovar «Tjänsten helt gratis de första 6 månaderna — ingen success-fee, inga avgifter».**
- `Nav.openModal` har ingen anropare (grep). Ingen väg i gränssnittet når mejlet, men endpointen tar emot vilket POST som helst.

**Q-6 [KUND], förexisterande: resten av P-2 står kvar i villkoren.**
- §3.1 säger «realiserad besparing — den skillnad som faktiskt uppstår». §1.2 och startsidans FAQ-svar 4 räknar på skillnaden mellan avtalen.
- Samma ord stod på main. PR:en bytte bara subjektet från «Tjänsten» till «Besparingsarvodet».
- Kodsidan är P-5, som redan är loggad.
- Utanför prisbeskedet men i samma kategorier: `recommend.js:1916` lovar «Arvo gör en kostnadsfri manuell genomgång», och /bias säger «Ingår i prenumerationen» om försäkring och leasing. Båda står som på main.

## Det som håller (avläst)

- Sviten på 706edbb0: 2 783 tester, 2 783 godkända, `# fail 0`, `# cancelled 0`, exit 0.
- Bygget går igenom (`CI=false npm run build`, exit 0).
- Sonden är grön mot PR:ens bygge. Mot mains bygge är den röd med 35 fel och exit 1.
- `claims-audit` och `pastaendevakt` är gröna.
- Inga prisbeskedsformer bryts över radbrytningar i de filer KM-05 skannar (`m3-flerrad.mjs`, 0 träffar).
- Mejlet och PDF:en läser `PRISBESKED.arvodeKort`, och spegeln är lika registret (KM-19, KM-07).
- P-1 är struken och KM-19 fäller om den kommer tillbaka. P-3 och P-4 är strukna. P-6: «Hur vi räknar» finns i fakturavyn (`TestaFaktura:2041`).
- Prissektionen ryms vid 390 och 1600 px, och inget klipps (skärmbilder).
- «1 995 kr/mån och avtalas separat» i §3.1 stämmer med premiumgrinden: en av grundarna hör av sig (`LOFTEN.intelligenceAnmalan`).

Skript, utfall och skärmbilder finns i scratchpadens `lins-pris2/`.
