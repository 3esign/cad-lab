'use strict';
// F9: rasturene kote sa strelicom drugog oblika (kosa crtica, arhitektonska crtica, tacka, otvorena, prazna).
// tests/acad2025/v01_strelica_*.dxf je izvezao AutoCAD 2025 (accoreconsole, strelice.scr): V01, tri DIMLINEAR
// na sloju VIDLJIVE (najgori slucaj: van sloja kota), DIMBLK = _OBLIQUE / _ARCHTICK / _DOT / _OPEN / _CLOSEDBLANK,
// pa EXPLODE. Strelica tada ostaje INSERT bloka (2 po koti), ne SOLID. Pre F9 ceo crtez je imao 0 poena (visak ~300).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const A = require('../predaja/acad');
const R = require('../predaja/rasturene');
const DXF = require('../core/dxf');

const dir = path.join(__dirname, 'acad2025');
const tekst = (ime) => fs.readFileSync(path.join(dir, ime), 'utf8');
const UZORCI = ['oblique', 'archtick', 'dot', 'open', 'closedblank'].map((b) => `v01_strelica_${b}_R12.dxf`)
  .concat(['v01_strelica_oblique_2018.dxf', 'v01_strelica_dot_2018.dxf']);

test('citac DXF: INSERT cuva ime bloka, razmeru i ugao; OCS (0,0,-1) ogleda tacku i ugao', () => {
  const ins = DXF.parseDxfDoc(tekst('v01_strelica_oblique_2018.dxf')).entities.filter((e) => e.type === 'INSERT');
  assert.strictEqual(ins.length, 6);
  for (const e of ins) {
    assert.strictEqual(e.blok, '_Oblique');
    assert.strictEqual(e.razmera, 0.18);
  }
  assert.ok(Math.abs(ins[0].startAngle - Math.PI) < 1e-9 && ins[0].p1.x === 50 && ins[0].p1.y === 92);
  const ocs = '0\nSECTION\n2\nENTITIES\n0\nINSERT\n8\n0\n2\n_Dot\n10\n5\n20\n1\n41\n2\n50\n30\n230\n-1\n0\nENDSEC\n0\nEOF\n';
  const e = DXF.parseDxfDoc(ocs).entities[0];
  assert.strictEqual(e.p1.x, -5);
  assert.ok(Math.abs(e.startAngle - (150 * Math.PI) / 180) < 1e-9, 'ugao 30 -> 150');
});

test('AutoCAD 2025: pet oblika strelica van sloja kota, posle EXPLODE crtez = 100 (2018 i R12)', () => {
  for (const ime of UZORCI) {
    const r = A.proveriDxf(tekst(ime), { ime });
    assert.deepStrictEqual(r.greske, [], ime);
    assert.strictEqual(r.ocena.poeni, 100, ime);
    assert.strictEqual(r.ocena.visak, 0, ime);
  }
});

test('AutoCAD 2025: tri rasturene kote prepoznate sa merama 40, 20, 25 i oborena ocena kota', () => {
  for (const ime of UZORCI) {
    const d = DXF.parseDxfDoc(tekst(ime));
    const ras = R.nadjiRasturene(d.entities);
    assert.deepStrictEqual(ras.kote.map((k) => [k.vrsta, k.mera]), [['linearna', 40], ['linearna', 20], ['linearna', 25]], ime);
    assert.strictEqual(ras.linija, 12, ime);   // po koti: kotna linija + dve pomocne
    assert.strictEqual([...ras.izuzeti].filter((e) => e.type === 'INSERT').length, 6, ime);
    const r = A.proveriDxf(tekst(ime), { ime });
    assert.strictEqual(r.kote.kota, 0, ime);
    assert.ok(r.kote.greske.some((g) => /rasturena \(EXPLODE\)/.test(g)), ime);
  }
});

test('INSERT koji nije strelica ostaje van rasturenih kota (tekst *U u R12, korisnicki blok, nulta razmera)', () => {
  const d = DXF.parseDxfDoc(tekst('v01_strelica_oblique_R12.dxf'));
  const tekstovi = d.entities.filter((e) => e.type === 'INSERT' && /^\*U/.test(e.blok));
  assert.strictEqual(tekstovi.length, 3);
  for (const e of tekstovi) assert.strictEqual(R.strelica(e), null);
  const ins = (blok, razmera) => ({ type: 'INSERT', layer: '0', blok, razmera, p1: { x: 0, y: 0 }, startAngle: 0 });
  assert.strictEqual(R.strelica(ins('VIJAK', 1)), null);
  assert.strictEqual(R.strelica(ins('_ObliqueX', 1)), null);
  assert.strictEqual(R.strelica(ins('_Dot', 0)), null);
  assert.ok(R.strelica(ins('_DOT', 1)) && R.strelica(ins('ArchTick', 2)).L === 2);
  // samo blok bez linija kote: prepoznat kao strelica, ali bez kotne linije ne izuzima nijednu liniju konture
  const linija = { type: 'LINE', layer: 'VIDLJIVE', p1: { x: 10, y: 5 }, p2: { x: 20, y: 5 } };
  const r = R.nadjiRasturene([linija, ins('_Oblique', 1)]);
  assert.ok(!r.izuzeti.has(linija));
});
