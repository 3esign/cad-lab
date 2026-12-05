'use strict';
// F20: zaglavlje sa ATTRIB poljima (IME/INDEKS/VEZBA) u crtez.dxf iz studija (.cadpack), kao AutoCAD 2025 R12
// (blok ZAGLAVLJE sa ATTDEF, pa INSERT 66=1 + ATTRIB + SEQEND); profesor cita indeks iz atributa (F19 oznake),
// a u AutoCAD-u student dvoklikom na zaglavlje (EATTEDIT) upisuje ime. Uz to: saveti za ose (npr. kratka osa,
// F18) sada idu i u .cadpack predaji, ne samo u DXF predaji iz AutoCAD-a.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../predaja/cadpack');
const A = require('../predaja/acad');
const DXF = require('../core/dxf');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');

// savrseno resenje vezbe kao entiteti studija (isto kao tests/cadpack.test.js)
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

test('crtez.dxf iz paketa nosi blok ZAGLAVLJE sa ATTDEF i INSERT+ATTRIB (kao AutoCAD 2025 R12)', () => {
  const { paket } = paketZa('V01');
  const dxf = paket.delovi['crtez.dxf'];
  assert.match(dxf, /0\nBLOCK\n8\n0\n2\nZAGLAVLJE\n70\n2\n/);
  assert.equal((dxf.match(/0\nATTDEF\n/g) || []).length, 3, 'tri ATTDEF polja');
  assert.match(dxf, /0\nINSERT\n8\n0\n66\n1\n2\nZAGLAVLJE\n/);
  assert.equal((dxf.match(/0\nATTRIB\n/g) || []).length, 3, 'tri ATTRIB vrednosti');
  assert.match(dxf, /0\nSEQEND\n/);
  assert.ok(dxf.includes('1\n2024/0123\n2\nINDEKS'), 'ATTRIB INDEKS nosi broj indeksa');
  assert.ok(dxf.includes('1\nV01\n2\nVEZBA'), 'ATTRIB VEZBA nosi oznaku vezbe');
});

test('citac nazad: ATTRIB pripada INSERT-u, blok ZAGLAVLJE ima ATTDEF, oznake citaju indeks i vezbu iz atributa', () => {
  const { paket, ime } = paketZa('V01');
  const doc = DXF.parseDxfDoc(paket.delovi['crtez.dxf']);
  const z = doc.entities.find((e) => e.type === 'INSERT' && e.blok === 'ZAGLAVLJE');
  assert.ok(z && z.atributi, 'INSERT ZAGLAVLJE sa atributima');
  assert.deepEqual(z.atributi.map((a) => [a.oznaka, a.text]), [['IME', ''], ['INDEKS', '2024/0123'], ['VEZBA', 'V01']]);
  const def = doc.blokovi.ZAGLAVLJE.entities.filter((e) => e.type === 'ATTDEF');
  assert.deepEqual(def.map((e) => e.oznaka), ['IME', 'INDEKS', 'VEZBA']);
  assert.ok(doc.blokovi.ZAGLAVLJE.entities.filter((e) => e.type === 'LINE').length >= 4, 'okvir zaglavlja');
  const o = A.oznake(doc, ime, {});
  assert.equal(o.indeks, '2024/0123');
  assert.equal(o.vezba, 'V01');
  assert.deepEqual(o.greske, []);
});

test('profesor otvara crtez.dxf iz paketa kao DXF predaju: ocena 100, indeks iz atributa, zaglavlje nije crtez', () => {
  const { paket, ime } = paketZa('V01');
  const a = A.proveriDxf(paket.delovi['crtez.dxf'], { ime, vezba: 'V01' });
  assert.deepEqual([a.indeks, a.vezba], ['2024/0123', 'V01']);
  assert.deepEqual(a.greske, []);
  assert.equal(a.ocena.poeni, 100);
  assert.ok(a.upozorenja.some((u) => /blok ZAGLAVLJE je zaglavlje sa atributima/.test(u)), a.upozorenja.join('\n'));
  assert.ok(!a.upozorenja.some((u) => /INSERT|ATTRIB|SEQEND/.test(u)), 'bez suma o atributima: ' + a.upozorenja.join('\n'));
});

test('proveri paketa sa zaglavljem: ispravan paket, DXF se slaze sa crtez.json (INSERT/ATTRIB se ne broje kao crtez)', () => {
  for (const v of ['V01', 'V13', 'V16']) {
    const { tekst } = paketZa(v);
    const r = C.proveri(tekst);
    assert.ok(r.ispravan, v + ': ' + r.greske.join('; '));
    assert.equal(r.ocena.poeni, 100, v);
  }
});

test('kratka osa u .cadpack predaji: isti savet kao u DXF predaji (CENTEREXE 0,12 iz acad.dwt)', () => {
  const ent = resenje('V13', '2024/0123');
  let osa = 0;
  for (const e of ent) {
    if (e.type !== 'LINE' || e.layer !== 'OSE') continue;
    osa++;
    const dx = e.p2.x - e.p1.x, dy = e.p2.y - e.p1.y, L = Math.hypot(dx, dy), d = 1.88, ux = dx / L, uy = dy / L;
    e.p1 = { x: e.p1.x + ux * d, y: e.p1.y + uy * d };
    e.p2 = { x: e.p2.x - ux * d, y: e.p2.y - uy * d };
  }
  assert.ok(osa > 0, 'V13 ima ose');
  const r = C.proveri(paketZa('V13', ent).tekst);
  assert.ok(r.ocena.poeni < 100, 'kratke ose obaraju ocenu');
  const s = r.upozorenja.filter((u) => /^ose, savet:/.test(u));
  assert.equal(s.length, 1, r.upozorenja.join('\n'));
  assert.match(s[0], /samo za 0,12 mm/);
  assert.match(s[0], /CENTEREXE 0,12 iz sablona acad\.dwt/);
  assert.match(s[0], /CENTEREXE 3,5/);
});

test('tacne ose u .cadpack: nema saveta o osama', () => {
  const r = C.proveri(paketZa('V13').tekst);
  assert.deepEqual(r.upozorenja.filter((u) => /^ose, savet:/.test(u)), []);
});

test('DXF bez zaglavlja ostaje bez sekcije BLOCKS kad nema ni kota (bajt-isti kao pre F20)', () => {
  const s = DXF.entitiesToDxf([{ type: 'LINE', layer: '0', p1: { x: 0, y: 0 }, p2: { x: 10, y: 0 } }]);
  assert.ok(!s.includes('BLOCKS') && !s.includes('ATTDEF') && !s.includes('ZAGLAVLJE'));
});
