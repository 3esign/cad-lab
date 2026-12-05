'use strict';
// Kurikulum: jedan redosled nedelja 1-5 uskladjen sa vezbama, geometrijom vezbi i komandama studija.
const test = require('node:test');
const assert = require('node:assert');
const K = require('../katalog/kurikulum');
const { VEZBE } = require('../katalog/vezbe');
const P = require('../katalog/projekcije');
const { KOMANDE } = require('../studio/komande');
const STUDIO = Object.keys(KOMANDE);

test('kurikulum: pet nedelja, svaka vezba u tacno jednoj, 3-3-4-3-4 vezbe po nedelji (V17 u 3., V16 u 5.)', () => {
  assert.deepEqual(K.NEDELJE.map((x) => x.n), [1, 2, 3, 4, 5]);
  const sve = K.NEDELJE.flatMap((x) => x.vezbe);
  assert.deepEqual([...sve].sort(), VEZBE.map((v) => v.id).sort());
  assert.equal(new Set(sve).size, sve.length);
  assert.deepEqual(K.NEDELJE.map((x) => x.vezbe.length), [3, 3, 4, 3, 4]);
});

test('kurikulum: nema nesklada (vezba ne trazi komandu uvedenu kasnije; studio i kurikulum se pokrivaju)', () => {
  assert.deepEqual(K.nesklad(STUDIO), []);
  for (const x of K.NEDELJE) for (const k of x.uvodi) assert.equal(K.nedeljaKomande(k), x.n, k + ' uvedena dvaput');
});

test('kurikulum: nesklad hvata komandu uvedenu prekasno i komandu studija koju kurikulum ne uvodi', () => {
  assert.ok(K.nesklad([...STUDIO, 'POLYGON']).some((s) => /POLYGON: studio je ima/.test(s)));
  const v = VEZBE.find((x) => x.id === 'V01'); const staro = v.komande;
  v.komande = [...staro, 'CIRCLE'];
  try { assert.ok(K.nesklad(STUDIO).some((s) => /V01 \(1\. nedelja\): komanda CIRCLE se uvodi tek u 5\. nedelji/.test(s))); }
  finally { v.komande = staro; }
});

test('vezbe: spisak komandi odgovara geometriji (nevidljiva ivica ili osa -> LAYER, luk -> CIRCLE)', () => {
  for (const v of VEZBE) {
    const T = P.triProjekcije(P.teloZa(v, P.parametriZa(v, '2024/0123')));
    let skriveno = 0, luk = 0;
    for (const p of ['nacrt', 'tlocrt', 'bokocrt']) {
      const g = T.pogledi[p];
      skriveno += (g.nevidljive || []).length + (g.ose || []).length;
      luk += g.lukovi ? (g.lukovi.vidljive || []).length + (g.lukovi.nevidljive || []).length : 0;
    }
    if (skriveno) assert.ok(v.komande.includes('LAYER'), `${v.id}: ima nevidljive ivice ili ose, a spisak komandi nema LAYER`);
    if (luk) assert.ok(v.komande.includes('CIRCLE'), `${v.id}: ima luk, a spisak komandi nema CIRCLE`);
  }
});

test('kurikulum: KURIKULUM.md je generisan iz ovih podataka i aktuelan', () => {
  const fs = require('fs'), path = require('path');
  const md = K.uMarkdown(STUDIO);
  assert.match(md, /\| 1 \| \*\*Prostor, preciznost i prve izmene\*\*/);
  assert.match(md, /Nesklad: nema/);
  assert.equal(fs.readFileSync(path.join(__dirname, '..', 'KURIKULUM.md'), 'utf8').replace(/\r\n/g, '\n'), md, 'pokreni npm run kurikulum');
});
