'use strict';
// F66 (Semir, 11.12.2026): zaglavlje u Štampi A4 pripada listu, ne crtežu (kao u AutoCAD Layout-u: zaglavlje u paper space).
//  - stalna veličina na papiru (90 mm, redovi 6 mm, tekst 2,5 mm) u svakoj razmeri, donji desni ugao okvira, na traci
//  - polje RAZMERA se popunjava samo
//  - prekidač: zaglavlje na listu / bez zaglavlja, izbor se pamti
//  - Extents i razmera samo po crtežu; crtež stoji iznad ili levo od zaglavlja, ne preko njega
//  - prazan crtež: list sa okvirom i zaglavljem, jasna poruka
// Platno i DXF za predaju se ne menjaju (bajt-jednakost Preuzmi DXF = crtez.dxf proverava f65).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ST = require('../studio/stampa');
const PK = require('../predaja/cadpack');
const DXF = require('../core/dxf');

const koren = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(koren, rel), 'utf8').replace(/\r\n/g, '\n');
const blizu = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const L = (x1, y1, x2, y2, layer = 'VIDLJIVE') => ({ type: 'LINE', layer, p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 } });
const pravougaonik = (w, h) => [L(0, 0, w, 0), L(w, 0, w, h), L(w, h, 0, h), L(0, h, 0, 0)];
const ZG = { polja: [{ natpis: 'IME I PREZIME', vrednost: 'Ana Anić' }, { natpis: 'INDEKS', vrednost: '125/26' }, { natpis: 'VEZBA', vrednost: 'V20' }] };

/** Pravougaonik zaglavlja sa lista (mm papira). */
function zaglavljeSaLista(svg) {
  const m = /<g class="zaglavlje-lista"[^>]*><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(svg);
  return m ? { x0: +m[1], y0: +m[2], x1: +m[1] + +m[3], y1: +m[2] + +m[4], sirina: +m[3], visina: +m[4] } : null;
}
/** Obuhvat crteza na listu (mm papira) iz putanja slojeva. */
function crtezSaLista(svg) {
  const g = /<g class="sloj-vidljive"[^>]*>(.*?)<\/g>/.exec(svg);
  const t = [...g[1].matchAll(/([\d.]+) ([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
  return { x0: Math.min(...t.map((p) => p[0])), y0: Math.min(...t.map((p) => p[1])), x1: Math.max(...t.map((p) => p[0])), y1: Math.max(...t.map((p) => p[1])) };
}
const preklapa = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

test('f66 zaglavlje je iste velicine na papiru u svakoj razmeri, u donjem desnom uglu okvira, na traci', () => {
  for (const [ent, jedinica, n, orijentacija] of [[[L(0, 0, 100, 0)], 'mm', 1, 'uspravno'], [pravougaonik(800, 500), 'cm', 50, 'polozeno'], [pravougaonik(800, 500), 'cm', 100, 'uspravno']]) {
    const l = ST.list({ ent, zaglavlje: ZG, jedinica, n, orijentacija });
    const z = zaglavljeSaLista(l.svg), p = ST.PAPIR[orijentacija];
    assert.ok(z, `zaglavlje na listu ${orijentacija} 1:${n}`);
    assert.equal(z.sirina, 90);
    assert.equal(z.visina, 4 * 6);                                  // IME, INDEKS, VEZBA, RAZMERA
    assert.equal(z.x1, p.sirina - ST.OKVIR.desno);                  // desna ivica okvira
    assert.equal(z.y1, p.visina - ST.OKVIR.dole - ST.TRAKA);        // naslonjeno na traku
    const visine = [.../<g class="zaglavlje-lista".*?<\/g>/.exec(l.svg)[0].matchAll(/font-size="([\d.]+)"/g)].map((m) => +m[1]);
    assert.ok(visine.length >= 8 && visine.every((h) => h === 2.5), 'tekst zaglavlja 2,5 mm u 1:' + n);
    assert.match(l.svg, />RAZMERA</);
    assert.match(l.svg, new RegExp(`>1:${n}</`));
    assert.match(l.svg, />Ana Anić</);
  }
});

test('f66 Extents samo po crtezu: zaglavlje ne menja meru ni predlog razmere', () => {
  const kuca = pravougaonik(800, 500);
  const sa = ST.list({ ent: kuca, zaglavlje: ZG, jedinica: 'cm', n: 50, orijentacija: 'polozeno' });
  const bez = ST.list({ ent: kuca, jedinica: 'cm', n: 50, orijentacija: 'polozeno' });
  assert.deepEqual(sa.mera, { sirina: 160, visina: 100 });
  assert.deepEqual(bez.mera, sa.mera);
  assert.ok(sa.staje && bez.staje);
  assert.deepEqual(ST.predlog(ST.obuhvat(kuca), 'cm', true), { orijentacija: 'polozeno', n: 50 });
  // ranije (F65) je zaglavlje sa platna ulazilo u obuhvat i dizalo visinu kuce za 330 cm
  const zgPlatna = DXF.zaglavljeGeometrija(PK.zaglavljePaketa('125/26', 'V20', ''), kuca);
  assert.ok(ST.obuhvat(kuca, zgPlatna).visina > ST.obuhvat(kuca).visina);
  // 100 mm na 1:1 ostaje 100 mm i sa zaglavljem
  const d = ST.list({ ent: [L(0, 0, 100, 0)], zaglavlje: ZG, jedinica: 'mm', n: 1 });
  const m = /<g class="sloj-vidljive"[^>]*><path d="M([\d.-]+) ([\d.-]+) L([\d.-]+) ([\d.-]+)"/.exec(d.svg);
  assert.ok(blizu(Math.hypot(m[3] - m[1], m[4] - m[2]), 100));
});

test('f66 crtez stoji iznad ili levo od zaglavlja, nikad preko njega', () => {
  const slucajevi = [
    [pravougaonik(250, 120), 'mm', 1, 'polozeno', 'iznad'],      // sirok: pun sirine iznad zaglavlja
    [pravougaonik(160, 170), 'mm', 1, 'polozeno', 'levo'],       // visok za deo iznad: levo od zaglavlja
    [pravougaonik(800, 500), 'cm', 50, 'polozeno', 'iznad'],
    [pravougaonik(800, 500), 'cm', 50, 'uspravno', 'iznad'],
    [pravougaonik(70, 250), 'mm', 1, 'uspravno', 'levo'],
  ];
  for (const [ent, j, n, o, gde] of slucajevi) {
    const l = ST.list({ ent, zaglavlje: ZG, jedinica: j, n, orijentacija: o });
    const z = zaglavljeSaLista(l.svg), c = crtezSaLista(l.svg);
    assert.ok(l.staje, `${o} ${j} 1:${n} staje`);
    assert.ok(!preklapa(c, z), `${o} ${j} 1:${n}: crtez ne preklapa zaglavlje`);
    if (gde === 'iznad') assert.ok(c.y1 <= z.y0 - ST.RAZMAK + 1e-6);
    else assert.ok(c.x1 <= z.x0 - ST.RAZMAK + 1e-6);
  }
});

test('f66 prekidac: bez zaglavlja list ima samo okvir i traku, a crtez dobija ceo list', () => {
  const visok = pravougaonik(170, 250);
  const sa = ST.list({ ent: visok, zaglavlje: ZG, jedinica: 'mm', n: 1, orijentacija: 'uspravno' });
  const bez = ST.list({ ent: visok, zaglavlje: false, jedinica: 'mm', n: 1, orijentacija: 'uspravno' });
  assert.equal(zaglavljeSaLista(bez.svg), null);
  assert.doesNotMatch(bez.svg, /RAZMERA|IME I PREZIME/);
  assert.match(bez.svg, /class="okvir-lista"/);
  assert.match(bez.svg, /class="kontrolna"/);
  assert.equal(bez.staje, true);
  assert.equal(sa.staje, false);                                   // sa zaglavljem 170 × 250 ne staje ni iznad ni levo
  assert.equal(bez.zaglavlje, null);
  assert.deepEqual(ST.predlog(ST.obuhvat(visok), 'mm', false), { orijentacija: 'uspravno', n: 1 });
  assert.deepEqual(ST.predlog(ST.obuhvat(visok), 'mm', true), { orijentacija: 'uspravno', n: 2 });
  // zaglavlje: true daje prazna polja za rucni upis olovkom
  const prazna = ST.list({ ent: visok, zaglavlje: true, jedinica: 'mm', n: 2 });
  assert.match(prazna.svg, />IME I PREZIME</);
  assert.match(prazna.svg, />1:2</);
});

test('f66 prazan crtez: list sa okvirom i zaglavljem, prazan = true, staje', () => {
  const l = ST.list({ ent: [{ type: 'XLINE', layer: 'VIDLJIVE', p1: { x: 0, y: 0 }, p2: { x: 1, y: 0 } }], zaglavlje: ZG, jedinica: 'mm', n: 1 });
  assert.equal(l.prazan, true);
  assert.equal(l.mera, null);
  assert.equal(l.staje, true);
  assert.ok(zaglavljeSaLista(l.svg));
  assert.doesNotMatch(l.svg, /class="sloj-/);
});

test('f66 studio: prekidac u dijalogu, pamti se, Extents bez zaglavlja, poruka za prazan crtez', () => {
  const html = procitaj('studio/index.html'), app = procitaj('studio/app.js');
  assert.match(html, /data-zaglavlje="da" aria-pressed="true"[^>]*>Na listu</);
  assert.match(html, /data-zaglavlje="ne" aria-pressed="false"[^>]*>Bez zaglavlja</);
  assert.match(html, /Extents: ceo crtež \(zaglavlje je deo lista, ne crteža\)/);
  assert.match(app, /const ST_KLJUC_ZAGLAVLJA = 'cadlab\.stampa\.zaglavlje';/);
  assert.match(app, /zaglavlje: localStorage\.getItem\(ST_KLJUC_ZAGLAVLJA\) !== '0'/);   // podrazumevano ukljuceno
  assert.match(app, /upisi\(ST_KLJUC_ZAGLAVLJA, da \? '1' : '0'\)/);
  // F70: predlog se racuna i za izabran papir (A4 ili A3); Extents i zaglavlje ostaju isti argumenti
  assert.match(app, /ST\.predlog\(ST\.obuhvat\(izlaz\(\)\), jedinica\(\), ST_IZBOR\.zaglavlje, ST_IZBOR\.format\)/);
  assert.doesNotMatch(app, /ST\.obuhvat\(izlaz\(\), zaglavljeStudija\(\)\)/);
  assert.match(app, /Crtež je prazan\. Nacrtaj nešto ili pritisni Zum E da vidiš šta je na platnu\./);
});
