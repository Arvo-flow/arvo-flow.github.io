// tests/rabattrad.mjs — en rabatt på fakturan hör till licensernas pris.
//
// Funnet 24 dec 2026: tio E3 à 500 kr och «Rabatt −832» är exakt listpris, men svaret blev «+7 990 kr första året». Rabatten låg som en tjänst bredvid,
// alltså lika stor på båda sidor av jämförelsen. Namngav raden nivån räknades den i stället som en elfte licens.
//
// FÅNGAR: rabatten räknas inte in, räknas som en licens, eller sägs vara säkrare fördelad än fakturan visar.
// BLIND: en rabatt som inte kallar sig rabatt, och en rabatt som modellen kallat engångs. Den riktiga modellen kallade tre av tre rabatter på
// abonnemangsfakturor löpande (teach-loop/results.json, test-snapshots/bredband-3.json).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { aggregateLineItems } from '../agents/test-invoice/extract.js';
import { computeLikeForLikeSaasTarget, lflPrisgap, buildLikeForLikeReasoning } from '../agents/recommender/recommend.js';
import { BRANCHINDEX } from '../agents/recommender/branchindex.js';

const NIVAER = BRANCHINDEX['saas-productivity'].licenseTierBenchmarks;
const E3 = 'Microsoft 365 E3', BS = 'Microsoft 365 Business Standard', LIST = NIVAER.e3.msrpAnnual;
const rad = (description, quantity, kr, x = {}) => ({ description, quantity, amount: Math.round(quantity * kr), amount_ore: Math.round(quantity * kr * 100),
  unitPrice: Math.round(kr), unit_price_ore: Math.round(kr * 100), type: 'recurring_subscription', is_prorata: false, is_addon: false, ...x });
const rabatt = (kr, description = 'Rabatt', x = {}) => rad(description, 1, -kr, x);
/** Som i produktionen: läsningen först, sedan licenspriset och texten. Under 500 kr om året är inget byte. */
const kor = (rader) => {
  const f = aggregateLineItems({ supplier: 'Atea', billingPeriod: 'monthly', seatCount: null, projectedRecurringAmount: null, lineItems: rader }, null);
  const lfl = computeLikeForLikeSaasTarget(f.lineItems, NIVAER, f.annualCost), sparat = Math.max(0, f.annualCost - lfl.suggestedAnnualCost);
  const niva = (key) => lfl.tierLines.find((t) => t.key === key);
  return { f, lfl, sparat, e3: niva('e3'), bs: niva('business-standard'), gap: lflPrisgap(lfl), text: buildLikeForLikeReasoning({ supplier: 'Atea', lfl,
    annualCost: f.annualCost, suggestedAnnualCost: lfl.suggestedAnnualCost, savingPerYear: sparat < 500 ? 0 : sparat, billingCycleType: 'monthly' }) };
};
const NED = 5000 - 10 * LIST;   // rabatten som tar tio licenser à 500 kr till listpris

describe('RB · En rabatt hör till licensernas pris', () => {
  test('RB-01 · tio licenser med rabatt ned till listpris ger ingen besparing, och rabatten är aldrig en licens', () => {
    for (const namn of ['Rabatt', 'Partnerrabatt 16,6 %', `Rabatt ${E3}`, 'Volume discount']) for (const quantity of [1, 10, 12, null]) {
      const { lfl, sparat, e3, gap } = kor([rad(E3, 10, 500), rabatt(NED, namn, { quantity })]);
      assert.deepEqual([e3.quantity, e3.billedUnitMonthly, lfl.rabatt, lfl.addonLines.length], [10, LIST, 'inraknad', 0], `${namn} · ${quantity}`);
      assert.ok(sparat < 12, `${namn}: ${sparat} kr`);
      assert.equal(gap.riktning, 'lika');
    }
    // Utan öresavläsning kan båda raderna vara avrundade en halv krona. 416,88 kr är då listpris, inte elva öre över.
    const hel = { amount_ore: null, unit_price_ore: null };
    assert.equal(kor([rad(E3, 8, 500, hel), rabatt(665, 'Rabatt', hel)]).gap.riktning, 'lika');
    // Motprov: utan rabatten är skillnaden hela 83,23 kr per licens, och en rabatt som bara räcker halvvägs lämnar resten.
    assert.equal(Math.round(kor([rad(E3, 10, 500)]).sparat), Math.round(12 * NED));
    const halv = kor([rad(E3, 10, 600), rabatt(500)]);
    assert.deepEqual([halv.e3.billedUnitMonthly, Math.round(halv.sparat)], [550, Math.round(120 * (550 - LIST))]);
  });

  test('RB-02 · texten säger att rabatten är inräknad, och aldrig att kunden saknar rabatt', () => {
    assert.match(kor([rad(E3, 10, 500), rabatt(NED)]).text, /^Ni betalar 416,77 kr per användare och månad för era 10 E3-licenser via Atea — .* är 416,77 kr\. Rabatten på fakturan är inräknad\. Ni betalar alltså exakt Microsofts listpris när rabatten är inräknad\. /);
    assert.match(kor([rad(E3, 10, 600), rabatt(500)]).text, /^Ni betalar 550 kr .* kr\. Rabatten på fakturan är inräknad\. Skillnaden /);
    assert.match(kor([rad(E3, 10, LIST)]).text, /men heller ingen rabatt\./);
    assert.doesNotMatch(kor([rad(E3, 10, LIST)]).text, /inräknad/);
    // Rabatten äter upp hela beloppet: då finns inget pris per licens, och skälet är rabatten.
    const noll = kor([rad(E3, 10, 500), rad('Support', 1, 1000), rabatt(5000, `Rabatt ${E3}`)]);
    assert.equal(noll.e3.billedUnitMonthly, null);
    // En rabatt till, när inget är kvar att dela på: fortfarande inget pris, och inget tal som inte är ett tal.
    const inget = kor([rad(E3, 10, 500), rad('Support', 1, 9000), rabatt(5000), rabatt(100)]).e3;
    assert.deepEqual([inget.billedUnitMonthly, Number.isFinite(inget.tolerans)], [null, true]);
    assert.match(noll.text, /går inte att prissätta per licens: fakturan bär en rabatt, och vi kan inte räkna ut vad en licens kostar efter den\./);
  });

  test('RB-03 · säger fakturan inte vad rabatten gäller räknas hela på licenserna, och det står i texten', () => {
    const stod = rad('Supportavtal', 1, 1000);
    const over = kor([rad(E3, 10, 600), stod, rabatt(500)]);
    assert.deepEqual([over.lfl.rabatt, over.e3.billedUnitMonthly, over.gap.riktning], ['oviss', 550, 'over']);
    assert.match(over.text, / är 416,77 kr\. I ert pris är en rabatt på fakturan räknad helt på licenserna\. Gäller den något annat är ert pris per licens högre\. /);
    // På eller under listpris med hela rabatten: riktningen är okänd, för en del av rabatten kan höra till supporten.
    for (const kr of [NED, 1500]) { const u = kor([rad(E3, 10, 500), stod, rabatt(kr)]); assert.equal(u.gap, null); assert.match(u.text, /fakturan bär en rabatt, och vi kan inte räkna ut/); }
    // Rabatten kan lika gärna gälla telefonen på samma faktura, fast den betalas en gång.
    assert.equal(kor([rad(E3, 10, 600), rad('iPhone 16', 1, 8000, { type: 'one_time_fee' }), rabatt(500)]).lfl.rabatt, 'oviss');
    assert.equal(kor([rad(E3, 10, 600), rad('Kreditering', 1, -900, { type: 'one_time_fee' }), rabatt(500)]).lfl.rabatt, 'inraknad');
    // Namnger raden en nivå som inte står på fakturan är den oviss också utan andra rader.
    assert.equal(kor([rad(E3, 10, 600), rabatt(500, 'Rabatt Microsoft 365 E5')]).lfl.rabatt, 'oviss');
    // Namnger den tjänsten hör den dit: licensens pris och besparingen är desamma som utan rabatt.
    for (const [tjanst, namn] of [['Teams Phone', 'Rabatt Teams Phone'], ['Supportavtal Guld', 'Rabatt support 20 %'], ['Microsoft Premier Support', 'Discount premier support'], ['Backup', 'Backuprabatt 10 %'], ['Support', 'Rabatt supportavtal']]) {
      const t = kor([rad(E3, 10, 500), rad(tjanst, 1, 1000), rabatt(200, namn)]);
      assert.deepEqual([t.e3.billedUnitMonthly, t.lfl.rabatt, t.lfl.addonLines.map((a) => a.amount), Math.round(t.sparat)], [500, null, [1000, -200], Math.round(12 * NED)], namn);
    }
    // … men namnger den licensen är det licensens, och ordet «rabatterat» på tjänsten pekar inte ut den.
    assert.equal(kor([rad(E3, 10, 600), rad('Supportavtal', 1, 1000), rabatt(500, 'Rabatt Microsoft 365 E3 med support')]).lfl.rabatt, 'inraknad');
    assert.equal(kor([rad(E3, 10, 600), rad('Support (rabatterat pris)', 1, 1000), rabatt(500)]).lfl.rabatt, 'oviss');
    // Ett ord som licensen också bär pekar inte ut tjänsten.
    assert.equal(kor([rad(E3, 10, 600), rad('Microsoft Premier Support', 1, 1000), rabatt(500, 'Rabatt Microsoft')]).lfl.rabatt, 'oviss');
    // Namnger raden licensen är den säker, vad som än står bredvid.
    assert.deepEqual([kor([rad(E3, 10, 600), stod, rabatt(500, `Rabatt ${E3}`)]).lfl.rabatt, kor([rad(E3, 10, 500), stod, rabatt(1500, `Rabatt ${E3}`)]).gap.riktning], ['inraknad', 'under']);
  });

  test('RB-04 · två nivåer delar rabatten efter vad de kostar, och en kreditering eller en licens mindre är ingen rabatt', () => {
    const bada = kor([rad(E3, 10, 500), rad(BS, 20, 160), rabatt(820)]);   // 10 % av 8 200 kr
    assert.deepEqual([bada.lfl.rabatt, bada.e3.billedUnitMonthly, bada.bs.billedUnitMonthly], ['fordelad', 450, 144]);
    assert.match(bada.text, /Rabatten på fakturan är inräknad och fördelad efter vad licenserna kostar\./);
    const en = kor([rad(E3, 10, 500), rad(BS, 20, 160), rabatt(500, `Rabatt ${E3}`)]);
    assert.deepEqual([en.lfl.rabatt, en.e3.billedUnitMonthly, en.bs.billedUnitMonthly], ['inraknad', 450, 160]);
    // Två rabatter: det osäkraste läget gäller hela texten, i vilken ordning de än står.
    for (const tva of [[rabatt(500, `Rabatt ${E3}`), rabatt(320)], [rabatt(320), rabatt(500, `Rabatt ${E3}`)]]) assert.equal(kor([rad(E3, 10, 500), rad(BS, 20, 160), ...tva]).lfl.rabatt, 'fordelad');
    for (const minus of [rad(E3, -1, 500), rad(`Kreditering ${E3}`, -1, 500)]) { const { e3, lfl } = kor([rad(E3, 10, 500), minus]); assert.deepEqual([e3.quantity, e3.billedUnitMonthly, lfl.rabatt], [9, 500, null]); }
    for (const plus of [rad(`${E3} (rabatterat från 500)`, 10, 450), rad(E3, 10, 450)]) assert.deepEqual([kor([plus]).e3.quantity, kor([plus]).lfl.rabatt], [10, null]);
    const tva = kor([rad(E3, 10, 500), rad(`${E3} (rabatterat från 500)`, 5, 440)]);
    assert.deepEqual([tva.e3.quantity, tva.e3.billedUnitMonthly, tva.lfl.rabatt], [15, 480, null]);
    // En rabatt på en nivå som inte faktureras är inte en licens à −500 kr.
    assert.deepEqual(kor([rad('Supportavtal', 1, 5000), rabatt(500, `Rabatt ${E3}`)]).lfl.tierLines, []);
    assert.equal(kor([rad(E3, 10, 500), rad('Kreditering', 1, -500)]).lfl.rabatt, null);
    // Utan licenser på fakturan finns inget att räkna rabatten på: raden är kvar som den var.
    assert.equal(computeLikeForLikeSaasTarget([rad('Support', 1, 1000), rabatt(200)], NIVAER, 9600).rabatt, null);
  });
});
