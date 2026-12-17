'use strict';
/**
 * cad-lab / tests / greske.test.js
 * Greske G1–G12 iz pregleda koda (24_PREGLED_KODA.md, 03.12.2026), svaka kao test.
 * Test opisuje ispravno ponasanje; dok greska postoji, oznacen je kao todo.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');

const geom = require('../core/geom');
const docApi = require('../core/doc');
const snaps = require('../core/snaps');
const cmd = require('../core/commands');
const dxf = require('../core/dxf');
const K = require('../studio/komande');
const P = require('../katalog/projekcije');

const T = (x, y) => ({ x, y });
const L = (id, x1, y1, x2, y2) => ({ id, type: 'LINE', p1: T(x1, y1), p2: T(x2, y2), layer: '0' });
const blizu = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const root = path.join(__dirname, '..');

test('G1: svaka komanda koju komandna linija prepoznaje ima obradu u studiju', () => {
  for (const ime of new Set(Object.values(K.ALIJASI))) {
    const d = K.KOMANDE[ime];
    assert.ok(d && (d.odmah || (d.upit && (d.tacka || d.tekst))), ime);
  }
  const poruke = [];
  const S = { ent: [], undo: [], nextId: 1, kom: null };
  const M = K.motor(S, { zapisi() {}, poruka: (t) => poruke.push(t), sacuvaj() {}, zum() {}, tolerancija: () => 1 });
  for (const t of ['POL', 'POLYGON', 'RO', 'ROTATE']) M.predaj(t);   // komande kojih u studiju jos nema (MIRROR, XLINE, CIRCLE i ARC su dodati 03.12.2026; LAYER 17.12.2026, F87)
  assert.equal(S.kom, null);
  assert.equal(poruke.filter((t) => t.startsWith('Nepoznata komanda')).length, 4);
});

test('G2: TRIM izmedju dva preseka izbacuje srednji deo', () => {
  const r = cmd.trimAt([L('A', 0, 0, 100, 0), L('B', 30, -10, 30, 10), L('C', 70, -10, 70, 10)], T(50, 0));
  assert.equal(r.error, null);
  assert.deepEqual(r.remove, ['A']);
  const delovi = r.replace.map((q) => [Math.min(q.p1.x, q.p2.x), Math.max(q.p1.x, q.p2.x)]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(delovi, [[0, 30], [70, 100]]);
});

test('G3: trimEntity sece zadati objekat, ne najblizi kliku', () => {
  const e = [L('A', 0, 0, 100, 0), L('B', 50, -10, 50, 10), L('C', 0, 5, 100, 5)];
  const r = cmd.trimEntity(e, 'C', T(10, 0.1));
  assert.deepEqual(r.remove, ['C']);
});

test('G4: FILLET ne zavisi od smera linija', () => {
  for (const [a, b] of [
    [L('A', 0, 0, 50, 0), L('B', 50, 0, 50, 50)],
    [L('A', 50, 0, 0, 0), L('B', 50, 50, 50, 0)],
    [L('A', 0, 0, 50, 0), L('B', 50, 50, 50, 0)],
  ]) {
    const f = cmd.filletTwoLines(a, b, 10);
    assert.ok(blizu(geom.V.dist(f.lineA.p1, f.lineA.p2), 40), 'A posle FILLET-a ima 40');
    assert.ok(blizu(geom.V.dist(f.lineB.p1, f.lineB.p2), 40), 'B posle FILLET-a ima 40');
    assert.ok(blizu(cmd.arcSweep(f.arc), Math.PI / 2), 'luk je cetvrtina kruga');
    assert.ok(blizu(f.arc.center.x, 40) && blizu(f.arc.center.y, 10));
  }
});

test('G5: nov objekat u ucitanom crtezu dobija oznaku koja vec ne postoji', () => {
  const d = docApi.makeDoc();
  for (let i = 1; i <= 40; i++) d.entities.push(L('E' + i, 0, 0, i, i));
  const novi = docApi.addEntity(d, { type: 'LINE', p1: T(0, 0), p2: T(9, 9) });
  assert.equal(d.entities.filter((e) => e.id === novi.id).length, 1);
});

test('G6: OFFSET polilinije pa addEntity daje stvarne oznake', () => {
  const d = docApi.makeDoc();
  const pl = { id: 'P1', type: 'LWPOLYLINE', vertices: [T(0, 0), T(10, 0), T(10, 10)], closed: false, layer: '0' };
  const ids = cmd.offsetEntity(pl, 2).map((n) => docApi.addEntity(d, n).id);
  assert.equal(ids.length, 2);
  for (const id of ids) assert.ok(typeof id === 'string' && id.length > 0, String(id));
  assert.equal(new Set(ids).size, 2);
});

test('G7: INT prave i kruga samo na duzi, ne na produzetku', () => {
  const e = [L('A', 0, 0, 10, 0), { id: 'K', type: 'CIRCLE', center: T(50, 0), r: 5 }];
  assert.equal(snaps.findSnap(e, { p: T(45, 0.5), tol: 2, enabled: ['INT'] }), null);
});

test('G8: zatvorena polilinija ima MID i NEA na stranici koja je zatvara', () => {
  const e = [{ id: 'P', type: 'LWPOLYLINE', closed: true, vertices: [T(0, 0), T(10, 0), T(10, 10), T(0, 10)] }];
  const mid = snaps.findSnap(e, { p: T(0.2, 5), tol: 1, enabled: ['MID'] });
  assert.ok(mid && blizu(mid.point.x, 0) && blizu(mid.point.y, 5), JSON.stringify(mid));
  const nea = snaps.findSnap(e, { p: T(0.3, 7), tol: 1, enabled: ['NEA'] });
  assert.ok(nea && blizu(nea.point.x, 0) && blizu(nea.point.y, 7), JSON.stringify(nea));
});

test('G9: preseci se ne racunaju kad INT nije ukljucen', () => {
  const e = []; for (let i = 0; i < 20; i++) e.push(L('H' + i, 0, i, 100, i), L('V' + i, i, 0, i, 100));
  assert.ok(snaps.snapCandidates(e, { p: T(3, 3), grid: false }).some((c) => c.kind === 'INT'), 'mreza ima preseke');
  const kand = snaps.snapCandidates(e, { p: T(3, 3), grid: false, enabled: ['END'] });
  assert.equal(kand.filter((c) => c.kind === 'INT').length, 0);
});

test('G10: presek duzi nulte duzine i kruga nema NaN', () => {
  const h = geom.lineCircleIntersect(T(0, 0), T(0, 0), T(0, 0), 5);
  for (const q of h) assert.ok(Number.isFinite(q.x) && Number.isFinite(q.y), JSON.stringify(q));
});

test('G11: indeks sa razmacima cuva crtez pod istim kljucem kao zadatak', () => {
  const app = fs.readFileSync(path.join(root, 'studio', 'app.js'), 'utf8');
  assert.match(app, /const kljuc = \(k\) => `cadlab\.\$\{k\}\.\$\{P\.kljucIndeksa\(S\.indeks\)\}/);
  assert.equal(P.kljucIndeksa('2024 / 0123'), P.kljucIndeksa('2024/0123'));
});

test('G12: bundle prepoznaje .js nastavak tacnim izrazom', () => {
  const b = fs.readFileSync(path.join(root, 'studio', 'cadlab.bundle.js'), 'utf8');
  assert.ok(b.includes('return /\\.js$/.test(s)'), 'u bundlu mora pisati /\\.js$/');
});

test('DXF: polilinija zadrzava temena kroz upis i citanje', () => {
  const kv = { type: 'LWPOLYLINE', closed: true, layer: '0', vertices: [T(0, 0), T(10, 0), T(10, 10), T(0, 10)] };
  const [nazad] = dxf.parseDxf(dxf.entitiesToDxf([kv]));
  assert.equal(nazad.type, 'LWPOLYLINE');
  assert.equal(nazad.closed, true);
  assert.deepEqual(nazad.vertices, kv.vertices);
});
