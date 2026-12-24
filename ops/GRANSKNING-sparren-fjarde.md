commits: 49cb580a58ff170448db62f9774890cd012ba118
dom: BLOCKERAR

# Fjärde blicken på PR #100, «Spärren»

**En [KUND] blockerar: J1. Rådet i rummet hjälper inte den kund vars fakturor inte fått något pris, och den meningen är ny i PR:en.**
H1, H2, H3 och H6 är borta. Hela vägen från den elfte analysen till fakturan i rummet håller i en körning.

Mätt med de riktiga handlarna, en lokal Postgres 16, KV i minnet, AI-stegen som stubbar och den byggda sajten i Chromium, vid 390 och
1600 px. Motprovet är origin/main (cb3c726c) i samma uppställning. Sviten: 2797 gröna, 0 fel, 0 avbrutna. Sonden `sparren`: grön.

### J1 [KUND], infört: «Saknas någon här, ladda upp den igen» leder i cirkel när ingen faktura har fått ett pris
- **Kört:** en faktura laddas upp anonymt och går till granskning utan pris (`review_queue`). Kunden loggar in och öppnar rummet. Där står
  «Innan första fakturan» och frågan «Laddade ni upp fakturor innan ni loggade in? Saknas någon här, ladda upp den igen.» Kunden laddar upp
  den igen. Filen får «Klar», och raden finns på kontot (0 prissatta, 1 bevakad). Rummet visar varken fakturan eller leverantören, och rådet
  står kvar. Samma efter omladdning, och samma en andra gång. Tre fakturor i stället för en ger samma sak.
- **Motprov 1:** samma steg med en prissatt faktura visar leverantören direkt.
- **Motprov 2:** två utan pris och sedan en med pris: då syns även de utan pris. Felet gäller alltså bara rum utan en enda prissatt rad.
- **Motprov 3:** main med samma tre rader på kontot ger inget råd alls.
- **Orsak:** rummet visar dörren så länge ingen rad har pris, även när bevakade rader finns. Det felet är äldre och loggat som punkt 6 i
  arbetsordern, med eget bygge direkt efter den här PR:en. Rådet är nytt, och det förutsätter att en uppladdad faktura syns.
- **Hur vanligt:** varje inloggad kund vars alla fakturor på kontot saknar pris. I mätningen 24 sep i `CLAUDE.md` fick 27 av 43 analyser inget
  pris (till stor del eget testmaterial). För en kund med en enda faktura är läget alltså troligt, med tio är det sällsynt.
- **Att veta för lagningen:** ett villkor på antalet bevakade rader räcker inte. När rådet först visas är kontot tomt.

## Prövat och håller

- **Hela vägen (punkt 5):** tio analyser anonymt, den elfte öppnar spärren, länken skickas, en ny flik blir inloggad, första fliken släpper
  spärren med filen kvar, analysen går igenom fast dygnets tio är slut, och fakturan syns i rummet. De tio äldre laddas upp igen: 11 rader,
  och frågan försvinner.
- **H1:** när KV:s räknare kastar säger rummet «Tillfälligt serverfel … Det är vårt fel, inte ert», inloggad och anonym. Fakturasidan säger
  samma sak. Motprov utan fel: «Klar».
- **H2 och H6:** en ny länk mitt i en uppladdning ger 0 omladdningar, skälet till filen som föll står kvar, och 7 av 7 filer i två buntar skickas.
- **H3, gränsen tio:** 10 på kontot och 20 äldre ger 30 rader, och alla 20 äldre syns. Med 9 + 21 och 10 + 25 syns alla 20 som ryms i en bunt.
  Motprov 11 + 20: frågan visas inte, och 19 av 20 syns. Gränsen är rätt satt.
- **G2 utan omladdningen:** Bo loggar in medan Annas rum är öppet. Annas flik behåller Annas namn, adress och kvittorad, och hennes nästa
  uppladdning landar på Annas konto. G7 är borta, med motprov.
- **`/^kv-/`:** servern har fem orsaker. De två som betyder att räknaren inte gick att läsa börjar på `kv-`, de tre andra gör det inte. `kv-fel`
  är kört i båda formerna (läsning och räkning), `kv-saknas` är bara läst.
- **`oppnaSparren` med utgången session:** spärren visas, länken går fram, och efter omladdning går analysen. Ingen slinga.
- **Nätet nere:** svensk förklaring för en fil och för en bunt.

**Egna sabotage:** gränsen 10 → 30, `oppnaSparren` utan `!sessionToken`, `/^kv-/` → `/^kv-saknas/`, `code` borttagen och IP-taket för inloggade.
Fem av fem fällde sviten eller sonden. Det sjätte fällde inget, se V1.

## Loggas, blockerar inte

- **J2 [KUND], förexisterande:** ett rum som öppnats anonymt säger «Logga in för att fortsätta» även efter att kunden loggat in i en annan
  flik. Main säger «aktivera ert konto» i samma läge. En omladdning löser det.
- **J3 [KUND], förexisterande, sällsynt:** «Försök igen i morgon» till den som redan loggat in i en annan flik, i två lägen:
  - Inloggning mitt i en pågående bunt. Bunten kör klart anonymt och faller på taket. Nästa tryck går igenom.
  - Första fliken har en utgången session. Där krävs en omladdning.

  På main faller båda också efter omladdning eller ett nytt tryck, så PR:en gör läget bättre.
- **J4, förbättring:** den som gjort tio analyser utan pris når dygnets tak och inte spärren. Där står «Försök igen i morgon» och
  vidarebefordran, men inte att en inloggning hjälper direkt. Meningen är sann men utelämnar den snabbaste vägen.
- **V1 [VAKT]:** `authEmail` borttaget ur frågans villkor fäller varken sviten eller sonden.

## Inte prövat

Ett riktigt inloggningsmejl, Safari och Firefox, taket för alla på skärmen i den här versionen, och de äldre F-fynden var för sig på skärmen
(F1 och F4 är körda, resten bärs av GK-06..13).
