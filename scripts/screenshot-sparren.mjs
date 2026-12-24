#!/usr/bin/env node
// scripts/screenshot-sparren.mjs — REGEL 8 för spärren efter tio analyser (GK-06..10).
//
// KONTROLLER, i 390 och 1600 px: den som använt sina fria analyser ser att det är inloggning som gäller, får en länk eller
//   ett besked att det inte gick, och kan stänga rutan. En inloggad kund analyserar vidare. Serverns egen spärr går att
//   stänga, och analysen under den går att läsa. En bunt skickar rummets nyckel och inloggningen med varje faktura.
//   Taket per dygn säger en väg som finns, också för en bunt och i rummet, och ett anrop som inte når fram förklaras på
//   svenska. Inloggningslänken öppnas i en andra flik: sessionen sparas, den första fliken märker det och analyserar
//   vidare, också när svaret kommer efter inloggningen. Rummet frågar bara efter kontot, ger ett råd när
//   fakturor kan saknas, och byter aldrig identitet medan det är öppet. Dess filväljare skickar filen.
//   Motprov: SONDENS_ROT=<träd med mains build/> ska ge röda kontroller.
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
  // Texten väntas in: på en upptagen maskin är 700 ms ibland för kort, och då säger sonden «saknas» om det som är på väg.
  await p.waitForFunction((k) => { const t = document.body.innerText.replace(/\s+/g, ' '); return k.every((s) => t.includes(s)); }, krav, { timeout: 6000 }).catch(() => {});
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
  await flik2.waitForFunction((v) => localStorage.getItem('arvo_session') === v, SESSION, { timeout: 5000 }).catch(() => fel(`${ctx}: sessionen sparades inte`));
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
// Ett anrop som inte ger JSON: nätet nere, eller serverns egen felsida. Kunden ska aldrig läsa webbläsarens felkod.
pass.push(...[390, 1600].flatMap((b) => [['natet nere', (r) => r.abort('failed'), 'Vi nådde inte servern. Kontrollera nätet och försök igen.'],
  ['felsidan', (r) => r.fulfill({ status: 504, contentType: 'text/plain', body: 'An error occurred with your deployment' }), 'Analysen misslyckades. Försök igen om en stund.'],
].map(async ([namn, svar, krav]) => {
  const { p, stang } = await sida(b); const ctx = `bunten ${namn} ${b}`; await p.route('**/api/test-invoice', svar);
  await analysera(p, ['telia.pdf', 'crayon-m365-azure.pdf']); await p.waitForTimeout(1200);
  await granska(p, ctx, [krav], ['Failed to fetch', 'Unexpected token', 'is not valid JSON']); await stang();
})));
// Svaret kommer med spärren sedan kunden loggat in i en annan flik.
pass.push((async () => {
  const { p, c, stang } = await sida(390); let slapp; const vanta = new Promise((r) => { slapp = r; });
  await p.route('**/api/test-invoice', async (r) => { await vanta; await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...SVAR, gate: true, gateType: 'saving_limit' }) }); });
  await analysera(p); const flik2 = await c.newPage(); await flik2.goto(`${bas}/villkor`);
  await flik2.evaluate((s) => { localStorage.setItem('arvo_user_email', 'kund@example.se'); localStorage.setItem('arvo_session', s); }, SESSION);
  await p.waitForTimeout(400); slapp(); await granska(p, 'svaret efter inloggningen', ['Telia'], [SLUT]); await stang();
})());
// En inloggning som gått ut: servern spärrar, och sidan ska säga det.
pass.push((async () => { const { p, stang } = await sida(390, { lagrat: INNE, analys: [200, { ...SVAR, gate: true, gateType: 'saving_limit' }] });
  await analysera(p); await granska(p, 'inloggningen har gatt ut', [SLUT, 'Logga in för att fortsätta.']); await stang(); })());
// Rummet: läget räknas av registret ur en tom historik. Varje identitet har sin egen adress, som i api/inkorgsadress.
const { rumLage } = await import(pathToFileURL(join(HAR, 'lib/lagesregister.js')).href);
const VEM = { [SESSION]: 'kund@example.se', bos: 'bo@example.se' }; const RADET = 'Laddade ni upp fakturor innan ni loggade in? Saknas någon här, ladda upp den igen.';
const fragor = [];
const TOMT = (fraga) => { fragor.push(Object.fromEntries(fraga)); const epost = VEM[fraga.get('session')] ?? null;
  return { ok: true, analyses: [], watched: [], rum: rumLage({ analyses: [], watched: [] }), cohort: {}, publicBench: {}, forecasts: {}, branchAnchors: {}, email: epost, frånDennaEnhet: 0,
    inkorg: { adress: `faktura+${epost ? epost.split('@')[0] : 'enheten'}@inbox.arvoflow.se`, agare: epost } }; };
pass.push(...[390, 1600].map(async (b) => { for (const inne of [true, false]) {
  const ctx = `rummet ${inne ? 'inloggad' : 'anonym'} ${b}`; const { p, stang } = await sida(b, { lagrat: inne ? INNE : {}, vag: '/portfolio', rum: TOMT });
  await granska(p, ctx, inne ? [RADET, 'Inloggad som kund@example.se'] : [], inne ? ['finns på den här datorn'] : ['finns på den här datorn', RADET]);
  await p.route('**/api/kontor-ingest', (r) => r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Analysen är pausad för dygnet. Försök igen i morgon.' }) }));
  const [begaran] = await Promise.all([p.waitForRequest((r) => /\/api\/(kontor-ingest|test-invoice)$/.test(r.url()), { timeout: 5000 }).catch(() => null),
    p.setInputFiles('input[type="file"]', join(HAR, 'test-pdfs/telia.pdf'))]);
  if (!begaran || (begaran.postDataJSON().pdfBase64 ?? '').length < 1000) fel(`${ctx}: filväljaren skickade ingen faktura`);
  if (inne) await granska(p, `${ctx} vid taket`, ['Försök igen i morgon.'], ['Tillfälligt serverfel', 'försök igen om en stund']);
  if (inne) {
    await p.route('**/api/kontor-ingest', (r) => r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'kv-fel', error: 'Vi kan inte verifiera kvoten just nu. Det är vårt fel, inte ert — försök om en stund.' }) }));
    await p.setInputFiles('input[type="file"]', join(HAR, 'test-pdfs/telia.pdf')); await granska(p, `${ctx} utan raknare`, ['Det är vårt fel, inte ert'], ['Dagskvot nådd', 'Försök igen i morgon.']);
  }
  await stang();
} }));
// Någon loggar in, eller ut, i en annan flik medan rummet är öppet. Rader, namn och adress fortsätter höra ihop (som på main).
pass.push(...[390, 1600].flatMap((b) => [
  ['kontobyte', INNE, { arvo_user_email: 'bo@example.se', arvo_session: 'bos' }, ['Inloggad som kund@example.se', 'faktura+kund@'], ['bo@example.se', 'faktura+bo@']],
  ['inloggning', {}, { arvo_user_email: 'kund@example.se', arvo_session: SESSION }, ['faktura+enheten@'], ['Inloggad som', 'faktura+kund@']],
  ['utloggning', INNE, { arvo_user_email: null, arvo_session: null }, ['Inloggad som kund@example.se', 'faktura+kund@'], ['faktura+enheten@']],
].map(async ([namn, fore, byte, krav, forbjud]) => {
  const ctx = `rummet ${namn} ${b}`; const { p, c, stang } = await sida(b, { vag: '/portfolio', rum: TOMT });
  await p.evaluate((l) => { for (const [k, v] of Object.entries(l)) localStorage.setItem(k, v); }, fore); await p.reload({ waitUntil: 'networkidle' });
  await p.route(/\/api\/(kontor-ingest|test-invoice)$/, (r) => r.fulfill({ status: 413, contentType: 'application/json', body: '{"error":"Filen är för stor."}' }));
  await p.setInputFiles('input[type="file"]', join(HAR, 'test-pdfs/telia.pdf')); await granska(p, `${ctx} fore`, [...krav, 'Filen är för stor.'], forbjud);
  const flik2 = await c.newPage(); await flik2.goto(`${bas}/villkor`);
  await flik2.evaluate((l) => { for (const [k, v] of Object.entries(l)) { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } }, byte);
  await granska(p, ctx, [...krav, 'Filen är för stor.'], forbjud); await stang();
})));
// Ett rum med många fakturor visar bara de senaste. Då ges inget råd som kanske inte fungerar.
const { watchedCard } = await import(pathToFileURL(join(HAR, 'api/invoice-history.mjs')).href);
const utanPris = (antal) => (f) => { const watched = Array.from({ length: antal }, (_, i) => watchedCard({ id: i + 1, supplier: `Leverantör ${i + 1}`, normalized_supplier: `Leverantör ${i + 1}`, category: 'saas-crm', route: 'unsupported', triage_reason: 'no_benchmark', created_at: '2026-12-01T10:00:00Z', annual_cost: 12000 }));
  return { ...TOMT(f), watched, rum: rumLage({ analyses: [], watched }) }; };
pass.push((async () => { const { p, stang } = await sida(390, { lagrat: INNE, vag: '/portfolio', rum: utanPris(11) });
  await granska(p, 'rummet med elva', ['Inloggad som kund@example.se'], [RADET]); await stang(); })());
// Rådet följs i ett tomt rum, och fakturan får inget pris (J1): den syns ändå, med sitt skäl.
pass.push(...[390, 1600].map(async (b) => { let uppladdad = false; const ctx = `radet foljs utan pris ${b}`;
  const { p, stang } = await sida(b, { lagrat: INNE, vag: '/portfolio', rum: (f) => (uppladdad ? utanPris(1)(f) : TOMT(f)) });
  await granska(p, `${ctx}, fore`, [RADET, 'INNAN FÖRSTA FAKTURAN'], ['Leverantör 1']);
  await p.route('**/api/kontor-ingest', (r) => { uppladdad = true; return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
  await p.setInputFiles('input[type="file"]', join(HAR, 'test-pdfs/telia.pdf'));
  await p.getByText('Leverantör 1').first().waitFor({ timeout: 8000 }).catch(() => fel(`${ctx}: fakturan syns aldrig i rummet`));
  await granska(p, ctx, ['Leverantör 1', 'PRISSÄTTNING STOPPAD · 1 FAKTURA', 'En faktura utan prisjämförelse.'], ['INNAN FÖRSTA FAKTURAN']); await stang(); }));
// Rummet kan svara med en adress utan att någon är inloggad. Då ställs ingen fråga om inloggningen (V1).
pass.push((async () => { const { p, stang } = await sida(390, { vag: '/portfolio', rum: (f) => ({ ...TOMT(f), email: 'kund@example.se' }) });
  await granska(p, 'rummet med adress utan inloggning', [], [RADET]); await stang(); })());
for (const r of await Promise.allSettled(pass)) if (r.status === 'rejected') fel(`fallet avbröts: ${String(r.reason).slice(0, 200)}`);
if (!fragor.some((f) => f.session) || fragor.some((f) => f.session && f.fingerprint)) fel(`rummet frågade efter datorns analyser under kontots namn: ${JSON.stringify(fragor[0])}`);
await browser.close(); server.close();
console.log(process.exitCode ? '✗ röda kontroller ovan' : '✓ spärren, serverns spärr, inloggningslänken, inloggad kund, bunten, taket och rummet vid 390 och 1600 px');
