'use strict';
// Predaja .dxf iz AutoCAD-a: razlaganje polilinije, tip linije po sloju, podela na tri pogleda, isti ocenjivac.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const A = require('../predaja/acad');
const DXF = require('../core/dxf');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');

const INDEKS = '2024/0123';
const SLOJEVI = {
  '0': { name: '0', color: 7, linetype: 'CONTINUOUS', lineweight: 25 },
  VIDLJIVE: { name: 'VIDLJIVE', color: 7, linetype: 'CONTINUOUS', lineweight: 50 },
  NEVIDLJIVE: { name: 'NEVIDLJIVE', color: 8, linetype: 'CONTINUOUS', lineweight: 25 },
  OSE: { name: 'OSE', color: 1, linetype: 'CENTER', lineweight: 18 },
};

/** Tacno resenje kao DXF entiteti (bez pogleda!), pogledi razmaknuti po metodi E i pomereni na listu. */
function resenje(vezbaId, indeks, { polilinije = false, pomak = { x: 137.5, y: 88 } } = {}) {
  const v = VEZBE.find((x) => x.id === vezbaId);
  const T = P.triProjekcije(P.teloZa(v, P.parametriZa(v, indeks)));
  const ent = [];
  for (const p of ['nacrt', 'tlocrt', 'bokocrt']) {
    const o = { x: T.raspored[p].x + pomak.x, y: T.raspored[p].y + pomak.y };
    const sloj = { vidljive: 'VIDLJIVE', nevidljive: 'NEVIDLJIVE', ose: 'OSE' };
    for (const tip of ['vidljive', 'nevidljive', 'ose']) for (const s of T.pogledi[p][tip] || []) {
      const a = { x: s.x1 + o.x, y: s.y1 + o.y }, b = { x: s.x2 + o.x, y: s.y2 + o.y };
      ent.push(polilinije && tip !== 'ose' ? { type: 'LWPOLYLINE', layer: sloj[tip], vertices: [a, b], closed: false } : { type: 'LINE', layer: sloj[tip], p1: a, p2: b });
    }
    for (const tip of ['vidljive', 'nevidljive']) for (const l of (T.pogledi[p].lukovi && T.pogledi[p].lukovi[tip]) || []) {
      const c = { x: l.cx + o.x, y: l.cy + o.y };
      if ('a' in l) {   // luk zaobljenja (V16): ARC, ili otvorena polilinija od pocetka do kraja sa bulge = tan(ugao / 4)
        const t = (u) => ({ x: c.x + l.r * Math.cos(u), y: c.y + l.r * Math.sin(u) }), ugao = (((l.b - l.a) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        ent.push(polilinije ? { type: 'LWPOLYLINE', layer: sloj[tip], closed: false, vertices: [{ ...t(l.a), bulge: Math.tan(ugao / 4) }, t(l.b)] }
          : { type: 'ARC', layer: sloj[tip], center: c, r: l.r, startAngle: l.a, endAngle: l.b });
        continue;
      }
      // krug kao zatvorena polilinija od dve polovine (bulge 1), kako ga AutoCAD cesto dobije posle PEDIT/JOIN
      ent.push(polilinije ? { type: 'LWPOLYLINE', layer: sloj[tip], closed: true, vertices: [{ x: c.x - l.r, y: c.y, bulge: 1 }, { x: c.x + l.r, y: c.y, bulge: 1 }] }
        : { type: 'CIRCLE', layer: sloj[tip], center: c, r: l.r });
    }
  }
  return ent;
}
const uDxf = (ent, slojevi = SLOJEVI) => DXF.entitiesToDxf({ entities: ent, layers: slojevi });

test('segment: bulge 1 je polukrug, tan(pi/8) cetvrt kruga, znak bira smer', () => {
  const s = A.segment({ x: 0, y: 0 }, { x: 2, y: 0 }, 1, 'V');
  assert.equal(s.type, 'ARC');
  assert.ok(Math.abs(s.center.x - 1) < 1e-12 && Math.abs(s.center.y) < 1e-12 && Math.abs(s.r - 1) < 1e-12);
  assert.ok(Math.abs(s.startAngle - Math.PI) < 1e-12 && Math.abs(s.endAngle) < 1e-12); // CCW od pi do 2pi: ispod tetive
  const q = A.segment({ x: 10, y: 0 }, { x: 0, y: 10 }, Math.tan(Math.PI / 8), 'V');
  assert.ok(Math.hypot(q.center.x, q.center.y) < 1e-9 && Math.abs(q.r - 10) < 1e-9);
  assert.ok(Math.abs(q.startAngle) < 1e-9 && Math.abs(q.endAngle - Math.PI / 2) < 1e-9);
  const m = A.segment({ x: 0, y: 10 }, { x: 10, y: 0 }, -Math.tan(Math.PI / 8), 'V'); // isti luk, obrnut smer
  assert.ok(Math.abs(m.startAngle) < 1e-9 && Math.abs(m.endAngle - Math.PI / 2) < 1e-9);
  assert.equal(A.segment({ x: 1, y: 1 }, { x: 1, y: 1 }, 0, 'V'), null);
});

test('svih 17 vezbi: tacno resenje u DXF-u (linije, krugovi i lukovi) = 100', () => {
  assert.equal(VEZBE.length, 17);
  for (const v of VEZBE) {
    const r = A.proveriDxf(uDxf(resenje(v.id, INDEKS)), { indeks: INDEKS, vezba: v.id });
    assert.deepEqual(r.greske, [], v.id);
    assert.equal(r.ocena.poeni, 100, v.id);
    assert.ok(r.ocena.tacno, v.id);
    assert.deepEqual(Object.keys(r.raspored).sort(), ['bokocrt', 'nacrt', 'tlocrt'], v.id);
  }
});

test('svih 17 vezbi kao polilinije (krug = dve polovine sa bulge 1, luk zaobljenja = bulge) = 100', () => {
  for (const v of VEZBE) {
    const r = A.proveriDxf(uDxf(resenje(v.id, INDEKS, { polilinije: true })), { indeks: INDEKS, vezba: v.id });
    assert.equal(r.ocena.poeni, 100, v.id);
  }
});

test('kvarovi: linija manje, linija visak, zamenjeni pogledi, drugi indeks -> manje od 100', () => {
  const ent = resenje('V01', INDEKS);
  const bez = A.proveriDxf(uDxf(ent.slice(1)), { indeks: INDEKS, vezba: 'V01' });
  assert.ok(bez.ocena.poeni < 100 && !bez.ocena.tacno);
  // zalutala linija daleko od pogleda: cetvrta grupa ide najblizem pogledu i ocenjuje se kao visak
  const zal = A.proveriDxf(uDxf([...ent, { type: 'LINE', layer: 'VIDLJIVE', p1: { x: 400, y: 400 }, p2: { x: 420, y: 400 } }]), { indeks: INDEKS, vezba: 'V01' });
  assert.ok(zal.ocena.poeni < 100);
  assert.ok(zal.upozorenja.some((u) => /van tri pogleda/.test(u)));
  // nacrt i bokocrt zamenili mesta: ocena po rasporedu je losa, upozorenje kaze da su zamenjeni
  const v = VEZBE.find((x) => x.id === 'V01');
  const T = P.triProjekcije(P.teloZa(v, P.parametriZa(v, INDEKS)));
  const dx = T.raspored.bokocrt.x;
  const zamena = ent.map((e) => {
    const x0 = Math.min(e.p1.x, e.p2.x) - 137.5, gore = Math.min(e.p1.y, e.p2.y) - 88 >= -1e-9;
    const d = !gore ? 0 : x0 >= dx - 1e-9 ? -dx : T.pogledi.bokocrt.sirina + 20;
    return { ...e, p1: { x: e.p1.x + d, y: e.p1.y }, p2: { x: e.p2.x + d, y: e.p2.y } };
  });
  const z = A.proveriDxf(uDxf(zamena), { indeks: INDEKS, vezba: 'V01' });
  if (T.pogledi.nacrt.sirina !== T.pogledi.bokocrt.sirina || T.pogledi.nacrt.visina !== T.pogledi.bokocrt.visina) {
    assert.ok(z.ocena.poeni < 100, 'zamenjeni pogledi ne smeju dati 100');
    assert.ok(z.upozorenja.some((u) => /zamenjeni/.test(u)), z.upozorenja.join(' | '));
  }
  const drugi = A.proveriDxf(uDxf(ent), { indeks: '2023/0999', vezba: 'V01' });
  assert.ok(drugi.ocena.poeni < 100, 'crtez za drugi indeks');
});

test('indeks iz teksta u crtezu, vezba iz imena fajla; bez njih greska', () => {
  const ent = [...resenje('V02', INDEKS), { type: 'TEXT', layer: '0', p1: { x: 0, y: -80 }, text: 'Ime Prezime, INDEKS: 2024/0123', height: 3.5 }];
  const r = A.proveriDxf(uDxf(ent), { ime: 'predaja_V02.dxf' });
  assert.equal(r.indeks, INDEKS); assert.equal(r.vezba, 'V02');
  assert.equal(r.ocena.poeni, 100);
  assert.ok(r.upozorenja.some((u) => /ne ocenjuje se: 1 TEXT/.test(u)));
  const n = A.proveriDxf(uDxf(resenje('V02', INDEKS)), { ime: 'crtez.dxf' });
  assert.equal(n.ispravan, false);
  assert.ok(n.greske.some((g) => /nema indeksa/.test(g)) && n.greske.some((g) => /nema vezbe/.test(g)));
});

test('sloj drugog imena se tumaci po tipu linije; iskljucen sloj se ne ocenjuje', () => {
  assert.equal(A.tipZa({ layer: 'Skrivene' }, { Skrivene: { linetype: 'HIDDEN2' } }).tip, 'NEVIDLJIVE');
  assert.equal(A.tipZa({ layer: 'Osne', linetype: 'CENTER' }, {}).tip, 'OSE');
  assert.equal(A.tipZa({ layer: 'nevidljive' }, { nevidljive: { linetype: 'CONTINUOUS' } }).tip, 'NEVIDLJIVE');
  assert.equal(A.tipZa({ layer: 'Kontura' }, {}).tip, 'VIDLJIVE');
  // V13 ima ose: sloj "Osne" sa CENTER umesto OSE daje istu ocenu i upozorenje
  const ent = resenje('V13', INDEKS).map((e) => (e.layer === 'OSE' ? { ...e, layer: 'Osne' } : e));
  const sl = { ...SLOJEVI, Osne: { name: 'Osne', color: 1, linetype: 'CENTER', lineweight: 18 } };
  const r = A.proveriDxf(uDxf(ent, sl), { indeks: INDEKS, vezba: 'V13' });
  assert.equal(r.ocena.poeni, 100);
  assert.ok(r.upozorenja.some((u) => /sloj "Osne".*OSE/.test(u)));
  // iskljucen sloj (boja < 0) sa celim crtezom: nema sta da se oceni
  const tekst = uDxf(resenje('V01', INDEKS)).replace(/(\n\s*2\nVIDLJIVE\n(?:.*\n)*?\s*62\n)(\s*)7\n/, '$1$2-7\n');
  const isk = A.proveriDxf(tekst, { indeks: INDEKS, vezba: 'V01' });
  assert.ok(isk.upozorenja.some((u) => /"VIDLJIVE" je iskljucen/.test(u)), isk.upozorenja.join(' | '));
  assert.equal(isk.ispravan, false);
  assert.ok(isk.greske.some((g) => /nema konturnih linija/.test(g)));
});

test('AutoCAD 2025: V01 nacrtan u AutoCAD-u (RECTANG, PEDIT, PLINE, DIMLINEAR) i V13 (CIRCLE, HIDDEN, CENTER) = 100, pokvaren < 100', (t) => {
  const dir = path.join(__dirname, 'acad2025');
  const f = (ime) => path.join(dir, ime);
  if (!fs.existsSync(f('v01_tacno_2018.dxf'))) { t.skip('nema snimka iz AutoCAD-a'); return; }
  for (const ime of ['v01_tacno_2018.dxf', 'v01_tacno_R12.dxf']) {
    const r = A.proveriDxf(fs.readFileSync(f(ime), 'utf8'), { ime });
    assert.deepEqual(r.greske, [], ime);
    assert.equal(r.indeks, INDEKS, ime); assert.equal(r.vezba, 'V01', ime);
    assert.equal(r.ocena.poeni, 100, ime);
  }
  const los = A.proveriDxf(fs.readFileSync(f('v01_pokvaren_2018.dxf'), 'utf8'), { ime: 'v01_pokvaren_2018.dxf' });
  assert.ok(los.ocena.poeni < 100, 'pokvaren: ' + los.ocena.poeni);
  assert.equal(los.ocena.pogledi.nacrt, false);
  // V13 iz AutoCAD-a: CIRCLE u tlocrtu, NEVIDLJIVE sa HIDDEN, OSE sa CENTER
  const v13 = A.proveriDxf(fs.readFileSync(f('v13_tacno_2018.dxf'), 'utf8'), { ime: 'v13_tacno_2018.dxf' });
  assert.equal(v13.vezba, 'V13'); assert.equal(v13.ocena.poeni, 100);
});

// ---- F2c: okvir lista i zaglavlje ne spajaju tri pogleda ----
const L = (x1, y1, x2, y2, layer = 'OKVIR') => ({ type: 'LINE', layer, p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 } });
const SA_OKVIROM = { ...SLOJEVI, OKVIR: { name: 'OKVIR', color: 7, linetype: 'CONTINUOUS', lineweight: 50 } };
/** Okvir 20 mm oko svega, zaglavlje 60 x 15 u donjem desnom uglu (dodiruje okvir), rub papira jos 10 mm dalje. */
function saOkvirom(ent, { kao = 'polilinija', rub = true } = {}) {
  const o = ent.filter((e) => e.type === 'LINE' || e.type === 'CIRCLE').reduce((m, e) => {
    const xs = e.type === 'LINE' ? [e.p1.x, e.p2.x] : [e.center.x - e.r, e.center.x + e.r];
    const ys = e.type === 'LINE' ? [e.p1.y, e.p2.y] : [e.center.y - e.r, e.center.y + e.r];
    return { a: Math.min(m.a, ...xs), b: Math.min(m.b, ...ys), c: Math.max(m.c, ...xs), d: Math.max(m.d, ...ys) };
  }, { a: Infinity, b: Infinity, c: -Infinity, d: -Infinity });
  const f = { a: o.a - 20, b: o.b - 20, c: o.c + 20, d: o.d + 20 };
  const out = [...ent];
  const pravougaonik = (p) => (kao === 'polilinija'
    ? [{ type: 'LWPOLYLINE', layer: 'OKVIR', closed: true, vertices: [{ x: p.a, y: p.b }, { x: p.c, y: p.b }, { x: p.c, y: p.d }, { x: p.a, y: p.d }] }]
    : kao === 'iseckano' // svaka ivica u dva dela, kao posle BREAK
      ? [L(p.a, p.b, (p.a + p.c) / 2, p.b), L((p.a + p.c) / 2, p.b, p.c, p.b), L(p.c, p.b, p.c, (p.b + p.d) / 2), L(p.c, (p.b + p.d) / 2, p.c, p.d),
        L(p.c, p.d, (p.a + p.c) / 2, p.d), L((p.a + p.c) / 2, p.d, p.a, p.d), L(p.a, p.d, p.a, (p.b + p.d) / 2), L(p.a, (p.b + p.d) / 2, p.a, p.b)]
      : [L(p.a, p.b, p.c, p.b), L(p.c, p.b, p.c, p.d), L(p.c, p.d, p.a, p.d), L(p.a, p.d, p.a, p.b)]);
  out.push(...pravougaonik(f));
  out.push(L(f.c - 60, f.b, f.c - 60, f.b + 15), L(f.c - 60, f.b + 15, f.c, f.b + 15), L(f.c - 30, f.b, f.c - 30, f.b + 15));
  if (rub) out.push(...pravougaonik({ a: f.a - 10, b: f.b - 10, c: f.c + 10, d: f.d + 10 }));
  return out;
}

test('okvir lista: svih 17 vezbi sa okvirom, zaglavljem i rubom papira = 100, okvir prijavljen', () => {
  for (const v of VEZBE) for (const kao of ['polilinija', 'linije', 'iseckano']) {
    const r = A.proveriDxf(uDxf(saOkvirom(resenje(v.id, INDEKS), { kao }), SA_OKVIROM), { indeks: INDEKS, vezba: v.id });
    assert.deepEqual(r.greske, [], v.id + ' ' + kao);
    assert.equal(r.ocena.poeni, 100, v.id + ' ' + kao);
    assert.equal(r.okviri.length, 2, v.id + ' ' + kao);
    assert.ok(r.upozorenja.some((u) => new RegExp(`okvir lista .* i zaglavlje izuzeti iz ocene: ${kao === 'iseckano' ? 19 : 11} linija`).test(u)), v.id + ' ' + kao + ': ' + r.upozorenja);
    assert.ok(!r.upozorenja.some((u) => /OKVIR/.test(u)), 'sloj OKVIR se ne ocenjuje, pa se ni ne tumaci');
    assert.ok(!r.ent.some((e) => e.layer === 'OKVIR'));
  }
});

test('okvir lista: bez okvira nista se ne izuzima; pogled-pravougaonik sa rupom nije okvir', () => {
  const r = A.proveriDxf(uDxf(resenje('V01', INDEKS)), { indeks: INDEKS, vezba: 'V01' });
  assert.deepEqual(r.okviri, []);
  assert.ok(!r.upozorenja.some((u) => /okvir lista/.test(u)));
  // jedan pogled: pravougaonik sa krugom unutra; posle skidanja ostaje jedna grupa -> nije okvir
  const pogled = [L(0, 0, 40, 0, 'VIDLJIVE'), L(40, 0, 40, 25, 'VIDLJIVE'), L(40, 25, 0, 25, 'VIDLJIVE'), L(0, 25, 0, 0, 'VIDLJIVE'),
    { type: 'CIRCLE', layer: 'VIDLJIVE', center: { x: 20, y: 12.5 }, r: 5 }];
  assert.deepEqual(A.izdvojiOkvir(pogled).okviri, []);
  assert.equal(A.izdvojiOkvir(pogled).kontura.length, 5);
  // ivica nije cela (procep od 1 mm) -> nije okvir, pa tri pogleda ostaju spojena i to je greska crteza
  const ent = saOkvirom(resenje('V01', INDEKS), { kao: 'linije', rub: false });
  const i = ent.findIndex((e) => e.layer === 'OKVIR' && e.p1.y === e.p2.y);
  const e = ent[i]; ent[i] = { ...e, p2: { x: e.p2.x + (e.p2.x > e.p1.x ? -1 : 1), y: e.p2.y } };
  const p = A.proveriDxf(uDxf(ent, SA_OKVIROM), { indeks: INDEKS, vezba: 'V01' });
  assert.deepEqual(p.okviri, []);
  assert.ok(p.greske.some((g) => /odvojenih pogleda/.test(g)), p.greske);
});

test('AutoCAD 2025: V01 sa okvirom lista (RECTANG rub + okvir + zaglavlje na sloju OKVIR) = 100, bez ivice = 88', (t) => {
  const f = (x) => path.join(__dirname, 'acad2025', x);
  if (!fs.existsSync(f('v01_okvir_2018.dxf'))) { t.skip('nema snimka iz AutoCAD-a'); return; }
  for (const ime of ['v01_okvir_2018.dxf', 'v01_okvir_R12.dxf', 'v01_okvir_linije_2018.dxf']) {
    const r = A.proveriDxf(fs.readFileSync(f(ime), 'utf8'), { ime });
    assert.deepEqual(r.greske, [], ime);
    assert.equal(r.ocena.poeni, 100, ime);
    assert.ok(r.upozorenja.some((u) => /okvir lista .*izuzeti iz ocene/.test(u)), ime);
  }
  const r = A.proveriDxf(fs.readFileSync(f('v01_okvir_2018.dxf'), 'utf8'), { ime: 'x' });
  assert.deepEqual(r.okviri, [{ a: 0, b: 0, c: 297, d: 210 }, { a: 20, b: 5, c: 292, d: 205 }]);
  assert.ok(r.upozorenja.some((u) => /272 x 200 mm \(i 1 spoljni\) i zaglavlje izuzeti iz ocene: 14 linija/.test(u)), r.upozorenja);
  const los = A.proveriDxf(fs.readFileSync(f('v01_okvir_pokvaren_2018.dxf'), 'utf8'), { ime: 'v01_okvir_pokvaren_2018.dxf' });
  assert.equal(los.ocena.poeni, 88);
});
