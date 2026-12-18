#!/usr/bin/env node
// scripts/screenshot-prisbesked.mjs — REGEL 8 för löftessaneringens prisbesked (CTO-beslutet 18 dec, KM-19).
//
// KONTROLLER I DOM:EN (sidans hela text, också hopfällda FAQ-svar, via textContent):
//   startsidan, /bias och /villkor bär aldrig de gamla arvodes- och avgiftsbeskeden: «syns i era/dina böcker»,
//   «landat», «börjat gälla», «efter genomfört byte», «kontrakterade besparing», «Inga fasta avgifter»,
//   «enda intäkt», «tjänar pengar bara när»
//   och de bär registrets besked: «20 % av första årets besparing» (startsidan, /bias) och «tre månader efter att det
//   nya avtalet aktiverats» (startsidan, /bias), villkorens «1 995 kr/mån och avtalas separat»
// Motprov: SONDENS_ROT=<träd med mains build/> ska ge röda kontroller, annars bevisar sonden bara att orden saknas.
// BLIND: fakturavyn, rummet och mejlen prövas av KM-05 och KM-19 i sviten, inte här.
//
// Kör: npm run build && node scripts/screenshot-prisbesked.mjs
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname } from 'node:path';

const ROT = process.env.SONDENS_ROT ?? new URL('..', import.meta.url).pathname;
const BUILD = join(ROT, 'build');
const UT = join(new URL('..', import.meta.url).pathname, 'results/screenshots/prisbesked');
if (!existsSync(join(BUILD, 'index.html'))) { console.error(`✗ ${BUILD} saknas — kör \`npm run build\` först.`); process.exit(1); }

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

const GAMLA = [/syns i (era|dina)\s+(egna\s+)?böcker/i, /\blandat\b/i, /börjat gälla/i, /efter genomfört byte/i,
  /kontrakterad\w* (besparing|priser)/i, /inga fasta avgifter/i, /ingen fast avgift/i, /enda intäkt/i,
  /tjänar pengar bara när/i, /utan kostnad tills/i];
const SIDOR = [
  { namn: 'startsidan', bana: '/', krav: ['20 % av första årets besparing', 'tre månader efter att det nya avtalet aktiverats'] },
  { namn: 'bias', bana: '/bias', krav: ['20 % av första årets besparing', 'tre månader efter att det nya avtalet aktiverats'] },
  { namn: 'villkor', bana: '/villkor', krav: ['1 995 kr/mån och avtalas separat', '3 månader efter att det nya avtalet aktiverats'] },
];
for (const bredd of [390, 1600]) {
  for (const s of SIDOR) {
    const p = await browser.newPage({ viewport: { width: bredd, height: 1100 } });
    await p.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    p.on('pageerror', (e) => fel(`sidfel: ${String(e).slice(0, 160)}`));
    await p.goto(`${bas}${s.bana}`, { waitUntil: 'networkidle' });
    // Rulla igenom sidan: innehåll som tänds när det rullas in i vyn ska finnas när texten läses.
    await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } });
    await p.waitForTimeout(600);
    const t = (await p.evaluate(() => document.body.textContent)).replace(/\s+/g, ' ');
    await p.screenshot({ path: join(UT, `${s.namn}-${bredd}.png`), fullPage: true });
    const ctx = `${s.namn} @${bredd}`;
    for (const re of GAMLA) { const m = t.match(re); if (m) fel(`${ctx}: gammalt besked «${t.slice(Math.max(0, m.index - 40), m.index + 40)}»`); }
    for (const k of s.krav) if (!t.includes(k)) fel(`${ctx}: «${k}» saknas`);
    await p.close();
  }
}
await browser.close();
server.close();
console.log(process.exitCode ? '✗ sonden fann fel' : '✓ prisbeskedet är registrets på startsidan, /bias och /villkor, med motprov');
