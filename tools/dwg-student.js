#!/usr/bin/env node
'use strict';
// F25/F27: pravi nativni studentski .dwg "iz AutoCAD Edu sale" i opciono odmah oceni kroz .dwg putanju.
//   node tools/dwg-student.js --vezba V13 --indeks 2024/0123 [--ime "Ime Prezime"] --izlaz artifacts/dwg-student/v13.dwg
//                             [--radni artifacts/dwg-student/radni] [--proveri] [--dwg-radni folder]
// .dwg nastaje crtanjem u pravom AutoCAD-u (accoreconsole: OPEN prazan list, _.LINE po segmentima,
// _.CIRCLE/_.ARC po krugovima i lukovima tacnog resenja, upis IME u ZAGLAVLJE, SAVEAS 2018) —
// ne SAVEAS/DXFIN roundtrip iz naseg DXF-a (to je F24).
// --proveri pušta rezultat kroz predaja/dwg.js (accoreconsole OPEN+DXFOUT) pa proveriDxf, isto kao
// tools/cadpack-proveri.js za .dwg; ocena mora biti ista kao za .cadpack predaju iste vezbe.
const fs = require('fs'), path = require('path');
const DS = require('../predaja/dwg-student');
const DWG = require('../predaja/dwg');

const arg = process.argv.slice(2);
const opt = (ime) => { const i = arg.indexOf(ime); return i >= 0 ? arg.splice(i, 2)[1] : null; };
const vezba = opt('--vezba'), indeks = opt('--indeks'), ime = opt('--ime') || 'Proba Student F25';
const izlaz = opt('--izlaz'), radni = opt('--radni'), dwgRadni = opt('--dwg-radni');
const proveri = arg.includes('--proveri'); if (proveri) arg.splice(arg.indexOf('--proveri'), 1);
if (!vezba || !indeks || !izlaz || arg.length) {
  console.error('upotreba: node tools/dwg-student.js --vezba V01 --indeks 2024/0123 --izlaz <fajl.dwg> [--ime "Ime"] [--radni folder] [--proveri] [--dwg-radni folder]');
  process.exit(2);
}

const r = DS.napraviStudentskiDwg({ vezba, indeks, ime, izlaz: path.resolve(izlaz), radniFolder: radni && path.resolve(radni) });
console.log('studentski .dwg: ' + r.dwgPutanja + ' (' + fs.statSync(r.dwgPutanja).size + ' B, ' + r.segmenti.length + ' linija, ' + (r.krugovi || []).length + ' krugova, ' + (r.lukovi || []).length + ' lukova, vezba ' + r.vezba + ', indeks ' + r.indeks + ')');
console.log('  list: ' + r.listPutanja);
console.log('  scr:  ' + r.scrPutanja);

if (proveri) {
  const p = DWG.proveriDwg(r.dwgPutanja, { radniFolder: dwgRadni || path.join(path.dirname(r.dwgPutanja), 'radni-proveri') });
  console.log('proveri (.dwg putanja): ispravan=' + p.ispravan + ' ocena=' + (p.ocena ? p.ocena.poeni : '-') + ' indeks=' + p.indeks + ' vezba=' + p.vezba + ' izvor=' + p.izvor);
  for (const g of p.greske || []) console.log('  GRESKA: ' + g);
  for (const u of p.upozorenja || []) console.log('  upozorenje: ' + u);
  process.exit(p.ispravan ? 0 : 1);
}
