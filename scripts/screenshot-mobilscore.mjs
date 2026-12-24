#!/usr/bin/env node
// scripts/screenshot-mobilscore.mjs — REGEL 8 för mobilscoren i rummet (grundarbeslut 2026-10-22).
//
// Rummet byggs av produktionens funktioner: buildBranchAnchors → berikaRader → byggRum. Det enda som är
// stubbat är nätverket.
//
// KONTROLLER I DOM:EN (med motprov):
//   mobil 349    → planvalsmeningen («vi jämför inte priset mot listpriset»); aldrig ett tal per abonnemang
//                  (Z-2, 17 nov: «per abonnemang», 4 188, «Det billigaste publicerade priset är», medianens
//                  «Näst billigaste publicerade abonnemang»), «% över lägsta pris», «Samma licens utan bindning»,
//                  «Rätt prissatt», «Dela avtalet», «tio gånger», «Marknadsankaret» eller «leverantörens
//                  eget listpris»; innehavet säger «1 mottagen, inte prissatt», aldrig «1 prissatt»
//   mobil + byte → en mobilrad lagrad med byte till 269-planen (C1-1): inget «% mer», inget «Ni behåller»,
//                  ingen bytesrekommendation, ingen poäng och inget tal per abonnemang
//   mobil + E3   → 100 abonnemang och en E3-rad till listpris (C1-2): «Ingen samlad poäng», «kan inte bedöma alla» och
//                  «1 av 2 fakturor prissatta»; aldrig «Allt är under kontroll», «Era priser står sig»
//                  eller «Bättre än listpris»
//   mobil + bredbandsbyte → bytet prissatt, aldrig «0 av N fakturor», «Vägde 0» eller «inget verifierat
//                  jämförelsepris» (D1-2, E1-1)
//   kombinerad, lagrad med delar (a649404b:s form) → inget byte och inget belopp: rummet läser inga delar
//                  (S1, 11 nov, MS-13); raden säger att bytet kan vara räknat mot det billigaste
//   kombinerad, gammal → samma rad utan lagrade delar: samma besked; aldrig «Inget byte rekommenderas»,
//                  «Inga byten på bordet» eller ett löfte om vad en ny analys räknar; i båda inget tal per
//                  abonnemang (4 546 vore årskostnaden med bredbandet delad med fem abonnemang, Z-2)
//   mobil utan antal + M365 → rummet sätter ingen samlad poäng och berömmer inte (RM-R3); mobilraden säger
//                  aldrig att ett verifierat publikt pris saknas (RM-R6)
//   mobil + elbyte → elbytet kallas aldrig prissatt mot verifierat listpris (F1-1)
//   motprov      → IT-8821 (två nivåer) SKA behålla sitt byte (D1-1) och visa sitt tal per användare (Z-2:
//                  sonden kan se ett tal per enhet); en M365-rad med E3 i radtexten SKA
//                  få «Listpris för er nivå» och ett avstånd, ett
//                  rum vars ankare släppts ur nivåspärren SKA få Marknadsankaret och en poäng (sedan 22 dec når
//                  ingen kategori kortet i produktion: lönehanteringen ströks ur listan, BA-12), och en M365-rad med
//                  byte SKA få bytet
// BLIND: nätverket är stubbat; att servern skickar raderna så bevisar MS-01 och SVK, inte sonden.
//
// Kör: npm run build && node scripts/screenshot-mobilscore.mjs
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { buildBranchAnchors, berikaRader, byggRum } from '../api/invoice-history.mjs';
import { readFileSync } from 'node:fs';

const ROT = new URL('..', import.meta.url).pathname;
const BUILD = join(ROT, 'build');
const UT = join(ROT, 'results/screenshots/mobilscore');
if (!existsSync(join(BUILD, 'index.html'))) { console.error('✗ build/ saknas — kör `npm run build` först.'); process.exit(1); }

const rad = (id, supplier, category, annualCost, seats, rader = [], byteTill = null) => ({
  id, supplier, normalized_supplier: supplier, category, route: 'auto', billing_period: 'monthly', annual_cost: annualCost, seat_count: seats,
  suggested_annual_cost: byteTill, gross_saving: byteTill ? annualCost - byteTill : null,
  net_saving: byteTill ? Math.round((annualCost - byteTill) * 0.8) : null, should_switch: byteTill != null,
  created_at: `2026-11-${String(id).padStart(2, '0')}T08:00:00Z`, _rader: rader,
});
const E3 = (pris) => [{ description: 'Microsoft 365 E3', type: 'recurring_subscription', quantity: 10, unitPrice: pris, amount: pris * 10 }];
async function rumSvar(analyses) {
  const branchAnchors = await buildBranchAnchors(analyses);
  const berikade = berikaRader(analyses, branchAnchors);
  return { ok: true, analyses: berikade, watched: [], rum: byggRum(berikade, []), branchAnchors, movements: {}, email: 'e@exempel.se' };
}
const RUM = {
  mobil: await rumSvar([rad(1, 'Tele2', 'mobil', 349 * 12 * 10, 10)]),
  m365: await rumSvar([rad(2, 'Microsoft', 'saas-productivity', 500 * 12 * 10, 10,
    [{ description: 'Microsoft 365 E3', type: 'recurring_subscription', quantity: 10, unitPrice: 500, amount: 5000 }])]),
  mobilByte: await rumSvar([rad(4, 'Tele2', 'mobil', 349 * 12 * 10, 10, [], 269 * 12 * 10)]),
  mobilLon: await rumSvar([rad(5, 'Tele2', 'mobil', 349 * 12 * 100, 100), rad(6, 'Microsoft', 'saas-productivity', 416.77 * 12 * 10, 10, E3(416.77))]),
  m365Byte: await rumSvar([rad(7, 'Microsoft', 'saas-productivity', 600 * 12 * 10, 10, E3(600), 416.77 * 12 * 10)]),
  mobilBredband: await rumSvar([rad(8, 'Tele2', 'mobil', 349 * 12 * 10, 10), rad(9, 'Telia', 'bredband', 599 * 12, 1, [], 399 * 12)]),
  mobilUtanAntalM365: await rumSvar([rad(15, 'Tele2', 'mobil', 349 * 12 * 10, null),
    rad(16, 'Microsoft', 'saas-productivity', 416.77 * 12 * 10, 10, E3(416.77))]),
  kombi: await rumSvar([{ ...rad(11, 'Tele2', 'mobil', (1345 + 549) * 12, 5, [
    { type: 'recurring_subscription', description: 'Tele2 Jobbmobil Bas (5 st)', quantity: 5, unitPrice: 269, amount: 1345 },
    { type: 'recurring_subscription', description: 'Bredband 250/250 Mbit/s', amount: 549 }], (1345 + 549) * 12 - 3720),
    gross_saving: 3720, net_saving: 2976,
    bytesdelar_json: { version: 1, planvalsgrind: true, primarBrutto: 0, sekundar: { kategori: 'bredband', brutto: 3720 } } }]),
  kombiGammal: await rumSvar([{ ...rad(14, 'Tele2', 'mobil', (1345 + 549) * 12, 5, [
    { type: 'recurring_subscription', description: 'Tele2 Jobbmobil Bas (5 st)', quantity: 5, unitPrice: 269, amount: 1345 },
    { type: 'recurring_subscription', description: 'Bredband 250/250 Mbit/s', amount: 549 }], (1345 + 549) * 12 - 3720),
    gross_saving: 3720, net_saving: 2976 }]),
  mobilEl: await rumSvar([rad(12, 'Tele2', 'mobil', 349 * 12 * 10, 10), rad(13, 'Fortum', 'el', 40000, 1, [], 34000)]),
  it8821: await (async () => {
    const it = JSON.parse(readFileSync(join(ROT, 'tests/fixtures/it-8821-ms365.json'), 'utf8'));
    return rumSvar([rad(10, 'IT-Partner', 'saas-productivity', it.annualCost, it.seatCount, it.lineItems, it.expected.suggestedAnnualCost)]);
  })(),
};

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.map': 'application/json' };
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
async function sida(bredd, rum) {
  const p = await browser.newPage({ viewport: { width: bredd, height: 1100 } });
  await p.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await p.route('**/api/token', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"token":"stub"}' }));
  await p.route('**/api/invoice-history**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rum) }));
  p.on('pageerror', (e) => fel(`sidfel: ${String(e).slice(0, 160)}`));
  await p.goto(`${bas}/portfolio?magic=stub`, { waitUntil: 'networkidle' }); await p.waitForTimeout(1200);
  for (const namn of ['Tele2', 'Microsoft', 'IT-Partner', 'Fortum', 'Telia']) {
    const h = p.locator('[aria-expanded="false"]', { hasText: namn }).first();
    if (await h.count()) await h.click({ timeout: 2000 });
  }
  await p.waitForTimeout(400);
  return p;
}
const text = async (p) => (await p.innerText('body')).replace(/\s+/g, ' ');

const ANKARKORT = { ...RUM.m365, branchAnchors: { 'saas-productivity': { ...RUM.m365.branchAnchors['saas-productivity'], kraverBekraftadNiva: false } } };
for (const [bredd, namn] of [[390, 'mobil'], [1600, 'desktop']]) {
  let p = await sida(bredd, RUM.mobil);
  let t = await text(p);
  for (const re of [/vi jämför inte priset mot listpriset/, /1 mottagen, inte prissatt/i])
    if (!re.test(t)) fel(`mobil saknar ${re} (${namn})`);
  for (const re of [/per abonnemang/, /4\s188/, /Det billigaste publicerade priset är/, /Näst billigaste publicerade abonnemang/,
    /% över lägsta pris/i, /Samma licens utan bindning/, /Rätt prissatt/i, /Dela avtalet/i, /tio gånger/, /% över det billigaste/,
    /Marknadsankaret/i, /leverantörens eget listpris/, /1 prissatt leverantör/i, /Vägde 1 faktura/, /Den jämförelsen kommer/])
    if (re.test(t)) fel(`mobil säger ${re} (${namn})`);
  await p.screenshot({ path: `${UT}/mobil-${namn}.png`, fullPage: true }); await p.close();

  p = await sida(bredd, RUM.m365);
  t = await text(p);
  if (!/Listpris för er nivå/.test(t)) fel(`motprov: M365 med nivå saknar «Listpris för er nivå» (${namn})`);
  if (!/% över/.test(t)) fel(`motprov: M365 med nivå saknar ett avstånd (${namn}) — kontrollerna mäter ingenting`);
  if (!/Den jämförelsen kommer/.test(t)) fel(`motprov: M365 med nivå saknar «Den jämförelsen kommer» (${namn})`);
  await p.screenshot({ path: `${UT}/m365-${namn}.png`, fullPage: true }); await p.close();

  p = await sida(bredd, ANKARKORT);
  t = await text(p);
  if (!/Marknadsankaret/i.test(t)) fel(`motprov: rummet med ett släppt ankare saknar Marknadsankaret (${namn}) — kontrollen mäter ingenting`);
  if (!/Arvo Score .{0,40}?\d{1,3} ?\/ ?100/i.test(t)) fel(`motprov: M365 med nivå saknar en poäng (${namn})`);
  await p.close();

  // C1-1: en mobilrad lagrad med byte. Etiketterna är versaler i DOM:en, därav /i.
  p = await sida(bredd, RUM.mobilByte);
  t = await text(p);
  if (!/räknade fram ett byte som kan vara räknat mot det billigaste/i.test(t)) fel(`mobil med byte säger inte varför bytet saknas (${namn})`);
  for (const re of [/% mer/i, /Ni behåller/i, /möjlig nettobesparing/i, /rekommenderar byte/i, /Vakten · ett drag kvar/i,
    /Samma nivå kostar/i, /Arvo Score .{0,40}?\d{1,3} ?\/ ?100/i, /kan skärpas/i, /per abonnemang/, /4\s188/])
    if (re.test(t)) fel(`mobil med byte säger ${re} (${namn})`);
  await p.screenshot({ path: `${UT}/mobil-byte-${namn}.png`, fullPage: true }); await p.close();

  // C1-2: ett rum där den mesta kostnaden är omätt berömmer inte.
  p = await sida(bredd, RUM.mobilLon);
  t = await text(p);
  for (const re of [/Ingen samlad poäng/i, /1 av 2 fakturor prissatta/i, /kan inte bedöma allt ni betalar/i])
    if (!re.test(t)) fel(`mobil + E3 saknar ${re} (${namn})`);
  for (const re of [/Allt är under kontroll/i, /Era priser står sig/i, /Bättre än listpris/i, /Lugnet att ni ligger rätt/i,
    /Arvo Score .{0,40}?\d{1,3} ?\/ ?100/i, /inget verifierat jämförelsepris/i, /kunde inte mätas/i])
    if (re.test(t)) fel(`mobil + E3 säger ${re} (${namn})`);
  await p.screenshot({ path: `${UT}/mobil-lon-${namn}.png`, fullPage: true }); await p.close();

  // D1-2: en obekräftad mobilrad och ett bredbandsbyte. Bytet bär domen.
  p = await sida(bredd, RUM.mobilBredband);
  t = await text(p);
  if (!/1 av 2 fakturor prissatta mot publika listpriser/i.test(t)) fel(`mobil + bredbandsbyte saknar «1 av 2 fakturor prissatta» (${namn})`);
  for (const re of [/\b0 av \d+ fakturor/i, /inget verifierat jämförelsepris/i, /Vägde 0 fakturor/i, /\b0 prissatta/i])
    if (re.test(t)) fel(`mobil + bredbandsbyte säger ${re} (${namn})`);
  await p.screenshot({ path: `${UT}/mobil-bredband-${namn}.png`, fullPage: true }); await p.close();

  // Motprov (D1-1): IT-8821 med två nivåer behåller sitt like-for-like-byte.
  p = await sida(bredd, RUM.it8821);
  t = await text(p);
  if (!/Ni behåller/i.test(t) && !/möjlig nettobesparing/i.test(t)) fel(`motprov: IT-8821 saknar bytet (${namn})`);
  if (/räknade fram ett byte/i.test(t)) fel(`motprov: IT-8821 får mobilens förklaring (${namn})`);
  if (!/per användare/.test(t)) fel(`motprov: IT-8821 saknar sitt tal per användare (${namn}) — Z-2-kontrollerna mäter ingenting`);
  // E1-1 och E1-5: bytesraden är prissatt och säger inte emot sitt byte.
  for (const re of [/Vägde 0 fakturor/i, /\b0 prissatta/i, /Vi sätter varken avstånd eller poäng här/i])
    if (re.test(t)) fel(`IT-8821 säger ${re} (${namn})`);
  if (!/säger vi inget om/i.test(t)) fel(`IT-8821 saknar bytesradens underlag (${namn})`);
  for (const re of [/räknat mot listpriset för det som står på fakturan/i, /\d+% mer/i])
    if (re.test(t)) fel(`IT-8821 säger ${re} (${namn})`);
  await p.screenshot({ path: `${UT}/it8821-${namn}.png`, fullPage: true }); await p.close();

  // S1 (11 nov): en kombinerad rad visar inget lagrat byte, med eller utan lagrade delar (MS-13, RM-R1).
  for (const [fall, rum] of [['kombi', RUM.kombi], ['kombi-gammal', RUM.kombiGammal]]) {
    p = await sida(bredd, rum);
    t = await text(p);
    if (!/räknade fram ett byte som kan vara räknat mot det billigaste/i.test(t)) fel(`${fall} saknar förklaringen (${namn})`);
    for (const re of [/Inget byte rekommenderas/i, /Inga byten på bordet/i, /\d+\s?% mer/i, /2 976/, /Bytet gäller bredbandet/i,
      /Analyseras fakturan igen/i, /Arvo Score .{0,40}?\d{1,3} ?\/ ?100/i, /kan skärpas/i,
      /per abonnemang/, /4\s546/, /Det billigaste publicerade priset är/])
      if (re.test(t)) fel(`${fall} säger ${re} (${namn})`);
    await p.screenshot({ path: `${UT}/${fall}-${namn}.png`, fullPage: true }); await p.close();
  }

  // RM-R3 och RM-R6: en mobilrad utan antal bredvid en M365-rad till listpris.
  p = await sida(bredd, RUM.mobilUtanAntalM365);
  t = await text(p);
  if (!/Ingen samlad poäng/i.test(t)) fel(`mobil utan antal + M365 saknar «Ingen samlad poäng» (${namn})`);
  if (!/vi vet inte vilken produkt ni har/i.test(t)) fel(`mobil utan antal saknar planvalsmeningen (${namn})`);
  for (const re of [/Allt är under kontroll/i, /Era priser står sig/i, /Bättre än listpris/i, /inget verifierat publikt pris/i,
    /Arvo Score .{0,40}?\d{1,3} ?\/ ?100/i])
    if (re.test(t)) fel(`mobil utan antal + M365 säger ${re} (${namn})`);
  await p.screenshot({ path: `${UT}/mobil-utan-antal-m365-${namn}.png`, fullPage: true }); await p.close();

  // F1-1: ett elbyte är Arvos bedömning, inte ett verifierat publikt listpris.
  p = await sida(bredd, RUM.mobilEl);
  t = await text(p);
  for (const re of [/Vägde 1 faktura/i, /Vi jämförde 1 faktura/i, /kan skärpas mot verifierat listpris/i,
    /grundat på era bytesmål · publika listpriser/i, /\b1 prissatt/i])
    if (re.test(t)) fel(`mobil + el säger ${re} (${namn})`);
  if (!/bytena står på raderna/i.test(t)) fel(`mobil + el saknar «bytena står på raderna» (${namn})`);
  await p.screenshot({ path: `${UT}/mobil-el-${namn}.png`, fullPage: true }); await p.close();

  // Motprov: en M365-rad med bekräftad nivå och byte behåller bytet.
  p = await sida(bredd, RUM.m365Byte);
  t = await text(p);
  if (!/Ni behåller/i.test(t) && !/möjlig nettobesparing/i.test(t)) fel(`motprov: M365 med byte saknar bytet (${namn}) — kontrollerna mäter ingenting`);
  await p.close();
  console.log(`${namn}: kontroller körda`);
}
await browser.close(); server.close();
console.log(process.exitCode ? '✗ FEL — se ovan' : `✓ Klart: ${UT}`);
