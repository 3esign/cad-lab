'use strict';
// F28: citanje sistemskih promenljivih iz .dwg (FINGERPRINTGUID / LOGFILEON / TDCREATE — vrednosti koje
// .dwt sablon sale ostavi u .dwg) preko AutoCAD accoreconsole-a: predaja/dwg.js
// skriptaZaVar / citajVarDwg / proveriPorekloDwg. Testovi ne zovu pravi AutoCAD: pokreni se zamenjuje
// stub-om koji "cita" varijable tako sto upise "IME=vrednost" redove u txt fajl koji skripta otvara.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const DWG = require('../predaja/dwg');

const RADNI = path.join(__dirname, '..', 'artifacts', 'dwg-var-test');

// stub "accoreconsole": cita .scr iz args, nadje (open "..." "w") txt izlaz i upise vrednosti kao da ih je getvar vratio
function stubPokreniVar(vrednosti) {
  return (cmd, args) => {
    const scr = args[args.indexOf('/s') + 1];
    const tekst = fs.readFileSync(scr, 'utf8');
    const m = tekst.match(/\(open "([^"]+)" "w"\)/);
    assert.ok(m, 'skripta otvara txt fajl: ' + tekst);
    const redovi = [];
    for (const w of tekst.matchAll(/\(write-line \(strcat "(\w+)="/g)) redovi.push(w[1] + '=' + (vrednosti[w[1]] !== undefined ? vrednosti[w[1]] : ''));
    fs.writeFileSync(m[1], redovi.join('\n') + '\n');
    return 'REZ var citane';
  };
}

test('skriptaZaVar: OPEN dwg, open txt "w", write-line po svakoj varijabli, close, QUIT; kose crtice putanja', () => {
  const s = DWG.skriptaZaVar('D:\\Projekti\\x\\v13.dwg', ['FINGERPRINTGUID', 'LOGFILEON', 'TDCREATE'], 'C:\\tmp\\v13.var.txt');
  assert.ok(s.includes('(command "_.OPEN" "D:/Projekti/x/v13.dwg")'), s);
  assert.ok(s.includes('(setq f (open "C:/tmp/v13.var.txt" "w"))'), s);
  for (const v of ['FINGERPRINTGUID', 'LOGFILEON', 'TDCREATE']) {
    assert.ok(s.includes(`(write-line (strcat "${v}=" (vl-princ-to-string (getvar "${v}"))) f)`), v + ' u skripti');
  }
  assert.ok(s.includes('(close f)'));
  assert.ok(s.trim().endsWith('_.QUIT _Y'));
});

test('citajVarDwg: pise .var.scr, stub "cita" varijable, rezultat parsira IME=vrednost redove', () => {
  fs.rmSync(RADNI, { recursive: true, force: true });
  fs.mkdirSync(RADNI, { recursive: true });
  const fakeExe = path.join(RADNI, 'accoreconsole.exe');
  fs.writeFileSync(fakeExe, 'MZ');
  const r = DWG.citajVarDwg(path.join(RADNI, 'v13.dwg'), ['FINGERPRINTGUID', 'LOGFILEON', 'TDCREATE'], {
    accoreconsole: fakeExe,
    radniFolder: RADNI,
    pokreni: stubPokreniVar({ FINGERPRINTGUID: '{B2C3...-SALE}', LOGFILEON: '1', TDCREATE: '2461234.5678' }),
  });
  assert.ok(fs.existsSync(r.scrPutanja) && r.scrPutanja.endsWith('.var.scr'));
  assert.equal(r.var.FINGERPRINTGUID, '{B2C3...-SALE}');
  assert.equal(r.var.LOGFILEON, '1');
  assert.equal(r.var.TDCREATE, '2461234.5678');
});

test('citajVarDwg: kad AutoCAD ne napravi txt, baca jasnu gresku (bez tihog preskakanja)', () => {
  fs.rmSync(RADNI, { recursive: true, force: true });
  fs.mkdirSync(RADNI, { recursive: true });
  const fakeExe = path.join(RADNI, 'accoreconsole.exe');
  fs.writeFileSync(fakeExe, 'MZ');
  assert.throws(() => DWG.citajVarDwg(path.join(RADNI, 'v13.dwg'), ['LOGFILEON'], { accoreconsole: fakeExe, radniFolder: RADNI, pokreni: () => 'nista' }), /nije napravio/);
});

test('proveriPorekloDwg: vraca fingerprint/logfileon/tdcreate iz .dwg; kad ne uspe, greske+nulovi a ne baca', () => {
  fs.rmSync(RADNI, { recursive: true, force: true });
  fs.mkdirSync(RADNI, { recursive: true });
  const fakeExe = path.join(RADNI, 'accoreconsole.exe');
  fs.writeFileSync(fakeExe, 'MZ');
  const ok = DWG.proveriPorekloDwg(path.join(RADNI, 'v13.dwg'), {
    accoreconsole: fakeExe, radniFolder: RADNI,
    pokreni: stubPokreniVar({ FINGERPRINTGUID: '{GUID-SALE}', LOGFILEON: '1', TDCREATE: '2461234.5' }),
  });
  assert.equal(ok.fingerprint, '{GUID-SALE}');
  assert.equal(ok.logfileon, '1');
  assert.equal(ok.tdcreate, '2461234.5');
  assert.deepEqual(ok.greske, []);
  assert.equal(ok.izvor, 'dwg');
  // bez accoreconsole-a: ne baca, vec prijavljuje gresku
  const los = DWG.proveriPorekloDwg(path.join(RADNI, 'v13.dwg'), { accoreconsole: path.join(RADNI, 'nema.exe'), radniFolder: RADNI });
  assert.equal(los.fingerprint, null);
  assert.ok(los.greske.length > 0);
});
