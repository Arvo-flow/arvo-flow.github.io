// tests/fortnox-recommendation.mjs — DEDIKERAD revisionssvit för saas-finance (Fortnox).
// Fortnox paketstege Mini–Liten–Mellan–Stor slutade säljas 30 nov 2026 och gäller bara kunder som redan har den.
// Sviten låser att vi inte föreslår ett paket som inte går att köpa, vare sig i en ny analys eller ur en lagrad.
// Stegens egen aritmetik prövas i tests/spiris-recommendation.mjs (samma motor, en köpbar stege).

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { detectSaasFinancePaket, saasFinanceRightsizing } from '../lib/saas-finance-rightsizing.js';
import { rattstorleksKort } from '../lib/rattstorlekskort.js';
import { recommend } from '../agents/recommender/recommend.js';

const inv = (desc, amount = null) => [{ type: 'recurring_subscription', description: desc, amount }];

describe('Fortnox · inget byte till ett paket som inte säljs', () => {
  test('FX-01 · ingen av de gamla paketnivåerna ger ett byte', () => {
    for (const p of ['Mini', 'Liten', 'Mellan', 'Stor']) {
      assert.equal(saasFinanceRightsizing(inv(`Fortnox Paket ${p}`, 700)), null, p);
      assert.equal(detectSaasFinancePaket(inv(`Fortnox Paket ${p}`, 700)), null, p);
    }
    // Motprovet: samma motor hittar en stege som fortfarande säljs.
    assert.equal(saasFinanceRightsizing(inv('Spiris Skala', 549)).targetPaket, 'Driva');
  });

  test('FX-02 · ett lagrat Fortnox-byte visas inte i rummet, och Spiris gör det', () => {
    const lagrat = { falt: 'saasFinanceRightsizing', vendor: 'Fortnox', currentPaket: 'Stor', currentMonthly: 710,
      targetPaket: 'Mellan', targetMonthly: 490, deltaMonthly: 220, annualSaving: 2640 };
    assert.equal(rattstorleksKort(lagrat), null);
    assert.equal(rattstorleksKort({ ...lagrat, vendor: 'Spiris' }).annualImpact, 2640);
  });

  test('FX-03 · okänd rad → null (t.ex. «Stor skärm»)', () => {
    assert.equal(detectSaasFinancePaket(inv('Stor skärm 27 tum', 2000)), null);
    assert.equal(detectSaasFinancePaket(inv('Microsoft 365 Business', 130)), null);
    assert.equal(detectSaasFinancePaket([]), null);
  });
});

describe('Fortnox · recommend() end-to-end (deterministisk, ingen AI)', () => {
  const faktura = (desc, amount) => ({
    customer:    { industry: 'konsult', employees: 10 },
    categorized: { category: 'saas-finance', subType: 'affärssystem', normalizedSupplier: 'Fortnox', confidence: 0.95 },
    invoice:     { annualCost: amount * 12, billingPeriod: 'monthly', lineItems: inv(desc, amount) },
  });

  test('FX-04 · Fortnox Stor, Mini och ett okänt system: talfritt läge utan byte', async () => {
    for (const [d, a] of [['Fortnox Paket Stor', 739], ['Fortnox Mini', 219], ['Visma eEkonomi Smart', 400]]) {
      const r = await recommend(faktura(d, a));
      assert.equal(r.requiresQuote, false, `${d}: «Kräver offert — volymdata behövs» är falskt, listpriset finns`);
      assert.equal(r.recommendationType, 'no_action', d);
      assert.equal(r.shouldSwitch, false, d);
      assert.equal(r.revisionGate, 'audited', d);
      for (const f of ['saasFinanceRightsizing', 'suggestedSupplier', 'suggestedAnnualCost', 'savingPerYear', 'optimizationSaving']) assert.equal(r[f], null, `${d}: ${f}`);
      assert.equal(r.reasoning, 'Fakturan gäller ert bokföringssystem. Vi har inget byte att lägga fram för det.');
    }
  });
});
