// api/test-invoice.mjs
// Vercel Serverless Function — kör hela pipelinen extract → categorize → recommend.
// Frontend POSTar JSON { pdfBase64, industry, employees, revenue? }.
//
// Vercel-konfig (vercel.json): maxDuration: 60. På Hobby-plan är gränsen 10s
// Deploy: 2026-05-26 — saas tier detection fix + M365-priser från microsoft.com
// vilket sannolikt inte räcker — Pro krävs för publik exponering.

import { Resend } from 'resend';
import { createHmac, createHash } from 'node:crypto';
import { verifieraFakturanummer } from '../lib/fakturanummer.js';
import { konverteraTillSek } from '../lib/valutakonvertering.js';
import { fxFarskhet } from '../lib/fxfarskhet.js';
import { markKvantiteter } from '../lib/kvantitetsvittne.js';
import { extractInvoice, routeExtraction, ExtractorError, CONFIDENCE_THRESHOLD } from '../agents/test-invoice/extract.js';
import { computeInvoiceMetrics } from '../lib/invoice-metrics.js';
import { categorize, CategorizerError } from '../agents/categorizer/categorize.js';
import { recommend, RecommenderError, computeLikeForLikeSaasTarget, OGRINDAT_BYTE } from '../agents/recommender/recommend.js';
import { isAudited } from '../lib/revision-gate.js';
import { grindPausad } from '../lib/grindpaus.js';
import { farVisaFynd } from '../lib/fyndratt.js';
import { kategoriNyckel, lasBeslut, byggBeslut, KATEGORI_TTL } from '../lib/kategoribeslut.js';
import { detectForensicFindings } from '../lib/forensics.js';
import { shadowReport } from '../lib/invoice-lines.js';
import { storeDatapoint } from '../lib/benchmark.js';
import { buildTelekomDatapoint } from '../lib/telekom-normalize.js';
import { BRANCHINDEX, INDUSTRY_SEGMENT_MAP, bucketForSize } from '../agents/recommender/branchindex.js';
import { getKv } from '../lib/kv.js';
import { getDb } from '../lib/db.js';
import { computeSecondarySaving } from '../lib/secondary-savings.js';
import { getEurSekRate, FALLBACK_RATE_EUR_SEK, getSekRate, FALLBACK_RATE_USD_SEK } from '../agents/recommender/pricing.js';
import { computeElRecommendation, NATAVGIFT_RE } from '../lib/el-recommendation.js';
import { contractClockFinding, avtalsklocka, avtalsRutt } from '../lib/contract-clock.js';
import { planeradePaminnelser } from '../lib/paminnelse.js';
import { fakturaLage } from '../lib/lagesregister.js';
import { LOFTEN, PRISBESKED } from '../lib/kundmeningar.js';
import { RATTSTORLEK_FALT } from '../lib/rattstorleksfynd.js';
import { checkSupplierFingerprint } from '../lib/supplier-fingerprints.js';
import { verifySanity, verifySeatCount } from '../lib/sanity-verifier.js';
import { storeAnalysis, storeTriaged, storeLeadFinding } from '../lib/invoice-store.js';
import { runIntegrityChecks } from '../lib/extraction-integrity.js';
import { ARVO_FEE_RATE, feeOf, netOf } from '../lib/fee.js';
import { computeHardwareAdjustment } from '../lib/hardware-installments.js';
import { saveIntegrityOverrides, flagNewSupplier } from '../lib/labeled-corrections.js';
import { upsertSupplier, recordSupplierPrice, recordContractTimeline } from '../lib/invoice-graph.js';
import { validateCategory, kategorikonflikt } from '../lib/category-validator.js';
import { validateSeatPrice, prisprovningensIndata } from '../lib/supplier-price-intel.js';
import { detectPriceAlert, getMarketIntelligence } from '../lib/price-alert.js';
import { verifySession } from '../lib/session.js';
import { arRumsnyckel } from '../lib/rumsnyckel.js';
import { kravSkickat } from '../lib/utskick.js';

const FROM_ALERT     = process.env.RESEND_FROM      ?? 'Arvo Flow <analys@arvoflow.se>';
const ALERT_TO       = process.env.ARVO_ALERT_EMAIL ?? 'team@arvoflow.se';

// P2.3 — Versionmetadata per analys
const PIPELINE_VERSION = '4.0';
const EXTRACT_MODEL    = 'claude-opus-4-8';
const CATEGORIZE_MODEL = 'claude-sonnet-4-6';
const RECOMMEND_MODEL  = 'claude-opus-4-8';
const PDF_CACHE_TTL         = 6 * 60 * 60;       // 6 h (GDPR-avvägning: kortare retain)
const GATE_WINDOW_TTL       = 30 * 24 * 60 * 60; // 30 dagar
// Grundarbeslut 2026-09-08: tio försök. Måste följa frontendens FREE_SUCCESSFUL — annars passerar
// kunden modalen och slår i DEN HÄR grinden i stället, med annan copy. Två grindar på samma tal är
// en halvfix som ser hel ut.
const FREE_SAVING_ANALYSES  = 10;                 // Alltid fria analyser med besparing
const SAVING_GATE_THRESHOLD = 25_000;             // Kr kumulativ nettobesparing
const PIPELINE_TIMEOUT_MS = 55_000;             // 5 s marginal mot Vercels 60 s hard kill
// Höjt 5 → 10 (2026-09-08) för att tio försök ska gå att ta i ETT svep. Utan den här raden hade
// besökaren fått fem i dag och fem i morgon — begäran uppfylld på pappret, inte i verkligheten.
// GLOBALTAKET (200/dygn) är orört och förblir det som skyddar plånboken.
const RATE_LIMIT_MAX        = 10;                 // Max analyser per IP och dygn, för den som inte är inloggad
// ── MITT EGET OMDÖME VAR FÖR KONSERVATIVT (2026-09-05) ────────────────────────────────────────
// När grundaren bad om e-postgrinden borttagen i 24 h för att «testa för fullt» behöll jag
// IP-taket och skrev att kostnadsskyddet stod kvar. Det lät disciplinerat och blockerade exakt
// det som efterfrågades: han slog i taket efter fem uppladdningar av samma faktura.
//
// Taket på fem finns för att en anonym besökare inte ska bränna budgeten. GLOBALTAKET (200/dygn,
// checkGlobalCap) är det som faktiskt skyddar plånboken, och det är ORÖRT. Under det uttalade
// testfönstret är IP-taket alltså en spärr utan skyddsvärde.
//
// Höjt, inte borttaget — och bundet till samma fönster som grindpausen, så det stänger sig självt
// (GP-03). Ingen ny tidsgräns att glömma.
const RATE_LIMIT_TEST       = 25;                 // under grindpausens fönster
const takPerDygn = () => (grindPausad() ? RATE_LIMIT_TEST : RATE_LIMIT_MAX);
const RATE_WINDOW_TTL       = 26 * 60 * 60;      // räknaren städas efter dygnet; det längsta svenska dygnet är 25 timmar
// Taken räknar svenska kalenderdygn, för beskedet säger «i morgon» (GK-11). Förut förlängde varje analys fönstret 24 timmar,
// och den som kom tillbaka nästa dag kunde få samma besked en gång till.
const dygn = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' });

// ── IP-baserad rate limiting ──────────────────────────────────────────────────
const WHITELISTED_IPS = new Set([
  '83.249.237.58',   // owner mobile
  '192.165.21.4',    // owner work laptop
  '94.191.136.154',  // owner
  '94.191.136.170',  // owner (dynamiskt — samma subnät)
]);

// ── FAIL-CLOSED (grundarbeslut 2026-08-06) ────────────────────────────────────
//
// Den här funktionen returnerade tidigare false — "inte begränsad", alltså SLÄPP IGENOM — i tre
// lägen: KV saknas, IP saknas, eller KV felar. Kommentaren löd "Non-fatal — låt analysen gå
// igenom om KV failar". Följden: spärren försvann exakt när den behövdes mest.
//
// /testa-faktura är PUBLIK och kräver ingen inloggning. Varje uppladdad PDF startar två
// Opus-anrop (extract + recommend). En KV-nedgång förvandlade alltså ett tak på 5 analyser/dygn
// till obegränsad Opus-förbrukning — med stor sannolikhet det som stängde av vårt API-konto.
//
// Samma sjukdom som resten av veckan: en vakt som tyst upphör när något den beror på fallerar.
// Kan vi inte RÄKNA får vi inte SLÄPPA IGENOM. Avvägningen är medveten: går KV ner blir den
// publika tratten otillgänglig en stund. Det kostar oss i dag ingenting mätbart — en öppen
// Opus-kran kostade oss redan ett avstängt konto.
//
// Returnerar null när allt är OK, annars en TERS orsakskod (för diagnos, regel 7).
async function checkRateLimit(kv, ip) {
  if (!kv) return 'kv-saknas';                    // kan inte räkna → släpper inte igenom
  if (!ip) return 'ip-saknas';                    // kan inte identifiera → släpper inte igenom
  if (WHITELISTED_IPS.has(ip)) return null;       // ägarens egna IP:n — men GLOBALTAKET gäller ändå
  const key = `ratelimit:ip:${dygn()}:${createHash('sha256').update(ip).digest('hex').slice(0, 24)}`;
  try {
    const count = (await kv.get(key)) ?? 0;
    if (count >= takPerDygn()) return 'ip-tak';
    await kv.set(key, count + 1, { ex: RATE_WINDOW_TTL });
  } catch (err) {
    console.error('[test-invoice] rate limit KV-fel — fail-closed:', err.message);
    return 'kv-fel';                              // ett fel får aldrig bli ett fribiljett
  }
  return null;
}

// ── GLOBALTAKET: andra nätet mot en skenande kran ─────────────────────────────
//
// Per-IP-taket skyddar mot EN besökare. Det skyddar inte mot många IP:n, en botnät-liknande
// skursvans, eller mot att vi själva råkar loopa via en whitelistad adress. Globaltaket är därför
// ett RUNAWAY-skydd, inte en kapacitetsgräns: det ska aldrig nås i normal drift, och när det nås
// har något gått sönder. Gäller ALLA — även whitelist och bypass-nyckel.
//
// Default 200 analyser/dygn = 400 Opus-anrop. Piloten (20 kunder som laddar upp en batch) ryms
// med marginal; en skenande loop gör det inte. Justeras med ANALYSIS_DAILY_CAP.
const GLOBAL_DAILY_CAP = Number(process.env.ANALYSIS_DAILY_CAP) || 200;

async function checkGlobalCap(kv) {
  if (!kv) return 'kv-saknas';                    // samma princip: kan inte räkna → nej
  const key = `ratelimit:global:${dygn()}`;
  try {
    const n = await kv.incr(key);
    if (n === 1) await kv.expire(key, 48 * 60 * 60);
    if (n > GLOBAL_DAILY_CAP) {
      console.error(`[test-invoice] GLOBALTAKET NÅTT: ${n} analyser i dag (tak ${GLOBAL_DAILY_CAP}) — kranen stängd`);
      return 'globaltak';
    }
  } catch (err) {
    console.error('[test-invoice] globaltak KV-fel — fail-closed:', err.message);
    return 'kv-fel';
  }
  return null;
}

// ── HMAC-tokenvalidering ──────────────────────────────────────────────────────
// Returnerar null om token är giltig, annars en TERS orsakskod (för diagnos — regel 7).
// Klockskew-tolerans: token-utfärdaren och validatorn är olika serverless-instanser i Vercels
// fleet; en utfärdar-klocka som ligger någon sekund före validatorns gjorde age<0 → falskt
// "Sessionen löpte ut". Vi tolererar ±2 min skew (oexploaterbart, dödar hela 401-klassen).
const TOKEN_SKEW_MS = 120_000;
function tokenRejectReason(token) {
  const secret = process.env.ARVO_HMAC_SECRET;
  if (!secret) return null;                              // dev-läge utan konfigurerad secret
  if (!token || typeof token !== 'string') return 'no-token';
  const parts = token.split('.');
  if (parts.length !== 3) return 'bad-format';
  const [ts, nonce, sig] = parts;
  const age = Date.now() - Number(ts);
  if (!Number.isFinite(age)) return 'bad-ts';
  if (age < -TOKEN_SKEW_MS) return 'future';            // utfärdar-klocka före validatorn
  if (age > 3_600_000 + TOKEN_SKEW_MS) return 'expired';
  const expected = createHmac('sha256', secret).update(`${ts}.${nonce}`).digest('hex');
  if (sig !== expected) return 'bad-sig';
  return null;
}

// ── E-postlagring (gate) ──────────────────────────────────────────────────────
async function storeGateEmail(email, fingerprint) {
  const db = getDb();
  if (!db) return;
  try {
    await db`
      CREATE TABLE IF NOT EXISTS gate_emails (
        id          SERIAL PRIMARY KEY,
        email       TEXT NOT NULL,
        fingerprint TEXT,
        created_at  TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (email, fingerprint)
      )
    `;
    await db`
      INSERT INTO gate_emails (email, fingerprint)
      VALUES (${email}, ${fingerprint})
      ON CONFLICT DO NOTHING
    `;
  } catch (err) {
    console.error('[gate] storeGateEmail error:', err.message);
  }
}

// ── Internt larm för review_queue ─────────────────────────────────────────────

function buildAlertHtml(extracted, reason) {
  const pct   = extracted.confidenceScore != null
    ? `${Math.round(extracted.confidenceScore * 100)} %` : '–';
  const total = extracted.amount != null
    ? extracted.amount.toLocaleString('sv-SE') + ' kr' : '–';
  const ts    = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Stockholm' });

  const rows = (extracted.lineItems ?? []).map((l) => `
    <tr>
      <td style="padding:8px 12px;border-bottom:1px solid #E8F0EC;font-size:13px;color:#1F2E2A;font-family:Arial,sans-serif">${l.description ?? ''}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #E8F0EC;font-size:13px;color:#1F2E2A;text-align:right;white-space:nowrap;font-family:Arial,sans-serif">${(l.amount ?? 0).toLocaleString('sv-SE')} kr</td>
      <td style="padding:8px 12px;border-bottom:1px solid #E8F0EC;font-size:11px;color:#5C6E68;font-family:Arial,sans-serif">${l.type ?? ''}</td>
    </tr>`).join('');

  const notesBlock = extracted.confidenceNotes ? `
  <tr><td style="padding:0 32px 20px">
    <div style="background:#F4DAD0;border-left:3px solid #9F3B22;padding:12px 16px;border-radius:0 6px 6px 0">
      <p style="margin:0;font-size:13px;color:#6B2516;font-family:Arial,sans-serif">${extracted.confidenceNotes}</p>
    </div>
  </td></tr>` : '';

  const itemsBlock = rows ? `
  <tr><td style="padding:0 32px 28px">
    <p style="margin:0 0 10px;font-size:10px;font-weight:700;color:#5C6E68;text-transform:uppercase;letter-spacing:.08em;font-family:Arial,sans-serif">Extraherade rader</p>
    <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #E8F0EC">
      <tr style="background:#F1F6F3">
        <th style="padding:8px 12px;text-align:left;font-size:10px;color:#5C6E68;font-weight:600;font-family:Arial,sans-serif">Beskrivning</th>
        <th style="padding:8px 12px;text-align:right;font-size:10px;color:#5C6E68;font-weight:600;font-family:Arial,sans-serif">Belopp</th>
        <th style="padding:8px 12px;text-align:left;font-size:10px;color:#5C6E68;font-weight:600;font-family:Arial,sans-serif">Typ</th>
      </tr>
      ${rows}
    </table>
  </td></tr>` : '';

  return `<!DOCTYPE html>
<html lang="sv">
<head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#F1F6F3">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#F1F6F3;padding:32px 16px">
<tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;overflow:hidden;max-width:600px;width:100%">

  <tr>
    <td style="background:#9F3B22;padding:22px 32px">
      <p style="margin:0 0 4px;font-size:10px;color:rgba(255,255,255,0.65);text-transform:uppercase;letter-spacing:.12em;font-family:Arial,sans-serif">Arvo intern — manuell granskning</p>
      <p style="margin:0;font-size:22px;font-weight:700;color:#fff;font-family:Arial,sans-serif">${extracted.supplier ?? 'Okänd leverantör'}</p>
    </td>
  </tr>

  <tr><td style="padding:24px 32px 20px">
    <table width="100%" cellpadding="0" cellspacing="0">
      <tr>
        <td style="width:33%;padding-right:16px">
          <p style="margin:0 0 4px;font-size:10px;color:#5C6E68;text-transform:uppercase;letter-spacing:.08em;font-family:Arial,sans-serif">Confidence</p>
          <p style="margin:0;font-size:26px;font-weight:700;color:#9F3B22;font-family:Arial,sans-serif">${pct}</p>
        </td>
        <td style="width:33%;padding:0 16px">
          <p style="margin:0 0 4px;font-size:10px;color:#5C6E68;text-transform:uppercase;letter-spacing:.08em;font-family:Arial,sans-serif">Fakturadatum</p>
          <p style="margin:0;font-size:16px;font-weight:600;color:#0E1A17;font-family:Arial,sans-serif">${extracted.date ?? '–'}</p>
        </td>
        <td style="width:33%;padding-left:16px">
          <p style="margin:0 0 4px;font-size:10px;color:#5C6E68;text-transform:uppercase;letter-spacing:.08em;font-family:Arial,sans-serif">Fakturerat (exkl. moms)</p>
          <p style="margin:0;font-size:16px;font-weight:600;color:#0E1A17;font-family:Arial,sans-serif">${total}</p>
        </td>
      </tr>
    </table>
  </td></tr>

  ${notesBlock}
  ${itemsBlock}

  <tr>
    <td style="border-top:1px solid #D5E2DC;padding:14px 32px;background:#F1F6F3">
      <p style="margin:0;font-size:11px;color:#5C6E68;font-family:Arial,sans-serif">Arvo Flow &nbsp;·&nbsp; ${ts}</p>
    </td>
  </tr>

</table>
</td></tr>
</table>
</body></html>`;
}

async function notifyReviewQueue(extracted, reason) {
  if (!process.env.RESEND_API_KEY) return;
  const pct = extracted.confidenceScore != null
    ? `${Math.round(extracted.confidenceScore * 100)} %` : '–';
  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    kravSkickat(await resend.emails.send({
      from:    FROM_ALERT,
      to:      ALERT_TO,
      subject: `[Review Queue] ${extracted.supplier ?? 'Okänd'} — confidence ${pct}`,
      html:    buildAlertHtml(extracted, reason),
    }));
  } catch (err) {
    console.error('[test-invoice] notifyReviewQueue failed:', err.message);
  }
}

// computeElRecommendation och NATAVGIFT_RE importeras från lib/el-recommendation.js

export const config = {
  maxDuration: 60,
};

const ALLOWED_INDUSTRIES = [
  'ehandel', 'tillverkning', 'it-tech', 'bygg',
  'hotell', 'konsult', 'transport', 'vard', 'ovrigt',
];
// 3 MB ger ~4 MB JSON-body efter base64 — håller sig under Vercel Hobbys 4.5 MB.
// Höj till 5 MB om du är på Pro och vill ta större fakturor.
const MAX_PDF_SIZE = 3 * 1024 * 1024;

// ── Saving gate ───────────────────────────────────────────────────────────────
// Returnerar true om kunden nått sin kvot (ska visas konverteringsmeddelande).
// Uppdaterar KV-räknarna om kvoten INTE är nådd.
// Räknar bara analyser med faktisk nettobesparing (netSaving > 0).
async function checkSavingGate(kv, { orgNumber, email, netSaving }) {
  if (!kv || !(netSaving > 0)) return false;

  const hashKey = (s) => createHash('sha256').update(s).digest('hex').slice(0, 32);
  const keys = [];
  if (orgNumber && typeof orgNumber === 'string') {
    keys.push(`savegate:org:${hashKey(orgNumber.replace(/\s/g, ''))}`);
  }
  const cleanEmail = typeof email === 'string' && email.includes('@')
    ? email.trim().toLowerCase() : null;
  if (cleanEmail) keys.push(`savegate:email:${hashKey(cleanEmail)}`);

  if (keys.length === 0) return false;

  try {
    // Kontrollera om antingen org eller email nått gränsen
    for (const key of keys) {
      const data = (await kv.get(key)) ?? { count: 0, total: 0 };
      if (data.count >= FREE_SAVING_ANALYSES && data.total >= SAVING_GATE_THRESHOLD) {
        return true;
      }
    }
    // Uppdatera räknarna
    for (const key of keys) {
      const data = (await kv.get(key)) ?? { count: 0, total: 0 };
      await kv.set(
        key,
        { count: data.count + 1, total: data.total + netSaving },
        { ex: GATE_WINDOW_TTL }
      );
    }
  } catch (err) {
    console.error('[savegate] error:', err.message);
    // Non-fatal — låt analysen gå igenom om KV failar
  }
  return false;
}

// ── EN MISSLYCKAD BOKFÖRING FÅR INTE VARA TYST (2026-08-15) ──────────────────────────────────
// Alla tretton storeTriaged-anrop hade `.catch(() => {})`. Avsikten var rätt — en faktura ska
// aldrig falla för att en logg-skrivning fallerar — men följden var att exakt det fel vi jagar
// blir osynligt: rummet visar nio av tio, kön säger `done`, och ingenstans finns ett spår av att
// skrivningen ens försöktes. Vi letade i timmar efter något som skulle ha stått i loggen.
// Nu sväljs felet fortfarande (svaret till kunden är oförändrat) men det SÄGS. Ett fel man kan
// läsa är en tillgång; ett fel som ingen skriver ner har man inte haft.
const bokforFel = (err) => console.error('[test-invoice] storeTriaged misslyckades:', err?.message ?? err);

function send(res, status, body) {
  if (res.headersSent) return; // guard mot dubbel-send vid timeout-race
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return send(res, 405, { error: 'Endast POST stöds' });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return send(res, 500, {
      error: 'Servern är inte konfigurerad — ANTHROPIC_API_KEY saknas',
    });
  }

  let body;
  try {
    body = req.body && typeof req.body === 'object' ? req.body : JSON.parse(req.body || '{}');
  } catch {
    return send(res, 400, { error: 'Ogiltig JSON i request body' });
  }

  const { pdfBase64, industry, employees, revenue, token, fingerprint, bypass, email } = body;
  // ── SEGMENTET ÄR ANTAGET, INTE OBSERVERAT (obduktionen 2026-08-21) ──────────────────────────
  // Mail-in-vägarna (api/inbound-email.mjs och api/cron/drain-ingest.mjs) skickar
  // `industry: 'ovrigt'` och `employees: 10` — inte för att det är sant, utan för att fälten
  // krävs. 'ovrigt' mappar till segmentet `byraer` och 10 anställda till bandet `small`, så VARJE
  // mail-in-faktura skulle skrivas till prisbokens cell `byraer · small` oavsett vem kunden är.
  // Cellen svämmar då över med bolag av alla storlekar och branscher, och dess p25/median blir
  // meningslös — men ser precis lika auktoritativ ut. Det är «ett tal som ser mätt ut utan att
  // vara det», i den enda tabell som bär den kollektiva sanningen.
  //
  // RÄTTELSE 2026-08-21: jag skrev först «0 av 48 lagrade auto-analyser kom den vägen, alltså är
  // skadan ännu inte skedd». Det talet var osant. Sonden frågade `fingerprint LIKE 'mail:%'`,
  // men lib/invoice-store.js HASHAR fingerprinten före lagring — kolumnen kan aldrig innehålla
  // prefixet, så frågan var dömd att svara noll oavsett verkligheten. Hur stor exponeringen är
  // vet jag alltså inte; kön visar 13 genomförda bulk-jobb (3 den 26 juni, 10 den 14 augusti).
  // Spärren nedan är rätt oavsett svaret — men den vilar på regel 3, inte på en mätning.
  // Flaggan är avsändarens ansvar, för bara avsändaren vet om talet är avläst.
  // Kunden påverkas inte: analysen körs, lagras i kundens egen liggare och besvaras som vanligt.
  // Det enda som uteblir är en rad i prisboken som ingen kan belägga (regel 3).
  const segmentOkant = body?.segmentOkant === true;

  if (!pdfBase64 || typeof pdfBase64 !== 'string') {
    return send(res, 400, { error: 'pdfBase64 är obligatoriskt' });
  }
  if (!ALLOWED_INDUSTRIES.includes(industry)) {
    return send(res, 400, {
      error: `Ogiltig industry. Tillåtna: ${ALLOWED_INDUSTRIES.join(', ')}`,
    });
  }
  const employeesNum = Number(employees);
  if (!Number.isFinite(employeesNum) || employeesNum < 1 || employeesNum > 5000) {
    return send(res, 400, { error: 'employees måste vara 1–5000' });
  }
  const revenueNum = revenue == null || revenue === '' ? null : Number(revenue);
  if (revenueNum != null && (!Number.isFinite(revenueNum) || revenueNum < 0)) {
    return send(res, 400, { error: 'revenue måste vara ett positivt tal eller null' });
  }

  let pdfBytes;
  try {
    pdfBytes = Buffer.from(pdfBase64, 'base64');
  } catch {
    return send(res, 400, { error: 'Kunde inte avkoda pdfBase64' });
  }
  if (pdfBytes.length === 0) {
    return send(res, 400, { error: 'PDF-bytes är tomma' });
  }
  if (pdfBytes.length > MAX_PDF_SIZE) {
    return send(res, 413, {
      error: `PDF är för stor (${(pdfBytes.length / 1024 / 1024).toFixed(1)} MB). Max: 3 MB`,
    });
  }
  if (pdfBytes.subarray(0, 4).toString() !== '%PDF') {
    return send(res, 400, {
      error: 'Filen verkar inte vara en PDF (saknar %PDF-header)',
    });
  }

  // ── Säkerhetslager ───────────────────────────────────────────────────────────
  const pdfHash  = createHash('sha256').update(pdfBytes).digest('hex');
  // v11: invaliderar v10 (priceSource-buggfixen ändrar savingRange ±12 %, källetikett
  // och listpris-domen för real-public-kategorier — v10-cachen bär de felaktiga)
  // v12 (2026-08-15): el-grenens två framgångsutgångar lagrar numera en rad i kundens liggare.
  // Svarsformen är oförändrad — men ett CACHAT svar hoppar över lagringen, så en kund som laddar
  // upp samma elfaktura igen hade fått samma tystnad som förut. Bumpen tvingar en riktig körning.
  // v15 (2026-09-05): forensiken ser nu «Leasing … (Månad 48 av 36)». Ordet «leasing» saknades i
  // AMORT_OVERPAID_RE, så ett slutbetalt leasingavtal gav noll fynd — 29 400 kr osynliga på en
  // verklig Dustin-faktura. Fixen ÄNDRAR RESULTATET för varje faktura med en leasingrad, alltså
  // måste versionen bumpas: annars serverar cachen det gamla, tomma svaret och fixen ser ut att
  // ha misslyckats. (Regel 7 — bumpa vid varje pipelineändring som påverkar resultat.)
  // v16 (2026-09-05): riktningskravet. En saas-productivity-analys utan räknad besparing får nu
  // kodskriven prosa i stället för modellens (Atea-kortet — se lflPrisgap i recommend.js). Utan
  // bump hade varje redan analyserad faktura fortsatt servera den falska meningen ur cachen.
  // v17 (2026-09-05): utgångskuvertet. Sexton svarsvägar bär nu leadFinding/forensicFindings som
  // de aldrig kunde bära förut (Dustin: 29 400 kr osynliga). Ett cachat v16-svar saknar fälten,
  // och ett svar utan fynd är omöjligt att skilja från en faktura utan fynd — därför ny version.
  // v18 (2026-09-05): fyndrätten rättad. categorization_conflict och fingerprint_mismatch är
  // ETIKETTSTRIDER, inte tvivel om radernas tal — de bär nu sitt fynd. Ett cachat v17-svar tiger
  // fortfarande, och tystnad är omöjlig att skilja från «ingen faktura hade ett fynd».
  // v19 (2026-09-05): fyndkortet ombyggt. Rubriktalet är nu det RETROAKTIVA kravet i stället för
  // årstakten, framåtblicken bär egen enhet, och fyndet daterar när avbetalningen var slutbetald.
  // Ett cachat v18-svar saknar `slutbetald` och `manadsbelopp` — kortet renderar då sin gamla,
  // kolliderande form, och en korrekt fix osynliggjord av en cache är omöjlig att skilja från en
  // trasig fix.
  // v20 (2026-09-06): fyndprosan lovar inte längre en bevakning vi inte byggt. Ett cachat
  // v19-svar bär den gamla meningen «Vi bevakar att den försvinner» — ett kundlöfte utan mekanik
  // som annars serveras vidare för varje redan analyserad faktura (regel 9).
  // v21 (2026-09-06): riktningen mäts per licensnivå. Ett cachat v20-svar kan bära meningen
  // «500 kr … 416,77 kr … alltså under» på en blandad licensmix — en kundsynlig motsägelse som
  // annars serveras vidare för varje redan analyserad faktura.
  // v22 (2026-09-06): absoluta påståenden skopas till den citerade nivån. Ett cachat v21-svar kan
  // bära «vi hittar inget publikt pris som är lägre än ert» BREDVID «era övriga nivåer ligger åt
  // andra hållet» — en självmotsägelse som annars serveras vidare på varje blandad licensmix.
  // v27 (2026-09-09): TRE resultatändringar som var för sig nådde produktion utan bump, och
  // felet upptäcktes av att live-sonden mätte NOLL: den fick tillbaka run 18:s dom med
  // `cached: true` två sekunder efter Ring 1-omläggningen, alltså ett svar från koden FÖRE fixen.
  //   · textlagret lever (4ea3a90 + 64852ae) — svaret bär nu `invoiceNumber` och radernas
  //     `antalKalla`. Ett cachat v26-svar saknar båda, och ett svar utan fakturanummer är omöjligt
  //     att skilja från en faktura som inte trycker sitt nummer.
  //   · valutakonverteringen (392849c) — `invoiceTotal`, `unitPrice` och öresfälten räknas nu om.
  //     Ett cachat v26-svar bär Googles per-licenspris som 11,50 kr i stället för 131,90.
  //   · Ring 1 dömer i ursprungsenheter (28ecd62) — routningen själv ändras: fyra av grundarens
  //     fakturor gick till review_queue på en motsägelse som var vår, inte fakturans.
  // Regel 7 säger detta, CV-14 skrev läxan i går, och jag gick i den ändå — fyra commits i rad.
  // ══ BUMPEN ÄR INTE LÄNGRE ETT MINNE (2026-09-10, oraklets spricka 5) ══════════════════════
  // Regel 7 säger «bumpa vid varje resultatändring». Jag glömde det FYRA GÅNGER PÅ EN DAG, och
  // en cachad dom från gårdagens kod nådde en mätning som såg ut som ett svar. CV-vakten fångar
  // det bara för kopplingar någon redan bokfört — den deklarerar själv att den inte kan gissa
  // framtiden. Och den generiska varianten mättes och förkastades: den hade fällt 24 av 36
  // backend-commits, varav 20 helt korrekta.
  //
  // Rätt fråga var aldrig «vilken commit ändrar ett resultat» utan **«varför kan en cache
  // överleva en deploy alls?»** Nyckeln bär nu deployens commit-SHA, som Vercel sätter i varje
  // körning. Då finns ingen mänsklig bump att glömma: en ny deploy ÄR en ny nyckel.
  //
  // Priset är mätt och litet: cacheträffar går förlorade över deploygränser. Med dagens takt
  // (elva produktionsdeployer det senaste dygnet) är den kostnaden mindre än EN kund som får
  // gårdagens dom serverad som färsk.
  //
  // `vN` står kvar och tas ALDRIG bort: utanför Vercel (lokalt, i tester, i sonder) saknas
  // SHA:n, och då är versionen det enda som skiljer generationerna. CV-01..17 vaktar den kvar.
  // `||`, inte `??` (2026-09-10, fientlig granskning): en env-variabel som finns men är TOM är
  // inte en sha, och `??` hade låtit '' passera → cachenyckeln blir densamma för varje deploy.
  // Ingen regression i dag (Vercel sätter antingen värdet eller ingenting), men skillnaden mellan
  // «osatt» och «tom» får aldrig avgöra om cachen kan servera ett gammalt svar.
  const deploySha = (process.env.VERCEL_GIT_COMMIT_SHA || 'lokal').slice(0, 8);
  // v28 (2026-09-22): `fortnoxRightsizing` → `saasFinanceRightsizing` i svarsobjektet. En cachad
  // v27-payload bär det GAMLA nyckelnamnet, och den nya kundytan läser det NYA — utan bumpen
  // hade rätt-storlekskortet tyst försvunnit för varje faktura som redan låg i KV. Ett tyst
  // tapp som ser ut som «kunden har inget att hämta» (regel 7: bumpa vid varje pipelineändring
  // som påverkar resultatet).
  // v29 (2026-09-23): tre rätt-storleksnycklar (m365/adobe/loneadmin) serialiseras för första
  // gången. En cachad v28-payload saknar dem — och då renderas inget kort, trots att motorn fann ett.
  // v30 (2026-09-23): avtalsklockan — `cancellationNoticeDays`/`monitoringDate` borta, `uppsagning` +
  // klockans läge och påminnelsedatum in. En v29-payload bär de gamla fälten och den gamla lögnen.
  // isBypass: hoppar över token-validering, PDF-cache, rate limit och saving gate.
  // Kräver ARVO_BYPASS_SECRET i miljön — ingen hårdkodad dev-sträng.
  const isBypass = !!(bypass && typeof bypass === 'string'
    && process.env.ARVO_BYPASS_SECRET
    && bypass === process.env.ARVO_BYPASS_SECRET);

  // ── E-POSTIDENTITETEN ÄR BEVISAD, ALDRIG UPPGIVEN (2026-09-24, andra blicken på rumsnyckeln) ──────
  // Förut lagrades `body.userEmail` rakt av. Webbläsaren skickade adressen ur localStorage, och vem
  // som helst kunde skicka vilken adress som helst: fakturan landade i den adressens e-postnycklade
  // rum (getAnalysesByEmail) och avtalspåminnelserna gick till den. Nu bär bara två vägar en adress:
  // den interna (mail-in och drainen, bevisad av ARVO_BYPASS_SECRET — adressen är avsändaren) och
  // en signerad session (lib/session.js). Allt annat lagras utan adress, i nyckelns eget rum.
  const bevisadEpost = isBypass
    ? (typeof body.userEmail === 'string' && body.userEmail.trim() ? body.userEmail : null)
    : (verifySession(body.session)?.email ?? null);

  // Svaret bär besökarens inloggning (avtalsklockan säger om vi kan mejla), och raden lagras i besökarens rum. Därför delas
  // cachen aldrig mellan två besökare: den som loggat in får en egen körning, med rätt text och en egen rad (GK-12).
  const vem = createHash('sha256').update(String(bevisadEpost ?? fingerprint ?? '')).digest('hex').slice(0, 16);
  const cacheKey = `pdf:result:v33:${deploySha}:${pdfHash}:e${employeesNum}:${vem}`;

  const clientIp = (req.headers['x-forwarded-for'] ?? req.socket?.remoteAddress ?? '').split(',')[0].trim();
  const isWhitelisted = WHITELISTED_IPS.has(clientIp);

  // ── GLOBALTAKET GÄLLER ALLA, FÖRE ALLT ANNAT ───────────────────────────────────────────────
  // Medvetet UTANFÖR isBypass-blocket: bypass-nyckeln hoppar över token, PDF-cache, rate limit
  // och saving gate — men den får inte hoppa över kostnadsspärren. En skenande loop med rätt
  // nyckel är fortfarande en skenande loop, och två Opus-anrop per varv kostar lika mycket
  // oavsett vem som startade dem. Runaway-skydd, aldrig en kapacitetsgräns.
  const capSkal = await checkGlobalCap(getKv());
  if (capSkal) {
    return send(res, 429, {
      error: capSkal === 'globaltak'
        ? 'Analysen är pausad för dygnet — vi har nått vårt eget säkerhetstak. Försök igen i morgon.'
        : 'Vi kan inte verifiera kvoten just nu. Det är vårt fel, inte ert — försök om en stund.',
      rateLimited: true,
      code: capSkal,
    });
  }

  if (!isBypass) {
    const _tokReason = tokenRejectReason(token);
    if (_tokReason) {
      console.log(`[test-invoice] 401 token avvisad: ${_tokReason}`);
      return send(res, 401, { error: 'Ogiltig session — ladda om sidan och försök igen.', code: _tokReason });
    }

    const kv = getKv();

    // ══ EN CACHETRÄFF FÅR INTE KOSTA EN KVOT (2026-09-05) ═══════════════════════════════════
    // Cacheläsningen låg EFTER rate-limitern, som RÄKNAR UPP kundens kvot. En kund som öppnade
    // samma faktura igen brände alltså en av sina fem dagliga analyser på noll AI-anrop — vi tog
    // betalt i kvot för arbete vi inte utförde. Felfamiljen på kvotnivå: ett tillstånd
    // («analys utförd») bokfört för något som inte hände.
    //
    // Läsningen ligger nu FÖRE räkningen. Token-kontrollen står kvar ovanför: ett cachat svar är
    // fortfarande ett svar, och auth flyttas inte.
    if (kv) {
      try {
        const cached = await kv.get(cacheKey);
        if (cached) {
          console.log('[cache] träff — kvoten röres inte, ingen AI kördes');
          // ⚠️ MIN EGEN REGRESSION (rättad 2026-09-06, Fables granskning). Triagerade svar
          // cachades ALDRIG förut, så en triagerad faktura bokfördes alltid. När `svara()` började
          // cacha dem fick nästa kund svaret men INGEN rad i sin liggare — bokföringsplikten
          // (14 aug) bruten av min egen cachefix. Ett obokfört beslut är för kunden omöjligt att
          // skilja från ett tapp.
          // Bara stoppade fakturor skrivs igen. Ett bundet avtal (`monitoring`) har redan sin rad med årskostnad och
          // slutdatum, och `storeTriaged` gjorde om den till en stoppad faktura vid andra uppladdningen (GK-17).
          if (cached.route && !['auto', 'monitoring'].includes(cached.route)) {
            storeTriaged({
              fingerprint, pdfHash,
              invoiceNumber: cached.extracted?.invoiceNumber ?? null,
              lineItems:     cached.extracted?.lineItems ?? null,
              supplier:      cached.extracted?.supplier ?? null,
              category:      cached.categorized?.category ?? null,
              route:         cached.route,
              reason:        cached.reason ?? null,
              userEmail:     bevisadEpost,
            }).catch(bokforFel);
            // Samma fynd som servas, aldrig en ny bedömning: `cached.leadFinding` är redan
            // filtrerat av fyndrätten i den körning som skapade svaret.
            storeLeadFinding({ fingerprint, pdfHash, leadFinding: cached.leadFinding }).catch(bokforFel);
          }
          return send(res, 200, { ...cached, cached: true });
        }
      } catch { /* non-fatal */ }
    }

    // IP-taket gäller den som inte är inloggad (GK-11).
    // Spärren efter tio analyser säger «Logga in för att fortsätta», så inloggningen måste gälla här också (GK-11).
    // Rummets egen uppladdning (api/kontor-ingest) har aldrig haft taket. Globaltaket ovan gäller alla.
    const rlSkal = bevisadEpost ? null : await checkRateLimit(kv, clientIp);
    if (rlSkal) {
      const kvProblem = rlSkal === 'kv-saknas' || rlSkal === 'kv-fel';
      console.log(`[test-invoice] 429 rate limit: ${rlSkal}`);
      return send(res, 429, {
        error: kvProblem
          // Ärligt: det är vårt fel, inte kundens. Vi säger aldrig "du har gjort för många" till
          // någon som inte har det (regel 3 — ett påstående om kunden kräver täckning).
          ? 'Vi kan inte verifiera er kvot just nu. Det är vårt fel, inte ert — försök om en stund.'
          : `Taket för i dag är nått här på sidan. Försök igen i morgon. ${LOFTEN.vidarebefordran.text}`,
        rateLimited: true,
        code: rlSkal,
        // Taket följer med svaret. «max 5/dag» stod hårdkodat i frontend medan backend ägde
        // talet — höjde vi taket ljög ytan för kunden om hens egen kvot. Två sanningar om samma
        // fråga, och den som visades var fel (regel 1).
        takPerDygn: kvProblem ? null : takPerDygn(),
      });
    }

    // Saving gate körs efter analysen — se checkSavingGate() nedan.
  }

  // Timeout-skydd: om Anthropic API hänger skickas ett kontrollerat JSON-svar
  // 5 s innan Vercel dödar funktionen med en kal 504-sida.
  const timeoutHandle = setTimeout(() => {
    send(res, 504, {
      ok:      false,
      error:   'Analysen tog för lång tid — försök igen om en stund.',
      timeout: true,
    });
  }, PIPELINE_TIMEOUT_MS);

  const timing = {};
  try {
    const t0 = Date.now();
    let fakturanummerSkal = null;
    // `let`, inte `const`: valutakonverteringen returnerar ett NYTT objekt i stället för att
    // mutera (rena funktioner är lättare att pröva), och då måste bindningen kunna peka om.
    let extracted = await extractInvoice({ pdfBytes });
    timing.extractMs = Date.now() - t0;

    // ── FAKTURANUMRET MÅSTE STÅ PÅ PAPPRET (grundarbeslut 2026-08-15) ────────────────────────
    // Numret pekar ut EXAKT ett dokument, så ekonomichefen kan slå upp rätt papper när vi säger
    // att vi inte prissatte en faktura. Det är också det farligaste fältet vi har: ett
    // hallucinerat nummer ser identiskt ut med ett avläst och bär precisionens auktoritet — en
    // kund som letar efter "Faktura 9923" och inte hittar den drar slutsatsen att vi har fel om
    // allt annat också.
    //
    // Därför prövas modellens påstående mot dokumentets TEXTLAGER: pdfjs läser tecknen
    // deterministiskt, utan modell och utan prompt. Ett genuint oberoende vittne — att låta en
    // modell kontrollera en modell vore att mäta med samma linjal två gånger (samma princip som
    // SR-07 och öres-stickprovet). Mätt före inkoppling: 72 av 72 bekräftade på riktiga fakturor,
    // noll fabrikat, och formgrinden fällde ändå en avhuggen läsning ("SEC-2026-05-").
    //
    // FAIL-CLOSED FÖR FÄLTET, FAIL-OPEN FÖR PIPELINEN: faller textutvinningen tappar vi numret,
    // aldrig analysen. En faktura ska aldrig gå förlorad för att en bekvämlighet inte gick att
    // bekräfta. Kostnad: ~15 ms per faktura efter modulens första laddning.
    //
    // ⚠️ TEXTLAGRET LÄSES INTE HÄR LÄNGRE (2026-09-08, fynd 4). `extractInvoice` behöver samma
    // tokens FÖRE sin egen härledning av `seatCount`, så parsen bor där och bärs ut. En andra
    // parse här hade varit två sanningar om samma dokument (FK-08) — och dessutom 15 ms extra.
    const _textlager = extracted.textlager ?? null;
    // Tokens läses inte här: korrigeringen bor i `aggregateLineItems`. De bärs ut på svaret
    // (icke-uppräkningsbart, FK-13) för den som behöver dem, och `null` betyder att textlagret
    // inte gick att läsa — aldrig samma sak som en tom lista (fynd 10).
    {
      const t = Date.now();
      const dom = verifieraFakturanummer(extracted.invoiceNumber, _textlager);
      // Skälet bärs i SVARET, inte bara i loggen. Vercel-loggen når varken sonderna eller jag, och
      // ett fail-closed fält som ALLTID failar ser identiskt ut med ett som fungerar — det var
      // hela poängen med FN-11. Kön bokför skälet (utfallFranSvar) och då blir det läsbart.
      fakturanummerSkal = dom.nummer ? null : (dom.skal ?? 'inget_pastaende');
      if (extracted.invoiceNumber && !dom.nummer) {
        // Varje avvisning SÄGS. En grind vars utfall aldrig räknas kan aldrig förbättras — och
        // stängs förr eller senare av, precis som smyghöjningsvakten 2026-07-20.
        console.log(`[fakturanummer] avvisat (${dom.skal})`);
      }
      extracted.invoiceNumber = dom.nummer;
      timing.fakturanummerMs = Date.now() - t;
    }

    // ── KVANTITETENS PROVENIENS (2026-09-08) ────────────────────────────────────────────────
    // Samma textlager, andra frågan. Grundarens faktura hade en TOM Antal-kolumn på
    // Premium-raden; maskinen lagrade `antal=10` = 2 102,90 ÷ 210,29. Modellen utförde
    // finansiell aritmetik (regel 2) och talet gick inte att skilja från ett avläst — och det
    // är just det talet som öppnar LFL-grinden och därmed bytesmålet, besparingen och avgiften.
    // Mätt: `quantity: null` ger LFL = null (fail-closed, ingen avgift — KV-06); det härledda talet
    // låser upp hela vägen. Märkningen KORRIGERAR aldrig ett antal, den bara namnger vad det är.
    {
      const rakning = markKvantiteter(extracted.lineItems, _textlager);
      const ejAvlasta = (rakning.harledd ?? 0) + (rakning.ovittnad ?? 0) + (rakning.ovittnesbar ?? 0);
      if (ejAvlasta > 0) {
        // Varje avvisning SÄGS — ett utfall som aldrig räknas går inte att förbättra.
        console.log('[kvantitetsvittne] ' + JSON.stringify(rakning));
      }
    }

    // ── DÄR PAPPRET TALAR ÄR PAPPRET SANNINGEN — OCH DET SÄGS FÖRE HÄRLEDNINGEN ─────────────
    // Kolumnläsaren (`lib/fakturakolumner.js`) återskapar fakturans tabell ur pdfjs koordinater
    // och LÄSER antalet ur Antal-kolumnen. Den satt HÄR fram till granskningen 8 sep — alltså
    // efter `extractInvoice()`, som härleder `seatCount` ur `l.quantity` inne i sig. Talet
    // räknades aldrig om, och i exakt de fall läsaren fyrade bar svaret två tal som inte gick
    // att addera (fynd 4). Loopen bor numera i `extractInvoice`, före `aggregateLineItems`, så
    // att ordningen är fixen och inte en efterhandsberäkning någon kan glömma.
    // ── FAKTURABALANSEN ÄR AVKOPPLAD (2026-09-08, andra blicken före merge) ─────────────────
    // Domen läste fakturans tryckta moms och slutsumma ur textlagret. Mätt mot verkliga PDF:er
    // falsklarmade den på 7 av 9 korrekta svenska fakturaformer: «Att betala EXKL. MOMS»
    // (Faktura_2/3.pdf) lästes som slutsumma, öresavrundningsrader, tre momssatser på samma
    // faktura, «varav moms», dubbla «Att betala» (påminnelse först), och rader i SEK mot en
    // total i USD. Värre: momsregexens uteslutning saknar «ex. moms», så en VALUTAKURS lästes
    // som momsbelopp (salesforce-enterprise.pdf → 10,40). Och över alla 75 fakturor kunde den
    // läsa båda talen på 5 (7 %) — en vakt som är tyst i 93 % av fallen och skriker fel i
    // resten är sämre än ingen. `lib/fakturabalans.js` står kvar som SPECIFIKATION med sina
    // mätvärden; den kopplas in när etikettläsningen är kolumnmedveten och mätt mot korpusen.
    // 3-kronorsglappet på grundarens faktura är ETT VERKLIGT FYND som fortfarande är öppet.
    console.log('[test-invoice] extracted:', JSON.stringify({
      supplier:        extracted.supplier,
      description:     extracted.description,
      billingPeriod:   extracted.billingPeriod,
      lineItems:       extracted.lineItems?.length,
      recurringAmount: extracted.recurringAmount,
      variableCharges: extracted.variableCharges,
      annualCost:      extracted.annualCost,
      confidenceScore: extracted.confidenceScore,
      outOfScope:      extracted.outOfScope,
    }));
    {
      const u = extracted.usage ?? {};
      // Opus 4.7: $15/MTok in, $75/MTok out, $18.75/MTok cache-write, $1.50/MTok cache-read
      const cost = (
        (u.input_tokens ?? 0) * 15 +
        (u.output_tokens ?? 0) * 75 +
        (u.cache_creation_input_tokens ?? 0) * 18.75 +
        (u.cache_read_input_tokens ?? 0) * 1.5
      ) / 1_000_000;
      console.log('[tokens] extract:', JSON.stringify({
        input: u.input_tokens,
        output: u.output_tokens,
        cache_write: u.cache_creation_input_tokens ?? 0,
        cache_read: u.cache_read_input_tokens ?? 0,
        cost_usd: cost.toFixed(4),
      }));
    }

    // Fas 2: deterministiska integritetskontroller post-extraction
    {
      const rawHeader = body.pdfRawHeader ?? '';
      const { result: fixed, overrides } = runIntegrityChecks(extracted, rawHeader);
      if (overrides.length > 0) {
        console.log('[integrity] overrides:', JSON.stringify(overrides));
        Object.assign(extracted, fixed);
        // Spara överrides som labeled corrections för träning (fire-and-forget)
        saveIntegrityOverrides(overrides, {
          category: null,
          supplier: extracted.supplier ?? null,
        }).catch(() => {});
      }
    }

    // ══ UTGÅNGSKUVERTET (2026-09-05, ur Dustin-fakturan) ═══════════════════════════════════
    //
    // Forensiken räknas HÄR, före varje triage-gren — inte inne i `recommend()`. Mätt före
    // ändringen: 16 av 19 svarsvägar returnerade innan recommend() ens anropades, så en faktura
    // som stoppades av en kategori-grind tog sitt fynd med sig i graven. Dustin-fakturan bar
    // 29 400 kr i slutbetald leasing och ett färdigskrivet kravbrev; kunden fick «kräver offert».
    //
    // Fyndet hör inte ihop med om vi kan PRISSÄTTA kategorin — det kommer ur kundens EGEN rad
    // (Zero Trust, inget marknadstal). Därför bor det i kuvertet, som varje utgång bär med sig.
    //
    // `svara()` nedan tvingar varje utgång att deklarera `tillitTillRader`. Det finns ingen
    // default: utgången är det enda stället som vet varför vi stannade, och ett utelämnat svar
    // ska smälla, aldrig tolkas som ett tyst nej.
    const _forensik = detectForensicFindings(extracted.lineItems, {
      billingPeriod: extracted.billingPeriod ?? null,
      supplier: extracted.supplier || null,
      // Fakturadatumet är det andra av två avlästa fält som gör datumpåståendet möjligt
      // («avbetalningen var slutbetald i september 2025»). Utan det hävdas ingen månad —
      // fail-closed på PÅSTÅENDET, aldrig på fyndet (FO-05).
      fakturadatum: extracted.date ?? null,
    });

    /**
     * Enda vägen ut med status 200. Fäster kuvertet på svaret och avgör, via ETT härlett
     * kriterium, om fyndet får följa med. Sviten (tests/utgangskrav.mjs) fäller varje
     * `send(res, 200, …)` som kringgår den — annars faller nästa fält på nästa nya utgång.
     */
    const svara = (kropp) => {
      // Deklarationen skrivs som ett fält i utgångens egen objektlitteral — bredvid `reason`,
      // där skälet står — och konsumeras här. Den når aldrig kunden.
      const { tillitTillRader, ...rest } = kropp;
      const { visa, skal } = farVisaFynd({ tillitTillRader, extracted });
      const lead = visa ? (_forensik[0] ?? null) : null;
      if (_forensik.length > 0 && !visa) {
        console.log(`[utgångskuvert] ${_forensik.length} fynd hålls tillbaka — skäl: ${skal}`);
      }
      // ── TRIAGERADE SVAR CACHAS OCKSÅ (2026-09-05) ────────────────────────────────────────
      // Cacheskrivningen låg bara på den lyckade vägen, långt nedanför varje triage-gren. Följden:
      // de MEST tvetydiga fakturorna — de som triageras — var de enda som aldrig fick ett snabbt,
      // stabilt svar, och varje omladdning kostade två modellanrop till. Utgångsförlusten, en
      // gång till, i cachen. `svara()` är enda utgången, alltså är det här enda stället den kan
      // stängas för alla grenar samtidigt.
      // LÄGESREGISTRET (2026-09-23): fakturans läge — diagnos, etikett, rubrik — räknas HÄR, ur svarets
      // egna fält, för varje utgång. Ytan och mejlen läser det; ingen räknar en egen poäng (LR-06).
      const lage = fakturaLage(rest, { rattstorlekFalt: RATTSTORLEK_FALT });
      const _svar = { ...rest, lage, leadFinding: lead, forensicFindings: visa ? _forensik : [], fyndSkal: skal };
      // Fyndet sparas DÄR BESLUTET FATTAS. `storeTriaged` körs före den här raden och vet inte om
      // farVisaFynd släppte fyndet igenom — hade den skrivit, hade tystade fynd återuppstått i
      // rummet. Fire-and-forget: rummets rad får aldrig fälla kundens svar.
      storeLeadFinding({ fingerprint, pdfHash, leadFinding: lead }).catch(bokforFel);
      const kvRef = getKv();   // `kv` ovan är scopad i !isBypass-blocket; getKv() är memoiserad
      if (kvRef && !isBypass && !isWhitelisted) {
        // Spärren hör till besökaren, inte till fakturan. Låg den i cachen fick kunden den tillbaka efter inloggningen (GK-08).
        const { gate: _sparr, gateType: _typ, ...attSpara } = _svar;
        kvRef.set(cacheKey, attSpara, { ex: PDF_CACHE_TTL }).catch(() => {});
      }
      return send(res, 200, {
        ...rest,
        lage,
        // Toppnivå, alltid samma adress: rutter utan `recommendation` (review_queue,
        // monitoring, unsupported) hade annars ingen plats att bära fyndet på, och en yta som
        // måste leta på två ställen hittar förr eller senare bara det ena.
        leadFinding:      lead,
        forensicFindings: visa ? _forensik : [],
        fyndSkal:         skal,
      });
    };

    // Active learning: okänd leverantör → flagga för proaktiv märkning (fire-and-forget)
    {
      const fp = checkSupplierFingerprint(extracted.supplier, extracted.supplier, null);
      if (!fp.matched && extracted.supplier) {
        flagNewSupplier({ supplier: extracted.supplier }).catch(() => {});
      }
    }

    // Guard: kreditnotor (negativt totalt fakturabelopp)
    if (extracted.amount < 0) {
      await storeTriaged({ fingerprint, pdfHash, invoiceNumber: extracted.invoiceNumber, lineItems: extracted.lineItems, supplier: extracted.supplier, category: extracted.category ?? null,
        route: 'unsupported', reason: 'credit_note', userEmail: bevisadEpost }).catch(bokforFel);
      return svara({
        // tillit: NEJ tills vidare. Motiveringen löd «forensiken filtrerar negativa rader ändå» —
        // men filtret (`amount <= 0`) sitter på RADEN, och en kreditnota listar ofta sina rader
        // POSITIVA med negativ total. Då kan «ni betalar för utrustning ni redan äger» visas på ett
        // dokument som betalar TILLBAKA. Jag har ingen verklig kreditnota att mäta mot, och när
        // mätningen saknas tiger vi hellre (UK-20a). Öppnas igen när en riktig kreditnota körts.
        tillitTillRader: false,
        ok: true, route: 'unsupported', reason: 'credit_note',
        extracted: { supplier: extracted.supplier, date: extracted.date },
        categorized: { category: 'uncategorized' },
        recommendation: { shouldSwitch: false, reasoning: '' },
        timing: { extractMs: timing.extractMs },
      });
    }

    // Guard: utländsk valuta
    // EUR → konverteras till SEK med live Riksbanken/ECB-kurs och fortsätter pipeline.
    // USD → SaaS-priser (Atlassian, Zoom, Slack) konverteras av recommend.js. Kategorier som
    //       träffar requiresVolumeData (cloud-infra) konverteras separat i det blocket nedan.
    // Övriga valutor → review_queue.
    // ── EN LISTA, INTE TVÅ (2026-09-09) ───────────────────────────────────────────────────
    // Här stod två handskrivna fältlistor, en per valuta, och båda var ofullständiga på olika
    // sätt. `invoiceTotal` konverterades ALDRIG — och Ring 1 jämför radsumman mot just den, så
    // fyra av grundarens 25 fakturor fälldes med kvoten 11,47 (EUR) respektive 10,42 (USD).
    // Öresfälten konverterades inte heller, och EUR-grenen glömde `unitPrice`: Googles faktura
    // gav kundens per-licenspris 11,50 kr i stället för 131,90 kr. Listan bor nu i
    // `lib/valutakonvertering.js` och VK-01 kräver att varje penningfält i schemat är klassat.
    if (extracted.currency === 'EUR' || extracted.currency === 'USD') {
      const kv = getKv();
      const arEur = extracted.currency === 'EUR';
      const fx = await (arEur ? getEurSekRate(kv) : getSekRate(kv)).catch(() => ({
        rate: arEur ? FALLBACK_RATE_EUR_SEK : FALLBACK_RATE_USD_SEK, source: 'fallback', date: null,
      }));
      const kurs = fx.rate ?? (arEur ? FALLBACK_RATE_EUR_SEK : FALLBACK_RATE_USD_SEK);
      const valuta = extracted.currency;
      extracted = konverteraTillSek(extracted, { rate: kurs, valuta, source: fx.source, date: fx.date });

      // ══ EN INAKTUELL KURS FÅR INTE BÄRA ETT BESPARINGSPÅSTÅENDE (2026-09-10) ═══════════════
      // Fakturan analyseras och visas som vanligt — kundens egna tal är kundens egna. Men det
      // enda vi SÄLJER på är skillnaden mot ett alternativ, och den skillnaden går genom kursen.
      // MÄTT på Microsoft-fakturan 9 sep: besparingen var 3 414 kr av 97 531 = **3,5 %**. Ett
      // kursfel på några procent är alltså lika stort som hela påståendet och kan vända dess
      // tecken. Att hävda en besparing genom en kurs vi inte kan datera är samma sorts fel som
      // en osourcad siffra i prisboken (regel 3) — och åt det håll som gynnar oss.
      //
      // Fail-closed på PÅSTÅENDET, fail-open på pipelinen: ingen faktura går förlorad (FX-15).
      const fxDom = fxFarskhet({ rate: kurs, source: fx.source, date: fx.date });
      extracted.fxFarskhet = fxDom.niva;
      extracted.fxAlderDygn = fxDom.alderDygn;
      if (fxDom.niva !== 'farsk') {
        extracted.prispastaendeSparrat = `fx_${fxDom.niva}`;
        console.warn(`[fx-grind] ${valuta}: ${fxDom.skal} — fakturan analyseras, men inget besparingspåstående görs`);
      }
      console.log(`[test-invoice] ${valuta}→SEK konvertering: rate=${kurs} source=${fx.source} datum=${fx.date ?? '(inget)'} farskhet=${fxDom.niva}`);
    } else if (extracted.currency && !['SEK'].includes(extracted.currency)) {
      notifyReviewQueue(extracted, `[Utländsk valuta] ${extracted.currency}`).catch(
        (err) => console.error('[test-invoice] notifyReviewQueue (currency) threw:', err.message)
      );
      await storeTriaged({ fingerprint, pdfHash, invoiceNumber: extracted.invoiceNumber, lineItems: extracted.lineItems, supplier: extracted.supplier, category: extracted.category ?? null,
        route: 'review_queue', reason: `foreign_currency:${extracted.currency}`, userEmail: bevisadEpost }).catch(bokforFel);
      return svara({
        // tillit: beloppen är kvar i främmande valuta på den här grenen — ett fynd i kronor vore fel enhet
        tillitTillRader: false,
        ok: true, route: 'review_queue', reason: 'foreign_currency',
        currency: extracted.currency,
        extracted: {
          supplier:        extracted.supplier,
          date:            extracted.date,
          amount:          extracted.amount,
          confidenceScore: extracted.confidenceScore,
        },
        timing: { extractMs: timing.extractMs },
      });
    }

    // ── BELOPPSVALIDERING ─────────────────────────────────────────────────────────
    // Orimligt stora belopp indikerar ett valutakonverteringsfel (t.ex. USD→SEK-steget
    // hoppades över och dollarbelopp passerade som kronor med 10× magnitud).
    // Felsäker routing till review_queue istället för att visa nonsens-rekommendation.
    {
      const _MAX_ANNUAL_SEK = 100_000_000; // 100 MSEK — övre rimlighetsgräns för svenska SME
      const _implausible = (extracted.annualCost ?? 0) > _MAX_ANNUAL_SEK
                        || (extracted.amount      ?? 0) > _MAX_ANNUAL_SEK;
      if (_implausible) {
        console.error(`[guard:belopp] Orimliga belopp — annualCost=${extracted.annualCost} amount=${extracted.amount} currency=${extracted.currency}`);
        notifyReviewQueue(extracted, `[Beloppsvalidering] Orimliga belopp (annualCost=${(extracted.annualCost ?? 0).toLocaleString('sv-SE')} kr) — troligt valutatransformationsfel`).catch(() => {});
        await storeTriaged({ fingerprint, pdfHash, invoiceNumber: extracted.invoiceNumber, lineItems: extracted.lineItems, supplier: extracted.supplier, category: extracted.category ?? null,
          route: 'review_queue', reason: 'implausible_amounts', userEmail: bevisadEpost }).catch(bokforFel);
        return svara({
          // tillit: vår egen rimlighetskontroll underkänner talen; ett fynd byggt på dem vore reservkortsfelet
          tillitTillRader: false,
          ok: true, route: 'review_queue', reason: 'implausible_amounts',
          extracted: {
            supplier:        extracted.supplier,
            date:            extracted.date,
            amount:          extracted.amount,
            confidenceScore: extracted.confidenceScore,
          },
          timing: { extractMs: timing.extractMs },
        });
      }
    }

    // Pre-routing fingerprint boost: kända leverantörer med confidence >= 0.70 ska aldrig
    // fastna på review_queue pga threshold. Telia-kombinationsfakturor (mobil + bredband)
    // har naturligt ~0.75 confidence men är korrekt extraherade — utan boost missar de 0.85.
    // Kategorin är inte känd ännu — vi boostar enbart baserat på leverantörsnamn.
    {
      const _preRoute = checkSupplierFingerprint(null, extracted.supplier, null);
      if (_preRoute.matched && (extracted.confidenceScore ?? 0) >= 0.70) {
        const boosted = Math.max(extracted.confidenceScore, CONFIDENCE_THRESHOLD);
        console.log(`[fingerprint:pre-route] ${_preRoute.key}: confidence ${extracted.confidenceScore?.toFixed(2)} → ${boosted}`);
        extracted.confidenceScore = boosted;
      }
    }

    // ── Ring 2: Seat count oracle (fire-and-forget) ───────────────────────────
    // Haiku läser PDF:en oberoende av Opus och verifierar antalet licenser/SIM-kort.
    // Ej blockerande — påverkar inte kundlatensen. Vid avvikelse: internt larm.
    if ((extracted.seatCount ?? 0) > 0) {
      verifySeatCount({
        seatCount:  extracted.seatCount,
        lineItems:  extracted.lineItems,
        pdfBase64:  pdfBytes.toString('base64'),
      }).then((seatResult) => {
        if (!seatResult.ok) {
          notifyReviewQueue(
            extracted,
            // «Opus=» var etiketten innan kolumnläsaren fanns. Talet kan numera komma ur
          // fakturans egen Antal-kolumn, och ett internlarm som namnger fel upphov skickar
          // granskaren åt fel håll — samma sjukdom som reservkortets påhittade skäl.
          `[Ring2 Seat Oracle] seatCount pipeline=${seatResult.opusCount} ≠ Haiku=${seatResult.oracleCount} (diff=${seatResult.diff})`,
          ).catch(() => {});
          console.error(`[ring2:seat-oracle] ALERT: pipeline=${seatResult.opusCount} haiku=${seatResult.oracleCount}`);
        }
      }).catch((err) => console.warn('[ring2:seat-oracle] fail-open:', err.message));
    }

    // ── Produktionslarm: billing period 'unknown' trots att datum extraherades ──
    // Datum > 400 dagar är ovanligt — kan indikera att AI blandade ihop avtalstid med fakturaperiod.
    if (extracted.billingPeriod === 'unknown' && extracted.billingPeriodStart) {
      notifyReviewQueue(
        extracted,
        `[BillingPeriod] Perioddatum extraherades (${extracted.billingPeriodStart} – ${extracted.billingPeriodEnd}) men ger billingPeriod=unknown — ovanligt lång period eller datumdrift?`,
      ).catch(() => {});
    }

    // Triage — review_queue eller unsupported avbryter pipeline
    const routing = routeExtraction(extracted);

    if (routing.route === 'review_queue') {
      // Fire-and-forget — skickar internt larm utan att blockera kundsvaret
      notifyReviewQueue(extracted, routing.reason).catch(
        (err) => console.error('[test-invoice] notifyReviewQueue threw:', err.message)
      );
      await storeTriaged({ fingerprint, pdfHash, invoiceNumber: extracted.invoiceNumber, lineItems: extracted.lineItems, supplier: extracted.supplier, category: extracted.category ?? null,
        route: 'review_queue', reason: routing.reason, userEmail: bevisadEpost }).catch(bokforFel);
      return svara({
        // tillit: routeExtraction DEKLARERAR själv, per skäl — den är det enda stället som vet
        // vilken av sina sex utgångar som fyrade. Här stod «skälet är inte känt på den här raden»,
        // och det var osant: `routing.reason` ligger i scope på raden ovanför. Jag skrev en
        // motivering utan att läsa det som fanns att läsa, och byggde sedan en vakt som kräver
        // att motiveringen FINNS, aldrig att den är sann (UK-13).
        tillitTillRader: routing.tillitTillRader ?? false,
        ok:     true,
        route:  'review_queue',
        reason: routing.reason,
        extracted: {
          supplier:        extracted.supplier,
          date:            extracted.date,
          amount:          extracted.amount,
          confidenceScore: extracted.confidenceScore,
          confidenceNotes: extracted.confidenceNotes,
          lineItems:       extracted.lineItems,
        },
        timing: { extractMs: timing.extractMs },
      });
    }

    if (routing.route === 'unsupported') {
      await storeTriaged({ fingerprint, pdfHash, invoiceNumber: extracted.invoiceNumber, lineItems: extracted.lineItems, supplier: extracted.supplier, category: extracted.category ?? null,
        route: 'unsupported', reason: routing.reason ?? 'out_of_scope', userEmail: bevisadEpost }).catch(bokforFel);
      return svara({
        // tillit: utanför analysräckvidden betyder att vi inte optimerar TJÄNSTEN; raderna är korrekt lästa
        tillitTillRader: true,
        ok:    true,
        route: 'unsupported',
        reason: routing.reason ?? 'out_of_scope',
        extracted: {
          supplier:   extracted.supplier,
          date:       extracted.date,
          outOfScope: true,
        },
        categorized:    { category: 'uncategorized' },
        recommendation: { shouldSwitch: false, reasoning: '' },
        timing: { extractMs: timing.extractMs },
      });
    }

    const t1 = Date.now();
    // ══ SAMMA DOKUMENT, SAMMA SVAR (2026-09-05) ═════════════════════════════════════════════
    // Grundaren fick tre olika kort på EXAKT samma PDF. Orsaken är mätt: Dustin har varken
    // deterministicMatch eller ett leverantörsfingeravtryck, så kategorin avgörs av tre
    // modellutdata i rad (Sonnets kategori, Haikus validering, Sonnets konfidens mot 0,8).
    // Beslutet binds därför till DOKUMENTET, inte till körningen. Se lib/kategoribeslut.js —
    // reproducerbart, aldrig «rätt»: ett stabilt fel går att mäta och rätta, ett slumpmässigt inte.
    const _katNyckel = kategoriNyckel(pdfHash);
    // Egen klienthämtning: `kv` deklareras inne i !isBypass-blocket långt ovanför och är INTE i
    // scope här. Att skriva `kv` gav `ReferenceError: kv is not defined` i produktion —
    // ett kast som inget test kunde se, eftersom hela sviten kör utan KV och utan handler.
    const _kv = getKv();
    let _fryst = null;
    if (_kv) {
      try { _fryst = lasBeslut(await _kv.get(_katNyckel)); }
      catch (err) { console.error('[kategoricache] läsning felade:', err.message); }
    }
    if (_fryst) console.log(`[kategoricache] träff — '${_fryst.categorized.category}' (fryst på dokumentet)`);


    const categorized = _fryst?.categorized ?? await categorize({
      supplier: extracted.supplier,
      amount: extracted.amount,
      date: extracted.date,
      account: extracted.account,
      description: extracted.description,
      recurring: extracted.recurring,
    });

    /**
     * Fryser beslutet på dokumentet. Anropas så snart validatorutfallet är känt — FÖRE de grenar
     * som returnerar, eftersom flera av dem gör det. Ett beslut som bara skrevs på den lyckade
     * vägen hade lämnat precis de TRIAGERADE fakturorna ostabila, och det är hela felet vi lagar:
     * utgångsförlusten, en gång till, i cachen.
     */
    const _frysBeslut = (validatorKategori) => {
      if (!_kv || _fryst) return;
      _kv.set(_katNyckel, byggBeslut(categorized, validatorKategori ?? null), { ex: KATEGORI_TTL })
        .catch((err) => console.error('[kategoricache] skrivning felade:', err.message));
    };

    timing.categorizeMs = Date.now() - t1;
    console.log('[test-invoice] categorized:', JSON.stringify({
      category: categorized.category,
      confidence: categorized.confidence,
      normalizedSupplier: categorized.normalizedSupplier,
    }));
    if (!_fryst) {
      const u = categorized.usage ?? {};
      // Haiku 4.5: $0.80/MTok in, $4/MTok out
      const cost = (
        (u.input_tokens ?? 0) * 0.8 +
        (u.output_tokens ?? 0) * 4 +
        (u.cache_creation_input_tokens ?? 0) * 1.0 +
        (u.cache_read_input_tokens ?? 0) * 0.08
      ) / 1_000_000;
      console.log('[tokens] categorize:', JSON.stringify({
        input: u.input_tokens,
        output: u.output_tokens,
        cache_write: u.cache_creation_input_tokens ?? 0,
        cache_read: u.cache_read_input_tokens ?? 0,
        cost_usd: cost.toFixed(4),
      }));
    }

    // ── LAGER 1: SUPPLIER FINGERPRINT VALIDATION ──────────────────────────────────
    // Kontrollerar att AI:ns kategori stämmer för kända leverantörer.
    // Vid mismatch → review_queue med intern alert. Vid match → confidence boostad.
    {
      const fp = checkSupplierFingerprint(
        categorized.normalizedSupplier,
        extracted.supplier,
        categorized.category,
      );
      if (fp.matched && !fp.categoryOk) {
        console.error(`[fingerprint] MISMATCH key=${fp.key} ai_category='${categorized.category}' expected=[${fp.expectedCategories.join(', ')}]`);
        notifyReviewQueue(extracted, `[Fingerprint] ${fp.key}: AI gav '${categorized.category}', förväntat [${fp.expectedCategories.join(', ')}]`).catch(() => {});
        // ⚠️ DEN HÄR UTGÅNGEN FRÖS ALDRIG SITT BESLUT (rättat 2026-09-06, Fables granskning).
        // Den returnerar 26 rader FÖRE första `_frysBeslut`, så en faktura kunde få mismatch ena
        // körningen och match nästa — tärningen kvar på exakt den gren KB-06 påstod var täckt.
        // Vakten räknade två anrop och var grön på ett fall den inte såg.
        // `null` är här det SANNA validatorsvaret: på den här vägen körs validatorn aldrig.
        _frysBeslut(null);
        await storeTriaged({ fingerprint, pdfHash, invoiceNumber: extracted.invoiceNumber, lineItems: extracted.lineItems, supplier: extracted.supplier, category: categorized.category ?? null,
          route: 'review_queue', reason: 'fingerprint_mismatch', userEmail: bevisadEpost }).catch(bokforFel);
        return svara({
          // tillit: JA, av samma skäl som categorization_conflict. Kontrollen jämför den KÄNDA
          // leverantörens förväntade kategorier mot AI:ns valda kategori — den säger ingenting om
          // radernas tal. BK-06/BK-07 handlar om att inte PÅSTÅ ETT SKÄL vi inte känner; att visa
          // ett fynd ur kundens egen rad är inget påstående om varför vi stannade.
          tillitTillRader: true,
          ok: true, route: 'review_queue', reason: 'fingerprint_mismatch',
          extracted: {
            supplier:        extracted.supplier,
            date:            extracted.date,
            amount:          extracted.amount,
            confidenceScore: extracted.confidenceScore,
          },
          timing: { extractMs: timing.extractMs, categorizeMs: timing.categorizeMs },
        });
      }
      if (fp.matched && fp.categoryOk) {
        const boosted = Math.max(categorized.confidence ?? 0, 0.95);
        console.log(`[fingerprint] MATCH key=${fp.key} category='${categorized.category}' confidence ${categorized.confidence?.toFixed(2)} → ${boosted}`);
        categorized.confidence = boosted;
      }
    }

    // ── P1.1: DUAL-MODEL KATEGORI-VALIDERING ─────────────────────────────────────
    // Kör bara för leverantörer som INTE matchades av fingerprint-databasen.
    // En andra oberoende Haiku-klassificering validerar att kategorin är rimlig.
    // Fail-open: timeout eller API-fel blockerar aldrig en korrekt analys.
    {
      const _fpCheck = checkSupplierFingerprint(categorized.normalizedSupplier, extracted.supplier, categorized.category);
      // Matchade leverantörer hoppar över validatorn — men kategorin kommer fortfarande ur en
      // modell och måste frysas ändå. Utan den här raden hade halva leverantörsregistret behållit
      // sin tärning, och vakten hade varit grön på ett fall den inte täckte.
      if (_fpCheck.matched) _frysBeslut(null);
      if (!_fpCheck.matched) {
        // Validatorn fryses MED kategorin. Att bara frysa kategorin hade gjort halva beslutet
        // stabilt: Haiku hade fortsatt rulla tärning, och konflikten kunnat uppstå och försvinna
        // mellan körningar trots att kategorin låg still — samma kort, olika rutt, igen.
        const _validation = _fryst
          ? { validatorCategory: _fryst.validatorKategori,
              conflict: kategorikonflikt(categorized.category, _fryst.validatorKategori) }
          : await validateCategory({
            supplier:         extracted.supplier,
            amount:           extracted.amount,
            lineItems:        extracted.lineItems,
            proposedCategory: categorized.category,
          });
        // Skrivs FÖRE grenarna nedan: flera av dem returnerar direkt, och ett beslut som bara
        // lagras på den lyckade vägen hade lämnat precis de triagerade fakturorna ostabila —
        // vilket är hela felet vi lagar. Utgångsförlusten, i cachen.
        _frysBeslut(_validation.validatorCategory);
        // #3-fix (2026-06-28): en validator-oenighet får ALDRIG veta över en GRANSKAD + konfident
        // primärkategori. En granskad kategori (molnvaxel, mobil, loneadmin…) har egen regressionssvit
        // + verifierat pris — revisionsgrinden litar på den. Validatorn är skyddsnät för OSÄKra/
        // overifierade fall, inte vetorätt över en trygg kategori. Annars stals prissättbara fakturor.
        // En KONFIDENT primärkategorisering (≥0,8) litar vi på även om kategorin är oreviderad —
        // en oreviderad kategori visar ändå bara talfritt offert-läge (revisionsgrinden skyddar siffrorna),
        // så en validator-oenighet ska aldrig stjäla en konfident faktura till Liggare 2. Lågt förtroende
        // (<0,8) → validatorn får fortfarande väcka review (där behövs skyddsnätet som mest).
        const _trustPrimary = (categorized.confidence ?? 0) >= 0.8;
        if (_validation.conflict && _trustPrimary) {
          console.log(`[P1.1:dual-model] oenighet IGNORERAD — primär '${categorized.category}' är granskad+konfident (validator='${_validation.validatorCategory}', conf=${categorized.confidence})`);
        } else if (_validation.conflict) {
          console.error(`[P1.1:dual-model] KONFLIKT: primär='${categorized.category}' validator='${_validation.validatorCategory}' supplier='${extracted.supplier}'`);
          notifyReviewQueue(extracted, `[P1.1 Dual-model] Kategorikonflikt: Sonnet='${categorized.category}', Haiku='${_validation.validatorCategory}' — manuell granskning krävs`).catch(() => {});
          timing.totalMs = Date.now() - t0;
          await storeTriaged({ fingerprint, pdfHash, invoiceNumber: extracted.invoiceNumber, lineItems: extracted.lineItems, supplier: extracted.supplier, category: categorized.category ?? null,
            route: 'review_queue', reason: 'categorization_conflict', userEmail: bevisadEpost }).catch(bokforFel);
          return svara({
            // tillit: JA. Konflikten är mellan Sonnets och Haikus KATEGORI — båda läste samma
            // rader och är oense om ETIKETTEN. Fyndet är kategoriagnostiskt per konstruktion
            // (lib/forensics.js), så en etikettstrid rör det inte.
            //
            // ⚠️ HÄR STOD `false`, och det var samma sammanblandning som buggen den här fixen
            // byggdes mot: `requiresVolumeData` blandade ihop «kan inte JÄMFÖRA» med «kan inte
            // LÄSA»; jag blandade ihop «vet inte VAD fakturan är» med «litar inte på TALEN».
            // Mätt i produktion 2026-09-05: Dustin-raden fick skäl categorization_conflict och
            // 29 400 kr tystades av min egen deklaration, en timme efter att jag diagnostiserat
            // felfamiljen. UK-11 låser fallet.
            tillitTillRader: true,
            ok: true, route: 'review_queue', reason: 'categorization_conflict',
            extracted: {
              supplier:        extracted.supplier,
              date:            extracted.date,
              amount:          extracted.amount,
              confidenceScore: extracted.confidenceScore,
            },
            timing,
          });
        }
      }
    }

    // ── P1.2: SUPPLIER PRICE INTELLIGENCE ────────────────────────────────────────
    // Prövar varje nivårad mot sin nivå i prisboken, och priset per plats mot mains tak på mains exakta
    // namn. Ett pris som inte kan vara ett listpris med påslag → troligt avläsningsfel → review_queue
    // (lib/supplier-price-intel.js).
    {
      const _priceCheck = validateSeatPrice(prisprovningensIndata(extracted, categorized));
      if (_priceCheck.anomaly) {
        console.error(`[P1.2:price-intel] ANOMALI: ${_priceCheck.detail}`);
        notifyReviewQueue(extracted, `[P1.2 Price Intel] ${_priceCheck.detail}`).catch(() => {});
        timing.totalMs = Date.now() - t0;
        await storeTriaged({ fingerprint, pdfHash, invoiceNumber: extracted.invoiceNumber, lineItems: extracted.lineItems, supplier: extracted.supplier, category: categorized.category ?? null,
          route: 'review_queue', reason: 'price_anomaly', userEmail: bevisadEpost }).catch(bokforFel);
        return svara({
          // tillit: priset självt är flaggat som avvikande — då är radernas tal inget underlag vi kan stå för
          tillitTillRader: false,
          ok: true, route: 'review_queue', reason: 'price_anomaly',
          extracted: {
            supplier:           extracted.supplier,
            date:               extracted.date,
            amount:             extracted.amount,
            confidenceScore:    extracted.confidenceScore,
            pricePerSeatMonthly: extracted.pricePerSeatMonthly,
          },
          timing,
        });
      }
    }

    // ── Deterministisk beräkning av addon- och primärkomponent-kostnader ────────
    // Sker efter kategorisering (category behövs) men före recommendation.
    // Ersätter AI-beräknade fält som returnerade null för ofta.
    const metrics = computeInvoiceMetrics(
      extracted.lineItems,
      categorized.category,
      extracted.potentialMixedCategories ?? false,
    );

    // ── Sekundär kategori-besparing (kombinerade fakturor) ───────────────────
    const metrics_with_mixed = { ...metrics, secondaryComponentMonthly: metrics.secondaryComponentMonthly };
    // ── VALUTASPÄRREN GÄLLER ÄVEN DEN SEKUNDÄRA KANALEN (2026-09-10, granskningens fynd 1) ──
    // Grinden i `recommend()` river primärpåståendet, men kundens `grossSaving` byggs här som
    // `primär + sekundär` — och rad ~1834 SÄTTER TILLBAKA `shouldSwitch = true` så snart den
    // sekundära är positiv. En FX-spärrad faktura hade alltså kunnat få tillbaka sitt byte via
    // sidokanalen, med ett tal räknat ur samma odaterbara kurs. OB-19:s form, en kanal bort.
    //
    // `metrics` kommer ur radposter som redan konverterats med kursen, så den sekundära
    // besparingen vilar på exakt samma tal som den primära. Den tystas därför med, och en spärrad
    // faktura kan inte längre bära något besparingspåstående alls (FX-16).
    //
    // PLANVALSGRINDEN, SAMMA FORM (2026-11-11): en faktura vars kategori har `bytesmalMotKategorigolv`
    // (i dag mobil) får inget bytespåstående i recommend(), och då får den inte tillbaka ett genom
    // sidokanalen. Sekundärvägen gav varje kombinerad mobilfaktura ett byte, en poäng och ett mål som
    // tappade mobilens tillägg (sjätte blicken, H1-3). Bredbandsdelen prissätts inte förrän den byggs
    // som egen del, och kunden får veta det (BREDBAND_EJ_PRISSATT i recommend.js). FV-A2.
    const planvalsKategori = BRANCHINDEX[categorized.category]?.bytesmalMotKategorigolv === true;
    const secondarySaving = (extracted.prispastaendeSparrat || planvalsKategori) ? null : computeSecondarySaving({
      metrics,
      category:                 categorized.category,
      potentialMixedCategories: extracted.potentialMixedCategories ?? false,
      industry,
      employees:                employeesNum,
    });

    // ── Smyghöjning-detektering: jämför mot kundens senaste analys ──────────────
    // Kärnan i Arvo Intelligence — proaktiv CFO som märker prisökningar innan kunden gör det.
    // Slår upp senaste auto-analyse med samma fingerprint+kategori i invoice_analyses.
    // Injiceras i rekommenderarens prompt som en stark kontextsignal.
    // Fail-open: query-fel stoppar aldrig pipelinen.
    let priceHistoryContext = null;
    // Historiken läses bara på en OGISSBAR nyckel eller internt (mail-in bär mail:<sha16(adress)>,
    // som vem som helst kan räkna ut ur en adress). Annars hade en uppladdning med offrets nyckel fått
    // tillbaka «er kostnad hos X har stigit med Y % (förra: Z kr/år)» — offrets tal (RN-07).
    if (fingerprint && (isBypass || arRumsnyckel(fingerprint)) && categorized.category !== 'el' && (extracted.annualCost ?? 0) > 0) {
      try {
        const _db = getDb();
        if (_db) {
          const _fpHash = createHash('sha256').update(String(fingerprint)).digest('hex').slice(0, 32);
          // Kräver samma normalized_supplier — utan detta jämförs kostnader
          // kors-leverantör om kunden bytt (t.ex. Telia → Tele2, samma kategori).
          const _prevRows = await _db`
            SELECT annual_cost, seat_count, created_at
            FROM invoice_analyses   -- liggare: kundvy
            -- ⚠️ STOD SOM «internt: dedup» TILL 2026-09-13, och skälet beskrev en annan mekanik än
            -- koden utför. Det HÄR är smyghöjningsdetekteringen, och raden blir en OBLIGATORISK
            -- kundmening i rekommenderarens prompt: «Vi noterade att er kostnad hos X stigit med
            -- Y % sedan vår senaste analys». En arkiverad faktura som underlag betyder att kunden
            -- får ett prispåstående mätt mot ett dokument hen fått veta är borttaget — och inte
            -- kan granska. Det är precis den lögn arkiveringsbeslutet stänger i fyra andra ytor.
            WHERE arkiverad_at       IS NULL
              AND fingerprint        = ${_fpHash}
              AND category           = ${categorized.category}
              AND normalized_supplier = ${categorized.normalizedSupplier ?? ''}
              AND route              = 'auto'
              AND annual_cost        > 0
              -- Bara fakturor som fanns innan den här filen först lästes. Varje inloggning ger en egen körning, så annars
              -- jämfördes en äldre faktura med en nyare, eller med sig själv (GK-20).
              AND created_at         < COALESCE((
                SELECT egen.created_at FROM invoice_analyses egen   -- liggare: internt: när samma fil först lästes
                WHERE egen.fingerprint = ${_fpHash} AND egen.pdf_hash = ${pdfHash}), NOW())
            ORDER BY created_at DESC
            LIMIT 1
          `;
          const _prev = _prevRows[0];
          if (_prev) {
            const _prevAnnual  = Number(_prev.annual_cost);
            const _currAnnual  = extracted.annualCost;
            // Per-säte-normalisering: totalkostnad kan stiga utan att priset/säte ökar,
            // t.ex. om bolaget anställt fler. Utan denna normalisering flaggas tillväxt
            // felaktigt som en smyghöjning.
            const _prevSeats   = Number(_prev.seat_count ?? 0);
            const _currSeats   = Number(extracted.seatCount ?? 0);
            const _usePerSeat  = _prevSeats > 0 && _currSeats > 0;
            const _prevBase    = _usePerSeat ? _prevAnnual / _prevSeats : _prevAnnual;
            const _currBase    = _usePerSeat ? _currAnnual / _currSeats : _currAnnual;
            const _deltaPct    = ((_currBase - _prevBase) / _prevBase) * 100;
            const _monthsSince = Math.max(1, Math.round(
              (Date.now() - new Date(_prev.created_at).getTime()) / (1000 * 60 * 60 * 24 * 30.5)
            ));
            if (Math.abs(_deltaPct) > 7) {
              priceHistoryContext = {
                prevAnnualCost:  _prevAnnual,
                deltaPct:        Math.round(_deltaPct * 10) / 10,
                monthsSince:     _monthsSince,
                isIncrease:      _deltaPct > 0,
                perSeatNorm:     _usePerSeat,
              };
              console.log(`[smyghöjning] category=${categorized.category} supplier=${categorized.normalizedSupplier} delta=${_deltaPct.toFixed(1)}% perSeat=${_usePerSeat} months=${_monthsSince}`);
            }
          }
        }
      } catch (_err) {
        console.warn('[smyghöjning] history query failed (non-fatal):', _err.message);
      }
    }

    // ── Avtalslås-detektering (körs före alla tidiga exits) ───────────────────
    // Hoppas över för licensePending-kategorier — vi kan inte byta ändå, så
    // "låst avtal" skulle vara vilseledande för t.ex. försäkringskunder.
    //
    // ⚠️ BESLUTET BOR I KLOCKAN (2026-09-23, systemöversynen). Här räknades förut en «lås-deadline»
    // från STARTdatum minus uppsägningstid, och en känd uppsägningstid ensam förklarade fönstret
    // passerat — kunden läste «Uppsägningstiden (30 dagar) har redan passerat» om ett avtal vars sista
    // dag låg 270 dagar bort, och hela analysmotorn hoppades över (mätt, AK-06). Nu avgör
    // `avtalsklocka` läget och `avtalsRutt` rutten: bevakas bara när kunden inte kan agera före slutet.
    const _klocka = avtalsklocka({ servicePeriodEnd: extracted.servicePeriodEnd, uppsagning: extracted.uppsagning });
    const _harEpost = typeof bevisadEpost === 'string' && bevisadEpost.trim() !== '';
    const _paminnelse = planeradePaminnelser(_klocka, { harEpost: _harEpost });

    if (!categorized.licensePending && categorized.category !== 'el' && avtalsRutt(_klocka)) {
      timing.totalMs = Date.now() - t0;
        // #1-fix (2026-06-28): en avtalsbevakad faktura ska SYNAS i kontoret (Liggare 1, "Avtalsbevakad"),
        // inte försvinna. Lagra som monitoring-rad med kontraktsklockan — annars tyst bortfall (regel 9).
        await storeAnalysis({
          fingerprint, pdfHash, extracted, categorized,
          recommendation: { shouldSwitch: false, reasoning: '' },
          route: 'monitoring', industry, employees: employeesNum,
          userEmail: bevisadEpost, seatCount: extracted.seatCount ?? null,
        }).catch((err) => console.error('[test-invoice] storeAnalysis (monitoring) failed:', err.message));
        return svara({
          // tillit: lyckad avläsning; vi bevakar bara kontraktsklockan
          tillitTillRader: true,
          ok:    true,
          route: 'monitoring',
          contractLocked:         true,
          servicePeriodEnd:       extracted.servicePeriodEnd,
          uppsagning:             extracted.uppsagning ?? null,
          contractClock:          contractClockFinding({
            servicePeriodEnd:       extracted.servicePeriodEnd,
            uppsagning:             extracted.uppsagning,
            supplier:               categorized.normalizedSupplier || extracted.supplier,
            paminnelse:             _paminnelse,
          }),
          extracted: {
            supplier:               extracted.supplier,
            amount:                 extracted.amount,
            annualCost:             extracted.annualCost,
            recurringAmount:        extracted.recurringAmount,
            variableCharges:        extracted.variableCharges,
            oneTimeFees:            extracted.oneTimeFees,
            date:                   extracted.date,
            recurring:              extracted.recurring,
            seatCount:              extracted.seatCount ?? null,
            servicePeriodStart:     extracted.servicePeriodStart,
            servicePeriodEnd:       extracted.servicePeriodEnd,
            cancellationFeeExplicit: extracted.cancellationFeeExplicit ?? null,
          },
          categorized: {
            category:           categorized.category,
            subType:            categorized.subType,
            normalizedSupplier: categorized.normalizedSupplier,
            confidence:         categorized.confidence,
            licensePending:     categorized.licensePending ?? false,
          },
          timing,
        });
    }

    // Proxy-skydd: kategorier där antal anställda inte är en giltig kostnadsdrivare
    // ska aldrig få en automatisk besparingsberäkning — det vore vilseledande.
    const catDef = BRANCHINDEX[categorized.category];
    if (catDef?.requiresVolumeData) {
      const reason = catDef.volumeDataNote ?? 'Kräver volymdata för korrekt analys';
      notifyReviewQueue(extracted, `[Volymdata] ${reason}`).catch(
        (err) => console.error('[test-invoice] notifyReviewQueue (volume) threw:', err.message)
      );

      // Spara kredit-fält i originalvaluta innan eventuell konvertering (visas med USD-etikett i UI).
      const creditBalance    = extracted.startupCreditBalance;
      const creditBurn       = extracted.startupCreditMonthlyBurn;
      const creditCurrency   = extracted.startupCreditCurrency;
      const creditExpiryDate = extracted.startupCreditExpiryDate ?? null;

      // USD-konvertering: requiresVolumeData-routen når aldrig recommend.js som normalt hanterar detta.
      // Cloud-fakturor med startup-krediter: annualCost = creditBurn × 12 är mer representativt
      // än recurringAmount × 12 (som bara fångar fast supportavgift, inte compute/lagring/DB).
      // ── TREDJE KOPIAN AV FÄLTLISTAN, hittad av VK-04 på dess första körning ───────────────
      // Den här grenen (requiresVolumeData/cloud) hade en EGEN uppräkning som saknade
      // `invoiceTotal`, `pricePerSeatMonthly`, radposterna OCH öresfälten. Jag såg den inte när
      // jag slog ihop EUR- och USD-blocken — vakten gjorde det. Kredit-logiken är den enda äkta
      // skillnaden och står kvar; fältlistan är gemensam.
      if (extracted.currency === 'USD') {
        const kv = getKv();
        const usdFx = await getSekRate(kv).catch(() => ({ rate: FALLBACK_RATE_USD_SEK, source: 'fallback', date: null }));
        const sekPerUsd = usdFx.rate ?? FALLBACK_RATE_USD_SEK;
        extracted = konverteraTillSek(extracted, { rate: sekPerUsd, valuta: 'USD', source: usdFx.source, date: usdFx.date });
        // Cloud-fakturor med startup-krediter: annualCost = creditBurn × 12 är mer representativt
        // än recurringAmount × 12 (som bara fångar fast supportavgift, inte compute/lagring/DB).
        // `creditBurn` sparades i USD FÖRE omräkningen, så kursen appliceras här.
        if (creditBurn > 0) extracted.annualCost = Math.round(creditBurn * 12 * sekPerUsd);
        console.log(`[test-invoice] USD→SEK (requiresVolumeData): rate=${sekPerUsd} source=${usdFx.source} creditBurn=${creditBurn}`);
      }

      // Beräkna runway som det LÄGSTA av burn-rate och hårt utgångsdatum.
      // Om krediterna förfaller innan pengarna hinner förbrukas → varna om oanvänt belopp.
      const burnRateMonths = (creditBalance > 0 && creditBurn > 0)
        ? creditBalance / creditBurn
        : null;
      let creditExpiryMonths = burnRateMonths != null ? Math.round(burnRateMonths) : null;
      let creditWillExpireUnused = false;
      let creditUnusedAmount = null;

      if (creditExpiryDate && creditBalance > 0 && creditBurn > 0) {
        const msToExpiry   = new Date(creditExpiryDate) - new Date();
        const monthsToExpiry = msToExpiry / (1000 * 60 * 60 * 24 * 30.44);
        if (monthsToExpiry < burnRateMonths) {
          creditExpiryMonths   = Math.round(monthsToExpiry);
          const consumed       = Math.round(creditBurn * monthsToExpiry);
          creditUnusedAmount   = Math.max(0, Math.round(creditBalance - consumed));
          creditWillExpireUnused = creditUnusedAmount > 0;
        }
      }

      await storeTriaged({ fingerprint, pdfHash, invoiceNumber: extracted.invoiceNumber, lineItems: extracted.lineItems, supplier: extracted.supplier, category: categorized.category ?? null,
        route: 'review_queue', reason: 'volume_data_required', userEmail: bevisadEpost }).catch(bokforFel);
      return svara({
        // tillit: vi kan inte PRISSÄTTA kategorin mot antal anställda — vi kan läsa kundens rader. Dustin-fallet
        tillitTillRader: true,
        ok:     true,
        route:  'review_queue',
        reason: 'volume_data_required',
        volumeDataNote: reason,
        creditExpiryMonths,
        creditExpiryDate,
        creditWillExpireUnused,
        creditUnusedAmount,
        startupCreditBalance:     creditBalance ?? null,
        startupCreditMonthlyBurn: creditBurn ?? null,
        startupCreditCurrency:    creditCurrency ?? null,
        extracted: {
          supplier:        extracted.supplier,
          date:            extracted.date,
          amount:          extracted.amount,
          annualCost:      extracted.annualCost,
          confidenceScore: extracted.confidenceScore,
          lineItems:       extracted.lineItems,
        },
        categorized: {
          category:           categorized.category,
          normalizedSupplier: categorized.normalizedSupplier,
        },
        timing: { extractMs: timing.extractMs, categorizeMs: timing.categorizeMs },
      });
    }

    // Ingen benchmark — kategori finns ej i branschindex. Skicka till review_queue
    // istället för att låta rekommenderaren hitta på siffror utan underlag.
    if (!catDef) {
      notifyReviewQueue(extracted, `[Ingen benchmark] Kategori '${categorized.category}' saknas i branschindex`).catch((e) =>
        console.error('[test-invoice] alert failed:', e.message)
      );
      await storeTriaged({ fingerprint, pdfHash, invoiceNumber: extracted.invoiceNumber, lineItems: extracted.lineItems, supplier: extracted.supplier, category: categorized.category ?? null,
        route: 'review_queue', reason: 'no_benchmark', userEmail: bevisadEpost }).catch(bokforFel);
      return svara({
        // tillit: kategorin saknas i branschindex; ingenting säger att avläsningen är fel
        tillitTillRader: true,
        ok:     true,
        route:  'review_queue',
        reason: 'no_benchmark',
        extracted: {
          supplier:        extracted.supplier,
          date:            extracted.date,
          amount:          extracted.amount,
          annualCost:      extracted.annualCost,
          recurringAmount: extracted.recurringAmount,
          variableCharges: extracted.variableCharges,
          oneTimeFees:     extracted.oneTimeFees,
          recurring:       extracted.recurring,
          confidenceScore: extracted.confidenceScore,
          lineItems:       extracted.lineItems,
        },
        categorized: { category: categorized.category, normalizedSupplier: categorized.normalizedSupplier },
        timing: { extractMs: timing.extractMs, categorizeMs: timing.categorizeMs },
      });
    }

    // El-specifik deterministisk rekommendation — hoppar över AI-rekommenderaren
    if (categorized.category === 'el') {
      // ── Nätfaktura-guard: distributionsfaktura från nätägare (ej förhandlingsbar) ──
      // Nätavgiften är ett reglerat geografiskt monopol — ingen elleverantör kan påverka den.
      // Returnera specifikt unsupported-svar istället för att köra el-analysen.
      if (extracted.elInvoiceType === 'natavgift') {
        // ── BOKFÖR BEDÖMNINGEN (2026-08-14, efter Ellevio-fyndet) ───────────────────────────
        // Den här grinden var den ENDA av tio triage-utgångar som svarade ok:true utan att
        // skriva en rad. Följden syntes först i skarpt läge: en kund skickade tio fakturor,
        // fick nio i rummet, och den tionde försvann utan förklaring — trots att vi gjort det
        // vassaste draget i hela bunten och konstaterat att nätavgiften är ett reglerat
        // monopol ingen kan sänka. Beslutet var rätt; bokföringen saknades, och ett beslut
        // som inte bokförs är för kunden omöjligt att skilja från ett tapp.
        // Maskinvakt: tests/triage-bokforing.mjs kräver att VARJE triage-utgång skriver först.
        await storeTriaged({ fingerprint, pdfHash, invoiceNumber: extracted.invoiceNumber, lineItems: extracted.lineItems, supplier: extracted.supplier,
          category: categorized.category ?? null, route: 'unsupported', reason: 'natavgift',
          userEmail: bevisadEpost }).catch(bokforFel);
        timing.totalMs = Date.now() - t0;
        return svara({
          // tillit: nätavgift är ett reglerat monopol — rätt beslut att inte prissätta, raderna är korrekt lästa
          tillitTillRader: true,
          ok:     true,
          route:  'unsupported',
          reason: 'natavgift',
          extracted: {
            supplier: extracted.supplier,
            date:     extracted.date,
            amount:   extracted.amount,
          },
          categorized: {
            category:           categorized.category,
            normalizedSupplier: categorized.normalizedSupplier,
          },
          timing,
        });
      }

      // ── Fastprisavtal-lås: bundet elavtal med framtida slutdatum ─────────────
      // Fastprisavtal kan inte sägas upp i förtid — kunden är låst oavsett
      // uppsägningstid. Visa potentiell besparing men erbjud ej omedelbart byte.
      if (extracted.elContractType === 'fixed' && extracted.servicePeriodEnd) {
        const elEnd = new Date(extracted.servicePeriodEnd);
        if (elEnd > new Date()) {
          const elRec = computeElRecommendation(extracted, industry);
          const potentialSaving = elRec ? Math.max(0, elRec.grossSaving) : null;
          // ── BOKFÖR ÄVEN FRAMGÅNGEN (2026-08-15) ────────────────────────────────────────
          // Bokföringsplikten skrevs efter Ellevio-fallet och stängde tio TRIAGE-utgångar.
          // Den ställde aldrig frågan om FRAMGÅNGSutgångarna — och el-grenens två låg öppna:
          // den här (bundet fastprisavtal) och auto-utgången nedan. Ett bundet elavtal är
          // precis den rad kunden vill se i rummet: "vi vet att ni är låsta, och vi vet till
          // när". Utan raden ser det ut som att fakturan försvann.
          await storeAnalysis({
            fingerprint, pdfHash, extracted, categorized,
            recommendation: { shouldSwitch: false, reasoning: '' },
            route: 'monitoring', industry, employees: employeesNum,
            userEmail: bevisadEpost, seatCount: extracted.seatCount ?? null,
          }).catch((err) => console.error('[test-invoice] storeAnalysis (el fastpris) failed:', err.message));
          timing.totalMs = Date.now() - t0;
          return svara({
            // tillit: lyckad avläsning av ett fastprisavtal; vi bevakar klockan
            tillitTillRader: true,
            ok: true, route: 'monitoring',
            contractLocked:         true,
            contractType:           'fixed_price',
            servicePeriodEnd:       extracted.servicePeriodEnd,
            // Klockan i fastprisläget: bundet till slutet, inget uppsägningsfönster — och därför
            // inget påminnelsedatum som kortet kan lova (lib/paminnelse.js ger inga för läget).
            contractClock:          contractClockFinding({
              servicePeriodEnd: extracted.servicePeriodEnd, fastpris: true,
              supplier: categorized.normalizedSupplier || extracted.supplier,
              paminnelse: planeradePaminnelser(avtalsklocka({ servicePeriodEnd: extracted.servicePeriodEnd, fastpris: true }), { harEpost: _harEpost }),
            }),
            potentialAnnualSaving:  potentialSaving,
            potentialSavingNote: elRec && potentialSaving > 0
              ? `Ert avtalspris: ${elRec.energiPerKwhGross.toFixed(2)} kr/kWh (jämförs mot marknadsindex exkl. energiskatt). Marknadens spotprisavtal i ${elRec.omrade} under ${elRec.season}: ca ${elRec.benchmarkKwh.toFixed(2)} kr/kWh. Potentiell nettobesparing när avtalet löper ut: ${Math.round(potentialSaving * 0.80).toLocaleString('sv-SE')} kr ${PRISBESKED.nettoPeriod}.`
              : null,
            extracted: {
              supplier:                extracted.supplier,
              amount:                  extracted.amount,
              annualCost:              elRec ? elRec.currentAnnualGross : extracted.annualCost,
              recurringAmount:         extracted.recurringAmount,
              date:                    extracted.date,
              lineItems:               extracted.lineItems,
              confidenceScore:         extracted.confidenceScore,
              elKwh:                   extracted.elKwh,
              elBillingMonth:          extracted.elBillingMonth,
              elOmrade:                elRec?.omrade ?? extracted.elOmrade,
              servicePeriodEnd:        extracted.servicePeriodEnd,
              cancellationFeeExplicit: extracted.cancellationFeeExplicit ?? null,
            },
            categorized: {
              category:           categorized.category,
              subType:            categorized.subType,
              normalizedSupplier: categorized.normalizedSupplier,
              confidence:         categorized.confidence,
            },
            recommendation: {
              shouldSwitch:        potentialSaving > 0,
              suggestedAnnualCost: elRec ? elRec.benchmarkAnnual : null,
              grossSaving:         potentialSaving,
              arvoFee:             potentialSaving ? feeOf(potentialSaving) : null,
              netSaving:           potentialSaving ? netOf(potentialSaving) : null,
            },
            timing: { extractMs: timing.extractMs, categorizeMs: timing.categorizeMs },
          });
        }
      }

      const elRec = computeElRecommendation(extracted, industry);
      if (!elRec) {
        // Samma klass som nätavgiften: elfakturan lästes, men underlaget räckte inte till en
        // rekommendation. Kunden ska se att vi tittat och varför vi tiger — inte en lucka.
        await storeTriaged({ fingerprint, pdfHash, invoiceNumber: extracted.invoiceNumber, lineItems: extracted.lineItems, supplier: extracted.supplier,
          category: categorized.category ?? null, route: 'review_queue', reason: 'el_data_missing',
          userEmail: bevisadEpost }).catch(bokforFel);
        return svara({
          // tillit: elfälten gick inte att läsa; kom extraktionen till korta på ETT fält litar vi inte på de andra
          tillitTillRader: false,
          ok: true, route: 'review_queue', reason: 'el_data_missing',
          extracted: {
            supplier: extracted.supplier, date: extracted.date,
            amount: extracted.amount, confidenceScore: extracted.confidenceScore,
            lineItems: extracted.lineItems,
          },
          categorized: {
            category: categorized.category,
            normalizedSupplier: categorized.normalizedSupplier,
          },
          timing: { extractMs: timing.extractMs, categorizeMs: timing.categorizeMs },
        });
      }
      timing.recommendMs = 0;
      timing.totalMs = Date.now() - t0;

      storeDatapoint({
        category: 'el', supplier: categorized.normalizedSupplier,
        annualCost: elRec.currentAnnualGross, industry, employees: employeesNum,
        segmentOkant, pdfHash,
        // OBLIGATORISK: testidentitetsgrinden i storeDatapoint kan inte fråga utan den (2026-09-11).
        userEmail: bevisadEpost ?? null,
      }).catch((err) => console.error('[test-invoice] storeDatapoint failed:', err.message));

      const { arvoFee, netSaving } = elRec;

      // ── DEN ALLVARLIGASTE LUCKAN AV ALLA (2026-08-15) ──────────────────────────────────
      // Den här grenen är en FULLSTÄNDIG, lyckad el-analys — och den skrev en anonym
      // datapunkt till branschpoolen (storeDatapoint ovan) utan att skriva en enda rad i
      // KUNDENS egen liggare. Vi lärde alltså av kundens faktura och gav ingenting tillbaka:
      // den syntes varken i innehavet, i scoren eller i räknarna. El är dessutom Nivå 1 —
      // kategorin vi lovar att faktiskt GENOMFÖRA bytet i (Switch-doktrinen). Att just den
      // aldrig landade i rummet är löftet utan mekanik i sin renaste form (regel 9).
      await storeAnalysis({
        fingerprint: typeof fingerprint === 'string' ? fingerprint : null,
        pdfHash, extracted, categorized,
        recommendation: {
          shouldSwitch: elRec.shouldSwitch ?? (netSaving > 0),
          reasoning: '',
          grossSaving: elRec.grossSaving,
          netSaving,
        },
        route: 'auto', industry, employees: employeesNum,
        userEmail: typeof bevisadEpost === 'string' ? bevisadEpost.trim().toLowerCase() : null,
        seatCount: extracted.seatCount ?? null,
      }).catch((err) => console.error('[test-invoice] storeAnalysis (el auto) failed:', err.message));

      return svara({
        // tillit: fullständig, lyckad elanalys — fynden ska följa med
        tillitTillRader: true,
        ok: true, route: 'auto',
        extracted: {
          supplier:             extracted.supplier,
          amount:               extracted.amount,
          recurringAmount:      extracted.recurringAmount,
          variableCharges:      extracted.variableCharges,
          oneTimeFees:          extracted.oneTimeFees,
          annualCost:           elRec.currentAnnualGross,
          date:                 extracted.date,
          description:          extracted.description,
          billingPeriod:        extracted.billingPeriod,
          lineItems:            extracted.lineItems,
          recurring:            extracted.recurring,
          confidenceScore:      extracted.confidenceScore,
          notes:                extracted.notes,
          seatCount:            null,
          elKwh:                extracted.elKwh,
          elBillingMonth:       extracted.elBillingMonth,
          elOmrade:             elRec.omrade,
          elAnnualKwhEstimated: elRec.annualKwh,
          elUncertaintyNote:    elRec.uncertaintyNote,
          elSkatterKr:          extracted.elSkatterKr,
          elNatavgiftAnnual:    elRec.elNatavgiftAnnual > 0 ? elRec.elNatavgiftAnnual : null,
        },
        categorized: {
          category:           categorized.category,
          subType:            categorized.subType,
          normalizedSupplier: categorized.normalizedSupplier,
          confidence:         categorized.confidence,
          reasoning:          categorized.reasoning,
          licensePending:     categorized.licensePending,
        },
        recommendation: {
          shouldSwitch:        elRec.shouldSwitch,
          suggestedSupplier:   null,
          suggestedAnnualCost: elRec.suggestedAnnualCost,
          grossSaving:         elRec.grossSaving,
          arvoFee,
          netSaving,
          confidence:          0.72,
          reasoning:           elRec.reasoning,
          switchSteps:         elRec.shouldSwitch ? [
            // Bytesrälsen är mode:stub (bibeln, Switch-doktrinen): Arvo FÖRBEREDER, kunden signerar.
            // Här stod «offerter … med Arvo-volymrabatt» (ett eget pris — neutralitetsmoaten) och
            // «Arvo sköter hela bytet» (ett verkställt byte som ingen kod utför). KM-05.
            'Arvo läser ert nuvarande elavtal och uppsägningstid',
            LOFTEN.bytesunderlag.text,
          ] : [],
          licenseOverage:  null,
          overageSavings:  null,
          monitoringNote:  elRec.monitoringNote ?? null,
        },
        timing,
      });
    }

    // Pre-compute like-for-like target so recommend() can give the AI correct
    // pricing context before generating reasoning (price gap, not tier change).
    //
    // ── DEN MÖRKA LÅSNINGEN, RÄTTAD 2026-08-12 (regel 1 + Verifieringsplikten p.5) ──────────────
    // Här låg en LOKAL KOPIA av like-for-like-matten med egen tier-regex. Kopian räknade rätt
    // TOTAL men byggde ett fattigare objekt: { suggestedAnnualCost, dominantTierKey } — utan
    // tierLines. Två konsekvenser, båda osynliga i sviten:
    //   1. Attribueringslåset (buildLikeForLikeReasoning) returnerar null utan tierLines. Det har
    //      alltså ALDRIG fyrat i produktion sedan det byggdes — AI:ns egen text nådde varje kund,
    //      vilket är exakt 683-felklassen bibeln förklarat stängd.
    //   2. Promptblocket "LIKE-FOR-LIKE PRISSÄTTNING — ANVÄND EXAKT DESSA TAL" itererar över
    //      tierLines och renderades tomt: AI:n beordrades hämta varje siffra ordagrant ur en tom
    //      lista, och förbjöds räkna egna. Ett omöjligt uppdrag besvaras med en gissning.
    // Sviten låste `computeLikeForLikeSaasTarget` med 1 276 gröna tester — en funktion produktionen
    // aldrig anropade. Mekanismen var bevisad, signalen rörde sig aldrig. Samma sjukdom som
    // villkorsvakten. Mätt och bevisat av scripts/probe-lfl-produktionsvag.mjs.
    // Kopian är borta. Produktionen kör nu samma funktion som sviten låser — och därmed också
    // dess prorata-korrigering (CR-88412) och per-tier-avrundning, som kopian saknade.
    let _lflTarget = null;
    if (categorized.category === 'saas-productivity') {
      _lflTarget = computeLikeForLikeSaasTarget(
        extracted.lineItems ?? [],
        BRANCHINDEX['saas-productivity']?.licenseTierBenchmarks ?? {},
        extracted.annualCost,
      );
    }

    const t2 = Date.now();
    // Valutagrinden avgörs INNE i recommend(): bytesmålets namn och tal ägs där (RD-08).
    const recommendation = await recommend({
      fxSparr: extracted.prispastaendeSparrat ?? null,
      // EN beräkning per faktura (regel 1): kuvertet räknades före triage-grenarna, och
      // recommend() får den i stället för att räkna om samma rader en andra gång. Två
      // beräkningar av samma sak i produktionsvägen är LFL-felets form.
      forensik: _forensik,
      customer: { industry, employees: employeesNum, revenue: revenueNum },
      invoice: {
        amount:              extracted.amount,
        annualCost:          extracted.annualCost,
        recurringAmount:     extracted.recurringAmount,
        variableCharges:     extracted.variableCharges,
        seatCount:           extracted.seatCount ?? null,
        mobileAddonMonthly:          metrics.mobileAddonMonthly,
        broadbandAddonMonthly:       metrics.broadbandAddonMonthly,
        primaryComponentMonthly:     metrics.primaryComponentMonthly,
        secondaryComponentMonthly:   metrics.secondaryComponentMonthly,
        secondaryConnectionSpeedMbit: metrics.secondaryConnectionSpeedMbit,
        secondarySeatCount:          metrics.secondarySeatCount,
        secondarySaving,
        potentialMixedCategories:    extracted.potentialMixedCategories ?? false,
        connectionSpeedMbit: extracted.connectionSpeedMbit ?? null,
        licenseType:         extracted.licenseType ?? null,
        billingCycleType:    extracted.billingCycleType ?? null,
        pricePerSeatMonthly: extracted.pricePerSeatMonthly ?? null,
        saasProductFamily:    extracted.saasProductFamily ?? null,
        saasIncludedFeatures: extracted.saasIncludedFeatures ?? null,
        description:          extracted.description ?? null,
        lineItems:            extracted.lineItems ?? null,
        likeForLikeTarget:    _lflTarget,
        // Observationerna som avstämningsgrinden lever på. Skickas orörda vidare — normalisering
        // eller default här hade uppfunnit just det grinden finns för att kräva.
        currency:             extracted.currency ?? null,
        momsbas:              extracted.momsbas ?? null,
        billingPeriod:        extracted.billingPeriod ?? null,
        priceHistoryContext:  priceHistoryContext ?? null,
      },
      categorized,
    });
    timing.recommendMs = Date.now() - t2;
    timing.totalMs = Date.now() - t0;
    {
      const u = recommendation.usage ?? {};
      // Opus 4.7: $15/MTok in, $75/MTok out, $18.75/MTok cache-write, $1.50/MTok cache-read
      const cost = (
        (u.input_tokens ?? 0) * 15 +
        (u.output_tokens ?? 0) * 75 +
        (u.cache_creation_input_tokens ?? 0) * 18.75 +
        (u.cache_read_input_tokens ?? 0) * 1.5
      ) / 1_000_000;
      console.log('[tokens] recommend:', JSON.stringify({
        input: u.input_tokens,
        output: u.output_tokens,
        cache_write: u.cache_creation_input_tokens ?? 0,
        cache_read: u.cache_read_input_tokens ?? 0,
        cost_usd: cost.toFixed(4),
      }));
    }

    // Rad-först-skuggan (fas 1): mäter flerkategori-verkligheten per analys.
    // Ren instrumentering — påverkar aldrig svar eller lagring (regel 1-säkrad).
    try { console.log(shadowReport(extracted.lineItems, categorized.category)); } catch {}

    // Fire-and-forget — lagrar anonymiserad datapunkt för branschindex.
    // Felet får aldrig blockera svaret till kunden.
    // ── VALLGRAVENS HJÄRTA INKOPPLAT (2026-09-20, grundarorder) ─────────────────────────────
    // `buildTelekomDatapoint` producerar `per_user_monthly_exvat` + `tier` — det fynd-motorn
    // aggregerar för «marknaden betalar X för T2». Den hade NOLL anropare; mätt mot produktions-DB
    // bar alla fyra molnväxelrader NULL i båda fälten, och `marketComparisonAllowed` vaktade
    // alltså en jämförelse vars indata aldrig skrevs.
    //
    // Underlaget tas ur REKOMMENDATIONEN, inte ur ett andra anrop till normalizeTelekomInvoice:
    // moaten ska lagra exakt det tal kunden såg. Två beräkningar av samma sak kan glida isär.
    // Fail-closed följer med gratis (RK-04) — `normaliserad` finns bara när licensantalet går att läsa
    // ur fakturans egna växelrader (RK-04), så en oläsbar faktura skriver ingen per-enhet-punkt.
    const telekomPunkt = categorized.category === 'molnvaxel' && recommendation?.molnvaxel?.normaliserad
      ? buildTelekomDatapoint({
          normalized: recommendation.molnvaxel.normaliserad,
          industry, employees: employeesNum,
        })
      : null;
    if (telekomPunkt) {
      console.log(`[vallgraven] molnvaxel-datapunkt: ${telekomPunkt.per_user_monthly_exvat} kr/anv/mån `
        + `· ${telekomPunkt.tier} · ${telekomPunkt.seatCount} licenser · ${telekomPunkt.annualCost} kr/år`);
    }

    // ⚠️ FAIL-CLOSED PÅ MOATEN (VD-04) — FUNNET AV MIN EGEN MÄTNING AV DEN HÄR ÄNDRINGEN.
    // En molnväxelfaktura vars licensantal INTE går att läsa (klumpsumma, RK-04) skrev tidigare
    // hela den kombinerade fakturan som en `molnvaxel`-observation. Mätt på tre fixturer: en
    // läsbar faktura ger nu 53 400 kr (växeln), en oläsbar gav 75 812 kr (växel + 12 mobil-
    // abonnemang + roaming). Cellen hade alltså blandat två enheter — och just min inkoppling
    // gjorde skillnaden skarp i stället för att stänga den. Regeln 22 augusti gäller ordagrant:
    // en fix som gör ett gammalt redovisningsfel värre måste stänga det också.
    //
    // Tystnaden är riktad (VD-05): analysen sparas fortfarande i KUNDENS rum (fail-open på kunden),
    // det är bara MARKNADSOBSERVATIONEN som uteblir — för en faktura vi inte kan läsa växelpriset
    // ur är inte en observation om växelmarknaden.
    const molnvaxelUtanUnderlag = categorized.category === 'molnvaxel' && !telekomPunkt;
    if (molnvaxelUtanUnderlag) {
      console.log('[vallgraven] ingen datapunkt: växelns licensantal gick inte att läsa ur fakturan '
        + '— hela fakturan är ingen observation om växelmarknaden');
    }

    if (!molnvaxelUtanUnderlag) storeDatapoint({
      category: categorized.category,
      supplier: categorized.normalizedSupplier,
      // ⚠️ FÖR MOLNVÄXEL ÄR ÅRSKOSTNADEN VÄXELNS, INTE HELA FAKTURANS. Mätt på
      // telenor-molnvaxel-stor: hela fakturan är 274 302 kr/år varav bara 21 % är växel (resten
      // 45 mobilabonnemang + roaming). Att lagra totalen under kategorin `molnvaxel` hade blandat
      // två domäner i moatens egen fördelning — samma enhetsfel som 21 augusti, en nivå ned.
      annualCost: telekomPunkt?.annualCost ?? extracted.annualCost ?? extracted.amount,
      industry,
      employees: employeesNum,
      segmentOkant, pdfHash,
      // OBLIGATORISK: testidentitetsgrinden i storeDatapoint kan inte fråga utan den (2026-09-11).
      userEmail: bevisadEpost ?? null,
      seatCount: telekomPunkt?.seatCount ?? extracted.seatCount ?? null,
      perUserMonthlyExVat: telekomPunkt?.per_user_monthly_exvat ?? null,
      tier: telekomPunkt?.tier ?? null,
    }).catch((err) => console.error('[test-invoice] storeDatapoint failed:', err.message));

    // ── DEN EFTERHANDS-ÖVERSKRIVANDE GISSNINGSMOTORN — RIVEN 2026-08-12 ───────────────────────
    // Här låg ett block som körde EFTER recommend() och skrev över kundens siffror med en tredje
    // lokal kopia av like-for-like-matten. Det var inte en cache-försäkring (som kommentaren
    // påstod) utan en parallell sanning med tre konkreta brott:
    //
    //   1. TALET. Kopian saknade prorata-korrigeringen (CR-88412) och per-tier-avrundningen.
    //      På en faktura med prorata-rader räknade den ett ANNAT suggestedAnnualCost än den text
    //      attribueringslåset skrev — kortets prosa och kortets siffra hade skilda upphov.
    //   2. MÅLET. Den satte `suggestedSupplier` ur en textgissad tier och skrev därmed över den
    //      lås-rad recommend.js sätter med uttrycklig motivering (buggen 2026-06-28: koden räknar
    //      → koden namnger målet). Ett lås som skrivs över nedströms är inget lås.
    //      Målnamnet härleds nu ur SAMMA beräkning som talet (recommend.js).
    //   3. RÅDET. `tierOptimizationSaving` var en grövre andraversion av `m365Rightsizing` —
    //      samma råd, två ytor, två tal (regel 5). Den deterministiska, testlåsta modulen står
    //      kvar och renderas i sitt eget kort; accordion-dubbletten är borta.
    //
    // Ingen siffra försvann: recommend.js räknar redan suggestedAnnualCost/savingPerYear ur
    // likeForLikeTarget. Det som försvann var en andra åsikt om samma faktura.

    // Strip any residual "Arvo CSP" language from AI-generated reasoning.
    if (recommendation.reasoning) {
      recommendation.reasoning = recommendation.reasoning
        .replace(/\bArvo\s+CSP[-\s]?partner\b/gi, 'Microsoft årsavtal')
        .replace(/\bArvo\s+CSP\b/gi, 'Microsoft årsavtal')
        .replace(/\bvia\s+CSP\b/gi, 'via Microsoft årsavtal')
        .replace(/\bCSP[-\s]?avtal\b/gi, 'Microsoft årsavtal');
    }

    // ── FINANSIELL SANITY-GUARD ───────────────────────────────────────────────────
    // Förhindrar logiskt inkonsekvent rekommendation från att nå frontend:
    //   (1) shouldSwitch=true kräver att föreslagen kostnad är strikt lägre än nuläget.
    //   (2) shouldSwitch=true kräver positiv sammanslagen bruttobesparing.
    // Kombinerad faktura: primär säger "ingen åtgärd" men sekundär har besparing.
    // Utan denna override stannar shouldSwitch=false → "Optimalt" trots att
    // bredbandskomponenten kan spara t.ex. 7 788 kr/år.
    // suggestedAnnualCost sätts till primärkomponentens nuvarande kostnad
    // (ingen förändring där) — sekundärens suggestedAnnual adderas nedan.
    if (!recommendation.shouldSwitch && (secondarySaving?.grossSaving ?? 0) > 0) {
      recommendation.shouldSwitch        = true;
      recommendation.savingPerYear       = 0;
      recommendation.suggestedAnnualCost = Math.round((metrics.primaryComponentMonthly ?? 0) * 12);
      console.log(`[secondary-override] shouldSwitch=true via sekundär besparing ${secondarySaving.grossSaving} kr/år (${secondarySaving.category})`);
    }

    // Körs EFTER alla deterministiska overrides (saas-productivity, el) så att vi
    // validerar de slutliga värdena, inte mellantillståndet från AI:n.
    if (recommendation.shouldSwitch) {
      const _annCost  = extracted.annualCost ?? 0;
      const _suggCost = recommendation.suggestedAnnualCost ?? 0;
      if (_annCost > 0 && _suggCost > 0 && _suggCost >= _annCost) {
        console.error(`[guard:finansiell] suggestedAnnualCost(${_suggCost}) >= annualCost(${_annCost}) — override shouldSwitch=false`);
        recommendation.shouldSwitch        = false;
        recommendation.suggestedAnnualCost = null;
        recommendation.savingPerYear       = 0;
        // Grinden nollade beslutet men lät ETIKETTEN stå (obduktionen 2026-08-21). Det är samma
        // mekanism som fällde tre ytor den 19 augusti: ett tillstånd nollas på ett ställe medan
        // ett annat fält behåller det gamla påståendet.
        recommendation.recommendationType  = 'no_action';
      }
    }
    if (recommendation.shouldSwitch) {
      const _primGross = recommendation.savingPerYear ?? recommendation.estimatedAnnualSaving ?? 0;
      const _secGross  = secondarySaving?.grossSaving ?? 0;
      if (_primGross + _secGross <= 0) {
        console.error(`[guard:finansiell] Ingen positiv besparing (prim=${_primGross} sek=${_secGross}) — override shouldSwitch=false`);
        recommendation.shouldSwitch = false;
        recommendation.recommendationType = 'no_action';
      }
    }


    // ── LAGER 3: ADVERSARIAL HAIKU SANITY CHECK ──────────────────────────────────
    // En AI kontrollerar en annan AI. Fångar orimliga besparingssiffror som
    // passerat extraktorn och rekommenderaren men inte håller i verkligheten.
    // Fail-open: infrastrukturfel blockerar aldrig en korrekt analys.
    //
    // MAINS BESLUT PÅ EN PLANVALSFAKTURA (Å-1). Planvalsgrinden nollar mobilbytet, men vakten prövar då det byte
    // main prövade: grindens ogrindade tal, efter samma två finansiella grindar som ovan. Fälls det går fakturan
    // till granskning precis som på main, med samma skäl och samma texter. Grinden lägger alltså aldrig en faktura
    // `auto` som main höll (FV-A20).
    // Den andra grinden räknar på main med bredbandsdelens besparing (`prim + sek <= 0`), och main räknar den också
    // på en mobilfaktura. Grenen visar den inte (FV-A2), men beslutet om granskning tar den med (sjuttonde blicken,
    // Ä-1): utan den gick en faktura där modellen svarar ja med en negativ besparing `auto`, där main höll den.
    // Talet når ingen kund; det används bara här.
    const _mainsSekundar = planvalsKategori && !extracted.prispastaendeSparrat ? computeSecondarySaving({
      metrics,
      category:                 categorized.category,
      potentialMixedCategories: extracted.potentialMixedCategories ?? false,
      industry,
      employees:                employeesNum,
    }) : secondarySaving;
    const _ogrindat = recommendation[OGRINDAT_BYTE];
    const _ogrindatProvas = !recommendation.shouldSwitch && _ogrindat?.shouldSwitch === true
      && !((_ogrindat.suggestedAnnualCost ?? 0) > 0 && _ogrindat.suggestedAnnualCost >= (extracted.annualCost ?? 0))
      && ((_ogrindat.savingPerYear ?? 0) + (_mainsSekundar?.grossSaving ?? 0) > 0);
    const _provat = recommendation.shouldSwitch ? recommendation : (_ogrindatProvas ? _ogrindat : null);
    if (_provat && (extracted.annualCost ?? 0) > 0) {
      const _savingPct = Math.round(
        ((_provat.savingPerYear ?? _provat.estimatedAnnualSaving ?? 0)
          / extracted.annualCost) * 100
      );
      const sanity = await verifySanity({
        category:  categorized.category,
        annualCost: extracted.annualCost,
        savingPct: _savingPct,
        supplier:  categorized.normalizedSupplier ?? extracted.supplier,
        benchmarkSource: recommendation.benchmark?.source,   // verifierat listpris → Haiku hoppas över
      });
      if (!sanity.pass) {
        console.error(`[sanity] BLOCKED method=${sanity.method} reason=${sanity.reason}`);
        notifyReviewQueue(extracted, `[Sanity ${sanity.method}] ${categorized.category}: saving=${_savingPct}% flaggad som orimlig — reason=${sanity.reason}`).catch(() => {});
        // DEN VIKTIGASTE AV DE TRE ATT BOKFÖRA: här fångade vi OSS SJÄLVA på väg att påstå en
        // orimlig besparing. Utan raden går det inte att mäta hur ofta sanitetsvakten fyrar, och
        // en kvalitetsvakt vars utfall aldrig räknas är en vakt vi inte kan förbättra. Vi lärde
        // oss samma sak av smyghöjningen: ett larm som ingen mäter blir förr eller senare avstängt.
        await storeTriaged({ fingerprint, pdfHash, invoiceNumber: extracted.invoiceNumber, lineItems: extracted.lineItems, supplier: extracted.supplier,
          category: categorized.category ?? null, route: 'review_queue', reason: 'sanity_check_failed',
          userEmail: bevisadEpost }).catch(bokforFel);
        timing.totalMs = Date.now() - t0;
        return svara({
          // tillit: sanitetsvakten fångade OSS på väg att påstå en orimlig besparing
          tillitTillRader: false,
          ok: true, route: 'review_queue', reason: 'sanity_check_failed',
          sanityMethod: sanity.method,
          extracted: {
            supplier:        extracted.supplier,
            date:            extracted.date,
            amount:          extracted.amount,
            confidenceScore: extracted.confidenceScore,
          },
          timing,
        });
      }
    }

    // Kombinera primär och sekundär besparing till en samlad nettosiffra.
    const primaryGross   = recommendation.savingPerYear ?? recommendation.estimatedAnnualSaving ?? 0;
    const secondaryGross = secondarySaving?.grossSaving ?? 0;
    const grossSaving    = primaryGross + secondaryGross;
    const arvoFee        = categorized.licensePending ? 0 : feeOf(grossSaving);
    const netSaving      = categorized.licensePending ? grossSaving : grossSaving - arvoFee;

    // Fee-zonen (lib/fee.js — EN sanning): backend emitterar FÄRDIGA netto/arvode
    // för varje besparingskanal. Frontend renderar, räknar aldrig (×0,80-läxan;
    // maskinvakt: claims-audit klassregeln på *aving*-aritmetik i src/).
    if ((recommendation.tierOptimizationSaving ?? 0) > 0) {
      recommendation.tierOptimizationFee       = feeOf(recommendation.tierOptimizationSaving);
      recommendation.tierOptimizationNetSaving = netOf(recommendation.tierOptimizationSaving);
    }
    if ((recommendation.optimizationSaving ?? 0) > 0) {
      recommendation.optimizationFee       = feeOf(recommendation.optimizationSaving);
      recommendation.optimizationNetSaving = netOf(recommendation.optimizationSaving);
    }


    // Lagrar fullständig analys och returnerar analysisId för avtalsbevakning.
    // Placerad efter alla overrides så att grossSaving/netSaving är slutgiltiga värden.
    const analysisId = await storeAnalysis({
      fingerprint: typeof fingerprint === 'string' ? fingerprint : null,
      pdfHash,
      extracted,
      categorized,
      recommendation: { ...recommendation, grossSaving, netSaving },
      route: 'auto',
      industry,
      employees: employeesNum,
      userEmail: typeof bevisadEpost === 'string' ? bevisadEpost.trim().toLowerCase() : null,
      seatCount: extracted.seatCount ?? null,
    }).catch((err) => { console.error('[test-invoice] storeAnalysis failed:', err.message); return null; });

    // Prissignal: smyghöjning-detektering mot verifierade listpriser (fire-and-forget).
    // Aktiveras om pricePerSeatMonthly finns; golvet läses ur prisboken (lib/price-alert.js).
    // marketIntel aktiveras vid ≥3 analyserade fakturor för samma leverantör i databasen.
    let priceAlert = null;
    let marketIntel = null;
    if (extracted.pricePerSeatMonthly && categorized.normalizedSupplier) {
      [priceAlert, marketIntel] = await Promise.all([
        detectPriceAlert({
          normalizedSupplier:  categorized.normalizedSupplier,
          pricePerSeatMonthly: extracted.pricePerSeatMonthly,
          category:            categorized.category,
          // Radtexterna bär nivån. Utan dem kan golvet inte veta VILKEN produkt kunden har, och
          // en kategori med stort spann (saas 9,6×) mäter då produktvalet i stället för priset.
          lineItems:           extracted.lineItems,
        }).catch(() => null),
        getMarketIntelligence({
          normalizedSupplier: categorized.normalizedSupplier,
          category:           categorized.category,
        }).catch(() => null),
      ]);
    }

    // Fas 3–4: Invoice graph — spara leverantörs- och prisdata (fire-and-forget)
    if (extracted.annualCost > 0 && categorized.normalizedSupplier) {
      (async () => {
        try {
          const invoiceDate = extracted.date ?? new Date().toISOString().slice(0, 10);
          const segment     = INDUSTRY_SEGMENT_MAP[industry] ?? industry;
          const sizeBucket  = bucketForSize(employeesNum);
          const supplierId  = await upsertSupplier({
            name:           extracted.supplier ?? categorized.normalizedSupplier,
            normalizedName: categorized.normalizedSupplier,
            category:       categorized.category,
          });
          if (supplierId) {
            await recordSupplierPrice({
              supplierId,
              segment,
              sizeBucket,
              pricePerSeat:  extracted.seatCount > 0
                ? Math.round(extracted.annualCost / extracted.seatCount)
                : null,
              annualCost:    extracted.annualCost,
              seats:         extracted.seatCount ?? null,
              invoiceDate,
            });
            await recordContractTimeline({
              analysisId: analysisId ?? null,
              supplierId,
              seats:       extracted.seatCount ?? null,
              annualCost:  extracted.annualCost,
              invoiceDate,
            });
          }
          // Uppdatera labeled_corrections med rätt analysisId om integrity overrides sparades
          // (analysisId var okänt vid tidpunkten för integrity-sparbara — ignoreras här,
          //  corrections läggs till med null analysisId vilket är OK för mönsteranalys)
        } catch (err) {
          console.warn('[invoice-graph] record failed:', err.message);
        }
      })();
    }

    // Broadband-tillägg (statisk IP etc.) på mobil-primär faktura — pass-through i suggestedAnnualCost.
    const _bbAddonPassthrough = categorized.category === 'mobil'
      ? Math.round((metrics.broadbandAddonMonthly ?? 0) * 12)
      : 0;

    // Hårdvarujusteringen (lib/hardware-installments.js — FLYTTAD från frontend):
    // delbetald hårdvara är en skuld som följer kunden vid byte — besparingsbasen,
    // arvodet, nettot och break-even räknas HÄR och emitteras färdiga. Jämförelsen
    // görs mot SAMMA suggestedAnnualCost som svaret bär (inkl. sekundär + addon-
    // passthrough på kombifakturor) — identiskt med hur kundytan räknade tidigare.
    const _responseSuggested = secondarySaving
      ? (recommendation.suggestedAnnualCost ?? 0) + secondarySaving.suggestedAnnual + _bbAddonPassthrough
      : (recommendation.suggestedAnnualCost ?? null);
    const hardwareAdjustment = computeHardwareAdjustment({
      lineItems:           extracted.lineItems,
      annualCost:          extracted.annualCost,
      suggestedAnnualCost: _responseSuggested,
      shouldSwitch:        recommendation.shouldSwitch === true,
    });


    // ── P2.1: BERÄKNINGSKEDJA (Calculation Chain) ────────────────────────────────
    // Visar exakt hur varje siffra härletts — nuläge, benchmark, besparing, arvode.
    // Kunden kan verifiera varje steg. Bygger förtroende och möjliggör extern revision.
    // ── PROVENIENSEN LÄSES UR DET SOM RÄKNADE (obduktionen 2026-08-20) ────────────────────────
    // Raden läste tidigare BRANCHINDEX[kategori].source — den STATISKA tabellraden. Men
    // jämförelsepriset kommer ur recommend.js: antingen like-for-like mot licenseTierBenchmarks,
    // eller benchmark.p25, vars läsväg FÖREDRAR livedata (invoice_datapoints 'real' och
    // invoice_analyses 'live_analyses', båda isTotal). Tabellraden sa 'real-public' oavsett —
    // så en jämförelse som vilade på andra bolags totalsummor fick ändå bocken «verifierat
    // publikt listpris» och listprisets SMALARE konfidensintervall (±12 % i stället för ±25 %).
    // Rätt siffra kanske, fel proveniens — vilket regel 3 räknar som fel — med överdriven
    // precision ovanpå. Buggfixen i juli rörde exakt den här raden och bytte `priceSource` mot
    // `source`: rätt fältnamn på fel objekt lämnade felet på plats.
    //
    // Fail-closed: en väg som inte bokför sin källa får ingen bock. Bocken är ett påstående om
    // proveniens, och ett påstående utan underlag ska utebli (regel 3/4) — inte antas.
    const _kalla = recommendation.jamforelseKalla ?? null;
    const _benchmarkType = _kalla?.listprisanspraak === true ? 'real-public' : 'negotiated-target';

    // B4 · listpris-domen i kvittot: prisbokens verkliga proveniens blir en kvittorad.
    // Endast 'real-public' förtjänar bocken (verifierat publikt listpris) — ett märkt
    // estimat får ALDRIG en bock (regel 3/4, prisbokens semantik). Raden emitteras bara
    // när en jämförelse faktiskt görs (suggestedAnnualCost finns).
    // OCH RESERVKORTETS LÄXA (2026-08-15) EN GÅNG TILL: ej_provbar-raden sa ALLTID «ett märkt
    // branschestimat». Det var ett påstått skäl, inte ett känt. Är källan livedata är underlaget
    // STARKARE än ett estimat — det är bara inte ett listpris — och är den obokförd vet vi inte
    // alls. En rad som talar om varför vi avstår måste säga det sanna skälet eller inget skäl.
    if (Array.isArray(routing.verifications) && recommendation.suggestedAnnualCost != null) {
      if (_benchmarkType === 'real-public') {
        routing.verifications.push({
          id: 'listpris', status: 'ok',
          detalj: `jämförelsepriset är ett verifierat publikt listpris (verifierat ${_kalla.lastVerified})`,
        });
      } else {
        const _skal = _kalla == null
          ? 'jämförelsens källa är inte bokförd — inget listprisanspråk görs'
          : _kalla.isTotal
            ? 'jämförelsepriset kommer ur andra bolags totalkostnader, inte ur ett listpris'
            : _kalla.source === 'estimated' || _kalla.source === 'mock'
              ? 'jämförelsepriset är ett märkt branschestimat — inget listprisanspråk'
              : _kalla.lastVerified == null
                ? 'jämförelsepriset saknar verifieringsdatum — odaterat pris kallas aldrig verifierat'
                : `jämförelsepriset kommer ur källan «${_kalla.source}» — inget publikt listprisanspråk`;
        routing.verifications.push({ id: 'listpris', status: 'ej_provbar', detalj: _skal });
      }
    }

    // Beräkningsunderlaget står bara under en besparing, samma villkor som intervallet nedan. Utan en visade
    // fakturavyn «Bruttobesparing 0 kr/år · Er nettobesparing +0 kr/år», också på varje mobilfaktura, där
    // inget jämfördes (FV-A1).
    const calculationChain = netSaving > 0 ? {
      currentAnnualCost: {
        value:  extracted.annualCost,
        source: extracted.billingPeriod === 'annual'
          ? 'Direkt från faktura'
          : 'Projicerat från fakturaperiodens återkommande rader',
      },
      benchmarkAnnualCost: recommendation.suggestedAnnualCost ? {
        value:         recommendation.suggestedAnnualCost,
        // Den borttagna formelfunktionen (2026-10-21) fick alltid tierKey null och svarade alltid null,
        // så formeln var alltid null och källan alltid en av de två nedan. Svaret är oförändrat.
        formula:       null,
        source:        _benchmarkType === 'real-public'
          ? 'Arvo-verifierade offentliga listpriser'
          : 'Arvo branschindex (maj 2026)',
        benchmarkType: _benchmarkType,
      } : null,
      grossSaving: { value: grossSaving },
      arvoFee:     { value: arvoFee,    formula: `${grossSaving?.toLocaleString('sv-SE')} kr × ${Math.round(ARVO_FEE_RATE * 100)} %` },
      netSaving:   { value: netSaving },
    } : null;

    // ── P2.2: KONFIDENSINTERVALL (Saving Range) ───────────────────────────────────
    // Visar ett ärligt intervall istället för en enda punktskattning.
    // Kategori 1 (listpriser): ±12 % | Kategori 2 (förhandlade): ±25 %
    const _rangeFactor = _benchmarkType === 'real-public' ? 0.12 : 0.25;
    const savingRange = netSaving > 0 ? {
      low:   Math.max(0, Math.round(netSaving * (1 - _rangeFactor))),
      high:  Math.round(netSaving * (1 + _rangeFactor)),
      basis: _benchmarkType,
    } : null;

    // ── P2.3: VERSIONMETADATA ────────────────────────────────────────────────────
    // Varje analys stämplas med modellversion, benchmarkversion och tidpunkt.
    // Möjliggör revision, A/B-jämförelse och spårbarhet vid modellbyten.
    const analysisMeta = {
      analyzedAt:       new Date().toISOString(),
      pipelineVersion:  PIPELINE_VERSION,
      models: {
        extract:    EXTRACT_MODEL,
        categorize: CATEGORIZE_MODEL,
        recommend:  RECOMMEND_MODEL,
      },
      branchindexVersion: '2026-05',
    };

    // Kontraktsklockan (Maktkalendern): bindningsslut ur kundens egen faktura → ledande
    // bevaknings-fynd även på rekommendationsbärande fakturor (terminala avtalslås fångas
    // separat av monitoring-rutten ovan). EN källa: lib/contract-clock.js. Zero Trust —
    // null när fakturan inte uttalar ett verkligt framtida bindningsslut.
    const contractClock = (!categorized.licensePending)
      ? contractClockFinding({
          servicePeriodEnd:       extracted.servicePeriodEnd,
          uppsagning:             extracted.uppsagning,
          supplier:               categorized.normalizedSupplier || extracted.supplier,
          paminnelse:             _paminnelse,
        })
      : null;

    // triage-ok: huvudvägens bokföring sker i `const analysisId = await storeAnalysis({…})` ovan,
    // placerad där för att grossSaving/netSaving ska vara slutgiltiga efter alla overrides. Den
    // ligger drygt 200 rader före det här svarsobjektet, alltså utanför vaktens sökfönster — och
    // fönstret ska INTE vidgas: då kan en utgång låna FÖREGÅENDE utgångs bokföring och vakten blir
    // grön på fel grund. Undantaget är motiverat här, i koden, precis som claims-audit kräver.
    const autoResponse = {
      ok:    true,
      route: 'auto',
      fakturanummerSkal,
      contractClock,
      extracted: {
        supplier:        extracted.supplier,
        amount:          extracted.amount,
        recurringAmount: extracted.recurringAmount,
        variableCharges: extracted.variableCharges,
        oneTimeFees:     extracted.oneTimeFees,
        annualCost:      extracted.annualCost,
        date:            extracted.date,
        description:     extracted.description,
        servicePeriodStart:  extracted.servicePeriodStart ?? null,
        servicePeriodEnd:    extracted.servicePeriodEnd ?? null,
        uppsagning:          extracted.uppsagning ?? null,
        // ⚠️ SERIALISERADES ALDRIG (mätt 2026-09-23, översynen): `roamingZone` lästes av fakturavyn,
        // som därför alltid fick undefined — och en tvåvägsgren lovade «bättre EU-datapaket» även
        // för satellitroaming (zon 4), där inget byte hjälper. Valutafälten bar omräkningens kurs,
        // men upplysningen «konverterad till SEK med kursen X» kunde aldrig visas. SVK-04.
        roamingZone:         extracted.roamingZone ?? null,
        originalCurrency:    extracted.originalCurrency ?? null,
        fxRate:              extracted.fxRate ?? null,
        fxSource:            extracted.fxSource ?? null,
        fxDate:              extracted.fxDate ?? null,
        billingPeriod:       extracted.billingPeriod,
        billingPeriodSource: extracted.billingPeriodSource,
        billingPeriodAssumed: extracted.billingPeriodAssumed ?? false,
        billingPeriodStart:  extracted.billingPeriodStart ?? null,
        billingPeriodEnd:    extracted.billingPeriodEnd   ?? null,
        lineItems:       extracted.lineItems,
        recurring:       extracted.recurring,
        confidenceScore:           extracted.confidenceScore,
        notes:                     extracted.notes,
        seatCount:                 extracted.seatCount ?? null,
        connectionSpeedMbit:       extracted.connectionSpeedMbit ?? null,
        potentialMixedCategories:  extracted.potentialMixedCategories ?? false,
        primaryComponentMonthly:   metrics.primaryComponentMonthly,
        licenseType:               extracted.licenseType ?? null,
        billingCycleType:          extracted.billingCycleType ?? null,
        pricePerSeatMonthly:       extracted.pricePerSeatMonthly ?? null,
        saasProductFamily:         extracted.saasProductFamily ?? null,
        saasIncludedFeatures:      extracted.saasIncludedFeatures ?? null,
      },
      categorized: {
        category: categorized.category,
        subType: categorized.subType,
        normalizedSupplier: categorized.normalizedSupplier,
        confidence: categorized.confidence,
        reasoning: categorized.reasoning,
        licensePending: categorized.licensePending,
      },
      recommendation: {
        // INVARIANT, inte en fallback: `??` lät ett 'switch' som recommend.js satt stå kvar efter
        // att grinden nollat beslutet — live-svaret bar «switch» tillsammans med grossSaving 0.
        // Ingen kundyta läser just 'switch' i dag, så ingen lögn syntes; men svaret lagras och
        // läses av sonder, mail och framtida ytor. Ett fält som kan motsäga sitt eget beslut är
        // ett fel som väntar på en yta (regel 3). 'switch' kräver numera ett levande bytesbeslut.
        recommendationType: (recommendation.recommendationType === 'switch' && recommendation.shouldSwitch !== true)
          ? 'no_action'
          : (recommendation.recommendationType ?? (recommendation.shouldSwitch ? 'switch' : 'no_action')),
        optimizationSaving: recommendation.optimizationSaving ?? null,
        optimizationFee:       recommendation.optimizationFee       ?? null,
        optimizationNetSaving: recommendation.optimizationNetSaving ?? null,
        requiresQuote: recommendation.requiresQuote ?? false,
        shouldSwitch: recommendation.shouldSwitch,
        suggestedSupplier: recommendation.suggestedSupplier ?? null,
        suggestedAnnualCost: _responseSuggested,
        secondarySaving: secondarySaving ?? null,
        grossSaving,
        arvoFee,
        netSaving,
        confidence: recommendation.confidence,
        reasoning: (recommendation.reasoning ?? '').replace(/\s*\}\}+\s*$/, '').trim(),
        switchSteps: recommendation.switchSteps ?? [],
        // EN sanning: licenseOverage/overageSavings/shelfware kommer uteslutande från
        // recommend.js shelfware-modellen (rådgivande revisor) — aldrig en lokal omräkning
        // av seatCount−employees här (det var regel 1-brottet: naivt gap som "svinn").
        licenseOverage: recommendation.licenseOverage ?? null,
        overageSavings: recommendation.overageSavings ?? null,
        shelfware:      recommendation.shelfware ?? null,
        saasFinanceRightsizing: recommendation.saasFinanceRightsizing ?? null,
        // ⚠️ DE TRE NEDAN SERIALISERADES ALDRIG (mätt live 2026-09-23, adobe-creative-cloud-ars.pdf,
        // färsk analys): svaret bar prosan (`reasoning = rs.reviewPrompt`) men nyckeln `adobeRightsizing`
        // saknades helt — kortet med talen, källan och antalet licenser kunde aldrig renderas, och
        // rubriken («Inget byte») frågade `harNivasankningskort`, som därför svarade nej. Samma för
        // m365 och löneadmin. En motor som räknar rätt och ett svar som tappar talet på vägen: SVK-01, SVK-03.
        m365Rightsizing:      recommendation.m365Rightsizing      ?? null,
        adobeRightsizing:     recommendation.adobeRightsizing     ?? null,
        loneadminRightsizing: recommendation.loneadminRightsizing ?? null,
        oklartAvdrag: recommendation.oklartAvdrag ?? null,
        annualBillingSaving: recommendation.annualBillingSaving ?? null,
        nonPrimaryAnnual:    recommendation.nonPrimaryAnnual ?? 0,
        tierOptimizationSaving:   recommendation.tierOptimizationSaving   ?? null,
        tierOptimizationFee:       recommendation.tierOptimizationFee       ?? null,
        tierOptimizationNetSaving: recommendation.tierOptimizationNetSaving ?? null,
        tierOptimizationFromTier: recommendation.tierOptimizationFromTier ?? null,
        tierOptimizationToTier:   recommendation.tierOptimizationToTier   ?? null,
        clickRateAnalysis:        recommendation.clickRateAnalysis        ?? null,
        // Forensik-inversionen (regel 2: kod räknar): mekanism-fyndet ur kundens egen
        // fakturarad. Beräknas i recommend.js men serialiserades inte hit — utan dessa
        // två fält ritar FindingCard i testa-faktura tomt. Zero Trust, får rida med alltid.
        leadFinding:      recommendation.leadFinding      ?? null,
        forensicFindings: recommendation.forensicFindings ?? null,
        // Jämförelsens proveniens (2026-08-20). Beviset bakom kvittoraden och intervallbredden —
        // vilken källa som bar talet, vilket datum den verifierades och om den är en totalsumma.
        // Ett bevis som ingen kan se är inget bevis; och live-sonden kunde tidigare inte läsa
        // prisboken ur den utlagda servern alls, för `benchmark` serialiserades aldrig hit.
        jamforelseKalla:  recommendation.jamforelseKalla ?? null,
      },
      calculationChain,
      savingRange,
      priceAlert:   priceAlert   ?? null,
      marketIntel:  marketIntel  ?? null,
      // B4 · verifikationskvittot: grindarnas VERKLIGA domslut (routeExtraction
      // emitterar dem — UI:t får aldrig påstå en kontroll som inte körde).
      verifications: routing.verifications ?? [],
      // Hårdvarujusteringen: färdigräknade justerade tal (null = ingen justering).
      hardwareAdjustment: hardwareAdjustment ?? null,
      meta: analysisMeta,
      timing,
      analysisId: analysisId ?? undefined,
    };

    // Saving gate: kontrollera kvot efter analysen (vi behöver netSaving och orgNumber).
    // Vitlistade IPs (ägare/intern) hoppar över gate precis som rate limit.
    // grindPausad(): grundarbeslut 2026-09-05 — e-postgrinden öppen t.o.m. 6 sep 18:00 UTC, sedan
    // stänger fönstret sig självt (lib/grindpaus.js). Att bara pausa frontendens modal hade varit
    // en halv öppning: servern hade fortsatt svara `gate: true` efter 25 000 kr kumulativ
    // besparing, och testet hade tagit slut mitt i utan att någon förstod varför.
    // Rate limit och globaltak står KVAR — det som pausas är kravet på e-postadress, aldrig
    // kostnadsskyddet.
    if (!isBypass && !isWhitelisted) {
      const kv = getKv();
      // grindPausad() ligger HÄR INNE och inte i villkoret ovan, med flit: cacheskrivningen tre
      // rader ned bor i samma block, och en paus av e-postgrinden får inte råka slå av
      // PDF-cachen. Första versionen av den här ändringen gjorde precis det.
      // Konsekvens, uttalad: under fönstret räknas heller inga savegate-summor upp — grinden är
      // av, alltså mäter den inte. Det är innebörden av beslutet, inte en bieffekt.
      // En bevisad inloggning öppnar grinden: det är registreringen den ber om (GK-07).
      if (!grindPausad() && !bevisadEpost) {
        const gateHit = await checkSavingGate(kv, {
          orgNumber: extracted.customerOrgNumber,
          email: typeof email === 'string' ? email : null,
          netSaving,
        });
        if (gateHit) {
          return svara({
            // tillit: lyckad analys som nått besparingsgrinden
            tillitTillRader: true,
            ...autoResponse,
            gate: true,
            gateType: 'saving_limit',
          });
        }
      }
      // Cacheskrivningen bor numera i `svara()` — ETT ställe för alla utgångar. Här stod en andra
      // skrivning av `autoResponse`, som SAKNAR kuvertets toppnivåfält (leadFinding,
      // forensicFindings). Två skrivningar av samma nyckel i olika form utan ordningsgaranti:
      // misslyckas den senare ligger den magrare formen kvar, och kortet tappar sitt fynd.
    }

    // Sista utgången går samma väg som de sexton andra — annars är det den som glöms nästa gång.
    // tillit: fullständig, lyckad analys; forensiken är redan räknad och bor i autoResponse.
    return svara({ ...autoResponse, tillitTillRader: true });
  } catch (err) {
    const isKnown =
      err instanceof ExtractorError
      || err instanceof CategorizerError
      || err instanceof RecommenderError;
    return send(res, isKnown ? 422 : 500, {
      error: err.message ?? 'Internt fel',
      // Maskinläsbart skäl (2026-08-18). Kundens mening är vänlig och opersonlig — men ett svar
      // utan skäl gör felet omöjligt att skilja från nästa. `kod` sätts av det led som faktiskt
      // vet varför (t.ex. model_401 / model_429), aldrig gissat här.
      kod: err.kod ?? undefined,
      stage:
        err instanceof ExtractorError ? 'extract'
        : err instanceof CategorizerError ? 'categorize'
        : err instanceof RecommenderError ? 'recommend'
        : 'unknown',
    });
  } finally {
    clearTimeout(timeoutHandle);
  }
}
