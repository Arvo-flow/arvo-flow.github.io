// api/activate-intelligence.mjs
// POST { email, company?, supplier?, category?, annualCost?, suggestedAnnualCost?,
//        netSaving?, arvoFee?, reasoning?, diagScore?, diagLabel?, diagInsight?, source }
// Cold signup (source=intelligence-page): premium welcome email.
// Post-analysis signup (source=testa-faktura): full briefing email with analysis data.

import { kundensMotivering, ANSVARSGRANS, LOFTEN, PRISBESKED } from '../lib/kundmeningar.js';
import { Resend } from 'resend';
import { getDb } from '../lib/db.js';
import { diagnosEtikett } from '../lib/lagesregister.js';
import { skicka } from '../lib/utskick.js';

export const config = { maxDuration: 15 };

const resend   = new Resend(process.env.RESEND_API_KEY);
const FROM     = process.env.RESEND_FROM         ?? 'Arvo Intelligence <analys@arvoflow.se>';
const INTERNAL = process.env.ARVO_INTERNAL_EMAIL ?? 'hej@arvoflow.se';

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function fmt(n) {
  if (n == null || isNaN(n)) return '–';
  return new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 0 }).format(n);
}

function diagColors(score) {
  if (score < 45) return { dot: '#DC2626', bg: '#FEF2F2', labelClr: '#991B1B' };
  if (score < 65) return { dot: '#D97706', bg: '#FFFBEB', labelClr: '#92400E' };
  if (score < 80) return { dot: '#65A30D', bg: '#F7FEE7', labelClr: '#365314' };
  return { dot: '#1B7A6E', bg: '#DCEEEA', labelClr: '#0E4F47' };
}

// ── Cold signup: welcome email ────────────────────────────────────────────────

export function buildWelcomeHtml(email, company) {
  const firstName  = email.split('@')[0].split('.')[0];
  const displayName = company
    ? company.trim()
    : firstName.charAt(0).toUpperCase() + firstName.slice(1);

  return `<!DOCTYPE html>
<html lang="sv">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Anmälan mottagen · Arvo Intelligence</title>
</head>
<body style="margin:0;padding:0;background:#F2F7F4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">

<table width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" style="padding:40px 20px 60px;">

<table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:540px;">

  <!-- dark header -->
  <tr><td style="background:#060D0B;border-radius:20px 20px 0 0;padding:28px 36px 28px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
      <td>
        <span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#1DB09A;margin-right:8px;vertical-align:middle;"></span>
        <span style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.22em;color:#4FBFB3;vertical-align:middle;">Arvo Intelligence</span>
      </td>
      <td align="right">
        <span style="font-size:11px;color:rgba(255,255,255,0.30);">Anmälan mottagen</span>
      </td>
    </tr></table>
    <p style="margin:20px 0 0;font-size:28px;font-weight:800;color:#ffffff;letter-spacing:-.025em;line-height:1.15;">
      Tack${company ? ` — ${displayName}` : ''}.
    </p>
    <p style="margin:10px 0 0;font-size:14px;color:rgba(255,255,255,0.45);line-height:1.6;">
      ${LOFTEN.intelligenceAnmalan.text}
    </p>
  </td></tr>

  <!-- body -->
  <tr><td style="background:#ffffff;padding:32px 36px 8px;border-left:1px solid #D5E2DC;border-right:1px solid #D5E2DC;">

    <p style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.18em;color:#1B7A6E;margin:0 0 20px;">Vad händer nu</p>

    <!-- step 1 -->
    <table cellpadding="0" cellspacing="0" border="0" style="margin-bottom:20px;width:100%"><tr>
      <td width="36" valign="top">
        <span style="display:inline-block;width:26px;height:26px;border-radius:50%;background:#060D0B;color:#ffffff;font-size:12px;font-weight:700;text-align:center;line-height:26px;">1</span>
      </td>
      <td valign="top" style="padding-left:8px;">
        <p style="font-size:14px;font-weight:700;color:#0E1A17;margin:3px 0 4px;letter-spacing:-.01em;">En av grundarna hör av sig</p>
        <p style="font-size:13px;color:#5C6E68;margin:0;line-height:1.6;">Vi går igenom vad abonnemanget omfattar och startar det när ni vill.</p>
      </td>
    </tr></table>

    <!-- step 2 -->
    <table cellpadding="0" cellspacing="0" border="0" style="margin-bottom:20px;width:100%"><tr>
      <td width="36" valign="top">
        <span style="display:inline-block;width:26px;height:26px;border-radius:50%;background:#060D0B;color:#ffffff;font-size:12px;font-weight:700;text-align:center;line-height:26px;">2</span>
      </td>
      <td valign="top" style="padding-left:8px;">
        <p style="font-size:14px;font-weight:700;color:#0E1A17;margin:3px 0 4px;letter-spacing:-.01em;">Med abonnemanget: utskick utan att ni frågar</p>
        <p style="font-size:13px;color:#5C6E68;margin:0;line-height:1.6;">${LOFTEN.premiumutskick.text}</p>
      </td>
    </tr></table>

    <!-- step 3 -->
    <table cellpadding="0" cellspacing="0" border="0" style="margin-bottom:28px;width:100%"><tr>
      <td width="36" valign="top">
        <span style="display:inline-block;width:26px;height:26px;border-radius:50%;background:#060D0B;color:#ffffff;font-size:12px;font-weight:700;text-align:center;line-height:26px;">3</span>
      </td>
      <td valign="top" style="padding-left:8px;">
        <p style="font-size:14px;font-weight:700;color:#0E1A17;margin:3px 0 4px;letter-spacing:-.01em;">Redan i dag, utan abonnemang</p>
        <p style="font-size:13px;color:#5C6E68;margin:0;line-height:1.6;">${LOFTEN.vidarebefordran.text}</p>
      </td>
    </tr></table>

    <div style="border-top:1px solid #EEF4F2;padding-top:28px;margin-bottom:28px;">
      <p style="font-size:13px;color:#5C6E68;margin:0 0 18px;line-height:1.6;">Eller ladda upp en faktura direkt och se vad ni betalar mot verifierat publikt listpris.</p>
      <a href="https://arvoflow.se/testa-faktura" style="display:block;text-align:center;background:linear-gradient(135deg,#5DD6CA 0%,#1B6E66 100%);color:#ffffff;font-size:15px;font-weight:700;padding:16px 32px;border-radius:12px;text-decoration:none;letter-spacing:-.01em;">Analysera er första faktura &rarr;</a>
    </div>

  </td></tr>

  <!-- footer -->
  <tr><td style="background:#F8FAF9;border:1px solid #D5E2DC;border-top:none;border-radius:0 0 20px 20px;padding:20px 36px;">
    <p style="font-size:11px;color:#8A9E98;margin:0;line-height:1.7;text-align:center;">
      Arvo Intelligence &middot; 1&nbsp;995&nbsp;kr/m&aring;n &middot; Ingen bindningstid<br>
      <a href="https://arvoflow.se" style="color:#1B7A6E;text-decoration:none;">arvoflow.se</a>
    </p>
  </td></tr>

</table>
</td></tr></table>
</body></html>`;
}

// ── Post-analysis: full briefing email ────────────────────────────────────────

/** Avståndet över jämförelsepriset ur samma två tal som poängen — «Optimalt» får aldrig sättas på en
 *  överbetalning (DG-02). Utan båda talen: 0, alltså ingen spärr, men då finns heller ingen mätt poäng. */
export const overMarketPctAv = (annualCost, suggestedAnnualCost) => {
  const a = Number(annualCost) || 0; const s = Number(suggestedAnnualCost) || 0;
  return a > 0 && s > 0 && a > s ? Math.round(((a - s) / s) * 100) : 0;
};

export function buildBriefingHtml({ supplier, annualCost, suggestedAnnualCost, netSaving, arvoFee, reasoning: raReasoning, diagScore, diagLabel, diagInsight }) {
  // Modelltexten kommer från webbläsaren — den passerar registret här (KM-08).
  const reasoning = kundensMotivering(raReasoning).text;
  const dateStr = new Date().toLocaleDateString('sv-SE', { day: 'numeric', month: 'long', year: 'numeric' });
  // ── ETIKETTEN SLÅS UPP I REGISTRET, INTE I KLIENTENS ANROP (Lägesregistret 2026-09-23) ──
  // Här stod `diagColors(diagScore ?? 72)` — en omätt poäng fick en påhittad 72:as färg — och
  // etiketten togs ur anropet. Mätt i översynen: mejlet sa «Kritisk 0 /100» om ett avtal vi aldrig
  // jämfört. Nu: etiketten ur lib/lagesregister.js, och utan poäng neutral färg och «Inte mätt».
  const matt    = diagScore != null && Number.isFinite(Number(diagScore));
  const dc      = matt ? diagColors(Number(diagScore)) : { dot: '#9CA3AF', bg: '#F3F4F6', labelClr: '#4B5563' };
  const score   = matt ? Number(diagScore) : '–';
  const label   = matt ? diagnosEtikett(Number(diagScore), { overMarketPct: overMarketPctAv(annualCost, suggestedAnnualCost) }) : 'Inte mätt';
  // Besparingsrutan står bara över ett byte. Utan ett stod «Möjlig nettobesparing +0 kr/år · 45 456 → – kr/år
  // · Arvos arvode 0 kr» i varje mejl om en faktura utan byte, också för varje mobilfaktura, där inget
  // jämfördes (FV-A11).
  const harBesparing = (Number(netSaving) || 0) > 0;

  return `<!DOCTYPE html>
<html lang="sv">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Arvo Intelligence &middot; ${supplier ?? 'Er briefing'}</title>
</head>
<body style="margin:0;padding:0;background:#F2F7F6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">

<table width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" style="padding:40px 20px 60px;">

<table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:540px;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #D5E2DC;">

<tr><td height="3" style="background:#1B7A6E;font-size:0;line-height:0;">&nbsp;</td></tr>

<tr><td style="padding:24px 36px 20px;border-bottom:1px solid #EEF4F2;">
<table width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#1B7A6E;margin-right:7px;vertical-align:middle;"></span><span style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.2em;color:#1B7A6E;vertical-align:middle;">Arvo Intelligence</span></td>
<td align="right"><span style="font-size:11px;color:#8A9E98;">${dateStr}</span></td>
</tr></table>
</td></tr>

<tr><td style="padding:28px 36px 24px;border-bottom:1px solid #EEF4F2;">
<p style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.12em;color:#8A9E98;margin:0 0 6px;">Analyserad leverant&ouml;r</p>
<h1 style="font-size:30px;font-weight:800;color:#0E1A17;margin:0 0 18px;letter-spacing:-.025em;line-height:1.1;">${supplier ?? '&ndash;'}</h1>
<table cellpadding="0" cellspacing="0" border="0"><tr>
<td style="vertical-align:middle;padding-right:20px;">
  <span style="display:inline-block;background:${dc.bg};border-radius:100px;padding:5px 13px 5px 10px;">
    <span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${dc.dot};vertical-align:middle;margin-right:5px;"></span>
    <span style="font-size:12.5px;font-weight:700;color:${dc.labelClr};vertical-align:middle;">${label}</span>
  </span>
</td>
<td style="vertical-align:middle;">
  <span style="font-size:44px;font-weight:800;color:${dc.dot};letter-spacing:-.03em;line-height:1;">${score}</span>
  <span style="font-size:14px;color:#8A9E98;">/100</span>
</td>
</tr></table>
${diagInsight ? `<p style="font-size:13.5px;color:#3D5249;margin:14px 0 0;line-height:1.6;">${diagInsight}</p>` : ''}
</td></tr>

${harBesparing ? `<tr><td style="padding:24px 36px;background:#F0FDF9;border-bottom:1px solid #D5E2DC;">
<p style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.14em;color:#047857;margin:0 0 8px;">Möjlig nettobesparing</p>
<p style="font-size:40px;font-weight:800;color:#0E1A17;margin:0 0 8px;letter-spacing:-.03em;line-height:1;">+${fmt(netSaving)}&nbsp;<span style="font-size:18px;font-weight:400;color:#5C6E68;">kr ${PRISBESKED.nettoPeriod}</span></p>
<p style="font-size:13px;color:#5C6E68;margin:0;">${fmt(annualCost)} &rarr; ${fmt(suggestedAnnualCost)} kr/&aring;r &middot; Arvos arvode ${fmt(arvoFee)} kr: ${PRISBESKED.arvodeKort}</p>
</td></tr>` : ''}

${reasoning ? `<tr><td style="padding:24px 36px;border-bottom:1px solid #EEF4F2;">
<p style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.12em;color:#8A9E98;margin:0 0 12px;">Arvos bed&ouml;mning</p>
<div style="border-left:2px solid #B8D4CB;padding-left:16px;">
<p style="font-size:14px;color:#1F2E2A;line-height:1.7;font-style:italic;margin:0;">&ldquo;${reasoning}&rdquo;</p>
</div>
</td></tr>` : ''}

<tr><td style="padding:28px 36px 24px;">
<a href="https://arvoflow.se/testa-faktura" style="display:block;text-align:center;background:linear-gradient(135deg,#5DD6CA 0%,#1B6E66 100%);color:#ffffff;font-size:15px;font-weight:700;padding:16px 32px;border-radius:12px;text-decoration:none;letter-spacing:-.01em;">Analysera fler fakturor &rarr;</a>
<p style="text-align:center;font-size:12px;color:#8A9E98;margin:12px 0 0;line-height:1.6;">${ANSVARSGRANS.niAgerar}</p>
</td></tr>

<tr><td style="padding:0 24px 28px;">
<div style="border:1px solid #D5E2DC;border-top:2px solid #1B7A6E;border-radius:14px;padding:20px 22px;">
<p style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.18em;color:#1B7A6E;margin:0 0 8px;">Helhetsbilden</p>
<p style="font-size:16px;font-weight:800;color:#0E1A17;margin:0 0 8px;letter-spacing:-.02em;">Det h&auml;r var en faktura.</p>
<p style="font-size:13px;color:#5C6E68;margin:0 0 18px;line-height:1.6;">${LOFTEN.vidarebefordran.text}</p>
<a href="https://arvoflow.se/testa-faktura" style="display:inline-block;padding:10px 18px;border:1px solid #D5E2DC;border-radius:8px;font-size:13px;font-weight:600;color:#0E1A17;text-decoration:none;background:#ffffff;">Analysera fler fakturor &rarr;</a>
</div>
</td></tr>

<tr><td style="padding:20px 36px 28px;border-top:1px solid #EEF4F2;">
<p style="font-size:13px;color:#3D5249;margin:0 0 14px;text-align:center;line-height:1.6;">${LOFTEN.intelligenceAnmalan.text}</p>
<p style="font-size:11px;color:#8A9E98;margin:0;text-align:center;line-height:1.7;">Arvo Flow &middot; arvoflow.se &middot; hej@arvoflow.se<br>Arvo l&auml;ser bara faktura-mail &mdash; aldrig personlig korrespondens.</p>
</td></tr>

</table>
</td></tr></table>
</body></html>`;
}

// ── Handler ───────────────────────────────────────────────────────────────────

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });

  let body;
  try {
    body = typeof req.body === 'object' ? req.body : JSON.parse(req.body);
  } catch {
    return send(res, 400, { error: 'Invalid JSON' });
  }

  const {
    email, company, supplier, category,
    annualCost, suggestedAnnualCost, netSaving, arvoFee,
    reasoning, diagScore, diagLabel, diagInsight,
    source = 'unknown',
  } = body ?? {};

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email))) {
    return send(res, 400, { error: 'Ogiltig e-postadress' });
  }

  const companyName    = company ?? supplier ?? null;
  const isColdSignup   = !diagScore && source === 'intelligence-page';

  // ── Persist ──────────────────────────────────────────────────────────────
  const db = getDb();
  let activationId = null;
  if (db) {
    try {
      await db`
        CREATE TABLE IF NOT EXISTS intelligence_activations (
          id          UUID        DEFAULT gen_random_uuid() PRIMARY KEY,
          email       TEXT        NOT NULL,
          company     TEXT,
          supplier    TEXT,
          category    TEXT,
          annual_cost INTEGER,
          net_saving  INTEGER,
          diag_score  INTEGER,
          diag_label  TEXT,
          source      TEXT        NOT NULL DEFAULT 'unknown',
          created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      const rows = await db`
        INSERT INTO intelligence_activations
          (email, company, supplier, category, annual_cost, net_saving, diag_score, diag_label, source)
        VALUES
          (${email}, ${companyName}, ${supplier ?? null}, ${category ?? null},
           ${annualCost ?? null}, ${netSaving ?? null}, ${diagScore ?? null},
           ${diagScore != null && Number.isFinite(Number(diagScore)) ? diagnosEtikett(Number(diagScore), { overMarketPct: overMarketPctAv(annualCost, suggestedAnnualCost) }) : null}, ${source})
        RETURNING id
      `;
      activationId = rows[0]?.id ?? null;
    } catch (err) {
      console.error('[activate-intelligence] DB error:', err.message);
    }
  }

  // ── Internal alert ────────────────────────────────────────────────────────
  // Larmet går först: utan det hör ingen av sig, och då får kunden inget mejl som säger att någon gör det (U1-9).
  const larm = await skicka(resend, {
    from:    FROM,
    to:      INTERNAL,
    subject: `[Intelligence] ${isColdSignup ? 'Ny prenumerant' : 'Ny aktivering'}: ${email}${companyName ? ` — ${companyName}` : ''}${netSaving ? ` +${fmt(netSaving)} kr netto ${PRISBESKED.nettoPeriod}` : ''}`,
    html: `<p style="font-family:sans-serif;font-size:14px;line-height:1.8;">
        <b>Typ:</b> ${isColdSignup ? 'Kald anmälan (Intelligence-sidan)' : 'Post-analys aktivering'}<br>
        <b>E-post:</b> ${email}<br>
        <b>Bolag:</b> ${companyName ?? '–'}<br>
        <b>Kategori:</b> ${category ?? '–'}<br>
        <b>Score:</b> ${diagScore != null && Number.isFinite(Number(diagScore)) ? `${diagScore}/100 (${diagnosEtikett(Number(diagScore), { overMarketPct: overMarketPctAv(annualCost, suggestedAnnualCost) })})` : 'inte mätt'}<br>
        <b>Nettobesparing:</b> ${netSaving ? `+${fmt(netSaving)} kr ${PRISBESKED.nettoPeriod}` : '–'}<br>
        <b>K&auml;lla:</b> ${source}<br>
        <b>ID:</b> ${activationId ?? '–'}
      </p>`,
  }, 'internt larm om anmälan');
  if (!larm) return send(res, 502, { error: 'Vi kunde inte ta emot anmälan just nu — försök igen om en stund.' });

  // ── Customer email ────────────────────────────────────────────────────────
  const html    = isColdSignup
    ? buildWelcomeHtml(email, companyName)
    : buildBriefingHtml({ supplier: companyName, annualCost, suggestedAnnualCost, netSaving, arvoFee, reasoning, diagScore, diagLabel, diagInsight });

  const subject = isColdSignup
    ? 'Vi har tagit emot er anmälan till Arvo Intelligence'
    : `Arvo Intelligence · ${companyName ?? 'Er leverantörsanalys'}`;

  // Anmälan har nått oss. Faller kundens mejl är det bara det som saknas, och svaret säger det.
  const kvitto = await skicka(resend, { from: FROM, to: email, subject, html }, 'kundens mejl om anmälan');

  send(res, 200, { ok: true, id: activationId, bekraftelseSkickad: kvitto });
}
