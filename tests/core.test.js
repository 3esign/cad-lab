'use strict';
/**
 * cadlab / tests / core.test.js
 * Testovi geometrijskog jezgra (bez zavisnosti; node --test).
 *
 * Testiraju se STVARNE funkcije jezgra:
 *   geom    — cista geometrija
 *   docApi  — model dokumenta
 *   snaps   — OSNAP ekvivalent
 *   cmd     — geometrijske komande (OFFSET/TRIM/EXTEND/FILLET/CHAMFER/MIRROR)
 *   dxf     — DXF R12 pisanje/citanje
 *
 * Pokretanje:  node --test tests\core.test.js
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const geom = require('../core/geom');
const docApi = require('../core/doc');
const snaps = require('../core/snaps');
const cmd = require('../core/commands');
const dxf = require('../core/dxf');

const V = geom.V;
const P = (x, y) => ({ x, y });

/* ------------------------------------------------------------------- V/GEOM */

test('V: osnovne operacije', () => {
  assert.ok(V.eq(P(1, 0), P(1, 0)));
  assert.ok(!V.eq(P(1, 0), P(0, 1)));
  assert.ok(Math.abs(V.dist(P(0, 0), P(3, 4)) - 5) < 1e-9);
  assert.ok(Math.abs(V.len(P(3, 4)) - 5) < 1e-9);
  const s = V.add(P(1, 2), P(3, 4));
  assert.ok(V.eq(s, P(4, 6)));
  const m = V.mul(P(2, 3), 2);
  assert.ok(V.eq(m, P(4, 6)));
  const n = V.norm(P(3, 4));
  assert.ok(Math.abs(V.len(n) - 1) < 1e-12);
});

test('V.norm: normalizuje i ne puca na nuli', () => {
  const n = V.norm(P(0, 0));
  assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y));
  assert.ok(V.len(n) < 1e-12 || Math.abs(V.len(n) - 1) < 1e-12);
});

test('projectOnLine: projekcija na pravu', () => {
  const p = geom.projectOnLine(P(5, 5), P(0, 0), P(10, 0));
  assert.ok(Math.abs(p.point.y) < 1e-9);
  assert.ok(Math.abs(p.point.x - 5) < 1e-9);
});

test('lineLineIntersect: presek dve prave', () => {
  const hit = geom.lineLineIntersect(P(0, 0), P(10, 0), P(5, -5), P(5, 5));
  assert.ok(hit);
  assert.ok(Math.abs(hit.point.x - 5) < 1e-9);
  assert.ok(Math.abs(hit.point.y) < 1e-9);
});

test('lineLineIntersect: paralelne prave -> null', () => {
  const hit = geom.lineLineIntersect(P(0, 0), P(10, 0), P(0, 5), P(10, 5));
  assert.equal(hit, null);
});

test('lineCircleIntersect: dva preseka, tangencija, bez preseka', () => {
  const two = geom.lineCircleIntersect(P(-10, 0), P(10, 0), P(0, 0), 5);
  assert.equal(two.length, 2);

  const one = geom.lineCircleIntersect(P(-10, 5), P(10, 5), P(0, 0), 5);
  assert.equal(one.length, 1, 'tangencija daje JEDNU tacku');

  const none = geom.lineCircleIntersect(P(-10, 20), P(10, 20), P(0, 0), 5);
  assert.equal(none.length, 0);
});

test('circleCircleIntersect: dva preseka', () => {
  const two = geom.circleCircleIntersect(P(0, 0), 5, P(6, 0), 5);
  assert.equal(two.length, 2);
});

test('normAngle: normalizuje ugao u [0, 2PI)', () => {
  const a = geom.normAngle(-Math.PI / 2);
  assert.ok(a >= 0 && a < Math.PI * 2);
  assert.ok(Math.abs(a - (3 * Math.PI / 2)) < 1e-9);
});

/* ---------------------------------------------------------------------- DOC */

test('doc: dodavanje entiteta daje jedinstven id', () => {
  const doc = docApi.makeDoc();
  const e1 = docApi.addEntity(doc, { type: 'LINE', p1: P(0, 0), p2: P(10, 0) });
  const e2 = docApi.addEntity(doc, { type: 'LINE', p1: P(0, 5), p2: P(10, 5) });
  assert.ok(e1.id);
  assert.ok(e2.id);
  assert.notEqual(e1.id, e2.id);
  assert.equal(doc.entities.length, 2);
});

test('doc: entityLength za liniju, krug i luk', () => {
  assert.ok(Math.abs(docApi.entityLength({ type: 'LINE', p1: P(0, 0), p2: P(100, 0) }) - 100) < 1e-9);
  assert.ok(Math.abs(docApi.entityLength({ type: 'CIRCLE', center: P(0, 0), r: 50 }) - 2 * Math.PI * 50) < 1e-9);
  const arcLen = docApi.entityLength({ type: 'ARC', center: P(0, 0), r: 10, startAngle: 0, endAngle: Math.PI / 2 });
  assert.ok(Math.abs(arcLen - (10 * Math.PI / 2)) < 1e-9);
});

test('doc: arcPoint daje tacku na krugu pod uglom', () => {
  const p = docApi.arcPoint({ type: 'ARC', center: P(0, 0), r: 10 }, Math.PI / 2);
  assert.ok(Math.abs(p.x) < 1e-9);
  assert.ok(Math.abs(p.y - 10) < 1e-9);
});

/* -------------------------------------------------------------------- SNAPS */

test('snaps: END na liniji daje oba kraja', () => {
  const ents = [{ id: 'E1', type: 'LINE', p1: P(0, 0), p2: P(100, 0) }];
  const r = snaps.findSnap(ents, { p: P(2, 0), end: true, tol: 12 });
  assert.ok(r, 'END snap mora da uhvati kraj');
  assert.equal(r.kind, 'END');
  assert.ok(V.eq(r.point, P(0, 0)) || V.eq(r.point, P(100, 0)));
});

test('snaps: MID na liniji daje sredinu', () => {
  const ents = [{ id: 'E1', type: 'LINE', p1: P(0, 0), p2: P(100, 0) }];
  const r = snaps.findSnap(ents, { p: P(50, 1), mid: true, tol: 12 });
  assert.ok(r);
  assert.equal(r.kind, 'MID');
  assert.ok(V.eq(r.point, P(50, 0)));
});

test('snaps: NEA na krugu daje tacku na krugu, NE identicnu kursoru', () => {
  const ents = [{ id: 'C1', type: 'CIRCLE', center: P(0, 0), r: 50 }];
  const cur = P(36, 48); // udaljenost 60 od centra: VAN kruga, 10 od obima (< tol 12)
  const r = snaps.findSnap(ents, { p: cur, nea: true, tol: 12 });
  assert.ok(r, 'NEA mora da uhvati krug');
  assert.equal(r.kind, 'NEA');
  assert.ok(Math.abs(r.point.x - cur.x) > 1e-6 || Math.abs(r.point.y - cur.y) > 1e-6,
    'NEA tacka ne sme biti identicna kursoru');
  const dCenter = Math.hypot(r.point.x - 0, r.point.y - 0);
  assert.ok(Math.abs(dCenter - 50) < 1e-6, 'NEA tacka mora da lezi na krugu');
});

test('snaps: CEN na krugu daje centar', () => {
  const ents = [{ id: 'C1', type: 'CIRCLE', center: P(10, 10), r: 5 }];
  const r = snaps.findSnap(ents, { p: P(11, 11), cen: true, tol: 12 });
  assert.ok(r);
  assert.equal(r.kind, 'CEN');
  assert.ok(V.eq(r.point, P(10, 10)));
});

test('snaps: bez ukljucenih modova nema snap-a', () => {
  const ents = [{ id: 'E1', type: 'LINE', p1: P(0, 0), p2: P(100, 0) }];
  const r = snaps.findSnap(ents, { p: P(50, 0), tol: 12 });
  assert.equal(r, null);
});

/* ----------------------------------------------------------------- COMMANDS */

test('offsetEntity: linija se pomeri normalno', () => {
  const out = cmd.offsetEntity({ type: 'LINE', p1: P(0, 0), p2: P(100, 0), layer: '0' }, 25);
  assert.equal(out.length, 1);
  assert.ok(V.eq(out[0].p1, P(0, 25)) || V.eq(out[0].p1, P(0, -25)));
  assert.equal(docApi.entityLength(out[0]), 100);
});

test('offsetEntity: krug menja poluprecnik', () => {
  const out = cmd.offsetEntity({ type: 'CIRCLE', center: P(0, 0), r: 50 }, 10);
  assert.equal(out[0].r, 60);
  const inn = cmd.offsetEntity({ type: 'CIRCLE', center: P(0, 0), r: 50 }, -10);
  assert.equal(inn[0].r, 40);
});

test('trimAt: brise odlomak od klika do preseka', () => {
  const ents = [
    { id: 'E1', type: 'LINE', p1: P(0, 0), p2: P(100, 0) },
    { id: 'E2', type: 'LINE', p1: P(50, -50), p2: P(50, 50) },
  ];
  // klik na levi kraj horizontalne linije -> brise se levi odlomak
  const r = cmd.trimAt(ents, P(10, 0));
  assert.equal(r.error, null);
  assert.deepEqual(r.remove, ['E1']);
  assert.equal(r.replace.length, 1);
  assert.ok(V.eq(r.replace[0].p1, P(50, 0)), 'preostaje od preseka do kraja');
  assert.ok(V.eq(r.replace[0].p2, P(100, 0)));
});

test('trimAt: klik desno od preseka -> ostaje levi odlomak', () => {
  const ents = [
    { id: 'E1', type: 'LINE', p1: P(0, 0), p2: P(100, 0) },
    { id: 'E2', type: 'LINE', p1: P(50, -50), p2: P(50, 50) },
  ];
  const r = cmd.trimAt(ents, P(80, 0));
  assert.equal(r.error, null);
  assert.deepEqual(r.remove, ['E1']);
  assert.ok(V.eq(r.replace[0].p2, P(50, 0)));
  assert.ok(V.eq(r.replace[0].p1, P(0, 0)));
});

test('trimAt: bez preseka -> error, bez razbijanja crteza', () => {
  const ents = [{ id: 'E1', type: 'LINE', p1: P(0, 0), p2: P(100, 0) }];
  const r = cmd.trimAt(ents, P(50, 0));
  assert.ok(r.error);
  assert.deepEqual(r.remove, []);
  assert.deepEqual(r.replace, []);
});

test('extendTo: linija se produzi do granice', () => {
  const ents = [
    { id: 'E1', type: 'LINE', p1: P(0, 0), p2: P(50, 0) },
    { id: 'E2', type: 'LINE', p1: P(100, -50), p2: P(100, 50) },
  ];
  const r = cmd.extendTo(ents, 'E1');
  assert.ok(r);
  assert.ok(V.eq(r.p2, P(100, 0)), 'produzenje do x=100');
  assert.equal(r.extended.end, true);
});

test('filletTwoLines: daje skracene linije i luk', () => {
  const A = { type: 'LINE', p1: P(100, 0), p2: P(0, 0), layer: '0' };
  const B = { type: 'LINE', p1: P(0, 100), p2: P(0, 0), layer: '0' };
  const r = cmd.filletTwoLines(A, B, 10);
  assert.ok(r);
  assert.equal(r.arc.type, 'ARC');
  assert.equal(r.arc.r, 10);
  assert.ok(Math.abs(r.arc.center.x - 10) < 1e-6);
  assert.ok(Math.abs(r.arc.center.y - 10) < 1e-6);
  // tangencijalne tacke moraju lezati na originalnim linijama
  assert.ok(Math.abs(r.lineA.p2.y) < 1e-6);
  assert.ok(Math.abs(r.lineB.p1.x) < 1e-6);
});

test('chamferTwoLines: rez pod uglom', () => {
  const A = { type: 'LINE', p1: P(100, 0), p2: P(0, 0) };
  const B = { type: 'LINE', p1: P(0, 100), p2: P(0, 0) };
  const r = cmd.chamferTwoLines(A, B, 20, 20);
  assert.ok(r);
  assert.ok(V.eq(r.lineA.p2, P(20, 0)));
  assert.ok(V.eq(r.lineB.p2, P(0, 20)), 'kraj B u uglu se zamenjuje rezom');
  assert.ok(V.eq(r.lineB.p1, P(0, 100)), 'dalji kraj B ostaje');
  assert.ok(V.eq(r.extra.p1, P(20, 0)));
  assert.ok(V.eq(r.extra.p2, P(0, 20)));
});

test('chamferTwoLines: redosled krajeva nebitan, predug rez -> null', () => {
  const A = { type: 'LINE', p1: P(0, 0), p2: P(100, 0) };
  const B = { type: 'LINE', p1: P(0, 0), p2: P(0, 50) };
  const r = cmd.chamferTwoLines(A, B, 10, 30);
  assert.ok(V.eq(r.lineA.p1, P(10, 0)) && V.eq(r.lineA.p2, P(100, 0)));
  assert.ok(V.eq(r.lineB.p1, P(0, 30)) && V.eq(r.lineB.p2, P(0, 50)));
  assert.equal(cmd.chamferTwoLines(A, B, 10, 60), null);
});

test('mirrorEntities: linija se preslikava preko ose', () => {
  const ents = [{ type: 'LINE', p1: P(0, 10), p2: P(100, 10) }];
  const r = cmd.mirrorEntities(ents, P(0, 0), P(1, 0));
  assert.ok(V.eq(r[0].p1, P(0, -10)));
  assert.ok(V.eq(r[0].p2, P(100, -10)));
});

test('mirrorEntities: ARC obrce smer obilaska', () => {
  const arc = { type: 'ARC', center: P(0, 0), r: 10, startAngle: 0, endAngle: Math.PI / 2 };
  const r = cmd.mirrorEntities([arc], P(0, 0), P(1, 0));
  const a = r[0];
  assert.ok(V.eq(a.center, P(0, 0)));
  assert.equal(a.r, 10);
  // reflektovanje u x-osi: (10,0) -> (10,0); (0,10) -> (0,-10)
  const s = docApi.arcPoint(a, a.startAngle);
  const e = docApi.arcPoint(a, a.endAngle);
  assert.ok(Math.abs(Math.abs(s.y) - 10) < 1e-9 || Math.abs(Math.abs(e.y) - 10) < 1e-9);
  // duzina luka se cuva
  assert.ok(Math.abs(docApi.entityLength(a) - docApi.entityLength(arc)) < 1e-9);
});

/* ---------------------------------------------------------------------- DXF */

test('dxf: pisanje i citanje zatvorenog kruga', () => {
  const ents = [
    { type: 'CIRCLE', center: P(10, 20), r: 5, layer: '0' },
    { type: 'LINE', p1: P(0, 0), p2: P(100, 0), layer: '0' },
  ];
  const text = dxf.entitiesToDxf(ents);
  assert.ok(typeof text === 'string' && text.length > 0);
  assert.ok(text.includes('CIRCLE'));
  assert.ok(text.includes('LINE'));

  const back = dxf.parseDxf(text);
  assert.equal(back.length, 2);
  const c = back.find((e) => e.type === 'CIRCLE');
  assert.ok(c);
  assert.ok(Math.abs(c.center.x - 10) < 1e-6);
  assert.ok(Math.abs(c.center.y - 20) < 1e-6);
  assert.ok(Math.abs(c.r - 5) < 1e-6);
  const l = back.find((e) => e.type === 'LINE');
  assert.ok(Math.abs(l.p1.x - 0) < 1e-6);
  assert.ok(Math.abs(l.p2.x - 100) < 1e-6);
});

test('dxf: kružni luc se pise i cita sa uglovima', () => {
  const ents = [{ type: 'ARC', center: P(0, 0), r: 10, startAngle: 0, endAngle: Math.PI / 2, layer: '0' }];
  const text = dxf.entitiesToDxf(ents);
  const back = dxf.parseDxf(text);
  assert.equal(back.length, 1);
  assert.equal(back[0].type, 'ARC');
  assert.ok(Math.abs(back[0].r - 10) < 1e-6);
  assert.ok(Math.abs(back[0].startAngle) < 1e-6);
  assert.ok(Math.abs(back[0].endAngle - Math.PI / 2) < 1e-6);
});

test('dxf: sloj se cuva kroz pisanje/citanje', () => {
  const ents = [{ type: 'LINE', p1: P(0, 0), p2: P(10, 0), layer: 'ZIDOVI' }];
  const back = dxf.parseDxf(dxf.entitiesToDxf(ents));
  assert.equal(back[0].layer, 'ZIDOVI');
});

/* ------------------------------------------- ZAJEDNICKE OSNOVE (03.12.2026) */

test('Afino: rotacija, ogledalo i pomeraj kao matrice', () => {
  const r = geom.Afino.primeni(geom.Afino.rotacija(Math.PI / 2, P(10, 0)), P(20, 0));
  assert.ok(V.eq(r, P(10, 10), 1e-9));
  const o = geom.Afino.ogledalo(P(0, 5), P(1, 0));
  assert.ok(V.eq(geom.Afino.primeni(o, P(3, 8)), P(3, 2), 1e-9));
  assert.ok(geom.Afino.det(o) < 0);
  assert.equal(geom.Afino.ogledalo(P(0, 0), P(0, 0)), null);
  assert.ok(V.eq(geom.Afino.primeni(geom.Afino.pomeraj(2, -3), P(1, 1)), P(3, -2)));
});

test('preslikaj: luk kroz rotaciju i ogledalo zadrzava duzinu i krajeve', () => {
  const luk = { id: 'A1', type: 'ARC', center: P(0, 0), r: 10, startAngle: 0, endAngle: Math.PI / 2 };
  const [rot] = cmd.rotateEntities([luk], P(0, 0), Math.PI);
  assert.equal(rot.id, 'A1');
  assert.ok(V.eq(docApi.arcPoint(rot, rot.startAngle), P(-10, 0), 1e-9));
  assert.ok(V.eq(docApi.arcPoint(rot, rot.endAngle), P(0, -10), 1e-9));
  const [ogl] = cmd.mirrorEntities([luk], P(0, 0), P(0, 1));   // preko y-ose
  assert.ok(Math.abs(docApi.entityLength(ogl) - docApi.entityLength(luk)) < 1e-9);
  const kraj = [docApi.arcPoint(ogl, ogl.startAngle), docApi.arcPoint(ogl, ogl.endAngle)];
  assert.ok(kraj.some((q) => V.eq(q, P(-10, 0), 1e-9)) && kraj.some((q) => V.eq(q, P(0, 10), 1e-9)));
  const niz = cmd.arrayPolar([luk], P(0, 0), 4);
  assert.equal(niz.length, 4);
  assert.ok(niz.every((k) => k.id === undefined), 'kopije nemaju id');
});

test('intersectPair: polilinija i luk kao granice', () => {
  const kv = { type: 'LWPOLYLINE', closed: true, vertices: [P(0, 0), P(10, 0), P(10, 10), P(0, 10)] };
  const horiz = { type: 'LINE', p1: P(-5, 5), p2: P(15, 5) };
  const h = docApi.intersectPair(horiz, kv).sort((a, b) => a.x - b.x);
  assert.equal(h.length, 2, 'sece levu (zatvarajucu) i desnu stranicu');
  assert.ok(V.eq(h[0], P(0, 5), 1e-9) && V.eq(h[1], P(10, 5), 1e-9));
  const luk = { type: 'ARC', center: P(0, 0), r: 10, startAngle: 0, endAngle: Math.PI / 2 };
  assert.equal(docApi.intersectPair({ type: 'LINE', p1: P(-20, 5), p2: P(20, 5) }, luk).length, 1, 'samo na luku, ne na ostatku kruga');
});

test('TRIM: polilinija kao granica, INT snap blizu kursora isti kao bez filtera', () => {
  const kv = { id: 'K', type: 'LWPOLYLINE', closed: true, vertices: [P(0, 0), P(10, 0), P(10, 10), P(0, 10)] };
  const r = cmd.trimAt([{ id: 'L', type: 'LINE', p1: P(-5, 5), p2: P(15, 5) }, kv], P(-3, 5));
  assert.equal(r.error, null);
  assert.deepEqual(r.replace.map((q) => [q.p1.x, q.p2.x]), [[0, 15]]);
  const mreza = [];
  for (let i = 0; i < 30; i++) mreza.push({ id: 'H' + i, type: 'LINE', p1: P(0, i), p2: P(30, i) }, { id: 'V' + i, type: 'LINE', p1: P(i, 0), p2: P(i, 30) });
  const s = snaps.findSnap(mreza, { p: P(7.2, 4.9), tol: 1, enabled: ['INT'] });
  assert.ok(s && V.eq(s.point, P(7, 5), 1e-9), JSON.stringify(s && s.point));
});
