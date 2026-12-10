'use strict';
// F59 Mobi CAD: unos koordinata, orto, pogodak, obuhvat, mreza, novi objekti i paket povratne informacije.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const M = require('../studio/mobi-jezgro');
const DXF = require('../core/dxf');
const B = require('../tools/build-studio');

const blizu = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

test('procitajUnos: broj, apsolutno, relativno, polarno i greske', () => {
  const z = { x: 10, y: 20 };
  assert.deepEqual(M.procitajUnos('50', z), { tip: 'broj', n: 50 });
  assert.deepEqual(M.procitajUnos(' 12.5 ', null), { tip: 'broj', n: 12.5 });
  assert.deepEqual(M.procitajUnos('120,40', null), { tip: 'tacka', p: { x: 120, y: 40 }, apsolutno: true });
  assert.deepEqual(M.procitajUnos('120 40', null).p, { x: 120, y: 40 });
  assert.deepEqual(M.procitajUnos('@30,-10', z).p, { x: 40, y: 10 });
  assert.deepEqual(M.procitajUnos('@ 30 , -10', z).p, { x: 40, y: 10 });
  const pol = M.procitajUnos('@50<90', z).p;
  assert.ok(blizu(pol.x, 10) && blizu(pol.y, 70), JSON.stringify(pol));
  const pol2 = M.procitajUnos('100<30', { x: 0, y: 0 }).p;
  assert.ok(blizu(pol2.x, 100 * Math.cos(Math.PI / 6)) && blizu(pol2.y, 50));
  assert.ok(M.procitajUnos('', z).greska);
  assert.ok(M.procitajUnos('abc', z).greska);
  assert.ok(M.procitajUnos('1,2,3', z).greska);
  assert.ok(M.procitajUnos('@5,5', null).greska, 'relativno bez prethodne tacke');
  assert.ok(M.procitajUnos('50<30', null).greska, 'polarno bez prethodne tacke');
  assert.ok(M.procitajUnos('5x', z).greska);
});

test('uSmeru, orto i merenje', () => {
  assert.deepEqual(M.uSmeru({ x: 0, y: 0 }, { x: 3, y: 4 }, 10), { x: 6, y: 8 });
  assert.equal(M.uSmeru({ x: 1, y: 1 }, { x: 1, y: 1 }, 10), null);
  assert.deepEqual(M.orto({ x: 0, y: 0 }, { x: 10, y: 3 }), { x: 10, y: 0 });
  assert.deepEqual(M.orto({ x: 0, y: 0 }, { x: 2, y: -9 }), { x: 0, y: -9 });
  const m = M.merenje({ x: 0, y: 0 }, { x: 0, y: -5 });
  assert.ok(blizu(m.d, 5) && blizu(m.u, 270));
  assert.deepEqual(M.merenje({ x: 1, y: 1 }, { x: 1, y: 1 }), { d: 0, u: 0 });
});

test('napravi: linija, pravougaonik, krug, luk; neodredjeno daje []', () => {
  const [l] = M.napravi('linija', [{ x: 0, y: 0 }, { x: 10, y: 0 }]);
  assert.equal(l.type, 'LINE');
  const [p] = M.napravi('pravougaonik', [{ x: 0, y: 0 }, { x: 30, y: 20 }]);
  assert.equal(p.type, 'LWPOLYLINE'); assert.equal(p.closed, true); assert.equal(p.vertices.length, 4);
  const [k] = M.napravi('krug', [{ x: 5, y: 5 }, { x: 5, y: 12 }]);
  assert.equal(k.type, 'CIRCLE'); assert.ok(blizu(k.r, 7));
  const [a] = M.napravi('luk', [{ x: 10, y: 0 }, { x: 0, y: 10 }, { x: -10, y: 0 }]);
  assert.equal(a.type, 'ARC'); assert.ok(blizu(a.r, 10)); assert.ok(blizu(a.center.x, 0) && blizu(a.center.y, 0));
  assert.deepEqual(M.napravi('linija', [{ x: 1, y: 1 }, { x: 1, y: 1 }]), []);
  assert.deepEqual(M.napravi('pravougaonik', [{ x: 0, y: 0 }, { x: 10, y: 0 }]), []);
  assert.deepEqual(M.napravi('krug', [{ x: 0, y: 0 }, { x: 0, y: 0 }]), []);
  assert.deepEqual(M.napravi('luk', [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }]), []);
  assert.deepEqual(M.napravi('linija', [{ x: 0, y: 0 }]), []);
});

test('pogodak bira najblizi objekat u toleranciji; obuhvat i korak mreze', () => {
  const ents = [
    { id: 'E1', type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 } },
    { id: 'E2', type: 'CIRCLE', center: { x: 50, y: 50 }, r: 10 },
  ];
  assert.equal(M.pogodak(ents, { x: 50, y: 2 }, 5).e.id, 'E1');
  assert.equal(M.pogodak(ents, { x: 50, y: 41 }, 5).e.id, 'E2');
  assert.equal(M.pogodak(ents, { x: 50, y: 25 }, 5), null);
  assert.deepEqual(M.obuhvat(ents), { x0: 0, y0: 0, x1: 100, y1: 60 });
  assert.equal(M.obuhvat([]), null);
  assert.equal(M.korakMreze(3), 10);       // 24 px / 3 = 8 -> 10
  assert.equal(M.korakMreze(1), 50);       // 24 -> 50
  assert.equal(M.korakMreze(30), 1);       // 0.8 -> 1
  assert.equal(M.korakMreze(0.1), 500);    // 240 -> 500
});

test('paket i tekst povratne informacije: beleske, crtez, uredjaj; tekst je citljiv', () => {
  const ents = [{ id: 'E1', type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 40, y: 0 } }, { id: 'E2', type: 'CIRCLE', center: { x: 0, y: 0 }, r: 5 }];
  const pk = M.paket({
    sada: Date.UTC(2026, 11, 9, 15, 30), verzija: 'abc', utisak: 'Lupa je super.', entities: ents,
    beleske: [{ n: 1, tekst: 'Snap ne hvata kraj luka', p: { x: 40.00001, y: 0 }, alat: 'luk', objekat: 'linija 40', vreme: 'x' }],
    prekidaci: { snap: true }, dnevnik: Array.from({ length: M.DNEVNIK_MAX + 50 }, (_, i) => ({ t: i, a: 'tacka' })),
  }, { ekran: '390×844 @3x', dodir: true, pregledac: 'Safari' });
  assert.equal(pk.vrsta, 'cadlab-mobi-feedback/v1');
  assert.equal(pk.vreme, '2026-12-09T15:30:00.000Z');
  assert.deepEqual(pk.crtez.poVrsti, { LINE: 1, CIRCLE: 1 });
  assert.equal(pk.dnevnik.length, M.DNEVNIK_MAX);
  assert.deepEqual(pk.beleske[0].tacka, { x: 40, y: 0 });
  // paket je cist JSON i vraca se isti
  assert.deepEqual(JSON.parse(JSON.stringify(pk)), pk);
  const t = M.tekstPaketa(pk);
  assert.match(t, /Mobi CAD feedback · 2026-12-09 15:30 · verzija abc/);
  assert.match(t, /Crtez: 2 objekata \(1 linija, 1 krug\)/);
  assert.match(t, /Utisak: Lupa je super\./);
  assert.match(t, /1\. @40,0 \[alat luk; kod: linija 40\] Snap ne hvata kraj luka/);
  assert.match(t, /390×844 @3x, dodir · Safari/);
});

test('ucitajStanje: prazno, ostecneno i ispravno stanje', () => {
  const p = M.ucitajStanje(null);
  assert.deepEqual(p.entities, []); assert.deepEqual(p.prekidaci, { osnap: true, orto: false, mreza: true, snap: true, korak: 10, modovi: ['END', 'MID', 'CEN', 'QUAD', 'INT'] }); assert.equal(p.pogled, null);
  assert.deepEqual(M.ucitajStanje('{nije json').entities, []);
  const s = M.ucitajStanje(JSON.stringify({ entities: [{ type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 1, y: 0 } }, null, { bez: 1 }], beleske: [{ n: 1, tekst: 'a' }, { n: 2 }],
    prekidaci: { orto: true, snap: 'da' }, pogled: { cx: 1, cy: 2, s: 0 }, utisak: 'u' }));
  assert.equal(s.entities.length, 1); assert.equal(s.beleske.length, 1);
  assert.deepEqual(s.prekidaci, { osnap: true, orto: true, mreza: true, snap: true, korak: 10, modovi: ['END', 'MID', 'CEN', 'QUAD', 'INT'] }, 'stari zapis: nevazeci snap se odbacuje, orto ostaje');
  assert.equal(M.ucitajStanje(JSON.stringify({ prekidaci: { korak: 5 } })).prekidaci.korak, 5);
  assert.equal(M.ucitajStanje(JSON.stringify({ prekidaci: { korak: 7 } })).prekidaci.korak, 10, 'korak van ponude se odbacuje');
  assert.equal(M.ucitajStanje(JSON.stringify({ prekidaci: { korak: '5' } })).prekidaci.korak, 10);
  assert.equal(s.pogled, null, 'pogled sa s=0 se odbacuje');
  assert.equal(s.utisak, 'u');
});

test('crtez Mobi CAD-a ide u DXF koji se cita nazad (isti broj i vrste objekata)', () => {
  const ents = [
    ...M.napravi('linija', [{ x: 0, y: 0 }, { x: 50, y: 0 }]),
    ...M.napravi('pravougaonik', [{ x: 0, y: 0 }, { x: 30, y: 20 }]),
    ...M.napravi('krug', [{ x: 15, y: 10 }, { x: 20, y: 10 }]),
    ...M.napravi('luk', [{ x: 60, y: 0 }, { x: 70, y: 10 }, { x: 80, y: 0 }]),
  ];
  const doc = DXF.parseDxfDoc(DXF.entitiesToDxf(ents));
  assert.deepEqual(M.prebroj(doc.entities), M.prebroj(ents));
});

test('gradnja: Mobi CAD je u bundle-u, nosi oznaku verzije i stranica ucitava bundle pre mobi.js', () => {
  assert.ok(B.MODULI.includes('studio/mobi-jezgro.js'));
  assert.ok(B.OZNACENI.includes('studio/mobi.js') && B.OZNACENI.includes('studio/mobi.css'));
  assert.ok(B.STRANE.includes('studio/mobi.html'));
  const html = fs.readFileSync(path.join(__dirname, '..', 'studio', 'mobi.html'), 'utf8');
  const v = B.verzija();
  assert.ok(html.includes(`mobi.js?v=${v}`) && html.includes(`cadlab.bundle.js?v=${v}`) && html.includes(`mobi.css?v=${v}`), 'pokreni npm run studio');
  assert.ok(html.indexOf('cadlab.bundle.js') < html.indexOf('mobi.js'));
  const bundle = fs.readFileSync(path.join(__dirname, '..', 'studio', 'cadlab.bundle.js'), 'utf8');
  assert.ok(bundle.includes('defs["studio/mobi-jezgro.js"]'));
});

test('F60 grid snap: tacka pada na cvor izabranog koraka; crtanje se proredjuje, snap ne', () => {
  assert.deepEqual(M.naMrezu({ x: 23.7, y: -14.9 }, 10), { x: 20, y: -10 });
  assert.deepEqual(M.naMrezu({ x: 26, y: -15.1 }, 10), { x: 30, y: -20 });
  assert.deepEqual(M.naMrezu({ x: -0.4, y: 0.3 }, 1), { x: 0, y: 0 });
  assert.ok(Object.is(M.naMrezu({ x: -0.4, y: -0.2 }, 1).x, 0), 'bez -0');
  assert.deepEqual(M.naMrezu({ x: 0.31, y: 0.69 }, 0.1), { x: 0.3, y: 0.7 }, 'bez repova zareza');
  assert.deepEqual(M.naMrezu({ x: 74, y: 126 }, 50), { x: 50, y: 150 });
  assert.equal(M.korakCrtanja(10, 3), 10);     // 30 px: crta se svaki cvor
  assert.equal(M.korakCrtanja(10, 1), 20);     // 10 px je gusto -> svaki drugi
  assert.equal(M.korakCrtanja(1, 0.5), 50);    // 1..20 daju najvise 10 px, tek 50 daje 25 px
  assert.equal(M.korakCrtanja(1, 30), 1);
  assert.deepEqual(M.KORACI, [1, 2, 5, 10, 20, 50, 100]);
  assert.equal(M.KORAK_PODRAZUMEVAN, 10);
});
