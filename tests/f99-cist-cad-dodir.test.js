'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const K = require('../studio/komande');
const MR = require('../studio/mere');
const MJ = require('../studio/mobi-jezgro');
const DOC = require('../core/doc');
const J = require('../studio/jezik');
const B = require('../tools/build-studio');

const procitaj = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

function noviMotor() {
  const S = { ent: [], undo: [], redo: [], nextId: 1, kom: null, poslednjaKom: null, izbor: [], prozorIzbora: null, pogled: 'nacrt', sloj: 'VIDLJIVE', slojevi: null, ltscale: null, v: { id: 'SLOBODNO-CM', slobodan: true, predaja: false, ravna: true, jedinica: 'cm' } };
  const log = [];
  const M = K.motor(S, { zapisi: (ev, p) => log.push({ ev, p }), poruka: (t) => log.push({ poruka: t }), sacuvaj: () => {}, zum: () => {}, tolerancija: () => 5 });
  return { S, M, log };
}

test('K1 cad.html: čist CAD bez školskih polja, sa novim snap/DYN/projekti kontrolama i u build-studio STRANE', () => {
  const html = procitaj('studio/cad.html');
  assert.match(html, /<body class="studio cist-cad crtez-slobodan">/);
  assert.ok(B.STRANE.includes('studio/cad.html'), 'cad.html ulazi u build-studio.js STRANE');
  for (const zabranjen of ['id="indeks"', 'id="vezba"', 'id="btnDnevnik"', 'id="btnPrijava"', 'id="btnProveri"', 'id="btnZadatak"', 'id="zadatak"', 'class="panel-ucenje"', 'data-sloj=', 'id="dnevnikDlg"', 'id="psvtDlg"', 'id="drilDlg"']) {
    assert.ok(!html.includes(zabranjen), 'ne sme sadrzati skolski element: ' + zabranjen);
  }
  for (const potreban of ['id="btnProjekti"', 'id="btnSnapPodes"', 'id="btnSnap"', 'id="btnMreza"', 'id="dynRD"', 'id="dynPoruka"', 'id="ocitavanje"', 'id="snapDlg"', 'id="projektiDlg"', 'id="stampaDlg"', 'id="slojeviDlg"']) {
    assert.ok(html.includes(potreban), 'mora sadrzati: ' + potreban);
  }
  // Svako dugme u zaglavlju ima objasnjenje u J.OPISI_UI, title ili aria-label
  const glava = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
  for (const m of glava.matchAll(/<(?:button|a)\b[^>]*id="([^"]+)"[^>]*>/g)) {
    const id = m[1], tag = m[0];
    assert.ok(J.OPISI_UI[id] || /\btitle=/.test(tag) || /\baria-label=/.test(tag), 'dugme zaglavlja bez opisa: ' + id);
  }
});

test('K1 mobi.html i mobi.css: preusmerenje na cad.html (osim ?stari=1) i [hidden] popravka', () => {
  const mobi = procitaj('studio/mobi.html');
  const css = procitaj('studio/mobi.css');
  assert.match(mobi, /\?!=\?stari=1|stari=1.*location\.replace\('cad\.html'/s);
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important;\s*\}/);
});

test('K1 studio.css i app.js: jedini @media posle F80, touch-action, 8 OSNAP modova, lepljivi prst i okvir 1 prstom', () => {
  const css = procitaj('studio/studio.css');
  const app = procitaj('studio/app.js');
  const posleF80 = css.slice(css.indexOf('/* F80:'));
  assert.equal((posleF80.match(/@media\b/g) || []).length, 1, 'posle /* F80: ostaje jedan @media blok');
  assert.ok(css.includes('touch-action: manipulation'));
  assert.ok(app.includes("R('studio/mobi-jezgro.js')"));
  assert.ok(app.includes("mod === 'PER'") && app.includes("mod === 'TAN'") && app.includes("mod === 'NEA'"));
  assert.ok(app.includes('uvecanje = jeCistCad(S.v) ? 2.5 : 3'));
  assert.ok(app.includes('dodirOkvir = true; osveziUpit();'));
  assert.ok(app.includes('S.drzi ='));
});

test('K1 ARC DYN i CIRCLE R/Ø kroz komande.js + mere.js + core/doc.js', () => {
  const { S, M } = noviMotor();
  M.pokreni('ARC');
  assert.equal(M.mere(), null, 'pre prve tacke ARC ne trazi mere');
  M.tacka({ x: 0, y: 0 }, 'dodir');
  const op = M.mere();
  assert.deepEqual(op, { vrsta: 'luk', od: { x: 0, y: 0 } });
  const r = MR.rezultat(op, { x: 10, y: 0 }, { a: 10, b: 90 });
  assert.equal(r.gotovo, true);
  const p = { ...r.p, _luk: r.luk };
  M.tacka(p, 'mera');
  assert.equal(S.ent.length, 1);
  assert.equal(S.ent[0].type, 'ARC');
  assert.equal(S.ent[0].r, 10);
  const seg = DOC.segmentiUOkviru(S.ent[0], { minx: -100, miny: -100, maxx: 100, maxy: 100 });
  assert.ok(seg.length > 5);
  M.ponisti();
  assert.equal(S.ent.length, 0);

  // CIRCLE precnik prekidac
  M.pokreni('CIRCLE');
  M.tacka({ x: 50, y: 50 }, 'dodir');
  assert.equal(M.mere().precnik, false);
  S.kom.precnik = true;
  const o2 = M.mere();
  assert.equal(o2.precnik, true);
  const rk = MR.rezultat(o2, null, { a: 40, b: null });
  assert.deepEqual(rk.p, { x: 90, y: 50 });
  M.tacka(rk.p, 'mera');
  assert.equal(S.ent[0].r, 20);

  // Jednokratni OSNAP prepis
  assert.equal(MJ.prepisSnapa('mid'), 'MID');
  assert.equal(MJ.prepisSnapa('per'), 'PER');
  assert.equal(MJ.prepisSnapa('tan'), 'TAN');
  assert.equal(MJ.prepisSnapa('nea'), 'NEA');
});
