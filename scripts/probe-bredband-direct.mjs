// scripts/probe-bredband-direct.mjs — v7: finns ett publikt FÖRETAGSPRIS per hastighet?
//
// v6 (23 dec 2026, körning 51381411640) visade att prisbokens bredbandspris är privatkatalogens (REGULAR, bredvid STUDENT)
// och en kampanj («249 kr/mån i 12 mån, tidigare pris 449»). Tele2:s företagssida visar pris per hastighet först när en adress
// är vald. Sonden väljer en adress på operatörernas företagssidor och skriver ut priserna, momsbasen och de anrop som bar
// dem. Skriver ingenting och använder inga hemligheter.
import { chromium } from 'playwright-core';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const rent = (t) => t.replace(/\s+/g, ' ');
const SIDOR = [
  ['Tele2 fiber', 'https://www.tele2.se/foretag/bredband/bredband-fiber', 'Götgatan 92B'],
  ['Tele2 fiber, annan adress', 'https://www.tele2.se/foretag/bredband/bredband-fiber', 'Sveavägen 44'],
  ['Tele2 fiber, Malmö', 'https://www.tele2.se/foretag/bredband/bredband-fiber', 'Södergatan 3'],
  ['Telia Start', 'https://www.telia.se/foretag/bredband/bredband-start', 'Götgatan 92B'],
  ['Telia Plus', 'https://www.telia.se/foretag/bredband/bredband-plus', 'Götgatan 92B'],
  ['Telia fiber', 'https://www.telia.se/foretag/bredband/fiber', 'Götgatan 92B'],
  ['Telia priser', 'https://www.telia.se/foretag/priser', null],
  ['Telenor fiber', 'https://www.telenor.se/foretag/handla/bredband/fiber/', 'Götgatan 92B'],
  ['Telenor prislistor', 'https://www.telenor.se/foretag/kundservice/prislistor-villkor-blanketter/', null],
  ['Bahnhof', 'https://bahnhof.se/foretag/bredband/', 'Götgatan 92B'],
  ['Bredband2', 'https://www.bredband2.com/foretag/bredband', 'Götgatan 92B'],
];
const b = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome' });
const en = async ([namn, adr, gata]) => {
  const c = await b.newContext({ userAgent: UA, locale: 'sv-SE' }); const p = await c.newPage(); const ut = [`\n── ${namn} · ${adr}`]; const svar = [];
  const nej = (vad) => (e) => ut.push(`  ${vad} gick inte: ${String(e.message).split('\n')[0].slice(0, 120)}`);
  p.on('response', async (r) => {
    if (!/json/.test(r.headers()['content-type'] ?? '') || /google|facebook|doubleclick|onetrust|cookie|unleash|sentry/i.test(r.url())) return;
    const t = await r.text().catch((e) => `OLÄST ${e.name}`);
    if (/price|pris|amount/i.test(t)) svar.push(`  svar ${r.status()} ${r.request().method()} ${r.url().slice(0, 400)}\n    ${rent(t).slice(0, 1800)}`);
  });
  try {
    const r = await p.goto(adr, { waitUntil: 'domcontentloaded', timeout: 30000 }); ut.push(`status ${r?.status()} · ${p.url()}`);
    for (const s of ['#onetrust-accept-btn-handler', 'button:has-text("Acceptera alla")', 'button:has-text("Godkänn alla")', 'button:has-text("Tillåt alla")', 'button:has-text("Acceptera")']) { if (await p.click(s, { timeout: 1200 }).then(() => true, () => false)) break; }
    await p.waitForTimeout(2500);
    if (gata) {
      const falt = p.locator('input[role="combobox"], input[placeholder*="dress" i], input[aria-label*="dress" i], input[name*="dress" i], input[id*="dress" i]').first();
      const syns = await falt.isVisible();
      const alla = await p.evaluate(() => [...document.querySelectorAll('input')].map((i) => `${i.type}|${i.name}|${i.id}|${i.placeholder}`).slice(0, 12)); ut.push(`  adressfält: ${syns ? 'ja' : 'nej'} · fält på sidan: ${alla.join('  ') || 'inga'}`);
      if (syns) {
        await falt.click().catch(nej('klicket')); await falt.pressSequentially(gata, { delay: 70 }).catch(nej('adressen')); await p.waitForTimeout(3000);
        const forslag = p.locator('[role="option"], [class*="uggest" i] li, [class*="uggest" i] button, ul[role="listbox"] li');
        ut.push(`  förslag: ${(await forslag.allInnerTexts()).slice(0, 4).map(rent).join(' | ') || 'inga'}`);
        await forslag.first().click({ timeout: 3000 }).catch(nej('förslaget'));
        await p.click('button:has-text("Sök"), button:has-text("Visa"), button:has-text("Kolla")', { timeout: 1500 }).catch(() => ut.push('  ingen sökknapp'));
        await p.waitForTimeout(6000); ut.push(`  sedan: ${p.url()}`);
      }
    }
    const t = rent(await p.evaluate(() => document.body.innerText)); ut.push(`  tecken: ${t.length}`);
    const traffar = [...t.matchAll(/.{0,130}\b\d[\d ]{1,5}\s*(?:kr|:-).{0,110}/g)].map((m) => `  · ${m[0]}`).slice(0, 22); ut.push(...(traffar.length ? traffar : ['  inga priser i texten', `  text: ${t.slice(0, 900)}`]));
    ut.push(...[...t.matchAll(/.{0,120}(?:exkl|inkl|exklusive|inklusive|utan|med)\.?\s*moms.{0,60}/gi)].slice(0, 3).map((m) => `  moms: ${m[0]}`));
    const lankar = await p.evaluate(() => [...new Set([...document.querySelectorAll('a[href]')].map((x) => x.href))].filter((h) => /bredband|fiber|prislist|priser|\.pdf/i.test(h)).slice(0, 18)); ut.push(...lankar.map((l) => `  länk: ${l.slice(0, 200)}`));
  } catch (e) { ut.push(`  FEL ${String(e.message).split('\n')[0]}`); }
  ut.push(...svar.slice(0, 5)); console.log(ut.join('\n')); await c.close();
};
for (let i = 0; i < SIDOR.length; i += 4) await Promise.all(SIDOR.slice(i, i + 4).map(en));
await b.close(); console.log('\n[probe-bredband-direct v7] klar');
