// lib/enhetsfras.js — ENHETEN FÖR ETT PER-ENHETSTAL I EN KUNDYTA (flyttad ur api/invoice-history 2026-09-24).
//
// Enhetsfras per kategori — BRANCHINDEX-medianen är PER ENHET (per användare/år, per
// abonnemang/år), aldrig en totalsumma. unit-fältet ('kr/år') ljuger; noten bär sanningen.
// Därför en explicit allowlist: en kategori utan känd enhetsfras får ALDRIG bli ett ankare
// (då skulle vi riskera att märka ett per-enhet-tal som vore det en totalsumma — enhetsfelet
// som enhetskarantänen finns för att stoppa). Bandet visas, kundjämförelse görs ALDRIG här
// (den bor i innehavskortet, byggt ur kundens egen verifierade analys).
export const BRANCH_ANCHOR_UNIT = {
  'saas-productivity': { label: 'per användare/år', noun: 'användare',   nounPl: 'användare' },
  'saas-creative':     { label: 'per användare/år', noun: 'användare',   nounPl: 'användare' },
  'saas-crm':          { label: 'per användare/år', noun: 'användare',   nounPl: 'användare' },
  mobil:               { label: 'per abonnemang/år', noun: 'abonnemang', nounPl: 'abonnemang' },
  bredband:            { label: 'per anslutning/år', noun: 'anslutning', nounPl: 'anslutningar' },
  // loneadmin står INTE här (struken 2026-12-22, andra blicken på PR #95). Priset beror på antalet anställda, och
  // rummet mätte varje rad mot bandets representant (5, 20 eller 100): 10 anställda à 500 kr/mån blev «19 % mer»
  // i rummet och «inte över listpris» i fakturavyn. Och rummet kallar talet «det billigaste publicerade priset»,
  // medan samma prislista säljer Enkel lön billigare till bolag med högst 22 anställda. Jämförelsen räknas på
  // kundens eget antal i lib/loneadmin-rightsizing.js och står i kortet. BA-12.
};
