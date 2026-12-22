// tests/fortnox.mjs — låser Fortnox verifierade listprisankare (saas-finance) i prisboken.
// Hela sidan läst 2026-12-22 (fortnox.se/produkt/prislista). Driftvakten (verify.mjs fortnox)
// larmar om något pris drivit; den här sviten låser att prisboken bär exakt det vi verifierade.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { BRANCHINDEX } from '../agents/recommender/branchindex.js';

describe('Fortnox — verifierade listpriser låsta i prisboken (saas-finance)', () => {
  const fv = BRANCHINDEX['saas-finance']?.fortnoxVerified;

  test('fortnoxVerified-blocket finns med källa + datum + url', () => {
    assert.ok(fv, 'fortnoxVerified saknas');
    assert.equal(fv.source, 'fortnox-prislista');
    assert.match(fv.lastVerified, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(fv.url, /fortnox\.se\/produkt\/prislista/);
  });

  test('de fyra paket som säljs sedan 1 dec 2026, och kärnmodulen Bokföring', () => {
    assert.deepEqual(fv.paket, { 'Bokföring': 199, 'Bokföring & Fakturering': 368, 'Bokföring, Fakturering & Lön': 597, 'Bokföring, Fakturering, Lön & Analys': 896 });
    assert.equal(fv.moduler['Bokföring'], 199);
  });

  test('de utgående paketen står för sig, med dagen de slutade säljas', () => {
    assert.deepEqual(fv.utgaendePaket, { Mini: 219, 'Mini+': 389, Liten: 369, 'Liten+': 509, Mellan: 519, 'Mellan+': 729, Stor: 739, 'Stor+': 989 });
    assert.equal(fv.utgaendeSaldesTill, '2026-11-30');
    // Ett utgående paket bland de säljbara vore ett råd om något som inte går att köpa.
    for (const n of Object.keys(fv.utgaendePaket)) assert.equal(fv.paket[n], undefined, `${n} säljs inte`);
  });
});
