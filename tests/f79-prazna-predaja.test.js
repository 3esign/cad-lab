'use strict';
// F79 (Semir, 14.12.2026): "Zabrani slanje praznog crteža, zapamti potvrdu za PDF i jasno javi kad fajl nije poslat"
// Ponasanje u pregledacu proverava skripta sesije (CDP, lazni server); ovde: ugovor koda i strane.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const procitaj = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8').replace(/\r\n/g, '\n');
const app = procitaj('studio/app.js'), html = procitaj('studio/index.html'), css = procitaj('studio/studio.css');
const telo = (ime) => { const i = app.indexOf(`function ${ime}(`); assert.ok(i >= 0, ime); return app.slice(i, app.indexOf('\n  }\n', i)); };

test('prazan crtez: Pošalji profesoru ga ne salje (pre prijave i pre slanja), samo V00 sa upitnikom nije prazan', () => {
  assert.match(app, /const prazanCrtez = \(\) => !S\.ent\.some\(Boolean\) && !\(S\.vezba === 'V00' && nedelja0ZaPaket\(\)\);/);
  const p = telo('posaljiProfesoru');
  const iPrazan = p.indexOf('if (prazanCrtez())'), iSlanje = p.indexOf('SL.posalji('), iPrijava = p.indexOf('prijavaStudija()'), iRed = p.indexOf('uRed(');
  assert.ok(iPrazan > 0 && iPrazan < iPrijava && iPrazan < iSlanje && iPrazan < iRed, 'provera praznog ide pre prijave, slanja i reda');
  assert.match(p, /if \(prazanCrtez\(\)\) \{ slanjeInfo\(porukaPraznog\(\), 'lose'\); zapisi\('prazan-nije-poslat', \{\}\); prikaziPotvrdu\(\); return; \}/);
});

test('poruka za prazan crtez: V21 upucuje na fajl iz svog CAD-a, a kad je fajl vec stigao kaze da ne mora nista', () => {
  const p = telo('porukaPraznog');
  assert.match(p, /Crtež je prazan, pa ga Studio ne šalje\. Tvoj fajl „\$\{fajl\.prilog\}“ je već kod profesora/);
  assert.match(p, /izaberi fajl ispod \(Fajl iz svog CAD-a\)/);
  assert.match(p, /crtež je ostao pod starim indeksom: upiši ga gore levo \(bez indeksa: primer\), preuzmi DXF/);
  assert.match(p, /Nacrtaj vežbu, pa je pošalji\./);
});

test('potvrda fajla se pamti uz ime i prikazuje odvojeno od potvrde crteza', () => {
  assert.match(app, /function upisiPotvrdu\(pt, potpis, prilog\)/);
  assert.match(app, /\.\.\.\(prilog \? \{ prilog \} : \{\}\)/);
  assert.match(app, /const poslednjaPotvrda = \(\) => potvrdeOve\(\)\.find\(\(x\) => !x\.prilog\) \|\| null;/);
  assert.match(app, /const poslednjiPrilog = \(\) => potvrdeOve\(\)\.find\(\(x\) => x\.prilog\) \|\| null;/);
  const pp = telo('posaljiPrilog');
  assert.match(pp, /upisiPotvrdu\(pt, null, pm\.ime\); prilogStigao\(\);/);
  assert.match(pp, /prikaziPotvrdu\(\{ \.\.\.pt, prilog: pm\.ime \}\)/);
  assert.match(telo('prikaziPotvrdu'), /red\('✓ Fajl primljen'/);
});

test('fajl koji nije poslat: jasno NIJE poslat, zapamcen po imenu, upozorenje bez prijave pre izbora fajla', () => {
  const pp = telo('posaljiPrilog');
  assert.match(pp, /prilogNijePoslat\(pm\.ime, 'nije-prijavljen'\)/);
  assert.match(pp, /NIJE poslat profesoru: Studio na ovom uređaju nije prijavljen/);
  assert.match(pp, /prilogNijePoslat\(pm\.ime, e\.kod \|\| 'neocekivano'\)/);
  assert.ok(!/Fajl je spakovan: preuzmi ga i pošalji mejlom/.test(app), 'stara poruka koja nudi samo preuzimanje');
  assert.match(app, /a\.textContent = 'preuzmi paket i pošalji ga mejlom'/);
  const o = telo('osveziPrilog');
  assert.match(o, /NIJE poslat profesoru\./);
  assert.match(o, /prijava ponovo otvara stranicu i izabran fajl se gubi/);
  assert.match(app, /\$\('prilogBlok'\)\.hidden = !\(S\.v && S\.v\.predaja\);\n    if \(S\.v && S\.v\.predaja\) osveziPrilog\(\);/);
  assert.match(html, /<div id="prilogBlok" class="prilog-blok" hidden>\n    <p id="prilogStanje" class="sitno prilog-stanje" role="status" aria-live="polite" hidden><\/p>/);
  assert.match(css, /\.prilog-stanje\[hidden\] \{ display: none; \}/);
});
