'use strict';
/**
 * cad-lab / tests / vezbe-krug.test.js
 * Vezbe sa krugom (03.12.2026): uspravni valjci i prolazne rupe u generatoru projekcija
 * (katalog/projekcije.js, telo.valjci), vezbe V13 Ploca sa rupom, V14 Postolje sa valjkom, V15 Caura.
 * Proverava tacne poglede za poznata tela, vidljivost zrakom kroz telo, odbijanje tela koja motor ne
 * pokriva, resenje kucano kroz komande studija (LINE + CIRCLE) = 100 za mnogo indeksa, predaju
 * .cadpack i list zadatka.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../katalog/projekcije');
const G = require('../katalog/grader');
const K = require('../studio/komande');
const PK = require('../predaja/cadpack');
const { VEZBE } = require('../katalog/vezbe');
const { listZadatka } = require('../katalog/svg');

const T = (x, y) => ({ x, y });
const S4 = (x1, y1, x2, y2) => ({ x1, y1, x2, y2 });
/** Duzi kao sortiran niz teksta (redosled i smer nisu bitni). */
const duzi = (lista) => lista.map((s) => {
  const a = `${s.x1},${s.y1}`, b = `${s.x2},${s.y2}`;
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}).sort();
const kocka = (dx, dy, dz, valjci) => ({ dx: [dx], dy: [dy], dz: [dz], slojevi: [['#']], valjci });
const NOVE = ['V13', 'V14', 'V15'];

/* -------------------------------------------------- tacni pogledi poznatih tela */

test('ploca 60x40x20 sa prolaznom rupom d10 u (30,20): rupa nevidljiva u nacrtu i bokocrtu, krug u tlocrtu', () => {
  const t = kocka(60, 40, 20, [{ tip: 'rupa', x: 30, y: 20, r: 5, z0: 0, z1: 20 }]);
  const { nacrt: n, tlocrt: tl, bokocrt: b } = P.triProjekcije(t).pogledi;
  assert.deepEqual(duzi(n.vidljive), duzi([S4(0, 0, 60, 0), S4(60, 0, 60, 20), S4(0, 20, 60, 20), S4(0, 0, 0, 20)]));
  assert.deepEqual(duzi(n.nevidljive), duzi([S4(25, 0, 25, 20), S4(35, 0, 35, 20)]));
  assert.deepEqual(n.lukovi, { vidljive: [], nevidljive: [] });
  assert.deepEqual(tl.nevidljive, []);
  assert.deepEqual(tl.lukovi, { vidljive: [{ cx: 30, cy: 20, r: 5 }], nevidljive: [] });
  // bokocrt (pogled s leva): u = 40 - y, rupa je na u = 15..25
  assert.deepEqual(duzi(b.nevidljive), duzi([S4(15, 0, 15, 20), S4(25, 0, 25, 20)]));
  assert.equal(b.vidljive.length, 4);
});

test('valjak d20 h15 na postolju 60x40x10: pravougaonik valjka na postolju, bez nevidljivih, visina pogleda 25', () => {
  const t = kocka(60, 40, 10, [{ tip: 'valjak', x: 30, y: 20, r: 10, z0: 10, z1: 25 }]);
  const { nacrt: n, tlocrt: tl, bokocrt: b } = P.triProjekcije(t).pogledi;
  assert.deepEqual(duzi(n.vidljive), duzi([S4(0, 0, 60, 0), S4(60, 0, 60, 10), S4(0, 10, 60, 10), S4(0, 0, 0, 10),
    S4(20, 10, 20, 25), S4(40, 10, 40, 25), S4(20, 25, 40, 25)]));
  assert.deepEqual([n.nevidljive, b.nevidljive, tl.nevidljive], [[], [], []]);
  assert.deepEqual([n.sirina, n.visina, b.sirina, b.visina, tl.sirina, tl.visina], [60, 25, 40, 25, 60, 40]);
  assert.deepEqual(tl.lukovi.vidljive, [{ cx: 30, cy: 20, r: 10 }]);
  assert.ok(duzi(b.vidljive).includes(duzi([S4(10, 10, 10, 25)])[0]) && duzi(b.vidljive).includes(duzi([S4(10, 25, 30, 25)])[0]));
});

test('caura bez celija: tlocrt su samo dva kruga, nacrt pravougaonik i dve nevidljive', () => {
  const t = { dx: [], dy: [], dz: [], slojevi: [], valjci: [
    { tip: 'valjak', x: 20, y: 20, r: 20, z0: 0, z1: 30 }, { tip: 'rupa', x: 20, y: 20, r: 6, z0: 0, z1: 30 }] };
  const { nacrt: n, tlocrt: tl, bokocrt: b } = P.triProjekcije(t).pogledi;
  assert.deepEqual([tl.vidljive, tl.nevidljive], [[], []]);
  assert.deepEqual(tl.lukovi.vidljive, [{ cx: 20, cy: 20, r: 20 }, { cx: 20, cy: 20, r: 6 }]);
  assert.deepEqual(duzi(n.vidljive), duzi([S4(0, 0, 40, 0), S4(40, 0, 40, 30), S4(0, 30, 40, 30), S4(0, 0, 0, 30)]));
  assert.deepEqual(duzi(n.nevidljive), duzi([S4(14, 0, 14, 30), S4(26, 0, 26, 30)]));
  assert.deepEqual(duzi(b.nevidljive), duzi(n.nevidljive));
});

test('rupe kroz telo sa stepenikom: vidljivost se racuna zrakom (rupa u niskom prednjem delu i u visokom zadnjem)', () => {
  // prednji deo y 0..20 visok 15, zadnji y 20..45 visok 25 (isto telo kao "stepenik pozadi" u katalog.test.js)
  const t = { dx: [40], dy: [20, 25], dz: [15, 10], slojevi: [['#', '#'], ['.', '#']], valjci: [
    { tip: 'rupa', x: 20, y: 10, r: 5, z0: 0, z1: 15 }, { tip: 'rupa', x: 20, y: 32.5, r: 5, z0: 0, z1: 25 }] };
  const { nacrt: n, tlocrt: tl } = P.triProjekcije(t).pogledi;
  // u nacrtu: obe rupe na x 15 i 25; prednja do 15, zadnja do 25 -> spojeno 0..25, sve nevidljivo
  assert.deepEqual(duzi(n.nevidljive), duzi([S4(15, 0, 15, 25), S4(25, 0, 25, 25)]));
  // ivica stepenika u nacrtu ostaje vidljiva (z = 15), kao bez rupa
  assert.ok(duzi(n.vidljive).includes('0,15-40,15'));
  // u tlocrtu oba otvora gledaju nagore (iznad prednje rupe nema materijala), pa su oba kruga vidljiva
  assert.deepEqual(tl.lukovi, { vidljive: [{ cx: 20, cy: 10, r: 5 }, { cx: 20, cy: 32.5, r: 5 }], nevidljive: [] });
});

test('telo koje motor ne pokriva se odbija greskom, ne crta se pogresno', () => {
  const baca = (t, re) => assert.throws(() => P.triProjekcije(t), re);
  baca(kocka(40, 30, 10, [{ tip: 'rupa', x: 5, y: 15, r: 5, z0: 0, z1: 10 }]), /izbija u stranu/);          // dodiruje levu stranu
  baca(kocka(40, 30, 10, [{ tip: 'rupa', x: 20, y: 15, r: 5, z0: 0, z1: 6 }]), /nije prolazna/);           // slepa rupa
  baca(kocka(40, 30, 10, [{ tip: 'valjak', x: 20, y: 15, r: 5, z0: 4, z1: 20 }]), /na vrhu tela/);         // valjak utonuo u telo
  baca(kocka(40, 30, 10, [{ tip: 'valjak', x: 38, y: 15, r: 5, z0: 10, z1: 20 }]), /izlazi iz osnove/);
  baca({ dx: [20, 20], dy: [30], dz: [10, 10], slojevi: [['##'], ['#.']], valjci: [{ tip: 'valjak', x: 20, y: 15, r: 5, z0: 20, z1: 30 }] }, /visi u vazduhu/);
  // rupa preko ivice stepenika: zadnji deo je visi, pa rupa do z 15 tamo nije prolazna
  baca({ dx: [40], dy: [20, 25], dz: [15, 10], slojevi: [['#', '#'], ['.', '#']], valjci: [{ tip: 'rupa', x: 20, y: 20, r: 5, z0: 0, z1: 15 }] }, /nije prolazna/);
  baca(kocka(40, 30, 10, [{ tip: 'kupa', x: 20, y: 15, r: 5, z0: 0, z1: 10 }]), /nepoznat tip/);
});

/* -------------------------------------------------- vezbe V13-V15 */

test('vezbe V13-V15 su nivo 5 i trazu krug; stare vezbe nemaju lukove u projekciji (isti format kao pre)', () => {
  for (const id of NOVE) {
    const v = VEZBE.find((x) => x.id === id);
    assert.equal(v.nivo, 5, id); assert.ok(v.komande.includes('CIRCLE'), id);
    const T3 = P.triProjekcije(P.teloZa(v, P.parametriZa(v, '2024/0123'))).pogledi;
    assert.ok(T3.tlocrt.lukovi.vidljive.length >= 1, id);
  }
  for (const v of VEZBE.filter((x) => !x.telo.valjci)) {   // V01-V12 i V17 (zakosenje je od samih duzi)
    const t = P.teloZa(v, P.parametriZa(v, 'x'));
    assert.equal('valjci' in t, false, v.id);
    for (const q of Object.values(P.triProjekcije(t).pogledi)) assert.equal('lukovi' in q, false, v.id);
  }
});

/** Studio bez stranice (isti obrazac kao komande.test.js i krug-luk.test.js). */
function studio() {
  const S = { ent: [], undo: [], nextId: 1, sloj: 'VIDLJIVE', pogled: 'nacrt', kursor: T(0, 0), ortho: false, kom: null };
  const M = K.motor(S, { zapisi() {}, poruka() {}, sacuvaj() {}, zum() {}, tolerancija: () => 2 });
  return { S, kucaj: (...r) => r.forEach((x) => M.predaj(x)) };
}

/** Resenje vezbe kucano kao student: LINE za duzi, CIRCLE (centar, poluprecnik) za krugove, svaki pogled na svom mestu. */
function kucajResenje(id, indeks) {
  const v = VEZBE.find((x) => x.id === id);
  const Tp = P.triProjekcije(P.teloZa(v, P.parametriZa(v, indeks)));
  const { S, kucaj } = studio();
  for (const p of ['nacrt', 'tlocrt', 'bokocrt']) {
    const o = Tp.raspored[p], q = Tp.pogledi[p];
    S.pogled = p;
    for (const tip of ['vidljive', 'nevidljive']) {
      S.sloj = tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE';
      for (const s of q[tip]) kucaj('L', `${s.x1 + o.x},${s.y1 + o.y}`, `@${s.x2 - s.x1},${s.y2 - s.y1}`, '');
      for (const l of (q.lukovi && q.lukovi[tip]) || []) {
        if (!('a' in l)) { kucaj('C', `${l.cx + o.x},${l.cy + o.y}`, String(l.r)); continue; }
        const t = (u) => `${l.cx + o.x + l.r * Math.cos(u)},${l.cy + o.y + l.r * Math.sin(u)}`;   // luk zaobljenja: ARC Centar, pocetak, kraj (CCW)
        kucaj('A', 'C', `${l.cx + o.x},${l.cy + o.y}`, t(l.a), t(l.b));
      }
    }
    S.sloj = 'OSE';   // ose valjaka i rupa (sloj OSE, 03.12.2026)
    for (const s of q.ose || []) kucaj('L', `${s.x1 + o.x},${s.y1 + o.y}`, `@${s.x2 - s.x1},${s.y2 - s.y1}`, '');
  }
  return { S, ocek: Tp.pogledi, v };
}

test('V13-V15 x 40 indeksa: resenje kucano kroz LINE i CIRCLE = 100; bez jednog kruga i krug na pogresnom sloju < 100', () => {
  let n = 0;
  for (const id of NOVE) for (let i = 0; i < 40; i++) {
    const ind = `2024/${2000 + i}`;
    const { S, ocek } = kucajResenje(id, ind);
    const kr = S.ent.filter((e) => e.type === 'CIRCLE');
    assert.ok(kr.length >= 1 && S.ent.every((e) => e.type === 'LINE' || e.type === 'CIRCLE'), `${id} ${ind}`);
    const r = G.oceni(ocek, PK.predatoIzEntiteta(S.ent));
    assert.deepEqual([r.poeni, r.tacno], [100, true], `${id} ${ind}`);
    const bez = G.oceni(ocek, PK.predatoIzEntiteta(S.ent.filter((e) => e !== kr[kr.length - 1])));
    assert.ok(bez.poeni < 100 && !bez.tacno, `${id} ${ind}: bez kruga ${bez.poeni}`);
    const sloj = G.oceni(ocek, PK.predatoIzEntiteta(S.ent.map((e) => (e === kr[0] ? { ...e, layer: 'NEVIDLJIVE' } : e))));
    assert.ok(sloj.poeni < 100 && !sloj.tacno, `${id} ${ind}: krug na sloju Nevidljive ${sloj.poeni}`);
    n++;
  }
  assert.equal(n, 120);
});

test('V15: tlocrt bez linija se poravnava po krugovima; pomeren crtez = 100, tudji precnik ne prolazi', () => {
  const { S, ocek } = kucajResenje('V15', '2024/0123');
  // ceo tlocrt se pomera (krugovi i njihove ose); tlocrt V15 nema nijednu liniju na slojevima ivica
  const pomeren = S.ent.map((e) => (e.pogled !== 'tlocrt' ? e : e.type === 'CIRCLE' ? { ...e, center: T(e.center.x + 37.5, e.center.y - 12) }
    : { ...e, p1: T(e.p1.x + 37.5, e.p1.y - 12), p2: T(e.p2.x + 37.5, e.p2.y - 12) }));
  assert.ok(S.ent.filter((e) => e.pogled === 'tlocrt' && e.type === 'LINE').every((e) => e.layer === 'OSE'));
  assert.equal(G.oceni(ocek, PK.predatoIzEntiteta(pomeren)).poeni, 100);
  const v = VEZBE.find((x) => x.id === 'V15');
  let razlika = 0;
  for (let i = 0; i < 10; i++) {
    const D = P.triProjekcije(P.teloZa(v, P.parametriZa(v, `S${i + 2}`))).pogledi;
    if (!G.oceni(ocek, D).tacno) razlika++;
  }
  assert.ok(razlika >= 9, 'tudji crtez prosao previse puta: ' + (10 - razlika));
});

test('V13-V15: predaja .cadpack sa krugovima prolazi proveru sa 100, DXF ima CIRCLE', () => {
  for (const id of NOVE) {
    const { S } = kucajResenje(id, '2024/0123');
    const pk = PK.sastavi({ indeks: '2024/0123', vezba: id, ent: S.ent, dnevnik: '', kreirano: '2026-12-03T12:00:00.000Z' });
    assert.equal(pk.paket.manifest.ocena_studija.poeni, 100, id);
    const pr = PK.proveri(pk.tekst);
    assert.ok(pr.ispravan && pr.ocena.poeni === 100, `${id}: ${pr.greske}`);
    assert.ok(/\nCIRCLE\r?\n/.test(pk.paket.delovi['crtez.dxf']), id);
  }
});

test('list zadatka V13-V15: krugovi, oznaka precnika, kote polozaja centra, valjak i otvor u izometriji', () => {
  for (const id of NOVE) {
    const v = VEZBE.find((x) => x.id === id), p = P.parametriZa(v, '2024/0123'), t = P.teloZa(v, p);
    const svg = listZadatka(v, t, { indeks: '2024/0123' });
    assert.ok(!svg.includes('NaN') && !svg.includes('undefined'), id);
    const kr = (svg.match(/<circle /g) || []).length;
    assert.equal(kr, id === 'V15' ? 2 : 1, id);
    assert.ok(svg.includes(`Ø${p.d}<`), `${id}: Ø${p.d}`);
    assert.equal(svg.includes('iso-rupa'), id !== 'V14', id);
  }
  // V13: kote polozaja centra rupe (a/2, a/2) ispod tlocrta
  const v = VEZBE.find((x) => x.id === 'V13'), p = P.parametriZa(v, '2024/0123');
  const svg = listZadatka(v, P.teloZa(v, p), {});
  assert.equal((svg.match(new RegExp(`>${p.a / 2}<`, 'g')) || []).length >= 2, true);
});
