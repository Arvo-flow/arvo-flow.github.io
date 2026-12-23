// lib/utskick.js — ett avvisat mejl är inte ett skickat mejl.
//
// Resend kastar inte när ett mejl avvisas (resend 6.x). Den svarar `{ data: null, error }`, så en kod som bara
// väntar in anropet ser likadan ut vid ett ja och ett nej. Mätt 22 dec 2026: 17 av 25 utskick i api/, lib/ och agents/ läste
// aldrig svaret. Det dyraste var avtalspåminnelsen. Den bokfördes som skickad, så nästa körning försökte inte
// igen, och kunden missade sista uppsägningsdagen utan att någon visste det.
//
// FÅNGAR: ett nej från Resend, och ett svar utan mejl-id.
// BLIND: ett ja betyder att Resend tagit emot mejlet, aldrig att det kommit fram. En studs (som till en adress
//   utan MX-post) syns bara i Resends egen logg.

/**
 * Släpper bara ett svar som bär ett mejl-id. Allt annat kastar, så att anroparens catch gör det den ska:
 * låter bli att bokföra, eller säger till kunden att det inte gick. UT-01.
 */
export function kravSkickat(svar) {
  if (svar?.error) throw new Error(`avvisat av Resend: ${svar.error.message ?? JSON.stringify(svar.error)}`);
  if (!svar?.data?.id) throw new Error('Resend svarade utan mejl-id');
  return svar;
}

/** Skickar, loggar ett misslyckande och svarar sant eller falskt. För utskick där anroparen själv väljer väg. */
export async function skicka(resend, meddelande, etikett) {
  try {
    kravSkickat(await resend.emails.send(meddelande));
    return true;
  } catch (err) {
    console.error(`[utskick] ${etikett} skickades inte:`, err.message);
    return false;
  }
}
