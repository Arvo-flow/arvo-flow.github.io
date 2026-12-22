// tests/matriskrav.mjs — DET KUNDEN SER SKA GÅ ATT RÄKNA HEM MOT NÅGOT VI VERIFIERAT.
//
// BAKGRUNDEN (grundaren, 2026-08-18): "Varför är detta ens en fråga? Vi ska ALDRIG ha med ett
// pris som vi inte kan backa upp!"
//
// Rummet visade "Billigaste publicerade pris · verifierat 17 juni · 1 704 kr" som beviset bakom
// Arvo Score. Talet 1 704 matchade ingenting: inte det verifierade priset (133,82 × 12 = 1 606),
// inte priset före augustikorrigeringen (1 434), inte ens vad prisbokens egen not påstod (1 428).
// Det stod som en naken literal. Datumet var inte heller talets — det ärvdes från Googles
// USD-nivåer, som är sekPublic:false och per konstruktion uteslutna ur varje SEK-tal vi visar.
// Samma kategori bar en median som enligt notens egna ord var "typisk återförsäljarpris med
// standardpåslag": ett estimat, presenterat under source:'real-public'. Detsamma i loneadmin
// (median 2 400 = "typisk marknadspremie", tre gånger det verifierade golvet).
//
// VARFÖR INGET FÅNGADE DET. price-audit och alla 19 verifierare läser `licenseTierBenchmarks`.
// Kunden ser `matrix`. Exakt EN verifierare (tele2-mobil) läste faktiskt matriscellerna — och
// mobil var följaktligen den enda av tre real-public-kategorier som var hel. De andra två var
// obevakade på just det objekt som når kundytan. Det är E3/E5-läxan ett steg värre: där mätte
// kontrollen på för grov granularitet, här mätte den ett annat objekt.
//
// VAKTENS PREMISS (Verifieringsplikten p.5), skriven före mekanismen:
//   FÅNGAR: (a) en real-public-kategori vars celler inte går att räkna hem mot en verifierad
//           struktur, (b) en cell som drivit ifrån sin källa (handredigering, eller en nivå som
//           uppdaterats utan att cellen följde med), (c) en härledning som pekar på en nivå eller
//           ett fält som inte finns, (d) ett golv över taket (förväxlade fält vänder jämförelsen),
//           (e) en NY real-public-kategori som varken deklarerar härledning eller vaktas av en
//           verifierare som läser dess matris — den faller, den slinker inte igenom.
//   BLIND:  vakten vet inte om NIVÅN är sann. Att 133,82 verkligen är Microsofts pris i dag är
//           verifierarnas jobb (m365.mjs mot live-sidan), inte det här testets. Vakten binder ihop
//           cell och nivå; verifieraren binder ihop nivå och verklighet. Ingen av dem kan ersätta
//           den andra, och båda måste vara gröna för att talet ska få kallas verifierat.
//           Den vet heller inte om referensprodukten är RÄTT produkt för kundens rad — ligger
//           kunden på Google Workspace och golvet avser M365 Business Standard är cellen formellt
//           korrekt och sakligt en annan produkt. Den luckan bor i kundytans formulering
//           (raden namnger referensprodukten), inte här.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { BRANCHINDEX, harledCeller , bucketForSize } from '../agents/recommender/branchindex.js';
import { getPublicListBenchmark } from '../lib/benchmark.js';

const HAR = dirname(fileURLToPath(import.meta.url));
const VERIFIERARE = join(HAR, '..', 'lib', 'verifiers');

// Vilka kategorier PÅSTÅR sig visa verifierade publika priser? Bara de prövas — 'estimated',
// 'mock' och 'requires_quote' ljuger inte om vad de är, och revisionsgrinden håller dem talfria.
function realPublicKategorier() {
  return Object.entries(BRANCHINDEX)
    .filter(([, c]) => c?.source === 'real-public' && c?.matrix && Object.keys(c.matrix).length)
    .map(([k]) => k);
}

// Kategorier vars matrisceller läses av en verifierare mot en live-källa (mobil-mönstret).
// Härleds ur verifierarnas källkod — en avskriven lista hade kunnat glida isär från vad som körs.
function kategorierMedMatrisverifierare() {
  const ut = new Set();
  for (const f of readdirSync(VERIFIERARE).filter((n) => n.endsWith('.mjs'))) {
    const src = readFileSync(join(VERIFIERARE, f), 'utf8');
    if (!/BRANCHINDEX[^\n]*\.matrix|matrix\.[a-z]+\.[a-z]+/.test(src)) continue;
    for (const m of src.matchAll(/BRANCHINDEX[.[]'?([a-zA-Z0-9_-]+)'?\]?[^\n]*matrix/g)) ut.add(m[1]);
  }
  return ut;
}

describe('MATRISKRAV · varje kundsynligt pris ska gå att räkna hem', () => {
  test('MK-01 · varje real-public-kategori härleder sina celler ELLER vaktas på matrisnivå', () => {
    const vaktade = kategorierMedMatrisverifierare();
    const odeklarerade = realPublicKategorier()
      .filter((k) => !BRANCHINDEX[k].cellHarledning && !vaktade.has(k));
    assert.deepEqual(odeklarerade, [],
      `real-public utan härledning och utan matrisverifierare (talen når kund utan täckning): ${odeklarerade.join(', ')}`);
  });

  test('MK-02 · vakten hittar faktiskt något att pröva (grön av tomhet är inget svar)', () => {
    // En kontroll som matchar noll kategorier blir grön för att den inte tittar. Det var precis
    // triage-bokföringens första fällda antagande.
    const kat = realPublicKategorier();
    assert.ok(kat.length >= 3, `förväntade minst 3 real-public-kategorier, hittade ${kat.length}`);
    const harledda = kat.filter((k) => BRANCHINDEX[k].cellHarledning);
    assert.ok(harledda.length >= 2, `förväntade minst 2 härledda kategorier, hittade ${harledda.length}`);
    assert.ok(kategorierMedMatrisverifierare().has('mobil'),
      'tele2-mobil-verifieraren ska hittas som matrisvakt — hittas den inte är detektorn trasig');
  });

  test('MK-03 · varje härledd cell stämmer med sin källa, tal för tal', () => {
    for (const k of realPublicKategorier()) {
      const cat = BRANCHINDEX[k];
      if (!cat.cellHarledning) continue;
      const h = harledCeller(cat);
      assert.ok(h, `${k}: härledningen ger inget resultat — pekar den på en nivå/ett fält som inte finns?`);
      for (const [seg, band] of Object.entries(cat.matrix)) {
        for (const [storlek, cell] of Object.entries(band)) {
          const v = h.alla ?? h.per?.[storlek];
          assert.ok(v, `${k}.${seg}.${storlek}: härledningen täcker inte bandet`);
          assert.equal(cell.p25, v.p25, `${k}.${seg}.${storlek}.p25 har drivit ifrån källan`);
          assert.equal(cell.median, v.median, `${k}.${seg}.${storlek}.median har drivit ifrån källan`);
        }
      }
    }
  });

  test('MK-04 · golvet ligger aldrig över taket', () => {
    // Förväxlade fält (årsavtal ↔ månadsvis) vänder hela jämförelsen i kundytan: "ni ligger under
    // det billigaste" blir sant för alla, och kortet kan bara producera ett budskap. Samma fel som
    // marknadsankaret hade när det ställde framförhandlat pris mot skyltpris.
    for (const k of realPublicKategorier()) {
      for (const [seg, band] of Object.entries(BRANCHINDEX[k].matrix)) {
        for (const [storlek, cell] of Object.entries(band)) {
          assert.ok(cell.p25 > 0 && cell.median > 0, `${k}.${seg}.${storlek}: tomt pris i en real-public-cell`);
          assert.ok(cell.p25 <= cell.median, `${k}.${seg}.${storlek}: golv ${cell.p25} > tak ${cell.median}`);
        }
      }
    }
  });

  test('MK-05 · kategorins datum kommer från källan som bär talet', () => {
    // Rummet skrev "verifierat 17 juni" bredvid ett Microsoft-pris verifierat 5 augusti, för att
    // datumet ärvdes från Googles USD-nivåer — nivåer som är uteslutna ur varje SEK-tal vi visar.
    // Rätt siffra, fel proveniens; regel 3 räknar det som fel.
    for (const k of realPublicKategorier()) {
      const cat = BRANCHINDEX[k];
      if (!cat.cellHarledning) continue;
      const h = harledCeller(cat);
      assert.ok(h.lastVerified, `${k}: källan saknar datum — "verifierat" utan NÄR är ett halvt påstående`);
      assert.equal(cat.lastVerified, h.lastVerified,
        `${k}: kategorins datum (${cat.lastVerified}) är inte källans (${h.lastVerified})`);
    }
  });

  test('MK-06 · saas-productivity och loneadmin bär exakt de tal källan ger', () => {
    // Talen skrivs ut här med sin aritmetik, så att en framtida ändring måste passera en människa
    // som ser vad den ändrar — inte bara ett test som följer med automatiskt.
    const saas = BRANCHINDEX['saas-productivity'].matrix.byraer.micro;
    assert.equal(saas.p25, 1606, 'M365 Business Standard årsavtal 133,82 × 12');
    assert.equal(saas.median, 1927, 'samma licens månadsvis utan bindning 160,58 × 12');

    const lon = BRANCHINDEX.loneadmin.matrix.byraer;
    assert.equal(lon.micro.p25, 967, 'Fortnox Lön ((229 + 29)/5 + 29) × 12');
    assert.equal(lon.small.p25, 503, 'Fortnox Lön ((229 + 29)/20 + 29) × 12');
    assert.equal(lon.mid.p25, 379, 'Fortnox Lön ((229 + 29)/100 + 29) × 12');
    assert.equal(lon.micro.median, lon.micro.p25, 'en verifierad leverantör → ett pris, ingen fördelning');
  });

  test('MK-08 · varje verifierat pris säger vilken produkt det är priset PÅ', () => {
    // Ett pris utan produkt är ett tal utan påstående. Raden "Billigaste publicerade pris 1 606 kr"
    // på en Google Workspace-rad läses av varje CFO som Googles pris — men talet är M365 Business
    // Standard. Att namnge referensprodukten är skillnaden mellan en jämförelse och en antydan.
    for (const k of realPublicKategorier()) {
      const p = BRANCHINDEX[k].referensProdukt;
      assert.ok(typeof p === 'string' && p.trim().length >= 4,
        `${k}: saknar referensProdukt — talet når kundytan utan att säga vad det är priset på`);
    }
  });

  test('MK-09 · kategorier med bred produktspridning kräver bekräftad nivå — mätt, inte tyckt', () => {
    // Deklarationen kraverBekraftadNiva avgör om vi får hävda ett avstånd mot kategorins golv
    // utan att veta vilken produkt kunden har. Den ska följa den UPPMÄTTA spännvidden mellan
    // kategorins verifierade nivåer, inte någons magkänsla.
    //
    // saas-productivity: 803 → 7 694 = 9,6× → en E5-kund på exakt listpris hamnade +379 % över.
    // mobil:           3 228 → 4 188 = 1,3× → under gränsen. Spärrad ändå, genom grundarbeslutet
    //                  2026-10-22: abonnemangen är olika produkter. Skälet står i prisboken (MS-02).
    const GRANS = 3;   // över detta avgör produktvalet talet mer än priset gör
    for (const k of realPublicKategorier()) {
      const cat = BRANCHINDEX[k];
      const tiers = Object.values(cat.licenseTierBenchmarks ?? {})
        .filter((t) => t?.currency === 'SEK' && t?.msrpAnnual > 0)
        .map((t) => Math.round(t.msrpAnnual * 12));
      if (tiers.length < 2) continue;                 // ingen spridning att mäta
      const spridning = Math.max(...tiers) / Math.min(...tiers);
      const kraver = cat.kraverBekraftadNiva === true;
      assert.equal(kraver, spridning > GRANS,
        `${k}: spridning ${spridning.toFixed(1)}× men kraverBekraftadNiva=${kraver} — `
        + `deklarationen följer inte mätningen`);
    }
    // Vakten ska faktiskt hitta fallet, annars är den grön av tomhet.
    assert.equal(BRANCHINDEX['saas-productivity'].kraverBekraftadNiva, true);
  });

  test('MK-07 · inget kundsynligt pris får uppfinna en bransch- eller storleksspridning', () => {
    // Ett LISTPRIS varierar inte med kundens SNI-kod. saas-productivity hade byraer 2 880 mot
    // hantverkare 2 400 — Microsoft tar inte olika betalt av en byrå och en hantverkare.
    // Storleksvariation är tillåten ENDAST när avgiftsstrukturen faktiskt beror på antalet
    // enheter (loneadmin: fast avgift utslagen på fler anställda), och då måste den härledas.
    for (const k of realPublicKategorier()) {
      const cat = BRANCHINDEX[k];
      const perBand = !!cat.cellHarledning?.representant;
      const segment = Object.values(cat.matrix);
      const forsta = segment[0];
      for (const seg of segment) {
        for (const storlek of Object.keys(seg)) {
          assert.deepEqual(seg[storlek], forsta[storlek],
            `${k}: priset skiljer sig mellan branscher — ett listpris gör inte det`);
        }
      }
      if (!perBand) {
        const band = Object.values(forsta);
        for (const b of band) assert.deepEqual(b, band[0],
          `${k}: priset skiljer sig mellan storleksband utan en avgiftsstruktur som motiverar det`);
      }
    }
  });
});

// ── MK-10..12 · STORLEKSBANDET FÅR INTE FALLA TILL DET MINSTA ────────────────────────────────
// Ur den fulla obduktionens fan-out (2026-08-22). `bucketForSize` löd `…?.id ?? 'micro'`, och
// bucketarna slutar vid 249 — så VARJE bolag över det föll till mikrocellen, samma segment som
// ett bolag med fem anställda. Ännu en instans av felfamiljen: en fallback omöjlig att skilja
// från ett äkta svar.
//
// Mätt före fixen: bucketForSize(249) → 'mid', bucketForSize(250) → 'micro'. I loneadmin — den
// enda kategori där avgiften FAKTISKT beror på antalet enheter — gav det p25 778 i stället för
// 324. Ett golv 2,4 gånger för högt. Vägen är nåbar: fältet tar max 5000 och hinten under det
// säger «Prisnivån varierar med bolagets storlek».
//
// FÅNGAR: att ett stort bolag hamnar i mikrocellen, och att fallbacken görs tyst igen.
// BLIND: prövar bandvalet, inte om bandens GRÄNSER är rätt satta. Att 250+ approximeras med
//   50–249 är en redovisad approximation — den blir sann först den dag prisboken får en egen
//   cell för stora bolag.
describe('MK · Storleksbandet faller aldrig till det minsta', () => {
  test('MK-10 · ett bolag över högsta bandet får det STÖRSTA bandet, inte det minsta', () => {
    for (const n of [250, 500, 3000, 5000]) {
      assert.equal(bucketForSize(n), 'mid',
        `${n} anställda hamnade i «${bucketForSize(n)}» — ett stort bolag får inte mikrobolagets golv`);
    }
  });

  test('MK-11 · MOTPROVET: banden inom intervallet är oförändrade', () => {
    // En fix som skickar allt till samma band är lika värdelös som den tysta fallbacken.
    assert.equal(bucketForSize(5), 'micro');
    assert.equal(bucketForSize(9), 'micro');
    assert.equal(bucketForSize(10), 'small');
    assert.equal(bucketForSize(49), 'small');
    assert.equal(bucketForSize(50), 'mid');
    assert.equal(bucketForSize(249), 'mid');
  });

  test('MK-12 · ogiltigt antal ger det minsta bandet — men aldrig NaN eller undefined', () => {
    for (const n of [0, -5, NaN, null, undefined, 'abc', 0.5]) {
      const b = bucketForSize(n);
      assert.ok(['micro', 'small', 'mid'].includes(b), `«${String(n)}» gav «${b}»`);
    }
  });

  test('MK-13 · loneadmins golv följer storleken hela vägen upp', () => {
    // Kategorin där felet fick numerisk verkan: fast avgift utslagen på fler anställda.
    const litet = getPublicListBenchmark({ category: 'loneadmin', employees: 5 })?.p25;
    const stort = getPublicListBenchmark({ category: 'loneadmin', employees: 500 })?.p25;
    assert.ok(litet > 0 && stort > 0, 'golvet saknas — vakten mäter fel objekt');
    assert.ok(stort < litet,
      `ett bolag med 500 anställda fick golvet ${stort} kr och ett med 5 fick ${litet} kr — ` +
      'den fasta avgiften ska slås ut på fler anställda, inte färre');
  });
});

