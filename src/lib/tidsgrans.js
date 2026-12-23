// src/lib/tidsgrans.js — ett formulär väntar inte för evigt på ett svar. Fältet är låst medan det skickas, så ett anrop som
// aldrig besvaras hade låst det tills sidan laddades om (U3-2). 45 s är över serverns egen gräns för analysmejlet (30 s).
export const tidsgrans = (ms = 45000) => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };
