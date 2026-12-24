// tests/bevakat-kort.mjs — "BEVAKAT — INTE PRISSATT": rätt skäl, noll siffror.
//
// BAKGRUNDEN (skarpt rum 2026-08-14): en kund läste, om sina Slack- och Salesforce-fakturor:
//   "Leverantörens publika listpris finns bara i radsumma 3 991 kr ≠ fakturatotal 382 kr
//    (avvikelse 3 609 kr). Att räkna om till en svensk besparing via dagskurs vore en gissning…"
//
// Två fel i en mening, båda strukturella:
//   1. Grenen fyrade på LEVERANTÖRSNAMNET (INTL_SAAS matchar Slack/Salesforce) och plockade sedan
//      split(':')[1] ur ett triage_reason som tillhörde balanskravets radsummekontroll. Vi angav
//      alltså FEL SKÄL för vår tystnad — det verkliga var att fakturans egna tal inte gick ihop.
//   2. Interna mätvärden hamnade i kundytan. Funktionens egen kommentar lovar "NOLL siffror
//      (sifferrevisorns tystnad orörd)" — och sifferrevisorn granskar recommend(), inte den här
//      vägen. Invarianten var bruten utan att någon vakt märkte det.
//
// Disciplinen är hela produkten här: vi säger "vi prissätter inte" och måste kunna säga VARFÖR,
// sant och utan tal. En tystnad med fel motivering är sämre än ingen motivering.
//
// VAKTENS PREMISS (Verifieringsplikten p.5):
//   FÅNGAR: att ett bevakat kort bär ett belopp/tal, och att valutakortet väljs på annan grund
//           än ett valutaskäl — prövat genom att faktiskt ANROPA watchedCard med de rader som
//           fällde oss i produktion.
//   BLIND:  vakten prövar de reason-koder vi känner till. En helt ny kod som ingen tänkt på får
//           fallback-kortet, och att DEN texten är rätt för det nya fallet kan ingen svit veta.
//           Den skyddar mot fel skäl och mot siffror, inte mot ett skäl vi aldrig föreställt oss.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { watchedCard, delaRummet, BRANCH_ANCHOR_UNIT, underlagForRad } from '../api/invoice-history.mjs';
import { tystnadsbesked, TYSTNADSSKAL, SKAL } from '../lib/tystnadsskal.js';
import { isAudited } from '../lib/revision-gate.js';
import { granskaLagradText } from '../lib/kundmeningar.js';

// Alla textfält ett kort kan visa för kunden.
const text = (k) => [k.kind, k.headline, k.detail, k.action].filter(Boolean).join(' | ');
// Siffror som är BELOPP eller mätvärden. Enstaka ord som "36 marknadskällor" hör inte hemma här
// heller — den här ytan ska vara helt talfri, så vi förbjuder varje siffergrupp.
const SIFFRA = /\d/;

describe('BEVAKAT-KORT · rätt skäl, noll siffror', () => {
  test('BK-01 · balansfelet ger balans-skäl, inte valuta (produktionsfallet)', () => {
    // Exakt raden som nådde kunden: internationell leverantör MEN ett balansskäl.
    const k = watchedCard({
      normalized_supplier: 'Slack Technologies',
      route: 'review_queue',
      triage_reason: 'radsumma 3 991 kr ≠ fakturatotal 382 kr (avvikelse 3 609 kr)',
    });
    assert.doesNotMatch(text(k), /valuta|dagskurs/i,
      'ett balansfel får aldrig förklaras som ett valutaproblem');
    assert.match(text(k), /går inte ihop|stämmer inte/i,
      'kunden ska få veta det VERKLIGA skälet: fakturans tal möts inte');
  });

  test('BK-02 · inget bevakat kort bär en siffra', () => {
    const fall = [
      { normalized_supplier: 'Slack Technologies', triage_reason: 'radsumma 3 991 kr ≠ fakturatotal 382 kr (avvikelse 3 609 kr)' },
      { normalized_supplier: 'Salesforce.com',     triage_reason: 'foreign_currency:USD' },
      { normalized_supplier: 'Binero Group AB',    triage_reason: 'no_benchmark' },
      { normalized_supplier: 'Fortnox AB',         triage_reason: 'review_queue' },
      { normalized_supplier: 'Ellevio AB',         triage_reason: 'natavgift' },
      { normalized_supplier: 'Okänd AB',           triage_reason: 'credit_note' },
      { normalized_supplier: 'Okänd AB',           triage_reason: 'implausible_amounts' },
      { normalized_supplier: 'Okänd AB',           triage_reason: 'sanity_check_failed' },
      // Den farligaste formen: ett skäl som SJÄLVT bär tal och kan splittras in i copyn.
      { normalized_supplier: 'Zoom',               triage_reason: 'foreign_currency:1 234,56 kr' },
    ];
    const brott = [];
    for (const f of fall) {
      const t = text(watchedCard({ route: 'review_queue', ...f }));
      if (SIFFRA.test(t)) brott.push(`${f.triage_reason} → "${t}"`);
    }
    assert.deepEqual(brott, [],
      `Bevakat-kort bär siffror — ytan lovar noll tal och sifferrevisorn granskar inte den här vägen:\n  ${brott.join('\n  ')}`);
  });

  test('BK-03 · valutakortet skriver ingen valutakod och ingen felsträng', () => {
    // Korten grupperas per slag, så en kod ur den första raden hade stått även för de andra (N5, femte blicken på PR #100).
    const kort = ['foreign_currency:usd', 'foreign_currency:DKK', 'foreign_currency:radsumma 3 991 kr']
      .map((triage_reason) => watchedCard({ normalized_supplier: 'Zoom', route: 'review_queue', triage_reason }));
    for (const k of kort) {
      assert.match(text(k), /utländsk valuta/);
      assert.doesNotMatch(text(k), /\bUSD\b|\bDKK\b|radsumma|SaaS|listpris/i);
      assert.equal(text(k), text(kort[0]), 'samma slag ska ha samma text, vilken valuta fakturan än är i');
    }
  });

  test('BK-04 · namnet ensamt räcker inte för att påstå valutaproblem', () => {
    // En internationell leverantör med ett skäl som inte handlar om valuta ska INTE få
    // valutakortet. Namnet får välja etikett när skälet redan är valuta — aldrig annars.
    const k = watchedCard({ normalized_supplier: 'Atlassian', route: 'review_queue', triage_reason: 'no_benchmark' });
    assert.doesNotMatch(text(k), /dagskurs/i,
      'INTL_SAAS-namnet får inte ensamt avgöra vad vi påstår om fakturan');
  });

  test('BK-06 · en teknisk kod förklaras aldrig som ett marknadsproblem (Fortnox-fallet)', () => {
    // Skarpt läge 2026-08-15: Fortnox-fakturan bar `fingerprint_mismatch` — VÅR leverantörs-
    // kontroll sa emot VÅR kategorisering. Kunden fick läsa "utan verifierat golv att prissätta
    // mot". Fakturan blev inte klassad utan FELklassad, golvet finns (loneadmin = real-public),
    // och samma PDF prissattes auto från en annan adress. Tre påståenden, noll sanna.
    const k = watchedCard({ normalized_supplier: 'Fortnox AB', route: 'review_queue',
      triage_reason: 'fingerprint_mismatch' });
    assert.doesNotMatch(text(k), /verifierat golv|marknadsreferens|prisnivå/i,
      'ett fel i VÅRA kontroller får aldrig förklaras som en lucka i marknadsdatan');
    assert.match(text(k), /oense|emot varandra|överens/i,
      'kunden ska få veta det sanna skälet — att vi stoppade när vi inte var överens med oss själva');
  });

  test('BK-07 · reservkortet säger att vi inte är säkra nog, och aldrig att skälet är hemligt', () => {
    // Vaktens deklarerade blindfläck blev verklig: en kod ingen tänkt på fick fallback-kortets substantiella förklaring och
    // den var fel. Sedan stod «Skälet är tekniskt, och vi översätter det hellre inte», också när skälet var känt (N2).
    // Kvittot och sektionen lovar att skälet står här, så kortet måste bära ett.
    for (const kod of ['nagot_helt_nytt', 'schema_drift_v9', 'okand_kod_2027', 'el_data_missing', 'price_anomaly', 'sanity_check_failed',
      'Leverantörsnamn saknas', 'Konfidenspoäng saknas i extraktionen — kontrollen kunde inte utföras', null]) {
      const t = text(watchedCard({ normalized_supplier: 'Okänt AB', route: 'review_queue', triage_reason: kod }));
      assert.doesNotMatch(t, /verifierat golv|marknadsreferens|utländsk valuta|reglerad|splittrad marknad|kreditering/i,
        `reservkortet gissar ett skäl för '${kod}' — det är exakt formen som gav en osanning i kundyta`);
      assert.doesNotMatch(t, /tekniskt|översätter|hellre inte/i, `${kod}: rummet lovar att skälet står här`);
      assert.match(t, /inte säkra nog på underlaget/, `${kod}`);
    }
  });

  test('BK-05 · nätavgiften bär sitt eget, sanna skäl', () => {
    const k = watchedCard({ normalized_supplier: 'Ellevio AB', route: 'unsupported', triage_reason: 'natavgift' });
    assert.match(text(k), /reglerad|monopol|nät/i,
      'Ellevio-fallet: kunden ska förstå att nätavgiften inte går att byta — det är vårt vassaste tysta beslut');
  });
  // ── TYSTNADEN SÄGER VARFÖR (grundarbeslut 2026-09-16) ──────────────────────────────────────
  test('BK-08 · en offertprissatt kategori får registrets besked, inte löftet om ett golv', async () => {
    // Här stod «Under bevakning — vi prissätter så snart ett verifierat golv finns». För
    // larm-bevakning kommer det golvet ALDRIG att finnas — priset sätts i offert. Ett kundlöfte
    // utan mekanik är regel 9 brutet, och det stod i rummet varje gång en sådan faktura lästes.
    // (Fixturen var larm-bevakning tills granskningens F1 flyttade den till OKLART — prisboken
    //  bär verifierade SEK-listpriser för just den kategorin. Ett test vars fixtur byter klass
    //  under fötterna slutar pröva det det heter.)
    const k = watchedCard({ supplier: 'Företagshälsan Väst AB', category: 'foretagshalsovard',
      triage_reason: 'no_benchmark', route: 'unsupported' });
    assert.equal(k.kind, 'Offertprissatt');
    assert.match(k.detail, /sätts i offert/);
    assert.ok(!/vi bevakar avtalsslutet|förbereder (det exakta )?motbudet/i.test(`${k.detail} ${k.action}`),
      'löftet om en bevakning vi inte har får inte stå i kortet');
    assert.ok(!/prissätter så snart|verifierat golv finns/.test(`${k.headline} ${k.detail} ${k.action}`),
      'löftet om ett framtida golv får inte stå kvar där golvet aldrig kan finnas');
    // Noll tal, precis som varje annat bevakat kort (BK-01..07).
    // ⚠️ EN AVVÄGNING, INTE EN UPPLUCKRING. BK-01 förbjuder VARJE siffra på reason-koderna och
    //  står orörd — den finns mot att interna mätvärden läcker ut (Slack-fallet: «radsumma 3 991 kr
    //  ≠ fakturatotal 382 kr»). Registrets åtgärd säger «60 och 30 dagar», vilket inte är ett
    //  mätvärde om kundens faktura utan vår EGEN utskicksplan, hämtad ur send-reminders. Att förbjuda
    //  den vore att vakta ordet i stället för påståendet (SK-08:s läxa) och tvinga kopian mot
    //  vaghet — precis det vi lagar. Men gränsen pinnas: 60 och 30 är de ENDA tal som får stå här.
    const utanPlanen = `${k.headline} ${k.detail} ${k.action}`.replace(/\b(60|30)\b/g, '');
    assert.ok(!/\d/.test(utanPlanen), `inga andra tal än utskicksplanen: ${utanPlanen}`);
    assert.ok(!/(kr|%|kronor)\b/i.test(`${k.detail} ${k.action}`), 'aldrig ett belopp i kundytan');
  });

  test('BK-09 · saas-crm säger utländsk valuta — aldrig offertprissatt', async () => {
    // Pipedrive/HubSpot/Zoho publicerar sina priser. «Offertprissatt» vore en osanning kunden
    // motbevisar på tio sekunder.
    const k = watchedCard({ supplier: 'Pipedrive', category: 'saas-crm',
      triage_reason: 'no_benchmark', route: 'unsupported' });
    assert.match(k.kind, /utländsk valuta/);
    assert.ok(!/offert/i.test(`${k.kind} ${k.detail}`));
  });

  test('BK-10 · en kategori UTAN deklaration behåller det gamla, försiktiga kortet', async () => {
    // «Vi prissätter så snart ett verifierat golv finns» stod här och kallades sant. BK-14 mäter att det inte var det.
    // Motprovet är hela poängen — utan det kunde registret svälja varje kategori och BK-08 vore
    // grön av att allt ser likadant ut.
    const k = watchedCard({ supplier: 'Billogram', category: 'faktura-tjanst',
      triage_reason: 'no_benchmark', route: 'unsupported' });
    assert.equal(k.kind, 'Ej prissatt kategori');
    assert.equal(k.action, 'Ingen åtgärd behövs.');
  });

  test('BK-11 · volume_data_required NÅR registret — mätt mot produktionen, inte antaget', async () => {
    // ⚠️ GRANSKNINGENS F2, BEKRÄFTAD MOT PRODUKTIONSDATABASEN 2026-09-17. Grenen läste bara
    // `no_benchmark`, som sätts ENBART inuti `if (!catDef)` — alltså när kategorin SAKNAS i
    // prisboken. Alla deklarerade kategorier FINNS där, så registret var monterat på en signal
    // produktionen aldrig sänder. Sonden mätte: sex triagade rader i de nitton tysta
    // kategorierna, ALLA med `volume_data_required`, och 0 av 6 nådde grenen.
    //
    // De fyra kategorierna nedan är de som FAKTISKT ligger i produktionen med det skälet.
    for (const kategori of ['transport-frakt', 'utrustningsleasing', 'serverhosting', 'städ-rengöring']) {
      const k = watchedCard({ supplier: 'Leverantör AB', category: kategori,
        triage_reason: 'volume_data_required', route: 'review_queue' });
      assert.equal(k.kind, 'Volymstyrt pris', `${kategori} ska nå registret`);
    }
    // Motprov: en kategori UTAN deklaration får fortfarande det försiktiga kortet — grenen får
    // inte svälja allt bara för att den vidgades.
    const okand = watchedCard({ supplier: 'X AB', category: 'mobil',
      triage_reason: 'volume_data_required', route: 'review_queue' });
    assert.equal(okand.kind, 'Ej prissatt kategori');
  });

  test('BK-12 · ⚖️ försäkring får ALDRIG ett bevakningskort — juridisk karantän', async () => {
    // GRUNDARBESLUT 2026-09-17: Arvo saknar regulatoriskt tillstånd att hantera eller förmedla
    // försäkringar. Ett kort som lovar bevakning eller motbud vore inte ett premiumfel utan ett
    // lagbrott. Prövas här på KORTET, inte bara i registret — kunden läser kortet.
    for (const kategori of ['forsakring-foretag', 'forsakring-ansvar']) {
      const k = watchedCard({ supplier: 'Länsförsäkringar AB', category: kategori,
        triage_reason: 'no_benchmark', route: 'unsupported' });
      // ⚠️ RUBRIKEN LÄSES UR REGISTRET, inte skriven av hand. Testet pinnade förut strängen
      //  «Kräver särskilt tillstånd» och föll när grundaren bytte kopian till «Utanför mandatet» —
      //  ett test som bär en KOPIA av kopian fäller på rätt beteende, och blir avstängt.
      assert.equal(k.kind, tystnadsbesked(kategori).rubrik, kategori);
      const hela = `${k.headline} ${k.detail} ${k.action}`;
      // Varje löftesverb måste vara negerat — förbjud påståendet, aldrig ordet (SK-08).
      for (const v of ['bevakar', 'hör av oss', 'förbereder', 'förhandlar']) {
        assert.ok(!new RegExp(`vi ${v}(?![^.;,]*\\binte\\b)`, 'i').test(hela),
          `${kategori} bär ett obekräftat «vi ${v}»: ${hela}`);
      }
      assert.ok(!/motbud|omförhandling|60 och 30 dagar/i.test(hela),
        `${kategori} lovar en bevakning vi inte får utföra`);
      assert.match(hela, /tillstånd/i);
    }
    // Motprov: en LAGLIG offertkategori ska fortfarande få sitt bevakningsbesked, annars vore
    // karantänen bara ett sätt att tysta allt.
    const laglig = watchedCard({ supplier: 'Securitas', category: 'it-support',
      triage_reason: 'no_benchmark', route: 'unsupported' });
    assert.equal(laglig.kind, tystnadsbesked('it-support').rubrik);
    // ⚠️ HÄR STOD /60 och 30 dagar/. Löftet är borttaget (grundarens Q2): det var backat i
    //  datalagret men inte i gränssnittet, och en uppmaning utan väg är en återvändsgränd.
    //  Motprovet prövar nu att det LAGLIGA kortet bär sitt eget besked — och att det inte
    //  smugit tillbaka en uppmaning kunden inte kan följa.
    assert.equal(laglig.action, null, 'bevakningsklasserna bär ingen åtgärd förrän gränssnittet finns');
    assert.match(laglig.detail, /sätts i offert/);
  });

  test('BK-13 · ⚖️ INGEN väg runt karantänen — hela matrisen, inte ett stickprov', async () => {
    // ⚠️ DETTA FYND VAR MITT EGET, OCH DET VAR STRUKTURELLT. Karantänen låg först INNE i
    // `no_benchmark`-grenen — ett fall bland tolv i en if/else-kedja. Mätt 2026-09-18 med
    // femton verkliga svenska försäkringsbolag × elva triage-skäl × två rutter:
    //
    //     600 av 720 kombinationer UNDSLAPP karantänen.
    //
    // Flera av dem lovade dessutom något: «En människa läser om fakturan och vi återkommer med
    // rätt jämförelse» på en försäkringsfaktura är ordagrant lagbrottet. BK-12 var grön hela
    // tiden — den prövade ETT skäl (`no_benchmark`), alltså precis det enda som fungerade.
    //
    // Läxan: ett stickprov på en regulatorisk gräns är inget bevis. Testet sveper därför HELA
    // korsprodukten, och listan av skäl HÄRLEDS ur produktionskoden i stället för att skrivas av.
    const { readFileSync } = await import('node:fs');
    const kalla = readFileSync(new URL('../api/test-invoice.mjs', import.meta.url), 'utf8');
    const SKAL_I_PRODUKTION = [...new Set([...kalla.matchAll(/reason: '([a-z_]+)'/g)].map((m) => m[1]))];
    assert.ok(SKAL_I_PRODUKTION.length >= 8,
      `bara ${SKAL_I_PRODUKTION.length} triage-skäl hittade i api/test-invoice.mjs — härledningen mäter tomhet`);

    const BOLAG = ['Länsförsäkringar AB', 'Trygg-Hansa Försäkring AB', 'If Skadeförsäkring AB',
      'Folksam ömsesidig sakförsäkring', 'Moderna Försäkringar', 'Svedea AB', 'Gjensidige Försäkring',
      'Protector Forsikring ASA', 'ICA Försäkring AB', 'Anticimex Försäkringar AB'];
    const KATEGORIER = Object.keys(TYSTNADSSKAL).filter((k) => TYSTNADSSKAL[k].skal === SKAL.TILLSTAND_KRAVS);
    assert.ok(KATEGORIER.length >= 2, 'motprov: karantänen måste ha invånare');

    const lackor = [];
    for (const kategori of KATEGORIER) {
      const vantat = tystnadsbesked(kategori).rubrik;
      for (const supplier of BOLAG) {
        for (const triage_reason of [...SKAL_I_PRODUKTION, null]) {
          for (const route of ['unsupported', 'review_queue']) {
            const k = watchedCard({ supplier, normalized_supplier: supplier.toLowerCase(),
              category: kategori, triage_reason, route });
            if (k.kind !== vantat) lackor.push(`${kategori} · ${supplier} · ${triage_reason} · ${route} → ${k.kind}`);
          }
        }
      }
    }
    assert.deepEqual(lackor.slice(0, 5), [],
      `${lackor.length} kombinationer undslapp karantänen — regulatorisk gräns bruten`);

    // MOTPROVET: en icke-försäkringskategori måste fortfarande få sitt vanliga kort, annars har
    // förkontrollen svalt hela kedjan och testet är grönt av att allt ser likadant ut.
    const laglig = watchedCard({ supplier: 'Nordic IT Support AB', category: 'it-support',
      triage_reason: 'no_benchmark', route: 'unsupported' });
    assert.equal(laglig.kind, tystnadsbesked('it-support').rubrik);
    const elnat = watchedCard({ supplier: 'Ellevio AB', category: 'el', triage_reason: 'natavgift', route: 'unsupported' });
    assert.equal(elnat.kind, 'Reglerad nätkostnad', 'nätavgiften har ett eget skäl och ett eget kort');
    // ⚠️ DET BÄRANDE MOTPROVET, och mitt första saknade det: förkontrollen får ENBART gälla den juridiska klassen.
    // Vidgas den till «alla med ett besked» (`if (karantan)`) tar den över också där SKÄLET är mer precist: en kreditnota
    // från en it-leverantör är en kreditnota, inte «Offertprissatt».
    const kredit = watchedCard({ supplier: 'Nordic IT Support AB', category: 'it-support', triage_reason: 'credit_note', route: 'unsupported' });
    assert.equal(kredit.kind, 'Kreditnota', 'förkontrollen får inte åsidosätta ett mer precist skäl för icke-juridiska klasser');
  });

  test('BK-14 · inget kort lovar en återkomst, en läsning, en bevakning eller ett larm som ingen kod gör', async () => {
    // ⚠️ MÄTT 2026-09-18, grundarens fråga 3. Nio skältyper bar «En människa läser om fakturan
    // och vi återkommer» på 17 kategorier var. `notifyReviewQueue` larmar OSS, aldrig kunden —
    // det finns ingen kod som hör av sig. «En människa läser» stod kvar som
    // sant till 23 dec 2026: larmet studsar (mätt 29 sep), så ingen kod får en människa att läsa fakturan.
    const { readFileSync } = await import('node:fs');
    const kalla = readFileSync(new URL('../api/test-invoice.mjs', import.meta.url), 'utf8');
    const SKAL_I_PROD = [...new Set([...kalla.matchAll(/reason: '([a-z_]+)'/g)].map((m) => m[1]))];
    assert.ok(SKAL_I_PROD.length >= 8, 'härledningen mäter tomhet');

    const LOFTE = /återkommer|människa|uppsikt|under bevakning|vi bevakar|larmar|så (bygger|jämför) vi/i;
    const brott = [];
    for (const reason of [...SKAL_I_PROD, null]) {
      for (const category of [...Object.keys(TYSTNADSSKAL), 'mobil', 'el', null]) {
        const k = watchedCard({ supplier: 'Leverantör AB', category, triage_reason: reason, route: 'review_queue' });
        const hela = `${k.headline} ${k.detail} ${k.action ?? ''}`;
        if (LOFTE.test(hela) || !granskaLagradText(hela).ren) brott.push(`${category} · ${reason} → ${k.action}`);
      }
    }
    assert.deepEqual(brott.slice(0, 5), [], `${brott.length} kort lovar något ingen kod gör`);
    // Kvittot efter uppladdningen står ovanför korten och hänvisar till dem (N4, femte blicken på PR #100).
    const kvitton = [...readFileSync(new URL('../src/pages/Portfolio/index.js', import.meta.url), 'utf8').matchAll(/setUploadNote\('([^']+)'\)/g)].map((m) => m[1]);
    assert.ok(kvitton.some((k) => k.includes('Skälet står på varje faktura här i rummet.')), kvitton.join(' | '));
    assert.deepEqual(kvitton.filter((k) => LOFTE.test(k)), []);

    // ⚠️ RÄTTAT 2026-12-23. Här krävdes att «vi prissätter så snart ett verifierat golv finns» stod kvar, med skälet att
    // prisunderlaget byggs vid läsning. Men en stoppad rad når aldrig prissättningen: delaRummet delar på den LAGRADE
    // domen. Bredband har ett verifierat golv i dag, och raden förblir stoppad tills fakturan skickas in igen.
    for (const route of ['unsupported', 'review_queue']) {
      const { triagerade, prissatta } = delaRummet([{ supplier: 'Tele2', category: 'bredband', route, triage_reason: 'no_benchmark' }]);
      assert.deepEqual([triagerade.length, prissatta.length], [1, 0], route);
      const k = watchedCard({ supplier: 'X AB', category: 'bankavgifter', triage_reason: 'no_benchmark', route });
      assert.doesNotMatch(`${k.headline} ${k.detail} ${k.action ?? ''}`, /så snart/, route);
    }
    assert.equal(delaRummet([{ supplier: 'Tele2', category: 'bredband', route: 'auto', triage_reason: null }]).prissatta.length, 1, 'motprov: en rad som inte stoppats prissätts');
  });

  test('BK-16 · samma skäl ger samma kort, vad leverantören än heter', () => {
    // Femte blicken på PR #100 (N1, N6): namnlistor valde kort före skälet. «Elnätet går inte att byta» stod på en
    // elhandelsfaktura och på en skyltfirma, och «Kontorsgiganten.se» kallades webbhotell.
    const NAMN = ['Vattenfall Försäljning AB', 'E.ON Energilösningar AB', 'Ellevio AB', 'Göteborg Energi Nät AB', 'Neonskyltar i Malmö AB',
      'Kontorsgiganten.se', 'Binero Group AB', 'Loopia AB', 'GleSYS AB', 'If Skadeförsäkring AB', 'HubSpot, Inc.', 'Atlassian', 'Nätavgift AB'];
    const SKALEN = ['natavgift', 'el_data_missing', 'insurance', 'out_of_scope', 'no_benchmark', 'volume_data_required', 'credit_note', 'implausible_amounts',
      'foreign_currency:DKK', 'fingerprint_mismatch', 'categorization_conflict', 'price_anomaly', 'sanity_check_failed', 'Ring1: radsumma 1 kr ≠ fakturatotal 2 kr', null];
    const brott = []; let provade = 0;
    for (const triage_reason of SKALEN) for (const category of [null, 'el', 'serverhosting', 'saas-crm']) for (const route of ['unsupported', 'review_queue']) {
      const mall = text(watchedCard({ supplier: 'Leverantör AB', category, triage_reason, route }));
      for (const supplier of NAMN) {
        provade += 1;
        const t = text(watchedCard({ supplier, normalized_supplier: supplier, category, triage_reason, route }));
        if (t !== mall) brott.push(`${supplier} · ${category} · ${triage_reason} · ${route} → ${t.slice(0, 60)}`);
      }
    }
    assert.ok(provade >= 1500, `bara ${provade} fall prövade`);
    assert.deepEqual(brott.slice(0, 5), [], `${brott.length} av ${provade} kort valdes på namnet`);
  });

  test('BK-17 · de skäl pipelinen sätter får sitt eget kort: nätavgift, försäkring utan kategori och el utan förbrukning', () => {
    const kind = (o) => watchedCard({ category: null, ...o }).kind;
    assert.equal(kind({ supplier: 'Göteborg Energi Nät AB', category: 'el', route: 'unsupported', triage_reason: 'natavgift' }), 'Reglerad nätkostnad');
    // Ordagrant: kortet säger vad som gäller nätet, aldrig vad vi gjort åt det (N4, «Vi har sagt upp avtalet åt er» gick igenom).
    assert.equal(watchedCard({ category: 'el', route: 'unsupported', triage_reason: 'natavgift' }).headline, 'Elnätet går inte att byta');
    // Extraktionen stoppar en försäkringsfaktura före kategoriseringen, så raden har ingen kategori att läsa.
    for (const triage_reason of ['insurance', 'Försäkringsfaktura', 'foretagsforsakring']) {
      assert.equal(kind({ supplier: 'If Skadeförsäkring AB', route: 'unsupported', triage_reason }), tystnadsbesked('forsakring-foretag').rubrik, triage_reason);
    }
    const el = watchedCard({ supplier: 'Vattenfall Försäljning AB', category: 'el', route: 'review_queue', triage_reason: 'el_data_missing' });
    assert.doesNotMatch(text(el), /elnät|monopol|går inte att byta|ingen åtgärd/i, 'elhandeln går att byta');
    // Extraktionen får skriva en egen kod när fakturan ligger utanför det vi prissätter. Vägen säger vad det gäller.
    assert.equal(kind({ supplier: 'Advokatbyrån AB', route: 'unsupported', triage_reason: 'legal_services' }), 'Ej prissatt kategori');
  });

  test('BK-18 · varje korts text är låst ordagrant', () => {
    // Sjätte blicken på PR #100 (P4) skrev sju falska meningar i korten, och 0 av 2799 tester föll. En mening kan vara falsk på
    // fler sätt än ett mönster känner, så texten jämförs hel. Den som ändrar ett kort ändrar det här också, med avsikt.
    const KORTEN = [
      ['foreign_currency_eur', 'Utländsk valuta', 'Fakturan är i utländsk valuta — vi gissar aldrig kursen',
        'Att räkna om beloppet till kronor utan en kurs vi kan stå för vore en gissning, så vi sätter ingen siffra.', 'Ingen åtgärd behövs.'],
      ['Ring1: radsumma 3 991 kr ≠ fakturatotal 382 kr', 'Talen går inte ihop', 'Talen vi läste går inte ihop — vi prissätter inte på ett osäkert underlag',
        'Raderna vi läste summerar inte till totalbeloppet vi läste. Innan vi vet vilket tal som gäller sätter vi ingen siffra alls — en jämförelse mot fel underlag är värre än ingen jämförelse.', null],
      ...['fingerprint_mismatch', 'categorization_conflict'].map((r) => [r, 'Våra kontroller sa emot varandra', 'Vi blev inte överens med oss själva om vad fakturan är',
        'Två av våra kontroller gav olika svar om vilken sorts kostnad det här är. Vi prissätter aldrig när våra egna kontroller är oense — att jämföra mot fel marknad är värre än att vänta.', null]),
      ['credit_note', 'Kreditnota', 'En kreditfaktura — ingen kostnad att prissätta',
        'Posten är en kreditering, inte en löpande utgift. Vi räknar den aldrig som en kostnad.', 'Ingen åtgärd — vi noterade den och går vidare.'],
      ['implausible_amounts', 'Beloppskontroll', 'Beloppen bär ett troligt format-/valutafel',
        'Talen ser inte rimliga ut för en svensk SME — vi prissätter aldrig på en faktura vi misstänker är feltolkad.', null],
      ['natavgift', 'Reglerad nätkostnad', 'Elnätet går inte att byta',
        'Elnätsavgiften är en reglerad monopolkostnad utan marknad att byta till. Att lova en besparing vore oärligt.', 'Ingen åtgärd behövs.'],
      ['no_benchmark', 'Ej prissatt kategori', 'Mottagen — men utan verifierat golv att prissätta mot',
        'Vi har läst fakturan. Vi sätter ingen siffra förrän vi har en verifierad marknadsreferens — aldrig en gissning.', 'Ingen åtgärd behövs.'],
      ...['sanity_check_failed', 'price_anomaly', 'el_data_missing', 'Confidence 0.20 under tröskel 0.7'].map((r) => [r, 'Osäkert underlag', 'Mottagen — men vi stoppade prissättningen',
        'Vi har läst fakturan men är inte säkra nog på underlaget för att sätta en siffra på den.', null]),
    ];
    for (const [triage_reason, ...vantat] of KORTEN) {
      const k = watchedCard({ supplier: 'Exempel AB', category: 'mobil', route: 'review_queue', triage_reason });
      assert.deepEqual([k.kind, k.headline, k.detail, k.action], vantat, triage_reason);
    }
    // Korten per kategori (lib/tystnadsskal.js), Q6: «Er premie ser normal ut» i försäkringskortet fällde noll tester.
    const PER_KATEGORI = [
      ['forsakring-foretag', 'Utanför mandatet', 'Försäkringar hanteras inte av Arvo',
        'Försäkringsdistribution kräver tillstånd från Finansinspektionen. Arvo har inget i dag, och lämnar därför varken bedömning, jämförelse eller bevakning i den här kategorin.', 'Ligger hos er försäkringsförmedlare.'],
      ['transport-frakt', 'Volymstyrt pris', 'Priset styrs av volym — inte av hur många ni är',
        'Kostnaden här styrs av volym och specifikation, inte av antalet anställda. Ett golv per anställd vore ett tal utan innebörd, så vi sätter inget.', null],
      ['skrivarleasing', 'Offertprissatt', 'Här finns inget listpris att mäta mot — och det är själva beskedet',
        'Priset i den här kategorin sätts i offert, inte på en publik prislista. Vi lovar därför aldrig ett byte här, och vi sätter ingen siffra vi inte kan belägga.', null],
      ['saas-crm', 'Publikt pris — i utländsk valuta', 'Leverantörerna publicerar sina priser, men inte i kronor',
        'Ett SEK-belopp räknat ur en utländsk prislista via dagskurs är ingen verifierad siffra, och vi visar den inte. Kursen rör sig, och ni skulle inte kunna räkna hem talet.', null],
    ];
    for (const [category, ...vantat] of PER_KATEGORI) {
      const k = watchedCard({ supplier: 'Exempel AB', category, route: 'review_queue', triage_reason: 'volume_data_required' });
      assert.deepEqual([k.kind, k.headline, k.detail, k.action ?? null], vantat, category);
    }
    const lasta = new Set(PER_KATEGORI.map(([c]) => tystnadsbesked(c).skal));
    assert.deepEqual([...new Set(Object.keys(TYSTNADSSKAL).map((c) => tystnadsbesked(c)?.skal))].filter((s) => s && !lasta.has(s)), [], 'ett skäl utan låst text');
  });

  test('BK-15 · Q4: en TYST kategori får aldrig ett prisunderlag — pillret kan inte säga «Rätt prissatt»', async () => {
    // ⚠️ MÄTT: `saas-crm` är tyst MEN har ett branschankare, alltså kunde den få ett
    // prisunderlag. Pillerkedjan väljer underlaget FÖRE tystnaden, så pillret hade sagt «Rätt
    // prissatt» medan rutan under förklarar varför vi inte prissätter. Två ytor, samma rad,
    // motsatt besked (regel 5).
    //
    // Roten var inte pillret utan att underlaget byggdes alls: revisionsgrinden har redan tystat
    // kategorin i recommend(), och att rummet ändå räknar fram en jämförelse är två sanningar om
    // samma fråga (regel 1). Prövas på KEDJAN, inte på en flagga.
    // ⚠️ TESTET BYGGDE FÖRST SIN EGEN KOPIA av grinden och var därför grönt medan
    // produktionens gren var sönderslagen — sabotaget «riv grinden» fällde NOLL. Det är
    // «mekanismen prövad, matningen aldrig», i testet som skulle vakta just den sjukdomen.
    // Nu anropas PRODUKTIONENS funktion.
    const ankare = { p25: 1800, median: 2400, source: 'estimated' };
    const bygg = (kat) => underlagForRad({ category: kat, annual_cost: 120000, seat_count: 50 }, ankare, null, null);

    const tystaMedAnkare = Object.keys(TYSTNADSSKAL).filter((k) => BRANCH_ANCHOR_UNIT?.[k]);
    assert.ok(tystaMedAnkare.length > 0,
      'motprov: minst en tyst kategori MÅSTE ha ett ankare, annars vaktar BK-15 ett omöjligt fall');
    for (const kat of tystaMedAnkare) {
      assert.equal(bygg(kat), null, `${kat} är tyst och får inte få ett prisunderlag`);
    }
    // Och åt andra hållet: en TALANDE kategori ska fortfarande få sitt underlag.
    assert.ok(bygg('saas-productivity'), 'grinden får inte tysta de kategorier som talar');
  });

});
