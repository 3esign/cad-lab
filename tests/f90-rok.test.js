'use strict';
// F90 (17.12.2026): server UŽ zna rok CAD vežbe. Potvrda nosi kasno (Studio piše „primljeno posle roka“), a predaja
// u zatvorenu vežbu (403 VEZBA_ZATVORENA) ne nestaje iz reda bez traga: paket ostaje u Predaji za preuzimanje.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const SL = require('../predaja/slanje.js');

const root = path.join(__dirname, '..');
const procitaj = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const odg = (status, telo) => ({ ok: status >= 200 && status < 300, status, json: async () => telo });

const pt = { ok: true, broj: 9, vezba: 'V21', vreme: '2026-12-15T10:31:00Z', sha256: 'cdcdcdcdcdcd', u_timu: true };

test('f90: potvrda posle roka kaže „primljeno posle roka“; pre roka i bez roka ne', () => {
  assert.match(SL.tekstPotvrde({ ...pt, kasno: true }), / · primljeno posle roka$/);
  assert.doesNotMatch(SL.tekstPotvrde({ ...pt, kasno: false }), /posle roka/);
  assert.doesNotMatch(SL.tekstPotvrde({ ...pt, kasno: null }), /posle roka/);
  assert.doesNotMatch(SL.tekstPotvrde(pt), /posle roka/);   // stari server: polja nema
});

test('f90: VEZBA_ZATVORENA nije privremena smetnja; red je javlja kao odbijanje i nastavlja sa ostalim paketima', async () => {
  const odgovori = [
    odg(403, { ok: false, kod_greske: 'VEZBA_ZATVORENA', poruka: 'Vežba V21 je zatvorena (rok 15.12. u 00:00).' }),
    odg(200, { ...pt, vezba: 'V22' }),
  ];
  const f = async () => odgovori.shift();
  const ishodi = [];
  const r = await SL.posaljiRed(f, 'https://s.example', 'tok', [{ kljuc: '1/26|V21', tekst: 'a' }, { kljuc: '1/26|V22', tekst: 'b' }], (i) => ishodi.push(i));
  assert.equal(r.prekid, null);
  assert.equal(ishodi[0].greska.kod, 'VEZBA_ZATVORENA');
  assert.equal(SL.privremena(ishodi[0].greska), false);
  assert.equal(ishodi[1].potvrda.vezba, 'V22');
});

test('f90: zadrziOdbijeno pamti paket sa razlogom i čuva najviše MAKS_ODBIJENIH najnovijih', () => {
  const e = Object.assign(new Error('Vežba V21 je zatvorena.'), { kod: 'VEZBA_ZATVORENA' });
  let o = SL.zadrziOdbijeno({}, { kljuc: '1/26|V21', tekst: '{"x":1}', vezba: 'V21', vreme: '2026-12-15T00:10:00Z' }, e, '2026-12-17T10:00:00Z');
  assert.deepEqual(o['1/26|V21'], { tekst: '{"x":1}', vezba: 'V21', vreme: '2026-12-15T00:10:00Z', odbijeno: '2026-12-17T10:00:00Z', kod: 'VEZBA_ZATVORENA', poruka: 'Vežba V21 je zatvorena.' });
  for (let i = 0; i < 7; i++) o = SL.zadrziOdbijeno(o, { kljuc: `1/26|V${30 + i}`, tekst: 't', vezba: `V${30 + i}` }, e, `2026-12-18T10:0${i}:00Z`);
  assert.equal(Object.keys(o).length, SL.MAKS_ODBIJENIH);
  assert.ok(o['1/26|V36'] && !o['1/26|V21']);
  assert.deepEqual(SL.zadrziOdbijeno({ a: 1 }, null, e), { a: 1 });   // bez paketa nema upisa
});

test('f90: Studio čuva odbijeni paket pre izlaska iz reda, prikazuje ga i nudi paket kad je vežba zatvorena', () => {
  const app = procitaj('studio/app.js');
  const iz = app.indexOf('function posaljiIzReda()');
  const blok = app.slice(iz, app.indexOf('return redUToku;\n  }', iz));
  assert.ok(blok.indexOf('SL.zadrziOdbijeno') > 0 && blok.indexOf('SL.zadrziOdbijeno') < blok.indexOf('izReda(st.kljuc)'), 'paket se pamti pre izReda');
  assert.match(app, /e\.kod === 'VEZBA_ZATVORENA'\) \{[\s\S]{0,300}ponudiPaket\(p\)/);
  assert.match(app, /kasno: true/);   // potvrda u skladištu pamti kasno
  assert.match(procitaj('studio/index.html'), /id="odbijenoSlanje"/);
  assert.match(procitaj('studio/studio.css'), /\.potvrda\.odbijeno/);
});
