'use strict';
/**
 * cad-lab / katalog / upitnik.js
 * F34: ulazni upitnik prostorne vizuelizacije za NEDELJU 0, kao GUI u studiju
 * (dugme "Nedelja 0", studio/app.js). Skor se cuva u stanju studenta (localStorage,
 * kljuc zavisi samo od indeksa) i ulazi u .cadpack manifest (polje nedelja0), pa ga
 * profesor vidi u izvestaju — kao dokaz, ne kao ocenu vezbe.
 *
 * Stavke su DOMACI ekvivalenti PSVT:R tipa (rotacija, presavijanje, pogledi/metoda E);
 * pravi PSVT:R test je zasticen autorskim pravom i ne distribuira se. Logika bodovanja,
 * prag (strogo ispod 70%) i program radionice nasledjeni su iz katalog/psvt.js (F33):
 * izvor Fontaine i sar., ASEE 2019, DOI 10.18260/1-2--31736.
 *
 * Isti modul radi u Node-u (testovi) i u pregledacu (bundle). Bez zavisnosti.
 */
const PSVT = require('./psvt.js');

/**
 * Pitanja nedelje 0. Svako: { id, vrsta, tekst, opcije[], tacan } — tacan je indeks u opcije.
 * Vrste: rotacija, presavijanje, kocke, pogled (metoda E), presecanje.
 */
const PITANJA = Object.freeze([
  Object.freeze({ id: 'Q1', vrsta: 'rotacija', tekst: 'Tacka (3, 4) u ravni se rotira za 90° oko koordinatnog pocetka u pozitivnom smeru (suprotno od kazaljke). Koje su nove koordinate?', opcije: Object.freeze(['(-4, 3)', '(4, -3)', '(-3, -4)', '(3, -4)']), tacan: 0 }),
  Object.freeze({ id: 'Q2', vrsta: 'rotacija', tekst: 'Tacka (5, -2) se rotira za 180° oko koordinatnog pocetka. Koje su nove koordinate?', opcije: Object.freeze(['(-5, 2)', '(5, 2)', '(-5, -2)', '(2, -5)']), tacan: 0 }),
  Object.freeze({ id: 'Q3', vrsta: 'rotacija', tekst: 'Tacka (0, 3, 0) u prostoru se rotira za 90° oko x-ose (y -> z). Koje su nove koordinate?', opcije: Object.freeze(['(0, 0, 3)', '(0, 0, -3)', '(0, -3, 0)', '(3, 0, 0)']), tacan: 0 }),
  Object.freeze({ id: 'Q4', vrsta: 'presavijanje', tekst: 'Kvadratni list papira se savije na pola, pa jos jednom na pola (u istom smeru). Koliko slojeva papira ima na mestu gde se seku sva cetiri ugla originala?', opcije: Object.freeze(['2', '3', '4', '8']), tacan: 2 }),
  Object.freeze({ id: 'Q5', vrsta: 'kocke', tekst: 'Kvadar ima 12 ivica. Koliko ivica ima kocka iste osobine (pravougli paralelepiped)?', opcije: Object.freeze(['8', '10', '12', '16']), tacan: 2 }),
  Object.freeze({ id: 'Q6', vrsta: 'kocke', tekst: 'Velika kocka je obojena sa svih strana i isecena na 27 jednakih malih kocki (3×3×3). Koliko malih kocki ima tacno DVE obojene strane?', opcije: Object.freeze(['6', '8', '12', '24']), tacan: 2 }),
  Object.freeze({ id: 'Q7', vrsta: 'pogled', tekst: 'U metodi E (kao u studiju), gde se crta OSNOVA u odnosu na PREDNJI IZGLED na listu?', opcije: Object.freeze(['Ispod prednjeg izgleda', 'Iznad prednjeg izgleda', 'Desno od prednjeg izgleda', 'Preko prednjeg izgleda']), tacan: 0 }),
  Object.freeze({ id: 'Q8', vrsta: 'pogled', tekst: 'Gledas uspravni valjak precnika 10 mm i visine 20 mm STROGO odozgo (osnova). Sta vidis?', opcije: Object.freeze(['Krug precnika 10 mm', 'Pravougaonik 10×20 mm', 'Krug precnika 20 mm', 'Pravougaonik 20×10 mm i dve ose']), tacan: 0 }),
  Object.freeze({ id: 'Q9', vrsta: 'pogled', tekst: 'Mreza (razvijanje) kocke sastoji se od koliko kvadrata?', opcije: Object.freeze(['4', '5', '6', '8']), tacan: 2 }),
  Object.freeze({ id: 'Q10', vrsta: 'presecanje', tekst: 'Dve paralelne ravni presece treca ravan. Kakve su dve presecnice u toj trecoj ravni?', opcije: Object.freeze(['Paralelne prave', 'Prava koja se sece pod pravim uglom', 'Jedan pravac', 'Krugovi']), tacan: 0 }),
]);

/**
 * Ocena upitnika: odgovori je niz duzine PITANJA.length; svaki clan je null (bez odgovora)
 * ili indeks izabrane opcije. Vraca { ukupno, odgovoreno, tacno, skor, procenat }.
 * Baca RangeError za lose odgovore (van opsega ili pogresna duzina).
 */
function oceniUpitnik(odgovori) {
  if (!Array.isArray(odgovori) || odgovori.length !== PITANJA.length) {
    throw new RangeError(`odgovori moraju biti niz od ${PITANJA.length} clanova, dobijeno: ${Array.isArray(odgovori) ? odgovori.length : typeof odgovori}`);
  }
  let tacno = 0, odgovoreno = 0;
  for (let i = 0; i < odgovori.length; i++) {
    const o = odgovori[i], q = PITANJA[i];
    if (o === null || o === undefined) continue;
    if (typeof o !== 'number' || !Number.isInteger(o) || o < 0 || o >= q.opcije.length) {
      throw new RangeError(`odgovor na ${q.id} mora biti null ili ceo broj u [0, ${q.opcije.length}), dobijeno: ${o}`);
    }
    odgovoreno++;
    if (o === q.tacan) tacno++;
  }
  const skor = tacno / PITANJA.length;
  return Object.freeze({ ukupno: PITANJA.length, odgovoreno, tacno, skor, procenat: Math.round(skor * 1000) / 10 });
}

/**
 * Pun rezultat nedelje 0: ocena upitnika + poziv u radionicu (prag iz psvt.js) + plan
 * + izvor. `sada` je ISO datum (opciono, za zapis u stanje); odgovori se pamte uz rezultat.
 */
function rezultatNedelja0(odgovori, sada) {
  const ocena = oceniUpitnik(odgovori);
  return Object.freeze({
    format: 'cadlab-psvt/1',
    datum: typeof sada === 'string' ? sada : null,
    odgovori: Object.freeze(odgovori.map((o) => (o === undefined ? null : o))),
    ocena,
    poziv: PSVT.pozivURadionicu(ocena.skor),
    preporuka: PSVT.preporuka(ocena.skor),
    plan: PSVT.planNedelja0(),
    izvor: PSVT.IZVOR,
  });
}

/** Serijalizuje rezultat za cuvanje u stanju (JSON string). */
function serijalizujRezultat(r) {
  if (!r || r.format !== 'cadlab-psvt/1' || !r.ocena) throw new RangeError('nije rezultat nedelje 0 (cadlab-psvt/1)');
  return JSON.stringify(r);
}

/**
 * Parsira sacuvani rezultat iz stanja; vraca null ako nema/nije ispravan.
 * Ne baca — stanje pregledaca sme biti staro ili ostecenо.
 */
function parsajRezultat(tekst) {
  if (!tekst) return null;
  let r;
  try { r = JSON.parse(tekst); } catch (_) { return null; }
  if (!r || r.format !== 'cadlab-psvt/1' || !r.ocena) return null;
  const o = r.ocena;
  if (typeof o.skor !== 'number' || !(o.skor >= 0 && o.skor <= 1)) return null;
  if (typeof r.poziv !== 'boolean' || r.poziv !== PSVT.pozivURadionicu(o.skor)) return null;
  if (!Array.isArray(r.odgovori) || r.odgovori.length !== PITANJA.length) return null;
  return r;
}

module.exports = { PITANJA, oceniUpitnik, rezultatNedelja0, serijalizujRezultat, parsajRezultat };
