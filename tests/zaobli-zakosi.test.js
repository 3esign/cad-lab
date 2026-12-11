'use strict';
/**
 * cad-lab / tests / zaobli-zakosi.test.js
 * FILLET i CHAMFER u studiju (03.12.2026): ugao dve linije po strani klika (produzenje,
 * odsecanje ukrstenih), poluprecnik 0, kosi ugao, greske, komande, slojevi, UNDO,
 * vezba resena FILLET-om 0 i predaja luka.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const CMD = require('../core/commands');
const DOC = require('../core/doc');
const K = require('../studio/komande');
const PK = require('../predaja/cadpack');
const P = require('../katalog/projekcije');
const G = require('../katalog/grader');
const { VEZBE } = require('../katalog/vezbe');

const T = (x, y) => ({ x, y });
const L = (id, x1, y1, x2, y2, layer = '0') => ({ id, type: 'LINE', p1: T(x1, y1), p2: T(x2, y2), layer });
const blizu = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const n6 = (v) => +v.toFixed(6) + 0;
/** Linija kao [x1,y1,x2,y2] sa krajevima poredjanim (smer nije bitan). */
const duz = (e) => {
  const a = [n6(e.p1.x), n6(e.p1.y)], b = [n6(e.p2.x), n6(e.p2.y)];
  return a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]) ? [...a, ...b] : [...b, ...a];
};
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** Rastojanje tacke od prave kroz liniju. */
const odPrave = (p, e) => Math.abs((e.p2.x - e.p1.x) * (p.y - e.p1.y) - (e.p2.y - e.p1.y) * (p.x - e.p1.x)) / dist(e.p1, e.p2);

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
const linije = (S) => S.ent.filter((e) => e.type === 'LINE');
const lukovi = (S) => S.ent.filter((e) => e.type === 'ARC');

/* ----------------------------------------------------------------- jezgro */

test('jezgro FILLET: linije koje se dodiruju, R 10 -> skracene linije i cetvrtina kruga', () => {
  const f = CMD.filletLinije(L('A', 0, 0, 50, 0), T(10, 0), L('B', 50, 0, 50, 50), T(50, 30), 10);
  assert.deepEqual(duz(f.lineA), [0, 0, 40, 0]);
  assert.deepEqual(duz(f.lineB), [50, 10, 50, 50]);
  assert.deepEqual([n6(f.arc.center.x), n6(f.arc.center.y), f.arc.r], [40, 10, 10]);
  assert.ok(blizu(CMD.arcSweep(f.arc), Math.PI / 2));
  assert.equal(f.lineA.id, 'A', 'izmenjena linija zadrzava oznaku');
  assert.equal(f.arc.id, undefined, 'luk je nov objekat');
});

test('jezgro FILLET: linije koje ne dopiru do ugla se produzavaju; R 0 daje ostar ugao bez luka', () => {
  const A = L('A', 0, 0, 30, 0), B = L('B', 50, 20, 50, 60);
  const o = CMD.filletLinije(A, T(10, 0), B, T(50, 40), 0);
  assert.deepEqual(duz(o.lineA), [0, 0, 50, 0]);
  assert.deepEqual(duz(o.lineB), [50, 0, 50, 60]);
  assert.equal(o.arc, null);
  const z = CMD.filletLinije(A, T(10, 0), B, T(50, 40), 5);
  assert.deepEqual(duz(z.lineA), [0, 0, 45, 0]);
  assert.deepEqual(duz(z.lineB), [50, 5, 50, 60]);
  assert.deepEqual([n6(z.arc.center.x), n6(z.arc.center.y)], [45, 5]);
});

test('jezgro FILLET: kod ukrstenih linija ostaje deo na koji je kliknuto (sva cetiri ugla)', () => {
  const A = L('A', -20, 0, 50, 0), B = L('B', 30, -20, 30, 40);
  const slucaj = (pa, pb) => { const f = CMD.filletLinije(A, pa, B, pb, 0); return [duz(f.lineA), duz(f.lineB)]; };
  assert.deepEqual(slucaj(T(0, 0), T(30, 30)), [[-20, 0, 30, 0], [30, 0, 30, 40]]);
  assert.deepEqual(slucaj(T(45, 0), T(30, -15)), [[30, 0, 50, 0], [30, -20, 30, 0]]);
  assert.deepEqual(slucaj(T(0, 0), T(30, -15)), [[-20, 0, 30, 0], [30, -20, 30, 0]]);
  assert.deepEqual(slucaj(T(45, 0), T(30, 30)), [[30, 0, 50, 0], [30, 0, 30, 40]]);
  // R 8 u gornjem levom uglu: centar levo i gore od preseka
  const f = CMD.filletLinije(A, T(0, 0), B, T(30, 30), 8);
  assert.deepEqual([n6(f.arc.center.x), n6(f.arc.center.y)], [22, 8]);
});

test('jezgro FILLET: kosi ugao (60°) — luk tangentan na obe linije, krajevi luka su krajevi linija', () => {
  const A = L('A', 0, 0, 100, 0);
  const B = L('B', 0, 0, 100 * Math.cos(Math.PI / 3), 100 * Math.sin(Math.PI / 3));
  for (const r of [3, 10, 25]) {
    const f = CMD.filletLinije(A, T(80, 0), B, T(40, 40 * Math.tan(Math.PI / 3)), r);
    const c = f.arc.center;
    assert.ok(blizu(odPrave(c, A), r) && blizu(odPrave(c, B), r), `r=${r}: centar je na r od obe prave`);
    const [k0, k1] = DOC.endpoints(f.arc);
    const krajevi = [f.lineA.p1, f.lineB.p1];   // menja se p1 (kraj u uglu)
    assert.ok(krajevi.every((t) => [k0, k1].some((k) => dist(k, t) < 1e-6)), `r=${r}: luk spaja nove krajeve linija`);
    assert.ok(blizu(CMD.arcSweep(f.arc), Math.PI - Math.PI / 3), `r=${r}: luk zahvata 180° - 60°`);
    assert.ok(blizu(dist(f.lineA.p1, T(0, 0)), r / Math.tan(Math.PI / 6)), `r=${r}: tacka dodira na r/tan(30°) od ugla`);
  }
});

test('jezgro FILLET: paralelne linije, prevelik poluprecnik i klik u sam ugao -> greska, bez izmene', () => {
  assert.match(CMD.filletLinije(L('A', 0, 0, 10, 0), T(5, 0), L('B', 0, 5, 10, 5), T(5, 5), 2).greska, /paralel/);
  assert.match(CMD.filletLinije(L('A', 0, 0, 10, 0), T(5, 0), L('B', 10, 0, 10, 50), T(10, 20), 10).greska, /prevelik/);
  // klik iza ugla, gde linije nema (linija 0..10, ugao na x = 11, klik na 11,5) -> greska; klik tacno u ugao zadrzava dalji kraj
  assert.match(CMD.filletLinije(L('A', 0, 0, 10, 0), T(11.5, 0), L('B', 11, 5, 11, 50), T(11, 20), 0).greska, /deo linije/);
  assert.deepEqual(duz(CMD.filletLinije(L('A', 0, 0, 10, 0), T(11, 0), L('B', 11, 5, 11, 50), T(11, 20), 0).lineA), [0, 0, 11, 0]);
  assert.equal(CMD.filletTwoLines(L('A', 0, 0, 10, 0), L('B', 10, 0, 10, 50), 10), null, 'omotac bez klika vraca null');
});

test('jezgro CHAMFER: prva duzina ide prvoj liniji, druga drugoj; produzenje; 0 bez reza; predug rez -> greska', () => {
  const A = L('A', 0, 0, 50, 0), B = L('B', 50, 0, 50, 50);
  const c = CMD.chamferLinije(A, T(10, 0), B, T(50, 30), 10, 30);
  assert.deepEqual(duz(c.lineA), [0, 0, 40, 0]);
  assert.deepEqual(duz(c.lineB), [50, 30, 50, 50]);
  assert.deepEqual(duz(c.extra), [40, 0, 50, 30]);
  const obrnuto = CMD.chamferLinije(B, T(50, 30), A, T(10, 0), 10, 30);
  assert.deepEqual(duz(obrnuto.lineA), [50, 10, 50, 50], 'prva izabrana (B) gubi 10');
  assert.deepEqual(duz(obrnuto.lineB), [0, 0, 20, 0], 'druga (A) gubi 30');
  const razmak = CMD.chamferLinije(L('A', 0, 0, 30, 0), T(10, 0), L('B', 50, 20, 50, 60), T(50, 40), 5, 5);
  assert.deepEqual([duz(razmak.lineA), duz(razmak.lineB), duz(razmak.extra)], [[0, 0, 45, 0], [50, 5, 50, 60], [45, 0, 50, 5]]);
  const nula = CMD.chamferLinije(L('A', 0, 0, 30, 0), T(10, 0), L('B', 50, 20, 50, 60), T(50, 40), 0, 0);
  assert.equal(nula.extra, null);
  assert.deepEqual(duz(nula.lineA), [0, 0, 50, 0]);
  assert.match(CMD.chamferLinije(A, T(10, 0), B, T(50, 30), 10, 50).greska, /veća od linije/);
});

/* ---------------------------------------------------------------- studio */

test('studio FILLET: podrazumevano R 0 spaja razmaknute linije; jedan UNDO vraca obe; dnevnik', () => {
  const { S, M, trag, kucaj } = studio();
  kucaj('L', '0,0', '30,0', '', 'L', '50,20', '50,60', '');
  const ids = S.ent.map((e) => e.id);
  kucaj('F');
  assert.match(M.upit()[0], /Prva linija ili \[Poluprečnik\] \(R = 0\)/);
  M.tacka(T(10, 0));
  assert.deepEqual(S.kom.izbor, [ids[0]], 'prva linija je istaknuta');
  assert.equal(M.upit()[0], 'Druga linija');
  M.tacka(T(50, 40));
  assert.equal(S.kom, null, 'FILLET se zavrsava posle jednog ugla');
  assert.deepEqual(S.ent.map(duz), [[0, 0, 50, 0], [50, 0, 50, 60]]);
  assert.deepEqual(S.ent.map((e) => e.id), ids, 'linije zadrzavaju oznake i redosled');
  const d = trag.dnevnik.find((x) => x.ev === 'zaobljenje');
  assert.deepEqual([d.linije, d.r, d.id], [ids, 0, null]);
  kucaj('U');
  assert.deepEqual(S.ent.map(duz), [[0, 0, 30, 0], [50, 20, 50, 60]]);
});

test('studio FILLET: opcija Poluprecnik, luk na sloju linija, poluprecnik se pamti; Enter zadrzava', () => {
  const { S, M, kucaj } = studio();
  kucaj('REC', '0,0', '@40,20');
  S.sloj = 'NEVIDLJIVE';   // tekuci sloj je drugi; luk ipak ide na sloj linija
  kucaj('F', 'R', '5');
  assert.equal(S.poslednjiRadijus, 5);
  M.tacka(T(20, 0)); M.tacka(T(40, 10));
  const [luk] = lukovi(S);
  assert.deepEqual([n6(luk.center.x), n6(luk.center.y), luk.r, luk.layer, luk.pogled], [35, 5, 5, 'VIDLJIVE', 'nacrt']);
  kucaj('F');
  assert.match(M.upit()[0], /R = 5/, 'sledeci FILLET nudi isti poluprecnik');
  kucaj('R'); assert.match(M.upit()[0], /<5>/);
  kucaj('');  // Enter zadrzava 5
  assert.equal(S.kom.r, 5);
  M.tacka(T(40, 10)); M.tacka(T(20, 20));
  assert.equal(lukovi(S).length, 2);
});

test('studio FILLET: sva cetiri ugla pravougaonika R 5 -> obim tacno 2(40+20) - 8·5 + 2π·5', () => {
  const { S, M, kucaj } = studio();
  kucaj('REC', '0,0', '@40,20', 'F', 'R', '5');
  M.tacka(T(20, 0)); M.tacka(T(40, 10));
  for (const [a, b] of [[T(40, 12), T(20, 20)], [T(20, 20), T(0, 10)], [T(0, 10), T(20, 0)]]) { kucaj('F'); M.tacka(a); M.tacka(b); }
  assert.equal(linije(S).length, 4);
  assert.equal(lukovi(S).length, 4);
  const obim = S.ent.reduce((s, e) => s + DOC.entityLength(e), 0);
  assert.ok(blizu(obim, 120 - 40 + 2 * Math.PI * 5, 1e-5), `obim ${obim}`);
});

test('studio FILLET: linije na razlicitim slojevima -> luk na tekucem sloju', () => {
  const { S, M, kucaj } = studio();
  kucaj('L', '0,0', '40,0', '');
  S.sloj = 'NEVIDLJIVE'; kucaj('L', '40,0', '40,30', '');
  S.sloj = 'OSE';
  kucaj('F', 'R', '4'); M.tacka(T(10, 0)); M.tacka(T(40, 20));
  assert.equal(lukovi(S)[0].layer, 'OSE');
});

test('studio FILLET: prazno, krug, ista linija, prevelik R i paralelne -> poruka, crtez netaknut, komanda ceka', () => {
  const { S, M, trag, kucaj } = studio();
  kucaj('L', '0,0', '10,0', '', 'L', '10,0', '10,50', '', 'L', '0,5', '10,5', '', 'C', '100,100', '5');
  const pre = JSON.stringify(S.ent);
  kucaj('F');
  M.tacka(T(60, 60));
  assert.equal(trag.poruke.pop(), 'Nema objekta ispod kursora.');
  M.tacka(T(105, 100));
  assert.equal(trag.poruke.pop(), 'FILLET u studiju radi samo sa linijama.');
  M.tacka(T(3, 0)); M.tacka(T(6, 0));
  assert.equal(trag.poruke.pop(), 'Izaberi drugu liniju.');
  M.tacka(T(3, 5));
  assert.match(trag.poruke.pop(), /paralelne/);
  assert.ok(S.kom && !S.kom.prva && !S.kom.izbor.length, 'posle greske izbor je ponisten, komanda ceka prvu liniju');
  kucaj('R', '20'); M.tacka(T(3, 0)); M.tacka(T(10, 30));
  assert.match(trag.poruke.pop(), /prevelik/);
  kucaj('R', '-1');
  assert.match(trag.poruke.pop(), /0 ili veći/);
  assert.equal(JSON.stringify(S.ent), pre);
  assert.equal(S.undo.length, 4, 'nijedna greska ne pravi korak za UNDO');
});

test('studio CHAMFER: Duzine (druga podrazumevano = prva), redosled izbora, pamcenje, rez na sloju linija', () => {
  const { S, M, trag, kucaj } = studio();
  kucaj('REC', '0,0', '@40,20');
  kucaj('CHA');
  assert.match(M.upit()[0], /\(D1 = 0, D2 = 0\)/);
  kucaj('D', '6');
  assert.match(M.upit()[0], /Druga dužina reza <6>/);
  kucaj('');
  assert.deepEqual(S.poslednjiRez, [6, 6]);
  M.tacka(T(20, 0)); M.tacka(T(40, 10));
  const rez = linije(S).find((e) => !/^S[1-4]$/.test(e.id));
  assert.deepEqual([duz(rez), rez.layer], [[34, 0, 40, 6], 'VIDLJIVE']);
  kucaj('CHA', 'D', '4', '10');
  M.tacka(T(20, 20)); M.tacka(T(0, 10));   // prva gornja ivica (gubi 4), druga leva (gubi 10)
  assert.ok(linije(S).some((e) => duz(e).join() === [0, 10, 4, 20].join()), 'rez od (4,20) do (0,10)');
  const d = trag.dnevnik.filter((x) => x.ev === 'zakosenje');
  assert.deepEqual(d.map((x) => [x.d1, x.d2]), [[6, 6], [4, 10]]);
  kucaj('CHA');
  assert.match(M.upit()[0], /\(D1 = 4, D2 = 10\)/);
});

test('studio: alijasi F i CHA; dugmad Zaobli i Zakosi postoje', () => {
  assert.equal(K.komanda('f'), 'FILLET');
  assert.equal(K.komanda('_cha'), 'CHAMFER');
  const html = require('fs').readFileSync(require('path').join(__dirname, '../studio/index.html'), 'utf8');
  assert.match(html, /data-k="FILLET"[^>]*>(?:<svg class="ik"[^>]*>(?:(?!<\/svg>)[\s\S])*<\/svg><span class="natpis">)?Zaobli</);
  assert.match(html, /data-k="CHAMFER"[^>]*>(?:<svg class="ik"[^>]*>(?:(?!<\/svg>)[\s\S])*<\/svg><span class="natpis">)?Zakosi</);
});

/* --------------------------------------------------------- vezba i predaja */

test('vezba V01: uglovi nacrtani sa razmakom zatvoreni FILLET-om 0 daju 100 (bez FILLET-a manje)', () => {
  const v = VEZBE.find((x) => x.id === 'V01');
  const TP = P.triProjekcije(P.teloZa(v, P.parametriZa(v, '2024/0123')));
  const { S, M, kucaj } = studio();
  const pomak = { nacrt: { x: 0, y: 0 }, tlocrt: { x: 0, y: -100 }, bokocrt: { x: 150, y: 0 } };
  const kljuc = (p) => `${n6(p.x)},${n6(p.y)}`;
  const naIstojPravoj = (a, b) => {
    const ua = { x: a.b.x - a.a.x, y: a.b.y - a.a.y }, ub = { x: b.b.x - b.a.x, y: b.b.y - b.a.y };
    return Math.abs(ua.x * ub.y - ua.y * ub.x) < 1e-9 * Math.hypot(ua.x, ua.y) * Math.hypot(ub.x, ub.y);
  };
  const parovi = [];   // oznake dve linije svakog ugla "L"
  for (const pogled of ['nacrt', 'tlocrt', 'bokocrt']) {
    S.pogled = pogled;
    const o = pomak[pogled];
    for (const tip of ['vidljive', 'nevidljive']) {
      S.sloj = tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE';
      const seg = TP.pogledi[pogled][tip].map((s) => ({ a: T(s.x1 + o.x, s.y1 + o.y), b: T(s.x2 + o.x, s.y2 + o.y) }));
      // ugao "L" = kraj koji dele tacno dve linije koje nisu na istoj pravoj; tu student crta liniju 2 mm kracu
      const krajevi = new Map();
      seg.forEach((s, i) => ['a', 'b'].forEach((k) => krajevi.set(kljuc(s[k]), [...(krajevi.get(kljuc(s[k])) || []), [i, k]])));
      const uglovi = [...krajevi.values()].filter((p) => p.length === 2 && !naIstojPravoj(seg[p[0][0]], seg[p[1][0]]));
      const crta = seg.map((s) => ({ ...s }));
      for (const par of uglovi) {
        for (const [n, k] of par) {
          const s = seg[n], dug = dist(s.a, s.b), m = Math.min(2, dug / 4), drugi = k === 'a' ? s.b : s.a;
          crta[n][k] = T(s[k].x + ((drugi.x - s[k].x) / dug) * m, s[k].y + ((drugi.y - s[k].y) / dug) * m);
        }
      }
      const pre = S.ent.length;
      for (const s of crta) kucaj('L', `${s.a.x},${s.a.y}`, `${s.b.x},${s.b.y}`, '');
      const nove = S.ent.slice(pre);
      assert.equal(nove.length, seg.length);
      parovi.push(...uglovi.map(([[i], [j]]) => [nove[i].id, nove[j].id]));
    }
  }
  assert.ok(parovi.length >= 4, `uglova: ${parovi.length}`);
  const bez = G.oceni(TP.pogledi, PK.predatoIzEntiteta(S.ent));
  assert.ok(bez.poeni < 100, `sa razmacima ocena pada (${bez.poeni})`);
  // student: FILLET (R 0) i klik na sredinu obe linije, za svaki ugao
  const sred = (e) => T((e.p1.x + e.p2.x) / 2, (e.p1.y + e.p2.y) / 2);
  for (const [ia, ib] of parovi) {
    const a = S.ent.find((e) => e.id === ia), b = S.ent.find((e) => e.id === ib);
    kucaj('F'); M.tacka(sred(a)); M.tacka(sred(b));
    assert.equal(S.kom, null, `ugao ${ia}/${ib} zatvoren`);
  }
  assert.equal(lukovi(S).length, 0, 'FILLET 0 ne pravi lukove');
  const r = G.oceni(TP.pogledi, PK.predatoIzEntiteta(S.ent));
  assert.equal(r.poeni, 100, JSON.stringify(r.pogledi));
  assert.ok(r.tacno);
});

test('.cadpack: luk FILLET-a i rez CHAMFER-a ulaze u crtez.json i DXF; provera paketa prolazi', () => {
  const { S, M, kucaj } = studio();
  kucaj('REC', '0,0', '@40,20', 'F', 'R', '5');
  M.tacka(T(20, 0)); M.tacka(T(40, 10));
  kucaj('CHA', 'D', '3', ''); M.tacka(T(20, 20)); M.tacka(T(0, 10));
  const p = PK.sastavi({ indeks: '2024/0123', vezba: 'V01', ent: S.ent, dnevnik: '', kreirano: '2026-12-03T10:00:00.000Z' });
  const pr = PK.proveri(p.tekst);
  assert.ok(pr.ispravan, JSON.stringify(pr.greske));
  // F20: zaglavlje (blok sa linijama) je u sekciji BLOCKS — broje se samo entiteti crteza (ENTITIES)
  const entDxf = require('../core/dxf').parseDxf(p.paket.delovi['crtez.dxf']);
  assert.equal(entDxf.filter((e) => e.type === 'ARC').length, 1, 'jedan luk u DXF-u');
  assert.equal(entDxf.filter((e) => e.type === 'LINE').length, 5, 'cetiri ivice i rez');
});
