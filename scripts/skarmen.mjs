#!/usr/bin/env node
// scripts/skarmen.mjs — kör renderingssonderna mot det byggda paketet och blir röd när en vy säger något annat än den ska.
//
// Varför: sviten läser källrader och svar, aldrig skärmen. Den var grön med arton fel inlagda i fakturavyns formulär, medan
// sonden fällde dem (ops/GRANSKNING-utskick-andra.md, U2-6). Sonderna kördes bara när någon mindes det.
//
// FÅNGAR: ett besked, ett belopp eller en knapp som inte syns, syns fel eller syns när den inte ska, i de lägen sonderna kör.
// BLIND: vyer utan sond (listan UTANFOR säger vilka sonder som inte körs och varför), Safari och Firefox, och utseendet:
//   bilderna sparas men ingen maskin tittar på dem.
//
// Kör: npm run build && node scripts/skarmen.mjs [namn …]     Kräver `playwright`. CHROME_BIN väljer webbläsare.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const ROT = new URL('..', import.meta.url).pathname;

/** Sonderna som körs: de har egna kontroller, ett eget svar från servern och inget anrop mot produktion. */
export const SONDER = ['utskick', 'sparren', 'loneadmin', 'prisbesked', 'mobilscore', 'rattstorlek', 'hardvara', 'planvalsgrind', 'prisavvikelse',
  'intag', 'registret', 'lagesregister', 'kundmeningar', 'tystnaden', 'rumsnyckel', 'premiumgrind', 'saasfinance-rightsizing'];

/** Sonderna som inte körs här, med skälet. En ny sond som inte står i någon av listorna fäller sviten (SM-01). */
const BILD = 'fotograferar och prövar ingenting: bilden är till för ett öga';
const LIVE = 'läser produktionen eller en fil därifrån, och ska inte köras på varje PR';
export const UTANFOR = {
  'rummet-prisboken': LIVE, testyta: LIVE, 'landing-copy': LIVE, 'reveal-live': LIVE, 'switch-live': LIVE, 'kontoret-real': LIVE,
  'acting-fix': BILD, 'adobe-card': BILD, domforst: BILD, 'dropbox-card': BILD, forecast: BILD, forensics: BILD, 'google-card': BILD,
  'landing-local': BILD, 'm365-rightsizing': BILD, 'model-update': BILD, molnvaxel: BILD, 'mork-cards': BILD, portfolio: BILD,
  prospect: BILD, 'rum-granskning': BILD, shelfware: BILD, verifikationskvitto: BILD,
};

/** Kör en sond i en egen process. Allt utom utgångskod 0 är rött, också när den hänger. */
export const korSond = (namn, { katalog = join(ROT, 'scripts'), grans = 6 * 60000 } = {}) => new Promise((klar) => {
  const t0 = Date.now(); let ut = '';
  const b = spawn(process.execPath, [join(katalog, `screenshot-${namn}.mjs`)], { cwd: ROT, env: process.env });
  const vakt = setTimeout(() => { ut += `\n✗ sonden svarade inte på ${grans / 1000} s`; b.kill('SIGKILL'); }, grans);
  for (const s of [b.stdout, b.stderr]) s.on('data', (d) => { ut += d; });
  b.on('close', (kod) => { clearTimeout(vakt); klar({ namn, gron: kod === 0, sek: Math.round((Date.now() - t0) / 1000), ut }); });
});

const svans = (ut, n) => ut.split('\n').filter((l) => l.trim()).slice(-n).map((l) => `    ${l.slice(0, 300)}`).join('\n');

/** Kör alla, några åt gången, och skriver varför en röd är röd. Svaret är de röda sondernas namn. */
export async function korAlla(namn, { platser = 2, skriv = console.log, ...val } = {}) {
  const ko = [...namn]; const roda = [];
  await Promise.all(Array.from({ length: platser }, async () => {
    for (let n = ko.shift(); n; n = ko.shift()) {
      let r = await korSond(n, val);
      // En sond som dog utan en enda röd kontroll har inte sagt något om skärmen. Den körs en gång till, och det skrivs ut.
      if (!r.gron && !r.ut.includes('✗')) { skriv(`⟳ ${n} kraschade och körs en gång till:\n${svans(r.ut, 8)}`); r = await korSond(n, val); }
      skriv(`${r.gron ? '✓' : '✗'} ${n} · ${r.sek} s`);
      if (r.gron) continue;
      roda.push(n);
      // De röda kontrollerna, och slutet av utskriften när sonden kraschade: där står felet.
      const kontroller = r.ut.split('\n').filter((l) => l.includes('✗')).slice(0, 40).map((l) => `    ${l.slice(0, 300)}`);
      skriv([...kontroller, ...(!kontroller.length || /\bat .+:\d+:\d+/.test(r.ut) ? [svans(r.ut, 16)] : [])].join('\n'));
    }
  }));
  return roda;
}

/** Hela körningen. Svaret är processens utgångskod. */
export async function huvud(valda, { bygge = join(ROT, 'build/index.html'), skriv = console.log, ...val } = {}) {
  if (!existsSync(bygge)) { skriv('✗ build/ saknas — kör `npm run build` först.'); return 1; }
  const namn = valda.length ? valda : SONDER;
  const roda = await korAlla(namn, { skriv, ...val });
  skriv(roda.length ? `\n✗ Skärmen: ${roda.length} av ${namn.length} sonder är röda (${roda.join(', ')})` : `\n✓ Skärmen: ${namn.length} sonder gröna`);
  return roda.length ? 1 : 0;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  process.exitCode = await huvud(process.argv.slice(2), { platser: Number(process.env.SKARMEN_PLATSER ?? 2) });
}
