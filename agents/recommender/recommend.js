// agents/recommender/recommend.js
// Layer 2 worker: take a categorized invoice + customer profile → return a
// recommendation (switch or don't, which alternative, savings, switch steps).
//
// Model: claude-opus-4-7 — upgraded from Sonnet 4.6 for richer reasoning
// quality. The recommendation text ("Vad analysen visar") is customer-facing
// and benefits from Opus's more nuanced judgment on Swedish market context,
// tier-fit analysis, and business rationale.
//
// Thinking: disabled — tool_choice forces tool use which is incompatible.
//
// Caching: system prompt is ~6k chars (~1700 tokens). Cache minimum is
// 1024 tokens for Opus 4.7, so the marker is effective.

import Anthropic from '@anthropic-ai/sdk';
import { SYSTEM_PROMPT, RECOMMEND_TOOL } from './prompt.js';
import { feeOf, netOf } from '../../lib/fee.js';
import { guardToolPayload } from '../../lib/schema-guard.js';
import { checkProseNumbers } from '../../lib/prose-guard.js';
import { klassificera, kundmening } from '../../lib/motorhalsa.js';
import { getBenchmark, getPublicListBenchmark } from '../../lib/benchmark.js';
import { CATEGORIES } from '../categorizer/categories.js';
import { getElIntelligence } from '../../lib/el-intelligence.js';
import { BRANCHINDEX, bredbandSpeedBenchmark } from './branchindex.js';
import { getSekRate, usdToSek, FALLBACK_RATE_USD_SEK } from './pricing.js';
import { detectFeeSignals } from '../../lib/fee-signals.js';
import { radensNiva, annanLicensprodukt } from '../../lib/licensniva.js';
import { perioderPerAr } from '../../lib/faktureringsperiod.js';
import { radensOre } from '../../lib/radobservation.js';
import { detectForensicFindings } from '../../lib/forensics.js';
import { catLabel } from '../../lib/format.js';
import { isAudited, ungatedQuoteResponse } from '../../lib/revision-gate.js';
import { computeShelfware } from '../../lib/shelfware.js';
import { saasFinanceRightsizing } from '../../lib/saas-finance-rightsizing.js';
import { m365EquivalentForGoogle, deriveGoogleSeats } from '../../lib/m365-equivalent.js';
import { m365Rightsizing, deriveM365Seats } from '../../lib/m365-rightsizing.js';
import { granskaTierrader, vaktadeRaderUrPrisbok } from '../../lib/saas-rad.js';
import { jamforelsensKalla, jamforelseSkala, bytesgolv } from '../../lib/jamforelsekalla.js';
import m365Verifier from '../../lib/verifiers/m365.mjs';
import { molnvaxelRecommendation } from '../../lib/molnvaxel-recommendation.js';
import { loneadminRecommendation } from '../../lib/loneadmin-rightsizing.js';
import { detectAdobePlan, adobeRightsizing, adobeListExVat, deriveAdobeSeats } from '../../lib/adobe-rightsizing.js';
import { detectStorageSubstitution } from '../../lib/saas-substitution.js';
import { kundensMotivering, kundensSteg } from '../../lib/kundmeningar.js';

// Planvalsgrindens mening till kunden (grundarbeslut 2026-11-04). Inga tal: den säger varför ingen
// besparing räknas, och den är sann för varje faktura grinden når (PG-01).
export const PLANVALS_MENING = 'Vi jämför inte era mobilabonnemang mot det billigaste publicerade abonnemanget, '
  + 'eftersom vi inte vet vilket abonnemang ni har. Ett billigare abonnemang kan vara en annan produkt, med mindre '
  + 'surf eller färre tjänster.';
// Läggs efter planvalsmeningen när fakturavägen själv läst en bredbandsdel (`secondaryComponentMonthly`).
// Meningen lovar ingenting om framtiden: delen prissätts inte förrän den byggs som egen del (FV-A4).
export const BREDBAND_EJ_PRISSATT = 'Bredbandet på samma faktura har vi inte jämfört mot listpris i den här analysen.';

const MODEL = 'claude-opus-4-8';
const MAX_TOKENS = 1024;

// Mirrors REAL_PRICE_CATEGORIES in the frontend — categories with public list
// prices where naming the suggested supplier in reasoning is fine.
const REAL_PRICE_CATEGORIES = new Set(['saas-productivity', 'saas-devtools', 'mobil']);

export class RecommenderError extends Error {
  constructor(message, { cause } = {}) {
    super(message);
    this.name = 'RecommenderError';
    if (cause) this.cause = cause;
  }
}

let _client;
function getClient() {
  if (_client) return _client;
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new RecommenderError(
      'ANTHROPIC_API_KEY saknas i miljön. Sätt den i .env eller exportera variabeln.'
    );
  }
  _client = new Anthropic();
  return _client;
}

function formatBenchmark(benchmark, seatCount, employees) {
  if (!benchmark) {
    return '(Inget branschindex finns för denna kombination — modellen ska sätta confidence: low och shouldSwitch: false.)';
  }

  // Per-user categories: use actual seat count from invoice when available,
  // fall back to employee count. Ensures apples-to-apples comparison.
  const isPerUser = benchmark.note.toLowerCase().includes('per användare');
  // EN sanning för skalan (lib/jamforelsekalla.js) — isTotal-skyddet kan inte glömmas här.
  const scale = jamforelseSkala({ benchmark, seatCount, employees });
  const totalMedian = benchmark.median * scale;
  const totalP25 = benchmark.p25 * scale;
  const scaleLabel = seatCount != null ? `${seatCount} licenser` : `${employees} anställda`;
  const scaleNote = isPerUser
    ? ` (${benchmark.median.toLocaleString('sv-SE')} kr/användare × ${scaleLabel})`
    : '';

  const altList = (benchmark.alternatives ?? [])
    .map(
      (a) =>
        `  - ${a.supplier} (reliability ${a.reliability})\n    ${a.positioning}`
    )
    .join('\n');

  const sourceStr = benchmark.source === 'live_analyses'
    ? `Arvo Flows analys-databas — ${benchmark.n} anonymiserade kundfakturor`
    : benchmark.source === 'real'
      ? `Arvo Flow branschindex — ${benchmark.n} verkliga datapunkter`
      : benchmark.source === 'real-public'
        ? 'Verifierade publika listpriser'
        : 'Estimat — inte en verifierad jämförelse';

  return `Bransch: ${benchmark.industry}, storlek: ${benchmark.size}
Median (total, per år): ${totalMedian.toLocaleString('sv-SE')} ${benchmark.unit}${scaleNote}
Lägsta verifierade publika listpris (per år): ${totalP25.toLocaleString('sv-SE')} ${benchmark.unit}${isPerUser ? ` (${benchmark.p25.toLocaleString('sv-SE')} kr/användare × ${scaleLabel})` : ''}

Alternativa leverantörer:
${altList}

Källa: ${sourceStr}`;
}

/**
 * Berikar el-kategorifakturor med realtids Nordpool-spotpris och
 * leverantörsjämförelse. Returnerar en formaterad svensk sträng som
 * injiceras i user-meddelandet till rekommenderaren.
 *
 * @param {object} params
 * @param {number} params.annualCost              - fakturans beräknade årskostnad kr
 * @param {object} params.categorized             - output från Categorizer
 * @returns {Promise<string|null>}
 */
async function enrichElContext({ annualCost, elKwh, categorized }) {
  try {
    // Use extracted kWh from invoice when available — avoids the calibration error
    // where annualCost/1.27 overestimates kWh for above-average-priced invoices
    // (e.g. TryggEl fixed 1.85 kr/kWh → kWh underestimated by 1.85/1.27 = 1.46×,
    // inflating supplier costs and compressing apparent saving to near-zero).
    const invoicePeriodMonths = 1; // enrichElContext always receives monthly/annual cost
    const factualAnnualKwh = elKwh != null && elKwh > 0
      ? Math.round(elKwh * 12)   // scale monthly kWh to annual
      : null;
    const kwhIsEstimated   = factualAnnualKwh == null;
    const annualKwh        = factualAnnualKwh ?? Math.round(annualCost / 1.27);
    const currentPriceKwh  = annualKwh > 0 ? annualCost / annualKwh : 1.27;

    const intel = await getElIntelligence({
      annualKwh,
      currentPriceKwh,
      supplierName: categorized.normalizedSupplier,
      kwhIsEstimated,
    });

    const { zone, spot, spotSource, best, ranked, saving, savingPct,
            marketFloor, achievablePriceKwh, floorApplied, current } = intel;
    const spotLabel = spotSource === 'live'
      ? `${spot.toFixed(4)} kr/kWh (Nordpool live)`
      : `${spot.toFixed(4)} kr/kWh (årsmedel 2025, API otillgängligt)`;
    const kwhNote = kwhIsEstimated
      ? ` (kWh estimerat — saknas på fakturan)`
      : ` (${annualKwh.toLocaleString('sv-SE')} kWh/år från fakturan)`;

    // Visa den BYTBARA energidelen per leverantör (inte all-in-total) — nätavgift +
    // energiskatt är monopol/skatt som följer med vid byte och ska inte se bytbara ut.
    const top3 = ranked.slice(0, 3).map((s, i) =>
      `  ${i + 1}. ${s.name}: ${s.energyPerKwh.toFixed(4)} kr/kWh energipris + ${s.annualFee.toLocaleString('sv-SE')} kr/år avgift`
    ).join('\n');

    // Marknadsgolv-rad: bara som BEKRÄFTAD marknadsposition när kWh är faktiskt
    // (annars vet vi inte säkert kundens förbrukningsband).
    const floorLine = (marketFloor && !kwhIsEstimated)
      ? `\n  Verifierat marknadsgolv för er storlek: ${marketFloor.allInKwh.toFixed(4)} kr/kWh all-in (${marketFloor.label}, Eurostat ${marketFloor.period}) — nätavgift är monopol och följer med vid byte`
      : '';
    const floorRule = marketFloor
      ? `\n  FÖRBJUDET: påstå ett lägre uppnåeligt all-in-pris än ${marketFloor.allInKwh.toFixed(4)} kr/kWh för ett bolag av denna storlek — besparingen är redan begränsad till det verifierade golvet.`
      : '';

    return `\nEl-prisintelligens (Nordpool ${zone})${kwhNote}:
  Dagens spotpris: ${spotLabel}
  Bästa elhandlare (bytbar energidel): ${best.name} — ${best.energyPerKwh.toFixed(4)} kr/kWh energipris + ${best.annualFee.toLocaleString('sv-SE')} kr/år avgift${floorLine}
  Realistiskt uppnåeligt all-in: ${achievablePriceKwh.toFixed(4)} kr/kWh${floorApplied ? ' (golvat vid Eurostats verifierade bandpris)' : ''}
  Ni betalar: ${current.priceKwh.toFixed(4)} kr/kWh all-in
  Uppskattad besparing vs kund: ${saving.toLocaleString('sv-SE')} kr/år (${savingPct} %) — aldrig under det verifierade golvet
  Topp 3 elhandlare (energidel):
${top3}
  OBS: Använd dessa siffror i din reasoning. Namnge leverantören (el är offentliga spotpriser).${floorRule}`;
  } catch (err) {
    console.warn('[Recommender] enrichElContext misslyckades (non-fatal):', err.message);
    return null;
  }
}

/** Prompttexten när jämförelsekällan inte är ett verifierat publikt listpris (KM-06). */
const INGEN_JAMFORELSE = '(Ingen verifierad prisjämförelse finns för den här fakturan. Arvo har inget underlag om vad andra bolag betalar.)';
const INGEN_JAMFORELSE_REGEL = 'OBS: Det finns ingen verifierad jämförelse för den här fakturan. Skriv INGENTING om hur priset står sig mot marknaden, branschen, branschsnittet eller andra bolag — varken bättre eller sämre. Beskriv vad fakturan visar.';

export function formatPrompt({ customer, invoice, categorized, benchmark, elContext, convertedTierBm }) {
  const annualCost = invoice.annualCost ?? invoice.amount;
  const mobileAddonAnnual = (invoice.mobileAddonMonthly > 0) ? invoice.mobileAddonMonthly * 12 : null;

  // For combined invoices: compute the exact primary-component annual cost in code
  // so the AI echoes the correct figure in reasoning (not an approximation from total - addons).
  const _primaryMonthly    = invoice.primaryComponentMonthly ?? null;
  const _secondaryMonthly  = invoice.secondaryComponentMonthly ?? null;
  const _secondarySaving   = invoice.secondarySaving ?? null;
  const _isCombined        = invoice.potentialMixedCategories === true;
  const primaryAnnualForPrompt = (_isCombined && _primaryMonthly != null)
    ? Math.round(_primaryMonthly * 12)
    : null;
  // Prefer the code-computed secondary monthly when available (excludes addons).
  // Fallback: annualCost minus primary minus mobile addons (over-estimates by broadband addon amount).
  const nonPrimaryAnnualForPrompt = (_isCombined && primaryAnnualForPrompt != null)
    ? (_secondaryMonthly != null
        ? Math.round(_secondaryMonthly * 12)
        : Math.max(0, Math.round(annualCost - primaryAnnualForPrompt - (mobileAddonAnnual ?? 0))))
    : null;

  const employees = customer.employees ?? 1;
  const seatCount = invoice.seatCount ?? null;
  const isAccountingSystem = categorized.subType === 'affärssystem';
  const bm = benchmark;
  const isPerUser = bm && bm.note.toLowerCase().includes('per användare');
  // EN sanning för skalan (lib/jamforelsekalla.js) — isTotal-skyddet kan inte glömmas här.
  const scale = jamforelseSkala({ benchmark: bm, seatCount, employees });
  const totalMedian = bm ? bm.median * scale : null;
  const totalP25    = bm ? bm.p25    * scale : null;
  const isRealData       = bm?.source === 'real';
  const isLiveData       = bm?.source === 'live_analyses';
  const isVerifiedPublic = bm?.source === 'real-public';
  const isEstimated      = bm?.source === 'estimated';
  const dataPoints       = bm?.n ?? 0;

  // Skip benchmark % comparison for accounting systems.
  // Compare against p25 (the achievable benchmark), not median.
  // Comparing against median masks overpayment for customers between p25 and median.
  const overpaymentPct =
    !isAccountingSystem && totalP25 && totalP25 > 0
      ? Math.round(((annualCost - totalP25) / totalP25) * 100)
      : null;

  // Annotation injected next to the annual cost — controls what the AI echoes back.
  // Four tiers: live cross-customer data, real DB data, verified public prices, estimates.
  const _pctLabel = (pct) => pct > 0
    ? `${pct} % ÖVER`
    : `${Math.abs(pct)} % UNDER`;
  // Bara ett verifierat publikt listpris får ge en procent i prompten (KM-06) — kohortens
  // totalsummor gav motsatt riktning mot listpriset på samma faktura.
  const overpaymentAnnotation = (overpaymentPct !== null && isVerifiedPublic)
    ? `  ← ${_pctLabel(overpaymentPct)} verifierat listpris`
    : '';

  // Explicit phrasing instruction so the AI uses the right language in reasoning.
  const phrasingRule = isAccountingSystem
    ? 'OBS: Detta är ett affärssystem. Jämför INTE kostnaden procentuellt mot branschsnittet. Undersök om inbyggda funktioner täcker behovet och ge konkret åtgärdsrekommendation.'
    : isVerifiedPublic
      ? 'OBS: Benchmarkdatan är verifierade offentliga listpriser — INTE aggregerade kundfakturor. I din reasoning, skriv "mer än det verifierade listpriset" eller "leverantörens eget publika listpris är lägre, tillgängligt utan förhandling" — ALDRIG "medianen" eller interna procentsatser.'
      : INGEN_JAMFORELSE_REGEL;

  // ── KUNDMENINGSREGISTRET (2026-09-23): BARA ETT VERIFIERAT LISTPRIS FÅR JÄMFÖRAS I TEXT ─────────
  // Kohortens tal (live_analyses / real) är TOTALSUMMOR för bolag med okänt antal enheter, och
  // kohorten är till största delen testmaterial (probe-undersokning U5). Mätt på samma faktura:
  // «16 % UNDER branschsnittet» mot kohorten, «5 % ÖVER verifierat listpris» mot listpriset —
  // motsatt riktning. Bytesmålet stängdes för kohorten 21 aug (bytesgolv); prompten gjorde det
  // aldrig, och modellen skrev «ligger redan bättre än jämförbara bolag i er bransch» (KM-06).
  const jamforbar = !bm || isVerifiedPublic;
  const benchmarkBlock = !jamforbar
    ? INGEN_JAMFORELSE
    : isAccountingSystem
      ? formatBenchmark(benchmark, seatCount, employees) + '\n\n' + phrasingRule
      : formatBenchmark(benchmark, seatCount, employees);

  const secretOverride = REAL_PRICE_CATEGORIES.has(categorized.category)
    ? `\nOVERRIDE SEKRETESSREGEL: Kategorin "${categorized.category}" har offentliga listpriser. Du FÅR och SKA namnge den föreslagna leverantören i reasoning-fältet för denna faktura.`
    : '';

  const speedNote = (categorized.category === 'bredband' && invoice.connectionSpeedMbit > 0)
    ? `\n  Nuvarande hastighet: ${invoice.connectionSpeedMbit} Mbit/s — benchmarken ovan gäller för EXAKT denna hastighets-tier. Jämför mot motsvarande produkt (${invoice.connectionSpeedMbit} Mbit/s eller bättre till samma pris). Nämn ALDRIG en annan hastighet i reasoning utan att explicit förklara att det är ett uppgrade.`
    : '';

  const mobileNote = (() => {
    if (categorized.category !== 'mobil') return '';
    const recurringItems = (invoice.lineItems ?? []).filter(l => l.type === 'recurring_subscription');
    const planNames = [...new Set(recurringItems.map(l => l.description).filter(Boolean))].slice(0, 3);
    const planLine = planNames.length > 0
      ? `\n  Nuvarande abonnemangstyp (från fakturan): ${planNames.join(', ')}`
      : '';
    const tele2Alt = (benchmark?.alternatives ?? []).find(a =>
      a.supplier?.toLowerCase().includes('tele2') &&
      a.positioning?.toLowerCase().includes('obegränsad')
    );
    const unlimitedLine = tele2Alt && !categorized.normalizedSupplier?.toLowerCase().includes('tele2')
      ? `\nOBS MOBIL: Tele2 Företag har en Obegränsad-plan nära det medianpris vi visar (entrétiern på p25 är datakapad). ` +
        `Om kundens nuvarande plan är datakapad (t.ex. 100GB, 50GB) ska du nämna i reasoning att obegränsad surf finns utan stort prispåslag. ` +
        `Formulera det som ett värdetillägg, inte ett kritikpåstående om nuvarande leverantör. ` +
        `FÖRBJUDET: hitta på egna kronor- eller GB-tal — använd bara de siffror som redan finns i prompten.`
      : '';
    return planLine + unlimitedLine;
  })();

  const saasNote = (() => {
    if (!['saas-productivity', 'saas-devtools'].includes(categorized.category)) return '';
    const isDevtools = categorized.category === 'saas-devtools';
    const lt  = invoice.licenseType;
    const bc  = invoice.billingCycleType;
    const pps = invoice.pricePerSeatMonthly;
    // Använd konverterade SEK-värden (convertedTierBm) om tillgängliga,
    // annars fallback till rådata från branchindex (Microsoft SEK-tiers).
    const _saasNoteKey = getSaasLicenseTierKey(lt, invoice.saasProductFamily ?? null);
    const tierBm  = convertedTierBm ?? (_saasNoteKey
      ? BRANCHINDEX['saas-productivity']?.licenseTierBenchmarks?.[_saasNoteKey]
      : null);
    const seats   = (invoice.seatCount ?? customer.employees) || 1;
    // For devtools: target is msrpAnnual (public direct price). For productivity: msrpAnnual (Microsoft annual list).
    const targetPrice = tierBm?.msrpAnnual;
    const targetLabel = isDevtools ? 'Direktavtal årsavtal (Atlassian.com)' : 'Microsoft årsavtal';

    const lines = [];
    if (lt) lines.push(`  Licensplan            : ${lt}`);
    lines.push(`  Faktureringsmodell    : ${bc === 'monthly' ? 'Månadsvis — kunden betalar löpande utan årsåtagande' : bc === 'annual' ? 'Årsavtal — kunden har redan åtagit sig 12 månader' : 'Okänt'}`);
    if (pps != null) lines.push(`  Aktuellt pris/seat    : ${pps.toFixed(0)} kr/mån`);

    if (tierBm) {
      lines.push(`\n  Tier-benchmarks (${isDevtools ? 'Atlassian publikt listpris' : 'Microsoft publikt listpris'} maj 2026, ${seats} seats):`);
      lines.push(`    MSRP månadsvis  : ${tierBm.msrpMonthly} kr/seat/mån  = ${(tierBm.msrpMonthly * 12 * seats).toLocaleString('sv-SE')} kr/år totalt`);
      if (tierBm.msrpAnnual != null) {
        lines.push(`    MSRP årsavtal   : ${tierBm.msrpAnnual} kr/seat/mån  = ${(tierBm.msrpAnnual * 12 * seats).toLocaleString('sv-SE')} kr/år totalt`);
        lines.push(`    → Målpris (${targetLabel}): ${targetPrice} kr/seat/mån = ${(targetPrice * 12 * seats).toLocaleString('sv-SE')} kr/år  ← DETTA ÄR ERT MÅL`);
        if (pps != null && bc === 'monthly') {
          const annualBilling = Math.round((pps - tierBm.msrpAnnual) * 12 * seats);
          if (annualBilling > 0) lines.push(`    → Byta till årsavtal (same tier): ${annualBilling.toLocaleString('sv-SE')} kr/år`);
        }
      } else {
        // Atlassian tier-bucket: årsavtal är en fast summa per tier (101-200 users: $32 000 Jira + $23 000 Confluence).
        // För 110 users kostar årsavtal MER än månadsavtal. Arvo har inget Atlassian-återförsäljaravtal.
        lines.push(`    MSRP årsavtal   : Tier-bucket (fast summa per user-spann — årsavtal kostar MER vid ${seats} seats)`);

        // Visa kombinerat listpris om fakturan innehåller Confluence-produkt
        const invoiceText = [
          invoice.description ?? '',
          ...(invoice.lineItems ?? []).map((li) => li.description ?? ''),
        ].join(' ').toLowerCase();
        if (invoiceText.includes('confluence') && convertedTierBm) {
          const ltLower = (lt ?? '').toLowerCase();
          const confKey = ltLower.includes('premium') ? 'atlassian-confluence-premium' : 'atlassian-confluence-standard';
          const rawConf = BRANCHINDEX['saas-productivity']?.licenseTierBenchmarks?.[confKey];
          if (rawConf?.usdMonthly) {
            const confMonthly = usdToSek(rawConf.usdMonthly, convertedTierBm.fxRate ?? FALLBACK_RATE_USD_SEK);
            const combinedMonthly = tierBm.msrpMonthly + confMonthly;
            lines.push(`    Confluence ${ltLower.includes('premium') ? 'Premium' : 'Standard'}: ${confMonthly} kr/seat/mån`);
            lines.push(`    → Kombinerat listpris (Jira + Confluence): ${combinedMonthly} kr/seat/mån = ${(combinedMonthly * 12 * seats).toLocaleString('sv-SE')} kr/år`);
            if (pps != null) {
              const vsListPct = Math.round(((pps - combinedMonthly) / combinedMonthly) * 100);
              if (vsListPct <= 0) {
                lines.push(`    → Kunden betalar ${pps} kr vs ${combinedMonthly} kr kombinerat listpris — KUNDEN ÄR UNDER LISTPRIS. Inget bytespotential.`);
              } else {
                lines.push(`    → Kunden betalar ${pps} kr vs ${combinedMonthly} kr kombinerat listpris — ${vsListPct}% över listpris.`);
              }
            }
          }
        }
      }

      // E3/E5 → Business Premium-nedförsäljningen är INTE en AI-uppmaning längre (AI får aldrig
      // narrera ett tal — regel 2). Den beräknas deterministiskt nedan (m365Rightsizing) och renderas
      // som ett eget advisory-kort. AI:n håller sig till like-for-like-kontexten ovan.
    }

    // Like-for-like context: pre-computed deterministic target passed from test-invoice.
    // Tells the AI exactly what the override will set so reasoning matches the numbers shown.
    if (invoice.likeForLikeTarget) {
      const lfl = invoice.likeForLikeTarget;
      const tierLabel = LFL_TIER_LABELS[lfl.dominantTierKey] ?? lfl.dominantTierKey ?? 'nuvarande tier';
      lines.push(`\n  LIKE-FOR-LIKE PRISSÄTTNING (deterministisk beräkning — ANVÄND EXAKT DESSA TAL):`);
      for (const t of (lfl.tierLines ?? [])) {
        const tLabel = LFL_TIER_LABELS[t.key] ?? t.key;
        const billed = t.billedUnitMonthly != null ? `fakturerat à-pris ${t.billedUnitMonthly} kr/mån → ` : '';
        lines.push(lfl.oklartAvdrag ? `    ${tLabel}: ${t.benchmarkMonthly} kr/mån (Microsoft årsavtal)`
          : `    ${tLabel}: ${t.quantity} licenser · ${billed}${t.benchmarkMonthly} kr/mån (Microsoft årsavtal) = ${t.tierAnnual.toLocaleString('sv-SE')} kr/år`);
      }
      if (!lfl.oklartAvdrag) lines.push(`    Marknadspris SAMMA licensmix (inkl. licenser tillagda under perioden): ${lfl.suggestedAnnualCost.toLocaleString('sv-SE')} kr/år`);
      // ⚠️ PREMISSEN FÅR BARA STÅ I DEN GREN DÄR RADERNAS EGNA TAL BÄR DEN (2026-09-05, Atea-kortet).
      // Raderna nedan slog tidigare fast «kunden överprisas» för VARJE faktura med LFL-underlag och
      // bad modellen förklara VARFÖR — även när kunden låg under Microsofts eget listpris. Modellen
      // svarade på frågan den fick. Se lflPrisgap() för hela obduktionen.
      const _gap = lflPrisgap(lfl);
      if (_gap?.riktning === 'over') {
        lines.push(`    → HELA besparingen kommer från PRISGAPET — kunden överprisas av sin nuvarande återförsäljare för exakt samma licenser.`);
        lines.push(`    → KRITISKT: Nämn INTE tier-byte eller nedgradering i main reasoning. Tier-alternativ är valfri extraoptimering som visas separat i gränssnittet.`);
        lines.push(`    → Reasoning ska förklara: Varför betalar kunden markant mer än marknadspriset för ${tierLabel}-licenser? Återförsäljarens marginal? Månadsavtal vs årsavtal?`);
      } else if (_gap?.nagonOver) {
        // ⚠️ AGGREGATET SA «LIKA», EN NIVÅ LÅG ÖVER (fynd 3). Den gamla else-grenen skrev då
        // «Det finns INGET prisgap» och förbjöd modellen att nämna ett lägre pris — samtidigt
        // som prosan namngav den nivå som bär gapet. Premissen läser numera samma faktum som
        // prosan: summan kan ta ut sig, nivåerna gör det inte.
        lines.push(`    → BLANDAD BILD: sammantaget ligger kunden ${_gap.riktning === 'lika' ? 'i nivå med' : 'under'} Microsofts publika årsavtalspris, MEN minst en licensnivå ligger över det.`);
        lines.push(`    → Skopa varje påstående till den nivå det gäller. FÖRBJUDET: säga att kunden generellt betalar för mycket ELLER att det inte finns något prisgap alls — båda är osanna om helheten.`);
        lines.push(`    → KRITISKT: Nämn INTE tier-byte eller nedgradering i main reasoning. Tier-alternativ är valfri extraoptimering som visas separat i gränssnittet.`);
      } else if (_gap) {
        const _lage = _gap.riktning === 'lika' ? 'EXAKT PÅ' : 'UNDER';
        lines.push(`    → KUNDEN LIGGER ${_lage} Microsofts publika årsavtalspris för exakt samma licenser. Det finns INGET prisgap och INGET bytesmål.`);
        lines.push(`    → FÖRBJUDET: påstå att Microsofts, marknadens eller någon annan leverantörs pris är lägre än kundens, och rekommendera ALDRIG ett byte, en ombindning eller en omförhandling av licenspriset. Att ligga under listpris är väntat — konstatera det och stanna där.`);
        lines.push(`    → KRITISKT: Nämn INTE tier-byte eller nedgradering i main reasoning. Tier-alternativ är valfri extraoptimering som visas separat i gränssnittet.`);
      } else {
        // Utan fakturerat à-pris vet vi inte kundens pris per licens. Då hävdas ingen riktning alls.
        lines.push(`    → Kundens à-pris per licens går inte att läsa ur fakturaraderna. Hävda därför INGEN riktning: säg varken att kunden betalar mer eller mindre än marknaden, och rekommendera inget byte på prisargument.`);
        lines.push(`    → KRITISKT: Nämn INTE tier-byte eller nedgradering i main reasoning. Tier-alternativ är valfri extraoptimering som visas separat i gränssnittet.`);
      }
      lines.push(`    → FÖRBJUDET: räkna egna per-användare-, procent- eller besparingstal i reasoning. Varje siffra du nämner ska vara hämtad ordagrant från raderna ovan eller från "Aktuellt pris/seat".`);
      lines.push(`    → ATTRIBUERING: "Aktuellt pris/seat" är kundens TOTALA kostnad per användare inkl. eventuella tilläggstjänster (support, säkerhet) — kalla den ALDRIG licenspris. Licensprisjämförelser görs ENDAST mellan tier-radens fakturerade à-pris och årsavtalspriset ovan.`);
    }

    // Feature overlap detection (M365 / Google Workspace only)
    const features = invoice.saasIncludedFeatures ?? null;
    if (features?.length > 0) {
      lines.push(`\n  INKLUDERADE TJÄNSTER: ${features.join(', ')}`);
      const overlaps = [];
      if (features.includes('Microsoft Teams'))
        overlaps.push('Zoom eller Google Meet (videokonferens ingår redan i Teams)');
      if (features.includes('OneDrive'))
        overlaps.push('Dropbox, Box eller Google Drive (molnlagring ingår redan)');
      if (features.includes('SharePoint'))
        overlaps.push('Confluence eller Notion (wiki/intranät ingår redan i SharePoint)');
      if (overlaps.length > 0) {
        lines.push(`  MÖJLIG DUPLICERAD KOSTNAD: Kunden kanske betalar separat för: ${overlaps.join('; ')}.`);
        lines.push(`  → Om du ser tecken på överlapp i fakturabeskrivningen: nämn det i reasoning.`);
      }
    }

    // Shadow IT / underage detection
    const _sc  = invoice.seatCount ?? null;
    const _emp = customer.employees || 1;
    if (_sc != null && _sc < _emp) {
      const unlic = _emp - _sc;
      lines.push(`\n  SHADOW IT-RISK: ${_sc} licenser men ${_emp} anst. → ${unlic} anst saknar troligen formell licens.`);
      lines.push(`  → Nämn compliance-risk och shadow IT i reasoning — det är ett argument för rätt licensantal.`);
    }

    return lines.length > 0
      ? `\n\nSaaS-licensintelligens:\n${lines.join('\n')}`
      : '';
  })();

  // Smyghöjning-indikator — injiceras när kundens historik visar tydlig prisförändring.
  // Ger AI:n faktaunderlag för det proaktiva moment som är kärnan i Arvo Intelligence.
  const priceHistoryBlock = (() => {
    const ph = invoice.priceHistoryContext;
    if (!ph) return '';
    const direction   = ph.isIncrease ? 'ÖKAT' : 'MINSKAT';
    const absPct      = Math.abs(ph.deltaPct);
    const monthsLabel = ph.monthsSince === 1 ? '1 månad' : `${ph.monthsSince} månader`;
    const prevFmt     = ph.prevAnnualCost.toLocaleString('sv-SE');
    if (ph.isIncrease) {
      return `\n\nSMYGHÖJNINGS-INDIKATOR (KRITISK KONTEXTSIGNAL):
  Kundens kostnad hos denna leverantör har ÖKAT med ${absPct} % sedan Arvo:s senaste analys (${monthsLabel} sedan).
  Förra analyserade kostnad: ${prevFmt} kr/år.
  → Du MÅSTE nämna denna prisökning i din reasoning. Formulera det exakt som:
    "Vi noterade att er kostnad hos [leverantör] stigit med ${absPct} % sedan vår senaste analys (${monthsLabel} sedan)."
  → Prisökningen är ett starkt argument för att agera nu — framhåll det som den primära drivkraften.
  → Kombinera med överprisargumentet mot marknaden om det är relevant.`;
    }
    return `\n\nPRISFÖRÄNDRINGS-KONTEXT:
  Kundens kostnad hos denna leverantör har MINSKAT med ${absPct} % sedan Arvo:s senaste analys (${monthsLabel} sedan).
  Förra analyserade kostnad: ${prevFmt} kr/år.
  → Du KAN nämna att kostnaden minskat. Fokusera ändå på om ytterligare besparingsmöjligheter finns.`;
  })();

  return `Kunden:
  Bolagstyp: ${customer.industry}
  Anställda: ${employees}
  Omsättning: ${customer.revenue ? customer.revenue.toLocaleString('sv-SE') + ' kr' : '(okänt)'}

Kategoriserad faktura:
  Kategori: ${categorized.category}
  Sub-typ: ${categorized.subType || '(okänd)'}
  Nuvarande leverantör: ${categorized.normalizedSupplier}
  Årskostnad (totalt): ${annualCost.toLocaleString('sv-SE')} kr${overpaymentAnnotation}${
  _isCombined && primaryAnnualForPrompt != null ? (() => {
    const _secLabel = categorized.category === 'mobil'
      ? `bredband${_secondarySaving?.speedMbit ? ` ${_secondarySaving.speedMbit} Mbit` : ''}`
      : `mobilabonnemang`;
    const _secBenchmarkNote = _secondarySaving
      ? ` ← BENCHMARKAD: p25 = ${_secondarySaving.suggestedAnnual.toLocaleString('sv-SE')} kr/år, bruttobesparing ${_secondarySaving.grossSaving.toLocaleString('sv-SE')} kr/år`
      // Här stod att delen inte jämförts separat: falskt där sekundärdelen prövats och föll under tröskeln (O-1).
      : '';
    const _hasSavingBoth   = _secondarySaving?.grossSaving > 0;
    const _reasoningSecFrag = _secondarySaving
      ? (() => {
          const _secCostFmt  = nonPrimaryAnnualForPrompt.toLocaleString('sv-SE');
          const _action = _hasSavingBoth
            ? `Vi kan förbereda även bredbandsbytet — det finns ett lägre verifierat listpris.`
            : `Bredbandskomponenten är marknadsmässig.`;
          return `Fakturan innehåller även ${_secLabel} (${_secCostFmt} kr/år) — ${_action}`;
        })()
      // Utan sekundär besparing bär modellens text inget tal för resten (Fables beslut 13 nov, fjärde blockeringen).
      // Resten redovisas inte heller i fakturavyn: den ströks 14 nov (X-1, byggregeln), eftersom «Ni betalar idag» är fel
      // med en avbetalning typad som hårdvara. Här stod först ett löfte om Fortnox eller Visma (N-2), sedan att vi inte
      // jämfört (O-1), sedan ett tal som räknades annorlunda än vyns (P-1).
      : '';
    const _secActionInstruction = _hasSavingBoth
      ? `KRITISKT: Bredbandskomponenten har en besparing mot verifierat listpris. Skriv reasoning som tydligt anger att BÅDE mobilkomponenten (primär) OCH bredbandskomponenten (sekundär) åtgärdas — formulera detta som en åtgärd kunden kan ta ("vi kan förbereda även bredbandsbytet" — uppsägning och nyteckning gör kunden själv), ALDRIG som "bevaka vid nästa förnyelse". Texten EXAKT: `
      : `KRITISKT: Ange i reasoning EXAKT `;
    return `
  OBS KOMBINERAT FAKTURA — fakturan innehåller tjänster i FLERA kategorier:
    Primär komponent (${categorized.category}): ${primaryAnnualForPrompt.toLocaleString('sv-SE')} kr/år ← DETTA är jämförelsebasen för primärbesparingen${mobileAddonAnnual ? `
    Tilläggstjänster (molnväxel/PBX): ${mobileAddonAnnual.toLocaleString('sv-SE')} kr/år` : ''}
${_secondarySaving ? `
    Sekundär komponent (${_secLabel}): ${nonPrimaryAnnualForPrompt.toLocaleString('sv-SE')} kr/år${_secBenchmarkNote}` : ''}
  ${_secActionInstruction}"Kombinerad faktura. ${(() => { const e = catLabel(categorized.category); return e.charAt(0).toUpperCase() + e.slice(1); })()}: ${primaryAnnualForPrompt.toLocaleString('sv-SE')} kr/år.${_reasoningSecFrag ? ` ${_reasoningSecFrag}` : ''}" — fortsätt sedan med din analys av primärkomponenten. Använd INGA interna mätvärden (p25, percentil, procentsatser) i reasoning.`;
  })() :
  mobileAddonAnnual ? `
  Varav mobilabonnemang: ${(annualCost - mobileAddonAnnual).toLocaleString('sv-SE')} kr/år
  Varav tilläggstjänster (molnväxel/cloud PBX): ${mobileAddonAnnual.toLocaleString('sv-SE')} kr/år
  OBS: Prissätt ett KOMPLETT ersättningspaket inkl. motsvarande tilläggstjänst — jämförelsen ska vara total mot total.` : ''}
  Confidence från Categorizer: ${categorized.confidence}

Branschindex för segmentet:
${benchmarkBlock}

${phrasingRule}${secretOverride}${saasNote}${speedNote}${mobileNote}${elContext ? elContext : ''}${priceHistoryBlock}

Ge en rekommendation enligt instruktionerna. Returnera via verktyget "recommend".`;
}

/**
 * Recommend (or don't) a supplier switch.
 *
 * @param {object} input
 * @param {object} input.customer    - { industry, employees, revenue }
 * @param {object} input.invoice     - { amount?, annualCost? }
 * @param {object} input.categorized - output from Categorizer
 * @param {object} [opts]
 * @param {Anthropic} [opts.client]
 */
// Maps an extracted license type string to a branchindex tier key.
function getSaasLicenseTierKey(licenseType, productFamily) {
  const lt = (licenseType   || '').toLowerCase();
  const pf = (productFamily || '').toLowerCase();
  if (!lt && !pf) return null;

  // Microsoft 365
  if (lt.includes('business basic'))                                    return 'business-basic';
  if (lt.includes('business standard') || lt.includes('apps for business')) return 'business-standard';
  if (lt.includes('business premium'))                                  return 'business-premium';
  if (lt === 'e3' || lt.includes(' e3') || lt.includes('enterprise e3'))  return 'e3';
  if (lt === 'e5' || lt.includes(' e5') || lt.includes('enterprise e5'))  return 'e5';

  // Google Workspace
  if (pf.includes('google') || lt.includes('google workspace') || lt.includes('google workspace')) {
    if (lt.includes('starter'))  return 'google-starter';
    if (lt.includes('plus'))     return 'google-plus';
    if (lt.includes('standard')) return 'google-standard';
    return 'google-standard';
  }

  // Slack
  if (pf === 'slack' || lt.includes('slack')) {
    if (lt.includes('business')) return 'slack-business-plus';
    return 'slack-pro';
  }

  // Zoom
  if (pf === 'zoom' || lt.includes('zoom')) {
    if (lt.includes('business')) return 'zoom-business';
    return 'zoom-pro';
  }

  // Atlassian
  if (lt.includes('confluence') || pf === 'atlassian-confluence') {
    if (lt.includes('premium')) return 'atlassian-confluence-premium';
    return 'atlassian-confluence-standard';
  }
  if (lt.includes('jira') || pf === 'atlassian-jira' || pf.includes('atlassian')) {
    if (lt.includes('premium')) return 'atlassian-jira-premium';
    return 'atlassian-jira-standard';
  }

  return null;
}

// Maps detected dominant M365 tier to the recommended (downgrade) tier for benchmarking.
// Standard/Basic are already entry-level: no downgrade — benchmark at the same tier.
export const SAAS_DOWNGRADE_TARGET = {
  'business-premium':  'business-standard',
  'e3':                'business-premium',
  'e5':                'e3',
  'business-standard': 'business-standard',
  'business-basic':    'business-basic',
};

// Returns the tier key for the dominant (highest-spend) M365 license tier on a mixed-tier invoice.
// Scans recurring_subscription line items, maps each description to a tier via getSaasLicenseTierKey,
// and returns the tier with the largest total amount.
// Falls back to getSaasLicenseTierKey(fallbackLicenseType, fallbackProductFamily) when no tier
// descriptions are found in line items.
export function getDominantSaasTierKey(lineItems, fallbackLicenseType, fallbackProductFamily) {
  if (!Array.isArray(lineItems) || lineItems.length === 0) {
    return getSaasLicenseTierKey(fallbackLicenseType, fallbackProductFamily);
  }
  const tierAmounts = {};
  for (const item of lineItems) {
    if (item.type !== 'recurring_subscription') continue;
    const tierKey = getSaasLicenseTierKey(item.description ?? '', null);
    if (!tierKey) continue;
    const amt = item.amount ?? 0;
    tierAmounts[tierKey] = (tierAmounts[tierKey] ?? 0) + amt;
  }
  const entries = Object.entries(tierAmounts);
  if (entries.length === 0) {
    return getSaasLicenseTierKey(fallbackLicenseType, fallbackProductFamily);
  }
  return entries.reduce((best, cur) => cur[1] > best[1] ? cur : best)[0];
}

// Tier patterns reused for like-for-like calculation.
// EXPORTERAD 2026-08-12: den som behöver veta "är detta en tier-rad?" ska LÅNA mönstret härifrån,
// aldrig skriva av det. Fyra avskrifter av den här listan kostade oss ett mörkt lås i två månader.
// ⚠️ MÖNSTERLISTAN ÄR INTE LÄNGRE LÄSAREN (2026-09-08). Den står kvar som DEKLARATION av vilka
// nivåer LFL:en kan prissätta — men frågan «är den här radtexten den nivån?» besvaras av
// `radensNiva` i lib/licensniva.js, som ensam äger familjekravet och diskvalificeringarna.
// Skälet står i den modulens huvud: den här listan matchade `/\bE3\b/i` och gav «Office 365 E3»
// Microsoft 365 E3:s listpris rakt in i kundens kort. Två läsare av samma fråga, den ovaktade
// framför kunden. LN-11 låser att de aldrig kan säga emot varandra igen.
export const LFL_TIER_RE = [
  { key: 'e5',               re: /\bE5\b/i },
  { key: 'e3',               re: /\bE3\b/i },
  { key: 'business-premium', re: /business[\s-]premium/i },
  { key: 'business-standard',re: /business[\s-]standard/i },
  { key: 'business-basic',   re: /business[\s-]basic/i },
];

// Raden ska säga att den är en rabatt och inget mer: ordet, en procentsats och licensen den gäller. Listan säger vad som ÄR en rabatt, för listor över
// vad som inte är det missade en form i varje granskning (RB-04). En rabatt för en del av perioden går inte att räkna om till fullt pris.
const RABATTRAD = /^(?:(?:partner|volym|kampanj|avtals|kund)-?)?(?:rabatt|discount)(?: (?:på|för))?(?: (?:microsoft 365|m365)(?: (?:e[35]|business (?:basic|standard|premium)))?)?$/i;
const arRabattrad = (rad) => Number(rad.amount) < 0 && rad.is_prorata !== true
  && RABATTRAD.test(String(rad.description ?? '').replace(/\d+(?:[.,]\d+)?\s*%|-(?!\p{L})|[\s:(),.–]+/gu, ' ').replace(/ +/g, ' ').trim());

/** Ord som säger att raden är ett avdrag, inte vad det gäller, och småord mellan dem. Saknas ett ord här blir avdraget oklart, aldrig fel placerat. */
const AVDRAGSORD = /rabatt|discount|avdrag|kredit|credit|^(?:på|av|för|till|for|on|off)$/u;

/**
 * Like-for-like SaaS cost calculation: mirrors the customer's actual license mix.
 * Each tier is benchmarked at its own price (no downgrade). Non-tier add-ons
 * (backup, security) are passed through at invoice price.
 *
 * Pro-rata-rader (typade one_time_fee + is_prorata=true av extraktionen) är nya
 * licenser som från nästa period debiteras fullt. De ingår i annualCost-baslinjen
 * (aggregateLineItems projicerar quantity × unitPrice) — exkluderas de här jämförs
 * t.ex. 73 licensers kostnad mot 65 licensers målpris, och besparingen blåses upp
 * med de nya licensernas hela årskostnad. Source: CloudReseller CR-88412.
 *
 * Returns null when quantity is missing on any tier line (can't compute accurately).
 *
 * @param {Array}  lineItems      - extracted lineItems (must include quantity per tier line)
 * @param {Object} tierBenchmarks - BRANCHINDEX['saas-productivity'].licenseTierBenchmarks
 * @param {number} annualCost     - extracted.annualCost (used to derive billing multiplier)
 *
 * En löpande rabatt sänker licensernas pris när vi vet att den gäller dem: raden namnger en nivå på fakturan, eller så bär fakturan inget annat än
 * licenser (RB-01). Annars räknas raden som förut (RB-03).
 * @returns {{ suggestedAnnualCost, savingPerYear, dominantTierKey, tierLines, addonLines, rabatt } | null}
 */
export function computeLikeForLikeSaasTarget(lineItems, tierBenchmarks, annualCost) {
  if (!Array.isArray(lineItems) || lineItems.length === 0) return null;

  const recurringLines = lineItems.filter(l => l.type === 'recurring_subscription');
  const proRataLines   = lineItems.filter(l => l.is_prorata === true && l.type !== 'recurring_subscription');
  const lines = [...recurringLines, ...proRataLines];
  if (lines.length === 0) return null;

  // Run-rate per faktureringsperiod för en rad: prorata till fullt pris
  // (quantity × unitPrice — inte det fakturerade delperiodsbeloppet), övriga radbelopp.
  // ── ÖRESAVLÄSNINGEN VAR INFÖRD MEN ALDRIG LÄST (2026-09-09) ──────────────────────────────
  // `amountOre`/`unitPriceOre` skrevs av extraktionen 12 augusti — som OBSERVATIONER, aldrig
  // omräknade — och `grep` gav noll läsare i recommend.js. Run-raten byggdes alltså på
  // kronorfältet, som avrundar varje rad till ±0,50 kr. Delat på antalet licenser blir det
  // ±0,50/qty kr per licens och månad, alltså FEMTIO gånger toleransen vid en enda licens.
  //
  // MÄTT genom den här funktionen, kund som betalar EXAKT Microsofts verifierade listpris
  // (Business Premium 210,29 kr/mån) — dominantRiktning per licensmängd:
  //     qty  1 → «under» (−3 kr/år)   ·  2 → «over» (+5)   ·  5 → «under» (−5)
  //     qty 45 → «lika» (0)           · 57 → «over» (+7)
  // Tio av tolv mängder gav en FALSK riktning, och riktningen kastade godtyckligt med antalet.
  // Talet styr både prosan och «era övriga licensnivåer ligger åt andra hållet» — brus
  // presenterat som ett omdöme, på en kund som betalar precis rätt pris.
  //
  // Öret är fakturans egen exakthet. Där observationen finns räknar vi i den; där den saknas
  // räknar vi som förut men BÄR FELBUDGETEN vidare, så att toleransen kan härledas ur den
  // verkliga avrundningen i stället för ur en gissning (se `tolerans` nedan).
  //
  // ⚠️ MIN FÖRSTA VERSION LÄSTE `l.amountOre` DIREKT, och RO-08 fällde den. Vakten har rätt:
  // fältet stavas snake_case i modellens råform och camelCase efter aggregeringen, och en
  // felstavad läsning ger `undefined` — omöjlig att skilja från «modellen fyllde aldrig fältet».
  // Precis så var öresfixen i balanskravet DÖD KOD i två dygn (24 aug). En kanonisk läsväg.
  //
  // `beloppOreAvlast`, inte `beloppOre`: det senare faller tillbaka på kronor × 100, vilket är en
  // korrekt enhetskonvertering men INTE en öresavläsning — och hade gjort felbudgeten noll för
  // rader vars precision vi saknar. Det vore att påstå exakthet vi inte har.
  // ── `!= null` SLÄPPTE IGENOM NOLL (granskningens K2, 2026-09-09) ─────────────────────────
  // `oprisbarProrata` testade `l.unitPrice == null`, och `0 == null` är FALSKT. Schemat tillåter
  // `integer|null`, så en prorata-rad med `unitPrice: 0` gick rakt genom spärren, föll till
  // `l.quantity * 0` och lät delperiodsbeloppet bära nivån. MÄTT: billedUnitMonthly 199,78 mot
  // golvet 210,29 → «under», och kundprosan sa «Ni ligger alltså under Microsofts eget listpris»
  // till en kund som betalar exakt listpris. CR-88412 ordagrant, i fixen mot CR-88412.
  //
  // Ett à-pris på noll är dessutom självmotsägande på en rad med ett belopp: 5 × 0 ≠ 526.
  // Frågan är inte «finns fältet» utan «bär det ett pris» — och det svaret är ett tal > 0.
  const anvandbartApris = (l) => Number.isFinite(l?.unitPrice) && l.unitPrice > 0;

  const runRate = (l) => {
    const o = radensOre(l);
    if (l.is_prorata === true && l.quantity != null) {
      if (o.aprisOre != null) return l.quantity * (o.aprisOre / 100);
      if (anvandbartApris(l)) return l.quantity * l.unitPrice;
    }
    if (o.beloppOreAvlast != null) return o.beloppOreAvlast / 100;
    return l.amount ?? 0;
  };

  // ── CR-88412 KUNDE ÅTERINFÖRAS GENOM EN LUCKA (2026-09-09, granskningens fynd 4) ──────────
  // En prorata-rad UTAN både öresavläsning och `unitPrice` föll igenom båda grenarna ovan och
  // landade på `l.amount` — DELPERIODSBELOPPET. Det är precis felet hela like-for-like-fixen
  // finns för: ett halvmånadsbelopp draget som ett per-licenspris. MÄTT genom funktionen:
  //     45 lic à exakt listpris + prorata 5 lic à 526 kr (halv månad, inget à-pris)
  //     → billedUnitMonthly 199,78 mot golvet 210,29, tolerans 0,03 → «UNDER»
  // En kund som betalar exakt Microsofts listpris fick alltså beskedet att hen ligger under det.
  // Riktningen är den säkra för arvodet, men påståendet är lika falskt åt det hållet — och en
  // kreditrad vänder det.
  //
  // FAIL-CLOSED PÅ FÄLTET (RK-27): går radens FULLPRIS inte att fastställa kan nivån inte bära
  // ett per-licenspris, och då säger vi inget alls om den (`billedUnitMonthly: null` filtreras
  // bort av `lflPrisgap`). Fakturan analyseras vidare — fail-open på pipelinen (RK-27:s motprov
  // visar att samma faktura MED à-pris prissätts som vanligt).
  const oprisbarProrata = (l) => l.is_prorata === true && l.quantity != null
    && radensOre(l).aprisOre == null && !anvandbartApris(l);

  /**
   * Radens största möjliga avrundningsfel i kronor. Noll när öret bär — då ÄR talet exakt.
   * Utan öre avrundas kronorfältet till närmaste krona: som mest 0,50 kr per rad, och för en
   * prorata-rad 0,50 kr per ENHET eftersom felet ligger i à-priset som multipliceras.
   */
  const felBudget = (l) => {
    const o = radensOre(l);
    if (l.is_prorata === true && l.quantity != null) {
      if (o.aprisOre != null) return 0;
      if (anvandbartApris(l)) return 0.5 * l.quantity;
    }
    return o.beloppOreAvlast != null ? 0 : 0.5;
  };

  // ── ATT LAGA runRate ENSAMT VAR EN HALV FIX (mätt 2026-09-09) ────────────────────────────
  // Med öret inläst i run-raten ändrades INGENTING i utfallet — alla tolv mängderna gav samma
  // falska riktningar. Skälet: `billMult = annualCost / periodicTotal`, och `annualCost` byggs i
  // `aggregateLineItems` genom att summera samma KRONORFÄLT. Ett exakt täljarvärde delat med ett
  // avrundat nämnarvärde ger tillbaka avrundningen. Fixen var alltså inte klar förrän varje led
  // i kedjan var mätt — «en fix som inte följs till alla konsumenter är en halv fix» (19 aug),
  // den här gången inom samma uttryck.
  //
  // Delningen är principiell, inte en kompromiss: `billMult` är en PERIODMULTIPLIKATOR (12 för
  // en månadsfaktura) och måste räknas med samma enhet i täljare och nämnare, annars mäter den
  // avrundning i stället för period. Nivåns fakturerade belopp är en annan fråga, och där bor
  // exaktheten. `annualCost` lämnas orörd: dess avrundning är ≤ 0,50 kr per rad på ett årstal,
  // medan per-licenspriset är just där en halv krona vänder en riktning.
  const kronor = (rader) => rader.reduce((s, l) => s + ((l.is_prorata === true
    && l.quantity != null && anvandbartApris(l)) ? l.quantity * l.unitPrice : (l.amount ?? 0)), 0);
  const nivaAv = (l) => { const k = radensNiva(l.description ?? ''); return tierBenchmarks[k] ? k : null; };
  // Är någon minusrad något annat än en rabatt räknas alla som förut, också när den är färre licenser (RB-03).
  const avdrag = lines.filter((l) => Number(l.amount) < 0);
  // Årskostnaden kan vara modellens belopp för nästa period. Räknar den inte in rabatten gäller de tryckta priserna, och raden lämnas utanför (RB-02).
  const utanRabatt = lines.filter((l) => !arRabattrad(l));
  const franArskostnaden = (rader) => Math.min(...[12, 4, 1].map((perAr) => Math.abs(annualCost - perAr * kronor(rader))));
  const rader = !avdrag.every(arRabattrad) || franArskostnaden(lines) <= franArskostnaden(utanRabatt) ? lines : utanRabatt;
  const kronorPeriodicTotal = kronor(rader);
  const billMult = kronorPeriodicTotal > 0 ? annualCost / kronorPeriodicTotal : 12;

  // Vilken nivå gäller rabatten? Den raden namnger, om den står på fakturan. Namnger den ingen: fakturans enda nivå, om den inte bär något annat.
  // Vet vi inte det om varje avdrag räknas alla som förut: en rabatt som räknas in bredvid en som inte gör det ger en besparing som inte finns (RB-03).
  const paFakturan = new Set(utanRabatt.map(nivaAv));
  const barAnnat = paFakturan.delete(null) || lineItems.some((l) => !lines.includes(l) && Number(l.amount) > 0);
  const ensam = barAnnat || paFakturan.size !== 1 ? null : [...paFakturan][0];
  const nivaFor = (l) => (!arRabattrad(l) ? null : !nivaAv(l) ? ensam : paFakturan.has(nivaAv(l)) ? nivaAv(l) : null);
  const rabattensNiva = (l) => (avdrag.every(nivaFor) ? nivaFor(l) : null);

  // Summera quantity per tier (ordinarie + prorata på samma tier slås ihop),
  // beräkna tierAnnual EN gång per tier — en avrundning per tier, inte per rad.
  const tierAcc    = {};
  const addonLines = [];
  let addonAnnualTotal = 0;

  for (const item of rader) {
    const tierKey = radensNiva(item.description ?? '');
    if (rabattensNiva(item)) continue;   // räknas in nedan, när nivåns belopp är summerat
    // ── ETT ANTAL FÅR DRIVA PENGAR BARA OM DET STÅR PÅ PAPPRET (2026-09-08) ─────────────────
    // `if (qty == null) return null` nedan ÄR korrekt fail-closed (KV-06) — och besegras av att modellen
    // FYLLER fältet. Grundarens faktura: Antal-kolumnen tom, maskinen skrev 10 = belopp ÷ à-pris.
    // Balanskravet kan inte fånga det (en härledd kvantitet är självkonsistent per
    // konstruktion), och talet öppnar bytesmålet, besparingen och success fee.
    //
    // Märkningen sätts i api/test-invoice.mjs ur dokumentets textlager. SAKNAS fältet helt är
    // beteendet oförändrat — äldre anropare och fixturer får inte tystas av en märkning de
    // aldrig bar. Finns det, är bara `avlast` giltigt för ett PENGAPÅSTÅENDE; övriga rader
    // faller till add-on-grenen och bär sina pengar i baslinjen utan att hävda en besparing.
    // Fail-closed på påståendet, fail-open på pipelinen (KV-06, KV-07).
    // ⚠️ GRINDEN ÄR RIVEN (2026-09-08, andra blicken före merge). Den krävde
    // `farBaraPengar(item.kvantitetProveniens)`, och vittnet klarar inte verkliga PDF:er:
    // pdfjs lägger VARJE TABELLCELL på egen rad, så antalet står 4 rader från beloppet
    // (microsoft.pdf: «57» rad 29, «15 390,00» rad 33). Mätt: 0 av 75 fakturor har den radform
    // mitt test matade, 62 av 75 har antalet i egen rad, och 55 % av radposterna kunde ALDRIG
    // bli `avlast`. Följden på en KORREKT faktura: 40 842 kr/år bytesmål tystat, `_useLfl`
    // fortfarande sant så tystnaden bar inget skäl, och `buildLikeForLikeReasoning` föll till
    // null → AI:ns egen text ut till kunden. Det är 683-klassen återöppnad av en fix mot
    // fabricerade tal. Riktningen var säker (ingen påhittad besparing) men priset var för högt.
    // Klassificeringen körs kvar i SKUGGA i api/test-invoice.mjs och loggas; den armeras först
    // när vittnet läser KOLUMNER (pdfjs ger x/y per token) i stället för rader. KV-06 äger nu
    // dokumentationen av varför den inte är armerad.
    if (tierKey && tierBenchmarks[tierKey]) {
      const match = { key: tierKey };
      const qty = item.quantity;
      if (qty == null) return null;  // can't compute like-for-like without seat count

      const bm = tierBenchmarks[match.key];
      tierAcc[match.key] = tierAcc[match.key] ?? { quantity: 0, billedRunRate: 0, felBudgetKr: 0, oprisbar: false, benchmarkMonthly: bm.arvoAnnual ?? bm.msrpAnnual };
      tierAcc[match.key].quantity += qty;
      tierAcc[match.key].billedRunRate += runRate(item);
      tierAcc[match.key].felBudgetKr += felBudget(item);
      if (oprisbarProrata(item)) tierAcc[match.key].oprisbar = true;   // fynd 4
    } else {
      // Add-on / unrecognised: pass through at invoice run-rate
      const addonAnnual = Math.round(runRate(item) * billMult);
      addonAnnualTotal += addonAnnual;
      addonLines.push({
        description: item.description,
        amount:      item.amount,
        addonAnnual,
        is_addon:    item.is_addon  ?? false,
        addon_type:  item.addon_type ?? null,
      });
    }
  }

  for (const item of rader) {
    const t = tierAcc[rabattensNiva(item)];
    if (!t) continue;
    t.billedRunRate = Math.max(0, t.billedRunRate + runRate(item));   // mer rabatt än licenser: noll kronor, aldrig ett minuspris
    t.felBudgetKr += felBudget(item);
    t.rabatt = true;
  }

  const tierLines = Object.entries(tierAcc).map(([key, t]) => ({
    key,
    quantity:         t.quantity,
    benchmarkMonthly: t.benchmarkMonthly,
    // Fakturerat à-pris (kr/mån) — normaliserat via billMult oavsett faktureringsperiod.
    // Ges till AI:n så att licensjämförelser görs på RADENS pris, aldrig på den
    // blandade per-seat-totalen (683-kronorsfelet: totalkostnad kallades licenspris).
    // `null` = nivåns per-licenspris går inte att fastställa (fynd 4: en prorata-rad utan
    // fullpris). `lflPrisgap` filtrerar bort den — tystnad, aldrig ett halvmånadsbelopp draget
    // som en prislapp.
    billedUnitMonthly: t.oprisbar
      ? null : Math.round((t.billedRunRate * billMult / 12 / t.quantity) * 100) / 100,
    // ── TOLERANSEN HÄRLEDS UR KÄLLANS AVRUNDNING, INTE UR VÅR EGEN (2026-09-09) ────────────
    // Här stod en fast 0,01 med motiveringen «härledd, inte vald: billedUnitMonthly avrundas
    // till två decimaler». Den härledningen var rätt räknad på FEL avrundning — vår egen, inte
    // källans. Kronorfältets ±0,50 per rad är femtio gånger större vid en licens, och det var
    // därför en kund på exakt listpris kunde få «under» respektive «over» beroende på hur många
    // licenser hen råkade ha. Exakt balanskravets läxa (24 aug), i en annan modul.
    //
    // Två termer, båda mätbara: källans fel skalat till kr/licens/mån, plus vår egen
    // två-decimalsavrundning. Bär raderna öre är första termen NOLL och toleransen blir just
    // den 0,01 kommentaren alltid påstod. Grinden blir alltså VASSARE där fakturan är exakt och   // RK-19
    // slutar falsklarma där den inte är det — ingen avvägning, samma tal räknat rätt.
    tolerans: Math.round(((t.felBudgetKr * billMult / 12 / t.quantity) + 0.01) * 10000) / 10000,
    tierAnnual:       Math.round(t.benchmarkMonthly * t.quantity * 12),
    ...(t.rabatt && { rabatt: true }),   // priset bär en rabatt
  }));

  const suggestedAnnualCost = tierLines.reduce((s, t) => s + t.tierAnnual, 0) + addonAnnualTotal;
  if (suggestedAnnualCost === 0) return null;

  // Dominant tier = the tier with the highest total invoice amount (for supplier label).
  const dominantEntry = tierLines.reduce(
    (best, t) => t.tierAnnual > (best?.tierAnnual ?? 0) ? t : best,
    null
  );

  // ── ETT AVDRAG VI INTE KAN PLACERA (RL-03) ───────────────────────────────────────────────
  // Det kan vara en rabatt på licensen, färre licenser eller en rättelse. Namnger det licensen vet vi inte antalet eller priset, och ligger någon nivå
  // över listpris kan det ta hela skillnaden. Då finns inget pris per licens och ingen besparing. Tre sorters avdrag stör inte: licensradens eget namn
  // till dess à-pris är licenser mindre, «Rabatt Teams Phone» gäller raden «Microsoft Teams Phone Standard», och en öresavrundning flyttar inget pris.
  const styck = (l) => runRate(l) / l.quantity;
  const farreLicenser = (l) => rader.some((p) => p.amount > 0 && p.description === l.description
    && Math.abs(styck(p) - styck(l)) <= felBudget(p) / p.quantity - felBudget(l) / l.quantity + 0.01);
  // Avdraget gäller en annan rad när varje ord i det, utan rabattorden, står på den raden, eller när hela den radens namn står i avdraget. Orden får inte
  // stå på en licensrad: «Rabatt Microsoft 365» kan gälla licensen, fast en annan rad heter «Microsoft 365».
  const ord = (l) => ((l.description ?? '').toLowerCase().match(/[\p{L}\d]+/gu) ?? []).filter((o) => /\p{L}/u.test(o) && !AVDRAGSORD.test(o));
  const ryms = (a, b) => a.every((o) => b.includes(o));
  const gallerAnnat = (l) => lineItems.some((p) => Number(p.amount) > 0 && [[l, p], [p, l]].some(([a, b]) => ryms(ord(a), ord(b)) && !rader.some((r) => nivaAv(r) && ryms(ord(a), ord(r)))));
  const losa = avdrag.filter((l) => rader.includes(l) && Math.abs(runRate(l)) >= 1 && !rabattensNiva(l) && !farreLicenser(l) && !gallerAnnat(l));
  const oklartAvdrag = losa.some(nivaAv) || (losa.length > 0 && tierLines.some((t) => t.billedUnitMonthly == null || riktningFor(t) === 'over'));

  return {
    suggestedAnnualCost: oklartAvdrag ? annualCost : suggestedAnnualCost,
    savingPerYear: oklartAvdrag ? 0 : Math.max(0, annualCost - suggestedAnnualCost),
    oklartAvdrag,
    dominantTierKey: dominantEntry?.key ?? null,
    tierLines: oklartAvdrag ? tierLines.map((t) => ({ ...t, billedUnitMonthly: null })) : tierLines,
    addonLines,
    rabatt: avdrag.some((l) => /(?:rabatt|discount)(?!\p{L})/iu.test(l.description ?? '')),   // fakturan nämner en rabatt, inräknad i ett pris eller inte
  };
}

// Managed Print klickanalys. Benchmarks läses ur BRANCHINDEX.skrivarleasing
// .clickRateBenchmarks (EN källa, regel 1) — aldrig lokala konstanter.
// Svea-läxan (faktura 440192): den gamla versionen hade (a) egna benchmarks som
// motsade prisboken, (b) "X % mer"-copy där formeln räknade andel-av-priset,
// (c) ett syntetiskt intervall (benchmark × 1,15), (d) billingMult-heuristik.
// Allt här är nu bandbaserat, deterministiskt och miniräknar-reproducerbart.


// ── Attribueringslåset: LFL-resonemanget skrivs av KOD, inte AI ────────────────
//
// 683-läxan (NMIT 8840219, två gånger): AI:n kallade den blandade per-seat-
// totalen (licenser + tilläggstjänster) för "licenspris" — TROTS explicit
// ATTRIBUERING-regel i prompten. Promptregler är råd; modellen kan bryta dem.
// Prosakravet är blint för felet (talet finns i prompten — rätt tal, fel etikett).
// Enda hållbara låset: när like-for-like-fakta finns kompletta skrivs hela
// resonemanget deterministiskt — en maskinskriven mening kan inte felattribuera.

/**
 * PRISGAPETS RIKTNING ur LFL-raderna — EN sanning, läst av både prompten och prosan.
 *
 * ⚠️ VARFÖR DEN HÄR FUNKTIONEN FINNS (2026-09-05, ur Atea-kortet).
 * Grundaren visade ett kort där rubriken sa «Marknadsmässigt pris — vi hittar inget prisgap»
 * och brödtexten rakt under sa *«Microsofts eget publika listpris för exakt samma E3-licenser
 * på årsavtal är LÄGRE … Bind om till Microsoft årsavtal så försvinner mellanhandens påslag.»*
 * Mätt: kunden betalade 410,00 kr/anv/mån, Microsofts publika årsavtalspris för E3 är
 * **416,77 kr** (prisboken, `msrpAnnual`). Påståendet var alltså falskt med 6,77 kr per licens
 * och månad — och åtgärden vi föreslog hade KOSTAT kunden pengar.
 *
 * Det var inte modellen som hittade på. **Vi beordrade den.** Promptblocket nedan renderades
 * för VARJE faktura med LFL-underlag och slog fast som premiss att «kunden överprisas», följt
 * av frågan «Varför betalar kunden markant mer än marknadspriset?». En modell som får en falsk
 * premiss och en ledande fråga svarar på frågan. Samma form som den tomma «ANVÄND EXAKT DESSA
 * TAL»-listan (12 aug): ett block skrivet för en gren, renderat i båda.
 *
 * Rätt mönster fanns redan 40 rader upp i samma fil — Atlassian-grenen skriver
 * «KUNDEN ÄR UNDER LISTPRIS. Inget bytespotential.» Regel 1: en sanning per fråga.
 *
 * ⚠️ HÄR STOD: *«Toleransen är HÄRLEDD, inte vald … Allt över 0,01 kr är en verklig skillnad.»*
 * Härledningen var rätt räknad på FEL avrundning — vår egen tvådecimalsavrundning i stället för
 * KÄLLANS. Kronorfältet avrundar varje rad till ±0,50 kr, alltså ±0,50/qty per licens och månad:
 * MÄTT 0,51 vid en licens, femtio gånger den påstådda gränsen. Följden var att en kund på exakt
 * verifierat listpris fick fel riktning i 10 av 12 licensmängder. Kommentaren överlevde fixen i
 * granskningen och intygade då en gräns koden inte längre hade — precis den sortens rad som gör
 * att nästa läsare inte kontrollerar (fynd 2, 2026-09-09).
 *
 * Toleransen är nu HÄRLEDD UR KÄLLAN, per nivå: `felBudgetKr × billMult / 12 / quantity + 0,01`.
 * Bär raden ett avläst öre är första termen noll och gränsen ÄR de 0,01 som alltid påstods.
 * `tolFor` är enda läsvägen (fyra kopior fanns; en följde inte med och nådde kundprosan).
 *
 * FÅNGAR: att vi påstår ett prisgap åt fel håll när radernas egna tal säger motsatsen.
 * BLIND: kräver `billedUnitMonthly` på minst en rad. Utan fakturerat à-pris vet vi inte kundens
 *   pris per licens och returnerar `null` — OKÄNT, aldrig 'under'. Den som läser `null` som
 *   «inget gap» återinför precis felet funktionen finns för.
 *
 * @returns {{ billedAnnual, benchmarkAnnual, gapAnnual, riktning: 'over'|'under'|'lika' }|null}
 */
/**
 * Nivåns tolerans i kr/licens/mån — härledd av `computeLikeForLikeSaasTarget` ur källans egen
 * avrundning. `TOL_FALLBACK` gäller BARA en tierLine som saknar fältet: ett handbyggt objekt
 * eller ett cachat svar från före 2026-09-09; 0,01 var då gränsen för alla nivåer (RK-19).
 *
 * Den bor på modulnivå därför att den hade FYRA kopior — `lflPrisgap` (aggregat och per nivå),
 * `buildLikeForLikeReasoning` och den fasta literalen i prosans `overTiers`. Den sista följde
 * inte med öresfixen och namngav i kundtexten en nivå domen just kallat «lika» (fynd 3).
 */
const TOL_FALLBACK = 0.01;
export const tolFor = (t) => (Number.isFinite(t?.tolerans) ? t.tolerans : TOL_FALLBACK);

/** Nivåns dom: över, under eller på samma pris — mot SIN EGEN tolerans, aldrig en annan. */
export const riktningFor = (t) => {
  const per = t.billedUnitMonthly - t.benchmarkMonthly;
  return Math.abs(per) <= tolFor(t) ? 'lika' : (per > 0 ? 'over' : 'under');
};

export function lflPrisgap(lfl) {
  const tiers = (lfl?.tierLines ?? []).filter(
    (t) => t.quantity > 0 && t.benchmarkMonthly != null && t.billedUnitMonthly != null
  );
  if (tiers.length === 0) return null;          // okänt är inte samma sak som noll

  const billedAnnual    = tiers.reduce((s, t) => s + t.billedUnitMonthly * t.quantity * 12, 0);
  const benchmarkAnnual = tiers.reduce((s, t) => s + t.benchmarkMonthly  * t.quantity * 12, 0);
  const platser = tiers.reduce((s, t) => s + t.quantity, 0);
  // Skillnaden mätt DÄR avläsningen bor: kr per licens och månad.
  const perEnhet = (billedAnnual - benchmarkAnnual) / platser / 12;
  // Aggregatets tolerans är summan av nivåernas felbudgetar, mätt i samma enhet som perEnhet:
  // varje nivås tolerans gånger dess platser, delat på alla platser. En nivå som bär öre bidrar
  // med sin rena 0,01; en som saknar öre bidrar med sin verkliga avrundning (se `tolerans`).
  const aggTolerans = tiers.reduce((s, t) => s + tolFor(t) * t.quantity, 0) / platser;
  const aggRiktning = Math.abs(perEnhet) <= aggTolerans
    ? 'lika' : (perEnhet > 0 ? 'over' : 'under');

  // ⚠️ AGGREGATETS RIKTNING FICK BESKRIVA DEN DOMINANTA NIVÅNS TAL (rättat 2026-09-06, Fables
  // granskning). Prosan citerar ALLTID den dominanta nivåns à-pris och golv — men riktningen
  // togs på summan av alla nivåer. Kört: 5 E3 à 500 kr (ÖVER 416,77) + 40 Basic à 55 kr (under
  // 66,91) gav meningen
  //     «Ni betalar 500 kr … listpris 416,77 kr. Ni ligger alltså UNDER Microsofts listpris.»
  // 500 > 416,77 i samma mening som säger under. Det är Atea-motsägelsen ordagrant, återinförd
  // av fixen för den — och RK-01..08 kunde inte se den, eftersom varje fixtur bar EN nivå.
  //
  // Riktningen mäts nu per nivå. `riktning` (aggregatet) styr promptens premiss, som handlar om
  // BESPARINGEN och därför är en summa. `dominantRiktning` styr PROSAN, som citerar en nivå.
  const dom = tiers.find((t) => t.key === lfl.dominantTierKey) ?? tiers[0];

  // ── TVÅ VÄGAR TILL SAMMA STORHET GAV TVÅ DOMAR (2026-09-09, granskningens fynd 1) ─────────
  // Jag skrev att invarianten «byggs in i returen, så tillståndet inte kan uppstå». Det var ett
  // påstående, inte en mätning. Granskaren fällde det med EN nivå:
  //     5 lic Business Premium, amount 1052 kr/mån  →  riktning 'lika', dominantRiktning 'over'
  //     perEnhet = 0.10999999999997574   per nivå = 0.11000000000001364   tolerans = 0.11
  // `perEnhet` gick via `billedAnnual − benchmarkAnnual` (summera, multiplicera, dividera) medan
  // nivån subtraherar direkt. Flyttalens associativitet lade de två på var sin sida om exakt
  // samma tröskel. Jag band `dominantGapArs` till `domR` och `gapAnnual` till `riktning` — men
  // aldrig `domR` till `riktning`, alltså kvarstod motsägelsen mellan de två domarna.
  //
  // Rätt drag är inte en tredje bindning utan att ta bort den andra vägen: när alla nivåer är
  // ense ÄR deras gemensamma dom aggregatets dom. Aggregatberäkningen används bara när nivåerna
  // faktiskt säger olika, och då finns ingen motsägelse att göra. Med EN nivå kan de två per
  // konstruktion aldrig skilja sig.
  const nivaRiktningar = tiers.map(riktningFor);
  const eniga = new Set(nivaRiktningar).size === 1;
  const riktning = eniga ? nivaRiktningar[0] : aggRiktning;

  // ── ETT TAL FÅR ALDRIG MOTSÄGA SIN EGEN DOM (2026-09-09) ─────────────────────────────────
  // Öresmätningen visade en sista lögn: en kund på exakt listpris utan öresavläsning fick
  // `riktning: 'lika'` bredvid `dominantGapArs: -3`. Domen sa «samma pris», talet sa «tre kronor
  // billigare». Det är OB-19:s form ordagrant — `recommendationType: 'switch'` bredvid
  // `grossSaving: 0` — och en yta som läser det ena bredvid en yta som läser det andra
  // producerar precis den motsägelse grundarens kort bar.
  //
  // «Lika» BETYDER att skillnaden ligger inom vad avläsningen kan bevisa. Då är det enda ärliga
  // talet noll: att visa −3 vore att påstå en precision toleransen just sagt att vi saknar.
  // Invarianten byggs in i returen, så tillståndet inte kan uppstå — aldrig lappas nedströms.
  const domR = riktningFor(dom);
  const gapArs = domR === 'lika'
    ? 0 : Math.round((dom.billedUnitMonthly - dom.benchmarkMonthly) * dom.quantity * 12);
  return {
    billedAnnual:    Math.round(billedAnnual),
    benchmarkAnnual: Math.round(benchmarkAnnual),
    gapAnnual:       riktning === 'lika' ? 0 : Math.round(billedAnnual - benchmarkAnnual),
    riktning,
    dominantRiktning: domR,
    // Den dominanta nivåns EGET årsgap — prosan får aldrig beskriva ett citerat à-pris med
    // summan av alla nivåer. Samma fel, andra fältet.
    dominantGapArs:  gapArs,
    // ── «LIKA» ÄR INTE EN RIKTNING (rättat 2026-09-08, grundarens Microsoft-kort) ─────────────
    // Här stod `new Set(tiers.map(riktningFor)).size > 1`, och 'lika' är ett av tre värden i den
    // mängden. Följden stod på kortet: «Era övriga licensnivåer ligger åt andra hållet» — där den
    // «övriga nivån» var Business Premium på 210,29 kr, EXAKT Microsofts listpris på öret. Åt
    // andra hållet från «under» betyder ÖVER. Kunden låg varken över eller under; de låg precis
    // på. Ett tillstånd som betyder «varken över eller under» behandlat som en riktning —
    // felfamiljen i ett fält jag själv skrev samma morgon.
    //
    // Två fält, för de styr olika meningar och får aldrig slås ihop igen:
    //   blandad   — finns en STRIKT MOTSATT riktning (en över och en under)? Styr påståendet
    //               «åt andra hållet», som annars namnger en riktning ingen nivå har.
    //   heterogen — skiljer sig NÅGON nivå från den dominanta, 'lika' inräknat? Styr att det
    //               absoluta påståendet skopas till den citerade nivån. Att skopa är aldrig fel;
    //               att INTE skopa är fel så snart nivåerna skiljer sig alls (RK-13:s regel,
    //               vars utlösare var för smal).
    blandad:   tiers.some((t) => riktningFor(t) === 'over')
            && tiers.some((t) => riktningFor(t) === 'under'),
    // ── AGGREGATET FÅR INTE TALA FÖR NIVÅER DET INTE BESKRIVER (fynd 3, 2026-09-09) ─────────
    // Jag skrev att «när nivåerna säger olika finns ingen motsägelse att göra». Det var ett
    // påstående, inte en mätning, och granskaren fällde det: E3 40 kr över + Basic 10 kr under
    // ger `riktning: 'lika'` (summan tar ut sig) bredvid `dominantRiktning: 'over'`. Prompten
    // sa då «Det finns INGET prisgap» och FÖRBJÖD modellen att nämna ett lägre pris — medan den
    // kodskrivna prosan i samma svar sa «4 804 kr per år över». Två ytor, två sanningar.
    // Fältet finns för att premissen ska kunna se det aggregatet döljer.
    nagonOver: tiers.some((t) => riktningFor(t) === 'over'),
    heterogen: new Set(tiers.map(riktningFor)).size > 1,
    // ── EN ALLMÄN SATS FÅR INTE RÄKNAS EXISTENTIELLT (2026-09-08, granskningens fynd 2 + 3) ──
    // Första rättningen gav `harLika: tiers.some(... === 'lika' && t.key !== dom.key)`, och prosan
    // skrev «Era ÖVRIGA licensnivåer ligger exakt på listpris» — en sats om ALLA övriga, räknad
    // på att NÅGON är det. Vid tre nivåer blir den falsk, och `blandad` bar samma form: med
    // Premium över, E3 under och Basic exakt på listpris sa kortet «Era övriga licensnivåer
    // ligger åt andra hållet» om en nivå som ligger precis på. Det är grundarens ursprungliga
    // fel, återinfört av fixen för det — en nivå ned.
    //
    // `ovrigaLage` beskriver därför de övriga nivåerna UTTÖMMANDE, så varje mening prosan kan
    // bygga är sann per konstruktion i stället för sann i det fall jag råkade prova.
    ovrigaLage: (() => {
      const ovriga = tiers.filter((t) => t !== dom).map(riktningFor);
      if (ovriga.length === 0) return 'inga';
      const domR = riktningFor(dom);
      const motsatt = domR === 'under' ? 'over' : domR === 'over' ? 'under' : null;
      if (motsatt && ovriga.every((r) => r === motsatt)) return 'alla-motsatt';
      if (ovriga.every((r) => r === 'lika')) return 'alla-lika';
      if (ovriga.every((r) => r === domR)) return 'alla-samma';
      return 'olika';
    })(),
    // ── PENGAR VI MEDVETET INTE PRISSATTE (granskningens fynd 4) ────────────────────────────
    // En rad som namnger en annan licensierad produkt (Office 365, Copilot, Google…) passerar
    // LFL:ens `else`-gren och blir en add-on till fakturapris. Den försvinner alltså ur varje
    // fält här — och på grundarens egen faktura var det 68 % av pengarna, medan prosan påstod
    // absolut att «det finns inget publikt pris att byta ned till». `lasLicensniva` stängde
    // exakt den luckan 8 sep («en diskvalificerad rad gör fakturan blandad — den försvinner
    // inte»); `computeLikeForLikeSaasTarget` hade den kvar öppen. Samma sjukdom, andra modulen.
    oprissattaLicensrader: (lfl?.addonLines ?? [])
      .filter((a) => annanLicensprodukt(a?.description))
      .map((a) => a.description),
  };
}

export const LFL_TIER_LABELS = {
  'business-premium': 'Business Premium', 'business-standard': 'Business Standard',
  'business-basic': 'Business Basic', 'e3': 'E3', 'e5': 'E5',
};

/** "A", "A och B", "A, B och C" — svensk uppräkning, aldrig en kommalista med «och» sist. */
const listaPaSvenska = (rader) => {
  const u = [...new Set(rader.map((r) => String(r).trim()).filter(Boolean))];
  if (u.length <= 1) return u[0] ?? '';
  return `${u.slice(0, -1).join(', ')} och ${u[u.length - 1]}`;
};

const fmtKrUnit = (n) => Number.isInteger(n)
  ? n.toLocaleString('sv-SE')
  : n.toFixed(2).replace('.', ',');

/**
 * Den kodskrivna texten när LFL-fakta är kompletta och avståndet till golvet INTE är en besparing.
 *
 * Vad vi vet, och därför får säga: kundens fakturerade à-pris per licens (avläst ur radbeloppet,
 * bevisat mot fakturans egen aritmetik, SR-07) och Microsofts publika årsavtalspris för samma
 * licens. Vad vi INTE får säga: att priset är «bra» eller «konkurrenskraftigt» — frånvaron av ett
 * bytesmål säger ingenting om huruvida kunden betalar rätt (bibeln 19 + 22 aug, tre ytor samma
 * osanning). Och att ligga UNDER listpris är väntat, inte en triumf: nästan alla företag gör det
 * (Marknadsankaret, 15 aug). Texten säger det rakt ut, så att konstaterandet inte läses som beröm.
 *
 * Ordet «verifierat» används medvetet INTE: det kräver ett datum (BA-09), och `tierLines` bär
 * inget. Formuleringen är därför samma som gap-grenens — «Microsofts publika årsavtalspris».
 */
/**
 * KODSKRIVEN TEXT NÄR PRISET INTE GICK ATT FASTSTÄLLA — tystnad är inte ett alternativ här.
 *
 * ══ GRANSKNINGENS K1 + K3 (2026-09-09) ═════════════════════════════════════════════════════
 * Fynd 4:s fix gjorde en nivå oprissättbar (`billedUnitMonthly: null`) — rätt beslut om FÄLTET,
 * men jag följde inte tillståndet till dess konsumenter. Två grenar, två olika fel, båda mätta
 * genom produktionsvägen:
 *
 *   · `savingPerYear > 0`  → `buildLikeForLikeReasoning` tog sin else-gren och skrev till kunden
 *     *«Era 50 Business Premium-licenser prissätts ÖVER Microsofts publika årsavtalspris …
 *     Skillnaden ligger helt i fakturerat à-pris»* — en RIKTNING och en ATTRIBUTION byggd på
 *     exakt det tal koden just deklarerat ofastställbart.
 *   · annars → `buildInteGapReasoning` returnerade `null`, båda attribueringslåsen hoppade över,
 *     och MODELLENS RÅTEXT gick ut i rummet, PDF:en och mailet. Det är 683-klassen återöppnad —
 *     det bibeln själv kallar värre än ett felriktat påstående.
 *
 * «En fix som inte följs till alla konsumenter är en halv fix» (19 aug), citerad i min egen
 * commit och bruten i samma. Låset måste förbli ARMERAT även när vi inget vet: vi skriver då
 * vad vi VET (antal, nivå, golv) och säger rakt ut att priset per licens inte gick att läsa.
 * Ingen riktning, ingen attribution, inget bytesmål — men aldrig modellens egen text.
 */
function buildOfaststalltPrisReasoning({ supplier, lfl, tiers }) {
  const t = tiers.find((x) => x.key === lfl?.dominantTierKey) ?? tiers[0];
  if (!t) return null;                         // inget underlag alls → LFL-grinden äger fallet
  const label = LFL_TIER_LABELS[t.key] ?? t.key;
  const namn = supplier || 'er nuvarande leverantör';
  if (lfl.oklartAvdrag) {   // inget antal: avdraget kan vara licenser (RL-03)
    return `Vad ni betalar per licens via ${namn} går inte att läsa ur fakturan. Den bär ett avdrag, och vi kan inte säkert säga vad det gäller. `
      + `Microsofts publika årsavtalspris för ${label} är ${fmtKrUnit(t.benchmarkMonthly)} kr per användare och månad. `
      + 'Vi säger inte om ni ligger över eller under det, och rekommenderar därför inget byte.';
  }
  return `Era ${t.quantity} ${label}-licenser via ${namn} går inte att prissätta per licens: `
    + `fakturan bär en delperiodsrad utan à-pris, och ett delperiodsbelopp är inte en prislapp. `
    + `Microsofts publika årsavtalspris för samma licens är ${fmtKrUnit(t.benchmarkMonthly)} kr `
    + `per användare och månad — men vi hävdar ingen riktning mot det talet förrän ert eget `
    + `à-pris går att läsa ur fakturaraderna, och rekommenderar därför inget byte på prisargument.`;
}

/** Står bara vid ett pris som bär en rabatt, och säger inget om andra rabatter på fakturan (RB-02). */
const rabattMening = (niva) => (niva.rabatt ? ' Ert pris är efter rabatt.' : '');

function buildInteGapReasoning({ supplier, lfl, tiers, billingCycleType }) {
  const gap = lflPrisgap(lfl);
  // ⚠️ `return null` HÄR SLÄPPTE UT MODELLENS EGEN TEXT (K1). Utan à-pris vet vi inte vad kunden
  // betalar — men att veta ingenting är ett besked vi ska SKRIVA, aldrig ett hål vi lämnar åt AI:n.
  if (!gap) return buildOfaststalltPrisReasoning({ supplier, lfl, tiers });

  const supplierName = supplier || 'er nuvarande leverantör';
  const dominant = tiers.find(t => t.key === lfl.dominantTierKey && t.billedUnitMonthly != null)
    ?? tiers.find(t => t.billedUnitMonthly != null);
  // ONÅBAR PER KONSTRUKTION, och det ska stå skrivet i stället för att se prövat ut: `gap` är
  // icke-null bara om `lflPrisgap` hittade minst en nivå med `billedUnitMonthly`, och `tiers` är
  // samma mängd. Sabotaget «returnera null här» fäller därför NOLL tester — inte för att grenen
  // är oskyddad utan för att den inte kan nås. Den står kvar som skyddsnät, aldrig som bevis.
  // (Kommentaren på rad ~2360 påstod en gång att en annan null-gren «inte är ett öppet hål i
  // dag». Fynd 4:s fix gjorde den nåbar samma dag. Därför: skäl, inte försäkran.)
  if (!dominant) return buildOfaststalltPrisReasoning({ supplier, lfl, tiers });
  const dLabel = LFL_TIER_LABELS[dominant.key] ?? dominant.key;

  const parts = [
    `Ni betalar ${fmtKrUnit(dominant.billedUnitMonthly)} kr per användare och månad för era ` +
    `${dominant.quantity} ${dLabel}-licenser via ${supplierName} — Microsofts publika ` +
    `årsavtalspris för exakt samma licens är ${fmtKrUnit(dominant.benchmarkMonthly)} kr.` + rabattMening(dominant),
  ];

  // ── VARJE MENING OM «ÖVRIGA NIVÅER» ÄR SANN PER KONSTRUKTION ────────────────────────────
  // Satsen är ALLMÄN («era övriga…»), så den måste räknas allmänt. `ovrigaLage` är uttömmande;
  // varje gren nedan säger exakt vad det läget är. Se lflPrisgap för varför.
  const blandatTillagg = {
    'inga':         '',
    'alla-samma':   '',
    'alla-motsatt': ' Era övriga licensnivåer ligger åt andra hållet, så den samlade bilden är blandad.',
    'alla-lika':    ' Era övriga licensnivåer ligger exakt på listpris.',
    'olika':        ' Era övriga licensnivåer ligger olika i förhållande till listpris, så den samlade bilden är blandad.',
  }[gap.ovrigaLage] ?? '';

  // ── DET VI INTE PRISSATTE SÄGS, DET TIGS INTE IHJÄL ──────────────────────────────────────
  // En rad som namnger en annan licensierad produkt blev en add-on till fakturapris och syns
  // inte i något tal ovan. På grundarens faktura var det 68 % av pengarna. Att nämna den är
  // inte en brasklapp utan premiumsignalen: vi säger vad vi INTE kunde belägga, med skälet.
  const oprissatta = gap.oprissattaLicensrader ?? [];
  const oprissattTillagg = oprissatta.length
    ? ` Era rader för ${listaPaSvenska(oprissatta)} prissätter vi inte — vi har inget verifierat `
      + `publikt svenskt listpris för den produkten, och gissar hellre inte.`
    : '';

  if (gap.dominantRiktning === 'under') {
    parts.push(
      `Ni ligger alltså under Microsofts eget listpris` +
      (billingCycleType === 'monthly' ? `, och det utan årsåtagande` : ``) + `.`
    );
    // ⚠️ «INGET PUBLIKT PRIS SOM ÄR LÄGRE ÄN ERT» ÄR ETT PÅSTÅENDE OM HELHETEN (rättat
    // 2026-09-06, Fables andra granskning). Med blandade nivåer stod det bredvid meningen «era
    // övriga licensnivåer ligger åt andra hållet» — alltså: det finns inget lägre pris, och det
    // finns ett lägre pris, i samma stycke. Fixen som NAMNGAV blandningen lämnade den absoluta
    // satsen kvar; att lägga till en nyansering framför ett absolut påstående upphäver det inte.
    // Satsen skopas nu till den nivå prosan faktiskt citerar.
    const dLabelKort = LFL_TIER_LABELS[dominant.key] ?? dominant.key;
    parts.push(
      `Att ligga under listpris är väntat — de flesta företag förhandlar ned det — så det är ` +
      `inget kvitto på att priset är rätt. Det vi kan säga är att vi inte hittar något publikt ` +
      // ── UTLÖSAREN VAR FÖR SMAL (rättat 2026-09-08) ────────────────────────────────────
      // Satsen skopades bara vid en STRIKT motsättning. Men den är absolut om HELA fakturan, och
      // så snart någon nivå skiljer sig från den citerade — 'lika' inräknat — är den obelagd om
      // de andra. Att skopa är aldrig fel; att inte skopa är fel så fort nivåerna skiljer sig.
      // Oprissatta licensrader skopar lika hårt som en avvikande nivå: satsen är absolut om
      // hela fakturan, och rader vi inte kunde prissätta är per definition obelagda (fynd 4).
      ((gap.heterogen || (gap.oprissattaLicensrader?.length ?? 0) > 0)
        ? `pris som är lägre än ert för era ${dLabelKort}-licenser.`
        : `pris som är lägre än ert, och därför inget byte som sänker kostnaden.`)
    );
  } else if (gap.dominantRiktning === 'lika') {
    // ⚠️ SATSEN VAR OSKOPAD (rättat 2026-09-08, granskningens fynd 1). «Det finns inget publikt
    // pris att byta ned till» gäller HELA fakturan. Jag skopade under-grenen och lämnade den här
    // — halva fixen, i samma commit där jag skrev att en halv fix är sjukdomen. Mätt: Premium på
    // exakt listpris + Basic 4 kr över gav 480 kr/år att byta ned till, medan meningen sa att
    // inget fanns. Samma skopning gäller även när rader lämnats oprissatta.
    const skopa = gap.heterogen || (gap.oprissattaLicensrader?.length ?? 0) > 0;
    parts.push(
      (dominant.rabatt ? `Ni betalar alltså exakt Microsofts listpris efter rabatt. `
        : lfl.rabatt ? `Ni betalar alltså exakt Microsofts listpris. `
        : `Ni betalar alltså exakt Microsofts listpris — inget återförsäljarpåslag, men heller ingen rabatt. `) + (skopa
        ? `För era ${dLabel}-licenser finns inget publikt pris att byta ned till; utrymmet ligger `
          + `i förhandling, inte i ett byte.`
        : `Det finns inget publikt pris att byta ned till; utrymmet ligger i förhandling, `
          + `inte i ett byte.`)
    );
  } else {
    // ⚠️ HÄR STOD «— under den gräns där ett leverantörsbyte är operationellt motiverat».
    // Det var en PÅHITTAD MOTIVERING: funktionen känner inte 500-kronorsgolvet, och grenen är
    // nåbar av flera skäl (avstämningsvetot, add-ons i basen, golvet). Med 450 mot 416,77 kr på
    // 25 licenser blev talet 9 969 kr/år och meningen sa att det låg under en gräns på 500 kr.
    // Reservkortsfelet ordagrant (BK-06/BK-07, 15 aug), begånget i en rättning skriven mot det:
    // en gren som inte VET varför vi stannade får bara säga ATT vi stannade. Att ligga över
    // leverantörens eget listpris är däremot rummets vassaste besked och sägs rakt ut.
    parts.push(
      `Ert à-pris ligger alltså ${Math.abs(gap.dominantGapArs).toLocaleString('sv-SE')} kr per år över ` +
      `Microsofts eget listpris — ovanligt, och värt att ta upp med ${supplierName}. Vår ` +
      `bytesberäkning landar ändå inte i ett verifierat bytesmål i dag, så vi föreslår inget byte ` +
      `här: fyndet går vidare till granskning.`
    );
  }

  return parts.join(' ') + blandatTillagg + oprissattTillagg;
}

export function buildLikeForLikeReasoning({
  supplier, lfl, annualCost, suggestedAnnualCost, savingPerYear, billingCycleType,
}) {
  const tiers = (lfl?.tierLines ?? []).filter(t => t.quantity > 0 && t.benchmarkMonthly != null);
  if (tiers.length === 0) return null;
  // ⚠️ «INGEN BESPARING» ÄR INTE «INGET UNDERLAG» (2026-09-05, Atea-kortet).
  // Raden löd `tiers.length === 0 || !(savingPerYear > 0)` — alltså returnerade låset null i
  // precis det läge där fakta är som MEST kompletta: vi känner kundens à-pris per licens OCH
  // det publika golvet, och har just räknat fram att avståndet är noll eller negativt. AI:ns
  // egen text gick då ut oredigerad till webbkortet, PDF:en och mailet. Felfamiljen i sin
  // renaste form: ett räknat svar som råkar vara noll representerat som «jag vet inget».
  if (!(savingPerYear > 0)) return buildInteGapReasoning({ supplier, lfl, tiers, billingCycleType });

  const supplierName = supplier || 'er nuvarande leverantör';
  const dominant = tiers.find(t => t.key === lfl.dominantTierKey) ?? tiers[0];
  const rest     = tiers.filter(t => t !== dominant);
  const parts = [];

  const dLabel = LFL_TIER_LABELS[dominant.key] ?? dominant.key;
  if (dominant.billedUnitMonthly != null) {
    parts.push(
      `Ni betalar ${fmtKrUnit(dominant.billedUnitMonthly)} kr per användare och månad för era ` +
      `${dominant.quantity} ${dLabel}-licenser via ${supplierName} — Microsofts publika årsavtalspris ` +
      `för exakt samma licens är ${fmtKrUnit(dominant.benchmarkMonthly)} kr.` + rabattMening(dominant)
    );
  } else {
    // ⚠️ HÄR STOD «prissätts ÖVER Microsofts publika årsavtalspris» (granskningens K3). Grenen
    // var dokumenterad som onåbar; fynd 4:s fix gjorde den nåbar, och då påstod den en RIKTNING
    // om exakt det tal koden just kallat ofastställbart. Utan à-pris finns ingen riktning att
    // hävda — hela texten byts mot den ärliga, aldrig bara meningen.
    return buildOfaststalltPrisReasoning({ supplier, lfl, tiers });
  }
  for (const t of rest) {
    const label = LFL_TIER_LABELS[t.key] ?? t.key;
    const billed = t.billedUnitMonthly != null ? `à ${fmtKrUnit(t.billedUnitMonthly)} kr ${t.rabatt ? 'efter rabatt ' : ''}` : '';
    parts.push(`${label}: ${t.quantity} licenser ${billed}mot årsavtalspriset ${fmtKrUnit(t.benchmarkMonthly)} kr.`);
  }

  // ⚠️ «SKILLNADEN LIGGER HELT I À-PRISET» ÄR ETT PÅSTÅENDE OM ALLA NIVÅER (rättat 2026-09-06).
  // Texten leder med den DOMINANTA nivån (störst spend — rätt för namngivningen, RD-09), men den
  // nivån kan ligga UNDER golvet medan hela gapet bärs av en annan. Kört: E3 à 400 kr (under
  // 416,77) + 40 Basic à 100 kr (över 66,91) gav «Ni betalar 400 kr … 416,77 kr … Skillnaden
  // ligger HELT i fakturerat à-pris». Talen står där och går att räkna — men ordet «helt» är
  // osant, och det är spegelbilden av under-grenens fel i den andra grenen.
  //
  // Ledningen ändras INTE: att byta citerad nivå hade kunnat ställa namnet mot talet, vilket är
  // precis det RD-09 låser. I stället namnges den nivå som BÄR gapet.
  // ── EN TREDJE TOLERANS FÖLJDE INTE MED ÖRESFIXEN (2026-09-09, granskningens fynd 3) ───────
  // Jag inventerade öresFÄLTEN och missade det fixen faktiskt ändrade: TOLERANSEN. Här stod en
  // fjärde kopia av den fasta 0,01. Mätt: en Business Premium-nivå med tolerans 0,26 och
  // avvikelse 0,21 döms 'lika' av `lflPrisgap` men namngavs ändå i kundprosan — «Gapet bärs av
  // era Business Premium-licenser» om en nivå vi just sagt ligger på samma pris. Två sanningar
  // om samma fråga (regel 1), och den ena når kunden.
  const overTiers = tiers.filter(t => t.billedUnitMonthly != null
    && t.billedUnitMonthly - t.benchmarkMonthly > tolFor(t));
  const barGapet = overTiers.length > 0 && overTiers.length < tiers.length
    ? overTiers.map(t => LFL_TIER_LABELS[t.key] ?? t.key).join(' och ')
    : null;
  parts.push(
    (barGapet
      ? `Gapet bärs av era ${barGapet}-licenser; övriga nivåer ligger på eller under Microsofts publika årsavtalspris`
      : `Skillnaden ligger helt i fakturerat à-pris mot Microsofts publika årsavtalspris för samma licens`) +
    (billingCycleType === 'monthly' ? ` — ni faktureras månadsvis utan årsåtagande, vilket är en del av gapet.` : `.`)
  );

  if (annualCost > 0 && suggestedAnnualCost > 0) {
    parts.push(
      `På årsbasis: ${Math.round(annualCost).toLocaleString('sv-SE')} kr i dag mot ` +
      `${Math.round(suggestedAnnualCost).toLocaleString('sv-SE')} kr för identisk licensmix — ` +
      `${Math.round(savingPerYear).toLocaleString('sv-SE')} kr utan att en enda funktion ändras.`
    );
  }

  const addonAnnual = (lfl.addonLines ?? []).reduce((s, a) => s + (a.addonAnnual ?? 0), 0);
  if (addonAnnual > 0) {
    parts.push(
      `Era tilläggstjänster (${addonAnnual.toLocaleString('sv-SE')} kr/år) ingår oförändrade i ` +
      `jämförelsen — besparingen avser enbart licenspriset.`
    );
  }

  if (['e3', 'e5'].includes(dominant.key)) {
    parts.push(
      `Saknar ni ${dLabel}-nivåns compliance-funktioner kan en lägre licensnivå sänka kostnaden ` +
      `ytterligare — Arvo verifierar behovet i bytesprocessen.`
    );
  }

  return parts.join(' ');
}

const fmtRate = (n) => String(n).replace('.', ',');
const fmtX    = (n) => n.toFixed(1).replace('.', ',');

export function analyzeClickRates(lineItems, supplierName, invoiceData = null) {
  const bm = BRANCHINDEX.skrivarleasing?.clickRateBenchmarks;
  if (!bm) return null;

  const varItems = (lineItems ?? []).filter(l => l.type === 'variable_usage');
  let bwRate = null, bwAmount = 0;
  let colorRate = null, colorAmount = 0;

  for (const item of varItems) {
    if (!item.quantity || item.quantity === 0) continue;
    const rate = (item.amount ?? 0) / item.quantity;
    const desc = (item.description ?? '').toLowerCase();
    if (/svartvit|bw|b&w|mono|svart|black/.test(desc)) {
      bwRate = Math.round(rate * 10000) / 10000;
      bwAmount = item.amount ?? 0;
    } else if (/färg|color|colour/.test(desc)) {
      colorRate = Math.round(rate * 10000) / 10000;
      colorAmount = item.amount ?? 0;
    }
  }

  if (!bwRate && !colorRate) return null;

  const totalClick  = bwAmount + colorAmount;
  const colorShare  = totalClick > 0 ? colorAmount / totalClick : 0;

  // Gap räknas mot BANDETS TOPP (ärligaste minimum): "X % mer" = (rate − high) / high.
  // Andel-av-priset-formeln ((rate−bm)/rate) får ALDRIG kallas "mer än" (Svea-läxan).
  const bwGapPct    = bwRate    && bwRate    > bm.bw.high
    ? Math.round((bwRate    - bm.bw.high)    / bm.bw.high    * 100) : null;
  const colorGapPct = colorRate && colorRate > bm.color.high
    ? Math.round((colorRate - bm.color.high) / bm.color.high * 100) : null;

  // priceGapScore (0–100, lägre = större gap) viktas på överprisandelen mot bandtopp.
  const bwExcessShare    = bwRate    > bm.bw.high    ? (bwRate    - bm.bw.high)    / bwRate    : 0;
  const colorExcessShare = colorRate > bm.color.high ? (colorRate - bm.color.high) / colorRate : 0;
  const weightedExcess   = (colorShare * colorExcessShare + (1 - colorShare) * bwExcessShare) * 100;
  const priceGapScore    = Math.max(5, Math.round(100 - weightedExcess * 1.5));

  const supplier = supplierName || 'Leverantören';
  const parts = [];

  // Ny avgift/tariff-signal först — leverantörens egen dokumenterade höjning är fyndet.
  // Samma sanning som forensiken (regel 1). PRINT_PERIOD_MULTIPLIER saknade 'one_time' och
  // 'unknown', så `?? 12` annualiserade en engångsfaktura tolv gånger.
  const periodMultiplier = perioderPerAr(invoiceData?.billingPeriod);
  const feeSignals = detectFeeSignals(lineItems, periodMultiplier);
  for (const sig of feeSignals) {
    // Enheten var påstådd, inte avläst: «kr/mån» skrevs ut även på kvartals- och årsfakturor, och
    // årstalet räknades ur en gissad faktor. Utan bestämd period och löpande rad hävdar vi inget
    // årstal alls — beloppet står kvar med sin sanna enhet.
    parts.push(sig.annualImpact != null
      ? `Notera: leverantören har själv markerat en ny avgift på fakturan — "${sig.description}", ${sig.amount.toLocaleString('sv-SE')} kr per faktureringsperiod = ${sig.annualImpact.toLocaleString('sv-SE')} kr/år. En nyinförd kostnadspost är alltid förhandlingsbar.`
      : `Notera: leverantören har själv markerat en ny avgift på fakturan — "${sig.description}", ${sig.amount.toLocaleString('sv-SE')} kr. En nyinförd kostnadspost är alltid förhandlingsbar.`);
  }

  if (colorRate && colorRate > bm.color.high) {
    parts.push(`${supplier} fakturerar er ${fmtRate(colorRate)} kr/sida för färgutskrifter — ${fmtX(colorRate / bm.color.high)}–${fmtX(colorRate / bm.color.low)}× marknadsbandet för kommersiella SMF-klickavtal, ${fmtRate(bm.color.low)}–${fmtRate(bm.color.high)} kr/sida (estimat, maj 2026).`);
  }
  if (bwRate && bwRate > bm.bw.high) {
    parts.push(`Svartvita sidor kostar er ${fmtRate(bwRate)} kr/sida — marknadsbandet är ${fmtRate(bm.bw.low)}–${fmtRate(bm.bw.high)} kr/sida (${fmtX(bwRate / bm.bw.high)}–${fmtX(bwRate / bm.bw.low)}×).`);
  }

  // Maskinhyran — fakturans största fasta rad ska inte passera oanalyserad.
  let lease = null;
  const leaseLine = (lineItems ?? []).find(
    l => l.type === 'recurring_subscription' && /hyra|leasing|lease/i.test(l.description ?? '')
  );
  if (leaseLine && leaseLine.unitPrice > 0) {
    const contractMonths = Number((leaseLine.description ?? '').match(/avtal:?\s*(\d+)\s*mån/i)?.[1] ?? 0) || null;
    lease = {
      perMachineMonthly: leaseLine.unitPrice,
      machineCount:      leaseLine.quantity ?? 1,
      contractMonths,
      bandLow:  bm.leasePerMachineMonthly.low,
      bandHigh: bm.leasePerMachineMonthly.high,
    };
    const leaseBits = [];
    if (leaseLine.unitPrice > bm.leasePerMachineMonthly.high) {
      leaseBits.push(`Maskinhyran ${leaseLine.unitPrice.toLocaleString('sv-SE')} kr/mån per maskin ligger över A4-normen ${bm.leasePerMachineMonthly.low}–${bm.leasePerMachineMonthly.high} kr/mån — är maskinerna A3 kan nivån vara motiverad; ange modell i offertsteget så jämför vi exakt.`);
    }
    if (contractMonths && contractMonths > bm.contractMonthsNorm) {
      leaseBits.push(`Bindningstiden ${contractMonths} månader överstiger marknadsnormen ${bm.contractMonthsNorm} — förhandlingsbart vid förnyelse.`);
    }
    if (leaseBits.length) parts.push(leaseBits.join(' '));
  }

  parts.push(`Klickpriset är ett kontraktspris och gäller oberoende av volym.`);

  // Besparingsband per år, deterministiskt ur fakturans egna rader:
  // rad-besparing = radbelopp × (rate − mål) / rate, mål = bandtopp (low-änden) resp. bandbotten (high-änden).
  // Annualisering via explicit fakturaperiod — ALDRIG härledd ur en kvot (Svea-läxan).
  const savePerMonth = (amount, rate, target) =>
    amount > 0 && rate > target ? amount * (rate - target) / rate : 0;
  const lowMonthly  = savePerMonth(bwAmount, bwRate, bm.bw.high) + savePerMonth(colorAmount, colorRate, bm.color.high);
  const highMonthly = savePerMonth(bwAmount, bwRate, bm.bw.low)  + savePerMonth(colorAmount, colorRate, bm.color.low);
  let estimatedAnnualSavingsLow  = Math.round(lowMonthly  * periodMultiplier);
  let estimatedAnnualSavingsHigh = Math.round(highMonthly * periodMultiplier);
  if (estimatedAnnualSavingsHigh <= 2000) {
    estimatedAnnualSavingsLow = null;
    estimatedAnnualSavingsHigh = null;
  }

  return {
    bwRate,    bwBand:    bm.bw,    bwGapPct,
    colorRate, colorBand: bm.color, colorGapPct,
    colorSharePct: Math.round(colorShare * 100),
    priceGapScore,
    estimatedAnnualSavingsLow,
    estimatedAnnualSavingsHigh,
    // Bakåtkompatibelt alias = konservativa änden (bandtopp). Kundytor visar BANDET.
    estimatedAnnualSavingsGross: estimatedAnnualSavingsLow,
    feeSignals,
    lease,
    benchmarkSource: bm.source,
    reasoning: parts.join(' '),
  };
}

// Deterministisk saas-finance-rekommendation (Fortnox/Spiris rätt-storlek). Ren funktion av fakturan
// + verifierade publika priser — ingen AI, ingen estimerad matris. Advisory/review: besparingen
// är en verifierad prisskillnad men realiseras först när kunden bekräftat att behovet ryms.
function saasFinanceRecommendation(input) {
  const zeroUsage = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  const rs = saasFinanceRightsizing(input.invoice?.lineItems ?? []);
  if (!rs) {
    // Ingen nivå med en köpbar nivå under sig (Fortnox stege utgick 30 nov) → inget byte, inga tal (aldrig den estimerade
    // matrisen). Inte offertläget: «Kräver offert — volymdata behövs» vore falskt, för listpriset finns (FX-04).
    return {
      shouldSwitch: false, requiresQuote: false, recommendationType: 'no_action',
      reasoning: 'Fakturan gäller ert bokföringssystem. Vi har inget byte att lägga fram för det.',
      revisionGate: 'audited', saasFinanceRightsizing: null,
      suggestedSupplier: null, suggestedAnnualCost: null, savingPerYear: null,
      grossSaving: null, arvoFee: null, netSaving: null, optimizationSaving: null,
      licenseOverage: null, overageSavings: null, confidence: 'low', switchSteps: [],
      benchmark: null, usage: zeroUsage,
    };
  }
  // Igenkänt paket → advisory optimize. Siffran är VERIFIERAD (prisskillnad) men i review:
  // optimizationSaving hålls null tills kunden bekräftat (rådgivande revisor). Potentialen
  // lever i saasFinanceRightsizing.annualSaving + den kodskrivna reasoning-texten.
  return {
    shouldSwitch: false, requiresQuote: false, recommendationType: 'optimize',
    reasoning: rs.reviewPrompt, revisionGate: 'audited', saasFinanceRightsizing: rs,
    suggestedSupplier: `${rs.vendor} ${rs.targetPaket}`, suggestedAnnualCost: null,
    savingPerYear: null, grossSaving: null, arvoFee: null, netSaving: null,
    optimizationSaving: null, licenseOverage: null, overageSavings: null,
    confidence: 'high', switchSteps: [], benchmark: null, usage: zeroUsage,
  };
}

// Offert-svar för Google Workspace med VERIFIERAD M365-referens. Google publicerar publikt listpris
// ENBART i USD; SEK ligger bakom signup-funnelns auth-grind (recon 2026-06-17, 3 sonder). Vi vägrar
// FX-gissa en SEK-besparing mot kund (regel 3/4) → ingen Google-siffra, ingen påstådd besparing. MEN:
// den bevisade datan (M365, verifierat SEK) agerar benchmark för den obevisade — kortet bär vad den
// LIKVÄRDIGA Microsoft-sviten kostar i SEK för kundens volym. Talet är Microsofts pris, kodskrivet ur
// verifierad data (ingen AI, ingen FX) och uttryckligen INTE ett påstående om Googles pris.
function googleWorkspaceQuoteResponse(input, googleTierKey) {
  const zeroUsage = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  const seats = deriveGoogleSeats(input?.invoice ?? null);
  const m365 = m365EquivalentForGoogle(googleTierKey, seats);

  const ref = m365
    ? `Som verifierad referens: närmaste likvärdiga Microsoft-svit, ${m365.m365TierLabel}, kostar ` +
      `${m365.perSeatMonthlyLabel} kr per användare och månad (Microsofts publika listpris vid årsavtal` +
      `${m365.lastVerified ? `, verifierat ${m365.lastVerified}` : ''})` +
      (m365.monthlyTotal != null
        ? ` — ${m365.monthlyTotalLabel} kr per månad för era ${m365.seats} användare`
        : '') +
      `. Det är Microsofts pris för den likvärdiga sviten, inte ert Google-pris. `
    : '';

  return {
    shouldSwitch: false, requiresQuote: true, recommendationType: 'requires_quote',
    reasoning:
      'Ni kör Google Workspace. Google publicerar bara listpris i amerikanska dollar offentligt — ' +
      'ert faktiska pris i kronor sätter Google bakom inloggning, så vi visar ingen Google-siffra vi inte ' +
      'kan verifiera. ' + ref +
      'Ladda upp eller koppla ert Google-avtal så jämför vi mot ert faktiska pris i en offert.',
    revisionGate: 'audited', m365Equivalent: m365,
    suggestedSupplier: null, suggestedAnnualCost: null,
    grossSaving: null, arvoFee: null, netSaving: null, savingPerYear: null,
    optimizationSaving: null, licenseOverage: null, overageSavings: null,
    confidence: 'low', switchSteps: [], benchmark: null, usage: zeroUsage,
  };
}

// Deterministisk saas-creative-rekommendation (Adobe Creative Cloud). Ingen AI, ingen FX. Enda kundsynliga
// siffran är skillnaden mellan TVÅ verifierade publika Adobe-listpriser (exkl moms) — All Apps → Single App.
// SKU-medvetet (team direkt exkl / individ ÷1,25). Igenkänns ingen Adobe-rad → talfritt offert-läge.
function adobeCreativeRecommendation(input) {
  const zeroUsage = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  const base = {
    shouldSwitch: false, revisionGate: 'audited', suggestedAnnualCost: null,
    grossSaving: null, arvoFee: null, netSaving: null, savingPerYear: null,
    optimizationSaving: null, licenseOverage: null, overageSavings: null,
    confidence: 'low', switchSteps: [], benchmark: null, usage: zeroUsage,
  };
  const lineItems = input.invoice?.lineItems ?? [];
  const plan = detectAdobePlan(lineItems);
  if (!plan) {
    return {
      ...base, requiresQuote: true, recommendationType: 'requires_quote', adobeRightsizing: null, suggestedSupplier: null,
      reasoning: 'Vi ser en kreativ-mjukvarufaktura men kan inte säkert läsa vilket Adobe-paket ni ligger på ur raderna. ' +
        'Vi gör en manuell genomgång mot Adobes verifierade publika listpriser (adobe.com/se) istället för en siffra vi inte kan stå för — ' +
        'ladda upp en tydligare faktura så rätt-storlekar vi ert abonnemang.',
    };
  }
  const seats = deriveAdobeSeats(input.invoice);
  const rs = adobeRightsizing(lineItems, seats);
  if (rs) {
    // All Apps → Single App: verifierad exkl-moms prisskillnad, ADVISORY (optimizationSaving null tills bekräftat).
    return {
      ...base, requiresQuote: false, recommendationType: 'optimize', adobeRightsizing: rs,
      suggestedSupplier: `Adobe ${rs.targetLabel}`, confidence: 'high', reasoning: rs.reviewPrompt,
    };
  }
  // Igenkänt Adobe-paket UTAN nedförsäljning (redan Single App/Acrobat) → verifierad referens, talfri besparing.
  const listEx = adobeListExVat(plan.sku, plan.tier);
  const unit = plan.sku === 'team' ? 'kr/licens/mån' : 'kr/användare/mån';
  return {
    ...base, requiresQuote: true, recommendationType: 'requires_quote', adobeRightsizing: null, suggestedSupplier: null,
    reasoning: listEx
      ? `Ni kör Adobe på ett enskilt program-/instegspaket. Adobes verifierade listpris för den nivån är ` +
        `${new Intl.NumberFormat('sv-SE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(listEx)} ${unit} exkl moms ` +
        `(adobe.com/se). Det finns ingen lägre Adobe-nivå att rätt-storleka mot — vill ni jämföra mot Figma/Canva gör vi en offertgenomgång.`
      : 'Ni kör Adobe Creative Cloud. Vi gör en manuell genomgång mot verifierade listpriser och alternativ (Figma/Canva).',
  };
}

// Dropbox/Box-korselden: arkitektonisk substitutionsinsikt, INGEN påhittad SEK-besparing (USD → ingen FX).
function storageSubstitutionResponse(sub) {
  const zeroUsage = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  return {
    shouldSwitch: false, requiresQuote: true, recommendationType: 'requires_quote',
    reasoning: `${sub.usdPain} ${sub.substitution} ${sub.note}`,
    revisionGate: 'audited', storageSubstitution: sub,
    suggestedSupplier: null, suggestedAnnualCost: null,
    grossSaving: null, arvoFee: null, netSaving: null, savingPerYear: null,
    optimizationSaving: null, licenseOverage: null, overageSavings: null,
    confidence: 'low', switchSteps: [], benchmark: null, usage: zeroUsage,
  };
}

// ══ VALUTAGRINDEN BOR HÄR, INTE I API-LAGRET (2026-09-10) ═══════════════════════════════════
// Första versionen nollade bytesmålet i `api/test-invoice.mjs`. RD-08 fällde den omedelbart, och
// vakten hade rätt: bytesmålets NAMN ägs av den här modulen, som också räknar dess TAL (regel 2).
// Skrivs namnet någon annanstans kan namn och tal peka på olika nivåer — det var buggen 28 juni,
// och att jag satte fältet till `null` snarare än till ett namn gör inte api-lagret till ägare.
//
// Grinden sitter därför som ett hölje runt HELA `recommend()`. Fem av returvägarna går utanför
// `withForensics`, så den var ingen strypning; höljet är den enda punkt varje väg måste passera.
//
// VAD DEN GÖR: en kurs som inte får prissätta (lib/fxfarskhet.js) river hela påståendet — beslut,
// tal, mål OCH etikett. Kundens egna belopp står kvar; det är bara SKILLNADEN mot ett alternativ
// som går genom kursen, och den skillnaden är vad vi säljer på. Mätt på Microsoft-fakturan 9 sep:
// besparingen var 3 414 kr av 97 531 = 3,5 %, alltså i samma storleksordning som ett kursfel på
// några procent. Fail-closed på PÅSTÅENDET, fail-open på pipelinen (FX-15, motprov i samma test).
export async function recommend(input, opts = {}) {
  const svar = avdragsgrind(input, planvalsgrind(input, await recommendUtanValutagrind(input, opts)));
  if (!input?.fxSparr || !svar || typeof svar !== 'object') return svar;
  console.warn(`[guard:fx] ${input.fxSparr} — besparingspåståendet rivs: en kurs vi inte kan datera `
    + 'får inte bära kundens pengar');
  return {
    ...svar,
    shouldSwitch: false,
    recommendationType: 'no_action',
    savingPerYear: null,
    estimatedAnnualSaving: null,
    suggestedAnnualCost: null,
    suggestedSupplier: null,
    fxSparr: input.fxSparr,
    // Mains byte går också genom valutagrinden (sextonde blicken på S1, Ö-1). Spridningen ovan kopierar symbolen,
    // så utan den här raden prövade sanitetsvakten ett byte som valutagrinden just rivit, och en mobilfaktura i EUR
    // med en kurs som inte är färsk gick till granskning där main analyserar den (FV-A20).
    ...(svar[OGRINDAT_BYTE] ? { [OGRINDAT_BYTE]: { ...svar[OGRINDAT_BYTE], shouldSwitch: false, savingPerYear: null,
      suggestedAnnualCost: null } } : {}),
  };
}

// ══ PLANVALSGRINDEN (grundarbeslut 2026-11-04, «stäng av vid källan»; flyttad hit 2026-11-11) ══════
// I en kategori där bytesmålet är kategorins golv (`bytesmalMotKategorigolv`, i dag mobil) mäter golvet
// planvalet, inte priset: 349-planen till exakt listpris fick «byte till 269» och 9 600 kr, en nedgradering
// räknad som besparing. Ingen kod läser i dag kundens abonnemang ur fakturan, så inget byte räknas.
//
// Grinden satt förut inne i den deterministiska grenen, som bara nås när modellen svarat ja och en
// primärkomponent finns. Modellens nej och en kombinerad faktura utan primärkomponent gick runt den
// (sjätte blicken, H1-1 och H1-4). Nu är den ett hölje runt varje returväg, samma form som
// valutagrinden, och den slår till oavsett vad modellen svarade (FV-A1, PG-01).
//
// Poängen nollas också: den räknades mot kategorins golv, alltså mot samma planval (FV-A5).
export const OGRINDAT_BYTE = Symbol('ogrindatByte');

export function planvalsgrind(input, svar) {
  if (!svar || typeof svar !== 'object') return svar;
  if (BRANCHINDEX[input?.categorized?.category]?.bytesmalMotKategorigolv !== true) return svar;
  console.log(`[planvalsgrind] ${input.categorized.category}: bytesmålet vore kategorins golv utan bekräftat abonnemang → inget bytestal (fail-closed)`); // PG-01, FV-A1
  const bredband = (Number(input?.invoice?.secondaryComponentMonthly) || 0) > 0;
  return {
    ...svar,
    shouldSwitch: false,
    recommendationType: 'no_action',
    suggestedAnnualCost: null,
    suggestedSupplier: null,
    savingPerYear: 0,
    healthScore: null,
    savingsBreakdown: null,
    planvalsgrind: 'bytesmålet vore kategorins billigaste produkt, och kundens produkt är inte bekräftad',
    // MAINS PRÖVNING STÅR KVAR UNDER GRINDEN (femtonde blicken på S1, Å-1; bibelns regel 13: en ny prövning läggs
    // ovanpå mains, aldrig i stället för den). Bytet grinden nollar är det tal sanitetsvakten i api/test-invoice.mjs
    // prövade på main. Utan det gick 18 kombinerade mobilfakturor som main höll i granskning `auto`, och varje
    // förexisterande fel på dem blev vanligare (Y-1, Z-2, Å-1). Talet bärs under en symbolnyckel: det följer med
    // varje spridning av objektet men serialiseras aldrig (OG-01). Svaret till kunden byggs i dag ur en uttrycklig
    // fältlista (api/test-invoice.mjs, `recommendation: {`), så ett vanligt fält hade inte heller nått svaret; symbolen
    // är skyddet för cachen, raden och en framtida spridning, och genom handlern syns den inte (SB2 fällde bara OG-01).
    // FV-A20 prövar routningen.
    [OGRINDAT_BYTE]: {
      shouldSwitch: svar.shouldSwitch === true,
      savingPerYear: svar.savingPerYear ?? null,
      suggestedAnnualCost: svar.suggestedAnnualCost ?? null,
    },
    // Modellens egen prosa får inte erbjuda bytet grinden just stoppat: texten skrivs av koden (FV-A4).
    reasoning: bredband ? `${PLANVALS_MENING} ${BREDBAND_EJ_PRISSATT}` : PLANVALS_MENING,
  };
}

/**
 * AVDRAGSGRINDEN (RL-03). Bär fakturan ett avdrag vi inte kan placera finns varken pris per licens eller säkert antal, så inget tal som bygger på dem får
 * nå kunden. Modellen kan svara med egna belopp utan att be om ett byte, och då kördes inget av kodens steg: «12 000 kr i möjlig nettobesparing» (O-1).
 * Svaret byggs därför på nytt av det som inte rör priset. Ett nytt fält i modellens svar följer inte med förrän det skrivs in här.
 */
export function avdragsgrind(input, svar) {
  const lfl = input?.invoice?.likeForLikeTarget;
  if (!svar || typeof svar !== 'object' || lfl?.oklartAvdrag !== true) return svar;
  const { forensicFindings, leadFinding, m365Rightsizing, nonPrimaryAnnual, confidence, benchmark, usage } = svar;
  return {
    forensicFindings, leadFinding, m365Rightsizing, nonPrimaryAnnual, confidence, benchmark, usage,
    shouldSwitch: false, recommendationType: 'no_action', requiresQuote: false,
    suggestedSupplier: null, suggestedAnnualCost: null, savingPerYear: 0, switchSteps: [],
    oklartAvdrag: true,
    reasoning: buildLikeForLikeReasoning({ supplier: input.categorized?.normalizedSupplier, lfl, savingPerYear: 0 }),
  };
}

async function recommendUtanValutagrind(input, opts = {}) {
  if (!input?.customer || !input?.categorized) {
    throw new RecommenderError(
      'input måste innehålla customer + categorized + invoice'
    );
  }

  // Forensik-inversionen (universell): läs kundens EGEN faktura djupare än deras ekonomiansvarig.
  // Category-agnostiskt, Zero Trust (talet ur kundens egen rad) → får rida med på VARJE svar, även
  // oreviderade offert-kategorier (egna rader ≠ marknadstal; revisionsgrindens tystnad gäller ej dem).
  // Sätts ALDRIG i reasoning-copyn — lever i forensicFindings/leadFinding (sifferrevisorns talfri-krav intakt).
  // Perioden skickas som den ÄR; forensiken härleder faktorn ur lib/faktureringsperiod.js.
  // Här stod `billingPeriod === 'annual' ? 1 : 12`, vilket gångade varje KVARTALSfaktura med 12.
  // ── EN BERÄKNING PER FAKTURA (2026-09-05) ─────────────────────────────────────────────────
  // api-lagret räknar numera forensiken FÖRE triage-grenarna, så att de 16 utgångar som
  // returnerar innan den här raden också kan bära sitt fynd. Räknade vi om den här hade vi två
  // beräkningar av samma sak i produktionsvägen — LFL-felets form (fyra kopior av samma matte,
  // varav produktionen körde den sviten inte låste). Skickas `input.forensik` in använder vi
  // den; annars räknar vi själva, så att cli, batch och sviten fungerar oförändrat.
  const forensicFindings = Array.isArray(input.forensik)
    ? input.forensik
    : detectForensicFindings(input.invoice?.lineItems, {
      billingPeriod: input.invoice?.billingPeriod ?? null,
      // Leverantören behövs för kravbrevets adressat — samma namn kortet visar.
      supplier: input.normalizedSupplier || input.invoice?.supplier || null,
      fakturadatum: input.invoice?.date ?? null,
    });
  const leadFinding = forensicFindings[0] ?? null;
  const withForensics = (resp) => (resp && typeof resp === 'object' ? { ...resp, forensicFindings, leadFinding } : resp);

  // Revisionsgrinden (regel 4 som arkitektur): oreviderade kategorier får ALDRIG
  // visa siffror — de faller till ärligt offert-läge med talfri copy, före all
  // beräkning och före AI-anropet. Väg in: dedikerad regressionssvit + grönt i
  // sifferrevisorn. Se lib/revision-gate.js.
  {
    const _cat = input.categorized.category;
    if (!isAudited(_cat)) {
      console.log(`[revisionsgrind] '${_cat}' är oreviderad → offert-läge utan siffror`);
      return withForensics(ungatedQuoteResponse(_cat, CATEGORIES[_cat]?.label ?? null));
    }
  }

  // ── saas-finance: deterministisk rätt-storleks-rådgivning (Fortnox) ────────────
  // Ingen AI, ingen estimerad matris. Enda kundsynliga siffran är skillnaden mellan TVÅ
  // verifierade publika listpriser per leverantör (lib/saas-finance-rightsizing.js, vaktade veckovis).
  // Igenkänns inget paket → talfritt offert-läge — det ESTIMERADE matrisvärdet når ALDRIG kund.
  if (input.categorized.category === 'saas-finance') {
    return withForensics(saasFinanceRecommendation(input));
  }

  // ── molnväxel: deterministisk växel-rekommendation (Vallgrav-kategorin) ─────────
  // Ingen AI, ingen FX. Kundens faktiska per-användare-kostnad (normaliserad, exkl moms) mot Telias
  // verifierade instegsgolv + exakta tilläggspriser. Normaliseringen föder även den k-anonyma
  // tvärkund-jämförelsen (Vallgraven) via lib/telekom-normalize.js.
  if (input.categorized.category === 'molnvaxel') {
    return withForensics(molnvaxelRecommendation(input));
  }

  // ── loneadmin: deterministisk löne-rätt-storlek mot Fortnox Löns verifierade golv ──
  // Ingen AI, ingen FX. Kundens faktiska per-anställd-kostnad (exkl moms) mot Fortnox Löns
  // verifierade publika listpris (prisboken, vaktat i lib/verifiers/fortnox-lon.mjs).
  // Igenkänns inget anställningsantal → talfritt offert-läge.
  if (input.categorized.category === 'loneadmin') {
    return withForensics(loneadminRecommendation(input));
  }

  // ── saas-creative: Adobe Creative Cloud rätt-storlek (verifierad exkl-moms prisskillnad) ──
  // Ingen AI, ingen FX. B2B exkl moms (team direkt, individ ÷1,25). All Apps → Single App-rådgivning
  // (advisory/review). Igenkänns ingen Adobe-rad → talfritt offert-läge.
  if (input.categorized.category === 'saas-creative') {
    return withForensics(adobeCreativeRecommendation(input));
  }

  // ── saas-substitution: Dropbox/Box (molnlagring i USD) → arkitektonisk substitutionsinsikt ──
  // Dropbox prissätter Sverige i USD → ingen FX-besparing (Zero Trust). Istället: smärtpunkten (USD-FX,
  // dolda valutapåslag) + att lagring redan ingår i M365. Vi slår ut överflödig SaaS med saas-productivity.
  if (input.categorized.category === 'saas-productivity') {
    const _sub = detectStorageSubstitution(
      input.invoice?.lineItems ?? [], input.categorized?.normalizedSupplier ?? null, input.customer?.hasM365 === true,
    );
    if (_sub) {
      console.log(`[saas-substitution] ${_sub.vendor}-faktura → arkitektonisk substitutionsinsikt (ingen FX-besparing)`);
      return withForensics(storageSubstitutionResponse(_sub));
    }
  }

  // ── google-sek-grind: Google Workspace saknar verifierat publikt SEK-pris ──────
  // Google publicerar publikt listpris ENBART i USD ($7/$14/$22, verifierat 2026-06-17);
  // det faktiska SEK-priset ligger bakom signup-funnelns auth-grind (3 recon-sonder, 0 publikt
  // SEK). Att FX-konvertera USD → en kundsynlig SEK-besparing vore en gissning mot kund (förbjudet,
  // regel 3/4). Tills Google ger verifierbart SEK håller vi tyst: talfritt offert-läge. M365
  // (SEK-satt av Microsoft SE) fortsätter tala oförändrat. USD-ankaret vaktas i fabriken.
  if (input.categorized.category === 'saas-productivity') {
    const _gwKey = getDominantSaasTierKey(
      input.invoice?.lineItems ?? [],
      input.invoice?.licenseType ?? null,
      input.invoice?.saasProductFamily ?? null,
    );
    // Grinda på TIER-nyckel ELLER på LEVERANTÖR. Buggen 2026-06-28: en Google-faktura vars
    // rader inte bar "Google Workspace" i licenstyp/familj fick _gwKey=null → föll till den
    // allmänna M365-golvade benchmarken och fick en PÅHITTAD SEK-besparing (Google→M365, regel 3/4-
    // brott). Leverantörsnamnet "Google" är ett lika starkt USD-only-bevis — grinda på det också.
    const _supplier = (input.categorized.normalizedSupplier ?? '').toLowerCase();
    const _isGoogleSupplier = /\bgoogle\b/.test(_supplier);
    const _isGoogleTier = typeof _gwKey === 'string' && _gwKey.startsWith('google-');
    if (_isGoogleTier || _isGoogleSupplier) {
      const gwKey = _isGoogleTier ? _gwKey : 'google-standard';   // default-tier för M365-referensen
      console.log(`[google-sek-grind] Google Workspace (${_isGoogleTier ? 'tier' : 'leverantör'}) saknar verifierat publikt SEK-pris → offert-läge (verifierad M365-referens)`);
      return withForensics(googleWorkspaceQuoteResponse(input, gwKey));
    }
  }

  // Hämta live SEK/USD-kurs för USD-prissatta produkter (Atlassian, Slack, Zoom, Google).
  // Microsoft-priser är SEK-satta av Microsoft SE och behöver ingen konvertering.
  const fxResult = await getSekRate(opts.kvStore ?? null);
  const sekPerUsd = fxResult.rate ?? FALLBACK_RATE_USD_SEK;
  if (fxResult.source === 'fallback') {
    console.warn(`[recommend] Använder fallback FX-kurs ${sekPerUsd} SEK/USD`);
  }

  const rawBenchmark = await getBenchmark({
    category: input.categorized.category,
    industry: input.customer.industry,
    employees: input.customer.employees,
  });

  // Bredband-benchmark är HASTIGHETSBASERAD och härleds ur tele2Verified (regel 1) — ingen
  // industry×size-matris finns längre. Utan känd hastighet finns ingen verifierbar benchmark
  // (Zero Trust: ingen gissad siffra). Fiberpris beror på hastighet/nät, inte bolagets storlek.
  const connectionSpeedMbit = input.invoice?.connectionSpeedMbit ?? null;
  let benchmark = rawBenchmark;
  if (input.categorized.category === 'bredband') {
    benchmark = connectionSpeedMbit > 0 ? bredbandSpeedBenchmark(connectionSpeedMbit) : null;
  }

  // License tier override for saas-productivity / saas-devtools: swap generic p25
  // for tier-specific pricing so savings reflect what customers can actually achieve.
  // saas-productivity → msrpAnnual (Microsoft public annual list price)
  // saas-devtools     → msrpAnnual (public direct price — Arvo facilitates, not resells)
  const licenseType       = input.invoice?.licenseType ?? null;
  const billingCycleType  = input.invoice?.billingCycleType ?? null;
  const pricePerSeatMonthly = input.invoice?.pricePerSeatMonthly ?? null;
  const isSaasDevtools    = input.categorized.category === 'saas-devtools';
  let   saasLicenseTierKey = null;
  let   saasTierBm         = null;
  let   saasNonLicenseAddonAnnual = 0;  // recurring add-ons that aren't an M365 tier (backup, security…)

  // OBS: rawBenchmark kan vara null för saas-devtools (ingen matrix i branchindex).
  // Tier-override bygger benchmark från grunden om tier hittas — rawBenchmark krävs EJ.
  if (['saas-productivity', 'saas-devtools'].includes(input.categorized.category)) {
    const _lineItems = input.invoice?.lineItems ?? [];
    const dominantTierKey = getDominantSaasTierKey(_lineItems, licenseType, input.invoice?.saasProductFamily ?? null);
    // AI context uses dominant tier (like-for-like): benchmarks the customer against the SAME tier
    // at Microsoft public list price. No downgrade in the AI's pricing context.
    // SAAS_DOWNGRADE_TARGET is only used for the advisory tierOptimizationSaving calculation.
    saasLicenseTierKey = dominantTierKey;

    // Non-license add-ons (backup, security, etc.) are pass-throughs:
    // excluded from the savings calculation but added back to suggestedAnnualCost.
    if (input.categorized.category === 'saas-productivity') {
      let _nonTierMonthly = 0;
      for (const item of _lineItems) {
        if (item.type !== 'recurring_subscription') continue;
        if (!getSaasLicenseTierKey(item.description ?? '', null)) {
          _nonTierMonthly += item.amount ?? 0;
        }
      }
      saasNonLicenseAddonAnnual = Math.round(_nonTierMonthly * 12);
    }

    const rawTierBm = dominantTierKey
      ? BRANCHINDEX['saas-productivity']?.licenseTierBenchmarks?.[dominantTierKey]
      : null;

    if (rawTierBm) {
      // Konvertera USD-tiers till SEK med live-kurs. Microsoft-tiers har currency:'SEK' och
      // lagrar SEK-priser direkt — konvertering ej nödvändig/möjlig.
      if (rawTierBm.currency === 'USD') {
        saasTierBm = {
          ...rawTierBm,
          msrpMonthly: usdToSek(rawTierBm.usdMonthly, sekPerUsd),
          // Atlassian: usdAnnual === null (tier-bucket, inte per-user). Behåll null.
          msrpAnnual:  rawTierBm.usdAnnual != null ? usdToSek(rawTierBm.usdAnnual, sekPerUsd) : null,
          arvoAnnual:  rawTierBm.usdArvoAnnual ? usdToSek(rawTierBm.usdArvoAnnual, sekPerUsd) : null,
          fxRate: sekPerUsd, fxSource: fxResult.source, fxDate: fxResult.date,
        };
      } else {
        saasTierBm = rawTierBm; // SEK — Microsoft, direkt användbart
      }

      const targetP25 = isSaasDevtools
        ? saasTierBm.msrpAnnual                              // devtools: publik direktpris (null för Atlassian tier-bucket)
        : saasTierBm.msrpAnnual; // productivity: Microsoft public annual list price
      // Bygg benchmark bara om targetP25 finns.
      // Atlassian (tier-bucket annual): targetP25 är null → benchmark förblir null.
      // Licensrensningssparande beräknas från fakturapris i Atlassian-override nedan.
      if (targetP25 != null) {
        benchmark = {
          ...(rawBenchmark ?? {}),
          p25:    targetP25 * 12,
          median: saasTierBm.msrpMonthly * 12,
          note:   saasTierBm.note + ' Per användare/år.',
        };
      }
    }
  }

  // Always compute annual billing saving (informational, independent of switch decision)
  let annualBillingSaving = null;
  if (billingCycleType === 'monthly' && saasTierBm && saasTierBm.msrpAnnual != null) {
    const _seats = input.invoice?.seatCount ?? input.customer?.employees ?? 1;
    const sav = Math.round((saasTierBm.msrpMonthly - saasTierBm.msrpAnnual) * 12 * _seats);
    annualBillingSaving = sav > 0 ? sav : null;
  }

  // Managed Print guard: if click costs dominate (>35 % of invoice), one month's
  // data is too volatile to annualise. Return a requires_quote state immediately,
  // skipping the AI call entirely.
  if (input.categorized.category === 'skrivarleasing') {
    const fixed      = input.invoice.recurringAmount ?? 0;
    const clicks     = input.invoice.variableCharges ?? 0;
    const total      = fixed + clicks;
    const clickRatio = total > 0 ? clicks / total : 0;
    if (clickRatio > 0.35) {
      const clickRateAnalysis = analyzeClickRates(
        input.invoice.lineItems,
        input.categorized.normalizedSupplier,
        { billingPeriod: input.invoice.billingPeriod ?? 'monthly' },
      );
      const reasoning = clickRateAnalysis?.reasoning ??
        'Era utskriftskostnader drivs av klickvolymer — med er printhistorik kan klickpriset jämföras mot ett offertunderlag.';
      return {
        shouldSwitch:        false,
        requiresQuote:       true,
        recommendationType:  'requires_quote',
        reasoning,
        clickRateAnalysis:   clickRateAnalysis ?? null,
        suggestedSupplier:   null,
        suggestedAnnualCost: null,
        grossSaving:         null,
        arvoFee:             null,
        netSaving:           null,
        confidence:          'low',
        switchSteps:         [],
        licenseOverage:      null,
        overageSavings:      null,
        optimizationSaving:  null,
        benchmark,
        usage: { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
      };
    }
  }

  // Kortterminal guard: om fakturan innehåller volymbaserade avgifter (% på omsättning
  // eller per-transaktion) kan den fasta månadsavgiften ensam inte benchmarkas rättvist.
  // Benchmarken är byggd på total transaktionskostnad; pipelinen annualiserar bara det fasta.
  // Rätt jämförelse kräver GMV, kortmix och avtalslängd — Arvo gör manuell genomgång.
  if (input.categorized.category === 'kortterminal') {
    const variableCharges = input.invoice.variableCharges ?? 0;
    if (variableCharges > 0) {
      const fixed    = input.invoice.recurringAmount ?? 0;
      const total    = fixed + variableCharges;
      const varRatio = total > 0 ? variableCharges / total : 0;
      const varPct   = Math.round(varRatio * 100);
      return {
        shouldSwitch:        false,
        requiresQuote:       true,
        recommendationType:  'requires_quote',
        reasoning:           `Fakturan innehåller volymbaserade avgifter (${varPct} % av total). ` +
                             'Rättvis benchmarking av betaltjänster kräver er transaktionsvolym, kortmix ' +
                             'och avtalslängd — Arvo gör en kostnadsfri manuell genomgång och jämför mot ' +
                             'aktuella rater från Stripe, Adyen och Klarna Checkout.',
        suggestedSupplier:   null,
        suggestedAnnualCost: null,
        grossSaving:         null,
        arvoFee:             null,
        netSaving:           null,
        confidence:          'low',
        switchSteps:         [],
        licenseOverage:      null,
        overageSavings:      null,
        optimizationSaving:  null,
        benchmark,
        usage: { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
      };
    }
  }

  // Managed Workplace / WaaS guard: bundled PC + licens + helpdesk kan inte
  // benchmarkas automatiskt — priset beror på hårdvaruspec, SLA och avtalslängd.
  // Falskt larm på ett bra WaaS-avtal är mer skadligt än att be om offert.
  if (input.categorized.category === 'managed-workplace') {
    return {
      shouldSwitch:        false,
      requiresQuote:       true,
      recommendationType:  'requires_quote',
      reasoning:           'Det här är ett bundlat WaaS-avtal (dator + licenser + support). ' +
                           'Rättvisande benchmarking kräver komponentspecifikation — ' +
                           'Arvo gör en kostnadsfri manuell genomgång.',
      suggestedSupplier:   null,
      suggestedAnnualCost: null,
      grossSaving:         null,
      arvoFee:             null,
      netSaving:           null,
      confidence:          'low',
      switchSteps:         [],
      licenseOverage:      null,
      overageSavings:      null,
      optimizationSaving:  null,
      benchmark,
      usage: { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
    };
  }

  // Avfall-guard: deterministisk bedömning mot branschindex — kräver offert för exakt anbud
  // men ger ändå riktningsbedömning (dyr/rimlig) baserat på kr/år vs benchmark.
  if (input.categorized.category === 'avfall-atervinning') {
    const annualCost = input.invoice?.annualCost ?? 0;
    const bm = benchmark;
    const alts = (bm?.alternatives ?? []).slice(0, 3).map(a => a.supplier).join(', ');

    let shouldSwitch = false;
    let reasoning;
    let suggestedAnnualCost = null;
    let grossSaving = null;
    let arvoFee = null;
    let netSaving = null;

    if (bm && annualCost > 0) {
      shouldSwitch = annualCost > bm.p25 * 1.10;
      const overMedianPct = Math.round(((annualCost - bm.median) / bm.median) * 100);
      if (shouldSwitch) {
        reasoning = `Er avfallskostnad på ${annualCost.toLocaleString('sv-SE')} kr/år ligger över den undre kvartilen i vårt estimat. Estimatet är inte ett verifierat pris — en offertrunda baserad på ert tömningsschema och fraktionsfördelning visar det faktiska priset.`;
        suggestedAnnualCost = bm.p25;
        grossSaving = Math.max(0, annualCost - bm.p25);
        arvoFee = feeOf(grossSaving);
        netSaving = netOf(grossSaving);
      } else {
        reasoning = `Er avfallskostnad på ${annualCost.toLocaleString('sv-SE')} kr/år är inom marknadsnormen för er verksamhetsstorlek (branschindex undre kvartil: ${bm.p25.toLocaleString('sv-SE')} kr/år, median: ${bm.median.toLocaleString('sv-SE')} kr/år). En offertförfrågan kan ändå ge bekräftelse — avfallspriser varierar med tömningsfrekvens, container och fraktioner.`;
      }
    } else {
      reasoning = 'Avfallskostnader styrs av tömningsfrekvens, vikt och fraktioner — Arvo begär offert för att ge er en rättvis jämförelse.';
    }

    return {
      shouldSwitch,
      requiresQuote:      true,
      recommendationType: 'requires_quote',
      reasoning,
      suggestedSupplier:   null,
      suggestedAnnualCost,
      grossSaving,
      arvoFee,
      netSaving,
      confidence:          bm ? 'medium' : 'low',
      switchSteps:         shouldSwitch ? [
        'Arvo sammanställer ert tömningsschema och fraktionsfördelning',
        'Ett offertunderlag tas fram som ni kan skicka till rikstäckande avfallsaktörer',
      ] : [],
      licenseOverage:      null,
      overageSavings:      null,
      optimizationSaving:  null,
      benchmark,
      usage: { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
    };
  }

  const client = opts.client ?? getClient();

  // Berika el-fakturor med realtids spotpris och leverantörsjämförelse (non-fatal).
  let elContext = null;
  if (input.categorized.category === 'el') {
    // Om annualCost = 0 (elförbrukning felklassificerad som variable_usage),
    // estimera från fakturabeloppet × 12 för att ändå kunna berika med spotdata.
    let annualCost = input.invoice.annualCost ?? 0;
    if (annualCost === 0 && (input.invoice.amount ?? 0) > 0) {
      annualCost = Math.round(input.invoice.amount * 12);
    }
    // Pass extracted elKwh (monthly period) so enrichElContext can derive accurate
    // annual kWh instead of falling back on the 1.27 kr/kWh average estimate.
    const elKwh = input.invoice.elKwh ?? null;
    elContext = await enrichElContext({ annualCost, elKwh, categorized: input.categorized });
  }

  const requestParams = {
    model: MODEL,
    max_tokens: MAX_TOKENS,
    system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
    tools: [RECOMMEND_TOOL],
    tool_choice: { type: 'tool', name: 'recommend' },
    messages: [{ role: 'user', content: formatPrompt({ ...input, benchmark, elContext, convertedTierBm: saasTierBm }) }],
  };

  let response;
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      response = await client.messages.create(requestParams);
      break;
    } catch (err) {
      const overloaded = err instanceof Anthropic.APIError && err.status === 529;
      if (overloaded && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, attempt * 1500));
        continue;
      }
      if (err instanceof Anthropic.RateLimitError) {
        throw new RecommenderError('Tjänsten är tillfälligt överbelastad — försök igen om en stund.', { cause: err });
      }
      if (err instanceof Anthropic.APIError && err.status === 529) {
        throw new RecommenderError('Tjänsten är tillfälligt överbelastad — försök igen om en stund.', { cause: err });
      }
      if (err instanceof Anthropic.APIError) {
        // Samma klassificering som extract och den nattliga hälsokontrollen (regel 1). Ett tomt
        // saldo och en taktgräns är två olika fel med två olika råd till kunden — "försök igen"
        // är rätt bara för det ena.
        const h = klassificera(err);
        console.error(`[recommend] modellanropet föll · ${h.typ} · ${h.skal} · status=${err.status ?? 'ingen'} · modell=${MODEL}`);
        const fel = new RecommenderError(kundmening(h), { cause: err });
        fel.kod = h.typ;
        fel.hart = h.hart;
        throw fel;
      }
      throw err;
    }
  }

  const toolUse = response.content.find((b) => b.type === 'tool_use');
  if (!toolUse) {
    throw new RecommenderError(
      'Inget tool_use-block i svaret — modellen avvek från instruktionerna'
    );
  }

  // Schemakravet (B2): döm AI-utfallet mot verktygets eget schema INNAN result
  // muteras nedströms (shelfware m.fl. läggs på efteråt — de är kodskrivna, inte
  // AI-utfall, och ska inte dömas). SKUGGA → armeras via SCHEMAKRAV_ENFORCE=1.
  const schemaVerdict = guardToolPayload({ agent: 'recommend', tool: RECOMMEND_TOOL, payload: toolUse.input });
  if (!schemaVerdict.ok) {
    throw new RecommenderError('Rekommendationen kunde inte struktureras tillförlitligt — försök igen.');
  }

  const result = toolUse.input;

  // ── Shelfware (FRISTÅENDE) — oanvända SaaS-licenser ───────────────────────────
  // Svinnet existerar OBEROENDE av om vi rekommenderar ett leverantörsbyte: en kund kan
  // ha helt rätt pris men ändå betala för 20 tomma platser. Därför räknas shelfware här,
  // utanför shouldSwitch-blocket, så att revisorsfrågan/svinnet alltid når kunden.
  // Endast SaaS (per-plats-licenser). Gapet mot kundens EGNA pris/plats är verifierbart
  // utan extern benchmark (regel 3/4) — revisionsgrinden har redan släppt igenom kategorin.
  if (input.categorized.category?.startsWith('saas')) {
    const _shelfware = computeShelfware({
      seatCount:           input.invoice?.seatCount ?? null,
      pricePerSeatMonthly,
      employees:           input.customer?.employees ?? 1,
      knownExceptions:     input.invoice?.licenseKnownExceptions ?? null,
    });
    result.shelfware = _shelfware ?? null;
    if (_shelfware && !_shelfware.needsReview) {
      result.licenseOverage = _shelfware.confirmedIdle;
      result.overageSavings = _shelfware.annualWaste;
    } else {
      // review-läge eller inget gap → ingen besparingssiffra (precision eller tystnad)
      result.licenseOverage = null;
      result.overageSavings = null;
    }
  }

  // ── M365 rätt-storlek (E3/E5 → Business Premium) — FRISTÅENDE advisory ─────────
  // Beräknas oberoende av benchmark/shouldSwitch (samma princip som shelfware ovan): en kund kan
  // ligga på rätt pris men fel TIER. Deterministisk, verifierad prisskillnad (BRANCHINDEX M365,
  // ingen FX). optimizationSaving förblir null (advisory/review) — potentialen lever i m365Rightsizing.
  if (input.categorized.category === 'saas-productivity') {
    result.m365Rightsizing = m365Rightsizing(saasLicenseTierKey, deriveM365Seats(input.invoice)) ?? null;
  }

  // ── KUNDMENINGSREGISTRET: modellens text passerar registret INNAN något annat läser den ─────
  // (lib/kundmeningar.js, KM-01..03). Kohortpåståenden stryks alltid — vi har ingen jämförbar
  // kohort — och beröm av priset stryks: ett byte som nollats av grindarna säger ingenting om att
  // priset är bra. Bytessteg med löften utan mekanism («Vi förhandlar…») stryks också. Filtret
  // sitter HÄR, vid modellens utgång, och inte vid API:ts: kodskrivna meningar (el, LFL-låset)
  // prövas av sina egna sviter och ska inte strykas av ett ordfilter.
  {
    const m = kundensMotivering(result.reasoning);
    const st = kundensSteg(result.switchSteps);
    if (m.strukna.length || st.strukna.length) {
      console.warn(`[kundmening] strök ${m.strukna.length} mening(ar) och ${st.strukna.length} steg ur modelltexten: `
        + [...m.strukna, ...st.strukna].map((x) => `«${x.slice(0, 80)}»`).join(' · '));
    }
    result.reasoning = m.text ?? '';
    if (Array.isArray(result.switchSteps)) result.switchSteps = st.steg;
  }

  // ── Prosakravet (SKUGGA): varje tal i AI:ns reasoning måste finnas i prompten ──
  // (prompten innehåller alla injicerade kodberäknade fakta — ett tal utanför den
  // kan modellen bara ha räknat fram själv, vilket är förbjudet). Loggas alltid;
  // vid PROSAKRAV_ENFORCE=1 ersätts texten aldrig — analysen routas till granskning
  // genom att reasoning töms (UI visar då det deterministiska beskedet istället).
  if (typeof result.reasoning === 'string' && result.reasoning) {
    const factsText = SYSTEM_PROMPT + '\n' + requestParams.messages[0].content;
    const prose = checkProseNumbers(result.reasoning, factsText);
    if (!prose.ok) {
      console.warn(`[prosakrav] ${process.env.PROSAKRAV_ENFORCE === '1' ? 'STOPP' : 'SKUGGA'}: ` +
        `${prose.violations.length} tal utan källtäckning i reasoning: ${prose.violations.join(', ')} ` +
        `(${prose.checked} tal kontrollerade)`);
      if (process.env.PROSAKRAV_ENFORCE === '1') {
        result.reasoning = '';
      }
    }
  }

  // Accounting-system guard: 'optimize' is never valid when subType is
  // 'affärssystem'. The main accounting license (Fortnox, Visma…) IS the
  // primary product — classifying it as a redundant add-on is logically wrong.
  // The few-shot example for Fortnox e-faktura uses subType 'efaktura'; if the
  // model pattern-matches on supplier name alone and fires optimize for the main
  // license, we strip it here before any financial overrides run.
  if (
    result.recommendationType === 'optimize' &&
    input.categorized.subType === 'affärssystem'
  ) {
    console.warn(
      `[Recommender] Stripped optimize route: subType=affärssystem (${input.categorized.normalizedSupplier}). ` +
      'Main accounting license cannot be classified as redundant add-on.'
    );
    result.recommendationType = 'no_action';
    result.optimizationSaving = null;
    result.shouldSwitch = false;
  }

  // Belt-and-suspenders: enforce license-pending guard at the code level too,
  // not just trust the model. If the category is license-pending and the model
  // somehow returned a suggested supplier, strip it and force VIP queue.
  const categoryDef = CATEGORIES[input.categorized.category];
  if (categoryDef?.licensePending) {
    if (result.suggestedSupplier !== null && result.suggestedSupplier !== undefined) {
      console.warn(
        `[Recommender] Model returned suggestedSupplier="${result.suggestedSupplier}" for license-pending category "${input.categorized.category}". Stripping at code level.`
      );
    }
    result.suggestedSupplier = null;
    result.suggestedAnnualCost = null;
    result.shouldSwitch = false;
    result.vipQueue = true;
    result.switchSteps = [];
  }

  // Hard block: saas-other och saas-devtools kan inte producera bytesrekommendation.
  // saas-other: inget branschindex.
  // saas-devtools (Atlassian): inget återförsäljaravtal, årsavtal är tier-bucket och
  // ofta dyrare, faktisk licensanvändning okänd utan Fortnox/Visma-integration.
  if (input.categorized.category === 'saas-other' ||
      input.categorized.category === 'saas-devtools') {
    result.shouldSwitch        = false;
    result.suggestedSupplier   = null;
    result.suggestedAnnualCost = null;
    result.grossSaving         = null;
    result.savingPerYear       = null;
    result.arvoFee             = null;
    result.netSaving           = null;
    result.licenseOverage      = null;
    result.overageSavings      = null;
    result.savingsBreakdown    = null;
    result.recommendationType  = 'advisory';
  }

  // Deterministic shouldSwitch override for saas-productivity with a like-for-like target.
  // The generic benchmark uses dominant-tier × total seats — wrong for mixed-tier invoices
  // (e.g. 50 BP + 23 BS: benchmark would price all 73 as BP, masking the real saving).
  // The LFL target already accounts for tier mix; use it directly.
  const _lflInvoice = input.invoice?.likeForLikeTarget;
  if (
    input.categorized.category === 'saas-productivity' &&
    _lflInvoice?.suggestedAnnualCost > 0 &&
    !categoryDef?.licensePending
  ) {
    const _lflAnnualCost = input.invoice.annualCost ?? 0;
    const _lflOverpayPct = (_lflAnnualCost - _lflInvoice.suggestedAnnualCost) / _lflInvoice.suggestedAnnualCost;
    if (_lflOverpayPct > 0.05) {
      result.shouldSwitch = true;
    }
  }

  // Deterministic shouldSwitch override: if the customer pays >15 % over p25,
  // always recommend a switch regardless of what the model decided.
  // This eliminates AI flip-flopping on clear-cut overpayment cases.
  if (!categoryDef?.licensePending && benchmark) {
    // For combined invoices: compare only the primary component (not bundled unrelated services)
    const _isCombined = input.invoice.potentialMixedCategories ?? false;
    const _primaryMonthly = input.invoice.primaryComponentMonthly ?? null;
    // Guard: skip the override when combined+primaryComponentMonthly missing.
    // Comparing the full invoice cost against a single-category benchmark would
    // produce absurdly overstated savings (e.g. 45 k total vs 1.5 k mobile p25).
    if (!_isCombined || _primaryMonthly != null) {
      const _addonMonthly = (input.invoice.mobileAddonMonthly ?? 0) + (input.invoice.broadbandAddonMonthly ?? 0);
      const _annualCost = (_isCombined && _primaryMonthly != null)
        ? Math.round((_primaryMonthly + _addonMonthly) * 12)
        : (input.invoice.annualCost ?? input.invoice.amount ?? 0);
      const _employees  = input.customer.employees ?? 1;
      const _seatCount  = input.invoice.seatCount ?? null;
      const _isPerUser  = benchmark.note.toLowerCase().includes('per användare');
      const _seats      = _isPerUser ? (_seatCount ?? _employees) : 1;
      // Take the minimum of seat-based and employee-based p25 so the override still
      // triggers even when seatCount is inflated by add-on licenses (e.g. 57+57=114).
      const _p25BySeat  = Math.round(benchmark.p25 * _seats);
      const _p25ByEmp   = _isPerUser ? Math.round(benchmark.p25 * _employees) : _p25BySeat;
      const _p25Total   = Math.min(_p25BySeat, _p25ByEmp);
      if (_p25Total > 0 && _annualCost > _p25Total * 1.15) {
        result.shouldSwitch = true;
      }
    }
  }

  // Deterministic financial overrides — AI provides reasoning only.
  // All SEK figures are locked to benchmark.p25 so results never vary
  // between runs. The model must not be trusted for financial arithmetic.
  if (result.shouldSwitch && benchmark) {
    const annualCost = input.invoice.annualCost ?? input.invoice.amount ?? 0;
    const employees = input.customer.employees ?? 1;
    const seatCount = input.invoice.seatCount ?? null;
    // (isPerUser/effectiveSeats bodde här som lösa kopior av skalans villkor — borta nu när
    // jamforelseSkala äger frågan. Kvarlämnade halvor av en flyttad uträkning läses av nästa
    // person som om de vore i bruk.)
    // For saas-productivity: scale against employees (the correct headcount), not seatCount
    // (which may be inflated by add-on/overage licenses on the invoice).
    const isSaasProductivity = input.categorized.category === 'saas-productivity';
    // ── DEN TREDJE KONSUMENTEN — DEN SOM RÄKNAR KUNDENS PENGAR (obduktionen 2026-08-20) ───────
    // Raden byggde sin egen skala utan `!benchmark.isTotal`, till skillnad från de två ovan.
    // Livedatans p25/median ÄR bolagets hela årskostnad medan noten ärvd ur prisboken säger
    // «per användare» — så en TOTALSUMMA multiplicerades med antalet anställda, rakt in i
    // suggestedAnnualCost, savingPerYear och overpaymentPercent. Finansgrinden nedan
    // (suggested >= annualCost → tystnad) döljer den grova formen genom att nolla bytet, vilket
    // gör felet TYST i stället för synligt: kunden ser «ingen besparing» på en jämförelse som
    // var hundrafalt fel. Skalan bor numera i EN funktion, så en fjärde konsument inte kan
    // glömma flaggan som den tredje gjorde.
    const scale = jamforelseSkala({ benchmark, seatCount, employees, forceEmployees: isSaasProductivity });

    // For mobile/broadband invoices with add-on services, the benchmark covers
    // the base product only (bare SIM / bare fiber). Exclude the add-on from the
    // saving calculation and pass it through to suggestedAnnualCost so we never
    // claim savings on components the benchmark doesn't price.
    const mobileAddonAnnual = (input.categorized.category === 'mobil' && (input.invoice.mobileAddonMonthly ?? 0) > 0)
      ? Math.round(input.invoice.mobileAddonMonthly * 12)
      : 0;
    const broadbandAddonAnnual = (input.categorized.category === 'bredband' && (input.invoice.broadbandAddonMonthly ?? 0) > 0)
      ? Math.round(input.invoice.broadbandAddonMonthly * 12)
      : 0;
    // saas-productivity non-license add-ons (backup, security…) are passed through identically
    // to mobile/bredband add-ons: excluded from savings base, added back to suggestedAnnualCost.
    const addonAnnual = mobileAddonAnnual + broadbandAddonAnnual + saasNonLicenseAddonAnnual;

    // For combined invoices: benchmark only the primary component so we never
    // claim savings on bundled services (e.g. bredband on a mobil invoice) that
    // the category benchmark doesn't cover.
    const isCombined = input.invoice.potentialMixedCategories ?? false;
    const primaryComponentMonthly = input.invoice.primaryComponentMonthly ?? null;
    const primaryComponentAnnual = isCombined && primaryComponentMonthly != null
      ? Math.round(primaryComponentMonthly * 12)
      : null;

    // Guard: for combined invoices where AI failed to return primaryComponentMonthly,
    // the full annualCost cannot reliably be compared against a single-category benchmark.
    // Skip the deterministic override (AI values stand) and mark nonPrimaryAnnual = 0.
    if (isCombined && primaryComponentAnnual == null) {
      result.nonPrimaryAnnual = 0;
      // Exit the financial override block — use AI-provided values as-is.
    } else {

    const comparableAnnualCost = primaryComponentAnnual != null
      ? primaryComponentAnnual                 // bare primary only, addons excluded
      : annualCost - addonAnnual;              // full invoice minus addon pass-throughs

    // Non-primary: portion of the invoice outside the benchmarked component (shown in UI)
    result.nonPrimaryAnnual = primaryComponentAnnual != null
      ? Math.max(0, Math.round(annualCost - primaryComponentAnnual - addonAnnual))
      : 0;

    // For saas-productivity with a like-for-like target: use LFL suggestedAnnualCost
    // (tier-mix-aware) rather than benchmark.p25 × scale (dominant tier only, wrong for mixed).
    const _lflTarget = input.invoice?.likeForLikeTarget;
    const _useLfl = isSaasProductivity && _lflTarget?.suggestedAnnualCost > 0;

    // ── GISSNINGSVÄGEN STÄNGD 2026-08-12 (fail-closed, mätt pris: noll) ────────────────────────
    // Utan LFL byggdes bytesbesparingen ur `benchmark.p25 × scale`, där p25 kommer ur en tier som
    // LÄSTS UR RADENS BESKRIVNINGSTEXT och scale ur ett antaget antal anställda. Två gissningar
    // som multipliceras till en kundsynlig siffra — och under 20 % success fee på REALISERAD
    // besparing är det den farliga riktningen att ha fel åt.
    //
    // Priset mättes före snittet (scripts/probe-lfl-tackning.mjs, skarp pipeline mot 20 verkliga
    // fakturor): 6 av 6 saas-productivity-fakturor bar LFL-underlag, 0 gick gissningsvägen. Att
    // stänga den kostade alltså noll fakturor sitt tal på vår korpus. Mätningens gräns står i
    // sondens blindrad: vår korpus är inte marknadens fördelning — därför fail-closed, inte
    // "tillräckligt sällan för att strunta i".
    //
    // Vad som INTE tystnar: rätt-storlek (m365Rightsizing), licensrensning (shelfware) och
    // kontraktsklockan räknas fristående och lever kvar. Det enda som faller bort är påståendet
    // "byt leverantör och spara X" när vi inte kan visa X per rad.
    // Planvalsgrinden bodde här till 11 nov; den är nu höljet `planvalsgrind` runt hela recommend().
    if (isSaasProductivity && !_useLfl) {
      console.log('[lfl-grind] saas-productivity utan like-for-like-underlag → inget bytestal (fail-closed)');
      result.shouldSwitch = false;
      result.recommendationType = 'no_action';
      result.suggestedAnnualCost = null;
      result.suggestedSupplier = null;
      result.savingPerYear = 0;
      result.lflGrind = 'saknat like-for-like-underlag — bytesbesparing kräver bevisat pris per licensrad';
    } else {

    // ── MOTVITTNET: aritmetiken granskar textgissningen (2026-08-12) ──────────────────────────
    // Like-for-like vilar på att en RADBESKRIVNING avgör vilken licensnivå raden är, och därmed
    // vilket listpris besparingen räknas mot. Den avläsningen hade ingen andra åsikt.
    // Nu ställs radens bevisade enhetspris (belopp ÷ antal, i öre) mot prisbokens VAKTADE nivåer.
    // Säger texten E3 medan priset exakt motsvarar Business Standards listpris pekar vittnena åt
    // olika håll — och då vet vi inte vilket som har rätt. Fail-closed.
    //
    // Grinden får ALDRIG omklassificera raden till den nivå priset antyder: likhet är inte
    // identitet, och en produkt utanför boken är osynlig för matchningen. Bara veto.
    // Ingen träff betyder ingenting — det normala fallet är en kund med påslag, vars pris inte
    // motsvarar något listpris alls. Tystnad från motvittnet är alltså inget godkännande.
    if (_useLfl) {
      const _granskning = granskaTierrader({
        lineItems: input.invoice?.lineItems ?? [],
        tierNyckel: (d) => radensNiva(d ?? ''),   // samma läsare som bygger tierLines (regel 1)
        kontext: {
          leverantor: 'microsoft',              // radens PRODUKTleverantör, inte återförsäljaren:
          valuta:     input.invoice?.currency ?? null,   // de vaktade raderna ÄR Microsofts egna
          momsbas:    input.invoice?.momsbas ?? null,    // listpriser. Ingen leverantörsgräns korsas.
          period:     input.invoice?.billingPeriod ?? null,
        },
        vaktade: vaktadeRaderUrPrisbok(
          BRANCHINDEX['saas-productivity']?.licenseTierBenchmarks ?? {},
          { leverantor: 'microsoft', bevakadeTiers: m365Verifier?.bevakadeTiers ?? [] },
        ),
      });
      if (_granskning.motsagelser.length > 0) {
        const m = _granskning.motsagelser[0];
        console.log(`[avstamningsveto] «${m.beskrivning}»: texten säger ${m.textTier}, priset (${m.enhetOre} öre) motsvarar ${m.prisTier} — bytet tystas`);
        result.shouldSwitch = false;
        result.recommendationType = 'no_action';
        result.suggestedAnnualCost = null;
        result.suggestedSupplier = null;
        result.savingPerYear = 0;
        result.avstamningsveto = _granskning.motsagelser.map((x) => ({
          beskrivning: x.beskrivning, textTier: x.textTier, prisTier: x.prisTier, kalla: x.kalla,
        }));
      } else if (_granskning.bekraftade.length > 0) {
        // Positiv korroborering: priset bekräftar nivån texten påstod. Skapar inget tal — den
        // noteras som proveniens, för ett bevis som ingen kan se är inget bevis.
        result.avstamningsbekraftelse = _granskning.bekraftade.map((x) => ({
          beskrivning: x.beskrivning, tier: x.prisTier, kalla: x.kalla,
        }));
      }
    }

    if (!result.shouldSwitch && result.avstamningsveto) {
      // Vetot har redan nollat talen; hoppa över den finansiella överskrivningen nedan.
    } else {

    // ── EN TOTALSUMMA FÅR ALDRIG BÄRA ETT BYTESMÅL I EN PER-ENHET-KATEGORI ───────────────────
    // (Obduktionen 2026-08-20, mätt mot produktionsdatabasen.) Att sätta skalan till 1 gjorde
    // ARITMETIKEN rätt men lämnade JÄMFÖRELSEN äppel-mot-päron. Livedatans p25 för mobil i
    // storleksbandet 10–49 anställda är 35 880 kr/år — 897 kr per anställd, alltså 75 kr/mån.
    // Inget mobilabonnemang i Sverige kostar 75 kr/mån. Talet är inte ett per-enhet-pris: det är
    // en TOTAL där kohortens bolag har färre SIM än anställda, och kundens 40-SIM-total ställs
    // mot en kohort vars enhetsantal ingen normaliserat. Att lova ett byte dit vore att lova en
    // besparing som inte finns.
    //
    // Regeln finns redan — för ett annat kort. Branschankaret (2026-06-25) tillåter ENDAST
    // 'real-public', «aldrig real/live_analyses (totalsumma → fel enhet)», och scoren flyttades
    // till getPublicListBenchmark den 19 augusti av exakt samma skäl. Bytesmålet var den tredje
    // konsumenten av samma läsväg och gick kvar den gamla vägen. Nu går alla tre samma väg (regel 1).
    //
    // Fail-closed: finns inget verifierat publikt golv utlöses inget byte (samma disciplin som
    // lfl-grinden). Riktningen är dessutom den säkra under 20 % success fee — listpriset ger en
    // MINDRE påvisad besparing än kohorttotalen, och en besparing vi inte kan belägga ska utebli.
    const _bg = bytesgolv({
      benchmark,
      publiktGolv: getPublicListBenchmark({
        category: input.categorized.category,
        employees: input.customer.employees ?? 1,
      }),
      seatCount, employees, forceEmployees: isSaasProductivity,
    });
    let _golvBenchmark = _bg.golv;
    let _golvSkala = _bg.skala;
    if (_bg.tystnad) {
      console.log(`[totalgrind] ${_bg.tystnad} → inget bytestal (fail-closed)`);
      result.shouldSwitch = false;
      result.recommendationType = 'no_action';
      result.suggestedAnnualCost = null;
      result.suggestedSupplier = null;
      result.savingPerYear = 0;
      result.totalgrind = _bg.tystnad;
    } else if (_bg.byttUt) {
      console.log(`[totalgrind] livedatans p25 (${benchmark.p25} kr) är en totalsumma — ` +
        `bytesmålet räknas mot det verifierade publika golvet ${_golvBenchmark.p25} kr/enhet × ${_golvSkala}`);
    }

    if (result.totalgrind) {
      // Grinden har redan nollat talen; hoppa över beräkningen nedan.
      result.jamforelseKalla = jamforelsensKalla({ useLfl: false, benchmark: null });
    } else {

    const _benchBase = _useLfl
      ? _lflTarget.suggestedAnnualCost - addonAnnual  // strip addon pass-throughs already included in LFL total
      : Math.round(_golvBenchmark.p25 * _golvSkala);

    // Proveniensen följer med talet ut (obduktionen 2026-08-20). Api-lagret gissade den tidigare
    // ur BRANCHINDEX[kategori].source — den statiska tabellraden, inte det objekt som räknade.
    // Här, på raden där jämförelsepriset VÄLJS, är svaret känt utan gissning. Notera att det är
    // `_golvBenchmark` och inte `benchmark` som bokförs: byter totalgrinden ut golvet är det den
    // NYA källan som bar talet, och kvittot ska säga det.
    result.jamforelseKalla = jamforelsensKalla({
      useLfl: _useLfl,
      benchmark: _golvBenchmark,
      tierLines: _lflTarget?.tierLines ?? null,
      tierBenchmarks: BRANCHINDEX['saas-productivity']?.licenseTierBenchmarks ?? null,
    });

    result.suggestedAnnualCost = _benchBase + addonAnnual;
    result.savingPerYear = Math.max(0, Math.round(comparableAnnualCost - _benchBase));
    result.overpaymentPercent = _golvBenchmark.median > 0
      ? Math.round(((comparableAnnualCost - _golvBenchmark.median * _golvSkala) / (_golvBenchmark.median * _golvSkala)) * 100)
      : (result.overpaymentPercent ?? 0);
    }

    // Licensrensning (shelfware) räknas fristående ovan, oberoende av shouldSwitch —
    // result.overageSavings är redan satt och plockas upp av savingsBreakdown nedan.

    // M365 rätt-storlek beräknades FRISTÅENDE ovan (oberoende av benchmark/shouldSwitch). LFL-benchmarken
    // prissätter SAMMA tier → nedförsäljningen är aldrig inbakad i savingPerYear (ingen dubbelräkning).
    // Här plockas bara den verifierade potentialen in i breakdown som ADVISORY (optimizationSaving = null).
    const tierOptimizationSaving = result.m365Rightsizing?.annualSaving ?? null;

    // Savings breakdown — decompose total saving by channel
    result.savingsBreakdown = {
      cspDiscount:         Math.max(0, comparableAnnualCost - (result.suggestedAnnualCost - addonAnnual)),
      billingOptimization: (billingCycleType === 'monthly' && saasTierBm && saasTierBm.msrpAnnual != null && scale > 0)
        ? Math.max(0, Math.round((saasTierBm.msrpMonthly - saasTierBm.msrpAnnual) * 12 * scale))
        : null,
      tierOptimization:    tierOptimizationSaving,
      licenseCleanup:      result.overageSavings ?? null,
    };

    // Minimigräns: ett leverantörsbyte under 500 kr nettobesparing per år är
    // operationellt orimligt — byteskostnad i tid överstiger vinsten. OBS: detta rör
    // ENBART leverantörsbytet. Shelfware (licensrensning) är en fristående besparing och
    // röjs aldrig av en liten bytesvinst — den lever kvar i result.shelfware/overageSavings.
    if ((result.savingPerYear ?? 0) < 500) {
      result.shouldSwitch = false;
    }

    // Attribueringslåset: när LFL-fakta är kompletta ersätts AI:ns resonemang med
    // den kodskrivna versionen — 683-felklassen (blandad per-seat-total kallad
    // licenspris) kan inte återuppstå i en maskinskriven mening.
    // ⚠️ `&& result.shouldSwitch` STOD HÄR (borttaget 2026-09-05, Atea-kortet). Låset fyrade alltså
    // bara när vi PÅSTOD en besparing — aldrig när vi avstod från att påstå en. Just då gick AI:ns
    // egen text ut till kortets «ARVO BEDÖMER», till PDF:en (api/send-analysis.mjs) och till mailet.
    if (_useLfl) {
      const deterministicReasoning = buildLikeForLikeReasoning({
        supplier:            input.categorized.normalizedSupplier,
        lfl:                 _lflTarget,
        annualCost:          comparableAnnualCost + addonAnnual,
        suggestedAnnualCost: result.suggestedAnnualCost,
        savingPerYear:       result.savingPerYear,
        billingCycleType,
      });
      if (deterministicReasoning) {
        if (result.reasoning && result.reasoning !== deterministicReasoning) {
          console.log('[attribueringslås] AI-reasoning ersatt med deterministisk LFL-text');
        }
        result.reasoning = deterministicReasoning;
      }
    }

    } // end else (avstämningsvetot)

    } // end else (LFL-grinden)

    } // end else (combined+null guard)
  }

  // ── ATTRIBUERINGSLÅSET UTANFÖR AI:NS EGEN GRIND (2026-09-05, Atea-kortet) ────────────────────
  // Hela det deterministiska blocket ovan öppnas av `if (result.shouldSwitch && benchmark)` — och
  // `shouldSwitch` kommer från MODELLEN. Sa modellen «inget byte» kördes alltså ingen kodskriven
  // logik alls, och modellens egen prosa VAR hela kortet. Det var därför Atea-kunden fick läsa
  // «Microsofts listpris är lägre … bind om till årsavtal» när radernas egna tal sa motsatsen.
  //
  // Låset flyttas därför ut hit, där det inte kan grindas av det svar det ska granska. Passet rör
  // ENBART fallet den inre grenen omöjligt kan nå (ingen räknad besparing) — switch-vägen skriver
  // sin text kvar där uppe, med sina egna tal.
  //
  // Fail-closed på PÅSTÅENDET (RK-02), fail-open på pipelinen: utan läsbart à-pris returnerar
  // buildLikeForLikeReasoning null och AI:ns text står kvar.
  // MÄTT 2026-09-05, inte antaget: produktionens ENDA byggare av likeForLikeTarget är
  // computeLikeForLikeSaasTarget (api/test-invoice.mjs:1427 — kopian revs 12 aug, RD-07), och den
  // returnerar null redan när en tier-rad saknar `quantity`. Varje tierLine den producerar bär
  // därför ett härlett `billedUnitMonthly`. Null-grenen är alltså ett skyddsnät för en framtida
  // andra byggare, inte ett öppet hål i dag — och den dagen någon skriver en sådan byggare är
  // prompt-grenens neutrala instruktion det som håller. RK-05 låser premissen.
  if (input.categorized.category === 'saas-productivity'
      && input.invoice?.likeForLikeTarget?.suggestedAnnualCost > 0
      && !(result.savingPerYear > 0)) {
    const _inteGap = buildLikeForLikeReasoning({
      supplier:            input.categorized.normalizedSupplier,
      lfl:                 input.invoice.likeForLikeTarget,
      annualCost:          input.invoice.annualCost,
      suggestedAnnualCost: input.invoice.likeForLikeTarget.suggestedAnnualCost,
      savingPerYear:       0,
      billingCycleType:    input.invoice.billingPeriod === 'monthly' ? 'monthly' : null,
    });
    if (_inteGap && result.reasoning !== _inteGap) {
      console.log('[attribueringslås] AI-reasoning ersatt — inget prisgap, kodskriven text');
      result.reasoning = _inteGap;
    }
  }

  // Bytesmålet för saas-productivity LÅSES till M365-golvet som besparingen räknas mot — aldrig en
  // AI-vald konkurrent. Buggen 2026-06-28: AI:n plockade "Google Workspace" ur alternativ-listan
  // som suggestedSupplier MEDAN talet deterministiskt räknades mot M365-golvet (p25) → kortet sa
  // "byt till Google" med en M365-baserad siffra (regel 2: koden räknar → koden namnger målet).
  // Google-fakturor är redan grindade till offert-läge ovan; kvar här är M365-jämförbara byten.
  //
  // RÄTTAT 2026-08-12: raden hårdkodade "Business Standard" för VARJE kund — även en E3-kund vars
  // besparing räknats like-for-like mot E3:s eget årsavtalspris. Namnet motsade alltså talet i
  // precis den riktning låset byggdes för att stoppa, bara spegelvänt. Målet härleds nu ur samma
  // beräkning som talet: LFL:s dominanta tier i första hand, benchmarkens tier i andra. Finns
  // ingendera har vi inte räknat mot något namngivbart mål — då namnger vi inget (tystnad, regel 4).
  if (input.categorized.category === 'saas-productivity' && result.shouldSwitch) {
    const _malKey = input.invoice?.likeForLikeTarget?.dominantTierKey ?? saasLicenseTierKey;
    const _malLabel = LFL_TIER_LABELS[_malKey] ?? null;
    result.suggestedSupplier = _malLabel ? `Microsoft 365 ${_malLabel} (årsavtal)` : null;
  }

  // Arvo Score-underlag (bug #2-fix 2026-06-28): ett DETERMINISTISKT hälsotal ur fakturans prisläge
  // mot verifierat golv (benchmark.p25 × platser). Tidigare gav kontoret ett HÅRDKODAT 82 för varje
  // icke-byte-faktura (src/lib/holdings.js) → ingen differentiering, ett oförtjänt tal (regel 3-brott).
  // Nu: vid golvet ~88, under golvet upp mot 96, mot median fallande, i bytesläge lågt. Källan ÄR
  // prisläget (inget estimat). Bara för kategorier med verifierad benchmark; annars null → frontend
  // faller till neutral. Talet räknas i kod (regel 2), aldrig av AI.
  // ── GOLVET MÅSTE VARA ETT STYCKPRIS, ALDRIG EN TOTALSUMMA (grundarfynd 2026-08-19) ──────────
  // Här stod `benchmark.p25` — talet ur getBenchmark(), prisbokens väg för en BESPARINGSBERÄKNING.
  // Den föredrar helt riktigt livedata när den finns, och livedatan är TOTALSUMMOR: vad hela bolag
  // betalar per år. Raden nedan multiplicerade sedan totalen med antalet licenser.
  //
  // Mätt ur grundarens egen rad (scripts/probe-score-underlag.mjs):
  //   getBenchmark p25 = 184 680 kr (source 'real', n=24) × 10 platser = 1 846 800 kr
  //   → ratio 0,02 → score 96, medan det verifierade golvet ger ratio 2,84 → score 15.
  // Golvet var 115 gånger för högt, kvoten nära noll, och talet fastnade i taket oavsett pris.
  // Kunden såg RÄTT PRISSATT ovanför "Ni ligger 184 % över det billigaste priset".
  //
  // Det är ankarkortets bugg ett lager ned. Den 15 augusti byttes kortet till
  // getPublicListBenchmark just för att getBenchmark ger totalsummor — men ingen frågade om
  // SCOREN gick samma väg. Den gjorde det. Nu läser den samma verifierade per-enhet-golv som
  // beviset i rummet, och `isTotal`-fällan kan inte nås härifrån.
  //
  // Rummet räknar dessutom om talet vid läsning ur prisunderlaget (lib/prisunderlag.js). Det här
  // lagrade värdet är historik och underlag för sonder — men ett lagrat tal som är tyst fel är
  // ändå fel, så det räknas rätt här också.
  const _golvBm = getPublicListBenchmark({
    category: input.categorized?.category,
    employees: input.invoice?.seatCount ?? input.customer?.employees ?? 5,
  });
  if (_golvBm && _golvBm.p25 > 0 && !categoryDef?.licensePending) {
    const _perUser = (_golvBm.note ?? '').toLowerCase().includes('per användare')
      || (_golvBm.note ?? '').toLowerCase().includes('per anställd');
    const _seats = _perUser ? (input.invoice?.seatCount ?? input.customer?.employees ?? 1) : 1;
    const _floor = _golvBm.p25 * _seats;
    const _cost = input.invoice?.primaryComponentMonthly != null
      ? Math.round(input.invoice.primaryComponentMonthly * 12)
      : (input.invoice?.annualCost ?? input.invoice?.amount ?? 0);
    if (_floor > 0 && _cost > 0) {
      const ratio = _cost / _floor;                       // 1,0 = exakt på det verifierade golvet
      let hs;
      if (ratio <= 1.0)      hs = Math.min(96, Math.round(88 + (1 - ratio) * 40));   // under golvet → upp mot 96
      else if (ratio <= 1.5) hs = Math.round(88 - (ratio - 1) * 96);                 // 1,0→88 … 1,5→40
      else                   hs = Math.max(15, Math.round(40 - (ratio - 1.5) * 30)); // långt över → lågt
      result.healthScore = hs;
    }
  }

  return {
    ...result,
    forensicFindings, leadFinding,
    recommendationType: result.recommendationType ?? (result.shouldSwitch ? 'switch' : 'no_action'),
    requiresQuote:      result.requiresQuote ?? false,
    optimizationSaving: result.optimizationSaving ?? null,
    m365Rightsizing:    result.m365Rightsizing ?? null,
    suggestedSupplier: result.suggestedSupplier ?? null,
    suggestedAnnualCost: result.suggestedAnnualCost ?? null,
    annualBillingSaving,
    savingsBreakdown: result.savingsBreakdown ?? null,
    benchmark,
    usage: {
      input_tokens: response.usage.input_tokens,
      output_tokens: response.usage.output_tokens,
      cache_creation_input_tokens:
        response.usage.cache_creation_input_tokens ?? 0,
      cache_read_input_tokens: response.usage.cache_read_input_tokens ?? 0,
    },
    raw: result,
  };
}

/**
 * Batch with concurrency. Same shape as Categorizer for consistency.
 */
export async function recommendBatch(inputs, opts = {}) {
  const client = opts.client ?? getClient();
  const concurrency = opts.concurrency ?? 4;
  const results = new Array(inputs.length);

  let cursor = 0;
  async function worker() {
    while (cursor < inputs.length) {
      const i = cursor++;
      try {
        results[i] = await recommend(inputs[i], { client });
      } catch (err) {
        results[i] = { error: err.message, input: inputs[i] };
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, inputs.length) }, worker)
  );
  return results;
}

export { MODEL };
