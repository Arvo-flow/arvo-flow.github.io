#!/usr/bin/env node
// scripts/screenshot-loneadmin.mjs — REGEL 8 för lönekortet och bokföringssystemet i fakturavyn, och för rummets kort.
//
// Den byggda appen renderas, med svaret ur den riktiga handlern (tests/fakturakedjan/kor.mjs). Till 22 dec 2026 var
// skriptet en handskriven kopia av kortet med egna priser, och kunde därför inte se att vyn bar 199 + 25 när
// Fortnox tog 229 + 29 + Access.
//
// KONTROLLER: lönekortets text i fyra lägen (över, nära, under, redan Fortnox) bär dagens listpris och aldrig det
//   gamla eller ett löfte; en faktura på Fortnox Stor föreslår inget paket; rummet visar en lagrad lönerad omräknad
//   mot dagens bok och ingen lagrad Fortnox-paketsänkning.
// Motprov: SONDENS_ROT=<träd med mains build/> ska ge röda kontroller.
//
// Kör: npm run build && node scripts/screenshot-loneadmin.mjs
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, mkdtemp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const HAR = new URL('..', import.meta.url).pathname;
const ROT = process.env.SONDENS_ROT ?? HAR;
const BUILD = join(ROT, 'build');
const UT = join(HAR, 'results/screenshots/loneadmin');
if (!existsSync(join(BUILD, 'index.html'))) { console.error(`✗ ${BUILD} saknas — kör \`npm run build\` först.`); process.exit(1); }

const { MOTPROV } = await import(pathToFileURL(join(HAR, 'tests/fakturakedjan/fall.mjs')).href);
const mall = MOTPROV.find((f) => f.id === 'motprov·bredband');
const faktura = (id, kategori, leverantor, rader, seatCount) => {
  const f = structuredClone(mall);
  const lineItems = rader.map(([description, amount, quantity]) => ({ ...f.extraktion.lineItems[0], description, amount, quantity,
    unitPrice: null, amount_ore: amount * 100, unit_price_ore: null }));
  const summa = rader.reduce((s, r) => s + r[1], 0);
  Object.assign(f.extraktion, { supplier: leverantor, description: rader[0][0], lineItems, seatCount, invoiceTotal: summa,
    projectedRecurringAmount: summa, connection_speed_mbit: null });
  Object.assign(f.kategorisering, { category: kategori, normalizedSupplier: leverantor });
  return { ...f, id, employees: seatCount ?? 10, oraklet: seatCount ? String(seatCount) : '' };
};
const nbsp = '\u00a0';
const LISTPRIS = `229 kr/mån + 29 kr/anställd vid 12 månaders avtal (priset per anställd från 1 januari 2027), och Fortnox Access 29 kr/mån det första året`;
// Leverantören heter Systemhuset i två fall: en faktura från «Fortnox» själv kategoriseras i dag som fakturatjänst och når
// aldrig de här korten (loggat i ops/ARBETSORDER-VAG1.md, 22 dec).
const FALL = [
  { f: faktura('over', 'loneadmin', 'Visma', [['Visma Lön lönekörning', 1200, 20], ['Lönebesked Kivra-utskick', 100, 20]], 20),
    krav: ['~43 % över Fortnox listpris', '41,90 kr', LISTPRIS, `4${nbsp}344 kr det första året`, 'läst på fortnox.se 2026-'] },
  { f: faktura('nara', 'loneadmin', 'Hogia', [['Hogia Lön', 900, 20]], 20), krav: ['Nära Fortnox listpris', '744 kr det första året'] },
  { f: faktura('under', 'loneadmin', 'Hogia', [['Hogia Lön', 800, 20]], 20), krav: ['Inte över Fortnox listpris', 'vad Fortnox Lön med Fortnox Access kostar det första året', 'lägger inte fram något byte dit'] },
  { f: faktura('redan', 'loneadmin', 'Systemhuset AB', [['Fortnox Lön', 838, 20]], 20), krav: ['Fortnox står redan på fakturan'] },
  // K-4: en integrationsrad är inte Fortnox Lön.
  { f: faktura('integration', 'loneadmin', 'Hogia', [['Hogia Lön', 1500, 20], ['Integration mot Fortnox Bokföring', 99, 1]], 20), krav: ['Fortnox står redan på fakturan'] },
  { f: faktura('stor', 'saas-finance', 'Systemhuset AB', [['Fortnox Paket Stor', 739, 1]], null), krav: ['Inget byte att rekommendera'], forbjud: [/Rätt-storlek/i, /Mellan\b/, /kräver offert/i, /volymdata/i] },
];
// K-1: rubriken ovanför varje lönekort sa «ni ligger på en nivå som har en billigare nivå under sig hos er nuvarande».
for (const x of FALL) if (x.f.kategorisering.category === 'loneadmin') {
  x.krav.push('Inget byte att rekommendera. Jämförelsen med Fortnox publika listpris står nedan.');
  x.forbjud = [/nivå att sänka/i, /hos er nuvarande/i, /har redan Fortnox/i];
}
const dir = await mkdtemp(join(tmpdir(), 'loneadmin-'));
await writeFile(join(dir, 'fall.json'), JSON.stringify(FALL.map((x) => x.f)));
const k = spawnSync(process.execPath, ['--import', './tests/fakturakedjan/register.mjs', 'tests/fakturakedjan/kor.mjs', join(dir, 'fall.json')],
  { cwd: HAR, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, FAKTURAKEDJAN_SVAR: '1' } });
const utrad = (k.stdout ?? '').split('\n').find((l) => l.startsWith('FAKTURAKEDJAN:'));
if (!utrad) { console.error(`✗ handlern gav inget svar: ${(k.stderr ?? '').slice(-800)}`); process.exit(1); }
const SVAR = JSON.parse(utrad.slice('FAKTURAKEDJAN:'.length)).map((x) => x.svar);
FALL.forEach((x, i) => { if (!SVAR[i]?.recommendation) { console.error(`✗ premissen: ${x.f.id} bär ingen rekommendation: ${JSON.stringify(SVAR[i]).slice(0, 300)}`); process.exit(1); } });

// Rummet: en lagrad lönerad och en lagrad Fortnox-sänkning, båda med analysdagens gamla tal.
const { buildBranchAnchors, berikaRader, byggRum, watchedCard } = await import(pathToFileURL(join(HAR, 'api/invoice-history.mjs')).href);
const bas0 = { route: 'auto', should_switch: false, billing_period: 'monthly', created_at: '2026-11-10T08:00:00Z', lead_finding_json: null };
const rader = [
  { ...bas0, id: 1, supplier: 'Visma', normalized_supplier: 'Visma', category: 'loneadmin', annual_cost: 14400, seat_count: 20,
    rattstorlek_json: { falt: 'loneadminRightsizing', headcount: 20, currentTotalMonthly: 1200, perEmployeeLabel: '60,00', floorPerEmployeeLabel: '34,95', annualSaving: 6012, aboveFloor: true, alreadyFortnox: false } },
  { ...bas0, id: 2, supplier: 'Fortnox', normalized_supplier: 'Fortnox', category: 'saas-finance', annual_cost: 8520,
    rattstorlek_json: { falt: 'saasFinanceRightsizing', vendor: 'Fortnox', currentPaket: 'Stor', currentMonthly: 710, targetPaket: 'Mellan', targetMonthly: 490, deltaMonthly: 220, annualSaving: 2640 } },
];
const bygg = async (lista) => {
  const ankare = await buildBranchAnchors(lista);
  const berikade = berikaRader(lista, ankare);
  return { ok: true, analyses: berikade, watched: [], rum: byggRum(berikade, []), branchAnchors: ankare, movements: {}, email: 'e@exempel.se' };
};
const RUM = await bygg(rader);
// K-2 och K-5: 10 anställda för 500 kr/mån är under listpriset (548). Rummet sa «19 % mer än det billigaste», och
// 5 anställda för 380 kr/mån «Rätt prissatt … det billigaste publicerade», fast Enkel lön kostar 224.
const RUM_UNDER = await bygg([[10, 500], [5, 380]].map(([n, m], i) => ({ ...bas0, id: 10 + i, supplier: i ? 'Visma' : 'Hogia', normalized_supplier: i ? 'Visma' : 'Hogia',
  category: 'loneadmin', annual_cost: m * 12, seat_count: n,
  rattstorlek_json: { falt: 'loneadminRightsizing', headcount: n, currentTotalMonthly: m, annualSaving: null, aboveFloor: false, alreadyFortnox: false } })));

// Tredje blickens T-1 och T-2. T-1: Microsoft till listpris och en lönefaktura långt över Fortnox pris, utan kort eftersom
// en integrationsrad bär ordet Fortnox. Rummet sa «Allt är under kontroll». T-2: fyra kort, där lönekortet är störst.
// Ny kopia per rum: berikaRader ändrar raden den får.
// Årskostnaden är licensradens egen, annars dömer rummet inte priset (GK-21).
const M365 = (manad = 669.1) => ({ ...bas0, id: 20, supplier: 'Microsoft', normalized_supplier: 'Microsoft', category: 'saas-productivity', annual_cost: Math.round(manad * 12), seat_count: 5,
  line_items_json: [{ type: 'recurring_subscription', description: 'Microsoft 365 Business Standard', amount: manad, quantity: 5 }],
  _rader: [{ type: 'recurring_subscription', description: 'Microsoft 365 Business Standard', amount: manad, quantity: 5 }] });
const LON = (o) => ({ ...bas0, id: 21, supplier: 'Hogia', normalized_supplier: 'Hogia', category: 'loneadmin', seat_count: 100, ...o });
const RUM_T1 = await bygg([M365(), LON({ annual_cost: 145188, rattstorlek_json: { falt: 'loneadminRightsizing', headcount: 100, currentTotalMonthly: 12099, alreadyFortnox: true } })]);
if (RUM_T1.analyses[0].arvoScore == null) { console.error('✗ premissen: Microsoft-raden bär ingen poäng, så T-1 prövar ingenting'); process.exit(1); }
const spiris = (id, targetMonthly) => ({ ...bas0, id, supplier: `Spiris ${id}`, normalized_supplier: `Spiris ${id}`, category: 'saas-finance', annual_cost: 6588,
  rattstorlek_json: { falt: 'saasFinanceRightsizing', vendor: 'Spiris', currentPaket: 'Skala', currentMonthly: 549, targetPaket: 'Driva', targetMonthly, annualSaving: (549 - targetMonthly) * 12 } });
const RUM_T2 = await bygg([spiris(31, 449), spiris(32, 249), spiris(33, 349),
  LON({ supplier: 'Visma', normalized_supplier: 'Visma', annual_cost: 240000, rattstorlek_json: { falt: 'loneadminRightsizing', headcount: 100, currentTotalMonthly: 20000, alreadyFortnox: false } })]);

// Fjärde blicken. U-2: en kreditnota är ingen kostnad och tar inte bort domen. U-3: tre kort bär samma rubrik, och när
// rummet fylls på (omläsning var fjärde sekund medan fakturor läses) får inget gammalt kort ligga kvar.
const RUM_KREDIT = await (async () => {
  const lista = [M365(20876 / 12)]; const ankare = await buildBranchAnchors(lista); const berikade = berikaRader(lista, ankare);
  const watched = [watchedCard({ supplier: 'Dustin', normalized_supplier: 'Dustin', category: 'it-tjanster', route: 'unsupported', triage_reason: 'credit_note' })];
  return { ok: true, analyses: berikade, watched, rum: byggRum(berikade, watched), branchAnchors: ankare, movements: {}, email: 'e@exempel.se' };
})();
const PAFYLLNING = [await bygg([spiris(31, 449), spiris(32, 349)]), await bygg([spiris(31, 449), spiris(32, 349),
  LON({ supplier: 'Visma', normalized_supplier: 'Visma', annual_cost: 240000, rattstorlek_json: { falt: 'loneadminRightsizing', headcount: 100, currentTotalMonthly: 20000, alreadyFortnox: false } }), spiris(33, 249)])];

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  const bana = decodeURIComponent(req.url.split('?')[0]).replace(/^\/flow/, '') || '/';
  const fil = join(BUILD, bana);
  try {
    if (bana !== '/' && existsSync(fil) && extname(fil)) { res.writeHead(200, { 'Content-Type': MIME[extname(fil)] ?? 'application/octet-stream' }); return res.end(await readFile(fil)); }
    res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(await readFile(join(BUILD, 'index.html')));
  } catch (e) { res.writeHead(500); res.end(String(e.message)); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const bas = `http://127.0.0.1:${server.address().port}/flow`;
await mkdir(UT, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
const fel = (m) => { console.error(`✗ ${m}`); process.exitCode = 1; };
const lasText = async (p) => (await p.evaluate(() => document.body.innerText)).replace(/[ \t\n]+/g, ' ');
const GAMLA = [/\b199 kr\/mån/, /25 kr\/anst/, /34,95/, /6.012/, /verifierat lägst/i, /realiserar vi/i, /vi bevakar/i, /golv/i];
const granska = (ctx, t, krav, forbjud) => {
  for (const s of krav) if (!t.includes(s)) fel(`${ctx}: «${s}» saknas`);
  for (const re of forbjud) { const m = t.match(re); if (m) fel(`${ctx}: «${t.slice(Math.max(0, m.index - 50), m.index + 50)}»`); }
};
const sida = async (bredd) => {
  const p = await browser.newPage({ viewport: { width: bredd, height: 1100 } });
  await p.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await p.route('**/api/token', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"token":"stub"}' }));
  p.on('pageerror', (e) => fel(`sidfel: ${String(e).slice(0, 160)}`));
  return p;
};
const fakturavy = async (bredd, i) => {
  const { f, krav, forbjud = [] } = FALL[i];
  const p = await sida(bredd);
  await p.route('**/api/test-invoice', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SVAR[i]) }));
  await p.goto(`${bas}/testa-faktura`, { waitUntil: 'networkidle' });
  await p.setInputFiles('input[type="file"]', join(HAR, 'test-pdfs/crayon-m365-azure.pdf'));
  await p.getByRole('button', { name: /Analysera fakturan/i }).first().click();
  await p.waitForSelector('text=Hur vi räknar', { timeout: 45000 });
  await p.getByText('Hur vi räknar').first().evaluate((e) => e.click());
  await p.waitForTimeout(1500);
  granska(`fakturavyn ${f.id} @${bredd}`, await lasText(p), krav, [...GAMLA, ...forbjud]);
  const bred = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (bred > 0) fel(`fakturavyn ${f.id} @${bredd}: ${bred} px vågrät rullning`);
  await p.screenshot({ path: join(UT, `${f.id}-${bredd}.png`), fullPage: true });
  await p.close();
};
const PRISDOM = [/Vägde 0/i, /billigaste publicerade/i, /Rätt prissatt/i, /\d+ ?% (?:mer|över)/, /inget verifierat/i, /står sig/i, /under kontroll/i, /högre nivå|ner en nivå/i];
const rummet = async (bredd, namn, data, krav, forbjud) => {
  const p = await sida(bredd);
  await p.route('**/api/invoice-history**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) }));
  await p.goto(`${bas}/portfolio?magic=stub`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(1500);
  // Radernas motivering står bakom rubriken: öppna varje rad före läsningen.
  const rader = p.locator('[aria-expanded="false"]', { hasText: 'kr/år' });
  const antal = await rader.count();
  if (antal !== data.analyses.length) fel(`${namn} @${bredd}: ${antal} rader att öppna, ${data.analyses.length} väntade`);
  for (let i = 0; i < antal; i += 1) await rader.first().click();
  await p.waitForTimeout(300);
  granska(`${namn} @${bredd}`, await lasText(p), krav, forbjud);
  await p.screenshot({ path: join(UT, `${namn}-${bredd}.png`), fullPage: true });
  await p.close();
};
const pafyllning = async (bredd) => {
  const p = await sida(bredd); let steg = 0;
  await p.route('**/api/invoice-history**', (r) => r.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ ...PAFYLLNING[steg], ingesting: steg === 0 ? 2 : 0 }) }));
  await p.goto(`${bas}/portfolio?magic=stub`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(800);
  const antal = () => p.evaluate(() => [...document.querySelectorAll('.fc-eyebrow')].filter((e) => /rätt-storlek/i.test(e.textContent)).length);
  const fore = await antal(); steg = 1; await p.waitForTimeout(5500); const efter = await antal();
  if (fore !== 2 || efter !== 4) fel(`påfyllning @${bredd}: ${fore} kort, sedan ${efter}; väntat 2 och 4`);
  await p.close();
};
const rummen = async (b) => {
  await pafyllning(b);
  await rummet(b, 'rummet', RUM, ['Ni betalar 60,00 kr/anställd/mån', 'Fortnox Lön med Fortnox Access kostar enligt publikt listpris 41,90 kr/anställd/mån det första året',
    `4${nbsp}344 kr första året`, 'För 1 avtal visar kortet ovan ett alternativ och dess publika listpris', 'Vi sätter ingen poäng på priset för den här raden'],
  [/34,95/, /6.012/, /2.640/, /Fortnox (Stor|Mellan)/, /344 kr\/år/, ...PRISDOM]);
  await rummet(b, 'rummet-under', RUM_UNDER, ['Vi sätter ingen poäng på priset för den här raden', 'Vi kan inte bedöma allt ni betalar mot listpris, så'], PRISDOM);
  await rummet(b, 'rummet-t1', RUM_T1, ['Vi kan inte bedöma allt ni betalar mot listpris, så', 'ingen samlad poäng'], [/under kontroll/i, /står sig/i, /behöver inte göra något/i]);
  await rummet(b, 'rummet-kredit', RUM_KREDIT, ['Ni betalar mer än verifierat listpris'], [/kan inte bedöma/i, /ingen samlad poäng/i]);
  await rummet(b, 'rummet-t2', RUM_T2, [`202${nbsp}104 kr första året`, 'För 4 avtal visar korten ovan ett alternativ och dess publika listpris'], [/under kontroll/i, /står sig/i]);
};
// En sida i taget per bredd, båda bredderna samtidigt.
await Promise.all([390, 1600].map(async (b) => { for (let i = 0; i < FALL.length; i += 1) await fakturavy(b, i); await rummen(b); }));
await browser.close(); server.close();
console.log(process.exitCode ? '✗ röda kontroller ovan' : `✓ ${FALL.length} fakturavyer, fem rum och en påfyllning vid 390 och 1600 px`);
