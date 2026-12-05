'use strict';
// F15: ose iz AutoCAD-ovih komandi CENTERMARK i CENTERLINE u DXF predaji.
// tests/acad2025/v13_centermark_*.dxf je izvezao AutoCAD 2025 (accoreconsole, centermark.scr): V13 (ploca sa rupom Ø15),
// ose samo komandama: CENTERMARK na krugu tlocrta, CENTERLINE izmedju dve nevidljive ivice rupe u nacrtu i bokocrtu,
// CENTERLAYER = OSE, CENTEREXE = 3,5 (acadiso.dwt). Izmereno:
//  - neasocijativno nije: svaka oznaka je INSERT anonimnog bloka *U1..*U3 na sloju OSE (tip linije CENTER2);
//    CENTERMARK = krst ±0,75 (CENTERCROSSSIZE 0,1x Ø, CONTINUOUS) + procep do 1,5 (CENTERCROSSGAP 0,05x Ø) + produzeci do r + 3,5;
//    CENTERLINE = jedna LINE ±(12,5 + 3,5). Isto u DXF 2018 i R12. EXPLODE daje iste LINE (8 na sloju OSE).
//  - pre F15: citac nije citao BLOCKS, INSERT se preskakao -> V13 = 88 ("ne ocenjuje se: 3 INSERT");
//    posle EXPLODE crtez = 100, ali tacno = false i 4 crvena komada od 0,75 mm (procep krsta) u pregledu razlike.
//  - bez sablona (acad.dwt) CENTEREXE = 0,12: prepust je prekratak i to ostaje greska (ocena ga trazi 2-5 mm).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const A = require('../predaja/acad');
const DXF = require('../core/dxf');

const dir = path.join(__dirname, 'acad2025');
const tekst = (ime) => fs.readFileSync(path.join(dir, ime), 'utf8');
const oceni = (ime) => A.proveriDxf(tekst(ime), { vezba: 'V13' });

test('citac DXF: BLOCKS -> doc.blokovi (CENTERMARK *U1 = krst + 4 produzetka, CENTERLINE = jedna linija), isto 2018 i R12', () => {
  for (const ime of ['v13_centermark_R12.dxf', 'v13_centermark_2018.dxf']) {
    const d = DXF.parseDxfDoc(tekst(ime));
    const ins = d.entities.filter((e) => e.type === 'INSERT');
    assert.deepStrictEqual(ins.map((e) => e.blok).sort(), ['*U1', '*U2', '*U3'], ime);
    assert.ok(ins.every((e) => e.layer === 'OSE'), ime);
    const u1 = d.blokovi['*U1'].entities;
    assert.strictEqual(u1.length, 6, ime);
    assert.ok(u1.every((e) => e.type === 'LINE' && e.layer === 'OSE'), ime);
    const duzine = u1.map((e) => +Math.hypot(e.p2.x - e.p1.x, e.p2.y - e.p1.y).toFixed(3)).sort((a, b) => a - b);
    assert.deepStrictEqual(duzine, [1.5, 1.5, 9.5, 9.5, 9.5, 9.5], ime);   // krst 2 x 0,75; produzeci 1,5 .. 7,5 + 3,5
    assert.strictEqual(d.blokovi['*U2'].entities.length, 1, ime);
    assert.strictEqual(d.upozorenja.length, 0, ime + ': sadrzaj blokova ne sme da pravi upozorenja');
    assert.ok(!d.entities.some((e) => e.type === 'LINE' && e.layer === 'OSE'), ime + ': blok se ne mesa sa crtezom');
  }
});

test('AutoCAD 2025 CENTERMARK/CENTERLINE (asocijativno i posle EXPLODE, 2018 i R12): V13 crtez 100, tacno, bez razlike', () => {
  for (const ime of ['v13_centermark_R12.dxf', 'v13_centermark_2018.dxf', 'v13_centermark_rastureno_R12.dxf']) {
    const r = oceni(ime);
    assert.strictEqual(r.ocena.poeni, 100, ime);
    assert.strictEqual(r.ocena.tacno, true, ime);
    assert.deepStrictEqual(r.ocena.razlika.komadi, [], ime);
    assert.ok(!r.upozorenja.some((u) => /INSERT/.test(u)), ime + ': INSERT osa se ne sme preskociti');
    assert.ok(r.upozorenja.some((u) => /4 procepa u osi/.test(u)), ime + ': procep krsta se spaja uz upozorenje');
  }
  assert.ok(oceni('v13_centermark_R12.dxf').upozorenja.some((u) => /^3 anonimnih blokova/.test(u)));
  assert.ok(!oceni('v13_centermark_rastureno_R12.dxf').upozorenja.some((u) => /anonimnih blokova/.test(u)));
});

test('CENTEREXE 0,12 (acad.dwt, bez acadiso sablona): prekratak prepust ostaje greska, procep krsta nije', () => {
  const r = oceni('v13_centermark_imperijalno_R12.dxf');
  assert.ok(r.ocena.poeni < 100, 'poeni ' + r.ocena.poeni);
  assert.strictEqual(r.ocena.tacno, false);
  const k = r.ocena.razlika.komadi;
  assert.strictEqual(k.length, 8);   // 2 kraja x (2 ose krsta + osa nacrta + osa bokocrta)
  for (const p of k) {
    assert.strictEqual(p.tip, 'ose'); assert.strictEqual(p.vrsta, 'nedostaje');
    const L = Math.hypot(p.x2 - p.x1, p.y2 - p.y1);
    assert.ok(Math.abs(L - 1.88) < 0.01, 'nedostaje samo kraj prepusta 2 - 0,12 mm, ne procep: ' + L);
  }
});

test('razvijBlok: umetanje, ugao, razmera, ogledalo (OCS 0,0,-1), sloj 0 i BYBLOCK nasledjuju umetanje', () => {
  const blokovi = {
    '*U7': { baza: { x: 1, y: 0 }, entities: [
      { type: 'LINE', layer: '0', linetype: 'BYBLOCK', p1: { x: 1, y: 0 }, p2: { x: 3, y: 0 } },
      { type: 'ARC', layer: 'OSE', center: { x: 1, y: 0 }, r: 1, startAngle: 0, endAngle: Math.PI / 2 },
    ] },
    '*U8': { baza: { x: 0, y: 0 }, entities: [{ type: 'TEXT', layer: '0', p1: { x: 0, y: 0 }, text: '30' }] },
    ZAGLAVLJE: { baza: { x: 0, y: 0 }, entities: [{ type: 'LINE', layer: '0', p1: { x: 0, y: 0 }, p2: { x: 1, y: 0 } }] },
  };
  const ins = { type: 'INSERT', blok: '*U7', layer: 'NEKI', linetype: 'CENTER2', p1: { x: 10, y: 20 }, razmera: 2, razmeraY: 2, startAngle: Math.PI / 2 };
  const [l, a] = A.razvijBlok(ins, blokovi);
  const blizu = (p, x, y) => assert.ok(Math.abs(p.x - x) < 1e-9 && Math.abs(p.y - y) < 1e-9, JSON.stringify(p) + ` != ${x},${y}`);
  blizu(l.p1, 10, 20); blizu(l.p2, 10, 24);   // (2,0) lokalno * 2, okrenuto 90°
  assert.strictEqual(l.layer, 'NEKI'); assert.strictEqual(l.linetype, 'CENTER2');
  assert.strictEqual(a.layer, 'OSE'); assert.strictEqual(a.r, 2); blizu(a.center, 10, 20);
  assert.ok(Math.abs(a.startAngle - Math.PI / 2) < 1e-9 && Math.abs(a.endAngle - Math.PI) < 1e-9);
  // ogledalo: lokalna Y ide u -Y sveta; luk menja smer (pocetak <-> kraj)
  const [, m] = A.razvijBlok({ ...ins, razmera: 1, razmeraY: 1, startAngle: 0, ogledalo: true }, blokovi);
  assert.ok(Math.abs(m.startAngle - 1.5 * Math.PI) < 1e-9 && Math.abs(m.endAngle) < 1e-9, `${m.startAngle} ${m.endAngle}`);
  assert.strictEqual(A.razvijBlok({ ...ins, blok: '*U8' }, blokovi), null, 'blok sa tekstom se ne razvija');
  // F17: imenovan blok samo sa geometrijom se razvija (korisnicki blok RUPA); strelica kote ostaje INSERT
  const z = A.razvijBlok({ ...ins, blok: 'ZAGLAVLJE' }, blokovi);
  assert.strictEqual(z.length, 1, 'imenovan blok sa jednom LINE daje jednu liniju');
  assert.strictEqual(z[0].layer, 'NEKI');
  assert.strictEqual(A.razvijBlok({ ...ins, blok: '_Oblique' }, { _OBLIQUE: blokovi.ZAGLAVLJE }), null, 'strelica kote se ne razvija');
  assert.strictEqual(A.razvijBlok({ ...ins, razmeraY: 3 }, blokovi), null, 'neravnomerna razmera luka (elipsa) se ne razvija');
});

test('spojiOse: procep do PROCEP_OSE spaja kolinearne komade; veci procep, paralelna osa i luk ostaju', () => {
  assert.strictEqual(A.PROCEP_OSE, 3);
  const L = (x1, y1, x2, y2) => ({ type: 'LINE', layer: 'OSE', p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 } });
  const luk = { type: 'ARC', layer: 'OSE', center: { x: 0, y: 0 }, r: 5, startAngle: 0, endAngle: 1 };
  const r = A.spojiOse([L(0, 0, 10, 0), L(13, 0, 20, 0), L(23.5, 0, 30, 0), L(0, 0.5, 10, 0.5), luk, L(5, 5, 5, -5), L(5, 6, 5, 8)]);
  const lin = r.ose.filter((e) => e.type === 'LINE').map((e) => [e.p1.x, e.p1.y, e.p2.x, e.p2.y].map((v) => +v.toFixed(6)));
  assert.strictEqual(r.procepi, 2);   // 10->13 i uspravna 5->6; 20->23,5 je veci od 3
  assert.ok(r.ose.includes(luk));
  assert.deepStrictEqual(lin.sort(), [[0, 0, 20, 0], [0, 0.5, 10, 0.5], [23.5, 0, 30, 0], [5, -5, 5, 8]].sort());
});

test('citac DXF: kos entitet u bloku se preskace tiho (blok se ne crta dok ga INSERT ne umetne), papirni prostor bloka takodje', () => {
  const P = (...p) => p.map(String).join('\n');
  const t = P(0, 'SECTION', 2, 'BLOCKS',
    0, 'BLOCK', 8, '0', 2, '*U9', 70, 1, 10, 0, 20, 0, 30, 0,
    0, 'CIRCLE', 8, 'OSE', 10, 0, 20, 0, 30, 0, 40, 2, 210, 0, 220, 1, 230, 0,
    0, 'LINE', 8, 'OSE', 67, 1, 10, 0, 20, 0, 11, 1, 21, 0,
    0, 'LINE', 8, 'OSE', 10, -1, 20, 0, 11, 1, 21, 0,
    0, 'ENDBLK', 8, '0',
    0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES',
    0, 'INSERT', 8, 'OSE', 2, '*U9', 10, 5, 20, 5, 30, 0,
    0, 'ENDSEC', 0, 'EOF') + '\n';
  const d = DXF.parseDxfDoc(t);
  assert.deepStrictEqual(d.upozorenja, []);
  assert.deepStrictEqual(d.blokovi['*U9'].entities.map((e) => e.type), ['LINE']);
  assert.deepStrictEqual(d.entities.map((e) => e.type), ['INSERT']);
  const [l] = A.razvijBlok(d.entities[0], d.blokovi);
  assert.deepStrictEqual([l.p1, l.p2, l.layer], [{ x: 4, y: 5 }, { x: 6, y: 5 }, 'OSE']);
});
