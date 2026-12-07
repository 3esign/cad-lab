'use strict';
// Pregled razlike: ocenjivac vraca sta nedostaje i sta je visak, u koordinatama CRTEZA studenta,
// a cadpack-proveri --html to crta preko slicice (nedostaje crveno .nd, visak narandzasto .vk).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const G = require('../katalog/grader');
const C = require('../predaja/cadpack');
const A = require('../predaja/acad');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');

const KOREN = path.join(__dirname, '..');
const ACAD = path.join(__dirname, 'acad2025');
const INDEKS = '2024/0123';
const POMAK = { x: 211.25, y: -37.5 };   // crtez je pomeren po listu: razlika mora da prati crtez, ne okvir ocenjivaca

/** Tacno resenje kao entiteti studija (linije i krugovi, sa pogledom), pomereno za POMAK. */
function resenje(vezbaId) {
  const v = VEZBE.find((x) => x.id === vezbaId);
  const T = P.triProjekcije(P.teloZa(v, P.parametriZa(v, INDEKS)));
  const ent = [], sloj = { vidljive: 'VIDLJIVE', nevidljive: 'NEVIDLJIVE', ose: 'OSE' };
  for (const p of ['nacrt', 'tlocrt', 'bokocrt']) {
    const o = { x: T.raspored[p].x + POMAK.x, y: T.raspored[p].y + POMAK.y };
    for (const tip of ['vidljive', 'nevidljive', 'ose']) for (const s of T.pogledi[p][tip] || []) {
      ent.push({ type: 'LINE', layer: sloj[tip], pogled: p, p1: { x: s.x1 + o.x, y: s.y1 + o.y }, p2: { x: s.x2 + o.x, y: s.y2 + o.y } });
    }
    for (const tip of ['vidljive', 'nevidljive']) for (const l of (T.pogledi[p].lukovi && T.pogledi[p].lukovi[tip]) || []) {
      if ('a' in l) { ent.push({ type: 'ARC', layer: sloj[tip], pogled: p, center: { x: l.cx + o.x, y: l.cy + o.y }, r: l.r, startAngle: l.a, endAngle: l.b }); continue; }   // luk zaobljenja (V16)
      ent.push({ type: 'CIRCLE', layer: sloj[tip], pogled: p, center: { x: l.cx + o.x, y: l.cy + o.y }, r: l.r });
    }
  }
  return ent;
}
const paket = (vezba, ent) => C.proveri(C.sastavi({ indeks: INDEKS, vezba, ent, dnevnik: '', kreirano: '2026-12-03T12:00:00.000Z' }).tekst);
const okvir = (ent) => {
  const xs = ent.flatMap((e) => [e.p1.x, e.p2.x]), ys = ent.flatMap((e) => [e.p1.y, e.p2.y]);
  return { a: Math.min(...xs), b: Math.min(...ys), c: Math.max(...xs), d: Math.max(...ys) };
};

test('tacno resenje (V01, V13): razlika je prazna', () => {
  for (const id of ['V01', 'V13']) {
    const r = paket(id, resenje(id));
    assert.equal(r.ocena.poeni, 100, id);
    assert.deepEqual(r.ocena.razlika, { komadi: [], prazni: [] }, id);
  }
});

test('AutoCAD 2025: pokvaren V01 ima jedan crveni komad tacno na gornjoj ivici nacrta, u koordinatama crteza', () => {
  const r = A.proveriDxf(fs.readFileSync(path.join(ACAD, 'v01_pokvaren_2018.dxf'), 'utf8'), { ime: 'v01_pokvaren_2018.dxf' });
  assert.equal(r.ocena.poeni, 88);
  const ok = okvir(r.ent.filter((e) => e.pogled === 'nacrt' && e.type === 'LINE'));
  assert.equal(r.ocena.razlika.komadi.length, 1);
  const [k] = r.ocena.razlika.komadi;
  assert.deepEqual({ pogled: k.pogled, tip: k.tip, vrsta: k.vrsta }, { pogled: 'nacrt', tip: 'vidljive', vrsta: 'nedostaje' });
  assert.deepEqual([k.y1, k.y2, Math.min(k.x1, k.x2), Math.max(k.x1, k.x2)], [ok.d, ok.d, ok.a, ok.c]);
  const t = A.proveriDxf(fs.readFileSync(path.join(ACAD, 'v01_tacno_2018.dxf'), 'utf8'), { ime: 'v01_tacno_2018.dxf' });
  assert.deepEqual(t.ocena.razlika, { komadi: [], prazni: [] });
});

test('studio paket: obrisana ivica = crveno na njenom mestu, zalutala linija = narandzasto na svom mestu', () => {
  const ent = resenje('V01');
  const i = ent.findIndex((e) => e.pogled === 'tlocrt' && e.layer === 'VIDLJIVE');
  const [obrisana] = ent.splice(i, 1);
  // zalutala duz unutar okvira bokocrta (ne pomera okvir pogleda)
  const bok = okvir(ent.filter((e) => e.pogled === 'bokocrt'));
  const zal = { type: 'LINE', layer: 'VIDLJIVE', pogled: 'bokocrt', p1: { x: bok.a + 1, y: bok.b + 1 }, p2: { x: bok.a + 4, y: bok.b + 5 } };
  ent.push(zal);
  const r = paket('V01', ent);
  assert.ok(r.ocena.poeni < 100);
  const nd = r.ocena.razlika.komadi.filter((k) => k.vrsta === 'nedostaje'), vk = r.ocena.razlika.komadi.filter((k) => k.vrsta === 'visak');
  assert.equal(nd.length, 1); assert.equal(vk.length, 1);
  const isti = (k, e) => {
    const par = [[k.x1, k.y1], [k.x2, k.y2]].map((q) => q.map((v) => +v.toFixed(3)).join()).sort().join(';');
    return par === [[e.p1.x, e.p1.y], [e.p2.x, e.p2.y]].map((q) => q.map((v) => +v.toFixed(3)).join()).sort().join(';');
  };
  assert.equal(nd[0].pogled, 'tlocrt'); assert.ok(isti(nd[0], obrisana), JSON.stringify([nd[0], obrisana]));
  assert.equal(vk[0].pogled, 'bokocrt'); assert.ok(isti(vk[0], zal), JSON.stringify([vk[0], zal]));
});

test('V13 bez kruga u nacrtu: ceo krug nedostaje (od 0 do 360) na mestu kruga; prazan bokocrt se ne crta nego imenuje', () => {
  const ent = resenje('V13');
  const ki = ent.findIndex((e) => e.type === 'CIRCLE');
  assert.ok(ki >= 0);
  const [krug] = ent.splice(ki, 1);
  const bezBoka = ent.filter((e) => e.pogled !== 'bokocrt');
  const r = paket('V13', bezBoka);
  const luk = r.ocena.razlika.komadi.find((k) => 'cx' in k);
  assert.ok(luk, JSON.stringify(r.ocena.razlika));
  assert.deepEqual([luk.pogled, luk.vrsta, luk.cx, luk.cy, luk.r, luk.od, luk.do], [krug.pogled, 'nedostaje', +krug.center.x.toFixed(3), +krug.center.y.toFixed(3), krug.r, 0, 360]);
  assert.deepEqual(r.ocena.razlika.prazni, ['bokocrt']);
  assert.ok(!r.ocena.razlika.komadi.some((k) => k.pogled === 'bokocrt'));
});

test('razlikaNaCrtezu: komad + pomak predatog pogleda (cista funkcija nad izlazom ocenjivaca)', () => {
  const ocek = { nacrt: { vidljive: [{ x1: 0, y1: 0, x2: 10, y2: 0 }, { x1: 0, y1: 0, x2: 0, y2: 5 }], nevidljive: [] }, tlocrt: { vidljive: [], nevidljive: [] }, bokocrt: { vidljive: [], nevidljive: [] } };
  const pred = { nacrt: { vidljive: [{ x1: 100, y1: 50, x2: 100, y2: 55 }], nevidljive: [] } };
  const q = G.oceni(ocek, pred);
  assert.deepEqual(q.pogledi.nacrt.pomak, { x: 100, y: 50 });
  assert.deepEqual(G.razlikaNaCrtezu(q).komadi, [{ pogled: 'nacrt', tip: 'vidljive', vrsta: 'nedostaje', x1: 100, y1: 50, x2: 110, y2: 50 }]);
});

test('cadpack-proveri --html: crveno na gornjoj ivici nacrta pokvarenog V01, tacan V01 bez razlike, legenda', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadlab-pregled-'));
  try {
    const out = path.join(dir, 'p.html');
    const pr = spawnSync(process.execPath, [path.join(KOREN, 'tools', 'cadpack-proveri.js'), path.join(ACAD, 'v01_pokvaren_2018.dxf'), path.join(ACAD, 'v01_tacno_2018.dxf'), '--html', out], { encoding: 'utf8' });
    assert.equal(pr.status, 0, pr.stderr);
    const html = fs.readFileSync(out, 'utf8');
    const kartice = html.split('<article').slice(1);
    assert.equal(kartice.length, 2);
    assert.match(kartice[0], /<line x1="50" y1="-125" x2="90" y2="-125" class="nd"><title>Prednji izgled · vidljive · nedostaje 40\.0 mm<\/title><\/line>/);
    assert.match(kartice[0], /nedostaje 40\.0 mm \(Prednji izgled\)/);
    assert.doesNotMatch(kartice[1], /class="(nd|vk)"/);
    assert.match(html, /class="leg"/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
