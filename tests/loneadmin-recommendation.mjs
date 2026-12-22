// tests/loneadmin-recommendation.mjs — DEDIKERAD svit för löneadministration (Hög B-kategorin).
// Låser den deterministiska löne-rätt-storleken: kundens faktiska per-anställd-kostnad (normaliserad,
// exkl moms) mot Fortnox Löns publika listpris för en ny kund det första året (Lön, Access och per anställd). Ingen
// FX, ingen hård besparing renderad — annualSaving är gated review. Detta är beviset revisionsgrinden kräver.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recommend } from '../agents/recommender/recommend.js';
import { BRANCHINDEX } from '../agents/recommender/branchindex.js';
import { deriveLoneadminHeadcount, lonejamforelse, lonListprisText } from '../lib/loneadmin-rightsizing.js';

const inv = (lineItems, seatCount, employees) => ({
  customer:    { industry: 'konsult', employees: employees ?? null },
  categorized: { category: 'loneadmin', subType: 'program', normalizedSupplier: null, confidence: 0.95 },
  invoice:     { lineItems, seatCount, billingPeriod: 'monthly' },
});
const line = (description, amount, quantity) => ({ type: 'recurring_subscription', description, amount, quantity });

describe('Löneadmin · prisboken (Fortnox Lön-ankare, exkl moms verifierat)', () => {
  test('LB-01 · fortnoxLonVerified bär 229 + Access 29 fast, 29/anställd och 5/lönebesked, exkl moms', () => {
    const fv = BRANCHINDEX.loneadmin.fortnoxLonVerified;
    assert.equal(fv.vatBasis, 'exkl');
    assert.equal(fv.lonMonthly, 229);
    assert.equal(fv.accessMonthly, 29, 'baskostnaden gäller samtliga kunder — utan den blir golvet för lågt');
    assert.equal(fv.fixedMonthly, fv.lonMonthly + fv.accessMonthly, 'summan är inte sina delar');
    assert.equal(fv.perEmployeeMonthly, 29, 'det aviserade priset: jämförelsen gäller tolv månader framåt');
    assert.equal(fv.perPayslip, 5);
  });
});

describe('Löneadmin · anställd-härledning (aldrig en gissning)', () => {
  test('seatCount har företräde', () => {
    assert.equal(deriveLoneadminHeadcount({ seatCount: 30, lineItems: [] }, { employees: 5 }), 30);
  });
  test('störst rad-quantity (per-anställd-fakturering)', () => {
    assert.equal(deriveLoneadminHeadcount({ lineItems: [line('Visma Lön', 1200, 20)] }, null), 20);
  });
  test('"(N anställda)" ur radtext', () => {
    assert.equal(deriveLoneadminHeadcount({ lineItems: [line('Lönekörning (18 anställda)', 1080)] }, null), 18);
  });
  test('inget antal → null (faller till offert)', () => {
    assert.equal(deriveLoneadminHeadcount({ lineItems: [line('Lönehantering', 5000)] }, { employees: 0 }), null);
  });
});

describe('Löneadmin · recommend() — deterministisk, Zero Trust (ingen AI, ingen FX)', () => {
  test('Visma över golvet → per-anställd exkl, Fortnox-golv, gated annualSaving, ingen hård besparing', async () => {
    const r = await recommend(inv([line('Visma Lön lönekörning', 1200, 20)], 20));
    assert.equal(r.recommendationType, 'optimize');
    assert.equal(r.revisionGate, 'audited');
    assert.ok(r.loneadminRightsizing, 'loneadminRightsizing ska finnas');
    assert.equal(r.loneadminRightsizing.headcount, 20);
    assert.equal(r.loneadminRightsizing.perEmployeeMonthly, 60);     // 1200/20
    assert.equal(r.loneadminRightsizing.floorTotalMonthly, 838);     // 229 + 29 + 29×20
    assert.equal(r.loneadminRightsizing.floorPerEmployee, 41.9);     // 838/20
    assert.equal(r.loneadminRightsizing.overFloorPct, 43);           // (60−41.9)/41.9
    assert.equal(r.loneadminRightsizing.annualSaving, 4344);         // (1200−838)×12
    assert.equal(r.loneadminRightsizing.aboveFloor, true);
    assert.equal(r.suggestedSupplier, 'Fortnox Lön');
    // Zero Trust: ingen hård besparing renderas — bara den gated potentialen.
    assert.equal(r.suggestedAnnualCost, null);
    assert.equal(r.grossSaving, null);
    assert.equal(r.savingPerYear, null);
    assert.equal(r.optimizationSaving, null);
    assert.match(r.reasoning, /60,00 kr\/anställd/);
    // Texten säger listpriset med sina delar, och årstalet gäller det första året: Access kostar 9–199 kr därefter.
    assert.match(r.reasoning, /enligt publikt listpris 229 kr\/mån \+ 29 kr\/anställd vid 12 månaders avtal \(priset per anställd från 1 januari 2027\), och Fortnox Access 29 kr\/mån det första året/);
    assert.match(r.reasoning, /skillnaden 4\u00a0344 kr det första året/);
    assert.equal(r.loneadminRightsizing.listprisText, lonListprisText());
    assert.doesNotMatch(r.reasoning, /verifierat lägst|realiserar|bevakar/, 'löfte utan mekanik (regel 9)');
  });

  test('redan på Fortnox Lön → ingen besparing, ingen föreslagen leverantör', async () => {
    const r = await recommend(inv([line('Fortnox Lön', 700, 20)], 20));
    assert.equal(r.loneadminRightsizing.alreadyFortnox, true);
    assert.equal(r.loneadminRightsizing.annualSaving, null);
    assert.equal(r.loneadminRightsizing.aboveFloor, false);
    assert.equal(r.suggestedSupplier, null);
    assert.match(r.reasoning, /Fortnox står redan på fakturan, så vi lägger inte fram något byte dit/);
    // K-4: koden läser ordet Fortnox, inte tjänsten. En integrationsrad på en Hogia-faktura är inte Fortnox Lön.
    const hogia = await recommend(inv([line('Hogia Lön', 1500, 20), line('Integration mot Fortnox Bokföring', 99)], 20));
    assert.equal(hogia.loneadminRightsizing.alreadyFortnox, true);
    assert.doesNotMatch(hogia.reasoning, /har redan/);
    assert.doesNotMatch(r.reasoning, /bevakar/);
  });

  test('i nivå med/under golvet → ingen fabricerad besparing', async () => {
    const r = await recommend(inv([line('Hogia Lön', 600, 20)], 20));
    assert.equal(r.loneadminRightsizing.aboveFloor, false);
    assert.equal(r.loneadminRightsizing.annualSaving, null);
    assert.equal(r.suggestedSupplier, null);
    assert.match(r.reasoning, /Fortnox Lön med Fortnox Access kostar enligt publikt listpris 41,90 kr\/anställd det första året för er storlek, så vi lägger inte fram något byte dit/);
    assert.doesNotMatch(r.reasoning, /ligger rätt|bevakar/);
  });

  test('lönebesked-rad EXKLUDERAS ur golvjämförelsen (per-anställd förblir 60, ej 65)', async () => {
    const r = await recommend(inv([
      line('Visma Lön', 1200, 20),
      line('Lönebesked Kivra-utskick', 100, 20),
    ], 20));
    assert.equal(r.loneadminRightsizing.hasPayslip, true);
    assert.equal(r.loneadminRightsizing.excludedPayslipMonthly, 100);
    assert.equal(r.loneadminRightsizing.perEmployeeMonthly, 60);   // 1200/20 — INTE 1300/20 = 65
    assert.equal(r.loneadminRightsizing.overFloorPct, 43);         // golvgapet blåses inte upp av rörlig rad
    assert.equal(r.loneadminRightsizing.annualSaving, 4344);       // (1200−838)×12, payslip ej med
    assert.match(r.reasoning, /Lönebesked.*rörliga/i);
  });

  test('LB-02 · en kund mellan det gamla och det nya listpriset får inget byte', async () => {
    // 20 anställda för 800 kr/mån: boken sa 699 till 22 dec och vi hade påstått 1 212 kr/år. Fortnox kostar 838.
    const r = await recommend(inv([line('Hogia Lön', 800, 20)], 20));
    assert.equal(r.loneadminRightsizing.aboveFloor, false);
    assert.equal(r.loneadminRightsizing.annualSaving, null);
    // Motprovet: en krona över det nya listpriset ÄR ett fynd, och ett saknat tal ger ingen jämförelse.
    assert.equal(lonejamforelse({ headcount: 20, currentMonthly: 839 }).annualSaving, 12);
    assert.equal(lonejamforelse({ headcount: 20, currentMonthly: 838 }).annualSaving, null);
    assert.equal(lonejamforelse({ headcount: null, currentMonthly: 800 }), null);
    assert.equal(lonejamforelse({ headcount: 20, currentMonthly: undefined }), null);
  });

  test('LB-03 · fakturavyn läser bara fält motorn bär, och skriver inga egna priser', async () => {
    const la = (await recommend(inv([line('Visma Lön', 1200, 20)], 20))).loneadminRightsizing;
    const vy = readFileSync(new URL('../src/pages/TestaFaktura/index.js', import.meta.url), 'utf8');
    const a = vy.indexOf('const la = result.recommendation.loneadminRightsizing;');
    const kort = vy.slice(a, vy.indexOf('</AdvisoryCard>', a));
    const falt = [...new Set([...kort.matchAll(/\bla\.(\w+)/g)].map((m) => m[1]))];
    assert.ok(falt.length >= 10 && falt.includes('listprisText') && falt.includes('listprisDatum'), `bara ${falt.length} fält lästa`);
    for (const f of falt) assert.notEqual(la[f], undefined, `kortet läser la.${f}, som motorn inte bär`);
    // Kortet bar «199 kr/mån + 25 kr/anställd» som egen text och följde inte med när listpriset höjdes.
    assert.doesNotMatch(kort, /\d+\s*kr\//, 'ett pris skrivet i vyn följer inte prisboken');
    // Pillret per läge och foten: utbytta mot varandra fällde de noll tester (V-4). Och 41,90 är Lön OCH Access (K-3).
    const platt = kort.replace(/\s+/g, ' ');
    assert.ok(platt.includes('{la.alreadyFortnox ? ( <span className="adv-pill neutral">Fortnox står redan på fakturan</span> ) : over ? ( <span className="adv-pill warn">~{la.overFloorPct} % över Fortnox listpris</span> ) : ( <span className="adv-pill ok">{la.aboveFloor ? \'Nära Fortnox listpris\' : \'Inte över Fortnox listpris\'}</span> )}'), 'pillret säger fel sak för ett läge');
    assert.ok(platt.includes('Ni betalar inte mer än vad Fortnox Lön med Fortnox Access kostar det första året enligt publikt listpris'));
    assert.ok(platt.includes('Fortnox Access är en baskostnad som efter det första året beror på antalet verifikationer.'));
    assert.doesNotMatch(platt, /har redan Fortnox|Fortnox Löns publika listpris/);
  });

  test('ej normaliserbar (saknar anställda) → talfritt offert-läge, ingen siffra', async () => {
    const r = await recommend(inv([line('Lönehantering', 5000)], null, null));
    assert.equal(r.requiresQuote, true);
    assert.equal(r.revisionGate, 'audited');
    assert.equal(r.loneadminRightsizing, null);
    assert.equal(r.suggestedAnnualCost, null);
    assert.ok(!/\d[\d\s.,]*\s*kr/i.test(r.reasoning), 'offert-copy ska vara talfri om pengabelopp');
  });
});
