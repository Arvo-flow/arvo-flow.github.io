// tests/sparren/kor.mjs — barnprocessen bakom GK-07, GK-08 och GK-10..13 (tests/sparren.mjs). Hela handlern i api/test-invoice.mjs
// körs med nätverket stubbat (samma laddarkrok som tests/fakturakedjan), som en besökare utan intern nyckel.
// Utdata: en JSON-rad efter markören SPARREN:.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MOTPROV } from '../fakturakedjan/fall.mjs';

const ROT = new URL('../..', import.meta.url).pathname;
Object.assign(process.env, { ANTHROPIC_API_KEY: 'stub', ARVO_BYPASS_SECRET: 'serverns-nyckel', KV_REST_API_URL: 'http://kv.invalid',
  KV_REST_API_TOKEN: 'stub', DATABASE_URL: 'postgres://stub.invalid/db', SESSION_SECRET: 'sessionens-hemlighet', ANALYSIS_DAILY_CAP: '13' });
for (const k of ['ARVO_HMAC_SECRET', 'VERCEL_GIT_COMMIT_SHA', 'WHITELISTED_IPS']) delete process.env[k];
for (const niva of ['log', 'info', 'warn', 'error']) console[niva] = () => {};
globalThis.fetch = async () => { throw new TypeError('nätet är stängt'); };
// Klockan ställs av fallen: taken räknar svenska dygn.
const Klocka = Date; let nu = null;
globalThis.Date = class extends Klocka { constructor(...a) { if (a.length || nu == null) super(...a); else super(nu); } static now() { return nu ?? Klocka.now(); } };

const { default: analysera } = await import(`${ROT}api/test-invoice.mjs`);
const { issueSession } = await import(`${ROT}lib/session.js`);
const ORG = '556677-8899';
const fall = structuredClone(MOTPROV.find((f) => f.id === 'motprov·bredband'));
fall.extraktion.customer_org_number = ORG;
const pdf = readFileSync(join(ROT, 'test-pdfs/telia.pdf')).toString('base64');
const kvot = `savegate:org:${createHash('sha256').update(ORG).digest('hex').slice(0, 32)}`;

const anrop = async (extra) => {
  let kropp = null; globalThis.__RADER = new Map(); globalThis.__AI = [];
  const res = { headersSent: false, statusCode: 200, setHeader() {}, end(s) { kropp = JSON.parse(s); } };
  await analysera({ method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7' }, socket: {},
    body: { pdfBase64: pdf, industry: 'konsult', employees: 10, fingerprint: 'a'.repeat(32), ...extra } }, res);
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 25));
  return { status: res.statusCode, route: kropp.route ?? null, skal: kropp.reason ?? null, klocka: kropp.contractClock?.text ?? kropp.recommendation?.contractClock?.text ?? null, rader: globalThis.__RADER.size, gate: kropp.gate ?? null, sparar: (kropp.recommendation?.netSaving ?? 0) > 0, cachad: kropp.cached ?? null,
    fel: kropp.error ?? null, epost: [...globalThis.__RADER.values()].at(-1)?.user_email ?? null };
};
const nytt = (count) => { globalThis.__FALL = fall; globalThis.__KV = new Map([[kvot, { count, total: 99000 }]]); globalThis.__SQL = []; globalThis.__MEJL = []; };
const session = issueSession('kund@example.se');

const ut = {};
nytt(3); ut.forst = await anrop({});
nytt(10); ut.anonym = await anrop({});
ut.anonymIgen = await anrop({});
ut.iCachen = [...globalThis.__KV].filter(([k]) => /^pdf:result/.test(k)).map(([, v]) => ({ gate: v.gate ?? null, gateType: v.gateType ?? null, route: v.route }));
nytt(10); ut.inloggad = await anrop({ session });
nytt(10); ut.falskSession = await anrop({ session: `${session.slice(0, -2)}xx` });

// Taket (GK-11): en ny faktura varje gång, så cachen svarar aldrig. Räknaren sätts av handlern själv, aldrig av testet.
const nyFaktura = async (extra = {}) => { for (const k of [...globalThis.__KV.keys()]) if (k.startsWith('pdf:result')) globalThis.__KV.delete(k); return anrop(extra); };
const tio = async (tid) => { nytt(0); nu = Klocka.parse(tid); const s = []; for (let i = 0; i < 10; i++) s.push((await nyFaktura()).status); return s; };
ut.tio = await tio('2026-12-23T15:00:00Z');
ut.taket = await nyFaktura(); nu += 7 * 3600e3; ut.sammaKvall = (await nyFaktura()).status; ut.taketInloggad = await nyFaktura({ session: issueSession('kund@example.se') });
nu = Klocka.parse('2026-12-24T08:00:00Z'); ut.nastaMorgon = (await nyFaktura()).status;
await tio('2026-12-23T22:50:00Z'); ut.foreMidnatt = (await nyFaktura()).status;
nu = Klocka.parse('2026-12-23T23:05:00Z'); ut.efterMidnatt = (await nyFaktura()).status;
// Taket för alla (GK-13), genom rummets egen uppladdning. Fakturan går genom den riktiga handlern också där.
const { default: rummet } = await import(`${ROT}api/kontor-ingest.mjs`);
globalThis.fetch = async (_url, { body }) => { let kod = 200, kropp = null;
  await analysera({ method: 'POST', headers: { 'x-forwarded-for': '203.0.113.7' }, socket: {}, body: JSON.parse(body) },
    { headersSent: false, setHeader() {}, set statusCode(k) { kod = k; }, get statusCode() { return kod; }, end(s) { kropp = JSON.parse(s); } });
  return { status: kod, json: async () => kropp }; };
const tillRummet = async () => { let kropp = null; const res = { setHeader() {}, end(s) { kropp = JSON.parse(s); } };
  await rummet({ method: 'POST', body: { pdfBase64: pdf, session, fingerprint: 'a'.repeat(32) } }, res); return { status: res.statusCode, ok: kropp.ok, fel: kropp.error ?? null, kod: kropp.code ?? null }; };
nytt(0); nu = Klocka.parse('2026-12-23T07:00:00Z'); ut.rummetFore = await tillRummet();
for (let i = 1; i < 13; i++) await nyFaktura({ session });
nu = Klocka.parse('2026-12-23T22:50:00Z'); ut.rummetVidTaket = await tillRummet();   // sexton timmar senare, samma dygn
nu = Klocka.parse('2026-12-23T23:05:00Z'); ut.rummetEfterMidnatt = await tillRummet();
globalThis.__KV = new Proxy(new Map(), { get() { throw new Error('KV nere'); } }); ut.rummetUtanKv = await tillRummet();
nu = null;

// Samma faktura, två besökare (GK-12): bindningen slutar om fyra månader, så avtalsklockan säger om vi kan mejla.
fall.extraktion.service_period_end = new Klocka(Klocka.now() + 120 * 864e5).toISOString().slice(0, 10);
fall.extraktion.uppsagningstid_varde = 1; fall.extraktion.uppsagningstid_enhet = 'manader';
nytt(0); ut.klockaAnonym = await anrop({}); ut.klockaInloggad = await anrop({ session }); ut.klockaAnonymIgen = await anrop({});
ut.klockaGrannen = await anrop({ fingerprint: 'b'.repeat(32) });
// Samma faktura två gånger av samma besökare (GK-17). Den andra svarar ur cachen. Raden är unik per nyckel och fil, som i
// databasen, så den andra uppladdningens fält läggs över den första. Rummet byggs med produktionens egna funktioner.
const { delaRummet, watchedCard, default: historik } = await import(`${ROT}api/invoice-history.mjs`);
const tvaGanger = async (andra) => { const spara = structuredClone(fall.extraktion); Object.assign(fall.extraktion, andra); nytt(0); let rad = {}; const steg = [];
  for (let i = 0; i < 2; i++) { const svar = await anrop({}); for (const r of globalThis.__RADER.values()) rad = { ...rad, ...r };
    const { triagerade, prissatta } = delaRummet([rad]);
    steg.push({ cachad: svar.cachad, skrev: svar.rader, innehav: prissatta.map((r) => [r.route, r.annual_cost > 0, r.contract_end_date != null]), kort: triagerade.map((r) => [r.triage_reason, watchedCard(r).kind]) }); }
  fall.extraktion = spara; return steg; };
const omDagar = (n) => new Klocka(Klocka.now() + n * 864e5).toISOString().slice(0, 10);
ut.bundet = await tvaGanger({ service_period_end: omDagar(300), uppsagningstid_varde: 3 });
// Elens fasta avtal går en egen väg i handlern, med en egen lagring (Q6).
const klassning = fall.kategorisering; fall.kategorisering = { ...klassning, category: 'el', normalizedSupplier: 'Vattenfall' };
ut.bundetEl = await tvaGanger({ supplier: 'Vattenfall Försäljning AB', description: 'Elhandel, fast pris', connection_speed_mbit: null, service_period_end: omDagar(300),
  el_invoice_type: 'elhandel', el_contract_type: 'fixed', el_kwh: 3400, el_billing_month: 'november', el_omrade: 'SE3', el_fast_avgift_kr: 39, el_energipris_per_kwh: 1.12, el_price_explicit: true,
  lineItems: [{ description: 'Elhandel fast pris 3 400 kWh', amount: 3808, type: 'recurring_subscription', quantity: null, unitPrice: null, is_addon: false, is_prorata: false }], invoiceTotal: 3808, projectedRecurringAmount: 3808 });
fall.kategorisering = klassning;
ut.stoppad = await tvaGanger({ confidenceScore: 0.2 });
// Samma fil utloggad och sedan inloggad, från en leverantör vi inte känner och med en osäker kategori (GK-19). Kategorin läses andra gången ur
// det frysta beslutet, och cachen är besökarens egen, så varje inloggning når den vägen.
const sakert = fall.kategorisering; const { supplier: leverantor, description: beskrivning } = fall.extraktion;
fall.kategorisering = { ...sakert, normalizedSupplier: 'Norrvik Partner', confidence: 0.7 }; Object.assign(fall.extraktion, { supplier: 'Norrvik Partner AB', description: 'Tjänster oktober 2026' });
const utOchIn = async (validatorn) => { nytt(0); fall.validatorn = validatorn; const svar = []; for (const extra of [{}, { session }]) { const s = await anrop(extra); svar.push([s.route, s.skal, s.sparar]); } delete fall.validatorn; return svar; };
ut.narstaende = await utOchIn('mobil'); ut.okategoriserad = await utOchIn('uncategorized'); ut.oense = await utOchIn('el'); ut.ense = await utOchIn('bredband');
fall.kategorisering = sakert; Object.assign(fall.extraktion, { supplier: leverantor, description: beskrivning });
// Samma fil utloggad och inloggad, när förra månadens faktura var billigare (GK-20). Tabellen svarar på frågans egna villkor.
const hojning = async (forra, andraLasningen = 1) => { nytt(0); globalThis.__TAB = []; const spara = structuredClone(fall.extraktion); const svar = [];
  globalThis.__SVARA = (sql, v) => (/SELECT annual_cost, seat_count, created_at/.test(sql) ? globalThis.__TAB.filter((r) => r.fingerprint === v[0] && r.category === v[1] && r.normalized_supplier === v[2] && r.route === 'auto'
    && !(/created_at\s*<\s*COALESCE\(\(\s*SELECT egen\.created_at/.test(sql) && !(new Klocka(r.created_at) < new Klocka(globalThis.__TAB.find((x) => x.fingerprint === v[3] && x.pdf_hash === v[4])?.created_at ?? Klocka.now())))).sort((a, b) => new Klocka(b.created_at) - new Klocka(a.created_at)).slice(0, 1) : []);
  for (const extra of [{}, { session }]) { globalThis.__PROMPT = ''; await anrop(extra); const rad = [...globalThis.__RADER.values()].at(-1);
    svar.push(/stigit med ([\d.]+) %/.exec(globalThis.__PROMPT)?.[1] ?? null); globalThis.__TAB.push(rad);
    if (andraLasningen !== 1) for (const l of fall.extraktion.lineItems) l.amount = Math.round(l.amount * andraLasningen);
    if (andraLasningen !== 1) fall.extraktion.projectedRecurringAmount = fall.extraktion.invoiceTotal = fall.extraktion.lineItems.reduce((s, l) => s + l.amount, 0); }
  // Samma fil körs om när en annan faktura har kommit emellan: en nyare och billigare, eller samma faktura som en andra fil.
  if (Array.isArray(forra)) { const [egen] = globalThis.__TAB; globalThis.__TAB = [{ ...egen, created_at: omDagar(-10) }, ...forra.map(([kvot, dagar], i) => ({ ...egen, pdf_hash: `annan${i}`, annual_cost: egen.annual_cost * kvot, created_at: omDagar(dagar) }))];
    globalThis.__PROMPT = ''; for (const k of [...globalThis.__KV.keys()]) if (k.startsWith('pdf:result')) globalThis.__KV.delete(k);
    await anrop({ session }); fall.extraktion = spara; globalThis.__SVARA = null; return /stigit med ([\d.]+) %/.exec(globalThis.__PROMPT)?.[1] ?? null; }
  if (forra) { const [forsta] = globalThis.__TAB; globalThis.__TAB = [{ ...forsta, pdf_hash: 'forra', annual_cost: forsta.annual_cost / forra, created_at: omDagar(-31) }]; svar.length = 0;
    for (const k of [...globalThis.__KV.keys()]) if (k.startsWith('pdf:result')) globalThis.__KV.delete(k);
    for (const extra of [{}, { session }]) { globalThis.__PROMPT = ''; await anrop(extra); svar.push(/stigit med ([\d.]+) %/.exec(globalThis.__PROMPT)?.[1] ?? null); globalThis.__TAB.push([...globalThis.__RADER.values()].at(-1)); } }
  fall.extraktion = spara; globalThis.__SVARA = null; return svar; };
ut.hojning = await hojning(1.25); ut.sammaFilLastHogre = await hojning(null, 1.1);
ut.nyareBilligare = await hojning([[0.8, -1]]); ut.sammaSomTvaFiler = await hojning([[0.8, -40], [1, -1]]);
// Rummets egen handler läser en bevakad rad med olika slutdatum (GK-18), och kundens text byggs ur svaret.
const { radMotivering, radMarke } = await import(`${ROT}src/lib/rumstext.js`);
const rumsrad = async (contract_end_date, extra = {}) => {
  globalThis.__SVARA = (sql) => (/FROM invoice_analyses[\s\S]*WHERE fingerprint = /.test(sql) ? [{ id: 1, supplier: 'Bahnhof', normalized_supplier: 'Bahnhof', category: 'bredband',
    annual_cost: contract_end_date ? 24000 : null, route: 'monitoring', triage_reason: 'monitoring', should_switch: false, contract_end_date, created_at: omDagar(-200), ...extra }] : []);
  let kropp = null; await historik({ method: 'GET', query: { fingerprint: 'a'.repeat(32) }, headers: {} }, { setHeader() {}, end(s) { kropp = JSON.parse(s); } });
  globalThis.__SVARA = null; const a = kropp.analyses[0];
  return { antal: kropp.analyses.length, kort: kropp.watched.length, klocka: a.contractClock != null, lage: a.lage.kod, poang: a.lage.score, text: radMotivering(a), marke: radMarke(a).text, rum: kropp.rum.lage, rumspoang: kropp.rum.score }; };
ut.bevakade = { framat: await rumsrad(omDagar(200)), utan: await rumsrad(null), passerat: await rumsrad(omDagar(-5)),
  // Tio Business Standard 20 % över listpris, på ett avtal som löpt ut.
  licens: await rumsrad(omDagar(-5), { supplier: 'Microsoft', normalized_supplier: 'Microsoft', category: 'saas-productivity', annual_cost: 19270, seat_count: 10, billing_period: 'monthly',
    line_items_json: [{ description: 'Microsoft 365 Business Standard', quantity: 10, amount: 1606, type: 'recurring_subscription' }] }) };
// Tio Business Standard till exakt listpris, ensamma och tillsammans med en rad till (GK-21).
const LICENS = { description: 'Microsoft 365 Business Standard', quantity: 10, unitPrice: 134, amount: 1338, type: 'recurring_subscription' };
const licensMed = (rad, ar = 0, extra = {}) => rumsrad(omDagar(-5), { supplier: 'Microsoft', normalized_supplier: 'Microsoft', category: 'saas-productivity', route: 'auto', triage_reason: null, billing_period: 'monthly',
  annual_cost: 16058 + ar, seat_count: 10, line_items_json: [LICENS, ...(rad ? [rad] : [])], ...extra });
const telefoni = { description: 'Microsoft Teams Phone Standard', quantity: 10, unitPrice: 84, amount: 840, type: 'recurring_subscription' };
const byte = { should_switch: true, gross_saving: 16058, net_saving: 12846, suggested_annual_cost: 16058, suggested_supplier: 'Microsoft 365 Business Standard' };
ut.tillagg = { ensam: await licensMed(null), telefoni: await licensMed(telefoni, 10080), support: await licensMed({ description: 'Supportavtal', quantity: 1, amount: 500, type: 'recurring_subscription' }, 6000),
  // Telefonin tillagd mitt i månaden: halva beloppet på fakturan, hela i årskostnaden.
  delAvManad: await licensMed({ ...telefoni, amount: 420, type: 'one_time_fee', is_prorata: true }, 10080), utanPeriod: await licensMed(null, 0, { billing_period: null }),
  start: await licensMed({ description: 'Startavgift', quantity: 1, amount: 900, type: 'one_time_fee' }), rabatt: await licensMed({ description: 'Rabatt', quantity: 1, amount: -100, type: 'recurring_subscription' }, -1200),
  ore: await licensMed({ description: 'Öresutjämning', quantity: 1, amount: 1, type: 'recurring_subscription' }, 12),
  tillagdLicens: await licensMed({ ...LICENS, description: 'Microsoft 365 Business Standard (tillagda)', quantity: 2, amount: 134, type: 'one_time_fee', is_prorata: true }, 3216, { seat_count: 12 }),
  // En migrering och en backup som nämner nivån är inte licensen, och ett tillägg på två procent syns.
  migrering: await licensMed(telefoni, 10080, { line_items_json: [LICENS, telefoni, { description: 'Migrering till Microsoft 365 Business Standard', quantity: 1, amount: 5000, type: 'one_time_fee' }] }),
  namngivet: await licensMed({ description: 'Backup för Microsoft 365 Business Standard', quantity: 10, amount: 300, type: 'recurring_subscription', is_addon: true }, 3600),
  stodavtal: await licensMed({ description: 'Supportavtal Microsoft 365 Business Standard', quantity: 1, amount: 833, type: 'recurring_subscription' }, 9996),
  litet: await licensMed({ description: 'Backup', quantity: 1, amount: 30, type: 'recurring_subscription' }, 360),
  // Utan tillägg: en licensrad som modellen märkt som tillägg, en kreditering av nivån, och en licens vars rad är avrundad nedåt.
  markt: await licensMed(null, 0, { line_items_json: [{ ...LICENS, is_addon: true }] }),
  kreditering: await licensMed({ description: 'Kreditering Microsoft 365 Business Standard', quantity: 1, amount: -500, type: 'one_time_fee' }),
  avrundad: await licensMed(null, 0, { annual_cost: 1602, seat_count: 1, line_items_json: [{ ...LICENS, quantity: 1, unitPrice: 133, amount: 133 }] }),
  ar: await licensMed(null, 0, { billing_period: 'annual', line_items_json: [{ ...LICENS, unitPrice: 1606, amount: 16058 }] }),
  // Dubbla listpriset med ett byte, utan och med telefonin (T-1).
  dyr: await licensMed(null, 16058, { ...byte, line_items_json: [{ ...LICENS, amount: 2676 }] }), dyrMedTelefoni: await licensMed(null, 26138, { ...byte, line_items_json: [{ ...LICENS, amount: 2676 }, telefoni] }) };
process.stdout.write(`SPARREN:${JSON.stringify(ut)}\n`);
