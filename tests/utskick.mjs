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
    const raa = (kod) => [...kod.matchAll(/(emails|batch)\.(send|create)\(|fetch\w*\([^)]*api\.resend\.com\/(emails|batch)['"`]/g)].filter((m) => !/kravSkickat\(await (resend|new Resend\([^)]*\))\.$/.test(kod.slice(0, m.index))).length;
    assert.deepEqual(Object.entries(rena).filter(([, k]) => raa(k) > 0).map(([p, k]) => `${p}: ${raa(k)}`), []);
    // Motprov: mönstret hittar formen som stod i koden förut, och det finns utskick att pröva.
    for (const form of ['await resend.emails.send({ to })', 'await resend.batch.send([m])', 'await resend.emails.create({ to })', "await fetch('https://api.resend.com/emails', { method: 'POST' })"]) assert.equal(raa(form), 1, form);
    assert.equal(raa("kravSkickat(await resend.emails.send({ to }))"), 0);
    const { 'lib/utskick.js': _, ...anropare } = rena;
    const antal = Object.values(anropare).reduce((n, k) => n + (k.match(/emails\.send\(|\bskicka\((resend|new Resend)/g) ?? []).length, 0);
    assert.equal(antal, 25, `${antal} utskick hittades`);
    // Ett `skicka()` vars svar kastas loggar felet men låter koden gå vidare som om mejlet gått. De här sex är kända och
    // loggade i arbetsordern (intagets tre är U1-6). En sjunde fäller testet.
    const kastade = Object.fromEntries(Object.entries(anropare).map(([p, k]) => [p, (k.match(/^\s*await skicka\(/gm) ?? []).length]).filter(([, n]) => n > 0));
    assert.deepEqual(kastade, { 'api/auth/outlook-callback.mjs': 1, 'api/briefing.mjs': 1, 'api/generate-prospect.mjs': 1, 'api/inbound-email.mjs': 3 });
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
    for (const namn of ['inloggning', 'offert', 'anmalan', 'analys', 'bestallning']) {
      assert.equal(ut[namn].ja.status, 200, `motprov ${namn}`);
      assert.ok(ut[namn].ja.till.includes(KUND), `motprov ${namn}: inget mejl till kunden`);
      assert.ok(ut[namn].nej.status >= 500, `${namn} svarade ${ut[namn].nej.status} fast mejlet avvisades`);
    }
    // Offerten, beställningen och anmälan lovar att någon hör av sig. När larmet inte når oss får kunden inget sådant mejl,
    // och när bara kundens mejl faller har begäran ändå kommit fram: larmet gick, och svaret säger vad som saknas.
    for (const namn of ['offert', 'bestallning', 'anmalan']) {
      assert.ok(!ut[namn].nej.till.includes(KUND), `${namn}: kunden fick ett löfte trots att larmet till oss inte gick`);
      const utan = ut[namn]['nej till kunden'];
      assert.deepEqual([utan.status, utan.kropp.bekraftelseSkickad, ut[namn].ja.kropp.bekraftelseSkickad], [200, false, true], namn);
      assert.notEqual(utan.till[0], KUND, `${namn}: larmet till oss går först`);
    }
  });

  test('UT-06 · inloggningen: spärren räknar bara länkar den själv skickat, och ett fel svarar aldrig «på väg»', () => {
    const { efterSvarsmejl, efterNej, databasfel, utanDatabas } = ut.foljd;
    // Länken i svarsmejlet på en faktura är ingen inloggningslänk. Motprov: den andra begäran stoppas av spärren.
    assert.deepEqual(efterSvarsmejl.map((f) => [f.status, f.mejl]), [[200, 1], [200, 0]]);
    // Efter ett nej skickar nästa försök. Länken finns kvar, för mejlet kan ha kommit fram fast svaret tappades.
    assert.deepEqual(efterNej.map((f) => [f.status, f.mejl, f.lankenFinns]), [[502, 1, true], [200, 1, true]]);
    // Omärkningen rör bara märket, aldrig giltighetstiden: `api/validate-magic.mjs` släpper annars inte in länken (U2-7).
    const kod = utanKommentarer(las('api/auth/request-magic-link.mjs'));
    assert.ok(kod.includes('UPDATE magic_tokens SET note = ${`${NOTERING}:ej-skickad`} WHERE token = ${token}`'), 'omärkningen rör mer än märket');
    assert.match(kod, /AND created_at > NOW\(\) - INTERVAL '5 minutes'/);
    assert.deepEqual([...databasfel, ...utanDatabas].map((f) => [f.status, f.mejl]), [[502, 0], [502, 0]]);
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
    assert.match(faktura, /quoteState === 'sent' \? 'Tack! Bekräftelse är skickad till din e-post\.' : 'Tack! Vi har tagit emot förfrågan\. Bekräftelsen till din e-post kan ha uteblivit\./);
    assert.match(konto, /\{fel && /);
    // Beställningen: beskedet kommer ur beställningens svar, aldrig ur analysmejlets, och ett fel går att försöka igen.
    assert.match(faktura, /setModalEmailState\(await sendConfirmationMail\(email\) \? 'sent' : 'mottagen'\)/);
    assert.match(faktura, /return \(await res\.json\(\)\)\.bekraftelseSkickad === true/);
    for (const lage of ['downloadEmailState', 'modalEmailState']) assert.match(faktura, new RegExp(`\\['idle', 'error'\\]\\.includes\\(${lage}\\)`), lage);
    assert.match(faktura, /setActivationStatus\(\(await res\.json\(\)\)\.bekraftelseSkickad \? 'sent' : 'mottagen'\)/);
    assert.match(faktura, /catch \{\s*setGateFel\(true\);/);
    assert.doesNotMatch(faktura, /Bekräftelse till:/, 'adressfältet byts mot en text medan kunden skriver (U1-3)');
    // Beskedet nämner adressen i fältet, så fältet är låst medan det skickas (U2-1, U2-5), och ett formulär som skickar
    // nollställs inte när det stängs. Vad kunden ser i webbläsaren prövas av scripts/screenshot-utskick.mjs.
    const sidor = [faktura, utanKommentarer(las('src/pages/Intelligence/index.js')), utanKommentarer(las('src/pages/Aktivera/index.js')), nav];
    const falt = sidor.flatMap((k) => [...k.matchAll(/type="email"[^>]*?value=\{([\w.]+)\}\s*(readOnly=\{\w+(?: === 'submitting')?\})?/g)].map((m) => [m[1], !!m[2]]));
    // De två öppna fälten skickar inget mejl, och deras besked nämner ingen adress: avtalets påminnelse och den sparade adressen.
    assert.deepEqual(falt.filter(([, last]) => !last).map(([n]) => n), ['email', 'reviewQueueEmail'], 'ett adressfält är öppet medan det skickas');
    assert.equal(falt.length, 10, 'premissen: adressfälten hittas');
    // Rutorna nollställs när de stängs, och bara när de inte skickar: ett svar som kommer medan rutan är stängd syns (U3-3).
    assert.match(nav, /const stangInloggning = \(\) => \{ setAuthModal\(false\); setAuthState\(\(lage\) => \(lage === 'submitting' \? lage : 'idle'\)\); \};/);
    assert.equal((nav.match(/setAuthModal\(false\)/g) ?? []).length, 1, 'menyns ruta stängs på ett ställe');
    assert.match(faktura, /const utomSkickande = \(lage\) => \(lage === 'submitting' \? lage : 'idle'\);/);
    for (const [oppen, lage] of [['setModalOpen', 'setModalEmailState'], ['setDownloadModalOpen', 'setDownloadEmailState'], ['setActivationOpen', 'setActivationStatus']]) {
      assert.match(faktura, new RegExp(`${oppen}\\(false\\); ${lage}\\(utomSkickande\\);`), oppen);
      assert.doesNotMatch(faktura, new RegExp(`onClick=\\{[^\\n]*(${oppen}\\(false\\)|${lage}\\('idle'\\))`), `${oppen}: en knapp nollställer på egen hand`);
    }
    // Ett svar kan tappas på vägen till webbläsaren, och Resends svar på vägen till oss. Då har mejlet gått, så ingen
    // text får påstå att det inte gjorde det (U2-2, U3-1). Och ett anrop utan svar får inte låsa formuläret för gott (U3-2).
    const lank = utanKommentarer(las('api/auth/request-magic-link.mjs'));
    for (const k of [...sidor, konto, lank]) assert.doesNotMatch(k, /gick inte att skicka|kunde inte skicka|kunde inte ta emot/);
    const skickar = [...sidor, konto].flatMap((k) => [...k.matchAll(/fetch\('\/api\/(auth\/request-magic-link|quote-request|send-\w+|activate-intelligence)', \{\s*([\s\S]*?)body:/g)].map((m) => [m[1], m[2]]));
    assert.equal(skickar.length, 8, 'premissen: anropen hittas');
    for (const [vag, huvud] of skickar) assert.match(huvud, /signal:\s+tidsgrans\(\)/, vag);
    for (const k of sidor.slice(1, 3)) {
      assert.match(k, /setUtanMejl\(\(await res\.json\(\)\)\.bekraftelseSkickad !== true\)/);   // U2-3
      assert.match(k, /\{utanMejl && <\w+>Mejlet till adressen kan ha uteblivit\./);
    }
  });
});
