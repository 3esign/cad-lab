'use strict';
// Rasturene kote (EXPLODE) i sloj kota u .dxf predaji: ne smeju u konturu crteza.
// tests/acad2025/v01_rasturen*.dxf i v16_rasturene_2018.dxf je izvezao AutoCAD 2025 (accoreconsole, rasturene.scr):
// geometrija entmake, kote DIMLINEAR/DIMDIAMETER/DIMRADIUS na sloju KOTE (ili VIDLJIVE), pa EXPLODE svake kote.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const A = require('../predaja/acad');
const R = require('../predaja/rasturene');
const DXF = require('../core/dxf');

const dir = path.join(__dirname, 'acad2025');
const tekst = (ime) => fs.readFileSync(path.join(dir, ime), 'utf8');
const proveri = (ime) => A.proveriDxf(tekst(ime), { ime });

test('citac DXF: SOLID cuva sva cetiri temena (strelica: 3 = 4 je vrh)', () => {
  const s = DXF.parseDxfDoc(tekst('v01_rasturene_kote_2018.dxf')).entities.filter((e) => e.type === 'SOLID');
  assert.strictEqual(s.length, 6);
  for (const e of s) {
    assert.ok(e.p3 && e.p4, 'teme 3 i 4');
    assert.ok(R.strelica(e), 'prepoznata strelica');
  }
  // OCS (0,0,-1): x svih temena menja znak
  const ocs = '0\nSECTION\n2\nENTITIES\n0\nSOLID\n8\n0\n10\n1\n20\n0\n11\n1\n21\n1\n12\n3\n22\n0.5\n13\n3\n23\n0.5\n230\n-1\n0\nENDSEC\n0\nEOF\n';
  const e = DXF.parseDxfDoc(ocs).entities[0];
  assert.deepStrictEqual([e.p1.x, e.p3.x, e.p4.x], [-1, -3, -3]);
});

test('AutoCAD 2025: V01 sa tri rasturene kote = crtez 100 na sloju KOTE i na sloju VIDLJIVE', () => {
  for (const ime of ['v01_rasturene_kote_2018.dxf', 'v01_rasturene_vidljive_2018.dxf']) {
    const r = proveri(ime);
    assert.strictEqual(r.ocena.poeni, 100, ime);
    assert.strictEqual(r.ocena.visak, 0, ime);
    assert.strictEqual(r.ocena.linija, 12, ime);
    assert.ok(r.upozorenja.some((u) => /3 rasturenih kota \(EXPLODE; mere 40, 20, 25\): 12 linija/.test(u)), ime);
    // kote: rasturena kota nije kota; ni jedna potreba ispunjena
    assert.strictEqual(r.kote.poeni, 0, ime);
    assert.deepStrictEqual(r.kote.rasturene.map((k) => k.mera), [40, 20, 25], ime);
    assert.ok(r.kote.greske.some((g) => /3 kota je rasturena/.test(g)), ime);
  }
});

test('AutoCAD 2025: jedna rasturena medju dve prave kote (R12) = crtez 100, kote 2/(3+1) = 50', () => {
  const r = proveri('v01_rasturena_jedna_R12.dxf');
  assert.strictEqual(r.ocena.poeni, 100);
  assert.strictEqual(r.kote.kota, 2);
  assert.strictEqual(r.kote.poeni, 50);
  assert.deepStrictEqual(r.kote.potrebne.filter((p) => !p.ispunjeno).map((p) => p.oznaka), ['visina']);
});

test('AutoCAD 2025: V16 rasturene DIMLINEAR + Ø + R: polica i krstic centra van konture, Ø i R nisu par', () => {
  const r = proveri('v16_rasturene_2018.dxf');
  assert.strictEqual(r.ocena.poeni, 100);
  assert.strictEqual(r.ocena.visak, 0);
  const doc = DXF.parseDxfDoc(tekst('v16_rasturene_2018.dxf'));
  const n = R.nadjiRasturene(doc.entities);
  assert.deepStrictEqual(n.kote.map((k) => [k.vrsta, k.mera]), [['linearna', 90], ['Ø ili R', null], ['Ø ili R', null]]);
  assert.strictEqual(n.linija, 12);   // 2 pomocne + 2 kotne + 2x(kosa + polica) + 2 krstica od po 2
  for (const e of n.izuzeti) assert.strictEqual(e.layer, 'KOTE');   // nista sa slojeva crteza
});

test('sloj kota: linija na sloju KOTE (bez strelice) nije crtez; obican crtez bez strelica je netaknut', () => {
  const ln = (layer, x1, y1, x2, y2) => ({ type: 'LINE', layer, p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 } });
  const doc = { layers: {}, upozorenja: [], entities: [ln('VIDLJIVE', 0, 0, 10, 0), ln('KOTE', 0, -5, 10, -5), ln('DIM', 0, -8, 10, -8)] };
  const u = A.uEntitete(doc);
  assert.strictEqual(u.kontura.length, 1);
  assert.ok(u.upozorenja.some((x) => /sloj "KOTE": 1 objekata/.test(x)));
  assert.ok(R.SLOJ_KOTA.test('KOTE') && R.SLOJ_KOTA.test('Dimensions') && !R.SLOJ_KOTA.test('VIDLJIVE') && !R.SLOJ_KOTA.test('KONTURA'));
  // bez strelica nadjiRasturene ne dira nista
  assert.strictEqual(R.nadjiRasturene(doc.entities).izuzeti.size, 0);
});

test('bez laznih pogodaka: popunjen cetvorougao nije strelica; ivica van ose strelice ostaje u konturi', () => {
  const solid = (p1, p2, p3, p4) => ({ type: 'SOLID', layer: 'VIDLJIVE', p1, p2, p3, p4 });
  assert.strictEqual(R.strelica(solid({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 })), null);
  // strelica na (10,5) okrenuta levo; ivica crteza x=0..10 na y=0 (paralelna, ali van ose) i y=5 normalna linija koja ne prolazi kroz vrh
  const s = solid({ x: 12, y: 5.5 }, { x: 12, y: 4.5 }, { x: 10, y: 5 }, { x: 10, y: 5 });
  const ivica = { type: 'LINE', layer: 'VIDLJIVE', p1: { x: 0, y: 0 }, p2: { x: 10, y: 0 } };
  const desna = { type: 'LINE', layer: 'VIDLJIVE', p1: { x: 20, y: 0 }, p2: { x: 20, y: 10 } };
  const n = R.nadjiRasturene([s, ivica, desna]);
  assert.ok(!n.izuzeti.has(ivica) && !n.izuzeti.has(desna));
  assert.ok(n.izuzeti.has(s));
});
