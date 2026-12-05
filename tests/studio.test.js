'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
const U = require('../studio/unos');
const K = require('../studio/komande');
const snaps = require('../core/snaps');

const blizu = (p, x, y) => { assert.ok(Math.abs(p.x - x) < 1e-9 && Math.abs(p.y - y) < 1e-9, JSON.stringify(p)); };

test('unos: apsolutno, relativno, polarno', () => {
  blizu(U.tacka('10,20'), 10, 20);
  blizu(U.tacka('@5,-5', { poslednja: { x: 10, y: 20 } }), 15, 15);
  blizu(U.zaokruzi(U.tacka('@10<90', { poslednja: { x: 1, y: 1 } })), 1, 11);
  blizu(U.zaokruzi(U.tacka('10<180')), -10, 0);
  assert.equal(U.tacka('@5,5'), null); // relativno bez prethodne tacke
  assert.equal(U.tacka('abc'), null);
});

test('unos: direktna duzina prati kursor, ORTHO zakljucava osu', () => {
  const ctx = { poslednja: { x: 0, y: 0 }, kursor: { x: 30, y: 4 }, ortho: true };
  blizu(U.tacka('25', ctx), 25, 0);
  const slobodno = U.tacka('5', { ...ctx, ortho: false, kursor: { x: 3, y: 4 } });
  blizu(slobodno, 3, 4);
});

test('unos: alijasi komandi kao u AutoCAD-u', () => {
  assert.equal(K.komanda('l'), 'LINE');
  assert.equal(K.komanda('_rec'), 'RECTANG');
  assert.equal(K.komanda('tr'), 'TRIM');
  assert.equal(K.komanda('xyz'), null);
});

test('snap INT: samo stvarni presek duzi, bez fantoma na produzetku', () => {
  const A = { id: 'a', type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 10, y: 0 } };
  const B = { id: 'b', type: 'LINE', p1: { x: 20, y: -5 }, p2: { x: 20, y: 5 } }; // prave se seku u (20,0), duzi ne
  const C = { id: 'c', type: 'LINE', p1: { x: 5, y: -5 }, p2: { x: 5, y: 5 } };
  const intAB = snaps.snapCandidates([A, B], { p: { x: 20, y: 0 }, grid: false }).filter((c) => c.kind === 'INT');
  assert.equal(intAB.length, 0);
  const intAC = snaps.snapCandidates([A, C], { p: { x: 5, y: 0 }, grid: false }).filter((c) => c.kind === 'INT');
  assert.equal(intAC.length, 1);
});

test('bundle: studio dobija iste module kao Node (vezbe, projekcije, grader, svg)', () => {
  const kod = fs.readFileSync(path.join(__dirname, '..', 'studio', 'cadlab.bundle.js'), 'utf8');
  const g = {}; vm.createContext(g); vm.runInContext(kod.replace('typeof window !== "undefined" ? window : globalThis', 'globalThis'), g);
  const req = g.cadlab.require;
  const { VEZBE } = req('katalog/vezbe.js');
  const P = req('katalog/projekcije.js'), G = req('katalog/grader.js');
  assert.equal(VEZBE.length, 17);
  const v = VEZBE[2], T = P.triProjekcije(P.teloZa(v, P.parametriZa(v, '2024/0123')));
  // savrseno precrtano (pomereno bilo gde) mora dati 100
  const pomeri = (q, dx, dy) => ({ vidljive: q.vidljive.map((s) => ({ x1: s.x1 + dx, y1: s.y1 + dy, x2: s.x2 + dx, y2: s.y2 + dy })), nevidljive: q.nevidljive.map((s) => ({ x1: s.x1 + dx, y1: s.y1 + dy, x2: s.x2 + dx, y2: s.y2 + dy })) });
  const r = G.oceni(T.pogledi, { nacrt: pomeri(T.pogledi.nacrt, 7, 3), tlocrt: pomeri(T.pogledi.tlocrt, 0, -80), bokocrt: pomeri(T.pogledi.bokocrt, 90, 0) });
  assert.equal(r.poeni, 100); assert.ok(r.tacno);
  // bundle mora biti svez u odnosu na izvore
  const src = fs.readFileSync(path.join(__dirname, '..', 'studio', 'unos.js'), 'utf8');
  assert.ok(kod.includes(src), 'cadlab.bundle.js je zastareo: pokreni node tools/build-studio.js');
});

test('bundle: svaki require iz modula studija je i sam u MODULI tools/build-studio.js (F14: core/ose.js je falio, studio nije ni ucitan)', () => {
  const koren = path.join(__dirname, '..');
  const izvor = fs.readFileSync(path.join(koren, 'tools', 'build-studio.js'), 'utf8');
  const lista = /const MODULI = \[([\s\S]*?)\];/.exec(izvor);
  assert.ok(lista, 'MODULI u build-studio.js');
  const MODULI = [...lista[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const fali = [];
  for (const rel of MODULI) {
    const tekst = fs.readFileSync(path.join(koren, rel), 'utf8');
    for (const [, r] of tekst.matchAll(/require\('(\.{1,2}\/[^']+)'\)/g)) {
      const cilj = path.relative(koren, path.resolve(path.dirname(path.join(koren, rel)), r.endsWith('.js') ? r : r + '.js')).split(path.sep).join('/');
      if (!MODULI.includes(cilj)) fali.push(`${rel} -> ${cilj}`);
    }
  }
  assert.deepEqual(fali, []);
});
