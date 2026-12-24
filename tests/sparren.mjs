// tests/sparren.mjs — spärren efter tio analyser har en väg ut (GK-06..13). Avläst 23 dec 2026: ingenting öppnade den. Kundens
// adress sparades bara i webbläsaren, kunden skickades till Fortnoxkopplingen som är pausad, en inloggning räknades inte, och
// servern sparade spärren tillsammans med fakturan i cachen.
//
// BLIND: om inloggningsmejlet kommer fram, och vad skärmen visar. Det senare prövas av scripts/screenshot-sparren.mjs.
import { describe, test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROT = new URL('..', import.meta.url).pathname;
const las = (f) => readFileSync(join(ROT, f), 'utf8');
const utanKommentarer = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([;,{}]\s*)\/\/.*$/gm, '$1');

describe('GK · spärren har en väg ut', () => {
  let u;
  before(() => {
    const ut = execFileSync(process.execPath, ['--import', './tests/fakturakedjan/register.mjs', 'tests/sparren/kor.mjs'],
      { cwd: ROT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 });
    u = JSON.parse(ut.split('SPARREN:').at(-1));
  });

  test('GK-06 · fakturasidan släpper in en inloggad kund, och spärren skickar inloggningslänken', () => {
    const kod = utanKommentarer(las('src/pages/TestaFaktura/index.js'));
    assert.match(kod, /const isUnlocked = grindPausad\(\) \|\| !!sessionToken\s+\|\| !!\(/);
    assert.match(kod, /const stillUnlocked = !!sessionToken \|\| !!\(/);
    const grind = kod.slice(kod.indexOf('const submitGate = '), kod.indexOf('const submitQuoteLead = '));
    assert.match(grind, /fetch\('\/api\/auth\/request-magic-link'[\s\S]*?if \(!r\.ok\) throw[\s\S]*?setGateLank\(addr\);\s+\} catch \{\s+setGateFel\(true\);/);
    assert.doesNotMatch(grind, /\/connect/);
  });

  test('GK-07 · servern: kvoten spärrar besökaren, inte den inloggade kunden', () => {
    assert.deepEqual([u.forst.gate, u.anonym.gate], [null, true], 'premissen: spärren finns och slår till först när kvoten är slut');
    assert.ok(u.anonym.sparar && u.inloggad.sparar, 'premissen: fallet har en besparing');
    assert.deepEqual([u.inloggad.gate, u.inloggad.epost], [null, 'kund@example.se'], 'och analysen landar i kundens rum');
    assert.deepEqual([u.falskSession.gate, u.falskSession.epost], [true, null], 'en ändrad session öppnar ingenting');
  });

  test('GK-08 · spärren sparas aldrig med fakturan', () => {
    assert.deepEqual(u.iCachen, [{ gate: null, gateType: null, route: 'auto' }]);
    assert.equal(u.anonymIgen.cachad, true, 'premissen: samma faktura svarar ur cachen');
  });

  test('GK-09 · varje analys fakturasidan skickar bär rummets nyckel och inloggningen', () => {
    const kod = utanKommentarer(las('src/pages/TestaFaktura/index.js'));
    const anrop = [...kod.matchAll(/fetch\('\/api\/test-invoice', \{[\s\S]*?body: JSON\.stringify\(\{([\s\S]*?)\}\),/g)].map((m) => m[1]);
    assert.equal(anrop.length, 2, 'premissen: en faktura och en bunt');
    for (const a of anrop) { assert.match(a, /\bfingerprint,/); assert.match(a, /session: sessionToken \|\| undefined,/); }
    assert.equal((kod.match(/const fingerprint\s+= await getBrowserFingerprint\(\);/g) ?? []).length, 2);
  });

  test('GK-10 · beskedet vid ett tak säger en väg som finns, och serverns nyckel lämnas inte ut', () => {
    assert.equal(u.taket.status, 429);
    assert.match(u.taket.fel, /Försök igen i morgon\. Vidarebefordra leverantörsfakturor till faktura@inbox\.arvoflow\.se/);
    for (const f of ['api/test-invoice.mjs', 'api/validate-magic.mjs', 'src/pages/TestaFaktura/index.js']) {
      assert.doesNotMatch(utanKommentarer(las(f)), /utöka din kvot|[Hh]ör av er så öppnar|kontakta oss för en ny/, f);
    }
    assert.doesNotMatch(utanKommentarer(las('api/validate-magic.mjs')), /BYPASS|process\.env/);
  });

  test('GK-11 · taket räknar svenska dygn och gäller inte den inloggade', () => {
    assert.deepEqual(u.tio, Array(10).fill(200), 'premissen: tio analyser i ett svep ryms');
    assert.equal(u.taket.status, 429, 'premissen: den elfte stoppas');
    assert.equal(u.sammaKvall, 429, 'räknaren släpper före midnatt (kl. 23)');
    assert.deepEqual([u.taketInloggad.status, u.taketInloggad.epost], [200, 'kund@example.se'], '«Logga in för att fortsätta» är osant samma dag');
    assert.equal(u.nastaMorgon, 200, '«Försök igen i morgon» är osant nästa morgon');
    assert.deepEqual([u.foreMidnatt, u.efterMidnatt], [429, 200], 'dygnet byts inte vid svensk midnatt');
  });

  test('GK-12 · cachen delas aldrig mellan två besökare: texten och raden följer den som laddade upp', () => {
    assert.equal(u.klockaAnonymIgen.cachad, true, 'premissen: samma besökare svarar ur cachen');
    assert.deepEqual([u.klockaInloggad.cachad, u.klockaInloggad.rader, u.klockaInloggad.epost], [null, 1, 'kund@example.se']);
    assert.deepEqual([u.klockaGrannen.cachad, u.klockaGrannen.rader], [null, 1], 'två anonyma besökare delar svar');
    assert.match(u.klockaInloggad.klocka, /Vi mejlar er/);
    for (const a of [u.klockaAnonym, u.klockaAnonymIgen]) assert.match(a.klocka, /Vi har ingen e-postadress kopplad/);
  });

  test('GK-17 · samma faktura en andra gång ändrar inte vad rummet visar', () => {
    assert.deepEqual(u.bundet.map((s) => s.cachad), [null, true], 'premissen: den andra svarar ur cachen');
    assert.equal(u.bundet[1].skrev, 0, 'raden med årskostnad och slutdatum skrivs över');
    assert.equal(u.bundetEl[1].cachad, true);
    for (const s of [...u.bundet, ...u.bundetEl]) {
      assert.deepEqual([s.innehav, s.kort], [[['monitoring', true, true]], []], 'avtalet lämnar innehavet och får ett stoppat kort');
    }
    assert.deepEqual(u.stoppad.map((s) => s.cachad), [null, true]);
    assert.equal(u.stoppad[0].kort.length, 1, 'premissen: fakturan stoppas');
    assert.deepEqual([u.stoppad[1].kort, u.stoppad[1].skrev], [u.stoppad[0].kort, 1], 'en stoppad faktura bokförs igen, med samma skäl');
  });

  test('GK-19 · samma faktura får samma besked utloggad och inloggad, också när kategorin läses ur det frysta beslutet', () => {
    for (const namn of ['narstaende', 'okategoriserad', 'ense']) assert.deepEqual(u[namn], [['auto', null, true], ['auto', null, true]], namn);
    // Motprovet: två kontroller som verkligen är oense stoppar fakturan båda gångerna.
    assert.deepEqual(u.oense, [['review_queue', 'categorization_conflict', false], ['review_queue', 'categorization_conflict', false]]);
  });

  test('GK-20 · en höjning sedan förra fakturan står kvar när kunden loggar in och kör samma fil igen', () => {
    assert.deepEqual(u.hojning, ['25', '25']);
    assert.deepEqual(u.sammaFilLastHogre, [null, null], 'fakturan jämfördes med sig själv');
    // En äldre faktura jämförs inte med en nyare: priset sjönk, och meningen hade sagt att det steg (T-3).
    assert.equal(u.nyareBilligare, null);
    assert.equal(u.sammaSomTvaFiler, '25', 'samma faktura som en andra fil dolde höjningen');
  });

  test('GK-21 · en licens till listpris blir inte dyrare av att fakturan också bär ett tillägg', () => {
    const { ensam, telefoni, support, delAvManad, utanPeriod, migrering, namngivet, stodavtal, litet, start, rabatt, ore, tillagdLicens, markt, kreditering, avrundad, ar, dyr, dyrMedTelefoni } = u.tillagg;
    for (const r of [telefoni, support, delAvManad, utanPeriod, migrering, namngivet, stodavtal, litet]) { assert.deepEqual([r.lage, r.marke, r.poang], ['omatt', 'Mottagen', null]); assert.doesNotMatch(r.text, /%|listpris/); }
    // Motprovet: licensen ensam, med en engångsavgift och med en rabatt döms som förut.
    for (const r of [ensam, start, rabatt, ore, tillagdLicens, markt, kreditering, avrundad, ar]) assert.deepEqual([r.lage, r.marke], ['pa_eller_under_golvet', 'Rätt prissatt']);
    // Dubbla listpriset: utan tillägg säger rummet det. Med ett tillägg sätter det ingen poäng, i stället för en bättre (T-1).
    assert.deepEqual([dyr.rum, dyr.rumspoang < 45], ['byte_samre', true], JSON.stringify(dyr));
    assert.deepEqual([dyrMedTelefoni.lage, dyrMedTelefoni.rum, dyrMedTelefoni.poang, dyrMedTelefoni.rumspoang], ['byte', 'byte_omatt', null, null]);
  });

  test('GK-18 · «Avtalsbevakad» och hänvisningen till avtalsklockan finns bara på en rad som visar en klocka', () => {
    const { framat, utan, passerat } = u.bevakade;
    for (const r of [framat, utan, passerat]) assert.deepEqual([r.antal, r.kort], [1, 0], 'raden ska stå i innehavet');
    assert.deepEqual([framat.klocka, framat.lage, framat.marke], [true, 'bevakat_avtal', 'Avtalsbevakad'], 'motprovet');
    assert.match(framat.text, /bevakas — datumen står i avtalsklockan/);
    for (const r of [utan, passerat]) {
      assert.deepEqual([r.klocka, r.lage, r.marke], [false, 'omatt', 'Mottagen']);
      assert.doesNotMatch(r.text, /bevaka|avtalsklocka|tidsbundet/);
    }
    // Ett avtal som löpt ut är fritt att byta, så priset döms, och texten säger samma sak som poängen.
    const { licens } = u.bevakade;
    assert.deepEqual([licens.klocka, licens.lage], [false, 'over_golvet']);
    assert.ok(licens.poang < 80, `poäng ${licens.poang}`);
    assert.match(licens.text, /20% mer<\/b> än listpriset för er nivå \(Microsoft 365 Business Standard\)/);
    // Rutan under raden visas när slutdatumet saknas, och säger inte att fakturan saknade det: vi kan ha tappat det.
    const sida = readFileSync(join(ROT, 'src/pages/Portfolio/index.js'), 'utf8');
    assert.match(sida, /\{!saving && !a\.contract_end_date && \(\s*<AvtalUpload>\s*<div className="au-eyebrow">Bindningstiden är okänd<\/div>\s*<p className="au-txt">\s*Vi har inget slutdatum för ert avtal\. Ladda upp avtalet/);
    assert.doesNotMatch(sida, /Fakturan visar inte när ert avtal löper ut/);
  });

  test('GK-13 · taket för alla räknar svenska dygn, och rummet får samma besked som fakturasidan', () => {
    assert.deepEqual(u.rummetFore, { status: 200, ok: true, fel: null, kod: null }, 'premissen: rummets uppladdning går under taket');
    assert.deepEqual([u.rummetVidTaket.status, u.rummetVidTaket.kod], [429, 'globaltak'], 'taket blev ett serverfel, och rummet säger «försök igen om en stund»');
    assert.match(u.rummetVidTaket.fel, /i morgon/);
    assert.equal(u.rummetEfterMidnatt.status, 200, 'dygnet byts inte vid svensk midnatt');
    assert.equal(u.rummetUtanKv.kod, 'kv-fel', 'rummet kan inte skilja en nådd kvot från att vi inte kunde räkna');
    assert.match(u.rummetUtanKv.fel, /Det är vårt fel, inte ert/);
  });
});
