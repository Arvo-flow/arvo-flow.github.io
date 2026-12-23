commits: e69bd5c76dd0067fced4282ca2658c07767cb33e
dom: BLOCKERAR

# Andra granskningen av utskicken: lagningen (e69bd5c7)

Prövat: `git diff f6b1ddc4 e69bd5c7` och hela PR:en mot bb636c51. Varje körning i webbläsaren och genom handlarna är gjord på båda
träden, med mains bygge och mains källkod som motprov.

**Domen.** Lagningen håller för de fall den byggdes för: U1-1, U1-2, U1-3, U1-4, U1-7, U1-8 och U1-9 är borta, prövat med egna
körningar. Men det nya formuläret för «Beställ underlaget» har två nya lägen där skärmen säger något falskt (U2-1 och U2-2). Båda är
sällsynta, båda är införda, och regeln är att ett infört [KUND] blockerar. De ligger i samma funktion och är små att laga.

## Fynd som blockerar

**U2-1 · [KUND] · infört, sällsynt. Adressen går att ändra medan beställningen skickas, och kvittensen talar då om fel adress.**
`submitModalEmail` (`src/pages/TestaFaktura/index.js`) skickar adressen som gällde vid klicket, men fältet är öppet hela vägen, och
kvittensen läser `modalEmail` när svaret kommit. Kört på grenens bygge med ett svar som tar 0,9 s:
- klick med `fel@example.se`, fältet ändrat till `ratt@example.se`, bekräftelsen avvisad: «Bekräftelsen gick inte att skicka till
  ratt@example.se.» Servern fick bara `fel@example.se`;
- klick med `kund@exmple.se`, rättat till `kund@example.se`, svar ja: «Vi har tagit emot er beställning … En av grundarna hör av
  sig till er.» Beställningen och analysen gick till den felstavade adressen, och skärmen visar ingen adress alls.
På main går fältet inte att ändra vid den tidpunkten (samma körning: «låst eller borta»), och meningen med adressen finns inte.
Anmälan har samma form: «Anmälan mottagen · ratt@example.se … gick inte att skicka». Där visar även main den ändrade adressen.
Rummets inloggning låser redan sitt fält medan den skickar (`disabled={busy}` i `AccountBar.js`).

**U2-2 · [KUND] · infört, sällsynt. «Vi kunde inte ta emot beställningen» sägs också när beställningen togs emot.**
Texten visas vid varje fel i anropet, även när svaret tappas på vägen. Kört med en server som tar emot och sedan bryter: skärmen
säger «Vi kunde inte ta emot beställningen. Försök igen om en stund.», och nästa klick ger en andra beställning (servern tog emot
2). På main ger samma avbrott också två, men ingen text. Det är samma fall som U1-8, som commiten lagar för inloggningen med
motiveringen «tappas Resends svar på vägen kan mejlet ha kommit fram». Ett svar 200 som inte är JSON ger samma text; på main gav
det kvittensen. Nedladdningen och offerten säger «Något gick fel», som är sant i båda fallen.

## Fynd som inte blockerar

**U2-3 · [KUND] · förexisterande mot main. Två av anmälans tre formulär säger inget när kundens mejl avvisas.**
`/intelligence` och `/aktivera` anropar samma handler och läser inte `bekraftelseSkickad`. Kört med `false`: «Anmälan mottagen …»
utan ett ord om mejlet, på grenen och på main. Texten som visas är sann, för larmet har gått. Men på f6b1ddc4 visade de ett fel, och
lagningen (500 blev 200) följdes bara till fakturavyn. Påståendet «kunden får veta när det inte gick» stämmer alltså inte där.
Arbetsordern nämner det inte. Lagas lättast i samma varv.

**U2-4 · [KUND] · förexisterande. På en liggande telefon hamnar beställningens feltext utanför skärmen.**
`ModalOverlay` rullar inte. Vid 667 × 375 ligger «Vi kunde inte ta emot beställningen» på y = 383, under kanten, och går inte att nå.
Kunden ser då samma tystnad som på main. Vid 320 × 568 syns första raden. Grindens «läs den här» går att klicka i alla fyra storlekar
som prövats, så grinden fastnar inte.

**U2-5 · [KUND] · förexisterande. Nedladdningen har U2-1:s form redan på main.** Adressen ändrad mitt i: «Vi har skickat analysen till
ratt@example.se», fast den gick till `fel@example.se`. Samma på båda byggena.

**U2-6 · [VAKT] · infört. Sviten är grön med U1-1 och U1-4 tillbaka.** 18 egna sabotage lades in samtidigt, och hela sviten gav 0
fällda. Bland dem:
- analysmejlet avgör åter beskedet (`await sendAnalysisMail` inne i `try`), och grinden stängs tyst vid ett fel;
- svarskoden läses inte i beställningen, så ett 502 blir «Vi har tagit emot er beställning»; samma i analysmejlet och anmälan;
- «mottagen» visar formuläret igen; feltexterna i beställningen, grinden, nedladdningen och anmälan borttagna; anmälans två texter
  ombytta, rubriken alltid «Briefing på väg».
UT-05 letar enskilda rader i källtexten och ser inte vad som händer runt dem, fast kommentaren säger «aldrig ur analysmejlets».
Sonden fäller de fem jag byggde och körde där (28 röda), men den ingår varken i sviten eller i Grinden.

**U2-7 · [VAKT] · infört. UT-06 och KN-01 kan vara gröna med felet tillbaka.**
- `expires_at = NOW()` i omärkningen dödar länken i mejlet (U1-8), men UT-06 frågar bara om raden finns. Femminutersfönstret borta ur
  spärren fäller inte heller.
- `z-index: 1` på lagret vid hover ger tom knapp igen (365 → 0 ljusa pixlar i sonden), och KN-01 är grön.
- UT-02 ser inte ett kastat svar på samma rad (`emailSent = true; await skicka(…)` i `api/generate-prospect.mjs`). Menyns
  inloggning får säga «skickat» vid nätavbrott utan att UT-05 fäller.
Motprov: larmet, kvittona, `isolation: auto`, `void skicka(` och kontoradens nätfel fälldes av UT-02, UT-04, UT-05 och KN-01.

**U2-8 · [VAKT] · infört. «Varje grön knapp på sajten blev tom under pekaren» är för brett.** Menyns knapp har sin text i ett eget
element och syntes på main (351 ljusa pixlar i vila, 344 under pekaren). Påståendet står i arbetsordern, `tests/knapp.mjs` och
`tests/run.mjs`. De andra knapparna som mättes på main (utfallet, Connect, resultatet) blev tomma.

## Prövat utan fynd

- **Formulären:** dubbelklick ger ett anrop (beställning, grind). Fel, ny adress och nytt klick går med den nya adressen. Faller
  analysmejlet tyst efter «mottagen» utlovar varken modalen eller beställningens mejl den. Stänga och öppna mitt i skickandet ger två
  beställningar på båda byggena.
- **Grinden:** nej, ny adress, ja stänger den. `arvo_gate_passed` sätts inte av ett fel, och räknarna är lika på båda byggena.
- **Anmälan:** raden skrivs före larmet, så ett 502 lämnar en rad per försök. Utan `RESEND_API_KEY` kraschar modulen vid laddning
  på båda träden.
- **Inloggningen:** länken i ett mejl vars svar tappades släpps in av `api/validate-magic.mjs`. En rad från den gamla koden spärrar i
  högst fem minuter. Faller omärkningen i databasen svarar nästa försök «på väg» utan mejl, som på main.
- **När Resend svarar ja** ger inloggning, offert, anmälan, beställning, analys och påminnelser samma status och samma mottagare som
  main. Offertens och anmälans larm går före kvittot, som beskrivet.
- **Talen:** 25 utskick (11 `kravSkickat`, 14 `skicka`) och sex svar som kastas, räknade för hand.
- **Knappen:** text och lager syns i vila, under pekaren och med fokus på fem sidor (1200 och 390 px) och resultatsidan (1200 px), som
  länk och som knapp.
- **Sviten** 2784 av 2784, 0 avbrutna. **Sonden** grön på grenen.

## Inte prövat

- Verkliga svarstider och hastighetsgränser hos Resend, alltså hur ofta U2-1 och U2-2 inträffar.
- Safari och Firefox. Avstängt läge på knappen är bara läst i koden.
