'use strict';
// F32: modus (kategorija) nedoličnog ponašanja za sumnjive parove po Zenodo 17631405 (SEFI 2025) —
// predaja/mode-nedolije.js (modusPara/modusPaketa/opisModusa/granicaModusa), skupA/skupB u
// predaja/slicnost.js sumnjiviParovi, zicanje u tools/cadpack-proveri.js (tabela/CSV/HTML/--json
// kolone modus/modus_parova/modus_paketa). Dokaz, ne ocena.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');

const MN = require('../predaja/mode-nedolije');
const SL = require('../predaja/slicnost');

const LIN = (x1, y1, x2, y2) => ({ type: 'LINE', p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 } });
const CIR = (x, y, r) => ({ type: 'CIRCLE', center: { x, y }, r });

test('modusPara: sličnost 1 uz jednak skup -> kopija istog dela (modus 3a; davanje modus 2 nerazlučivo)', () => {
  const m = MN.modusPara({ slicnost: 1, skupA: 21, skupB: 21 });
  assert.equal(m.modus, MN.MODUS.KOPIJA);
  assert.match(m.zenodo, /3a/);
  assert.match(m.zenodo, /nerazlučivo/);
  assert.match(m.opis, /ne vidi/);
  // granica praga kopije
  const g = MN.modusPara({ slicnost: MN.PRAG_KOPIJE, skupA: 5, skupB: 5 });
  assert.equal(g.modus, MN.MODUS.KOPIJA);
});

test('modusPara: sličnost iznad praga uz različit skup -> tuđe delo uz izmenu (modus 3a)', () => {
  const m = MN.modusPara({ slicnost: 0.97, skupA: 21, skupB: 23 });
  assert.equal(m.modus, MN.MODUS.IZMENA);
  assert.match(m.zenodo, /3a uz izmenu/);
  assert.match(m.opis, /9\/21/);
  // prag kopije uz različite skupove -> ipak izmena, ne kopija
  const m2 = MN.modusPara({ slicnost: 0.999, skupA: 21, skupB: 22 });
  assert.equal(m2.modus, MN.MODUS.IZMENA);
  // nevalidna sličnost ne laže kopiju
  assert.equal(MN.modusPara({ slicnost: NaN, skupA: 3, skupB: 3 }).modus, MN.MODUS.IZMENA);
});

test('modusPaketa: LOGFILEON=1 bez .log -> moguci contract cheating (modus 4); sa .log ili bez porekla -> null; --bez-log -> null', () => {
  const r = { poreklo: { logfileon: '1' }, logDnevnik: null };
  const m = MN.modusPaketa(r, { bezLog: false });
  assert.equal(m.modus, MN.MODUS.CONTRACT);
  assert.match(m.zenodo, /modus 4/);
  assert.equal(MN.modusPaketa({ poreklo: { logfileon: '1' }, logDnevnik: { komande: 14 } }, {}), null);
  assert.equal(MN.modusPaketa({ poreklo: { logfileon: '0' }, logDnevnik: null }, {}), null);
  assert.equal(MN.modusPaketa({ logDnevnik: null }, {}), null, 'bez porekla nema signala');
  assert.equal(MN.modusPaketa(r, { bezLog: true }), null, '--bez-log: dnevnik se ne cita, modus se ne zaključuje');
  assert.match(MN.opisModusa(m), /^moguci-contract-cheating \[modus 4\]/);
  assert.equal(MN.opisModusa(null), '-');
});

test('granicaModusa: izveštaj ne tvrdi moduse 1/3b/3c/5 iz samog para', () => {
  const g = MN.granicaModusa();
  for (const m of ['1', '3b', '3c', '5']) assert.ok(g.includes('modus ' + m) || g.includes(m + ' ('), 'granica navodi modus ' + m);
  assert.match(g, /ne mogu razlučiti/);
});

test('sumnjiviParovi nose skupA/skupB (veličine kanonskih skupova) za F32', () => {
  const A = [LIN(0, 0, 10, 0), LIN(10, 0, 10, 10), CIR(5, 5, 2)];
  const kopija = [LIN(10, 0, 0, 0), LIN(10, 10, 10, 0), CIR(5, 5, 2)];
  const izmenjen = [LIN(0, 0, 10, 0), LIN(10, 0, 10, 10), CIR(5, 5, 2), LIN(0, 0, 0, 9)]; // 4 entiteta, 3 zajednička -> 0.75
  const parovi = SL.sumnjiviParovi([{ fajl: 'a', ent: A }, { fajl: 'k', ent: kopija }], 0.95);
  assert.equal(parovi.length, 1);
  assert.equal(parovi[0].skupA, 3);
  assert.equal(parovi[0].skupB, 3);
  assert.equal(MN.modusPara(parovi[0]).modus, MN.MODUS.KOPIJA);
  // par sa izmenom (sličnost 0.75) ne prolazi prag 0.95, ali modusPara ga kategorise ako prođe
  assert.equal(MN.modusPara({ slicnost: 0.75, skupA: 3, skupB: 4 }).modus, MN.MODUS.IZMENA);
  assert.equal(izmenjen.length, 4);
});

test('zicanje alata: tools/cadpack-proveri.js zove mode-nedolije, tabela/CSV/HTML/--json imaju modus, f32 u npm test', () => {
  const alat = fs.readFileSync(path.join(__dirname, '..', 'tools', 'cadpack-proveri.js'), 'utf8');
  assert.ok(alat.includes("require('../predaja/mode-nedolije')"), 'alat uvozi mode-nedolije');
  assert.ok(alat.includes('MN.modusPara(p)'), 'parovi dobijaju modus');
  assert.ok(alat.includes('MN.modusPaketa(r, { bezLog })'), 'paketi dobijaju modusPaketa (--bez-log poštovan)');
  assert.ok(alat.includes('modus: p.modus.modus'), 'tabela parova ima modus kolonu');
  assert.ok(alat.includes('modus: r.modusPaketa'), 'tabela rezultata ima modus kolonu');
  assert.ok(alat.includes("'modus_parova'"), 'CSV ima modus_parova');
  assert.ok(alat.includes("'modus_paketa'"), 'CSV ima modus_paketa');
  assert.ok(alat.includes('esc(p.modus.modus)'), 'HTML sekcija parova ima modus');
  assert.ok(alat.includes('r.modusPaketa.opis'), 'HTML kartica ima modus paketa');
  assert.ok(alat.includes('MN.granicaModusa()'), 'štampa se granica heuristike');
  assert.ok(alat.includes('s.modus'), 'slicnostSa nosi modus (i u --json)');
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.ok(pkg.scripts.test.includes('tests/f32-modus-nedolije.test.js'), 'f32 test je u npm test');
});
