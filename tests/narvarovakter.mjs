// tests/narvarovakter.mjs — vakterna som förut bara frågade om det LAGRADE priset stod kvar på sidan.
//
// Fabriken märker en röd check OLÄSBAR när `actual` är '(saknas)' och DRIFT annars
// (lib/verifierarutfall.js). De två kräver motsatta åtgärder: DRIFT = rätta prisboken, OLÄSBAR =
// laga vakten, «priset kan mycket väl vara oförändrat». En vakt som bara frågar «står det lagrade
// priset kvar?» kan inte skilja ett höjt pris från en sida den tappat. Steg två (2026-10-20): varje
// vakt läser talet på den plats där sidans struktur säger att det står.
//
// Sidtexten här är ORDAGRANNA utdrag ur fabrikens logg, körning 39155569488 (18 okt), som
// kontextUtdrag skrev ut: tests/fixtures/narvaro/*-2026-10-18.txt, ett utdrag per rad. Fortnox prislista är
// rad 8–174 av sidan 22 dec 2026 (probe-fortnox-priser, körning 51114976856), en rad per rad på sidan. Varje vakt
// prövas åt fyra håll: grönt på dagens sida, DRIFT med det nya talet när priset på platsen byts,
// inget falsklarm när en GRANNPRODUKTS pris byts, och OLÄSBAR när platsen saknas eller är tvetydig.
// Testerna anropar de rena funktionerna med sidtext, aldrig källtexten.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BRANCHINDEX } from '../agents/recommender/branchindex.js';
import { bedomVerifierarutfall } from '../lib/verifierarutfall.js';
import { talSv, DOLLARBELOPP, dollarRader } from '../lib/verifiers/core.mjs';
import { fortnoxChecks } from '../lib/verifiers/fortnox.mjs';
import { spirisChecks } from '../lib/verifiers/spiris.mjs';
import kortterminalVakt, { kortterminalCheck, kortterminalFastCheck, kortterminalChecks, kortterminalKalla } from '../lib/verifiers/kortterminal.mjs';
import tele2BredbandVakt, { produktrad, tele2BredbandKalla } from '../lib/verifiers/tele2-bredband.mjs';
import { tele2BroadbandFor } from '../lib/tele2-broadband.js';
import { fortnoxLonChecks } from '../lib/verifiers/fortnox-lon.mjs';
import { teliaChecks } from '../lib/verifiers/telia-vaxel.mjs';
import { adobeChecks } from '../lib/verifiers/adobe.mjs';
import { zoomKontext, zoomUtfall } from '../lib/verifiers/zoom.mjs';

const FV = BRANCHINDEX['saas-finance'].fortnoxVerified;
const SV = BRANCHINDEX['saas-finance'].spirisVerified;
const RATES = BRANCHINDEX.kortterminal.verifiedRates.rates;
const LV = BRANCHINDEX.loneadmin.fortnoxLonVerified;
const TV = BRANCHINDEX.molnvaxel.teliaVerified;
const AV = BRANCHINDEX['saas-creative'].adobeVerified;

/** Fortnox prislista med vaktens egen radbrytning: läsaren får sidans innerText med ett blanksteg per radbyte. */
const prislistan = () => readFileSync(new URL('./fixtures/narvaro/fortnox-prislista-2026-12-22.txt', import.meta.url), 'utf8').replace(/\s+/g, ' ');
const sida = (namn) => readFileSync(new URL(`./fixtures/narvaro/${namn}-2026-10-18.txt`, import.meta.url), 'utf8');
const TELIA_PRISLISTA = readFileSync(new URL('./fixtures/kallfabriken/telia-smart-connect-prislista-2026-10-16.txt', import.meta.url), 'utf8');

/** Fabrikens märke per check, med samma regel som scripts/verify.mjs skriver i loggen. */
const marke = (c) => (c.ok ? 'gron' : (String(c.actual ?? '') === '(saknas)' ? 'olasbar' : 'drift'));
const marken = (checks) => checks.map(marke);
/** Byt en sträng i fixturen och kräv att den fanns — ett sabotage av fixturen får aldrig vara en no-op. */
const byt = (text, gammal, ny) => {
  assert.ok(text.includes(gammal), `fixturen bär inte «${gammal}» — testet prövar ingenting`);
  return text.replaceAll(gammal, ny);
};

describe('NV · vakterna läser talet på dess plats: DRIFT och OLÄSBAR skiljs åt', () => {
  test('NV-01 · Fortnox: nypaketen och modulen Bokföring läses på sina platser; utgående paket är grannar', () => {
    const t = prislistan();
    const alla = (m) => [m, m, m, m, m];
    assert.deepEqual(marken(fortnoxChecks(FV, t)), alla('gron'));

    // «Bokföring 199 kr/mån» står två gånger: som paket och som modul. Höjs det ena följer inte det andra med.
    const paket = fortnoxChecks(FV, byt(t, 'Bokföring 199 kr/mån Bokföring & Fakturering', 'Bokföring 209 kr/mån Bokföring & Fakturering'));
    assert.deepEqual(marken(paket), ['drift', 'gron', 'gron', 'gron', 'gron']);
    assert.equal(paket[0].actual, '209 kr');
    const modul = fortnoxChecks(FV, byt(t, 'Bokföring 199 kr/mån Bokföring Attest', 'Bokföring 219 kr/mån Bokföring Attest'));
    assert.deepEqual(marken(modul), ['gron', 'gron', 'gron', 'gron', 'drift']);
    assert.equal(modul[4].actual, '219 kr');

    const grannar = byt(byt(byt(t, 'Mini 219', 'Mini 229'), 'Stor 739', 'Stor 789'), 'Integration 209', 'Integration 229');
    assert.deepEqual(marken(fortnoxChecks(FV, grannar)), alla('gron'), 'ett utgående paket och en annan modul är inte nypaketen');

    assert.deepEqual(marken(fortnoxChecks(FV, 'Kontakta oss för en offert')), alla('olasbar'));
    // Två olika paketblock på samma sida: vilket som gäller går inte att avgöra.
    const tvetydig = `${t} Bokföring 189 kr/mån Bokföring & Fakturering 368 kr/mån Bokföring, Fakturering & Lön 597 kr/mån Bokföring, Fakturering, Lön & Analys 896 kr/mån`;
    assert.deepEqual(marken(fortnoxChecks(FV, tvetydig)).slice(0, 4), ['olasbar', 'olasbar', 'olasbar', 'olasbar']);
  });

  test('NV-02 · Spiris: tabellen läses och korten vittnar; säger de olika är talet okänt', () => {
    const t = sida('spiris');
    assert.deepEqual(marken(spirisChecks(SV, t)), ['gron', 'gron', 'gron', 'gron', 'gron']);

    const hojd = spirisChecks(SV, byt(byt(t, 'Köp Växa 749 kr/mån', 'Köp Växa 799 kr/mån'), 'Fakturering & Lön 749 kr /mån', 'Fakturering & Lön 799 kr /mån'));
    assert.deepEqual(marken(hojd), ['gron', 'gron', 'gron', 'drift', 'gron']);
    assert.equal(hojd[3].actual, '799 kr');

    const oense = spirisChecks(SV, byt(t, 'Köp Växa 749 kr/mån', 'Köp Växa 799 kr/mån'));
    assert.equal(marke(oense[3]), 'olasbar', 'tabellen säger 799, kortet 749 — inget val');

    // Ett vittne räcker inte: går tabellen inte att läsa står kortet ensamt, och då är talet okänt (V85-S1).
    const utanTabell = spirisChecks(SV, byt(t, 'Driva 349 kr/mån Köp', 'Driva 349 kr/mån (exkl. moms) Köp'));
    assert.deepEqual(marken(utanTabell), ['olasbar', 'olasbar', 'olasbar', 'olasbar', 'gron']);

    const lon = spirisChecks(SV, byt(t, 'anställda. 299 kr/mån 299 kr/mån 299 kr/mån', 'anställda. 319 kr/mån 319 kr/mån 319 kr/mån'));
    assert.equal(marke(lon[4]), 'olasbar', 'en av tabellens rader säger fortfarande 299 — inget val');

    assert.deepEqual(marken(spirisChecks(SV, 'Kontakta oss')), ['olasbar', 'olasbar', 'olasbar', 'olasbar', 'olasbar']);
  });

  test('NV-03 · Kortterminal: Stripes EES-rate och Zettles korttransaktionsavgift läses på sina platser', async () => {
    const stripe = RATES.find((r) => r.supplier === 'Stripe Terminal');
    const zettle = RATES.find((r) => r.supplier === 'Zettle by PayPal');
    assert.ok(stripe && zettle, 'prisboken bär båda leverantörerna');
    const st = sida('stripe-terminal');
    const ze = sida('zettle');
    assert.equal(marke(kortterminalCheck(stripe, st)), 'gron');
    assert.equal(marke(kortterminalCheck(zettle, ze)), 'gron');

    const hojd = kortterminalCheck(stripe, byt(st, '1,4 % + 1,00 kr per genomförd debitering för EES-kort', '1,5 % + 1,00 kr per genomförd debitering för EES-kort'));
    assert.equal(marke(hojd), 'drift');
    assert.equal(hojd.actual, '1.5 %');
    // Stripes rate för internationella kort (2,9 %) och Zettles betalningslänkar (2,5 %) är grannar.
    assert.equal(marke(kortterminalCheck(stripe, byt(st, '2,9 %', '3,1 %'))), 'gron');
    assert.equal(marke(kortterminalCheck(zettle, byt(ze, 'Betalningslänkar* 2,5 %', 'Betalningslänkar* 2,9 %'))), 'gron');

    const zOense = kortterminalCheck(zettle, byt(ze, 'Från 1999 kr 1,85 %', 'Från 1999 kr 1,95 %'));
    assert.equal(marke(zOense), 'olasbar', 'två olika korttransaktionsavgifter — inget val');
    assert.equal(marke(kortterminalCheck({ supplier: 'Okänd', pct: 1.2 }, st)), 'olasbar', 'en leverantör utan läsare blir aldrig grön');

    // Stripes fasta avgift står i samma mening och läses ur samma träff (V85-K1); Zettle trycker ingen.
    assert.equal(marke(kortterminalFastCheck(stripe, st)), 'gron');
    const fastHojd = byt(st, '1,4 % + 1,00 kr per genomförd debitering för EES-kort', '1,4 % + 1,50 kr per genomförd debitering för EES-kort');
    assert.equal(marke(kortterminalFastCheck(stripe, fastHojd)), 'drift');
    assert.equal(kortterminalFastCheck(stripe, fastHojd).actual, '1.5 kr');
    assert.equal(marke(kortterminalCheck(stripe, fastHojd)), 'gron', 'raten står kvar när bara den fasta avgiften ändras');
    assert.equal(kortterminalFastCheck(zettle, ze), null);
    assert.equal(marke(kortterminalFastCheck(stripe, 'Kontakta säljavdelningen')), 'olasbar');
    // Det run() lägger i fabrikens utfall: Stripe bär två checkar, Zettle en.
    assert.deepEqual(marken(kortterminalChecks(stripe, fastHojd)), ['gron', 'drift']);
    assert.deepEqual(marken(kortterminalChecks(zettle, ze)), ['gron']);
    // Den riktiga run(), med sidtexterna injicerade (V-2, L-5): varje leverantör bär sina checkar, och
    // Stripes fasta avgift når fabrikens utfall.
    const texter = new Map([[stripe.url, fastHojd], [zettle.url, ze]]);
    // I drift läser run() genom webbläsaren; testet byter läsaren och anropar run() som fabriken gör.
    assert.equal(kortterminalKalla.lasSida, kortterminalKalla.lasSidtext, 'run() läser inte sidan i drift');
    const lasSida = (fn) => async () => { const fore = kortterminalKalla.lasSida; kortterminalKalla.lasSida = fn;
      try { return await kortterminalVakt.run(); } finally { kortterminalKalla.lasSida = fore; } };
    const utfall = await lasSida(async (url) => texter.get(url) ?? '')();
    const fast = utfall.checks.find((c) => /fast avgift/.test(c.name) && c.name.startsWith('Stripe'));
    assert.ok(fast, 'Stripes fasta check saknas i run():s utfall');
    assert.equal(marke(fast), 'drift');
    assert.equal(utfall.checks.length, RATES.reduce((n, r) => n + kortterminalChecks(r, texter.get(r.url) ?? '').length, 0));
    assert.ok(utfall.notes.some((n) => n.startsWith('Stripe Terminal: ')), 'run():s logg bär Stripe');
    // Motprov: utan höjningen är Stripes fasta check grön i run():s utfall.
    const lugn = await lasSida(async (url) => (url === stripe.url ? st : url === zettle.url ? ze : ''))();
    assert.equal(marke(lugn.checks.find((c) => /fast avgift/.test(c.name) && c.name.startsWith('Stripe'))), 'gron');
    assert.equal(marke(kortterminalCheck(zettle, 'Kontakta säljavdelningen')), 'olasbar');
  });

  test('NV-04 · Fortnox Lön: lönemeningen, aviseringen och Access för en ny kund läses var för sig', () => {
    const t = prislistan();
    assert.deepEqual(marken(fortnoxLonChecks(LV, t)), ['gron', 'gron', 'gron']);

    // Förut letades «199 kr» var som helst, och sidan bär flera 229 och 29. Bara lönemeningens tal räknas.
    const hojd = fortnoxLonChecks(LV, byt(t, 'Lön 229 kr/mån + 25 kr/mån', 'Lön 249 kr/mån + 25 kr/mån'));
    assert.deepEqual(marken(hojd), ['drift', 'gron', 'gron']);
    assert.equal(hojd[0].actual, '249 kr');

    // Aviseringen vinner över dagens tal så länge den står där. När den är borta gäller meningens eget tal.
    const avisering = fortnoxLonChecks(LV, byt(t, '(29 kr fr o m 1/1 2027)', '(31 kr fr o m 1/1 2027)'));
    assert.deepEqual(marken(avisering), ['gron', 'drift', 'gron']);
    assert.equal(avisering[1].actual, '31 kr');
    const utan = byt(t, ' (29 kr fr o m 1/1 2027)', '');
    // V-1: samma pris med andra ord är inte ett prisfall.
    assert.deepEqual(marken(fortnoxLonChecks(LV, byt(t, '(29 kr fr o m 1/1 2027)', '(29 kr från 1/1 2027)'))), ['gron', 'gron', 'gron']);
    // Tredje blickens V-1: ett belopp i parentesen som inte är ett kommande pris får inte göra ett höjt pris grönt.
    const hojt = byt(t, '+ 25 kr/mån för varje', '+ 35 kr/mån för varje');
    for (const p of ['(29 kr t o m 31/12 2027)', '(29 kr för befintliga kunder)', '(29 kr/mån med Enkel lön)',
      '(29 kr från 10 anställda)', '(29 kr/mån från 25 anställda)', '(29 kr t o m 1/1 2027)']) {
      assert.equal(fortnoxLonChecks(LV, byt(hojt, '(29 kr fr o m 1/1 2027)', p))[1].actual, '35 kr', p);
    }
    for (const p of ['(29 kr fr.o.m. 1/1 2027)', '(29 kr/mån från 1 januari 2027)']) {
      assert.equal(fortnoxLonChecks(LV, byt(t, '(29 kr fr o m 1/1 2027)', p))[1].actual, '29 kr', p);
    }
    assert.equal(fortnoxLonChecks(LV, utan)[1].actual, '25 kr', 'utan avisering är meningens eget tal priset');
    assert.deepEqual(marken(fortnoxLonChecks(LV, byt(utan, '+ 25 kr/mån för varje', '+ 29 kr/mån för varje'))), ['gron', 'gron', 'gron'], 'så ser sidan ut efter årsskiftet');

    // Baskostnaden för en ny kund. Trappan bredvid (9, 29, 99, 199 kr) är andra tal.
    const access = fortnoxLonChecks(LV, byt(t, 'För nya kunder är priset 29 kr/mån', 'För nya kunder är priset 39 kr/mån'));
    assert.deepEqual(marken(access), ['gron', 'gron', 'drift']);
    assert.equal(access[2].actual, '39 kr');
    assert.deepEqual(marken(fortnoxLonChecks(LV, byt(t, 'För nya kunder är priset 29 kr/mån', 'För nya kunder gäller 29 kr/mån'))), ['gron', 'gron', 'olasbar']);

    // Ankaret «för varje anställd» bär per-anställd-priset: en avgift per lönebesked är ett annat tal (V85-L1).
    const besked = byt(t, '25 kr/mån för varje ans', '5 kr/mån per lönebesked, ans');
    assert.ok(!besked.includes('för varje anställd'), 'fixturen bär fortfarande ankaret');
    assert.deepEqual(marken(fortnoxLonChecks(LV, besked)), ['olasbar', 'olasbar', 'gron']);

    // Enkel lön och Kivra-utskicket är andra produkter: utan lönemeningen är talen okända.
    assert.deepEqual(marken(fortnoxLonChecks(LV, 'Enkel lön 0 kr/mån 39 kr per anställd · Revisor 199 kr/mån')), ['olasbar', 'olasbar', 'olasbar']);
  });

  test('NV-05 · Telia växel: T2:s från-pris läses som tal; kampanjens «just nu» aldrig', () => {
    const t = sida('telia-vaxelsida');
    const t2 = (sidtext) => teliaChecks(TV, { sidtext, prislistetext: TELIA_PRISLISTA }).find((c) => c.name.startsWith('T2'));
    assert.equal(marke(t2(t)), 'gron');

    const hojd = t2(byt(t, 'Pris från: 118 kr/mån', 'Pris från: 129 kr/mån'));
    assert.equal(marke(hojd), 'drift');
    assert.equal(hojd.actual, '129 kr');
    assert.equal(marke(t2(byt(t, 'Pris just nu: 49 kr/mån', 'Pris just nu: 59 kr/mån'))), 'gron', 'kampanjpriset är inte T2');

    // T2 läses på sitt eget kort (V85-T1). Slutar T1:s kampanj samtidigt som T2 får en är T1:s från-pris
    // sidans enda, och det är inte T2:s.
    const bytt = byt(byt(t, 'Pris från: 118 kr/mån', 'Pris just nu: 99 kr/mån'), 'Pris just nu: 49 kr/mån', 'Pris från: 89 kr/mån');
    assert.equal(marke(t2(bytt)), 'olasbar', 'T1:s från-pris lästes som T2:s');
    assert.equal(marke(t2(`${t}\nPris från: 89 kr/mån`)), 'gron', 'ett från-pris utanför T2:s kort är grannens');
    assert.equal(marke(t2(`${t}\nmed lokalt nummer. Pris från: 89 kr/mån`)), 'olasbar', 'två från-priser på T2:s kort — vilket gäller?');
    assert.equal(marke(t2('Kontakta oss')), 'olasbar');
  });

  test('NV-06 · Adobe: talen läses, även över 1 000 kr; utan «exkl. moms» är teampriset okänt', () => {
    const teamText = sida('adobe-team');
    const psText = sida('adobe-photoshop');
    assert.deepEqual(marken(adobeChecks(AV, { teamText, psText })), ['gron', 'gron', 'gron', 'gron']);

    // Det latenta felet: Intl skriver tusentalet med hårt mellanslag, sidtexten med vanligt.
    for (const mellanslag of [' ', '\u00A0']) {
      const hojd = adobeChecks(AV, { teamText: byt(teamText, 'Populärast 985,00', `Populärast 1${mellanslag}045,00`), psText });
      assert.equal(marke(hojd[0]), 'drift');
      assert.equal(hojd[0].actual, '1045 SEK');
    }
    assert.deepEqual(marken(adobeChecks(AV, { teamText: byt(teamText, '1 091,00', '1 149,00'), psText })),
      ['gron', 'gron', 'gron', 'gron'], 'Creative Cloud Pro Plus är en annan produkt');

    const utanMoms = adobeChecks(AV, { teamText: byt(teamText, 'exkl. moms', ''), psText });
    assert.deepEqual(marken(utanMoms).slice(0, 2), ['olasbar', 'olasbar'], 'okänd momsbas är okänt, aldrig drift');

    // Individpriserna momsrensas ÷1,25 i koden, så «inkl. moms» bär talet: utan det är det okänt (V85-A1).
    const psExkl = byt(psText, 'Photoshop 311,25 SEK/måninkl. moms', 'Photoshop 311,25 SEK/månexkl. moms');
    assert.equal(marke(adobeChecks(AV, { teamText, psText: psExkl })[2]), 'olasbar', 'okänd momsbas är okänt, aldrig drift');

    const indHojd = adobeChecks(AV, { teamText, psText: byt(psText, 'Ordinarie pris 932,50', 'Ordinarie pris 979,00') });
    assert.equal(indHojd[3].actual, '979 SEK');
    assert.equal(marke(adobeChecks(AV, { teamText, psText: byt(psText, 'Ordinarie pris ', '') })[3]), 'olasbar');
  });

  test('NV-08 · Zoom: loggen visar sidtexten runt planerna, beloppen och faktureringsläget', () => {
    // Sidtexten är fixturen ur körning 39548656562. Före V85-Z1 krävde dollarraden tecknet FÖRE talet,
    // så den visade bara tilläggsraden «22 $ 16,50 $ 1» och aldrig planpriserna «14,16$» och «18,33$».
    const sidtext = readFileSync(new URL('./fixtures/narvaro/zoom-2026-10-21.txt', import.meta.url), 'utf8');
    const [planer, belopp, lage] = zoomKontext(sidtext);
    assert.match(planer, /Workplace\s+Pro/);
    assert.ok(belopp.includes('14,16$') && belopp.includes('18,33$'), `planpriserna saknas i dollarraden: ${belopp.slice(0, 200)}`);
    assert.match(lage, /Faktureras årsvis/);
    assert.deepEqual(zoomKontext('Kontakta oss').map((r) => r.endsWith('(ingen träff)')), [true, true, true]);
    // Mönstret delas med sonden, som läser talet ur grupperna: båda ordningarna ger talet.
    const tal = (s) => [...s.matchAll(new RegExp(DOLLARBELOPP, 'g'))].map((m) => m[1] ?? m[2]);
    assert.deepEqual(tal('14,16$ · $14.16 · US$ 9 · USD 12 · 22 $'), ['14,16', '14.16', '9', '12', '22']);
    // Sondens egen avläsning (dollarRader), inte bara mönstret (T85-5): talen, och kontexten runt dem.
    const rader = dollarRader(sidtext);
    assert.deepEqual(rader.map((r) => r.tal), ['14,16', '18,33', '22', '20']);
    assert.match(rader[0].fore, /Workplace ¶ Pro ¶ Bäst för/);
    assert.match(rader[0].efter, /Faktureras årsvis/);
    assert.deepEqual(dollarRader('Kontakta oss'), []);
    // Utdragen ska nå fabrikens logg (notes), inte bara finnas som funktion.
    const utfall = zoomUtfall(BRANCHINDEX['saas-productivity'].licenseTierBenchmarks, sidtext);
    assert.ok(utfall.notes.some((r) => r.startsWith('planer: ') && r.includes('Workplace')), 'planutdraget når inte loggen');
    assert.equal(utfall.checks.length, 2);
  });

  test('NV-09 · Zoom: årspriset läses under kortets rubrik, i dagens form «14,16$» och augustis «$14.16»', () => {
    // Fixturen är ett URVAL av kontextUtdrag-raderna ur körning 39548656562 (21 okt), i sidans ordning.
    // Sju rader ur ett planutdrag och tre dollarutdrag är utelämnade (tredje blicken T85-8); rad 1–39
    // stämmer tecken för tecken med loggen, och utelämningen ändrar inte läsarens dom.
    const ZT = BRANCHINDEX['saas-productivity'].licenseTierBenchmarks;
    const t = readFileSync(new URL('./fixtures/narvaro/zoom-2026-10-21.txt', import.meta.url), 'utf8');
    assert.deepEqual(marken(zoomUtfall(ZT, t).checks), ['gron', 'gron']);

    const hojd = zoomUtfall(ZT, byt(t, '14,16$', '15,16$')).checks;
    assert.deepEqual(marken(hojd), ['drift', 'gron']);
    assert.equal(hojd[0].actual, '15.16 USD');

    // Månadsläget och tilläggsprodukterna («22 $ 16,50 $ 1 per månad · faktureras månadsvis») är aldrig årspriset.
    assert.deepEqual(marken(zoomUtfall(ZT, byt(t, 'Faktureras årsvis', 'Faktureras månadsvis')).checks), ['olasbar', 'olasbar']);
    // «Allt i Workplace Pro, plus:» på Business-kortet är ingen rubrik för Pro.
    assert.deepEqual(marken(zoomUtfall(ZT, byt(t, 'Pro\nBäst för personligt bruk', 'Pro\nFör personligt bruk')).checks), ['olasbar', 'gron']);
    // Ett kort utan pris med grannkortet nära: gapet får inte passera nästa «Workplace» (T85-3). Utan
    // spärren blev Pro DRIFT med Business-kortets 18,33.
    const utanPris = 'Workplace Pro Bäst för små team. Workplace Affärsverksamhet Bäst för team. '
      + '18,33$ /användare per månad · Faktureras årsvis';
    assert.deepEqual(marken(zoomUtfall(ZT, utanPris).checks), ['olasbar', 'gron']);
    // Två kort för samma plan med olika tal: inget val.
    assert.equal(marke(zoomUtfall(ZT, `${t}\nWorkplace\nPro\nBäst för team.\n15,00$\n/användare per månad · Faktureras årsvis`).checks[0]), 'olasbar');

    // Augustis form, ur recon-kommentaren i lib/verifiers/zoom.mjs (där «·» mellan namnen var kommentarens).
    const augusti = 'Workplace Pro Bäst för personligt bruk … $14.16 /användare per månad · Faktureras årsvis '
      + 'Workplace Affärsverksamhet Bäst för större team … $18.33 /användare per månad · Faktureras årsvis';
    assert.deepEqual(marken(zoomUtfall(ZT, augusti).checks), ['gron', 'gron']);
  });

  test('NV-07 · talSv läser svenska priser oavsett mellanslag i tusentalet', () => {
    assert.equal(talSv('1 091,00'), 1091);
    assert.equal(talSv('1\u00A0091,00'), 1091);
    assert.equal(talSv('1\u202F091,00'), 1091);
    assert.equal(talSv('1,85'), 1.85);
    assert.equal(talSv('209'), 209);
    assert.equal(talSv('ett pris'), null);
    // Motprov: sidtexten här bär redan ett tal över 1 000, och vakten läser det som ett tal.
    assert.equal(bedomVerifierarutfall({ checks: adobeChecks(AV, { teamText: sida('adobe-team'), psText: sida('adobe-photoshop') }) }).utfall, 'gron');
  });

  test('NV-10 · Tele2-bredbandsvakten skriver ut hela erbjudandet per adress, inte bara avvikelserna', async () => {
    // Andra blicken på uppföljningen efter PR #85 (V-1): loggen sa bara «standard 500 Östersund: 455 · 399»
    // och kunde inte visa om priset ändrats eller om produkten var ny på adressen.
    const rad = produktrad([
      { family: 'Standard', downMbps: 500, monthlyExcVat: 399, bindingMonths: 12 },
      { family: 'Max', downMbps: 1200, monthlyExcVat: 319, bindingMonths: 12 },
      { family: 'Max', downMbps: 250, monthlyExcVat: 239, bindingMonths: 12 },
    ]);
    assert.equal(rad, 'Max 250 239 kr (12 mån) · Max 1200 319 kr (12 mån) · Standard 500 399 kr (12 mån)');
    assert.equal(produktrad([]), '');
    // Den riktiga run(), med Tele2:s svar injicerat (L-6): en produktrad per adress, och Östersunds 399
    // blir DRIFT. Förut prövade testet en regex mot källtexten, som en död gren lurade.
    const tv = BRANCHINDEX.bredband.tele2Verified;
    const bok = (fam, sp) => ({ family: fam === 'max' ? 'Max' : 'Standard', downMbps: sp, monthlyExcVat: tv[fam][sp], bindingMonths: 12 });
    const svar = (addr) => ({ address: addr.toUpperCase(), products: [bok('max', 1200), bok('standard', 1000), addr.includes('Östersund') ? { ...bok('standard', 500), monthlyExcVat: 399 } : bok('standard', 500)] });
    assert.equal(tele2BredbandKalla.hamta, tele2BroadbandFor, 'run() frågar inte Tele2:s API i drift');
    const hamta = (fn) => async () => { const fore = tele2BredbandKalla.hamta; tele2BredbandKalla.hamta = fn;
      try { return await tele2BredbandVakt.run(); } finally { tele2BredbandKalla.hamta = fore; } };
    const utfall = await hamta(async (addr) => svar(addr))();
    for (const addr of tv.verifyAddresses) {
      assert.ok(utfall.notes.includes(`${addr.toUpperCase()}: ${produktrad(svar(addr).products)}`), `ingen produktrad för ${addr}`);
    }
    const drift = utfall.checks.filter((c) => !c.ok);
    assert.equal(drift.length, 1, JSON.stringify(drift));
    assert.match(drift[0].name, /standard 500 \(STORGATAN 41F, ÖSTERSUND\)/i);
    // Motprov: utan avvikelsen är varje check grön.
    const lugn = await hamta(async (addr) => ({ address: addr, products: [bok('max', 1200), bok('standard', 1000)] }))();
    assert.equal(lugn.checks.filter((c) => !c.ok).length, 0);
  });
});
