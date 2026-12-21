'use strict';
/**
 * cad-lab / studio / mere.js
 * Dinamicki unos mera na platnu (kao Dynamic Input, F12, u AutoCAD-u). Cist racun, bez DOM-a — testira se u Node-u.
 * Komanda u koraku koji prima meru daje opis (studio/komande.js, mere(k)):
 *   { vrsta: 'polarno',     od }           duzina + ugao od oslonca       (LINE, MOVE, COPY)
 *   { vrsta: 'pravougaono', od }           sirina + visina od prvog ugla  (RECTANG)
 *   { vrsta: 'krug',        od, precnik }  poluprecnik ili precnik        (CIRCLE)
 * Polja nose dve vrednosti, a i b (b ne postoji za krug). Otkucana vrednost je "zakljucana": tacka se racuna iz nje,
 * a ono sto nije otkucano uzima se od kursora. Dobijena tacka ide istim putem kao klik (motor.tacka), pa se
 * crtanje, dnevnik i ocena ne razlikuju od kliknutog crteza.
 */

const DOC = require('../core/doc');

const STEPEN = Math.PI / 180;
/** Kursor blizi osloncu od ovoga ne daje smer: posle dodira kursor stoji na samoj tacki, a razlika je samo sum zaokruzivanja. */
const BEZ_SMERA = 1e-4;
const POLJA = {
  polarno: [{ natpis: 'Dužina', kratko: 'D' }, { natpis: 'Ugao', kratko: '∠', sufiks: '°' }],
  pravougaono: [{ natpis: 'Širina', kratko: 'Š' }, { natpis: 'Visina', kratko: 'V' }],
  krug: [{ natpis: 'Poluprečnik', kratko: 'R' }],
  luk: [{ natpis: 'Poluprečnik', kratko: 'R' }, { natpis: 'Ugao luka', kratko: '∠', sufiks: '°' }],
  odmak: [{ natpis: 'Rastojanje kotne linije od objekta', kratko: '↔' }],   // F86: DIMLINEAR, DIMALIGNED
  precnik: [{ natpis: 'Prečnik', kratko: 'Ø' }],
};
/** Strelice smera na tabli (telefon): ugao u stepenima, suprotno od kazaljke, od +x. */
const SMEROVI = [{ ime: 'levo', znak: '←', ugao: 180 }, { ime: 'gore', znak: '↑', ugao: 90 }, { ime: 'dole', znak: '↓', ugao: 270 }, { ime: 'desno', znak: '→', ugao: 0 }];

/** Polja za opis koraka. */
function polja(o) { return o ? POLJA[o.vrsta === 'krug' && o.precnik ? 'precnik' : o.vrsta] || null : null; }

/** Otkucan broj: decimalna tacka ili zarez (tastatura telefona daje zarez), razmaci se ne racunaju. Inace null. */
function broj(tekst) {
  const s = String(tekst == null ? '' : tekst).trim().replace(/\s+/g, '').replace(',', '.');
  if (!/^[-+]?(?:[0-9]+[.]?[0-9]*|[.][0-9]+)$/.test(s)) return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

/** Broj za prikaz u polju: najvise dve decimale, bez nula na kraju. */
function prikaz(x) {
  if (x == null || !Number.isFinite(x)) return '';
  const s = (Math.round(x * 100) / 100).toFixed(2).replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
}

/** Ugao od a do b u stepenima, 0–360, suprotno od kazaljke. */
function ugao(a, b) {
  const u = Math.atan2(b.y - a.y, b.x - a.x) / STEPEN;
  return u < 0 ? u + 360 : u;
}

/** Zive mere za kursor: ono sto bi polja pisala da se sada klikne. */
function izKursora(o, kursor) {
  if (!o || !kursor) return null;
  const dx = kursor.x - o.od.x, dy = kursor.y - o.od.y, d = Math.hypot(dx, dy);
  if (o.vrsta === 'polarno') return { a: d, b: d < 1e-9 ? 0 : ugao(o.od, kursor) };
  if (o.vrsta === 'pravougaono') return { a: Math.abs(dx), b: Math.abs(dy) };
  if (o.vrsta === 'krug') return { a: o.precnik ? 2 * d : d, b: null };
  if (o.vrsta === 'luk') {
    if (kursor._luk) return { a: kursor._luk.r, b: (DOC.arcSweep(kursor._luk) / STEPEN) };
    return { a: d > 1e-9 ? d / 2 : 0, b: d > 1e-9 ? 180 : 0 };
  }
  if (o.vrsta === 'odmak') { const os = o.osnova(kursor); return os ? { a: Math.abs((kursor.x - os.p.x) * os.n.x + (kursor.y - os.p.y) * os.n.y), b: null } : null; }
  return null;
}

/**
 * Tacka iz zakljucanih mera i kursora. z = { a, b } (null = nije otkucano). Vraca {x,y} ili null kad mera
 * ne odredjuje tacku (duzina bez smera, nula, krug bez mere).
 */
function tacka(o, kursor, z) {
  const r = rezultat(o, kursor, z);
  return r && r.p ? r.p : null;
}

/**
 * Puni ishod dinamickog unosa: { p, luk?, gotovo?, greska?, treba? }.
 * Omogucava i luk sa zakljucanim poluprecnikom i/ili uglom luka kao u Mobi CAD-u.
 */
function rezultat(o, kursor, z) {
  if (!o) return { greska: 'Nema koraka.' };
  const a = z && z.a != null ? z.a : null, b = z && z.b != null ? z.b : null;
  const od = o.od;
  if (o.vrsta === 'luk') {
    if (a == null && b == null) return kursor ? { p: { x: kursor.x, y: kursor.y }, gotovo: false } : { treba: 'kraj' };
    if (a != null && !(a > 0)) return { greska: 'Poluprečnik mora biti veći od 0.' };
    if (b != null && (Math.abs(b) < 1e-9 || Math.abs(b) >= 360)) return { greska: 'Ugao luka je između 0 i 360°.' };
    const ccw = b == null || b > 0, T1 = b == null ? null : Math.abs(b) * STEPEN;
    const vx = kursor ? kursor.x - od.x : 0, vy = kursor ? kursor.y - od.y : 0, c = Math.hypot(vx, vy);
    if (a != null && T1 != null) {
      const s = c > BEZ_SMERA ? { x: vx / c, y: vy / c } : { x: 1, y: 0 };
      const tetiva = 2 * a * Math.sin(T1 / 2);
      const E = { x: od.x + s.x * tetiva, y: od.y + s.y * tetiva };
      const luk = DOC.lukSE(od, E, a, T1, ccw);
      return luk ? { p: E, luk, gotovo: true } : { greska: 'Luk nije određen.' };
    }
    if (c <= BEZ_SMERA) return { treba: 'kraj' };
    if (a != null) {
      if (c > 2 * a + 1e-9) return { greska: `Poluprečnik ${prikaz(a)} je manji od pola tetive (${prikaz(c / 2)}): kraj je predaleko.` };
      const luk = DOC.lukSE(od, kursor, a, 2 * Math.asin(Math.min(1, c / (2 * a))), true);
      return luk ? { p: { x: kursor.x, y: kursor.y }, luk, gotovo: false } : { greska: 'Luk nije određen.' };
    }
    const r = c / (2 * Math.sin(T1 / 2));
    const luk = DOC.lukSE(od, kursor, r, T1, ccw);
    return luk ? { p: { x: kursor.x, y: kursor.y }, luk, gotovo: false } : { greska: 'Luk nije određen.' };
  }
  if (o.vrsta === 'polarno') {
    if (a != null && b != null) return a === 0 ? { greska: 'Dužina ne može biti 0.' } : { p: { x: od.x + a * Math.cos(b * STEPEN), y: od.y + a * Math.sin(b * STEPEN) }, gotovo: true };
    if (!kursor) return { treba: a != null ? 'smer' : 'duzina' };
    const vx = kursor.x - od.x, vy = kursor.y - od.y, L = Math.hypot(vx, vy);
    if (a != null) {
      if (a === 0) return { greska: 'Dužina ne može biti 0.' };
      if (L < BEZ_SMERA) return { treba: 'smer' };
      return { p: { x: od.x + (vx / L) * a, y: od.y + (vy / L) * a }, gotovo: false };
    }
    if (b != null) {
      const cx = Math.cos(b * STEPEN), cy = Math.sin(b * STEPEN), d = vx * cx + vy * cy;
      if (d < BEZ_SMERA) return { treba: 'duzina' };
      return { p: { x: od.x + d * cx, y: od.y + d * cy }, gotovo: false };
    }
    return { p: { x: kursor.x, y: kursor.y }, gotovo: false };
  }
  if (o.vrsta === 'pravougaono') {
    const sx = kursor && kursor.x < od.x - BEZ_SMERA ? -1 : 1, sy = kursor && kursor.y < od.y - BEZ_SMERA ? -1 : 1;
    if (a === 0 || b === 0) return { greska: 'Širina i visina ne mogu biti 0.' };
    if (a == null && b == null) return kursor ? { p: { x: kursor.x, y: kursor.y }, gotovo: false } : { treba: 'tacka' };
    if ((a == null || b == null) && !kursor) return { treba: 'tacka' };
    const x = a == null ? kursor.x : od.x + (a < 0 ? a : sx * a), y = b == null ? kursor.y : od.y + (b < 0 ? b : sy * b);
    if (Math.abs(x - od.x) < BEZ_SMERA || Math.abs(y - od.y) < BEZ_SMERA) return { greska: 'Širina i visina ne mogu biti 0.' };
    return { p: { x, y }, gotovo: a != null && b != null };
  }
  if (o.vrsta === 'odmak') {
    if (a == null) return kursor ? { p: { x: kursor.x, y: kursor.y }, gotovo: false } : { treba: 'odmak' };
    const os = o.osnova(kursor);
    if (!os || !(a > 0)) return { greska: 'Rastojanje mora biti veće od 0.' };
    return { p: { x: os.p.x + os.n.x * a, y: os.p.y + os.n.y * a }, gotovo: true };
  }
  if (o.vrsta === 'krug') {
    if (a == null) return kursor ? { p: { x: kursor.x, y: kursor.y }, gotovo: false } : { treba: 'r' };
    if (!(a > 0)) return { greska: (o.precnik ? 'Prečnik' : 'Poluprečnik') + ' mora biti veći od 0.' };
    return { p: { x: od.x + a, y: od.y }, gotovo: true };
  }
  return { greska: 'Nepoznata vrsta mere.' };
}

/** Poruka kad mera jos ne odredjuje tacku (naDodir: nema kursora, smer daju strelice). */
function staFali(o, z, naDodir) {
  const a = z && z.a != null ? z.a : null, b = z && z.b != null ? z.b : null;
  if (!o) return '';
  if (o.vrsta === 'polarno') {
    if (a === 0) return 'Dužina ne može biti 0.';
    if (a == null) return naDodir ? 'Upiši dužinu, pa dodirni strelicu smera.' : 'Upiši dužinu.';
    return naDodir ? 'Izaberi smer strelicom ili upiši ugao.' : 'Pomeri kursor u željenom smeru ili upiši ugao (Tab).';
  }
  if (o.vrsta === 'pravougaono') {
    if (a === 0 || b === 0) return 'Širina i visina ne mogu biti 0.';
    return 'Upiši širinu i visinu.';
  }
  if (o.vrsta === 'luk') {
    if (a === 0) return 'Poluprečnik mora biti veći od 0.';
    if (b === 0) return 'Ugao luka mora biti različit od 0.';
    return 'Pokaži kraj luka prstom ili upiši poluprečnik i ugao luka.';
  }
  if (o.vrsta === 'odmak') return 'Upiši rastojanje kotne linije od objekta, npr. 10.';
  return o.precnik ? 'Upiši prečnik veći od 0.' : 'Upiši poluprečnik veći od 0.';
}

module.exports = { POLJA, SMEROVI, polja, broj, prikaz, ugao, izKursora, tacka, rezultat, staFali };
