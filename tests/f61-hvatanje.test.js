'use strict';
/**
 * F61 (Semir, 09.12.2026): "posebno mreza, posebno snap, vise komandi za snap: grid, mid, end i to sto ima u AC".
 * Jezgro: PER i TAN u core/snaps.js (traze prethodnu tacku), odvojeni prekidaci osnap/snap/mreza sa migracijom
 * starog zapisa i jednokratni override (mid, end, per...) kao u AutoCAD komandnoj liniji.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const SN = require('../core/snaps');
const M = require('../studio/mobi-jezgro');

const P = (x, y) => ({ x, y });
const blizu = (a, b, t = 1e-9) => Math.abs(a.x - b.x) <= t && Math.abs(a.y - b.y) <= t;
const L = { type: 'LINE', p1: P(0, 0), p2: P(100, 0) };
const C = { type: 'CIRCLE', center: P(0, 0), r: 10 };

test('PER: podnozje normale na duz iz prethodne tacke; van duzi nema; bez from nema', () => {
  const r = SN.findSnap([L], { p: P(41, 2), tol: 5, enabled: ['PER'], from: P(40, 30) });
  assert.equal(r.kind, 'PER'); assert.ok(blizu(r.point, P(40, 0)), JSON.stringify(r.point));
  assert.equal(SN.findSnap([L], { p: P(-20, 0), tol: 5, enabled: ['PER'], from: P(-20, 30) }), null, 'podnozje na produzetku se ne nudi');
  assert.equal(SN.findSnap([L], { p: P(40, 0), tol: 5, enabled: ['PER'] }), null, 'PER trazi prethodnu tacku');
});

test('PER na krugu: bliza i dalja tacka na pravoj kroz centar', () => {
  const a = SN.findSnap([C], { p: P(10, 0.5), tol: 3, enabled: ['PER'], from: P(30, 0) });
  assert.ok(blizu(a.point, P(10, 0)));
  const b = SN.findSnap([C], { p: P(-10, 1), tol: 3, enabled: ['PER'], from: P(30, 0) });
  assert.ok(blizu(b.point, P(-10, 0)));
});

test('TAN: dve tacke dodira iz spoljne tacke; iz unutrasnje nema', () => {
  // iz (20,0) na krug r=10: cos a = 10/20 -> a = 60 stepeni
  const ocek = P(10 * Math.cos(Math.PI / 3), 10 * Math.sin(Math.PI / 3));
  const r = SN.findSnap([C], { p: P(5, 9), tol: 3, enabled: ['TAN'], from: P(20, 0) });
  assert.equal(r.kind, 'TAN'); assert.ok(blizu(r.point, ocek, 1e-9), JSON.stringify(r.point));
  const d = V2(r.point); assert.ok(Math.abs(d) < 1e-9, 'poluprecnik je normalan na tangentu');
  const r2 = SN.findSnap([C], { p: P(5, -9), tol: 3, enabled: ['TAN'], from: P(20, 0) });
  assert.ok(blizu(r2.point, P(ocek.x, -ocek.y)));
  assert.equal(SN.findSnap([C], { p: P(5, 9), tol: 3, enabled: ['TAN'], from: P(2, 0) }), null);
  function V2(q) { return (q.x - 0) * (20 - q.x) + (q.y - 0) * (0 - q.y); }
});

test('TAN na luku: samo tacka koja lezi na luku', () => {
  const A = { type: 'ARC', center: P(0, 0), r: 10, startAngle: 0, endAngle: Math.PI / 2 };
  assert.ok(SN.findSnap([A], { p: P(5, 9), tol: 3, enabled: ['TAN'], from: P(20, 0) }));
  assert.equal(SN.findSnap([A], { p: P(5, -9), tol: 3, enabled: ['TAN'], from: P(20, 0) }), null);
});

test('stari pozivi bez PER/TAN i bez from daju isto kao pre (Studio)', () => {
  const kinds = SN.snapCandidates([L, C], { p: P(0, 0), grid: false }).map((c) => c.kind);
  assert.ok(!kinds.includes('PER') && !kinds.includes('TAN'));
  assert.equal(SN.findSnap([L], { p: P(51, 1), tol: 5, enabled: ['END', 'MID', 'CEN', 'QUAD', 'INT'], from: P(0, 50) }).kind, 'MID');
});

test('prekidaci: podrazumevano osnap/snap/mreza odvojeni, modovi kao pre F61', () => {
  const p = M.ucitajStanje(null).prekidaci;
  assert.deepEqual(p, { osnap: true, orto: false, mreza: true, snap: true, korak: 10, modovi: ['END', 'MID', 'CEN', 'QUAD', 'INT'] });
  assert.deepEqual(Object.keys(M.OSNAP_MODOVI), ['END', 'MID', 'CEN', 'QUAD', 'INT', 'PER', 'TAN', 'NEA']);
});

test('prekidaci: zapis pre F61 (snap = objektne tacke, mreza = prikaz + grid snap) se prevodi', () => {
  const a = M.ucitajStanje(JSON.stringify({ prekidaci: { snap: false, orto: true, mreza: false, korak: 5 } })).prekidaci;
  assert.equal(a.osnap, false); assert.equal(a.snap, false); assert.equal(a.mreza, false); assert.equal(a.orto, true); assert.equal(a.korak, 5);
  const b = M.ucitajStanje(JSON.stringify({ prekidaci: { snap: true, mreza: true } })).prekidaci;
  assert.equal(b.osnap, true); assert.equal(b.snap, true); assert.equal(b.mreza, true);
});

test('prekidaci: novi zapis cuva svaki prekidac posebno i cisti modove', () => {
  const a = M.ucitajStanje(JSON.stringify({ prekidaci: { osnap: false, snap: true, mreza: false, modovi: ['TAN', 'END', 'XYZ', 'END'] } })).prekidaci;
  assert.equal(a.osnap, false); assert.equal(a.snap, true); assert.equal(a.mreza, false);
  assert.deepEqual(a.modovi, ['END', 'TAN'], 'redosled iz liste, bez nepoznatih i duplikata');
  assert.deepEqual(M.ucitajStanje(JSON.stringify({ prekidaci: { osnap: true, modovi: [] } })).prekidaci.modovi, []);
  assert.deepEqual(M.ucitajStanje(JSON.stringify({ prekidaci: { osnap: true, modovi: 'END' } })).prekidaci.modovi, ['END', 'MID', 'CEN', 'QUAD', 'INT']);
});

test('jednokratni override: AutoCAD nazivi, prva tri slova i _ prefiks; ostalo nije override', () => {
  for (const [t, k] of [['mid', 'MID'], ['END', 'END'], [' endp ', 'END'], ['_per', 'PER'], ['tan', 'TAN'], ['qua', 'QUAD'], ['cen', 'CEN'], ['int', 'INT'], ['nea', 'NEA'], ['non', 'NON'], ['none', 'NON']]) assert.equal(M.prepisSnapa(t), k, t);
  for (const t of ['', '30', '@10,0', 'midd', 'x', null]) assert.equal(M.prepisSnapa(t), null, String(t));
});
