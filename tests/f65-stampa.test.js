'use strict';
// F65 (Semir, 10.12.2026): studenti bez AutoCAD licence crtaju u studiju i izlaze na papir.
//  - "Štampa A4" kao PLOT: list A4 (SVG u mm papira), razmera 1:1 … 1:100 po jedinici crteza, crno, debljine i crtice na papiru
//  - "Preuzmi DXF": isti crtez.dxf kao u .cadpack (jedan izvor), i za slobodan crtez
//  - "Slobodan crtež" u mm i u cm: bez zadatka i ocene, ne predaje se profesoru
// Stvaran PDF iz Edge-a i merenje rastera (100 mm na 1:1, 8 m na 1:50 = 160 mm) radi sonda (sesija F65).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const ST = require('../studio/stampa');
const SLB = require('../katalog/slobodno');
const PK = require('../predaja/cadpack');
const DXF = require('../core/dxf');
const RV = require('../katalog/vezbe-ravne');
const { VEZBE } = require('../katalog/vezbe');
const B = require('../tools/build-studio');

const koren = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(koren, rel), 'utf8').replace(/\r\n/g, '\n');
const blizu = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const L = (x1, y1, x2, y2, layer = 'VIDLJIVE') => ({ type: 'LINE', layer, p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 } });
const pravougaonik = (w, h) => [L(0, 0, w, 0), L(w, 0, w, h), L(w, h, 0, h), L(0, h, 0, 0)];
/** Duzi sa lista (mm papira) iz putanja "M x y L x y". */
const duzi = (svg) => [...svg.matchAll(/<path d="M([\d.-]+) ([\d.-]+) L([\d.-]+) ([\d.-]+)"\/>/g)].map((m) => Math.hypot(m[3] - m[1], m[4] - m[2]));

test('f65 razmera po jedinici: mm 1:1 = 1 mm, cm 1:50 = 0,2 mm; AutoCAD "1 mm = N units"', () => {
  assert.equal(ST.mmNaPapiru('mm', 1), 1);
  assert.equal(ST.mmNaPapiru('mm', 2), 0.5);
  assert.ok(blizu(ST.mmNaPapiru('cm', 50), 0.2));
  assert.ok(blizu(ST.mmNaPapiru('cm', 100), 0.1));
  assert.equal(ST.jedinicaPoMm('mm', 50), 50);
  assert.equal(ST.jedinicaPoMm('cm', 50), 5);     // isto kao u lekciji o listi razmera (crtez u cm)
  assert.equal(ST.jedinicaPoMm('cm', 100), 10);
  assert.deepEqual([...ST.RAZMERE], [1, 2, 5, 10, 20, 50, 100]);
});

test('f65 list: duz 100 mm na 1:1 je 100 mm papira; zid 800 cm na 1:50 je 160 mm', () => {
  const a = ST.list({ ent: [L(0, 0, 100, 0)], jedinica: 'mm', n: 1 });
  assert.deepEqual(duzi(a.svg).map((d) => +d.toFixed(6)), [100]);
  const b = ST.list({ ent: pravougaonik(800, 500), jedinica: 'cm', n: 50, orijentacija: 'polozeno' });
  assert.deepEqual(duzi(b.svg).map((d) => +d.toFixed(6)).sort((x, y) => x - y), [100, 100, 160, 160]);
  assert.ok(blizu(b.mera.sirina, 160) && blizu(b.mera.visina, 100));
  // list je A4 u mm: viewBox = mm papira, width/height u mm
  assert.match(a.svg, /width="210mm" height="297mm" viewBox="0 0 210 297"/);
  assert.match(b.svg, /width="297mm" height="210mm" viewBox="0 0 297 210"/);
});

test('f65 Center the plot: sredina obuhvata je u sredini polja crteza', () => {
  const l = ST.list({ ent: [L(-50, 0, 50, 0)], jedinica: 'mm', n: 1 });
  const p = ST.poljeCrteza('uspravno'), m = /<path d="M([\d.-]+) ([\d.-]+) L([\d.-]+)/.exec(l.svg);
  assert.ok(blizu((+m[1] + +m[3]) / 2, (p.x0 + p.x1) / 2));
  assert.ok(blizu(+m[2], (p.y0 + p.y1) / 2));
});

test('f65 crno, debljine i crtice po sloju (mm papira), pomocne prave se ne stampaju', () => {
  const ent = [L(0, 0, 50, 0), L(0, 10, 50, 10, 'NEVIDLJIVE'), L(0, 20, 50, 20, 'OSE'),
    { type: 'XLINE', layer: 'VIDLJIVE', p1: { x: 0, y: 0 }, p2: { x: 1, y: 1 } }, { type: 'RAY', layer: 'VIDLJIVE', p1: { x: 0, y: 0 }, p2: { x: 1, y: 0 } }];
  const l = ST.list({ ent, jedinica: 'mm', n: 1 });
  assert.match(l.svg, /<g class="sloj-vidljive" stroke-width="0.5">/);
  assert.match(l.svg, /<g class="sloj-nevidljive" stroke-width="0.25" stroke-dasharray="3 1.5">/);
  assert.match(l.svg, /<g class="sloj-ose" stroke-width="0.25" stroke-dasharray="8 1.5 0.5 1.5">/);
  assert.equal(duzi(l.svg).length, 3);                      // XLINE i RAY nisu na listu
  // jedina boja na listu je crna (monochrome.ctb), pozadina bela
  const boje = new Set([...l.svg.matchAll(/(?:stroke|fill)="(#[0-9a-fA-F]+)"/g)].map((m) => m[1].toLowerCase()));
  assert.deepEqual([...boje].sort(), ['#000', '#fff']);
  // crtice su iste u svakoj razmeri (mere na papiru, ne u crtezu)
  assert.match(ST.list({ ent, jedinica: 'mm', n: 10 }).svg, /stroke-dasharray="3 1.5"/);
});

test('f65 luk i krug: polumer u mm papira, luk suprotno kazaljci kao u crtezu', () => {
  const l = ST.list({ ent: [{ type: 'CIRCLE', layer: 'VIDLJIVE', center: { x: 0, y: 0 }, r: 25 },
    { type: 'ARC', layer: 'VIDLJIVE', center: { x: 0, y: 0 }, r: 40, startAngle: 0, endAngle: Math.PI / 2 }], jedinica: 'cm', n: 10 });
  assert.match(l.svg, /<circle [^>]*r="25"/);               // 25 cm na 1:10 = 25 mm
  const m = /<path d="M([\d.-]+) ([\d.-]+) A40 40 0 0 0 ([\d.-]+) ([\d.-]+)"/.exec(l.svg);
  assert.ok(m, 'luk 90° sa sweep-flag 0');
  assert.ok(blizu(+m[3], +m[1] - 40) && blizu(+m[4], +m[2] - 40));   // od (r,0) do (0,r): levo i gore na papiru
});

test('f65 predlog: najkrupnija razmera koja staje, orijentacija po obliku; preko 1:100 nema predloga', () => {
  const zg = (ent, z) => DXF.zaglavljeGeometrija(z, ent);
  const kuca = pravougaonik(800, 500);
  const p20 = ST.predlog(ST.obuhvat(kuca, zg(kuca, PK.zaglavljePaketa('125/26', 'V20', ''))), 'cm');
  assert.deepEqual(p20, { orijentacija: 'polozeno', n: 50 });
  const deo = pravougaonik(120, 80);
  assert.deepEqual(ST.predlog(ST.obuhvat(deo, zg(deo, PK.zaglavljePaketa('125/26', 'V16', ''))), 'mm'), { orijentacija: 'polozeno', n: 1 });   // 120 × 113 sa zaglavljem
  const visok = pravougaonik(80, 150);
  assert.deepEqual(ST.predlog(ST.obuhvat(visok, zg(visok, PK.zaglavljePaketa('125/26', 'V16', ''))), 'mm'), { orijentacija: 'uspravno', n: 1 });
  assert.deepEqual(ST.predlog({ sirina: 250, visina: 100 }, 'mm'), { orijentacija: 'polozeno', n: 1 });
  assert.deepEqual(ST.predlog({ sirina: 1e6, visina: 1e6 }, 'mm'), { orijentacija: 'polozeno', n: null });
  assert.equal(ST.staje({ sirina: 900, visina: 830 }, 'cm', 20, 'polozeno'), false);
  assert.equal(ST.list({ ent: kuca, jedinica: 'cm', n: 20, orijentacija: 'polozeno' }).staje, false);
});

test('f65 list nosi okvir ISO 5457, traku sa razmerom i kontrolnu duz od 50 mm; @page bez margina', () => {
  const l = ST.list({ ent: [L(0, 0, 10, 0)], jedinica: 'cm', n: 50, orijentacija: 'polozeno', oznaka: 'V20' });
  assert.match(l.svg, /<rect class="okvir-lista" x="20" y="10" width="267" height="190"/);
  assert.match(l.svg, />A4 · Razmera 1:50 · crtež u cm · V20</);
  const k = /<g class="kontrolna"[^>]*data-mm="50">(.*?)<\/g>/.exec(l.svg);
  const x = [...k[1].matchAll(/<rect x="([\d.]+)" [^>]*width="([\d.]+)"/g)].map((m) => [+m[1], +m[2]]);
  assert.equal(x.length, 5);
  assert.ok(blizu(x[4][0] + x[4][1] - x[0][0], 50));
  assert.equal(ST.stilStrane('uspravno'), '@page { size: A4 portrait; margin: 0; }');
  assert.equal(ST.stilStrane('polozeno'), '@page { size: A4 landscape; margin: 0; }');
});

test('f65 zaglavlje na listu: polja sa platna (IME, INDEKS, VEZBA), tekst 2,5 mm', () => {
  const ent = [L(0, 0, 100, 0)];
  const zg = DXF.zaglavljeGeometrija(PK.zaglavljePaketa('125/26', 'V16', 'Ana Anić'), ent);
  const l = ST.list({ ent, zaglavlje: zg, jedinica: 'mm', n: 1 });
  assert.match(l.svg, /font-size="2.5"[^>]*>IME I PREZIME</);
  assert.match(l.svg, />Ana Anić</);
  assert.ok(blizu(l.mera.sirina, 100));
  // F66 (Semir, 11.12.2026): zaglavlje je deo lista, ne crteza, pa vise nije u Extents (ranije: visina 15 + 18 mm).
  // Stalnu velicinu, mesto i prekidac proverava tests/f66-zaglavlje-lista.test.js.
  assert.ok(blizu(l.mera.visina, 0));
});

test('f65 Preuzmi DXF = crtez.dxf iz .cadpack (jedan izvor); slobodan crtez u cm nosi $INSUNITS 5 i uvecano zaglavlje', () => {
  const ent = [...pravougaonik(60, 40), { type: 'XLINE', layer: 'VIDLJIVE', p1: { x: 0, y: 0 }, p2: { x: 1, y: 0 } }];
  const p = PK.sastavi({ indeks: '125/26', vezba: 'V16', ime: 'Ana', ent, dnevnik: '', kreirano: '2026-12-10T00:00:00.000Z' });
  const crtezDxf = JSON.parse(p.tekst).delovi['crtez.dxf'];
  assert.ok(crtezDxf.length > 500);
  assert.equal(PK.dxfCrteza({ ent, indeks: '125/26', vezba: 'V16', ime: 'Ana' }), crtezDxf);
  const sl = SLB.nadjiSlobodan('SLOBODNO-CM');
  const t = PK.dxfCrteza({ ent: pravougaonik(800, 500), indeks: '125/26', vezba: sl.id, ime: '', jedinice: sl.jedinica, razmeraZaglavlja: sl.razmeraZaglavlja });
  assert.match(t, /\$INSUNITS\n70\n5\n/);
  assert.match(t, /\nATTDEF\n[\s\S]*?\n40\n25\n/);         // tekst zaglavlja 2,5 mm * 10
  assert.equal(DXF.parseDxf(t).filter((e) => e.type === 'LINE').length, 4);
  assert.deepEqual(PK.zaIzlaz(ent).length, 4);              // XLINE ne ide ni u DXF ni na list
});

test('f65 slobodan crtez: mm i cm, nije vezba (ne predaje se, nije u katalogu ni medju ravnim vezbama)', () => {
  assert.deepEqual(SLB.SLOBODNI.map((v) => [v.id, v.jedinica, v.razmeraZaglavlja]), [['SLOBODNO', 'mm', 1], ['SLOBODNO-CM', 'cm', 10]]);
  for (const v of SLB.SLOBODNI) {
    assert.ok(v.slobodan && v.ravna && Array.isArray(v.prikaz) && v.prikaz.length === 4);
    assert.doesNotMatch(v.id, /^V\d\d$/);                   // server predaje prima samo V + dve cifre
    assert.ok(!VEZBE.some((x) => x.id === v.id) && !RV.RAVNE.some((x) => x.id === v.id));
  }
  assert.equal(SLB.nadjiSlobodan('slobodno').id, 'SLOBODNO');
  assert.equal(SLB.nadjiSlobodan('V01'), null);
});

test('f65 studio: dugme, dijalog PLOT, DXF dugme, list za stampu; stampa sakriva studio; moduli u bundle-u', () => {
  const html = procitaj('studio/index.html'), css = procitaj('studio/studio.css'), app = procitaj('studio/app.js');
  for (const id of ['btnStampa', 'stampaDlg', 'stampaRazmera', 'stampaPregled', 'stampaStaje', 'stampaj', 'stampaDxf', 'preuzmiDxf', 'listZaStampu']) assert.match(html, new RegExp(`id="${id}"`), id);
  for (const polje of ['Paper size', 'Drawing orientation', 'Plot area', 'Plot scale', 'Plot offset', 'Plot style table', 'Lineweights']) assert.ok(html.includes(polje), polje);
  assert.match(html, /Scale: 100 %/);
  assert.match(css, /@media print \{[\s\S]*body\.stampa > \*:not\(\.list-za-stampu\) \{ display: none !important; \}/);
  assert.ok(B.MODULI.includes('studio/stampa.js') && B.MODULI.includes('katalog/slobodno.js'));
  // slobodan crtez: Proveri, Preuzmi .cadpack i Pošalji profesoru ga odbijaju sa porukom
  assert.match(app, /\$\('btnProveri'\)\.onclick = \(\) => \{\n\s+if \(S\.v && S\.v\.slobodan\)/);
  assert.match(app, /\$\('predajPaket'\)\.onclick = \(\) => \{\n\s+if \(S\.v && S\.v\.slobodan\)/);
  assert.match(app, /async function posaljiProfesoru\(\) \{\n\s+if \(saljem\) return;\n\s+if \(S\.v && S\.v\.slobodan\)/);
  // Esc u dijalogu stampe ne stize do komandne linije
  assert.match(app, /\$\('uvecanjeDlg'\)\.open\) return;[^\n]*\n\s+if \(\$\('stampaDlg'\)\.open\) return;/);
});
