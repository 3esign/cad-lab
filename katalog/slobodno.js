'use strict';
/**
 * cadlab / katalog / slobodno.js — F65: slobodan crtež u studiju (bez zadatka i bez ocene).
 *
 * Za studente koji jos nemaju AutoCAD licencu: crtaju istim komandama kao u vezbama, pa list
 * stampaju (Štampa A4) ili ga nose u AutoCAD kao DXF (Preuzmi DXF). Slobodan crtez se ne predaje
 * profesoru i ne ocenjuje: server predaje prima samo vezbe V + dve cifre.
 * Dva crteza, po jedinici: u mm (masinski delovi) i u cm (zgrade, kao V20); svaki ima svoj sacuvan crtez.
 */

const KOMANDE = ['LINE', 'RECTANG', 'CIRCLE', 'ARC', 'OFFSET', 'TRIM', 'FILLET', 'CHAMFER', 'MIRROR', 'ARRAY', 'COPY', 'MOVE', 'ERASE', 'DIMLINEAR', 'TEXT', 'HATCH', 'UNDO', 'ZOOM'];

const SLOBODNI = Object.freeze([
  Object.freeze({
    id: 'SLOBODNO', naziv: 'Slobodan crtež u mm (bez ocene)', slobodan: true, ravna: true, jedinica: 'mm', razmeraZaglavlja: 1, nivo: 0,
    cilj: 'Crtaš šta hoćeš, bez zadatka i bez ocene. 1 jedinica = 1 mm: deo od 100 mm kucaš kao 100. Kad završiš: Štampa (list A4 ili A3 u razmeri, za štampač ili PDF) ili Predaja → Preuzmi DXF (za AutoCAD).',
    komande: KOMANDE, prikaz: [-20, -60, 230, 170],
    poruka: 'Slobodan crtež u mm: bez zadatka i bez ocene. Gotov list: dugme Štampa (A4 ili A3).',
  }),
  Object.freeze({
    id: 'SLOBODNO-CM', naziv: 'Slobodan crtež u cm (bez ocene)', slobodan: true, ravna: true, jedinica: 'cm', razmeraZaglavlja: 10, nivo: 0,
    cilj: 'Crtaš šta hoćeš, bez zadatka i bez ocene. 1 jedinica = 1 cm: zid od 8 m kucaš kao 800. Kad završiš: Štampa, list A4 ili A3 (najčešće 1:50 ili 1:100) ili Predaja → Preuzmi DXF (za AutoCAD).',
    komande: KOMANDE, prikaz: [-100, -400, 1100, 800],
    poruka: 'Slobodan crtež u cm: bez zadatka i bez ocene. Gotov list: dugme Štampa (A4 ili A3).',
  }),
]);

/**
 * F70: zadaci koji se predaju profesoru, a ne ocenjuju se automatski (idejno resenje nema jedno tacno resenje).
 * Predaja ide istim putem kao vezbe (.cadpack, server Urbanog zurnala): crtez iz Studija ili fajl iz svog CAD-a
 * (PDF, DWG, DXF) kao prilog. Tekst zadatka je Semirov (mejl studentima i nalog 11.12.2026), bez dodatih pravila.
 */
const ZADACI = Object.freeze([
  Object.freeze({
    id: 'V21', naziv: 'Vikendica: tri varijante osnove (predaja, bez automatske ocene)', slobodan: true, predaja: true, ravna: true,
    jedinica: 'cm', razmeraZaglavlja: 10, nivo: 1, rok: '2026-12-14',
    cilj: 'Zadatak za ponedeljak 14.12: na listu A4 tri varijante osnove vikendice, tri idejna rešenja pre razrade, u razmeri 1:100. '
      + 'Osnova je 40 m², bez terasa, tremova i drugih spoljnih površina; vikendica može biti višespratna. '
      + 'Crtaš u cm (zid od 8 m kucaš kao 800). Površinu možeš da proveriš šrafurom (HATCH): klik u zid ispiše i površinu spoljne konture. '
      + 'Predaja: Pošalji profesoru (crtež iz Studija) ili Predaj fajl iz svog CAD-a (PDF, DWG ili DXF). Konačna verzija ide na A3.',
    komande: KOMANDE, prikaz: [-100, -700, 2800, 1300],
    poruka: 'V21 · Vikendica, tri varijante: crtaš u cm, list A4 u 1:100. Predaja ide profesoru; automatske ocene nema.',
  }),
]);

const nadjiSlobodan = (id) => [...SLOBODNI, ...ZADACI].find((v) => v.id === String(id || '').toUpperCase()) || null;
/** Zadatak koji se predaje bez automatske ocene (V21). */
const jeZadatakBezOcene = (id) => { const v = nadjiSlobodan(id); return !!(v && v.predaja); };

module.exports = { SLOBODNI, ZADACI, nadjiSlobodan, jeZadatakBezOcene };
