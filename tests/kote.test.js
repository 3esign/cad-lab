'use strict';
// Kote (DIMENSION) u .dxf predaji: mera iz tacaka definicije, vezanost za crtez, prepisan tekst, potrebne kote tela.
// tests/acad2025/v16_kote_*.dxf, v01_kote_R12.dxf i v01_kote_lazna_2018.dxf je izvezao AutoCAD 2025 (accoreconsole, kote.scr):
// geometrija entmake iz ocekivanih pogleda, kote komandama DIMLINEAR, DIMDIAMETER, DIMRADIUS i DIMLINEAR _T.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const A = require('../predaja/acad');
const K = require('../predaja/kote');
const DXF = require('../core/dxf');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');

const dir = path.join(__dirname, 'acad2025');
const proveri = (ime) => A.proveriDxf(fs.readFileSync(path.join(dir, ime), 'utf8'), { ime });
const telo = (id) => { const v = VEZBE.find((x) => x.id === id); return P.teloZa(v, P.parametriZa(v, '2024/0123')); };
const ispunjene = (k) => k.potrebne.filter((p) => p.ispunjeno).map((p) => p.oznaka);

test('citac DXF: DIMENSION cuva tacke definicije, vrstu i tekst (2018 i R12 bez koda 42)', () => {
  for (const ime of ['v16_kote_2018.dxf', 'v16_kote_R12.dxf']) {
    const d = DXF.parseDxfDoc(fs.readFileSync(path.join(dir, ime), 'utf8')).entities.filter((e) => e.type === 'DIMENSION');
    assert.deepStrictEqual(d.map((e) => e.kota.vrsta).sort(), [0, 0, 0, 3, 4], ime);
    for (const e of d) if (e.kota.vrsta === 0) assert.ok(e.kota.d13 && e.kota.d14, ime);
    const r = d.find((e) => e.kota.vrsta === 4);
    assert.ok(Math.abs(K.meraKote(r) - 10) < 1e-9, ime);   // R10 iz centra (10) i tacke na luku (15)
    if (ime.includes('R12')) assert.strictEqual(r.kota.mera, undefined);   // R12 nema 42: mera je samo iz tacaka
  }
});

test('AutoCAD 2025: V16 sa gabaritima, Ø i R = 100 kota, geometrija ostaje 100 (2018 i R12)', () => {
  for (const ime of ['v16_kote_2018.dxf', 'v16_kote_R12.dxf']) {
    const r = proveri(ime);
    assert.strictEqual(r.ocena.poeni, 100, ime);
    assert.strictEqual(r.kote.poeni, 100, ime);
    assert.strictEqual(r.kote.kota, 5, ime);
    assert.deepStrictEqual(ispunjene(r.kote), ['sirina', 'dubina', 'visina', '4xØ6', '4xR10'], ime);
    assert.ok(!r.upozorenja.some((u) => /ne ocenjuje se: .*DIMENSION/.test(u)), ime);
  }
});

test('AutoCAD 2025: V01 sa tri gabarita = 100; prepisan tekst i kota u vazduhu obaraju kote, ne geometriju', () => {
  const dobra = proveri('v01_kote_R12.dxf');
  assert.strictEqual(dobra.kote.poeni, 100);
  const losa = proveri('v01_kote_lazna_2018.dxf');
  assert.strictEqual(losa.ocena.poeni, 100);
  assert.strictEqual(losa.kote.poeni, 40);   // 2 ispunjene / (3 potrebne + 1 nevezana + 1 lazna)
  assert.deepStrictEqual(ispunjene(losa.kote), ['sirina', 'dubina']);
  assert.deepStrictEqual(losa.kote.lazne.map((l) => [l.mera, l.tekst]), [[25, '30']]);
  assert.deepStrictEqual(losa.kote.nevezane.map((l) => l.mera), [15]);
  assert.ok(losa.kote.greske.some((g) => /visina 25/.test(g)));
});

test('kote su obavezne od nedelje kotiranja: V01 bez kota = nema ocene kota, V13 bez kota = 0, jedna kota = 33', () => {
  assert.strictEqual(A.NEDELJA_KOTA, 4);
  assert.strictEqual(proveri('v01_okvir_2018.dxf').kote, null);
  const v13 = proveri('v13_tacno_2018.dxf');
  assert.strictEqual(v13.ocena.poeni, 100);
  assert.strictEqual(v13.kote.poeni, 0);
  assert.deepStrictEqual(v13.kote.potrebne.map((p) => p.oznaka), ['sirina', 'dubina', 'visina', 'Ø15']);
  assert.strictEqual(proveri('v01_tacno_2018.dxf').kote.poeni, 33);
});

test('potrebne kote: valjak podize visinu, isti Ø se trazi jednom, zakosenje trazi krak', () => {
  assert.deepStrictEqual(K.potrebneKote(telo('V14')).map((p) => `${p.oznaka}=${p.vrednost}`), ['sirina=80', 'dubina=60', 'visina=30', 'Ø25=25']);
  assert.deepStrictEqual(K.potrebneKote(telo('V17')).map((p) => p.oznaka), ['sirina', 'dubina', 'visina', '2x15x45°']);
  assert.deepStrictEqual(K.potrebneKote(telo('V15')).map((p) => p.oznaka).slice(3), ['Ø60', 'Ø10']);
});

// ---- sinteticki: jedna kvadratna ploca 50 x 50 x 10 (V17 bez zakosenja nije vezba, pa telo pravimo rucno)
const KVADAR = { dx: [50], dy: [50], dz: [10], slojevi: [['#']] };
const ivice = [[0, 0, 50, 0], [50, 0, 50, 10], [50, 10, 0, 10], [0, 10, 0, 0], [70, 0, 120, 0], [120, 0, 120, 10], [70, 10, 120, 10], [70, 0, 70, 10]]
  .map(([a, b, c, d]) => ({ type: 'LINE', p1: { x: a, y: b }, p2: { x: c, y: d } }));
const dim = (vrsta, d13, d14, o = {}) => ({ type: 'DIMENSION', layer: 'KOTE', kota: { vrsta, ugao: o.ugao || 0, d13, d14 }, text: o.text });

test('jedna kota ispunjava jednu potrebu: kvadrat 50 x 50 trazi dve kote od 50', () => {
  const jedna = K.oceniKote([dim(0, { x: 0, y: 0 }, { x: 50, y: 0 })], ivice, KVADAR);
  assert.deepStrictEqual(jedna.potrebne.map((p) => p.ispunjeno), [true, false, false]);
  const tri = K.oceniKote([dim(0, { x: 0, y: 0 }, { x: 50, y: 0 }), dim(0, { x: 70, y: 0 }, { x: 120, y: 0 }),
    dim(0, { x: 0, y: 0 }, { x: 0, y: 10 }, { ugao: Math.PI / 2 })], ivice, KVADAR);
  assert.strictEqual(tri.poeni, 100);
});

test('mera: rotirana meri projekciju na svoj pravac, poravnata duzinu; kota sa <> ili praznim tekstom nije prepisana', () => {
  const kosa = dim(0, { x: 0, y: 0 }, { x: 50, y: 10 });
  assert.strictEqual(K.meraKote(kosa), 50);
  assert.strictEqual(K.meraKote({ ...kosa, kota: { ...kosa.kota, ugao: Math.PI / 2 } }).toFixed(9), (10).toFixed(9));
  assert.strictEqual(K.meraKote({ ...kosa, kota: { ...kosa.kota, vrsta: 1 } }), Math.hypot(50, 10));
  assert.strictEqual(K.meraKote({ type: 'DIMENSION', kota: { vrsta: 2 } }), null);   // ugaona se ne meri
  assert.strictEqual(K.zamenaTeksta(''), null);
  assert.deepStrictEqual(K.zamenaTeksta('%%c<>'), { broj: null, precnik: true, tekst: '%%c<>' });   // izmerena mera sa znakom Ø
  assert.strictEqual(K.zamenaTeksta('(<>)'), null);
  assert.deepStrictEqual(K.zamenaTeksta('\\A1;30'), { broj: 30, precnik: false, tekst: '\\A1;30' });
  assert.strictEqual(K.zamenaTeksta('%%c12,5').broj, 12.5);
  assert.strictEqual(K.zamenaTeksta('%%c12,5').precnik, true);
  // prepisan tekst sa istim brojem nije lazna kota
  const r = K.oceniKote([dim(0, { x: 0, y: 0 }, { x: 50, y: 0 }, { text: '50' })], ivice, KVADAR);
  assert.strictEqual(r.lazne.length, 0);
  assert.ok(r.potrebne[0].ispunjeno);
});

test('kote: AutoCAD 2025 fi.scr (V13): DIMLINEAR rupe sa tekstom "%%c<>" ispunjava Ø15 (pre 03.12.2026: 75, "nedostaje kota: Ø15")', () => {
  const r = proveri('v13_fi_R12.dxf');
  assert.strictEqual(r.ocena.poeni, 100);
  assert.strictEqual(r.kote.kota, 4);
  assert.deepStrictEqual(r.kote.greske, []);
  assert.strictEqual(r.kote.poeni, 100);
});
