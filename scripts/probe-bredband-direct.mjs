// scripts/probe-bredband-direct.mjs — v6: är prisbokens bredbandspris ett företagspris?
//
// Mätt 23 dec 2026: tele2.se/bredband (privatsidan) anropar category=REGULAR, samma katalog som lib/tele2-broadband.js läser.
// Sonden frågar: 1) vilka kataloger API:t känner (400-svaret räknar upp giltiga värden), 2) vad som gäller efter bindningen
// på REGULAR-priserna, 3) vad företagssidorna visar och anropar när en adress skrivs in, 4) vilka andra operatörer som
// visar företagspriser öppet. Skriver ingenting och använder inga hemligheter.
import { chromium } from 'playwright-core';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const H = { 'User-Agent': UA, Accept: 'application/json', 'Accept-Language': 'sv-SE,sv;q=0.9' };
const ENTRY_ID = '9cQPebFT7wUEj8FwrzG6F'; const INFRA = encodeURIComponent(JSON.stringify(['VILLA_FIBER', 'LAN', 'COAX']));
const ADRESS = 'Götgatan 92B, Stockholm';
const hamta = async (url) => { try { const r = await fetch(url, { headers: H, signal: AbortSignal.timeout(12000) }); return { status: r.status, text: await r.text() }; } catch (e) { return { status: `ERR ${e.name}`, text: '' }; } };
const rent = (t) => t.replace(/\s+/g, ' ');

console.log('════ 1 · KATALOGERNA');
const a = JSON.parse((await hamta(`https://www.tele2.se/api/feasibility/addresses?query=${encodeURIComponent(ADRESS)}`)).text || '{}').results?.[0];
console.log(`adress: ${a?.address} (${a?.id})`);
const url = (kat, grupp = 'false') => `https://www.tele2.se/api/broadband/products?category=${kat}&addressId=${a?.id}&groupAgreement=${grupp}&infrastructure=${INFRA}&entryId=${ENTRY_ID}&address=${encodeURIComponent(a?.address ?? '')}`;
const fel = await hamta(url('BUSINESS')); console.log(`BUSINESS ${fel.status}: ${rent(fel.text).slice(0, 1500)}`);
for (const kat of new Set([...fel.text.matchAll(/[A-Z][A-Z_]{3,}/g)].map((m) => m[0]).filter((k) => !['REGULAR', 'BUSINESS', 'COAX', 'VILLA_FIBER'].includes(k)))) {
  const r = await hamta(url(kat)); console.log(`${kat} ${r.status}: ${rent(r.text).slice(0, 700)}`);
}
console.log('════ 2 · ETT REGULAR-PRIS I RÅFORM (finns kampanj, ordinarie pris eller segment?)');
const reg = JSON.parse((await hamta(url('REGULAR'))).text || '{}').products ?? [];
const max250 = reg.find((p) => /Max 250/.test(JSON.stringify(p)) && p.bindingPeriodMonths === 12) ?? reg[0]; console.log(JSON.stringify(max250, null, 1)?.slice(0, 5000));

console.log('════ 3–4 · SIDORNA');
const b = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome' });
const SIDOR = [
  ['Tele2 privat', 'https://www.tele2.se/bredband'], ['Tele2 företag', 'https://www.tele2.se/foretag/bredband'],
  ['Telia företag', 'https://www.telia.se/foretag/bredband'], ['Telenor företag', 'https://www.telenor.se/foretag/bredband/'],
  ['Bahnhof företag', 'https://www.bahnhof.se/foretag/internet'], ['Bredband2 företag', 'https://www.bredband2.com/foretag/bredband'],
  ['Tre företag', 'https://www.tre.se/foretag/bredband'], ['jämförelsen', 'https://bredbandslistan.se/topplistor/foretag/'],
];
await Promise.all(SIDOR.map(async ([namn, adr]) => {
  const c = await b.newContext({ userAgent: UA, locale: 'sv-SE' }); const p = await c.newPage(); const anrop = new Set(); const ut = [`\n── ${namn} · ${adr}`];
  p.on('request', (r) => { if (/api|graphql/i.test(r.url()) && /broadband|bredband|product|feasib|address|price|pris|offer/i.test(r.url())) anrop.add(`${r.method()} ${r.url().slice(0, 420)}`); });
  try {
    const r = await p.goto(adr, { waitUntil: 'domcontentloaded', timeout: 30000 }); ut.push(`status ${r?.status()} · ${p.url()}`);
    for (const s of ['#onetrust-accept-btn-handler', 'button:has-text("Acceptera alla")', 'button:has-text("Godkänn alla")', 'button:has-text("Tillåt alla")', 'button:has-text("Acceptera")']) { if (await p.click(s, { timeout: 1200 }).then(() => true, () => false)) break; }
    await p.waitForTimeout(3000);
    const falt = p.locator('input[role="combobox"], input[placeholder*="dress" i], input[aria-label*="dress" i]').first();
    if (await falt.isVisible().catch(() => false)) {
      const nej = (vad) => (e) => ut.push(`  ${vad} gick inte: ${e.name}`);
      await falt.click().catch(nej('klicket')); await falt.pressSequentially('Götgatan 92B', { delay: 60 }).catch(nej('adressen')); await p.waitForTimeout(3000);
      ut.push(`adressfält: ja · förslag klickat: ${await p.locator('[role="option"]').first().click({ timeout: 3000 }).then(() => 'ja', () => 'nej')}`); await p.waitForTimeout(5000);
    } else ut.push('adressfält: inget');
    const t = rent(await p.evaluate(() => document.body.innerText)); ut.push(`tecken: ${t.length}`);
    const traffar = [...t.matchAll(/.{0,110}\b\d[\d ]{1,5}\s*(?:kr|:-).{0,90}/g)].map((m) => m[0]).slice(0, namn === 'jämförelsen' ? 60 : 16); ut.push(...(traffar.length ? traffar.map((x) => `  · ${x}`) : ['  inga priser i texten']));
    for (const m of t.matchAll(/.{0,120}(?:exkl|inkl|exklusive|inklusive)\.?\s*moms.{0,60}/gi)) { ut.push(`  moms: ${m[0]}`); break; }
    const lankar = await p.evaluate(() => [...new Set([...document.querySelectorAll('a[href]')].map((x) => x.href))].filter((h) => /bredband|fiber|prislist|priser/i.test(h)).slice(0, 14)); ut.push(...lankar.map((l) => `  länk: ${l}`));
  } catch (e) { ut.push(`  FEL ${String(e.message).split('\n')[0]}`); }
  ut.push(...[...anrop].slice(0, 10).map((x) => `  anrop: ${x}`)); console.log(ut.join('\n')); await c.close();
}));
await b.close(); console.log('\n[probe-bredband-direct v6] klar');
