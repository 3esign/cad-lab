'use strict';
/**
 * cadlab / core / geom.js
 * Cista 2D geometrija za WebCAD jezgro. Bez zavisnosti.
 * Sve koordinate u "drawing units" (AutoCAD: 1 jedinica = 1 mm u modelu 1:1).
 */

/**
 * Tolerancije na jednom mestu (sve duzine u mm, uglovi u radijanima).
 *   nula   — numericka nula: determinanta, kvadrat duzine
 *   param  — parametar t na duzi i ugao; EPS je isto sto i param
 *   tacka  — dve tacke ili tacka i duz se smatraju poklopljenim
 * Ocenjivac (katalog/grader.js) ima svoju toleranciju crteza od 0,05 mm.
 */
const TOL = Object.freeze({ nula: 1e-12, param: 1e-9, tacka: 1e-7 });
const EPS = TOL.param;

const V = {
  add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y }),
  sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y }),
  mul: (a, k) => ({ x: a.x * k, y: a.y * k }),
  dot: (a, b) => a.x * b.x + a.y * b.y,
  cross: (a, b) => a.x * b.y - a.y * b.x,
  len: (a) => Math.hypot(a.x, a.y),
  len2: (a) => a.x * a.x + a.y * a.y,
  dist: (a, b) => Math.hypot(a.x - b.x, a.y - b.y),
  dist2: (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2,
  neg: (a) => ({ x: -a.x, y: -a.y }),
  perp: (a) => ({ x: -a.y, y: a.x }),          // rotacija +90 (CCW)
  norm: (a) => {
    const l = Math.hypot(a.x, a.y);
    return l < EPS ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
  },
  rot: (p, ang, o = { x: 0, y: 0 }) => {
    const c = Math.cos(ang), s = Math.sin(ang);
    const dx = p.x - o.x, dy = p.y - o.y;
    return { x: o.x + dx * c - dy * s, y: o.y + dx * s + dy * c };
  },
  eq: (a, b, tol = TOL.param) => Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol,
};

const deg = (r) => (r * 180) / Math.PI;
const rad = (d) => (d * Math.PI) / 180;
const normAngle = (a) => {
  let r = a % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r;
};
/** Potpisani ugao u radijanima (-pi, pi] izmedju vektora a i b. */
const signedAngle = (a, b) => {
  const ang = Math.atan2(V.cross(a, b), V.dot(a, b));
  return ang === -Math.PI ? Math.PI : ang;
};

/* ------------------------------------------- tacka i duz: jedna projekcija */

/** Parametar t projekcije tacke p na pravu a-b (t=0 u a, t=1 u b); 0 za duz nulte duzine. */
function parametarNaDuzi(p, a, b) {
  const ab = V.sub(b, a);
  const l2 = V.len2(ab);
  return l2 < TOL.nula ? 0 : V.dot(V.sub(p, a), ab) / l2;
}
const tackaNaDuzi = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Najbliza tacka duzi a-b (ogranicena krajevima): {x, y, t}. */
function najblizaNaDuzi(p, a, b) {
  const t = Math.max(0, Math.min(1, parametarNaDuzi(p, a, b)));
  return { ...tackaNaDuzi(a, b, t), t };
}

/** Projekcija tacke p na (beskonacnu) pravu a-b: {point, t, dist}. */
function projectOnLine(p, a, b) {
  const t = parametarNaDuzi(p, a, b);
  const point = tackaNaDuzi(a, b, t);
  return { point, t, dist: V.dist(p, point) };
}

/** Da li tacka p lezi na duzi a-b (ukljucujuci krajeve). */
function pointInSegment(p, a, b, tol = TOL.tacka) {
  const t = parametarNaDuzi(p, a, b);
  if (t < -TOL.param || t > 1 + TOL.param) return false;
  return V.dist(tackaNaDuzi(a, b, t), p) <= tol;
}

/** Presek dve prave (beskonacne). Vraca null ako su paralelne. */
function lineLineIntersect(a1, a2, b1, b2, tol = TOL.param) {
  const r = V.sub(a2, a1);
  const s = V.sub(b2, b1);
  const den = V.cross(r, s);
  if (Math.abs(den) < tol) return null;
  const qp = V.sub(b1, a1);
  const t = V.cross(qp, s) / den;
  const u = V.cross(qp, r) / den;
  return { t, u, point: { x: a1.x + r.x * t, y: a1.y + r.y * t } };
}

/** Presek duzi a1-a2 i b1-b2 (parametarsko t,u u [0,1]). */
function segSegIntersect(a1, a2, b1, b2) {
  const r = V.sub(a2, a1);
  const s = V.sub(b2, b1);
  const den = V.cross(r, s);
  if (Math.abs(den) < TOL.nula) return null;
  const qp = V.sub(b1, a1);
  const t = V.cross(qp, s) / den;
  const u = V.cross(qp, r) / den;
  const van = (x) => x < -TOL.param || x > 1 + TOL.param;
  if (van(t) || van(u)) return null;
  return { t, u, point: { x: a1.x + r.x * t, y: a1.y + r.y * t } };
}

/** Presek prave i kruga -> nula, jedna ili dve tacke. */
function lineCircleIntersect(a, b, c, r) {
  if (V.dist2(a, b) < TOL.nula) return [];   // duz nulte duzine nema pravac
  const d = V.norm(V.sub(b, a));
  const f = V.sub(a, c);
  const A = V.dot(d, d);
  const B = 2 * V.dot(f, d);
  const C = V.dot(f, f) - r * r;
  const disc = B * B - 4 * A * C;
  if (disc < 0) return [];
  if (Math.abs(disc) < TOL.nula) {
    const t = -B / (2 * A);
    return [{ x: a.x + d.x * t, y: a.y + d.y * t, t }];
  }
  const sq = Math.sqrt(disc);
  const t1 = (-B + sq) / (2 * A);
  const t2 = (-B - sq) / (2 * A);
  const mk = (t) => ({ x: a.x + d.x * t, y: a.y + d.y * t, t });
  return [mk(t1), mk(t2)];
}

/** Presek dva kruga -> nula, jedna ili dve tacke. */
function circleCircleIntersect(c1, r1, c2, r2) {
  const d = V.dist(c1, c2);
  if (d < EPS || d > r1 + r2 + EPS) return [];
  if (d < Math.abs(r1 - r2) - EPS) return [];
  if (Math.abs(d - (r1 + r2)) < EPS || Math.abs(d - Math.abs(r1 - r2)) < EPS) {
    const t = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
    const base = { x: c1.x + (c2.x - c1.x) * (t / d), y: c1.y + (c2.y - c1.y) * (t / d) };
    return [base];
  }
  const t = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, r1 * r1 - t * t));
  const mid = { x: c1.x + (c2.x - c1.x) * (t / d), y: c1.y + (c2.y - c1.y) * (t / d) };
  const off = { x: (-(c2.y - c1.y) * h) / d, y: ((c2.x - c1.x) * h) / d };
  return [{ x: mid.x + off.x, y: mid.y + off.y }, { x: mid.x - off.x, y: mid.y - off.y }];
}

/**
 * Krug kroz tri tacke: {center, r} ili null kad su tacke na istoj pravoj (ili se dve poklapaju).
 * Racuna se od tacke a, da velike koordinate ne gube tacnost.
 */
function krugKrozTriTacke(a, b, c) {
  const bx = b.x - a.x, by = b.y - a.y, cx = c.x - a.x, cy = c.y - a.y;
  const d = 2 * (bx * cy - by * cx);
  const b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
  if (Math.abs(d) <= 1e-9 * Math.sqrt(b2 * c2)) return null;
  const ux = (cy * b2 - by * c2) / d, uy = (bx * c2 - cx * b2) / d;
  return { center: { x: a.x + ux, y: a.y + uy }, r: Math.hypot(ux, uy) };
}

/** Ugaoni razmak dve tacke oko centra, u radijanima, u [0, 2pi). */
function centralAngle(center, p) {
  return normAngle(Math.atan2(p.y - center.y, p.x - center.x));
}

/* ------------------------------------------------- afina preslikavanja */

/**
 * Preslikavanje T = [a, b, c, d, e, f]:  x' = a*x + b*y + e,  y' = c*x + d*y + f.
 * MOVE, ROTATE, MIRROR i ARRAY su samo razlicite matrice iste funkcije.
 */
const Afino = Object.freeze({
  pomeraj: (dx, dy) => [1, 0, 0, 1, dx, dy],
  /** Rotacija za ugao (radijani, CCW) oko tacke o. */
  rotacija: (ug, o = { x: 0, y: 0 }) => {
    const c = Math.cos(ug), s = Math.sin(ug);
    return [c, -s, s, c, o.x - c * o.x + s * o.y, o.y - s * o.x - c * o.y];
  },
  /** Ogledalo preko prave kroz tacku t sa smerom u; null ako smer nema duzinu. */
  ogledalo: (t, smer) => {
    const u = V.norm(smer);
    if (V.len(u) < EPS) return null;
    const a = u.x * u.x - u.y * u.y, b = 2 * u.x * u.y;
    return [a, b, b, -a, t.x - a * t.x - b * t.y, t.y - b * t.x + a * t.y];
  },
  primeni: (T, p) => ({ x: T[0] * p.x + T[1] * p.y + T[4], y: T[2] * p.x + T[3] * p.y + T[5] }),
  /** Determinanta: < 0 znaci da preslikavanje obrce smer obilaska (ogledalo). */
  det: (T) => T[0] * T[3] - T[1] * T[2],
});

/** Pravougaonik kao polilinija (zatvorena). */
function rectPolyline(x1, y1, x2, y2) {
  return [
    { x: x1, y: y1 },
    { x: x2, y: y1 },
    { x: x2, y: y2 },
    { x: x1, y: y2 },
    { x: x1, y: y1 },
  ];
}

/** Pravilni mnogougao (centar, poluprečnik, broj strana, poluprečnik ili upisani). */
function polygonPoints(center, r, n, inscribed = true, phase = 0) {
  const pts = [];
  const rr = inscribed ? r : r / Math.cos(Math.PI / n);
  for (let i = 0; i < n; i++) {
    const a = phase + (i * 2 * Math.PI) / n;
    pts.push({ x: center.x + rr * Math.cos(a), y: center.y + rr * Math.sin(a) });
  }
  pts.push({ ...pts[0] });
  return pts;
}

module.exports = {
  TOL, EPS, V, deg, rad, normAngle, signedAngle,
  parametarNaDuzi, tackaNaDuzi, najblizaNaDuzi, projectOnLine, pointInSegment, Afino,
  lineLineIntersect, segSegIntersect,
  lineCircleIntersect, circleCircleIntersect, krugKrozTriTacke,
  centralAngle,
  rectPolyline, polygonPoints,
};
