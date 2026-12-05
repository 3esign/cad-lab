'use strict';
// F18: savet uz prekratku osu u DXF predaji (poeni se ne menjaju).
// tests/acad2025/v13_centermark_imperijalno_R12.dxf je izvezao AutoCAD 2025 (F15, centermark.scr bez acadiso sablona):
// CENTEREXE 0,12, pa osa prelazi konturu 0,12 mm umesto 2-5 mm: 8 komada "nedostaje" od 1,88 mm, ocena 98.
// AutoCAD 2025 (sesija 63_F18_kratka_osa/f18.scr): SETVAR CENTEREXE 3,5 posle postavljanja ne menja postojecu oznaku
// (ni REGEN, ni pomeranje, ni promena r kruga: produzetak ostaje 0,12); nova oznaka dobija 3,5.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const A = require('../predaja/acad');

const oceni = (ime, vezba) => A.proveriDxf(fs.readFileSync(path.join(__dirname, 'acad2025', ime), 'utf8'), { vezba });
const saveti = (r) => r.upozorenja.filter((u) => /^ose, savet:/.test(u));

test('AutoCAD 2025 CENTEREXE 0,12: savet imenuje CENTEREXE 3,5 i ponovno postavljanje, poeni ostaju 98', () => {
  const r = oceni('v13_centermark_imperijalno_R12.dxf', 'V13');
  assert.strictEqual(r.ocena.poeni, 98);
  const s = saveti(r);
  assert.strictEqual(s.length, 1, s.join('\n'));
  assert.match(s[0], /samo za 0,12 mm na 8 krajeva \(dozvoljeno 2-5 mm\)/);
  assert.match(s[0], /CENTEREXE 0,12 iz sablona acad\.dwt/);
  assert.match(s[0], /CENTEREXE 3,5/);
  assert.match(s[0], /obrisi i ponovo postavi/);
});

test('tacne ose (acadiso, 2018/R12/EXPLODE) i preduga osa na luku nemaju savet o kratkoj osi', () => {
  for (const ime of ['v13_centermark_R12.dxf', 'v13_centermark_2018.dxf', 'v13_centermark_rastureno_R12.dxf']) {
    assert.deepStrictEqual(saveti(oceni(ime, 'V13')), [], ime);
  }
  const luk = saveti(oceni('v16_fillet_cm_luk_R12.dxf', 'V16'));
  assert.strictEqual(luk.length, 1);
  assert.match(luk[0], /prati luk R10/);
  assert.doesNotMatch(luk[0], /samo za/);
});

const osa = (x1, y1, x2, y2) => ({ type: 'LINE', layer: 'OSE', p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 } });
const fali = (x1, y1, x2, y2) => ({ tip: 'ose', vrsta: 'nedostaje', x1, y1, x2, y2 });

test('savetKratkaOsa: drugi prepust = opsti savet; cela osa koja nedostaje ili komad preko ose nije kratka osa', () => {
  const ent = [osa(0, -8, 0, 8), osa(-8, 0, 8, 0)];
  // prepust 1 mm (osa 8 = r 7 + 1): fali 1 mm na krajevima
  const s = A.savetOsa({ komadi: [fali(0, 8, 0, 9), fali(0, -9, 0, -8)] }, ent);
  assert.deepStrictEqual(s.length, 1);
  assert.match(s[0], /samo za 1 mm na 2 kraja/);
  assert.match(s[0], /LENGTHEN/);
  assert.doesNotMatch(s[0], /acad\.dwt/);
  // razliciti prepusti: raspon
  assert.match(A.savetOsa({ komadi: [fali(0, 8, 0, 9), fali(8, 0, 9.5, 0)] }, ent)[0], /samo za 0,5-1 mm/);
  // jedan kraj
  assert.match(A.savetOsa({ komadi: [fali(0, 8, 0, 9.88)] }, ent)[0], /na 1 kraju/);
  // cela osa nedostaje (ne nastavlja se na postojecu): nije savet o kratkoj osi
  assert.deepStrictEqual(A.savetOsa({ komadi: [fali(50, 0, 50, 20)] }, ent), []);
  // komad duzi od OSA_PREPUST: osa ne stize do konture, to nije prepust
  assert.deepStrictEqual(A.savetOsa({ komadi: [fali(0, 8, 0, 12)] }, ent), []);
  // komad unutar ose (procep), ne van nje
  assert.deepStrictEqual(A.savetOsa({ komadi: [fali(0, 6, 0, 8)] }, ent), []);
  // vidljiva linija nije osa
  assert.deepStrictEqual(A.savetOsa({ komadi: [fali(0, 8, 0, 9.88)] }, [{ ...ent[0], layer: 'VIDLJIVE' }]), []);
});

test('savetOsa: kratka i preduga osa u istom crtezu daju oba saveta', () => {
  const rupa = { type: 'CIRCLE', layer: 'VIDLJIVE', center: { x: 0, y: 0 }, r: 7 };
  const ent = [rupa, osa(0, -17, 0, 17), osa(30, 0, 38, 0)];   // osa rupe preduga (10 mm); osa ivice kratka
  const s = A.savetOsa({ komadi: [{ tip: 'ose', vrsta: 'visak', x1: 0, y1: 12, x2: 0, y2: 17 }, fali(38, 0, 39.88, 0)] }, ent);
  assert.strictEqual(s.length, 2, s.join('\n'));
  assert.match(s[0], /samo za 0,12 mm na 1 kraju/);
  assert.match(s[1], /osa kruga Ø14 prelazi krug za 10 mm/);
});
