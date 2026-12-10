'use strict';
// F62 Mobi CAD: izbor okvirom kao u AutoCAD-u (nadesno Window: samo celi; nalevo Crossing: i preseceni).
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../studio/mobi-jezgro');

const ents = [
  { id: 'L1', type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 10, y: 0 } },          // cela u okviru 0..20
  { id: 'L2', type: 'LINE', p1: { x: 5, y: 5 }, p2: { x: 50, y: 5 } },          // sece desnu ivicu
  { id: 'K1', type: 'CIRCLE', center: { x: 10, y: 10 }, r: 3 },                 // ceo u okviru
  { id: 'K2', type: 'CIRCLE', center: { x: 100, y: 100 }, r: 5 },               // daleko
  { id: 'A1', type: 'ARC', center: { x: 0, y: 20 }, r: 4, startAngle: 0, endAngle: Math.PI / 2 }, // vrh luka 0,24: van
  { id: 'P1', type: 'LWPOLYLINE', closed: true, vertices: [{ x: 2, y: 2 }, { x: 8, y: 2 }, { x: 8, y: 6 }, { x: 2, y: 6 }] },
];

test('nadesno je Window: samo objekti celi u okviru', () => {
  const r = M.okvirIzbora(ents, { x: -1, y: -1 }, { x: 20, y: 20 });
  assert.equal(r.presecanje, false);
  assert.deepEqual(r.ids.sort(), ['K1', 'L1', 'P1']);
});

test('nalevo je Crossing: i objekti koje ivica sece; smer po y nije bitan', () => {
  const r = M.okvirIzbora(ents, { x: 20, y: 20 }, { x: -1, y: -1 });
  assert.equal(r.presecanje, true);
  assert.deepEqual(r.ids.sort(), ['A1', 'K1', 'L1', 'L2', 'P1']);
  assert.deepEqual(M.okvirIzbora(ents, { x: 20, y: -1 }, { x: -1, y: 20 }).ids.sort(), r.ids);
});

test('Crossing hvata objekat koji okvir samo prelazi, Window ga ne hvata', () => {
  // uzak okvir preko sredine L2 (x 20..30), ne obuhvata nijedan kraj
  assert.deepEqual(M.okvirIzbora(ents, { x: 30, y: 0 }, { x: 20, y: 10 }).ids, ['L2']);
  assert.deepEqual(M.okvirIzbora(ents, { x: 20, y: 0 }, { x: 30, y: 10 }).ids, []);
  // okvir ceo unutar kruga K2 ne dodiruje kruznicu: ni Crossing ga ne hvata (kao AutoCAD)
  assert.deepEqual(M.okvirIzbora(ents, { x: 101, y: 99 }, { x: 99, y: 101 }).ids, []);
});

test('prazan crtez i prazan okvir', () => {
  assert.deepEqual(M.okvirIzbora([], { x: 0, y: 0 }, { x: 5, y: 5 }), { presecanje: false, ids: [] });
  assert.deepEqual(M.okvirIzbora(ents, { x: 60, y: 60 }, { x: 70, y: 70 }).ids, []);
});
