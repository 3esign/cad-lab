'use strict';
// F98: pun CAD (SLOBODNO, SLOBODNO-CM) je samo platno: bocni panel zadatka zatvoren, bez dugmadi slojeva vezbe u panelu,
// sloj se bira listom; osnovni slojevi (VIDLJIVE...) menjaju boju, tip i debljinu na ekranu, u Štampi i u DXF-u.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const SLJ = require('../studio/slojevi.js');
const PK = require('../predaja/cadpack.js');
const ST = require('../studio/stampa.js');
const app = fs.readFileSync(path.join(__dirname, '..', 'studio', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'studio', 'studio.css'), 'utf8');

test('F98: osnovni sloj se menja samo uz osnovniUredivi, ne briše se i vraća se na zadato', () => {
  const S = { slojevi: SLJ.prazno(), sloj: 'VIDLJIVE' };
  assert.ok(SLJ.izmeni(S, 'VIDLJIVE', { color: 5 }).greska, 'vežba: zaštićen kao pre');
  assert.strictEqual(SLJ.sloj(S, 'VIDLJIVE').color, 7);
  const r = SLJ.izmeni(S, 'VIDLJIVE', { color: 5, lineweight: 35 }, { osnovniUredivi: true });
  assert.ok(r.sloj && r.sloj.izmenjen && r.sloj.zasticen);
  assert.deepStrictEqual([r.sloj.color, r.sloj.linetype, r.sloj.lineweight], [5, 'CONTINUOUS', 35]);
  assert.ok(SLJ.izmeni(S, 'OSE', { linetype: 'NEPOSTOJI' }, { osnovniUredivi: true }).greska);
  assert.strictEqual(SLJ.proveriBrisanje(S, 'VIDLJIVE', []).kod, 'ZASTICEN');
  // posle snimanja i čitanja isto (JSON kao localStorage)
  const S2 = { slojevi: SLJ.procitaj(JSON.parse(JSON.stringify(S.slojevi))) };
  assert.strictEqual(SLJ.sloj(S2, 'VIDLJIVE').color, 5);
  // vraćeno na zadato: nema izmene
  SLJ.izmeni(S, 'VIDLJIVE', { color: 7, lineweight: 50 }, { osnovniUredivi: true });
  assert.strictEqual(SLJ.sloj(S, 'VIDLJIVE').izmenjen, false);
  assert.deepStrictEqual(SLJ.zaDxf(S), {});
  // stari crtež bez polja osnovni
  assert.strictEqual(SLJ.sloj({ slojevi: { korisnicki: {}, stanje: {} } }, 'OSE').linetype, 'CENTER');
});

test('F98: DXF nosi izmenjen osnovni sloj, a bez izmene ostaje bajt-isti', () => {
  const ent = [{ type: 'LINE', layer: 'VIDLJIVE', p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 } }];
  const u = { ent, indeks: 'primer', vezba: 'SLOBODNO', jedinice: 'mm' };
  const pre = PK.dxfCrteza({ ...u, slojevi: {} });
  const S = { slojevi: SLJ.prazno() };
  assert.strictEqual(PK.dxfCrteza({ ...u, slojevi: SLJ.zaDxf(S) }), pre);
  SLJ.izmeni(S, 'VIDLJIVE', { color: 5, linetype: 'DASHED' }, { osnovniUredivi: true });
  const posle = PK.dxfCrteza({ ...u, slojevi: SLJ.zaDxf(S) });
  const blok = posle.slice(posle.indexOf('\nVIDLJIVE\n'), posle.indexOf('\nVIDLJIVE\n') + 80);
  assert.match(blok, /\n62\n5\n/);
  assert.match(blok, /\n6\nDASHED\n/);
});

test('F98: Štampa crta izmenjen osnovni sloj njegovom debljinom i tipom linije', () => {
  const ent = [{ type: 'LINE', layer: 'VIDLJIVE', p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 } }];
  const pre = ST.list({ ent, jedinica: 'mm', n: 1 }).svg;
  assert.match(pre, /class="sloj-vidljive" stroke-width="0.5">/);
  const posle = ST.list({ ent, jedinica: 'mm', n: 1, slojevi: { VIDLJIVE: { linetype: 'HIDDEN', lineweight: 25 } } }).svg;
  assert.match(posle, /class="sloj-vidljive" stroke-width="0.25" stroke-dasharray="3 1.5">/);
});

test('F98: pun CAD zatvara bočni panel, skriva dugmad slojeva vežbe i otključava tabelu slojeva', () => {
  assert.match(app, /\$\('zadatak'\)\.hidden = pun;/);
  assert.match(css, /body\.crtez-slobodan \.panel-alata\[data-panel="slojevi"\] \[data-sloj\] \{ display: none; \}/);
  assert.match(app, /const z = s\.zasticen && !punCad\(S\.v\) \? ' disabled' : '';/);
  assert.match(app, /SLJ\.izmeni\(S, ime, d, \{ osnovniUredivi: punCad\(S\.v\) \}\)/);
  assert.match(app, /Object\.keys\(S\.slojevi\.osnovni \|\| \{\}\)\.length\) \? \{ slojevi: S\.slojevi \}/);   // izmena se pamti uz crtez
  assert.match(app, /ST\.list\(\{ ent: izlaz\(\), slojevi: SLJ\.zaStampu\(S\),/);
});
