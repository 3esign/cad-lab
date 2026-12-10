'use strict';
// F63 Mobi CAD: dinamicki unos po alatu (kao DYNMODE u AutoCAD-u) - upisana mera zakljucava, ostalo daje prst.
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../studio/mobi-jezgro');

const O = { x: 0, y: 0 };
const blizu = (p, q, ime) => { assert.ok(Math.abs(p.x - q.x) < 1e-6 && Math.abs(p.y - q.y) < 1e-6, `${ime || ''} ${JSON.stringify(p)} != ${JSON.stringify(q)}`); };
const obuhvatLuka = (l) => ((l.endAngle - l.startAngle) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);

test('polja po alatu postoje samo posle prve tacke', () => {
  assert.deepEqual(M.poljaDin('linija', 1).map((f) => f.naziv), ['Dužina', 'Ugao']);
  assert.deepEqual(M.poljaDin('krug', 1).map((f) => [f.naziv, f.drugi]), [['Poluprečnik', 'Prečnik']]);
  assert.deepEqual(M.poljaDin('pravougaonik', 1).map((f) => f.naziv), ['Širina', 'Visina']);
  assert.deepEqual(M.poljaDin('luk', 1).map((f) => f.naziv), ['Poluprečnik', 'Ugao luka']);
  assert.deepEqual(M.poljaDin('pomeri', 1).map((f) => f.naziv), ['Rastojanje', 'Ugao']);
  assert.deepEqual(M.poljaDin('linija', 0), []);
  assert.deepEqual(M.poljaDin('luk', 2), []);
  assert.deepEqual(M.poljaDin('izbor', 1), []);
  assert.deepEqual(M.poljaDin('beleska', 1), []);
});

test('broj iz polja prihvata decimalni zarez sa tastature telefona', () => {
  assert.equal(M.brojDin('12,5'), 12.5);
  assert.equal(M.brojDin(' 30 '), 30);
  assert.equal(M.brojDin(''), null);
  assert.ok(Number.isNaN(M.brojDin('abc')));
});

test('linija: duzina i ugao daju tacku bez prsta; tacno, bez repova zareza', () => {
  assert.deepEqual(M.primeniDin('linija', O, null, { duz: 50, ugao: 90 }), { p: { x: 0, y: 50 }, gotovo: true });
  assert.deepEqual(M.primeniDin('linija', { x: 10, y: 10 }, { x: 99, y: 99 }, { duz: 20, ugao: 180 }), { p: { x: -10, y: 10 }, gotovo: true });
});

test('linija: samo duzina - smer iz prsta; bez smera trazi smer', () => {
  const r = M.primeniDin('linija', O, { x: 3, y: 4 }, { duz: 50 });
  assert.equal(r.gotovo, false); blizu(r.p, { x: 30, y: 40 });
  assert.deepEqual(M.primeniDin('linija', O, O, { duz: 50 }), { treba: 'smer' });
  assert.deepEqual(M.primeniDin('linija', O, null, { duz: 50 }), { treba: 'smer' });
});

test('linija: samo ugao - pravac zakljucan, duzina je projekcija prsta', () => {
  assert.deepEqual(M.primeniDin('linija', O, { x: 7, y: 30 }, { ugao: 0 }), { p: { x: 7, y: 0 }, gotovo: false });
  blizu(M.primeniDin('linija', O, { x: 10, y: 0 }, { ugao: 45 }).p, { x: 5, y: 5 });
});

test('bez upisane mere prst daje tacku kao do sada', () => {
  assert.deepEqual(M.primeniDin('linija', O, { x: 4, y: 2 }, {}), { p: { x: 4, y: 2 }, gotovo: false });
  assert.deepEqual(M.primeniDin('krug', O, null, { r: null }), { treba: 'tacka' });
});

test('krug: poluprecnik ili precnik, gotov bez prsta', () => {
  assert.deepEqual(M.primeniDin('krug', { x: 5, y: 5 }, null, { r: 15 }), { p: { x: 20, y: 5 }, gotovo: true });
  const d = M.primeniDin('krug', O, { x: 0, y: 9 }, { r: 30, precnik: true });
  assert.deepEqual(d, { p: { x: 0, y: 15 }, gotovo: true });
  assert.equal(M.napravi('krug', [O, d.p])[0].r, 15);
  assert.ok(M.primeniDin('krug', O, null, { r: 0 }).greska);
});

test('pravougaonik: sirina i visina; kvadrant iz prsta; negativna vrednost ide nalevo/nadole', () => {
  assert.deepEqual(M.primeniDin('pravougaonik', O, null, { sir: 40, vis: 30 }), { p: { x: 40, y: 30 }, gotovo: true });
  assert.deepEqual(M.primeniDin('pravougaonik', O, { x: -1, y: -1 }, { sir: 40, vis: 30 }), { p: { x: -40, y: -30 }, gotovo: true });
  assert.deepEqual(M.primeniDin('pravougaonik', O, { x: 5, y: 5 }, { sir: -40, vis: 30 }), { p: { x: -40, y: 30 }, gotovo: true });
  assert.deepEqual(M.primeniDin('pravougaonik', O, { x: 7, y: 12 }, { sir: 40 }), { p: { x: 40, y: 12 }, gotovo: false });
  assert.deepEqual(M.primeniDin('pravougaonik', O, null, { vis: 30 }), { treba: 'tacka' });
  assert.ok(M.primeniDin('pravougaonik', O, null, { sir: 0, vis: 5 }).greska);
});

test('pomeri/kopiraj: rastojanje i ugao', () => {
  assert.deepEqual(M.primeniDin('pomeri', { x: 1, y: 1 }, null, { duz: 10, ugao: 270 }), { p: { x: 1, y: -9 }, gotovo: true });
  assert.deepEqual(M.primeniDin('kopiraj', O, null, { duz: 25, ugao: 0 }), { p: { x: 25, y: 0 }, gotovo: true });
});

test('luk: poluprecnik + ugao luka daju gotov luk (CCW, kao Start-End-Angle u AutoCAD-u)', () => {
  const r = M.primeniDin('luk', O, { x: 5, y: 0 }, { r: 10, ugao: 90 });
  assert.equal(r.gotovo, true);
  blizu(r.p, { x: 10 * Math.SQRT2, y: 0 }, 'kraj');
  assert.equal(r.luk.type, 'ARC'); assert.equal(r.luk.r, 10);
  const naLuku = (p) => Math.abs(Math.hypot(p.x - r.luk.center.x, p.y - r.luk.center.y) - 10) < 1e-6;
  assert.ok(naLuku(O) && naLuku(r.p));
  assert.ok(Math.abs(obuhvatLuka(r.luk) - Math.PI / 2) < 1e-9, obuhvatLuka(r.luk));
});

test('luk: samo poluprecnik - kraj iz prsta (manji luk); predalek kraj je greska', () => {
  const r = M.primeniDin('luk', O, { x: 20, y: 0 }, { r: 10 });
  assert.equal(r.gotovo, false); blizu(r.luk.center, { x: 10, y: 0 }); assert.equal(r.luk.r, 10);
  const r2 = M.primeniDin('luk', O, { x: 10, y: 0 }, { r: 10 });
  assert.ok(Math.abs(obuhvatLuka(r2.luk) - Math.PI / 3) < 1e-9, 'tetiva = r daje 60 stepeni');
  assert.match(M.primeniDin('luk', O, { x: 30, y: 0 }, { r: 10 }).greska, /pola tetive/);
});

test('luk: samo ugao - kraj iz prsta, negativan ugao ide u smeru kazaljke', () => {
  const p = M.primeniDin('luk', O, { x: 20, y: 0 }, { ugao: 180 });
  const m = M.primeniDin('luk', O, { x: 20, y: 0 }, { ugao: -180 });
  blizu(p.luk.center, { x: 10, y: 0 }); assert.equal(p.luk.r, 10);
  // CCW od (0,0) do (20,0) ide ispod tetive (pocinje na 180 st.), CW iznad
  assert.ok(Math.abs(p.luk.startAngle - Math.PI) < 1e-9 && Math.abs(p.luk.endAngle) < 1e-9, JSON.stringify(p.luk));
  assert.ok(Math.abs(m.luk.startAngle) < 1e-9 && Math.abs(m.luk.endAngle - Math.PI) < 1e-9, JSON.stringify(m.luk));
  assert.ok(M.primeniDin('luk', O, { x: 20, y: 0 }, { ugao: 360 }).greska);
  assert.deepEqual(M.primeniDin('luk', O, O, { r: 5 }), { treba: 'kraj' });
});
