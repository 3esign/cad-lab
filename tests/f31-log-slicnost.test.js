'use strict';
// F31: .log dnevnik rada (LOGFILEON) uz .dwg predaju + sumnjivi parovi (slicnost crteza) u izvestaju
// cadpack-proveri — predaja/dnevnik-log.js (logPutanjaZa/parsajLog/dodajLogDnevnik/opisLogDnevnika),
// predaja/slicnost.js (kanonEnt/slicnostPara/sumnjiviParovi), zicanje u tools/cadpack-proveri.js
// (tabela/CSV/HTML/--json, --bez-log, --prag-slicnosti, --bez-slicnosti). Dokaz, ne ocena.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');

const L = require('../predaja/dnevnik-log');
const SL = require('../predaja/slicnost');

// svoj folder: node --test vrti fajlove paralelno, deljen folder bi bio trka
const RADNI = path.join(__dirname, '..', 'artifacts', 'f31-log-slicnost-test');

const LIN = (x1, y1, x2, y2) => ({ type: 'LINE', p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 } });
const CIR = (x, y, r) => ({ type: 'CIRCLE', center: { x, y }, r });

test('logPutanjaZa: .dwg -> isti fajl sa .log ekstenzijom (i veliko DWg)', () => {
  assert.equal(L.logPutanjaZa('C:/predaje/v13_student.dwg'), 'C:/predaje/v13_student.log');
  assert.equal(L.logPutanjaZa('C:/predaje/V01.DWG'), 'C:/predaje/V01.log');
});

test('parsajLog: cita " Command: IME" redove, broji, top sortiran, imaCrtanje, prva/poslednja', () => {
  const log = [
    'AutoCAD 2025 log',
    ' Command: _.OPEN',
    ' Command: _.LINE',
    'Specify first point:',
    ' Command: _.LINE',
    ' Command: _.CIRCLE',
    ' Command: _.ZOOM',
    ' Command: _.LINE',
    '',
  ].join('\n');
  const p = L.parsajLog(log);
  assert.equal(p.komande, 6); // OPEN, LINE, LINE, CIRCLE, ZOOM, LINE
  assert.equal(p.jedinstvene, 4); // OPEN, LINE, CIRCLE, ZOOM
  assert.deepEqual(p.top[0], ['LINE', 3]);
  assert.equal(p.imaCrtanje, true);
  assert.equal(p.prvaKomanda, 'OPEN');
  assert.equal(p.poslednjaKomanda, 'LINE');
  assert.equal(L.parsajLog('').komande, 0);
  assert.equal(L.parsajLog('nista ovde').imaCrtanje, false);
  // samo ZOOM/PAN -> bez crtanja
  assert.equal(L.parsajLog(' Command: _.ZOOM\n Command: _PAN').imaCrtanje, false);
});

test('dodajLogDnevnik: .log pored .dwg se kaci (putanja, bajtova, statistika); bez njega -> null bez upozorenja', () => {
  fs.rmSync(RADNI, { recursive: true, force: true });
  fs.mkdirSync(RADNI, { recursive: true });
  const dwg = path.join(RADNI, 'v13.dwg');
  fs.writeFileSync(dwg, 'DWG fake');
  fs.writeFileSync(L.logPutanjaZa(dwg), ' Command: _.LINE\n Command: _.CIRCLE\n');
  const r = L.dodajLogDnevnik({ ispravan: true, greske: [], upozorenja: [], ocena: { poeni: 100 } }, dwg);
  assert.equal(r.ispravan, true);
  assert.equal(r.ocena.poeni, 100, 'log dnevnik ne dira ocenu');
  assert.equal(r.logDnevnik.komande, 2);
  assert.equal(r.logDnevnik.imaCrtanje, true);
  assert.ok(r.logDnevnik.putanja.endsWith('v13.log'));
  assert.ok(r.logDnevnik.bajtova > 0);
  assert.deepEqual(r.upozorenja, []);
  assert.match(L.opisLogDnevnika(r.logDnevnik), /^2 komandi/);
  assert.equal(L.opisLogDnevnika(null), 'nema .log');
});

test('dodajLogDnevnik: LOGFILEON=1 u poreklu, a .log nedostaje -> upozorenje o obrisanom dokazu, paket ostaje ispravan', () => {
  fs.rmSync(RADNI, { recursive: true, force: true });
  fs.mkdirSync(RADNI, { recursive: true });
  const dwg = path.join(RADNI, 'v16.dwg');
  fs.writeFileSync(dwg, 'DWG fake');
  const r = L.dodajLogDnevnik({ ispravan: true, greske: [], upozorenja: ['x'], poreklo: { logfileon: '1', greske: [] } }, dwg);
  assert.equal(r.ispravan, true);
  assert.equal(r.logDnevnik, null);
  assert.equal(r.upozorenja.length, 2);
  assert.match(r.upozorenja[1], /LOGFILEON=1.*\.log dnevnik rada nedostaje/);
  // LO=0 i bez .log -> bez upozorenja
  const r2 = L.dodajLogDnevnik({ ispravan: true, greske: [], upozorenja: [], poreklo: { logfileon: '0', greske: [] } }, dwg);
  assert.equal(r2.logDnevnik, null);
  assert.equal(r2.upozorenja.length, 0);
});

test('kanonEnt/slicnostPara: identicni crtezi -> 1; pomeraj manji od tol ne menja; razliciti -> 0; pola isto -> 0.5', () => {
  const A = [LIN(0, 0, 10, 0), LIN(10, 0, 10, 10), CIR(5, 5, 2)];
  const B = [LIN(10, 0, 0, 0), LIN(10, 0, 10, 10), CIR(5.04, 4.96, 2.02)]; // isti redosled okrenut + pomeraj < 0.1
  assert.equal(SL.slicnostPara(A, B).slicnost, 1);
  const C = [LIN(0, 0, 99, 0), LIN(50, 50, 60, 60), CIR(70, 70, 5)];
  assert.equal(SL.slicnostPara(A, C).slicnost, 0);
  const D = [LIN(0, 0, 10, 0), LIN(10, 0, 10, 10), CIR(1, 1, 9), LIN(2, 2, 3, 3)]; // 2 zajednicka od unije 5
  const p = SL.slicnostPara(A, D);
  assert.equal(p.zajednicko, 2);
  assert.equal(p.slicnost, 0.4); // Jaccard 2/5
  assert.equal(SL.slicnostPara([], []).slicnost, 0, 'prazno nije dokaz slicnosti');
  // kanonEnt: nevalidan -> null; ARC zavisi od uglova
  assert.equal(SL.kanonEnt({ type: 'LINE', p1: { x: 'a', y: 0 }, p2: { x: 1, y: 1 } }), null);
  assert.ok(SL.kanonEnt({ type: 'ARC', center: { x: 0, y: 0 }, r: 5, startAngle: 0, endAngle: 90 }).startsWith('A|'));
});

test('sumnjiviParovi: par iznad praga se izdvaja i sortira; ispod praga nestaje; stavke sa <3 entiteta se preskacu', () => {
  const A = [LIN(0, 0, 10, 0), LIN(10, 0, 10, 10), CIR(5, 5, 2)];
  const kopija = [LIN(10, 0, 0, 0), LIN(10, 10, 10, 0), CIR(5, 5, 2)];
  const drugi = [LIN(0, 0, 99, 0), LIN(50, 50, 60, 60), CIR(70, 70, 5)];
  const stavke = [
    { fajl: 'a.dwg', ent: A },
    { fajl: 'kopija.dwg', ent: kopija },
    { fajl: 'drugi.dwg', ent: drugi },
    { fajl: 'zaglavlje.dwg', ent: [LIN(0, 0, 1, 1)] }, // preskace se (<3 entiteta)
  ];
  const parovi = SL.sumnjiviParovi(stavke, 0.95);
  assert.equal(parovi.length, 1);
  assert.equal(parovi[0].a, 'a.dwg');
  assert.equal(parovi[0].b, 'kopija.dwg');
  assert.equal(parovi[0].slicnost, 1);
  assert.equal(parovi[0].zajednicko, 3);
  assert.equal(SL.sumnjiviParovi(stavke, 1.01).length, 0, 'prag iznad 1 -> nijedan par');
  // slicnost 0.4 ne prolazi prag 0.95
  assert.equal(SL.sumnjiviParovi([{ fajl: 'a', ent: A }, { fajl: 'pola', ent: [LIN(0, 0, 10, 0), LIN(10, 0, 10, 10), CIR(1, 1, 9), LIN(2, 2, 3, 3)] }], 0.95).length, 0);
});

test('zicanje alata: tools/cadpack-proveri.js zove dodajLogDnevnik/sumnjiviParovi, flagovi, CSV/HTML kolone, f31 u npm test', () => {
  const alat = fs.readFileSync(path.join(__dirname, '..', 'tools', 'cadpack-proveri.js'), 'utf8');
  assert.ok(alat.includes("require('../predaja/dnevnik-log')"), 'alat uvozi dnevnik-log');
  assert.ok(alat.includes("require('../predaja/slicnost')"), 'alat uvozi slicnost');
  assert.ok(alat.includes('L.dodajLogDnevnik(r, f)'), 'dwg grana kaci .log dnevnik');
  assert.ok(alat.includes('SL.sumnjiviParovi('), 'racuna sumnjive parove');
  assert.ok(alat.includes("'--bez-log'"), 'flag --bez-log');
  assert.ok(alat.includes("'--prag-slicnosti'"), 'flag --prag-slicnosti');
  assert.ok(alat.includes("'--bez-slicnosti'"), 'flag --bez-slicnosti');
  assert.ok(alat.includes('L.opisLogDnevnika(r.logDnevnik)'), 'tabela ima kolonu log');
  assert.ok(alat.includes("'log_komande'"), 'CSV ima log_komande');
  assert.ok(alat.includes("'sumnjiv_sa'"), 'CSV ima sumnjiv_sa');
  assert.ok(alat.includes('dnevnik .log:'), 'HTML kartica ima red dnevnik .log');
  assert.ok(alat.includes('Sumnjivi parovi'), 'HTML ima sekciju sumnjivih parova');
  assert.ok(alat.includes('r.slicnostSa'), 'rezultat nosi slicnostSa (i u --json)');
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.ok(pkg.scripts.test.includes('tests/f31-log-slicnost.test.js'), 'f31 test je u npm test');
});
