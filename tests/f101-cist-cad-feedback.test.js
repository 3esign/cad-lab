'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MJ = require('../studio/mobi-jezgro');
const PK = require('../predaja/cadpack');
const PR = require('../studio/projekti');

const procitaj = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('K3 cad.html i app.js: beleske i Feedback kontrole bez ugrozavanja DXF/stampa izlaza', () => {
  const html = procitaj('studio/cad.html');
  const app = procitaj('studio/app.js');
  for (const id of ['btnBeleska', 'btnFb', 'btnFbPrikazi', 'fbBroj', 'belDlg', 'fbDlg', 'belTekst', 'belObrisi', 'fbUtisak', 'fbPosalji', 'fbKopiraj', 'fbPreuzmi']) {
    assert.ok(html.includes(`id="${id}"`), 'cad.html ima #' + id);
  }
  assert.ok(app.includes('MJ.opisObjekta(pog.e)'));
  assert.ok(app.includes('cadlab.cad.prikaziFeedback'));

  // Zute beleske ne ulaze u DXF ni u izlaz za stampu
  const ent = [{ id: 1, type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 50, y: 0 }, layer: 'VIDLJIVE', pogled: 'nacrt' }];
  const json = PR.serijalizuj({ naziv: 'Sa beleskom', jedinica: 'cm', ent, beleske: [{ id: 'b1', x: 25, y: 0, tekst: 'Kraj linije', kontekst: 'linija 50' }], utisak: 'Super' });
  const ucitano = PR.otvoriFajl('test.cadlab.json', json);
  assert.equal(ucitano.podaci.beleske.length, 1);
  assert.equal(ucitano.podaci.beleske[0].tekst, 'Kraj linije');
  const dxf = PK.dxfCrteza({ ent: ucitano.podaci.ent, indeks: 'cad', vezba: 'Test', jedinice: 'cm' });
  assert.ok(!dxf.includes('Kraj linije'), 'beleska ne ide u DXF');
});

test('K3 MJ.pogodak + MJ.opisObjekta + MJ.paket daju citljiv Feedback paket za Svemir', () => {
  const ent = [{ id: 1, type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 }, layer: 'VIDLJIVE' }];
  const pog = MJ.pogodak(ent, { x: 50, y: 2 }, 5);
  assert.ok(pog && pog.e);
  const opis = MJ.opisObjekta(pog.e);
  assert.match(opis, /linija 100/);
  const pk = MJ.paket({
    verzija: 'test', utisak: 'Radi', beleske: [{ n: 1, tekst: 'Pomakni zid', p: { x: 50, y: 2 }, alat: '', objekat: opis, vreme: '2026-12-20T18:00:00Z' }],
    entities: ent, prekidaci: { osnap: true }, uredjaj: { ekran: '390x844', dodir: true },
  });
  const txt = MJ.tekstPaketa(pk);
  assert.match(txt, /Pomakni zid/);
  assert.match(txt, /@50,2/);
  assert.match(txt, /linija 100/);
});
