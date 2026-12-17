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

const STEPEN = Math.PI / 180;
/** Kursor blizi osloncu od ovoga ne daje smer: posle dodira kursor stoji na samoj tacki, a razlika je samo sum zaokruzivanja. */
const BEZ_SMERA = 1e-4;
const POLJA = {
  polarno: [{ natpis: 'Dužina', kratko: 'D' }, { natpis: 'Ugao', kratko: '∠', sufiks: '°' }],
  pravougaono: [{ natpis: 'Širina', kratko: 'Š' }, { natpis: 'Visina', kratko: 'V' }],
  krug: [{ natpis: 'Poluprečnik', kratko: 'R' }],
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
  if (o.vrsta === 'odmak') { const os = o.osnova(kursor); return os ? { a: Math.abs((kursor.x - os.p.x) * os.n.x + (kursor.y - os.p.y) * os.n.y), b: null } : null; }
  return null;
}

/**
 * Tacka iz zakljucanih mera i kursora. z = { a, b } (null = nije otkucano). Vraca {x,y} ili null kad mera
 * ne odredjuje tacku (duzina bez smera, nula, krug bez mere).
 */
function tacka(o, kursor, z) {
  if (!o) return null;
  const a = z && z.a != null ? z.a : null, b = z && z.b != null ? z.b : null;
  const od = o.od;
  if (o.vrsta === 'polarno') {
    if (a != null && b != null) return a === 0 ? null : { x: od.x + a * Math.cos(b * STEPEN), y: od.y + a * Math.sin(b * STEPEN) };
    if (!kursor) return null;
    const vx = kursor.x - od.x, vy = kursor.y - od.y, L = Math.hypot(vx, vy);
    if (a != null) {   // duzina otkucana, smer daje kursor
      if (a === 0 || L < BEZ_SMERA) return null;
      return { x: od.x + (vx / L) * a, y: od.y + (vy / L) * a };
    }
    if (b != null) {   // ugao otkucan, duzinu daje kursor (projekcija na zrak)
      const cx = Math.cos(b * STEPEN), cy = Math.sin(b * STEPEN), d = vx * cx + vy * cy;
      if (d < BEZ_SMERA) return null;
      return { x: od.x + d * cx, y: od.y + d * cy };
    }
    return { x: kursor.x, y: kursor.y };
  }
  if (o.vrsta === 'pravougaono') {
    // pozitivna mera ide na stranu kursora (bez kursora: desno i gore); negativna uvek levo, odnosno dole
    const sx = kursor && kursor.x < od.x - BEZ_SMERA ? -1 : 1, sy = kursor && kursor.y < od.y - BEZ_SMERA ? -1 : 1;
    if (a === 0 || b === 0) return null;
    if (a == null && b == null) return kursor ? { x: kursor.x, y: kursor.y } : null;
    if ((a == null || b == null) && !kursor) return null;
    const x = a == null ? kursor.x : od.x + (a < 0 ? a : sx * a), y = b == null ? kursor.y : od.y + (b < 0 ? b : sy * b);
    if (Math.abs(x - od.x) < BEZ_SMERA || Math.abs(y - od.y) < BEZ_SMERA) return null;
    return { x, y };
  }
  if (o.vrsta === 'odmak') {   // F86: kotna linija na otkucanom rastojanju od objekta, na strani kursora
    if (a == null) return kursor ? { x: kursor.x, y: kursor.y } : null;
    const os = o.osnova(kursor);
    if (!os || !(a > 0)) return null;
    return { x: os.p.x + os.n.x * a, y: os.p.y + os.n.y * a };
  }
  if (o.vrsta === 'krug') {
    if (a == null) return kursor ? { x: kursor.x, y: kursor.y } : null;
    if (!(a > 0)) return null;
    return { x: od.x + a, y: od.y };   // rastojanje od centra = otkucana mera; komanda sama deli precnik sa 2
  }
  return null;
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
  if (o.vrsta === 'odmak') return 'Upiši rastojanje kotne linije od objekta, npr. 10.';
  return o.precnik ? 'Upiši prečnik veći od 0.' : 'Upiši poluprečnik veći od 0.';
}

module.exports = { POLJA, SMEROVI, polja, broj, prikaz, ugao, izKursora, tacka, staFali };
