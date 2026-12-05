'use strict';
// F34: ulazni PSVT:R upitnik nedelje 0 kao GUI u studiju (nastavak F33, izvor 10.18260/1-2--31736).
// katalog/upitnik.js — pitanja i ocena (skor, poziv strogo ispod 70%); studio/app.js — ekran "Nedelja 0"
// cuva rezultat u stanje studenta (localStorage, kljuc samo po indeksu); predaja/cadpack.js — manifest.nedelja0
// kao dokaz profesoru (sastavi stavlja i validira, proveri ponovo proverava saglasnost poziva sa skorom).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');

const UP = require('../katalog/upitnik');
const PSVT = require('../katalog/psvt');
const C = require('../predaja/cadpack');
const K = require('../katalog/kurikulum');
const { VEZBE } = require('../katalog/vezbe');
const P = require('../katalog/projekcije');
const { KOMANDE } = require('../studio/komande');

const STUDIO = Object.keys(KOMANDE);
const koren = path.join(__dirname, '..');

// savrseno resenje vezbe kao entiteti studija (isto kao tests/f23-ime-studio.test.js)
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

const paketZa = (vezba, ent, indeks = '2024/0123', nedelja0) =>
  C.sastavi({ indeks, vezba, ent: ent || resenje(vezba, indeks), dnevnik: '', kreirano: '2026-12-04T23:40:00.000Z', ...(nedelja0 ? { nedelja0 } : {}) });

test('f34: upitnik ima pitanja sa opcijama i tacnim odgovorom; ocena racuna skor, procenat i broj odgovorenih', () => {
  assert.ok(UP.PITANJA.length >= 10, 'bar 10 pitanja nedelje 0');
  for (const q of UP.PITANJA) {
    assert.ok(q.id && q.tekst && q.vrsta, 'pitanje ima id/tekst/vrstu');
    assert.ok(Array.isArray(q.opcije) && q.opcije.length >= 4, `${q.id} ima bar 4 opcije`);
    assert.ok(Number.isInteger(q.tacan) && q.tacan >= 0 && q.tacan < q.opcije.length, `${q.id} tacan je indeks opcije`);
  }
  const sviTacni = UP.PITANJA.map((q) => q.tacan);
  const r1 = UP.oceniUpitnik(sviTacni);
  assert.equal(r1.ukupno, UP.PITANJA.length);
  assert.equal(r1.odgovoreno, UP.PITANJA.length);
  assert.equal(r1.tacno, UP.PITANJA.length);
  assert.equal(r1.skor, 1); assert.equal(r1.procenat, 100);
  const nista = UP.PITANJA.map((q) => (q.tacan + 1) % q.opcije.length);
  const r0 = UP.oceniUpitnik(nista);
  assert.equal(r0.tacno, 0); assert.equal(r0.skor, 0); assert.equal(r0.procenat, 0);
  const pola = UP.PITANJA.map((q, i) => (i % 2 === 0 ? q.tacan : (q.tacan + 1) % q.opcije.length));
  const rp = UP.oceniUpitnik(pola);
  assert.equal(rp.tacno, Math.ceil(UP.PITANJA.length / 2));
  assert.equal(rp.skor, 0.5); assert.equal(rp.procenat, 50);
  // bez odgovora (null) se ne broji kao tacno, ali i ne kao odgovoreno
  const bez = UP.oceniUpitnik(UP.PITANJA.map(() => null));
  assert.equal(bez.odgovoreno, 0); assert.equal(bez.tacno, 0); assert.equal(bez.skor, 0);
  assert.throws(() => UP.oceniUpitnik([0, 1]), RangeError);
  assert.throws(() => UP.oceniUpitnik(UP.PITANJA.map(() => 99)), RangeError);
  assert.throws(() => UP.oceniUpitnik(UP.PITANJA.map(() => 'A')), RangeError);
});

test('f34: rezultat nedelje 0 — poziv strogo ispod praga 70%, plan, izvor DOI, serijalizacija round-trip', () => {
  const pola = UP.PITANJA.map((q, i) => (i % 2 === 0 ? q.tacan : (q.tacan + 1) % q.opcije.length));
  const r = UP.rezultatNedelja0(pola, '2026-12-04T23:40:00.000Z');
  assert.equal(r.format, 'cadlab-psvt/1');
  assert.equal(r.datum, '2026-12-04T23:40:00.000Z');
  assert.equal(r.ocena.skor, 0.5);
  assert.equal(r.poziv, true, 'skor 0.5 < prag 0.7 -> poziv u radionicu');
  assert.equal(r.preporuka.prag, PSVT.PRAG_RADIONICE);
  assert.equal(r.plan.length, 3);
  assert.match(r.izvor, /10\.18260\/1-2--31736/);
  assert.deepEqual([...r.odgovori], pola);
  const r2 = UP.rezultatNedelja0(UP.PITANJA.map((q) => q.tacan));
  assert.equal(r2.poziv, false);
  // serijalizacija u stanje i nazad
  const nazad = UP.parsajRezultat(UP.serijalizujRezultat(r));
  assert.deepEqual(nazad.ocena, r.ocena);
  assert.equal(nazad.poziv, r.poziv);
  assert.deepEqual([...nazad.odgovori], pola);
  // parsaj odbija ostecenо stanje (ne baca)
  assert.equal(UP.parsajRezultat(''), null);
  assert.equal(UP.parsajRezultat('nista'), null);
  assert.equal(UP.parsajRezultat(JSON.stringify({ format: 'cadlab-psvt/1', ocena: { skor: 2 }, poziv: false, odgovori: [] })), null);
  assert.equal(UP.parsajRezultat(JSON.stringify({ format: 'cadlab-psvt/1', ocena: { skor: 0.5 }, poziv: false, odgovori: pola })), null, 'poziv nesaglasan sa skorom');
  assert.equal(UP.parsajRezultat(JSON.stringify({ format: 'cadlab-psvt/1', ocena: { skor: 0.5 }, poziv: true, odgovori: [0] })), null, 'los broj odgovora');
  assert.throws(() => UP.serijalizujRezultat({ format: 'x' }), RangeError);
});

test('f34: cadpack — sastavi sa nedelja0 stavlja manifest.nedelja0 (dokaz), proveri ga validira i paket je ispravan', () => {
  const n0 = { skor: 0.5, procenat: 50, tacno: 5, odgovoreno: 10, ukupno: 10, poziv: true, datum: '2026-12-04T23:40:00.000Z' };
  const p = paketZa('V01', null, '2024/0123', n0);
  assert.ok(p.paket.manifest.nedelja0, 'manifest ima nedelja0');
  assert.equal(p.paket.manifest.nedelja0.skor, 0.5);
  assert.equal(p.paket.manifest.nedelja0.poziv, true);
  assert.match(p.paket.manifest.nedelja0.izvor, /10\.18260\/1-2--31736/);
  const v = C.proveri(p.tekst);
  assert.equal(v.ispravan, true, 'greske: ' + v.greske.join('; '));
  assert.equal(v.nedelja0.skor, 0.5);
  assert.equal(v.nedelja0.poziv, true);
  // bez nedelja0 paket ostaje kao pre F34 (nema polja) — unazad kompatibilno
  const p0 = paketZa('V01');
  assert.equal(p0.paket.manifest.nedelja0, undefined);
  assert.equal(C.proveri(p0.tekst).ispravan, true);
  // sastavi odbija los nedelja0 (fail fast u studiju)
  assert.throws(() => paketZa('V01', null, '2024/0123', { skor: 1.5, poziv: false }), /skor/);
  assert.throws(() => paketZa('V01', null, '2024/0123', { skor: 0.5, poziv: false }), /poziv/);
  // proveri otkriva rucno izmenjen poziv (manifest menjan -> i hes pada, plus nesklad poziva)
  const pk = JSON.parse(p.tekst);
  pk.manifest.nedelja0.poziv = false;
  const v2 = C.proveri(JSON.stringify(pk));
  assert.ok(v2.greske.some((g) => g.includes('nedelja0')), 'greske: ' + v2.greske.join('; '));
  assert.equal(v2.ispravan, false);
});

test('f34: zicanje — f34 u npm test, MODULI i bundle imaju katalog/upitnik.js, app.js/index.html imaju ekran nedelje 0, proba.js proverava F34, KURIKULUM.md aktuelan', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(koren, 'package.json'), 'utf8'));
  assert.ok(pkg.scripts.test.includes('tests/f34-upitnik-studio.test.js'), 'dodaj tests/f34-upitnik-studio.test.js u scripts.test');
  const build = fs.readFileSync(path.join(koren, 'tools', 'build-studio.js'), 'utf8');
  assert.ok(build.includes("'katalog/upitnik.js'"), 'dodaj katalog/upitnik.js u MODULI tools/build-studio.js');
  const kod = fs.readFileSync(path.join(koren, 'studio', 'cadlab.bundle.js'), 'utf8');
  assert.ok(kod.includes(fs.readFileSync(path.join(koren, 'katalog', 'upitnik.js'), 'utf8')), 'cadlab.bundle.js je zastareo za katalog/upitnik.js: pokreni node tools/build-studio.js');
  const g = {}; vm.createContext(g); vm.runInContext(kod.replace('typeof window !== "undefined" ? window : globalThis', 'globalThis'), g);
  const up = g.cadlab.require('katalog/upitnik.js');
  assert.equal(up.PITANJA.length, UP.PITANJA.length);
  assert.equal(up.oceniUpitnik(up.PITANJA.map((q) => q.tacan)).skor, 1);
  const app = fs.readFileSync(path.join(koren, 'studio', 'app.js'), 'utf8');
  for (const deo of ["const UP = R('katalog/upitnik.js');", 'function psvtStanje()', 'function psvtOceni(', 'function nedelja0ZaPaket()', "$('btnPsvt').onclick", "$('psvtOceni').onclick", 'nedelja0: nedelja0ZaPaket()', 'psvtKljuc: kljucPsvt, psvtStanje, psvtOceni, nedelja0ZaPaket']) {
    assert.ok(app.includes(deo), 'app.js: ' + deo);
  }
  const html = fs.readFileSync(path.join(koren, 'studio', 'index.html'), 'utf8');
  for (const deo of ['id="btnPsvt"', 'id="psvtDlg"', 'id="psvtPitanja"', 'id="psvtOceni"', '10.18260/1-2--31736']) {
    assert.ok(html.includes(deo), 'index.html: ' + deo);
  }
  const proba = fs.readFileSync(path.join(koren, 'studio', 'proba.js'), 'utf8');
  assert.ok(proba.includes('F34 nedelja 0') && proba.includes('psvtOceni') && proba.includes('psvtPrethodno'), 'proba.js proverava F34 i vraca prethodno stanje');
  const mdFajl = fs.readFileSync(path.join(koren, 'KURIKULUM.md'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(mdFajl, K.uMarkdown(STUDIO), 'pokreni npm run kurikulum');
  assert.match(mdFajl, /F34/);
  assert.match(mdFajl, /Nedelja 0/);
});
