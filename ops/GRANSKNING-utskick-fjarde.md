commits: db0d8ca795f0c2397526a05b3482e39572d48267
dom: MERGAS

# Fjärde granskningen av utskicken: lagningen (db0d8ca7)

Prövat: `git diff 34ed3d91 db0d8ca7`, på grenens bygge mot en egen server som tiger, stannar mitt i svaret, bryter eller svarar sent.
Mains bygge och byggarens sabotagebygge var motprov.

**Domen.** Lagningen håller. Ingen text i de nio formulären säger att ett mejl uteblev när bara svaret tappats, och alla nio går att
använda igen efter 45 s. Tidsgränsen kan kasta ett ja (U4-1). Det blockerar inte, men det är en avvägning, och skälen står nedan.

## Fynd

**U4-1 · [VAKT], gränsfall · infört, mycket sällsynt. Söver telefonen webbläsaren innan svaret hunnit fram, kastar tidsgränsen ett ja.**
Kört så: klick, hela webbläsaren stoppad 0,3 s senare, svaret ja kommer efter 1 s, väckt efter 50 s. När sidan vaknar har tiden gått ut.
- grenen: «Något gick fel. Försök igen …» i beställningen, offerten, anmälan, rummet, `/intelligence` (3 av 3) och `/aktivera`;
- main, samma stopp: «Vi har tagit emot er beställning», «Bekräftelse är skickad», «Briefing på väg», «Anmälan mottagen»;
- motprov: 5 s stopp ger rätt besked på grenen (`/intelligence`). Menyn ger rätt besked efter 50 s, 6 av 6 gånger.
Där sidan läser svarets innehåll kan gränsen falla efter att den redan läst status 200. Kört med ett 200 vars innehåll stannar: samma
feltext, fast beställningen är mottagen. Nästa klick ger en beställning till.
*Varför det inte blockerar:* meningen säger inte att något uteblev. Den är densamma som två tidigare granskningar har godkänt när
svaret tappats, och följden är densamma: ett larm till oss för mycket. *Vad som talar emot:* beteendet är nytt, och main sa rätt.
Stoppet måste dessutom komma inom någon sekund efter klicket. Hur snabbt en riktig telefon söver webbläsaren är inte mätt.

**U4-2 · [VAKT] · infört. Sviten prövar ordet `tidsgrans()`, aldrig vad funktionen gör.**
Med `ms = 45` avbryts varje anrop som tar längre än 45 millisekunder. Hela sviten: 2784 av 2784 gröna.
Utan timer och med 12 timmar: UT-01 till UT-06 gröna. Bara sonden ser det, och den ingår inte i Grinden (U2-6).
UT-05 känner också bara de tre gamla formuleringarna. «skickades aldrig» i beställningen, «uteblev.» i anmälan och «Länken skickades
inte» i rummet fällde inget. Motprov: alla sju gamla texterna och en borttagen `signal` (rummet, menyn, `/intelligence`) fälldes.
Arbetsordern säger att UT-05 fäller formen «i alla åtta». Texterna är sju, åtta är antalet anrop.

**U4-3 · [KUND] · förexisterande, inte loggat. Samma osanna form, och samma lås, finns kvar i granskningslägets formulär.**
«Vi meddelar när vi har ett svar» (`submitReviewQueueEmail`, `src/pages/TestaFaktura/index.js`):
- servern tar emot adressen och svaret bryts: «Vi kunde inte spara er adress just nu — det är vårt fel, inte ert.» Lika på main;
- inget svar alls: «Skickar…» för gott, med knappen av. Lika på main.
Meningen gäller en adress, inte ett mejl, men den är U3-1:s form. Commitens rubrik «ett uteblivet svar låser inget formulär» stämmer
alltså för de nio formulären men inte här. Utfallsenkäten står också kvar på «Registrerar ert svar…», både när svaret uteblir och när
det bryts (`/utfall?svar=nej`, filen är orörd mot main). Egen PR.

**U4-4 · [KUND] · förexisterande, inte loggat, synligt i dag. «Vi har noterat ert intresse och hör av oss» är falskt varje gång.**
`/connect`, Visma: sidan frågar aldrig efter någon adress, och `api/waitlist.mjs` svarar 400 «Ogiltig e-postadress» på just det anropet
(kört genom handlern). Sidan läser inte svaret och visar löftet ändå (kört i webbläsaren). Filerna är orörda mot main. Fyndet ligger
utanför PR:ens syfte och går enligt stoppregeln före annat arbete, i en egen PR.

## Prövat utan fynd

- **Inget svar,** alla nio formulär: låst vid 44 s, fel och öppet fält efter 45,5 s, och nästa försök går med den nya adressen. En minut
  senare har den första tidsgränsen inte rört beskedet. **Ett 200 som stannar mitt i:** de fyra som bara läser status säger genast ja.
- **Sidan borta när gränsen faller** (fem formulär): inget sidfel. **Rutan stängd:** formuläret är öppet och går att använda. Tre av fyra
  säger inget om felet, vilket är U3-3 och redan loggat.
- **Avbrutet svar** i de nio: «Något gick fel» överallt. Texterna är begripliga också när Resend säger ett tydligt nej, om än försiktiga.
- **Serverns gränser:** 45 s är över de skrivna 30 s för analysmejlet och anmälan. `send-confirmation` och `request-magic-link` har
  ingen skriven gräns, så de kan bli klara efter att sidan gett upp. Beställningen är 4 kB, så en långsam uppladdning når inte gränsen.
- **Varv 1–3:** sonden grön på grenen. Röd på sabotagebygget (21 kontroller, alla fyra felen syns var för sig) och på main (86).
- **Sviten:** 2784 av 2784, 0 avbrutna.

## Inte prövat

- Riktiga telefoner, Safari och Firefox. Mitt försök att frysa fliken med webbläsarens eget kommando stoppade den aldrig (längsta
  uppehåll 0,2 s) och räknas inte.
