#!/usr/bin/env node
// scripts/screenshot-sparren.mjs — REGEL 8 för spärren efter tio analyser (GK-06..10).
//
// KONTROLLER, i 390 och 1600 px: den som använt sina fria analyser ser att det är inloggning som gäller, får en länk eller
//   ett besked att det inte gick, och kan stänga rutan. En inloggad kund analyserar vidare. Serverns egen spärr går att
//   stänga, och analysen under den går att läsa. En bunt skickar rummets nyckel och inloggningen med varje faktura.
//   Taket per dygn säger en väg som finns, också för en bunt. Inloggningslänken öppnas i en andra flik: sessionen sparas,
//   den första fliken märker det och analyserar vidare. Rummet säger att analyser finns från före inloggningen, och
//   dess filväljare skickar filen. Motprov: SONDENS_ROT=<träd med mains build/> ska ge röda kontroller.
//
// Kör: npm run build && node scripts/screenshot-sparren.mjs
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const HAR = new URL('..', import.meta.url).pathname;
const BUILD = join(process.env.SONDENS_ROT ?? HAR, 'build');
const UT = join(HAR, 'results/screenshots', process.env.SONDENS_ROT ? 'sparren-motprov' : 'sparren');
if (!existsSync(join(BUILD, 'index.html'))) { console.error(`✗ ${BUILD} saknas — kör \`npm run build\` först.`); process.exit(1); }
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/flow/, '') || '/';
  const fil = join(BUILD, p); const stat = existsSync(fil) && extname(fil);
  res.writeHead(200, { 'Content-Type': stat ? MIME[extname(fil)] ?? 'application/octet-stream' : 'text/html' });
  res.end(await readFile(stat ? fil : join(BUILD, 'index.html')));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const bas = `http://127.0.0.1:${server.address().port}/flow`;
await mkdir(UT, { recursive: true });
const fel = (m) => { console.error(`✗ ${m}`); process.exitCode = 1; };

// Analysens svar kommer ur den riktiga handlern: en faktura med en besparing.
const { MOTPROV } = await import(pathToFileURL(join(HAR, 'tests/fakturakedjan/fall.mjs')).href);
const dir = await mkdtemp(join(tmpdir(), 'sparren-'));
await writeFile(join(dir, 'fall.json'), JSON.stringify([MOTPROV.find((x) => x.id === 'motprov·bredband')]));
const kor = spawnSync(process.execPath, ['--import', './tests/fakturakedjan/register.mjs', 'tests/fakturakedjan/kor.mjs', join(dir, 'fall.json')],
  { cwd: HAR, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, FAKTURAKEDJAN_SVAR: '1' } });
const rad = (kor.stdout ?? '').split('\n').find((l) => l.startsWith('FAKTURAKEDJAN:'));
const SVAR = rad ? JSON.parse(rad.slice('FAKTURAKEDJAN:'.length))[0].svar : null;
if (!(SVAR?.recommendation?.netSaving > 0)) { console.error('✗ premissen: handlern gav ingen besparing'); process.exit(1); }

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
const SESSION = 'sessionen';
/** En sida med sitt lagrade läge och sina svar. `analyser` samlar vad webbläsaren skickade. */
const sida = async (bredd, { lagrat = {}, analys = [200, SVAR], lank = [200, { ok: true }], vag = '/testa-faktura', rum = null } = {}) => {
  const c = await browser.newContext({ viewport: { width: bredd, height: 1000 } });
  await c.addInitScript((l) => { for (const [k, v] of Object.entries(l)) localStorage.setItem(k, v); }, lagrat);
  const p = await c.newPage(); const analyser = [];
  const svara = ([status, kropp]) => (r) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(kropp) });
  await p.route('**/api/**', svara([200, {}]));
  await p.route('**/api/token', svara([200, { token: 'stub' }]));
  await p.route('**/api/auth/request-magic-link', svara(lank));
  await p.route('**/api/test-invoice', (r) => { const k = r.request().postDataJSON(); delete k.pdfBase64; analyser.push(k); return svara(analys)(r); });
  if (rum) await p.route('**/api/invoice-history**', (r) => svara([200, rum(new URL(r.request().url()).searchParams)])(r));
  p.on('pageerror', (e) => fel(`sidfel: ${String(e).slice(0, 160)}`));
  await p.goto(`${bas}${vag}`, { waitUntil: 'networkidle' });
  return { p, c, analyser, stang: () => c.close() };
};
const text = async (p) => (await p.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ');
const granska = async (p, ctx, krav, forbjud = []) => {
  await p.waitForTimeout(700); const t = await text(p);
  for (const s of krav) if (!t.includes(s)) fel(`${ctx}: «${s}» saknas`);
  for (const s of forbjud) if (t.includes(s)) fel(`${ctx}: «${s}» visas`);
  const bred = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (bred > 0) fel(`${ctx}: ${bred} px vågrät rullning`);
  await p.screenshot({ path: join(UT, `${ctx.replace(/[^a-z0-9]+/gi, '-')}.png`) });
};
const klick = (ctx, l) => l.click({ timeout: 6000 }).catch(() => fel(`${ctx}: knappen går inte att klicka`));
const analysera = async (p, filer = ['telia.pdf']) => {
  await p.setInputFiles('input[type="file"]', filer.map((f) => join(HAR, 'test-pdfs', f)));
  await klick('uppladdningen', p.getByRole('button', { name: /Analysera/i }).first());
};
const SLUT = 'Ni har använt era fria analyser.'; const FORTNOX = ['Koppla Fortnox', 'reskontra. '];
const pass = [];   // fallen är oberoende sidor och körs samtidigt
const FULL = { arvo_successful_count: '10' }; const INNE = { ...FULL, arvo_session: SESSION, arvo_user_email: 'kund@example.se' };

pass.push(...[390, 1600].map(async (b) => {
  for (const [namn, lank, krav, forbjud] of [
    ['ja', [200, { ok: true }], ['Vi har skickat en inloggningslänk till kund@example.se.'], ['Något gick fel']],
    ['nej', [502, { error: 'nej' }], [SLUT, 'Något gick fel. Försök igen om en stund.'], ['Vi har skickat']],
  ]) {
    const { p, analyser, stang } = await sida(b, { lagrat: FULL, lank }); const ctx = `kvoten slut ${namn} ${b}`;
    await analysera(p); await granska(p, `${ctx} fore`, [SLUT, 'Logga in för att fortsätta.'], ['Koppla Fortnox', 'gå vidare']);
    if (analyser.length) fel(`${ctx}: en spärrad analys skickades`);
    await p.getByPlaceholder('din@epost.se').fill('kund@example.se').catch(() => fel(`${ctx}: fältet saknas`));
    await klick(ctx, p.getByRole('button', { name: /Skicka inloggningslänk/ }).last());
    await granska(p, ctx, krav, forbjud);
    if (!p.url().endsWith('/testa-faktura')) fel(`${ctx}: kunden skickades till ${p.url()}`);
    await klick(`${ctx} stäng`, p.getByRole('button', { name: 'Stäng' }).last()); await granska(p, `${ctx} stangd`, [], [SLUT, 'Kolla inkorgen.']);
    await stang();
  }
  {
    const { p, analyser, stang } = await sida(b, { lagrat: INNE }); const ctx = `inloggad ${b}`;
    await analysera(p); await granska(p, ctx, ['Telia'], [SLUT, 'Ange din e-post']);
    if (analyser.length !== 1 || analyser[0]?.session !== SESSION || !/^[0-9a-f]{32}$/.test(analyser[0]?.fingerprint ?? '')) fel(`${ctx}: analysen skickades ${JSON.stringify(analyser)}`);
    await stang();
  }
  {
    const { p, stang } = await sida(b, { analys: [200, { ...SVAR, gate: true, gateType: 'saving_limit' }] }); const ctx = `serverns sparr ${b}`;
    await analysera(p); await granska(p, ctx, [SLUT], ['Koppla Fortnox', 'realisera']);
    await klick(ctx, p.getByRole('button', { name: 'Stäng' }).last()); await granska(p, `${ctx} stangd`, ['Telia'], [SLUT]);
    await stang();
  }
  {
    const { p, analyser, stang } = await sida(b, { lagrat: INNE }); const ctx = `bunten ${b}`;
    await analysera(p, ['telia.pdf', 'crayon-m365-azure.pdf']); await p.waitForTimeout(1500);
    if (analyser.length !== 2 || analyser.some((a) => a.session !== SESSION || a.fingerprint !== analyser[0].fingerprint || !/^[0-9a-f]{32}$/.test(a.fingerprint ?? ''))) fel(`${ctx}: bunten skickades ${JSON.stringify(analyser)}`);
    await granska(p, ctx, []); await stang();
  }
  {
    const { p, stang } = await sida(b, { analys: [429, { error: 'x', rateLimited: true, takPerDygn: 10 }] }); const ctx = `taket ${b}`;
    await analysera(p); await granska(p, ctx, ['Taket på 10 analyser per dygn är nått här på sidan. Försök igen i morgon.', 'faktura@inbox.arvoflow.se'], ['utöka din kvot']);
    await stang();
  }
}));
pass.push(...[390, 1600].map(async (b) => {
  const ctx = `lanken ${b}`; const { p, analyser, stang, c } = await sida(b, { lagrat: FULL });
  await c.route('**/api/validate-magic', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ email: 'kund@example.se', session: SESSION }) }));
  await analysera(p); await granska(p, `${ctx} sparrad`, [SLUT]);
  const flik2 = await c.newPage(); await flik2.goto(`${bas}/testa-faktura?magic=lanken`, { waitUntil: 'networkidle' });
  if (await flik2.evaluate(() => localStorage.getItem('arvo_session')) !== SESSION) fel(`${ctx}: sessionen sparades inte`);
  await granska(p, `${ctx} forsta fliken`, ['telia.pdf'], [SLUT]);
  await klick(ctx, p.getByRole('button', { name: /Analysera/i }).first()); await granska(p, ctx, ['Telia'], [SLUT]);
  if (analyser.length !== 1 || analyser[0].session !== SESSION) fel(`${ctx}: analysen skickades ${JSON.stringify(analyser)}`);
  await stang();
}));
pass.push((async () => {
  const { p, stang } = await sida(390, { lagrat: FULL, lank: [502, {}] }); await analysera(p); await granska(p, 'nytt forsok fore', [SLUT]);
  await p.getByPlaceholder('din@epost.se').fill('kund@example.se'); await klick('nytt forsok', p.getByRole('button', { name: /Skicka inloggningslänk/ }).last());
  await granska(p, 'nytt forsok fel', ['Något gick fel']); await klick('nytt forsok', p.getByRole('button', { name: 'Stäng' }).last());
  await klick('nytt forsok', p.getByRole('button', { name: /Analysera/i }).first()); await granska(p, 'nytt forsok igen', [SLUT], ['Något gick fel']); await stang();
})());
pass.push(...[390, 1600].map(async (b) => {
  const { p, stang } = await sida(b, { analys: [429, { error: 'x', rateLimited: true, takPerDygn: 10 }] }); const ctx = `bunten vid taket ${b}`;
  await analysera(p, ['telia.pdf', 'crayon-m365-azure.pdf']); await p.waitForTimeout(1500);
  await granska(p, ctx, ['Taket på 10 analyser per dygn är nått här på sidan. Försök igen i morgon.', 'faktura@inbox.arvoflow.se']); await stang();
}));
// Rummet: läget räknas av registret ur en tom historik. Enhetens analyser räknas bara när nyckeln följer med.
const { rumLage } = await import(pathToFileURL(join(HAR, 'lib/lagesregister.js')).href);
const TOMT = (fraga) => ({ ok: true, analyses: [], watched: [], rum: rumLage({ analyses: [], watched: [] }), cohort: {}, publicBench: {}, forecasts: {}, branchAnchors: {},
  email: fraga.get('session') ? 'kund@example.se' : null, frånDennaEnhet: fraga.get('session') && /^[0-9a-f]{32}$/.test(fraga.get('fingerprint') ?? '') ? 3 : 0 });
pass.push(...[390, 1600].map(async (b) => { for (const inne of [true, false]) {
  const ctx = `rummet ${inne ? 'inloggad' : 'anonym'} ${b}`; const { p, stang } = await sida(b, { lagrat: inne ? INNE : {}, vag: '/portfolio', rum: TOMT });
  await granska(p, ctx, inne ? ['3 analyser till finns på den här datorn', 'kund@example.se', 'Ladda upp fakturorna igen här'] : [], inne ? [] : ['finns på den här datorn']);
  const [begaran] = await Promise.all([p.waitForRequest((r) => /\/api\/(kontor-ingest|test-invoice)$/.test(r.url()), { timeout: 5000 }).catch(() => null),
    p.setInputFiles('input[type="file"]', join(HAR, 'test-pdfs/telia.pdf'))]);
  if (!begaran || (begaran.postDataJSON().pdfBase64 ?? '').length < 1000) fel(`${ctx}: filväljaren skickade ingen faktura`);
  await stang();
} }));
for (const r of await Promise.allSettled(pass)) if (r.status === 'rejected') fel(`fallet avbröts: ${String(r.reason).slice(0, 200)}`);
await browser.close(); server.close();
console.log(process.exitCode ? '✗ röda kontroller ovan' : '✓ spärren, serverns spärr, inloggningslänken, inloggad kund, bunten, taket och rummet vid 390 och 1600 px');
