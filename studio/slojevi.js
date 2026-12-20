'use strict';
/**
 * cad-lab / studio / slojevi.js — F87: slojevi i tipovi linija kao u AutoCAD-u (LAYER, LINETYPE, LTSCALE), bez DOM-a.
 *
 * Slojevi vezbe (VIDLJIVE, NEVIDLJIVE, OSE) i slojevi napomena (KOTE, TEKST, SRAFURA) su zasticeni: ime, boja i tip
 * linije su zadati, jer po njima ocena zna sta je vidljiva ivica, nevidljiva ivica i osa. Student moze da ih iskljuci
 * (On/Off) ili zakljuca (Lock), kao u AutoCAD-u. Sopstveni slojevi (LA > Novi) imaju ime, boju (ACI), tip linije i
 * debljinu. Za ocenu i predaju sopstveni sloj se tumaci po tipu linije, isto kao DXF iz AutoCAD-a (predaja/acad.js):
 * HIDDEN/DASHED -> NEVIDLJIVE, CENTER -> OSE, ostalo -> VIDLJIVE. Polilinija se za ocenu razlaze na linije.
 *
 * Stanje crteza: S.slojevi = { korisnicki: { IME: {name, color, linetype, lineweight} }, stanje: { IME: {on, lock} } },
 * S.ltscale = broj > 0 ili null (podrazumevano: razmera napomena crteza, 10 u crtezu u cm, kao LTSCALE).
 */
const CMD = require('../core/commands');

/** Tipovi linija (obrazac u mm na papiru: crta > 0, razmak < 0, tacka 0), isti kao na listu Štampe i u DXF-u. */
const TIPOVI = Object.freeze({
  CONTINUOUS: Object.freeze({ opis: 'Solid line', sr: 'Puna', obrazac: Object.freeze([]) }),
  HIDDEN: Object.freeze({ opis: 'Hidden __ __ __ __', sr: 'Isprekidana (nevidljive ivice)', obrazac: Object.freeze([3, -1.5]) }),
  CENTER: Object.freeze({ opis: 'Center ____ . ____ . ____', sr: 'Crta-tačka (ose)', obrazac: Object.freeze([6, -1, 0.5, -1]) }),
  DASHED: Object.freeze({ opis: 'Dashed __ __ __ __', sr: 'Crtkana (duže crte)', obrazac: Object.freeze([6, -1.5]) }),
});
/** Boje AutoCAD-a (ACI 1-8) i kako izgledaju na tamnom platnu (7 je bela na tamnoj pozadini). */
const BOJE = Object.freeze({ 1: ['Red', '#ff6b6b'], 2: ['Yellow', '#ffd166'], 3: ['Green', '#7fd1a0'], 4: ['Cyan', '#7fd1d8'], 5: ['Blue', '#7fa6ff'], 6: ['Magenta', '#e08aff'], 7: ['White', '#e6e9ee'], 8: ['Gray', '#9aa3b2'] });
const DEBLJINE = Object.freeze([13, 18, 25, 35, 50, 70]);   // stoti delovi mm, kao lista Lineweight

/** Zasticeni slojevi: vezbe (ocenjuju se) i napomena (Studio ih sam bira). Boje i debljine kao u predaji (cadpack SLOJEVI). */
const OSNOVNI = Object.freeze({
  VIDLJIVE: Object.freeze({ name: 'VIDLJIVE', color: 7, linetype: 'CONTINUOUS', lineweight: 50, vezba: true, sr: 'Vidljive' }),
  NEVIDLJIVE: Object.freeze({ name: 'NEVIDLJIVE', color: 8, linetype: 'HIDDEN', lineweight: 25, vezba: true, sr: 'Nevidljive' }),
  OSE: Object.freeze({ name: 'OSE', color: 1, linetype: 'CENTER', lineweight: 18, vezba: true, sr: 'Ose' }),
  KOTE: Object.freeze({ name: 'KOTE', color: 3, linetype: 'CONTINUOUS', lineweight: 18, sr: 'Kote' }),
  TEKST: Object.freeze({ name: 'TEKST', color: 7, linetype: 'CONTINUOUS', lineweight: 25, sr: 'Tekst' }),
  SRAFURA: Object.freeze({ name: 'SRAFURA', color: 8, linetype: 'CONTINUOUS', lineweight: 18, sr: 'Šrafura' }),
});

const prazno = () => ({ korisnicki: {}, stanje: {}, osnovni: {} });
/** F98: dozvoljena svojstva za osnovni sloj (boja, tip, debljina); ostalo se odbacuje. */
function svojstvaOsnovnog(d) {
  const o = {};
  if (d && BOJE[d.color]) o.color = +d.color;
  if (d && TIPOVI[d.linetype]) o.linetype = d.linetype;
  if (d && DEBLJINE.includes(d.lineweight)) o.lineweight = d.lineweight;
  return o;
}
/** Ispravno stanje slojeva iz sacuvanog crteza (stari crtez nema polje: prazno). */
function procitaj(x) {
  const o = prazno();
  if (!x || typeof x !== 'object') return o;
  for (const [k, d] of Object.entries(x.korisnicki || {})) {
    if (!d || OSNOVNI[k] || !ispravnoIme(k)) continue;
    o.korisnicki[k] = { name: k, color: BOJE[d.color] ? +d.color : 7, linetype: TIPOVI[d.linetype] ? d.linetype : 'CONTINUOUS', lineweight: DEBLJINE.includes(d.lineweight) ? d.lineweight : 25 };
  }
  for (const [k, d] of Object.entries(x.stanje || {})) if (d && (OSNOVNI[k] || o.korisnicki[k])) o.stanje[k] = { on: d.on !== false, lock: !!d.lock };
  for (const [k, d] of Object.entries(x.osnovni || {})) { const v = OSNOVNI[k] && svojstvaOsnovnog(d); if (v && Object.keys(v).length) o.osnovni[k] = v; }
  return o;
}
const sl = (S) => { if (!(S.slojevi && S.slojevi.korisnicki)) S.slojevi = prazno(); if (!S.slojevi.osnovni) S.slojevi.osnovni = {}; return S.slojevi; };

/** Ime sloja kao u AutoCAD-u: do 255 znakova, bez < > / \ " : ; ? * | , = `. Studio ga cuva velikim slovima. */
const ZABRANJENO = /[<>/\\":;?*|,=`]/;
function ispravnoIme(ime) { const t = String(ime || '').trim(); return !!t && t.length <= 64 && !ZABRANJENO.test(t); }
const kljucImena = (ime) => String(ime || '').trim().toUpperCase();

/** Definicija sloja (osnovni, sopstveni ili nepoznat: beo, pun) sa stanjem on/lock. */
function sloj(S, ime) {
  const s = sl(S), d = OSNOVNI[ime] || s.korisnicki[ime] || { name: ime, color: 7, linetype: 'CONTINUOUS', lineweight: 25 };
  const st = s.stanje[ime] || {}, iz = OSNOVNI[ime] && s.osnovni[ime];
  // F98: osnovni sloj sa izmenjenom bojom, tipom ili debljinom (pun CAD) i dalje je zasticen od brisanja i preimenovanja
  return { ...d, ...(iz || {}), on: st.on !== false, lock: !!st.lock, zasticen: !!OSNOVNI[ime], izmenjen: !!(iz && Object.keys(iz).length) };
}
/** Svi slojevi za Layer Manager: slojevi vezbe, napomena, pa sopstveni po imenu. */
function svi(S) {
  return [...Object.keys(OSNOVNI), ...Object.keys(sl(S).korisnicki).sort()].map((ime) => sloj(S, ime));
}
const vidljiv = (S, ime) => sloj(S, ime).on;
const zakljucan = (S, ime) => sloj(S, ime).lock;

/** Nov sopstveni sloj. Vraca { sloj } ili { greska }. */
function novi(S, ime, d) {
  const k = kljucImena(ime);
  if (!ispravnoIme(k)) return { greska: 'Ime sloja ne sme biti prazno ni imati znakove < > / \\ " : ; ? * | , = `.' };
  if (OSNOVNI[k] || sl(S).korisnicki[k]) return { greska: `Sloj ${k} već postoji.` };
  const o = d || {};
  sl(S).korisnicki[k] = { name: k, color: BOJE[o.color] ? +o.color : 7, linetype: TIPOVI[o.linetype] ? o.linetype : 'CONTINUOUS', lineweight: DEBLJINE.includes(o.lineweight) ? o.lineweight : 25 };
  return { sloj: sloj(S, k) };
}
/**
 * Izmena sopstvenog sloja (boja, tip linije, debljina) ili stanja bilo kog sloja (on, lock). Vraca { sloj } ili { greska }.
 * F98: uz opc.osnovniUredivi (pun CAD, slobodan crtez bez predaje i ocene) menjaju se i boja, tip i debljina osnovnog sloja.
 */
function izmeni(S, ime, d, opc) {
  const s = sl(S);
  if (!OSNOVNI[ime] && !s.korisnicki[ime]) return { greska: `Nema sloja ${ime}.` };
  const svojstva = ['color', 'linetype', 'lineweight'].filter((x) => d[x] != null);
  if (svojstva.length && OSNOVNI[ime] && !(opc && opc.osnovniUredivi)) return { greska: `${ime} je sloj vežbe: boja i tip linije su zadati (po njima se ocenjuje). Napravi svoj sloj (Novi).` };
  if (svojstva.length && OSNOVNI[ime]) {
    const v = svojstvaOsnovnog(d);
    if (Object.keys(v).length !== svojstva.length) return { greska: 'Nepoznata boja, tip linije ili debljina.' };
    const n = { ...(s.osnovni[ime] || {}), ...v };
    for (const x of Object.keys(n)) if (n[x] === OSNOVNI[ime][x]) delete n[x];   // vraceno na zadato: bez izmene
    if (Object.keys(n).length) s.osnovni[ime] = n; else delete s.osnovni[ime];
    d = { on: d.on, lock: d.lock };
  }
  if (d.color != null) { if (!BOJE[d.color]) return { greska: 'Boja je broj 1 do 8 (ACI).' }; s.korisnicki[ime].color = +d.color; }
  if (d.linetype != null) { if (!TIPOVI[d.linetype]) return { greska: `Nepoznat tip linije ${d.linetype}.` }; s.korisnicki[ime].linetype = d.linetype; }
  if (d.lineweight != null) { if (!DEBLJINE.includes(d.lineweight)) return { greska: 'Nepoznata debljina.' }; s.korisnicki[ime].lineweight = d.lineweight; }
  if (d.on != null || d.lock != null) {
    const st = { ...(s.stanje[ime] || { on: true, lock: false }) };
    if (d.on != null) st.on = !!d.on;
    if (d.lock != null) st.lock = !!d.lock;
    if (st.on && !st.lock) delete s.stanje[ime]; else s.stanje[ime] = st;
  }
  return { sloj: sloj(S, ime) };
}
/**
 * F91: da li se sloj sme obrisati (Layer Properties > Delete i LAYDEL u AutoCAD-u). Ne briše se: sloj vežbe i
 * napomena (VIDLJIVE, NEVIDLJIVE, OSE, KOTE, TEKST, SRAFURA: po njima Studio ocenjuje i bira sloj), tekući sloj, sloj
 * koji ne postoji, zaključan sloj sa objektima. Sloj sa objektima se briše samo uz saObjektima (LAYDEL: briše i objekte).
 * Vraca { ok: true, ids } (ids = objekti sloja) ili { greska, kod, objekata? }; S i ent se ne menjaju.
 */
function proveriBrisanje(S, ime, ent, opc) {
  const o = opc || {};
  if (OSNOVNI[ime]) return { kod: 'ZASTICEN', greska: `${ime} je sloj ${OSNOVNI[ime].vezba ? 'vežbe' : 'napomena'} i ne briše se (Layer 0 i slojevi koje Studio sam koristi se ne brišu, kao u AutoCAD-u).` };
  if (!sl(S).korisnicki[ime]) return { kod: 'NEMA', greska: `Nema sloja ${ime}.` };
  if (S.sloj === ime) return { kod: 'TEKUCI', greska: `${ime} je tekući sloj (Current): prvo izaberi drugi sloj kao tekući.` };
  const ids = (ent || []).filter((e) => e && e.layer === ime).map((e) => e.id);
  if (ids.length && sl(S).stanje[ime] && sl(S).stanje[ime].lock) return { kod: 'ZAKLJUCAN', greska: `Sloj ${ime} je zaključan (Lock) i ima objekata: ${ids.length}. Otključaj ga, pa ga obriši.`, objekata: ids.length };
  if (ids.length && !o.saObjektima) return { kod: 'IMA_OBJEKATA', greska: `Na sloju ${ime} ima objekata: ${ids.length}. Prebaci ih ili obriši, pa obriši sloj.`, objekata: ids.length };
  return { ok: true, ids };
}
/** Brisanje sopstvenog sloja (kao PURGE/Delete Layer u AutoCAD-u); uz saObjektima i objekata sloja (LAYDEL): ids ih navodi, brise ih pozivalac. */
function obrisi(S, ime, ent, opc) {
  const p = proveriBrisanje(S, ime, ent, opc);
  if (!p.ok) return p;
  delete sl(S).korisnicki[ime]; delete sl(S).stanje[ime];
  return p;
}

/** Sloj vezbe po kome se objekat sa sopstvenog sloja ocenjuje (tip linije sloja, kao predaja/acad.js). */
function slojZaOcenu(S, ime) {
  if (OSNOVNI[ime]) return ime;
  const lt = sloj(S, ime).linetype;
  return lt === 'HIDDEN' || lt === 'DASHED' ? 'NEVIDLJIVE' : lt === 'CENTER' ? 'OSE' : 'VIDLJIVE';
}
/** Polilinije razlozene na linije (stampa, DXF, ocena: R12 nema LWPOLYLINE, a ocena gleda linije). */
const razlozi = (ent) => (ent || []).flatMap((e) => (e && e.type === 'LWPOLYLINE' ? CMD.razloziPoliliniju(e).map((l, i) => ({ ...l, id: `${e.id}.${i + 1}` })) : [e]));
/** Crtez za ocenu i predaju: polilinije razlozene, sopstveni slojevi svedeni na sloj vezbe po tipu linije. */
function zaOcenu(S, ent) {
  return razlozi(ent).map((e) => (e && ['LINE', 'CIRCLE', 'ARC'].includes(e.type) && !OSNOVNI[e.layer] && e.layer ? { ...e, layer: slojZaOcenu(S, e.layer) } : e));
}
/** Definicije sopstvenih slojeva za DXF (ime -> {name, color, linetype, lineweight}); F98: i izmenjeni osnovni slojevi. */
const zaDxf = (S) => Object.fromEntries([
  ...Object.entries(sl(S).korisnicki).map(([k, d]) => [k, { ...d }]),
  ...Object.keys(sl(S).osnovni).map((k) => { const x = sloj(S, k); return [k, { name: k, color: x.color, linetype: x.linetype, lineweight: x.lineweight }]; }),
]);
/** F98: izgled osnovnih slojeva na listu Štampe kad su izmenjeni (ime -> { linetype, lineweight }). */
const zaStampu = (S) => Object.fromEntries(Object.keys(sl(S).osnovni).map((k) => { const x = sloj(S, k); return [k, { linetype: x.linetype, lineweight: x.lineweight }]; }));

/** LTSCALE: zadat broj ili razmera napomena crteza (crtez u cm: 10, kao sto se u AutoCAD-u postavlja za 1:100). */
const ltscale = (S, razmeraNapomena) => (Number.isFinite(S.ltscale) && S.ltscale > 0 ? S.ltscale : razmeraNapomena || 1);

/**
 * Crtice za platno (px) za tip linije: obrazac (mm) x LTSCALE x px po mm; tacka (0) je kratka crta. Kad je ceo
 * obrazac kraci od 4 px, linija se crta puna (kao AutoCAD kad je obrazac pregust za prikaz). [] = puna linija.
 */
function crticePx(tip, lts, pxPoMm) {
  const t = TIPOVI[tip];
  if (!t || !t.obrazac.length) return [];
  const k = lts * pxPoMm, duz = t.obrazac.reduce((z, x) => z + Math.abs(x), 0) * k;
  if (!(duz >= 4)) return [];
  return t.obrazac.map((x) => Math.max(Math.abs(x) * k, x === 0 || Math.abs(x) * k < 1.2 ? 1.2 : 0));
}

module.exports = { TIPOVI, BOJE, DEBLJINE, OSNOVNI, prazno, procitaj, ispravnoIme, kljucImena, sloj, svi, vidljiv, zakljucan, novi, izmeni, proveriBrisanje, obrisi, slojZaOcenu, razlozi, zaOcenu, zaDxf, zaStampu, ltscale, crticePx };
