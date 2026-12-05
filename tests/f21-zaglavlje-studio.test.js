'use strict';
// F21: zaglavlje vidljivo u studiju na platnu — ista geometrija (core/dxf.js zaglavljeGeometrija) crta se
// na platnu (studio/app.js zaglavljeStudija) i pise kao blok ZAGLAVLJE u crtez.dxf paketa; crtez.json paketa
// nosi ista polja. Zaglavlje je izvor indeksa/vezbe, ne crtez: proveri ga ne broji u ocenu (paket = 100),
// vec proverava saglasnost atributa sa manifestom i crtez.json.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
const C = require('../predaja/cadpack');
const DXF = require('../core/dxf');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');

// savrseno resenje vezbe kao entiteti studija (isto kao tests/f20-zaglavlje.test.js)
function resenje(vezbaId, indeks) {
  const v = VEZBE.find((x) => x.id === vezbaId);
  const T = P.triProjekcije(P.teloZa(v, P.parametriZa(v, indeks)));
  const ent = [];
  for (const p of ['nacrt', 'tlocrt', 'bokocrt']) {
    const o = T.raspored[p];
    for (const tip of ['vidljive', 'nevidljive']) for (const s of T.pogledi[p][tip]) {
      ent.push({ id: 'E' + ent.length, type: 'LINE', p1: { x: s.x1 + o.x, y: s.y1 + o.y }, p2: { x: s.x2 + o.x, y: s.y2 + o.y }, layer: tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE', pogled: p });
    }
    for (const tip of ['vidljive', 'nevidljive']) for (const l of (T.pogledi[p].lukovi && T.pogledi[p].lukovi[tip]) || []) {
      if ('a' in l) { ent.push({ id: 'E' + ent.length, type: 'ARC', center: { x: l.cx + o.x, y: l.cy + o.y }, r: l.r, startAngle: l.a, endAngle: l.b, layer: tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE', pogled: p }); continue; }
      ent.push({ id: 'E' + ent.length, type: 'CIRCLE', center: { x: l.cx + o.x, y: l.cy + o.y }, r: l.r, layer: tip === 'vidljive' ? 'VIDLJIVE' : 'NEVIDLJIVE', pogled: p });
    }
    for (const s of T.pogledi[p].ose || []) {
      ent.push({ id: 'E' + ent.length, type: 'LINE', p1: { x: s.x1 + o.x, y: s.y1 + o.y }, p2: { x: s.x2 + o.x, y: s.y2 + o.y }, layer: 'OSE', pogled: p });
    }
  }
  return ent;
}

const paketZa = (vezba, ent, indeks = '2024/0123') => C.sastavi({ indeks, vezba, ent: ent || resenje(vezba, indeks), dnevnik: '' });
const ZAG = C.zaglavljePaketa('2024/0123', 'V01');

test('zaglavljeGeometrija: okvir ispod najnize tacke crteza, levo poravnato; prazan crtez -> (0, -visina)', () => {
  const ent = [
    { type: 'LINE', p1: { x: 10, y: 0 }, p2: { x: 40, y: 0 } },
    { type: 'CIRCLE', center: { x: 20, y: 20 }, r: 5 },
  ];
  const g = DXF.zaglavljeGeometrija(ZAG, ent);
  assert.equal(g.ime, 'ZAGLAVLJE');
  assert.equal(g.visina, 18);                       // 3 reda x 6 mm
  assert.deepEqual(g.polja.map((p) => p.oznaka), ['IME', 'INDEKS', 'VEZBA']);
  assert.deepEqual(g.polja.map((p) => p.vrednost), ['', '2024/0123', 'V01']);
  assert.deepEqual(g.baza, { x: 10, y: 0 - 15 - 18 });   // min y = 0 (linija), min x = 10; 15 mm razmak ispod
  assert.deepEqual(g.polja.map((p) => p.y), [13.75, 7.75, 1.75]);   // red 6 mm, tekst visine 2,5 centriran
  const prazan = DXF.zaglavljeGeometrija(ZAG, []);
  assert.deepEqual(prazan.baza, { x: 0, y: -18 });
  assert.throws(() => DXF.zaglavljeGeometrija({ polja: [{ oznaka: 'ime-malo' }] }, ent), /zaglavlje bez polja/);
});

test('zaglavljeZa (DXF blok) i zaglavljeGeometrija (platno) dele istu geometriju: ATTRIB pozicije = baza + (kolona, y reda)', () => {
  const ent = resenje('V01', '2024/0123');
  const g = DXF.zaglavljeGeometrija(ZAG, ent);
  const z = DXF.zaglavljeZa(ZAG, ent);
  assert.deepEqual(z.baza, g.baza);
  // INSERT je na bazi; svaki ATTRIB ima 10/20 = baza.x + kolona, baza.y + y reda
  const ins = z.umetanje.findIndex((p) => p.code === 0 && p.value === 'INSERT');
  assert.ok(ins >= 0);
  const atributi = z.umetanje.filter((p) => p.code === 0 && p.value === 'ATTRIB');
  assert.equal(atributi.length, 3);
  g.polja.forEach((p, i) => {
    const poc = z.umetanje.indexOf(atributi[i]);
    const x = z.umetanje.slice(poc).find((q) => q.code === 10).value;
    const y = z.umetanje.slice(poc).find((q) => q.code === 20).value;
    assert.ok(Math.abs(x - (g.baza.x + g.kolona)) < 1e-9, `ATTRIB ${p.oznaka} x`);
    assert.ok(Math.abs(y - (g.baza.y + p.y)) < 1e-9, `ATTRIB ${p.oznaka} y`);
  });
});

test('paket: crtez.json nosi zaglavlje, crtez.dxf blok ZAGLAVLJE sa istim vrednostima; proveri: ispravan, ocena 100, zaglavlje nije crtez', () => {
  for (const v of ['V01', 'V13', 'V16']) {
    const { paket, tekst } = paketZa(v);
    const cj = JSON.parse(paket.delovi['crtez.json']);
    assert.deepEqual(cj.zaglavlje.polja.map((p) => p.oznaka), ['IME', 'INDEKS', 'VEZBA'], v);
    assert.equal(cj.zaglavlje.polja[1].vrednost, '2024/0123', v);
    assert.equal(cj.zaglavlje.polja[2].vrednost, v, v);
    assert.ok(!cj.entiteti.some((e) => e.type === 'INSERT' || e.type === 'ATTRIB'), v + ': zaglavlje nije medju entitetima crteza');
    const doc = DXF.parseDxfDoc(paket.delovi['crtez.dxf']);
    const ins = doc.entities.find((e) => e.type === 'INSERT' && e.blok === 'ZAGLAVLJE' && e.atributi);
    assert.ok(ins, v + ': INSERT ZAGLAVLJE sa atributima u ENTITIES');
    assert.ok(doc.blokovi.ZAGLAVLJE, v + ': blok ZAGLAVLJE u BLOCKS (njegove linije nisu u entities)');
    assert.deepEqual(Object.fromEntries(ins.atributi.map((a) => [a.oznaka, a.text])), { IME: '', INDEKS: '2024/0123', VEZBA: v }, v);
    const pr = C.proveri(tekst);
    assert.ok(pr.ispravan, v + ': ' + pr.greske.join('; '));
    assert.equal(pr.ocena.poeni, 100, v);
    assert.equal(pr.ocena.linija, resenje(v, '2024/0123').filter((e) => e.type === 'LINE').length, v + ': zaglavlje se ne broji kao linija crteza');
    assert.deepEqual(pr.zaglavlje, { blok: 'ZAGLAVLJE', polja: { IME: '', INDEKS: '2024/0123', VEZBA: v } }, v);
  }
});

test('mutacija: atribut INDEKS u crtez.dxf ne odgovara manifestu -> proveri pada sa greskom o zaglavlju', () => {
  const { tekst } = paketZa('V01');
  const pk = JSON.parse(tekst);
  const staro = '1\n2024/0123\n2\nINDEKS';
  assert.ok(pk.delovi['crtez.dxf'].includes(staro), 'ATTRIB INDEKS u DXF-u');
  pk.delovi['crtez.dxf'] = pk.delovi['crtez.dxf'].replace(staro, '1\n9999/0001\n2\nINDEKS');
  for (const d of pk.manifest.delovi) {
    if (d.ime !== 'crtez.dxf') continue;
    d.sha256 = C.sha256(pk.delovi['crtez.dxf']); d.bajtova = C.utf8(pk.delovi['crtez.dxf']).length;
  }
  pk.manifest_sha256 = C.sha256(C.kanonski(pk.manifest));   // hesovi namerno azurni: sama neuskaglasenost zaglavlja mora pasti
  const pr = C.proveri(JSON.stringify(pk));
  assert.ok(!pr.ispravan);
  assert.ok(pr.greske.some((g) => /zaglavlje: atribut INDEKS/.test(g)), pr.greske.join('; '));
});

test('mutacija: crtez.json ima zaglavlje, a crtez.dxf nema blok ZAGLAVLJE -> proveri pada', () => {
  const { tekst } = paketZa('V01');
  const pk = JSON.parse(tekst);
  let dxf = pk.delovi['crtez.dxf'];
  const i0 = dxf.indexOf('0\nBLOCK\n8\n0\n2\nZAGLAVLJE'), i1 = dxf.indexOf('0\nENDSEC', i0);
  assert.ok(i0 >= 0 && i1 > i0);
  dxf = dxf.slice(0, i0) + dxf.slice(i1);   // izbaci samo blok ZAGLAVLJE iz BLOCKS
  dxf = dxf.replace(/0\nINSERT\n8\n0\n66\n1\n2\nZAGLAVLJE[\s\S]*?0\nSEQEND\n8\n0\n/, '');   // i INSERT+ATTRIB+SEQEND iz ENTITIES
  assert.ok(!dxf.includes('ZAGLAVLJE'));
  pk.delovi['crtez.dxf'] = dxf;
  for (const d of pk.manifest.delovi) {
    if (d.ime !== 'crtez.dxf') continue;
    d.sha256 = C.sha256(dxf); d.bajtova = C.utf8(dxf).length;
  }
  pk.manifest_sha256 = C.sha256(C.kanonski(pk.manifest));
  const pr = C.proveri(JSON.stringify(pk));
  assert.ok(!pr.ispravan);
  assert.ok(pr.greske.some((g) => /nema blok ZAGLAVLJE/.test(g)), pr.greske.join('; '));
});

test('studio: bundle ima svezi zaglavljeGeometrija, a app.js crta zaglavlje i izlaze ga u cadlabStudio API (e2e)', () => {
  const koren = path.join(__dirname, '..');
  const kod = fs.readFileSync(path.join(koren, 'studio', 'cadlab.bundle.js'), 'utf8');
  const srcDxf = fs.readFileSync(path.join(koren, 'core', 'dxf.js'), 'utf8');
  assert.ok(kod.includes(srcDxf), 'cadlab.bundle.js je zastareo: pokreni node tools/build-studio.js');
  const g = {}; vm.createContext(g); vm.runInContext(kod.replace('typeof window !== "undefined" ? window : globalThis', 'globalThis'), g);
  const dxf = g.cadlab.require('core/dxf.js');
  const gg = dxf.zaglavljeGeometrija(C.zaglavljePaketa('2024/0123', 'V01'), [{ type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 30, y: 0 } }]);
  assert.equal(gg.polja.length, 3);
  assert.equal(gg.baza.x, 0); assert.equal(gg.baza.y, -15 - 18);   // deepEqual ne radi preko vm realm-a
  const app = fs.readFileSync(path.join(koren, 'studio', 'app.js'), 'utf8');
  assert.ok(app.includes('function zaglavljeStudija()'), 'app.js racuna zaglavlje istim modulom');
  assert.ok(app.includes('zaglavlje: () => zaglavljeStudija()'), 'cadlabStudio.zaglavlje za e2e/probu');
  const proba = fs.readFileSync(path.join(koren, 'studio', 'proba.js'), 'utf8');
  assert.ok(proba.includes('A.zaglavlje()'), 'proba.js proverava zaglavlje na platnu');
});
