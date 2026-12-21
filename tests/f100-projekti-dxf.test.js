'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');

const PR = require('../studio/projekti');
const DXF = require('../core/dxf');
const PK = require('../predaja/cadpack');
const SLJ = require('../studio/slojevi');
const B = require('../tools/build-studio');

function memStorage(pocetak = {}) {
  const m = new Map(Object.entries(pocetak));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

test('K2 core/dxf.js parseDxfDoc cita $INSUNITS i $LTSCALE iz HEADER-a + u build-studio MODULI', () => {
  assert.ok(B.MODULI.includes('studio/projekti.js'));
  assert.ok(B.MODULI.indexOf('studio/projekti.js') > B.MODULI.indexOf('predaja/acad.js'));
  const dxf = PK.dxfCrteza({ ent: [{ id: 1, type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 }, layer: 'VIDLJIVE', pogled: 'nacrt' }], indeks: 'test', vezba: 'SLOBODNO-CM', jedinice: 'cm', ltscale: 15 });
  const doc = DXF.parseDxfDoc(dxf);
  assert.equal(doc.insunits, 5);
  assert.equal(doc.ltscale, 15);
});

test('K2 lossless .cadlab.json cuva polilinije, srafure, slojeve, LTSCALE i beleske bez gubitka', () => {
  const slojevi = SLJ.prazno();
  slojevi.korisnicki.ZIDOVI = { name: 'ZIDOVI', color: 2, linetype: 'DASHED', lineweight: 35 };
  slojevi.stanje.OSE = { on: false, lock: true };
  slojevi.osnovni.VIDLJIVE = { color: 3 };
  const ent = [
    { id: 1, type: 'LWPOLYLINE', vertices: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 60 }, { x: 0, y: 60 }], closed: true, layer: 'ZIDOVI', pogled: 'nacrt' },
    { id: 2, type: 'HATCH', obrazac: 'ANSI31', skala: 2, ugao: 0, petlje: [[{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 60 }, { x: 0, y: 60 }]], layer: 'SRAFURA', pogled: 'nacrt' },
    { id: 3, type: 'CIRCLE', center: { x: 50, y: 30 }, r: 10, layer: 'VIDLJIVE', pogled: 'nacrt' },
  ];
  const json = PR.serijalizuj({ naziv: 'Stan 2S', jedinica: 'cm', ent, nextId: 4, slojevi, ltscale: 12, beleske: [{ id: 'b1', x: 10, y: 20, tekst: 'Proveri zid' }], utisak: 'Radi brzo' });
  const r = PR.otvoriFajl('stan-2s.cadlab.json', json);
  assert.equal(r.ok, true);
  assert.equal(r.podaci.naziv, 'Stan 2S');
  assert.equal(r.podaci.jedinica, 'cm');
  assert.equal(r.podaci.ent.length, 3);
  assert.equal(r.podaci.ent[0].type, 'LWPOLYLINE');
  assert.equal(r.podaci.ent[0].closed, true);
  assert.equal(r.podaci.ent[1].type, 'HATCH');
  assert.equal(r.podaci.ent[1].obrazac, 'ANSI31');
  assert.deepEqual(r.podaci.slojevi.korisnicki.ZIDOVI, { name: 'ZIDOVI', color: 2, linetype: 'DASHED', lineweight: 35 });
  assert.equal(r.podaci.slojevi.stanje.OSE.lock, true);
  assert.equal(r.podaci.ltscale, 12);
  assert.equal(r.podaci.beleske[0].tekst, 'Proveri zid');
});

test('K2 uveziDxf cuva ravne LWPOLYLINE, lukove iz bulge-a, slojeve, srafure i $INSUNITS/$LTSCALE', () => {
  const dxf = [
    '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '5', '9', '$LTSCALE', '40', '8', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER',
    '0', 'LAYER', '2', 'ZIDOVI', '70', '0', '62', '1', '6', 'DASHED', '370', '35',
    '0', 'ENDTAB', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
    // Ravna zatvorena polilinija -> ostaje LWPOLYLINE!
    '0', 'LWPOLYLINE', '8', 'ZIDOVI', '90', '3', '70', '1', '10', '0', '20', '0', '10', '40', '20', '0', '10', '0', '20', '30',
    // Polilinija sa bulge-om -> razlaze se u LINE + ARC
    '0', 'LWPOLYLINE', '8', 'VIDLJIVE', '90', '2', '70', '0', '10', '50', '20', '0', '42', '1', '10', '70', '20', '0',
    // Puna srafura (SOLID na SRAFURA)
    '0', 'SOLID', '8', 'SRAFURA', '10', '0', '20', '0', '11', '10', '21', '0', '12', '0', '22', '10', '13', '10', '23', '10',
    '0', 'ENDSEC', '0', 'EOF',
  ].join('\n');

  const r = PR.otvoriFajl('projekat.dxf', dxf);
  assert.equal(r.ok, true, r.greska);
  assert.equal(r.podaci.jedinica, 'cm');
  assert.equal(r.podaci.ltscale, 8);
  assert.equal(r.podaci.slojevi.korisnicki.ZIDOVI.color, 1);
  assert.equal(r.podaci.slojevi.korisnicki.ZIDOVI.linetype, 'DASHED');
  const vrste = r.podaci.ent.map((e) => e.type);
  assert.ok(vrste.includes('LWPOLYLINE'), 'ravna polilinija ostaje LWPOLYLINE: ' + vrste);
  assert.ok(vrste.includes('ARC'), 'bulge polilinija daje ARC: ' + vrste);
  assert.ok(vrste.includes('HATCH'), 'SOLID na sloju SRAFURA daje HATCH: ' + vrste);

  // Round-trip DXF iz PK.dxfCrteza (sa krugom, linijom, tekstom i sopstvenim slojem)
  const slojeviOut = [{ name: 'ZIDOVI', color: 2, linetype: 'DASHED', lineweight: 35 }];
  const exportDxf = PK.dxfCrteza({
    ent: [
      { id: 1, type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 200, y: 0 }, layer: 'ZIDOVI' },
      { id: 2, type: 'CIRCLE', center: { x: 100, y: 50 }, r: 20, layer: 'VIDLJIVE' },
      { id: 3, type: 'TEXT', p1: { x: 10, y: 10 }, height: 25, rotation: 0, text: 'Dnevna', layer: 'TEKST' },
    ],
    indeks: 'cad', vezba: 'Proj', jedinice: 'mm', slojevi: slojeviOut, ltscale: 3,
  });
  const rt = PR.uveziDxf(exportDxf, 'roundtrip.dxf');
  assert.equal(rt.ok, true);
  assert.equal(rt.podaci.jedinica, 'mm');
  assert.equal(rt.podaci.ltscale, 3);
  assert.equal(rt.podaci.ent.filter((e) => e.type === 'LINE' && e.layer === 'ZIDOVI').length, 1);
  assert.equal(rt.podaci.ent.filter((e) => e.type === 'CIRCLE').length, 1);
  assert.equal(rt.podaci.ent.filter((e) => e.type === 'TEXT' && e.text === 'Dnevna').length, 1);
});

test('K2 vise crteza u pregledacu: migracija starih zapisa, CRUD i izolacija od skolske memorije', () => {
  const st = memStorage({
    'cadlab.crtez.primer.SLOBODNO-CM': JSON.stringify({ ent: [{ id: 1, type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 10, y: 0 }, layer: 'VIDLJIVE', pogled: 'nacrt' }], nextId: 2 }),
    'cadlab.mobi.v1': JSON.stringify({ entities: [{ type: 'CIRCLE', center: { x: 5, y: 5 }, r: 3 }], beleske: [{ x: 1, y: 2, tekst: 'Test mobi' }] }),
  });
  const s1 = PR.spisak(st);
  assert.equal(s1.spisak.length, 2, 'migrira oba stara slobodna crteza bez brisanja izvora');
  assert.ok(st.getItem('cadlab.crtez.primer.SLOBODNO-CM'));
  assert.ok(st.getItem('cadlab.mobi.v1'));

  const p2 = PR.noviProjekat(st, { naziv: 'Kuca A', jedinica: 'cm' });
  const p3 = PR.duplirajProjekat(st, p2.id);
  assert.match(p3.naziv, /kopija/);
  assert.equal(PR.preimenujProjekat(st, p2.id, 'Kuca B'), 'Kuca B');
  const ob = PR.obrisiProjekat(st, p3.id);
  assert.equal(ob.ok, true);
  // Ne brise poslednji crtez
  while (PR.spisak(st).spisak.length > 1) PR.obrisiProjekat(st, PR.spisak(st).spisak[0].id);
  assert.equal(PR.obrisiProjekat(st, PR.spisak(st).spisak[0].id).ok, false);
});
