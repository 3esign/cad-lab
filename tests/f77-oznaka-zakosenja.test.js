'use strict';
// F77 (12.12.2026): oznaka sa crteza zadatka prepisana u tekst kote nije lazna kota.
// Studentkinja je u V17 upisala "2X15X45°" (kako crtez zadatka pise, katalog/svg.js), a ocena je uzela prvi broj (2)
// i proglasila kotu laznom. Sada se poredi krak zakosenja; za "4×R8" i "2×Ø10" mera posle R/Ø.
const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../predaja/kote');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');
const OBJ = require('../katalog/objasnjenja.js');

const broj = (t) => K.zamenaTeksta(t).broj;

test('F77: zakosenje [n×]a×45° daje krak a, u svim zapisima koje student kuca ili DXF cuva', () => {
  for (const t of ['2X15X45°', '2x15x45°', '2×15×45°', '2 x 15 x 45°', '2*15*45°', '2X15X45%%d', '2x15x45\\U+00B0', '15x45°', '15X45%%d'])
    assert.equal(broj(t), 15, t);
  assert.equal(broj('2x12,5x45°'), 12.5);
  assert.equal(K.zamenaTeksta('2x<>x45%%d'), null, '<> i dalje znaci izmerenu meru');
});

test('F77: broj komada ispred R i Ø se preskace', () => {
  assert.equal(broj('4×R8'), 8);
  assert.equal(broj('4xR8'), 8);
  assert.equal(broj('4XR8'), 8);
  assert.equal(broj('R8'), 8);
  for (const t of ['2×Ø10', '2xØ10', '2x%%c10', '2X%%C10', '2x∅10', '2x\\U+220510']) {
    assert.equal(broj(t), 10, t);
    assert.equal(K.zamenaTeksta(t).precnik, true, t);
  }
});

test('F77: stari zapisi rade isto, a pogresan broj i dalje pada', () => {
  assert.equal(broj('50'), 50);
  assert.equal(broj('\\A1;30'), 30);
  assert.equal(broj('%%c12,5'), 12.5);
  assert.equal(broj('40x20'), 40, 'par mera bez ugla, R ili Ø: prvi broj, kao ranije');
  assert.equal(broj('2x16x45°'), 16, 'pogresan krak ostaje pogresan');
  assert.equal(broj('3×R9'), 9);
});

test('F77: V17 - kota kraka sa tekstom "2X15X45°" ispunjava zakosenje, "2X16X45°" je lazna', () => {
  const v = VEZBE.find((x) => x.id === 'V17');
  const telo = P.teloZa(v, P.parametriZa(v, '146/26'));
  const c = telo.uglovi[0].r;   // 146/26: krak 15 = visina 15, kao kod studentkinje; zato dve kote (visina i krak)
  const kosa = { type: 'LINE', p1: { x: 0, y: c }, p2: { x: c, y: 0 } };
  const dim = (text) => ({ type: 'DIMENSION', layer: 'KOTE', text, p1: { x: 0, y: 0 },
    kota: { vrsta: 0, ugao: 0, d13: { x: 0, y: c }, d14: { x: c, y: 0 } } });
  const dobra = K.oceniKote([dim(''), dim(`2X${c}X45°`)], [kosa], telo);
  assert.equal(dobra.lazne.length, 0);
  assert.ok(dobra.potrebne.find((p) => /x45°$/.test(p.oznaka)).ispunjeno, 'krak zakosenja ispunjen');
  const losa = K.oceniKote([dim(''), dim(`2X${c + 1}X45°`)], [kosa], telo);
  assert.equal(losa.lazne.length, 1);
  assert.ok(!losa.potrebne.find((p) => /x45°$/.test(p.oznaka)).ispunjeno);
  // jedna kota sa oznakom zakosenja ide na krak, ne na visinu iste mere (pre F77: popunila je visinu)
  for (const t of [`2X${c}X45°`, '2X<>X45%%D']) {
    const sama = K.oceniKote([dim(t)], [kosa], telo);
    const po = Object.fromEntries(sama.potrebne.map((p) => [p.oznaka, p.ispunjeno]));
    assert.equal(po[`2x${c}x45°`], true, t + ': krak');
    assert.equal(po.visina, false, t + ': visina nije kotirana');
  }
  // obicna kota 15 i dalje ispunjava visinu
  assert.equal(K.oceniKote([dim('')], [kosa], telo).potrebne.find((p) => p.oznaka === 'visina').ispunjeno, true);
});

test('F77: oznakaZakosenja prepoznaje oznaku i sa <>, a obicne mere ne', () => {
  for (const t of ['2X15X45°', '2x<>x45%%d', '15X45°', '2×15×45°', '{\\H1.0x;2x15x45%%d}']) assert.equal(K.oznakaZakosenja(t), true, t);
  for (const t of ['', '15', '<>', '40x20', '4xR8', '2x%%c10']) assert.equal(K.oznakaZakosenja(t), false, t);
});

test('F77: lekcija V17 objasnjava kako se pise oznaka zakosenja', () => {
  const t = OBJ.objasnjenjeVezbe('V17').kako.join(' ');
  assert.match(t, /2x<>x45%%d/);
  assert.match(t, /2×15×45°|2x15x45°/i);
});
