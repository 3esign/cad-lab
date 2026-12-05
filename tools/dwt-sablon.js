#!/usr/bin/env node
'use strict';

// F30: .dwt sablon prave sale (headless deo, accoreconsole) i poreklo uporedo kroz izvestaj.
//   node tools/dwt-sablon.js --baza <bazni.dwg> --izlaz <sala.dwt> [--radni folder]
//                            [--novi <novi.dwg>] [--proveri-novi] [--samo-uporedi <sablon.dwt> <novi.dwg>]
// Pravi .dwt iz baznog .dwg (OPEN + setvar CENTEREXE 3.5 / LOGFILEON 1 + SAVEAS "2018" .dwt),
// opcionalno novi .dwg iz sablona (OPEN .dwt + SAVEAS 2018), pa uporedi TDCREATE/FINGERPRINTGUID/
// LOGFILEON sablona i novog .dwg uporedo (preko predaja/dwg.js proveriPorekloDwg).
// --proveri-novi jos oceni novi .dwg kroz .dwg putanju (OPEN+DXFOUT pa proveriDxf) — dokaz da
// sablon nosi blok ZAGLAVLJE i da ocena iz fajla napravljenog iz sablona ostaje 100.
const fs = require('fs'), path = require('path');

const S = require('../predaja/dwt-sablon');
const DWG = require('../predaja/dwg');

const arg = process.argv.slice(2);
const opt = (ime) => { const i = arg.indexOf(ime); return i >= 0 ? arg.splice(i, 2)[1] : null; };
const zastava = (ime) => { const i = arg.indexOf(ime); if (i >= 0) { arg.splice(i, 1); return true; } return false; };

const baza = opt('--baza'), izlaz = opt('--izlaz'), novi = opt('--novi'), radni = opt('--radni');
const samoUporedi = zastava('--samo-uporedi');
const proveriNovi = zastava('--proveri-novi');
const dwgRadni = opt('--dwg-radni');
if (arg.length) {
  console.error('upotreba: node tools/dwt-sablon.js --baza <dwg> --izlaz <dwt> [--radni folder] [--novi <dwg>] [--proveri-novi] | --samo-uporedi <sablon.dwt> <novi.dwg>');
  process.exit(2);
}

if (samoUporedi) {
  const sablon = arg[0], noviFajl = arg[1];
  if (!sablon || !noviFajl || arg.length > 2) { console.error('--samo-uporedi treba <sablon.dwt> <novi.dwg>'); process.exit(2); }
  const u = S.uporediPoreklo(path.resolve(sablon), path.resolve(noviFajl), { radniFolder: dwgRadni || path.join(process.cwd(), 'artifacts', 'dwt-uporedi') });
  console.log('poreklo uporedo (F30):');
  console.log('  sablon: ' + u.sablon.opis + '  [' + u.sablon.datum || '?' + ']');
  console.log('  novi:   ' + u.novi.opis + '  [' + (u.novi.datum || '?') + ']');
  console.log('  istoFingerprint: ' + u.istoFingerprint + ' — ' + u.napomena);
  for (const g of [...u.sablon.greske, ...u.novi.greske]) console.log('  GRESKA: ' + g);
  process.exit(0);
}

if (!baza || !izlaz) {
  console.error('upotreba: node tools/dwt-sablon.js --baza <dwg> --izlaz <dwt> [--radni folder] [--novi <dwg>] [--proveri-novi]');
  process.exit(2);
}

const r = S.napraviDwtSablon({ baza: path.resolve(baza), izlaz: path.resolve(izlaz), radniFolder: radni && path.resolve(radni) });
console.log('sablon sale: ' + r.dwtPutanja + ' (' + fs.statSync(r.dwtPutanja).size + ' B, var: ' + Object.entries(r.varPostavke).map(([k, v]) => k + '=' + v).join(' ') + ')');
console.log('  scr: ' + r.scrPutanja);

if (novi) {
  const n = S.napraviDwgIzSablona({ sablon: r.dwtPutanja, izlaz: path.resolve(novi), radniFolder: (radni && path.resolve(radni)) || undefined });
  console.log('novi .dwg iz sablona: ' + n.dwgPutanja + ' (' + fs.statSync(n.dwgPutanja).size + ' B)');
  const u = S.uporediPoreklo(r.dwtPutanja, n.dwgPutanja, { radniFolder: dwgRadni || path.join(path.dirname(n.dwgPutanja), 'radni-uporedi') });
  console.log('poreklo uporedo (F30):');
  console.log('  sablon: ' + u.sablon.opis + '  [datum ' + (u.sablon.datum || '?') + ']');
  console.log('  novi:   ' + u.novi.opis + '  [datum ' + (u.novi.datum || '?') + ']');
  console.log('  istoFingerprint: ' + u.istoFingerprint + ' — ' + u.napomena);
  for (const g of [...u.sablon.greske, ...u.novi.greske]) console.log('  GRESKA: ' + g);
  if (proveriNovi) {
    const p = DWG.proveriDwg(n.dwgPutanja, { radniFolder: dwgRadni || path.join(path.dirname(n.dwgPutanja), 'radni-proveri') });
    console.log('proveri novi .dwg (.dwg putanja): ispravan=' + p.ispravan + ' ocena=' + (p.ocena ? p.ocena.poeni : '-') + ' indeks=' + p.indeks + ' vezba=' + p.vezba + ' izvor=' + p.izvor);
    for (const g of p.greske || []) console.log('  GRESKA: ' + g);
    for (const up of p.upozorenja || []) console.log('  upozorenje: ' + up);
    process.exit(p.ispravan ? 0 : 1);
  }
}
