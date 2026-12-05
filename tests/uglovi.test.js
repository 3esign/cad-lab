'use strict';
/**
 * cad-lab / tests / uglovi.test.js
 * Zaobljene i zakosene uspravne ivice (telo.uglovi, 03.12.2026): tlocrt dobija luk (FILLET) ili kosu
 * duz (CHAMFER), nacrt i bokocrt dobijaju prave ivice zakosenja (vidljive ili nevidljive zrakom kroz
 * telo), a zaobljenje u njima nema liniju (tangentan prelaz). Vezbe V16 (zaobljeni uglovi i rupe u
 * centrima zaobljenja) i V17 (dva zakosena prednja ugla) se resavaju studentskim putem: RECTANG pa
 * FILLET ili CHAMFER u tlocrtu.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../studio/komande');
const PK = require('../predaja/cadpack');
const P = require('../katalog/projekcije');
const G = require('../katalog/grader');
const { VEZBE } = require('../katalog/vezbe');
const { listZadatka } = require('../katalog/svg');

const T = (x, y) => ({ x, y });
const PI = Math.PI;
const duzi = (lista) => lista.map((s) => {
  const r = (n) => +n.toFixed(6);
  const a = `${r(s.x1)},${r(s.y1)}`, b = `${r(s.x2)},${r(s.y2)}`;
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}).sort();
const D = (...s) => duzi(s.map(([x1, y1, x2, y2]) => ({ x1, y1, x2, y2 })));
const lukovi = (l) => l.map((q) => [q.cx, q.cy, q.r, +q.a.toFixed(6), +q.b.toFixed(6)].join(',')).sort();
const ploca = (uglovi, a = 60, b = 40, h = 10) => ({ dx: [a], dy: [b], dz: [h], slojevi: [['#']], uglovi });
const vezba = (id) => VEZBE.find((v) => v.id === id);

/* ------------------------------------------------------------- geometrija */

test('zaobljena ploca 60 x 40 x 10, R 8: tlocrt cetiri luka i skracene ivice, nacrt i bokocrt samo obris', () => {
  const pg = P.triProjekcije(ploca(['PL', 'PD', 'ZL', 'ZD'].map((ugao) => ({ ugao, tip: 'zaobli', r: 8 })))).pogledi;
  assert.deepEqual(duzi(pg.tlocrt.vidljive), D([0, 8, 0, 32], [60, 8, 60, 32], [8, 0, 52, 0], [8, 40, 52, 40]));
  assert.deepEqual(lukovi(pg.tlocrt.lukovi.vidljive), lukovi([
    { cx: 8, cy: 8, r: 8, a: PI, b: 1.5 * PI }, { cx: 52, cy: 8, r: 8, a: 1.5 * PI, b: 0 },
    { cx: 52, cy: 32, r: 8, a: 0, b: PI / 2 }, { cx: 8, cy: 32, r: 8, a: PI / 2, b: PI }]));
  assert.deepEqual(duzi(pg.nacrt.vidljive), D([0, 0, 60, 0], [60, 0, 60, 10], [60, 10, 0, 10], [0, 10, 0, 0]));
  assert.deepEqual(duzi(pg.bokocrt.vidljive), D([0, 0, 40, 0], [40, 0, 40, 10], [40, 10, 0, 10], [0, 10, 0, 0]));
  for (const p of ['nacrt', 'tlocrt', 'bokocrt']) assert.deepEqual([pg[p].nevidljive, 'ose' in pg[p]], [[], false], p);
  assert.deepEqual(pg.nacrt.lukovi, { vidljive: [], nevidljive: [] });
  // ocenjivac: ocekivani pogled je tacno 100 sam sa sobom, a ostar ugao umesto luka nije
  const ostar = { ...pg.tlocrt, vidljive: [...pg.tlocrt.vidljive, { x1: 0, y1: 0, x2: 8, y2: 0 }, { x1: 0, y1: 0, x2: 0, y2: 8 }], lukovi: { vidljive: pg.tlocrt.lukovi.vidljive.slice(1), nevidljive: [] } };
  assert.equal(G.oceni(pg, pg).poeni, 100);
  assert.ok(G.oceni(pg, { ...pg, tlocrt: ostar }).poeni < 100);
});

test('zakosena dva prednja ugla (c 10): nacrt dve vidljive ivice, bokocrt jedna (zadnja PD ivica se poklapa sa njom)', () => {
  const pg = P.triProjekcije(ploca([{ ugao: 'PL', tip: 'zakosi', r: 10 }, { ugao: 'PD', tip: 'zakosi', r: 10 }])).pogledi;
  assert.deepEqual(duzi(pg.tlocrt.vidljive), D([0, 10, 0, 40], [60, 10, 60, 40], [10, 0, 50, 0], [0, 40, 60, 40], [0, 10, 10, 0], [50, 0, 60, 10]));
  assert.deepEqual(duzi(pg.nacrt.vidljive), D([0, 0, 60, 0], [60, 0, 60, 10], [60, 10, 0, 10], [0, 10, 0, 0], [10, 0, 10, 10], [50, 0, 50, 10]));
  assert.deepEqual(duzi(pg.bokocrt.vidljive), D([0, 0, 40, 0], [40, 0, 40, 10], [40, 10, 0, 10], [0, 10, 0, 0], [30, 0, 30, 10]));
  // samo duzi: isti oblik pogleda kao telo od celija (bez kljuceva lukovi i ose)
  for (const p of ['nacrt', 'tlocrt', 'bokocrt']) assert.deepEqual([pg[p].nevidljive, 'lukovi' in pg[p], 'ose' in pg[p]], [[], false, false], p);
});

test('zakosena dva zadnja ugla: nacrt ih vidi kao nevidljive ivice, bokocrt kao vidljivu (ZL) preko nevidljive (ZD)', () => {
  const pg = P.triProjekcije(ploca([{ ugao: 'ZL', tip: 'zakosi', r: 10 }, { ugao: 'ZD', tip: 'zakosi', r: 10 }])).pogledi;
  assert.deepEqual(duzi(pg.nacrt.nevidljive), D([10, 0, 10, 10], [50, 0, 50, 10]));
  assert.deepEqual(duzi(pg.tlocrt.vidljive), D([0, 0, 0, 30], [60, 0, 60, 30], [0, 0, 60, 0], [10, 40, 50, 40], [0, 30, 10, 40], [50, 40, 60, 30]));
  assert.ok(duzi(pg.bokocrt.vidljive).includes('10,0-10,10'), 'bokocrt: u = 40 - 30');
  assert.deepEqual(pg.bokocrt.nevidljive, []);
});

test('jedan zakosen ugao na stepenastom telu: ivica zakosenja deli se po visini kao i ostale', () => {
  // V02 L-profil: levi stub je pun kroz obe visine, desni samo dole
  const t = { dx: [30, 20], dy: [30], dz: [10, 20], slojevi: [['##'], ['#.']], uglovi: [{ ugao: 'PL', tip: 'zakosi', r: 5 }] };
  const pg = P.triProjekcije(t).pogledi;
  assert.ok(duzi(pg.nacrt.vidljive).includes('5,0-5,30'));
  assert.ok(duzi(pg.bokocrt.vidljive).includes('25,0-25,30'));
  assert.ok(duzi(pg.tlocrt.vidljive).includes('0,5-5,0'));
});

test('telo koje uglovi ne podrzavaju se odbija greskom, ne crta se pogresno', () => {
  const baca = (t, re) => assert.throws(() => P.triProjekcije(t), re);
  baca(ploca([{ ugao: 'PL', tip: 'zaobli', r: 0 }]), /r mora biti broj > 0/);
  baca(ploca([{ ugao: 'XX', tip: 'zaobli', r: 5 }]), /nepoznat ugao/);
  baca(ploca([{ ugao: 'PL', tip: 'oblo', r: 5 }]), /nepoznat tip/);
  baca(ploca([{ ugao: 'PL', tip: 'zaobli', r: 5 }, { ugao: 'PL', tip: 'zakosi', r: 5 }]), /zadat dvaput/);
  baca(ploca([{ ugao: 'PL', tip: 'zaobli', r: 25 }, { ugao: 'ZL', tip: 'zaobli', r: 20 }]), /zajedno 45 > 40/);
  baca(ploca([{ ugao: 'PD', tip: 'zakosi', r: 41 }]), /premasuje dubinu/);
  baca({ dx: [30, 20], dy: [30], dz: [10, 20], slojevi: [['##'], ['#.']], uglovi: [{ ugao: 'PD', tip: 'zaobli', r: 5 }] }, /nije pun kroz celu visinu/);
  baca({ dx: [30, 20], dy: [30], dz: [10], slojevi: [['##']], uglovi: [{ ugao: 'PL', tip: 'zaobli', r: 30 }] }, /premasuje sirinu/);
  // odseceni ugao nije materijal: rupa koja sece kosinu izbija u stranu, valjak preko zaobljenja visi u vazduhu
  baca({ ...ploca([{ ugao: 'PL', tip: 'zakosi', r: 10 }]), valjci: [{ tip: 'rupa', x: 4, y: 4, r: 2, z0: 0, z1: 10 }] }, /izbija u stranu/);
  baca({ ...ploca([{ ugao: 'ZD', tip: 'zaobli', r: 10 }]), valjci: [{ tip: 'valjak', x: 57, y: 37, r: 3, z0: 10, z1: 20 }] }, /visi u vazduhu/);
  assert.doesNotThrow(() => P.triProjekcije({ ...ploca([{ ugao: 'PL', tip: 'zakosi', r: 10 }]), valjci: [{ tip: 'rupa', x: 12, y: 12, r: 3, z0: 0, z1: 10 }] }));
  // dva ugla iste strane smeju zajedno tacno do duzine strane (polukruzni kraj)
  assert.doesNotThrow(() => P.triProjekcije(ploca([{ ugao: 'PL', tip: 'zaobli', r: 20 }, { ugao: 'ZL', tip: 'zaobli', r: 20 }])));
});

/* ------------------------------------------------------- vezbe V16 i V17 */

test('V16 i V17: nivo, komande i rupe u centrima zaobljenja za 60 indeksa', () => {
  assert.deepEqual([vezba('V16').nivo, vezba('V17').nivo], [5, 3]);
  assert.ok(['FILLET', 'CIRCLE', 'LAYER'].every((k) => vezba('V16').komande.includes(k)));
  assert.ok(vezba('V17').komande.includes('CHAMFER'));
  for (let i = 0; i < 60; i++) {
    const v = vezba('V16'), p = P.parametriZa(v, `u${i}`), pg = P.triProjekcije(P.teloZa(v, p)).pogledi;
    const zaobljenja = pg.tlocrt.lukovi.vidljive.filter((l) => 'a' in l), rupe = pg.tlocrt.lukovi.vidljive.filter((l) => !('a' in l));
    assert.equal(zaobljenja.length, 4); assert.equal(rupe.length, 4);
    for (const z of zaobljenja) assert.ok(rupe.some((r) => r.cx === z.cx && r.cy === z.cy && r.r === p.d / 2), 'rupa u centru zaobljenja');
    assert.equal(pg.nacrt.nevidljive.length, 4, 'dve rupe po dubini se poklapaju u nacrtu');
    const w = vezba('V17'), q = P.parametriZa(w, `u${i}`), pw = P.triProjekcije(P.teloZa(w, q)).pogledi;
    assert.deepEqual([pw.nacrt.vidljive.length, pw.bokocrt.vidljive.length, pw.tlocrt.vidljive.length], [6, 5, 6]);
  }
});

function studio() {
  const S = { ent: [], undo: [], nextId: 1, sloj: 'VIDLJIVE', pogled: 'nacrt', kursor: T(0, 0), ortho: false, kom: null };
  const M = K.motor(S, { zapisi() {}, poruka() {}, sacuvaj() {}, zum() {}, tolerancija: () => 0.5 });
  const kucaj = (...redovi) => redovi.forEach((r) => M.predaj(r));
  return { S, M, kucaj };
}

/**
 * Studentski put: nacrt i bokocrt linijama, tlocrt kao RECTANG pa FILLET/CHAMFER na uglovima tela,
 * rupe CIRCLE, ose LINE na sloju OSE. preskoci: ugao koji student zaboravi.
 */
function resi(id, indeks, preskoci) {
  const v = vezba(id), p = P.parametriZa(v, indeks), t = P.teloZa(v, p), Tp = P.triProjekcije(t);
  const { S, M, kucaj } = studio();
  for (const pogled of ['nacrt', 'bokocrt', 'tlocrt']) {
    const o = Tp.raspored[pogled], q = Tp.pogledi[pogled];
    S.pogled = pogled;
    for (const tip of ['vidljive', 'nevidljive']) {
      S.sloj = tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE';
      if (pogled !== 'tlocrt' || tip === 'nevidljive') for (const s of q[tip]) kucaj('L', `${s.x1 + o.x},${s.y1 + o.y}`, `@${s.x2 - s.x1},${s.y2 - s.y1}`, '');
      for (const l of ((q.lukovi && q.lukovi[tip]) || []).filter((l) => !('a' in l))) kucaj('C', `${l.cx + o.x},${l.cy + o.y}`, String(l.r));
    }
    S.sloj = 'OSE';
    for (const s of q.ose || []) kucaj('L', `${s.x1 + o.x},${s.y1 + o.y}`, `@${s.x2 - s.x1},${s.y2 - s.y1}`, '');
  }
  // tlocrt: pravougaonik a x b, pa uglovi tela jedan po jedan (klik na dve ivice uz ugao)
  S.pogled = 'tlocrt'; S.sloj = 'VIDLJIVE';
  const o = Tp.raspored.tlocrt, a = p.a, b = p.b;
  kucaj('REC', `${o.x},${o.y}`, `@${a},${b}`);
  const sredina = { PL: [T(a / 2, 0), T(0, b / 2)], PD: [T(a / 2, 0), T(a, b / 2)], ZL: [T(a / 2, b), T(0, b / 2)], ZD: [T(a / 2, b), T(a, b / 2)] };
  for (const u of t.uglovi) {
    if (u.ugao === preskoci) continue;
    kucaj(...(u.tip === 'zaobli' ? ['F', 'R', String(u.r)] : ['CHA', 'D', String(u.r), String(u.r)]));
    for (const q of sredina[u.ugao]) M.tacka(T(q.x + o.x, q.y + o.y));
  }
  return { S, ocek: Tp.pogledi };
}

test('V16 i V17 x 40 indeksa: RECTANG + FILLET/CHAMFER u tlocrtu = 100; zaboravljen ugao < 100', () => {
  let n = 0;
  for (const id of ['V16', 'V17']) for (let i = 0; i < 40; i++) {
    const ind = `2025/${5000 + i}`;
    const { S, ocek } = resi(id, ind);
    assert.equal(S.ent.filter((e) => e.type === 'ARC').length, id === 'V16' ? 4 : 0, `${id} ${ind}`);
    const r = G.oceni(ocek, PK.predatoIzEntiteta(S.ent));
    assert.deepEqual([r.poeni, r.tacno], [100, true], `${id} ${ind}: ${JSON.stringify(r.pogledi.tlocrt.vidljive)}`);
    const bez = G.oceni(ocek, PK.predatoIzEntiteta(resi(id, ind, 'PL').S.ent));
    assert.ok(bez.poeni < 100 && !bez.tacno && bez.pogledi.tlocrt.vidljive.nedostaje.length > 0, `${id} ${ind}: bez ugla ${bez.poeni}`);
    n++;
  }
  assert.equal(n, 80);
});

test('V16 i V17: predaja .cadpack (ARC u DXF-u) prolazi proveru sa 100', () => {
  for (const id of ['V16', 'V17']) {
    const { S } = resi(id, '2024/0123');
    const pk = PK.sastavi({ indeks: '2024/0123', vezba: id, ent: S.ent, dnevnik: '', kreirano: '2026-12-03T14:00:00.000Z' });
    const pr = PK.proveri(pk.tekst);
    assert.ok(pr.ispravan && pr.ocena.poeni === 100, `${id}: ${pr.greske} ${pr.ocena && pr.ocena.poeni}`);
    assert.equal((pk.paket.delovi['crtez.dxf'].match(/\n\s*0\r?\nARC\r?\n/g) || []).length, id === 'V16' ? 4 : 0, id);
  }
});

test('list zadatka: V16 crta lukove kao path (ne pune krugove), oznaku 4×R i precnike samo rupa; V17 oznaku 2×c×45°', () => {
  const v16 = vezba('V16'), p = P.parametriZa(v16, '2024/0123');
  const s16 = listZadatka(v16, P.teloZa(v16, p), { indeks: '2024/0123' });
  assert.equal((s16.match(/<path class="vid" fill="none" d="M[\d. ]+A/g) || []).length, 4);
  assert.equal((s16.match(/<circle class="vid"/g) || []).length, 4, 'pune kruznice su samo rupe');
  assert.equal((s16.match(/>Ø/g) || []).length, 4);
  assert.ok(s16.includes(`>4×R${p.R}<`));
  // luk na listu: krajevi u tlocrtu i sweep 0 (CCW u crtezu je u smeru kazaljke na ekranu)
  assert.ok(/A[\d.]+ [\d.]+ 0 0 0 /.test(s16));
  const v17 = vezba('V17'), q = P.parametriZa(v17, '2024/0123');
  const s17 = listZadatka(v17, P.teloZa(v17, q), { indeks: '2024/0123' });
  assert.ok(s17.includes(`>2×${q.c}×45°<`));
  assert.ok(!/<path|<circle|Ø|osa/.test(s17));
});
