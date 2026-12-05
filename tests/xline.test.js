'use strict';
/**
 * cad-lab / tests / xline.test.js
 * XLINE i RAY (jezgro i studio) i izbor objekata prozorom (03.12.2026).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const DOC = require('../core/doc');
const CMD = require('../core/commands');
const SN = require('../core/snaps');
const K = require('../studio/komande');

const T = (x, y) => ({ x, y });
const L = (id, x1, y1, x2, y2) => ({ id, type: 'LINE', p1: T(x1, y1), p2: T(x2, y2), layer: '0' });
const XL = (id, x1, y1, x2, y2) => ({ ...L(id, x1, y1, x2, y2), type: 'XLINE' });
const RAY = (id, x1, y1, x2, y2) => ({ ...L(id, x1, y1, x2, y2), type: 'RAY' });
const okrugli = (p) => ({ x: +p.x.toFixed(9), y: +p.y.toFixed(9) });
/** Smer prave kao jedinicni vektor (za poredjenje bez obzira na izabranu drugu tacku). */
const smer = (e) => { const d = Math.hypot(e.p2.x - e.p1.x, e.p2.y - e.p1.y); return okrugli({ x: (e.p2.x - e.p1.x) / d, y: (e.p2.y - e.p1.y) / d }); };

function studio() {
  const S = { ent: [], undo: [], nextId: 1, sloj: 'VIDLJIVE', pogled: 'nacrt', kursor: T(0, 0), ortho: false, kom: null };
  const trag = { dnevnik: [], poruke: [] };
  const M = K.motor(S, {
    zapisi: (ev, d) => trag.dnevnik.push({ ev, ...d }),
    poruka: (t) => trag.poruke.push(t),
    sacuvaj() {}, zum() {},
    tolerancija: () => 2,
  });
  const kucaj = (...redovi) => redovi.forEach((r) => M.predaj(r));
  return { S, M, trag, kucaj };
}

/* ------------------------------------------------------------------ jezgro */

test('XLINE/RAY: presek van dve zadate tacke, RAY nema presek iza pocetka', () => {
  const v = L('v', 50, -5, 50, 5), w = L('w', -50, -5, -50, 5);
  assert.deepEqual(DOC.intersectPair(XL('x', 0, 0, 1, 0), v).map(okrugli), [T(50, 0)]);
  assert.deepEqual(DOC.intersectPair(XL('x', 0, 0, 1, 0), w).map(okrugli), [T(-50, 0)]);
  assert.deepEqual(DOC.intersectPair(RAY('r', 0, 0, 1, 0), v).map(okrugli), [T(50, 0)]);
  assert.deepEqual(DOC.intersectPair(RAY('r', 0, 0, 1, 0), w), [], 'RAY ne ide unazad');
  assert.deepEqual(DOC.intersectPair(L('l', 0, 0, 1, 0), v), [], 'LINE ostaje ogranicena');
  assert.deepEqual(DOC.intersectPair(XL('a', 0, 0, 1, 1), XL('b', 10, 0, 11, -1)).map(okrugli), [T(5, 5)]);
});

test('XLINE/RAY: najbliza tacka, krajevi i hvatanje (INT da, MID ne, END samo RAY)', () => {
  assert.deepEqual(okrugli(DOC.closestPointOn(XL('x', 0, 0, 1, 0), T(100, 7))), T(100, 0));
  assert.deepEqual(okrugli(DOC.closestPointOn(RAY('r', 0, 0, 1, 0), T(-10, 3))), T(0, 0));
  assert.deepEqual(DOC.endpoints(XL('x', 0, 0, 1, 0)), []);
  assert.deepEqual(DOC.endpoints(RAY('r', 2, 3, 4, 3)), [T(2, 3)]);
  const ent = [XL('x', 0, 0, 1, 0), L('v', 80, -5, 80, 15)];   // sredina (80,5) nije presek
  const s = SN.findSnap(ent, { p: T(80.4, 0.3), tol: 2, enabled: ['END', 'MID', 'INT'] });
  assert.equal(s.kind, 'INT');
  assert.deepEqual(okrugli(s.point), T(80, 0));
  const k = SN.snapCandidates([XL('x', 0, 0, 10, 0), RAY('r', 0, 5, 10, 5)], { p: T(5, 0), grid: false, enabled: ['END', 'MID'] });
  assert.deepEqual(k.map((c) => `${c.kind}:${c.e.id}`), ['END:r'], 'XLINE nema ni kraj ni sredinu; RAY ima samo pocetak');
});

test('TRIM: XLINE odsecen u sredini daje dva RAY-a, RAY odsecen na kraju postaje LINE', () => {
  const ent = [XL('x', 0, 0, 1, 0), L('a', 30, -5, 30, 5), L('b', 70, -5, 70, 5)];
  const r = CMD.trimAt(ent, T(50, 0.2));
  assert.equal(r.error, null);
  assert.deepEqual(r.remove, ['x']);
  const zraci = r.replace.map((e) => ({ type: e.type, p1: okrugli(e.p1), smer: smer(e) })).sort((a, b) => a.p1.x - b.p1.x);
  assert.deepEqual(zraci, [
    { type: 'RAY', p1: T(30, 0), smer: T(-1, 0) },
    { type: 'RAY', p1: T(70, 0), smer: T(1, 0) },
  ]);
  assert.ok(r.replace.every((e) => e.id === undefined && e.layer === '0'), 'delovi bez oznake, sloj ostaje');
  const desni = { ...r.replace.find((e) => e.p1.x === 70), id: 'r' };
  const r2 = CMD.trimAt([desni, ent[2], L('c', 100, -5, 100, 5)], T(120, 0));
  assert.deepEqual(r2.replace.map((e) => [e.type, okrugli(e.p1), okrugli(e.p2)]), [['LINE', T(70, 0), T(100, 0)]]);
  // klik izmedju pocetka i prvog preseka: RAY gubi pocetak i ostaje RAY od preseka
  const r3 = CMD.trimAt([desni, ent[2], L('c', 100, -5, 100, 5)], T(85, 0));
  assert.deepEqual(r3.replace.map((e) => [e.type, okrugli(e.p1), smer(e)]), [['RAY', T(100, 0), T(1, 0)]]);
});

test('XLINE/RAY: odsecanje okvirom za crtanje (Liang-Barsky)', () => {
  const okv = { minx: 0, miny: 0, maxx: 10, maxy: 10 };
  assert.deepEqual(DOC.segmentiUOkviru(XL('x', 2, 2, 3, 3), okv).map((s) => s.map(okrugli)), [[T(0, 0), T(10, 10)]]);
  assert.deepEqual(DOC.segmentiUOkviru(RAY('r', 5, 5, 6, 5), okv).map((s) => s.map(okrugli)), [[T(5, 5), T(10, 5)]]);
  assert.deepEqual(DOC.segmentiUOkviru(RAY('r', 5, 5, 4, 5), okv).map((s) => s.map(okrugli)), [[T(5, 5), T(0, 5)]]);
  assert.deepEqual(DOC.segmentiUOkviru(XL('x', 0, 20, 1, 20), okv), [], 'prava van okvira');
  assert.deepEqual(DOC.segmentiUOkviru(RAY('r', 20, 5, 21, 5), okv), [], 'zrak koji beži od okvira');
  assert.deepEqual(DOC.segmentiUOkviru(L('l', 1, 1, 50, 1), okv), [[T(1, 1), T(50, 1)]], 'LINE se ne odseca');
});

test('XLINE: MOVE, MIRROR i OFFSET zadrzavaju tip i pravac', () => {
  const x = XL('x', 0, 0, 10, 0);
  const [m] = CMD.moveEntities([x], 0, 10);
  assert.deepEqual([m.type, m.p1, m.p2], ['XLINE', T(0, 10), T(10, 10)]);
  const [o] = CMD.offsetEntity(x, 5);
  assert.deepEqual([o.type, okrugli(o.p1)], ['XLINE', T(0, 5)]);
  const [g] = CMD.mirrorEntities([RAY('r', 0, 0, 1, 1)], T(0, 0), T(1, 0));
  assert.deepEqual([g.type, okrugli(g.p2)], ['RAY', T(1, -1)]);
});

test('prozor: sleva nadesno ceo objekat, zdesna nalevo i presecanje; XLINE samo presecanjem', () => {
  const kratka = L('k', 1, 1, 2, 2), duga = L('d', 1, 1, 5, 5), x = XL('x', 0, 1.5, 1, 1.5), daleko = XL('f', 0, 50, 1, 50);
  const W = (e) => DOC.uProzoru(e, T(0, 0), T(3, 3), false), C = (e) => DOC.uProzoru(e, T(3, 3), T(0, 0), true);
  assert.deepEqual([kratka, duga, x, daleko].map(W), [true, false, false, false]);
  assert.deepEqual([kratka, duga, x, daleko].map(C), [true, true, true, false]);
  assert.equal(DOC.uProzoru(L('o', -5, -5, 10, 10), T(0, 0), T(3, 3), true), true, 'linija koja prolazi kroz prozor');
  assert.equal(DOC.uProzoru(RAY('r', 1, 1, 2, 1), T(0, 0), T(3, 3), false), false, 'RAY nikad ceo u prozoru');
});

/* ----------------------------------------------------------------- studio */

test('XLINE u studiju: prva tacka pa tacke kroz nju; Enter zavrsava; UNDO po pravoj', () => {
  const { S, M, trag, kucaj } = studio();
  kucaj('XL');
  assert.deepEqual(M.upit(), ['Tačka ili [Hor/Ver/Ugao]', [['Hor', 'H'], ['Ver', 'V'], ['Ugao', 'A']]]);
  kucaj('0,0');
  assert.equal(M.upit()[0], 'Kroz tačku (↵ kraj)');
  assert.deepEqual(M.oslonac(), T(0, 0));
  const okv = { minx: -10, miny: -10, maxx: 10, maxy: 10 };
  assert.deepEqual(M.pregled(T(5, 5), okv).map((s) => s.map(okrugli)), [[T(-10, -10), T(10, 10)]], 'gumena prava ide preko celog pogleda');
  kucaj('10,10', '20,0');
  assert.equal(S.kom.ime, 'XLINE', 'posle prave komanda ceka sledecu tacku');
  kucaj('0,0');
  assert.match(trag.poruke.at(-1), /razlikovati/);
  kucaj('');
  assert.equal(S.kom, null);
  assert.deepEqual(S.ent.map((e) => [e.type, e.p1, smer(e)]), [['XLINE', T(0, 0), okrugli(T(Math.SQRT1_2, Math.SQRT1_2))], ['XLINE', T(0, 0), T(1, 0)]]);
  assert.ok(S.ent.every((e) => e.layer === 'VIDLJIVE' && e.pogled === 'nacrt'));
  assert.equal(trag.dnevnik.filter((d) => d.ev === 'xlinija').length, 2);
  assert.equal(S.undo.length, 2, 'odbijena tacka ne pravi snimak za UNDO');
  kucaj('U');
  assert.equal(S.ent.length, 1);
});

test('XLINE u studiju: Hor, Ver i Ugao kao u AutoCAD-u', () => {
  const { S, M, trag, kucaj } = studio();
  kucaj('XLINE', 'H', '0,5', '7,15', '');
  kucaj('XL', 'v', '7,0', '');
  kucaj('XL', 'A');
  assert.equal(M.upit()[0], 'Ugao prave u stepenima');
  kucaj('abc');
  assert.match(trag.poruke.at(-1), /broj stepeni/);
  kucaj('30');
  assert.equal(M.upit()[0], 'Kroz tačku (30°) (↵ kraj)');
  kucaj('0,0', '');
  assert.deepEqual(S.ent.map((e) => [e.p1, smer(e)]), [
    [T(0, 5), T(1, 0)], [T(7, 15), T(1, 0)], [T(7, 0), T(0, 1)],
    [T(0, 0), okrugli(T(Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)))],
  ]);
  assert.ok(S.ent.every((e) => e.type === 'XLINE'));
});

test('izbor prozorom: sleva nadesno samo celi objekti, zdesna nalevo i preseceni; kucane tacke rade isto', () => {
  const { S, M, trag, kucaj } = studio();
  kucaj('L', '0,0', '@10,0', '', 'L', '0,5', '@30,0', '', 'XL', 'H', '0,8', '');
  const [a, b, x] = S.ent.map((e) => e.id);
  kucaj('M'); M.tacka(T(-5, -5));   // u prazno (tolerancija izbora je 2 mm)
  assert.equal(M.upit()[0], 'Suprotan ugao prozora');
  assert.deepEqual(M.prozor(T(15, 6)), { a: T(-5, -5), b: T(15, 6), presecanje: false });
  assert.equal(M.prozor(T(-9, 6)).presecanje, true);
  assert.deepEqual(M.pregled(T(15, 6)), [], 'u izboru nema gumene linije komande');
  M.tacka(T(15, 6));
  assert.deepEqual(S.kom.izbor, [a], 'prozor: duga linija i prava nisu cele u prozoru');
  kucaj('25,12', '-2,4');   // presecanje kucanim tackama
  assert.deepEqual(S.kom.izbor, [a, b, x]);
  assert.match(trag.poruke.at(-1), /Izabrano objekata: 3/);
  const pr = trag.dnevnik.filter((d) => d.ev === 'prozor');
  assert.deepEqual(pr.map((d) => d.presecanje), [false, true]);
  kucaj('', '0,0', '@0,100');
  assert.equal(S.kom, null);
  assert.deepEqual(S.ent.map((e) => e.p1.y), [100, 105, 108], 'MOVE pomera sve izabrano, i pravu');
});

test('izbor prozorom: ERASE brise sve iz prozora jednim potezom; jedan UNDO vraca sve', () => {
  const { S, M, trag, kucaj } = studio();
  kucaj('REC', '0,0', '@20,10', 'L', '50,0', '@5,0', '');
  kucaj('E'); M.tacka(T(25, 12)); M.tacka(T(-1, -1));   // presecanje preko celog pravougaonika
  assert.equal(S.ent.length, 1);
  assert.deepEqual(trag.dnevnik.filter((d) => d.ev === 'brisanje').at(-1).ids.length, 4);
  assert.equal(S.kom.ime, 'ERASE', 'ERASE ceka sledeci izbor');
  kucaj('', 'U');
  assert.equal(S.ent.length, 5);
});

test('izbor prozorom: Esc/Enter usred prozora i COPY/MIRROR/ARRAY dele isti izbor', () => {
  const { S, M, kucaj } = studio();
  kucaj('L', '0,0', '@10,0', '');
  for (const kom of ['CO', 'MI', 'AR']) {
    kucaj(kom); M.tacka(T(-5, -5));
    kucaj('');   // Enter dok prozor ceka: nista nije izabrano, komanda se zavrsava
    assert.equal(S.kom, null, kom);
  }
  kucaj('CO'); M.tacka(T(-5, -5)); M.tacka(T(11, 1)); kucaj('', '0,0', '@0,10', '');
  kucaj('AR', '-5,-5', '11,11', '', 'R', '1', '3', '20');
  assert.deepEqual(S.ent.map((e) => e.p1.y).sort((p, q) => p - q), [0, 10, 20, 30, 40, 50]);
});

/* ------------------------------------------------------- V07 i predaja */

test('vezba V07: ivica tlocrta iz XLINE + dva TRIM-a; pomocne prave se ne ocenjuju ni predaju', () => {
  const { VEZBE } = require('../katalog/vezbe');
  const P = require('../katalog/projekcije'), G = require('../katalog/grader');
  const PK = require('../predaja/cadpack');
  const v = VEZBE.find((q) => q.id === 'V07');
  assert.ok(v.komande.includes('XLINE'));
  const indeks = '2024/0123';
  const Tp = P.triProjekcije(P.teloZa(v, P.parametriZa(v, indeks)));
  const { S, M, kucaj } = studio();
  const pomak = { nacrt: T(0, 0), tlocrt: T(0, -100), bokocrt: T(150, 0) };
  const sve = [];
  for (const pogled of ['nacrt', 'tlocrt', 'bokocrt']) {
    for (const tip of ['vidljive', 'nevidljive']) {
      for (const s of Tp.pogledi[pogled][tip]) {
        const o = pomak[pogled];
        sve.push({ pogled, sloj: tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE', a: T(s.x1 + o.x, s.y1 + o.y), b: T(s.x2 + o.x, s.y2 + o.y) });
      }
    }
  }
  // najkraca vertikalna vidljiva ivica tlocrta (ivica izreza); klik TRIM-a 2 mm iza kraja ne sme pasti na kolinearnu liniju
  const udaljenost = (p, q) => { const n = DOC.closestPointOn(L('', q.a.x, q.a.y, q.b.x, q.b.y), p); return Math.hypot(n.x - p.x, n.y - p.y); };
  const naLiniji = (p, bez) => sve.some((q) => q !== bez && udaljenost(p, q) < 1e-6);
  const duzina = (q) => Math.abs(q.a.y - q.b.y);
  const ivica = sve.filter((q) => q.pogled === 'tlocrt' && q.sloj === 'VIDLJIVE' && q.a.x === q.b.x).sort((p, q) => duzina(p) - duzina(q))
    .find((q) => !naLiniji(T(q.a.x, Math.max(q.a.y, q.b.y) + 2), q) && !naLiniji(T(q.a.x, Math.min(q.a.y, q.b.y) - 2), q));
  assert.ok(ivica, 'V07 ima vertikalnu ivicu tlocrta za proveru');
  for (const q of sve) {
    if (q === ivica) continue;
    S.pogled = q.pogled; S.sloj = q.sloj;
    kucaj('L', `${q.a.x},${q.a.y}`, `${q.b.x},${q.b.y}`, '');
  }
  S.pogled = 'tlocrt'; S.sloj = 'VIDLJIVE';
  const ocena = () => G.oceni(Tp.pogledi, PK.predatoIzEntiteta(S.ent));
  kucaj('XL', 'V', `${ivica.a.x},${ivica.a.y}`, '');
  assert.ok(ocena().poeni < 100, 'sama pomocna prava nije ivica');
  const x = ivica.a.x, gore = Math.max(ivica.a.y, ivica.b.y), dole = Math.min(ivica.a.y, ivica.b.y);
  kucaj('TR'); M.tacka(T(x, gore + 2)); M.tacka(T(x, dole - 2)); kucaj('');
  const nova = S.ent.filter((e) => e.type === 'LINE' && e.p1.x === x && e.p2.x === x && Math.min(e.p1.y, e.p2.y) === dole && Math.max(e.p1.y, e.p2.y) === gore);
  assert.equal(nova.length, 1, 'TRIM je od prave napravio tacno tu ivicu');
  kucaj('XL', 'H', '0,-30', '');   // ostavljena pomocna prava
  assert.ok(S.ent.some((e) => e.type === 'RAY') && S.ent.some((e) => e.type === 'XLINE'));
  const r = ocena();
  assert.equal(r.poeni, 100, JSON.stringify(r.pogledi));
  const pk = PK.sastavi({ indeks, vezba: 'V07', ent: S.ent, dnevnik: '' });
  const linija = S.ent.filter((e) => e.type === 'LINE').length;
  assert.equal(pk.paket.manifest.ocena_studija.linija, linija);
  assert.ok(!/\nXLINE\n|\nRAY\n/.test(pk.paket.delovi['crtez.dxf']), 'R12 DXF nema XLINE ni RAY');
  const pr = PK.proveri(pk.tekst);
  assert.ok(pr.ispravan && pr.ocena.poeni === 100);
});
