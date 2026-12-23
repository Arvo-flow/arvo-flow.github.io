#!/usr/bin/env node
// scripts/screenshot-utskick.mjs — REGEL 8 för beskeden när ett mejl inte gick iväg (lib/utskick.js, UT-05).
//
// KONTROLLER: rummets och menyns inloggning och offertformuläret säger «skickat» bara när servern svarat ja,
//   säger att det inte gick vid ett nej, och låter kunden försöka igen. Detsamma i fakturavyns fyra andra formulär:
//   beställningen av underlaget (skriven tecken för tecken, med varje kombination av ja och nej), nedladdningen,
//   e-postgrinden och Intelligence-anmälan. Antalet anrop räknas, så en andra beställning syns.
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
const UT = join(HAR, 'results/screenshots', process.env.SONDENS_ROT ? 'utskick-motprov' : 'utskick');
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
// Fakturavyns övriga formulär: ett svar med byte ur handlern (motprov·bredband).
const kb = await (async () => {
  await writeFile(join(dir, 'byte.json'), JSON.stringify([MOTPROV.find((x) => x.id === 'motprov·bredband')]));
  const r = spawnSync(process.execPath, ['--import', './tests/fakturakedjan/register.mjs', 'tests/fakturakedjan/kor.mjs', join(dir, 'byte.json')],
    { cwd: HAR, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, FAKTURAKEDJAN_SVAR: '1' } });
  const rad = (r.stdout ?? '').split('\n').find((l) => l.startsWith('FAKTURAKEDJAN:'));
  return rad ? JSON.parse(rad.slice('FAKTURAKEDJAN:'.length))[0].svar : null;
})();
if (!(kb?.recommendation?.netSaving > 0)) { console.error('✗ premissen: handlern gav inget byte'); process.exit(1); }
const BEST = '/api/send-confirmation'; const ANALYS = '/api/send-analysis'; const ANMALAN = '/api/activate-intelligence';
const vy = async (b, svar, grind = false) => {
  const p = await sida(b, { '/api/test-invoice': [200, kb], ...svar });
  p.anrop = {}; p.adresser = [];
  p.on('request', (r) => { const v = new URL(r.url()).pathname; if (!svar[v]) return; p.anrop[v] = (p.anrop[v] ?? 0) + 1; p.adresser.push(r.postDataJSON()?.email); });
  if (!grind) await p.addInitScript(() => localStorage.setItem('arvo_gate_passed', '1'));
  await p.goto(`${bas}/testa-faktura`, { waitUntil: 'networkidle' });
  await p.setInputFiles('input[type="file"]', join(HAR, 'test-pdfs/crayon-m365-azure.pdf'));
  await p.getByRole('button', { name: /Analysera fakturan/i }).first().click();
  await p.waitForSelector('.bh-dl', { timeout: 45000 }); await p.waitForTimeout(600);
  return p;
};
const lika = (ctx, fick, vill) => { if (JSON.stringify(fick) !== JSON.stringify(vill)) fel(`${ctx}: ${JSON.stringify(fick)}, väntade ${JSON.stringify(vill)}`); };
const klick = async (ctx, l) => { try { await l.click({ timeout: 3000 }); } catch { fel(`${ctx}: knappen går inte att klicka`); } };
const skriv = async (ctx, l) => { try { await l.click({ timeout: 3000 }); await l.pressSequentially('kund@example.se', { timeout: 4000 }); } catch { fel(`${ctx}: adressen går inte att skriva klart`); } };
const OKB = [200, { ok: true, bekraftelseSkickad: true }]; const UTAN = [200, { ok: true, bekraftelseSkickad: false }]; const FEM = [500, { error: 'nej' }];
const bestall = async (b, namn, svar, krav, forbjud, anrop) => {
  const p = await vy(b, svar); const ctx = `bestallning ${namn} ${b}`;
  await klick(ctx, p.getByRole('button', { name: /Beställ besparingsunderlaget/ }).first());
  await skriv(ctx, p.getByPlaceholder('din@epost.se').last());
  await klick(ctx, p.getByRole('button', { name: /Beställ underlaget/ }).last()); await p.waitForTimeout(400);
  await granska(p, ctx, krav, forbjud);
  const igen = p.getByRole('button', { name: /Beställ underlaget/ }).last();
  if (await igen.count()) { await igen.click({ timeout: 2000 }).catch(() => {}); await p.waitForTimeout(300); }
  lika(`${ctx} anrop`, p.anrop[BEST], anrop); lika(`${ctx} adresser`, [...new Set(p.adresser)], ['kund@example.se']);
  await p.close();
};
const MOTTAGEN = 'Vi har tagit emot er beställning av ett besparingsunderlag.';
const formularen = async (b) => {
  await bestall(b, 'ja', { [BEST]: OKB, [ANALYS]: JA }, [MOTTAGEN], ['gick inte att skicka'], 1);
  await bestall(b, 'analysen nej', { [BEST]: OKB, [ANALYS]: FEM }, [MOTTAGEN], ['kunde inte'], 1);
  await bestall(b, 'kunden nej', { [BEST]: UTAN, [ANALYS]: FEM }, [MOTTAGEN, 'Bekräftelsen gick inte att skicka till kund@example.se.'], [], 1);
  await bestall(b, 'larmet nej', { [BEST]: NEJ, [ANALYS]: JA }, ['Vi kunde inte ta emot beställningen. Försök igen om en stund.'], [MOTTAGEN], 2);
  {
    const p = await vy(b, { [ANALYS]: FEM }); const ctx = `nedladdning nej ${b}`;
    await klick(ctx, p.locator('.bh-dl')); await skriv(ctx, p.getByPlaceholder('din@epost.se').last());
    const knapp = p.getByRole('button', { name: /Skicka analysen/ }).last();
    await klick(ctx, knapp); await granska(p, ctx, ['Något gick fel — försök igen.'], ['Analysen är skickad!']);
    await klick(ctx, knapp); await p.waitForTimeout(300); lika(`${ctx} anrop`, p.anrop[ANALYS], 2); await p.close();
  }
  {
    const p = await vy(b, { [ANALYS]: FEM }, true); const ctx = `grinden nej ${b}`;
    await skriv(ctx, p.getByPlaceholder('din@epost.se').last());
    // Knappens text ska synas också när pekaren ligger över den (KN-01): antalet ljusa pixlar får inte rasa.
    const ljusa = async () => { const r = await p.getByRole('button', { name: /Skicka analysen/ }).last().boundingBox();
      // Bara knappens mitt, vänster om pilen: kanterna är ljusa av kortet runt om, och pilen låg alltid ovanpå lagret.
      const bild = (await p.screenshot({ clip: { x: r.x + r.width / 2 - 70, y: r.y + 12, width: 115, height: r.height - 24 } })).toString('base64');
      return p.evaluate(async (d) => { const i = new Image(); i.src = `data:image/png;base64,${d}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
        const x = c.getContext('2d'); x.drawImage(i, 0, 0); const q = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let j = 0; j < q.length; j += 4) if (q[j] > 200 && q[j + 1] > 220 && q[j + 2] > 220) n += 1; return n; }, bild); };
    await p.mouse.move(2, 2); await p.waitForTimeout(400); const vila = await ljusa();
    await p.getByRole('button', { name: /Skicka analysen/ }).last().hover(); await p.waitForTimeout(500); const over = await ljusa();
    if (!(vila > 100 && over > vila * 0.8)) fel(`${ctx}: knappens text försvinner under pekaren (${vila} ljusa pixlar i vila, ${over} under pekaren)`);
    await klick(ctx, p.getByRole('button', { name: /Skicka analysen/ }).last());
    await granska(p, ctx, ['Vi kunde inte skicka analysen. Försök igen, eller läs den här.'], []);
    await klick(ctx, p.getByRole('button', { name: 'läs den här' })); await p.waitForTimeout(200);
    if ((await text(p)).includes('vi skickar analysen direkt')) fel(`${ctx}: grinden står kvar`);
    await p.close();
  }
  for (const [namn, svar, krav, forbjud] of [['ja', OKB, ['Briefing på väg', 'är skickad.'], ['gick inte att skicka']], ['kunden nej', UTAN, ['Anmälan mottagen', 'gick inte att skicka.'], ['Briefing på väg']], ['larmet nej', NEJ, ['Något gick fel — försök igen.'], ['Anmälan mottagen']]]) {
    const p = await vy(b, { [ANMALAN]: svar }); const ctx = `anmalan ${namn} ${b}`;
    await klick(ctx, p.getByRole('button', { name: /Aktivera Arvo Intelligence/ }).first()); await skriv(ctx, p.locator('.ac-email-input'));
    await klick(ctx, p.locator('form:has(.ac-email-input) button[type="submit"]')); await granska(p, ctx, krav, forbjud); await p.close();
  }
};
await Promise.all([390, 1600].map(async (b) => {
  await formularen(b);
  await rummet(b, 'ja', JA, ['en inloggningslänk är på väg till kund@example.se'], ['kunde inte skicka']);
  await rummet(b, 'nej', NEJ, ['Vi kunde inte skicka länken just nu. Försök igen om en stund.'], ['är på väg']);
  await offert(b, 'ja', [200, { ok: true, bekraftelseSkickad: true }], ['Tack! Bekräftelse är skickad till din e-post. Vi återkommer'], []);
  await offert(b, 'utan kvitto', [200, { ok: true, bekraftelseSkickad: false }], ['Tack! Vi har tagit emot förfrågan, men bekräftelsen gick inte att skicka till din e-post. Vi återkommer'], ['Bekräftelse är skickad']);
  await offert(b, 'nej', NEJ, ['Något gick fel. Försök igen om en stund.'], ['Tack!'], true);
}));
await browser.close(); server.close();
console.log(process.exitCode ? '✗ röda kontroller ovan' : '✓ rummets inloggning, offertformuläret och fakturavyns fyra andra formulär vid 390 och 1600 px');
