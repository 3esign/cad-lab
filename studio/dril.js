'use strict';
/**
 * cad-lab / studio / dril.js — F88 (ideja 16.12.2026): trening kucanja komandi, bez DOM-a.
 * Pitanje je radnja („Nacrtaj pravougaonik iz dva ugla“), odgovor je ono sto se kuca u komandnu liniju AutoCAD-a:
 * puno ime ili alijas (REC, RECTANG). Tacno je svaki zapis koji komandna linija Studija prepoznaje kao tu komandu,
 * a povratna poruka uvek pokazuje najkraci alijas i puno ime, jer se u AutoCAD-u radi brze sa alijasom.
 * Postepeno: u rezimu Ucenje pitanja su samo iz komandi koje su do te vezbe uvedene (studio/app.js pita kurikulum).
 */
const K = require('./komande');
const J = require('./jezik');

/** Radnje za komande koje nisu dugmad trake (opis dugmeta je u jezik.js OPISI_ALATA). */
const RADNJE = Object.freeze({
  REDO: 'Vraća potez koji je Undo upravo poništio.',
  LAYER: 'Otvara listu slojeva: nov sloj, boja, tip linije, uključi i zaključaj.',
  LINETYPE: 'Menja tip linije tekućeg sloja (puna, isprekidana, crta-tačka).',
  LTSCALE: 'Menja dužinu crtica isprekidanih i osnih linija u celom crtežu.',
  DIMSTYLE: 'Podešava stil kota: odmak od objekta, prepust, razmak i visinu teksta.',
  ZOOM: 'Prikazuje ceo crtež u prozoru (opcija Extents).',
  UNDO: 'Poništava poslednju izmenu crteža.',
  ZADATAK1: 'Zadatak 2: kopira u crtež izabrane objekte iz tvog crteža iz Zadatka 1 (okvirom).',
  LAYDEL: 'Briše sloj i sve objekte na njemu (posle potvrde).',
});
/** Opis radnje za komandu (tekst pitanja). */
const radnja = (ime) => RADNJE[ime] || J.OPISI_ALATA[ime] || null;

/** Najkraci zapis komande (alijas), pa puno ime: „REC (RECTANG)“; bez alijasa samo ime. */
function zapis(ime) {
  const d = K.KOMANDE[ime];
  const a = d ? [ime, ...d.alijasi].sort((x, y) => x.length - y.length)[0] : null;   // puno ime kad je krace (REDO, ne MREDO)
  return a && a !== ime ? `${a} (${ime})` : ime;
}

/** Da li je otkucano (bez obzira na velika slova, _ i . ispred) ta komanda. */
const tacno = (odgovor, ime) => K.komanda(odgovor) === ime;

/** Komande o kojima moze da se pita (ima radnju), iz date liste ili svih komandi Studija. */
function moguce(lista) {
  const imena = (lista && lista.length ? lista : Object.keys(K.KOMANDE)).filter((k, i, a) => K.KOMANDE[k] && a.indexOf(k) === i);
  return imena.filter((k) => radnja(k));
}

/** Krug od n pitanja (bez ponavljanja dok ima komandi; rng() u [0, 1) za probu). Novo uvedene komande idu ranije. */
function krug(lista, n, rng, nove) {
  const r = rng || Math.random, sve = moguce(lista);
  if (!sve.length) return [];
  const mes = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const prve = mes(sve.filter((k) => (nove || []).includes(k))), ostale = mes(sve.filter((k) => !(nove || []).includes(k)));
  const red = [...prve, ...ostale];
  const out = [];
  for (let i = 0; i < (n || 10); i++) out.push(red[i % red.length]);
  return out.map((ime) => ({ ime, radnja: radnja(ime), zapis: zapis(ime) }));
}

/** Ocena odgovora: { tacno, poruka }. */
function oceni(pitanje, odgovor) {
  const t = String(odgovor || '').trim();
  if (!t) return { tacno: false, poruka: `Kuca se: ${pitanje.zapis}` };
  if (tacno(t, pitanje.ime)) return { tacno: true, poruka: `✓ ${pitanje.zapis}` };
  const drugo = K.komanda(t);
  return { tacno: false, poruka: drugo ? `✗ ${t.toUpperCase()} je ${zapis(drugo)}. Ovde se kuca: ${pitanje.zapis}` : `✗ ${t.toUpperCase()} nije komanda. Kuca se: ${pitanje.zapis}` };
}

module.exports = { RADNJE, radnja, zapis, tacno, moguce, krug, oceni };
