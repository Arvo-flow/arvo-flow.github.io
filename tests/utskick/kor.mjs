// tests/utskick/kor.mjs — barnprocessen bakom UT-03..05. Kör produktionens handlers med stubbat nät
// (laddarkroken i tests/fakturakedjan/register.mjs) och skriver ut vad som hände när Resend sa ja och nej.
//
// Kör: node --import ./tests/fakturakedjan/register.mjs tests/utskick/kor.mjs
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const ROT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const imp = (p) => import(pathToFileURL(join(ROT, p)).href);
process.env.RESEND_API_KEY = 'stub';
process.env.ANTHROPIC_API_KEY = 'stub';
process.env.DATABASE_URL = 'postgres://stub.invalid/db';
process.env.CRON_SECRET = 'utskick';
for (const niva of ['log', 'info', 'warn', 'error']) console[niva] = (...a) => process.stderr.write(`${a.join(' ')}\n`);
globalThis.fetch = async () => { throw new TypeError('nätet är stängt (utskick)'); };

const om = (dagar) => new Date(Date.now() + dagar * 86400000).toISOString().slice(0, 10);
const AVTAL = { id: 7, supplier: 'Telia', normalized_supplier: 'Telia', user_email: 'kund@example.se', category: 'mobil',
  contract_end_date: om(48), uppsagning_json: { varde: 1, enhet: 'manader', uppsagningstidMan: 1 }, should_switch: false, net_saving: null,
  created_at: '2026-11-01T08:00:00Z', analyserad_at: '2026-11-01T08:00:00Z', deadline_reminder_json: null };
// Ett uppladdat avtal vars sista uppsägningsdag är om omkring 20 dygn: tolv månaders avtal, tre månaders uppsägningstid.
const manad = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
const VILLKOR = { id: 9, supplier: 'Bahnhof', normalized_supplier: 'Bahnhof', user_email: 'kund@example.se', deadline_reminder_json: null,
  contract_terms_json: { fields: { avtalsstart: manad(om(20), 3 - 12), avtalstidMan: 12, uppsagningstidMan: 3, uppsagningstidDagar: null, forlangningMan: 12 },
    rules: { uppsagningstidMan: 3, uppsagningstidDagar: null, forlangningMan: 12, efterBindning: null, kalla: 'avtalet' } } };
const ENKAT = { id: 8, supplier: 'Telia', category: 'mobil', should_switch: false, net_saving: null, user_email: 'kund@example.se' };
const svaraDb = (text) => {
  if (/uppsagning_json/.test(text) && /^\s*SELECT/i.test(text)) return [AVTAL];
  if (/contract_terms_json IS NOT NULL/.test(text)) return [VILLKOR];
  if (/outcome_email_sent_at IS NULL/.test(text)) return [ENKAT];
  return [];
};
const NEJ = { data: null, error: { name: 'validation_error', message: 'domain not verified' } };
const ANALYS = { extracted: { supplier: 'Telia', annualCost: 48000, lineItems: [] }, categorized: { category: 'mobil' },
  recommendation: { shouldSwitch: false }, lage: { kod: 'pris_ej_matt', matt: false } };

const FALL = {
  paminnelser: ['api/cron/send-reminders.mjs', { method: 'GET', headers: { authorization: 'Bearer utskick' } }],
  inloggning: ['api/auth/request-magic-link.mjs', { method: 'POST', headers: {}, body: { email: 'kund@example.se', dest: 'portfolio' } }],
  offert: ['api/quote-request.mjs', { method: 'POST', headers: {}, body: { contactEmail: 'kund@example.se', mandateAccepted: true, extractedData: { supplier: 'Ricoh', annualCost: 48000 } } }],
  anmalan: ['api/activate-intelligence.mjs', { method: 'POST', headers: {}, body: { email: 'kund@example.se', companyName: 'Exempel AB' } }],
  bestallning: ['api/send-confirmation.mjs', { method: 'POST', headers: {}, body: { email: 'kund@example.se', result: ANALYS } }],
  analys: ['api/send-analysis.mjs', { method: 'POST', headers: {}, body: { email: 'kund@example.se', result: ANALYS } }],
};
/** Vilka utskick Resend säger nej till: inget, alla, eller bara de till kunden. */
const SVAR = { ja: () => undefined, nej: () => NEJ, 'nej till kunden': (m) => ([].concat(m.to)[0] === 'kund@example.se' ? NEJ : undefined) };

const ut = {};
for (const [namn, [fil, req]] of Object.entries(FALL)) {
  const { default: handler } = await imp(fil);
  ut[namn] = {};
  for (const [svar, fn] of Object.entries(SVAR)) {
    globalThis.__MEJL = []; globalThis.__SQL = []; globalThis.__MEJLSVAR = fn; globalThis.__SVARA = svaraDb;
    let status = 200; let kropp = null;
    const res = { setHeader() {}, set statusCode(v) { status = v; }, get statusCode() { return status; },
      status(v) { status = v; return this; }, json(b) { kropp = b; }, end(b) { kropp = b ? JSON.parse(b) : null; } };
    await handler(structuredClone(req), res);
    ut[namn][svar] = { status, kropp, till: globalThis.__MEJL.map((m) => [].concat(m.to)[0]),
      skrivet: globalThis.__SQL.map((s) => s.text.replace(/\s+/g, ' ').trim()).filter((t) => /^(UPDATE|DELETE)/i.test(t)) };
  }
}

// Inloggningen i följd mot en liten länktabell: spärren ska räkna inloggningens egna, skickade länkar och inget annat.
const { default: logga } = await imp('api/auth/request-magic-link.mjs');
const LANKAR = { lankar: [], db: 'ok' };
globalThis.__SVARA = (text, v) => {
  if (/INSERT INTO magic_tokens/.test(text)) {
    if (LANKAR.db === 'fel') throw new Error('databasen svarar inte');
    LANKAR.lankar.push({ token: v[0], email: v[1], note: v[2] }); return [];
  }
  if (/^\s*SELECT id FROM magic_tokens/.test(text)) return LANKAR.lankar.filter((l) => l.email === v[0] && (!/note = \$/.test(text) || l.note === v[1]));
  if (/^\s*UPDATE magic_tokens SET note/.test(text)) for (const l of LANKAR.lankar) if (l.token === v[1]) l.note = v[0];
  if (/^\s*DELETE FROM magic_tokens/.test(text)) LANKAR.lankar = LANKAR.lankar.filter((l) => l.token !== v[0]);
  return [];
};
const forsok = async (svar) => {
  globalThis.__MEJL = []; globalThis.__MEJLSVAR = SVAR[svar];
  let status = 200; const res = { setHeader() {}, set statusCode(x) { status = x; }, get statusCode() { return status; }, end() {} };
  await logga(structuredClone(FALL.inloggning[1]), res);
  const lank = /magic=([0-9a-f]{64})/.exec(globalThis.__MEJL[0]?.html ?? '')?.[1];
  return { status, mejl: globalThis.__MEJL.length, lankenFinns: LANKAR.lankar.some((l) => l.token === lank) };
};
ut.foljd = {};
LANKAR.lankar = [{ token: 'x', email: 'kund@example.se', note: 'inbound-email-reply' }];
ut.foljd.efterSvarsmejl = [await forsok('ja'), await forsok('ja')];
LANKAR.lankar = [];
ut.foljd.efterNej = [await forsok('nej'), await forsok('ja')];
LANKAR.lankar = []; LANKAR.db = 'fel';
ut.foljd.databasfel = [await forsok('ja')];
const url = process.env.DATABASE_URL; delete process.env.DATABASE_URL;
ut.foljd.utanDatabas = [await forsok('ja')];
process.env.DATABASE_URL = url;
process.stdout.write(`UTSKICK:${JSON.stringify(ut)}\n`);
