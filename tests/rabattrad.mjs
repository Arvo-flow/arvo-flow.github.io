// tests/rabattrad.mjs — en rabatt på fakturan hör till licensernas pris.
//
// Funnet 24 dec 2026: tio E3 à 500 kr och «Rabatt −832» är exakt listpris, men svaret blev «+7 990 kr första året». Rabatten låg som en tjänst bredvid,
// alltså lika stor på båda sidor av jämförelsen. Namngav raden nivån räknades den i stället som en elfte licens.
//
// FÅNGAR: en rabatt vi vet gäller licenserna räknas inte in, räknas som en licens, eller nämns vid ett pris som inte bär den. En besparing eller ett pris
// per licens när fakturan bär ett avdrag vi inte kan placera (RL-03).
// BLIND: ett avdrag som modellen kallat engångs, och ett vars belopp periodbeloppet inte räknar in (RB-02). Den riktiga modellen kallade tre av tre
// rabatter på abonnemangsfakturor löpande (teach-loop/results.json, test-snapshots/bredband-3.json).
import { test, describe } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { aggregateLineItems } from '../agents/test-invoice/extract.js';
import { avdragsgrind, computeLikeForLikeSaasTarget, lflPrisgap, buildLikeForLikeReasoning, formatPrompt } from '../agents/recommender/recommend.js';
import { BRANCHINDEX } from '../agents/recommender/branchindex.js';
import { fakturaLage, UTAN_JAMFORELSE } from '../lib/lagesregister.js';
import { ANALYSRUBRIKER, diagnosMening } from '../src/lib/diagnos.js';
import { berikaRader } from '../api/invoice-history.mjs';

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

/** Samma tal som om ingen rad hade hetat rabatt, alltså som på main. */
const somMain = (rader, projektion = null) => {
  const [a, b] = [rader, rader.map((l) => ({ ...l, description: l.description.replace(/rabatt/i, 'justering').replace(/discount/i, 'adjustment') }))].map((x) => kor(x, projektion));
  const tal = (u) => [u.sparat, u.lfl.addonLines.length, ...u.lfl.tierLines.flatMap((t) => [t.key, t.quantity, t.billedUnitMonthly])];
  assert.deepEqual(tal(a), tal(b), rader.at(-1).description); assert.ok(a.lfl.tierLines.every((t) => !t.rabatt));
};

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
    lika([rad(E3, 10, 600), rad('Supportavtal', 1, 1000)]);
    lika([rad(E3, 10, 500), rad('Teams Phone', 1, 1000)], 'Rabatt Teams Phone');
    lika([rad(E3, 10, 600), rad('iPhone 16', 1, 8000, { type: 'one_time_fee' })]);   // den kan gälla telefonen, fast den betalas en gång
    for (const fler of [[], [rad('Supportavtal', 1, 1000)]]) lika([rad(E3, 10, 600), ...fler], 'Rabatt Microsoft 365 E5');   // namnger en nivå som inte står på fakturan
    // Två nivåer: fakturan säger inte vilken av dem rabatten gäller, så inget omdöme om en nivå får bygga på den (granskningens RB3-1).
    const tva = lika([rad(E3, 10, 600), rad(BS, 10, 138)]);
    assert.deepEqual([tva.e3.billedUnitMonthly, tva.bs.billedUnitMonthly], [null, null]);
    lika([rad(E3, 10, 430), rad(BS, 10, 133.82)]);
    // En rabatt för en del av perioden, med och utan minus på à-priset (RB3-3).
    for (const unitPrice of [416, -416]) for (const namn of ['Rabatt', `Rabatt ${E3}`]) {
      const u = lika([rad(E3, 10, LIST)], namn, 208, { unitPrice, unit_price_ore: unitPrice * 100, is_prorata: true, type: 'one_time_fee' });
      if (unitPrice > 0 && namn === 'Rabatt') assert.deepEqual([u.e3.billedUnitMonthly, u.sparat < 12], [LIST, true]);
    }
    // Går ett av avdragen inte att placera räknas inget av dem in. Den rabatt som räknades ensam gav en besparing som inte finns (RB4-1, RB5-1).
    const annat = [[rad(BS, 10, 133.82)], [rad('Startavgift', 1, 2000, { type: 'one_time_fee' })], [rad('Avtalsperiod december 2026', 1, 0)], [rad('Supportavtal', 1, 1000)]];
    const losa = [rabatt(432), rabatt(432, 'Kreditering'), rabatt(432, 'Rabatt Microsoft 365 E5'), rabatt(216, 'Rabatt', { unitPrice: -432, is_prorata: true })];
    for (const bredvid of annat) for (const los of losa) somMain([rad(E3, 10, 500), ...bredvid, rabatt(400, `Rabatt ${E3}`), los]);
    // Också när avdraget har minus i antalet, vare sig det är en rabatt vi inte känner igen eller en licens mindre.
    for (const namn of [`Volume discount ${E3}`, `3-årsrabatt ${E3}`, E3]) somMain([rad(E3, 10, 500), rabatt(400, `Rabatt ${E3}`), rad(namn, -1, 432)]);
    somMain([rad('Microsoft 365 E5', 20, 641.18), rad(BS, 30, 133.82), rad('Partnerrabatt Microsoft 365 E5', -20, 32), rad(`3-årsrabatt ${BS}`, -15, 14)]);
    // Periodbeloppet: räknar det varken in rabatten eller krediteringen räcker det inte att lyfta ut den ena.
    somMain([rad(E3, 10, LIST), rabatt(400, `Rabatt ${E3}`), rabatt(432, 'Kreditering')], 4168);
    // Går alla att placera räknas alla in.
    const bada = kor([rad(E3, 10, 500), rad(BS, 10, 133.82), rabatt(400, `Rabatt ${E3}`), rad(`Rabatt ${BS}`, -10, 10), rabatt(432, `Partnerrabatt ${E3}`)]);
    assert.deepEqual([bada.e3.quantity, bada.e3.billedUnitMonthly, bada.bs.billedUnitMonthly], [10, 416.8, 123.82]);
    // Kunden på listpris: raden om rabatten är inte bevis för att den saknas.
    for (const namn of ['Rabatt', 'Volume discount']) assert.match(kor([rad(E3, 10, LIST), rad('Supportavtal', 1, 1000), rabatt(100, namn)]).text, /exakt Microsofts listpris\. Det finns/, namn);
    // Namnger raden licensen är den säker, vad som än står bredvid, och en engångskreditering är inget att välja på.
    assert.deepEqual([kor([rad(E3, 10, 600), rad('Supportavtal', 1, 1000), rabatt(500, `Rabatt ${E3}`)]).e3.billedUnitMonthly,
      kor([rad(E3, 10, 600), rad('Kreditering', 1, -900, { type: 'one_time_fee' }), rabatt(500)]).e3.billedUnitMonthly], [550, 550]);
  });

  test('RL-03 · går ett avdrag inte att placera finns inget pris per licens och ingen besparing, och alla ytor säger varför', () => {
    const support = rad('Supportavtal', 1, 1000), start = { type: 'one_time_fee' };
    const oklart = (rader) => {
      const { f, lfl, sparat, gap, text } = kor(rader), namn = rader.map((l) => `${l.quantity} ${l.description}`).join(' | ');
      assert.deepEqual([lfl.oklartAvdrag, lfl.suggestedAnnualCost, lfl.savingPerYear, sparat, gap], [true, f.annualCost, 0, 0, null], namn);
      assert.ok(lfl.tierLines.every((t) => t.billedUnitMonthly === null), namn);
      assert.match(text, /^Vad ni betalar per licens via Atea går inte att läsa ur fakturan\. Den bär ett avdrag, och vi kan inte säkert säga vad det gäller\. Microsofts publika årsavtalspris för (E3|E5|Business Standard) är [\d,]+ kr per användare och månad\. Vi säger inte om ni ligger över eller under det, och rekommenderar därför inget byte\.$/, namn);
    };
    const tydligt = (rader, pris) => { const u = kor(rader); assert.deepEqual([u.lfl.oklartAvdrag, u.lfl.tierLines[0].billedUnitMonthly], [false, pris], rader.at(-1).description); return u; };
    // Andra blicken på #103: tio E3 till listpris efter «Introduktionsrabatt» −1 fick +4 004 kr. Avdraget kan vara en rabatt, en licens eller en rättelse.
    for (const namn of [`Introduktionsrabatt ${E3}`, `Fri licens ${E3}`, `Volume discount ${E3}`, `Kreditering ${E3}`, `${E3} (borttagen)`]) for (const antal of [-1, 1]) oklart([rad(E3, 10, 463.08), rad(namn, antal, antal * -463.08)]);
    oklart([rad(E3, 10, LIST), rad('Microsoft 365 E5', -1, LIST)]);   // en nivå som annars inte står på fakturan (D-3)
    oklart([rad(E3, 10, LIST), rabatt(100, `Kreditering ${E3}`)]);    // namnger licensen: antalet är osäkert också till listpris
    // Avdraget kan ta hela skillnaden mot listpriset, vad det än står bredvid.
    for (const bredvid of [support, rad('iPhone 16', 1, 8000, start), rad(BS, 10, 133.82)]) for (const namn of ['Rabatt', 'Kreditering', 'Avgår']) oklart([rad(E3, 10, 500), bredvid, rabatt(832, namn)]);
    // En delperiod utan à-pris: då vet vi inte ens om licensen ligger över listpris.
    oklart([rad(E3, 10, 400), rad(E3, 5, 200, { is_prorata: true, unitPrice: null, unit_price_ore: null }), support, rabatt(100)]);
    // Motproven. Ligger det tryckta priset på eller under listpris ändrar avdraget inget svar.
    tydligt([rad(E3, 10, LIST), support, rabatt(100)], LIST); tydligt([rad(E3, 10, 400), support, rabatt(100, 'Kreditering')], 400);
    // Licensradens eget namn till dess à-pris är licenser mindre, också när kronorna är avrundade. Till ett annat pris är det oklart.
    assert.equal(tydligt([rad(E3, 10, 500), rad(E3, -2, 500)], 500).e3.quantity, 8);
    const hel = { amount_ore: null, unit_price_ore: null };
    assert.equal(kor([rad(E3, 7, 500.4, hel), rad(E3, -1, 500.4, hel)]).lfl.oklartAvdrag, false);
    oklart([rad(E3, 10, 500), rad(E3, -1, 400)]); oklart([rad(E3, 10, 500), rad(E3, 1, -500)]);
    // Avdraget namnger en annan rad på fakturan: då är det den radens, och licensen har sitt pris.
    tydligt([rad(E3, 10, 500), rad('Teams Phone', 10, 95), rabatt(100, 'Rabatt Teams Phone')], 500);
    tydligt([rad(E3, 10, 500), rad('Installation', 1, 5000, start), rabatt(100, 'Rabatt på installation')], 500);
    // Andra blicken på #104 (O-2): ett ord till på den andra raden eller i avdraget räckte för att en rätt besparing skulle försvinna.
    for (const [namn, avdraget] of [['Microsoft Teams Phone Standard', 'Rabatt 10 % Teams Phone'], ['Supportavtal 2026', 'Rabatt supportavtal'], ['Teams Phone', 'Rabatt Teams Phone mars'], ['Backup Premium', 'Kundrabatt för backup'], ['Backup Premium', 'Kreditering av backup'], ['Support Premium', 'Support credit']])
      tydligt([rad(E3, 10, 500), rad(namn, 1, 1000), rabatt(100, avdraget)], 500);
    // En öresavrundning flyttar inget pris per licens. En hel krona räknas som ett avdrag.
    for (const amount of [-0.5, -1]) tydligt([rad(E3, 25, 500.1), rad('Öresavrundning', 1, -0.5, { amount })], 500.1);   // modellen kan ha avrundat raden till en krona
    oklart([rad(E3, 25, 500.1), rad('Avrundning', 1, -1)]);
    for (const [rader, namn] of [[[rad('Teams Phone', 10, 95)], `Rabatt Teams Phone och ${E3}`], [[rad('Frakt', 1, -50)], 'Rabatt frakt'], [[rad('IT', 1, 50)], 'Rabatt audit'], [[rad(null, 1, 50)], 'Rabatt'], [[rad('Licens', 1, 900)], 'Rabatt licenser'], [[rad('Teams Phone', 10, 95)], 'Rabatt avtal Teams'], [[], `Rabatt på ${E3}: 3 st`], [[], `Rabatt ${E3} + Copilot`],
      [[support, rabatt(50)], 'Rabatt'], [[rad('Microsoft 365', 1, 900)], 'Rabatt Microsoft 365']])
      oklart([rad(E3, 10, 500), ...rader, rabatt(100, namn)]);

    // Modellens egna belopp når aldrig kunden, inte heller licensrevisionens kort, som räknar på antalet och priset per licens (O-1, O-3).
    const modellen = { shouldSwitch: false, recommendationType: 'optimize', savingPerYear: 15000, optimizationSaving: 15000, suggestedAnnualCost: 40000, suggestedSupplier: 'X', overpaymentPercent: 25, healthScore: 85,
      shelfware: { perSeatMonthly: 516.8 }, overageSavings: 24806, licenseOverage: 4, annualBillingSaving: 9000, savingsBreakdown: { cspDiscount: 1 }, switchSteps: ['Byt'], reasoning: 'Spara 15 000 kr.', confidence: 'high', m365Rightsizing: { a: 1 }, leadFinding: { b: 1 }, forensicFindings: [] };
    const grinden = (...rader) => { const { lfl } = kor(rader); return avdragsgrind({ categorized: { normalizedSupplier: 'Atea' }, invoice: { likeForLikeTarget: lfl } }, modellen); };
    const kvar = Object.entries(grinden(rad(E3, 10, 500), rabatt(832, `Kreditering ${E3}`))).filter(([, v]) => v != null && v !== false && v !== 0 && !(Array.isArray(v) && !v.length)).map(([k]) => k);
    assert.deepEqual(kvar.sort(), ['confidence', 'leadFinding', 'm365Rightsizing', 'oklartAvdrag', 'reasoning', 'recommendationType']);
    { const g = grinden(rad(E3, 10, 500), rabatt(832, `Kreditering ${E3}`)); assert.equal(g.recommendationType, 'no_action'); assert.match(g.reasoning, /^Vad ni betalar per licens via Atea går inte att läsa/); }
    assert.equal(grinden(rad(E3, 10, 500)), modellen);   // motprovet: utan ett oklart avdrag är svaret orört

    // Modellen får inget antal och inget «marknadspris» som egentligen är kundens egen kostnad.
    const prompt = (rader) => { const { f, lfl } = kor(rader); return formatPrompt({ customer: { industry: 'konsult', employees: 10 }, categorized: { category: 'saas-productivity' },
      benchmark: { median: 5001, p25: 5001, source: 'real-public', note: 'per användare', unit: 'kr/år', alternatives: [] }, invoice: { ...f, supplier: 'Atea', likeForLikeTarget: lfl } }).split('LIKE-FOR-LIKE PRISSÄTTNING')[1]; };
    assert.match(prompt([rad(E3, 10, 500)]), /E3: 10 licenser · [\s\S]*Marknadspris SAMMA licensmix/);
    { const p = prompt([rad(E3, 10, 500), rabatt(832, `Kreditering ${E3}`)]); assert.match(p, /E3: 416\.77 kr\/mån/); assert.doesNotMatch(p, /\d licenser|SAMMA licensmix/); }

    // Ytorna: samma skäl i fakturavyn, mejlen och rummet, och aldrig att ett jämförelsepris saknas.
    const lage = fakturaLage({ extracted: { annualCost: 60000 }, categorized: { category: 'saas-productivity' }, recommendation: { shouldSwitch: false, oklartAvdrag: true, m365Rightsizing: {} } }, { rattstorlekFalt: ['m365Rightsizing'] });
    assert.deepEqual([lage.rubrik, lage.matt, lage.skal], ['oklart_avdrag', false, UTAN_JAMFORELSE.oklart_avdrag.skal]);
    assert.equal(fakturaLage({ extracted: { annualCost: 60000 }, categorized: { category: 'saas-productivity' }, recommendation: { shouldSwitch: true, suggestedAnnualCost: 50000, netSaving: 8000, oklartAvdrag: true } }).rubrik, 'inget_byte');
    for (const falt of ['rubrik', 'text']) assert.equal(ANALYSRUBRIKER.oklart_avdrag[falt], UTAN_JAMFORELSE.oklart_avdrag[falt], 'fakturavyn och mejlen säger olika');
    assert.equal(diagnosMening(lage), 'Vi har läst er faktura, men den bär ett avdrag, och vi kan inte säkert säga vad det gäller. Därför jämför vi inte ert pris mot listpriset.');
    assert.match(readFileSync(new URL('../src/pages/TestaFaktura/index.js', import.meta.url), 'utf8'), /_lage\?\.rubrik === 'oklart_avdrag' \? \(\s*<>\s*<strong>\{ANALYSRUBRIKER\.oklart_avdrag\.rubrik\}/);
    // Rummet: tio E3 och en Introduktionsrabatt gav «8 % över listpris». Motprovet utan avdraget döms som förut.
    const rummet = (rader) => berikaRader([{ id: 1, category: 'saas-productivity', route: 'auto', supplier: 'Atea', annual_cost: kor(rader).f.annualCost, seat_count: 10, billing_period: 'monthly', should_switch: false, _rader: rader }],
      { 'saas-productivity': null })[0];
    const tyst = rummet([rad(E3, 10, 500), rabatt(400, `Introduktionsrabatt ${E3}`)]), motprov = rummet([rad(E3, 10, 500)]);
    assert.deepEqual([tyst.lage.kod, tyst.arvoScore, tyst.prisunderlag], ['omatt', null, null]);
    assert.deepEqual([motprov.lage.kod, motprov.prisunderlag?.avstandPct], ['over_golvet', 20]);
  });

  test('RB-04 · en rabatt på en av två nivåer sänker bara den, och en kreditering eller en licens mindre är ingen rabatt', () => {
    const en = kor([rad(E3, 10, 500), rad(BS, 20, 160), rabatt(500, `Rabatt ${E3}`)]);
    assert.deepEqual([en.e3.billedUnitMonthly, en.bs.billedUnitMonthly, en.e3.rabatt, en.bs.rabatt], [450, 160, true, undefined]);
    { const { e3, lfl } = kor([rad(E3, 10, 500), rad(E3, -1, 500)]); assert.deepEqual([e3.quantity, e3.billedUnitMonthly, lfl.rabatt, lfl.oklartAvdrag], [9, 500, false, false]); }
    for (const plus of [rad(`${E3} (rabatterat från 500)`, 10, 450), rad(E3, 10, 450)]) assert.deepEqual([kor([plus]).e3.quantity, kor([plus]).lfl.rabatt], [10, false]);
    const tva = kor([rad(E3, 10, 500), rad(`${E3} (rabatterat från 500)`, 5, 440)]);
    assert.deepEqual([tva.e3.quantity, tva.e3.billedUnitMonthly, tva.lfl.rabatt], [15, 480, false]);
    // Tre licenser mindre, fast namnet bär ordet (RB3-2).
    for (const namn of [`${E3} (rabatterat pris)`, `${E3} enligt rabattavtal`, `Rabatterad ${E3}`, `Rabattavtal ${E3}`]) {
      const { e3, lfl } = kor([rad(namn, 10, 450), rad(namn, -3, 450)]);
      assert.deepEqual([e3.quantity, e3.billedUnitMonthly, lfl.rabatt], [7, 450, false], namn);
    }
    // En rabattrad säger att den är en rabatt och inget mer. En rättelse gäller något äldre (RB4-2, RB5-2), och en rad som säger något annat kan gälla annat.
    const pris = (namn) => kor([rad(E3, 10, 500), rabatt(500, namn)]).e3.billedUnitMonthly;
    for (const namn of ['Rabatt', ' rabatt:', 'RABATT 10 %', 'Rabatt -2,5%', 'Rabatt (10 %)', '10 % rabatt', 'Partnerrabatt', 'Partner-rabatt', 'Volymrabatt – 5 %', 'Kampanjrabatt', 'Avtalsrabatt', 'Kundrabatt', 'Discount',
      'Rabatt Microsoft 365', `Rabatt på ${E3}`, 'Rabatt för M365 E3', `Rabatt 10 % ${E3}`]) assert.equal(pris(namn), 450, namn);
    for (const namn of ['Kreditering rabatt november', 'Rabatt november', 'Rabatt föregående period', 'Rabatt, korrigerad', 'Rabatt (justering)', 'Discount adjustment November', 'Discount correction October', 'Kreditrabatt',
      'Kampanjrabatt mån 3 av 12', 'Volume discount', 'Rabatt 3 licenser', 'Rabatt Backup', 'Rabatt E3', 'Rabatt Business Standard', 'Rabatt Office 365 E3', 'Rabatt Microsoft 365 E1', 'Rabatter', null]) assert.equal(pris(namn), null, String(namn));
    for (const namn of ['Business Basic', 'Business Standard', 'Business Premium', 'E5'].map((n) => `Microsoft 365 ${n}`)) assert.equal(kor([rad(namn, 10, 700), rabatt(500, `Rabatt ${namn}`)]).lfl.tierLines[0].billedUnitMonthly, 650, namn);
    somMain([rad(E3, 10, 500), rad(BS, 5, 160), rabatt(832, `Rabatt ${E3} och Business Standard`)]);   // två nivåer i ett namn (RB3-5)
    assert.equal(kor([rad(E3, 10, 500), rad('Kreditering', 1, -500)]).lfl.rabatt, false);
    // En återförd rabatt är en kostnad, inte ett högre licenspris.
    for (const namn of ['Rabatt', 'Rabatt, återförd']) assert.deepEqual([kor([rad(E3, 10, 500), rad(namn, 1, 500)])].map((u) => [u.e3.billedUnitMonthly, u.lfl.rabatt]), [[500, false]], namn);
  });
});
