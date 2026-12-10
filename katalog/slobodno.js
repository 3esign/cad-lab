'use strict';
/**
 * cadlab / katalog / slobodno.js — F65: slobodan crtež u studiju (bez zadatka i bez ocene).
 *
 * Za studente koji jos nemaju AutoCAD licencu: crtaju istim komandama kao u vezbama, pa list
 * stampaju (Štampa A4) ili ga nose u AutoCAD kao DXF (Preuzmi DXF). Slobodan crtez se ne predaje
 * profesoru i ne ocenjuje: server predaje prima samo vezbe V + dve cifre.
 * Dva crteza, po jedinici: u mm (masinski delovi) i u cm (zgrade, kao V20); svaki ima svoj sacuvan crtez.
 */

const KOMANDE = ['LINE', 'RECTANG', 'CIRCLE', 'ARC', 'OFFSET', 'TRIM', 'FILLET', 'CHAMFER', 'MIRROR', 'ARRAY', 'COPY', 'MOVE', 'ERASE', 'DIMLINEAR', 'UNDO', 'ZOOM'];

const SLOBODNI = Object.freeze([
  Object.freeze({
    id: 'SLOBODNO', naziv: 'Slobodan crtež u mm (bez ocene)', slobodan: true, ravna: true, jedinica: 'mm', razmeraZaglavlja: 1, nivo: 0,
    cilj: 'Crtaš šta hoćeš, bez zadatka i bez ocene. 1 jedinica = 1 mm: deo od 100 mm kucaš kao 100. Kad završiš: Štampa A4 (list u razmeri, za štampač ili PDF) ili Predaja → Preuzmi DXF (za AutoCAD).',
    komande: KOMANDE, prikaz: [-20, -60, 230, 170],
    poruka: 'Slobodan crtež u mm: bez zadatka i bez ocene. Gotov list: dugme Štampa A4.',
  }),
  Object.freeze({
    id: 'SLOBODNO-CM', naziv: 'Slobodan crtež u cm (bez ocene)', slobodan: true, ravna: true, jedinica: 'cm', razmeraZaglavlja: 10, nivo: 0,
    cilj: 'Crtaš šta hoćeš, bez zadatka i bez ocene. 1 jedinica = 1 cm: zid od 8 m kucaš kao 800. Kad završiš: Štampa A4 (najčešće 1:50 ili 1:100) ili Predaja → Preuzmi DXF (za AutoCAD).',
    komande: KOMANDE, prikaz: [-100, -400, 1100, 800],
    poruka: 'Slobodan crtež u cm: bez zadatka i bez ocene. Gotov list: dugme Štampa A4.',
  }),
]);

const nadjiSlobodan = (id) => SLOBODNI.find((v) => v.id === String(id || '').toUpperCase()) || null;

module.exports = { SLOBODNI, nadjiSlobodan };
