// tests/lagesregister.mjs — LÄGESREGISTRET (LR) + analysmejlet (SA). Bakgrund i lib/lagesregister.js.
//
// FÅNGAR: en yta som räknar sitt läge själv igen · ett läge utan text i ytan · en text som berömmer
//   priset i ett läge som deklarerat motsatsen · 1–15 % över golvet kallat «på eller under» · ett
//   bevakat avtal kallat konkurrenskraftigt · en omätt poäng med etikett («Kritisk») · ett mejl som
//   visar «+0 kr» / «Arvo-pris 0 kr/år» utan byte · siffran utan källa i mejlet.
// BLIND: registret ser att en text FINNS per läge och vilka ord den bär — inte hela innebörden.
//   Rendering bevisas av scripts/screenshot-lagesregister.mjs (DOM-kontroller, 390 + 1600 px).

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { strippaStrangar } from '../lib/kalltextlexer.js';
import {
  RADLAGEN, DOMLAGEN, radLage, rumLage, fakturaLage, diagnosEtikett, OVER_GOLVET_PCT,
} from '../lib/lagesregister.js';
import { RATTSTORLEK_FALT } from '../lib/rattstorleksfynd.js';
import { rattstorleksKort } from '../lib/rattstorlekskort.js';
import { MOTIVERING, MARKE, radMotivering, radMarke } from '../src/lib/rumstext.js';
import { genitiv as genitivLib } from '../lib/format.js';
import { genitiv as genitivSrc } from '../src/utils/format.js';

const las = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const RUM = las('src/pages/Portfolio/index.js');
const VY = las('src/pages/TestaFaktura/index.js');
const u = (pct) => ({ perEnhet: 3588 * (1 + pct / 100), golv: 3588, avstandPct: pct, underGolv: pct <= 0, unitLabel: 'per abonnemang/år' });
const rad = (extra = {}) => ({ id: 1, category: 'mobil', route: 'auto', supplier: 'Telia', normalized_supplier: 'Telia',
  annual_cost: 48000, created_at: '2026-09-20T08:00:00Z', ...extra });
const BEROM = /på eller under|står sig|(?<!inte )konkurrenskraftig|Rätt prissatt/i;

describe('LR · lägesregistret äger läget, ytan äger orden', () => {
  test('LR-01 · ingen yta räknar sitt läge själv', () => {
    for (const [namn, kod] of [['rummet', strippaStrangar(RUM)], ['fakturavyn', strippaStrangar(VY)]]) {
      for (const f of ['domensLage', 'computeActing', 'roomCounts', 'supplierDiagScore', 'radScore', 'computeArvoScore',
        'marketStanding', 'groupBySupplier', 'buildReasoning', 'harNivasankningskort']) {
        assert.doesNotMatch(kod, new RegExp(`\\b${f}\\s*\\(`), `${namn} räknar ${f} själv`);
      }
      assert.doesNotMatch(kod, /\bdiagnos\s*\(\{/, `${namn} räknar diagnosen själv`);
    }
    assert.match(RUM, /setRum\(data\.rum\)/);
    assert.match(RUM, /if \(!data\.rum\) throw/, 'ett saknat rumsläge får aldrig ersättas av ett påhittat');
  });

  test('LR-02 · varje radläge har en motivering och ett märke — och bara de', () => {
    assert.deepEqual(Object.keys(MOTIVERING).sort(), Object.keys(RADLAGEN).sort());
    assert.deepEqual(Object.keys(MARKE).sort(), Object.keys(RADLAGEN).sort());
    const p = { ovPct: 20, avstandPct: 12, perEnhet: 4000, golv: 3588, unitLabel: 'per år', netSaving: 2000, referensProdukt: null };
    for (const k of Object.keys(RADLAGEN)) {
      assert.ok(MOTIVERING[k](p, 'mobilabonnemang').length > 40, `${k}: tom motivering`);
      assert.ok(MARKE[k](p, {}).text.length > 2, `${k}: tomt märke`);
    }
  });

  test('LR-03 · rummets domtabell täcker exakt registrets lägen', () => {
    const block = RUM.slice(RUM.indexOf('const DOMTEXT = {'), RUM.indexOf('\n  };\n', RUM.indexOf('const DOMTEXT = {')));
    assert.ok(block.length > 500, 'hittade inte DOMTEXT');
    const nycklar = [...block.matchAll(/^ {4}([a-z_]+): \{$/gm)].map((m) => m[1]);
    assert.deepEqual(nycklar.sort(), Object.keys(DOMLAGEN).sort());
  });

  test('LR-04 · beröm bara i lägen som registret deklarerar positiva', () => {
    const p = { ovPct: 20, avstandPct: 12, perEnhet: 4000, golv: 3588, unitLabel: 'per år', netSaving: 2000 };
    for (const [k, def] of Object.entries(RADLAGEN)) {
      const text = `${MOTIVERING[k](p, 'mobilabonnemang')} ${MARKE[k](p, {}).text}`;
      if (!def.positivtPrispastaende) assert.doesNotMatch(text, BEROM, `${k} berömmer priset men är deklarerat neutralt`);
    }
    // Motprov: det enda positiva läget FÅR berömma — annars mäter vakten ingenting.
    assert.match(MOTIVERING.pa_eller_under_golvet(p, 'x'), BEROM);
    for (const [k, def] of Object.entries(DOMLAGEN)) {
      const b = RUM.slice(RUM.indexOf(`    ${k}: {`), RUM.indexOf('\n    },', RUM.indexOf(`    ${k}: {`)));
      assert.ok(b.length > 20, `hittade inte domtexten för ${k}`);
      if (!def.positivtPrispastaende) assert.doesNotMatch(b, /står sig/, `${k} berömmer priset i domen`);
      if (!def.positivtPastaende) assert.doesNotMatch(b, /under kontroll/, `${k} gör ett positivt påstående registret förbjuder`);
    }
  });

  test('LR-05 · backendens genitiv är frontendens', () => {
    for (const n of ['Fortnox', 'Spiris', 'Telia', 'Adobe', 'Microsoft', 'Fortnox Lön', 'Xerox', '', null]) {
      assert.equal(genitivLib(n), genitivSrc(n), String(n));
    }
  });

  test('LR-06 · fakturans läge: en omätt poäng har ingen etikett', () => {
    const omatt = fakturaLage({ extracted: { annualCost: 12000 }, recommendation: { shouldSwitch: false }, categorized: { category: 'mobil' } });
    assert.equal(omatt.matt, false);
    assert.equal(omatt.score, null);
    assert.equal(omatt.etikett, null, 'en omätt poäng fick en etikett — det var «Kritisk 0 /100»');
    assert.equal(omatt.harByte, false);
    // Motprov: en mätt låg poäng FÅR vara Kritisk.
    const matt = fakturaLage({ extracted: { annualCost: 12000 }, recommendation: { shouldSwitch: true, suggestedAnnualCost: 6000, netSaving: 4800 }, categorized: { category: 'mobil' } });
    assert.equal(matt.etikett, diagnosEtikett(matt.score));
    assert.equal(matt.harByte, true);
    assert.equal(diagnosEtikett(null), null);
    assert.equal(fakturaLage({ categorized: { category: 'uncategorized' } }).rubrik, 'kategori_omatt');
    assert.equal(fakturaLage({ recommendation: { m365Rightsizing: {} }, categorized: { category: 'saas-productivity' } },
      { rattstorlekFalt: RATTSTORLEK_FALT }).rubrik, 'inget_byte_med_nivasankning');
    // K-1: lönekortet jämför med ett annat system, också när kunden ligger under priset. Rubriken sa «ni ligger på en
    // nivå som har en billigare nivå under sig hos er nuvarande» på varje lönefaktura.
    const lon = fakturaLage({ recommendation: { loneadminRightsizing: { aboveFloor: false } }, categorized: { category: 'loneadmin' } },
      { rattstorlekFalt: RATTSTORLEK_FALT });
    assert.equal(lon.rubrik, 'lonejamforelse');
    assert.match(VY, /_lage\?\.rubrik === 'lonejamforelse' \? \(\s*<>\s*<strong>\{ANALYSRUBRIKER\.lonejamforelse\.rubrik\}/);
    // Vyn läser läget och skickar API:ts poäng — aldrig gaugens ritvärde — till aktiveringsmejlet.
    assert.match(VY, /diagScore:\s+result\?\.lage\?\.score \?\? null/);
    assert.match(VY, /diagLabel:\s+result\?\.lage\?\.etikett \?\? null/);
  });

  test('LR-07 · rummets läge ur raderna: omätt, byte utan poäng och fynd', () => {
    const lugn = rumLage({ analyses: [rad(), rad({ id: 2, supplier: 'Fortnox', normalized_supplier: 'Fortnox', category: 'saas-finance' })] });
    assert.equal(lugn.lage, 'lugn_omatt');
    assert.equal(lugn.omatt, true);
    assert.equal(lugn.berom, false);
    assert.equal(lugn.counts.prissatta, 0);
    const byteUtanPoang = rumLage({ analyses: [rad({ should_switch: true, net_saving: 3000, annual_cost: null })] });
    assert.equal(byteUtanPoang.lage, 'byte_omatt', 'ett byte utan mätt position får aldrig kallas «mer än listpris»');
    const fynd = rumLage({ analyses: [rad({ lead_finding_json: { title: 'Avbetald hårdvara', severity: 'high', annualImpact: 16800 } })] });
    assert.equal(fynd.lage, 'fynd');
    assert.equal(fynd.fynd.annualImpact, 16800);
    // Motprov: ett mätt, bra läge får beröm.
    const bra = rumLage({ analyses: [rad({ arvoScore: 90, prisunderlag: u(-5) })] });
    assert.equal(bra.lage, 'lugn_battre');
    assert.equal(bra.berom, true);
    // Korten och antalet kommer ur samma lista.
    const kort = rumLage({ analyses: [rad({ category: 'saas-finance', rattstorlek_json: { falt: 'saasFinanceRightsizing', vendor: 'Spiris', currentPaket: 'Skala', currentMonthly: 549, targetPaket: 'Driva', targetMonthly: 349, annualSaving: 2400 } })],
      rattstorlekKort: rattstorleksKort });
    assert.equal(kort.nivaer, 1);
    assert.equal(kort.rattstorlekKort[0].annualImpact, 2400);
    // Ett lönekort vars rad saknar poäng: «Era priser står sig» över de andra raderna hade sagt emot kortet.
    const lonrad = rad({ id: 3, supplier: 'Hogia', normalized_supplier: 'Hogia', category: 'loneadmin',
      rattstorlek_json: { falt: 'loneadminRightsizing', headcount: 20, currentTotalMonthly: 1200, alreadyFortnox: false } });
    const med = rumLage({ analyses: [rad({ arvoScore: 90, prisunderlag: u(-5) }), lonrad], rattstorlekKort: rattstorleksKort });
    assert.equal(med.nivaer, 1);
    assert.equal(med.score, null);
    assert.equal(med.berom, false);
    // T-1: samma sak utan kort. Lönefakturan ligger långt över listpris men bär en Fortnox-rad, så kortet uteblir.
    // Varje rad utan poäng räknas, också i de kategorier rummet aldrig sätter poäng på, och en faktura som väntar
    // på granskning. Till 22 dec gav var och en av dem poäng 90 och «Allt är under kontroll».
    const matt = rad({ arvoScore: 90, prisunderlag: u(-5) });
    const utanKort = { ...lonrad, rattstorlek_json: { ...lonrad.rattstorlek_json, alreadyFortnox: true } };
    const omatta = [utanKort, ...['molnvaxel', 'bredband', 'el', 'kortterminal', 'saas-finance', 'saas-creative', 'uncategorized']
      .map((category) => rad({ id: 4, supplier: 'Annan', normalized_supplier: 'Annan', category, annual_cost: 179040 }))];
    for (const o of omatta) {
      const rum = rumLage({ analyses: [matt, o], rattstorlekKort: rattstorleksKort });
      assert.equal(rum.nivaer, 0, o.category);
      assert.deepEqual([rum.score, rum.standing.satt, rum.lage, rum.berom], [null, false, 'lugn_omatt', false], o.category);
    }
    const vantar = rumLage({ analyses: [matt], watched: [{ supplier: 'Annan', reason: 'low_confidence' }] });
    assert.deepEqual([vantar.score, vantar.berom], [null, false], 'en faktura i granskning är också omätt');
    // U-2: en kreditnota är ingen kostnad. Den tog bort domen «Ni betalar mer än verifierat listpris» ur rummet.
    const kredit = [{ supplier: 'Dustin', reasonCode: 'credit_note' }];
    assert.equal(rumLage({ analyses: [matt], watched: kredit }).score, 90);
    assert.equal(rumLage({ analyses: [rad({ arvoScore: 15, prisunderlag: u(160) })], watched: kredit }).lage, 'lugn_over_golvet');
    assert.equal(rumLage({ analyses: [matt], watched: [...kredit, { supplier: 'Annan', reasonCode: 'price_anomaly' }] }).score, null);
    // Motprovet: två mätta rader och inget som väntar ger poäng och beröm.
    const allt = rumLage({ analyses: [matt, rad({ id: 5, supplier: 'Annan', normalized_supplier: 'Annan', arvoScore: 90, prisunderlag: u(-5) })] });
    assert.deepEqual([allt.score, allt.berom], [90, true]);
  });

  test('LR-10 · rummet visar varje rätt-storlekskort, störst belopp först, och räknar alla', () => {
    // T-2: korten sorterades på `annualImpact` och kapades vid tre. Lönekortets belopp gäller första året och bärs av
    // `metricText`, så det största fyndet i rummet (202 104 kr) föll bort.
    const saas = (id, targetMonthly) => rad({ id, supplier: `S${id}`, normalized_supplier: `S${id}`, category: 'saas-finance', rattstorlek_json: {
      falt: 'saasFinanceRightsizing', vendor: 'Spiris', currentPaket: 'Skala', currentMonthly: 549, targetPaket: 'Driva', targetMonthly,
      annualSaving: (549 - targetMonthly) * 12 } });
    const lon = rad({ id: 9, supplier: 'Visma', normalized_supplier: 'Visma', category: 'loneadmin',
      rattstorlek_json: { falt: 'loneadminRightsizing', headcount: 100, currentTotalMonthly: 20000, alreadyFortnox: false } });
    // Adobe utan avläst antal har inget årsbelopp: sist, men med.
    const adobe = rad({ id: 8, supplier: 'Adobe', normalized_supplier: 'Adobe', category: 'saas-creative', rattstorlek_json: {
      falt: 'adobeRightsizing', currentLabel: 'Alla program', currentMonthlyLabel: '746,00', targetLabel: 'Ett program',
      targetMonthlyLabel: '381,00', unit: 'kr/licens/mån', perSeatDeltaLabel: '365,00' } });
    const rum = rumLage({ analyses: [adobe, ...[449, 249, 349, 149, 199, 99].map((t, i) => saas(i + 1, t)), lon], rattstorlekKort: rattstorleksKort });
    assert.equal(rum.nivaer, 8);
    assert.equal(rum.rattstorlekKort.length, 8);
    assert.deepEqual(rum.rattstorlekKort.map((k) => k.falt), ['loneadminRightsizing', ...Array(6).fill('saasFinanceRightsizing'), 'adobeRightsizing']);
    assert.deepEqual(rum.rattstorlekKort.slice(1, 7).map((k) => k.annualImpact), [5400, 4800, 4200, 3600, 2400, 1200]);
    assert.match(rum.rattstorlekKort[0].metricText, /första året/);
  });

  test('LR-08 · raden: 1–15 % över golvet är «nära», aldrig «på eller under»; bevakat avtal berömmer inte', () => {
    const kod = (pct) => radLage(rad({ prisunderlag: u(pct) })).kod;
    assert.equal(kod(-5), 'pa_eller_under_golvet');
    assert.equal(kod(8), 'nara_golvet');
    assert.equal(kod(OVER_GOLVET_PCT), 'nara_golvet');
    assert.equal(kod(OVER_GOLVET_PCT + 1), 'over_golvet');
    const nara = rad({ prisunderlag: u(12) }); nara.lage = radLage(nara);
    assert.doesNotMatch(radMotivering(nara), /på eller under/);
    assert.doesNotMatch(radMarke(nara).text, /Rätt prissatt/);
    assert.match(radMotivering(nara), /12% mer/);
    // Texten säger vilken produkts listpris talet är, aldrig «det billigaste»: E3 kostar tre gånger mer än Business Standard (Å-2),
    // och Business Standard dubbelt så mycket som Business Basic (N-2).
    for (const pct of [-5, 8, 20]) {
      const rader = [true, false].map((nivaBekraftad) => { const a = rad({ prisunderlag: { ...u(pct), nivaBekraftad, referensProdukt: 'Microsoft 365 E3' } }); a.lage = radLage(a); return a; });
      const [niva, golv] = rader.map((a) => `${radMotivering(a)} · ${radMarke(a).text}`);
      assert.match(niva, /listpriset för er nivå \(Microsoft 365 E3\)/); assert.doesNotMatch(niva, /billigaste|lägsta/);
      assert.match(golv, /listpriset för Microsoft 365 E3/); assert.doesNotMatch(golv, /er nivå|billigaste|lägsta/);
    }
    const oviss = rad({ prisunderlag: { ...u(20), ovissNiva: true, perEnhet: 803, golv: 1606, referensProdukt: 'Microsoft 365 Business Standard' } }); oviss.lage = radLage(oviss);
    assert.equal(oviss.lage.kod, 'oviss_niva');
    assert.match(radMotivering(oviss), /Listpriset för Microsoft 365 Business Standard är 1\s606 kr, men/); assert.doesNotMatch(radMotivering(oviss), /billigaste|lägsta/);
    // Rutan under raden bär samma ord. Bytesradens egen mening nämner det billigaste utan att säga vad det är.
    const ruta = readFileSync(new URL('../src/pages/Portfolio/index.js', import.meta.url), 'utf8').split('<Underlag data-underlag>')[1].split('</Underlag>')[0].replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
    assert.ok(ruta.length > 1500, 'premissen: rutan hittas'); assert.deepEqual(ruta.match(/[^>]{0,40}billigaste[^<]{0,20}/g)?.length, 2, 'bara bytesradens två meningar'); assert.doesNotMatch(ruta, /Billigaste|billigaste (publicerade|jämförbara)|över disk/);
    // En vanlig prissatt rad med en klocka är inte ett bevakat avtal: priset är jämfört (Å-3).
    assert.equal(radLage(rad({ prisunderlag: u(20), contractClock: {} })).kod, 'over_golvet');
    const bev = rad({ route: 'monitoring', contractClock: {} }); bev.lage = radLage(bev);
    assert.equal(bev.lage.kod, 'bevakat_avtal');
    assert.equal(bev.lage.score, null);
    assert.doesNotMatch(radMotivering(bev), /konkurrenskraftig/);
  });
});

describe('SA · analysmejlet renderar efter läget', async () => {
  process.env.RESEND_API_KEY ??= 're_test_inte_skarp';
  const { htmlEmail, generatePdf, mejlLage } = await import('../api/send-analysis.mjs');
  const text = (h) => h.replace(/<!--[\s\S]*?-->/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&rarr;/g, '→').replace(/\s+/g, ' ');
  // Bredband, inte mobil: en mobilfaktura utan byte har sitt eget besked sedan S1 (11 nov), prövat i SA-01b.
  const ingetByte = { extracted: { supplier: 'Tele2', annualCost: 12000 }, categorized: { category: 'bredband' }, recommendation: { shouldSwitch: false, reasoning: 'Ni ligger rätt.' } };
  const byte = { extracted: { supplier: 'Telia', annualCost: 12000 }, categorized: { category: 'bredband' },
    recommendation: { shouldSwitch: true, suggestedAnnualCost: 9000, grossSaving: 3000, netSaving: 2400, arvoFee: 600, reasoning: 'x' } };

  test('SA-01 · utan byte: ingen «+0 kr», inget Arvo-pris, inget «tror du kan spara»', () => {
    assert.equal(mejlLage(ingetByte).harByte, false);
    const t = text(htmlEmail(ingetByte));
    assert.doesNotMatch(t, /\+0 kr|Arvo-pris|→ 0 kr|tror du kan spara/);
    assert.match(t, /Inget byte att rekommendera/);
    assert.match(t, /inget verifierat jämförelsepris/, 'omätt ska sägas som omätt');
  });

  test('SA-01b · en mobilfaktura utan byte säger att produkten är okänd, aldrig att priset saknas', async () => {
    const { PLANVAL_BESKED } = await import('../lib/lagesregister.js');
    const mobil = { ...ingetByte, categorized: { category: 'mobil' } };
    assert.equal(mejlLage(mobil).rubrik, 'planval');
    const t = text(htmlEmail(mobil));
    assert.ok(t.includes(PLANVAL_BESKED.text), 'planvalsbeskedet saknas');
    assert.doesNotMatch(t, /inget verifierat jämförelsepris|Inget byte att rekommendera/);
    assert.ok((await generatePdf(mobil)).length > 1000, 'PDF:en byggdes inte');
  });

  test('SA-02 · med byte: besparingen står kvar (motprovet)', () => {
    const t = text(htmlEmail(byte));
    assert.match(t, /Din nettobesparing \+2\s400 kr/);
    // «Arvo-pris» → «Verifierat pris» 2026-09-23: Arvo har inget eget pris (neutralitetsmoaten, KM-05).
    assert.match(t, /Verifierat pris 9\s000 kr\/år/);
  });

  test('SA-03 · siffran utan källa är struken, och PDF:en byggs i båda lägena', async () => {
    for (const r of [ingetByte, byte]) {
      assert.doesNotMatch(text(htmlEmail(r)), /12–18|12&ndash;18|60 sekunder/);
      const pdf = await generatePdf(r);
      assert.ok(pdf.length > 1000, 'PDF:en byggdes inte');
    }
    const kalla = strippaStrangar(las('api/send-analysis.mjs'));
    assert.doesNotMatch(kalla, /FOMO_H/);
  });

  test('SA-04 · aktiveringsmejlet: omätt poäng är «Inte mätt», aldrig «Kritisk 0»', async () => {
    const { buildBriefingHtml } = await import('../api/activate-intelligence.mjs');
    const t = text(buildBriefingHtml({ supplier: 'Tele2', annualCost: 12000, netSaving: 0, diagScore: null, diagLabel: 'Kritisk', diagInsight: 'x' }));
    assert.doesNotMatch(t, /Kritisk|0 \/100/, 'klientens etikett eller ett låtsat värde nådde mejlet');
    assert.match(t, /Inte mätt/);
    const m = text(buildBriefingHtml({ supplier: 'Tele2', annualCost: 12000, netSaving: 0, diagScore: 30, diagLabel: 'Optimalt', diagInsight: 'x' }));
    assert.match(m, /Kritisk 30 \/100/, 'motprov: etiketten ur registret, inte ur anropet');
  });
});
