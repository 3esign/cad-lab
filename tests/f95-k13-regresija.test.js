'use strict';
// F95 / K13-NALOG regresioni testovi (12 stavki: N43, N58, N44, N57, N62, N63, P1, P2, N60, T, N68, N87+N88)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const DXF = require('../core/dxf');
const SR = require('../core/srafura');
const PK = require('../predaja/cadpack');
const U = require('../studio/unos');
const OP = require('../studio/otvori-paket');
const { VEZBE } = require('../katalog/vezbe');

const root = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('K13-1 (N43): core/dxf.js ispodCrteza / PK.sastavi ne baca RangeError na 65.000 LINE (bez Math.min spread)', () => {
  const n = 65000;
  const ent = new Array(n);
  for (let i = 0; i < n; i++) {
    ent[i] = { type: 'LINE', p1: { x: (i % 1000) - 50, y: -25 + (i % 50) }, p2: { x: (i % 1000) + 1, y: 10 }, layer: 'VIDLJIVE' };
  }
  const dxf = DXF.entitiesToDxf(ent, { zaglavlje: { indeks: '91/26', vezba: 'V21', ime: 'Test' } });
  assert.ok(typeof dxf === 'string' && dxf.length > 1000);
  // provera da nema spread-a u ispodCrteza
  const dxfSrc = procitaj('core/dxf.js');
  const i = dxfSrc.indexOf('function ispodCrteza');
  const telo = dxfSrc.slice(i, dxfSrc.indexOf('function toText', i));
  assert.ok(!/Math\.(min|max)\(\.\.\./.test(telo), 'ispodCrteza ne sme imati spread u Math.min/max');
});

test('K13-2 (N58): core/srafura.js linijeUzorka ne baca RangeError na petlji sa 70.000 temena (bez Math.min/max spread)', () => {
  const N = 70000;
  const petlja = new Array(N);
  for (let i = 0; i < N; i++) {
    const a = (2 * Math.PI * i) / N;
    petlja[i] = { x: 100 + 50 * Math.cos(a), y: 100 + 50 * Math.sin(a) };
  }
  const r = SR.linijeUzorka({ obrazac: 'ANSI31', skala: 10, ugao: 0, petlje: [petlja] });
  assert.ok(!r.greska, r.greska);
  assert.ok(r.duzi.length > 0, 'mora izracunati linije uzorka bez RangeError');
  const srSrc = procitaj('core/srafura.js');
  const i = srSrc.indexOf('function linijeUzorka');
  const telo = srSrc.slice(i, srSrc.indexOf('function trapezi', i));
  assert.ok(!/Math\.(min|max)\(\.\.\./.test(telo), 'linijeUzorka ne sme imati spread u Math.min/max');
});

test('K13-3/4 (N44+N57): paket() upisuje dnevnik tek posle PK.sastavi; posaljiProfesoru/predajPaket hvataju gresku bez privremena()/uRed(null)', () => {
  const app = procitaj('studio/app.js');
  // N57: upisi(k, dnevnik) stoji POSLE PK.sastavi u paket()
  const iPak = app.indexOf('function paket() {');
  const pak = app.slice(iPak, app.indexOf('const SLOBODAN_SE_NE_PREDAJE', iPak));
  const iSastavi = pak.lastIndexOf('PK.sastavi(');
  const iUpisi = pak.indexOf('upisi(k, dnevnik)');
  assert.ok(iSastavi > 0 && iUpisi > iSastavi, 'dnevnik predaje mora da se upise tek posle uspeha PK.sastavi');
  assert.ok(!pak.includes("zapisi('predaja'"), 'paket() ne sme zvati zapisi("predaja") pre PK.sastavi');

  // N44: posaljiProfesoru zakljucava dugme i zove paket() unutar try, sa granom if (!p) pre SL.privremena
  const iPos = app.indexOf('async function posaljiProfesoru() {');
  const pos = app.slice(iPos, app.indexOf("$('posaljiProfesoru').onclick = posaljiProfesoru;", iPos));
  const iTry = pos.indexOf('try {');
  const iCall = pos.indexOf('p = paket();');
  const iLock = pos.indexOf("saljem = true; $('posaljiProfesoru').disabled = true;");
  const iCatch = pos.indexOf('} catch (e) {');
  const iNoP = pos.indexOf('if (!p) {', iCatch);
  const iPriv = pos.indexOf('SL.privremena(e)', iCatch);
  assert.ok(iLock > 0 && iLock < iTry && iCall > iTry && iCall < iCatch, 'paket() mora biti unutar try posle zakljucavanja dugmeta');
  assert.ok(iNoP > iCatch && iNoP < iPriv, 'greska paket() (!p) mora biti obradjena pre SL.privremena(e)');
  assert.ok(pos.includes("zapisi('predaja-greska'"), 'neuspeh pakovanja upisuje predaja-greska');

  // predajPaket (preuzimanje) takodje hvata gresku paket()
  const iPreuzmi = app.indexOf("$('predajPaket').onclick = () => {");
  const preuzmi = app.slice(iPreuzmi, app.indexOf('// ---', iPreuzmi));
  assert.ok(preuzmi.includes('try { p = paket(); } catch (e)'), 'predajPaket mora hvatati gresku paket()');
});

test('K13-5/6/7 (N62+N63+P1): touch 8 px prag za pomereno + mrtva pinch gesta bez fantom-tacke', () => {
  const app = procitaj('studio/app.js');
  // SB1 (P1): nema buggy linije koja nulluje pinch cim padne na 1 prst
  assert.ok(!app.includes('if (prsti.size < 2) pinch = null'), 'pinch ne sme postati null dok drugi prst jos stoji na ekranu');
  assert.ok(app.includes('pinch = { mrtvo: true }'), 'posle pinch-a preostali prst prelazi u mrtvu gestu');
  // N62/N63: pomereno se cita u kraj() i vezano je za prag >= 8 px bez lupe
  assert.ok(app.includes('Math.hypot(q.x - dodirStart.x, q.y - dodirStart.y) >= 8'), 'prag 8 px kao u mobi.js:457');
  assert.ok(app.includes('const bioPovucen = pomereno && !S.lupa;'), 'pomereno bez lupe sprecava fantom tacku i tiho naoruzavanje okvira');
  assert.ok(app.includes('if (ev.type === \'pointerup\' && bio && !bioPovucen)'), 'kraj() proverava !bioPovucen');
});

test('K13-8 (P2): keydown cuvar pokriva svih 12 dijaloga (F96: + zadatak2) putem dialog[open]', () => {
  const app = procitaj('studio/app.js');
  const html = procitaj('studio/index.html');
  const br = (html.match(/<dialog\b/g) || []).length;
  assert.equal(br, 12, 'kontrola broja statickih <dialog> elemenata u studio/index.html');
  const i0 = app.indexOf("document.addEventListener('keydown'");
  const i = app.indexOf("document.addEventListener('keydown'", i0 + 1);
  assert.ok(i > 0);
  const cuvar = app.slice(i, i + 900);
  assert.ok(cuvar.includes("document.querySelector('dialog[open]')"), 'genericka grana dialog[open] kao u mobi.js:843');
});

test('K13-9 (N60): V03 cilj ima "u prednjem izgledu" ispred dvotacke i u katalogu i u cadlab.bundle.js', () => {
  const v03 = VEZBE.find((v) => v.id === 'V03');
  assert.ok(v03, 'V03 postoji');
  const ocekivano = 'Prva nevidljiva ivica u prednjem izgledu: sloj NEVIDLJIVE sa tipom linije HIDDEN.';
  assert.equal(v03.cilj, ocekivano);
  const bundle = procitaj('studio/cadlab.bundle.js');
  assert.ok(bundle.includes(ocekivano), 'cadlab.bundle.js mora biti osvezen (npm run studio)');
});

test('K13-11 (N68): studio/unos.js broj() skida unutrasnje razmake i saglasan je sa tacka()', () => {
  assert.equal(U.broj('1 250'), 1250);
  assert.equal(U.broj('  1 2 5 0 . 5  '), 1250.5);
  assert.equal(U.broj('- 30'), -30);
  assert.equal(U.broj('.5'), 0.5);
  assert.equal(U.broj('12,5'), null);
  assert.equal(U.broj('30<90'), null);
  assert.equal(U.broj(''), null);
  // saglasnost tacka() i broj() za isti unos sa razmacima
  const ctx = { poslednja: { x: 0, y: 0 }, kursor: { x: 10, y: 0 }, ortho: true };
  for (const s of ['1 250', ' 40 ', '- 25', '0.5', '12 . 5']) {
    const b = U.broj(s);
    const t = U.tacka(s, ctx);
    assert.equal(t && t.x, b, `tacka("${s}") i broj("${s}") moraju dati istu duzinu`);
  }
});

test('K13-12 (N87+N88): srafureOdTraka zadrzava povrsina=0 + trake=true i daje procenjenaPovrsina > 0; srafureIzLinija ima prag po grupi i siri ukupni prag', () => {
  const T = (x, y) => ({ x, y });
  const L = (a, b, layer = 'VIDLJIVE') => ({ type: 'LINE', p1: a, p2: b, layer, pogled: 'nacrt' });
  const rect = (x0, y0, x1, y1) => [L(T(x0, y0), T(x1, y0)), L(T(x1, y0), T(x1, y1)), L(T(x1, y1), T(x0, y1)), L(T(x0, y1), T(x0, y0))];
  const zid = rect(0, 0, 400, 300);
  const g = SR.granicaOdTacke(zid, T(200, 150));
  assert.ok(!g.greska);
  const petlje = g.petlje.map((pe) => pe.map((z) => ({ x: +z.x.toFixed(6), y: +z.y.toFixed(6) })));
  const h = { type: 'HATCH', obrazac: 'ANSI31', skala: 10, ugao: 0, petlje, layer: 'SRAFURA', pogled: 'nacrt', povrsina: +SR.povrsina(petlje).toFixed(6) };
  // skracena leva ivica -> trake
  const ent = [zid[0], zid[1], zid[2], L(T(0, 300), T(0, 120)), h];
  const p = PK.sastaviBezOcene({ indeks: '91/26', vezba: 'V21', ime: 'Test', ent, dnevnik: '' });
  const r = OP.crtezIzPaketa(p.tekst);
  assert.equal(r.broj.srafuraTrake, 1);
  const tr = r.ent.find((e) => e.type === 'HATCH');
  assert.equal(tr.povrsina, 0, 'F93 ugovor: tacna povrsina ostaje 0');
  assert.equal(tr.trake, true);
  assert.ok(typeof tr.procenjenaPovrsina === 'number' && tr.procenjenaPovrsina > 100000 && tr.procenjenaPovrsina < 130000,
    `ocekivana procenjenaPovrsina blizu 120000, dobijeno ${tr.procenjenaPovrsina}`);

  // provera u kodu da prag vise nije jedini globalni 150
  const src = procitaj('studio/otvori-paket.js');
  assert.ok(src.includes('pokusajiGrupe') && !src.includes('if (++pokusaja > 150) break;'), 'cap po grupi + podignut ukupni prag');
});
