// Stubbe för @vercel/kv: en Map, nollställd före varje fall (globalThis.__KV). FX-kursen ligger i KV
// med en riktig källa och dagens datum, annars spärrar FX-grinden fakturan och instrumentet mäter sin
// egen spärr (samma läxa som scripts/prissattningsgrad.mjs).
const kv = () => (globalThis.__KV ??= new Map());
// Utgångstiden följer den klocka fallet ställt. Utan den levde varje räknare för evigt, och en för kort tid syntes inte (GK-11).
const UT = new WeakMap();
const ut = () => { if (!UT.has(kv())) UT.set(kv(), new Map()); return UT.get(kv()); };
const satt = (k, sek) => { if (sek) ut().set(k, Date.now() + sek * 1000); else ut().delete(k); };
const stada = (k) => { if (Date.now() >= (ut().get(k) ?? Infinity)) { kv().delete(k); ut().delete(k); } };
export function createClient() {
  return {
    get: async (k) => {
      stada(k);
      if (kv().has(k)) return kv().get(k);
      if (/^ratelimit:/.test(k)) return null;   // «rate» nedan träffade räknaren, så IP-taket slog aldrig till i kedjan (GK-11)
      // Ett fall kan bära sin egen kurs, t.ex. en som inte är färsk (FV-A20, Ö-1).
      if (/fx|kurs|rate/i.test(k) && globalThis.__FALL?.fxKurs) return globalThis.__FALL.fxKurs;
      if (/fx|kurs|rate/i.test(k)) {
        return { rate: 10.5, source: 'riksbank', date: new Date().toISOString().slice(0, 10), fetchedAt: new Date().toISOString() };
      }
      return null;
    },
    set: async (k, v, o) => { kv().set(k, v); satt(k, o?.ex); return 'OK'; },
    del: async (...ks) => { for (const k of ks.flat()) kv().delete(k); return 1; },
    incr: async (k) => { stada(k); const n = (Number(kv().get(k)) || 0) + 1; kv().set(k, n); return n; },
    incrby: async (k, d) => { const n = (Number(kv().get(k)) || 0) + d; kv().set(k, n); return n; },
    expire: async (k, sek) => { satt(k, sek); return 1; },
    ttl: async () => -1,
    exists: async (...ks) => ks.flat().filter((k) => kv().has(k)).length,
    mget: async (...ks) => ks.flat().map((k) => (kv().has(k) ? kv().get(k) : null)),
    sadd: async () => 1, smembers: async () => [], hget: async () => null, hset: async () => 1,
    lpush: async () => 1, lrange: async () => [], scan: async () => [0, []],
  };
}
export const kv0 = createClient();
export { kv0 as kv };
