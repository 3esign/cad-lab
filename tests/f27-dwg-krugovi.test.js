'use strict';
// F27: dwg-student za vezbe sa krugovima/lukovima i nevidljivim ivicama. V03 = nevidljive ivice
// (_.LINE na sloju NEVIDLJIVE), V13/V15 = krugovi (_.CIRCLE), V16 = rupe (_.CIRCLE) + zaobljeni uglovi
// (_.ARC "_C" centar start kraj). Dokaz bez AutoCAD-a: ista geometrija kao DXF (ono sto ce AutoCAD-ov
// SAVEAS 2018 + DXFOUT nazad dati) ide kroz proveriDxf = ocena 100; kraj-do-kraja ide kroz stub.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const DS = require('../predaja/dwg-student');
const DWG = require('../predaja/dwg');
const A = require('../predaja/acad');
const DXF = require('../core/dxf');
const C = require('../predaja/cadpack');

const INDEKS = '2024/0123';
const RADNI = path.join(__dirname, '..', 'artifacts', 'f27-dwg-krugovi-test');

/** DXF "studentskog crteza" iz geometrije tacnog resenja + zaglavlje — isto sto .dwg nosi posle DXFOUT. */
function dxfIzGeometrije(vezbaId, indeks, ime) {
  const g = DS.geometrijaZaVezbu(vezbaId, indeks);
  const ent = [
    ...g.segmenti.map((s) => ({ type: 'LINE', layer: s.layer, p1: s.p1, p2: s.p2 })),
    ...g.ose.map((s) => ({ type: 'LINE', layer: s.layer, p1: s.p1, p2: s.p2 })),
    ...g.krugovi.map((k) => ({ type: 'CIRCLE', layer: k.layer, center: { x: k.cx, y: k.cy }, r: k.r })),
    ...g.lukovi.map((l) => ({ type: 'ARC', layer: l.layer, center: { x: l.cx, y: l.cy }, r: l.r, startAngle: l.a, endAngle: l.b })),
  ];
  return { dxf: DXF.entitiesToDxf({ entities: ent, layers: DS.SLOJEVI_LIST, zaglavlje: C.zaglavljePaketa(indeks, vezbaId, ime) }), ent };
}

test('geometrijaZaVezbu: V03 ima nevidljive segmente na NEVIDLJIVE, bez krugova/lukova', () => {
  const g = DS.geometrijaZaVezbu('V03', INDEKS);
  assert.ok(g.segmenti.length > 0);
  assert.ok(g.segmenti.some((s) => s.layer === 'NEVIDLJIVE'), 'V03 ima nevidljive ivice');
  assert.ok(g.segmenti.some((s) => s.layer === 'VIDLJIVE'));
  assert.equal(g.krugovi.length, 0);
  assert.equal(g.lukovi.length, 0);
  assert.equal(g.ose.length, 0, 'V03 nema valjaka, nema osa');
  // F25 kompatibilnost: segmentiZaVezbu vraca samo segmente, isti kao geometrijaZaVezbu().segmenti
  assert.deepEqual(DS.segmentiZaVezbu('V03', INDEKS), g.segmenti);
});

test('geometrijaZaVezbu: V13 ima 1 krug u tlocrtu (raspored tlocrt y<0) i 4 ose, V16 ima 4 rupe + 4 luka', () => {
  const g13 = DS.geometrijaZaVezbu('V13', INDEKS);
  assert.equal(g13.krugovi.length, 1, 'V13: jedna rupa/valjak u tlocrtu');
  assert.equal(g13.krugovi[0].layer, 'VIDLJIVE');
  assert.ok(g13.krugovi[0].cy < 0, 'tlocrt je ispod nacrta (raspored), krug nosi offset');
  assert.ok(g13.segmenti.some((s) => s.layer === 'NEVIDLJIVE'), 'V13 ima nevidljive ivice u nacrtu/bokocrtu');
  assert.equal(g13.lukovi.length, 0);
  assert.equal(g13.ose.length, 4, 'V13: ose u nacrtu/tlocrtu(2)/bokocrtu na sloju OSE');
  assert.ok(g13.ose.every((s) => s.layer === 'OSE'));
  const g16 = DS.geometrijaZaVezbu('V16', INDEKS);
  assert.equal(g16.krugovi.length, 4, 'V16: cetiri rupe r=3');
  assert.equal(g16.lukovi.length, 4, 'V16: cetiri zaobljena ugla');
  for (const l of g16.lukovi) {
    assert.ok(typeof l.a === 'number' && typeof l.b === 'number', 'luk ima uglove a,b (radijani)');
    assert.ok(Math.abs((l.b - l.a) % (Math.PI / 2)) < 1e-9 || Math.abs(Math.abs(l.b - l.a) - Math.PI / 2) < 1e-9, 'cetvrtina kruga');
  }
  assert.throws(() => DS.geometrijaZaVezbu('V99', INDEKS), /nepoznata vezba/);
});

test('skriptaZaStudentskiDwg: _.CIRCLE i _.ARC "_C" uz CLAYER, balansirane zagrade', () => {
  const g = DS.geometrijaZaVezbu('V16', INDEKS);
  const s = DS.skriptaZaStudentskiDwg({ listDxf: 'D:\\list.dxf', dwgIzlaz: 'D:\\out\\v16.dwg', segmenti: g.segmenti, krugovi: g.krugovi, lukovi: g.lukovi, ose: g.ose, ime: 'Proba F27' });
  const krugCmd = s.match(/\(command "_\.CIRCLE"/g) || [];
  const lukCmd = s.match(/\(command "_\.ARC" "_C"/g) || [];
  assert.equal(krugCmd.length, g.krugovi.length, 'jedna _.CIRCLE po krugu');
  assert.equal(lukCmd.length, g.lukovi.length, 'jedan _.ARC "_C" po luku');
  // tacke luka = centar + r*(cos a, sin a): za ugao 0 je to (cx+r, cy); isto zaokruzivanje kao fmt u modulu
  const f = (n) => String(Math.round(n * 10000) / 10000);
  const l0 = g.lukovi.find((l) => Math.abs(l.a) < 1e-9);
  assert.ok(l0, 'postoji luk sa a=0 (desni zaobljeni ugao)');
  const start = f(l0.cx + l0.r) + ',' + f(l0.cy);
  assert.ok(s.includes('"' + start + '"'), 'start tacka luka a=0 je (cx+r, cy): ' + start);
  assert.ok(s.includes('(command "_.SAVEAS" "2018" "D:/out/v16.dwg")'));
  assert.ok(s.includes('krugova: " (itoa 4)'), s.match(/nacrtano[^\n]*/)?.[0] || '');
  // balans zagrada (stringovi ignorisani)
  let dubina = 0, navodnik = false;
  for (const ch of s) {
    if (navodnik) { if (ch === '"') navodnik = false; continue; }
    if (ch === '"') { navodnik = true; continue; }
    if (ch === '(') dubina++;
    if (ch === ')') { dubina--; assert.ok(dubina >= 0); }
  }
  assert.equal(dubina, 0, 'balansirane zagrade');
  assert.ok(!navodnik, 'stringovi zatvoreni');
});

test('dokaz ocene bez AutoCAD-a: V03 (nevidljive) i V13 (krug) kao DXF = ocena 100, zaglavlje se cita', () => {
  for (const vezba of ['V03', 'V13', 'V15', 'V16']) {
    const { dxf } = dxfIzGeometrije(vezba, INDEKS, 'Proba Student F27');
    const r = A.proveriDxf(dxf, { ime: vezba.toLowerCase() + '_student.dwg.dxf' });
    assert.equal(r.ispravan, true, vezba + ': ispravan — greske: ' + JSON.stringify(r.greske));
    assert.equal(r.ocena.poeni, 100, vezba + ': ocena 100 — ' + JSON.stringify(r.ocena));
    assert.equal(r.indeks, INDEKS, vezba + ': indeks iz ATTRIB zaglavlja');
    assert.equal(r.vezba, vezba, vezba + ': vezba iz ATTRIB zaglavlja');
  }
});

test('F27 kraj-do-kraja (stub AutoCAD): V13 nativni .dwg -> .dwg putanja (konverzija na DXF geometrije) = 100', () => {
  fs.rmSync(RADNI, { recursive: true, force: true });
  fs.mkdirSync(RADNI, { recursive: true });
  const izlaz = path.join(RADNI, 'v13_student.dwg');
  const fakeExe = path.join(RADNI, 'accoreconsole.exe');
  fs.writeFileSync(fakeExe, 'MZ');
  const stubCrtanje = (cmd, args) => {
    const scr = fs.readFileSync(args[args.indexOf('/s') + 1], 'utf8');
    assert.ok(scr.includes('_.CIRCLE'), 'skripta crta krug');
    const m = scr.match(/\(command "_\.SAVEAS" "2018" "([^"]+)"\)/);
    fs.writeFileSync(m[1].replace(/\//g, path.sep), Buffer.concat([Buffer.from('MZ'), Buffer.alloc(512, 65)]));
    return 'REZ sacuvan dwg';
  };
  const r = DS.napraviStudentskiDwg({ vezba: 'V13', indeks: INDEKS, ime: 'Proba Student F27', izlaz, radniFolder: RADNI, accoreconsole: fakeExe, pokreni: stubCrtanje });
  assert.equal(r.krugovi.length, 1);
  const { dxf } = dxfIzGeometrije('V13', INDEKS, 'Proba Student F27');
  const stubKonverzija = (cmd, args) => {
    const scr = fs.readFileSync(args[args.indexOf('/s') + 1], 'utf8');
    const m = scr.match(/\(dwg2dxf "([^"]+)" "([^"]+)"\)/);
    fs.writeFileSync(m[2], dxf);
    return 'REZ dxfout';
  };
  const p = DWG.proveriDwg(r.dwgPutanja, { accoreconsole: fakeExe, pokreni: stubKonverzija, radniFolder: RADNI });
  assert.equal(p.izvor, 'dwg');
  assert.equal(p.ispravan, true);
  assert.equal(p.ocena.poeni, 100);
  assert.equal(p.indeks, INDEKS);
  assert.equal(p.vezba, 'V13');
});
