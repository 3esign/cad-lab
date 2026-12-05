'use strict';
// F25: nativni studentski .dwg "iz AutoCAD Edu sale" (predaja/dwg-student.js). Geometcija ne ulazi
// kao DXF import nego kao _.LINE komande preko profesorovog praznog lista (blok ZAGLAVLJE), a .dwg
// nastaje SAVEAS 2018 — pa isti .dwg ide kroz F24 .dwg putanju (accoreconsole OPEN+DXFOUT -> proveriDxf).
// Testovi ne zovu pravi AutoCAD: pokreni se zamenjuje stub-om (pravi .dwg fajl / fiksura DXF).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const DS = require('../predaja/dwg-student');
const DWG = require('../predaja/dwg');
const A = require('../predaja/acad');
const DXF = require('../core/dxf');
const C = require('../predaja/cadpack');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');

const INDEKS = '2024/0123';
const RADNI = path.join(__dirname, '..', 'artifacts', 'f25-dwg-student-test');
const FIXTURA = path.join(__dirname, 'acad2025', 'v01_tacno_R12.dxf');

test('segmentiZaVezbu: V01 za 2024/0123 = 12 linija, raspored metode E, sloj VIDLJIVE', () => {
  const seg = DS.segmentiZaVezbu('V01', INDEKS);
  assert.equal(seg.length, 12);
  assert.ok(seg.every((s) => s.layer === 'VIDLJIVE'));
  const v = VEZBE.find((x) => x.id === 'V01');
  const T = P.triProjekcije(P.teloZa(v, P.parametriZa(v, INDEKS)));
  assert.deepEqual(seg.slice(0, 4).map((s) => [s.p1, s.p2]), T.pogledi.nacrt.vidljive.map((s) => [{ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 }]), 'nacrt = pogled sa rasporedom (0,0)');
  // nacrt ima donji levi ugao (0,0); bokocrt je desno od nacrta; tlocrt ispod nacrta
  assert.deepEqual(seg[0].p1, { x: 0, y: 0 });
  assert.ok(T.raspored.bokocrt.x > T.raspored.nacrt.x + T.pogledi.nacrt.sirina, 'bokocrt desno od nacrta');
  assert.ok(T.raspored.tlocrt.y < 0, 'tlocrt ispod nacrta');
  assert.ok(seg.some((s) => Math.min(s.p1.y, s.p2.y) < 0), 'postoje segmenti ispod y=0 (tlocrt)');
  assert.ok(seg.some((s) => Math.min(s.p1.x, s.p2.x) >= T.raspored.bokocrt.x), 'postoje segmenti bokocrta');
  assert.throws(() => DS.segmentiZaVezbu('V99', INDEKS), /nepoznata vezba/);
});

test('prazanListDxf: sablon bez geometrije ima blok ZAGLAVLJE sa ATTDEF i INSERT sa ATTRIB INDEKS/VEZBA', () => {
  const dxf = DS.prazanListDxf('V01', INDEKS, 'Proba Student F25');
  assert.ok(dxf.includes('ZAGLAVLJE'), 'blok ZAGLAVLJE u BLOCKS');
  assert.ok(dxf.includes('ATTDEF'), 'ATTDEF polja u bloku');
  const entSec = dxf.split('ENTITIES')[1] || '';
  assert.ok(entSec.includes('INSERT') && entSec.includes('ATTRIB'), 'INSERT ZAGLAVLJE sa ATTRIB u ENTITIES');
  assert.ok(entSec.includes(INDEKS) && entSec.includes('V01') && entSec.includes('Proba Student F25'), 'vrednosti atributa u listu');
  // bez geometrije crteza: u ENTITIES nema LINE (okvir bloka je u BLOCKS sekciji)
  assert.ok(!/\nLINE\n/.test(entSec), 'prazan list nema LINE u ENTITIES');
});

test('skriptaZaStudentskiDwg: OPEN list, CLAYER po sloju, _.LINE za svaki segment, upis IME, SAVEAS 2018', () => {
  const seg = DS.segmentiZaVezbu('V01', INDEKS);
  const s = DS.skriptaZaStudentskiDwg({ listDxf: 'D:\\list.dxf', dwgIzlaz: 'D:\\out\\v01.dwg', segmenti: seg, ime: 'Proba Student F25' });
  const liniija = s.match(/\(command "_\.LINE"/g) || [];
  assert.equal(liniija.length, seg.length, 'jedna _.LINE po segmentu');
  assert.ok(s.includes('(command "_.OPEN" "D:/list.dxf")'));
  assert.ok(s.includes('(setvar "CLAYER" "VIDLJIVE")'));
  assert.ok(s.includes('(command "_.LINE" "0,0" "0,25" "")'), s.slice(0, 400));
  assert.ok(s.includes('(upis-ime "Proba Student F25")'));
  assert.ok(s.includes('(command "_.SAVEAS" "2018" "D:/out/v01.dwg")'), 'SAVEAS 2018 — .dwg nastaje u AutoCAD-u');
  assert.ok(s.trim().endsWith('_.QUIT _Y'));
  // svaka forma u .scr mora imati balansirane zagrade (stringovi ignorisani) — inace AutoLISP stane na read gresci
  let dubina = 0, navodnik = false, i = 0;
  for (const ch of s) {
    if (navodnik) { if (ch === '"') navodnik = false; continue; }
    if (ch === '"') { navodnik = true; continue; }
    if (ch === '(') dubina++;
    if (ch === ')') { dubina--; assert.ok(dubina >= 0, 'visak ) na indeksu ' + i); }
    i++;
  }
  assert.equal(dubina, 0, 'balansirane zagrade u .scr (dubina na kraju: ' + dubina + ')');
  assert.ok(!navodnik, 'svi stringovi zatvoreni');
});

test('napraviStudentskiDwg: stub AutoCAD pravi .dwg iz .scr (SAVEAS cilj), vraca segmente i log', () => {
  fs.rmSync(RADNI, { recursive: true, force: true });
  fs.mkdirSync(RADNI, { recursive: true });
  const izlaz = path.join(RADNI, 'v01_student.dwg');
  const fakeExe = path.join(RADNI, 'accoreconsole.exe');
  fs.writeFileSync(fakeExe, 'MZ');
  const stub = (cmd, args) => {
    const scr = fs.readFileSync(args[args.indexOf('/s') + 1], 'utf8');
    const m = scr.match(/\(command "_\.SAVEAS" "2018" "([^"]+)"\)/);
    assert.ok(m, 'skripta ima SAVEAS 2018');
    fs.writeFileSync(m[1].replace(/\//g, path.sep), Buffer.concat([Buffer.from('MZ'), Buffer.alloc(512, 65)]));
    return 'REZ otvoren list\nREZ nacrtano linija: 12\nREZ sacuvan dwg ' + m[1];
  };
  const r = DS.napraviStudentskiDwg({ vezba: 'V01', indeks: INDEKS, ime: 'Proba Student F25', izlaz, radniFolder: RADNI, accoreconsole: fakeExe, pokreni: stub });
  assert.ok(fs.existsSync(r.dwgPutanja));
  assert.equal(r.segmenti.length, 12);
  assert.ok(fs.existsSync(r.listPutanja) && fs.existsSync(r.scrPutanja));
  assert.ok(r.log.includes('REZ sacuvan dwg'));
  // kad AutoCAD ne napravi .dwg -> jasan pad
  assert.throws(() => DS.napraviStudentskiDwg({ vezba: 'V01', indeks: INDEKS, izlaz: path.join(RADNI, 'nema.dwg'), radniFolder: RADNI, accoreconsole: fakeExe, pokreni: () => 'nista' }), /nije napravio \.dwg/);
});

test('F25 kraj-do-kraja (stub AutoCAD): nativni .dwg kroz .dwg putanju = ocena 100, izvor dwg, atributi citljivi', () => {
  fs.rmSync(RADNI, { recursive: true, force: true });
  fs.mkdirSync(RADNI, { recursive: true });
  const izlaz = path.join(RADNI, 'v01_student.dwg');
  const fakeExe = path.join(RADNI, 'accoreconsole.exe');
  fs.writeFileSync(fakeExe, 'MZ');
  // "student" crta u AutoCAD-u -> .dwg
  DS.napraviStudentskiDwg({
    vezba: 'V01', indeks: INDEKS, ime: 'Proba Student F25', izlaz, radniFolder: RADNI, accoreconsole: fakeExe,
    pokreni: (cmd, args) => {
      const scr = fs.readFileSync(args[args.indexOf('/s') + 1], 'utf8');
      const m = scr.match(/\(command "_\.SAVEAS" "2018" "([^"]+)"\)/);
      fs.writeFileSync(m[1].replace(/\//g, path.sep), Buffer.concat([Buffer.from('MZ'), Buffer.alloc(512, 65)]));
      return 'REZ ok';
    },
  });
  // profesor proverava .dwg: konverzija stub-om na pravi AutoCAD DXF fiksuru (ocena 100), pa proveriDxf
  const stubKonverzija = (cmd, args) => {
    const scr = fs.readFileSync(args[args.indexOf('/s') + 1], 'utf8');
    const m = scr.match(/\(dwg2dxf "([^"]+)" "([^"]+)"\)/);
    fs.writeFileSync(m[2], fs.readFileSync(FIXTURA, 'utf8'));
    return 'REZ dxfout ' + m[2];
  };
  const r = DWG.proveriDwg(izlaz, { accoreconsole: fakeExe, pokreni: stubKonverzija, radniFolder: RADNI });
  assert.equal(r.izvor, 'dwg');
  assert.equal(r.ispravan, true);
  assert.equal(r.ocena.poeni, 100);
  assert.equal(r.indeks, INDEKS);
  assert.equal(r.vezba, 'V01');
});

test('segmentiZaVezbu kao pravi DXF (bez AutoCAD-a) = ocena 100 sa zaglavljem — isto sto ce nativni .dwg nositi', () => {
  const seg = DS.segmentiZaVezbu('V01', INDEKS);
  const ent = seg.map((s) => ({ type: 'LINE', layer: s.layer, p1: s.p1, p2: s.p2 }));
  const dxf = DXF.entitiesToDxf({ entities: ent, layers: DS.SLOJEVI_LIST, zaglavlje: C.zaglavljePaketa(INDEKS, 'V01', 'Proba Student F25') });
  const r = A.proveriDxf(dxf, { ime: 'v01_student.dwg.dxf' });
  assert.equal(r.ispravan, true);
  assert.equal(r.ocena.poeni, 100);
  assert.equal(r.indeks, INDEKS, 'indeks se cita iz ATTRIB INDEKS zaglavlja');
  assert.equal(r.vezba, 'V01', 'vezba se cita iz ATTRIB VEZBA zaglavlja');
  assert.deepEqual(r.greske, []);
});
