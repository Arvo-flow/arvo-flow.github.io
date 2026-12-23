#!/usr/bin/env node
// scripts/screenshot-utskick.mjs — REGEL 8 för beskeden när ett mejl inte gick iväg (lib/utskick.js, UT-05).
//
// KONTROLLER: rummets och menyns inloggning och offertformuläret säger «skickat» bara när servern svarat ja,
//   säger att det inte gick vid ett nej, och låter kunden försöka igen.
// Motprov: SONDENS_ROT=<träd med mains build/> ska ge röda kontroller.
//
// Kör: npm run build && node scripts/screenshot-utskick.mjs
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, mkdtemp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const HAR = new URL('..', import.meta.url).pathname;
const BUILD = join(process.env.SONDENS_ROT ?? HAR, 'build');
const UT = join(HAR, 'results/screenshots/utskick');
if (!existsSync(join(BUILD, 'index.html'))) { console.error(`✗ ${BUILD} saknas — kör \`npm run build\` först.`); process.exit(1); }
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/flow/, '') || '/';
  const fil = join(BUILD, p);
  const stat = existsSync(fil) && extname(fil);
  res.writeHead(200, { 'Content-Type': stat ? MIME[extname(fil)] ?? 'application/octet-stream' : 'text/html' });
  res.end(await readFile(stat ? fil : join(BUILD, 'index.html')));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const bas = `http://127.0.0.1:${server.address().port}/flow`;
await mkdir(UT, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
const fel = (m) => { console.error(`✗ ${m}`); process.exitCode = 1; };
const text = async (p) => (await p.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ');
const sida = async (bredd, svar) => {
  const p = await browser.newPage({ viewport: { width: bredd, height: 1000 } });
  await p.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await p.route('**/api/token', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"token":"stub"}' }));
  for (const [vag, [status, kropp]] of Object.entries(svar)) await p.route(`**${vag}`, (r) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(kropp) }));
  p.on('pageerror', (e) => fel(`sidfel: ${String(e).slice(0, 160)}`));
  return p;
};
const granska = async (p, ctx, krav, forbjud) => {
  await p.waitForTimeout(500);
  const t = await text(p);
  for (const s of krav) if (!t.includes(s)) fel(`${ctx}: «${s}» saknas`);
  for (const s of forbjud) if (t.includes(s)) fel(`${ctx}: «${s}» visas`);
  const bred = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (bred > 0) fel(`${ctx}: ${bred} px vågrät rullning`);
  await p.screenshot({ path: join(UT, `${ctx.replace(/[^a-z0-9]+/gi, '-')}.png`) });
};
const LANK = '/api/auth/request-magic-link';
const JA = [200, { ok: true }]; const NEJ = [502, { error: 'nej' }];
const rummet = async (b, namn, svar, krav, forbjud) => {
  const p = await sida(b, { [LANK]: svar, '/api/invoice-history**': [200, { analyses: [], watched: [] }] });
  await p.goto(`${bas}/portfolio`, { waitUntil: 'networkidle' });
  await p.locator('input[autocomplete="email"]').first().fill('kund@example.se');
  await p.getByRole('button', { name: 'Skicka länk' }).first().click();
  await granska(p, `rummet ${namn} ${b}`, krav, forbjud);
  await p.locator('.ab-msg').first().scrollIntoViewIfNeeded().catch(() => {});
  await p.screenshot({ path: join(UT, `rummet-${namn}-${b}.png`) });
  await p.close();
};
// Offertformulärets svar kommer ur den riktiga handlern (tests/fakturakedjan/kor.mjs): en kategori som går till offert.
const { MOTPROV } = await import(pathToFileURL(join(HAR, 'tests/fakturakedjan/fall.mjs')).href);
const f = structuredClone(MOTPROV.find((x) => x.id === 'motprov·bredband'));
Object.assign(f.extraktion, { supplier: 'Larmbolaget', description: 'Larm och bevakning', connection_speed_mbit: null,
  lineItems: [{ ...f.extraktion.lineItems[0], description: 'Larm och bevakning' }] });
Object.assign(f.kategorisering, { category: 'larm-bevakning', normalizedSupplier: 'Larmbolaget' });
const dir = await mkdtemp(join(tmpdir(), 'utskick-'));
await writeFile(join(dir, 'fall.json'), JSON.stringify([{ ...f, id: 'offert' }]));
const k = spawnSync(process.execPath, ['--import', './tests/fakturakedjan/register.mjs', 'tests/fakturakedjan/kor.mjs', join(dir, 'fall.json')],
  { cwd: HAR, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, FAKTURAKEDJAN_SVAR: '1' } });
const utrad = (k.stdout ?? '').split('\n').find((l) => l.startsWith('FAKTURAKEDJAN:'));
const OFFERT = utrad ? JSON.parse(utrad.slice('FAKTURAKEDJAN:'.length))[0].svar : null;
if (OFFERT?.route !== 'auto' || !OFFERT.recommendation?.requiresQuote) { console.error(`✗ premissen: handlern gav inget offertläge: ${JSON.stringify(OFFERT).slice(0, 400)} ${(k.stderr ?? '').slice(-300)}`); process.exit(1); }
const offert = async (b, namn, svar, krav, forbjud, igen) => {
  const p = await sida(b, { '/api/test-invoice': [200, OFFERT], '/api/quote-request': svar });
  await p.goto(`${bas}/testa-faktura`, { waitUntil: 'networkidle' });
  await p.setInputFiles('input[type="file"]', join(HAR, 'test-pdfs/crayon-m365-azure.pdf'));
  await p.getByRole('button', { name: /Analysera fakturan/i }).first().click();
  const epost = p.getByPlaceholder(/dit skickar vi offertsammanställningen/);
  await epost.waitFor({ timeout: 45000 });
  await epost.fill('kund@example.se');
  await p.locator('form:has(input[placeholder="Ditt namn"]) input[type="checkbox"]').check({ force: true });
  const knapp = p.getByRole('button', { name: /Starta offertprocessen/ });
  await knapp.click();
  await granska(p, `offert ${namn} ${b}`, krav, forbjud);
  if (igen && !(await knapp.isEnabled())) fel(`offert ${namn} ${b}: kunden kan inte försöka igen`);
  await p.close();
};
await Promise.all([390, 1600].map(async (b) => {
  await rummet(b, 'ja', JA, ['en inloggningslänk är på väg till kund@example.se'], ['kunde inte skicka']);
  await rummet(b, 'nej', NEJ, ['Vi kunde inte skicka länken just nu. Försök igen om en stund.'], ['är på väg']);
  await offert(b, 'ja', [200, { ok: true, bekraftelseSkickad: true }], ['Tack! Bekräftelse är skickad till din e-post. Vi återkommer'], []);
  await offert(b, 'utan kvitto', [200, { ok: true, bekraftelseSkickad: false }], ['Tack! Vi har tagit emot förfrågan, men bekräftelsen gick inte att skicka till din e-post. Vi återkommer'], ['Bekräftelse är skickad']);
  await offert(b, 'nej', NEJ, ['Något gick fel. Försök igen om en stund.'], ['Tack!'], true);
}));
await browser.close(); server.close();
console.log(process.exitCode ? '✗ röda kontroller ovan' : '✓ rummets inloggning och offertformuläret vid 390 och 1600 px');
