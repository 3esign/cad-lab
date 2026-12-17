'use strict';
// F69: traka alata po panelima kao kartica Home u AutoCAD-u 2025 (Crtanje/Draw, Izmena/Modify, Napomene/Annotation,
// Osne linije/Centerlines, Slojevi/Layers), sopstvene ikonice, jezicci na telefonu.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const J = require(path.join(root, 'studio', 'jezik.js'));
const html = fs.readFileSync(path.join(root, 'studio', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'studio', 'studio.css'), 'utf8');
const app = fs.readFileSync(path.join(root, 'studio', 'app.js'), 'utf8');
const CUIX = JSON.parse(fs.readFileSync(path.join(__dirname, 'acad2025', 'traka_2025.json'), 'utf8'));

/** Iz index.html: panel -> dugmad (data-k ili data-sloj) redom. */
function paneliIzHtml() {
  const out = {};
  for (const m of html.matchAll(/<section class="panel-alata" data-panel="([a-z]+)"[\s\S]*?<\/section>/g))
    out[m[1]] = [...m[0].matchAll(/data-(?:k|sloj)="([A-Z]+)"/g)].map((x) => x[1]);
  return out;
}
/** Komanda iz acad.cuix za alat Studija (ARRAY je na traci ARRAYRECT / ARRAYPOLAR). */
const uCuix = (k) => (k === 'ARRAY' ? 'ARRAYRECT' : k);

test('svaka komanda na traci i uz unos ima svoj kratak opis', () => {
  const komande = [...html.matchAll(/<button class="alat[^"]*" data-k="([A-Z]+)"/g)].map(m => m[1]);
  assert.deepEqual(Object.keys(J.OPISI_ALATA).sort(), komande.sort());
  for (const k of komande) assert.match(J.OPISI_ALATA[k], /^\S.{10,110}\.$/u, k);
});

test('f69: svaki alat je u tacno jednom panelu, kao u J.PANELI; upravljanje je uz komandnu liniju', () => {
  const p = paneliIzHtml();
  assert.deepEqual(Object.keys(p), Object.keys(J.PANELI));
  for (const [ime, d] of Object.entries(J.PANELI)) assert.deepEqual(p[ime], d.alati || d.slojevi, ime);
  const sviAlati = Object.values(J.PANELI).flatMap((d) => d.alati || []);
  assert.equal(new Set(sviAlati).size, sviAlati.length, 'alat u dva panela');
  // svi alati sa engleskim nazivom su ili u panelu ili u upravljanju, nijedan ne fali
  assert.deepEqual([...sviAlati, ...J.UPRAVLJANJE].filter((k) => J.ALATI[k]).sort(), Object.keys(J.ALATI).sort());
  const k = [...html.matchAll(/data-k="([A-Z]+)"/g)].map((m) => m[1]);
  assert.equal(k.length, new Set(k).size, 'data-k se ponavlja');
  assert.deepEqual(k.sort(), [...sviAlati, ...J.UPRAVLJANJE].sort());
  const upr = /<span class="upravljanje grupa"[\s\S]*?<\/span>/.exec(html)[0];
  assert.deepEqual([...upr.matchAll(/data-k="([A-Z]+)"/g)].map((m) => m[1]), J.UPRAVLJANJE);
  assert.ok(html.indexOf('class="upravljanje') > html.indexOf('id="unos"') && html.indexOf('class="upravljanje') < html.indexOf('class="alati"'), 'upravljanje je u komandnoj liniji');
  // slojevi vise nisu u donjoj traci prekidaca
  const prek = /<div class="prekidaci">[\s\S]*?<\/div>/.exec(html)[0];
  assert.ok(!/data-sloj/.test(prek));
});

test('f69: paneli i redosled alata su iz acad.cuix AutoCAD-a 2025 (traka_2025.json)', () => {
  for (const [ime, d] of Object.entries(J.PANELI)) {
    const kart = CUIX.kartice[d.kartica];
    assert.ok(kart, d.kartica);
    const panel = kart.find((x) => x.panel === d.en);
    assert.ok(panel, `${d.kartica} / ${d.en} postoji u acad.cuix`);
    if (!d.alati) continue;
    const idx = d.alati.map((k) => panel.komande.indexOf(uCuix(k)));
    assert.ok(idx.every((i) => i >= 0), `${ime}: svaki alat je u panelu ${d.en}: ${d.alati.filter((k, i) => idx[i] < 0)}`);
    assert.deepEqual([...idx].sort((a, b) => a - b), idx, `${ime}: redosled kao u acad.cuix`);
  }
  // Home ima Draw, Modify, Annotation, Layers redom; Centerlines nije na kartici Home
  const home = CUIX.kartice.Home.map((x) => x.panel);
  assert.deepEqual(home.slice(0, 4), ['Draw', 'Modify', 'Annotation', 'Layers']);
  assert.ok(!home.includes('Centerlines'));
  assert.deepEqual(J.PANELI.ose.kartica, 'Annotate');
});

test('f69: natpisi panela u tri jezika; panelAlata', () => {
  assert.deepEqual(J.natpis('sren', 'panel', 'izmena', 'Izmena'), { glavni: 'Izmena', sporedni: 'Modify', naslov: null });
  assert.deepEqual(J.natpis('en', 'panel', 'crtanje', 'Crtanje'), { glavni: 'Draw', sporedni: null, naslov: 'Crtanje' });
  assert.deepEqual(J.natpis('sr', 'panel', 'slojevi', 'Slojevi'), { glavni: 'Slojevi', sporedni: null, naslov: null });
  assert.equal(J.panelAlata('TRIM'), 'izmena');
  assert.equal(J.panelAlata('CENTERLINE'), 'ose');
  assert.equal(J.panelAlata('UNDO'), null);
  // svaki jezicak ima svoj panel i obrnuto
  const tabovi = [...html.matchAll(/data-tab="([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(tabovi, Object.keys(J.PANELI));
});

test('f69: svako dugme trake ima sopstvenu ikonicu (SVG) i natpis u span.natpis', () => {
  const dugmad = [...html.matchAll(/<button class="(?:alat|izbor)" data-(?:k|sloj)="[A-Z]+"[^>]*>([\s\S]*?)<\/button>/g)].filter((m) => /<svg/.test(m[1]) || !/^[↶↷↵]|Esc|Zum/.test(m[1]));
  const uPanelima = Object.values(J.PANELI).reduce((a, d) => a + (d.alati || d.slojevi).length, 0);
  assert.equal(dugmad.length, uPanelima);
  for (const m of dugmad) {
    assert.match(m[1], /^<svg class="ik" viewBox="0 0 20 20" aria-hidden="true">[\s\S]*<\/svg><span class="natpis">[^<]+<\/span>$/, m[0].slice(0, 80));
    assert.ok(!/<image|href=|<use/.test(m[1]), 'ikonica je nacrtana, bez spoljne slike');
  }
  // natpis se menja u span-u, pa promena jezika ne brise ikonicu
  assert.match(app, /t: b\.querySelector\('\.natpis'\) \|\| b/);
  assert.match(app, /d\.t\.textContent = n\.glavni;/);
  assert.ok(!/d\.b\.textContent = /.test(app));
});

test('f69: CSS: jezicci samo na telefonu, Izmena u dva reda na uskom ekranu, polozen telefon jedan red', () => {
  assert.match(css, /\.jezicci \{ display: none; \}/);
  const tel = css.slice(css.indexOf('@media (max-width: 760px) {\n  .zadatak'));
  assert.match(tel, /\.jezicci \{ display: flex;/);
  assert.match(tel, /\[data-panel="izmena"\] \.panel-dugmad \{ display: grid; grid-template-columns: repeat\(5, 1fr\)/);
  const niz = css.slice(css.indexOf('@media (max-height: 500px) {\n  .traka'));
  assert.match(niz, /\.jezicci, \.panel-ime \{ display: none; \}/);
  assert.match(niz, /\.alati\[data-izabran\] \[data-panel\] \.panel-dugmad \{ display: flex; \}/);
  // alati ostaju uz tastaturu (F37)
  assert.ok(!/body\.tastatura[^{]*\.(alati|komandna|upravljanje)/.test(css));
});
