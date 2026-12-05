'use strict';
// F16: V16 (FILLET + rupe + CENTERMARK) i V17 (CHAMFER) nacrtani pravim komandama AutoCAD 2025 (accoreconsole,
// tests/acad2025/f16.lsp + f16_run.sh), indeks 2024/0123: V16 a90 b60 h20 R10 Ø6, V17 a50 b50 h10 c15.
// Izmereno:
//  - RECTANG + FILLET (FILLETRAD 10, opcija P) ostaje LWPOLYLINE sa 8 temena (bulge); CHAMFER na dva segmenta iste
//    polilinije (klik tackom) daje 6 temena; CHAMFER na cetiri LINE daje LINE. Sve = crtez 100 tacno, kote 100.
//  - CENTERMARK kliknut na luk R10 (luk polilinije ili ARC posle EXPLODE) AutoCAD prihvata: osa ide do R + CENTEREXE
//    = 13,5 mm od centra, a rupa Ø6 trazi 3 + (2 do 5). Crtez 92 (visak ose), bez greske u tekstu do F16;
//    sada savet "osa rupe Ø6 ... prati luk R10 ... CENTERMARK klikni na rupu". Poeni se ne menjaju.
//  - Pouka za skripte: (list ename tacka) za dva segmenta iste polilinije = "Cannot chamfer an entity with itself";
//    "_.FILLET" "_R" 10 ostavlja FILLET otvoren; CMDACTIVE u .scr nosi bit 4 (skripta).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const A = require('../predaja/acad');
const DXF = require('../core/dxf');

const dir = path.join(__dirname, 'acad2025');
const tekst = (ime) => fs.readFileSync(path.join(dir, ime), 'utf8');
const oceni = (ime, vezba) => A.proveriDxf(tekst(ime), { vezba });
const savet = (a) => a.upozorenja.filter((u) => u.startsWith('ose, savet:'));

test('V16 iz AutoCAD-a: FILLET P na RECTANG (LWPOLYLINE bulge) + CIRCLE + CENTERMARK na rupi = 100 tacno, kote 100, bez saveta', () => {
  for (const ime of ['v16_fillet_rupa_R12.dxf', 'v16_fillet_rupa_2018.dxf']) {
    const d = DXF.parseDxfDoc(tekst(ime));
    const tlo = d.entities.filter((e) => e.type === 'LWPOLYLINE' && e.vertices.length === 8);
    assert.strictEqual(tlo.length, 1, ime + ': zaobljen pravougaonik je jedna polilinija sa 8 temena');
    const a = oceni(ime, 'V16');
    assert.strictEqual(a.indeks, '2024/0123', ime);
    assert.strictEqual(a.ocena.poeni, 100, ime);
    assert.strictEqual(a.ocena.tacno, true, ime);
    assert.strictEqual(a.kote.poeni, 100, ime);
    assert.deepStrictEqual(savet(a), [], ime);
  }
});

test('V16 iz AutoCAD-a: CENTERMARK na luku R10 (polilinija i ARC posle EXPLODE) = 92 i savet koji imenuje luk', () => {
  for (const ime of ['v16_fillet_cm_luk_pl_R12.dxf', 'v16_fillet_cm_luk_R12.dxf']) {
    const a = oceni(ime, 'V16');
    assert.strictEqual(a.ocena.poeni, 92, ime);
    assert.strictEqual(a.ocena.tacno, false, ime);
    assert.strictEqual(a.ocena.pogledi.tlocrt, false, ime);
    assert.ok(a.ocena.razlika.komadi.every((k) => k.pogled === 'tlocrt' && k.tip === 'ose' && k.vrsta === 'visak'), ime);
    const s = savet(a);
    assert.strictEqual(s.length, 1, ime + ': ' + JSON.stringify(a.upozorenja));
    assert.match(s[0], /^ose, savet: 4x osa rupe Ø6 prelazi rupu za 10,5 mm \(dozvoljeno 2-5 mm\) jer prati luk R10/, ime);
    assert.match(s[0], /CENTERMARK klikni na rupu Ø6$/, ime);
  }
});

test('V17 iz AutoCAD-a: CHAMFER na poliliniji (6 temena) i na cetiri LINE = 100 tacno, kote 100 (zakosenje 15x45°)', () => {
  const pl = DXF.parseDxfDoc(tekst('v17_chamfer_pl_R12.dxf')).entities.filter((e) => e.type === 'LWPOLYLINE');
  assert.deepStrictEqual(pl.map((e) => e.vertices.length).sort(), [4, 4, 6]);
  for (const ime of ['v17_chamfer_pl_R12.dxf', 'v17_chamfer_linije_R12.dxf']) {
    const a = oceni(ime, 'V17');
    assert.strictEqual(a.ocena.poeni, 100, ime);
    assert.strictEqual(a.ocena.tacno, true, ime);
    assert.strictEqual(a.kote.poeni, 100, ime);
    assert.deepStrictEqual(a.kote.greske, [], ime);
  }
});

test('savetOsa: osa u granici nema saveta; preduga bez luka = opsti savet; luk sa CENTEREXE 0,12 se prepoznaje', () => {
  const rupa = { type: 'CIRCLE', layer: 'VIDLJIVE', center: { x: 50, y: 40 }, r: 3 };
  const luk = { type: 'ARC', layer: 'VIDLJIVE', center: { x: 50, y: 40 }, r: 10, startAngle: Math.PI, endAngle: 1.5 * Math.PI };
  const osa = (h) => [
    { type: 'LINE', layer: 'OSE', p1: { x: 50 - h, y: 40 }, p2: { x: 50 + h, y: 40 } },
    { type: 'LINE', layer: 'OSE', p1: { x: 50, y: 40 - h }, p2: { x: 50, y: 40 + h } }];
  const visak = (h) => ({ komadi: [{ pogled: 'tlocrt', tip: 'ose', vrsta: 'visak', x1: 50, y1: 40 + 8, x2: 50, y2: 40 + h }] });
  assert.deepStrictEqual(A.savetOsa({ komadi: [] }, [rupa, luk, ...osa(6.5)]), []);
  assert.deepStrictEqual(A.savetOsa(visak(6.5), [rupa, luk, ...osa(6.5)]), [], 'prepust 3,5 je u granici');
  assert.deepStrictEqual(A.savetOsa(visak(12), [rupa, ...osa(12)]), ['osa kruga Ø6 prelazi krug za 9 mm (dozvoljeno 2-5 mm)']);
  const s = A.savetOsa(visak(10.12), [rupa, luk, ...osa(10.12)]);
  assert.match(s[0], /prati luk R10/, 'CENTEREXE 0,12 (acad.dwt) na luku R10');
  // komad viska na drugoj pravoj (ne kroz centar rupe) ne daje savet
  assert.deepStrictEqual(A.savetOsa({ komadi: [{ pogled: 'tlocrt', tip: 'ose', vrsta: 'visak', x1: 70, y1: 0, x2: 70, y2: 5 }] }, [rupa, ...osa(12)]), []);
});
