// scripts/probe-fortnox-priser.mjs — skriver ut HELA texten på de prissidor boken ankrar på, så att en människa eller
// agent kan läsa vad ett tal är priset PÅ. Vakterna läser ett tal på en känd plats; de ser inte villkoret bredvid.
// 22 dec 2026: Fortnox prislista bar «(29 kr fr o m 1/1 2027)» och «Paket som inte längre säljs» utan att någon läst det.
// Ren spaning: skriver ingenting i repot. Playwright och nätåtkomst krävs (GitHub Actions).
import { chromium } from 'playwright';

const SIDOR = [
  'https://www.fortnox.se/produkt/prislista',
  'https://www.tele2.se/foretag/mobilabonnemang',
];
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ locale: 'sv-SE', timezoneId: 'Europe/Stockholm',
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36' });
let last = 0;
await Promise.all(SIDOR.map(async (url) => {
  const page = await ctx.newPage();
  try {
    const r = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    for (const sel of ['#onetrust-accept-btn-handler', 'button:has-text("Godkänn alla")', 'button:has-text("Acceptera alla")'])
      await page.click(sel, { timeout: 1200 }).catch(() => {}); // sondvakt-ok: knappen finns bara när cookierutan visas
    await page.waitForTimeout(3500);
    const rader = (await page.evaluate(() => document.body?.innerText ?? '')).split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    console.log(`\n######## ${url} · status ${r?.status()} · ${rader.length} rader ########\n${rader.map((l, i) => `${i + 1}| ${l}`).join('\n')}`);
    if (r?.ok() && rader.some((l) => /\d\s*kr/.test(l))) last += 1;
  } catch (e) { console.log(`\n######## ${url} · FEL ${e.message.split('\n')[0]}`); }
}));
await browser.close();
// Ett grönt som betyder «jag läste ingenting» är värre än ett rött.
if (last !== SIDOR.length) { console.error(`läste priser på ${last} av ${SIDOR.length} sidor`); process.exit(1); }
