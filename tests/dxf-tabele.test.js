'use strict';
/**
 * cad-lab / tests / dxf-tabele.test.js
 * Citac DXF-a za radove iz pravog AutoCAD-a (03.12.2026): tabele LAYER i LTYPE, boja i tip linije
 * entiteta, LWPOLYLINE sa ispupcenjem (bulge), R12 POLYLINE/VERTEX/SEQEND i OCS (ekstruzija 0,0,-1).
 *
 * tests/acad2025/acad_2018.dxf i acad_R12.dxf je izvezao AutoCAD 2025 (accoreconsole, komande.scr)
 * iz istog crteza: slojevi VIDLJIVE, NEVIDLJIVE (HIDDEN, boja 8), OSE (CENTER, boja 1), ISKLJUCEN
 * (iskljucen), ZAMRZNUT (zamrznut); 6 LINE, 2 CIRCLE, 3 ARC (jedan iz komande MIRROR, jedan sa
 * ekstruzijom 0,0,-1), 1 LWPOLYLINE sa lukom. Ocekivane vrednosti su iz AutoCAD-ovog entget.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const DXF = require('../core/dxf');

const ACAD = path.join(__dirname, 'acad2025');
const ucitaj = (ime) => DXF.parseDxfDoc(fs.readFileSync(path.join(ACAD, ime), 'utf8'));
const stepeni = (r) => Math.round((r * 180) / Math.PI * 1e6) / 1e6;
const DXF_IZ = (parovi) => parovi.map(([k, v]) => `${k}\n${v}`).join('\n') + '\n';
const ENT = (...entiteti) => DXF_IZ([[0, 'SECTION'], [2, 'ENTITIES'], ...entiteti.flat(), [0, 'ENDSEC'], [0, 'EOF']]);

/** Sazet opis entiteta (isti za 2018 i R12). */
function opis(e) {
  const o = { type: e.type, layer: e.layer };
  if (e.color !== undefined) o.color = e.color;
  if (e.linetype) o.linetype = e.linetype;
  if (e.p1) o.p1 = [e.p1.x, e.p1.y];
  if (e.p2) o.p2 = [e.p2.x, e.p2.y];
  if (e.center) o.krug = [e.center.x, e.center.y, e.r];
  if (e.startAngle !== undefined) o.uglovi = [stepeni(e.startAngle), stepeni(e.endAngle)];
  if (e.vertices) { o.temena = e.vertices; o.closed = e.closed; }
  return o;
}

const OCEKIVANO = [
  { type: 'LINE', layer: 'VIDLJIVE', p1: [0, 0], p2: [40, 0] },
  { type: 'LINE', layer: 'NEVIDLJIVE', p1: [0, 10], p2: [40, 10] },
  { type: 'LINE', layer: 'OSE', p1: [20, -5], p2: [20, 25] },
  { type: 'LINE', layer: 'VIDLJIVE', color: 3, linetype: 'CENTER', p1: [0, -10], p2: [40, -10] },
  { type: 'LINE', layer: 'ISKLJUCEN', p1: [0, -20], p2: [40, -20] },
  { type: 'LINE', layer: 'ZAMRZNUT', p1: [0, -30], p2: [40, -30] },
  { type: 'CIRCLE', layer: 'VIDLJIVE', krug: [20, 10, 5] },
  { type: 'ARC', layer: 'VIDLJIVE', krug: [60, 0, 10], uglovi: [0, 90] },
  { type: 'ARC', layer: 'VIDLJIVE', krug: [140, 0, 10], uglovi: [90, 180] },     // MIRROR oko x = 100
  { type: 'ARC', layer: 'VIDLJIVE', krug: [60, 20, 10], uglovi: [90, 180] },     // OCS (-60,20) 0-90, ekstruzija -Z
  { type: 'CIRCLE', layer: 'OSE', krug: [20, 40, 3] },                            // OCS (-20,40), ekstruzija -Z
  { type: 'LWPOLYLINE', layer: 'VIDLJIVE', closed: true,
    temena: [{ x: 0, y: 30 }, { x: 30, y: 30, bulge: 1 }, { x: 30, y: 50 }, { x: 0, y: 50 }] },
];

for (const ime of ['acad_2018.dxf', 'acad_R12.dxf']) {
  test(`AutoCAD 2025 ${ime}: 12 objekata u WCS, sa bojom i tipom linije gde su upisani`, () => {
    const d = ucitaj(ime);
    assert.deepEqual(d.entities.map(opis), OCEKIVANO);
    assert.deepEqual(d.upozorenja, []);
  });

  test(`AutoCAD 2025 ${ime}: tabela slojeva (boja, tip linije, iskljucen, zamrznut)`, () => {
    const L = ucitaj(ime).layers;
    assert.deepEqual(Object.keys(L), ['0', 'ISKLJUCEN', 'ZAMRZNUT', 'OSE', 'NEVIDLJIVE', 'VIDLJIVE']);
    assert.deepEqual(L.OSE, { name: 'OSE', color: 1, linetype: 'CENTER', lineweight: 25 });
    assert.deepEqual(L.NEVIDLJIVE, { name: 'NEVIDLJIVE', color: 8, linetype: 'HIDDEN', lineweight: 25 });
    assert.deepEqual(L.VIDLJIVE, { name: 'VIDLJIVE', color: 7, linetype: 'CONTINUOUS', lineweight: 25 });
    assert.equal(L.ISKLJUCEN.color, 5);            // AutoCAD pise -5
    assert.equal(L.ISKLJUCEN.iskljucen, true);
    assert.equal(L.ZAMRZNUT.zamrznut, true);
    assert.equal(L.VIDLJIVE.iskljucen, undefined);
    assert.equal(L.VIDLJIVE.zamrznut, undefined);
  });

  test(`AutoCAD 2025 ${ime}: tabela tipova linija (obrazac crta/razmak)`, () => {
    const T = ucitaj(ime).ltypes;
    assert.deepEqual(Object.keys(T), ['CONTINUOUS', 'CENTER', 'HIDDEN']);   // bez BYBLOCK/BYLAYER
    assert.deepEqual(T.CONTINUOUS.obrazac, []);
    assert.equal(T.CENTER.obrazac.length, 4);
    assert.deepEqual(T.CENTER.obrazac.map(Math.sign), [1, -1, 1, -1]);       // crta, razmak, tacka, razmak
    assert.ok(Math.abs(T.CENTER.obrazac[0] - 31.75) < 1e-9);
    assert.equal(T.HIDDEN.obrazac.length, 2);
    assert.match(T.HIDDEN.opis, /^Hidden/);
  });
}

test('2018 i R12 iz istog crteza daju isti dokument', () => {
  const a = ucitaj('acad_2018.dxf'), b = ucitaj('acad_R12.dxf');
  assert.deepEqual(a.entities.map(opis), b.entities.map(opis));
  assert.deepEqual(a.layers, b.layers);
  assert.deepEqual(a.ltypes, b.ltypes);
});

test('OCS: luk preko 0 stepeni i polilinija sa ekstruzijom 0,0,-1 se prevode u WCS', () => {
  const d = DXF.parseDxfDoc(ENT(
    [[0, 'ARC'], [8, 'A'], [10, 5], [20, 1], [40, 2], [210, 0], [220, 0], [230, -1], [50, 170], [51, 200]],
    [[0, 'LWPOLYLINE'], [8, 'A'], [90, 2], [70, 0], [10, 1], [20, 2], [42, 0.5], [10, 4], [20, 2], [210, 0], [220, 0], [230, -1]],
    [[0, 'LINE'], [8, 'A'], [10, 1], [20, 1], [11, 3], [21, 1], [210, 0], [220, 0], [230, -1]],
  ));
  const [luk, pl, ln] = d.entities;
  assert.deepEqual([luk.center.x, luk.center.y], [-5, 1]);
  assert.deepEqual([stepeni(luk.startAngle), stepeni(luk.endAngle)], [340, 10]);   // OCS 170-200 -> WCS 340-10
  assert.deepEqual(pl.vertices, [{ x: -1, y: 2, bulge: -0.5 }, { x: -4, y: 2 }]);  // bulge menja znak
  assert.deepEqual([ln.p1, ln.p2], [{ x: 1, y: 1 }, { x: 3, y: 1 }]);              // LINE je vec u WCS
  assert.equal(luk.ocs, undefined);
});

test('kosa ekstruzija, papirni prostor i 3D mreza se preskacu uz upozorenje', () => {
  const d = DXF.parseDxfDoc(ENT(
    [[0, 'CIRCLE'], [8, 'A'], [10, 0], [20, 0], [40, 1], [210, 0.6], [220, 0], [230, 0.8]],
    [[0, 'LINE'], [8, 'NASLOV'], [67, 1], [10, 0], [20, 0], [11, 1], [21, 0]],
    [[0, 'POLYLINE'], [8, 'M'], [66, 1], [10, 0], [20, 0], [70, 16],
      [0, 'VERTEX'], [8, 'M'], [10, 1], [20, 1], [0, 'SEQEND']],
    [[0, 'LINE'], [8, 'A'], [10, 0], [20, 0], [11, 2], [21, 0]],
  ));
  assert.deepEqual(d.entities.map((e) => e.type), ['LINE']);
  assert.equal(d.upozorenja.length, 3);
  assert.match(d.upozorenja[0], /CIRCLE.*ekstruzija/);
  assert.match(d.upozorenja[1], /papirni prostor/);
  assert.match(d.upozorenja[2], /3D mreza/);
});

test('R12 POLYLINE: tacka zaglavlja nije teme, sloj temena ne menja sloj polilinije', () => {
  const d = DXF.parseDxfDoc(ENT(
    [[0, 'POLYLINE'], [8, 'K'], [66, 1], [10, 0], [20, 0], [70, 1],
      [0, 'VERTEX'], [8, 'X'], [10, 1], [20, 1],
      [0, 'VERTEX'], [8, 'X'], [10, 5], [20, 1], [42, -1],
      [0, 'VERTEX'], [8, 'X'], [10, 5], [20, 4],
      [0, 'SEQEND'], [8, 'K']],
    [[0, 'LINE'], [8, 'K'], [10, 0], [20, 0], [11, 1], [21, 0]],
  ));
  assert.equal(d.entities.length, 2);
  const [pl] = d.entities;
  assert.deepEqual(pl, { type: 'LWPOLYLINE', vertices: [{ x: 1, y: 1 }, { x: 5, y: 1, bulge: -1 }, { x: 5, y: 4 }],
    closed: true, layer: 'K', id: pl.id });
  assert.deepEqual(Object.keys(d.layers), ['0', 'K']);   // sloj bez tabele dobija podrazumevani stil
});

test('nas pisac -> citac: slojevi i tip CENTER se vracaju isti', () => {
  const doc = {
    layers: {
      '0': { name: '0', color: 7, linetype: 'CONTINUOUS', lineweight: 25 },
      VIDLJIVE: { name: 'VIDLJIVE', color: 7, linetype: 'CONTINUOUS', lineweight: 25 },
      OSE: { name: 'OSE', color: 1, linetype: 'CENTER', lineweight: 25 },
    },
    entities: [
      { type: 'LINE', layer: 'VIDLJIVE', p1: { x: 0, y: 0 }, p2: { x: 10, y: 0 } },
      { type: 'LINE', layer: 'OSE', p1: { x: 5, y: -2 }, p2: { x: 5, y: 2 } },
    ],
  };
  const d = DXF.parseDxfDoc(DXF.entitiesToDxf(doc));
  assert.deepEqual(d.layers, doc.layers);
  assert.deepEqual(d.ltypes.CENTER.obrazac, DXF.TIPOVI_LINIJA.CENTER.obrazac);
  assert.equal(d.entities.length, 2);
  assert.equal(d.entities[0].color, undefined);   // nas pisac ne upisuje boju entiteta (BYLAYER)
});
