'use strict';
// F36: V00 „Pločica sa ručkom“ — ravna probna vežba (telefon, nedelja 0): stalne mere, isti grader,
// paket .cadpack i ponovna provera kao za vežbe tri projekcije. Katalog projekcija (VEZBE) se ne menja.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const RV = require('../katalog/vezbe-ravne.js');
const { VEZBE } = require('../katalog/vezbe.js');
const KUR = require('../katalog/kurikulum.js');
const G = require('../katalog/grader.js');
const PK = require('../predaja/cadpack.js');

const root = path.join(__dirname, '..');
let id = 0;
const L = (x1, y1, x2, y2) => ({ id: 'e' + (++id), type: 'LINE', p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 }, layer: 'VIDLJIVE', pogled: 'nacrt' });
const C = (x, y, r) => ({ id: 'e' + (++id), type: 'CIRCLE', center: { x, y }, r, layer: 'VIDLJIVE', pogled: 'nacrt' });
const A = (x, y, r, a, b) => ({ id: 'e' + (++id), type: 'ARC', center: { x, y }, r, startAngle: a, endAngle: b, layer: 'VIDLJIVE', pogled: 'nacrt' });

/** Gotov crtež tačno kako ga studio ostavi posle koraka 1–9 (izmereno na telefonu 07.12.2026: 8 linija, 3 kruga, 1 luk). */
const gotovo = (dx = 0, dy = 0) => [
  L(0, 0, 100, 0), L(100, 0, 100, 60), L(0, 60, 100, 60), L(0, 0, 0, 60),
  L(10, 10, 90, 10), L(10, 50, 90, 50), L(10, 10, 10, 50), L(90, 10, 90, 50),
  C(50, 30, 15), C(20, 30, 5), C(80, 30, 5), A(50, 60, 20, 0, Math.PI),
].map((e) => (e.type === 'LINE' ? { ...e, p1: { x: e.p1.x + dx, y: e.p1.y + dy }, p2: { x: e.p2.x + dx, y: e.p2.y + dy } } : { ...e, center: { x: e.center.x + dx, y: e.center.y + dy } }));

test('f36: V00 je ravna vežba van kataloga projekcija i van kurikuluma', () => {
  const v = RV.nadjiRavnu('v00');
  assert.ok(v && v.ravna && v.id === 'V00' && v.nivo === 0);
  assert.equal(VEZBE.length, 17);
  assert.ok(!VEZBE.some((x) => x.id === 'V00'));
  assert.ok(Array.isArray(KUR.NEDELJE) && KUR.NEDELJE.length > 0);
  assert.ok(!JSON.stringify([KUR.NEDELJE, KUR.NEDELJA_0]).includes('"V00"'));
  assert.ok(/^V\d{2}$/.test(v.id), 'server Urbanog zurnala prima samo oznake V + dve cifre');
  assert.ok(fs.existsSync(path.join(root, 'studio', v.uputstvo)), 'list koraka je uz studio');
});

test('f36: tačan crtež V00 je 100 / 100, bilo gde na listu', () => {
  const O = RV.ocekivanoRavne(RV.nadjiRavnu('V00')).pogledi;
  for (const [dx, dy] of [[0, 0], [37.5, -12]]) {
    const r = G.oceni(O, PK.predatoIzEntiteta(gotovo(dx, dy)));
    assert.equal(r.poeni, 100, `pomak ${dx},${dy}`); assert.ok(r.tacno);
  }
});

test('f36: nedostajući luk i ostavljen pravougaonik obaraju ocenu', () => {
  const O = RV.ocekivanoRavne(RV.nadjiRavnu('V00')).pogledi;
  const bezLuka = gotovo().filter((e) => e.type !== 'ARC');
  const r1 = G.oceni(O, PK.predatoIzEntiteta(bezLuka));
  assert.ok(!r1.tacno && r1.poeni < 100);
  assert.ok(r1.pogledi.nacrt.vidljive.nedostaje.some((k) => k.r === 20), 'luk R20 je prijavljen kao nedostaje');
  const saPravougaonikom = [...gotovo(), L(120, 0, 160, 0), L(160, 0, 160, 60), L(160, 60, 120, 60), L(120, 60, 120, 0)];
  const r2 = G.oceni(O, PK.predatoIzEntiteta(saPravougaonikom));
  assert.ok(!r2.tacno && r2.poeni < 100 && r2.visak > 0);
});

test('f36: .cadpack za V00 se sastavlja i prolazi ponovnu proveru (bez parametara i bez ocene kota)', () => {
  const { paket, tekst, ime } = PK.sastavi({ indeks: '125/26', vezba: 'V00', ent: gotovo(), dnevnik: JSON.stringify({ t: '2026-12-07T10:00:00Z', indeks: '125/26', vezba: 'V00', ev: 'linija' }) + '\n' });
  assert.equal(ime, 'cadlab-125_26-V00.cadpack');
  assert.equal(paket.manifest.vezba, 'V00');
  assert.equal(paket.manifest.nivo, 0);
  assert.deepEqual(paket.manifest.parametri, {});
  assert.equal(paket.manifest.ocena_studija.poeni, 100);
  assert.equal(PK.oceniKoteStudija(gotovo(), 'V00', '125/26'), null);
  const izv = PK.proveri(tekst);
  assert.deepEqual(izv.greske, []);
  assert.ok(izv.ispravan);
  assert.equal(izv.ocena.poeni, 100);
  // isti crtež za drugi indeks: V00 nema parametre indeksa, pa je i dalje ispravan
  const drugi = PK.proveri(PK.sastavi({ indeks: '15/25g', vezba: 'V00', ent: gotovo(), dnevnik: '' }).tekst);
  assert.ok(drugi.ispravan, drugi.greske.join('; '));
});

test('f36: studio nudi V00 prvu, skriva izbor pogleda i bundle nosi ravne vežbe', () => {
  const app = fs.readFileSync(path.join(root, 'studio', 'app.js'), 'utf8');
  assert.ok(app.includes("const VEZBE = [...RV.RAVNE, ...PROJEKCIJE];"));
  assert.ok(/grupaPogleda\.hidden = !!v\.ravna/.test(app));
  const css = fs.readFileSync(path.join(root, 'studio', 'studio.css'), 'utf8');
  assert.ok(css.includes('.grupa[hidden] { display: none; }'));
  const kod = fs.readFileSync(path.join(root, 'studio', 'cadlab.bundle.js'), 'utf8');
  const g = {}; vm.createContext(g); vm.runInContext(kod.replace('typeof window !== "undefined" ? window : globalThis', 'globalThis'), g);
  const R = g.cadlab.require('katalog/vezbe-ravne.js');
  assert.equal(R.RAVNE[0].id, 'V00');
  assert.ok(kod.includes(fs.readFileSync(path.join(root, 'katalog', 'vezbe-ravne.js'), 'utf8')), 'bundle je zastareo: node tools/build-studio.js');
  assert.ok(R.svgRavne(R.RAVNE[0]).startsWith('<svg'));
});
