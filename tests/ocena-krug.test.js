'use strict';
/**
 * cad-lab / tests / ocena-krug.test.js
 * Ocenjivac vidi krugove i lukove (03.12.2026): visak i manjak kruga ili luka menja ocenu po duzini luka,
 * krug iz vise lukova je isti krug, sloj i poluprecnik se proveravaju, okvir pogleda odredjuju linije
 * (lukovi samo u pogledu bez linija), a ocena za same linije je ista kao pre.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../studio/komande');
const PK = require('../predaja/cadpack');
const P = require('../katalog/projekcije');
const G = require('../katalog/grader');
const { VEZBE } = require('../katalog/vezbe');

const T = (x, y) => ({ x, y });
const PI = Math.PI;
const S4 = (x1, y1, x2, y2) => ({ x1, y1, x2, y2 });
const prazno = () => ({ vidljive: [], nevidljive: [] });
/** Pogled iz duzi i lukova (vidljivi), ostali pogledi prazni. */
const samoNacrt = (duzi, lukovi = [], nevLukovi = []) => ({
  nacrt: { vidljive: duzi, nevidljive: [], lukovi: { vidljive: lukovi, nevidljive: nevLukovi } }, tlocrt: prazno(), bokocrt: prazno(),
});
const pomeriPogled = (v, dx, dy) => ({
  vidljive: v.vidljive.map((s) => S4(s.x1 + dx, s.y1 + dy, s.x2 + dx, s.y2 + dy)),
  nevidljive: v.nevidljive.map((s) => S4(s.x1 + dx, s.y1 + dy, s.x2 + dx, s.y2 + dy)),
  lukovi: { vidljive: (v.lukovi ? v.lukovi.vidljive : []).map((l) => ({ ...l, cx: l.cx + dx, cy: l.cy + dy })), nevidljive: [] },
});

// ploca 40 x 20 sa otvorom r 5 u sredini (pogled spreda kao primer oblika sa krugom)
const KVADRAT = [S4(0, 0, 40, 0), S4(40, 0, 40, 20), S4(40, 20, 0, 20), S4(0, 20, 0, 0)];
const OTVOR = { cx: 20, cy: 10, r: 5 };
const OBIM = 40 + 20 + 40 + 20;

test('manjak kruga: ocekivan krug koji nije nacrtan obara ocenu za duzinu obima', () => {
  const ocek = samoNacrt(KVADRAT, [OTVOR]);
  const ukupno = OBIM + 2 * PI * 5;
  const pun = G.oceni(ocek, { nacrt: pomeriPogled(ocek.nacrt, 100, 50) });
  assert.deepEqual([pun.poeni, pun.tacno], [100, true]);
  assert.ok(Math.abs(pun.pogledi.nacrt.vidljive.ocekivano - ukupno) < 0.01);

  const bez = G.oceni(ocek, { nacrt: pomeriPogled(samoNacrt(KVADRAT).nacrt, 100, 50) });
  assert.equal(bez.tacno, false);
  assert.equal(bez.poeni, Math.round(100 * (OBIM / ukupno)));
  assert.equal(bez.pogledi.nacrt.vidljive.nedostaje.length, 1);
  assert.deepEqual(bez.pogledi.nacrt.vidljive.nedostaje[0], { cx: 20, cy: 10, r: 5, od: 0, do: 360 });
});

test('visak kruga: krug koji vezba ne trazi kosta svoju duzinu, i van pogleda ne pomera linije', () => {
  const ocek = samoNacrt(KVADRAT);
  for (const [cx, cy, opis] of [[20, 10, 'unutra'], [-30, -30, 'levo dole, van okvira linija']]) {
    const p = pomeriPogled(samoNacrt(KVADRAT, [{ cx, cy, r: 3 }]).nacrt, 7, 7);
    const r = G.oceni(ocek, { nacrt: p });
    assert.equal(r.tacno, false, opis);
    assert.ok(Math.abs(r.visak - 2 * PI * 3) < 0.01, `${opis}: visak ${r.visak}`);
    assert.equal(r.poeni, Math.round(100 * (1 - (2 * PI * 3) / OBIM)), opis);
    assert.equal(r.pogledi.nacrt.vidljive.nedostaje.length, 0, `${opis}: linije su na mestu`);
    assert.equal(r.pogledi.nacrt.vidljive.suvisno.length, 1);
  }
});

test('krug nacrtan iz lukova (i preko ugla 0) je isti krug; pogresan poluprecnik ili centar nije', () => {
  const ocek = samoNacrt(KVADRAT, [OTVOR]);
  const sa = (lukovi) => G.oceni(ocek, { nacrt: samoNacrt(KVADRAT, lukovi).nacrt });
  assert.equal(sa([{ ...OTVOR, a: 0, b: PI }, { ...OTVOR, a: PI, b: 0 }]).poeni, 100, 'dve polovine');
  assert.equal(sa([{ ...OTVOR, a: 1.5 * PI, b: 0.5 * PI }, { ...OTVOR, a: 0.5 * PI, b: 1.5 * PI }]).poeni, 100, 'polovina preko 0');
  assert.equal(sa([{ ...OTVOR, a: 0, b: 2 }, { ...OTVOR, a: 1.5, b: 4 }, { ...OTVOR, a: 3.9, b: 0.1 }]).poeni, 100, 'preklopljeni lukovi');
  const krivR = sa([{ ...OTVOR, r: 5.5 }]);
  assert.equal(krivR.tacno, false);
  assert.ok(krivR.pogledi.nacrt.vidljive.nedostaje.length === 1 && krivR.pogledi.nacrt.vidljive.suvisno.length === 1);
  assert.ok(sa([{ ...OTVOR, cx: 21 }]).poeni < 100, 'centar pomeren 1 mm');
  assert.equal(sa([{ ...OTVOR, cx: 20.03 }]).poeni, 100, 'centar u toleranciji 0.05 mm');
  // ispravan krug i jos jedan sa centrom 1 mm dalje: drugi je visak, ne spaja se sa prvim
  const dva = sa([OTVOR, { ...OTVOR, cx: 21 }]);
  assert.equal(dva.tacno, false);
  assert.ok(Math.abs(dva.visak - 2 * PI * 5) < 0.01, `visak ${dva.visak}`);
  // ocekivani preklopljeni lukovi broje se jednom (unija), pa ih pokriva jedan luk od 0 do 270 stepeni
  const preklop = samoNacrt(KVADRAT, [{ ...OTVOR, a: 0, b: PI }, { ...OTVOR, a: PI / 2, b: 1.5 * PI }]);
  assert.ok(Math.abs(G.oceni(preklop, {}).pogledi.nacrt.vidljive.ocekivano - (OBIM + 5 * 1.5 * PI)) < 0.01);
  assert.equal(G.oceni(preklop, { nacrt: samoNacrt(KVADRAT, [{ ...OTVOR, a: 0, b: 1.5 * PI }]).nacrt }).poeni, 100);
  // tri cetvrtine kruga: nedostaje tacno cetvrtina obima, i to od 270 do 360 stepeni
  const tri = sa([{ ...OTVOR, a: 0, b: 1.5 * PI }]);
  assert.deepEqual(tri.pogledi.nacrt.vidljive.nedostaje, [{ cx: 20, cy: 10, r: 5, od: 270, do: 360 }]);
  assert.equal(tri.poeni, Math.round(100 * (1 - (2 * PI * 5) / 4 / (OBIM + 2 * PI * 5))));
  // komad koji nedostaje preko ugla 0 prijavljuje se kao jedan luk
  const preko = sa([{ ...OTVOR, a: 0.5 * PI, b: 1.5 * PI }]);
  assert.deepEqual(preko.pogledi.nacrt.vidljive.nedostaje, [{ cx: 20, cy: 10, r: 5, od: 270, do: 90 }]);
});

test('smer luka je bitan: dopuna luka (drugi deo kruga) nije trazeni luk', () => {
  const luk = { cx: 20, cy: 10, r: 5, a: 0, b: PI / 2 };
  const ocek = samoNacrt(KVADRAT, [luk]);
  assert.equal(G.oceni(ocek, { nacrt: samoNacrt(KVADRAT, [luk]).nacrt }).poeni, 100);
  const r = G.oceni(ocek, { nacrt: samoNacrt(KVADRAT, [{ ...luk, a: PI / 2, b: 0 }]).nacrt });
  assert.equal(r.tacno, false);
  assert.ok(Math.abs(r.visak - 5 * 1.5 * PI) < 0.01);
});

test('sloj je bitan: nevidljiv krug nacrtan kao vidljiv je i manjak i visak', () => {
  const ocek = samoNacrt(KVADRAT, [], [OTVOR]);
  assert.equal(G.oceni(ocek, { nacrt: samoNacrt(KVADRAT, [], [OTVOR]).nacrt }).poeni, 100);
  const r = G.oceni(ocek, { nacrt: samoNacrt(KVADRAT, [OTVOR]).nacrt });
  assert.equal(r.tacno, false);
  assert.equal(r.pogledi.nacrt.nevidljive.nedostaje.length, 1);
  assert.equal(r.pogledi.nacrt.vidljive.suvisno.length, 1);
});

test('pogled bez linija (sam krug) poravnava se po krugu', () => {
  const ocek = { nacrt: { vidljive: [], nevidljive: [], lukovi: { vidljive: [{ cx: 10, cy: 10, r: 10 }], nevidljive: [] } }, tlocrt: prazno(), bokocrt: prazno() };
  const r = G.oceni(ocek, { nacrt: { vidljive: [], nevidljive: [], lukovi: { vidljive: [{ cx: 210, cy: -40, r: 10 }], nevidljive: [] } } });
  assert.deepEqual([r.poeni, r.tacno], [100, true]);
  assert.ok(G.oceni(ocek, { nacrt: { vidljive: [], nevidljive: [], lukovi: { vidljive: [{ cx: 210, cy: -40, r: 9 }], nevidljive: [] } } }).poeni < 100);
});

test('ocena za same linije je ista kao pre: svih 13 vezbi bez kruga (V01-V12, V17), resenje, manjak i visak linije', () => {
  const bezKruga = VEZBE.filter((v) => !v.telo.valjci);   // V13-V16 traze krug: tests/vezbe-krug.test.js
  assert.deepEqual(bezKruga.map((v) => v.id), ['V01', 'V02', 'V03', 'V04', 'V05', 'V06', 'V07', 'V08', 'V09', 'V10', 'V11', 'V12', 'V17']);
  for (const v of bezKruga) {
    const TP = P.triProjekcije(P.teloZa(v, P.parametriZa(v, '2024/0123')));
    const pred = {};
    for (const p of ['nacrt', 'tlocrt', 'bokocrt']) pred[p] = { vidljive: TP.pogledi[p].vidljive.slice(), nevidljive: TP.pogledi[p].nevidljive.slice() };
    assert.equal(G.oceni(TP.pogledi, pred).poeni, 100, v.id);
    // isti predati crtez sa praznim lukovima daje isti rezultat do poslednjeg komada
    pred.nacrt.vidljive.pop(); pred.tlocrt.vidljive.push(S4(0, 0, 3, 3));
    const bez = G.oceni(TP.pogledi, pred);
    const saPraznim = G.oceni(TP.pogledi, Object.fromEntries(Object.entries(pred).map(([k, q]) => [k, { ...q, lukovi: { vidljive: [], nevidljive: [] } }])));
    assert.deepEqual(saPraznim, bez, v.id);
    assert.ok(bez.poeni < 100, v.id);
  }
});

/* ------------------------------------------------------------- iz studija */

function studio() {
  const S = { ent: [], undo: [], nextId: 1, sloj: 'VIDLJIVE', pogled: 'nacrt', kursor: T(0, 0), ortho: false, kom: null };
  const M = K.motor(S, { zapisi() {}, poruka() {}, sacuvaj() {}, zum() {}, tolerancija: () => 2 });
  const kucaj = (...redovi) => redovi.forEach((r) => M.predaj(r));
  return { S, M, kucaj };
}

test('predatoIzEntiteta: CIRCLE pun krug, ARC sa uglovima, sloj NEVIDLJIVE, XLINE se ne ocenjuje', () => {
  const ent = [
    { id: 'A', type: 'CIRCLE', center: T(1, 2), r: 3, layer: 'VIDLJIVE', pogled: 'nacrt' },
    { id: 'B', type: 'ARC', center: T(4, 5), r: 6, startAngle: 0.5, endAngle: 2, layer: 'NEVIDLJIVE', pogled: 'tlocrt' },
    { id: 'C', type: 'XLINE', p1: T(0, 0), p2: T(1, 0), layer: 'VIDLJIVE', pogled: 'nacrt' },
    { id: 'D', type: 'CIRCLE', center: T(0, 0), r: 1, layer: 'VIDLJIVE' },   // bez pogleda: ne ulazi
  ];
  const p = PK.predatoIzEntiteta(ent);
  assert.deepEqual(p.nacrt.lukovi, { vidljive: [{ cx: 1, cy: 2, r: 3 }], nevidljive: [] });
  assert.deepEqual(p.tlocrt.lukovi, { vidljive: [], nevidljive: [{ cx: 4, cy: 5, r: 6, a: 0.5, b: 2 }] });
  assert.deepEqual([p.nacrt.vidljive.length, p.bokocrt.lukovi.vidljive.length], [0, 0]);
});

test('studio: resen V01 + CIRCLE u nacrtu -> manje od 100; UNDO vraca 100', () => {
  const v = VEZBE.find((x) => x.id === 'V01');
  const TP = P.triProjekcije(P.teloZa(v, P.parametriZa(v, '2024/0123')));
  const { S, kucaj } = studio();
  for (const p of ['nacrt', 'tlocrt', 'bokocrt']) {
    S.pogled = p; const o = TP.raspored[p];
    for (const s of TP.pogledi[p].vidljive) kucaj('L', `${s.x1 + o.x},${s.y1 + o.y}`, `@${s.x2 - s.x1},${s.y2 - s.y1}`, '');
  }
  const ocena = () => G.oceni(TP.pogledi, PK.predatoIzEntiteta(S.ent));
  assert.equal(ocena().poeni, 100);
  S.pogled = 'nacrt';
  const o = TP.raspored.nacrt;
  kucaj('C', `${o.x + 10},${o.y + 5}`, '4');
  assert.equal(S.ent.filter((e) => e.type === 'CIRCLE').length, 1);
  const r = ocena();
  assert.ok(r.poeni < 100 && !r.tacno, `krug viska: ${r.poeni}`);
  assert.ok(Math.abs(r.visak - 2 * PI * 4) < 0.01);
  kucaj('U');
  assert.equal(ocena().poeni, 100);
});

test('studio: pravougaonik zaobljen FILLET-om R 5 odgovara ocekivanim lukovima (i manjak zaobljenja se vidi)', () => {
  // ocekivano: 40 x 20 sa cetiri ugla r 5
  const r5 = 5;
  const ocek = samoNacrt([S4(5, 0, 35, 0), S4(40, 5, 40, 15), S4(35, 20, 5, 20), S4(0, 15, 0, 5)], [
    { cx: 35, cy: 5, r: r5, a: 1.5 * PI, b: 0 }, { cx: 35, cy: 15, r: r5, a: 0, b: PI / 2 },
    { cx: 5, cy: 15, r: r5, a: PI / 2, b: PI }, { cx: 5, cy: 5, r: r5, a: PI, b: 1.5 * PI },
  ]);
  const { S, M, kucaj } = studio();
  kucaj('REC', '100,50', '@40,20');
  const ocena = () => G.oceni(ocek, PK.predatoIzEntiteta(S.ent));
  const ostro = ocena();
  assert.equal(ostro.tacno, false);
  assert.equal(ostro.pogledi.nacrt.vidljive.nedostaje.filter((k) => 'cx' in k).length, 4, 'nedostaju cetiri luka');
  kucaj('F', 'R', '5'); M.tacka(T(120, 50)); M.tacka(T(140, 60));
  kucaj('F'); M.tacka(T(140, 60)); M.tacka(T(120, 70));
  kucaj('F'); M.tacka(T(120, 70)); M.tacka(T(100, 60));
  const tri = ocena();
  assert.ok(tri.poeni < 100 && tri.poeni > ostro.poeni, `tri ugla: ${tri.poeni}, ostro: ${ostro.poeni}`);
  kucaj('F'); M.tacka(T(100, 60)); M.tacka(T(120, 50));
  assert.equal(S.ent.filter((e) => e.type === 'ARC').length, 4);
  const sve = ocena();
  assert.deepEqual([sve.poeni, sve.tacno], [100, true], JSON.stringify(sve.pogledi.nacrt));
});
