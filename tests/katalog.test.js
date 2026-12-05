'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');
const { oceni } = require('../katalog/grader');
const { listZadatka } = require('../katalog/svg');

const kvadar = { dx: [40], dy: [30], dz: [20], slojevi: [['#']] };
const pozadi = { dx: [40], dy: [20, 25], dz: [15, 10], slojevi: [['#', '#'], ['#', '.']] };

test('kvadar: po 4 vidljive ivice u svakom pogledu, prave mere', () => {
  const T = P.triProjekcije(kvadar);
  for (const v of Object.values(T.pogledi)) { assert.equal(v.vidljive.length, 4); assert.equal(v.nevidljive.length, 0); }
  assert.deepEqual([T.pogledi.nacrt.sirina, T.pogledi.nacrt.visina], [40, 20]);
  assert.deepEqual([T.pogledi.tlocrt.sirina, T.pogledi.tlocrt.visina], [40, 30]);
  assert.deepEqual([T.pogledi.bokocrt.sirina, T.pogledi.bokocrt.visina], [30, 20]);
});

test('stepenik pozadi: nevidljiva ivica u nacrtu na visini 15, vidljiva u tlocrtu na dubini 20', () => {
  const n = P.projektuj(pozadi, 'nacrt'), t = P.projektuj(pozadi, 'tlocrt'), b = P.projektuj(pozadi, 'bokocrt');
  assert.deepEqual(n.nevidljive, [{ x1: 0, y1: 15, x2: 40, y2: 15 }]);
  assert.ok(t.vidljive.some((s) => s.y1 === 20 && s.y2 === 20 && s.x1 === 0 && s.x2 === 40));
  // bokocrt (pogled s leva): prednja strana (y=0) je DESNO -> visoki deo je u u = 25..45
  assert.ok(b.vidljive.some((s) => s.x1 === 25 && s.x2 === 25 && s.y1 === 15 && s.y2 === 25));
});

test('metoda E: tlocrt ispod nacrta, bokocrt desno', () => {
  const T = P.triProjekcije(pozadi, 20);
  assert.ok(T.raspored.tlocrt.y < 0 && T.raspored.tlocrt.x === 0);
  assert.equal(T.raspored.bokocrt.x, 60);
});

test('parametri po indeksu: deterministicki, u opsegu i koraku, razliciti za razlicite indekse', () => {
  const v = VEZBE[11];
  assert.deepEqual(P.parametriZa(v, '2024/0123'), P.parametriZa(v, ' 2024/0123 '));
  const skup = new Set();
  for (let i = 0; i < 40; i++) {
    const p = P.parametriZa(v, `2024/${1000 + i}`);
    for (const [k, [min, max, kor]] of Object.entries(v.parametri)) {
      assert.ok(p[k] >= min && p[k] <= max && (p[k] - min) % kor === 0, `${k}=${p[k]}`);
    }
    skup.add(JSON.stringify(p));
  }
  assert.ok(skup.size >= 35, 'premalo razlicitih kombinacija: ' + skup.size);
});

test('katalog: >=15 vezbi, svih pet nivoa, jedinstveni ID', () => {
  assert.ok(VEZBE.length >= 15);
  assert.deepEqual([...new Set(VEZBE.map((v) => v.nivo))].sort(), [1, 2, 3, 4, 5]);
  assert.equal(new Set(VEZBE.map((v) => v.id)).size, VEZBE.length);
});

test('sve vezbe x 30 indeksa: ordinale se slazu, okvir pogleda zatvoren, SVG bez NaN', () => {
  for (const v of VEZBE) for (let i = 0; i < 30; i++) {
    const telo = P.teloZa(v, P.parametriZa(v, 'idx' + i));
    const { nacrt: n, tlocrt: t, bokocrt: b } = P.triProjekcije(telo).pogledi;
    assert.equal(n.sirina, t.sirina, v.id); assert.equal(n.visina, b.visina, v.id); assert.equal(t.visina, b.sirina, v.id);
    for (const q of [n, t, b]) {
      const lk = q.lukovi ? q.lukovi.vidljive : [];   // pogled moze biti i sam krug (V15 odozgo)
      const xs = [...q.vidljive.flatMap((s) => [s.x1, s.x2]), ...lk.flatMap((l) => [l.cx - l.r, l.cx + l.r])];
      const ys = [...q.vidljive.flatMap((s) => [s.y1, s.y2]), ...lk.flatMap((l) => [l.cy - l.r, l.cy + l.r])];
      assert.equal(Math.min(...xs), 0); assert.equal(Math.max(...xs), q.sirina);
      assert.equal(Math.min(...ys), 0); assert.equal(Math.max(...ys), q.visina);
    }
    const svg = listZadatka(v, telo, { indeks: 'idx' + i });
    assert.ok(svg.startsWith('<svg') && !svg.includes('NaN'), v.id);
  }
});

const pomeri = (q, dx, dy) => ({ vidljive: q.vidljive.map((s) => ({ x1: s.x1 + dx, y1: s.y1 + dy, x2: s.x2 + dx, y2: s.y2 + dy })),
  nevidljive: q.nevidljive.map((s) => ({ x1: s.x1 + dx, y1: s.y1 + dy, x2: s.x2 + dx, y2: s.y2 + dy })) });

test('grader: tacan crtez na bilo kom mestu lista = 100', () => {
  const v = VEZBE[8], T = P.triProjekcije(P.teloZa(v, P.parametriZa(v, 'A1'))).pogledi;
  const r = oceni(T, { nacrt: pomeri(T.nacrt, 100, 200), tlocrt: pomeri(T.tlocrt, -30, 5), bokocrt: pomeri(T.bokocrt, 7.5, 0) });
  assert.equal(r.tacno, true); assert.equal(r.poeni, 100);
});

test('grader: podeljene i obrnute duzi se spajaju', () => {
  const T = P.triProjekcije(kvadar).pogledi;
  const deli = (q) => ({ vidljive: q.vidljive.flatMap((s) => {
    const mx = (s.x1 + s.x2) / 2, my = (s.y1 + s.y2) / 2;
    return [{ x1: mx, y1: my, x2: s.x1, y2: s.y1 }, { x1: s.x2, y1: s.y2, x2: mx, y2: my }];
  }), nevidljive: [] });
  const r = oceni(T, { nacrt: deli(T.nacrt), tlocrt: deli(T.tlocrt), bokocrt: deli(T.bokocrt) });
  assert.equal(r.tacno, true);
});

test('grader: nedostaje nevidljiva ivica i tudja mera se prijavljuju', () => {
  const v = VEZBE[2];
  const T = P.triProjekcije(P.teloZa(v, P.parametriZa(v, 'S1'))).pogledi;
  const bez = { ...T, nacrt: { vidljive: T.nacrt.vidljive, nevidljive: [] } };
  const r = oceni(T, bez);
  assert.equal(r.tacno, false); assert.equal(r.pogledi.nacrt.nevidljive.nedostaje.length, 1); assert.ok(r.poeni < 100);
  // tudji crtez (drugi indeks, druge mere) ne prolazi
  let razlika = 0;
  for (let i = 0; i < 10; i++) {
    const D = P.triProjekcije(P.teloZa(v, P.parametriZa(v, 'S' + (i + 2)))).pogledi;
    if (!oceni(T, D).tacno) razlika++;
  }
  assert.ok(razlika >= 9, 'tudji crtez prosao previse puta');
});

test('grader: vidljiva nacrtana kao nevidljiva nije tacno', () => {
  const T = P.triProjekcije(pozadi).pogledi;
  const pogresno = { ...T, nacrt: { vidljive: [...T.nacrt.vidljive, ...T.nacrt.nevidljive], nevidljive: [] } };
  const r = oceni(T, pogresno);
  assert.equal(r.tacno, false);
  assert.equal(r.pogledi.nacrt.vidljive.suvisno.length, 1);
});
