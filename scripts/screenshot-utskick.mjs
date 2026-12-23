#!/usr/bin/env node
// scripts/screenshot-utskick.mjs — REGEL 8 för beskeden när ett mejl inte gick iväg (lib/utskick.js, UT-05).
//
// KONTROLLER: rummets och menyns inloggning och offertformuläret säger «skickat» bara när servern svarat ja,
//   säger att det inte gick vid ett nej, och låter kunden försöka igen. Detsamma i fakturavyns fyra andra formulär:
//   beställningen av underlaget (skriven tecken för tecken, med varje kombination av ja och nej), nedladdningen,
//   e-postgrinden och Intelligence-anmälan, och i anmälan på /intelligence och /aktivera. Antalet anrop räknas, så en
//   andra beställning syns. Medan svaret dröjer skriver kunden vidare i fältet och stänger och öppnar formuläret:
//   beskedet ska ändå nämna adressen som skickades. Ett tappat svar får inte heta att beställningen uteblev.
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
  for (const [vag, [status, kropp, drojer = 0]] of Object.entries(svar)) await p.route(`**${vag}`, async (r) => {
    if (status === 'stum') return;                       // servern svarar aldrig
    if (drojer) await new Promise((k) => setTimeout(k, drojer));
    // Status 0: servern tog emot anropet, men svaret tappades på vägen.
    await (status === 0 ? r.abort('connectionreset') : r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(kropp) })).catch(() => {});
  });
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
const JA = [200, { ok: true }]; const NEJ = [502, { error: 'nej' }]; const STUM = ['stum'];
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
  await bestall(b, 'ja', { [BEST]: OKB, [ANALYS]: JA }, [MOTTAGEN], ['uteblivit'], 1);
  await bestall(b, 'analysen nej', { [BEST]: OKB, [ANALYS]: FEM }, [MOTTAGEN], ['kunde inte'], 1);
  await bestall(b, 'kunden nej', { [BEST]: UTAN, [ANALYS]: FEM }, [MOTTAGEN, 'Bekräftelsen till kund@example.se kan ha uteblivit.'], [], 1);
  await bestall(b, 'larmet nej', { [BEST]: NEJ, [ANALYS]: JA }, ['Något gick fel. Försök igen om en stund.'], [MOTTAGEN], 2);
  await bestall(b, 'svaret tappat', { [BEST]: [0], [ANALYS]: JA }, ['Något gick fel. Försök igen om en stund.'], [MOTTAGEN, 'kunde inte ta emot'], 2);
  // Medan svaret dröjer: kunden skriver vidare, stänger och öppnar igen. Beskedet nämner adressen som skickades (U2-1, U2-5).
  const SEN = 1500; const falt = (p) => p.getByPlaceholder('din@epost.se').last();
  const skrivVidare = async (p, l) => { await l.focus().catch(() => {}); await p.keyboard.press('End'); await p.keyboard.type('XX'); };
  {
    const p = await vy(b, { [BEST]: [...UTAN, SEN], [ANALYS]: JA }); const ctx = `mitt i bestallningen ${b}`;
    const oppna = p.getByRole('button', { name: /Beställ besparingsunderlaget/ }).first();
    await klick(ctx, oppna); await skriv(ctx, falt(p)); await klick(ctx, p.getByRole('button', { name: /Beställ underlaget/ }).last());
    await skrivVidare(p, falt(p)); await klick(ctx, p.getByRole('button', { name: 'Stäng' }).last()); await klick(ctx, oppna); await p.waitForTimeout(SEN);
    await granska(p, ctx, [MOTTAGEN, 'Bekräftelsen till kund@example.se kan ha uteblivit.'], []); lika(`${ctx} anrop`, p.anrop[BEST], 1); await p.close();
  }
  {
    const p = await vy(b, { [ANALYS]: [...JA, SEN] }); const ctx = `mitt i nedladdningen ${b}`;
    await klick(ctx, p.locator('.bh-dl')); await skriv(ctx, falt(p)); await klick(ctx, p.getByRole('button', { name: /Skicka analysen/ }).last());
    await skrivVidare(p, falt(p)); await klick(ctx, p.getByRole('button', { name: 'Stäng' }).last()); await klick(ctx, p.locator('.bh-dl')); await skrivVidare(p, falt(p)); await p.waitForTimeout(SEN);
    await granska(p, ctx, ['Vi har skickat analysen till kund@example.se.'], []); lika(`${ctx} anrop`, p.anrop[ANALYS], 1); await p.close();
  }
  {
    const p = await vy(b, { [ANMALAN]: [...UTAN, SEN] }); const ctx = `mitt i anmalan ${b}`; const oppna = p.getByRole('button', { name: /Aktivera Arvo Intelligence/ }).first();
    await klick(ctx, oppna); await skriv(ctx, p.locator('.ac-email-input')); await klick(ctx, p.locator('form:has(.ac-email-input) button[type="submit"]'));
    await skrivVidare(p, p.locator('.ac-email-input')); await klick(ctx, p.getByRole('button', { name: 'Stäng' }).last()); await klick(ctx, oppna); await p.waitForTimeout(SEN);
    await granska(p, ctx, ['Anmälan mottagen', 'kund@example.se', 'kan ha uteblivit.'], ['kund@example.seXX']); lika(`${ctx} anrop`, p.anrop[ANMALAN], 1); await p.close();
  }
  {
    const p = await sida(b, { [LANK]: [...JA, SEN] }); const ctx = `mitt i menyns inloggning ${b}`; await p.goto(`${bas}/`, { waitUntil: 'networkidle' });
    const oppna = p.getByRole('button', { name: 'Logga in' }).first(); await klick(ctx, oppna); await skriv(ctx, p.locator('#auth-email'));
    await klick(ctx, p.getByRole('button', { name: /Skicka inloggningslänk/ }).last()); await skrivVidare(p, p.locator('#auth-email'));
    await klick(ctx, p.getByRole('button', { name: 'Stäng' }).last()); await klick(ctx, oppna); await p.waitForTimeout(SEN);
    await granska(p, ctx, ['Vi har skickat en inloggningslänk till kund@example.se.'], []); await p.close();
  }
  // Ett nej som kommer medan rutan är stängd syns när den öppnas igen, och adressen står kvar (U3-3).
  for (const [namn, vag, oppnaNamn, faltet, skicka, besked] of [
    ['bestallningen', BEST, /Beställ besparingsunderlaget/, (p) => falt(p), /Beställ underlaget/, 'Något gick fel. Försök igen om en stund.'],
    ['anmalan', ANMALAN, /Aktivera Arvo Intelligence/, (p) => p.locator('.ac-email-input'), /^Skicka/, 'Något gick fel — försök igen.'],
    ['menyn', LANK, 'Logga in', (p) => p.locator('#auth-email'), /Skicka inloggningslänk/, 'Något gick fel — försök igen.']]) {
    const nej = [...NEJ, 900]; const p = namn === 'menyn' ? await sida(b, { [LANK]: nej }) : await vy(b, { [vag]: nej, [ANALYS]: JA }); const ctx = `stangd under nejet ${namn} ${b}`;
    if (namn === 'menyn') await p.goto(`${bas}/`, { waitUntil: 'networkidle' });
    const oppna = p.getByRole('button', { name: oppnaNamn }).first();
    await klick(ctx, oppna); await skriv(ctx, faltet(p)); await klick(ctx, p.getByRole('button', { name: skicka }).last());
    await klick(ctx, p.getByRole('button', { name: 'Stäng' }).last()); await p.waitForTimeout(1300); await klick(ctx, oppna);
    await granska(p, ctx, [besked], []); lika(`${ctx} adressen`, await faltet(p).inputValue().catch(() => null), 'kund@example.se');
    // Beskedet är läst när rutan stängs, och nästa gång är den tom på besked.
    await klick(ctx, p.getByRole('button', { name: 'Stäng' }).last()); await klick(ctx, oppna); await granska(p, `${ctx} igen`, [], [besked]); await p.close();
  }
  // Fältet och knappen ryms i anmälans kort också på en smal telefon (U3-4).
  for (const bredd of b === 390 ? [320, 390] : [b]) {
    const p = await vy(b, {}); await p.setViewportSize({ width: bredd, height: 900 }); const ctx = `anmalans kort ${bredd}`;
    await klick(ctx, p.getByRole('button', { name: /Aktivera Arvo Intelligence/ }).first()); await p.waitForTimeout(300);
    const matt = await p.evaluate(() => { const r = (e) => e.getBoundingClientRect(); const rad = document.querySelector('.ac-email-row'); const kort = r(rad.closest('form')); return { kort: kort.right, falt: r(rad.querySelector('input')).width, delar: [...rad.children].map((e) => r(e).right) }; });
    if (matt.delar.some((x) => x > matt.kort + 0.5) || matt.falt < 180) fel(`${ctx}: fältet eller knappen ryms inte ${JSON.stringify(matt)}`);
    await p.screenshot({ path: join(UT, `anmalans-kort-${bredd}.png`) }); await p.close();
  }
  // Menyns inloggning vid ett nej, ett tappat svar och inget svar alls: då släpper tidsgränsen formuläret (U3-2).
  for (const [namn, svar] of [['nej', NEJ], ['svaret tappat', [0]], ['inget svar', STUM]]) {
    const p = await sida(b, { [LANK]: svar }); const ctx = `menyn ${namn} ${b}`; if (svar === STUM) await p.clock.install();
    await p.goto(`${bas}/`, { waitUntil: 'networkidle' }); await klick(ctx, p.getByRole('button', { name: 'Logga in' }).first());
    await skriv(ctx, p.locator('#auth-email')); await klick(ctx, p.getByRole('button', { name: /Skicka inloggningslänk/ }).last());
    if (svar === STUM) { if (await p.locator('#auth-email').isEditable()) fel(`${ctx}: premissen: fältet är låst medan svaret dröjer`); await p.clock.fastForward(46000); }
    await granska(p, ctx, ['Något gick fel — försök igen.'], ['Vi har skickat', 'kunde inte skicka']);
    if (!(await p.locator('#auth-email').isEditable().catch(() => false))) fel(`${ctx}: fältet är låst efter felet`);
    await p.close();
  }
  for (const vag of ['intelligence', 'aktivera']) for (const [namn, svar, krav, forbjud] of [['ja', OKB, ['Anmälan mottagen.', 'kund@example.se'], ['uteblivit']],
    ['kunden nej', [...UTAN, 600], ['Anmälan mottagen.', 'Mejlet till adressen kan ha uteblivit.', 'kund@example.se'], ['kund@example.seXX']], ['larmet nej', NEJ, ['Något gick fel — försök igen.'], ['Anmälan mottagen.']]]) {
    const p = await sida(b, { [ANMALAN]: svar }); const ctx = `${vag} ${namn} ${b}`; await p.goto(`${bas}/${vag}`, { waitUntil: 'networkidle' });
    const l = p.getByPlaceholder('er@foretag.se').last(); await skriv(ctx, l); await klick(ctx, p.getByRole('button', { name: /Anmäl intresse/ }).last());
    if (svar[2]) { await skrivVidare(p, l); await p.waitForTimeout(svar[2]); }
    await granska(p, ctx, krav, forbjud); await p.close();
  }
  if (b === 390) {
    // En liggande telefon: beskedet och knappen att stänga går att rulla fram (U2-4).
    const p = await vy(b, { [BEST]: NEJ, [ANALYS]: JA }); await p.setViewportSize({ width: 667, height: 375 }); const ctx = 'bestallning liggande';
    await klick(ctx, p.getByRole('button', { name: /Beställ besparingsunderlaget/ }).first()); await skriv(ctx, falt(p));
    await klick(ctx, p.getByRole('button', { name: /Beställ underlaget/ }).last()); await p.waitForTimeout(400);
    for (const [vad, l] of [['beskedet', p.getByRole('alert')], ['stängknappen', p.getByRole('button', { name: 'Stäng' }).last()]]) {
      await l.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {}); const r = await l.boundingBox().catch(() => null);
      if (!(r && r.y >= 0 && r.y + r.height <= 375)) fel(`${ctx}: ${vad} går inte att nå (${JSON.stringify(r)})`);
    }
    await p.screenshot({ path: join(UT, 'bestallning-liggande.png') }); await p.close();
  }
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
    await granska(p, ctx, ['Något gick fel. Försök igen, eller läs den här.'], []);
    await klick(ctx, p.getByRole('button', { name: 'läs den här' })); await p.waitForTimeout(200);
    if ((await text(p)).includes('vi skickar analysen direkt')) fel(`${ctx}: grinden står kvar`);
    await p.close();
  }
  for (const [namn, svar, krav, forbjud] of [['ja', OKB, ['Briefing på väg', 'är skickad.'], ['uteblivit']], ['kunden nej', UTAN, ['Anmälan mottagen', 'kan ha uteblivit.'], ['Briefing på väg']], ['larmet nej', NEJ, ['Något gick fel — försök igen.'], ['Anmälan mottagen']]]) {
    const p = await vy(b, { [ANMALAN]: svar }); const ctx = `anmalan ${namn} ${b}`;
    await klick(ctx, p.getByRole('button', { name: /Aktivera Arvo Intelligence/ }).first()); await skriv(ctx, p.locator('.ac-email-input'));
    await klick(ctx, p.locator('form:has(.ac-email-input) button[type="submit"]')); await granska(p, ctx, krav, forbjud); await p.close();
  }
};
// Utfallsenkäten tackar bara för ett svar som servern tagit emot, och låser sig aldrig (U4-3).
const enkaten = async (bredd, namn, vag, svar, krav, forbjud, { skriv, skickat, tid } = {}) => {
  const p = await sida(bredd, { '/api/outcome-survey': svar });
  const anrop = []; p.on('request', (r) => { if (r.url().endsWith('/api/outcome-survey')) anrop.push(r.postDataJSON()); });
  if (tid) await p.clock.install();
  await p.goto(`${bas}/utfall?id=a1${vag}`, { waitUntil: 'load' });
  if (skriv !== undefined) { await p.fill('#actual-cost', skriv); await p.click('button:has-text("Skicka")'); }
  if (tid) { await p.waitForTimeout(300); await p.clock.fastForward(60000); }
  await granska(p, `${bredd} enkäten ${namn}`, krav, forbjud);
  const kostnad = anrop.at(-1)?.actualAnnualCost;
  if (skickat !== undefined && kostnad !== skickat) fel(`${bredd} enkäten ${namn}: skickade ${kostnad}, inte ${skickat}`);
  await p.close();
};
await Promise.all([390, 1600].map(async (b) => {
  await formularen(b);
  const TACK = 'Tack för svaret.', FEL = 'Något gick fel. Försök igen.', LAST = 'Registrerar ert svar';
  await enkaten(b, 'nej ja', '&svar=nej', JA, [TACK], [FEL, 'har sparat', 'drar nytta']);
  await enkaten(b, 'nej 500', '&svar=nej', NEJ, [FEL, 'Inte än'], [TACK, LAST]);
  await enkaten(b, 'nej tappat', '&svar=nej', [0], [FEL, 'Inte än'], [TACK, LAST]);
  await enkaten(b, 'nej stum', '&svar=nej', ['stum'], [FEL, 'Inte än'], [TACK, LAST], { tid: true });
  for (const [skriv, skickat] of [['48 000', 48000], ['48.000 kr', 48000], ['48 000,50', 48001], ['', null]])
    await enkaten(b, `belopp ${skriv || 'tomt'}`, '&svar=ja', JA, [TACK], [FEL], { skriv, skickat });
  await enkaten(b, 'belopp text', '&svar=ja', JA, ['Skriv årskostnaden med siffror'], [TACK], { skriv: 'vet inte' });
  await rummet(b, 'ja', JA, ['en inloggningslänk är på väg till kund@example.se'], ['kunde inte skicka']);
  await rummet(b, 'nej', NEJ, ['Något gick fel. Försök igen om en stund.'], ['är på väg', 'kunde inte skicka']);
  await rummet(b, 'svaret tappat', [0], ['Något gick fel. Försök igen om en stund.'], ['är på väg', 'kunde inte skicka']);
  await offert(b, 'ja', [200, { ok: true, bekraftelseSkickad: true }], ['Tack! Bekräftelse är skickad till din e-post. Vi återkommer'], []);
  await offert(b, 'utan kvitto', [200, { ok: true, bekraftelseSkickad: false }], ['Tack! Vi har tagit emot förfrågan. Bekräftelsen till din e-post kan ha uteblivit. Vi återkommer'], ['Bekräftelse är skickad']);
  await offert(b, 'nej', NEJ, ['Något gick fel. Försök igen om en stund.'], ['Tack!'], true);
  await offert(b, 'svaret tappat', [0], ['Något gick fel. Försök igen om en stund.'], ['Tack!', 'kunde inte'], true);
}));
await browser.close(); server.close();
console.log(process.exitCode ? '✗ röda kontroller ovan' : '✓ rummets inloggning, offerten, fakturavyns fyra andra formulär och de två anmälningssidorna vid 390 och 1600 px');
