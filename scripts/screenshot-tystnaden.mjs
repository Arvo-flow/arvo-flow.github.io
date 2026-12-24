// scripts/screenshot-tystnaden.mjs — visuell verifiering av att de tysta cellerna TALAR.
// Regel 8: mobil (390px) OCH desktop (1600px) före push. Användaren är aldrig vår QA.
//
// ⚠️ KORTEN BYGGS AV PRODUKTIONENS EGEN `watchedCard`, inte för hand. Ett skript som skriver sin
// egen payload skulle screenshotta MIN text, inte kodens — och «mekanismen prövad, matningen
// aldrig» är bibelns mest upprepade sjukdom.
//
// ⚠️⚠️ FÖRSTA VERSIONEN MATADE ETT SKÄL PRODUKTIONEN INTE KAN SÄTTA (granskningens F2).
// `no_benchmark` sätts bara inuti `if (!catDef)` — när kategorin SAKNAS i prisboken — och alla
// deklarerade kategorier finns där. Bilden visade fem kort ingen kund kunde få.
//
// RÄTTAT MOT MÄTNING: probe-rumsmotsagelsen körde mot produktionsdatabasen 2026-09-17 och fann
// sex triagade rader i de tysta kategorierna, ALLA med `volume_data_required`, fördelade på
// transport-frakt, utrustningsleasing, serverhosting och städ-rengöring. Fixturerna nedan ÄR de
// fyra kategorierna med det skälet. Skriptet avslutar 1 om något kort faller till reservkortet —
// då når registret inte fram och bilden vore en lögn igen.
import { chromium } from 'playwright';
import http from 'http';
import { readFileSync, existsSync } from 'fs';
import path from 'path';
import { byggRum, watchedCard } from '../api/invoice-history.mjs';
import { byggPrisunderlag, scoreUrUnderlag } from '../lib/prisunderlag.js';
import { tystnadsbesked } from '../lib/tystnadsskal.js';
import { radLage } from '../lib/lagesregister.js';

const BUILD = path.resolve(process.env.SONDENS_ROT ?? '.', 'build');   // motprov: SONDENS_ROT=<träd med en annan build/>

// Fyra triagade fakturor som täcker ALLA fyra utfallen registret kan ge. Motprovet
// (faktura-tjanst) är med i bild: ser alla kort likadana ut har registret svalt allt.
const TRIAGE = [
  { id: 101, supplier: 'Sydfrakt Logistik AB',   category: 'transport-frakt',   triage_reason: 'volume_data_required', route: 'review_queue', invoice_number: 'SF-2026-0841' },
  { id: 102, supplier: 'Dustin Sverige AB',      category: 'utrustningsleasing', triage_reason: 'volume_data_required', route: 'review_queue', invoice_number: 'DU-11204' },
  // Det LAGLIGA offertkortet.
  { id: 103, supplier: 'Nordic IT Support AB',   category: 'it-support',        triage_reason: 'no_benchmark',         route: 'unsupported',  invoice_number: 'NIT-5512' },
  // ⚖️ JURIDISK KARANTÄN — ska få ett HELT annat besked, utan bevakningslöfte.
  { id: 104, supplier: 'Länsförsäkringar AB',    category: 'forsakring-foretag', triage_reason: 'no_benchmark',        route: 'unsupported',  invoice_number: 'LF-88201' },
  // Femte blicken på PR #100: namn som förr valde fel kort, och två valutor i samma grupp.
  { id: 105, supplier: 'Vattenfall Försäljning AB', category: 'el', triage_reason: 'el_data_missing', route: 'review_queue', invoice_number: 'VF-3301' },
  { id: 106, supplier: 'If Skadeförsäkring AB',  category: null, triage_reason: 'insurance', route: 'unsupported', invoice_number: 'IF-7711' },
  { id: 107, supplier: 'Dansk Revision ApS',     category: null, triage_reason: 'foreign_currency:DKK', route: 'review_queue', invoice_number: 'DR-19' },
  { id: 108, supplier: 'Norsk Regnskap AS',      category: null, triage_reason: 'foreign_currency:NOK', route: 'review_queue', invoice_number: 'NR-20' },
];
// Skrivna för hand, inte hämtade ur koden: annars godkänner sonden vad koden än skriver.
const SKA_STA = ['Prissättning stoppad · 8 fakturor', 'Prissättning stoppad 8', 'Vi har läst fakturan men är inte säkra nog på underlaget', '2 fakturor', 'Dansk Revision ApS (faktura DR-19) · Norsk Regnskap AS (faktura NR-20)'];
const FAR_INTE_STA = ['Elnätet går inte att byta', 'Skälet är tekniskt', 'översätter det hellre inte', 'finns bara i DKK', 'Internationell SaaS', 'Inte prissatta'];

const A = (id, supplier, category, annual, suggested, net, seats, created) => ({
  id, supplier, normalized_supplier: supplier.toLowerCase(), category,
  annual_cost: annual, suggested_annual_cost: suggested,
  gross_saving: suggested ? annual - suggested : null, net_saving: net,
  // ⚠️ `seat_count` OCH ett branschankare är vad `byggPrisunderlag` FAKTISKT kräver — mätt, inte
  // antaget: den läser aldrig radposter. Utan dem räknas raden som «mottagen, inte prissatt» och
  // rummet visar «Vi jämförde 0 fakturor» bredvid en summerad besparing. Det var precis vad min
  // förra bild gjorde, och jag höll på att rapportera det som ett produktionsfel.
  // Sonden mätte produktionen 2026-09-17: fyra rader med besparing, NOLL utan seat_count
  // (22 · 1 · 1 · 58). Stubben speglar därför det tillstånd produktionen faktiskt är i.
  seat_count: seats,
  should_switch: net != null && net > 0, route: 'auto', industry: 'it-tech', employees: 50,
  billing_period: 'monthly', created_at: created,
});

const ANALYSES = [
  A(1, 'IT-Partner Sverige AB', 'saas-productivity', 184680, 152602, 25662, 58, '2026-09-12T08:00:00Z'),
  A(2, 'Telenor Sverige AB',    'mobil',              58092,  50304,  6230, 22, '2026-09-11T06:00:00Z'),
  // ⚖️ DEL 1 I ORDERN: en offertprissatt kategori som AUTO-rad. Revisionsgrinden kortsluter
  // recommend() till talfritt offert-läge, raden får inget prisunderlag, och i innehavet syntes
  // den förut bara som «Mottagen». Nu bär pillret kategorins skäl. Den här raden finns i bilden
  // just för att den delen av ändringen annars aldrig skulle SES.
  A(3, 'Previa Företagshälsa AB', 'foretagshalsovard', 96000, null, null, 40, '2026-09-10T09:00:00Z'),
];

// Ankarna som produktionen bygger för dessa kategorier (BRANCH_ANCHOR_UNIT + real-public golv).
const BRANCH_ANCHORS = {
  'saas-productivity': { category: 'saas-productivity', median: 2040, p25: 1704, source: 'real-public', unitLabel: 'per användare/år', unitNoun: 'användare', unitNounPl: 'användare', customerCost: 184680, seats: 58 },
  mobil:               { category: 'mobil',             median: 3588, p25: 3348, source: 'real-public', unitLabel: 'per abonnemang/år', unitNoun: 'abonnemang', unitNounPl: 'abonnemang', customerCost: 58092, seats: 22 },
};

const VAKT = { sweptAt: '2026-09-16T03:14:00Z', sources: 40, pricePoints: 47, changes: 0 };

// ⚠️ SKRIPTET STUBBAR HTTP-SVARET och kör därför ALDRIG handlern som BYGGER `prisunderlag`.
// Följden var «0 prissatta» bredvid en summerad besparing i bild efter bild — och jag höll på att
// rapportera det som ett produktionsfel. Underlaget byggs nu med SAMMA funktioner handlern
// använder (byggPrisunderlag + scoreUrUnderlag), precis som korten byggs med watchedCard. Ett
// skript som hoppar över ett produktionssteg fotograferar ett tillstånd produktionen aldrig är i.
for (const a of ANALYSES) {
  a.prisunderlag = byggPrisunderlag({
    annualCost: a.annual_cost, seats: a.seat_count,
    ankare: BRANCH_ANCHORS[a.category] ?? null, niva: null,
  });
  a.arvoScore = scoreUrUnderlag(a.prisunderlag);
  a.tystnad = tystnadsbesked(a.category);   // ← samma rad som handlern kör
  a.lage = radLage(a);
}
// Raden i en tyst kategori SKA sakna underlag — den prövar just den grenen. Vakten gäller de
// rader som har ett ankare och alltså borde få ett.
const utanUnderlag = ANALYSES.filter((a) => !a.prisunderlag && BRANCH_ANCHORS[a.category]);
if (utanUnderlag.length) {
  console.error(`\n✗ ${utanUnderlag.length} analys(er) fick inget prisunderlag — rummet skulle visa`);
  console.error('  «0 prissatta» bredvid en besparing, och bilden vore en lögn om produktionen.');
  process.exit(1);
}

const PAYLOAD = {
  ok: true,
  analyses: ANALYSES,
  watched: TRIAGE.map((a) => watchedCard(a)),   // ← produktionens funktion, inte min text
  branchAnchors: BRANCH_ANCHORS, movements: {}, vakt: VAKT,
  email: 'ekonomi@exempelbolaget.se',
};
PAYLOAD.rum = byggRum(ANALYSES, PAYLOAD.watched);   // rummets läge kommer ur API:t, som i produktion

// Kvittot i terminalen: vilka kort som faktiskt byggdes, så ett tomt rum inte kan misstas för
// «allt ser bra ut». Ett grönt som betyder «jag tittade inte» är farligare än ett rött.
console.log('\nKORT SOM RENDERAS (ur watchedCard):');
for (const w of PAYLOAD.watched) console.log(`  · ${String(w.category).padEnd(20)} → ${w.kind}`);
const kinds = new Set(PAYLOAD.watched.map((w) => w.kind));
const tystIInnehavet = ANALYSES.filter((a) => a.tystnad).length;
console.log('  · innehavsrader med tystnadsskäl: ' + tystIInnehavet);

// ⚠️ REGEL 8 FÖR RADARN: bilden ska visa Fakturor + Prissatta + Mottagna + Bevakade samtidigt,
// annars bevisar den inte att ytan går ihop. Sonden kunde bara modellera renderingsreglerna;
// skärmdumpen är det som stänger den blindfläcken.
const { radarRader } = await import('../src/lib/holdings.js');
const { roomCounts } = await import('../lib/lagesregister.js');
const rknare = roomCounts({ autoAnalyses: ANALYSES, watched: PAYLOAD.watched });
const rader = radarRader(rknare);
console.log('  · radarns rader: ' + rader.map((r) => r.etikett + ' ' + r.varde).join(' · '));
const total = rader.find((r) => r.total);
const delar = rader.filter((r) => !r.total).reduce((a, r) => a + r.varde, 0);
if (!total || rader.length < 4) {
  console.error('\n✗ Radarn visar inte alla fyra talen — bilden kan inte bevisa att ytan går ihop.');
  process.exit(1);
}
if (delar !== total.varde) {
  console.error(`\n✗ ${delar} ≠ ${total.varde} — ytan går inte ihop, fotografera inte.`);
  process.exit(1);
}
console.log('  · summan: ' + delar + ' = ' + total.varde + ' ✓');
if (tystIInnehavet === 0) {
  console.error('\n✗ Ingen innehavsrad bär ett skäl — del 1 av ändringen syns inte i bilden.');
  process.exit(1);
}
// Rubrikerna HÄRLEDS ur registret — en hårdkodad sträng här hade stoppat bilden varje gång
// grundaren justerar kopian, och det är fel sorts rött.
const kravs = ['it-support', 'forsakring-foretag'].map((k) => tystnadsbesked(k).rubrik);
if (!kravs.every((r) => kinds.has(r))) {
  console.error('\n✗ Bilden saknar offertkortet eller karantänkortet — den kan inte visa att');
  console.error('  det juridiska filtret håller, och då är den ingen verifiering.');
  process.exit(1);
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.map': 'application/json', '.woff2': 'font/woff2' };

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url.startsWith('/api/invoice-history')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(PAYLOAD));
  }
  let file = path.join(BUILD, url.replace(/^\/flow/, ''));
  if (!existsSync(file) || url === '/') file = path.join(BUILD, 'index.html');
  try {
    const ext = path.extname(file);
    res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  } catch {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(readFileSync(path.join(BUILD, 'index.html')));
  }
});

await new Promise((r) => server.listen(4176, r));

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || process.env.CHROME_BIN || undefined,
});
for (const [name, viewport] of [['desktop', { width: 1600, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1.5 });
  await page.goto('http://localhost:4176/flow/portfolio', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1800);
  // Skärmen läses, inte bara fotograferas (23 dec 2026): varje korts rubrik och motivering, och radarns tal, ska stå där.
  const ord = (s) => String(s).replace(/\s+/g, ' ').toLowerCase();
  const sidan = ord(await page.innerText('body'));
  for (const w of PAYLOAD.watched) for (const falt of ['supplier', 'headline', 'detail']) {
    if (!sidan.includes(ord(w[falt]))) { console.error(`✗ ${name}: ${w.supplier}s kort saknar «${w[falt]}»`); process.exitCode = 1; }
  }
  for (const r of rader) if (!new RegExp(`(?:${ord(r.etikett)} ${r.varde}|${r.varde} ${ord(r.etikett)})(?!\\d)`).test(sidan)) { console.error(`✗ ${name}: radarn saknar «${r.etikett} ${r.varde}»`); process.exitCode = 1; }
  for (const x of SKA_STA) if (!sidan.includes(ord(x))) { console.error(`✗ ${name}: «${x}» saknas`); process.exitCode = 1; }
  for (const x of FAR_INTE_STA) if (sidan.includes(ord(x))) { console.error(`✗ ${name}: «${x}» står i rummet`); process.exitCode = 1; }
  await page.screenshot({ path: `/tmp/tystnaden-${name}.png`, fullPage: true });
  await page.close();
  // Rummet där ingen faktura fått ett pris. Mejlet säger «skälet står i ert rum», så varje kort ska stå där, och «Innan första
  // fakturan» är osant. Motprovet är det tomma rummet, där den rubriken hör hemma.
  for (const antal of [4, 1, 0]) {
    const p2 = await browser.newPage({ viewport }); const kort = PAYLOAD.watched.slice(0, antal);
    await p2.route('**/api/invoice-history**', (rt) => rt.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ ...PAYLOAD, analyses: [], watched: kort, branchAnchors: {}, rum: byggRum([], kort) }) }));
    await p2.goto('http://localhost:4176/flow/portfolio', { waitUntil: 'networkidle' }); await p2.waitForTimeout(1200);
    const t = ord(await p2.innerText('body')); const ctx = `${name}, ${antal} utan pris`;
    const ska = [...kort.flatMap((w) => [w.supplier, w.headline, w.detail]), antal === 0 ? 'innan första fakturan' : `${antal === 1 ? 'en faktura' : `${antal} fakturor`} utan prisjämförelse.`];
    for (const x of ska) if (!t.includes(ord(x))) { console.error(`✗ ${ctx}: «${x}» saknas`); process.exitCode = 1; }
    if (antal > 0 && t.includes('innan första fakturan')) { console.error(`✗ ${ctx}: «Innan första fakturan» visas`); process.exitCode = 1; }
    const bred = await p2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (bred > 0) { console.error(`✗ ${ctx}: ${bred} px vågrät rullning`); process.exitCode = 1; }
    await p2.screenshot({ path: `/tmp/tystnaden-utan-pris-${antal}-${name}.png` }); await p2.close();
  }
}
await browser.close();
server.close();
console.log(process.exitCode ? '\n✗ se ovan' : '\nKlart: /tmp/tystnaden-desktop.png + /tmp/tystnaden-mobile.png\n');
