'use strict';
// F23: upis IME klikom na polje zaglavlja u studiju (kao EATTEDIT u AutoCAD-u). Ime ide u stanje crteza
// (studio/app.js upisiIme) i u .cadpack: crtez.json zaglavlje.polja[IME].vrednost + ATTRIB IME u crtez.dxf
// (predaja/cadpack.js zaglavljePaketa(indeks, vezba, ime) -> sastavi). Hesovi delova ostaju dokaz (proveri ih
// vec proverava); zaglavlje se i dalje ne ocenjuje kao crtez, pa paket sa imenom prolazi kao ispravan 100.
// Hit-test polja na platnu je isti izvor geometrije: core/dxf.js poljeZaglavlja(nad zaglavljeGeometrija).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
const C = require('../predaja/cadpack');
const DXF = require('../core/dxf');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');

// savrseno resenje vezbe kao entiteti studija (isto kao tests/f21-zaglavlje-studio.test.js)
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

const paketZa = (vezba, ent, indeks = '2024/0123', ime) => C.sastavi({ indeks, vezba, ime, ent: ent || resenje(vezba, indeks), dnevnik: '', kreirano: '2026-12-04T18:00:00.000Z' });

test('zaglavljePaketa: treci argument ime postaje vrednost polja IME; bez imena ostaje prazno (kao pre F23)', () => {
  const bez = C.zaglavljePaketa('2024/0123', 'V01');
  assert.deepEqual(bez.polja.map((p) => [p.oznaka, p.vrednost || '']), [['IME', ''], ['INDEKS', '2024/0123'], ['VEZBA', 'V01']]);
  const sa = C.zaglavljePaketa('2024/0123', 'V01', 'Pera Peric');
  assert.equal(sa.polja[0].vrednost, 'Pera Peric');
  assert.equal(sa.polja[1].vrednost, '2024/0123');
  assert.equal(sa.polja[2].vrednost, 'V01');
});

test('poljeZaglavlja: pravougaonik polja u svetu (mm) — IME je najvisi red, tekst polja je unutar reda; nepoznata oznaka -> null', () => {
  const ent = [{ type: 'LINE', p1: { x: 10, y: 0 }, p2: { x: 40, y: 0 } }];
  const g = DXF.zaglavljeGeometrija(C.zaglavljePaketa('2024/0123', 'V01', 'Pera Peric'), ent);
  // baza = (10, 0 - 15 - 18) = (10, -33); visina 18, red 6
  const ime = DXF.poljeZaglavlja(g, 'IME');
  assert.deepEqual(ime, { oznaka: 'IME', x: 10, y: -21, sirina: 90, visina: 6 });
  assert.ok(g.polja[0].y + g.baza.y >= ime.y && g.polja[0].y + g.baza.y <= ime.y + ime.visina, 'tekst IME reda je unutar pravougaonika polja');
  const ind = DXF.poljeZaglavlja(g, 'INDEKS'), vez = DXF.poljeZaglavlja(g, 'VEZBA');
  assert.equal(ind.y, -27); assert.equal(vez.y, -33);   // redovi idu nadole: IME [-21,-15], INDEKS [-27,-21], VEZBA [-33,-27]
  assert.ok(ime.y === ind.y + ind.visina && ind.y === vez.y + vez.visina, 'redovi se ne preklapaju');
  assert.equal(DXF.poljeZaglavlja(g, 'NEPOSTOJECE'), null);
});

test('paket sa imenom: crtez.json zaglavlje IME + ATTRIB IME u crtez.dxf nose ime; proveri ispravan, ocena 100, zaglavlje nije crtez', () => {
  for (const v of ['V01', 'V13', 'V16']) {
    const ime = `Student ${v} F23`;
    const { paket, tekst } = paketZa(v, null, '2024/0123', ime);
    const cj = JSON.parse(paket.delovi['crtez.json']);
    assert.equal(cj.zaglavlje.polja[0].vrednost, ime, v);
    assert.equal(cj.zaglavlje.polja[1].vrednost, '2024/0123', v);
    const doc = DXF.parseDxfDoc(paket.delovi['crtez.dxf']);
    const ins = doc.entities.find((e) => e.type === 'INSERT' && e.blok === 'ZAGLAVLJE' && e.atributi);
    assert.deepEqual(Object.fromEntries(ins.atributi.map((a) => [a.oznaka, a.text])), { IME: ime, INDEKS: '2024/0123', VEZBA: v }, v);
    const pr = C.proveri(tekst);
    assert.ok(pr.ispravan, v + ': ' + pr.greske.join('; '));
    assert.equal(pr.ocena.poeni, 100, v);
    assert.equal(pr.zaglavlje.polja.IME, ime, v);
    assert.equal(pr.ocena.linija, resenje(v, '2024/0123').filter((e) => e.type === 'LINE').length, v + ': zaglavlje se ne broji kao linija crteza');
    assert.equal(paket.manifest.delovi.length, 3, v + ': delovi ostaju crtez.json/crtez.dxf/dnevnik.jsonl sa sha256');
  }
  // bez imena paket je bajt-isti kao pre F23 (nema nazadne promene formata)
  const a = paketZa('V01', null, '2024/0123', undefined).tekst;
  const b = paketZa('V01', null, '2024/0123', '').tekst;
  assert.equal(a, b);
  const pr = C.proveri(a);
  assert.ok(pr.ispravan && pr.zaglavlje.polja.IME === '', pr.greske.join('; '));
});

test('mutacija: ATTRIB IME u crtez.dxf ne odgovara crtez.json -> proveri pada sa greskom o zaglavlju (hesovi namerno azurni)', () => {
  const ime = 'Student V01 F23';
  const { tekst } = paketZa('V01', null, '2024/0123', ime);
  const pk = JSON.parse(tekst);
  const staro = `1\n${ime}\n2\nIME`;
  assert.ok(pk.delovi['crtez.dxf'].includes(staro), 'ATTRIB IME u DXF-u nosi ime');
  pk.delovi['crtez.dxf'] = pk.delovi['crtez.dxf'].replace(staro, '1\nNeko Drugi\n2\nIME');
  for (const d of pk.manifest.delovi) {
    if (d.ime !== 'crtez.dxf') continue;
    d.sha256 = C.sha256(pk.delovi['crtez.dxf']); d.bajtova = C.utf8(pk.delovi['crtez.dxf']).length;
  }
  pk.manifest_sha256 = C.sha256(C.kanonski(pk.manifest));
  const pr = C.proveri(JSON.stringify(pk));
  assert.ok(!pr.ispravan);
  assert.ok(pr.greske.some((g) => /zaglavlje: atribut IME/.test(g)), pr.greske.join('; '));
});

test('mutacija: samo crtez.json promeni IME -> proveri pada (DXF atribut vise ne odgovara crtez.json)', () => {
  const ime = 'Student V01 F23';
  const { tekst } = paketZa('V01', null, '2024/0123', ime);
  const pk = JSON.parse(tekst);
  const cj = JSON.parse(pk.delovi['crtez.json']);
  cj.zaglavlje.polja[0].vrednost = 'Neko Drugi';
  pk.delovi['crtez.json'] = JSON.stringify(cj);
  for (const d of pk.manifest.delovi) {
    if (d.ime !== 'crtez.json') continue;
    d.sha256 = C.sha256(pk.delovi['crtez.json']); d.bajtova = C.utf8(pk.delovi['crtez.json']).length;
  }
  pk.manifest_sha256 = C.sha256(C.kanonski(pk.manifest));
  const pr = C.proveri(JSON.stringify(pk));
  assert.ok(!pr.ispravan);
  assert.ok(pr.greske.some((g) => /zaglavlje: atribut IME u crtez.dxf je "Student V01 F23", u crtez.json "Neko Drugi"/.test(g)), pr.greske.join('; '));
});

test('studio: bundle je svež (core/dxf.js i predaja/cadpack.js unutra), app.js ima klik-upis i izlaze ga u cadlabStudio API, proba.js proverava F23', () => {
  const koren = path.join(__dirname, '..');
  const kod = fs.readFileSync(path.join(koren, 'studio', 'cadlab.bundle.js'), 'utf8');
  for (const rel of ['core/dxf.js', 'predaja/cadpack.js']) {
    assert.ok(kod.includes(fs.readFileSync(path.join(koren, rel), 'utf8')), `cadlab.bundle.js je zastareo za ${rel}: pokreni node tools/build-studio.js`);
  }
  const g = {}; vm.createContext(g); vm.runInContext(kod.replace('typeof window !== "undefined" ? window : globalThis', 'globalThis'), g);
  const dxf = g.cadlab.require('core/dxf.js');
  assert.equal(typeof dxf.poljeZaglavlja, 'function');
  const gg = dxf.zaglavljeGeometrija(g.cadlab.require('predaja/cadpack.js').zaglavljePaketa('2024/0123', 'V01', 'Pera Peric'), [{ type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 30, y: 0 } }]);
  const cell = dxf.poljeZaglavlja(gg, 'IME');
  assert.equal(cell.oznaka, 'IME'); assert.equal(cell.y, -15 - 6);   // baza (0,-33), visina 18: IME red je [-21,-15]
  const app = fs.readFileSync(path.join(koren, 'studio', 'app.js'), 'utf8');
  for (const deo of ['function otvoriUredjivac()', 'function upisiIme(', 'function poljeNaEkranu(', 'function poljeZaglavljaNa(', "zaglavljePaketa(S.indeks.trim() || 'primer', S.vezba, S.ime)", 'ime: S.ime', 'upisiIme, otvoriUredjivac, poljeNaEkranu, poljeZaglavljaNa']) {
    assert.ok(app.includes(deo), 'app.js: ' + deo);
  }
  const proba = fs.readFileSync(path.join(koren, 'studio', 'proba.js'), 'utf8');
  assert.ok(proba.includes('imeUredjivac') && proba.includes('F23'), 'proba.js proverava F23 upis przez klik');
});
