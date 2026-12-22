// lib/verifiers/fortnox.mjs — verifierar Fortnox publika listpriser (saas-finance-ankare)
// mot branchindex.['saas-finance'].fortnoxVerified. Prislistan är JS-renderad → Playwright
// (needsBrowser:true). Läser de fyra paket som säljs sedan 1 dec 2026 och kärnmodulen Bokföring på
// fortnox.se/produkt/prislista. Rött vid drift.
import { BRANCHINDEX } from '../../agents/recommender/branchindex.js';
import { withPage, kontextUtdrag, numCheck, lasEntydigt, TAL_SV } from './core.mjs';

const URL = 'https://www.fortnox.se/produkt/prislista';

// Ankra på de fyra paket som säljs sedan 1 dec 2026 och kärnmodulen Bokföring (etikett + pris i närhet).
const ANKARE = ['Bokföring', 'Bokföring & Fakturering', 'Bokföring, Fakturering & Lön', 'Bokföring, Fakturering, Lön & Analys'];
const ankare = (fv) => [...ANKARE.map((n) => [`Paket ${n}`, fv.paket[n]]), ['Modul Bokföring', fv.moduler['Bokföring']]];

// De fyra nypaketen står i ett block i fast ordning, och blocket läses som en enhet (avläst 22 dec). «Bokföring N kr/mån»
// står två gånger på sidan, som paket och som modul. Modulen läses på sin plats i programlistan, före «Bokföring Attest».
const PRIS = String.raw`\s+(${TAL_SV})\s*kr\s*\/\s*mån`;
const PAKETBLOCK = new RegExp(ANKARE.map((n) => n + PRIS).join(String.raw`\s+`), 'g');
const BOKFORING = new RegExp(String.raw`\bBokföring${PRIS}\s+Bokföring Attest`, 'g');

/** Vad sidan säger på de förankrade platserna; null där platsen inte finns eller är tvetydig. */
export function fortnoxLas(text) {
  const p = lasEntydigt(text, PAKETBLOCK);
  const b = lasEntydigt(text, BOKFORING);
  return { ...Object.fromEntries(ANKARE.map((n, i) => [`Paket ${n}`, p?.[i] ?? null])), 'Modul Bokföring': b?.[0] ?? null };
}

/** Checkarna ur en redan läst sidtext — ren funktion, så att sviten kan mata den. */
export function fortnoxChecks(fv, text) {
  const live = fortnoxLas(text);
  return ankare(fv).map(([name, price]) => numCheck(`${name} (kr/mån, exkl moms)`, price, live[name], { unit: ' kr' }));
}

/** Vad sidan visade runt varje etikett och varje lagrat pris — för loggen. */
export function fortnoxKontext(fv, text) {
  return ankare(fv).flatMap(([name, price]) => [
    `etikett ${name}: ${kontextUtdrag(text, new RegExp(name.replace(/^(Paket|Modul) /, ''), 'i'), { fore: 25, efter: 45, max: 6 }).map((s) => `«${s}»`).join(' · ') || '(ingen träff)'}`,
    `pris ${price} kr: ${kontextUtdrag(text, new RegExp(`\\b${price}\\s*kr`, 'i'), { fore: 45, efter: 15, max: 4 }).map((s) => `«${s}»`).join(' · ') || '(ingen träff)'}`,
  ]);
}

export default {
  id: 'fortnox',
  category: 'saas-finance',
  label: 'Fortnox publika listpriser (paket + modul)',
  // ── VAD VAKTEN FAKTISKT LÄSER (vaktkontraktet, tvingande sedan 2026-08-12) ────────────────
  // Prisauditens täckning mättes förr på LEVERANTÖRSNIVÅ: fanns en verifierare för leverantören
  // ansågs varje prisbokspost för den leverantören täckt. Så stod E3 och E5 — bokens största tal —
  // obevakade bakom en grön audit. Deklarationen nedan listar de prisboksnycklar den här modulen
  // LÄSER, och auditen prövar mot listan i stället för mot ett leverantörsnamn.
  // Tom lista = ett SVAR, inte ett hål: den här vakten läser kategorins toppnivåpriser, inte
  // några licensnivåer. Skillnaden mellan "läser inga" och "ingen frågade" måste synas i koden.
  bevakadeTiers: [],
  // Vilken KATEGORIPOST i prisboken vakten daterar (top-level lastVerified). Infört 2026-08-22:
  // kategoriposternas datum ruttnade i tysthet precis som nivåernas — molnvaxel låg 66 dagar
  // gammal medan den här vakten körde veckovis och bekräftade priset varje gång. `null` är ett
  // giltigt SVAR (vakten daterar ingen kategoripost), men svaret måste finnas: skillnaden mellan
  // «vaktar ingen» och «ingen frågade» ska stå i koden.
  bevakadKategori: 'saas-finance',
  // VAKTKONTRAKTET (lib/vaktkontrakt.js): den fråga som ska ställas innan något kallas vakt.
  fangar: 'Fortnox ändrar priset på något av de fyra paket som säljs sedan 1 dec 2026, eller på modulen Bokföring: vakten läser talen i paketblocket och på modulens rad och visar det nya (DRIFT).',
  blind: 'De utgående paketen (Mini–Stor+) och Fortnox Access läses inte här. Byter Fortnox ordning på paketen eller bryter upp blocket hittar vakten inte platsen och blir OLÄSBAR, inte DRIFT. Kampanjer och priser som bara framgår i en offert syns aldrig.',
  needsBrowser: true,
  schedule: '30 7 * * 1',
  async run() {
    const fv = BRANCHINDEX['saas-finance']?.fortnoxVerified;
    if (!fv?.paket) return { checks: [], notes: ['fortnoxVerified saknas i prisboken'], fatal: true };

    const text = await withPage(URL, async (page) => (await page.evaluate(() => document.body?.innerText ?? '')).replace(/\s+/g, ' '));
    if (!text) return { checks: [], notes: ['kunde inte läsa Fortnox prislista'], fatal: true };

    return { checks: fortnoxChecks(fv, text), notes: fortnoxKontext(fv, text) };
  },
};
