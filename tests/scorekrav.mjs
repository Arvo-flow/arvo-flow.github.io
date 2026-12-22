// tests/scorekrav.mjs — ETT SCORE SOM MOTSÄGER SITT EGET BEVIS SKA INTE KUNNA UPPSTÅ.
//
// BAKGRUNDEN (grundarens skärmdump 2026-08-19): en Microsoft-rad visade Arvo Score 92 och
// etiketten RÄTT PRISSATT — direkt ovanför sitt eget underlag, som sa "Ni ligger 184 % över det
// billigaste priset som går att köpa över disk". Frågan var enkel och förödande: hur kan man ha
// ett avtal 184 % över marknadspris och ändå få 92?
//
// MÄTT UR HANS EGEN RAD (scripts/probe-score-underlag.mjs, mot produktionsdatabasen):
//   scorens golv  = getBenchmark p25 184 680 kr (source 'real', n=24) × 10 platser = 1 846 800 kr
//   bevisets golv = getPublicListBenchmark p25 1 606 kr × 10 platser              =    16 060 kr
//   → ratio 0,02 → score 96      respektive      ratio 2,84 → score 15
// 184 680 kr är en TOTALSUMMA — vad hela bolag betalar per år, ur invoice_datapoints. Scoren
// behandlade den som ett styckpris och multiplicerade den med antalet licenser. Golvet blev 115
// gånger för högt, kvoten nära noll, och talet fastnade i taket oavsett vad kunden betalade.
// Sonden hittade 3 rader där scoren motsäger sitt underlag och 9 där lagrat ≠ omräknat.
//
// DET ÄR ANKARKORTETS BUGG ETT LAGER NED. Den 15 augusti konstaterades att ankaret läste
// getBenchmark (som riktigt föredrar livedata, och livedatan är totalsummor) och byttes till
// getPublicListBenchmark. Ingen frågade om SCOREN gick samma väg. Den gjorde det.
//
// VAKTENS PREMISS (Verifieringsplikten p.5), skriven före mekanismen:
//   FÅNGAR: (a) att scoren räknas mot ett annat golv än det beviset visar, (b) att ett högt score
//           kan stå bredvid ett underlag som säger "över golvet", (c) att kurvan ändras så att
//           riktningen bryts (dyrare ska aldrig ge högre tal), och (d) att rummet börjar läsa ett
//           andra, fruset tal igen. Prövas genom att ANROPA funktionerna, inte läsa källtext.
//   BLIND:  vakten vet inte om GOLVET är rätt produkt för kundens licensnivå. En E3-kund mätt mot
//           Business Standards golv får ett formellt korrekt men sakligt missvisande avstånd —
//           och nu även ett lågt score på den grunden. Den luckan är uttalad sedan
//           tests/prisunderlag.mjs skrevs, den är INTE stängd här, och den är den mest sannolika
//           källan till nästa falska larm åt andra hållet.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { byggPrisunderlag, scoreUrUnderlag } from '../lib/prisunderlag.js';
import { radScore as supplierDiagScore, radLage } from '../lib/lagesregister.js';
import { radMotivering } from '../src/lib/rumstext.js';

// Lägesregistret (2026-09-23): motiveringen räknas inte längre i en funktion — läget kommer från
// api-lagret (radLage) och ytan slår upp texten (radMotivering). Testerna kör HELA kedjan, så de
// prövar det kunden faktiskt läser, inte en modell av det.
const buildReasoning = (a) => radMotivering({ ...a, lage: radLage(a) });

const ROT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ANKARE = {
  p25: 1606, median: 1927, unitLabel: 'per användare/år',
  lastVerified: '2026-08-05', referensProdukt: 'Microsoft 365 Business Standard',
};

describe('SCOREKRAV · talet och dess bevis kan inte säga emot varandra', () => {
  test('SK-01 · grundarens rad: 45 600 kr på 10 platser ger 15, aldrig 92', () => {
    const u = byggPrisunderlag({ annualCost: 45600, seats: 10, ankare: ANKARE });
    assert.equal(u.perEnhet, 4560);
    assert.equal(u.avstandPct, 184, 'beviset säger +184 %');
    assert.equal(scoreUrUnderlag(u), 15, 'ett avtal 184 % över golvet får inte se friskt ut');
  });

  test('SK-02 · ett score ≥ 80 kan ALDRIG stå bredvid ett underlag som säger över golvet', () => {
    // Invarianten kunden läser. Prövas över hela spannet, inte på ett lyckat exempel.
    for (let perManad = 60; perManad <= 900; perManad += 10) {
      const u = byggPrisunderlag({ annualCost: perManad * 12 * 10, seats: 10, ankare: ANKARE });
      const s = scoreUrUnderlag(u);
      if (s >= 80) {
        assert.ok(u.avstandPct <= 15,
          `score ${s} vid ${u.avstandPct} % över golvet — talet motsäger sitt eget bevis`);
      }
      if (u.avstandPct > 15) {
        assert.ok(s < 80, `+${u.avstandPct} % över golvet gav score ${s}`);
      }
    }
  });

  test('SK-03 · dyrare ger aldrig högre tal (riktningen kan inte vändas)', () => {
    let forra = Infinity;
    for (let perManad = 60; perManad <= 900; perManad += 5) {
      const s = scoreUrUnderlag(byggPrisunderlag({ annualCost: perManad * 12 * 10, seats: 10, ankare: ANKARE }));
      assert.ok(s <= forra, `score steg (${forra} → ${s}) när priset gick upp`);
      forra = s;
    }
  });

  test('SK-04 · golvet är ett STYCKPRIS — en totalsumma får aldrig nå formeln', () => {
    // Det var hela felet: 184 680 kr (en total ur invoice_datapoints) användes som styckpris och
    // multiplicerades med platserna. Underlaget räknar per enhet, så en total kan bara komma in
    // via ankaret — och då blir avståndet djupt negativt, vilket ÄR den signaturen.
    const totalSomAnkare = { ...ANKARE, p25: 184680, median: 184680 };
    const u = byggPrisunderlag({ annualCost: 45600, seats: 10, ankare: totalSomAnkare });
    assert.equal(scoreUrUnderlag(u), 96, 'en total som golv pinnar talet i taket — signaturen på felet');
    assert.ok(u.avstandPct < -90,
      'ett golv 100× över kundens styckpris är inte ett styckpris; avståndet avslöjar det');
  });

  test('SK-05 · rummet läser det HÄRLEDDA talet, aldrig ett andra fruset', () => {
    // Två producenter av samma sanning är det som skapade motsägelsen: vilket tal kunden fick
    // berodde på vilken kod som råkade köra. health_score står kvar i databasen som historik men
    // får inte vinna i rummet.
    const rad = { arvoScore: 15, health_score: 92, should_switch: false, net_saving: null, annual_cost: 45600 };
    assert.equal(supplierDiagScore(rad), 15, 'det härledda talet gäller — aldrig det frusna');

    const utanHarlett = { arvoScore: null, health_score: 92, should_switch: false, net_saving: null, annual_cost: 45600 };
    assert.equal(supplierDiagScore(utanHarlett), null,
      'utan underlag finns inget score — ett fruset tal får inte fylla tomrummet');
  });

  test('SK-06 · källan är källtextligt bunden: rummet rör inte health_score', () => {
    // Radens poäng räknas sedan 2026-09-23 i lib/lagesregister.js (radScore) — samma krav där.
    const src = readFileSync(join(ROT, 'lib/lagesregister.js'), 'utf8');
    const kod = src.split('\n').filter((r) => !r.trim().startsWith('//')).join('\n');
    assert.doesNotMatch(kod, /a\.health_score/,
      'rummet läser health_score igen — då är den andra producenten tillbaka');
    assert.match(kod, /a\.arvoScore/, 'rummet ska läsa det härledda talet');
  });

  test('SK-08 · domens PROSA får aldrig berömma ett pris som ligger över golvet', () => {
    // Tre ytor sa samma osanning i grundarens skärmdump: ringen (92), pillen (RÄTT PRISSATT) och
    // meningen "Priset är konkurrenskraftigt mot verifierat marknadspris". Alla tre läste
    // "ingen besparing att erbjuda" och översatte det till "priset är bra". Det är inte samma sak.
    const over = { category: 'saas-productivity', annual_cost: 45600, should_switch: false,
      prisunderlag: byggPrisunderlag({ annualCost: 45600, seats: 10, ankare: ANKARE }) };
    const text = buildReasoning(over);
    // Vakten förbjuder PÅSTÅENDET, inte ordet. Första versionen bannlyste /konkurrenskraftig/ och
    // fällde därmed den korrekta meningen "priset är INTE konkurrenskraftigt" — en vakt som mäter
    // vokabulär i stället för innebörd larmar på rätt beteende. Samma familj som ett larm som
    // skriker på fel saker: det blir avstängt, och då vaktar det ingenting.
    assert.doesNotMatch(text, /priset är konkurrenskraftig/i, 'ett pris 184 % över golvet får inte berömmas');
    assert.match(text, /inte konkurrenskraftig/i, 'och det ska sägas rakt ut');
    assert.match(text, /184% mer|184 % mer/, 'avståndet ska stå i klartext');
    assert.match(text, /Microsoft 365 Business Standard/, 'referensprodukten ska namnges');

    // Under golvet: då ÄR beskedet gott, och det ska få sägas.
    const under = { category: 'saas-productivity', annual_cost: 15000, should_switch: false,
      prisunderlag: byggPrisunderlag({ annualCost: 15000, seats: 10, ankare: ANKARE }) };
    assert.match(buildReasoning(under), /på eller under det billigaste publicerade priset/i);

    // Utan underlag: inget påstående om prisläget alls (regel 4).
    const utan = { category: 'saas-productivity', annual_cost: 45600, should_switch: false, prisunderlag: null };
    const u = buildReasoning(utan);
    assert.doesNotMatch(u, /konkurrenskraftig/i);
    assert.match(u, /Vi sätter ingen poäng på priset för den här raden/);
  });

  test('SK-09 · kundens text bär aldrig vårt interna ord "golv"', () => {
    // Grundaren 2026-08-19: "Jag gillar inte termen 'över golvet'." Rätt — "golv" är VÅRT ord för
    // p25 i prisboken. En finansdirektör tänker inte i golv, och ett internt begrepp i kundytan
    // låter som att vi förutsätter att kunden känner vår modell. Fältet får heta golv i koden;
    // texten ska säga "billigaste publicerade pris" eller "lägsta pris".
    //
    // Vakten prövar domens prosa direkt. UTTALAD GRÄNS: den ser inte JSX-strängarna i rummet
    // (pillen, noten under underlaget) — de är renderingskod och kan inte anropas härifrån.
    // De byttes för hand i samma commit och skyddas bara av den här kommentaren.
    for (const rad of [
      { category: 'saas-productivity', annual_cost: 45600, should_switch: false,
        prisunderlag: byggPrisunderlag({ annualCost: 45600, seats: 10, ankare: ANKARE }) },
      { category: 'saas-productivity', annual_cost: 15000, should_switch: false,
        prisunderlag: byggPrisunderlag({ annualCost: 15000, seats: 10, ankare: ANKARE }) },
      { category: 'saas-productivity', annual_cost: 45600, should_switch: false, prisunderlag: null },
    ]) {
      assert.doesNotMatch(buildReasoning(rad), /golv/i,
        'internt begrepp läckte till kundens text');
    }
  });

  test('SK-10 · vi kallar aldrig ett GOLV för "marknadspris"', () => {
    // Grundaren 2026-08-19: "Kan man inte skriva 184 % över marknadspris?" Nej — och frågan
    // avslöjade att termen redan stod i det live rummet ("än verifierat marknadspris").
    //
    // Marknadspris betyder i vanligt affärsspråk vad marknaden FAKTISKT betalar: ett mittvärde.
    // Vi jämför mot det billigaste verifierade priset — ett golv. Att kalla ett golv för
    // marknadspris överdriver överbetalningen, och överdriver den ÅT VÅRT HÅLL: större gap →
    // större påstådd besparing → högre success fee. Rummets egen not säger dessutom raka
    // motsatsen ("inte mot vad andra bolag faktiskt betalar"), så meningen motsade sitt eget kort.
    //
    // Ordet får återkomma den dag kohorten bär en verklig fördelning — då är det sant.
    const fall = [
      { category: 'saas-productivity', annual_cost: 45600, should_switch: true, net_saving: 8000,
        suggested_annual_cost: 30000 },
      { category: 'saas-productivity', annual_cost: 45600, should_switch: true, net_saving: 900,
        suggested_annual_cost: 43000 },
      { category: 'saas-productivity', annual_cost: 45600, should_switch: false,
        prisunderlag: byggPrisunderlag({ annualCost: 45600, seats: 10, ankare: ANKARE }) },
    ];
    for (const rad of fall) {
      assert.doesNotMatch(buildReasoning(rad), /marknadspris/i,
        'ett golv får inte presenteras som marknadens pris');
    }
    // Och bytesfallet ska säga vad det FAKTISKT jämför mot.
    assert.match(buildReasoning(fall[0]), /billigaste verifierade alternativet/i);
  });

  test('SK-14 · prosan hävdar inget avstånd när nivån är oviss', () => {
    // Utan den här grenen faller texten igenom till "Priset ligger på eller under det billigaste
    // publicerade priset" — ett BERÖM vi inte kan belägga, på exakt de rader där vi vet minst.
    // (Sabotaget på grenen fällde ingenting förrän det här testet fanns.)
    const kravAnkare = { ...ANKARE, kraverBekraftadNiva: true };
    const rad = { category: 'saas-productivity', annual_cost: 76940, should_switch: false,
      prisunderlag: byggPrisunderlag({ annualCost: 76940, seats: 10, ankare: kravAnkare }) };
    const text = buildReasoning(rad);
    assert.doesNotMatch(text, /på eller under det billigaste/i,
      'ett pris vi inte kan bedöma får aldrig berömmas');
    assert.doesNotMatch(text, /\d+% mer/, 'och inget avstånd får påstås');
    assert.match(text, /jämför inte ert pris mot det/i, 'säg rakt ut att vi inte jämför');
    // «Dela avtalet, så låser vi jämförelsen» stod här till 2026-11-03. Ingen kod läser nivån ur ett
    // avtal (contract-upload saknar nivåläsning; rummet läser den ur fakturans rader), så löftet hade
    // ingen mekanik (regel 9). Det får inte komma tillbaka (MS-04).
    assert.doesNotMatch(text, /Dela avtalet|låser vi jämförelsen/i, 'ett löfte utan mekanik');
    // Talen vi FAKTISKT vet ska stå kvar — tystnaden gäller påståendet, inte fakta.
    // OBS: toLocaleString('sv-SE') separerar med HÅRT mellanslag (U+00A0), inte vanligt. Ett
    // test som matchar "7 694" med vanligt blanksteg faller på ett korrekt tal — och den fällan
    // är lätt att "lösa" genom att ta bort assertionen i stället för att laga den.
    const platt = text.replace(/\u00a0/g, ' ');
    assert.match(platt, /7 694/, 'kundens pris per enhet');
    assert.match(platt, /1 606/, 'billigaste jämförbara');
  });

  test('SK-11 · ett falsklarm PER KONSTRUKTION får inte finnas (granskning 2026-08-20)', () => {
    // En kund som betalar EXAKT listpris för E5 (7 694 kr/anv/år) mätt mot kategorins golv
    // (Business Standard 1 606) hamnar +379 % över och får score 15. Talet mäter då inte priset
    // utan vilken PRODUKT kunden valt — spännvidden i kategorin är 9,6 gånger.
    // Uppmätt, inte tyckt: business-basic 803 · standard 1 606 · premium 2 523 · E3 5 001 · E5 7 694.
    const kravAnkare = { ...ANKARE, kraverBekraftadNiva: true };
    const oviss = byggPrisunderlag({ annualCost: 76940, seats: 10, ankare: kravAnkare });
    assert.equal(oviss.ovissNiva, true);
    assert.equal(oviss.avstandPct, null, 'inget avstånd får hävdas utan bekräftad produkt');
    assert.equal(oviss.underGolv, null);
    assert.equal(scoreUrUnderlag(oviss), null, 'och därmed inget score');
    // Fakta står kvar — det är PÅSTÅENDET om avstånd som uteblir, inte talen.
    assert.equal(oviss.perEnhet, 7694);
    assert.equal(oviss.golv, 1606);

    // Med bekräftad nivå blir samma kund korrekt bedömd: exakt på listpris → högt tal.
    const bekr = byggPrisunderlag({ annualCost: 76940, seats: 10, ankare: kravAnkare,
      niva: { arsprisPerEnhet: 7694, manadsprisPerEnhet: 9233, namn: 'Microsoft 365 E5', lastVerified: '2026-08-05' } });
    assert.equal(bekr.avstandPct, 0);
    assert.equal(scoreUrUnderlag(bekr), 88);

    // Och i en kategori UTAN spärr gäller kategorins golv som förut. Ankaret är handbyggt utan spärr;
    // mobil har spärren sedan grundarbeslutet 2026-10-22 (MS-01), så talen här står för en sådan kategori.
    const smal = byggPrisunderlag({ annualCost: 35880, seats: 10, ankare: { p25: 3228, median: 3588 } });
    assert.equal(smal.ovissNiva, false);
    assert.equal(smal.avstandPct, 11, 'smal kategori → golvet är rätt jämförelse');
  });

  test('SK-12 · per enhet måste vara ett pris, och enheter ett heltal', () => {
    // Med ett orimligt antal enheter (extraktionen läser ett belopp som kvantitet) avrundades
    // priset per enhet till 0 och kortet hade visat "Ni betalar 0 kr · −100 %" utan score —
    // ett fail-open mitt i en kedja som är fail-closed överallt annars.
    assert.equal(byggPrisunderlag({ annualCost: 45600, seats: 1e9, ankare: ANKARE }), null);
    // En licensmängd är ett heltal. 0,5 platser gav +5 579 % — ett extraktionsfel, inte ett pris.
    assert.equal(byggPrisunderlag({ annualCost: 45600, seats: 0.5, ankare: ANKARE }), null);
    assert.equal(byggPrisunderlag({ annualCost: 45600, seats: 10.5, ankare: ANKARE }), null);
    // Heltal duger fortfarande.
    assert.ok(byggPrisunderlag({ annualCost: 45600, seats: 10, ankare: ANKARE }));
  });

  test('SK-13 · ingen oförtjänt konstant får skriva över ett räknat tal', () => {
    // route==='monitoring' returnerade 72 OVILLKORLIGT, före det härledda talet. En bevakad rad
    // med ett verkligt score på 15 visade alltså 72 — och 72 ritas i ringen exakt som ett
    // förtjänat 92. Värre än 75-fallbacken, som åtminstone bara fyllde ett tomrum.
    assert.equal(supplierDiagScore({ route: 'monitoring', arvoScore: 15 }), 15,
      'mätningen vinner över konstanten');
    assert.equal(supplierDiagScore({ route: 'monitoring' }), null,
      'utan mätning: inget tal, inte ett påhittat');
    // Och ingen kvarvarande konstant i intervallet får returneras utan underlag.
    for (const rad of [{ route: 'monitoring' }, { annual_cost: 100000 }, {}]) {
      const v = supplierDiagScore(rad);
      assert.ok(v === null, `oförtjänt tal ${v} returnerades för ${JSON.stringify(rad)}`);
    }
  });

  test('SK-07 · utan underlag finns inget score (fail-closed)', () => {
    assert.equal(scoreUrUnderlag(null), null);
    assert.equal(scoreUrUnderlag({ perEnhet: 0, golv: 1606 }), null);
    assert.equal(scoreUrUnderlag({ perEnhet: 4560, golv: 0 }), null);
    assert.equal(scoreUrUnderlag(byggPrisunderlag({ annualCost: 45600, seats: null, ankare: ANKARE })), null);
  });
});
