'use strict';
/**
 * cad-lab / studio / unos.js
 * Parser koordinata komandne linije u AutoCAD stilu (cist, bez DOM-a — testira se u Node-u).
 * Imena komandi i alijasi su u studio/komande.js.
 *   "x,y"     apsolutno
 *   "@dx,dy"  relativno od poslednje tacke
 *   "@d<ug"   polarno relativno (ugao u stepenima, CCW od +x)
 *   "d<ug"    polarno apsolutno od (0,0)
 *   "d"       direktna duzina u smeru kursora (sa ORTHO zakljucan na osu)
 */

// razmaci se uklanjaju pre parsiranja; broj: 12, -3.5, .5
const reXY = /^(@)?([-+]?(?:[0-9]+[.]?[0-9]*|[.][0-9]+))[,;]([-+]?(?:[0-9]+[.]?[0-9]*|[.][0-9]+))$/;
const rePol = /^(@)?([-+]?(?:[0-9]+[.]?[0-9]*|[.][0-9]+))<([-+]?(?:[0-9]+[.]?[0-9]*|[.][0-9]+))$/;
const reD = /^([-+]?(?:[0-9]+[.]?[0-9]*|[.][0-9]+))$/;

/** Ortho: smer kursora zaokruzen na najblizu osu. */
function orthoTacka(od, kursor) {
  const dx = kursor.x - od.x, dy = kursor.y - od.y;
  return Math.abs(dx) >= Math.abs(dy) ? { x: kursor.x, y: od.y } : { x: od.x, y: kursor.y };
}

/**
 * tekst -> {x,y} ili null.
 * ctx: { poslednja: {x,y}|null, kursor: {x,y}|null, ortho: bool }
 */
function tacka(tekst, ctx = {}) {
  const s = String(tekst || '').trim().replace(/\s+/g, '');
  if (!s) return null;
  const P = ctx.poslednja || null;
  let m = reXY.exec(s);
  if (m) {
    const x = +m[2], y = +m[3];
    if (m[1]) return P ? { x: P.x + x, y: P.y + y } : null;
    return { x, y };
  }
  m = rePol.exec(s);
  if (m) {
    const d = +m[2], a = (+m[3] * Math.PI) / 180;
    const o = m[1] ? P : { x: 0, y: 0 };
    if (!o) return null;
    return { x: o.x + d * Math.cos(a), y: o.y + d * Math.sin(a) };
  }
  m = reD.exec(s);
  if (m && P && ctx.kursor) {
    const d = +m[1];
    const k = ctx.ortho ? orthoTacka(P, ctx.kursor) : ctx.kursor;
    const vx = k.x - P.x, vy = k.y - P.y, L = Math.hypot(vx, vy);
    if (L < 1e-9) return null;
    return { x: P.x + (vx / L) * d, y: P.y + (vy / L) * d };
  }
  return null;
}

/** Broj (npr. rastojanje za OFFSET) ili null. */
function broj(tekst) {
  const m = reD.exec(String(tekst || '').trim().replace(/\s+/g, ''));
  return m ? +m[1] : null;
}

/** Zaokruzivanje na preciznost crteza (izbegava 49.99999999). */
const zaokruzi = (p, dec = 6) => ({ x: +p.x.toFixed(dec), y: +p.y.toFixed(dec) });

module.exports = { tacka, broj, orthoTacka, zaokruzi };
