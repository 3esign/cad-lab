'use strict';
// F33: nedelja 0 — PSVT:R screening + remedijalna radionica (izvor 10.18260/1-2--31736, ASEE 2019).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');

const PSVT = require('../katalog/psvt');
const K = require('../katalog/kurikulum');
const { KOMANDE } = require('../studio/komande');
const STUDIO = Object.keys(KOMANDE);

test('f33: prag poziva u radionicu je strogo ispod 70% i validira opseg [0,1]', () => {
  assert.equal(PSVT.PRAG_RADIONICE, 0.7);
  assert.equal(PSVT.pozivURadionicu(0), true);
  assert.equal(PSVT.pozivURadionicu(0.69), true);
  assert.equal(PSVT.pozivURadionicu(0.7), false);
  assert.equal(PSVT.pozivURadionicu(0.95), false);
  assert.equal(PSVT.pozivURadionicu(1), false);
  assert.throws(() => PSVT.pozivURadionicu(1.5), RangeError);
  assert.throws(() => PSVT.pozivURadionicu(-0.1), RangeError);
  assert.throws(() => PSVT.pozivURadionicu('70%'), RangeError);
});

test('f33: bodovi radionice = 5% ocene kursa (Workshop A = 3 boda, A+B = svih 5)', () => {
  assert.equal(PSVT.UDIO_U_OCENI, 0.05);
  assert.equal(PSVT.MAX_BODOVA, 5);
  assert.equal(PSVT.BODOVI_WORKSHOP_A, 3);
  assert.equal(PSVT.bodoviRadionice({}), 0);
  assert.equal(PSVT.bodoviRadionice({ workshopB: true }), 0);
  assert.equal(PSVT.bodoviRadionice({ workshopA: true }), 3);
  assert.equal(PSVT.bodoviRadionice({ workshopA: true, workshopB: true }), 5);
  assert.ok(PSVT.bodoviRadionice({ workshopA: true, workshopB: true }) <= PSVT.MAX_BODOVA * PSVT.UDIO_U_OCENI * 100);
});

test('f33: plan nedelje 0 — PSVT:R za sve, pa dve 4-nedeljne radionice uz ponovni test', () => {
  const plan = PSVT.planNedelja0();
  assert.equal(plan.length, 3);
  assert.equal(plan[0].faza, 'nedelja 0');
  assert.match(plan[0].aktivnost, /PSVT:R/);
  assert.equal(plan[0].ponoviTest, false);
  assert.equal(plan[1].trajanjeNedelja, 4);
  assert.equal(plan[2].trajanjeNedelja, 4);
  assert.equal(plan[1].ponoviTest, true);
  assert.equal(plan[2].ponoviTest, true);
  assert.match(plan[1].aktivnost, /70%/);
  assert.equal(PSVT.NEDELJA_RADIONICE, 4);
});

test('f33: preporuka nosi prag, poziv, max bodova i DOI izvora', () => {
  const p = PSVT.preporuka(0.65);
  assert.equal(p.poziv, true);
  assert.equal(p.prag, 0.7);
  assert.equal(p.maxBodova, 5);
  assert.equal(p.udioUOceni, 0.05);
  assert.match(p.izvor, /10\.18260\/1-2--31736/);
  assert.equal(PSVT.preporuka(0.8).poziv, false);
  assert.match(PSVT.CITAT_EFEKTA, /53% -> 89%/);
  assert.match(PSVT.CITAT_EFEKTA, /83% -> 91%/);
  assert.match(PSVT.IZVOR, /ASEE 2019/);
});

test('f33: kurikulum ima NEDELJA_0 (n=0, PSVT:R), NEDELJE ostaju 1-5 bez nesklada, markdown ima sekciju nedelja 0', () => {
  assert.equal(K.NEDELJA_0.n, 0);
  assert.match(K.NEDELJA_0.tema, /PSVT:R/);
  assert.match(K.NEDELJA_0.izvor, /10\.18260\/1-2--31736/);
  assert.deepEqual(K.NEDELJE.map((x) => x.n), [1, 2, 3, 4, 5]);
  assert.deepEqual(K.nesklad(STUDIO), []);
  const md = K.uMarkdown(STUDIO);
  assert.match(md, /## Nedelja 0 — PSVT:R screening/);
  assert.match(md, /10\.18260\/1-2--31736/);
  assert.match(md, /70%/);
  assert.match(md, /5%/);
  assert.match(md, /\| 1 \| \*\*Prostor, preciznost i prve izmene\*\*/);
  assert.match(md, /Nesklad: nema/);
});

test('f33: zicanje — f33 test je u npm test, KURIKULUM.md je aktuelan i sadrzi nedelju 0', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.ok(pkg.scripts.test.includes('tests/f33-nedelja0.test.js'), 'dodaj tests/f33-nedelja0.test.js u scripts.test');
  const mdFajl = fs.readFileSync(path.join(__dirname, '..', 'KURIKULUM.md'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(mdFajl, K.uMarkdown(STUDIO), 'pokreni npm run kurikulum');
  assert.match(mdFajl, /Nedelja 0/);
  assert.match(mdFajl, /10\.18260\/1-2--31736/);
});
