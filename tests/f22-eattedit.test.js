'use strict';
// F22: EATTEDIT-putanja upisa u AutoCAD 2025. U punom prozoru dvoklik na zaglavlje (INSERT bloka sa
// atributima) otvara dijalog koji upisuje grupu 1 (vrednost) ATTRIB-a — u motoru to je entmod + entupd.
// U konzoli bez ekrana (accoreconsole) _.EATTEDIT prijavljuje "Unknown command" (proba f22c.scr), pa je
// entmod nad grupom 1 jedini programski put, a dijalog u GUI radi isto to.
// Test simulira taj upis na nivou DXF teksta nad crtez.dxf iz .cadpack paketa (isti redosled grupa kao
// AutoCAD R12: 1 vrednost, 2 oznaka) i proverava da citac i dalje cita atribute i da ocena ostaje 100.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../predaja/cadpack');
const A = require('../predaja/acad');
const DXF = require('../core/dxf');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');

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

// isto sto EATTEDIT dijalog / entmod rade nad izabranim INSERT-om: zamena grupe 1 ATTRIB-a sa oznakom
function eatteditUpis(tekst, oznaka, novaVrednost) {
  const redovi = tekst.split('\n');
  const izlaz = redovi.slice();
  let i = 0, uAttrib = false, grupa1 = -1, tag = null;
  while (i + 1 < redovi.length) {
    const kod = redovi[i].trim();
    if (kod === '0') {
      if (uAttrib && tag === oznaka && grupa1 >= 0) izlaz[grupa1 + 1] = novaVrednost;
      uAttrib = redovi[i + 1] === 'ATTRIB'; grupa1 = -1; tag = null;
    } else if (uAttrib && kod === '1') grupa1 = i;
    else if (uAttrib && kod === '2') tag = redovi[i + 1];
    i += 2;
  }
  if (uAttrib && tag === oznaka && grupa1 >= 0) izlaz[grupa1 + 1] = novaVrednost;
  return izlaz.join('\n');
}

test('EATTEDIT upis IME nad crtez.dxf iz paketa: citac vidi novo ime, indeks ostaje 2024/0123, ocena 100', () => {
  const { paket, ime } = paketZa('V01');
  const dxf0 = paket.delovi['crtez.dxf'];
  const dxf1 = eatteditUpis(dxf0, 'IME', 'Proba Student F22');
  assert.notEqual(dxf1, dxf0, 'upis menja DXF tekst');
  const doc = DXF.parseDxfDoc(dxf1);
  const z = doc.entities.find((e) => e.type === 'INSERT' && e.blok === 'ZAGLAVLJE');
  assert.deepEqual(z.atributi.map((a) => [a.oznaka, a.text]), [['IME', 'Proba Student F22'], ['INDEKS', '2024/0123'], ['VEZBA', 'V01']]);
  const o = A.oznake(doc, ime, {});
  assert.equal(o.indeks, '2024/0123');
  assert.equal(o.vezba, 'V01');
  assert.deepEqual(o.greske, []);
  const a = A.proveriDxf(dxf1, { ime, vezba: 'V01' });
  assert.equal(a.ocena.poeni, 100);
  assert.deepEqual(a.greske, []);
  assert.ok(a.upozorenja.some((u) => /blok ZAGLAVLJE je zaglavlje sa atributima/.test(u)), a.upozorenja.join('\n'));
  assert.ok(!a.upozorenja.some((u) => /INSERT|ATTRIB|SEQEND/.test(u)), 'zaglavlje se ne broji kao crtez: ' + a.upozorenja.join('\n'));
});

test('EATTEDIT upis ne dira ATTDEF u definiciji bloka (predlozak ostaje prazan) i SEQEND ostaje', () => {
  const { paket } = paketZa('V01');
  const dxf1 = eatteditUpis(paket.delovi['crtez.dxf'], 'IME', 'Proba Student F22');
  const doc = DXF.parseDxfDoc(dxf1);
  const def = doc.blokovi.ZAGLAVLJE.entities.filter((e) => e.type === 'ATTDEF' && e.oznaka === 'IME');
  assert.equal(def.length, 1);
  assert.equal(def[0].text, '', 'ATTDEF je predlozak, EATTEDIT ga ne dira');
  assert.ok(dxf1.includes('0\nSEQEND'), 'SEQEND ostaje posle ATTRIB');
});

test('EATTEDIT upis INDEksa (ako student upise svoj indeks kroz isti dijalog): oznake citaju novi indeks iz atributa', () => {
  const { paket, ime } = paketZa('V01');
  const dxf1 = eatteditUpis(paket.delovi['crtez.dxf'], 'INDEKS', '2024/9999');
  const doc = DXF.parseDxfDoc(dxf1);
  const o = A.oznake(doc, ime, {});
  assert.equal(o.indeks, '2024/9999', 'atribut ima prednost nad tekstom');
  assert.deepEqual(o.greske, []);
});

test('upis van ENTITIES sekcije (ATTDEF u BLOCKS) se ne dira — EATTEDIT menja samo vrednost u umetanju', () => {
  const { paket } = paketZa('V01');
  const dxf0 = paket.delovi['crtez.dxf'];
  const dxf1 = eatteditUpis(dxf0, 'VEZBA', 'V02');
  const doc = DXF.parseDxfDoc(dxf1);
  const z = doc.entities.find((e) => e.type === 'INSERT' && e.blok === 'ZAGLAVLJE');
  assert.equal(z.atributi.find((a) => a.oznaka === 'VEZBA').text, 'V02');
  const def = doc.blokovi.ZAGLAVLJE.entities.find((e) => e.type === 'ATTDEF' && e.oznaka === 'VEZBA');
  assert.notEqual(def.text, 'V02', 'ATTDEF predlozak nepromenjen');
});
