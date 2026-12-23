// tests/utskick.mjs — ETT AVVISAT MEJL ÄR INTE ETT SKICKAT MEJL (UT). Bakgrund i lib/utskick.js.
//
// FÅNGAR: ett utskick som inte läser Resends svar; en påminnelse som bokförs som skickad fast den avvisats;
//   en inloggning, en offertförfrågan, en anmälan eller en analys som svarar «ok» när mejlet inte gick iväg;
//   ett formulär som säger «skickat» utan att läsa svaret.
// BLIND: en studs efter att Resend tagit emot mejlet. Och skripten i scripts/ skannas inte: de körs för hand.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kravSkickat, skicka } from '../lib/utskick.js';

const ROT = join(dirname(fileURLToPath(import.meta.url)), '..');
const utanKommentarer = (s) => s.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
const las = (p) => readFileSync(join(ROT, p), 'utf8');
const filer = (d) => readdirSync(join(ROT, d)).flatMap((n) => (statSync(join(ROT, d, n)).isDirectory() ? filer(`${d}/${n}`)
  : /\.m?js$/.test(n) ? [`${d}/${n}`] : []));

describe('UT · utskicken', () => {
  test('UT-01 · bara ett svar med mejl-id släpps', async () => {
    const ja = { data: { id: 'x' }, error: null };
    assert.equal(kravSkickat(ja), ja);
    for (const nej of [{ data: null, error: { message: 'domain not verified' } }, { data: { id: 'x' }, error: { name: 'fel' } }, { data: null, error: null }, {}, undefined, null]) {
      assert.throws(() => kravSkickat(nej), /Resend/, JSON.stringify(nej));
    }
    const fel = console.error; console.error = () => {};
    try {
      const med = (send) => skicka({ emails: { send } }, {}, 'prov');
      assert.equal(await med(async () => ja), true);
      assert.equal(await med(async () => ({ data: null, error: { message: 'nej' } })), false);
      assert.equal(await med(async () => { throw new Error('nät'); }), false);
    } finally { console.error = fel; }
  });

  test('UT-02 · varje utskick i api/, lib/ och agents/ läser svaret', () => {
    const rena = Object.fromEntries(['api', 'lib', 'agents'].flatMap(filer).map((p) => [p, utanKommentarer(las(p))]));
    const raa = (kod) => [...kod.matchAll(/emails\.send\(/g)].filter((m) => !/kravSkickat\(await (resend|new Resend\([^)]*\))\.$/.test(kod.slice(0, m.index))).length;
    assert.deepEqual(Object.entries(rena).filter(([, k]) => raa(k) > 0).map(([p, k]) => `${p}: ${raa(k)}`), []);
    // Motprov: mönstret hittar formen som stod i koden förut, och det finns utskick att pröva.
    assert.equal(raa("await resend.emails.send({ to })"), 1);
    assert.equal(raa("kravSkickat(await resend.emails.send({ to }))"), 0);
    const antal = Object.values(rena).reduce((n, k) => n + (k.match(/emails\.send\(|\bskicka\((resend|new Resend)/g) ?? []).length, 0);
    assert.equal(antal, 27, `${antal} utskick hittades`);
  });

  const r = spawnSync(process.execPath, ['--import', './tests/fakturakedjan/register.mjs', 'tests/utskick/kor.mjs'], { cwd: ROT, encoding: 'utf8' });
  const ut = JSON.parse(r.stdout.match(/^UTSKICK:(.*)$/m)?.[1] ?? 'null');
  const KUND = 'kund@example.se';

  test('UT-03 · en avvisad påminnelse bokförs inte, så nästa körning försöker igen', () => {
    assert.ok(ut, r.stderr.slice(-800));
    const { ja, nej } = ut.paminnelser;
    // Motprovet först: ett ja bokförs, och alla tre sorterna mejl gick iväg.
    assert.deepEqual(ja.till, [KUND, KUND, KUND]);
    assert.equal(ja.skrivet.length, 3, ja.skrivet.join(' | '));
    assert.deepEqual([ja.kropp.stats.fakturaklocka, ja.kropp.stats.deadline, ja.kropp.stats.outcome, ja.kropp.stats.errors], [{ varsel30: 1 }, 1, 1, 0]);
    assert.deepEqual(nej.till, ja.till, 'samma mejl försöktes');
    assert.deepEqual(nej.skrivet, [], 'ett avvisat mejl bokfördes som skickat');
    assert.deepEqual([nej.kropp.stats.fakturaklocka, nej.kropp.stats.deadline ?? 0, nej.kropp.stats.outcome, nej.kropp.stats.errors], [{}, 0, 0, 3]);
  });

  test('UT-04 · kunden får veta när mejlet inte gick iväg', () => {
    for (const namn of ['inloggning', 'offert', 'anmalan', 'analys']) {
      assert.equal(ut[namn].ja.status, 200, `motprov ${namn}`);
      assert.ok(ut[namn].ja.till.includes(KUND), `motprov ${namn}: inget mejl till kunden`);
      assert.ok(ut[namn].nej.status >= 500, `${namn} svarade ${ut[namn].nej.status} fast mejlet avvisades`);
    }
    // Raden tas bort, annars svarar femminutersspärren «ok» på nästa försök utan att skicka något.
    assert.equal(ut.inloggning.nej.skrivet.filter((t) => /^DELETE FROM magic_tokens WHERE token = \$$/.test(t)).length, 1);
    assert.deepEqual(ut.inloggning.ja.skrivet, []);
    // Offerten: når larmet inte oss får kunden inget mejl som säger att processen är igång.
    assert.ok(!ut.offert.nej.till.includes(KUND), 'kunden fick ett löfte trots att larmet till oss inte gick');
    assert.deepEqual([ut.offert['nej till kunden'].status, ut.offert['nej till kunden'].kropp.bekraftelseSkickad, ut.offert.ja.kropp.bekraftelseSkickad], [200, false, true]);
  });

  test('UT-05 · formulären läser svaret innan de säger «skickat»', () => {
    const nav = utanKommentarer(las('src/components/Nav.js'));
    assert.match(nav, /const r = await fetch\('\/api\/auth\/request-magic-link'/);
    assert.match(nav, /setAuthState\(r\.ok \? 'sent' : 'error'\)/);
    const konto = utanKommentarer(las('src/components/AccountBar.js'));
    assert.match(konto, /setSent\(r\.ok\);\s*setFel\(!r\.ok\);/);
    assert.doesNotMatch(konto, /setSent\(true\)/);
    const faktura = utanKommentarer(las('src/pages/TestaFaktura/index.js'));
    assert.match(faktura, /if \(!r\.ok\) throw new Error\(`quote-request/);
    assert.match(faktura, /setQuoteState\(\(await r\.json\(\)\)\.bekraftelseSkickad \? 'sent' : 'mottagen'\)/);
    assert.equal((faktura.match(/setQuoteState\('sent'\)/g) ?? []).length, 0, '«skickad» sätts utan att svaret lästs');
  });
});
