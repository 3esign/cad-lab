'use strict';
/**
 * cad-lab / tests / krug-luk.test.js
 * CIRCLE i ARC u studiju (03.12.2026): geometrija, komande, TRIM, OFFSET, preslikavanja,
 * izbor prozorom, hvatanje, crtanje tetivama i predaja (.cadpack sa krugom i lukom).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const GEOM = require('../core/geom');
const DOC = require('../core/doc');
const CMD = require('../core/commands');
const SN = require('../core/snaps');
const DXF = require('../core/dxf');
const K = require('../studio/komande');
const PK = require('../predaja/cadpack');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');

const T = (x, y) => ({ x, y });
const L = (id, x1, y1, x2, y2) => ({ id, type: 'LINE', p1: T(x1, y1), p2: T(x2, y2), layer: '0' });
const KR = (id, x, y, r) => ({ id, type: 'CIRCLE', center: T(x, y), r, layer: '0' });
const blizu = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const n6 = (v) => +v.toFixed(6) + 0;   // + 0 pretvara -0 u 0
const uglovi = (e) => [n6(e.startAngle), n6(e.endAngle)];
const krugJe = (e) => [n6(e.center.x), n6(e.center.y), n6(e.r)];
const PI = +Math.PI.toFixed(6), PI2 = +(Math.PI / 2).toFixed(6);

/** Studio bez stranice (isti obrazac kao komande.test.js). */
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
const krugovi = (S) => S.ent.filter((e) => e.type === 'CIRCLE');
const lukovi = (S) => S.ent.filter((e) => e.type === 'ARC');

/* ------------------------------------------------------------- geometrija */

test('geom: krug kroz tri tacke; tacke na istoj pravoj ili poklopljene -> null', () => {
  const k = GEOM.krugKrozTriTacke(T(0, 0), T(10, 10), T(20, 0));
  assert.ok(blizu(k.center.x, 10) && blizu(k.center.y, 0) && blizu(k.r, 10));
  const d = GEOM.krugKrozTriTacke(T(1000, 1000), T(1003, 1004), T(1006, 1000));   // daleko od pocetka
  assert.ok(blizu(Math.hypot(1003 - d.center.x, 1004 - d.center.y), d.r) && blizu(Math.hypot(1000 - d.center.x, 1000 - d.center.y), d.r));
  assert.equal(GEOM.krugKrozTriTacke(T(0, 0), T(5, 5), T(10, 10)), null);
  assert.equal(GEOM.krugKrozTriTacke(T(0, 0), T(0, 0), T(10, 10)), null);
});

test('doc: luk kroz tri tacke se cuva CCW bez obzira na smer zadavanja; luk od centra', () => {
  const gore = DOC.lukKrozTriTacke(T(20, 0), T(10, 10), T(0, 0));   // CCW: 0 -> pi
  const goreCw = DOC.lukKrozTriTacke(T(0, 0), T(10, 10), T(20, 0)); // CW zadat: isti luk
  assert.deepEqual(uglovi(gore), [0, PI]);
  assert.deepEqual(uglovi(goreCw), [0, PI]);
  const dole = DOC.lukKrozTriTacke(T(0, 0), T(10, -10), T(20, 0));  // donja polovina: pi -> 2pi
  assert.deepEqual(uglovi(dole), [PI, 0]);
  assert.ok(blizu(DOC.arcSweep(dole), Math.PI));
  assert.equal(DOC.lukKrozTriTacke(T(0, 0), T(5, 0), T(10, 0)), null);
  const c = DOC.lukOdCentra(T(0, 0), T(10, 0), T(0, 50));   // r iz pocetne tacke, kraj daje samo ugao
  assert.ok(blizu(c.r, 10));
  assert.deepEqual(uglovi(c), [0, PI2]);
  assert.equal(DOC.lukOdCentra(T(0, 0), T(10, 0), T(30, 0)), null, 'isti ugao');
  assert.equal(DOC.lukOdCentra(T(0, 0), T(0, 0), T(0, 5)), null, 'poluprecnik 0');
});

test('doc: krug i luk se crtaju tetivama, odstupanje ispod 1/2000 okvira, krajevi luka tacni', () => {
  const okv = { minx: 0, maxx: 200, miny: 0, maxy: 100 };
  for (const r of [0.5, 10, 80, 5000]) {
    const t = DOC.segmentiUOkviru(KR('k', 0, 0, r), okv);
    assert.ok(t.length >= 64 && t.length <= 1024, `r=${r}: ${t.length} tetiva`);
    const sagitta = r - Math.hypot((t[0][0].x + t[0][1].x) / 2, (t[0][0].y + t[0][1].y) / 2);
    assert.ok(sagitta <= Math.max(200 / 2000, r * 1e-9) + 1e-12, `r=${r}: strela ${sagitta}`);
    assert.ok(blizu(t[0][0].x, t[t.length - 1][1].x) && blizu(t[0][0].y, t[t.length - 1][1].y), 'krug je zatvoren');
  }
  const luk = { type: 'ARC', center: T(0, 0), r: 10, startAngle: Math.PI / 2, endAngle: Math.PI };
  const t = DOC.segmentiUOkviru(luk, okv);
  assert.ok(blizu(t[0][0].x, 0) && blizu(t[0][0].y, 10));
  assert.ok(blizu(t[t.length - 1][1].x, -10) && blizu(t[t.length - 1][1].y, 0));
  assert.deepEqual(DOC.segmentiUOkviru({ type: 'CIRCLE', center: T(0, 0), r: 0 }, okv), []);
});

/* ------------------------------------------------------------- CIRCLE i ARC u studiju */

test('CIRCLE: centar i poluprecnik (broj ili tacka), Precnik, 3T i 2T; svaki krug jedan UNDO', () => {
  const { S, M, kucaj, trag } = studio();
  kucaj('C', '50,50', '20');
  assert.equal(S.kom, null, 'CIRCLE se zavrsava posle jednog kruga');
  kucaj('CIRCLE', '0,0', 'D', '30');
  kucaj('C', '100,0'); M.tacka(T(103, 4));
  kucaj('C', '3P', '0,0', '10,10', '20,0');
  kucaj('C', '2T', '0,100', '@40,0');
  const k = krugovi(S).map(krugJe);
  assert.deepEqual(k, [[50, 50, 20], [0, 0, 15], [100, 0, 5], [10, 0, 10], [20, 100, 20]]);
  assert.ok(S.ent.every((e) => e.layer === 'VIDLJIVE' && e.pogled === 'nacrt' && /^S\d+$/.test(e.id)));
  assert.equal(new Set(S.ent.map((e) => e.id)).size, 5);
  assert.equal(trag.dnevnik.filter((d) => d.ev === 'krug').length, 5, 'dnevnik belezi svaki krug');
  kucaj('U');
  assert.equal(krugovi(S).length, 4);
});

test('CIRCLE: los poluprecnik i tri tacke na pravoj ne prave krug, komanda ceka ispravan unos', () => {
  const { S, M, kucaj, trag } = studio();
  kucaj('C', '0,0', '-5');
  assert.equal(S.ent.length, 0);
  assert.ok(trag.poruke.some((t) => /pozitivan/.test(t)));
  M.tacka(T(0, 0));   // poluprecnik 0
  assert.equal(S.ent.length, 0);
  assert.equal(S.undo.length, 0, 'odbijen krug ne ostavlja snimak za UNDO');
  kucaj('7');
  assert.equal(krugovi(S)[0].r, 7);
  kucaj('C', '3T', '0,0', '5,5', '10,10');
  assert.equal(S.kom.ime, 'CIRCLE');
  assert.ok(trag.poruke.some((t) => /istoj pravoj/.test(t)));
  assert.deepEqual(M.upit()[0], 'Treća tačka na krugu');
  kucaj('10,0');
  assert.equal(krugovi(S).length, 2);
});

test('ARC: tri tacke i Centar/pocetak/kraj; upiti i opcija Centar', () => {
  const { S, M, kucaj } = studio();
  M.pokreni('ARC');
  assert.deepEqual(M.upit(), ['Početna tačka luka ili [Centar]', [['Centar', 'C']]]);
  kucaj('0,0', '10,10');
  assert.equal(M.upit()[0], 'Krajnja tačka luka');
  kucaj('20,0');
  assert.equal(S.kom, null);
  kucaj('A', 'C', '100,0', '@10,0');
  assert.equal(M.upit()[0], 'Krajnja tačka luka (luk ide suprotno kazaljci)');
  kucaj('100,30');
  const [a, b] = lukovi(S);
  assert.deepEqual([krugJe(a), uglovi(a)], [[10, 0, 10], [0, PI]]);
  assert.deepEqual([krugJe(b), uglovi(b)], [[100, 0, 10], [0, PI2]]);
  kucaj('A', '0,0', '5,0', '10,0');   // na istoj pravoj
  assert.equal(S.kom.ime, 'ARC');
  assert.equal(lukovi(S).length, 2);
  kucaj('10,-10');
  assert.equal(lukovi(S).length, 3);
});

test('pregled: gumeni krug i luk prate kursor', () => {
  const { M, kucaj } = studio();
  const okv = { minx: -50, maxx: 50, miny: -50, maxy: 50 };
  kucaj('C', '0,0');
  const p = M.pregled(T(10, 0), okv);
  assert.deepEqual(p[0], [T(0, 0), T(10, 0)], 'prva duz je poluprecnik');
  assert.ok(p.length > 64 && p.slice(1).every(([a]) => blizu(Math.hypot(a.x, a.y), 10)));
  kucaj('', 'A', '0,0');
  assert.deepEqual(M.pregled(T(5, 5), okv), [[T(0, 0), T(5, 5)]]);
  kucaj('10,10');
  const l = M.pregled(T(20, 0), okv);
  assert.ok(l.length > 10 && l.every(([a]) => blizu(Math.hypot(a.x - 10, a.y), 10)));
});

/* ------------------------------------------------------------- TRIM */

test('TRIM: krug presecen precnikom postaje polukrug; luk se deli izmedju dva preseka', () => {
  const r1 = CMD.trimAt([KR('K', 0, 0, 10), L('A', -20, 0, 20, 0)], T(0, -10));
  assert.deepEqual(r1.remove, ['K']);
  assert.deepEqual(r1.replace.map((e) => [e.type, ...uglovi(e)]), [['ARC', 0, PI]]);
  assert.equal(r1.replace[0].id, undefined, 'deo dobija novu oznaku u crtezu');
  const r2 = CMD.trimAt([KR('K', 0, 0, 10), L('A', -20, 5, 20, 5)], T(0, -10));   // tetiva gore: ostaje mali gornji luk
  assert.deepEqual(r2.replace.map(uglovi), [[+(Math.PI / 6).toFixed(6), +(5 * Math.PI / 6).toFixed(6)]]);
  const luk = { id: 'Q', type: 'ARC', center: T(0, 0), r: 10, startAngle: 0, endAngle: Math.PI };
  const r3 = CMD.trimAt([luk, L('A', -5, -20, -5, 20), L('B', 5, -20, 5, 20)], T(0, 10));
  assert.deepEqual(r3.replace.map(uglovi), [[0, +(Math.PI / 3).toFixed(6)], [+(2 * Math.PI / 3).toFixed(6), PI]]);
  const r4 = CMD.trimAt([luk, L('A', 0, -20, 0, 20)], T(-7.07, 7.07));   // jedan presek: brise do kraja
  assert.deepEqual(r4.replace.map(uglovi), [[0, PI2]]);
});

test('TRIM: krug sa jednim presekom, bez preseka ili klik na presek -> greska bez izmene', () => {
  assert.match(CMD.trimAt([KR('K', 0, 0, 10), L('A', 0, 0, 20, 0)], T(0, -10)).error, /bar dva/);
  assert.match(CMD.trimAt([KR('K', 0, 0, 10), L('A', 30, 0, 40, 0)], T(0, -10)).error, /nema preseka/);
  assert.match(CMD.trimAt([KR('K', 0, 0, 10), L('A', -20, 0, 20, 0)], T(10, 0)).error, /bas na preseku/);
  assert.equal(CMD.trimAt([KR('K', 0, 0, 10), L('A', -20, 0, 20, 0)], T(10, 0.5)).error, null, 'klik blizu preseka (ne na njemu) odseca');
  const luk = { id: 'Q', type: 'ARC', center: T(0, 0), r: 10, startAngle: 0, endAngle: Math.PI };
  assert.match(CMD.trimAt([luk, L('A', -20, 0, 20, 0)], T(0, 10)).error, /nema preseka/, 'presek na kraju luka ne sece luk');
});

test('TRIM u studiju: dva kruga se seku -> svaki postaje luk, UNDO vraca krug', () => {
  const { S, M, kucaj } = studio();
  kucaj('C', '0,0', '10', 'C', '10,0', '10');
  kucaj('TR'); M.tacka(T(-10, 0)); M.tacka(T(20, 0)); kucaj('');
  assert.equal(krugovi(S).length, 0);
  const [a, b] = lukovi(S);
  assert.deepEqual(uglovi(a), [+(5 * Math.PI / 3).toFixed(6), +(Math.PI / 3).toFixed(6)], 'levi krug: ostaje desni luk (kroz 0)');
  assert.deepEqual(uglovi(b), [+(2 * Math.PI / 3).toFixed(6), +(4 * Math.PI / 3).toFixed(6)]);
  assert.ok(S.ent.every((e) => e.layer === 'VIDLJIVE' && e.pogled === 'nacrt'), 'deo zadrzava sloj i pogled');
  kucaj('U');
  assert.deepEqual(S.ent.map((e) => e.type), ['CIRCLE', 'ARC']);
});

/* ------------------------------------------------------------- OFFSET i preslikavanja */

test('OFFSET: krug spolja i unutra prema strani klika; preveliko rastojanje ka unutra ne pravi nista', () => {
  const { S, M, kucaj, trag } = studio();
  kucaj('C', '0,0', '20', 'O', '5');
  M.tacka(T(20, 0)); M.tacka(T(40, 0));   // spolja
  M.tacka(T(0, 20)); M.tacka(T(0, 1));    // unutra
  kucaj('');
  assert.deepEqual(krugovi(S).map((e) => e.r), [20, 25, 15]);
  const pre = S.undo.length;
  kucaj('O', '30'); M.tacka(T(20, 0)); M.tacka(T(0, 0)); kucaj('');
  assert.equal(krugovi(S).length, 3);
  assert.equal(S.undo.length, pre, 'bez snimka kad nema offseta');
  assert.ok(trag.poruke.some((t) => /veće od poluprečnika/.test(t)));
  kucaj('A', '0,0', '10,10', '20,0', 'O', '2'); M.tacka(T(10, 10)); M.tacka(T(10, 15)); kucaj('');
  const l = lukovi(S);
  assert.deepEqual(l.map((e) => [e.r, ...uglovi(e)]), [[10, 0, PI], [12, 0, PI]]);
});

test('MOVE, COPY, MIRROR i polarni ARRAY rade na krugu i luku; ogledalo obrce smer luka', () => {
  const { S, M, kucaj } = studio();
  kucaj('C', '10,10', '5', 'A', 'C', '0,0', '10,0', '0,10');   // luk 0..90
  kucaj('M'); M.tacka(T(15, 10)); kucaj('', '0,0', '@0.1234567,0');
  assert.deepEqual(krugovi(S)[0].center, T(10.123457, 10), 'centar zaokruzen na 1e-6');
  kucaj('MI'); M.tacka(T(7.07, 7.07)); kucaj('', '0,0', '0,10', 'N');   // ogledalo luka preko ose y
  const [luk, slika] = lukovi(S);
  assert.deepEqual(uglovi(luk), [0, PI2]);
  assert.deepEqual(uglovi(slika), [PI2, PI], 'slika luka 0..90 preko ose y je 90..180 (CCW)');
  kucaj('CO'); M.tacka(T(15.123457, 10)); kucaj('', '0,0', '@0,20', '');
  assert.deepEqual(krugovi(S).map((e) => e.center), [T(10.123457, 10), T(10.123457, 30)]);
  kucaj('AR'); M.tacka(T(15.123457, 30)); kucaj('', 'PO', '0,0', '4', '');
  assert.equal(krugovi(S).length, 5);
  assert.ok(krugovi(S).every((e) => e.r === 5));
  const naMikron = (v) => v === +v.toFixed(6);
  assert.ok(krugovi(S).every((e) => naMikron(e.center.x) && naMikron(e.center.y)), 'centri posle rotacije zaokruzeni na 1e-6 mm');
});

test('ERASE prozorom: krug ceo u prozoru se bira, presecanje bira i krug koji prozor sece', () => {
  const { S, M, kucaj } = studio();
  kucaj('C', '0,0', '10', 'A', '30,0', '40,10', '50,0');
  kucaj('E'); M.tacka(T(-20, -20)); M.tacka(T(5, 20));   // prozor sleva nadesno, krug nije ceo
  assert.equal(S.ent.length, 2);
  M.tacka(T(-20, -20)); M.tacka(T(15, 20));               // ceo krug
  assert.deepEqual(S.ent.map((e) => e.type), ['ARC']);
  M.tacka(T(45, 5)); M.tacka(T(35, 12));                  // presecanje zdesna nalevo: luk prolazi kroz prozor, nije ceo u njemu
  assert.equal(S.ent.length, 0);
});

test('hvatanje: centar i kvadranti kruga, krajevi i sredina luka, presek kruga i linije', () => {
  const ent = [KR('K', 0, 0, 10), { id: 'Q', type: 'ARC', center: T(50, 0), r: 10, startAngle: 0, endAngle: Math.PI }, L('A', -20, 5, 30, 5)];
  const nadji = (p) => SN.findSnap(ent, { p, tol: 2, enabled: ['END', 'MID', 'CEN', 'QUAD', 'INT'] });
  assert.equal(nadji(T(0.5, 0.5)).kind, 'CEN');
  const q = nadji(T(0.5, 9.5));
  assert.ok(q.kind === 'QUAD' && blizu(q.point.x, 0) && blizu(q.point.y, 10), JSON.stringify(q));
  assert.equal(nadji(T(59.5, 0.5)).kind, 'END');
  assert.equal(nadji(T(50.3, 9.6)).kind, 'MID');
  const int = nadji(T(8.5, 5.3));   // linija y=5 sece krug u (+-8.66, 5)
  assert.ok(int.kind === 'INT' && blizu(int.point.x, Math.sqrt(75)) && blizu(int.point.y, 5), JSON.stringify(int));
});

/* ------------------------------------------------------------- LINE: opcije C i U */

test('LINE: C i U posle prve tacke su opcije LINE-a, ne CIRCLE ni globalni UNDO', () => {
  const { S, kucaj, trag } = studio();
  kucaj('C', '0,0', '5');   // krug koji globalni UNDO ne sme da obrise
  kucaj('L', '0,0', 'U');
  assert.equal(S.kom.ime, 'LINE');
  assert.equal(krugovi(S).length, 1);
  assert.ok(trag.poruke.some((t) => /Nema linije/.test(t)));
  kucaj('@10,0', 'C');
  assert.equal(S.kom.ime, 'LINE', 'Zatvori sa jednom linijom ne pokrece CIRCLE');
  assert.ok(trag.poruke.some((t) => /bar dve linije/.test(t)));
  kucaj('@0,10', 'C');
  assert.equal(S.kom, null);
  assert.equal(S.ent.filter((e) => e.type === 'LINE').length, 3);
});

/* ------------------------------------------------------------- predaja */

function resenje(vezbaId, indeks) {
  const v = VEZBE.find((x) => x.id === vezbaId);
  const Tp = P.triProjekcije(P.teloZa(v, P.parametriZa(v, indeks)));
  const ent = [];
  for (const p of ['nacrt', 'tlocrt', 'bokocrt']) {
    const o = Tp.raspored[p];
    for (const tip of ['vidljive', 'nevidljive']) for (const s of Tp.pogledi[p][tip]) {
      ent.push({ id: 'E' + ent.length, type: 'LINE', p1: T(s.x1 + o.x, s.y1 + o.y), p2: T(s.x2 + o.x, s.y2 + o.y), layer: tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE', pogled: p });
    }
  }
  return ent;
}

test('.cadpack: krug i luk ulaze u crtez.json i DXF i u ocenu (visak kruga i luka); samo linije = isti manifest kao pre', () => {
  const linije = resenje('V01', '2024/0123');
  const krug = { id: 'K1', type: 'CIRCLE', center: T(200, 200), r: 7.5, layer: 'VIDLJIVE', pogled: 'nacrt' };
  const luk = { id: 'K2', type: 'ARC', center: T(250, 200), r: 4, startAngle: 0, endAngle: Math.PI / 2, layer: 'VIDLJIVE', pogled: 'nacrt' };
  const xl = { id: 'X1', type: 'XLINE', p1: T(0, 0), p2: T(1, 0), layer: 'VIDLJIVE', pogled: 'nacrt' };
  const ulaz = (ent) => ({ indeks: '2024/0123', vezba: 'V01', ent, dnevnik: '', kreirano: '2026-12-03T10:00:00.000Z' });

  const samo = PK.sastavi(ulaz(linije));
  assert.deepEqual(Object.keys(samo.paket.manifest.ocena_studija), ['poeni', 'tacno', 'pokrivenost', 'visak', 'linija']);

  const p = PK.sastavi(ulaz([...linije, krug, luk, xl]));
  const o = p.paket.manifest.ocena_studija;
  // od 03.12.2026 ocenjivac vidi krugove i lukove: suvisan krug r 7.5 i cetvrtina luka r 4 su visak po duzini
  const visak = 2 * Math.PI * 7.5 + 4 * Math.PI / 2;
  assert.deepEqual([o.linija, o.krugova, o.lukova, o.tacno], [linije.length, 1, 1, false]);
  assert.ok(Math.abs(o.visak - visak) < 0.01, `visak ${o.visak} != ${visak.toFixed(2)}`);
  const ukupno = linije.reduce((t, e) => t + Math.hypot(e.p2.x - e.p1.x, e.p2.y - e.p1.y), 0);   // V01: nema preklopa linija
  assert.equal(o.poeni, Math.round(100 * (1 - visak / ukupno)));
  assert.ok(o.poeni < 100);
  const crtez = JSON.parse(p.paket.delovi['crtez.json']).entiteti;
  assert.deepEqual(crtez.map((e) => e.type).filter((t) => t !== 'LINE'), ['CIRCLE', 'ARC'], 'XLINE ne ulazi');
  const dx = DXF.parseDxf(p.paket.delovi['crtez.dxf']);
  const dk = dx.find((e) => e.type === 'CIRCLE'), dl = dx.find((e) => e.type === 'ARC');
  assert.deepEqual([dk.center, dk.r], [T(200, 200), 7.5]);
  assert.ok(blizu(dl.startAngle, 0) && blizu(dl.endAngle, Math.PI / 2) && dl.r === 4);
  const pr = PK.proveri(p.tekst);
  assert.ok(pr.ispravan, pr.greske.join('; '));
  assert.equal(pr.ocena.poeni, o.poeni, 'provera ponovo racuna istu ocenu, sa krugom i lukom');

  // luk izbrisan iz DXF-a (i hesevi prepisani): provera broji po tipu; zaglavlje ostaje isto kao u crtez.json (F21)
  const a = JSON.parse(p.tekst);
  a.delovi['crtez.dxf'] = DXF.entitiesToDxf({ entities: dx.filter((e) => e.type !== 'ARC'), layers: {}, zaglavlje: JSON.parse(p.paket.delovi['crtez.json']).zaglavlje });
  const d = a.manifest.delovi.find((x) => x.ime === 'crtez.dxf');
  d.sha256 = PK.sha256(a.delovi['crtez.dxf']); d.bajtova = PK.utf8(a.delovi['crtez.dxf']).length;
  a.manifest_sha256 = PK.sha256(PK.kanonski(a.manifest));
  const ra = PK.proveri(a);
  assert.deepEqual(ra.greske, ['DXF ima 0 lukova, crtez.json 1']);
});
