'use strict';
// F97: pun CAD (slobodan crtez bez predaje) na telefonu: Proveri skriven, Stampa u zaglavlju; Zadatak 1/2 i vezbe ne menjaju zaglavlje.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '..', 'studio', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'studio', 'studio.css'), 'utf8');
const SLB = require('../katalog/slobodno.js');

test('F97: oznaka crtez-slobodan samo za slobodan crtez bez predaje', () => {
  // F98: isti uslov izdvojen u punCad(v)
  assert.match(app, /const punCad = \(v\) => !!\(v && v\.slobodan && !v\.predaja\);/);
  assert.match(app, /pun = punCad\(v\);\s+document\.body\.classList\.toggle\('crtez-slobodan', pun\)/);
  const oznaka = (v) => !!(v.slobodan && !v.predaja);
  for (const v of SLB.SLOBODNI) assert.strictEqual(oznaka(v), true, v.id);
  for (const v of SLB.ZADACI) assert.strictEqual(oznaka(v), false, v.id);   // V21, V22: zaglavlje ostaje kao pre
});

test('F97: Proveri skriven u punom CAD-u, Stampa na njegovom mestu na uspravnom telefonu', () => {
  assert.match(css, /body\.crtez-slobodan \.traka > #btnProveri \{ display: none; \}/);
  const blok = css.slice(css.indexOf('/* F97:'), css.indexOf('/* F80:'));
  assert.match(blok, /@media \(max-width: 760px\) and \(min-height: 501px\)/);
  assert.match(blok, /body\.crtez-slobodan:not\(\.meni\) \.traka > #btnStampa \{ display: block; grid-column: 3;/);
});
