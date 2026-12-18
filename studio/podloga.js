'use strict';
/**
 * cad-lab / studio / podloga.js — F91: crtez iz prethodnog zadatka kao podloga za gledanje i kopiranje (bez DOM-a).
 *
 * Zadatak 2 (V22): student moze da vidi svoj crtez iz Zadatka 1 (V21) i da iz njega kopira izabrane objekte u novi
 * crtez, kao Copy / Paste to Original Coordinates (Ctrl+C, Ctrl+Shift+V) izmedju dva crteza u AutoCAD-u.
 * Crtez V21 se samo CITA iz skladista (getItem); ovaj modul nikad ne poziva setItem ni removeItem. Podloga nije deo
 * crteza V22: ne cuva se uz njega, ne stampa se, ne ulazi u DXF ni u .cadpack, dok je student ne kopira.
 */
const DOC = require('../core/doc');
const SLJ = require('./slojevi');

/** Kljuc sacuvanog crteza u skladistu: cadlab.crtez.<kljuc indeksa>.<vezba> (isti oblik kao studio/app.js kljuc()). */
const kljucCrteza = (kljucIndeksa, vezba) => `cadlab.crtez.${kljucIndeksa}.${vezba}`;

/**
 * Procita sacuvan crtez vezbe `vezba` iz skladista `skl` (samo getItem). `zapisi` su moguci zapisi indeksa
 * (npr. kljucIndeksa, doslovan zapis, mala slova): prvi koji postoji i ispravno se cita. Vraca
 * { ent, slojevi, kljuc } ili null kad crteza nema ili je ostecen.
 */
function citaj(skl, zapisi, vezba) {
  for (const z of zapisi) {
    const kljuc = kljucCrteza(z, vezba);
    let tekst = null;
    try { tekst = skl.getItem(kljuc); } catch (_) { tekst = null; }
    if (tekst == null) continue;
    let d = null;
    try { d = JSON.parse(tekst); } catch (_) { d = null; }
    if (!d || !Array.isArray(d.ent)) continue;
    return { ent: d.ent.filter((e) => e && typeof e === 'object' && e.type), slojevi: SLJ.procitaj(d.slojevi), kljuc };
  }
  return null;
}

/** Objekti podloge koje obuhvata okvir a-b (Window: celi; presecanje: i preseceni, kad se vuce zdesna nalevo). */
const uOkviru = (ent, a, b) => ent.filter((e) => DOC.uProzoru(e, a, b, b.x < a.x));

/**
 * Kopije objekata podloge za crtez S (bez izmene podloge): nova oznaka svakom (`novId`), pogled nacrt, isti sloj.
 * Sloj koji u crtezu S ne postoji (sopstveni sloj iz Zadatka 1) se pravi sa istom bojom, tipom linije i debljinom;
 * sloj koji vec postoji ostaje kakav je. Vraca { ent, noviSlojevi } (ent nije dodat u S).
 */
function kopiraj(S, objekti, slojeviPodloge, novId) {
  const kopije = objekti.map((e) => ({ ...JSON.parse(JSON.stringify(e)), id: novId(), pogled: 'nacrt' }));
  const noviSlojevi = [];
  const def = (slojeviPodloge && slojeviPodloge.korisnicki) || {};
  for (const ime of new Set(kopije.map((e) => e.layer).filter(Boolean))) {
    if (SLJ.OSNOVNI[ime]) continue;
    if (S.slojevi && S.slojevi.korisnicki && S.slojevi.korisnicki[ime]) continue;
    const r = SLJ.novi(S, ime, def[ime] || {});
    if (r.sloj) noviSlojevi.push(ime);
  }
  return { ent: kopije, noviSlojevi };
}

/**
 * F92: ostava (clipboard) Studija, kao Ctrl+C / Ctrl+V izmedju dva crteza u AutoCAD-u. Ctrl+C u jednom prozoru (npr.
 * Zadatak 1) upise izabrane objekte pod KLJUC_OSTAVE (upis radi app.js, ne ovaj modul); Ctrl+V u drugom prozoru (Zadatak
 * 2) ih ubaci kao kopije na iste koordinate. Ostava je zajednicka za sve prozore istog pregledaca (isto skladiste).
 */
const KLJUC_OSTAVE = 'cadlab.ostava';
const NAJVISE_U_OSTAVI = 20000;

/** Zapis ostave za izabrane objekte crteza S: kopije objekata i definicije sopstvenih slojeva koje koriste. */
function zapisOstave(S, ids) {
  const skup = new Set(ids || []);
  const ent = (S.ent || []).filter((e) => e && skup.has(e.id)).map((e) => JSON.parse(JSON.stringify(e)));
  const kor = (S.slojevi && S.slojevi.korisnicki) || {};
  const korisnicki = {};
  for (const ime of new Set(ent.map((e) => e.layer).filter(Boolean))) if (kor[ime]) korisnicki[ime] = { ...kor[ime] };
  return { v: 1, od: S.vezba || (S.v && S.v.id) || '', ent, slojevi: { korisnicki } };
}

/** Procita tekst ostave: { od, ent, slojevi } ili null kad je prazna, ostecena ili prevelika. */
function citajOstavu(tekst) {
  if (typeof tekst !== 'string' || !tekst) return null;
  let d = null;
  try { d = JSON.parse(tekst); } catch (_) { return null; }
  if (!d || d.v !== 1 || !Array.isArray(d.ent)) return null;
  const ent = d.ent.filter((e) => e && typeof e === 'object' && typeof e.type === 'string');
  if (!ent.length || ent.length > NAJVISE_U_OSTAVI) return null;
  return { od: typeof d.od === 'string' ? d.od : '', ent, slojevi: SLJ.procitaj(d.slojevi) };
}

module.exports = { kljucCrteza, citaj, uOkviru, kopiraj, KLJUC_OSTAVE, zapisOstave, citajOstavu };
