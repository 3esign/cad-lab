'use strict';
// F30: .dwt sablon prave sale (headless deo) — predaja/dwt-sablon.js (skriptaZaDwt/skriptaZaNoviIzSablona/
// napraviDwtSablon/napraviDwgIzSablona/uporediPoreklo) + tools/dwt-sablon.js. Sablon se pravi preko
// accoreconsole (OPEN baza + setvar CENTEREXE/LOGFILEON + SAVEAS "2018" .dwt), novi .dwg iz sablona
// (OPEN .dwt + SAVEAS), a poreklo (TDCREATE/FINGERPRINTGUID/LOGFILEON) se poredi uporedo preko
// predaja/dwg.js. Testovi ne zovu pravi AutoCAD: pokreni se zamenjuje stub-om (isti obrazac kao f28/f29).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');

const S = require('../predaja/dwt-sablon');

// svoj folder (ne dijeljeni): node --test vrti fajlove paralelno, deljen folder bi bio trka
const RADNI = path.join(__dirname, '..', 'artifacts', 'dwt-sablon-test');

function pripremi() {
  fs.rmSync(RADNI, { recursive: true, force: true });
  fs.mkdirSync(RADNI, { recursive: true });
  const fakeExe = path.join(RADNI, 'accoreconsole.exe');
  fs.writeFileSync(fakeExe, 'MZ');
  const baza = path.join(RADNI, 'baza.dwg');
  fs.writeFileSync(baza, 'MZ' + 'x'.repeat(200));
  return { fakeExe, baza };
}

// stub "accoreconsole" za pravljenje fajlova: cita .scr iz args, nadje SAVEAS cilj i napise fajl (>100 B)
function stubPokreniPiseFajl() {
  return (cmd, args) => {
    const scr = args[args.indexOf('/s') + 1];
    const tekst = fs.readFileSync(scr, 'utf8');
    const m = tekst.match(/\(command "_\.SAVEAS" "2018" "([^"]+)"\)/);
    assert.ok(m, 'skripta ima SAVEAS 2018 sa ciljem');
    fs.writeFileSync(m[1], 'MZ' + 'y'.repeat(500));
    return 'REZ saveas';
  };
}

// stub za citanje varijabli (kao f29): nadje (open "..." "w") i upise IME=vrednost redove iz .scr-a
function stubPokreniVar(vrednosti) {
  return (cmd, args) => {
    const scr = args[args.indexOf('/s') + 1];
    const tekst = fs.readFileSync(scr, 'utf8');
    const m = tekst.match(/\(open "([^"]+)" "w"\)/);
    assert.ok(m, 'skripta otvara txt fajl');
    const redovi = [];
    for (const w of tekst.matchAll(/\(write-line \(strcat "(\w+)="/g)) redovi.push(w[1] + '=' + (vrednosti[w[1]] !== undefined ? vrednosti[w[1]] : ''));
    fs.writeFileSync(m[1], redovi.join('\n') + '\n');
    return 'REZ var citane';
  };
}

test('skriptaZaDwt: OPEN baza, setvar podrazumevane varijable sale (CENTEREXE 3.5, LOGFILEON 1), SAVEAS "2018" privremeni .dwg (ne .dwt — accoreconsole na .dwt ceka dijalog), QUIT; custom var se merge-uje', () => {
  const s = S.skriptaZaDwt('C:/sala/baza.dwg', 'C:/sala/sala.privremeni.dwg', { DIMZIN: '8' });
  assert.ok(s.includes('(command "_.OPEN" "C:/sala/baza.dwg")'));
  assert.ok(s.includes('(setvar "CENTEREXE" 3.5)'));
  assert.ok(s.includes('(setvar "LOGFILEON" 1)'));
  assert.ok(s.includes('(setvar "DIMZIN" 8)'));
  assert.ok(s.includes('(command "_.SAVEAS" "2018" "C:/sala/sala.privremeni.dwg")'));
  assert.ok(!s.includes('sala.dwt")'), 'skripta ne cuva direktno na .dwt (ETIMEDOUT dokaz)');
  assert.ok(s.trim().endsWith('_.QUIT _Y'));
  assert.ok(!s.includes(':\\'), 'putanje sa kosim crticama napred (nema C:\\ u .scr)');
  // podrazumevane varijable ostaju kad se ne proslede
  const s2 = S.skriptaZaDwt('C:/b.dwg', 'C:/s.privremeni.dwg');
  assert.ok(s2.includes('(setvar "CENTEREXE" 3.5)') && s2.includes('(setvar "LOGFILEON" 1)'));
});

test('skriptaZaNoviIzSablona: OPEN .dwt + SAVEAS "2018" novi.dwg + QUIT, kose crtice', () => {
  const s = S.skriptaZaNoviIzSablona('C:/sala/sala.dwt', 'C:/student/novi.dwg');
  assert.ok(s.includes('(command "_.OPEN" "C:/sala/sala.dwt")'));
  assert.ok(s.includes('(command "_.SAVEAS" "2018" "C:/student/novi.dwg")'));
  assert.ok(s.trim().endsWith('_.QUIT _Y'));
  assert.ok(!s.includes(':\\'), 'putanje sa kosim crticama napred');
});

test('napraviDwtSablon: stub koji pise SAVEAS cilj -> .dwt postoji, vraca putanje i varPostavke; baca kad fajl nije napravljen; baca kad nema baze', () => {
  const { fakeExe, baza } = pripremi();
  const izlaz = path.join(RADNI, 'sala.dwt');
  const r = S.napraviDwtSablon({ baza, izlaz, radniFolder: RADNI, accoreconsole: fakeExe, pokreni: stubPokreniPiseFajl() });
  assert.equal(r.dwtPutanja, izlaz);
  assert.ok(fs.existsSync(izlaz) && fs.statSync(izlaz).size > 100);
  assert.ok(fs.existsSync(r.scrPutanja));
  // .dwt je kopija privremenog .dwg (SAVEAS na .dwt hanga u accoreconsole)
  assert.ok(fs.existsSync(r.privremeniDwg));
  assert.equal(fs.readFileSync(izlaz, 'utf8'), fs.readFileSync(r.privremeniDwg, 'utf8'));
  assert.equal(r.varPostavke.CENTEREXE, '3.5');
  assert.equal(r.varPostavke.LOGFILEON, '1');
  // bez fajla -> baca (nema tihog preskakanja)
  assert.throws(() => S.napraviDwtSablon({ baza, izlaz: path.join(RADNI, 'nema.dwt'), radniFolder: RADNI, accoreconsole: fakeExe, pokreni: () => 'nic' }), /nije napravio privremeni/);
  // bez baze -> baca
  assert.throws(() => S.napraviDwtSablon({ baza: path.join(RADNI, 'nema-baze.dwg'), izlaz, radniFolder: RADNI, accoreconsole: fakeExe, pokreni: stubPokreniPiseFajl() }), /nema baznog fajla/);
});

test('napraviDwgIzSablona: stub -> novi .dwg postoji; bez sablona baca; bez fajla baca', () => {
  const { fakeExe, baza } = pripremi();
  const sablon = path.join(RADNI, 'sala.dwt');
  fs.writeFileSync(sablon, 'MZ' + 'z'.repeat(200));
  const novi = path.join(RADNI, 'novi.dwg');
  const r = S.napraviDwgIzSablona({ sablon, izlaz: novi, radniFolder: RADNI, accoreconsole: fakeExe, pokreni: stubPokreniPiseFajl() });
  assert.equal(r.dwgPutanja, novi);
  assert.ok(fs.existsSync(novi));
  assert.throws(() => S.napraviDwgIzSablona({ sablon: path.join(RADNI, 'nema.dwt'), izlaz: novi, radniFolder: RADNI, accoreconsole: fakeExe, pokreni: stubPokreniPiseFajl() }), /nema sablona/);
  assert.throws(() => S.napraviDwgIzSablona({ sablon, izlaz: path.join(RADNI, 'nema2.dwg'), radniFolder: RADNI, accoreconsole: fakeExe, pokreni: () => 'nic' }), /nije napravio \.dwg/);
});

test('uporediPoreklo: isti FINGERPRINTGUID -> true + opis; razliciti -> false; FP nil (headless granica F28a) -> null uz napomenu o F28b; TDCREATE datum mapiran; neuspeh citanja ne baca', () => {
  const { fakeExe } = pripremi();
  const sablon = path.join(RADNI, 'sala.dwt');
  const novi = path.join(RADNI, 'novi.dwg');
  fs.writeFileSync(sablon, 'MZ'); fs.writeFileSync(novi, 'MZ');

  const varStub = (fp) => stubPokreniVar({ FINGERPRINTGUID: fp, LOGFILEON: '1', TDCREATE: '2461379.1875' });
  // accoreconsole poziva se dva puta (sablon pa novi) — stub vraca vrednosti po redu poziva
  let poziv = 0;
  const sekvenca = [varStub('{SALE-1}'), varStub('{SALE-1}')];
  const u1 = S.uporediPoreklo(sablon, novi, { accoreconsole: fakeExe, radniFolder: RADNI, pokreni: (c, a) => sekvenca[poziv++](c, a) });
  assert.equal(u1.istoFingerprint, true);
  assert.match(u1.napomena, /isti FINGERPRINTGUID/);
  assert.equal(u1.sablon.fingerprint, '{SALE-1}');
  assert.equal(u1.sablon.datum, '2026-12-04');
  assert.equal(u1.sablon.logfileon, '1');
  assert.ok(u1.sablon.opis.includes('FP {SALE-1}'));

  poziv = 0;
  const sekvenca2 = [varStub('{SALE-1}'), varStub('{DRUGI}')];
  const u2 = S.uporediPoreklo(sablon, novi, { accoreconsole: fakeExe, radniFolder: RADNI, pokreni: (c, a) => sekvenca2[poziv++](c, a) });
  assert.equal(u2.istoFingerprint, false);
  assert.match(u2.napomena, /razliciti FINGERPRINTGUID/);

  poziv = 0;
  const sekvenca3 = [varStub('{SALE-1}'), varStub('nil')];
  const u3 = S.uporediPoreklo(sablon, novi, { accoreconsole: fakeExe, radniFolder: RADNI, pokreni: (c, a) => sekvenca3[poziv++](c, a) });
  assert.equal(u3.istoFingerprint, null);
  assert.equal(u3.novi.fingerprint, 'nil');
  assert.match(u3.napomena, /F28b/);

  // neuspeh (nema accoreconsole-a): ne baca, greske u polju, opis "nije provereno"
  const u4 = S.uporediPoreklo(sablon, novi, { accoreconsole: path.join(RADNI, 'nema.exe'), radniFolder: RADNI });
  assert.equal(u4.istoFingerprint, null);
  assert.ok(u4.sablon.greske.length > 0);
  assert.equal(u4.sablon.opis, 'nije provereno');
});

test('zicanje: tools/dwt-sablon.js zove napraviDwtSablon/napraviDwgIzSablona/uporediPoreklo; f30 test je u npm test', () => {
  const alat = fs.readFileSync(path.join(__dirname, '..', 'tools', 'dwt-sablon.js'), 'utf8');
  assert.ok(alat.includes('S.napraviDwtSablon('), 'CLI pravi sablon');
  assert.ok(alat.includes('S.napraviDwgIzSablona('), 'CLI pravi novi dwg iz sablona');
  assert.ok(alat.includes('S.uporediPoreklo('), 'CLI poredi poreklo uporedo');
  assert.ok(alat.includes('--samo-uporedi'), 'CLI ima --samo-uporedi');
  const modul = fs.readFileSync(path.join(__dirname, '..', 'predaja', 'dwt-sablon.js'), 'utf8');
  assert.ok(modul.includes('module.exports'), 'modul eksportuje API');
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.ok(pkg.scripts.test.includes('tests/f30-dwt-sablon.test.js'), 'f30 test je u npm test');
});
