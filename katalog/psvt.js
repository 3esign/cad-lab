'use strict';
/**
 * cad-lab / katalog / psvt.js
 * Nedelja 0 (pre svih vezbi): ulazni PSVT:R screening prostorne vizuelizacije + remedijalna
 * radionica prostorne vizuelizacije (F33, iz literature ugrađene u proizvod).
 *
 * Izvor: Fontaine, DeRosa, Metz — "A First-Year Engineering Spatial Skills Workshop:
 * Implementation, Effectiveness, and Gender Differences", ASEE 2019, PaperID#24792,
 * DOI 10.18260/1-2--31736 (pročitano u krugu #7, tekst krug7-literatura/tekst/10_18260_1_2_31736.txt):
 * - PSVT:R rade svi studenti prve nedelje kursa (nedelja 0 bloka);
 * - skor ISPOD 70% -> poziv u 4-nedeljnu radionicu (Sorby kurikulum prostorne vizuelizacije,
 *   koji se koristi na 41+ inženjerskih škola); posle radionice ponovni PSVT:R, a studenti koji
 *   i dalje budu ispod 70% idu u drugu 4-nedeljnu radionicu (Workshop B);
 * - najefikasniji podsticaj za učešće: radionica nosi 5% ocene kursa — Workshop A = 3 od 5 bodova,
 *   oba workshopa (A+B) = svih 5 bodova, bez obzira na skor ponovnog testa;
 * - efekat: prolaznost prvog kursa žene 53% -> 89%, muškarci 83% -> 91%
 *   (URM 55% -> 82%, non-URM 77% -> 92%).
 */

/** DOI izvornog rada (Fontaine i sar., ASEE 2019). */
const IZVOR = 'Fontaine i sar., ASEE 2019, PaperID#24792, DOI 10.18260/1-2--31736';

/** Prag za poziv u radionicu: PSVT:R skor strogo ispod 70%. */
const PRAG_RADIONICE = 0.7;
/** Udeo radionice u oceni kursa (najefikasniji podsticaj po izvoru). */
const UDIO_U_OCENI = 0.05;
/** Maksimalno bodova za radionicu (to je tih 5% ocene). */
const MAX_BODOVA = 5;
/** Bodovi za završen Workshop A (prva 4-nedeljna radionica). */
const BODOVI_WORKSHOP_A = 3;
/** Trajanje jedne radionice u nedeljama. */
const NEDELJA_RADIONICE = 4;

/**
 * Da li početni PSVT:R skor poziva studenta u remedijalnu radionicu (strogo ispod praga).
 * @param {number} p skor PSVT:R kao deo od 0 do 1
 */
function pozivURadionicu(p) {
  if (typeof p !== 'number' || !Number.isFinite(p) || p < 0 || p > 1) throw new RangeError(`PSVT:R skor mora biti u [0,1], dobijeno: ${p}`);
  return p < PRAG_RADIONICE;
}

/**
 * Bodovi koje student dobija za učešće u radionici (deo od 5% ocene kursa).
 * @param {{workshopA?: boolean, workshopB?: boolean}} ucesce
 */
function bodoviRadionice(ucesce) {
  const a = !!(ucesce && ucesce.workshopA), b = !!(ucesce && ucesce.workshopB);
  if (a && b) return MAX_BODOVA;
  if (a) return BODOVI_WORKSHOP_A;
  return 0;
}

/**
 * Plan nedelje 0 i remedijalnog programa: PSVT:R za sve, pa radionice uz ponovni test.
 * Svaka faza posle radionice završava se ponovnim PSVT:R (re-take), kao u izvoru.
 */
function planNedelja0() {
  return Object.freeze([
    Object.freeze({ faza: 'nedelja 0', aktivnost: 'PSVT:R screening za sve studente (prva nedelja kursa)', trajanjeNedelja: 0, ponoviTest: false }),
    Object.freeze({ faza: 'workshop A', aktivnost: `Radionica prostorne vizuelizacije (Sorby), poziv za skor < ${PRAG_RADIONICE * 100}%`, trajanjeNedelja: NEDELJA_RADIONICE, ponoviTest: true }),
    Object.freeze({ faza: 'workshop B', aktivnost: 'Druga radionica za one koji i posle A ostanu < praga', trajanjeNedelja: NEDELJA_RADIONICE, ponoviTest: true }),
  ]);
}

/**
 * Preporuka za studenta na osnovu početnog PSVT:R skora.
 * @param {number} p skor PSVT:R kao deo od 0 do 1
 */
function preporuka(p) {
  return Object.freeze({
    prag: PRAG_RADIONICE,
    poziv: pozivURadionicu(p),
    maxBodova: MAX_BODOVA,
    udioUOceni: UDIO_U_OCENI,
    izvor: IZVOR,
  });
}

/** Kratak citat efekta programa (brojevi iz izvora), za izveštaje i KURIKULUM.md. */
const CITAT_EFEKTA = 'prolaznost prvog kursa: zene 53% -> 89%, muskarci 83% -> 91% (URM 55% -> 82%, non-URM 77% -> 92%)';

module.exports = {
  IZVOR,
  PRAG_RADIONICE,
  UDIO_U_OCENI,
  MAX_BODOVA,
  BODOVI_WORKSHOP_A,
  NEDELJA_RADIONICE,
  CITAT_EFEKTA,
  pozivURadionicu,
  bodoviRadionice,
  planNedelja0,
  preporuka,
};
