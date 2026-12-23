// tests/skarmen.mjs — renderingssonderna körs i Grinden, och ingen sond glöms (SM). Sviten var grön med arton fel inlagda i
// fakturavyns formulär, medan sonden fällde dem (U2-6). Två sonder hade blivit röda utan att någon såg det.
//
// BLIND: att en sonds kontroller räcker. Här prövas att den körs och att ett rött svar syns.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { huvud, korAlla, SONDER, UTANFOR } from '../scripts/skarmen.mjs';

const ROT = new URL('..', import.meta.url).pathname;

describe('SM · skärmen', () => {
  test('SM-01 · varje renderingssond körs i Grinden eller har ett skrivet skäl', () => {
    const alla = readdirSync(join(ROT, 'scripts')).map((f) => /^screenshot-(.+)\.mjs$/.exec(f)?.[1]).filter(Boolean).sort();
    assert.ok(alla.length >= 39, `premissen: sonderna hittas (${alla.length})`);
    assert.deepEqual([...SONDER, ...Object.keys(UTANFOR)].sort(), alla);
    for (const n of SONDER) {
      const kod = readFileSync(join(ROT, `scripts/screenshot-${n}.mjs`), 'utf8');
      assert.match(kod, /process\.exitCode = 1/, `${n} kan inte bli röd`);
      assert.doesNotMatch(kod, /goto\([`'"]https:/, `${n} öppnar en sida på nätet`);
    }
    // En sond som kallas en bild får inte ha egna kontroller: då är skälet osant, och den ska köras.
    for (const [n, skal] of Object.entries(UTANFOR)) {
      if (/prövar ingenting/.test(skal)) assert.doesNotMatch(readFileSync(join(ROT, `scripts/screenshot-${n}.mjs`), 'utf8'), /process\.exitCode = 1/, n);
    }
  });

  test('SM-02 · en sond som faller, kraschar, hänger eller saknas blir röd, och en grön blir grön', async () => {
    const katalog = mkdtempSync(join(tmpdir(), 'skarmen-'));
    try {
      const skriv = (n, kod) => writeFileSync(join(katalog, `screenshot-${n}.mjs`), kod);
      skriv('gron', "console.log('✓ allt');");
      skriv('fel', "console.error('✗ beloppet saknas'); process.exitCode = 1;");
      skriv('krasch', "throw new Error('webbläsaren startade inte');");
      skriv('hanger', 'setTimeout(() => {}, 9000);');   // ändlig: dödas den inte blir den grön, och då faller testet
      // En krasch utan röd kontroll körs om en gång. Ett rött svar körs inte om: då hade en vy som ibland visar fel blivit grön.
      const forsta = (n) => `import { existsSync, writeFileSync } from 'node:fs'; const f = new URL('./${n}', import.meta.url); const igen = existsSync(f); writeFileSync(f, '');`;
      skriv('vinglig', `${forsta('v')} if (!igen) throw new Error('webbläsaren dog'); console.log('✓ allt');`);
      skriv('ibland', `${forsta('i')} if (!igen) { console.error('✗ fel adress'); process.exitCode = 1; }`);
      const rader = [];
      const roda = await korAlla(['gron', 'fel', 'krasch', 'hanger', 'saknas', 'vinglig', 'ibland'], { katalog, grans: 1500, platser: 7, skriv: (r) => rader.push(r) });
      assert.deepEqual(roda.sort(), ['fel', 'hanger', 'ibland', 'krasch', 'saknas']);
      const text = rader.join('\n');
      for (const s of ['✓ gron', '✗ beloppet saknas', 'webbläsaren startade inte', 'svarade inte på 1.5 s', '⟳ vinglig kraschade', 'webbläsaren dog', '✓ vinglig']) assert.ok(text.includes(s), s);
      // Utgångskoden är det Grinden läser.
      const bygge = join(katalog, 'screenshot-gron.mjs'); const val = { katalog, bygge, skriv: () => {} };
      assert.deepEqual([await huvud(['gron'], val), await huvud(['gron', 'fel'], val), await huvud(['gron'], { ...val, bygge: join(katalog, 'finns-inte') })], [0, 1, 1]);
      assert.equal(spawnSync(process.execPath, [join(ROT, 'scripts/skarmen.mjs'), 'finns-inte'], { encoding: 'utf8' }).status, 1);
    } finally { rmSync(katalog, { recursive: true, force: true }); }
  });

  test('SM-03 · Grinden bygger sajten och kör sonderna, och ett rött svar stoppar', () => {
    const yml = readFileSync(join(ROT, '.github/workflows/grinden.yml'), 'utf8');
    const jobb = /\n  skarmen:\n([\s\S]*?)(?=\n  [a-z-]+:\n|$)/.exec(yml)?.[1] ?? '';
    assert.match(jobb, /name: Skärmen/);
    const steg = [...jobb.matchAll(/^\s+(?:- )?run: (.+)$/gm)].map((m) => m[1].trim());
    assert.ok(steg.some((s) => /npm run build/.test(s)), 'sajten byggs inte');
    assert.equal(steg.at(-1), 'node scripts/skarmen.mjs', 'sonderna är jobbets sista kommando, utan något efter som kan göra det grönt');
    assert.ok(steg.findIndex((s) => /npm run build/.test(s)) < steg.length - 1);
    assert.doesNotMatch(jobb, /continue-on-error|secrets\./);
  });
});
