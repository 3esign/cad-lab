'use strict';
// F29: poreklo studentskog .dwg (FINGERPRINTGUID/LOGFILEON/TDCREATE iz .dwt sablona sale) u izvestaju
// cadpack-proveri — predaja/dwg.js tdcreateDatum/opisPorekla/dodajPoreklo, zicanje u tools/cadpack-proveri.js
// (tabela/CSV/HTML/--json, --bez-porekla). Poreklo je dokaz, ne ocena: neuspeh citanja je samo upozorenje.
// Testovi ne zovu pravi AutoCAD: pokreni se zamenjuje stub-om (isti obrazac kao f28).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const DWG = require('../predaja/dwg');

// svoj folder (ne dwg-var-test iz f28): node --test vrti fajlove paralelno, deljen folder bi bio trka
const RADNI = path.join(__dirname, '..', 'artifacts', 'dwg-poreklo-test');

// stub "accoreconsole": cita .scr iz args, nadje (open "..." "w") txt izlaz i upise vrednosti kao da ih je getvar vratio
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

function lazanRezultat() {
  return { ispravan: true, greske: [], upozorenja: ['DWG konvertovan u DXF'], ocena: { poeni: 100 }, izvor: 'dwg' };
}

test('tdcreateDatum: zulijanski dan -> ISO datum (JD 2451545.0 = 2000-01-01 12:00 UTC -> 2000-01-01); nil/lose -> null', () => {
  assert.equal(DWG.tdcreateDatum('2451545.0'), '2000-01-01');
  assert.equal(DWG.tdcreateDatum(2451545.0), '2000-01-01');
  assert.equal(DWG.tdcreateDatum('2461379.1875'), '2026-12-04'); // 2026-12-04T18:30Z; F28a dokaz na v13_student.dwg stampa kao 2.46138e+06
  assert.equal(DWG.tdcreateDatum('nil'), null);
  assert.equal(DWG.tdcreateDatum('abc'), null);
  assert.equal(DWG.tdcreateDatum(null), null);
  assert.equal(DWG.tdcreateDatum(undefined), null);
});

test('opisPorekla: kratak opis za tabelu/HTML; kad citanje nije uspelo -> "nije provereno"; ne pada na prazan objekat', () => {
  const p = { fingerprint: '{B2C3-SALE}', logfileon: '1', tdcreate: '2451545.0', greske: [], izvor: 'dwg' };
  assert.equal(DWG.opisPorekla(p), 'TD 2000-01-01 · FP {B2C3-SALE} · LO 1');
  assert.equal(DWG.opisPorekla({ fingerprint: null, logfileon: null, tdcreate: null, greske: [] }), 'TD nil · FP nil · LO nil');
  assert.equal(DWG.opisPorekla({ fingerprint: null, logfileon: null, tdcreate: null, greske: ['nema accoreconsole-a'] }), 'nije provereno');
  assert.equal(DWG.opisPorekla(null), 'nije provereno');
  assert.equal(DWG.opisPorekla({}), 'TD nil · FP nil · LO nil');
});

test('dodajPoreklo: spaja poreklo u rezultat; uspeh ne dira ispravnost ni upozorenja (sem sto ih cuva)', () => {
  fs.rmSync(RADNI, { recursive: true, force: true });
  fs.mkdirSync(RADNI, { recursive: true });
  const fakeExe = path.join(RADNI, 'accoreconsole.exe');
  fs.writeFileSync(fakeExe, 'MZ');
  const r = DWG.dodajPoreklo(lazanRezultat(), path.join(RADNI, 'v13.dwg'), {
    accoreconsole: fakeExe, radniFolder: RADNI,
    pokreni: stubPokreniVar({ FINGERPRINTGUID: '{GUID-SALE}', LOGFILEON: '1', TDCREATE: '2461379.1875' }),
  });
  assert.equal(r.ispravan, true);
  assert.equal(r.ocena.poeni, 100);
  assert.deepEqual(r.upozorenja, ['DWG konvertovan u DXF']);
  assert.equal(r.poreklo.fingerprint, '{GUID-SALE}');
  assert.equal(r.poreklo.logfileon, '1');
  assert.equal(DWG.tdcreateDatum(r.poreklo.tdcreate), '2026-12-04');
  assert.deepEqual(r.poreklo.greske, []);
});

test('dodajPoreklo: kad citanje porekla ne uspe, paket ostaje ispravan — dodaje se samo upozorenje', () => {
  fs.rmSync(RADNI, { recursive: true, force: true });
  fs.mkdirSync(RADNI, { recursive: true });
  const r = DWG.dodajPoreklo(lazanRezultat(), path.join(RADNI, 'v13.dwg'), {
    accoreconsole: path.join(RADNI, 'nema.exe'), radniFolder: RADNI,
  });
  assert.equal(r.ispravan, true, 'poreklo ne kvari ispravnost paketa');
  assert.equal(r.ocena.poeni, 100);
  assert.equal(r.poreklo.fingerprint, null);
  assert.ok(r.poreklo.greske.length > 0);
  assert.equal(r.upozorenja.length, 2);
  assert.match(r.upozorenja[1], /^poreklo \.dwg nije provereno: /);
  assert.equal(DWG.opisPorekla(r.poreklo), 'nije provereno');
});

test('zicanje alata: tools/cadpack-proveri.js zove dodajPoreklo/opisPorekla/tdcreateDatum, --bez-porekla, CSV kolone poreklo', () => {
  const alat = fs.readFileSync(path.join(__dirname, '..', 'tools', 'cadpack-proveri.js'), 'utf8');
  assert.ok(alat.includes('DWG.dodajPoreklo(r, f,'), 'dwg grana spaja poreklo');
  assert.ok(alat.includes("arg.includes('--bez-porekla')"), 'flag --bez-porekla postoji');
  assert.ok(alat.includes('DWG.opisPorekla(r.poreklo)'), 'tabela ima kolonu poreklo');
  assert.ok(alat.includes("'poreklo_fingerprint'"), 'CSV zaglavlje ima poreklo_fingerprint');
  assert.ok(alat.includes('poreklo .dwg:'), 'HTML kartica ima red poreklo');
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.ok(pkg.scripts.test.includes('tests/f29-poreklo-izvestaj.test.js'), 'f29 test je u npm test');
});
