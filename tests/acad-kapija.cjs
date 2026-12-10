'use strict';
/**
 * Testovi sa pravim AutoCAD-om 2025 (f45, f48, f49): kapija u predaja/dwg.js proverava nocni prozor
 * i slobodan commit dva puta, pri ucitavanju testa (razlog za skip) i pri samom pokretanju
 * (kapijaAccoreconsole, posle brave). Kad memorija padne izmedju te dve provere, pokretanje se odbija
 * greskom CADLAB_ACCORE_KAPIJA. To nije greska Studija: test se tada PRESKACE sa razlogom kapije.
 * Svaka druga greska (ukljucujuci neuspele provere) ostaje pad.
 */
const KOD = 'CADLAB_ACCORE_KAPIJA';

function kapijaKaoSkip(fn) {
  return function (t) {
    const skip = (e) => {
      if (e && e.code === KOD) { t.skip(e.message); return undefined; }
      throw e;
    };
    let r;
    try { r = fn.call(this, t); } catch (e) { return skip(e); }
    return r && typeof r.then === 'function' ? r.then(undefined, skip) : r;
  };
}

module.exports = { kapijaKaoSkip, KOD };
