'use strict';
// F92 (nalog 18.12.2026): Zadatak 2 (V22) = osnova iz Zadatka 1, 2 preseka i 2 izgleda na jednom A3; Zadatak 1 u drugom
// prozoru i Ctrl+C / Ctrl+V izmedju prozora (ostava Studija u skladistu pregledaca, kopija na iste koordinate).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const K = require('../studio/komande');
const SLJ = require('../studio/slojevi');
const POD = require('../studio/podloga');
const SLOB = require('../katalog/slobodno');

const root = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const T = (x, y) => ({ x, y });
const L = (id, a, b, layer = 'VIDLJIVE', pogled = 'nacrt') => ({ id, type: 'LINE', p1: a, p2: b, layer, pogled });

function studio(dodatak) {
  const S = { ent: [], undo: [], nextId: 1, kom: null, sloj: 'VIDLJIVE', pogled: 'nacrt', ortho: false, kursor: T(0, 0), izbor: [], ...dodatak };
  const poruke = [], dnevnik = [];
  const M = K.motor(S, { zapisi: (ev, p) => dnevnik.push([ev, p]), poruka: (t) => poruke.push(t), sacuvaj() {}, zum() {}, tolerancija: () => 1, slojeviPromenjeni() {} });
  return { S, M, poruke, dnevnik };
}

test('F92: V22 trazi osnovu, dva preseka i dva izgleda na jednom A3 u 1:100 i navodi oba nacina kopiranja', () => {
  const v = SLOB.nadjiSlobodan('V22');
  assert.equal(v.list, 'A3'); assert.equal(v.razmeraLista, 100); assert.equal(v.rok, undefined);
  for (const deo of ['dva preseka', 'dva izgleda', 'A3', '1:100', 'Iz Zadatka 1', 'Zadatak 1 u novom prozoru', 'Ctrl+C', 'Ctrl+V']) assert.ok(v.cilj.includes(deo), deo);
});

test('F92: Ctrl+C u Zadatku 1, Ctrl+V u Zadatku 2: iste koordinate, nove oznake, sopstveni sloj, Zadatak 1 netaknut, jedan U', () => {
  const z1 = studio({ vezba: 'V21', v: { id: 'V21', ravna: true } });
  z1.S.ent.push(L('S1', T(0, 0), T(800, 0), 'ZIDOVI'), L('S2', T(0, 0), T(0, 600)), L('S3', T(2000, 0), T(2400, 0)));
  SLJ.novi(z1.S, 'ZIDOVI', { color: 1, linetype: 'DASHED', lineweight: 50 });
  z1.S.izbor = ['S1', 'S2'];
  const pre = JSON.stringify(z1.S.ent);
  const d = z1.M.uOstavu();
  const tekst = JSON.stringify(d);   // ovo app.js upisuje pod POD.KLJUC_OSTAVE; drugi prozor ga cita
  assert.equal(JSON.stringify(z1.S.ent), pre);
  assert.equal(d.od, 'V21'); assert.equal(d.ent.length, 2); assert.equal(d.slojevi.korisnicki.ZIDOVI.linetype, 'DASHED');

  const z2 = studio({ vezba: 'V22', v: { id: 'V22', ravna: true, podloga: 'V21' } });
  z2.S.ent.push(L('S1', T(5, 5), T(6, 6))); z2.S.nextId = 2;
  assert.equal(z2.M.izOstave(POD.citajOstavu(tekst)), 2);
  assert.equal(z2.S.ent.length, 3);
  assert.deepEqual(z2.S.ent.slice(1).map((e) => [e.p1, e.p2]), [[T(0, 0), T(800, 0)], [T(0, 0), T(0, 600)]]);
  assert.equal(new Set(z2.S.ent.map((e) => e.id)).size, 3);
  assert.deepEqual(z2.S.izbor, z2.S.ent.slice(1).map((e) => e.id));
  assert.equal(SLJ.sloj(z2.S, 'ZIDOVI').linetype, 'DASHED');
  z2.M.predaj('U');
  assert.equal(z2.S.ent.length, 1);
  assert.equal(z2.S.slojevi.korisnicki.ZIDOVI, undefined);
});

test('F92: Ctrl+C bez izbora ili u komandi ne pise ostavu; prazna, ostecena ili tudja ostava se ne ubacuje', () => {
  const z = studio({ vezba: 'V21', v: { id: 'V21', ravna: true } });
  z.S.ent.push(L('S1', T(0, 0), T(1, 0)));
  assert.equal(z.M.uOstavu(), null);
  z.S.izbor = ['S1']; z.M.pokreni('LINE');
  assert.equal(z.M.uOstavu(), null);
  for (const t of [null, '', '{pokvaren', '{"v":1,"ent":[]}', '{"v":2,"ent":[{"type":"LINE"}]}', '{"v":1,"ent":[null,1,"x"]}']) assert.equal(POD.citajOstavu(t), null, String(t));
  const prazan = studio({ vezba: 'V22', v: { id: 'V22', ravna: true } });
  assert.equal(prazan.M.izOstave(null), 0);
  assert.equal(prazan.S.ent.length, 0);
  assert.match(prazan.poruke.at(-1), /Ostava je prazna/);
});

test('F92: Ctrl+V u vezbi sa pogledima zadrzava pogled iz kog je kopirano', () => {
  const z = studio({ vezba: 'V05', v: { id: 'V05' } });
  const d = { od: 'V05', ent: [L('S1', T(0, 0), T(10, 0), 'VIDLJIVE', 'tlocrt'), L('S2', T(0, 0), T(0, 10), 'VIDLJIVE', 'bokocrt')], slojevi: SLJ.prazno() };
  z.M.izOstave(d);
  assert.deepEqual(z.S.ent.map((e) => e.pogled), ['tlocrt', 'bokocrt']);
});

test('F92: Studio ima dugme za Zadatak 1 u novom prozoru, Ctrl+C/Ctrl+V, osvezavanje podloge iz drugog prozora i vezbu po prozoru', () => {
  const app = procitaj('studio/app.js'), html = procitaj('studio/index.html');
  assert.ok(html.includes('id="podlogaProzor"'));
  assert.ok(app.includes("$('podlogaProzor').addEventListener('click', otvoriPodloguUProzoru)"));
  assert.ok(/window\.open\(u\.toString\(\), 'cadlab-' \+ od\)/.test(app));
  assert.ok(app.includes("window.addEventListener('storage'"));
  assert.ok(app.includes('if (precicaOstave(ev, unos)) return;') && app.includes('if (precicaOstave(ev, null)) return;'));
  assert.ok(app.includes("sessionStorage.setItem('cadlab.vezba', S.vezba)"));
  assert.ok(!/setItem|removeItem/.test(procitaj('studio/podloga.js').replace(/\/\*[\s\S]*?\*\//g, '')));
});
