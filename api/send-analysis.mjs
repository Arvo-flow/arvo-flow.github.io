// api/send-analysis.mjs
// Skickar analysresultatet som HTML-mail + PDF-bilaga via Resend.
//
// Kräver miljövariabel:
//   RESEND_API_KEY — hämtas från resend.com
//   RESEND_FROM    — valfri, default: "Arvo Flow <analys@arvoflow.se>"

// Resultatet kommer från webbläsaren — ett äldre cachat svar eller ett handbyggt. Modelltexten
// passerar därför registret även här (KM-08), inte bara vid modellens utgång.
import { kundensMotivering, UNDERLAGET, PRISBESKED } from '../lib/kundmeningar.js';
import { Resend } from 'resend';
import { createRequire } from 'module';
import { fakturaLage, UTAN_JAMFORELSE } from '../lib/lagesregister.js';
import { RATTSTORLEK_FALT } from '../lib/rattstorleksfynd.js';
import { kravSkickat } from '../lib/utskick.js';

// ── LÄGET AVGÖR LAYOUTEN (Lägesregistret 2026-09-23) ─────────────────────────────────────────
// Mätt i översynen: ett resultat UTAN byte gav «Din nettobesparing +0 kr · 12 000 kr → 0 kr/år ·
// Arvo-pris 0 kr/år» under rubriken «Varför vi tror du kan spara». Knappen visas för varje resultat.
// Servern räknar nu fakturans läge själv ur det mottagna resultatet (samma registerfunktion som
// API:t) och visar besparingsblocket ENDAST när ett byte finns. SA-01..03.
export function mejlLage(result) {
  const lage = fakturaLage(result, { rattstorlekFalt: RATTSTORLEK_FALT });
  return { ...lage, harByte: lage.harByte && Number(result?.recommendation?.suggestedAnnualCost) > 0 };
}

const require = createRequire(import.meta.url);
const PDFDocument = require('pdfkit');

const FROM = process.env.RESEND_FROM ?? 'Arvo Flow <analys@arvoflow.se>';

// ── Brand tokens ──────────────────────────────────────────────────────────────
const T = {
  bg:        '#F1F6F3',
  surface:   '#FFFFFF',
  ink:       '#0E1A17',
  inkSoft:   '#1F2E2A',
  muted:     '#3F4B47',
  mutedSoft: '#5C6E68',
  border:    '#D5E2DC',
  brand:     '#1B7A6E',
  brandSoft: '#DCEEEA',
  brandInk:  '#0E4F47',
  gradTop:   '#5DD6CA',
  gradBot:   '#1B6E66',
  warning:   '#A8761A',
  warnSoft:  '#F3E5C7',
  warnBdr:   '#D4A940',
};

// ── Supplier display rules ────────────────────────────────────────────────────
const REAL_PRICE_CATEGORIES = new Set(['mjukvara-saas', 'mobil']);

const CATEGORY_PARTNER_LABEL = {
  el:                'Kvalificerad Elleverantör',
  bredband:          'Kvalificerad Bredbandsoperatör',
  kortterminal:      'Kvalificerad Betaltjänstleverantör',
  'faktura-tjanst':  'Kvalificerad Affärssystemsleverantör',
  'leasing-bil':     'Kvalificerad Leasingpartner',
  skrivarleasing:    'Kvalificerad Print-leverantör',
  loneadmin:         'Kvalificerad Lönesystemleverantör',
  'larm-bevakning':  'Kvalificerad Säkerhetsleverantör',
  foretagshalsovard: 'Kvalificerad Hälsovårdspartner',
  bankavgifter:      'Kvalificerad Bankpartner',
  kontorsmaterial:   'Kvalificerad Förbrukningsleverantör',
  'städ-rengöring':  'Kvalificerad Städleverantör',
  'transport-frakt': 'Kvalificerad Fraktleverantör',
  'it-support':      'Kvalificerad IT-partner',
};

const CATEGORY_LABELS = {
  el:               'Elavtal',
  mobil:            'Mobilabonnemang',
  bredband:         'Företagsbredband',
  'mjukvara-saas':  'Programvarulicenser / SaaS',
  skrivarleasing:   'Skrivare & Managed Print',
  kortterminal:     'Betaltjänster',
  'faktura-tjanst': 'Fakturatjänst / Affärssystem',
  loneadmin:        'Löneadministration',
  'larm-bevakning': 'Larm & Bevakning',
  foretagshalsovard:'Företagshälsovård',
  bankavgifter:     'Bankavgifter',
  kontorsmaterial:  'Kontorsmaterial',
  'städ-rengöring': 'Städ & Rengöring',
  'transport-frakt':'Transport & Frakt',
  'it-support':     'IT-drift & Support',
};

function displayedSupplier(cat, r) {
  if (!r.suggestedSupplier) return null;
  if (REAL_PRICE_CATEGORIES.has(cat?.category)) return r.suggestedSupplier;
  return CATEGORY_PARTNER_LABEL[cat?.category] ?? 'Verifierad leverantör';
}

function formatKr(n) {
  return new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 0 }).format(n ?? 0) + ' kr';
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

// ── Logo mark ─────────────────────────────────────────────────────────────────
function drawLogoMark(doc, ox, oy, size) {
  const S = size / 40;
  const grad = doc.linearGradient(ox + 20 * S, oy, ox + 20 * S, oy + 36 * S);
  grad.stop(0, T.gradTop);
  grad.stop(1, T.gradBot);
  doc.save();
  doc
    .moveTo(ox + 20 * S,   oy +  3 * S)
    .lineTo(ox + 37 * S,   oy + 36 * S)
    .lineTo(ox + 27.5 * S, oy + 36 * S)
    .lineTo(ox + 20 * S,   oy + 21.5 * S)
    .lineTo(ox + 12.5 * S, oy + 36 * S)
    .lineTo(ox +  3 * S,   oy + 36 * S)
    .closePath()
    .moveTo(ox + 20 * S, oy + 12.5 * S)
    .lineTo(ox + 24 * S, oy + 21 * S)
    .lineTo(ox + 16 * S, oy + 21 * S)
    .closePath();
  doc.fillColor(grad).fill('even-odd');
  doc.restore();
}

// ── PDF ────────────────────────────────────────────────────────────────────────
// Design principles:
//  - Proper page margins (56pt each side) so content feels contained
//  - No alternating row colors — clean white with hairline borders only
//  - Only the net-saving row and savings block carry brand color
//  - Logo mark and wordmark share exact vertical center

export function generatePdf(result) {
  const { harByte, matt, rubrik } = mejlLage(result);
  const utanJamforelse = UTAN_JAMFORELSE[rubrik];
  return new Promise((resolve, reject) => {
    const { extracted: ex, categorized: cat, recommendation: r } = result;
    const suppDisplay = displayedSupplier(cat, r);
    const catLabel    = CATEGORY_LABELS[cat?.category] ?? cat?.category ?? '';

    const PAD = 56;
    const doc = new PDFDocument({ margin: PAD, size: 'A4' });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const PW       = 595.28;
    const W        = PW - PAD * 2;  // 483pt usable width
    const PAGE_H   = doc.page.height; // 841.89pt A4
    const FOOTER_TOP = PAGE_H - PAD - 60; // fixed footer zone: last ~60pt of page
    let y = PAD;

    // Top gradient accent bar
    const topBar = doc.linearGradient(0, 0, PW, 0);
    topBar.stop(0, T.gradTop);
    topBar.stop(1, T.gradBot);
    doc.rect(0, 0, PW, 4).fill(topBar);

    // ── Header: logo mark + wordmark ─────────────────────────────────────────
    const MARK = 32;
    drawLogoMark(doc, PAD, y, MARK);

    // Wordmark vertically centered with the mark
    const WX   = PAD + MARK + 10;
    const WY   = y + (MARK - 18) / 2 + 1; // center 18pt text within 32pt mark
    doc.fontSize(18).font('Times-Bold').fillColor(T.ink).text('Arvo', WX, WY, { continued: true });
    doc.font('Times-Italic').fillColor(T.mutedSoft).text(' Flow');

    // Subtitle right-aligned, same vertical center
    doc.fontSize(9).font('Helvetica').fillColor(T.mutedSoft)
      .text('Din leverantörsanalys', PAD, WY + 1, { width: W, align: 'right' });

    y += MARK + 20;

    // Hairline rule
    doc.moveTo(PAD, y).lineTo(PW - PAD, y).strokeColor(T.border).lineWidth(0.5).stroke();
    y += 20;

    // ── Supplier + category ───────────────────────────────────────────────────
    doc.fontSize(20).font('Helvetica-Bold').fillColor(T.ink).text(ex.supplier ?? '', PAD, y);
    y += 26;
    doc.fontSize(10).font('Helvetica').fillColor(T.mutedSoft).text(catLabel, PAD, y);
    y += 28;

    // ── Savings block (full-bleed gradient) ───────────────────────────────────
    // Temporarily leave margins to draw full-width
    const BLK_H = 104;
    const blkGrad = doc.linearGradient(0, y, PW, y + BLK_H);
    blkGrad.stop(0, T.gradTop);
    blkGrad.stop(1, T.gradBot);
    doc.rect(0, y, PW, BLK_H).fill(blkGrad);

    if (harByte) {
      doc.fontSize(8).font('Helvetica-Bold').fillColor('rgba(255,255,255,0.60)')
        .text('DIN NETTOBESPARING', PAD, y + 16, { characterSpacing: 1.4 });
      doc.fontSize(40).font('Helvetica-Bold').fillColor(T.surface)
        .text('+' + formatKr(r.netSaving), PAD, y + 30);
      const costLine =
        formatKr(ex.annualCost) + ' → ' + formatKr(r.suggestedAnnualCost) + ' / år' +
        (suppDisplay ? '  hos  ' + suppDisplay : '') +
        '   ·   Arvos besparingsarvode ' + formatKr(r.arvoFee) + ' (20 %)';
      doc.fontSize(9.5).font('Helvetica').fillColor('rgba(255,255,255,0.78)')
        .text(costLine, PAD, y + 78, { width: W });
    } else {
      // Inget byte: ingen «+0 kr», inget «Arvo-pris 0 kr/år» (mätt i översynen, SA-02).
      doc.fontSize(8).font('Helvetica-Bold').fillColor('rgba(255,255,255,0.60)')
        .text(utanJamforelse ? utanJamforelse.rubrik.replace(/\.$/, '').toUpperCase() : 'INGET BYTE ATT REKOMMENDERA', PAD, y + 16, { characterSpacing: 1.4 });
      doc.fontSize(12).font('Helvetica').fillColor(T.surface)
        .text(utanJamforelse ? utanJamforelse.text : matt
          ? 'Vi jämförde er faktura mot verifierat publikt listpris och hittade inget byte vi kan belägga.'
          : 'Vi har inget verifierat jämförelsepris för den här fakturan i dag, så vi säger inget om er prisnivå.',
          PAD, y + 36, { width: W });
    }

    y += BLK_H + 28;

    // ── Details table — white rows, hairline borders only ────────────────────
    const ROW_H = 28;
    const LC = PAD;
    const RC = PAD + 210;

    const row = (label, value, opts = {}) => {
      // Just a top hairline — no background colors
      doc.moveTo(LC, y).lineTo(PW - LC, y).strokeColor(T.border).lineWidth(0.3).stroke();
      doc.fontSize(8).font('Helvetica').fillColor(T.mutedSoft)
        .text(label.toUpperCase(), LC, y + 8, { width: 200, characterSpacing: 0.5 });
      doc.fontSize(10.5)
        .font(opts.bold ? 'Helvetica-Bold' : 'Helvetica')
        .fillColor(opts.color ?? (opts.bold ? T.brand : T.inkSoft))
        .text(value ?? '–', RC, y + 7, { width: W - 210 });
      y += ROW_H;
    };

    row('Nuvarande leverantör', ex.supplier);
    row('Du betalar idag',      formatKr(ex.annualCost) + ' / år');
    row('Fakturadatum',         ex.date ?? '–');
    if (harByte) {
      if (suppDisplay) row('Föreslagen leverantör', suppDisplay, { bold: true });
      row('Verifierat pris',      formatKr(r.suggestedAnnualCost) + ' / år', { bold: true });
      row('Bruttobesparing',      formatKr(r.grossSaving));
      row('Arvos besparingsarvode (20 %)', formatKr(r.arvoFee));

      // Net saving row — brand soft background, left accent line
      doc.moveTo(LC, y).lineTo(PW - LC, y).strokeColor(T.border).lineWidth(0.3).stroke();
      doc.rect(LC, y, W, ROW_H).fill(T.brandSoft);
      doc.rect(LC, y, 2.5, ROW_H).fill(T.brand);
      doc.fontSize(8).font('Helvetica-Bold').fillColor(T.brandInk)
        .text('DIN NETTOBESPARING', LC + 8, y + 8, { characterSpacing: 0.5 });
      doc.fontSize(12).font('Helvetica-Bold').fillColor(T.brand)
        .text('+' + formatKr(r.netSaving), RC, y + 7);
      y += ROW_H;
    }
    // Bottom border of table
    doc.moveTo(LC, y).lineTo(PW - LC, y).strokeColor(T.border).lineWidth(0.3).stroke();

    // License overage
    if (r.licenseOverage > 0) {
      y += 16;
      const OH = 44;
      doc.rect(LC, y, W, OH).fill(T.warnSoft);
      doc.rect(LC, y, 2.5, OH).fill(T.warnBdr);
      doc.fontSize(8).font('Helvetica-Bold').fillColor(T.warning)
        .text('NOTERING OM LICENSER', LC + 10, y + 9, { characterSpacing: 0.5 });
      doc.fontSize(9).font('Helvetica').fillColor(T.inkSoft)
        .text(
          r.licenseOverage + ' överflödiga licenser — ytterligare ' + formatKr(r.overageSavings) + ' att spara.',
          LC + 10, y + 23, { width: W - 20 }
        );
      y += OH;
    }

    // ── Reasoning ─────────────────────────────────────────────────────────────
    y += 24;
    doc.fontSize(8).font('Helvetica-Bold').fillColor(T.brand)
      .text(harByte ? 'VARFÖR VI TROR DU KAN SPARA' : 'VÅR BEDÖMNING', PAD, y, { characterSpacing: 0.9 });
    y += 14;
    // Reserve space below reasoning for FOMO box + CTA line
    const CTA_H   = 28;
    const reasoningMaxH = Math.max(20, FOOTER_TOP - 24 - y - CTA_H - 12);
    doc.fontSize(10.5).font('Helvetica').fillColor(T.inkSoft)
      .text(kundensMotivering(r.reasoning).text ?? '', PAD, y, { width: W, lineGap: 3, height: reasoningMaxH });
    y += reasoningMaxH;

    // FOMO-rutan («i snitt 12–18 % i dolda överpriser») är struken — en siffra utan källa (regel 3).

    // ── CTA ───────────────────────────────────────────────────────────────────
    y += 12;
    doc.fontSize(9.5).font('Helvetica').fillColor(T.mutedSoft)
      .text('Hela analysen: arvoflow.se', LC, y, { width: W });

    // ── Footer ────────────────────────────────────────────────────────────────
    // Fixed position anchored to page bottom — never pushed to page 2
    const FY = FOOTER_TOP;
    doc.moveTo(PAD, FY).lineTo(PW - PAD, FY).strokeColor(T.border).lineWidth(0.5).stroke();

    const FMARK = 14;
    const FTX   = PW / 2 - 28;
    const FTY   = FY + 10;
    drawLogoMark(doc, FTX, FTY, FMARK);
    doc.fontSize(10).font('Times-Bold').fillColor(T.ink)
      .text('Arvo', FTX + FMARK + 5, FTY + 1, { continued: true });
    doc.font('Times-Italic').fillColor(T.mutedSoft).text(' Flow');
    doc.fontSize(8).font('Helvetica').fillColor(T.mutedSoft)
      .text(`arvoflow.se  ·  Besparingsarvode: ${PRISBESKED.arvodeKort}.`, PAD, FY + 24, { width: W, align: 'center' });

    doc.end();
  });
}

// ── HTML email ─────────────────────────────────────────────────────────────────
function logo(size, id) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="display:inline-block;vertical-align:middle"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#5DD6CA"/><stop offset="100%" stop-color="#1B6E66"/></linearGradient></defs><path fill="url(#${id})" fill-rule="evenodd" d="M20 3 L37 36 L27.5 36 L20 21.5 L12.5 36 L3 36 Z M20 12.5 L24 21 L16 21 Z"/></svg>`;
}

export function htmlEmail(result) {
  const { extracted: ex, categorized: cat, recommendation: r } = result;
  const { harByte, matt, rubrik } = mejlLage(result);
  const utanJamforelse = UTAN_JAMFORELSE[rubrik];
  const catLabel    = CATEGORY_LABELS[cat?.category] ?? cat?.category ?? '';
  const suppDisplay = displayedSupplier(cat, r);
  const isRealPrice = REAL_PRICE_CATEGORIES.has(cat?.category);

  const wr = (label, val, bold = false, color = T.inkSoft, nowrap = false) =>
    `<tr>
      <td style="padding:18px 14px 18px 16px;color:#3F5550;border-top:1px solid ${T.bg};font-size:13px;font-weight:500;width:40%;font-family:'Inter',Arial,sans-serif">${label}</td>
      <td style="padding:18px 16px 18px 14px;color:${color};font-weight:${bold ? 600 : 500};border-top:1px solid ${T.bg};font-size:${bold ? 15 : 14}px;font-family:'Inter',Arial,sans-serif;${nowrap ? 'white-space:nowrap' : ''}">${val}</td>
    </tr>`;

  const suppRow = suppDisplay
    ? `<tr>
        <td style="padding:18px 14px 18px 16px;color:#3F5550;border-top:1px solid ${T.bg};font-size:13px;font-weight:500;width:40%;font-family:'Inter',Arial,sans-serif">Föreslagen leverantör</td>
        <td style="padding:18px 16px 18px 14px;color:${T.brand};font-weight:600;border-top:1px solid ${T.bg};font-size:15px;font-family:'Inter',Arial,sans-serif">${suppDisplay}</td>
      </tr>`
    : '';

  const licenseBlock = r.licenseOverage > 0
    ? `<tr><td style="padding:0 44px 28px">
        <div style="border-left:3px solid ${T.warnBdr};background:${T.warnSoft};border-radius:0 8px 8px 0;padding:16px 22px">
          <p style="margin:0 0 5px;font-size:9px;font-weight:700;color:${T.warning};letter-spacing:.1em;text-transform:uppercase;font-family:'Inter',Arial,sans-serif">Notering om licenser</p>
          <p style="margin:0;font-size:13px;color:${T.inkSoft};line-height:1.65;font-family:'Inter',Arial,sans-serif">${r.licenseOverage} överflödiga licenser — ytterligare ${formatKr(r.overageSavings)} att spara.</p>
        </div>
      </td></tr>`
    : '';

  return `<!DOCTYPE html>
<html lang="sv">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Din Arvo-analys</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,600;0,700;1,400&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <style>:root{color-scheme:light!important}html,body{background-color:#EEF4F1!important;color:#0E1A17!important}@media(prefers-color-scheme:dark){:root{color-scheme:light!important}html,body{background-color:#EEF4F1!important;color:#0E1A17!important}}</style>
</head>
<body style="margin:0;padding:0;background:${T.bg};-webkit-font-smoothing:antialiased;color-scheme:light">
<table width="100%" cellpadding="0" cellspacing="0" style="background:${T.bg};padding:48px 16px;color-scheme:light">
<tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:20px;overflow:hidden;max-width:600px;width:100%;box-shadow:0 4px 32px rgba(14,26,23,0.10)">

  <!-- Top accent bar -->
  <tr><td style="height:4px;background:linear-gradient(90deg,#5DD6CA 0%,#1B6E66 100%);font-size:0;line-height:0">&nbsp;</td></tr>

  <!-- Header -->
  <tr>
    <td style="padding:24px 44px;border-bottom:1px solid ${T.bg};background:#FAFCFB">
      <table cellpadding="0" cellspacing="0" width="100%"><tr>
        <td style="vertical-align:middle">
          ${logo(32, 'hlg')}
          <span style="margin-left:9px;font-family:'Playfair Display',Georgia,serif;font-size:18px;font-weight:600;color:${T.ink};vertical-align:middle">Arvo</span>
          <em style="font-family:'Playfair Display',Georgia,serif;font-size:18px;font-weight:400;font-style:italic;color:${T.mutedSoft};vertical-align:middle"> Flow</em>
        </td>
        <td style="text-align:right;vertical-align:middle">
          <span style="display:inline-block;font-size:10px;color:${T.brand};font-family:'Inter',Arial,sans-serif;text-transform:uppercase;letter-spacing:.09em;font-weight:600;background:${T.brandSoft};padding:5px 12px;border-radius:100px">${catLabel}</span>
        </td>
      </tr></table>
    </td>
  </tr>

  <!-- Supplier -->
  <tr>
    <td style="padding:32px 44px 28px;border-bottom:1px solid ${T.bg}">
      <p style="margin:0 0 8px;font-size:10px;font-weight:600;color:${T.mutedSoft};letter-spacing:.1em;text-transform:uppercase;font-family:'Inter',Arial,sans-serif">Leverantörsanalys</p>
      <p style="margin:0;font-family:'Playfair Display',Georgia,serif;font-size:30px;font-weight:700;color:${T.ink};letter-spacing:-.5px;line-height:1.2">${ex.supplier}</p>
    </td>
  </tr>

  <!-- Hjälten: besparingen när ett byte finns, annars vad vi faktiskt såg -->
  <tr>
    <td style="background:linear-gradient(135deg,#5DD6CA 0%,#1B6E66 100%);padding:52px 44px 48px">
      ${harByte ? `
      <p style="margin:0 0 18px;font-size:11px;font-weight:700;color:rgba(255,255,255,0.60);text-transform:uppercase;letter-spacing:.18em;font-family:'Inter',Arial,sans-serif">Din nettobesparing</p>
      <p style="margin:0 0 22px;font-family:'Playfair Display',Georgia,serif;font-size:44px;font-weight:700;color:#ffffff;line-height:1.1;letter-spacing:-1px">+${formatKr(r.netSaving)}</p>
      <p style="margin:0;font-size:14px;color:rgba(255,255,255,0.75);line-height:1.7;font-family:'Inter',Arial,sans-serif">
        ${formatKr(ex.annualCost)} &rarr; ${formatKr(r.suggestedAnnualCost)}/år
        ${suppDisplay ? ` hos <strong style="color:rgba(255,255,255,0.92);font-weight:600">${suppDisplay}</strong>` : ''}
      </p>` : `
      <p style="margin:0 0 18px;font-size:11px;font-weight:700;color:rgba(255,255,255,0.60);text-transform:uppercase;letter-spacing:.18em;font-family:'Inter',Arial,sans-serif">${utanJamforelse ? utanJamforelse.rubrik.replace(/\.$/, '') : 'Inget byte att rekommendera'}</p>
      <p style="margin:0;font-size:16px;color:#ffffff;line-height:1.7;font-family:'Inter',Arial,sans-serif">
        ${utanJamforelse ? utanJamforelse.text : matt
          ? 'Vi jämförde er faktura mot verifierat publikt listpris och hittade inget byte vi kan belägga.'
          : 'Vi har inget verifierat jämförelsepris för den här fakturan i dag, så vi säger inget om er prisnivå.'}
      </p>`}
    </td>
  </tr>

  <!-- Details table -->
  <tr>
    <td style="padding:40px 44px 8px">
      <table width="100%" cellpadding="0" cellspacing="0">
        ${wr('Du betalar idag', formatKr(ex.annualCost) + '/år', false, T.inkSoft, true)}
        ${harByte ? `${suppRow}
        ${wr('Verifierat pris', formatKr(r.suggestedAnnualCost) + '/år', true, T.brand, true)}
        ${wr('Bruttobesparing', formatKr(r.grossSaving), false, T.inkSoft, true)}
        <tr style="background:${T.brandSoft}">
          <td style="padding:22px 16px 22px 19px;color:${T.brandInk};font-weight:700;font-size:10px;text-transform:uppercase;letter-spacing:.09em;border-top:1px solid #B8D9D1;border-left:3px solid ${T.brand};font-family:'Inter',Arial,sans-serif">Din nettobesparing</td>
          <td style="padding:22px 16px;color:${T.brand};font-size:22px;white-space:nowrap;font-weight:700;border-top:1px solid #B8D9D1;font-family:'Playfair Display',Georgia,serif">+${formatKr(r.netSaving)}</td>
        </tr>` : ''}
      </table>
      ${harByte ? `<p style="margin:16px 0 0;font-size:12px;color:#9DAAA5;line-height:1.6;font-family:'Inter',Arial,sans-serif">Arvos besparingsarvode: ${PRISBESKED.arvodeKort}.</p>` : ''}
    </td>
  </tr>

  ${licenseBlock}

  <!-- Reasoning -->
  <tr>
    <td style="padding:28px 44px 28px">
      <div style="border-left:3px solid ${T.brand};background:#F4F9F7;border-radius:0 10px 10px 0;padding:20px 24px">
        <p style="margin:0 0 10px;font-size:11px;font-weight:700;color:${T.brand};text-transform:uppercase;letter-spacing:.14em;font-family:'Inter',Arial,sans-serif">${harByte ? 'Varför vi tror du kan spara' : 'Vår bedömning'}</p>
        <p style="margin:0;font-size:14px;color:${T.inkSoft};line-height:1.85;font-family:'Inter',Arial,sans-serif">${kundensMotivering(r.reasoning).text ?? ''}</p>
      </div>
    </td>
  </tr>

  <!-- Här stod «En fullständig Arvo-skanning identifierar i snitt 12–18 % i dolda överpriser» —
       en siffra utan källa (regel 3). Ingen mätning bär den; den är struken. -->

  <!-- CTA -->
  <tr>
    <td style="padding:0 44px 48px;text-align:center">
      <table cellpadding="0" cellspacing="0" style="margin:0 auto 16px">
        <tr>
          <td style="border-radius:12px;background:linear-gradient(135deg,#5DD6CA 0%,#1B6E66 100%);box-shadow:0 6px 20px rgba(27,110,102,0.28)">
            <a href="https://arvoflow.se/flow/testa-faktura"
               style="display:inline-block;color:#ffffff;font-weight:600;font-size:15px;padding:17px 48px;text-decoration:none;font-family:'Inter',Arial,sans-serif;letter-spacing:.02em">
              ${harByte ? UNDERLAGET.cta : 'Se er analys'} &rarr;
            </a>
          </td>
        </tr>
      </table>

    </td>
  </tr>

  <!-- Footer -->
  <tr>
    <td style="border-top:1px solid ${T.bg};padding:28px 44px;text-align:center;background:#FAFCFB">
      <div style="margin-bottom:10px">
        ${logo(22, 'flg')}
        <span style="margin-left:7px;font-family:'Playfair Display',Georgia,serif;font-size:15px;font-weight:600;color:${T.ink};vertical-align:middle">Arvo</span>
        <em style="font-family:'Playfair Display',Georgia,serif;font-size:15px;font-weight:400;font-style:italic;color:${T.mutedSoft};vertical-align:middle"> Flow</em>
      </div>
      <p style="margin:0 0 5px;font-size:11px;color:${T.mutedSoft};line-height:1.6;font-family:'Inter',Arial,sans-serif">
        <a href="https://arvoflow.se" style="color:${T.brand};text-decoration:none">arvoflow.se</a>
        &nbsp;&middot;&nbsp;
        <a href="mailto:hej@arvoflow.se" style="color:${T.brand};text-decoration:none">hej@arvoflow.se</a>
      </p>
      <p style="margin:0;font-size:10px;color:#B0C4BE;line-height:1.6;font-family:'Inter',Arial,sans-serif">Besparingsarvode: ${PRISBESKED.arvodeKort}.</p>
    </td>
  </tr>

</table>
</td></tr>
</table>
</body>
</html>`;
}

// ── Handler ────────────────────────────────────────────────────────────────────

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Endast POST stöds' });

  if (!process.env.RESEND_API_KEY) {
    return send(res, 500, { error: 'E-posttjänsten är inte konfigurerad (RESEND_API_KEY saknas)' });
  }

  let body;
  try {
    body = req.body && typeof req.body === 'object' ? req.body : JSON.parse(req.body || '{}');
  } catch {
    return send(res, 400, { error: 'Ogiltig JSON' });
  }

  const { email, result } = body;

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return send(res, 400, { error: 'Ogiltig e-postadress' });
  }
  if (!result?.extracted || !result?.recommendation) {
    return send(res, 400, { error: 'Analysdata saknas i request' });
  }

  try {
    const pdfBuffer = await generatePdf(result);
    const resend    = new Resend(process.env.RESEND_API_KEY);
    const net       = result.recommendation?.netSaving ?? 0;
    const subject   = mejlLage(result).harByte
      // Nettot är efter engångsarvodet: första året (T-1, andra blicken på del 1c).
      ? `Du kan spara ${formatKr(net)} ${PRISBESKED.nettoPeriod} på ${result.extracted.supplier} – Arvo`
      : `Din Arvo-analys: ${result.extracted.supplier}`;

    kravSkickat(await resend.emails.send({
      from: FROM,
      to: email,
      subject,
      html: htmlEmail(result),
      attachments: [{ filename: 'Arvo-analys.pdf', content: pdfBuffer }],
    }));

    return send(res, 200, { ok: true });
  } catch (err) {
    console.error('[send-analysis] fel:', err.message);
    return send(res, 500, { error: 'Kunde inte skicka analysen — försök igen.' });
  }
}
