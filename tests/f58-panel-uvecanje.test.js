'use strict';
// F58 (Semir, 09.12.2026): brojevi kota u crtezu zadatka bili su visoki 5–6,5 px na ekranu 1920x1080.
//  - panel Zadatak se siri i suzava rucicom na levoj ivici; sirina se pamti, dvoklik vraca podrazumevanu
//  - crtez zadatka se otvara uvecan preko celog ekrana (tockic, dva prsta, dugmad, povlacenje)
//  - Esc u uvecanju zatvara samo uvecanje: komanda koja se crta ostaje
// Ponasanje u pregledacu (povlacenje misem, dodir, Esc) proverava sonda u Edge-u (sesija F58).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const PN = require('../studio/panel');
const B = require('../tools/build-studio');

const koren = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(koren, rel), 'utf8').replace(/\r\n/g, '\n');
const blizu = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

test('f58 sirina panela: granice [280, min(70% radnog, radni - 320)], cele piksele', () => {
  assert.equal(PN.maks(1920), 1344);               // 70% od 1920
  assert.equal(PN.maks(1366), 956);
  assert.equal(PN.maks(800), 480);                 // uzak prozor: platnu ostaje 320 px
  assert.equal(PN.maks(500), PN.MIN);              // jos uzi: najuzi panel i dalje postoji
  assert.equal(PN.sirina(700, 1920), 700);
  assert.equal(PN.sirina(700.6, 1920), 701);
  assert.equal(PN.sirina(100, 1920), PN.MIN);
  assert.equal(PN.sirina(5000, 1920), 1344);
  assert.equal(PN.sirina(900, 1366), 900);
  assert.equal(PN.sirina(1200, 1366), 956);
  for (const W of [500, 800, 1024, 1366, 1920, 2560]) for (const z of [-50, 0, 279, 280, 600, 1e6]) {
    const w = PN.sirina(z, W);
    assert.ok(w >= PN.MIN && w <= PN.maks(W) && Number.isInteger(w), `${W}/${z} -> ${w}`);
    if (PN.maks(W) > PN.MIN) assert.ok(W - w >= PN.PLATNO_MIN, `platnu ostaje bar ${PN.PLATNO_MIN} px (${W}/${z})`);
  }
  for (const los of [NaN, Infinity, 'abc', undefined]) assert.equal(PN.sirina(los, 1920), null, String(los));
  assert.equal(PN.sirina(600, 0), null, 'radni prostor jos nije izmeren');
});

test('f58 pamcenje: zapamcena vrednost se cita i svodi na sadasnji prozor; prazno ili neispravno je podrazumevano', () => {
  assert.equal(PN.KLJUC, 'cadlab.panelSirina');
  assert.equal(PN.procitaj('900', 1920), 900);
  assert.equal(PN.procitaj('900', 1100), 770, 'manji prozor: zapamcena sirina se svodi, platnu ostaje mesto');
  assert.equal(PN.procitaj(null, 1920), null);
  assert.equal(PN.procitaj('', 1920), null);
  assert.equal(PN.procitaj('  ', 1920), null);
  assert.equal(PN.procitaj('sirok', 1920), null);
});

test('f58 povlacenje rucice: ulevo siri, udesno suzava, u granicama', () => {
  assert.equal(PN.prevuci(500, 1400, 1100, 1920), 800);
  assert.equal(PN.prevuci(500, 1400, 1500, 1920), 400);
  assert.equal(PN.prevuci(500, 1400, 1700, 1920), PN.MIN);
  assert.equal(PN.prevuci(500, 1400, 0, 1920), 1344);
});

test('f58 uvecanje: okvir crteza, zum oko tacke, granice 1..8; manja slika na sredini, veca bez praznine uz ivicu', () => {
  // laptop: prozor 1600x900, crtez 300x180 mm -> slika 1500x900 (staje po visini), levo i desno po 50 px
  const o = PN.okvir(1600, 900, 300, 180);
  assert.deepEqual(o, { W: 1600, H: 900, cw: 1500, ch: 900 });
  assert.deepEqual(PN.okvir(400, 300, 0, 0), { W: 400, H: 300, cw: 400, ch: 300 }, 'bez viewBox-a: slika je ceo prozor');
  let st = PN.ceo(o);
  assert.deepEqual(st, { s: 1, x: 50, y: 0 });
  assert.deepEqual(PN.pocetak(o), st, 'laptop: pocinje od celog crteza');
  // tacka ispod kursora pre i posle zuma
  const p = { x: 1200, y: 300 }, svet = (s) => ({ x: (p.x - s.x) / s.s, y: (p.y - s.y) / s.s });
  const pre = svet(st);
  st = PN.zum(st, 2, p.x, p.y, o);
  assert.equal(st.s, 2);
  assert.ok(blizu(svet(st).x, pre.x) && blizu(svet(st).y, pre.y), 'tacka pod kursorom ostaje ista');
  assert.equal(PN.zum(st, 100, 0, 0, o).s, PN.ZUM_MAX);
  assert.deepEqual(PN.zum(st, 0.01, 800, 450, o), PN.ceo(o), 'umanjeno do kraja: ceo crtez na sredini');
  const daleko = PN.pomeri(st, 10000, -10000, o);
  assert.equal(daleko.x, 0); assert.equal(daleko.y, 900 - 900 * 2);
  assert.deepEqual(PN.pomeri(PN.ceo(o), 300, 200, o), PN.ceo(o), 'ceo crtez se ne pomera');
  for (let i = 0; i < 300; i++) {
    const oi = PN.okvir(300 + (i * 97) % 1700, 300 + (i * 61) % 900, 100 + (i * 13) % 300, 80 + (i * 7) % 200);
    const s = PN.zum({ s: 1 + (i % 8), x: -i * 37, y: -i * 11 }, 0.5 + (i % 5) / 2, (i * 53) % oi.W, (i * 29) % oi.H, oi);
    for (const [v, prozor, slika] of [[s.x, oi.W, oi.cw], [s.y, oi.H, oi.ch]]) {
      if (slika * s.s <= prozor + 1e-9) assert.ok(blizu(v, (prozor - slika * s.s) / 2, 1e-6), 'manja slika je na sredini ' + JSON.stringify({ s, oi }));
      else assert.ok(v <= 1e-9 && v + slika * s.s >= prozor - 1e-9, 'veca slika pokriva prozor ' + JSON.stringify({ s, oi }));
    }
    assert.ok(s.s >= 1 && s.s <= 8);
  }
  assert.equal(PN.transformacija({ s: 2, x: -12.3456, y: 0 }), 'translate(-12.35px, 0px) scale(2)');
});

test('f58 uvecanje na uspravnom telefonu: polozen crtez pocinje od pune visine, od leve ivice; „Ceo crtež“ ga vraca u sirinu', () => {
  // telefon 390x800, crtez 273x180 mm: ceo staje u sirinu, visok 257 px (kota bi ostala ~4 px kao u panelu)
  const o = PN.okvir(390, 800, 273, 180);
  assert.ok(blizu(o.cw, 390) && blizu(o.ch, 390 * 180 / 273));
  const p = PN.pocetak(o);
  assert.ok(blizu(p.s, 800 / o.ch) && p.s > 3, 'crtez ispunjava visinu (vise od 3x)');
  assert.equal(p.x, 0, 'leva ivica: prednji izgled i osnova');
  assert.equal(p.y, 0);
  assert.ok(blizu(PN.ceo(o).y, (800 - o.ch) / 2) && PN.ceo(o).s === 1);
  // polozen telefon i laptop: pocinje od celog crteza
  for (const [W, H] of [[844, 340], [1366, 700], [1920, 1000]]) assert.equal(PN.pocetak(PN.okvir(W, H, 273, 180)).s, 1, `${W}x${H}`);
  // vrlo visok crtez na sirokom ekranu ne pocinje uvecan
  assert.equal(PN.pocetak(PN.okvir(1600, 900, 100, 300)).s, 1);
});

test('f58 dva prsta: razmicanje uvecava oko sredine prstiju, pomeranje sredine pomera', () => {
  const o = PN.okvir(400, 400, 100, 100);   // slika 400x400, ceo prozor
  const st = PN.stipanje(PN.ceo(o), [{ x: 150, y: 200 }, { x: 250, y: 200 }], [{ x: 100, y: 200 }, { x: 300, y: 200 }], o);
  assert.equal(st.s, 2);
  assert.ok(blizu((200 - st.x) / st.s, 200) && blizu((200 - st.y) / st.s, 200), 'sredina prstiju ostaje ista tacka crteza');
  const pomak = PN.stipanje(st, [{ x: 100, y: 200 }, { x: 300, y: 200 }], [{ x: 80, y: 180 }, { x: 280, y: 180 }], o);
  assert.equal(pomak.s, 2); assert.ok(blizu(pomak.x, st.x - 20) && blizu(pomak.y, st.y - 20));
  // dva koraka (prvo jedan prst, pa drugi, kao dva pointermove dogadjaja) daju isti zum kao jedan korak
  const a = [{ x: 160, y: 200 }, { x: 240, y: 200 }];
  const k1 = PN.stipanje(PN.ceo(o), a, [{ x: 120, y: 200 }, a[1]], o);
  const k2 = PN.stipanje(k1, [{ x: 120, y: 200 }, a[1]], [{ x: 120, y: 200 }, { x: 280, y: 200 }], o);
  assert.ok(blizu(k2.s, 160 / 80));
  const ista = PN.stipanje(st, [{ x: 5, y: 5 }, { x: 5, y: 5 }], [{ x: 5, y: 5 }, { x: 5, y: 5 }], o);
  assert.ok(Number.isFinite(ista.s) && Number.isFinite(ista.x) && Number.isFinite(ista.y));
});

test('f58 zicanje: rucica, dugme Uvecaj, dijalog uvecanja i stil postoje na pravom mestu', () => {
  const html = procitaj('studio/index.html'), css = procitaj('studio/studio.css'), app = procitaj('studio/app.js');
  // rucica je izmedju platna i panela i opisana je za citac ekrana
  assert.ok(html.indexOf('class="platno-okvir"') < html.indexOf('id="rucicaPanela"') && html.indexOf('id="rucicaPanela"') < html.indexOf('id="zadatak"'));
  assert.match(html, /id="rucicaPanela"[^>]*role="separator"[^>]*aria-orientation="vertical"[^>]*tabindex="0"/);
  // dugme uvecanja je uz crtez, crtez ostaje izmedju „O vezbi“ i koraka (f50, f57)
  assert.ok(html.indexOf('id="zadatakSvg"') < html.indexOf('id="uvecajCrtez"') && html.indexOf('id="uvecajCrtez"') < html.indexOf('id="zadatakKoraci"'));
  for (const id of ['uvecanjeDlg', 'uvecanjeProzor', 'uvecanjeSlika', 'zatvoriUvecanje', 'uvecanjeNaslov']) assert.match(html, new RegExp(`id="${id}"`), id);
  for (const z of ['manje', 'vise', 'ceo']) assert.match(html, new RegExp(`data-zum="${z}"`), z);
  // sirina ide kroz promenljive, pa pravila za telefon (width: auto / min(46%, 380px)) ostaju jaca od zapamcene sirine
  assert.match(css, /\.zadatak \{ width: var\(--panel-sirina, 38%\); max-width: var\(--panel-max, 520px\);/);
  assert.match(css, /@media \(max-width: 760px\), \(max-height: 500px\) \{\n  \.rucica-panela \{ display: none; \}/);
  assert.match(css, /\.uvecanje-prozor \{[^}]*touch-action: none;/);
  // app.js: modul iz paketa, cuvar Esc, pamcenje, dvoklik vraca podrazumevano
  assert.match(app, /const PN = R\('studio\/panel\.js'\);/);
  assert.match(app, /uvDlg\.showModal\(\);\n    uvPocetak\(\);/, 'uvecanje se meri i smesta tek kad je dijalog otvoren');
  assert.ok(B.MODULI.includes('studio/panel.js'), 'panel.js je u paketu studija');
  assert.match(app, /\$\('dnevnikDlg'\)\.open \|\| \$\('uvecanjeDlg'\)\.open\) return;/, 'tastatura (i Esc) ne stize do komandne linije dok je uvecanje otvoreno');
  assert.match(app, /rucica\.addEventListener\('dblclick', \(\) => postaviSirinu\(null, true\)\)/);
  assert.match(app, /if \(bilo\) postaviSirinu\(sirinaPanela\(\), true\);/, 'pamti se samo pravo povlacenje');
  assert.match(app, /panel\.hidden = !da; \$\('rucicaPanela'\)\.hidden = !da;/, 'sakriven panel nema rucicu');
});
