// tests/rabattrad.mjs — en rabatt på fakturan hör till licensernas pris.
//
// Funnet 24 dec 2026: tio E3 à 500 kr och «Rabatt −832» är exakt listpris, men svaret blev «+7 990 kr första året». Rabatten låg som en tjänst bredvid,
// alltså lika stor på båda sidor av jämförelsen. Namngav raden nivån räknades den i stället som en elfte licens.
//
// FÅNGAR: en rabatt vi vet gäller licenserna räknas inte in, räknas som en licens, eller nämns vid ett pris som inte bär den.
// BLIND: en rabatt vi inte vet vad den gäller ligger bredvid som förut, så besparingen kan vara för hög. Det gäller också en onämnd rabatt på två
// nivåer och en rabatt för en del av perioden. En rabatt som inte heter rabatt i sitt första ord, och en som modellen kallat engångs. Den riktiga modellen kallade tre av tre rabatter på abonnemangsfakturor löpande (teach-loop/results.json,
// test-snapshots/bredband-3.json).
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
const kor = (rader, projektion = null, billingPeriod = 'monthly') => {
  const f = aggregateLineItems({ supplier: 'Atea', billingPeriod, seatCount: null, projectedRecurringAmount: projektion, lineItems: rader }, null);
  const lfl = computeLikeForLikeSaasTarget(f.lineItems, NIVAER, f.annualCost), sparat = Math.max(0, f.annualCost - lfl.suggestedAnnualCost);
  const niva = (key) => lfl.tierLines.find((t) => t.key === key);
  return { f, lfl, sparat, e3: niva('e3'), bs: niva('business-standard'), gap: lflPrisgap(lfl), text: buildLikeForLikeReasoning({ supplier: 'Atea', lfl,
    annualCost: f.annualCost, suggestedAnnualCost: lfl.suggestedAnnualCost, savingPerYear: sparat < 500 ? 0 : sparat, billingCycleType: 'monthly' }) };
};
const NED = 5000 - 10 * LIST;   // rabatten som tar tio licenser à 500 kr till listpris

/** Licensens tal och text, utan det som bara säger att en rabatt finns på fakturan. */
const utanNamn = ({ lfl: { rabatt: _, ...lfl }, gap, sparat }) => ({ lfl, gap, sparat });

describe('RB · En rabatt hör till licensernas pris', () => {
  test('RB-01 · tio licenser med rabatt ned till listpris ger ingen besparing, och rabatten är aldrig en licens', () => {
    for (const namn of ['Rabatt', 'Partnerrabatt 16,6 %', `Rabatt ${E3}`, 'Discount 16.6 %']) for (const quantity of [1, 10, 12, null]) {
      const { lfl, sparat, e3, gap } = kor([rad(E3, 10, 500), rabatt(NED, namn, { quantity })]);
      assert.deepEqual([e3.quantity, e3.billedUnitMonthly, e3.rabatt, lfl.addonLines.length], [10, LIST, true, 0], `${namn} · ${quantity}`);
      assert.ok(sparat < 12, `${namn}: ${sparat} kr`);
      assert.equal(gap.riktning, 'lika');
    }
    // Kvartal och år: samma pris per månad.
    for (const [period, m] of [['quarterly', 3], ['annual', 12]]) { const { e3 } = kor([rad(E3, 10, 500 * m), rabatt(NED * m)], null, period); assert.deepEqual([e3.billedUnitMonthly, e3.rabatt], [LIST, true], period); }
    // Utan öresavläsning kan båda raderna vara avrundade en halv krona. 416,88 kr är då listpris, inte elva öre över.
    const hel = { amount_ore: null, unit_price_ore: null };
    assert.equal(kor([rad(E3, 8, 500, hel), rabatt(665, 'Rabatt', hel)]).gap.riktning, 'lika');
    // Motprov: utan rabatten är skillnaden hela 83,23 kr per licens, och två rabatter som räcker halvvägs lämnar resten.
    assert.equal(Math.round(kor([rad(E3, 10, 500)]).sparat), Math.round(12 * NED));
    const halv = kor([rad(E3, 10, 600), rabatt(300), rabatt(200)]);
    assert.deepEqual([halv.e3.billedUnitMonthly, halv.e3.rabatt, Math.round(halv.sparat)], [550, true, Math.round(120 * (550 - LIST))]);
    // En gratismånad är noll kronor per licens, och mer rabatt än så är aldrig ett minuspris.
    for (const bort of [[5000], [5100], [5000, 100]]) {
      const gratis = kor([rad(E3, 10, 500), rad('Support', 1, 1000), ...bort.map((kr) => rabatt(kr, `Rabatt ${E3}`))]);
      assert.deepEqual([gratis.e3.billedUnitMonthly, gratis.sparat, Number.isFinite(gratis.e3.tolerans)], [0, 0, true], String(bort));
    }
    // Avrundningen är en halv krona per rad, på tio licenser, och vår egen på ett öre.
    assert.equal(kor([rad(E3, 10, 500, hel), rabatt(820, 'Rabatt', hel)]).e3.tolerans, 0.11);
    // En nivå som inte står på fakturan kan inte ta emot rabatten, och då finns bara licenserna.
    assert.deepEqual(kor([rad(E3, 10, 600), rabatt(500, 'Rabatt Microsoft 365 E5')]).lfl.tierLines.map((t) => [t.key, t.quantity, t.billedUnitMonthly]), [['e3', 10, 550]]);
  });

  test('RB-02 · rabatten nämns bara vid ett pris som bär den, och texten säger aldrig att kunden saknar en rabatt som står på fakturan', () => {
    assert.match(kor([rad(E3, 10, 500), rabatt(NED)]).text, /^Ni betalar 416,77 kr per användare och månad för era 10 E3-licenser via Atea — .* är 416,77 kr\. Ert pris är efter rabatt\. Ni betalar alltså exakt Microsofts listpris efter rabatt\. /);
    assert.match(kor([rad(E3, 10, 600), rabatt(500)]).text, /^Ni betalar 550 kr .* kr\. Ert pris är efter rabatt\. Skillnaden /);
    assert.match(kor([rad(E3, 10, LIST)]).text, /men heller ingen rabatt\./);
    assert.doesNotMatch(kor([rad(E3, 10, LIST)]).text, /efter rabatt/);
    // Rabatten gäller E3, och texten leder med Business Standard: 133,82 kr är det tryckta priset (granskningens RA-4).
    const annan = kor([rad(BS, 50, NIVAER['business-standard'].msrpAnnual), rad(E3, 5, 600), rabatt(500, `Rabatt ${E3}`)]).text;
    assert.match(annan, /^Ni betalar 133,82 kr .* är 133,82 kr\. E3: 5 licenser à 500 kr efter rabatt mot årsavtalspriset 416,77 kr\. /);
    const jamnt = kor([rad(BS, 50, NIVAER['business-standard'].msrpAnnual), rad(E3, 5, 516.77), rabatt(500, `Rabatt ${E3}`)]).text;
    assert.match(jamnt, /är 133,82 kr\. Ni betalar alltså exakt Microsofts listpris\. /);
    // Modellens belopp för nästa period räknar inte in rabatten. Då är 500 kr det tryckta priset (RA-7).
    for (const namn of ['Rabatt', `Rabatt ${E3}`]) {
      const { e3, bs, text } = kor([rad(E3, 10, 500), rad(BS, 20, 160), rabatt(832, namn)], 8200);
      assert.deepEqual([e3.billedUnitMonthly, e3.rabatt, bs.billedUnitMonthly], [500, undefined, 160], namn);
      assert.doesNotMatch(text, /rabatt/i);
    }
    for (const [period, m] of [['quarterly', 3], ['annual', 12]]) {
      const { f, e3 } = kor([rad(E3, 10, 500 * m), rabatt(832 * m)], 5000 * m, period);
      assert.deepEqual([f.annualCost, e3.billedUnitMonthly, e3.rabatt], [60000, 500, undefined], period);
    }
    assert.match(kor([rad(E3, 10, LIST), rabatt(400)], 4168).text, /exakt Microsofts listpris\. Det finns/);
  });

  test('RB-03 · vet vi inte vad rabatten gäller ligger den bredvid, och licensen får samma tal som om raden hetat något annat', () => {
    const lika = (rader, namn = 'Rabatt', kr = 500, x = {}) => {
      const justering = namn.replace('Rabatt', 'Justering');
      const u = kor([...rader, rabatt(kr, namn, x)]), annan = kor([...rader, rabatt(kr, justering, x)]);
      for (const a of annan.lfl.addonLines) a.description = a.description.replace('Justering', 'Rabatt');
      assert.deepEqual(utanNamn(u), utanNamn(annan), namn);
      assert.ok(u.lfl.tierLines.every((t) => !t.rabatt)); assert.doesNotMatch(u.text, /efter rabatt/);
      return u;
    };
    assert.equal(lika([rad(E3, 10, 600), rad('Supportavtal', 1, 1000)]).e3.billedUnitMonthly, 600);
    lika([rad(E3, 10, 500), rad('Teams Phone', 1, 1000)], 'Rabatt Teams Phone');
    lika([rad(E3, 10, 600), rad('iPhone 16', 1, 8000, { type: 'one_time_fee' })]);   // den kan gälla telefonen, fast den betalas en gång
    lika([rad(E3, 10, 600), rad('Supportavtal', 1, 1000)], 'Rabatt Microsoft 365 E5');   // namnger en nivå som inte står på fakturan
    // Två nivåer: fakturan säger inte vilken av dem rabatten gäller, så inget omdöme om en nivå får bygga på den (granskningens RB3-1).
    const tva = lika([rad(E3, 10, 600), rad(BS, 10, 138)]);
    assert.deepEqual([tva.e3.billedUnitMonthly, tva.bs.billedUnitMonthly], [600, 138]);
    assert.doesNotMatch(tva.text, /på eller under/);
    assert.match(lika([rad(E3, 10, 430), rad(BS, 10, 133.82)]).text, /^Ni betalar 430 kr .* Business Standard: 10 licenser à 133,82 kr mot årsavtalspriset 133,82 kr\. Gapet bärs av era E3-licenser/);
    // En rabatt för en del av perioden, med och utan minus på à-priset (RB3-3).
    for (const unitPrice of [416, -416]) for (const namn of ['Rabatt', `Rabatt ${E3}`]) {
      const u = lika([rad(E3, 10, LIST)], namn, 208, { unitPrice, unit_price_ore: unitPrice * 100, is_prorata: true, type: 'one_time_fee' });
      if (unitPrice > 0 && namn === 'Rabatt') assert.deepEqual([u.e3.billedUnitMonthly, u.sparat < 12], [LIST, true]);
    }
    // Går en av rabatterna inte att placera räknas ingen av dem in. Den som räknades ensam gav en besparing som inte finns (RB4-1).
    const annat = [[rad(BS, 10, 133.82)], [rad('Startavgift', 1, 2000, { type: 'one_time_fee' })], [rad('Avtalsperiod december 2026', 1, 0)], [rad('Supportavtal', 1, 1000)]];
    for (const bredvid of annat) for (const los of [rabatt(432), rabatt(432, 'Kreditering'), rabatt(432, 'Volume discount'), rabatt(432, 'Kreditering', { quantity: -1 }), rabatt(432, 'Rabatt Microsoft 365 E5', { quantity: -1 }), rabatt(216, 'Rabatt', { unitPrice: -432, is_prorata: true })]) {
      const alla = [rad(E3, 10, 500), ...bredvid, rabatt(400, `Rabatt ${E3}`), los], utan = alla.map((l) => ({ ...l, description: l.description.replace('Rabatt', 'Justering') }));
      const [a, b] = [kor(alla), kor(utan)]; assert.deepEqual([a.sparat, a.e3.billedUnitMonthly, a.e3.quantity, a.e3.rabatt], [b.sparat, b.e3.billedUnitMonthly, 11, undefined], los.description);
    }
    // RB4-1, periodbeloppet: räknar det varken in rabatten eller krediteringen räcker det inte att lyfta ut den ena.
    const utanfor = (namn) => kor([rad(E3, 10, LIST), rabatt(400, namn), rabatt(432, 'Kreditering')], 4168);
    assert.deepEqual([utanfor(`Rabatt ${E3}`).e3.billedUnitMonthly, utanfor(`Rabatt ${E3}`).sparat], [utanfor(`Justering ${E3}`).e3.billedUnitMonthly, utanfor(`Justering ${E3}`).sparat]);
    // En licens mindre är inget okänt avdrag.
    assert.equal(kor([rad(E3, 11, 500), rad(E3, -1, 500), rabatt(832)], 5000).e3.billedUnitMonthly, 500);
    // Går alla att placera räknas alla in, också bredvid en licens mindre.
    const bada = kor([rad(E3, 11, 500), rad(BS, 10, 133.82), rad(E3, -1, 500), rabatt(400, `Rabatt ${E3}`), rabatt(100, `Rabatt ${BS}`), rabatt(432, `Partnerrabatt ${E3}`)]);
    assert.deepEqual([bada.e3.quantity, bada.e3.billedUnitMonthly, bada.bs.billedUnitMonthly], [10, 416.8, 123.82]);
    // Kunden på listpris: raden om rabatten är inte bevis för att den saknas.
    assert.match(kor([rad(E3, 10, LIST), rad('Supportavtal', 1, 1000), rabatt(100)]).text, /exakt Microsofts listpris\. Det finns/);
    // Namnger raden licensen är den säker, vad som än står bredvid, och en engångskreditering är inget att välja på.
    assert.deepEqual([kor([rad(E3, 10, 600), rad('Supportavtal', 1, 1000), rabatt(500, `Rabatt ${E3}`)]).e3.billedUnitMonthly,
      kor([rad(E3, 10, 600), rad('Kreditering', 1, -900, { type: 'one_time_fee' }), rabatt(500)]).e3.billedUnitMonthly], [550, 550]);
  });

  test('RB-04 · en rabatt på en av två nivåer sänker bara den, och en kreditering eller en licens mindre är ingen rabatt', () => {
    const en = kor([rad(E3, 10, 500), rad(BS, 20, 160), rabatt(500, `Rabatt ${E3}`)]);
    assert.deepEqual([en.e3.billedUnitMonthly, en.bs.billedUnitMonthly, en.e3.rabatt, en.bs.rabatt], [450, 160, true, undefined]);
    for (const minus of [rad(E3, -1, 500), rad(`Kreditering ${E3}`, -1, 500)]) { const { e3, lfl } = kor([rad(E3, 10, 500), minus]); assert.deepEqual([e3.quantity, e3.billedUnitMonthly, lfl.rabatt], [9, 500, false]); }
    for (const plus of [rad(`${E3} (rabatterat från 500)`, 10, 450), rad(E3, 10, 450)]) assert.deepEqual([kor([plus]).e3.quantity, kor([plus]).lfl.rabatt], [10, false]);
    const tva = kor([rad(E3, 10, 500), rad(`${E3} (rabatterat från 500)`, 5, 440)]);
    assert.deepEqual([tva.e3.quantity, tva.e3.billedUnitMonthly, tva.lfl.rabatt], [15, 480, false]);
    // Tre licenser mindre, fast namnet bär ordet (RB3-2). En rad som heter rabatt i sitt första ord är en.
    for (const namn of [`${E3} (rabatterat pris)`, `${E3} enligt rabattavtal`, `Rabatterad ${E3}`, `Rabattavtal ${E3}`, `Licens enligt rabatt ${E3}`]) {
      const { e3, lfl } = kor([rad(namn, 10, 450), rad(namn, -3, 450)]);
      assert.deepEqual([e3.quantity, e3.billedUnitMonthly, lfl.rabatt], [7, 450, false], namn);
    }
    for (const [kr, ...namnen] of [[450, 'Rabatt', 'rabatt:', 'Partner-rabatt', 'Discount', '  Kampanjrabatt mån 3 av 12'],
      // En rättad rabatt gäller något äldre (RB4-2), och ett annat första ord säger inte säkert vad raden är.
      [500, 'Kreditering rabatt november', 'Korrigering rabatt oktober', 'Rabatt, korrigerad', 'Rabatt (kreditering november)', 'Rabatt, rättelse', 'Rabatt (justering)', 'Rabatt retroaktivt', 'Discount credit note', 'Volume discount']]) {
      for (const namn of namnen) assert.equal(kor([rad(E3, 10, 500), rabatt(500, namn)]).e3.billedUnitMonthly, kr, namn);
    }
    assert.equal(kor([rad(E3, 10, 500), rad('Kreditering', 1, -500)]).lfl.rabatt, false);
    // En återförd rabatt är en kostnad, inte ett högre licenspris.
    assert.deepEqual([kor([rad(E3, 10, 500), rad('Rabatt, återförd', 1, 500)])].map((u) => [u.e3.billedUnitMonthly, u.lfl.rabatt]), [[500, false]]);
  });
});
