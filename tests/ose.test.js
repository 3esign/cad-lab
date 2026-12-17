'use strict';
/**
 * cad-lab / tests / ose.test.js
 * Osne linije (sloj OSE, 03.12.2026): svaki valjak i rupa imaju osu; tlocrt dobija krst kroz centar,
 * nacrt i bokocrt uspravnu osu. Osa mora preci konturu bar OSA_PREPUST (2 mm), a do 2 + OSA_SLOBODNO
 * (5 mm) nije visak. Ose ne pomeraju okvir pogleda. List zadatka ih crta crta-tackom, studio ima sloj Ose.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const K = require('../studio/komande');
const PK = require('../predaja/cadpack');
const P = require('../katalog/projekcije');
const G = require('../katalog/grader');
const { listZadatka } = require('../katalog/svg');
const { VEZBE } = require('../katalog/vezbe');

const T = (x, y) => ({ x, y });
const S4 = (x1, y1, x2, y2) => ({ x1, y1, x2, y2 });
const NOVE = ['V13', 'V14', 'V15'];
const SA_VALJCIMA = (v) => !!v.telo.valjci;   // V13-V16
const vezba = (id) => VEZBE.find((x) => x.id === id);
const sortiraj = (segs) => segs.map((s) => [s.x1, s.y1, s.x2, s.y2].map((n) => +n.toFixed(6))).sort();

test('projekcije: ose V13, V14 i V15 tacno (krst u tlocrtu, uspravna osa u nacrtu i bokocrtu, prepust 2 mm)', () => {
  assert.equal(P.OSA_PREPUST, 2);
  assert.equal(G.OSA_SLOBODNO, 3);
  // V13: ploca a x b x h, rupa precnika d u sredini
  const p13 = { a: 60, b: 40, h: 20, d: 10 };
  const v13 = P.triProjekcije(P.teloZa(vezba('V13'), p13)).pogledi;
  assert.deepEqual(sortiraj(v13.nacrt.ose), sortiraj([S4(30, -2, 30, 22)]));
  assert.deepEqual(sortiraj(v13.tlocrt.ose), sortiraj([S4(23, 20, 37, 20), S4(30, 13, 30, 27)]));
  assert.deepEqual(sortiraj(v13.bokocrt.ose), sortiraj([S4(20, -2, 20, 22)]));
  // V14: valjak precnika d i visine h2 na postolju visine h1; osa samo preko valjka
  const p14 = { a: 70, b: 50, h1: 15, d: 20, h2: 25 };
  const v14 = P.triProjekcije(P.teloZa(vezba('V14'), p14)).pogledi;
  assert.deepEqual(sortiraj(v14.nacrt.ose), sortiraj([S4(35, 13, 35, 42)]));
  assert.deepEqual(sortiraj(v14.tlocrt.ose), sortiraj([S4(23, 25, 47, 25), S4(35, 13, 35, 37)]));
  assert.deepEqual(sortiraj(v14.bokocrt.ose), sortiraj([S4(25, 13, 25, 42)]));
  // V15: valjak i rupa dele jednu osu; krst preko spoljnog kruga
  const p15 = { D: 50, d: 20, h: 30 };
  const v15 = P.triProjekcije(P.teloZa(vezba('V15'), p15)).pogledi;
  assert.deepEqual(sortiraj(v15.nacrt.ose), sortiraj([S4(25, -2, 25, 32)]));
  assert.deepEqual(sortiraj(v15.tlocrt.ose), sortiraj([S4(-2, 25, 52, 25), S4(25, -2, 25, 52)]));
  assert.deepEqual(sortiraj(v15.bokocrt.ose), sortiraj([S4(25, -2, 25, 32)]));
});

test('projekcije: vezbe bez valjaka nemaju ose (pogled bez kljuca ose); V13-V16 imaju ose u sva tri pogleda za 50 indeksa', () => {
  for (const v of VEZBE) for (let i = 0; i < 50; i++) {
    const t = P.teloZa(v, P.parametriZa(v, `ose${i}`)), pg = P.triProjekcije(t).pogledi;
    // krst po osi u tlocrtu; u nacrtu (bokocrtu) ose istog x (y) se spajaju u jednu
    const osi = (k) => new Set((t.valjci || []).map((c) => k ? c[k] : `${c.x},${c.y}`)).size;
    for (const [ime, q] of Object.entries(pg)) {
      if (!SA_VALJCIMA(v)) { assert.equal('ose' in q, false, v.id); continue; }
      assert.equal(q.ose.length, ime === 'tlocrt' ? 2 * osi() : osi(ime === 'nacrt' ? 'x' : 'y'), `${v.id} ${ime}`);
      // osa ne ulazi u okvir: osa izlazi van konture, a okvir pogleda ostaje [0, sirina] x [0, visina]
      assert.ok(q.ose.every((s) => [s.x1, s.y1, s.x2, s.y2].every(Number.isFinite)), v.id);
    }
  }
});

/* ------------------------------------------------------------- ocenjivac */

// pogled: kvadrat 40 x 20 sa uspravnom osom na x = 20 (kao nacrt ploce sa rupom), ostali pogledi prazni
const KVADRAT = [S4(0, 0, 40, 0), S4(40, 0, 40, 20), S4(40, 20, 0, 20), S4(0, 20, 0, 0)];
const prazno = () => ({ vidljive: [], nevidljive: [] });
const OCEK = { nacrt: { vidljive: KVADRAT, nevidljive: [], ose: [S4(20, -2, 20, 22)] }, tlocrt: prazno(), bokocrt: prazno() };
const pomeri = (segs, dx, dy) => segs.map((s) => S4(s.x1 + dx, s.y1 + dy, s.x2 + dx, s.y2 + dy));
/** Predat nacrt pomeren na (100, 50), osa sa zadatim prepustom dole i gore. */
const sa = (dole, gore, sloj = 'ose') => {
  const q = { vidljive: pomeri(KVADRAT, 100, 50), nevidljive: [], ose: [] };
  q[sloj].push(S4(120, 50 - dole, 120, 70 + gore));
  return { nacrt: q };
};

test('ocenjivac: prepust ose 2, 3 i 5 mm = 100; osa podeljena na dva dela i obrnuta = 100', () => {
  for (const [d, g] of [[2, 2], [3, 3], [5, 5], [2, 5], [5, 2]]) {
    const r = G.oceni(OCEK, sa(d, g));
    assert.deepEqual([r.poeni, r.tacno, r.visak], [100, true, 0], `prepust ${d}/${g}`);
  }
  const deljena = { nacrt: { vidljive: pomeri(KVADRAT, 100, 50), nevidljive: [], ose: [S4(120, 73, 120, 60), S4(120, 61, 120, 47)] } };
  assert.equal(G.oceni(OCEK, deljena).tacno, true);
  // ocekivano: kontura 120 + osa 24
  assert.ok(Math.abs(G.oceni(OCEK, sa(3, 3)).pogledi.nacrt.ose.ocekivano - 24) < 1e-9);
});

test('ocenjivac: kratka osa (prepust 1 mm) nedostaje, preduga (6 mm) je visak tacno za razliku', () => {
  const kratka = G.oceni(OCEK, sa(1, 2));
  assert.equal(kratka.tacno, false);
  assert.equal(kratka.pogledi.nacrt.ose.nedostaje.length, 1);
  assert.ok(Math.abs(kratka.pokrivenost - (144 - 1) / 144) < 1e-4);
  const duga = G.oceni(OCEK, sa(3, 6));
  assert.equal(duga.tacno, false);
  assert.equal(duga.pogledi.nacrt.ose.suvisno.length, 1);
  assert.ok(Math.abs(duga.visak - 1) < 1e-9, 'visak = 6 - 5 mm');
  assert.ok(duga.poeni < 100 && kratka.poeni < 100);
});

test('ocenjivac: bez ose i osa na sloju Vidljive nisu tacno; osa u vezbi bez ose je visak cele duzine', () => {
  const bez = G.oceni(OCEK, { nacrt: { vidljive: pomeri(KVADRAT, 100, 50), nevidljive: [], ose: [] } });
  assert.equal(bez.tacno, false);
  assert.ok(Math.abs(bez.pokrivenost - 120 / 144) < 1e-4);
  const vid = G.oceni(OCEK, sa(3, 3, 'vidljive'));
  assert.equal(vid.tacno, false);
  assert.equal(vid.pogledi.nacrt.ose.nedostaje.length, 1);
  // osa na sloju Vidljive je vidljiva linija van konture: pomera okvir pogleda (isto pravilo kao svaka suvisna vidljiva linija)
  assert.ok(vid.pogledi.nacrt.vidljive.suvisno.length >= 1 && vid.poeni < bez.poeni, `${vid.poeni} / ${bez.poeni}`);
  // V01 (kvadar) ne trazi osu: osa od 30 mm je visak od 30 mm
  const v = vezba('V01');
  const TP = P.triProjekcije(P.teloZa(v, P.parametriZa(v, '2024/0123'))).pogledi;
  const pred = {};
  for (const q of ['nacrt', 'tlocrt', 'bokocrt']) pred[q] = { vidljive: TP[q].vidljive.slice(), nevidljive: TP[q].nevidljive.slice(), ose: [] };
  assert.equal(G.oceni(TP, pred).poeni, 100);
  pred.nacrt.ose.push(S4(10, -5, 10, 25));
  const r = G.oceni(TP, pred);
  assert.equal(r.tacno, false);
  assert.ok(Math.abs(r.visak - 30) < 1e-9);
});

test('ocenjivac: osa ne pomera okvir pogleda (prepust van konture levo i dole), krug na sloju OSE je visak', () => {
  // krst u tlocrtu prelazi konturu sa leve i donje strane; okvir i dalje odredjuje kvadrat
  const ocek = { nacrt: prazno(), bokocrt: prazno(), tlocrt: { vidljive: KVADRAT, nevidljive: [], ose: [S4(-2, 10, 42, 10), S4(20, -2, 20, 22)] } };
  const pred = { tlocrt: { vidljive: pomeri(KVADRAT, 7, 9), nevidljive: [], ose: [S4(2, 19, 52, 19), S4(27, 4, 27, 34)] } };   // prepust 5 mm
  assert.deepEqual([G.oceni(ocek, pred).poeni, G.oceni(ocek, pred).tacno], [100, true]);
  const krug = { tlocrt: { ...pred.tlocrt, lukovi: { vidljive: [], nevidljive: [], ose: [{ cx: 27, cy: 19, r: 4 }] } } };
  const r = G.oceni(ocek, krug);
  assert.equal(r.tacno, false);
  assert.ok(Math.abs(r.visak - 2 * Math.PI * 4) < 0.01);   // visak se zaokruzuje na 0,01 mm
});

test('predatoIzEntiteta: LINE na sloju OSE -> ose, CIRCLE na sloju OSE -> lukovi.ose, XLINE se ne ocenjuje', () => {
  const p = PK.predatoIzEntiteta([
    { id: 'A', type: 'LINE', p1: T(1, 2), p2: T(1, 9), layer: 'OSE', pogled: 'nacrt' },
    { id: 'B', type: 'CIRCLE', center: T(4, 5), r: 6, layer: 'OSE', pogled: 'tlocrt' },
    { id: 'C', type: 'XLINE', p1: T(0, 0), p2: T(1, 0), layer: 'OSE', pogled: 'nacrt' },
    { id: 'D', type: 'LINE', p1: T(0, 0), p2: T(5, 0), layer: 'VIDLJIVE', pogled: 'nacrt' },
  ]);
  assert.deepEqual(p.nacrt.ose, [S4(1, 2, 1, 9)]);
  assert.deepEqual(p.nacrt.vidljive, [S4(0, 0, 5, 0)]);
  assert.deepEqual(p.tlocrt.lukovi.ose, [{ cx: 4, cy: 5, r: 6 }]);
  assert.deepEqual([p.tlocrt.ose.length, p.bokocrt.ose.length, 'ose' in p.nacrt.lukovi], [0, 0, false]);
});

/* ------------------------------------------------------------- iz studija */

function studio() {
  const S = { ent: [], undo: [], nextId: 1, sloj: 'VIDLJIVE', pogled: 'nacrt', kursor: T(0, 0), ortho: false, kom: null };
  const M = K.motor(S, { zapisi() {}, poruka() {}, sacuvaj() {}, zum() {}, tolerancija: () => 2 });
  return { S, kucaj: (...r) => r.forEach((x) => M.predaj(x)) };
}

/** Resenje kucano kao student; ose sa prepustom 3 mm (kao na listu zadatka), crtane od kraja ka pocetku. */
function kucajSaOsama(id, indeks) {
  const v = vezba(id);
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
    S.sloj = 'OSE';
    for (const s of q.ose || []) {
      const L = Math.hypot(s.x2 - s.x1, s.y2 - s.y1), ux = (s.x2 - s.x1) / L, uy = (s.y2 - s.y1) / L;
      const a = T(s.x2 + ux + o.x, s.y2 + uy + o.y), b = T(s.x1 - ux + o.x, s.y1 - uy + o.y);
      kucaj('L', `${a.x},${a.y}`, `${b.x},${b.y}`, '');
    }
  }
  return { S, ocek: Tp.pogledi };
}

test('studio: V13-V15 x 40 indeksa sa osama (prepust 3 mm, sloj OSE) = 100; bez ose < 100', () => {
  let n = 0;
  for (const id of NOVE) for (let i = 0; i < 40; i++) {
    const ind = `2025/${3000 + i}`;
    const { S, ocek } = kucajSaOsama(id, ind);
    const ose = S.ent.filter((e) => e.layer === 'OSE');
    assert.equal(ose.length, 4, `${id} ${ind}`);
    const r = G.oceni(ocek, PK.predatoIzEntiteta(S.ent));
    assert.deepEqual([r.poeni, r.tacno], [100, true], `${id} ${ind}`);
    for (const osa of ose) {
      const bez = G.oceni(ocek, PK.predatoIzEntiteta(S.ent.filter((e) => e !== osa)));
      assert.ok(bez.poeni < 100 && !bez.tacno, `${id} ${ind}: bez ose ${bez.poeni}`);
    }
    n++;
  }
  assert.equal(n, 120);
});

test('predaja: .cadpack sa osama prolazi proveru sa 100, DXF ima sloj OSE; predaja bez ose nema sloj OSE', () => {
  for (const id of NOVE) {
    const { S } = kucajSaOsama(id, '2024/0123');
    const pk = PK.sastavi({ indeks: '2024/0123', vezba: id, ent: S.ent, dnevnik: '', kreirano: '2026-12-03T12:00:00.000Z' });
    assert.equal(pk.paket.manifest.ocena_studija.poeni, 100, id);
    const pr = PK.proveri(pk.tekst);
    assert.ok(pr.ispravan && pr.ocena.poeni === 100, `${id}: ${pr.greske}`);
    const dxf = pk.paket.delovi['crtez.dxf'];
    assert.ok(/\nLAYER\r?\n\s*2\r?\nOSE\r?\n/.test(dxf), id);
    assert.equal((dxf.match(/\n\s*8\r?\nOSE\r?\n/g) || []).length, 4, `${id}: 4 linije na sloju OSE`);
    // ista predaja bez osa: ocena pada, paket je i dalje ispravan i nema sloj OSE
    const bez = PK.sastavi({ indeks: '2024/0123', vezba: id, ent: S.ent.filter((e) => e.layer !== 'OSE'), dnevnik: '', kreirano: '2026-12-03T12:00:00.000Z' });
    assert.ok(bez.paket.manifest.ocena_studija.poeni < 100, id);
    assert.ok(PK.proveri(bez.tekst).ispravan, id);
    assert.ok(!/\nOSE\r?\n/.test(bez.paket.delovi['crtez.dxf']), id);
  }
});

test('list zadatka: V13-V15 crtaju ose crta-tackom sa prepustom 3 mm i napomenom 2-5 mm; V01-V12 bez osa', () => {
  for (const v of VEZBE) {
    const t = P.teloZa(v, P.parametriZa(v, '2024/0123'));
    const svg = listZadatka(v, t, { indeks: '2024/0123' });
    if (!SA_VALJCIMA(v)) { assert.ok(!/osa|OSE/.test(svg), v.id); continue; }
    const pg = P.triProjekcije(t).pogledi;
    const linije = [...svg.matchAll(/<line class="osa" x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"\/>/g)];
    assert.equal(linije.length, pg.nacrt.ose.length + pg.tlocrt.ose.length + pg.bokocrt.ose.length, v.id);
    // svaka osa na listu je za 2 mm duza od ocekivane (1 mm na svakom kraju): prepust 3 mm
    const duzine = linije.map((m) => Math.hypot(m[3] - m[1], m[4] - m[2])).sort((a, b) => a - b);
    const ocek = [...pg.nacrt.ose, ...pg.tlocrt.ose, ...pg.bokocrt.ose].map((s) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1) + 2).sort((a, b) => a - b);
    duzine.forEach((d, i) => assert.ok(Math.abs(d - ocek[i]) < 0.02, `${v.id}: ${d} != ${ocek[i]}`));
    assert.ok(/\.osa\{[^}]*stroke-dasharray:6 1 \.5 1/.test(svg), v.id);
    assert.ok(svg.includes('Ose: crta-tačka, sloj OSE, prelaze konturu 2–5 mm.'), v.id);
  }
});

test('studio: dugme sloja Ose postoji, platno crta sloj OSE crta-tackom, ciljevi V13-V15 traze osu', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'studio', 'index.html'), 'utf8');
  assert.match(html, /<button class="izbor" data-sloj="OSE"[^>]*>(?:<svg class="ik"[^>]*>(?:(?!<\/svg>)[\s\S])*<\/svg><span class="natpis">)?Ose(?:<\/span>)?<\/button>/);
  const app = fs.readFileSync(path.join(__dirname, '..', 'studio', 'app.js'), 'utf8');
  assert.match(app, /osa = e\.layer === 'OSE'/);
  // F87: crtice po tipu linije sloja (OSE = CENTER, crta-tacka) u merama crteza puta LTSCALE
  assert.match(app, /ctx\.setLineDash\(pomocna \? \[\] : SLJ\.crticePx\(sl\.linetype, lts, V\.s\)\);/);
  const SLJ = require('../studio/slojevi');
  assert.equal(SLJ.OSNOVNI.OSE.linetype, 'CENTER');
  assert.deepEqual([...SLJ.TIPOVI.CENTER.obrazac], DXF.TIPOVI_LINIJA.CENTER.obrazac);
  assert.equal(SLJ.crticePx('CENTER', 1, 4).length, 4, 'crta, razmak, tacka, razmak');
  for (const id of NOVE) assert.match(vezba(id).cilj, /OSE/, id);
});

test('projekcije: rupa van centra (bokocrt gleda s leva, osa se obrce) i zajednicka osa valjka i rupe razlicitih visina', () => {
  // ploca 60 x 40 x 10, rupa r 4 na (15, 10): u bokocrtu je u = 40 - 10 = 30
  const ploca = { dx: [60], dy: [40], dz: [10], slojevi: [['#']], valjci: [{ tip: 'rupa', x: 15, y: 10, r: 4, z0: 0, z1: 10 }] };
  const a = P.triProjekcije(ploca).pogledi;
  assert.deepEqual(sortiraj(a.nacrt.ose), sortiraj([S4(15, -2, 15, 12)]));
  assert.deepEqual(sortiraj(a.tlocrt.ose), sortiraj([S4(9, 10, 21, 10), S4(15, 4, 15, 16)]));
  assert.deepEqual(sortiraj(a.bokocrt.ose), sortiraj([S4(30, -2, 30, 12)]));
  // postolje 40 x 40 x 10, valjak r 10 od 10 do 30, rupa r 4 kroz sve (0 do 30): jedna osa od -2 do 32
  const caura = { dx: [40], dy: [40], dz: [10], slojevi: [['#']], valjci: [
    { tip: 'valjak', x: 20, y: 20, r: 10, z0: 10, z1: 30 }, { tip: 'rupa', x: 20, y: 20, r: 4, z0: 0, z1: 30 }] };
  const b = P.triProjekcije(caura).pogledi;
  assert.deepEqual(sortiraj(b.nacrt.ose), sortiraj([S4(20, -2, 20, 32)]));
  assert.deepEqual(sortiraj(b.bokocrt.ose), sortiraj([S4(20, -2, 20, 32)]));
  assert.deepEqual(sortiraj(b.tlocrt.ose), sortiraj([S4(8, 20, 32, 20), S4(20, 8, 20, 32)]));
});

test('ocenjivac: slobodan prepust vazi samo za ose; vidljiva ili nevidljiva ivica duza za 1 mm nije tacna', () => {
  let n = 0;
  for (const id of ['V08', 'V09', 'V12', 'V13']) {
    const v = vezba(id);
    const TP = P.triProjekcije(P.teloZa(v, P.parametriZa(v, '2024/0123'))).pogledi;
    for (const q of ['nacrt', 'tlocrt', 'bokocrt']) for (const tip of ['vidljive', 'nevidljive']) {
      const okv = { w: TP[q].sirina, h: TP[q].visina };
      const unutra = (n) => [n.x1, n.x2].every((x) => x >= 0 && x <= okv.w) && [n.y1, n.y2].every((y) => y >= 0 && y <= okv.h);
      // prva ivica cije produzenje za 1 mm ostaje u okviru pogleda (ne pomera okvir)
      let i = -1, kraj = null;
      TP[q][tip].some((s, j) => {
        const L = Math.hypot(s.x2 - s.x1, s.y2 - s.y1), ux = (s.x2 - s.x1) / L, uy = (s.y2 - s.y1) / L;
        kraj = [S4(s.x1, s.y1, s.x2 + ux, s.y2 + uy), S4(s.x1 - ux, s.y1 - uy, s.x2, s.y2)].find(unutra);
        if (kraj) i = j;
        return !!kraj;
      });
      if (i < 0) continue;
      const pred = {};
      for (const x of ['nacrt', 'tlocrt', 'bokocrt']) pred[x] = { vidljive: TP[x].vidljive.slice(), nevidljive: TP[x].nevidljive.slice(), ose: (TP[x].ose || []).slice(), lukovi: TP[x].lukovi };
      assert.equal(G.oceni(TP, pred).poeni, 100, `${id} ${q}`);
      pred[q][tip][i] = kraj;
      const r = G.oceni(TP, pred);
      assert.equal(r.tacno, false, `${id} ${q} ${tip}`);
      // produzenje moze delom da padne na drugu ivicu iste prave; visak je najvise 1 mm
      assert.ok(r.visak > 0 && r.visak <= 1.0001, `${id} ${q} ${tip}: visak ${r.visak}`);
      n++;
    }
  }
  assert.ok(n >= 6, 'proverenih ivica: ' + n);
});

/* ------------------------------------------------- DXF: tip linije CENTER */
const DXF = require('../core/dxf');
/** DXF tekst -> parovi {code, value}; tabela = niz zapisa (svaki zapis = parovi od '0 <IME>' do sledece nule). */
const parovi = (txt) => { const l = txt.split(/\r?\n/), o = []; for (let i = 0; i + 1 < l.length; i += 2) o.push({ c: +l[i].trim(), v: l[i + 1].trim() }); return o; };
function tabela(txt, ime) {
  const p = parovi(txt), i = p.findIndex((x, k) => x.c === 0 && x.v === 'TABLE' && p[k + 1] && p[k + 1].v === ime);
  if (i < 0) return null;
  const zapisi = [];
  for (let k = i + 2; k < p.length && !(p[k].c === 0 && p[k].v === 'ENDTAB'); k++) {
    if (p[k].c === 0) zapisi.push([]);
    if (zapisi.length) zapisi[zapisi.length - 1].push(p[k]);
  }
  return { pozicija: i, zapisi: zapisi.map((z) => ({ ime: (z.find((x) => x.c === 2) || {}).v, kod: (c) => z.filter((x) => x.c === c).map((x) => x.v) })) };
}

test('DXF: sloj CENTER dobija LTYPE tabelu (pre LAYER) sa crta-tackom 6 -1 0.5 -1; samo puni slojevi nemaju LTYPE', () => {
  const ent = [{ type: 'LINE', layer: 'OSE', p1: T(0, 0), p2: T(10, 0) }];
  const txt = DXF.entitiesToDxf({ entities: ent, layers: { '0': { name: '0', color: 7 }, OSE: { name: 'OSE', color: 1, linetype: 'CENTER' } } });
  const lt = tabela(txt, 'LTYPE'), la = tabela(txt, 'LAYER');
  assert.ok(lt && la && lt.pozicija < la.pozicija, 'LTYPE pre LAYER');
  assert.deepEqual(lt.zapisi.map((z) => z.ime), ['CONTINUOUS', 'CENTER']);
  const c = lt.zapisi[1];
  assert.deepEqual([c.kod(72), c.kod(73), c.kod(40), c.kod(49)], [['65'], ['4'], ['8.5'], ['6', '-1', '0.5', '-1']]);
  assert.deepEqual(lt.zapisi[0].kod(73), ['0']);
  assert.deepEqual(la.zapisi.map((z) => [z.ime, z.kod(6)[0]]), [['0', 'CONTINUOUS'], ['OSE', 'CENTER']]);
  // bez tipa koji nije pun: nema LTYPE tabele (stare predaje ostaju bajt-iste)
  const pun = DXF.entitiesToDxf({ entities: ent, layers: { '0': { name: '0', color: 7 }, OSE: { name: 'OSE', color: 1 } } });
  assert.equal(tabela(pun, 'LTYPE'), null);
  assert.ok(!/LTYPE/.test(DXF.entitiesToDxf(ent)));
  // nepoznat tip linije je greska, ne tihi pun sloj
  assert.throws(() => DXF.entitiesToDxf({ entities: ent, layers: { OSE: { name: 'OSE', linetype: 'PHANTOM' } } }), /PHANTOM/);
});

test('DXF: obrazac CENTER je isti kao crta-tacka ose na listu zadatka (svg stroke-dasharray)', () => {
  const v = vezba('V13');
  const svg = listZadatka(v, P.teloZa(v, P.parametriZa(v, '2024/0123')), { indeks: '2024/0123' });
  const m = /\.osa\{[^}]*stroke-dasharray:([^;}]+)/.exec(svg);
  assert.ok(m, 'list ima stil .osa');
  assert.deepEqual(m[1].trim().split(/\s+/).map(Number), DXF.TIPOVI_LINIJA.CENTER.obrazac.map(Math.abs));
});

test('predaja: DXF V13-V15 sa osama ima sloj OSE tipa CENTER; NEVIDLJIVE je HIDDEN u svakoj predaji (F87)', () => {
  // F87 (ideja 16.12.2026): nevidljive ivice su u AutoCAD-u isprekidane (HIDDEN), pa svaka predaja ima LTYPE tabelu
  const tipSloja = (z) => (z.ime === 'OSE' ? 'CENTER' : z.ime === 'NEVIDLJIVE' ? 'HIDDEN' : 'CONTINUOUS');
  for (const v of VEZBE) {
    const { S } = SA_VALJCIMA(v) ? kucajSaOsama(v.id, '2024/0123') : { S: { ent: [] } };
    const pk = PK.sastavi({ indeks: '2024/0123', vezba: v.id, ent: S.ent, dnevnik: '', kreirano: '2026-12-03T12:00:00.000Z' });
    const dxf = pk.paket.delovi['crtez.dxf'];
    for (const z of tabela(dxf, 'LAYER').zapisi) assert.deepEqual(z.kod(6), [tipSloja(z)], v.id + ' ' + z.ime);
    if (!SA_VALJCIMA(v)) { assert.deepEqual(tabela(dxf, 'LTYPE').zapisi.map((z) => z.ime), ['CONTINUOUS', 'HIDDEN'], v.id); continue; }
    const sloj = tabela(dxf, 'LAYER').zapisi.find((z) => z.ime === 'OSE');
    assert.deepEqual([sloj.kod(6), sloj.kod(62)], [['CENTER'], ['1']], v.id);
    assert.deepEqual(tabela(dxf, 'LTYPE').zapisi.map((z) => z.ime), ['CONTINUOUS', 'HIDDEN', 'CENTER'], v.id);
    const bez = PK.sastavi({ indeks: '2024/0123', vezba: v.id, ent: S.ent.filter((e) => e.layer !== 'OSE'), dnevnik: '', kreirano: '2026-12-03T12:00:00.000Z' });
    assert.deepEqual(tabela(bez.paket.delovi['crtez.dxf'], 'LTYPE').zapisi.map((z) => z.ime), ['CONTINUOUS', 'HIDDEN'], v.id);
    assert.ok(PK.proveri(pk.tekst).ispravan, v.id);
  }
});
