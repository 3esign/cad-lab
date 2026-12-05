'use strict';
/* cad-lab / predaja / mode-nedolije.js — F32: modus (kategorija) nedoličnog ponašanja za sumnjive parove.
 *
 * Izvor kategorija: Zenodo 17631405 (SEFI 2025, "Automated Plagiarism Detection in CAD Modelling
 * Courses: Categorisation of Academic Misconduct") — sedam modova: 1 self-plagiarism,
 * 2 davanje fajlova/pomoći kolegama, 3a delo pripremljeno sa kolegama iste generacije,
 * 3b delo starijih generacija, 3c preuzeto iz online CAD biblioteke, 4 contract cheating,
 * 5 rekreiranje tuđeg dela bez kopiranja. U toj studiji od 21 potvrđenog slučaja: 8 × modus 2,
 * 9 × modus 3a, 2 × modus 3b, 1 × modus 4, 1 × modus 5.
 *
 * Iz samih parova fajlova razlučujemo samo modove zasnovane na geometriji i dnevniku rada:
 *   - sličnost ≥ PRAG_KOPIJE i isti kanonski skup entiteta -> "kopija istog dela" (modus 3a bez
 *     izmena; modus 2 "davanje" je ista situacija sa druge strane para — iz fajlova NERAZLUČIVO,
 *     zato oba člana para nose isti modus i napomenu);
 *   - sličnost iznad praga, a skupovi različiti -> "tuđe delo uz izmenu" (modus 3a sa izmenom);
 *   - LOGFILEON=1 u poreklu .dwg, a .log dnevnik nedostaje -> "mogući contract cheating"
 *     (modus 4) na nivou paketa (isti signal kao F31 upozorenje o obrisanom dokazu rada).
 * Modovi 1, 3b, 3c i 5 zahtevaju podatke van para (više predaja istog studenta, arhiva kursa,
 * online biblioteka, poređenje bez kopiranja) — granicaModusa() ih navodi kao granicu, ne tvrdi ih.
 *
 * Modus je dokaz za profesora, ne ocena: paket ostaje ispravan.
 */

/** Iznad ove sličnosti uz jednak skup entiteta tretiramo kao čistu kopiju (bez izmena). */
const PRAG_KOPIJE = 0.995;

const MODUS = {
  KOPIJA: 'kopija-istog-dela',
  IZMENA: 'tudje-delo-uz-izmenu',
  CONTRACT: 'moguci-contract-cheating',
};

/**
 * Modus sumnjivog para (predaja/slicnost.js sumnjiviParovi + skupA/skupB).
 * @param {{slicnost:number, skupA:number, skupB:number}} par
 * @returns {{modus:string, zenodo:string, opis:string}}
 */
function modusPara(par) {
  const s = +par.slicnost;
  if (Number.isFinite(s) && s >= PRAG_KOPIJE && par.skupA === par.skupB) {
    return {
      modus: MODUS.KOPIJA,
      zenodo: 'modus 3a bez izmena (modus 2 davanje — iz para nerazlučivo)',
      opis: 'isti kanonski skup entiteta — predaja istog dela; koja je strana dala, a koja primila, iz samih fajlova se ne vidi',
    };
  }
  return {
    modus: MODUS.IZMENA,
    zenodo: 'modus 3a uz izmenu',
    opis: 'visoka sličnost uz različit skup entiteta — tuđe delo uz izmenu (u SEFI studiji 9/21 potvrđenih slučajeva)',
  };
}

/**
 * Modus na nivou jednog paketa: LOGFILEON=1 u poreklu, a .log dnevnik rada nedostaje ->
 * moguci contract cheating (modus 4) ili obrisan dokaz. Kad je --bez-log, dnevnik se ne cita
 * pa ni ovaj modus ne smije da se zaključuje (nema signala, a ne "nema dokaza").
 * @returns {{modus:string, zenodo:string, opis:string}|null}
 */
function modusPaketa(r, opcije) {
  if (opcije && opcije.bezLog) return null;
  const lo = r && r.poreklo && r.poreklo.logfileon;
  if (String(lo) === '1' && !r.logDnevnik) {
    return {
      modus: MODUS.CONTRACT,
      zenodo: 'modus 4',
      opis: 'LOGFILEON=1 u .dwg, a .log dnevnik rada nedostaje — mogući contract cheating (modus 4) ili obrisan dokaz rada',
    };
  }
  return null;
}

/** Kratak opis za tabelu/CSV: "kopija-istog-dela [modus 3a ...]" ili '-'. */
function opisModusa(m) {
  return m ? m.modus + ' [' + m.zenodo + ']' : '-';
}

/** Šta se iz para fajlova NE može zaključiti — granica heuristike, za izveštaj. */
function granicaModusa() {
  return 'iz para fajlova se ne mogu razlučiti modusi 1 (self-plagiarism), 3b (starije generacije), 3c (online biblioteka) i 5 (rekreiranje bez kopiranja) — za njih trebaju arhiva kursa, vise predaja istog studenta ili biblioteka; modus 2 (davanje) i 3a (preuzimanje) su dve strane istog para';
}

module.exports = { PRAG_KOPIJE, MODUS, modusPara, modusPaketa, opisModusa, granicaModusa };
