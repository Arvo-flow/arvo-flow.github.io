// tests/sparren/kor.mjs — barnprocessen bakom GK-07, GK-08 och GK-10 (tests/sparren.mjs). Hela handlern i api/test-invoice.mjs
// körs med nätverket stubbat (samma laddarkrok som tests/fakturakedjan), som en besökare utan intern nyckel.
// Utdata: en JSON-rad efter markören SPARREN:.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MOTPROV } from '../fakturakedjan/fall.mjs';

const ROT = new URL('../..', import.meta.url).pathname;
Object.assign(process.env, { ANTHROPIC_API_KEY: 'stub', ARVO_BYPASS_SECRET: 'serverns-nyckel', KV_REST_API_URL: 'http://kv.invalid',
  KV_REST_API_TOKEN: 'stub', DATABASE_URL: 'postgres://stub.invalid/db', SESSION_SECRET: 'sessionens-hemlighet' });
for (const k of ['ARVO_HMAC_SECRET', 'VERCEL_GIT_COMMIT_SHA', 'WHITELISTED_IPS']) delete process.env[k];
for (const niva of ['log', 'info', 'warn', 'error']) console[niva] = () => {};
globalThis.fetch = async () => { throw new TypeError('nätet är stängt'); };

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
  return { status: res.statusCode, gate: kropp.gate ?? null, sparar: (kropp.recommendation?.netSaving ?? 0) > 0, cachad: kropp.cached ?? null,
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
nytt(10); globalThis.__KV.set(`ratelimit:ip:${createHash('sha256').update('203.0.113.7').digest('hex').slice(0, 24)}`, 99); ut.taket = await anrop({});
process.stdout.write(`SPARREN:${JSON.stringify(ut)}\n`);
