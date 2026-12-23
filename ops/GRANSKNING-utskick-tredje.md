commits: e8c4b31c23db220757fc1e42d97e69e5cf60656e
dom: BLOCKERAR

# Tredje granskningen av utskicken: lagningen (e8c4b31c)

Prövat: `git diff ddb7b93c e8c4b31c`, i webbläsaren på grenens bygge med mains och den förra versionens byggen som motprov.

**Domen.** U2-1 till U2-5 är borta, prövat med egna körningar. Men U2-2 lagades i två av de tre formulär där PR:en infört
formen: rummets inloggning säger fortfarande att länken inte skickades när bara svaret tappats (U3-1). Det är sällsynt och
följden är liten, men meningen är osann och finns inte på main. En rad text räcker.

## Fynd som blockerar

**U3-1 · [KUND] · infört, sällsynt. Rummets inloggning säger «Vi kunde inte skicka länken just nu» när länken har skickats.**
`src/components/AccountBar.js` rad 89 visar texten vid varje fel, också när svaret tappas på vägen till webbläsaren. Kört på
`/portfolio` med en server som tar emot begäran och sedan bryter:
- grenen och e69bd5c7: servern tog emot 1, skärmen säger «Vi kunde inte skicka länken just nu. Försök igen om en stund.»;
- main, samma avbrott: «Kolla er inkorg — en inloggningslänk är på väg till kund@example.se», som då är sant.
Det är U2-2 i ett syskon. Commiten säger att «feltexten säger bara det vi vet», och menyns inloggning säger redan «Något gick
fel — försök igen» i samma läge. Sviten och sonden prövar bara ett nej (502) här.
*Hur kunden hamnar där:* loggar in i rummet på en telefon som tappar nätet medan servern svarar. Sällsynt, samma grund som
U2-2; frekvensen är inte mätt. *Följden:* nästa försök inom fem minuter svarar «på väg» utan nytt mejl (UT-06), och den
första länken fungerar.
*Samma form ett steg längre in, ännu mer sällsynt:* tappas Resends svar till oss är mejlet taget men `skicka()` svarar falskt.
Kört med den riktiga SDK:n mot en lokal server: mejl mottagna 1, `skicka()` false. Då säger fem texter att mejlet «gick inte att
skicka»: beställningen, offerten, anmälan, `/intelligence` och `/aktivera`. Ta ställning till dem i samma varv.

## Fynd som inte blockerar

**U3-2 · [VAKT], gränsfall · infört, mycket sällsynt. Kommer inget svar går formuläret inte att komma loss.**
Kört med ett anrop som aldrig besvaras, stängt och öppnat: på grenen är fältet låst och knappen av i beställningen,
nedladdningen, anmälan och menyns inloggning. På main öppnas ett tomt formulär, och ett andra försök går. Det är alltså sämre
än main här. Webbläsaren gav inte upp på 900 s, så Vercels tidsgräns avgör: 30 s för analysmejlet i `vercel.json`, ingen skriven
gräns för `send-confirmation` och `request-magic-link` (deras förval är obekräftat). Laddar kunden om försvinner analysen.
Gränsfall, för beteendet ändras. Men frågan som avgör klassen är om kunden läser något osant: «Skickar…» är sant så länge
webbläsaren väntar, och mains tomma formulär sa inget om beställningen som redan var på väg. En tidsgräns på anropet löser det.

**U3-3 · [KUND] · förexisterande, sällsynt. Svaret som kommer medan rutan är stängd når aldrig kunden.**
Beställningen, anmälan och menyn: skicka, stäng, och ett 502 eller en avvisad bekräftelse kommer. När rutan öppnas igen är den
tom, utan ett ord. Samma på main. Nedladdningen visar beskedet på båda. Kräver ett fel och att kunden stänger inom sekunder.

**U3-4 · [KUND] · förexisterande, vanligt. Anmälans knapp sticker ut ur kortet på telefoner.** «Skicka →» slutar vid x = 391
vid 320, 360, 375 och 390 px, på båda byggena. Vid 320 px syns bara början av texten. På grenen går rutan att dra i sidled,
vilket är bättre än main. Sonden mäter sidans bredd och ser inte rutans.

**U3-5 · [VAKT] · infört. UT-05 är grön med U2-1, U2-2, U2-4 och U2-5 tillbaka, och sonden missar två lägen.**
Tolv egna sabotage mot UT och KN. Tre motprov fällde (beställningens lås borta, menyns spärr borta, länkens giltighet rörd).
Nio fällde inget:
- beställningens fält låst på nedladdningens läge; nedladdningen nollställd mitt i; stängknappen tömmer beställningen;
  «Beställningen kom inte fram»; rutan rullar inte; `/intelligence` glömmer nejet; kvittensen nämner en annan adress; anmälans
  fel och menyns nätfel blir «skickat».
Att sviten inte ser skärmen är känt (U2-6). Nytt är att sonden, som ska in i Grinden, släppte igenom två av de nio
(de andra gav röda kontroller; beställningens fält och stängknappen låg i samma bygge och är inte åtskilda):
- nedladdningen nollställd mitt i ger «Vi har skickat analysen till annan@example.se» fast den gick till `kund@`. Sonden skriver
  bara vidare innan rutan stängs, aldrig efter att den öppnats igen;
- menyns nätfel visat som «Vi har skickat en inloggningslänk». Sonden prövar aldrig ett fel i menyn.

## Prövat utan fynd

- **Skärmens ord:** beställningen, nedladdningen och anmälan mot ja, nej, 502, tappat svar, 200 som inte är JSON och 200 utan
  fältet, var och en rakt, med ändrad adress, stängd och öppnad under, och stängd till efteråt (72 fall): ingen osann mening.
  Offerten, menyn, `/intelligence` och `/aktivera` mot samma sex svar: samma utfall.
- **Efter ett fel:** ny adress och nytt försök går med den nya adressen i alla formulär. En dubbel Enter ger ett anrop.
- **Ny analys eller annan faktura medan svaret dröjer går inte:** uppladdningen är borta så snart ett resultat finns, och menyns
  «Se mina besparingar» behåller resultatet.
- **`readOnly`:** fokus stannar i fältet mitt i och efter felet, och hela formuläret går med tangentbordet. Tom adress och «kund»
  stoppas av webbläsaren, «kund@foretag» släpps till servern. Lika på main i nedladdningen och anmälan.
- **Rutorna** vid 320, 390, 667×375 och 1600 px med synliga rullningslister: samma läge som main där kortet får plats (på 8 px
  när). Där det inte får plats nås överkant och underkant. Ett klick på rullningslisten stänger inget. Menyns ruta får plats på
  en liggande telefon.
- **Osamtidig deploy:** en gammal klient mot de nya svaren säger inget osant. En ny klient mot mains anmälan, som svarar utan
  fältet, hade sagt att mejlet inte gick. Det kräver att klienten går ut före servern, och Vercel bygger båda i samma deploy.
  Kopian på GitHub Pages anropar `/api` på sin egen adress och når ingen server (läst i koden, inte kört).
- **När Resend svarar ja** visar varje formulär samma besked som main.
- **Byggarens bevis:** sviten 2784 av 2784, 0 avbrutna. Sonden grön på grenen, röd på e69bd5c7 på just de fem fynden, röd på main.

## Inte prövat

- Safari och Firefox, tangentbordet på en riktig telefon och en webbläsare som fyller i fältet själv.
- Hur ofta svaret tappas eller dröjer i produktion.
