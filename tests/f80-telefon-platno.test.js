'use strict';
// F80 (14.12.2026): telefon uspravno — platno što veće, oblačić na svakoj opciji.
// Ponašanje u pregledaču (udeo platna 393×657: 40% → 70%, dugo držanje bez aktiviranja, meni, ⌨, ⛶) proverava
// CDP sonda u sesiji (f80-provera.cjs); ovde se čuva ono što sonda podrazumeva.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const J = require('../studio/jezik');
const procitaj = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('f80: zaglavlje telefona ima meni, red indeksa i dugmad ⌨ i ⛶ (van klasa .alat i .prek koje pokreću komande)', () => {
  const html = procitaj('studio/index.html');
  for (const id of ['btnMeni', 'mobiIndeks', 'btnTastatura', 'btnPuno']) {
    const m = html.match(new RegExp(`<button id="${id}" class="([^"]+)"`));
    assert.ok(m, id + ' postoji');
    assert.ok(m[1].includes('mobi-samo') && !/\b(alat|prek)\b/.test(m[1]), id + ': samo telefon, bez .alat/.prek');
  }
  assert.match(html, /<header class="traka" id="traka">/);
  assert.match(html, /class="polje polje-vezba"/);
  assert.match(html, /class="grupa pogledi"/);
});

test('f80: svaka opcija zaglavlja i svaki prekidač ima objašnjenje (J.OPISI_UI ili title)', () => {
  const html = procitaj('studio/index.html');
  const zaglavlje = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
  for (const [, tag] of zaglavlje.matchAll(/<(?:button|a) ([^>]+)>/g)) {
    if (/data-jezik=/.test(tag)) { assert.match(tag, /title="/); continue; }
    const id = (tag.match(/id="([^"]+)"/) || [])[1];
    assert.ok(id && (J.OPISI_UI[id] || /title="/.test(tag)), 'bez objašnjenja: ' + tag);
  }
  for (const p of ['osnap', 'ortho', 'grid', 'dyn']) assert.ok(J.OPISI_UI['prek:' + p], p);
  for (const p of Object.keys(J.PANELI)) assert.ok(J.OPISI_UI['tab:' + p], 'jezičak ' + p);
  for (const [k, [naslov, tekst]] of Object.entries(J.OPISI_UI)) assert.ok(naslov && tekst && tekst.endsWith('.'), k);
});

test('f80: raspored za uspravan telefon ne dira računar ni položen telefon', () => {
  const css = procitaj('studio/studio.css');
  const i = css.indexOf('/* F80:');
  assert.ok(i > 0);
  const blok = css.slice(i);
  assert.match(blok, /@media \(max-width: 760px\) and \(min-height: 501px\)/);
  assert.match(blok, /^\.mobi-samo \{ display: none; \}$/m, 'mobilna dugmad su sakrivena van uspravnog telefona');
  assert.equal((blok.match(/@media/g) || []).length, 1, 'F80 ima samo jedan media blok');
  const app = procitaj('studio/app.js');
  assert.ok(app.includes("matchMedia('(max-width: 760px) and (min-height: 501px)')"), 'app.js koristi isti upit kao CSS');
});
