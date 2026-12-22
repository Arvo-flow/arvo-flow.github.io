#!/usr/bin/env node
// scripts/screenshot-prisbesked.mjs — REGEL 8 för löftessaneringens prisbesked (CTO-beslutet 18 dec, KM-19, del 1 och 1b).
//
// KONTROLLER I DOM:EN (sidans hela text, också hopfällda FAQ-svar, via textContent):
//   startsidan, /bias, /villkor, /intelligence och /aktivera bär aldrig de gamla arvodes- och avgiftsbeskeden:
//   «syns i era/dina böcker», «landat», «börjat gälla», «efter genomfört byte», «kontrakterade besparing»,
//   «Inga fasta avgifter», «enda intäkt», «tjänar pengar bara när», «Ni behåller 80 %», «Ett erbjudande. Inga val»,
//   «kr/år netto», «Nettobesparing/år», «Arvo tar 20 % av det»
//   och de bär registrets besked: «20 % av första årets besparing» och «tre månader efter att det nya avtalet
//   aktiverats», /bias och villkoren Arvo Intelligence för «1 995 kr/mån och avtalas separat».
//   Fakturavyn (motprov·bredband, ett byte, körd genom handlern med tests/fakturakedjan/kor.mjs): beräkningsunderlaget
//   säger «Arvos arvode, en gång» och «Er nettobesparing första året», och inget arvode står som ett belopp per år.
//   Rummet (en lagrad bredbandsrad med byte, raden utfälld så att bytesrutan «Ni behåller» syns, T-4): radmärket
//   säger «+3 648 kr första året», och nettotalet följs aldrig av en period per år någonstans i vyn (S-6); samma prov
//   för fakturavyns netto.
// Motprov: SONDENS_ROT=<träd med mains build/> ska ge röda kontroller, annars bevisar sonden bara att orden saknas.
// BLIND: mejlen prövas av KM-19 och PM-07 i sviten, inte här. Sidor som inte är routade (LandingJuli26) renderas inte.
//
// Kör: npm run build && node scripts/screenshot-prisbesked.mjs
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
const UT = join(HAR, 'results/screenshots/prisbesked');
if (!existsSync(join(BUILD, 'index.html'))) { console.error(`✗ ${BUILD} saknas — kör \`npm run build\` först.`); process.exit(1); }

// ── Fakturavyn: ett riktigt bytessvar ur handlern (samma fall som sviten kör) ──────────────────────────────
const { MOTPROV } = await import(pathToFileURL(join(HAR, 'tests/fakturakedjan/fall.mjs')).href);
const dir = await mkdtemp(join(tmpdir(), 'prisbesked-'));
await writeFile(join(dir, 'fall.json'), JSON.stringify(MOTPROV.filter((f) => f.id === 'motprov·bredband')));
const k = spawnSync(process.execPath, ['--import', './tests/fakturakedjan/register.mjs', 'tests/fakturakedjan/kor.mjs',
  join(dir, 'fall.json')], { cwd: HAR, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, FAKTURAKEDJAN_SVAR: '1' } });
const utrad = (k.stdout ?? '').split('\n').find((l) => l.startsWith('FAKTURAKEDJAN:'));
if (!utrad) { console.error(`✗ handlern gav inget svar: ${(k.stderr ?? '').slice(-800)}`); process.exit(1); }
const SVAR = JSON.parse(utrad.slice('FAKTURAKEDJAN:'.length))[0].svar;
if (!SVAR?.calculationChain?.arvoFee) { console.error('✗ premissen: bytesfallet bär ingen beräkningskedja'); process.exit(1); }

// ── Rummet: en lagrad bredbandsrad med byte, byggd med produktionens funktioner ─────────────────────────────
const { buildBranchAnchors, berikaRader, byggRum } = await import(pathToFileURL(join(HAR, 'api/invoice-history.mjs')).href);
const rad = { id: 1, supplier: 'Telia', normalized_supplier: 'Telia', category: 'bredband', route: 'auto', annual_cost: 8388,
  seat_count: 1, should_switch: true, gross_saving: 4560, net_saving: 3648, suggested_annual_cost: 3828,
  suggested_supplier: 'Tele2', billing_period: 'monthly', created_at: '2026-12-01T08:00:00Z', lead_finding_json: null };
const ankare = await buildBranchAnchors([rad]);
const berikade = berikaRader([rad], ankare);
const RUM = { ok: true, analyses: berikade, watched: [], rum: byggRum(berikade, []), branchAnchors: ankare, movements: {}, email: 'e@exempel.se' };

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
const lasText = async (p) => (await p.evaluate(() => document.body.textContent)).replace(/\s+/g, ' ');

const GAMLA = [/syns i (era|dina)\s+(egna\s+)?böcker/i, /\blandat\b/i, /börjat gälla/i, /efter genomfört byte/i,
  /kontrakterad\w* (besparing|priser)/i, /inga fasta avgifter/i, /ingen fast avgift/i, /enda intäkt/i,
  /tjänar pengar bara när/i, /utan kostnad tills/i, /behåller\s*80\s*%/i, /Ett erbjudande\. Inga val/i,
  /kr\/år netto/i, /Nettobesparing\/år/i, /Arvo tar 20\s*% av det/i];
const KORT = ['20 % av första årets besparing', 'tre månader efter att det nya avtalet aktiverats'];
const SIDOR = [
  { namn: 'startsidan', bana: '/', krav: KORT },
  { namn: 'bias', bana: '/bias', krav: [...KORT, 'Arvo Intelligence, den löpande bevakningen, kostar 1 995 kr/mån och avtalas separat'] },
  { namn: 'villkor', bana: '/villkor', krav: ['1 995 kr/mån och avtalas separat', '3 månader efter att det nya avtalet aktiverats'] },
  { namn: 'intelligence', bana: '/intelligence', krav: ['Vid ett byte tar Arvo 20 % av första årets besparing'] },
  { namn: 'aktivera', bana: '/aktivera', krav: ['Vid ett byte tar Arvo 20 % av första årets besparing'] },
];
// S-6 (andra blicken på del 1b): ett ord kan stå i en annan rad än talet. Kontrollen prövar därför själva nettotalet:
// följs det någonstans av en period per år är beskedet fel, var i vyn det än står.
const nettoPerAr = (n) => new RegExp(`${Math.round(n).toLocaleString('sv-SE').replace(/\s/g, '\\s?')}\\s*kr\\s*(\\/\\s*år|per år)`);
const granska = (ctx, t, krav) => {
  for (const re of GAMLA) { const m = t.match(re); if (m) fel(`${ctx}: gammalt besked «${t.slice(Math.max(0, m.index - 40), m.index + 40)}»`); }
  for (const kr of krav) if (!t.includes(kr)) fel(`${ctx}: «${kr}» saknas`);
};
const stubbar = async (p) => {
  await p.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await p.route('**/api/token', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"token":"stub"}' }));
  p.on('pageerror', (e) => fel(`sidfel: ${String(e).slice(0, 160)}`));
};

for (const bredd of [390, 1600]) {
  for (const s of SIDOR) {
    const p = await browser.newPage({ viewport: { width: bredd, height: 1100 } });
    await stubbar(p);
    await p.goto(`${bas}${s.bana}`, { waitUntil: 'networkidle' });
    // Rulla igenom sidan: innehåll som tänds när det rullas in i vyn ska finnas när texten läses.
    await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } });
    await p.waitForTimeout(600);
    granska(`${s.namn} @${bredd}`, await lasText(p), s.krav);
    await p.screenshot({ path: join(UT, `${s.namn}-${bredd}.png`), fullPage: true });
    await p.close();
  }

  // Fakturavyn med beräkningsunderlaget öppnat.
  {
    const p = await browser.newPage({ viewport: { width: bredd, height: 1100 } });
    await stubbar(p);
    await p.route('**/api/test-invoice', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SVAR) }));
    await p.goto(`${bas}/testa-faktura`, { waitUntil: 'networkidle' });
    await p.setInputFiles('input[type="file"]', join(HAR, 'test-pdfs/crayon-m365-azure.pdf'));
    await p.getByRole('button', { name: /Analysera fakturan/i }).first().click();
    await p.waitForSelector('text=Hur vi räknar', { timeout: 45000 });
    await p.waitForTimeout(1500);
    // Underlaget («Hur vi räknar») är hopfällt, och i det beräkningskedjan («Beräkningsunderlag»): två DOM-klick
    // (e-postgrinden kan ligga ovanpå), som i scripts/screenshot-hardvara.mjs.
    await p.getByText('Hur vi räknar').first().evaluate((e) => e.click());
    await p.waitForSelector('text=Beräkningsunderlag', { timeout: 10000 });
    await p.getByText('Beräkningsunderlag').first().evaluate((e) => e.closest('[role="button"]').click());
    await p.waitForSelector('text=/Bruttobesparing/i', { timeout: 10000 });
    await p.waitForTimeout(800);
    const t = await lasText(p);
    const ctx = `fakturavyn @${bredd}`;
    granska(ctx, t, ['Arvos arvode, en gång', 'Er nettobesparing första året']);
    // Det gamla: arvodet som ett negativt belopp per år, och nettot «+X kr/år» direkt efter «Er nettobesparing».
    const m = t.match(/−\s?[\d\s]+\s?kr\/år/) ?? t.match(/Er nettobesparing\s*\+/) ?? t.match(nettoPerAr(SVAR.recommendation.netSaving));
    if (m) fel(`${ctx}: arvodet eller nettot står per år «${t.slice(Math.max(0, m.index - 40), m.index + 40)}»`);
    await p.screenshot({ path: join(UT, `fakturavyn-${bredd}.png`), fullPage: true });
    await p.close();
  }

  // Rummet med ett lagrat byte.
  {
    const p = await browser.newPage({ viewport: { width: bredd, height: 1400 } });
    await stubbar(p);
    await p.route('**/api/invoice-history**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(RUM) }));
    await p.goto(`${bas}/portfolio?magic=stub`, { waitUntil: 'networkidle' });
    await p.waitForTimeout(1200);
    // T-4 (andra blicken på del 1c): bytesrutan («Ni behåller») renderas först när raden fälls ut.
    const rad1 = p.locator('[aria-expanded="false"]', { hasText: 'Telia' }).first();
    if (await rad1.count()) await rad1.click({ timeout: 2000 });
    await p.waitForTimeout(500);
    const t = await lasText(p);
    const ctx = `rummet @${bredd}`;
    granska(ctx, t, ['Möjlig nettobesparing', '+3 648 kr första året', 'Ni behåller']);
    const m = t.match(nettoPerAr(rad.net_saving)) ?? t.match(/kr\/år\s*i möjlig nettobesparing/);
    if (m) fel(`${ctx}: nettot står per år «${t.slice(Math.max(0, m.index - 40), m.index + 40)}»`);
    await p.screenshot({ path: join(UT, `rummet-${bredd}.png`), fullPage: true });
    await p.close();
  }
}
await browser.close();
server.close();
console.log(process.exitCode ? '✗ sonden fann fel' : '✓ prisbeskedet är registrets på fem sidor, i fakturavyn och i rummet');
