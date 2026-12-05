'use strict';
// Lanac unutrasnjih mera (F8): polozaj stepenika i rupa, zatvoren lanac, dvostruka i pomocna kota. Preporuka, ne menja poene.
// tests/acad2025/v02_lanac_*.dxf je izvezao AutoCAD 2025 (accoreconsole, lanac.scr): V02 (stepenik 25 / 35, visine 10 / 30),
// geometrija entmake iz ocekivanih pogleda, kote komandom DIMLINEAR (pomocna sa _T "(<>)").
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const A = require('../predaja/acad');
const K = require('../predaja/kote');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');

const dir = path.join(__dirname, 'acad2025');
const proveri = (ime) => A.proveriDxf(fs.readFileSync(path.join(dir, ime), 'utf8'), { ime });
const telo = (id) => { const v = VEZBE.find((x) => x.id === id); return P.teloZa(v, P.parametriZa(v, '2024/0123')); };

test('AutoCAD 2025 V02 samo gabariti: kote 100, ali stepenik x 25 i z 10 nisu odredjeni (preporuka)', () => {
  const r = proveri('v02_lanac_gabariti_2018.dxf');
  assert.strictEqual(r.ocena.poeni, 100);
  assert.strictEqual(r.kote.poeni, 100);   // preporuka ne obara poene
  assert.deepStrictEqual(r.kote.lanac.neodredjeni, [{ osa: 'x', mesto: 25, sta: 'stepenik' }, { osa: 'z', mesto: 10, sta: 'stepenik' }]);
  assert.strictEqual(r.kote.preporuke.length, 1);
  assert.match(r.kote.preporuke[0], /x 25 \(stepenik\), z 10 \(stepenik\)/);
  assert.ok(r.upozorenja.some((u) => /^kote, preporuka: odredi polozaj/.test(u)));
});

test('AutoCAD 2025 V02: lanac 25 + gabarit (R12) bez preporuke; 35 uz ukupnu 60 je zatvoren lanac; "(<>)" je pomocna; 60 dvaput je dvostruka', () => {
  const dobar = proveri('v02_lanac_dobar_R12.dxf');
  assert.strictEqual(dobar.kote.kota, 5);
  assert.deepStrictEqual(dobar.kote.preporuke, []);
  const zatvoren = proveri('v02_lanac_zatvoren_2018.dxf');
  assert.deepStrictEqual(zatvoren.kote.lanac.zatvoreni, [{ osa: 'x', mera: 35 }]);
  assert.match(zatvoren.kote.preporuke.join(), /zatvoren lanac po x: kota 35/);
  assert.strictEqual(zatvoren.kote.poeni, 100);
  const pomocna = proveri('v02_lanac_pomocna_2018.dxf');
  assert.strictEqual(pomocna.kote.kota, 6);
  assert.deepStrictEqual(pomocna.kote.preporuke, []);
  const dvostruka = proveri('v02_lanac_dvostruka_2018.dxf');
  assert.deepStrictEqual(dvostruka.kote.lanac.dvostruke, [{ osa: 'x', mera: 60 }]);
  assert.deepStrictEqual(dvostruka.kote.lanac.zatvoreni, []);
  assert.match(dvostruka.kote.preporuke.join(), /dvostruka kota po x: 60/);
});

test('preslikavanje kote u telo: nacrt x i z, bokocrt y obrnuto (V16 iz AutoCAD-a); rupe V16 odredjuje R10 koncentricno', () => {
  const r = proveri('v16_kote_2018.dxf');
  const E = P.opseg(telo('V16'));
  const lin = require('../core/dxf').parseDxfDoc(fs.readFileSync(path.join(dir, 'v16_kote_2018.dxf'), 'utf8'))
    .entities.filter((e) => e.type === 'DIMENSION' && e.kota.vrsta <= 1);
  assert.deepStrictEqual(lin.map((e) => K.kotaUTelu(e, r.raspored, E)).map(({ osa, pogled, a, b }) => `${pogled}:${osa}:${a}-${b}`),
    ['nacrt:x:0-90', 'nacrt:z:0-20', 'bokocrt:y:60-0']);
  assert.deepStrictEqual(K.cvoroviOse(telo('V16'), 'x').map((c) => c.v), [0, 10, 80, 90]);
  assert.deepStrictEqual(r.kote.lanac.neodredjeni, []);
  // bez rasporeda pogleda nema lanca ni preporuka
  const bez = K.oceniKote(lin, r.ent, telo('V16'), {});
  assert.strictEqual(bez.lanac, null);
  assert.deepStrictEqual(bez.preporuke, []);
});

test('cvorovi: samo granice gde se celije menjaju (V08 prsten, V10 krst), valjak dodaje dno i vrh po z (V14)', () => {
  assert.deepStrictEqual(K.cvoroviOse(telo('V08'), 'x').map((c) => c.v), [0, 25, 45, 70]);
  assert.deepStrictEqual(K.cvoroviOse(telo('V14'), 'z').map((c) => `${c.v} ${c.sta}`), ['0 ivica', '15 stepenik', '30 ivica']);
  // granica izmedju dve iste kolone nije stepenik
  const T = { dx: [20, 30], dy: [10], dz: [10], slojevi: [['##']] };
  assert.deepStrictEqual(K.cvoroviOse(T, 'x').map((c) => c.v), [0, 50]);
  assert.ok(K.simetricno(telo('V10'), 'x') && K.simetricno(telo('V13'), 'y'));
  assert.ok(!K.simetricno(telo('V02'), 'x'));
});

// ---- sinteticki: ploca 50 x 50 x 10 sa rupom Ø6; tlocrt u (0,0), nacrt u (0,70), bokocrt u (70,70)
const ploca = (x, y) => ({ dx: [50], dy: [50], dz: [10], slojevi: [['#']], valjci: [{ tip: 'rupa', x, y, r: 3, z0: 0, z1: 10 }] });
const RAS = { tlocrt: { x: 0, y: 0 }, nacrt: { x: 0, y: 70 }, bokocrt: { x: 70, y: 70 } };
const ivice = (t) => [[0, 0, 50, 0], [50, 0, 50, 50], [50, 50, 0, 50], [0, 50, 0, 0], [0, 70, 50, 70], [50, 70, 50, 80], [50, 80, 0, 80], [0, 80, 0, 70],
  [70, 70, 120, 70], [120, 70, 120, 80], [120, 80, 70, 80], [70, 80, 70, 70]]
  .map(([a, b, c, d]) => ({ type: 'LINE', p1: { x: a, y: b }, p2: { x: c, y: d } }))
  .concat(t.valjci.map((c) => ({ type: 'CIRCLE', center: { x: c.x, y: c.y }, r: c.r })));
const dim = (d13, d14, ugao = 0, text) => ({ type: 'DIMENSION', layer: 'KOTE', kota: { vrsta: 0, ugao, d13, d14 }, text });
const gabariti = [dim({ x: 0, y: 70 }, { x: 50, y: 70 }), dim({ x: 70, y: 70 }, { x: 120, y: 70 }), dim({ x: 0, y: 70 }, { x: 0, y: 80 }, Math.PI / 2)];

test('rupa van simetrale trazi polozaj po x; kota od ivice do centra ga odredjuje; simetrala po y je dovoljna', () => {
  const t = ploca(15, 25);
  const r = K.oceniKote(gabariti, ivice(t), t, { raspored: RAS });
  assert.deepStrictEqual(r.lanac.neodredjeni, [{ osa: 'x', mesto: 15, sta: 'centar rupe' }]);
  assert.match(r.preporuke[0], /x 15 \(centar rupe\)/);
  const sa = K.oceniKote([...gabariti, dim({ x: 0, y: 25 }, { x: 15, y: 25 })], ivice(t), t, { raspored: RAS });
  assert.deepStrictEqual(sa.lanac.neodredjeni, []);
  assert.deepStrictEqual(sa.preporuke, []);
  // rupa u centru simetricne ploce: obe ose odredjuje simetrija
  const c = ploca(25, 25);
  assert.deepStrictEqual(K.oceniKote(gabariti, ivice(c), c, { raspored: RAS }).lanac.neodredjeni, []);
  // centar na polovini nesimetricnog tela (druga rupa nema par): simetrala ne vazi, oba polozaja se traze
  const dve = { ...c, valjci: [...c.valjci, { tip: 'rupa', x: 40, y: 25, r: 3, z0: 0, z1: 10 }] };
  assert.ok(!K.simetricno(dve, 'x') && K.simetricno(dve, 'y'));
  assert.deepStrictEqual(K.oceniKote(gabariti, ivice(dve), dve, { raspored: RAS }).lanac.neodredjeni.map((n) => `${n.osa} ${n.mesto}`), ['x 25', 'x 40']);
  // rupa van simetrale po y: polozaj po y se trazi; vertikalna kota u tlocrtu od ivice do centra ga odredjuje
  const y = ploca(25, 15);
  assert.deepStrictEqual(K.oceniKote(gabariti, ivice(y), y, { raspored: RAS }).lanac.neodredjeni.map((n) => `${n.osa} ${n.mesto}`), ['y 15']);
  const ky = K.oceniKote([...gabariti, dim({ x: 25, y: 0 }, { x: 25, y: 15 }, Math.PI / 2)], ivice(y), y, { raspored: RAS });
  assert.deepStrictEqual(ky.lanac.neodredjeni, []);
  // kota u vazduhu ka centru ne odredjuje polozaj (nije vezana)
  const vazduh = K.oceniKote([...gabariti, dim({ x: 25, y: -5 }, { x: 25, y: 15 }, Math.PI / 2)], ivice(y), y, { raspored: RAS });
  assert.deepStrictEqual(vazduh.lanac.neodredjeni.map((n) => n.mesto), [15]);
});

test('pomocna kota: "(<>)" i "(35)" su u zagradi, "<>" i "35" nisu', () => {
  assert.ok(K.pomocnaKota('(<>)') && K.pomocnaKota('(35)') && K.pomocnaKota('{\\H0.7x;(<>)}'));
  assert.ok(!K.pomocnaKota('<>') && !K.pomocnaKota('35') && !K.pomocnaKota('') && !K.pomocnaKota('%%c(6)x'));
});
