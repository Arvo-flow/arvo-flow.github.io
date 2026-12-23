// tests/knapp.mjs — knappens text syns när pekaren ligger över den (KN). Avläst 23 dec 2026 i en skärmbild: varje grön
// knapp på sajten blev tom vid hover, för hover-lagret ritades ovanpå texten.
//
// FÅNGAR: att lagret i src/components/Button.js åter läggs över texten.
// BLIND: andra komponenter med egna lager. Pixlarna i webbläsaren mäts av scripts/screenshot-utskick.mjs.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

describe('KN · knappen', () => {
  test('KN-01 · hover-lagret ligger under texten', () => {
    const kod = readFileSync(new URL('../src/components/Button.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const lager = [...kod.matchAll(/&::(after|before)\s*\{([^{}]*(?:\$\{[^}]*\}[^{}]*)*)\}/g)];
    assert.equal(lager.length, 1, 'premissen: ett lager');
    assert.match(lager[0][2], /z-index: -1;/);
    assert.match(kod.slice(0, lager[0].index).split('css`').at(-1), /isolation: isolate;/, 'utan egen staplingsordning hamnar lagret bakom hela knappen');
  });
});
