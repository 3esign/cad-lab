'use strict';
/**
 * cad-lab / tests / ose-komande.test.js
 * F14: ose iz komandi studija. CENTERMARK (CM) stavlja krst kroz centar kruga ili luka, CENTERLINE (CL) osu izmedju
 * dve paralelne ivice; obe na sloju OSE, prepust CENTEREXE 3,5 mm (acadiso.dwt), sto je u dozvoljenih 2-5 mm.
 * Glavni dokaz: V13-V16 za vise indeksa, kontura iz projekcija, ose SAMO komandama CM i CL -> ocena crteza 100,
 * i ista ocena iz .cadpack (crtez.json) i iz crtez.dxf (put AutoCAD predaje). Kontrole: bez osa < 100,
 * prepust 1,5 mm (nedostaje) i 6 mm (visak) < 100, neparalelne i iste ivice se odbijaju.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const OSE = require('../core/ose');
const KOM = require('../studio/komande');
const C = require('../predaja/cadpack');
const A = require('../predaja/acad');
const G = require('../katalog/grader');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');

const SA_OSAMA = VEZBE.filter((v) => v.telo.valjci).map((v) => v.id);
const INDEKSI = Array.from({ length: 12 }, (_, i) => `F14-${i}`);
const KRE = '2026-12-04T13:40:00.000Z';
const blizu = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

/** Kontura vezbe (vidljive, nevidljive, krugovi i lukovi) kao objekti studija, bez osa. */
function kontura(oc) {
  const ent = [];
  for (const p of ['nacrt', 'tlocrt', 'bokocrt']) {
    const o = oc.raspored[p];
    for (const tip of ['vidljive', 'nevidljive']) {
      const sloj = tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE';
      for (const s of oc.pogledi[p][tip]) ent.push({ id: 'E' + ent.length, type: 'LINE', p1: { x: s.x1 + o.x, y: s.y1 + o.y }, p2: { x: s.x2 + o.x, y: s.y2 + o.y }, layer: sloj, pogled: p });
      for (const l of (oc.pogledi[p].lukovi || {})[tip] || []) {
        const c = { id: 'E' + ent.length, center: { x: l.cx + o.x, y: l.cy + o.y }, r: l.r, layer: sloj, pogled: p };
        ent.push(l.a == null ? { ...c, type: 'CIRCLE' } : { ...c, type: 'ARC', startAngle: l.a, endAngle: l.b });
      }
    }
  }
  return ent;
}

function studio(ent) {
  const S = { ent: ent.slice(), undo: [], nextId: 1000, sloj: 'VIDLJIVE', pogled: 'tlocrt', kursor: { x: 0, y: 0 }, ortho: false, kom: null };
  const trag = { dnevnik: [], poruke: [] };
  const M = KOM.motor(S, { zapisi: (ev, d) => trag.dnevnik.push({ ev, ...d }), poruka: (t) => trag.poruke.push(t), sacuvaj: () => {}, zum: () => {}, tolerancija: () => 0.5 });
  return { S, M, trag, kucaj: (...r) => r.forEach((x) => M.predaj(x)) };
}

const ocena = (oc, ent) => G.oceni(oc.pogledi, C.predatoIzEntiteta(ent));

/**
 * Student postavlja svaku ocekivanu osu komandom (ne crta je): u tlocrtu CM na krug cija je osa (poluprecnik =
 * polovina ose - 2 mm), u nacrtu i bokocrtu CL na dve paralelne ivice simetricne oko ose koje pokrivaju raspon ose
 * bez prepusta. Vraca broj komandi; baca gresku ako ivice ne postoje (to bi znacilo da CL nije upotrebljiv).
 */
function oseKomandama(s, oc) {
  let n = 0;
  for (const p of ['nacrt', 'tlocrt', 'bokocrt']) {
    const o = oc.raspored[p], ose = oc.pogledi[p].ose || [];
    if (p === 'tlocrt') {
      const krstovi = new Map();
      for (const a of ose) {
        const cx = (a.x1 + a.x2) / 2 + o.x, cy = (a.y1 + a.y2) / 2 + o.y, pola = Math.hypot(a.x2 - a.x1, a.y2 - a.y1) / 2;
        krstovi.set(`${cx.toFixed(6)},${cy.toFixed(6)}`, { cx, cy, r: pola - P.OSA_PREPUST });
      }
      for (const { cx, cy, r } of krstovi.values()) {
        const k = s.S.ent.find((e) => e.pogled === p && (e.type === 'CIRCLE' || e.type === 'ARC') && blizu(e.center.x, cx) && blizu(e.center.y, cy) && blizu(e.r, r));
        assert.ok(k, `${p}: krug r=${r} u (${cx},${cy})`);
        // klik na tacku kruga koja nije na drugom objektu (luk ili krug pocinje od ugla 0; uzimamo sredinu luka)
        const ug = k.type === 'ARC' ? (k.startAngle + ((k.endAngle - k.startAngle + 360) % 360) / 2) * Math.PI / 180 : Math.PI / 4;
        s.kucaj('CM', `${k.center.x + k.r * Math.cos(ug)},${k.center.y + k.r * Math.sin(ug)}`, '');
        n++;
      }
      continue;
    }
    for (const a of ose) {
      const x0 = a.x1 + o.x, y0 = Math.min(a.y1, a.y2) + o.y + P.OSA_PREPUST, y1 = Math.max(a.y1, a.y2) + o.y - P.OSA_PREPUST;
      const usp = s.S.ent.filter((e) => e.pogled === p && e.type === 'LINE' && blizu(e.p1.x, e.p2.x));
      const raspon = (e) => [Math.min(e.p1.y, e.p2.y), Math.max(e.p1.y, e.p2.y)];
      let par = null;
      for (const l of usp) {
        if (l.p1.x >= x0 - 1e-9) continue;
        const d = blizu(x0 - l.p1.x, 0) ? null : usp.find((m) => blizu(m.p1.x - x0, x0 - l.p1.x));
        if (!d) continue;
        const [a1, b1] = raspon(l), [a2, b2] = raspon(d);
        if (blizu(Math.min(a1, a2), y0) && blizu(Math.max(b1, b2), y1) && (!par || x0 - l.p1.x > x0 - par[0].p1.x)) par = [l, d];
      }
      assert.ok(par, `${p}: dve ivice simetricne oko x=${x0} u rasponu ${y0}..${y1}`);
      const sred = (e) => `${e.p1.x},${(e.p1.y + e.p2.y) / 2}`;
      s.kucaj('CL', sred(par[0]), sred(par[1]));
      n++;
    }
  }
  return n;
}

test('F14 geometrija: krst CENTERMARK prelazi krug za 3,5 mm, CENTERLINE je sredina paralelnih ivica sa prepustom', () => {
  assert.equal(OSE.CENTEREXE, 3.5);
  assert.ok(OSE.CENTEREXE >= P.OSA_PREPUST && OSE.CENTEREXE <= P.OSA_PREPUST + G.OSA_SLOBODNO, 'CENTEREXE u dozvoljenom prepustu ocene');
  assert.deepEqual(OSE.oznakaCentra({ center: { x: 10, y: 20 }, r: 5 }), [[{ x: 1.5, y: 20 }, { x: 18.5, y: 20 }], [{ x: 10, y: 11.5 }, { x: 10, y: 28.5 }]]);
  assert.equal(OSE.oznakaCentra({ center: { x: 0, y: 0 }, r: 0 }), null);
  const L = (x1, y1, x2, y2) => ({ p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 } });
  const s = OSE.srednjaLinija(L(25, 0, 25, 20), L(35, 20, 35, 0));   // suprotan smer druge ivice
  assert.ok(blizu(s[0].x, 30) && blizu(s[1].x, 30) && blizu(s[0].y, -3.5) && blizu(s[1].y, 23.5), JSON.stringify(s));
  const r = OSE.srednjaLinija(L(0, 0, 10, 0), L(4, 6, 20, 6));        // razliciti rasponi: unija projekcija
  assert.ok(blizu(r[0].y, 3) && blizu(r[0].x, -3.5) && blizu(r[1].x, 23.5), JSON.stringify(r));
  const k = OSE.srednjaLinija(L(0, 0, 10, 10), L(10, 0, 20, 10));     // kose paralelne ivice
  assert.ok(blizu(Math.abs((k[1].y - k[0].y) / (k[1].x - k[0].x)), 1) && blizu(k[0].x - k[0].y, 5), JSON.stringify(k));
  assert.equal(OSE.srednjaLinija(L(0, 0, 0, 10), L(5, 0, 6, 10)), null, 'neparalelne');
  assert.equal(OSE.srednjaLinija(L(0, 0, 0, 10), L(0, 12, 0, 20)), null, 'ista prava');
  assert.equal(OSE.srednjaLinija(L(0, 0, 0, 0), L(5, 0, 5, 10)), null, 'duz bez duzine');
});

test('F14 komande: CM ponavlja izbor do Enter, CL trazi dve paralelne linije; sve na sloju OSE, pogled izvornog objekta, UNDO', () => {
  const s = studio([
    { id: 'K1', type: 'CIRCLE', center: { x: 50, y: 50 }, r: 5, layer: 'VIDLJIVE', pogled: 'tlocrt' },
    { id: 'K2', type: 'ARC', center: { x: 80, y: 50 }, r: 8, startAngle: 0, endAngle: 90, layer: 'VIDLJIVE', pogled: 'tlocrt' },
    { id: 'L1', type: 'LINE', p1: { x: 25, y: 0 }, p2: { x: 25, y: 20 }, layer: 'NEVIDLJIVE', pogled: 'nacrt' },
    { id: 'L2', type: 'LINE', p1: { x: 35, y: 0 }, p2: { x: 35, y: 20 }, layer: 'NEVIDLJIVE', pogled: 'nacrt' },
    { id: 'L3', type: 'LINE', p1: { x: 40, y: 0 }, p2: { x: 45, y: 20 }, layer: 'VIDLJIVE', pogled: 'nacrt' },
  ]);
  s.S.pogled = 'nacrt';                                    // tekuci pogled nije pogled kruga
  assert.equal(KOM.komanda('cm'), 'CENTERMARK');
  assert.equal(KOM.komanda('_CL'), 'CENTERLINE');
  s.kucaj('CM', '60,60');                                  // nista nije tu
  assert.match(s.trag.poruke.pop(), /krug ili luk/);
  s.kucaj('25,10');                                        // linija nije krug
  assert.match(s.trag.poruke.pop(), /krug ili luk/);
  s.kucaj('55,50', `${80 + 8 * Math.SQRT1_2},${50 + 8 * Math.SQRT1_2}`);
  assert.equal(s.S.kom && s.S.kom.ime, 'CENTERMARK', 'CM ostaje aktivan do Enter');
  s.kucaj('');
  assert.equal(s.S.kom, null);
  const ose = s.S.ent.filter((e) => e.layer === 'OSE');
  assert.equal(ose.length, 4);
  assert.ok(ose.every((e) => e.type === 'LINE' && e.pogled === 'tlocrt'), 'pogled kruga, ne tekuci');
  assert.deepEqual(ose.slice(2).map((e) => [e.p1, e.p2]), [[{ x: 68.5, y: 50 }, { x: 91.5, y: 50 }], [{ x: 80, y: 38.5 }, { x: 80, y: 61.5 }]], 'luk dobija krst punog kruga');
  assert.equal(s.trag.dnevnik.filter((d) => d.ev === 'oznaka-centra').length, 2);

  s.S.pogled = 'tlocrt';
  s.kucaj('CL', '25,10', '25,5');                          // ista linija
  assert.match(s.trag.poruke.pop(), /drugu liniju/);
  s.kucaj('42.5,10');                                      // kosa: nije paralelna
  assert.match(s.trag.poruke.pop(), /nisu paralelne/);
  assert.equal(s.S.ent.filter((e) => e.layer === 'OSE').length, 4, 'odbijeno ne crta');
  s.kucaj('35,10');
  assert.equal(s.S.kom, null, 'CL se zavrsava posle ose');
  const osa = s.S.ent[s.S.ent.length - 1];
  assert.deepEqual([osa.type, osa.layer, osa.pogled, osa.p1, osa.p2], ['LINE', 'OSE', 'nacrt', { x: 30, y: -3.5 }, { x: 30, y: 23.5 }]);
  assert.ok(s.trag.dnevnik.some((d) => d.ev === 'osa' && d.od.join() === 'L1,L2'));
  s.M.ponisti();
  assert.equal(s.S.ent.filter((e) => e.layer === 'OSE').length, 4, 'UNDO vraca CL');
  s.M.ponisti(); s.M.ponisti();
  assert.equal(s.S.ent.filter((e) => e.layer === 'OSE').length, 0, 'UNDO vraca svaki CM klik posebno');
});

test(`F14 glavni dokaz: ${SA_OSAMA.join(', ')} x ${INDEKSI.length} indeksa, ose samo komandama CM i CL -> crtez 100 (studio, .cadpack i crtez.dxf)`, () => {
  assert.deepEqual(SA_OSAMA, ['V13', 'V14', 'V15', 'V16']);
  let komandi = 0;
  for (const id of SA_OSAMA) for (const ind of INDEKSI) {
    const oc = C.ocekivanoZa(id, ind);
    const s = studio(kontura(oc));
    const bez = ocena(oc, s.S.ent);
    assert.ok(bez.poeni < 100 && !bez.tacno, `${id} ${ind}: bez osa ${bez.poeni}`);
    komandi += oseKomandama(s, oc);
    assert.ok(s.S.ent.some((e) => e.layer === 'OSE'), 'ose postoje');
    assert.ok(!s.S.ent.some((e) => e.layer === 'OSE' && e.type !== 'LINE'));
    const r = ocena(oc, s.S.ent);
    assert.equal(r.poeni, 100, `${id} ${ind}: ${JSON.stringify(r.pogledi && Object.fromEntries(Object.entries(r.pogledi).map(([k, v]) => [k, v.ose])))}`);
    assert.ok(r.tacno);
    const sa = C.sastavi({ indeks: ind, vezba: id, ent: s.S.ent, dnevnik: '', kreirano: KRE });
    assert.equal(sa.paket.manifest.ocena_studija.poeni, 100);
    const pr = C.proveri(sa.tekst);
    assert.ok(pr.ispravan, JSON.stringify(pr.greske));
    assert.equal(pr.ocena.poeni, 100);
    const dx = A.proveriDxf(sa.paket.delovi['crtez.dxf'], { indeks: ind, vezba: id });
    assert.equal(dx.ocena && dx.ocena.poeni, 100, `${id} ${ind} DXF: ${JSON.stringify(dx.greske)}`);
  }
  assert.ok(komandi >= SA_OSAMA.length * INDEKSI.length * 3, `komandi ${komandi}`);
});

test('F14 granice: prepust 1,5 mm (nedostaje) i 6 mm (visak) su greska ose na crtezu, 2, 3,5 i 5 mm su tacni', () => {
  for (const id of SA_OSAMA) {
    const oc = C.ocekivanoZa(id, 'F14-granica');
    const s = studio(kontura(oc));
    oseKomandama(s, oc);
    const tacne = s.S.ent.filter((e) => e.layer === 'OSE');
    // isti krstovi i ose, ali sa drugim prepustom: krajevi se pomeraju po pravcu ose
    const sa = (ext) => s.S.ent.map((e) => {
      if (e.layer !== 'OSE') return e;
      const L = Math.hypot(e.p2.x - e.p1.x, e.p2.y - e.p1.y), ux = (e.p2.x - e.p1.x) / L, uy = (e.p2.y - e.p1.y) / L, d = ext - OSE.CENTEREXE;
      return { ...e, p1: { x: e.p1.x - ux * d, y: e.p1.y - uy * d }, p2: { x: e.p2.x + ux * d, y: e.p2.y + uy * d } };
    });
    assert.ok(tacne.length > 0);
    for (const ext of [2, 3.5, 5]) { const r = ocena(oc, sa(ext)); assert.ok(r.poeni === 100 && r.tacno, `${id} prepust ${ext}`); }
    // poeni se zaokruzuju (V14 ima dugu konturu: 4 x 0,5 mm manjka je 99,6 -> 100), zato granicu drzi tacno i razlika na crtezu
    for (const [ext, vrsta] of [[1.5, 'nedostaje'], [6, 'visak']]) {
      const r = ocena(oc, sa(ext)), kom = G.razlikaNaCrtezu(r).komadi;
      assert.ok(!r.tacno && r.poeni <= 100, `${id} prepust ${ext} mora da bude greska`);
      assert.ok(kom.length > 0 && kom.every((k) => k.tip === 'ose' && k.vrsta === vrsta), `${id} ${ext}: ${JSON.stringify(kom.slice(0, 2))}`);
    }
  }
});
