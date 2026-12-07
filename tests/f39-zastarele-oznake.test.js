'use strict';
// F39 (nezavisna provera F38, 07.12.2026): oznake greske iz "Proveri" ostajale su na platnu i posle ispravke crteza.
// Popravka: svaki upis crteza iz motora komandi (kuka sacuvaj) javlja Studiju da je crtez izmenjen, pa oznake nestaju.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const K = require('../studio/komande');

const koren = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(koren, rel), 'utf8').replace(/\r\n/g, '\n');

function studio() {
  const S = { ent: [], undo: [], nextId: 1, sloj: 'VIDLJIVE', pogled: 'nacrt', kursor: { x: 0, y: 0 }, ortho: false, kom: null };
  const trag = { sacuvano: 0, poruke: [] };
  const M = K.motor(S, { zapisi() {}, poruka: (t) => trag.poruke.push(t), sacuvaj: () => { trag.sacuvano++; }, zum() {}, tolerancija: () => 2 });
  const kucaj = (...redovi) => redovi.forEach((r) => M.predaj(r));
  return { S, M, trag, kucaj };
}

test('f39 motor: svaka izmena crteza (crtanje, offset, trim, brisanje, U) poziva kuku sacuvaj; prazan U i zum ne', () => {
  const { S, M, trag, kucaj } = studio();
  /** Korak mora da promeni crtez i da bar jednom pozove sacuvaj. */
  const menja = (ime, f) => {
    const pre = trag.sacuvano, stanje = JSON.stringify(S.ent);
    f();
    assert.notEqual(JSON.stringify(S.ent), stanje, ime + ': crtez je izmenjen');
    assert.ok(trag.sacuvano > pre, ime + ': sacuvaj je pozvan');
  };
  menja('REC', () => kucaj('REC', '0,0', '@40,20'));
  menja('L', () => kucaj('L', '10,-5', '@0,30', ''));
  menja('C', () => kucaj('C', '60,10', '5'));
  menja('O', () => { kucaj('O', '5'); M.tacka({ x: 20, y: 0 }); M.tacka({ x: 20, y: 10 }); kucaj(''); });
  menja('TR', () => { kucaj('TR'); M.tacka({ x: 7, y: 5 }); kucaj(''); });
  menja('U', () => kucaj('U'));
  menja('E', () => { kucaj('E'); M.tacka({ x: 65, y: 10 }); kucaj(''); });
  // prazan U i zum ne diraju crtez i ne javljaju izmenu
  const prazno = studio();
  prazno.kucaj('U');
  prazno.kucaj('Z', 'E');
  assert.equal(prazno.trag.sacuvano, 0);
  assert.equal(prazno.S.ent.length, 0);
});

test('f39 motor: svaki snimak za U ima svoj upis crteza (posle), a upis i U idu kroz kuku sacuvaj', () => {
  const kom = procitaj('studio/komande.js');
  const snimaka = (kom.match(/\bc\.snimak\(\)/g) || []).length, upisa = (kom.match(/\bc\.posle\(/g) || []).length;
  assert.ok(snimaka > 0 && snimaka === upisa, `c.snimak() ${snimaka} = c.posle( ${upisa}`);
  assert.ok(kom.includes('posle(opis, podaci) { spolja.sacuvaj(); spolja.zapisi(opis, podaci); }'));
  assert.match(kom, /ponisti\(\) \{[\s\S]{0,260}spolja\.sacuvaj\(\);/);
});

test('f39 zicanje: Studio brise oznake na izmenu crteza, kartica dobija obavestenje, samoproba to proverava', () => {
  const app = procitaj('studio/app.js'), css = procitaj('studio/studio.css'), proba = procitaj('studio/proba.js');
  assert.ok(app.includes('sacuvaj: () => { sacuvajCrtez(); crtezIzmenjen(); },'), 'kuka sacuvaj javlja izmenu crteza');
  const f = /function crtezIzmenjen\(\) \{([\s\S]*?)\n  \}\n/.exec(app);
  assert.ok(f, 'crtezIzmenjen postoji');
  assert.ok(f[1].includes('S.proveraRazlika = null;') && f[1].includes('osveziOznakeCip();'), 'brise oznake i cip');
  assert.ok(f[1].includes("'ocena-zastarela'") && f[1].includes('Klikni Proveri za novu ocenu.'), 'obavestenje u otvorenoj kartici');
  // promena imena u zaglavlju nije izmena geometrije: ide pravo na sacuvajCrtez, bez brisanja oznaka
  assert.match(app, /function upisiIme\(tekst\) \{[\s\S]*?\n    sacuvajCrtez\(\);/);
  // brisanje crteza i promena vezbe i dalje cisto gase proveru
  assert.ok(app.includes("M.posle('novi-crtez', {}); ocistiProveru();") && app.includes('prekiniKom(); ocistiProveru();'));
  assert.ok(css.includes('.ocena-zastarela {') && css.includes('.ocena .poeni.stara {'));
  assert.ok(proba.includes('F39 zastarele oznake:'), 'samoproba proverava F39');
  assert.ok(/"test": "[^"]*tests\/f39-zastarele-oznake\.test\.js/.test(procitaj('package.json')), 'f39 u npm test');
});
