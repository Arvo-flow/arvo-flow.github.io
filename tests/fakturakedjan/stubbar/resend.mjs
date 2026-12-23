// Stubbe för resend: inga mejl lämnar processen. Varje utskick bokförs i __MEJL,
// och __MEJLSVAR kan svara som Resend gör vid ett nej (tests/utskick.mjs).
export class Resend {
  constructor() {
    this.emails = { send: async (m) => { (globalThis.__MEJL ??= []).push(m); return globalThis.__MEJLSVAR?.(m) ?? { data: { id: 'stub' }, error: null }; } };
  }
}
export default Resend;
