/* cad-lab bundle — generisano iz tools/build-studio.js, ne menjati rucno */
(function (g) {
  var defs = {}, cache = {};
  function norm(from, req) { var b = from.split("/"); b.pop(); req.split("/").forEach(function (p) { if (p === "..") b.pop(); else if (p !== ".") b.push(p); }); var s = b.join("/"); return /\.js$/.test(s) ? s : s + ".js"; }
  function load(id) { if (cache[id]) return cache[id].exports; var m = cache[id] = { exports: {} }; if (!defs[id]) throw new Error("cadlab: nema modula " + id); defs[id](m, m.exports, function (r) { return load(norm(id, r)); }); return m.exports; }
  defs["core/geom.js"] = function (module, exports, require) {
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

};
  defs["core/srafura.js"] = function (module, exports, require) {
'use strict';
/**
 * cadlab / core / srafura.js — šrafura (HATCH) kao u AutoCAD-u, bez zavisnosti.
 *
 * Granica se nalazi kao „Pick internal point“: od kliknute tačke se traži najmanja zatvorena oblast koju čine linije,
 * polilinije, krugovi i lukovi crteža (presecanja se seku, viseći krajevi se ne računaju). Zatvorene oblasti unutar nje
 * koje je ne dodiruju (ostrva: stub, otvor) ostaju nešrafirane, kao „Normal island detection“ u AutoCAD-u.
 *
 * Objekat: { type:'HATCH', obrazac:'SOLID'|'ANSI31'|'ANSI37', skala, ugao (radijani), petlje:[[{x,y}...]...], povrsina }
 * Petlje su mnogouglovi (lukovi su razloženi na tetive); prva je spoljna, ostale su ostrva. Popuna je even-odd.
 *
 * Uzorci su kao u acadiso.pat: ANSI31 = linije pod 45° na 3,175 jedinica, ANSI37 = ANSI31 + linije pod 135°.
 * Razmak je 3,175 × skala jedinica crteža, kao HPSCALE u AutoCAD-u. Ishodište uzorka je 0,0 (HPORIGIN).
 *
 * DXF Studija je R12, a R12 nema objekat HATCH: šrafura ide razložena (EXPLODE), linije uzorka kao LINE,
 * a puna popuna kao SOLID trapezi. Granica: u AutoCAD-u to nije jedan objekat šrafure i ne menja se sa granicom.
 */

const UZORCI = Object.freeze({
  SOLID: Object.freeze({ naziv: 'SOLID', opis: 'puna popuna', linije: [] }),
  ANSI31: Object.freeze({ naziv: 'ANSI31', opis: 'kose linije 45° (presek, zid)', linije: [{ ugao: 45, razmak: 3.175 }] }),
  ANSI37: Object.freeze({ naziv: 'ANSI37', opis: 'mreža 45° i 135°', linije: [{ ugao: 45, razmak: 3.175 }, { ugao: 135, razmak: 3.175 }] }),
});
/** Najviše linija uzorka po jednoj šrafuri (AutoCAD: „Hatch spacing too dense“). */
const MAX_LINIJA = 20000;
/** Tetive kruga pri traženju granice (pun krug). */
const TETIVA_KRUGA = 96;

const povrsinaSa = (pts) => { let s = 0; for (let i = 0, n = pts.length; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; s += a.x * b.y - b.x * a.y; } return s / 2; };

/** Tačka u mnogouglu (zrak, pravilo parnosti). */
function uMnogouglu(p, pts) {
  let u = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) u = !u;
  }
  return u;
}
/** Tačka u šrafuri: even-odd po svim petljama. */
function uSrafuri(h, p) { let u = false; for (const pe of h.petlje || []) if (uMnogouglu(p, pe)) u = !u; return u; }

/** Površina šrafure: spoljna petlja minus ostrva (jedinice crteža na kvadrat). */
function povrsina(petlje) {
  if (!petlje || !petlje.length) return 0;
  const [sp, ...ostrva] = petlje;
  return Math.max(0, Math.abs(povrsinaSa(sp)) - ostrva.reduce((s, o) => s + Math.abs(povrsinaSa(o)), 0));
}

/* ------------------------------------------------------------------ duži crteža */

function lukTacke(c, r, a0, sweep) {
  const n = Math.max(8, Math.ceil((TETIVA_KRUGA * sweep) / (2 * Math.PI)));
  const t = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (sweep * i) / n; t.push({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) }); }
  return t;
}
/** Duži objekata koji mogu biti granica: LINE, LWPOLYLINE, CIRCLE, ARC (bez pomoćnih pravih, kota, teksta i šrafura). */
function duziGranice(ent) {
  const out = [];
  const lanac = (t) => { for (let i = 0; i + 1 < t.length; i++) out.push([t[i], t[i + 1]]); };
  for (const e of ent || []) {
    if (!e) continue;
    if (e.type === 'LINE' && e.p1 && e.p2) out.push([e.p1, e.p2]);
    else if (e.type === 'LWPOLYLINE' && e.vertices && e.vertices.length > 1) {
      lanac(e.vertices);
      if (e.closed && e.vertices.length > 2) out.push([e.vertices[e.vertices.length - 1], e.vertices[0]]);
    } else if (e.type === 'CIRCLE' && e.r > 0) lanac(lukTacke(e.center, e.r, 0, 2 * Math.PI));
    else if (e.type === 'ARC' && e.r > 0) {
      let sw = e.endAngle - e.startAngle; while (sw <= 0) sw += 2 * Math.PI;
      lanac(lukTacke(e.center, e.r, e.startAngle, sw));
    }
  }
  return out.filter(([a, b]) => Math.hypot(b.x - a.x, b.y - a.y) > 1e-9);
}

/* ------------------------------------------------------------------ graf ravni */

/**
 * Planarni graf od duži: preseci i dodiri seku duži, bliska temena se spajaju (tol), viseći krajevi se uklanjaju.
 * @returns {{V:{x,y}[], susedi:number[][]}}
 */
function graf(duzi, tol) {
  const V = [], mreza = new Map(), cel = tol * 4;
  const kljuc = (i, j) => i + ',' + j;
  function teme(p) {
    const ci = Math.floor(p.x / cel), cj = Math.floor(p.y / cel);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      for (const k of mreza.get(kljuc(ci + di, cj + dj)) || []) if (Math.hypot(V[k].x - p.x, V[k].y - p.y) <= tol) return k;
    }
    V.push({ x: p.x, y: p.y });
    const kk = kljuc(ci, cj); if (!mreza.has(kk)) mreza.set(kk, []); mreza.get(kk).push(V.length - 1);
    return V.length - 1;
  }
  // parametri preseka po duži
  const n = duzi.length, par = duzi.map(() => [0, 1]);
  const ok = duzi.map(([a, b]) => ({ minx: Math.min(a.x, b.x) - tol, maxx: Math.max(a.x, b.x) + tol, miny: Math.min(a.y, b.y) - tol, maxy: Math.max(a.y, b.y) + tol }));
  const red = [...Array(n).keys()].sort((i, j) => ok[i].minx - ok[j].minx);
  for (let ii = 0; ii < n; ii++) {
    const i = red[ii], A = ok[i];
    for (let jj = ii + 1; jj < n; jj++) {
      const j = red[jj], B = ok[j];
      if (B.minx > A.maxx) break;
      if (B.miny > A.maxy || B.maxy < A.miny) continue;
      const [p, q] = duzi[i], [r, s] = duzi[j];
      const d1 = { x: q.x - p.x, y: q.y - p.y }, d2 = { x: s.x - r.x, y: s.y - r.y };
      const l1 = Math.hypot(d1.x, d1.y), l2 = Math.hypot(d2.x, d2.y);
      const kr = d1.x * d2.y - d1.y * d2.x;
      const na = (t, l) => t >= -tol / l && t <= 1 + tol / l;
      if (Math.abs(kr) > 1e-12 * l1 * l2) {
        const w = { x: r.x - p.x, y: r.y - p.y };
        const t = (w.x * d2.y - w.y * d2.x) / kr, u = (w.x * d1.y - w.y * d1.x) / kr;
        if (na(t, l1) && na(u, l2)) { par[i].push(Math.min(1, Math.max(0, t))); par[j].push(Math.min(1, Math.max(0, u))); }
      } else {
        // paralelne: ako su na istoj pravoj, krajevi jedne seku drugu (preklapanje)
        const w = { x: r.x - p.x, y: r.y - p.y };
        if (Math.abs(w.x * d1.y - w.y * d1.x) / l1 > tol) continue;
        const proj = (z, o, d, l) => ((z.x - o.x) * d.x + (z.y - o.y) * d.y) / (l * l);
        for (const z of [r, s]) { const t = proj(z, p, d1, l1); if (na(t, l1)) par[i].push(Math.min(1, Math.max(0, t))); }
        for (const z of [p, q]) { const u = proj(z, r, d2, l2); if (na(u, l2)) par[j].push(Math.min(1, Math.max(0, u))); }
      }
    }
  }
  const ivice = new Set(), susedi = [];
  const dodajIvicu = (a, b) => {
    if (a === b) return;
    const k = a < b ? a + '-' + b : b + '-' + a;
    if (ivice.has(k)) return;
    ivice.add(k);
    (susedi[a] = susedi[a] || []).push(b); (susedi[b] = susedi[b] || []).push(a);
  };
  duzi.forEach(([p, q], i) => {
    const ts = [...new Set(par[i])].sort((x, y) => x - y);
    let pre = teme(p);
    for (let k = 1; k < ts.length; k++) {
      const t = ts[k], z = teme({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      dodajIvicu(pre, z); pre = z;
    }
  });
  for (let k = 0; k < V.length; k++) susedi[k] = susedi[k] || [];
  // viseći krajevi (stepen 1) ne zatvaraju nista: uklanjaju se dok ih ima
  const stek = []; for (let k = 0; k < V.length; k++) if (susedi[k].length === 1) stek.push(k);
  while (stek.length) {
    const k = stek.pop();
    if (susedi[k].length !== 1) continue;
    const m = susedi[k][0];
    susedi[k] = []; susedi[m] = susedi[m].filter((x) => x !== k);
    if (susedi[m].length === 1) stek.push(m);
  }
  return { V, susedi };
}

/** Obilazak lica levo od polu-ivice a->b: u svakom temenu prva ivica u smeru kazaljke od povratne. */
function lice(G, a, b) {
  const { V, susedi } = G, put = [a];
  let u = a, v = b;
  for (let korak = 0; korak < 200000; korak++) {
    const nazad = Math.atan2(V[u].y - V[v].y, V[u].x - V[v].x);
    let najbolji = -1, najmanji = Infinity;
    for (const w of susedi[v]) {
      if (w === u && susedi[v].length > 1) continue;
      let d = nazad - Math.atan2(V[w].y - V[v].y, V[w].x - V[v].x);
      while (d <= 1e-12) d += 2 * Math.PI;
      if (d < najmanji) { najmanji = d; najbolji = w; }
    }
    if (najbolji < 0) return null;
    u = v; v = najbolji;
    if (u === a && v === b) return put.map((k) => V[k]);
    put.push(u);
  }
  return null;
}

/** Komponente grafa (oznaka po temenu). */
function komponente(G) {
  const oz = new Array(G.V.length).fill(-1); let br = 0;
  for (let s = 0; s < G.V.length; s++) {
    if (oz[s] >= 0 || !G.susedi[s].length) continue;
    const st = [s]; oz[s] = br;
    while (st.length) { const k = st.pop(); for (const m of G.susedi[k]) if (oz[m] < 0) { oz[m] = br; st.push(m); } }
    br++;
  }
  return oz;
}

/** Spoljna kontura komponente: od krajnje levog temena, lice sa zapadne strane (smer kazaljke). */
function spoljnaKontura(G, oz, komp) {
  let v = -1;
  for (let k = 0; k < G.V.length; k++) if (oz[k] === komp && (v < 0 || G.V[k].x < G.V[v].x || (G.V[k].x === G.V[v].x && G.V[k].y < G.V[v].y))) v = k;
  if (v < 0) return null;
  let w = -1, max = -Infinity;
  for (const m of G.susedi[v]) { const a = Math.atan2(G.V[m].y - G.V[v].y, G.V[m].x - G.V[v].x); if (a > max) { max = a; w = m; } }
  return w < 0 ? null : lice(G, v, w);
}

/**
 * Granica šrafure od unutrašnje tačke (AutoCAD: Pick internal point).
 * @returns {{petlje:{x,y}[][], povrsina:number} | {greska:string}}
 */
function granicaOdTacke(ent, p, opcije) {
  const duzi = duziGranice(ent);
  if (!duzi.length) return { greska: 'Nema linija koje bi zatvorile oblast.' };
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  for (const [a, b] of duzi) for (const z of [a, b]) { minx = Math.min(minx, z.x); maxx = Math.max(maxx, z.x); miny = Math.min(miny, z.y); maxy = Math.max(maxy, z.y); }
  const tol = (opcije && opcije.tol) || Math.max(1e-6, Math.hypot(maxx - minx, maxy - miny) * 1e-7);
  const G = graf(duzi, tol);
  // zrak od tačke (malo nagnut, da ne pogađa temena tačno); preseci sa ivicama po rastojanju
  const dir = { x: Math.cos(0.01234567), y: Math.sin(0.01234567) };
  const pogoci = [];
  for (let a = 0; a < G.V.length; a++) for (const b of G.susedi[a]) {
    if (b < a) continue;
    const A = G.V[a], B = G.V[b], d = { x: B.x - A.x, y: B.y - A.y };
    const kr = dir.x * d.y - dir.y * d.x;
    if (Math.abs(kr) < 1e-15) continue;
    const w = { x: A.x - p.x, y: A.y - p.y };
    const t = (w.x * d.y - w.y * d.x) / kr, u = (w.x * dir.y - w.y * dir.x) / kr;
    if (t > 0 && u >= 0 && u <= 1) pogoci.push({ t, a, b });
  }
  pogoci.sort((x, y) => x.t - y.t);
  let spolja = null;
  for (const h of pogoci) {
    const A = G.V[h.a], B = G.V[h.b];
    const levo = (B.x - A.x) * (p.y - A.y) - (B.y - A.y) * (p.x - A.x) > 0;
    const pe = levo ? lice(G, h.a, h.b) : lice(G, h.b, h.a);
    if (pe && pe.length > 2 && povrsinaSa(pe) > 0 && uMnogouglu(p, pe)) { spolja = { pe, teme: h.a }; break; }
  }
  if (!spolja) return { greska: 'Oblast oko tačke nije zatvorena. Proveri da se linije sastaju (FILLET 0 spaja uglove), pa klikni unutar zatvorene oblasti.' };
  // ostrva: druge komponente čija je kontura u granici, a tačka nije u njima
  const oz = komponente(G), mojaK = oz[spolja.teme], ostrva = [];
  const kompSet = new Set(oz.filter((x) => x >= 0 && x !== mojaK));
  for (const k of kompSet) {
    const ko = spoljnaKontura(G, oz, k);
    if (!ko || ko.length < 3 || uMnogouglu(p, ko)) continue;
    if (!ko.every((z) => uMnogouglu(z, spolja.pe))) continue;
    ostrva.push(ko);
  }
  // ostrvo u ostrvu se ne računa (stil Outer za dublje nivoe)
  const prava = ostrva.filter((o, i) => !ostrva.some((d, j) => j !== i && uMnogouglu(o[0], d)));
  const petlje = [spolja.pe, ...prava];
  return { petlje, povrsina: povrsina(petlje) };
}

/** Granica od zatvorenog objekta (AutoCAD: Select objects): zatvorena polilinija ili krug. */
function granicaOdObjekta(e) {
  if (!e) return { greska: 'Izaberi zatvorenu poliliniju ili krug.' };
  if (e.type === 'CIRCLE' && e.r > 0) { const pe = lukTacke(e.center, e.r, 0, 2 * Math.PI).slice(0, -1); return { petlje: [pe], povrsina: Math.PI * e.r * e.r }; }
  if (e.type === 'LWPOLYLINE' && e.closed && e.vertices.length > 2) { const pe = e.vertices.map((v) => ({ x: v.x, y: v.y })); return { petlje: [pe], povrsina: Math.abs(povrsinaSa(pe)) }; }
  return { greska: 'Objekat nije zatvoren. Klikni unutar oblasti (unutrašnja tačka).' };
}

/* ------------------------------------------------------------------ uzorak i popuna */

/** Preseci vodoravne prave y = yc sa petljama (polu-otvoreno pravilo, bez dvostrukog temena), sortirano. */
function preseciReda(ivice, yc) {
  const xs = [];
  for (const [a, b] of ivice) if ((a.y <= yc && b.y > yc) || (b.y <= yc && a.y > yc)) xs.push(a.x + ((yc - a.y) * (b.x - a.x)) / (b.y - a.y));
  return xs.sort((x, y) => x - y);
}
const iviceOd = (petlje) => petlje.flatMap((pe) => pe.map((a, i) => [a, pe[(i + 1) % pe.length]]));

/**
 * Linije uzorka u jedinicama crteža: [[a, b], ...]. SOLID nema linije (popunjava se).
 * @returns {{duzi:[{x,y},{x,y}][], greska?:string}}
 */
function linijeUzorka(h) {
  const u = UZORCI[h.obrazac] || UZORCI.ANSI31, skala = h.skala > 0 ? h.skala : 1, out = [];
  for (const fam of u.linije) {
    const th = (fam.ugao * Math.PI) / 180 + (h.ugao || 0), c = Math.cos(th), s = Math.sin(th);
    // u sistemu uzorka linije su vodoravne: x' = x c + y s, y' = -x s + y c
    const rot = (z) => ({ x: z.x * c + z.y * s, y: -z.x * s + z.y * c });
    const nazad = (z) => ({ x: z.x * c - z.y * s, y: z.x * s + z.y * c });
    const ivice = iviceOd((h.petlje || []).map((pe) => pe.map(rot)));
    if (!ivice.length) continue;
    let y0 = Infinity, y1 = -Infinity;
    for (const [a, b] of ivice) {
      if (a.y < y0) y0 = a.y;
      if (a.y > y1) y1 = a.y;
      if (b.y < y0) y0 = b.y;
      if (b.y > y1) y1 = b.y;
    }
    const d = fam.razmak * skala;
    const k0 = Math.ceil(y0 / d), k1 = Math.floor(y1 / d);
    if (k1 - k0 > MAX_LINIJA) return { duzi: [], greska: `Uzorak je pregust (${k1 - k0} linija): povećaj skalu.` };
    for (let k = k0; k <= k1; k++) {
      const y = k * d, xs = preseciReda(ivice, y);
      for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > 1e-9) out.push([nazad({ x: xs[i], y }), nazad({ x: xs[i + 1], y })]);
    }
  }
  return { duzi: out };
}

/**
 * Puna popuna kao trapezi (za DXF SOLID): pojasevi između susednih y temena, u svakom parovi preseka.
 * @returns {{x,y}[][]} četvorouglovi [donji levi, donji desni, gornji desni, gornji levi]
 */
function trapezi(petlje) {
  const ivice = iviceOd(petlje || []);
  const ys = [...new Set(ivice.flat().map((z) => z.y))].sort((a, b) => a - b), out = [];
  const xNa = (a, b, y) => a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y);
  for (let i = 0; i + 1 < ys.length; i++) {
    const ya = ys[i], yb = ys[i + 1];
    if (yb - ya < 1e-12) continue;
    const ym = (ya + yb) / 2;
    const seku = ivice.filter(([a, b]) => (a.y <= ym && b.y > ym) || (b.y <= ym && a.y > ym))
      .map(([a, b]) => ({ xm: xNa(a, b, ym), xa: xNa(a, b, ya), xb: xNa(a, b, yb) })).sort((p, q) => p.xm - q.xm);
    for (let k = 0; k + 1 < seku.length; k += 2) {
      const L = seku[k], D = seku[k + 1];
      out.push([{ x: L.xa, y: ya }, { x: D.xa, y: ya }, { x: D.xb, y: yb }, { x: L.xb, y: yb }]);
    }
  }
  return out;
}

/** Šrafura posle pomeranja, rotacije ili ogledala (T: geom.Afino). Skala uzorka prati skalu, ugao prati rotaciju. */
function preslikajSrafuru(h, f, det, ugaoRot, skala) {
  const k = JSON.parse(JSON.stringify(h));
  k.petlje = h.petlje.map((pe) => pe.map(f));
  if (det >= 0) k.ugao = +(((h.ugao || 0) + ugaoRot) % (2 * Math.PI)).toFixed(12);
  if (Math.abs(skala - 1) > 1e-9) { k.skala = (h.skala || 1) * skala; k.povrsina = povrsina(k.petlje); }
  return k;
}

/** Podrazumevana skala uzorka po jedinici crteža: razmak oko 3 mm na papiru u uobičajenoj razmeri (mm 1:1, cm 1:100). */
const podrazumevanaSkala = (jedinica) => (jedinica === 'cm' ? 10 : jedinica === 'm' ? 0.1 : 1);

/** Površina u m² za ispis, po jedinici crteža. */
function uKvadratneMetre(povrsinaJedinica, jedinica) {
  const m = jedinica === 'cm' ? 0.01 : jedinica === 'm' ? 1 : 0.001;
  return povrsinaJedinica * m * m;
}

module.exports = {
  UZORCI, MAX_LINIJA, uMnogouglu, uSrafuri, povrsina, povrsinaSa, duziGranice, graf, granicaOdTacke, granicaOdObjekta,
  linijeUzorka, trapezi, iviceOd, preslikajSrafuru, podrazumevanaSkala, uKvadratneMetre,
};

};
  defs["core/doc.js"] = function (module, exports, require) {
'use strict';
/**
 * cadlab / core / doc.js
 * Model dokumenta (crteža) — minimalan, ali dovoljan za nastavne zadatke.
 */

const {
  V, TOL, EPS, normAngle, najblizaNaDuzi, pointInSegment, Afino, parametarNaDuzi, tackaNaDuzi,
  lineLineIntersect, lineCircleIntersect, circleCircleIntersect, krugKrozTriTacke,
} = require('./geom');
const KOTA = require('./kota');
const SR = require('./srafura');

/** Kota (DIMENSION) kao duzi: pomocne i kotna linija i ivice strelica (izbor i crtanje; OSNAP i presek je ne vide). */
function duziKote(e) {
  const c = KOTA.crtez(e);
  return c ? [...c.duzi, ...c.strelice.flatMap((t) => [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]])] : [];
}

/* ------------------------------------------------------------------ TEKST (F67) */

/**
 * TEXT (jedan red, kao DTEXT u AutoCAD-u): p1 = pocetak osnovne linije (poravnanje Left), height = visina velikog slova
 * u jedinicama crteza, rotation u radijanima (suprotno kazaljci), text. Font je Arial (stil Standard u acadiso.dwt):
 * visina slova je visina velikog slova, pa je em (font-size) = height / ARIAL_VELIKO.
 */
const ARIAL_VELIKO = 0.716;   // visina velikog slova Arial-a u em (1467/2048)
/** Sirine znakova Arial-a u hiljaditim delovima em (AFM); slovo sa kvacicom ima sirinu osnovnog slova. */
const ARIAL_SIRINE = (() => {
  const m = {};
  const red = (znaci, w) => { for (const z of znaci) m[z] = w; };
  red("'", 191); red('ijl', 222); red('|', 260); red(' !,./:;I[]\\ft', 278); red('()-r`{}', 333); red('"', 355); red('*', 389);
  red('Jcksvxyz', 500); red('#$0123456789?L_abdeghnopqu', 556); red('+<=>~', 584); red('FTZ', 611);
  red('&ABEKPSVXY', 667); red('CDHNRUw', 722); red('GOQ', 778); red('Mm', 833); red('%', 889); red('W', 944); red('@', 1015);
  m['đ'] = 556; m['Đ'] = 722; m['Ø'] = 778; m['ø'] = 611; m['°'] = 400; m['±'] = 549;
  return Object.freeze(m);
})();
/** Sirina reda teksta (jedinice crteza) za visinu h: zbir sirina znakova Arial-a. */
function sirinaTeksta(s, h) {
  let w = 0;
  for (const z of String(s || '')) {
    const osnova = ARIAL_SIRINE[z] != null ? z : z.normalize('NFD').charAt(0);
    w += ARIAL_SIRINE[osnova] != null ? ARIAL_SIRINE[osnova] : 556;
  }
  return (w / 1000) * (h / ARIAL_VELIKO);
}
/** Okvir teksta kao 4 temena (dole levo, dole desno, gore desno, gore levo): od osnovne linije do vrha velikog slova, zarotiran. */
function okvirTeksta(e) {
  const h = e.height > 0 ? e.height : 2.5, w = Math.max(sirinaTeksta(e.text, h), h * 0.3);
  const c = Math.cos(e.rotation || 0), s = Math.sin(e.rotation || 0), p = e.p1;
  const T = (x, y) => ({ x: p.x + x * c - y * s, y: p.y + x * s + y * c });
  return [T(0, 0), T(w, 0), T(w, h), T(0, h)];
}
/** Ivice okvira teksta kao duzi (izbor, isticanje i pregled pomeranja; OSNAP, TRIM i presek ih ne vide). */
const iviceTeksta = (e) => { const t = okvirTeksta(e); return t.map((q, i) => [q, t[(i + 1) % 4]]); };
/** Da li je tacka u okviru teksta. */
function uTekstu(e, p) {
  const c = Math.cos(-(e.rotation || 0)), s = Math.sin(-(e.rotation || 0)), dx = p.x - e.p1.x, dy = p.y - e.p1.y;
  const x = dx * c - dy * s, y = dx * s + dy * c, h = e.height > 0 ? e.height : 2.5, w = Math.max(sirinaTeksta(e.text, h), h * 0.3);
  return x >= 0 && x <= w && y >= 0 && y <= h;
}

let uid = 0;
/** Oznaka koja jos ne postoji u crtezu (crtez ucitan iz fajla vec moze imati E1, E2...). */
function noviId(doc) {
  let id;
  do id = `E${++uid}`; while (doc.entities.some((x) => x.id === id));
  return id;
}

/** Podrazumevani stil sloja (jedno mesto za doc, dxf i cadpack). */
const noviSloj = (name) => ({ name, color: 7, linetype: 'CONTINUOUS', lineweight: 25 });

function makeDoc(opts = {}) {
  return {
    entities: [],
    layers: opts.layers ? { ...opts.layers } : { '0': noviSloj('0') },
    currentLayer: opts.currentLayer || '0',
    units: 'mm',
    precision: 3,
  };
}

const layerOf = (doc, name) => {
  if (!doc.layers[name]) doc.layers[name] = noviSloj(name);
  return doc.layers[name];
};

function addEntity(doc, ent) {
  const e = { ...ent, layer: ent.layer || doc.currentLayer };
  if (!e.id || doc.entities.some((x) => x.id === e.id)) e.id = noviId(doc);
  doc.entities.push(e);
  return e;
}

function removeEntity(doc, id) {
  const i = doc.entities.findIndex((e) => e.id === id);
  if (i < 0) return false;
  doc.entities.splice(i, 1);
  return true;
}

function findEntity(doc, id) {
  return doc.entities.find((e) => e.id === id) || null;
}

/* ------------------------------------------------------------------ LUK */

/** Raspon luka u radijanima (uvek > 0, do 2pi; isti pocetni i krajnji ugao = pun krug). */
function arcSweep(e) {
  let s = e.endAngle - e.startAngle;
  while (s <= TOL.nula) s += Math.PI * 2;
  return s;
}

/** Da li ugao (radijani) lezi na luku (CCW od startAngle do endAngle, sa tolerancijom na oba kraja). */
function angleOnArc(e, ang) {
  const rel = normAngle(ang - e.startAngle);
  return rel <= arcSweep(e) + EPS || rel >= Math.PI * 2 - EPS;
}

function arcPoint(e, ang) {
  return { x: e.center.x + e.r * Math.cos(ang), y: e.center.y + e.r * Math.sin(ang) };
}

const arcMidPoint = (e) => arcPoint(e, e.startAngle + arcSweep(e) / 2);

const ugaoOd = (c, p) => Math.atan2(p.y - c.y, p.x - c.x);

/**
 * Luk kroz tri tacke (AutoCAD ARC podrazumevano): pocetak a, tacka na luku m, kraj b.
 * Luk se uvek cuva u smeru suprotnom kazaljci (CCW), pa kad tacke idu u smeru kazaljke,
 * pocetak i kraj zamenjuju mesta. null kad su tacke na istoj pravoj.
 */
function lukKrozTriTacke(a, m, b) {
  const k = krugKrozTriTacke(a, m, b);
  if (!k) return null;
  const ccw = V.cross(V.sub(m, a), V.sub(b, m)) > 0;
  const [od, ka] = ccw ? [a, b] : [b, a];
  return { type: 'ARC', center: k.center, r: k.r, startAngle: normAngle(ugaoOd(k.center, od)), endAngle: normAngle(ugaoOd(k.center, ka)) };
}

/**
 * Luk zadat centrom, pocetnom tackom (poluprecnik) i tackom koja odredjuje krajnji ugao
 * (AutoCAD ARC > Centar: luk ide CCW od pocetka). null kad je poluprecnik 0 ili su uglovi isti.
 */
function lukOdCentra(c, pocetak, kraj) {
  const r = V.dist(c, pocetak);
  if (r < TOL.tacka || V.dist(c, kraj) < TOL.tacka) return null;
  const startAngle = normAngle(ugaoOd(c, pocetak)), endAngle = normAngle(ugaoOd(c, kraj));
  if (Math.abs(normAngle(endAngle - startAngle)) < EPS) return null;
  return { type: 'ARC', center: { x: c.x, y: c.y }, r, startAngle, endAngle };
}

/**
 * Luk od S do E sa zadatim poluprecnikom r i zahvacenim uglom T (radijani, 0 < T < 2pi), u smeru ccw (suprotno kazaljci).
 * Koriste ga studio/mere.js i studio/mobi-jezgro.js za dinamicki unos luka (Poluprecnik + Ugao luka).
 */
function lukSE(S, E, r, T, ccw = true) {
  const c = V.dist(S, E);
  if (!(c > 1e-9 && r > 1e-9 && T > 1e-9 && T < Math.PI * 2 - 1e-9)) return null;
  const sgn = ccw ? 1 : -1, d = V.mul(V.sub(E, S), 1 / c), n = { x: -d.y * sgn, y: d.x * sgn };
  const C = V.add(V.mul(V.add(S, E), 0.5), V.mul(n, r * Math.cos(T / 2)));
  const ug = (p) => { const a = normAngle(Math.atan2(p.y - C.y, p.x - C.x)); return a >= Math.PI * 2 - 1e-12 ? 0 : a; };
  const [od, ka] = ccw ? [S, E] : [E, S];
  return { type: 'ARC', center: C, r, startAngle: ug(od), endAngle: ug(ka) };
}

/* ------------------------------------------------------- PO TIPU OBJEKTA */

/**
 * Prave: LINE, RAY i XLINE su odredjene istim dvema tackama p1 i p2 (pravac p1 -> p2);
 * razlikuju se samo po opsegu parametra t na toj pravoj (tacka = p1 + t * (p2 - p1)).
 * LINE [0, 1], RAY [0, +beskonacno) od p1 kroz p2, XLINE (-beskonacno, +beskonacno).
 * Tako pomeranje, ogledanje i offset rade isto za sve tri, a razlika je na jednom mestu.
 */
const OPSEG_PRAVE = Object.freeze({ LINE: [0, 1], RAY: [0, Infinity], XLINE: [-Infinity, Infinity] });
const jePrava = (e) => !!(e && OPSEG_PRAVE[e.type]);
/** Beskonacan objekat (XLINE, RAY): nema duzinu, ne ocenjuje se i ne staje u prozor. */
const beskonacan = (e) => jePrava(e) && e.type !== 'LINE';

/** Pravolinijski delovi objekta: LINE -> 1 duz, LWPOLYLINE -> stranice (i zatvarajuca ako je closed). */
function segmenti(e) {
  if (e.type === 'LINE') return [[e.p1, e.p2]];
  if (e.type !== 'LWPOLYLINE') return [];
  const vs = e.vertices, out = [];
  for (let i = 0; i + 1 < vs.length; i++) out.push([vs[i], vs[i + 1]]);
  if (e.closed && vs.length > 2) out.push([vs[vs.length - 1], vs[0]]);
  return out;
}

/** Krajnje tacke entiteta (za END snap i za presek). */
function endpoints(e) {
  switch (e.type) {
    case 'LINE': return [e.p1, e.p2];
    case 'ARC': return [arcPoint(e, e.startAngle), arcPoint(e, e.endAngle)];
    case 'LWPOLYLINE': return e.vertices.length ? [e.vertices[0], e.vertices[e.vertices.length - 1]] : [];
    case 'RAY': return [e.p1];
    default: return [];   // XLINE nema krajeve
  }
}

/**
 * Tacka na entitetu najbliza zadatoj tacki.
 * Za ARC: ako projekcija pada van opsega luka, vraca blizi kraj.
 */
function closestPointOn(e, p) {
  switch (e.type) {
    case 'LINE':
    case 'LWPOLYLINE': {
      let best = null, bd = Infinity;
      for (const [a, b] of segmenti(e)) {
        const q = najblizaNaDuzi(p, a, b);
        const d = V.dist(q, p);
        if (d < bd) { bd = d; best = q; }
      }
      return best;
    }
    case 'RAY':
    case 'XLINE': {
      const [t0, t1] = OPSEG_PRAVE[e.type];
      return tackaNaDuzi(e.p1, e.p2, Math.max(t0, Math.min(t1, parametarNaDuzi(p, e.p1, e.p2))));
    }
    case 'CIRCLE': {
      const d = V.sub(p, e.center);
      const l = V.len(d);
      const k = l < TOL.nula ? 1 : e.r / l;
      return { x: e.center.x + d.x * k, y: e.center.y + d.y * k };
    }
    case 'ARC': {
      const a = Math.atan2(p.y - e.center.y, p.x - e.center.x);
      if (angleOnArc(e, a)) return arcPoint(e, a);
      const [start, end] = endpoints(e);
      return V.dist(start, p) <= V.dist(end, p) ? start : end;
    }
    case 'DIMENSION': {
      let best = null, bd = Infinity;
      for (const [a, b] of duziKote(e)) {
        const q = najblizaNaDuzi(p, a, b), d = V.dist(q, p);
        if (d < bd) { bd = d; best = q; }
      }
      return best;
    }
    case 'HATCH': {   // klik unutar srafure je pogadja (rastojanje 0), inace najbliza tacka granice
      if (SR.uSrafuri(e, p)) return { x: p.x, y: p.y };
      let best = null, bd = Infinity;
      for (const [a, b] of SR.iviceOd(e.petlje || [])) {
        const q = najblizaNaDuzi(p, a, b), d = V.dist(q, p);
        if (d < bd) { bd = d; best = q; }
      }
      return best;
    }
    case 'TEXT': {   // F67: klik u okvir teksta ga pogadja (rastojanje 0), inace najbliza tacka ivice okvira
      if (uTekstu(e, p)) return { x: p.x, y: p.y };
      let best = null, bd = Infinity;
      for (const [a, b] of iviceTeksta(e)) {
        const q = najblizaNaDuzi(p, a, b), d = V.dist(q, p);
        if (d < bd) { bd = d; best = q; }
      }
      return best;
    }
    default: return null;
  }
}

/** Dužina entiteta (za CAD, ARC length). */
function entityLength(e) {
  switch (e.type) {
    case 'LINE':
    case 'LWPOLYLINE': return segmenti(e).reduce((s, [a, b]) => s + V.dist(a, b), 0);
    case 'CIRCLE': return 2 * Math.PI * e.r;
    case 'ARC': return e.r * arcSweep(e);
    default: return 0;
  }
}

/* --------------------------------------------------------------- PRESEK */

/** Objekat rastavljen na proste delove: duzi {a, b}, prave {a, b, opseg} i kruznice {c, r} (luk nosi i ogranicenje ugla). */
function prostiDelovi(e) {
  switch (e.type) {
    case 'LINE':
    case 'LWPOLYLINE': return segmenti(e).map(([a, b]) => ({ a, b }));
    case 'RAY':
    case 'XLINE': return [{ a: e.p1, b: e.p2, opseg: OPSEG_PRAVE[e.type] }];
    case 'CIRCLE': return [{ c: e.center, r: e.r }];
    case 'ARC': return [{ c: e.center, r: e.r, luk: e }];
    default: return [];
  }
}
const naLuku = (k, p) => !k.luk || angleOnArc(k.luk, Math.atan2(p.y - k.c.y, p.x - k.c.x));
/** Tacka sa prave a-b je na delu: duz (bez opsega) ili zrak/beskonacna prava (opseg parametra). */
function naDelu(d, p) {
  if (!d.opseg) return pointInSegment(p, d.a, d.b);
  const t = parametarNaDuzi(p, d.a, d.b);
  return t >= d.opseg[0] - TOL.param && t <= d.opseg[1] + TOL.param;
}

function presekDelova(A, B) {
  if (A.a && B.a) {
    const h = lineLineIntersect(A.a, A.b, B.a, B.b);
    return h && naDelu(A, h.point) && naDelu(B, h.point) ? [h.point] : [];
  }
  if (A.a || B.a) {
    const [d, k] = A.a ? [A, B] : [B, A];
    return lineCircleIntersect(d.a, d.b, k.c, k.r).map((h) => ({ x: h.x, y: h.y }))
      .filter((p) => naDelu(d, p) && naLuku(k, p));
  }
  return circleCircleIntersect(A.c, A.r, B.c, B.r).filter((p) => naLuku(A, p) && naLuku(B, p));
}

/**
 * Stvarni preseci dva objekta (samo na samim objektima, nikad na produzetku).
 * Jedino mesto za presek: koriste ga TRIM, EXTEND i INT snap.
 */
function intersectPair(A, B) {
  const out = [];
  for (const a of prostiDelovi(A)) {
    for (const b of prostiDelovi(B)) {
      for (const p of presekDelova(a, b)) if (!out.some((q) => V.dist(q, p) <= TOL.tacka)) out.push(p);
    }
  }
  return out;
}

/* --------------------------------------------------------- PRESLIKAVANJE */

/**
 * Objekat preslikan afinim preslikavanjem T (geom.Afino). Vazi za slicnosti:
 * pomeraj, rotaciju, ogledalo i njihove kombinacije. Ogledalo (det < 0) obrce
 * smer luka, pa se pocetni i krajnji ugao menjaju. Ostala svojstva (id, sloj) ostaju.
 */
function preslikaj(e, T) {
  const f = (p) => Afino.primeni(T, p);
  const k = JSON.parse(JSON.stringify(e));
  const det = Afino.det(T), skala = Math.sqrt(Math.abs(det));
  switch (e.type) {
    case 'LINE':
    case 'RAY':
    case 'XLINE': k.p1 = f(e.p1); k.p2 = f(e.p2); break;
    case 'LWPOLYLINE': k.vertices = e.vertices.map(f); break;
    case 'CIRCLE': k.center = f(e.center); k.r = e.r * skala; break;
    case 'ARC': {
      k.center = f(e.center); k.r = e.r * skala;
      const ug = Math.atan2(T[2], T[0]);   // ugao rotacije, odnosno 2*ugao ose ogledala
      if (det >= 0) { k.startAngle = normAngle(e.startAngle + ug); k.endAngle = normAngle(e.endAngle + ug); }
      else { k.startAngle = normAngle(ug - e.endAngle); k.endAngle = normAngle(ug - e.startAngle); }
      break;
    }
    case 'DIMENSION': return KOTA.preslikajKotu(e, f);
    case 'HATCH': return SR.preslikajSrafuru(e, f, det, Math.atan2(T[2], T[0]), skala);
    case 'TEXT': {   // F67: rotacija i niz okrecu tekst; ogledalo pomera pocetak, a tekst ostaje citljiv (MIRRTEXT = 0)
      k.p1 = f(e.p1);
      if (det >= 0) { const r = normAngle((e.rotation || 0) + Math.atan2(T[2], T[0])); k.rotation = r < 1e-12 || r > 2 * Math.PI - 1e-12 ? 0 : r; }
      if (Math.abs(skala - 1) > 1e-9 && e.height > 0) k.height = e.height * skala;
      break;
    }
    default: if (e.p1) k.p1 = f(e.p1);   // POINT
  }
  return k;
}

/* ------------------------------------------------ PROZOR I CRTANJE NA EKRANU */

/** Okvir dve suprotne tacke: {minx, miny, maxx, maxy}. */
const okvirTacaka = (a, b) => ({ minx: Math.min(a.x, b.x), miny: Math.min(a.y, b.y), maxx: Math.max(a.x, b.x), maxy: Math.max(a.y, b.y) });
const uOkviru = (o, p) => p.x >= o.minx - TOL.tacka && p.x <= o.maxx + TOL.tacka && p.y >= o.miny - TOL.tacka && p.y <= o.maxy + TOL.tacka;
const VELIKI_OKVIR = Object.freeze({ minx: -1e5, miny: -1e5, maxx: 1e5, maxy: 1e5 });

const MAX_TETIVA = 1024;
/**
 * Krug ili luk kao niz tetiva [[a, b], ...]: strela tetive je najvise 1/2000 sirine okvira
 * (na ekranu manje od piksela), a pun krug ima bar 64 tetive.
 */
function tetive(e, okvir) {
  const pun = e.type === 'CIRCLE', sweep = pun ? Math.PI * 2 : arcSweep(e), a0 = pun ? 0 : e.startAngle;
  if (!(e.r > 0)) return [];
  const strela = Math.max((okvir.maxx - okvir.minx) / 2000, e.r * 1e-9);
  const korak = 2 * Math.acos(Math.max(-1, 1 - strela / e.r));
  const n = Math.min(MAX_TETIVA, Math.max(Math.ceil(sweep / korak), Math.ceil((sweep * 32) / Math.PI), 1));
  const t = [];
  for (let i = 0; i <= n; i++) t.push(arcPoint(e, a0 + (sweep * i) / n));
  return t.slice(1).map((q, i) => [t[i], q]);
}

/**
 * Ono sto se crta u okviru, kao duzi [[a, b], ...]:
 * prave (LINE, RAY, XLINE) odsecene okvirom (Liang-Barsky), krug i luk kao tetive dovoljno guste za okvir,
 * polilinija kao svoje stranice (platno ionako odseca konacne duzi).
 */
function segmentiUOkviru(e, okvir = VELIKI_OKVIR) {
  if (e.type === 'CIRCLE' || e.type === 'ARC') return tetive(e, okvir);
  if (e.type === 'DIMENSION') return duziKote(e);
  if (e.type === 'TEXT') return iviceTeksta(e);   // okvir teksta: isticanje i pregled pomeranja
  if (e.type === 'HATCH') return SR.iviceOd(e.petlje || []);   // granica srafure: isticanje i pregled pomeranja
  if (!beskonacan(e)) return segmenti(e);
  let [t0, t1] = OPSEG_PRAVE[e.type];
  const d = V.sub(e.p2, e.p1);
  for (const [k, q] of [[-d.x, e.p1.x - okvir.minx], [d.x, okvir.maxx - e.p1.x], [-d.y, e.p1.y - okvir.miny], [d.y, okvir.maxy - e.p1.y]]) {
    if (Math.abs(k) < TOL.nula) { if (q < 0) return []; continue; }
    const t = q / k;
    if (k < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
  }
  return t0 < t1 ? [[tackaNaDuzi(e.p1, e.p2, t0), tackaNaDuzi(e.p1, e.p2, t1)]] : [];
}

/** Tacke koje moraju biti u prozoru da bi ceo objekat bio u njemu (beskonacan objekat: null). */
function tackeObuhvata(e) {
  switch (e.type) {
    case 'LINE': return [e.p1, e.p2];
    case 'LWPOLYLINE': return e.vertices;
    case 'CIRCLE':
    case 'ARC': {
      const kv = [0, 1, 2, 3].map((i) => (i * Math.PI) / 2).filter((a) => e.type === 'CIRCLE' || angleOnArc(e, a));
      return [...endpoints(e), ...kv.map((a) => arcPoint(e, a))];
    }
    case 'DIMENSION': return duziKote(e).flat();
    case 'TEXT': return okvirTeksta(e);      // ceo tekst mora biti u prozoru (Window), kao u AutoCAD-u
    case 'HATCH': return (e.petlje && e.petlje[0]) || null;   // spoljna granica srafure
    case 'RAY':
    case 'XLINE': return null;               // beskonacni: nikad ceo u prozoru
    default: return e.p1 ? [e.p1] : null;   // POINT
  }
}

/**
 * Izbor prozorom kao u AutoCAD-u, za ugao a i suprotan ugao b.
 * Prozor (presecanje = false, vuce se sleva nadesno): objekat ceo u prozoru.
 * Presecanje (zdesna nalevo): objekat ceo u prozoru ili sece ivicu prozora.
 */
function uProzoru(e, a, b, presecanje) {
  const o = okvirTacaka(a, b);
  const tacke = tackeObuhvata(e);
  if (tacke && tacke.length && tacke.every((p) => uOkviru(o, p))) return true;
  if (!presecanje) return false;
  const ivice = { type: 'LWPOLYLINE', closed: true, vertices: [{ x: o.minx, y: o.miny }, { x: o.maxx, y: o.miny }, { x: o.maxx, y: o.maxy }, { x: o.minx, y: o.maxy }] };
  if (e.type === 'DIMENSION') return duziKote(e).some(([p1, p2]) => intersectPair({ type: 'LINE', p1, p2 }, ivice).length > 0);
  if (e.type === 'TEXT') return iviceTeksta(e).some(([p1, p2]) => intersectPair({ type: 'LINE', p1, p2 }, ivice).length > 0) || uTekstu(e, a);
  if (e.type === 'HATCH') return SR.iviceOd(e.petlje || []).some(([p1, p2]) => intersectPair({ type: 'LINE', p1, p2 }, ivice).length > 0) || SR.uSrafuri(e, a);
  return intersectPair(e, ivice).length > 0;
}

module.exports = {
  makeDoc, addEntity, removeEntity, findEntity, layerOf, noviSloj,
  segmenti, endpoints, arcPoint, arcMidPoint, closestPointOn, entityLength, arcSweep, angleOnArc,
  intersectPair, preslikaj, lukKrozTriTacke, lukOdCentra, lukSE,
  OPSEG_PRAVE, jePrava, beskonacan, segmentiUOkviru, tackeObuhvata, uProzoru,
  ARIAL_VELIKO, sirinaTeksta, okvirTeksta, iviceTeksta, uTekstu,
};

};
  defs["core/snaps.js"] = function (module, exports, require) {
'use strict';
/**
 * cadlab / core / snaps.js
 * OSNAP ekvivalent: pronalazenje karakterističnih tačaka entiteta.
 * Podržano: END, MID, CEN, QUAD, INT, NEA, PER, TAN, GRID.
 * PER (podnožje normale) i TAN (tačka dodira) traže prethodnu tačku komande (opts.from), kao u AutoCAD-u.
 *
 * Pravilo: NEA = najbliža tačka NA ENTITETU (duž ograničena krajevima),
 * nikad produžetak; samo XLINE i RAY su sami beskonačni. INT = samo stvarni presek objekata (doc.intersectPair).
 */

const { V, najblizaNaDuzi, parametarNaDuzi, tackaNaDuzi } = require('./geom');
const { segmenti, arcPoint, arcMidPoint, angleOnArc, closestPointOn, intersectPair } = require('./doc');

/** Najbliža tacka na duzi a-b (ograničena krajevima). Zadrzano zbog starih poziva; isto sto i geom.najblizaNaDuzi. */
const nearestOnSegment = (p, a, b) => { const q = najblizaNaDuzi(p, a, b); return { x: q.x, y: q.y }; };

const SREDINA = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Kandidati za snap oko tacke p.
 * opts: { p, enabled?: ['END', ...], tol?, grid = true, gridStep = 10, from? }
 *  - enabled: racunaju se samo te vrste (bez enabled: sve)
 *  - from: prethodna tacka komande; samo uz nju postoje PER i TAN (bez nje ih nema)
 *  - tol: INT se trazi samo medju objektima koji prolaze na tol od p
 *    (presek dalji od tol ionako ne moze biti izabran)
 */
function snapCandidates(entities, opts = {}) {
  const { p, gridStep = 10, grid = true, tol, from } = opts;
  const sa = !!from && Number.isFinite(from.x) && Number.isFinite(from.y);
  const hoce = Array.isArray(opts.enabled) ? (k) => opts.enabled.includes(k) : () => true;
  const out = [];
  const dodaj = (kind, e, q) => { if (hoce(kind)) out.push({ kind, e, p: q }); };

  for (const e of entities) {
    switch (e.type) {
      case 'LINE':
      case 'LWPOLYLINE': {
        if (hoce('END')) for (const q of e.type === 'LINE' ? [e.p1, e.p2] : e.vertices) dodaj('END', e, q);
        for (const [a, b] of segmenti(e)) {
          dodaj('MID', e, SREDINA(a, b));
          if (hoce('NEA')) dodaj('NEA', e, nearestOnSegment(p, a, b));
          if (sa && hoce('PER')) {   // podnozje normale iz from, samo na samoj duzi (bez produzetka)
            const t = parametarNaDuzi(from, a, b);
            if (t >= -1e-9 && t <= 1 + 1e-9) { const q = tackaNaDuzi(a, b, t); dodaj('PER', e, { x: q.x, y: q.y }); }
          }
        }
        break;
      }
      case 'RAY':
      case 'XLINE': {   // beskonacne: nemaju sredinu; RAY ima jedan kraj
        if (e.type === 'RAY') dodaj('END', e, e.p1);
        if (hoce('NEA')) dodaj('NEA', e, closestPointOn(e, p));
        if (sa && hoce('PER')) {
          const t = parametarNaDuzi(from, e.p1, e.p2);
          if (Number.isFinite(t) && (e.type === 'XLINE' || t >= -1e-9)) { const q = tackaNaDuzi(e.p1, e.p2, t); dodaj('PER', e, { x: q.x, y: q.y }); }
        }
        break;
      }
      case 'CIRCLE':
      case 'ARC': {
        const c = e.center, r = e.r, luk = e.type === 'ARC';
        dodaj('CEN', e, c);
        if (luk) {
          dodaj('END', e, arcPoint(e, e.startAngle));
          dodaj('END', e, arcPoint(e, e.endAngle));
          dodaj('MID', e, arcMidPoint(e));
        }
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          if (!luk || angleOnArc(e, a)) dodaj('QUAD', e, { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) });
        }
        if (hoce('NEA')) dodaj('NEA', e, closestPointOn(e, p));
        if (sa) {
          const u = V.sub(from, c), d = V.len(u);
          const naLuku = (q) => !luk || angleOnArc(e, Math.atan2(q.y - c.y, q.x - c.x));
          if (hoce('PER') && d > 1e-12) for (const k of [1, -1]) {   // normala na krug ide kroz centar: bliza i dalja tacka
            const q = { x: c.x + (k * r * u.x) / d, y: c.y + (k * r * u.y) / d };
            if (naLuku(q)) dodaj('PER', e, q);
          }
          if (hoce('TAN') && d > r * (1 + 1e-9)) {   // dve tacke dodira iz spoljne tacke
            const a0 = Math.atan2(u.y, u.x), da = Math.acos(r / d);
            for (const a of [a0 + da, a0 - da]) {
              const q = { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
              if (naLuku(q)) dodaj('TAN', e, q);
            }
          }
        }
        break;
      }
      default:
        break;
    }
  }

  if (hoce('INT')) {
    const blizu = tol == null ? entities : entities.filter((e) => { const q = closestPointOn(e, p); return q && V.dist(q, p) <= tol; });
    for (let i = 0; i < blizu.length; i++) {
      for (let j = i + 1; j < blizu.length; j++) {
        for (const h of intersectPair(blizu[i], blizu[j])) out.push({ kind: 'INT', e: [blizu[i], blizu[j]], p: h });
      }
    }
  }

  if (grid && gridStep > 0) {
    dodaj('GRID', null, { x: Math.round(p.x / gridStep) * gridStep, y: Math.round(p.y / gridStep) * gridStep });
  }
  return out;
}

/** Da li ugao lezi na luku. Zadrzano zbog starih poziva; isto sto i doc.angleOnArc. */
const angleWithinArc = angleOnArc;

const PRIORITET = ['END', 'CEN', 'MID', 'QUAD', 'INT', 'PER', 'TAN'];

/**
 * Vraca najbolji snap: {kind, point, entity, dist} ili null.
 * Prioritet: tacan snap (u tol) > tacka entiteta (NEA) > grid.
 */
function findSnap(entities, opts) {
  const { p, tol = 8 } = opts;
  const enabled = resolveModes(opts);
  if (!enabled.length) return null;
  const scored = [];
  for (const c of snapCandidates(entities, { ...opts, tol, enabled })) {
    const d = V.dist(c.p, p);
    if (d <= tol) scored.push({ ...c, d, rank: PRIORITET.includes(c.kind) ? 0 : c.kind === 'NEA' ? 1 : 2 });
  }
  if (!scored.length) return null;
  scored.sort((a, b) => a.rank - b.rank || a.d - b.d);
  const best = scored[0];
  return { kind: best.kind, point: best.p, entity: best.e, dist: best.d };
}


/**
 * AutoCAD OSNAP prekidaci: objektne tacke (END, MID, CEN, NEA, QUAD, INT, PER, TAN),
 * Ubacivanje (INS), tacke na objektu (NOD) i mreza (GRID).
 *
 * Poziv moze biti:
 *   - { end: true, mid: true, nea: true, tol: 12 }        (bool zastavice)
 *   - { enabled: ['END', 'NEA'] }                          (eksplicitna lista)
 *   - {} / bez zastavica                                 -> nema snap-a
 */
const MODE_FLAGS = {
  END: 'end', MID: 'mid', CEN: 'cen', QUAD: 'quad',
  INT: 'int', NEA: 'nea', PER: 'per', TAN: 'tan',
  NOD: 'nod', INS: 'ins', GRID: 'grid',
};

function resolveModes(opts = {}) {
  if (Array.isArray(opts.enabled)) return opts.enabled.slice();
  return Object.entries(MODE_FLAGS).filter(([, flag]) => opts[flag] === true).map(([kind]) => kind);
}

module.exports = { snapCandidates, findSnap, resolveModes, arcMidPoint, nearestOnSegment, angleWithinArc };

};
  defs["core/commands.js"] = function (module, exports, require) {
'use strict';
/**
 * cadlab / core / commands.js
 * Geometrijske operacije koje odgovaraju AutoCAD komandama:
 * OFFSET, TRIM, EXTEND, FILLET, CHAMFER, MIRROR, ARRAY, ROTATE, MOVE, COPY, ERASE.
 *
 * Svaka operacija je cista: prima entitete, vraca nove izmenjene entitete.
 * Operacije NE mutiraju ulaz.
 *
 * Dogovor o oznakama (id): izmenjen postojeci objekat zadrzava svoj id
 * (MOVE, ROTATE, MIRROR, EXTEND, krajevi FILLET/CHAMFER linija); nov objekat
 * nema id (OFFSET, delovi posle TRIM-a, ARRAY, luk FILLET-a, rez CHAMFER-a),
 * pa ga dodeljuje doc.addEntity ili studio.
 */

const { V, EPS, Afino, lineLineIntersect, normAngle, parametarNaDuzi, tackaNaDuzi } = require('./geom');
const { arcSweep, angleOnArc, closestPointOn, segmenti, intersectPair, preslikaj, OPSEG_PRAVE } = require('./doc');

const clone = (e) => JSON.parse(JSON.stringify(e));
/** Klon bez id — caller (doc.addEntity) dodeljuje novi id. */
const cloneNew = (e) => { const c = clone(e); delete c.id; return c; };

/* ------------------------------------------------------------------ OFFSET */

/**
 * OFFSET entiteta za 'dist' (u levo od smera p1->p2, u AutoCAD-u zavisi od
 * strane klika — UI prosledjuje potpisani dist).
 * Vraca niz novih entiteta.
 */
function offsetEntity(e, dist) {
  switch (e.type) {
    case 'LINE':
    case 'RAY':
    case 'XLINE': {
      const d = V.norm(V.sub(e.p2, e.p1));
      const n = { x: -d.y * dist, y: d.x * dist };
      return [{ ...cloneNew(e), p1: V.add(e.p1, n), p2: V.add(e.p2, n) }];
    }
    case 'CIRCLE': {
      const r = e.r + dist;
      if (r <= EPS) return [];
      return [{ ...cloneNew(e), r }];
    }
    case 'ARC': {
      const r = e.r + dist;
      if (r <= EPS) return [];
      return [{ ...cloneNew(e), r }];
    }
    case 'LWPOLYLINE': {
      // Ogranicenje: pravougaone ivice se pomeraju, uglovi se ne zaobljavaju
      // (AutoCAD bi tu dao ARC). Namerno pojednostavljeno za nastavni nivo.
      return segmenti(e).map(([a, b]) => {
        const d = V.norm(V.sub(b, a));
        const nn = { x: -d.y * dist, y: d.x * dist };
        return { ...cloneNew(e), closed: false, vertices: [V.add(a, nn), V.add(b, nn)] };
      });
    }
    default: return [];
  }
}

/* -------------------------------------------------------------------- TRIM */

/**
 * TRIM: klik na entitet u tacki `pick`. Kao u AutoCAD-u, brise se deo izmedju
 * dva najbliza preseka oko klika; ako sa jedne strane nema preseka, brise se
 * do kraja linije. Linija koja se sece na sredini daje dva dela.
 * Kao u AutoCAD-u, XLINE odsecen sa jedne strane postaje RAY, a RAY odsecen
 * na kraju postaje LINE (beskonacan kraj prave ostaje beskonacan).
 * Krug se odseca izmedju dva preseka oko klika i postaje luk; luk se odseca kao duz
 * (izmedju preseka ili do svog kraja) i daje jedan ili dva luka.
 *
 * Kontrakt: { remove: [id...], replace: [entitet bez id...], error }
 *  - remove: entiteti koji se brisu iz crteza
 *  - replace: delovi koji ostaju (bez id — doc ili studio dodeljuje novi)
 */
function trimAt(entities, pick) {
  let target = null, bestD = Infinity;
  for (const e of entities) {
    if (e.type === 'TEXT' || e.type === 'HATCH') continue;   // F67 / HATCH: tekst se ne odseca (kao u AutoCAD-u), pa ga TRIM ne bira
    const cp = closestPointOn(e, pick);
    if (!cp) continue;
    const d = V.dist(cp, pick);
    if (d < bestD) { bestD = d; target = e; }
  }
  if (!target) return trimGreska('TRIM: nema entiteta');
  return trimObjekat(entities, target, pick);
}

/** TRIM zadatog objekta (po id), bez trazenja najblizeg — za UI sa selekcijom. */
function trimEntity(entities, targetId, pick) {
  const target = entities.find((e) => e.id === targetId);
  if (!target) return trimGreska('TRIM: nema objekta ' + targetId);
  return trimObjekat(entities, target, pick);
}

const trimGreska = (error) => ({ remove: [], replace: [], error });

function trimObjekat(entities, target, pick) {
  if (target.type === 'CIRCLE' || target.type === 'ARC') return trimKruzni(entities, target, pick);
  if (target.type === 'LWPOLYLINE') return trimPolilinija(entities, target, pick);
  const opseg = OPSEG_PRAVE[target.type];
  if (!opseg) return trimGreska('TRIM: u ovoj verziji podrzani su LINE, XLINE, RAY, CIRCLE i ARC');
  const { p1, p2 } = target;
  const preseci = [];
  for (const o of entities) {
    if (o === target) continue;
    for (const p of intersectPair(target, o)) preseci.push({ t: parametarNaDuzi(p, p1, p2), p });
  }
  if (!preseci.length) return trimGreska('TRIM: nema preseka');
  const tKlik = parametarNaDuzi(closestPointOn(target, pick), p1, p2);
  if (preseci.some((h) => Math.abs(h.t - tKlik) < EPS)) return trimGreska('TRIM: klik je bas na preseku');
  // krajevi prave kao "preseci" na t0 i t1 (beskonacan kraj nema tacku)
  const kraj = (t) => ({ t, p: Number.isFinite(t) ? tackaNaDuzi(p1, p2, t) : null });
  let levo = kraj(opseg[0]), desno = kraj(opseg[1]);
  for (const h of preseci) {
    if (h.t < tKlik && h.t > levo.t) levo = h;
    if (h.t > tKlik && h.t < desno.t) desno = h;
  }
  const d = V.sub(p2, p1);
  const xy = (p) => ({ x: p.x, y: p.y });
  /** Deo prave od a do b (a.t < b.t): oba kraja konacna -> LINE, jedan beskonacan -> RAY od konacnog kraja. */
  const deo = (a, b) => {
    if (a.p && b.p) return { ...cloneNew(target), type: 'LINE', p1: xy(a.p), p2: xy(b.p) };
    const [od, smer] = a.p ? [a.p, d] : [b.p, V.mul(d, -1)];
    return { ...cloneNew(target), type: 'RAY', p1: xy(od), p2: xy(V.add(od, smer)) };
  };
  const ostaje = [[kraj(opseg[0]), levo], [desno, kraj(opseg[1])]]
    .filter(([a, b]) => (a.p && b.p ? V.dist(a.p, b.p) > 1e-7 : a.p || b.p))
    .map(([a, b]) => deo(a, b));
  return { remove: [target.id], replace: ostaje, error: null };
}

/**
 * TRIM kruga i luka. Polozaj na objektu je ugao u, meren CCW od pocetka:
 * luk od startAngle (pa je luk isto sto i duz na [0, raspon]), krug od ugla klika (klik je u = 0).
 * Brise se deo izmedju dva najbliza preseka oko klika; luk bez preseka sa jedne strane brise se do kraja.
 * Krug nema krajeve, pa mu trebaju bar dva razlicita preseka; od njega ostaje luk.
 */
function trimKruzni(entities, target, pick) {
  const c = target.center, luk = target.type === 'ARC', PUN = Math.PI * 2;
  const ug = (p) => Math.atan2(p.y - c.y, p.x - c.x);
  const naObjektu = closestPointOn(target, pick);
  const pocetak = luk ? target.startAngle : ug(naObjektu), raspon = luk ? arcSweep(target) : PUN;
  const u = (p) => normAngle(ug(p) - pocetak);
  let k = luk ? u(naObjektu) : 0;
  if (k > raspon + EPS) k = 0;   // klik na pocetku luka, ugao zaokruzen na 2pi
  const preseci = [];
  for (const o of entities) {
    if (o === target) continue;
    for (const p of intersectPair(target, o)) {
      let t = u(p);
      if (!luk && t > PUN - EPS) t = 0;   // krug: presek bas na kliku
      if (!preseci.some((q) => Math.abs(q - t) < EPS)) preseci.push(t);
    }
  }
  const unutra = preseci.filter((t) => t > EPS && t < raspon - EPS);   // presek na kraju luka ne sece luk
  if (preseci.some((t) => Math.abs(t - k) < EPS)) return trimGreska('TRIM: klik je bas na preseku');
  if (!unutra.length) return trimGreska('TRIM: nema preseka');
  const deo = (a, b) => ({ ...cloneNew(target), type: 'ARC', startAngle: normAngle(pocetak + a), endAngle: normAngle(pocetak + b) });
  if (!luk) {
    if (unutra.length < 2) return trimGreska('TRIM: krug mora da sece bar dva objekta (ili jedan u dve tacke)');
    // brise se od poslednjeg preseka pre klika do prvog posle klika; ostaje luk izmedju njih
    return { remove: [target.id], replace: [deo(Math.min(...unutra), Math.max(...unutra))], error: null };
  }
  let levo = 0, desno = raspon;
  for (const t of unutra) {
    if (t < k && t > levo) levo = t;
    if (t > k && t < desno) desno = t;
  }
  const ostaje = [[0, levo], [desno, raspon]].filter(([a, b]) => b - a > EPS).map(([a, b]) => deo(a, b));
  return { remove: [target.id], replace: ostaje, error: null };
}

/* ------------------------------------------------------------------ EXTEND */

/**
 * EXTEND: linija se produzi do najblizeg granicnog entiteta, na oba kraja.
 * Vraca {p1, p2} nove tacke krajeva (ili null ako nema presoka).
 */
function extendTo(entities, lineId) {
  const line = entities.find((e) => e.id === lineId);
  if (!line || line.type !== 'LINE') return null;
  const others = entities.filter((e) => e.id !== lineId);

  const extendEnd = (from, to) => {
    const d = V.norm(V.sub(to, from));
    if (V.len(d) < EPS) return null;
    const far = { x: to.x + d.x * 1e6, y: to.y + d.y * 1e6 };
    const probe = { ...clone(line), p1: from, p2: far };
    let best = null, bd = Infinity;
    for (const o of others) {
      for (const p of intersectPair(probe, o)) {
        const dist = V.dist(to, p);
        if (dist > 1e-9 && dist < bd) { bd = dist; best = p; }
      }
    }
    return best;
  };

  const p2 = extendEnd(line.p1, line.p2);
  const p1 = extendEnd(line.p2, line.p1);
  if (!p1 && !p2) return null;
  return {
    ...clone(line),
    p1: p1 || { ...line.p1 },
    p2: p2 || { ...line.p2 },
    extended: { start: !!p1, end: !!p2 },
  };
}

/* ------------------------------------------------------- FILLET i CHAMFER */
// Obe komande rade nad uglom koji dve linije cine: presek B njihovih pravih i, za svaku
// liniju, strana preseka koja ostaje. Kao u AutoCAD-u: ostaje deo linije na koji je
// kliknuto; linija koja ne dopire do ugla se produzava, a ukrstena se odseca.

/**
 * Ugao dve linije -> { B, a, b } ili { greska }. Za svaku liniju: u (jedinicni smer od B
 * ka delu koji ostaje), menja (kraj koji se zamenjuje), duz (koliko linije ostaje od B).
 * Klik (pa, pb) bira stranu; bez klika ostaje strana daljeg kraja.
 */
function ugaoLinija(lineA, pa, lineB, pb) {
  const hit = lineLineIntersect(lineA.p1, lineA.p2, lineB.p1, lineB.p2);
  if (!hit) return { greska: 'Linije su paralelne; nemaju ugao.' };
  const B = hit.point;
  const strana = (ln, p) => {
    const d = V.norm(V.sub(ln.p2, ln.p1));
    const t1 = V.dot(V.sub(ln.p1, B), d), t2 = V.dot(V.sub(ln.p2, B), d);
    let s = p ? Math.sign(V.dot(V.sub(p, B), d)) : 0;
    if (!s) s = Math.abs(t1) >= Math.abs(t2) ? Math.sign(t1) : Math.sign(t2);
    const zadrzi = s * t1 >= s * t2 ? 'p1' : 'p2';
    return { u: V.mul(d, s), menja: zadrzi === 'p1' ? 'p2' : 'p1', duz: s * (zadrzi === 'p1' ? t1 : t2) };
  };
  const a = strana(lineA, pa), b = strana(lineB, pb);
  if (a.duz <= EPS || b.duz <= EPS) return { greska: 'Klikni deo linije koji ostaje (ne sam ugao).' };
  return { B, a, b };
}

/** Linija skracena ili produzena tako da kraj prema uglu postane tacka t. */
const doTacke = (ln, s, t) => ({ ...clone(ln), [s.menja]: t });

/**
 * FILLET dve linije poluprecnikom r (r = 0: linije se spajaju u ostar ugao, bez luka).
 * -> { lineA, lineB, arc|null } ili { greska }. Luk je na sloju linija ako dele sloj.
 */
function filletLinije(lineA, pa, lineB, pb, r) {
  const g = ugaoLinija(lineA, pa, lineB, pb);
  if (g.greska) return g;
  const { B, a, b } = g;
  if (r <= 0) return { lineA: doTacke(lineA, a, B), lineB: doTacke(lineB, b, B), arc: null };
  const pola = Math.acos(Math.max(-1, Math.min(1, V.dot(a.u, b.u)))) / 2;   // pola ugla izmedu delova koji ostaju
  const t = r / Math.tan(pola);                                             // od ugla do tacke dodira
  if (t >= a.duz - EPS || t >= b.duz - EPS) return { greska: 'Poluprečnik je prevelik za ove linije.' };
  const ta = V.add(B, V.mul(a.u, t)), tb = V.add(B, V.mul(b.u, t));
  const center = V.add(B, V.mul(V.norm(V.add(a.u, b.u)), r / Math.sin(pola)));
  let a0 = Math.atan2(ta.y - center.y, ta.x - center.x);
  let a1 = Math.atan2(tb.y - center.y, tb.x - center.x);
  if (normAngle(a1 - a0) > Math.PI) [a0, a1] = [a1, a0];   // luk ispune je kraci od pola kruga, CCW
  return {
    lineA: doTacke(lineA, a, ta),
    lineB: doTacke(lineB, b, tb),
    arc: { type: 'ARC', center, r, startAngle: normAngle(a0), endAngle: normAngle(a1), layer: lineA.layer },
  };
}

/**
 * CHAMFER dve linije: d1 se odseca od prve, d2 od druge (meri se od ugla).
 * -> { lineA, lineB, extra|null } ili { greska }; extra je linija reza (nema je kad je rez u tacki).
 */
function chamferLinije(lineA, pa, lineB, pb, d1, d2) {
  const g = ugaoLinija(lineA, pa, lineB, pb);
  if (g.greska) return g;
  const { B, a, b } = g;
  if ((d1 > 0 && d1 >= a.duz - EPS) || (d2 > 0 && d2 >= b.duz - EPS)) return { greska: 'Dužina reza je veća od linije.' };
  const ca = V.add(B, V.mul(a.u, d1)), cb = V.add(B, V.mul(b.u, d2));
  return {
    lineA: doTacke(lineA, a, ca),
    lineB: doTacke(lineB, b, cb),
    extra: V.dist(ca, cb) > EPS ? { type: 'LINE', p1: ca, p2: cb, layer: lineA.layer } : null,
  };
}

/** FILLET bez klika (ostaje strana daljeg kraja) -> { lineA, lineB, arc } ili null. */
function filletTwoLines(lineA, lineB, r) {
  const f = filletLinije(lineA, null, lineB, null, r);
  return f.greska ? null : f;
}

/** CHAMFER bez klika: d1 i d2 su rezane duzine od preseka -> { lineA, lineB, extra } ili null. */
function chamferTwoLines(lineA, lineB, d1, d2) {
  const f = chamferLinije(lineA, null, lineB, null, d1, d2);
  return f.greska ? null : f;
}

/* ---------------------------------------- MIRROR, ARRAY, ROTATE, MOVE */
// Sve cetiri su isto: objekat preslikan matricom iz geom.Afino (doc.preslikaj).

/** MIRROR: preslikavanje entiteta preko prave (tacka + smer). */
function mirrorEntities(entities, axisPoint, axisDir) {
  const T = Afino.ogledalo(axisPoint, axisDir);
  return T ? entities.map((e) => preslikaj(e, T)) : entities.map(clone);
}

/** Pravougaoni ARRAY: cols x rows, razmak (dx, dy); kopije su novi objekti (bez id). */
function arrayRect(entities, cols, rows, dx, dy) {
  const out = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) out.push(...entities.map((e) => preslikaj(cloneNew(e), Afino.pomeraj(c * dx, r * dy))));
  }
  return out;
}

/** Polarni ARRAY: count kopija oko centra, ukljucujuci original; kopije su novi objekti (bez id). */
function arrayPolar(entities, center, count, totalAngle = Math.PI * 2) {
  const step = count > 1 ? totalAngle / count : 0;
  const out = [];
  for (let i = 0; i < count; i++) out.push(...entities.map((e) => preslikaj(cloneNew(e), Afino.rotacija(i * step, center))));
  return out;
}

/** ROTATE oko centra (ugao u radijanima, pozitivan = CCW). */
const rotateEntities = (entities, center, angle) => entities.map((e) => preslikaj(e, Afino.rotacija(angle, center)));

/** MOVE (dx, dy). */
const moveEntities = (entities, dx, dy) => entities.map((e) => preslikaj(e, Afino.pomeraj(dx, dy)));

/* ------------------------------------------------------ F87: POLILINIJA */

/** Temena polilinije kao putanja: { tacke, duzine (pocetak svake stranice), ukupno }. Zatvorena dobija i zatvarajucu stranicu. */
function putanja(e) {
  const st = segmenti(e), poc = [];
  let s = 0;
  for (const [a, b] of st) { poc.push(s); s += V.dist(a, b); }
  return { st, poc, ukupno: s };
}
/** Tacka na putanji za rastojanje s od pocetka (0..ukupno). */
function naPutanji(P, s) {
  for (let i = P.st.length - 1; i >= 0; i--) {
    if (s >= P.poc[i] - 1e-12) {
      const [a, b] = P.st[i], L = V.dist(a, b);
      return L < 1e-12 ? { x: a.x, y: a.y } : tackaNaDuzi(a, b, Math.min(1, (s - P.poc[i]) / L));
    }
  }
  return { x: P.st[0][0].x, y: P.st[0][0].y };
}
/** Temena izmedju rastojanja od i do (od < do, u granicama putanje), sa tackama reza na krajevima. */
function deoPutanje(P, od, d) {
  const out = [naPutanji(P, od)];
  for (let i = 1; i < P.st.length; i++) if (P.poc[i] > od + 1e-9 && P.poc[i] < d - 1e-9) out.push({ ...P.st[i][0] });
  out.push(naPutanji(P, d));
  return out.map((p) => ({ x: p.x, y: p.y }));
}

/**
 * TRIM polilinije kao u AutoCAD-u: polilinija je jedan objekat, pa se brise deo izmedju dva najbliza preseka oko klika
 * duz cele polilinije (i preko temena). Otvorena bez preseka sa jedne strane brise se do svog kraja i daje jednu ili
 * dve polilinije; zatvorena trazi bar dva preseka i postaje otvorena polilinija. Ivice su ostali objekti crteza
 * (sama sebe polilinija ne sece). Granica: polilinija sa lukovima (bulge) se ne odseca.
 */
function trimPolilinija(entities, target, pick) {
  if ((target.vertices || []).some((v) => v.bulge)) return trimGreska('TRIM: polilinija sa lukovima se ne odseca; razloži je (EXPLODE)');
  const P = putanja(target);
  if (!P.st.length || P.ukupno < 1e-9) return trimGreska('TRIM: polilinija nema dužinu');
  const s = [];
  for (const o of entities) {
    if (o === target || o.type === 'TEXT' || o.type === 'HATCH') continue;
    P.st.forEach(([a, b], i) => {
      for (const p of intersectPair({ type: 'LINE', p1: a, p2: b }, o)) {
        const t = parametarNaDuzi(p, a, b), v = P.poc[i] + t * V.dist(a, b);
        if (!s.some((x) => Math.abs(x - v) < 1e-7)) s.push(v);
      }
    });
  }
  if (!s.length) return trimGreska('TRIM: nema preseka');
  // rastojanje klika duz putanje: najbliza tacka na najblizoj stranici
  let sk = 0, bd = Infinity;
  P.st.forEach(([a, b], i) => {
    const t = Math.max(0, Math.min(1, parametarNaDuzi(pick, a, b))), q = tackaNaDuzi(a, b, t), d = V.dist(q, pick);
    if (d < bd) { bd = d; sk = P.poc[i] + t * V.dist(a, b); }
  });
  if (s.some((v) => Math.abs(v - sk) < EPS)) return trimGreska('TRIM: klik je bas na preseku');
  const nov = (vertices, closed) => ({ ...cloneNew(target), vertices, closed });
  const imaDuzinu = (od, d) => d - od > 1e-7;
  if (!target.closed) {
    const levo = Math.max(0, ...s.filter((v) => v < sk)), desno = Math.min(P.ukupno, ...s.filter((v) => v > sk));
    const ostaje = [];
    if (imaDuzinu(0, levo)) ostaje.push(nov(deoPutanje(P, 0, levo), false));
    if (imaDuzinu(desno, P.ukupno)) ostaje.push(nov(deoPutanje(P, desno, P.ukupno), false));
    return { remove: [target.id], replace: ostaje, error: null };
  }
  if (s.length < 2) return trimGreska('TRIM: zatvorena polilinija se odseca između dva preseka');
  const red = [...s].sort((a, b) => a - b);
  const pre = red.filter((v) => v < sk), posle = red.filter((v) => v > sk);
  const levo = pre.length ? pre[pre.length - 1] : red[red.length - 1] - P.ukupno;   // preko pocetka putanje
  const desno = posle.length ? posle[0] : red[0] + P.ukupno;
  // ostaje deo od desno do levo + ukupno (oko cele putanje), kao jedna otvorena polilinija
  const od = desno, d = levo + P.ukupno;
  const tacke = [];
  const dodaj = (a, b) => { for (const t of deoPutanje(P, a, b)) if (!tacke.length || V.dist(tacke[tacke.length - 1], t) > 1e-9) tacke.push(t); };
  if (d <= P.ukupno + 1e-9) dodaj(od, d);
  else if (od >= P.ukupno - 1e-9) dodaj(od - P.ukupno, d - P.ukupno);
  else { dodaj(od, P.ukupno); dodaj(0, d - P.ukupno); }
  return { remove: [target.id], replace: tacke.length > 1 ? [nov(tacke, false)] : [], error: null };
}

/**
 * OFFSET polilinije kao u AutoCAD-u: jedna nova polilinija, stranice pomerene za dist (levo od smera temena),
 * a uglovi spojeni produzetkom stranica (ostar ugao, bez luka). Zatvorena ostaje zatvorena. null kad offset ne postoji.
 */
function offsetPolilinija(e, dist) {
  const vs = e.vertices || [], n = vs.length;
  if (n < 2 || vs.some((v) => v.bulge)) return null;
  const st = segmenti(e);
  const pomerena = st.map(([a, b]) => {
    const d = V.norm(V.sub(b, a)), nn = { x: -d.y * dist, y: d.x * dist };
    return [V.add(a, nn), V.add(b, nn)];
  });
  const spoj = (A, B) => {
    const h = lineLineIntersect(A[0], A[1], B[0], B[1]);
    return h && h.point ? h.point : A[1];   // paralelne (nastavak iste prave): kraj prve
  };
  const out = [];
  if (e.closed && n > 2) {
    for (let i = 0; i < st.length; i++) out.push(spoj(pomerena[(i - 1 + st.length) % st.length], pomerena[i]));
  } else {
    out.push(pomerena[0][0]);
    for (let i = 1; i < st.length; i++) out.push(spoj(pomerena[i - 1], pomerena[i]));
    out.push(pomerena[st.length - 1][1]);
  }
  if (out.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
  return { ...cloneNew(e), vertices: out.map((p) => ({ x: p.x, y: p.y })), closed: !!(e.closed && n > 2) };
}

/** EXPLODE polilinije: svaka stranica postaje LINE sa slojem i pogledom polilinije (bez id). Ostali objekti: []. */
function razloziPoliliniju(e) {
  if (!e || e.type !== 'LWPOLYLINE') return [];
  return segmenti(e).filter(([a, b]) => V.dist(a, b) > 1e-9).map(([a, b]) => {
    const n = cloneNew(e);
    delete n.vertices; delete n.closed;
    return { ...n, type: 'LINE', p1: { x: a.x, y: a.y }, p2: { x: b.x, y: b.y } };
  });
}

module.exports = {
  offsetPolilinija, trimPolilinija, razloziPoliliniju,
  offsetEntity, trimAt, trimEntity, extendTo, filletTwoLines, chamferTwoLines, ugaoLinija, filletLinije, chamferLinije,
  mirrorEntities, arrayRect, arrayPolar, rotateEntities, moveEntities,
  intersectPair, arcSweep, angleOnArc,
};

};
  defs["core/dxf.js"] = function (module, exports, require) {
'use strict';
/**
 * cadlab / core / dxf.js
 * Minimalan DXF R12 pisac; citac za R12 i AutoCAD 2018 (AC1032) DXF (v. parseDxfDoc).
 *
 * R12 je najjednostavniji format: ASCII, sekcije HEADER/TABLES/ENTITIES, bez handlera.
 * Pise: LINE, CIRCLE, ARC, LWPOLYLINE, TEXT, POINT, slojeve (LAYER tabela) i tipove linija
 * (LTYPE tabela, samo kad neki sloj nije CONTINUOUS; sloj OSE je CENTER).
 * DIMENSION (linearna kota iz studija, core/kota.js) ide kao u R12 DXF-u koji pise AutoCAD 2025
 * (tests/acad2025/v01_kote_R12.dxf): entitet sa tackama definicije 10/13/14, ugao 50 i imenom bloka 2 = *Dn,
 * a ono sto se vidi (pomocne i kotna linija LINE, strelice SOLID, tekst TEXT) je u anonimnom bloku *Dn
 * u sekciji BLOCKS. Sekcija BLOCKS i promenljive kota u HEADER-u se pisu samo kad crtez ima kotu,
 * pa DXF bez kota ostaje bajt-isti kao pre.
 *
 * Proveren u AutoCAD 2025 (23_AUTOCAD_PROBA, 03.12.2026): LINE i slojevi se otvaraju
 * bez greske. LWPOLYLINE ne postoji u R12 (tamo je POLYLINE/VERTEX), pa AutoCAD
 * odbacuje ceo crtez koji je sadrzi. $EXTMIN/$EXTMAX se ne racunaju (uvek 0).
 */

const { deg, normAngle } = require('./geom');
const { makeDoc, addEntity, noviSloj } = require('./doc');
const KOTA = require('./kota');

/* ------------------------------------------------------------------ WRITE */

/** R12 DXF je ASCII: slovo van ASCII (š, ć, č, ž, đ...) ide kao \U+XXXX, kako ga AutoCAD pise i cita u DXF-u
 *  pre 2007 (do 08.12.2026 pisano je "?", pa je "Špadijer" u zaglavlju postajao "?padijer"). Kontrolni znak ostaje "?". */
function dxfEscape(s) {
  return String(s).replace(/\r?\n/g, ' ').replace(/[^\x20-\x7E]/g, (c) => {
    const k = c.charCodeAt(0);
    return k < 0x20 || k === 0x7F ? '?' : '\\U+' + k.toString(16).toUpperCase().padStart(4, '0');
  });
}
/** Tekst iz DXF-a: \U+XXXX -> slovo (obrnuto od dxfEscape; isto pise i AutoCAD u R12 DXF-u). */
const izUnicodeKoda = (t) => String(t).replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

/** $INSUNITS po jedinici crteza (vezba V20 se crta u cm; sve ostalo u mm). */
const INSUNITS = { mm: 4, cm: 5, m: 6 };

/** Pair helper: {code, value} */
const P = (code, value) => ({ code, value });

/**
 * entitiesToDxf(doc) -> string
 */
function entitiesToDxf(input) {
  const doc = normalizeInput(input);
  const out = [];
  out.push(P(0, 'SECTION'), P(2, 'HEADER'));
  out.push(P(9, '$ACADVER'), P(1, 'AC1009'));
  out.push(P(9, '$INSUNITS'), P(70, INSUNITS[doc.jedinice] || INSUNITS.mm)); // 4 = millimeters, 5 = centimeters, 6 = meters
  out.push(P(9, '$EXTMIN'), P(10, 0.0), P(20, 0.0), P(30, 0.0));
  out.push(P(9, '$EXTMAX'), P(10, 0.0), P(20, 0.0), P(30, 0.0));
  if (doc.ltscale) out.push(P(9, '$LTSCALE'), P(40, fmt(doc.ltscale)));   // F87: LTSCALE crteza (samo kad nije 1)
  const kote = doc.entities.filter(jeKotaZaDxf);
  // stil kota kao u studiju (ISO-25): AutoCAD ga koristi kad kotu ponovo sracuna (pomeranje tacke, DIMREGEN).
  // F78: velicine su vec pomnozene razmerom kota (crtez u cm: 25 umesto 2,5), pa i nova kota u AutoCAD-u ispadne ista.
  if (kote.length) {
    // F86: stil kote sa najvecom razmerom (sa izmenama iz DIMSTYLE, ako ih ima)
    const st = KOTA.stilKote(kote.reduce((m, e) => (KOTA.razmeraKote(e) > KOTA.razmeraKote(m) ? e : m), kote[0]));
    out.push(P(9, '$DIMASZ'), P(40, st.strelica), P(9, '$DIMTXT'), P(40, st.tekst), P(9, '$DIMEXO'), P(40, st.odmak),
      P(9, '$DIMEXE'), P(40, st.preko), P(9, '$DIMGAP'), P(40, st.razmak), P(9, '$DIMTAD'), P(70, 1),
      P(9, '$DIMTIH'), P(70, 0), P(9, '$DIMTOH'), P(70, 0), P(9, '$DIMZIN'), P(70, 8),
      // R12 nema DIMDSEP u stilu, ali AutoCAD 2025 ga cita iz HEADER-a kao tekucu promenljivu (nova kota dobija zarez)
      P(9, '$DIMDSEP'), P(70, 44));
  }
  out.push(P(0, 'ENDSEC'));

  // --- TABLES: LTYPE (samo kad neki sloj nije pun), pa LAYER
  out.push(P(0, 'SECTION'), P(2, 'TABLES'));
  const tipovi = tipoviLinija(doc.layers);
  if (tipovi.length > 1) {
    out.push(P(0, 'TABLE'), P(2, 'LTYPE'), P(70, tipovi.length));
    for (const ime of tipovi) out.push(...ltypeToDxf(ime));
    out.push(P(0, 'ENDTAB'));
  }
  out.push(P(0, 'TABLE'), P(2, 'LAYER'), P(70, Object.keys(doc.layers).length));
  for (const l of Object.values(doc.layers)) {
    out.push(P(0, 'LAYER'), P(2, l.name), P(70, 0), P(62, colorIndex(l.color)), P(6, l.linetype || 'CONTINUOUS'));
  }
  out.push(P(0, 'ENDTAB'));
  out.push(P(0, 'ENDSEC'));

  // --- BLOCKS: izgled svake kote kao anonimni blok *D1, *D2... (samo kad ima kota) i zaglavlje (samo kad je zadato)
  const blokovi = new Map();
  const zag = doc.zaglavlje ? zaglavljeZa(doc.zaglavlje, doc.entities) : null;
  if (kote.length || zag) {
    out.push(P(0, 'SECTION'), P(2, 'BLOCKS'));
    kote.forEach((e, i) => { const ime = `*D${i + 1}`; blokovi.set(e, ime); out.push(...blokKote(e, ime)); });
    if (zag) out.push(...zag.blok);
    out.push(P(0, 'ENDSEC'));
  }

  // --- ENTITIES
  out.push(P(0, 'SECTION'), P(2, 'ENTITIES'));
  for (const e of doc.entities) {
    out.push(...(blokovi.has(e) ? kotaToDxf(e, blokovi.get(e)) : entityToDxf(e)));
  }
  if (zag) out.push(...zag.umetanje);
  out.push(P(0, 'ENDSEC'));
  out.push(P(0, 'EOF'));

  return toText(out);
}

/**
 * Tipovi linija koje pisac zna. Obrazac je u mm (crtez je u mm, $INSUNITS 4): pozitivno = crta,
 * negativno = razmak. CENTER (crta-tacka, ose) je isti kao na listu zadatka
 * (katalog/svg.js, stroke-dasharray 6 1 .5 1), pa u AutoCAD-u pri LTSCALE 1 izgleda kao na listu.
 * CONTINUOUS je ugradjen u AutoCAD, ali se upisuje u tabelu cim tabela postoji.
 */
const TIPOVI_LINIJA = {
  CONTINUOUS: { opis: 'Solid line', obrazac: [] },
  CENTER: { opis: 'Center ____ . ____ . ____', obrazac: [6, -1, 0.5, -1] },
  // F87: nevidljive ivice (sloj NEVIDLJIVE) i sopstveni slojevi iz Layer Manager-a; obrazac kao na listu Štampe (studio/stampa.js CRTICE)
  HIDDEN: { opis: 'Hidden __ __ __ __', obrazac: [3, -1.5] },
  DASHED: { opis: 'Dashed __ __ __ __', obrazac: [6, -1.5] },
};

/** Tipovi linija koje slojevi koriste: CONTINUOUS prvi, ostali po redu pojavljivanja. Nepoznat tip je greska
 *  (AutoCAD ne bi znao kako da ga nacrta). */
function tipoviLinija(layers) {
  const imena = ['CONTINUOUS'];
  for (const l of Object.values(layers || {})) {
    const t = String(l.linetype || 'CONTINUOUS').toUpperCase();
    if (!TIPOVI_LINIJA[t]) throw new Error(`dxf: nepoznat tip linije ${t} na sloju ${l.name}`);
    if (!imena.includes(t)) imena.push(t);
  }
  return imena;
}

/** Jedan zapis LTYPE tabele (R12): 72 = 65 ('A', poravnanje), 73 = broj elemenata, 40 = ukupna duzina, 49 = elementi. */
function ltypeToDxf(ime) {
  const { opis, obrazac } = TIPOVI_LINIJA[ime];
  const o = [P(0, 'LTYPE'), P(2, ime), P(70, 0), P(3, opis), P(72, 65), P(73, obrazac.length),
    P(40, fmt(obrazac.reduce((z, x) => z + Math.abs(x), 0)))];
  for (const x of obrazac) o.push(P(49, fmt(x)));
  return o;
}

/** AutoCAD ACI boje: 1-7 = crvena, zuta, zelena, cijan, plava, magenta, bela/crna (po pozadini); 8 = tamnosiva. */
function colorIndex(c) {
  if (typeof c === 'number') return c;
  const map = { red: 1, yellow: 2, green: 3, cyan: 4, blue: 5, magenta: 6, white: 7, black: 8 };
  return map[String(c).toLowerCase()] ?? 7;
}

function entityToDxf(e) {
  const o = [P(0, e.type)];
  if (e.layer) o.push(P(8, e.layer));
  switch (e.type) {
    case 'LINE':
      o.push(P(10, fmt(e.p1.x)), P(20, fmt(e.p1.y)), P(30, 0.0));
      o.push(P(11, fmt(e.p2.x)), P(21, fmt(e.p2.y)), P(31, 0.0));
      break;
    case 'CIRCLE':
      o.push(P(10, fmt(e.center.x)), P(20, fmt(e.center.y)), P(30, 0.0), P(40, fmt(e.r)));
      break;
    case 'ARC':
      o.push(P(10, fmt(e.center.x)), P(20, fmt(e.center.y)), P(30, 0.0), P(40, fmt(e.r)),
        P(50, fmt(deg(normAngle(e.startAngle)))), P(51, fmt(deg(normAngle(e.endAngle)))));
      break;
    case 'LWPOLYLINE': {
      o.push(P(100, 'AcDbPolyline'), P(90, e.vertices.length), P(70, e.closed ? 1 : 0));
      for (const v of e.vertices) { o.push(P(10, fmt(v.x)), P(20, fmt(v.y)), P(30, 0.0)); if (v.bulge) o.push(P(42, fmt(v.bulge))); }
      break;
    }
    case 'TEXT':   // F67: 50 = ugao u stepenima (samo kad nije 0, kao sto pise AutoCAD), 72 = 0 poravnanje Left
      o.push(P(10, fmt(e.p1.x)), P(20, fmt(e.p1.y)), P(30, 0.0),
        P(40, fmt(e.height || 2.5)), P(1, dxfEscape(e.text || '')));
      if (e.rotation) o.push(P(50, fmt(deg(normAngle(e.rotation)))));
      o.push(P(72, 0));
      break;
    case 'POINT':
      o.push(P(10, fmt(e.p1.x)), P(20, fmt(e.p1.y)), P(30, 0.0));
      break;
    case 'SOLID':   // razlozena puna srafura (R12 nema HATCH): cetvorougao 1-2-4-3, kao SOLID u AutoCAD-u
      e.tacke.forEach((t, i) => o.push(P(10 + i, fmt(t.x)), P(20 + i, fmt(t.y)), P(30 + i, 0.0)));
      break;
    default:
      break;
  }
  return o;
}

/** Kota koju pisac zna: linearna (13/14) ili precnik/poluprecnik (15) sa tackama definicije; ostale DIMENSION se ne pisu. */
const jeKotaZaDxf = KOTA.ispravna;

/** Znakovi koje studio prikazuje (Ø ° ±) nazad u kontrolne kodove AutoCAD-a, jer R12 DXF je ASCII. */
const uKodove = (t) => String(t || '').replace(/Ø/g, '%%c').replace(/°/g, '%%d').replace(/±/g, '%%p');

/** DIMENSION (R12): 2 = blok, 10 = tacka na kotnoj liniji, 11 = sredina teksta, 70 = vrsta, 1 = tekst, 13/14, 50 = ugao.
 *  Precnik i poluprecnik kao AutoCAD 2025 (v16_kote_R12.dxf): 70 = vrsta + 128 (tekst postavljen na 11), 15 = tacka
 *  na krugu, 40 = 0 (duzina vodjice; AutoCAD je pise 0 kad je polozaj teksta zadat), 10 = suprotna tacka (Ø) ili centar (R). */
function kotaToDxf(e, blok) {
  const k = e.kota, c = KOTA.crtez(e);
  const o = [P(0, 'DIMENSION')];
  if (e.layer) o.push(P(8, e.layer));
  o.push(P(2, blok), P(10, fmt(e.p1.x)), P(20, fmt(e.p1.y)), P(30, 0.0));
  if (c) {
    const t = c.tekst, sr = { x: t.p.x - Math.sin(t.ugao) * t.visina / 2, y: t.p.y + Math.cos(t.ugao) * t.visina / 2 };
    o.push(P(11, fmt(sr.x)), P(21, fmt(sr.y)), P(31, 0.0));
  }
  const radijalna = KOTA.jeRadijalna(k);
  o.push(P(70, radijalna ? k.vrsta + 128 : k.vrsta));
  if (e.text) o.push(P(1, dxfEscape(uKodove(e.text))));
  if (radijalna) o.push(P(15, fmt(k.d15.x)), P(25, fmt(k.d15.y)), P(35, 0.0), P(40, 0.0));
  else o.push(P(13, fmt(k.d13.x)), P(23, fmt(k.d13.y)), P(33, 0.0), P(14, fmt(k.d14.x)), P(24, fmt(k.d14.y)), P(34, 0.0));
  if (k.vrsta === 0 && k.ugao) o.push(P(50, fmt(deg(k.ugao))));
  o.push(...dopunaStila(e));
  return o;
}

/**
 * Dopuna stila na samoj koti (XDATA ACAD/DSTYLE), kao sto AutoCAD 2025 pise R12 kotu ciji se stil razlikuje od STANDARD.
 * Bez nje AutoCAD kotu koju ponovo nacrta (pomeranje tacke, hvataljka) crta stilom STANDARD: tacka i 4 decimale
 * (12.5000), jer $DIM u HEADER-u menja samo tekuce promenljive, a DIMDSEP/DIMDEC ne postoje u R12 tabeli DIMSTYLE.
 * Kod promenljive (1070) pa vrednost: 1040 za realne, 1070 za cele. 278 DIMDSEP = 44 (','), 271 DIMDEC = 2, 78 DIMZIN = 8.
 * F78: realne velicine su stil te kote (ISO-25 puta kota.razmera), istim kodovima kao i do sada; DIMSCALE se ne pise.
 */
function dopunaStila(e) {
  const st = KOTA.stilKote(e), o = [P(1001, 'ACAD'), P(1000, 'DSTYLE'), P(1002, '{')];
  const realne = [[41, st.strelica], [42, st.odmak], [44, st.preko], [140, st.tekst], [147, st.razmak]];
  const cele = [[73, 0], [74, 0], [77, 1], [78, 8], [271, 2], [278, 44]];
  for (const [kod, v] of realne) o.push(P(1070, kod), P(1040, v));
  for (const [kod, v] of cele) o.push(P(1070, kod), P(1070, v));
  o.push(P(1002, '}'));
  return o;
}

/** Anonimni blok kote: isto sto studio crta (core/kota.js crtez): LINE, SOLID (trougao: teme 4 = teme 3), TEXT centriran.
 *  Boja 0 = BYBLOCK, kao u bloku koji pise AutoCAD. */
function blokKote(e, ime) {
  const sloj = e.layer || '0', c = KOTA.crtez(e);
  const o = [P(0, 'BLOCK'), P(8, '0'), P(2, ime), P(70, 1), P(10, 0.0), P(20, 0.0), P(30, 0.0), P(3, ime)];
  const T = (p, kx, ky) => [P(kx, fmt(p.x)), P(ky, fmt(p.y)), P(kx + 20, 0.0)];
  if (c) {
    for (const [a, b] of c.duzi) o.push(P(0, 'LINE'), P(8, sloj), P(62, 0), ...T(a, 10, 20), ...T(b, 11, 21));
    for (const [v, b1, b2] of c.strelice) o.push(P(0, 'SOLID'), P(8, sloj), P(62, 0), ...T(v, 10, 20), ...T(b1, 11, 21), ...T(b2, 12, 22), ...T(b2, 13, 23));
    const t = c.tekst;
    o.push(P(0, 'TEXT'), P(8, sloj), P(62, 0), ...T(t.p, 10, 20), P(40, fmt(t.visina)), P(1, dxfEscape(uKodove(t.s))));
    if (t.ugao) o.push(P(50, fmt(deg(t.ugao))));
    o.push(P(72, 1), ...T(t.p, 11, 21));
  }
  o.push(P(0, 'ENDBLK'), P(8, '0'));
  return o;
}

const fmt = (n) => (typeof n === 'number' ? Number(n.toFixed(6)).toString() : '0.0');

/**
 * Zaglavlje kao blok sa atributima (F20), isto kao sto AutoCAD 2025 pise R12 (tests/acad2025/v01_attr_attrib_R12.dxf):
 * BLOCK ZAGLAVLJE (70 = 2: blok ima atribute) sa okvirom (LINE), natpisima (TEXT) i ATTDEF (2 oznaka, 3 upit,
 * 1 podrazumevana vrednost), pa u ENTITIES INSERT sa 66 = 1, ATTRIB za svako polje (1 vrednost, 2 oznaka) i SEQEND.
 * Tako student u AutoCAD-u dvoklikom (EATTEDIT) upise ime, a predaja indeks cita iz atributa INDEKS (predaja/acad.js oznake).
 * Zaglavlje ide ispod crteza (levo poravnato), da ne preklapa poglede; sve je na sloju 0.
 * @param {{polja:{oznaka:string, upit?:string, natpis?:string, vrednost?:string}[], ime?:string, polozaj?:{x:number,y:number}}} z
 */
const ZAG = { sirina: 90, red: 6, visina: 2.5, kolona: 22 };
/**
 * Geometrija zaglavlja u mm — jedan izvor i za platno studija (F21) i za DXF blok (zaglavljeZa):
 * okvir sirine ZAG.sirina i visine redova ZAG.red, donji levi ugao u `baza` (ispod najnize tacke
 * crteza, levo poravnato); svaki red ima natpis (x = 1.5) i polje vrednosti (x = ZAG.kolona).
 * @returns {{ime:string, baza:{x:number,y:number}, sirina:number, visina:number, red:number,
 *   kolona:number, visinaTeksta:number, polja:{oznaka:string,natpis:string,upit:string,vrednost:string,y:number}[]}}
 */
function zaglavljeGeometrija(z, entities) {
  const polja = (z.polja || []).filter((p) => p && /^[A-Z][A-Z0-9_-]*$/.test(String(p.oznaka || '')));
  if (!polja.length) throw new Error('dxf: zaglavlje bez polja (oznaka velikim slovima)');
  // razmera: crtez u cm ima 10 puta vece brojeve, pa je i zaglavlje 10 puta vece (inace bi bilo tacka ispod kuce)
  const k = z.razmera > 0 ? Number(z.razmera) : 1, red = ZAG.red * k;
  const ime = String(z.ime || 'ZAGLAVLJE').toUpperCase(), h = polja.length * red;
  const baza = z.polozaj || ispodCrteza(entities, h, 15 * k);
  return {
    ime, baza, razmera: k, sirina: ZAG.sirina * k, visina: h, red, kolona: ZAG.kolona * k, visinaTeksta: ZAG.visina * k, uvlaka: 1.5 * k,
    polja: polja.map((p, i) => ({
      oznaka: p.oznaka, natpis: p.natpis || p.oznaka, upit: p.upit || p.oznaka, vrednost: p.vrednost || '',
      y: h - (i + 1) * red + (red - ZAG.visina * k) / 2,
    })),
  };
}

/**
 * Pravougaonik jednog polja zaglavlja u svetskim koordinatama (mm) — za klik na platnu (F23):
 * redovi idu od vrha okvira nadole (polja[0] je najvise), vrednost polja je u koloni `kolona`.
 * @returns {{oznaka:string, x:number, y:number, sirina:number, visina:number}|null}
 */
function poljeZaglavlja(zg, oznaka) {
  const i = zg.polja.findIndex((p) => p.oznaka === oznaka);
  if (i < 0) return null;
  const vrhY = zg.baza.y + zg.visina - i * zg.red;
  return { oznaka, x: zg.baza.x, y: vrhY - zg.red, sirina: zg.sirina, visina: zg.red };
}

function zaglavljeZa(z, entities) {
  const g = zaglavljeGeometrija(z, entities);
  const h = g.visina, baza = g.baza;
  const T = (x, y) => [P(10, fmt(x)), P(20, fmt(y)), P(30, 0.0)];
  const L = (a, b, c, d) => [P(0, 'LINE'), P(8, '0'), ...T(a, b), P(11, fmt(c)), P(21, fmt(d)), P(31, 0.0)];
  const blok = [P(0, 'BLOCK'), P(8, '0'), P(2, g.ime), P(70, 2), P(10, 0.0), P(20, 0.0), P(30, 0.0), P(3, g.ime)];
  blok.push(...L(0, 0, g.sirina, 0), ...L(g.sirina, 0, g.sirina, h), ...L(g.sirina, h, 0, h), ...L(0, h, 0, 0));
  const umetanje = [P(0, 'INSERT'), P(8, '0'), P(66, 1), P(2, g.ime), ...T(baza.x, baza.y)];
  g.polja.forEach((p, i) => {
    if (i) blok.push(...L(0, h - i * g.red, g.sirina, h - i * g.red));
    blok.push(P(0, 'TEXT'), P(8, '0'), ...T(g.uvlaka, p.y), P(40, fmt(g.visinaTeksta)), P(1, dxfEscape(p.natpis)));
    blok.push(P(0, 'ATTDEF'), P(8, '0'), ...T(g.kolona, p.y), P(40, fmt(g.visinaTeksta)), P(1, ''),
      P(3, dxfEscape(p.upit)), P(2, p.oznaka), P(70, 0));
    umetanje.push(P(0, 'ATTRIB'), P(8, '0'), ...T(baza.x + g.kolona, baza.y + p.y), P(40, fmt(g.visinaTeksta)),
      P(1, dxfEscape(p.vrednost)), P(2, p.oznaka), P(70, 0));
  });
  blok.push(P(0, 'ENDBLK'), P(8, '0'));
  umetanje.push(P(0, 'SEQEND'), P(8, '0'));
  return { blok, umetanje, baza };
}

/** Donji levi ugao zaglavlja: 15 mm ispod najnize tacke crteza, poravnato sa levom ivicom (prazan crtez: 0, -visina). */
function ispodCrteza(entities, h, razmak = 15) {
  let minX = Infinity, minY = Infinity;
  const dodaj = (p, r = 0) => {
    if (!p) return;
    const x = p.x - r, y = p.y - r;
    if (Number.isFinite(x) && Number.isFinite(y)) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
    }
  };
  for (const e of entities || []) {
    if (e.center) dodaj(e.center, e.r || 0);
    for (const k of ['p1', 'p2']) dodaj(e[k]);
    for (const v of e.vertices || []) dodaj(v);
    if (e.kota) for (const k of ['d13', 'd14', 'd15']) dodaj(e.kota[k]);
  }
  return Number.isFinite(minX) ? { x: minX, y: minY - razmak - h } : { x: 0, y: -h };
}

function toText(pairs) {
  return pairs.map((p) => `${p.code}\n${p.value}`).join('\n') + '\n';
}

/* ------------------------------------------------------------------- READ */

/**
 * parseDxfDoc(text) -> { entities, layers, ltypes, upozorenja, ...makeDoc }
 *
 * Cita ASCII DXF koji pise ovaj modul (R12) i DXF koji pise AutoCAD (R12 i 2018/AC1032),
 * provereno na probi 46_f2_tabele (AutoCAD 2025, 03.12.2026):
 * - TABLES/LAYER: ime, boja (62; negativna = sloj iskljucen), tip linije (6, velikim slovima),
 *   debljina (370 u stotim delovima mm; negativna = podrazumevana), zamrznut (70 bit 1).
 *   Sloj koji entitet koristi, a nema ga u tabeli (R12 to dozvoljava), dobija podrazumevani stil.
 * - TABLES/LTYPE: ime -> { opis, obrazac } (49: crta > 0, razmak < 0), isti oblik kao TIPOVI_LINIJA.
 * - Entitet: boja (62, osim BYLAYER 256) i tip linije (6, osim BYLAYER) samo kad su upisani.
 * - LWPOLYLINE i R12 POLYLINE/VERTEX/SEQEND -> { type: 'LWPOLYLINE', vertices, closed };
 *   ispupcenje segmenta (42) ide u teme kao `bulge`, samo kad nije 0.
 * - OCS: CIRCLE/ARC/LWPOLYLINE/TEXT sa ekstruzijom (0,0,-1) prevode se u WCS (x -> -x; luk menja
 *   smer: [s,e] -> [pi-e, pi-s]; bulge menja znak). LINE i POINT su vec u WCS.
 *   Kosa ekstruzija nije 2D crtez: entitet se preskace uz upozorenje.
 * - Papirni prostor (67 = 1) i 3D mreze (POLYLINE 70 & 16|64) se preskacu uz upozorenje.
 * - BLOCKS (F15): svaki blok -> doc.blokovi[IME] = { baza, entities } istim citanjem kao ENTITIES
 *   (OCS, bulge, POLYLINE), bez upozorenja i bez papirnog prostora. INSERT nosi blok (2), razmeru
 *   X/Y (41/42), ugao (50) i `ogledalo` kad je ekstruzija (0,0,-1) (lokalna osa Y bloka tada ide u -Y).
 *   Razvijanje bloka u svetske koordinate radi predaja/acad.js (samo anonimni *U, npr. CENTERMARK).
 */
function parseDxfDoc(text) {
  const lines = String(text).split(/\r?\n/);
  const pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = parseInt(lines[i].trim(), 10);
    if (Number.isNaN(code)) continue;
    pairs.push({ code, value: lines[i + 1].trim() });
  }
  const doc = makeDoc();
  doc.ltypes = {};
  doc.upozorenja = [];
  doc.blokovi = {};
  let blok = null;   // tekuci blok u sekciji BLOCKS
  const broj = (v) => parseFloat(v);
  const ceo = (v) => parseInt(v, 10);
  let section = null;
  let headerVar = null;
  let tabela = null; // ime tabele u TABLES (LAYER, LTYPE, ...)
  let zapis = null;  // tekuci zapis tabele
  let cur = null;    // tekuci entitet
  let teme = null;   // temena R12 POLYLINE (VERTEX ... SEQEND)
  let nosilac = null; // poslednji INSERT: ATTRIB-i koji slede (do SEQEND) su vrednosti njegovih atributa
  doc.papir = [];     // tekst i INSERT sa atributima iz papirnog prostora (zaglavlje na listu)

  const zatvoriZapis = () => {
    const z = zapis; zapis = null;
    if (!z || z.name === undefined) return;
    if (z.vrsta === 'LAYER') {
      const l = noviSloj(z.name);
      if (z.color !== undefined) { l.color = Math.abs(z.color); if (z.color < 0) l.iskljucen = true; }
      if (z.linetype) l.linetype = z.linetype.toUpperCase();
      if (z.lineweight !== undefined && z.lineweight >= 0) l.lineweight = z.lineweight;
      if (z.flags & 1) l.zamrznut = true;
      doc.layers[l.name] = l;
    } else {
      const ime = z.name.toUpperCase();
      // BYBLOCK i BYLAYER (AutoCAD 2018 ih upisuje u tabelu) nisu tipovi koji se crtaju, vec upucivanja
      if (ime !== 'BYBLOCK' && ime !== 'BYLAYER') doc.ltypes[ime] = { opis: z.opis || '', obrazac: z.obrazac };
    }
  };

  /** OCS -> WCS; false = entitet nije u ravni crteza. */
  const uWcs = (e, upozorenja = doc.upozorenja) => {
    const n = e.ocs; delete e.ocs;
    if (!n) return true;
    const uOsiZ = Math.abs(n.x) < 1e-9 && Math.abs(n.y) < 1e-9;
    if (uOsiZ && n.z > 0) return true;
    if (!uOsiZ || !(n.z < 0)) {
      upozorenja.push(`${e.type} na sloju ${e.layer || '0'}: ekstruzija (${n.x}, ${n.y}, ${n.z}) nije ravan crteza, preskocen`);
      return false;
    }
    // ekstruzija (0,0,-1): osa X objekta = -X sveta, Y = Y sveta
    if (e.type === 'LINE' || e.type === 'POINT') return true;
    // DIMENSION: tacke 10/13/14/15 su vec u WCS, samo sredina teksta (11) je u OCS
    if (e.type === 'DIMENSION') { if (e.p2) e.p2.x = -e.p2.x; return true; }
    if (e.center) e.center.x = -e.center.x;
    if ((e.type === 'TEXT' || e.type === 'ATTRIB' || e.type === 'ATTDEF') && e.p1) e.p1.x = -e.p1.x;
    if (e.type === 'SOLID' || e.type === 'TRACE') for (const t of [e.p1, e.p2, e.p3, e.p4]) if (t) t.x = -t.x;
    // INSERT: tacka umetanja se ogleda, osa X bloka ide u -X sveta (ugao a -> pi - a)
    if (e.type === 'INSERT') { if (e.p1) e.p1.x = -e.p1.x; e.startAngle = normAngle(Math.PI - (e.startAngle || 0)); e.ogledalo = true; }
    if (e.type === 'ARC') {
      const s = e.startAngle, k = e.endAngle;
      e.startAngle = normAngle(Math.PI - k);
      e.endAngle = normAngle(Math.PI - s);
    }
    if (e.vertices) for (const v of e.vertices) { v.x = -v.x; if (v.bulge) v.bulge = -v.bulge; }
    return true;
  };

  const flush = () => {
    const e = cur; cur = null; teme = null;
    if (!e) return;
    if (e.type === 'BLOCK') { blok = { baza: e.p1 || { x: 0, y: 0 }, entities: [] }; doc.blokovi[String(e.blokIme || '').toUpperCase()] = blok; return; }
    if (e.type === 'ENDBLK') { blok = null; return; }
    // ATTRIB nije samostalan objekat: vrednost atributa INSERT-a koji mu prethodi (i u papirnom prostoru)
    if (e.type === 'ATTRIB' && nosilac) { delete e.papir; uWcs(e, []); (nosilac.atributi = nosilac.atributi || []).push(e); return; }
    nosilac = null;
    const { papir, mreza } = e;
    delete e.papir; delete e.mreza; delete e.r12;
    if (section === 'BLOCKS') {   // sadrzaj bloka: bez upozorenja (ne crta se dok ga INSERT ne umetne)
      if (blok && !papir && !mreza && uWcs(e, [])) { blok.entities.push(e); if (e.type === 'INSERT') nosilac = e; }
      return;
    }
    // zaglavlje na listu (layout): tekst i INSERT sa atributima su izvor indeksa, ne crtez
    if (papir && (e.type === 'INSERT' || typeof e.text === 'string') && uWcs(e, [])) { doc.papir.push(e); if (e.type === 'INSERT') nosilac = e; }
    if (papir) { doc.upozorenja.push(`${e.type} na sloju ${e.layer || '0'}: papirni prostor, preskocen`); return; }
    if (mreza) { doc.upozorenja.push(`POLYLINE na sloju ${e.layer || '0'}: 3D mreza, preskocena`); return; }
    if (!uWcs(e)) return;
    const u = addEntity(doc, e);
    if (u.type === 'INSERT') nosilac = u;
  };

  const uEnt = () => section === 'ENTITIES' || section === 'BLOCKS';
  for (let i = 0; i < pairs.length; i++) {
    const { code, value } = pairs[i];
    if (code === 0) {
      if (value === 'SECTION') { section = pairs[i + 1] ? pairs[i + 1].value : null; i++; continue; }
      if (section === 'TABLES') {
        zatvoriZapis();
        if (value === 'TABLE') {
          tabela = pairs[i + 1] && pairs[i + 1].code === 2 ? pairs[i + 1].value : null;
          i++;
          continue;
        }
        if (value === 'ENDTAB') { tabela = null; continue; }
        if (value === tabela && (value === 'LAYER' || value === 'LTYPE')) { zapis = { vrsta: value, obrazac: [] }; continue; }
      }
      if (uEnt()) {
        if (value === 'VERTEX' && teme) { teme.push({ x: 0, y: 0 }); continue; }
        if (value === 'SEQEND' && teme) { flush(); continue; }
        flush();
        if (value === 'SEQEND') { nosilac = null; continue; }   // kraj atributa INSERT-a: nije objekat
      }
      if (value === 'ENDSEC') { section = null; tabela = null; headerVar = null; continue; }
      if (value === 'EOF') break;
      if (uEnt()) {
        if (value === 'LWPOLYLINE' || value === 'POLYLINE') {
          cur = { type: 'LWPOLYLINE', vertices: [], closed: false };
          if (value === 'POLYLINE') { cur.r12 = true; teme = cur.vertices; }
        } else cur = { type: value };
      }
      continue;
    }
    if (section === 'HEADER') {
      if (code === 9) { headerVar = String(value || '').toUpperCase(); continue; }
      if (headerVar === '$INSUNITS' && code === 70) doc.insunits = ceo(value);
      else if (headerVar === '$LTSCALE' && code === 40) { const v = broj(value); if (Number.isFinite(v) && v > 0) doc.ltscale = v; }
      continue;
    }
    if (section === 'TABLES') {
      if (!zapis) continue;
      switch (code) {
        case 2: zapis.name = value; break;
        case 3: zapis.opis = value; break;
        case 6: zapis.linetype = value; break;
        case 62: zapis.color = ceo(value); break;
        case 70: zapis.flags = ceo(value); break;
        case 370: zapis.lineweight = ceo(value); break;
        case 49: zapis.obrazac.push(broj(value)); break;
        default: break;
      }
      continue;
    }
    if (!uEnt() || !cur) continue;
    // R12 POLYLINE: posle prvog VERTEX-a kodovi 10/20/42 pripadaju temenu, ostalo se zanemaruje
    if (teme && teme.length) {
      const t = teme[teme.length - 1];
      if (code === 10) t.x = broj(value);
      else if (code === 20) t.y = broj(value);
      else if (code === 42) { const b = broj(value); if (b) t.bulge = b; }
      continue;
    }
    const kruzni = cur.type === 'CIRCLE' || cur.type === 'ARC';
    const ocs = () => (cur.ocs = cur.ocs || { x: 0, y: 0, z: 1 });
    // DIMENSION: tacke definicije 13/14 (pocetak pomocnih linija), 15 (tacka na krugu), 10 (linija kote ili centar),
    // vrsta = 70 & 7 (0 rotirana, 1 poravnata, 2 ugaona, 3 precnik, 4 poluprecnik, 5 ugaona 3 tacke, 6 ordinata), 50 ugao rotirane
    if (cur.type === 'DIMENSION') {
      const k = (cur.kota = cur.kota || { vrsta: 0, ugao: 0 });
      const t = (ime) => (k[ime] = k[ime] || { x: 0, y: 0 });
      switch (code) {
        case 13: t('d13').x = broj(value); continue;
        case 23: t('d13').y = broj(value); continue;
        case 14: t('d14').x = broj(value); continue;
        case 24: t('d14').y = broj(value); continue;
        case 15: t('d15').x = broj(value); continue;
        case 25: t('d15').y = broj(value); continue;
        case 70: k.vrsta = ceo(value) & 7; continue;
        case 50: k.ugao = (broj(value) * Math.PI) / 180; continue;
        case 42: k.mera = broj(value); continue;
        case 3: k.stil = value; continue;
        default: break;
      }
    }
    switch (code) {
      case 8: cur.layer = value; break;
      case 6: if (value.toUpperCase() !== 'BYLAYER') cur.linetype = value.toUpperCase(); break;
      case 62: if (ceo(value) !== 256) cur.color = ceo(value); break;
      case 67: if (ceo(value) === 1) cur.papir = true; break;
      case 10:
        if (cur.r12) break; // tacka zaglavlja POLYLINE (uvek 0,0) nije teme
        if (cur.vertices) cur.vertices.push({ x: broj(value), y: 0 });
        else if (kruzni) cur.center = { x: broj(value), y: 0 };
        else cur.p1 = { x: broj(value), y: 0 };
        break;
      case 20: {
        if (cur.r12) break;
        const t = cur.vertices ? cur.vertices[cur.vertices.length - 1] : kruzni ? cur.center : cur.p1;
        if (t) t.y = broj(value);
        break;
      }
      case 11: cur.p2 = { x: broj(value), y: 0 }; break;
      case 21: if (cur.p2) cur.p2.y = broj(value); break;
      // SOLID/TRACE (strelica rasturene kote): trece i cetvrto teme
      case 12: if (cur.type === 'SOLID' || cur.type === 'TRACE') cur.p3 = { x: broj(value), y: 0 }; break;
      case 22: if (cur.p3) cur.p3.y = broj(value); break;
      case 13: if (cur.type === 'SOLID' || cur.type === 'TRACE') cur.p4 = { x: broj(value), y: 0 }; break;
      case 23: if (cur.p4) cur.p4.y = broj(value); break;
      case 40: if (kruzni) cur.r = broj(value); else if (!cur.vertices) cur.height = broj(value); break;
      case 42:
        if (cur.type === 'INSERT') { cur.razmeraY = broj(value); break; }
        if (cur.vertices && cur.vertices.length) {
          const b = broj(value);
          if (b) cur.vertices[cur.vertices.length - 1].bulge = b;
        }
        break;
      // INSERT (strelica rasturene kote je blok _Oblique, _Dot...): ime bloka i razmera po X
      case 2:
        if (cur.type === 'INSERT') cur.blok = value;
        else if (cur.type === 'BLOCK') cur.blokIme = value;
        else if (cur.type === 'ATTRIB' || cur.type === 'ATTDEF') cur.oznaka = value;   // tag atributa (INDEKS, VEZBA...)
        break;
      case 3: if (cur.type === 'ATTDEF') cur.upit = value; break;
      case 41: if (cur.type === 'INSERT') cur.razmera = broj(value); break;
      case 50: if (cur.type === 'TEXT') cur.rotation = (broj(value) * Math.PI) / 180; else cur.startAngle = (broj(value) * Math.PI) / 180; break;
      case 51: cur.endAngle = (broj(value) * Math.PI) / 180; break;
      case 70:
        // ATTRIB/ATTDEF: 1 nevidljiv, 2 konstantan, 4 provera, 8 unapred zadat
        if (cur.type === 'ATTRIB' || cur.type === 'ATTDEF') { cur.zastavice = ceo(value); break; }
        if (cur.vertices) {
          const f = ceo(value);
          cur.closed = (f & 1) === 1;
          if (cur.r12 && (f & (16 | 64))) cur.mreza = true;
        }
        break;
      case 210: ocs().x = broj(value); break;
      case 220: ocs().y = broj(value); break;
      case 230: ocs().z = broj(value); break;
      case 1: cur.text = izUnicodeKoda(value); break;
      default: break;
    }
  }
  flush();
  zatvoriZapis();
  for (const e of doc.entities) if (!doc.layers[e.layer]) doc.layers[e.layer] = noviSloj(e.layer);
  return doc;
}

/**
 * parseDxf(text) -> niz entiteta (praktican API za nastavne zadatke).
 * parseDxfDoc(text) -> { entities, layers, ... } (puni model dokumenta).
 */
function parseDxf(text) {
  return parseDxfDoc(text).entities;
}

/**
 * entitiesToDxf prihvati i niz entiteta i doc objekat.
 * layers se izvode iz entiteta ako nisu dati (svaki sloj dobija podrazumevani stil).
 */
function normalizeInput(input) {
  if (Array.isArray(input)) {
    const layers = {};
    for (const name of ['0', ...input.map((e) => e.layer || '0')]) if (!layers[name]) layers[name] = noviSloj(name);
    return { entities: input, layers };
  }
  if (input && Array.isArray(input.entities)) {
    return { entities: input.entities, layers: input.layers || { '0': noviSloj('0') }, zaglavlje: input.zaglavlje || null, jedinice: input.jedinice || 'mm',
      ltscale: Number.isFinite(input.ltscale) && input.ltscale > 0 && input.ltscale !== 1 ? input.ltscale : null };
  }
  return { entities: [], layers: {} };
}

module.exports = { entitiesToDxf, parseDxf, parseDxfDoc, colorIndex, TIPOVI_LINIJA, zaglavljeZa, zaglavljeGeometrija, poljeZaglavlja };

};
  defs["katalog/vezbe.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / katalog / vezbe.js
 * Katalog vezbi "tri projekcije -> precrtaj" (originalne vezbe cad-lab, mere u mm).
 * Telo: slojevi[k][j] je red celija na visini k (odozdo), dubini j (j=0 = PREDNJI red),
 * znak po x (levo -> desno); '#' puno, '.' prazno.
 * parametri: ime -> [min, max, korak]; mera za studenta se bira iz indeksa (projekcije.parametriZa).
 */

const VEZBE = [
  {
    id: 'V01', nivo: 1, naziv: 'Kvadar',
    cilj: 'LINE sa relativnim koordinatama (@a,0), zatvoren pravougaonik, tri pogleda u metodi E.',
    komande: ['LINE', 'RECTANG', 'OSNAP', 'ORTHO'],
    parametri: { a: [40, 90, 5], b: [20, 50, 5], c: [15, 40, 5] },
    telo: { dx: ['a'], dy: ['b'], dz: ['c'], slojevi: [['#']] },
  },
  {
    id: 'V02', nivo: 1, naziv: 'L-profil',
    cilj: 'Stepen vidljiv spreda; poravnanje pogleda po ordinalama (ORTHO + OSNAP Endpoint).',
    komande: ['LINE', 'OFFSET', 'TRIM', 'LAYER'],
    parametri: { a: [20, 45, 5], b: [20, 45, 5], c: [20, 50, 5], d: [10, 25, 5], e: [10, 30, 5] },
    telo: { dx: ['a', 'b'], dy: ['c'], dz: ['d', 'e'], slojevi: [['##'], ['#.']] },
  },
  {
    id: 'V03', nivo: 1, naziv: 'Stepenik pozadi',
    cilj: 'Prva nevidljiva ivica u prednjem izgledu: sloj NEVIDLJIVE sa tipom linije HIDDEN.',
    komande: ['LAYER', 'LINETYPE', 'LINE'],
    parametri: { a: [40, 80, 5], b: [15, 30, 5], c: [15, 30, 5], d: [10, 25, 5], e: [10, 25, 5] },
    telo: { dx: ['a'], dy: ['b', 'c'], dz: ['d', 'e'], slojevi: [['#', '#'], ['#', '.']] },
  },
  {
    id: 'V04', nivo: 2, naziv: 'Obrnuti T-blok',
    cilj: 'Simetrija: MIRROR polovine pogleda oko ose.',
    komande: ['LINE', 'MIRROR', 'OFFSET'],
    parametri: { s: [15, 30, 5], m: [15, 35, 5], d: [20, 45, 5], h1: [10, 20, 5], h2: [15, 35, 5] },
    telo: { dx: ['s', 'm', 's'], dy: ['d'], dz: ['h1', 'h2'], slojevi: [['###'], ['.#.']] },
  },
  {
    id: 'V05', nivo: 2, naziv: 'U-kanal',
    cilj: 'Zleb kroz celu dubinu: OFFSET od ivice, TRIM viska.',
    komande: ['OFFSET', 'TRIM', 'MIRROR', 'LAYER'],
    parametri: { z: [10, 20, 5], o: [15, 35, 5], d: [25, 60, 5], h1: [10, 20, 5], h2: [10, 25, 5] },
    telo: { dx: ['z', 'o', 'z'], dy: ['d'], dz: ['h1', 'h2'], slojevi: [['###'], ['#.#']] },
  },
  {
    id: 'V06', nivo: 2, naziv: 'Stepenice (tri gazista)',
    cilj: 'Ponavljanje mera: COPY/ARRAY gazista i ucitavanje lanca kota.',
    komande: ['LINE', 'COPY', 'ARRAY'],
    parametri: { g: [15, 30, 5], d: [25, 50, 5], h: [10, 20, 5] },
    telo: { dx: ['g', 'g', 'g'], dy: ['d'], dz: ['h', 'h', 'h'], slojevi: [['###'], ['.##'], ['..#']] },
  },
  {
    id: 'V07', nivo: 3, naziv: 'Ugaoni izrez',
    cilj: 'Izrez prednjeg desnog gornjeg ugla: ista ivica u tri pogleda (provera ordinala).',
    komande: ['LINE', 'OFFSET', 'TRIM', 'XLINE', 'LAYER'],
    parametri: { a: [25, 50, 5], b: [15, 30, 5], c: [15, 30, 5], d: [20, 40, 5], e: [15, 25, 5], f: [10, 25, 5] },
    telo: { dx: ['a', 'b'], dy: ['c', 'd'], dz: ['e', 'f'], slojevi: [['##', '##'], ['#.', '##']] },
  },
  {
    id: 'V08', nivo: 3, naziv: 'Ploca sa prolaznim otvorom',
    cilj: 'Otvor odozgo do dna: vidljiv u osnovi, nevidljiv u prednjem i bocnom izgledu.',
    komande: ['RECTANG', 'OFFSET', 'LAYER', 'LINETYPE'],
    parametri: { a: [10, 25, 5], b: [15, 35, 5], c: [10, 20, 5], d: [15, 30, 5], h: [10, 30, 5] },
    telo: { dx: ['a', 'b', 'a'], dy: ['c', 'd', 'c'], dz: ['h'], slojevi: [['###', '#.#', '###']] },
  },
  {
    id: 'V09', nivo: 3, naziv: 'Slepi dzep',
    cilj: 'Dzep ne ide do dna: razlika dubine u nevidljivim linijama.',
    komande: ['RECTANG', 'OFFSET', 'TRIM', 'LAYER', 'LINETYPE'],
    parametri: { a: [10, 20, 5], b: [20, 40, 5], c: [10, 20, 5], d: [15, 30, 5], h1: [10, 20, 5], h2: [10, 20, 5] },
    telo: { dx: ['a', 'b', 'a'], dy: ['c', 'd', 'c'], dz: ['h1', 'h2'], slojevi: [['###', '###', '###'], ['###', '#.#', '###']] },
  },
  {
    id: 'V10', nivo: 4, naziv: 'Krst sa glavom',
    cilj: 'Krstast osnovni oblik i centralni stub: simetrija po dve ose.',
    komande: ['MIRROR', 'OFFSET', 'TRIM', 'OSNAP'],
    parametri: { a: [10, 25, 5], b: [15, 30, 5], c: [10, 25, 5], d: [15, 30, 5], h1: [10, 20, 5], h2: [10, 30, 5] },
    telo: { dx: ['a', 'b', 'a'], dy: ['c', 'd', 'c'], dz: ['h1', 'h2'], slojevi: [['.#.', '###', '.#.'], ['...', '.#.', '...']] },
  },
  {
    id: 'V11', nivo: 4, naziv: 'Viljuska',
    cilj: 'Krakovi iza visokog prednjeg dela: nevidljive ivice u prednjem izgledu, vidljive u osnovi.',
    komande: ['LINE', 'OFFSET', 'TRIM', 'MIRROR', 'LAYER'],
    parametri: { p: [10, 20, 5], g: [15, 30, 5], l1: [15, 25, 5], l2: [25, 50, 5], h1: [10, 20, 5], h2: [10, 25, 5] },
    telo: { dx: ['p', 'g', 'p'], dy: ['l1', 'l2'], dz: ['h1', 'h2'], slojevi: [['###', '#.#'], ['###', '...']] },
  },
  {
    id: 'V12', nivo: 4, naziv: 'Postolje sa zidom i rebrom',
    cilj: 'Tri visine i dve dubine: potpun skup vidljivih i nevidljivih ivica u sva tri pogleda.',
    komande: ['LINE', 'OFFSET', 'TRIM', 'MIRROR', 'LAYER', 'LINETYPE'],
    parametri: { a: [15, 30, 5], b: [15, 30, 5], c: [20, 35, 5], d: [15, 30, 5], h1: [10, 15, 5], h2: [15, 30, 5], h3: [10, 20, 5] },
    telo: { dx: ['a', 'b', 'a'], dy: ['c', 'd'], dz: ['h1', 'h2', 'h3'], slojevi: [['###', '###'], ['#.#', '###'], ['...', '.#.']] },
  },
  {
    id: 'V17', nivo: 3, naziv: 'Ploca sa zakosenim uglovima',
    cilj: 'CHAMFER 45 stepeni na dva prednja ugla pravougaonika u osnovi; kosa ravan daje pravu ivicu, pa prednji izgled dobija dve uspravne linije, a bocni izgled jednu.',
    komande: ['RECTANG', 'CHAMFER', 'LINE', 'OSNAP'],
    parametri: { a: [50, 90, 10], b: [30, 60, 10], h: [10, 25, 5], c: [5, 15, 5] },
    telo: { dx: ['a'], dy: ['b'], dz: ['h'], slojevi: [['#']],
      uglovi: [{ ugao: 'PL', tip: 'zakosi', r: 'c' }, { ugao: 'PD', tip: 'zakosi', r: 'c' }] },
  },
  // nivo 5: krug. valjci: uspravni valjak (tip 'valjak') ili prolazna rupa (tip 'rupa'); d je precnik.
  // Svaki valjak i rupa imaju osu (pogled.ose, sloj OSE) koju student crta crta-tackom.
  {
    id: 'V13', nivo: 5, naziv: 'Ploca sa rupom',
    cilj: 'Prolazna rupa: krug u osnovi (CIRCLE, centar + poluprecnik), konturne izvodnice rupe kao nevidljive linije u prednjem i bocnom izgledu; osa rupe na sloju OSE (krst u osnovi).',
    komande: ['RECTANG', 'CIRCLE', 'LAYER', 'LINETYPE'],
    parametri: { a: [50, 90, 10], b: [30, 60, 10], h: [10, 25, 5], d: [10, 20, 5] },
    telo: { dx: ['a'], dy: ['b'], dz: ['h'], slojevi: [['#']],
      valjci: [{ tip: 'rupa', x: (p) => p.a / 2, y: (p) => p.b / 2, d: 'd', z0: 0, z1: 'h' }] },
  },
  {
    id: 'V14', nivo: 5, naziv: 'Postolje sa valjkom',
    cilj: 'Valjak na postolju: krug u osnovi, pravougaonik valjka na postolju u prednjem i bocnom izgledu; centar kruga se hvata OSNAP-om (MID, CEN); osa valjka na sloju OSE u sva tri pogleda.',
    komande: ['LINE', 'CIRCLE', 'OSNAP', 'OFFSET', 'LAYER'],
    parametri: { a: [50, 80, 10], b: [40, 60, 10], h1: [10, 20, 5], d: [20, 30, 5], h2: [15, 35, 5] },
    telo: { dx: ['a'], dy: ['b'], dz: ['h1'], slojevi: [['#']],
      valjci: [{ tip: 'valjak', x: (p) => p.a / 2, y: (p) => p.b / 2, d: 'd', z0: 'h1', z1: (p) => p.h1 + p.h2 }] },
  },
  {
    id: 'V15', nivo: 5, naziv: 'Caura',
    cilj: 'Valjak sa prolaznom rupom: osnova su dva koncentricna kruga bez ijedne linije, rupa je nevidljiva u prednjem i bocnom izgledu; valjak i rupa dele jednu osu (sloj OSE).',
    komande: ['CIRCLE', 'LINE', 'LAYER', 'OSNAP'],
    parametri: { D: [40, 60, 10], d: [10, 25, 5], h: [20, 50, 5] },
    telo: { dx: [], dy: [], dz: [], slojevi: [],
      valjci: [{ tip: 'valjak', x: (p) => p.D / 2, y: (p) => p.D / 2, d: 'D', z0: 0, z1: 'h' },
        { tip: 'rupa', x: (p) => p.D / 2, y: (p) => p.D / 2, d: 'd', z0: 0, z1: 'h' }] },
  },
  {
    id: 'V16', nivo: 5, naziv: 'Ploca sa zaobljenim uglovima i rupama',
    cilj: 'FILLET R na sva cetiri ugla u osnovi, rupe u centrima zaobljenja (OSNAP CEN); zaobljenje u prednjem i bocnom izgledu nema linije (tangentan prelaz), rupe su nevidljive sa osama na sloju OSE.',
    komande: ['RECTANG', 'FILLET', 'CIRCLE', 'OSNAP', 'LAYER', 'LINETYPE'],
    parametri: { a: [60, 100, 10], b: [40, 70, 10], h: [10, 20, 5], R: [8, 12, 2], d: [6, 10, 2] },
    telo: { dx: ['a'], dy: ['b'], dz: ['h'], slojevi: [['#']],
      uglovi: ['PL', 'PD', 'ZL', 'ZD'].map((ugao) => ({ ugao, tip: 'zaobli', r: 'R' })),
      valjci: [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => ({ tip: 'rupa', x: (p) => (i ? p.a - p.R : p.R), y: (p) => (j ? p.b - p.R : p.R), d: 'd', z0: 0, z1: 'h' })) },
  },
];

module.exports = { VEZBE };

};
  defs["katalog/vezbe-ravne.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / katalog / vezbe-ravne.js
 * Ravne vezbe: jedan crtez sa stalnim merama (isti za sve indekse), bez tri projekcije.
 * Sluze za prvo upoznavanje komandi (V00, nedelja 0, na telefonu) i za osnovu vikendice u centimetrima (V20).
 * Ne ulaze u kurikulum ni u katalog projekcija (VEZBE), pa ih alati i testovi tri projekcije ne vide.
 *
 * Ocena je ista kao za projekcije (katalog/grader.js): ceo crtez je pogled `nacrt`, a tlocrt i bokocrt
 * su prazni. Crtez se poravnava po donjem levom uglu linija, pa nije vazno gde je nacrtan.
 *
 * Jedinica crteza je milimetar, osim kad vezba kaze drugacije (`jedinica: 'cm'`): tada studio pise tu jedinicu
 * uz koordinate i ocenu, zaglavlje je uvecano (`razmeraZaglavlja`), a DXF nosi $INSUNITS te jedinice.
 * Oznaka vezbe je uvek V + dve cifre: server predaja (Urbani zurnal) prima samo taj oblik.
 */

const PUN_PI = Math.PI;
const duz = (x1, y1, x2, y2) => ({ x1, y1, x2, y2 });
const natpis = (x, y, t, a = 'middle') => ({ x, y, t, a });

const RAVNE = [
  {
    id: 'V00', nivo: 0, naziv: 'Pločica sa ručkom (probna, telefon)', ravna: true,
    cilj: 'Probna vežba: pločica 100 × 60, okvir na 10 mm, otvor Ø30, dva otvora R5 i ručka R20. Mere su iste za sve.',
    komande: ['LINE', 'UNDO', 'OFFSET', 'TRIM', 'CIRCLE', 'ARC', 'RECTANG', 'ERASE', 'ZOOM'],
    uputstvo: 'uputstva/Vezba_00_telefon.html',
    poruka: 'Crtaj pločicu korak po korak; mere su u zadatku.',
    napomena: 'Obriši sve što nije deo pločice (npr. pravougaonik iz vežbe brisanja).',
    // koraci u panelu Zadatak (katalog/koraci.js): unos = sta se kuca, deo = koji deo ocekivanog crteza korak donosi
    koraci: [
      { naslov: 'Spoljna ivica 100 × 60 (LINE)', unos: ['L', '0,0', '@100,0', '@0,60', '@-100,0', 'C'],
        posle: '`C` (Close) zatvara oblik do prve tačke. Dugme Zum E prikaže ceo crtež.',
        autocad: 'Isto. Kad je uključen unos pored kursora (F12), druga tačka je pomak i bez @.', deo: { linije: [0, 1, 2, 3] } },
      { naslov: 'Unutrašnji okvir na 10 mm (OFFSET)', kako: '`O` ↵ `10` ↵, pa klik na donju ivicu i klik unutar pločice. Isto za desnu, gornju i levu ivicu, pa ↵.',
        posle: 'Svaka ivica dobija paralelnu liniju 10 mm unutra, sa kratkim prepustima na uglovima.',
        autocad: 'Isto: rastojanje, objekat, pa strana.', deo: { linije: [4, 5, 6, 7] } },
      { naslov: 'Odseci prepuste (TRIM)', kako: '`TR` ↵, pa klik na svaki od 8 kratkih prepusta; ↵ završava.',
        posle: 'Ostaje čist unutrašnji okvir 80 × 40.',
        autocad: 'Isto u AutoCAD-u 2025: `TR` ↵, pa klik na deo koji se odseca.', deo: { linije: [4, 5, 6, 7] }, bezViskaU: [0, 0, 100, 60] },
      { naslov: 'Otvor Ø30 (CIRCLE)', unos: ['C', '50,30', 'D', '30'],
        posle: 'Broj posle centra je poluprečnik; za prečnik se prvo kuca `D`.', autocad: 'Isto.', deo: { lukovi: [0] } },
      { naslov: 'Dva otvora R5', unos: ['C', '20,30', '5', '', '80,30', '5'],
        posle: 'Prazan ↵ ponavlja poslednju komandu.', autocad: 'Isto.', deo: { lukovi: [1, 2] } },
      { naslov: 'Ručka R20 (ARC kroz tri tačke)', unos: ['A', '30,60', '50,80', '70,60'],
        posle: 'Luk ide kroz početak, tačku na luku i kraj.', autocad: 'Isto.', deo: { lukovi: [3] } },
      { naslov: 'Vežbanje: izbor okvirom i brisanje', vezbanje: true,
        kako: '`REC` ↵ `120,0` ↵ `@40,60` ↵ crta pravougaonik pored pločice. Bez komande klikni u prazno levo ispod njega, pa desno iznad: plavi okvir (Window) bira samo ono što je celo unutra. Zatim `E` ↵ briše izabrano. Probaj i zdesna nalevo: zeleni okvir (Crossing) bira i ono što preseče. ↶ vraća.',
        autocad: 'Isto: klik, pa klik. Tamo je pravougaonik jedan objekat (polilinija), pa ga bira i jedan klik.' },
    ],
    crtez: {
      vidljive: [
        duz(0, 0, 100, 0), duz(100, 0, 100, 60), duz(100, 60, 0, 60), duz(0, 60, 0, 0),
        duz(10, 10, 90, 10), duz(90, 10, 90, 50), duz(90, 50, 10, 50), duz(10, 50, 10, 10),
      ],
      lukovi: [
        { cx: 50, cy: 30, r: 15 }, { cx: 20, cy: 30, r: 5 }, { cx: 80, cy: 30, r: 5 },
        { cx: 50, cy: 60, r: 20, a: 0, b: PUN_PI },
      ],
      sirina: 100, visina: 80,
      mere: [natpis(50, -9, '100'), natpis(-4, 30, '60', 'end'), natpis(50, 27, 'Ø30'), natpis(20, 38, 'R5'), natpis(80, 38, 'R5'),
        natpis(50, 82, 'R20'), natpis(10, 4, '10', 'start'), natpis(91, 55, '80 × 40', 'end')],
    },
  },
  {
    // F53: vezba izbora. Na platnu je gotova scena (`pocetak`) sa viskom; svaki zadatak se resava jednim okvirom,
    // a samo jedan smer okvira bira tacno visak (dokaz u tests/f53-vezba-izbora.test.js: svaki okvir drugog smera
    // koji zahvati ceo visak zahvati i nesto sto ostaje). Ocena poredi ono sto ostane sa `crtez`.
    id: 'V18', nivo: 0, naziv: 'Izbor okvirom: Window i Crossing', ravna: true,
    cilj: 'Na platnu je gotov crtež sa viškom. U svakom zadatku obriši višak jednim okvirom: smer okvira odlučuje šta se bira, a ostatak crteža mora da ostane.',
    komande: ['ERASE', 'UNDO', 'ZOOM'],
    poruka: 'Crtež je već na platnu. Obriši višak jednim okvirom po zadatku; koraci su u panelu Zadatak.',
    napomena: 'Ostaju dve ploče: ivica, srednja linija i dva otvora. Krugovi u levoj ploči i pomoćne linije u desnoj su višak.',
    prikaz: [-12, -26, 202, 86],
    // pocetna scena: Z1–Z5 i Z9–Z14 ostaju, Z6–Z8 i Z15–Z17 su visak (`okvir.visak` u koracima)
    pocetak: [
      { id: 'Z1', type: 'LINE', p1: { x: 0, y: 0 }, p2: { x: 80, y: 0 } }, { id: 'Z2', type: 'LINE', p1: { x: 80, y: 0 }, p2: { x: 80, y: 50 } },
      { id: 'Z3', type: 'LINE', p1: { x: 80, y: 50 }, p2: { x: 0, y: 50 } }, { id: 'Z4', type: 'LINE', p1: { x: 0, y: 50 }, p2: { x: 0, y: 0 } },
      { id: 'Z5', type: 'LINE', p1: { x: 0, y: 25 }, p2: { x: 80, y: 25 } },
      { id: 'Z6', type: 'CIRCLE', center: { x: 20, y: 37 }, r: 4 }, { id: 'Z7', type: 'CIRCLE', center: { x: 40, y: 13 }, r: 4 },
      { id: 'Z8', type: 'CIRCLE', center: { x: 60, y: 37 }, r: 4 },
      { id: 'Z9', type: 'LINE', p1: { x: 110, y: 0 }, p2: { x: 190, y: 0 } }, { id: 'Z10', type: 'LINE', p1: { x: 190, y: 0 }, p2: { x: 190, y: 50 } },
      { id: 'Z11', type: 'LINE', p1: { x: 190, y: 50 }, p2: { x: 110, y: 50 } }, { id: 'Z12', type: 'LINE', p1: { x: 110, y: 50 }, p2: { x: 110, y: 0 } },
      { id: 'Z13', type: 'CIRCLE', center: { x: 135, y: 25 }, r: 6 }, { id: 'Z14', type: 'CIRCLE', center: { x: 165, y: 25 }, r: 6 },
      { id: 'Z15', type: 'LINE', p1: { x: 122, y: -20 }, p2: { x: 122, y: 80 }, layer: 'OSE' },
      { id: 'Z16', type: 'LINE', p1: { x: 150, y: -20 }, p2: { x: 150, y: 80 }, layer: 'OSE' },
      { id: 'Z17', type: 'LINE', p1: { x: 178, y: -20 }, p2: { x: 178, y: 80 }, layer: 'OSE' },
    ],
    koraci: [
      { naslov: 'Zadatak 1: obriši tri kruga jednim okvirom', okvir: { visak: ['Z6', 'Z7', 'Z8'], ostaje: ['Z1', 'Z2', 'Z3', 'Z4', 'Z5'], smer: 'window' },
        kako: 'Krugovi su sa obe strane srednje linije, pa svaki okvir oko njih seče tu liniju. Crossing (zdesna nalevo) bi uzeo i nju. Zato Window: bez komande klikni u prazno ispod ploče, malo desno od njene leve ivice, pa iznad ploče, malo levo od desne ivice. Plavi okvir obuhvata sva tri kruga, a ivice i srednju liniju samo seče, pa ih ne bira. Zatim `E` ↵ ili Delete.',
        posle: 'Srednja linija ostaje, jer nije cela u okviru. Ako je nestala, ↶ (`U` ↵) vraća, pa probaj drugi smer.',
        autocad: 'Isto: klik, pa klik. Prevlačenje sa pritisnutim tasterom tamo crta slobodnu petlju (lasso), sa istim pravilom smera.' },
      { naslov: 'Zadatak 2: obriši tri pomoćne linije jednim okvirom', okvir: { visak: ['Z15', 'Z16', 'Z17'], ostaje: ['Z9', 'Z10', 'Z11', 'Z12', 'Z13', 'Z14'], smer: 'crossing' },
        kako: 'Pomoćne linije (crta-tačka) idu preko cele desne ploče. Okvir koji ih ceo obuhvata uzeo bi i oba otvora, pa Window ne može. Zato Crossing: klikni u prazno iznad ploče, desno od poslednje linije, pa levo od prve linije, malo niže. Uski zeleni isprekidani okvir seče sve tri linije, a ploču i otvore ne dira. Zatim `E` ↵ ili Delete.',
        posle: 'Otvori i ivica ploče ostaju, jer okvir nije dodirnuo nijedan od njih.',
        autocad: 'Isto: zdesna nalevo je Crossing (zelen okvir).' },
    ],
    crtez: {
      vidljive: [
        duz(0, 0, 80, 0), duz(80, 0, 80, 50), duz(80, 50, 0, 50), duz(0, 50, 0, 0), duz(0, 25, 80, 25),
        duz(110, 0, 190, 0), duz(190, 0, 190, 50), duz(190, 50, 110, 50), duz(110, 50, 110, 0),
      ],
      lukovi: [{ cx: 135, cy: 25, r: 6 }, { cx: 165, cy: 25, r: 6 }],
      sirina: 190, visina: 50,
      slika: { m: 34, s: 2, dole: 0 },
      mere: [natpis(40, -30, '1 · obriši 3 kruga'), natpis(150, -30, '2 · obriši 3 pomoćne linije')],
    },
  },
  {
    // Osnova vikendice 8 × 5 m (40 m²) u centimetrima: spoljni zid 30, ulazna vrata 90 sa krilom i lukom, prozor 150.
    id: 'V20', nivo: 1, naziv: 'Vikendica: osnova 8 × 5 m (crta se u cm)', ravna: true, jedinica: 'cm', razmeraZaglavlja: 10,
    cilj: 'Osnova vikendice 800 × 500 cm (8 × 5 m, 40 m²): zid debljine 30, vrata 90 sa krilom i lukom otvaranja, prozor 150. Crta se u centimetrima, 1:1. Mere su iste za sve.',
    komande: ['RECTANG', 'LINE', 'TRIM', 'ARC', 'UNDO', 'ZOOM'],
    uputstvo: 'uputstva/Vezba_20_vikendica.html',
    poruka: 'Ovde je 1 jedinica = 1 cm: zid od 8 m kucaš kao 800. Mere su u zadatku, koraci u „Koraci vežbe“.',
    napomena: 'Obriši pomoćne i dvostruke linije. Mere su u centimetrima: zid od 8 m je 800.',
    koraci: [
      { naslov: 'Spoljna ivica zida 800 × 500 (RECTANG)', unos: ['REC', '0,0', '@800,500'],
        posle: '8 m se kuca kao 800, jer je 1 jedinica = 1 cm. Dugme Zum E prikaže ceo crtež.',
        autocad: 'Isto, u crtežu iz šablona `acadiso.dwt`. Tamo je pravougaonik jedan objekat (polilinija).', deo: { linije: [0, 1, 2, 3, 4] } },
      { naslov: 'Unutrašnja ivica zida (zid 30)', unos: ['REC', '30,30', '@740,440'],
        posle: '800 − 2 × 30 = 740 i 500 − 2 × 30 = 440. Između dva pravougaonika je zid.',
        autocad: 'Isto; može i `O` ↵ `30` ↵ od spoljne ivice ka unutra.', deo: { linije: [5, 6, 7, 8, 9] } },
      { naslov: 'Strane otvora vrata (90)', unos: ['L', '350,0', '@0,30', '', 'L', '440,0', '@0,30', ''],
        posle: 'Dve kratke linije kroz zid; otvor je širok 440 − 350 = 90.', autocad: 'Isto.', deo: { linije: [10, 11] } },
      { naslov: 'Otvori zid (TRIM)', kako: '`TR` ↵, klik na donju spoljnu liniju između dve kratke linije, pa na unutrašnju liniju između njih; ↵ završava.',
        posle: 'Oba komada zida u otvoru nestaju.', autocad: 'Isto u AutoCAD-u 2025.', deo: { linije: [0, 1, 5, 6] }, bezViskaU: [350, 0, 440, 30] },
      { naslov: 'Krilo vrata', unos: ['L', '350,30', '@0,90', ''],
        posle: 'Krilo je dugo koliko je otvor širok.', autocad: 'Isto.', deo: { linije: [12] } },
      { naslov: 'Luk otvaranja vrata R90 (ARC, Centar)', unos: ['A', 'C', '350,30', '440,30', '350,120'],
        posle: 'Četvrtina kruga od ivice otvora do vrha krila. Luk ide suprotno od kazaljke.',
        autocad: 'Isto: `A` ↵ `C` ↵, centar, početak, kraj.', deo: { lukovi: [0] } },
      { naslov: 'Prozor 150: strane i staklo', unos: ['L', '325,470', '@0,30', '', 'L', '475,470', '@0,30', '', 'L', '325,485', '@150,0', ''],
        posle: 'Prozor je širok 475 − 325 = 150; staklo je po sredini zida.', autocad: 'Isto.', deo: { linije: [13, 14, 15] } },
    ],
    crtez: {
      vidljive: [
        // spoljna ivica zida (otvor vrata 350–440 na donjem zidu)
        duz(0, 0, 350, 0), duz(440, 0, 800, 0), duz(800, 0, 800, 500), duz(800, 500, 0, 500), duz(0, 500, 0, 0),
        // unutrasnja ivica zida
        duz(30, 30, 350, 30), duz(440, 30, 770, 30), duz(770, 30, 770, 470), duz(770, 470, 30, 470), duz(30, 470, 30, 30),
        // spaletne vrata i krilo otvoreno pod 90° (sarka u 350,30)
        duz(350, 0, 350, 30), duz(440, 0, 440, 30), duz(350, 30, 350, 120),
        // prozor 150 na gornjem zidu: spaletne i staklo po sredini zida
        duz(325, 470, 325, 500), duz(475, 470, 475, 500), duz(325, 485, 475, 485),
      ],
      lukovi: [{ cx: 350, cy: 30, r: 90, a: 0, b: PUN_PI / 2 }],
      sirina: 800, visina: 500,
      slika: { m: 95, s: 0.3, dole: 10 },
      mere: [natpis(400, -75, '800'), natpis(-25, 240, '500', 'end'), natpis(395, -32, 'vrata 90'), natpis(400, 520, 'prozor 150'),
        natpis(60, 60, 'zid 30', 'start'), natpis(450, 110, 'R90', 'start'), natpis(400, 300, '740 × 440')],
    },
  },
];

const prazan = () => ({ vidljive: [], nevidljive: [], ose: [], lukovi: { vidljive: [], nevidljive: [] }, sirina: 0, visina: 0 });

/** Ocekivani pogledi za grader (isti oblik kao triProjekcije().pogledi) i raspored (sve u 0,0). */
function ocekivanoRavne(v) {
  const c = v.crtez;
  const nacrt = { vidljive: c.vidljive.map((s) => ({ ...s })), nevidljive: [], ose: [],
    lukovi: { vidljive: c.lukovi.map((l) => ({ ...l })), nevidljive: [] }, sirina: c.sirina, visina: c.visina };
  const nula = { x: 0, y: 0 };
  return { pogledi: { nacrt, tlocrt: prazan(), bokocrt: prazan() }, raspored: { nacrt: nula, tlocrt: nula, bokocrt: nula } };
}

/** SVG zadatka: gotov crtez sa glavnim merama (panel Zadatak u studiju). Margina m je u jedinicama crteza, s je px po jedinici. */
function svgRavne(v) {
  const c = v.crtez, sl = c.slika || {}, m = sl.m == null ? 14 : sl.m, s = sl.s == null ? 2.2 : sl.s, dole = sl.dole == null ? 6 : sl.dole;
  const W = (c.sirina + 2 * m) * s, H = (c.visina + 2 * m + dole) * s;
  const X = (x) => +((x + m) * s).toFixed(1), Y = (y) => +((c.visina + m - y) * s).toFixed(1);
  const lin = c.vidljive.map((d) => `<line x1="${X(d.x1)}" y1="${Y(d.y1)}" x2="${X(d.x2)}" y2="${Y(d.y2)}"/>`).join('');
  // vezba sa pocetnom scenom (V18): visak je crven; pomocne linije (sloj OSE) su crta-tacka
  const visak = new Set(viskovi(v));
  const scena = (v.pocetak || []).filter((e) => visak.has(e.id)).map((e) => (e.type === 'LINE'
    ? `<line x1="${X(e.p1.x)}" y1="${Y(e.p1.y)}" x2="${X(e.p2.x)}" y2="${Y(e.p2.y)}"${e.layer === 'OSE' ? ' stroke-dasharray="9 3 2 3"' : ''}/>`
    : `<circle cx="${X(e.center.x)}" cy="${Y(e.center.y)}" r="${+(e.r * s).toFixed(1)}"/>`)).join('');
  const luk = c.lukovi.map((l) => {
    if (typeof l.a !== 'number') return `<circle cx="${X(l.cx)}" cy="${Y(l.cy)}" r="${+(l.r * s).toFixed(1)}"/>`;
    const p = (u) => `${X(l.cx + l.r * Math.cos(u))} ${Y(l.cy + l.r * Math.sin(u))}`;
    const vel = ((l.b - l.a + 2 * Math.PI) % (2 * Math.PI)) > Math.PI ? 1 : 0;
    return `<path d="M ${p(l.a)} A ${+(l.r * s).toFixed(1)} ${+(l.r * s).toFixed(1)} 0 ${vel} 0 ${p(l.b)}"/>`;
  }).join('');
  const mere = (c.mere || []).map((n) => `<text x="${X(n.x)}" y="${Y(n.y)}" text-anchor="${n.a}">${n.t}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${+W.toFixed(1)} ${+H.toFixed(1)}" role="img" aria-label="${v.id} ${v.naziv}: gotov crtež sa merama">`
    + `<g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">${lin}${luk}</g>`
    + (scena ? `<g fill="none" stroke="#d64541" stroke-width="1.6" stroke-linecap="round">${scena}</g>` : '')
    + `<g fill="currentColor" font-size="11" font-family="system-ui, sans-serif" opacity=".8">${mere}</g></svg>`;
}

/** Oznake objekata pocetne scene koje su visak (unija `okvir.visak` svih koraka); prazno za vezbe bez scene. */
const viskovi = (v) => ((v && v.koraci) || []).flatMap((k) => (k.okvir ? k.okvir.visak : []));
/** Pocetna scena kao objekti studija (sloj VIDLJIVE ako nije dat, pogled nacrt), nova kopija pri svakom pozivu. */
function pocetnaScena(v) {
  return ((v && v.pocetak) || []).map((e) => JSON.parse(JSON.stringify({ layer: 'VIDLJIVE', pogled: 'nacrt', ...e })));
}

const nadjiRavnu = (id) => RAVNE.find((v) => v.id === String(id || '').toUpperCase()) || null;

/** Jedinica crteza vezbe: 'mm' za sve osim ravnih vezbi koje kazu drugacije (V20: 'cm'). */
function jedinicaVezbe(id) { const v = nadjiRavnu(id); return (v && v.jedinica) || 'mm'; }
/** Uvecanje zaglavlja na crtezu (crtez u cm je 10 puta veci u brojevima od zaglavlja mereno u mm). */
function razmeraZaglavlja(id) { const v = nadjiRavnu(id); return (v && v.razmeraZaglavlja) || 1; }

/**
 * Crtez nacrtan u pogresnoj jedinici: tacan oblik, a sve mere 10, 100 ili 1000 puta vece ili manje.
 * ocekivano, nacrtano: { sirina, visina } spoljnih mera (grader.merePogleda). Vraca recenicu za studenta ili ''.
 */
function savetJedinice(v, ocekivano, nacrtano) {
  if (!v || !ocekivano || !nacrtano || !(ocekivano.sirina > 0) || !(ocekivano.visina > 0) || !(nacrtano.sirina > 0) || !(nacrtano.visina > 0)) return '';
  const j = v.jedinica || 'mm', u = { mm: 1, cm: 10, m: 1000 };
  const kx = nacrtano.sirina / ocekivano.sirina, ky = nacrtano.visina / ocekivano.visina;
  if (Math.abs(kx - ky) > 0.02 * Math.max(kx, ky)) return '';   // nije isti oblik u drugoj velicini
  for (const [druga, mm] of Object.entries(u)) {
    if (druga === j) continue;
    const k = u[j] / mm;   // crtez u jedinici "druga" je k puta veci u brojevima
    if (Math.abs(kx - k) <= 0.02 * k) {
      const koliko = k > 1 ? `${k} puta veći` : `${Math.round(1 / k)} puta manji`;
      return `Crtež je ${koliko} od zadatka: izgleda da je crtan u ${druga}, a ova vežba je u ${j}.` + (j === 'mm' ? '' : ` Zid od 8 m se ovde kuca kao ${8000 / u[j]}.`);
    }
  }
  return '';
}

module.exports = { RAVNE, ocekivanoRavne, svgRavne, viskovi, pocetnaScena, nadjiRavnu, jedinicaVezbe, razmeraZaglavlja, savetJedinice };

};
  defs["katalog/projekcije.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / katalog / projekcije.js
 * Ortogonalne projekcije (ISO 5456-2, metoda E — prvi ugao) za tela sastavljena od
 * pravougaonih celija (voxel mreza sa nejednakim korakom po osama).
 *
 * Telo: { dx:[..], dy:[..], dz:[..], slojevi:[ [red_y0, red_y1, ...] po z odozdo ] }
 *   - x udesno, y u dubinu (y=0 je PREDNJA strana), z nagore
 *   - slojevi[k][j][i] === '#' znaci da je celija (i,j,k) puna
 * Pogledi (metoda E): nacrt (spreda), tlocrt (odozgo, ide ISPOD nacrta),
 *   bokocrt (pogled s leva, ide DESNO od nacrta).
 * Izlaz po pogledu: { vidljive:[seg], nevidljive:[seg], sirina, visina } u lokalnim
 *   koordinatama pogleda (donji levi ugao okvira pogleda je 0,0). seg = {x1,y1,x2,y2}.
 * Uspravni valjci i prolazne rupe (telo.valjci, osa z): vidi dodajValjke() ispod. Kose povrsi i
 * vodoravne rupe nisu u ovom motoru. Bez zavisnosti.
 */

/** Nazivi pogleda koje student vidi (F41). Kljucevi nacrt/tlocrt/bokocrt ostaju u crtezima i predajama. */
const NAZIVI_POGLEDA = Object.freeze({ nacrt: 'Prednji izgled', tlocrt: 'Osnova', bokocrt: 'Bočni izgled' });
const POGLEDI = {
  // u, v: ose crteza; w: dubina (indeks 0 = najblize posmatracu)
  nacrt: { u: { osa: 'x', obrni: false }, v: { osa: 'z', obrni: false }, w: { osa: 'y', obrni: false } },
  tlocrt: { u: { osa: 'x', obrni: false }, v: { osa: 'y', obrni: false }, w: { osa: 'z', obrni: true } },
  bokocrt: { u: { osa: 'y', obrni: true }, v: { osa: 'z', obrni: false }, w: { osa: 'x', obrni: false } },
};

function proveriTelo(t) {
  const nx = t.dx.length, ny = t.dy.length, nz = t.dz.length;
  if (t.slojevi.length !== nz) throw new Error(`slojeva ${t.slojevi.length}, ocekivano nz=${nz}`);
  t.slojevi.forEach((s, k) => {
    if (s.length !== ny) throw new Error(`sloj ${k}: redova ${s.length}, ocekivano ny=${ny}`);
    s.forEach((r, j) => { if (r.length !== nx) throw new Error(`sloj ${k} red ${j}: duzina ${r.length}, ocekivano nx=${nx}`); });
  });
  for (const a of ['dx', 'dy', 'dz']) t[a].forEach((d) => { if (!(d > 0)) throw new Error(`${a}: korak mora biti > 0`); });
}

function pun(t, i, j, k) {
  if (i < 0 || j < 0 || k < 0 || k >= t.slojevi.length) return false;
  const s = t.slojevi[k];
  if (j >= s.length || i >= s[j].length) return false;
  return s[j][i] === '#';
}

function kum(arr) { const o = [0]; for (const d of arr) o.push(o[o.length - 1] + d); return o; }

/** Projekcija tela na jedan pogled. */
function projektuj(t, imePogleda) {
  proveriTelo(t);
  const kocke = projektujKocke(t, imePogleda);
  return (t.valjci && t.valjci.length) || (t.uglovi && t.uglovi.length) ? dodajValjke(t, imePogleda, kocke) : kocke;
}

/** Projekcija samih celija (bez valjaka). */
function projektujKocke(t, imePogleda) {
  const P = POGLEDI[imePogleda];
  if (!P) throw new Error('nepoznat pogled: ' + imePogleda);
  const korak = { x: t.dx, y: t.dy, z: t.dz };
  const n = { x: t.dx.length, y: t.dy.length, z: t.dz.length };
  const nu = n[P.u.osa], nv = n[P.v.osa], nw = n[P.w.osa];
  const idx = (o, k) => (o.obrni ? n[o.osa] - 1 - k : k);
  const red = (o) => (o.obrni ? korak[o.osa].slice().reverse() : korak[o.osa]);
  const U = kum(red(P.u)), Vv = kum(red(P.v));
  // occ(u,v,w) u prostoru pogleda
  const occ = (u, v, w) => {
    if (u < 0 || v < 0 || w < 0 || u >= nu || v >= nv || w >= nw) return false;
    const c = {}; c[P.u.osa] = idx(P.u, u); c[P.v.osa] = idx(P.v, v); c[P.w.osa] = idx(P.w, w);
    return pun(t, c.x, c.y, c.z);
  };
  const jeIvica = (a, b, c, d) => { // a=(-,w-1) b=(+,w-1) c=(-,w) d=(+,w)
    const s = a + b + c + d;
    if (s === 1 || s === 3) return true;
    if (s === 2) return (a && d) || (b && c); // dijagonalno
    return false;
  };
  // status linije na granici B izmedju kolona B-1 i B, u celiji poprecne ose P: 2 vidljiva, 1 nevidljiva, 0 nema
  const status = (B, Pc, uzU) => {
    const o = uzU ? (q, w) => occ(q, Pc, w) : (q, w) => occ(Pc, q, w);
    let st = 0, zaklonjeno = false;
    for (let w = 0; w <= nw; w++) {
      if (w > 0 && (o(B - 1, w - 1) || o(B, w - 1))) zaklonjeno = true;
      if (jeIvica(+o(B - 1, w - 1), +o(B, w - 1), +o(B - 1, w), +o(B, w))) {
        if (!zaklonjeno) return 2;
        st = 1;
      }
    }
    return st;
  };
  const vidljive = [], nevidljive = [];
  const spoji = (lista, fn) => { // fn(start,end) dodaje segment
    let s = null, tip = 0;
    lista.forEach((st, p) => {
      if (st !== tip) { if (tip) fn(tip, s, p); s = p; tip = st; }
    });
    if (tip) fn(tip, s, lista.length);
  };
  // vertikalne linije (granice po u)
  for (let B = 0; B <= nu; B++) {
    const l = []; for (let p = 0; p < nv; p++) l.push(status(B, p, true));
    spoji(l, (tip, a, b) => (tip === 2 ? vidljive : nevidljive).push({ x1: U[B], y1: Vv[a], x2: U[B], y2: Vv[b] }));
  }
  // horizontalne linije (granice po v)
  for (let B = 0; B <= nv; B++) {
    const l = []; for (let p = 0; p < nu; p++) l.push(status(B, p, false));
    spoji(l, (tip, a, b) => (tip === 2 ? vidljive : nevidljive).push({ x1: U[a], y1: Vv[B], x2: U[b], y2: Vv[B] }));
  }
  return { vidljive, nevidljive, sirina: U[nu], visina: Vv[nv] };
}

// ---- uspravni valjci i prolazne rupe ---------------------------------------
/*
 * telo.valjci: [{ tip: 'valjak' | 'rupa', x, y, r, z0, z1 }] (osa je uspravna, z; mere u mm).
 *  - valjak: puno telo; stoji na vrhu celija (z0 = visina celija) ili samostalno (telo bez celija).
 *  - rupa: prolazna; oduzima materijal celijama i valjcima; ceo zid rupe je u materijalu.
 * Tlocrt dobija krugove (pogled.lukovi.{vidljive,nevidljive} = [{ cx, cy, r }]), a nacrt i bokocrt
 * konturne izvodnice i ivice osnova kao duzi. Vidljivost svake nove ivice racuna se zrakom kroz
 * telo: ivica je nevidljiva kad je ispred nje materijal sa obe njene strane. Telo za koje ovaj
 * postupak ne bi bio tacan (valjak ispod vrha celija, rupa koja izbija u stranu ili nije prolazna,
 * ivica celija ispod kruga) se odbija greskom, umesto da da pogresan crtez.
 * Ose (pogled.ose = [seg], sloj OSE, crta-tacka): svaki valjak i rupa imaju osu. Valjci sa istom
 * osom (npr. caura: valjak i rupa) dele jednu osu preko celog svog raspona visine. Tlocrt dobija
 * krst kroz centar (vodoravna i uspravna osa preko najveceg kruga), nacrt i bokocrt uspravnu osu.
 * Osa prelazi konturu za OSA_PREPUST mm; to je najmanji trazeni prepust, a ocenjivac bez kazne
 * prima jos do grader.OSA_SLOBODNO mm (ukupno 2-5 mm, kao u crtackoj praksi).
 */
const EPS_U = 1e-6, EPS_W = 1e-4;
const OSA_PREPUST = 2;
const zbir = (a) => a.reduce((s, d) => s + d, 0);
const normUg = (u) => ((u % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

/** Spoljne mere tela (celije + valjci). */
function opseg(t) {
  const E = { x: zbir(t.dx), y: zbir(t.dy), z: zbir(t.dz) };
  for (const c of t.valjci || []) if (c.tip === 'valjak') { E.x = Math.max(E.x, c.x + c.r); E.y = Math.max(E.y, c.y + c.r); E.z = Math.max(E.z, c.z1); }
  return E;
}

/** Indeks celije koja strogo sadrzi vrednost (K je rastuci niz granica), inace -1. */
function celija(K, val) {
  for (let i = 0; i + 1 < K.length; i++) if (val > K[i] && val < K[i + 1]) return i;
  return -1;
}
const uValjku = (c, x, y, z) => z > c.z0 && z < c.z1 && (x - c.x) ** 2 + (y - c.y) ** 2 < c.r * c.r;

/** Da li je tacka (svet) u materijalu. bezRupa: rupe se ne oduzimaju. */
function materijal(t, K, x, y, z, bezRupa) {
  const i = celija(K.x, x), j = celija(K.y, y), k = celija(K.z, z);
  let m = i >= 0 && j >= 0 && k >= 0 && pun(t, i, j, k) && !(K.U && odsecen(K.U, x, y));
  if (!m) m = t.valjci.some((c) => c.tip === 'valjak' && uValjku(c, x, y, z));
  if (m && !bezRupa) m = !t.valjci.some((c) => c.tip === 'rupa' && uValjku(c, x, y, z));
  return m;
}

// ---- zaobljene i zakosene uspravne ivice (FILLET / CHAMFER u tlocrtu) -------
/*
 * telo.uglovi: [{ ugao: 'PL' | 'PD' | 'ZL' | 'ZD', tip: 'zaobli' | 'zakosi', r }]
 *  P/Z = prednji (y = 0) / zadnji (y = Y), L/D = levi (x = 0) / desni (x = X) spoljni ugao tela.
 *  zaobli: cetvrtina kruga poluprecnika r (FILLET R), zakosi: rez pod 45 stepeni, r x r (CHAMFER r,r).
 * Ivica ide kroz celu visinu tela, pa stub celija u uglu mora biti pun u svim slojevima.
 * Tlocrt: kontura ugla je luk ili kosa duz. Nacrt i bokocrt: zakosenje daje dve uspravne ivice
 * (prava ivica izmedju ravni), vidljivost zrakom kroz telo kao za valjke. Zaobljenje u nacrtu i
 * bokocrtu nema svoju liniju: prelaz luka u ravan je tangentan i po crtackoj praksi se ne crta
 * punom linijom; obris ostaje na spoljnoj ivici tela.
 */
const UGLOVI = { PL: [0, 0], PD: [1, 0], ZL: [0, 1], ZD: [1, 1] };   // [na kraju x?, na kraju y?]

/** Uglovi u svetu: teme (X0, Y0), smer u telo (sx, sy), celija stuba (i, j). */
function ugloviSvet(t) {
  const X = zbir(t.dx), Y = zbir(t.dy);
  return (t.uglovi || []).map((u) => {
    const [ex, ey] = UGLOVI[u.ugao] || [];
    return { ...u, X0: ex ? X : 0, Y0: ey ? Y : 0, sx: ex ? -1 : 1, sy: ey ? -1 : 1, i: ex ? t.dx.length - 1 : 0, j: ey ? t.dy.length - 1 : 0 };
  });
}

/** Da li je tacka (x, y) u odsecenom delu nekog ugla. */
function odsecen(U, x, y) {
  for (const u of U) {
    const a = (x - u.X0) * u.sx, b = (y - u.Y0) * u.sy;
    if (a < -1e-12 || b < -1e-12 || a >= u.r || b >= u.r) continue;
    if (u.tip === 'zakosi' ? a + b < u.r : (u.r - a) ** 2 + (u.r - b) ** 2 > u.r * u.r) return true;
  }
  return false;
}

function proveriUglove(t, U) {
  const vidjen = new Set();
  for (const u of U) {
    const ime = `ugao ${u.ugao}`;
    if (!UGLOVI[u.ugao]) throw new Error('nepoznat ugao: ' + u.ugao + ' (PL, PD, ZL, ZD)');
    if (vidjen.has(u.ugao)) throw new Error(`${ime}: zadat dvaput`);
    vidjen.add(u.ugao);
    if (!['zaobli', 'zakosi'].includes(u.tip)) throw new Error(`${ime}: nepoznat tip ${u.tip} (zaobli, zakosi)`);
    if (typeof u.r !== 'number' || !(u.r > 0) || !isFinite(u.r)) throw new Error(`${ime}: r mora biti broj > 0`);
    if (!t.dx.length || !t.dy.length || !t.dz.length) throw new Error(`${ime}: telo bez celija nema uglove`);
    for (let k = 0; k < t.dz.length; k++) if (!pun(t, u.i, u.j, k)) throw new Error(`${ime}: stub celija u uglu nije pun kroz celu visinu`);
    // r ostaje u celiji ugla; dva ugla iste celije na istoj strani zajedno ne prelaze tu stranu
    for (const [d, c, ista, druga, n] of [[t.dx, t.dx[u.i], 'Y0', 'X0', 'sirinu'], [t.dy, t.dy[u.j], 'X0', 'Y0', 'dubinu']]) {
      if (d.length > 1 ? !(u.r < c) : u.r > c + 1e-9) throw new Error(`${ime}: r = ${u.r} premasuje ${n} celije ugla (${c})`);
      const drugi = U.find((q) => q !== u && q[ista] === u[ista] && q[druga] !== u[druga]);
      if (d.length === 1 && drugi && u.r + drugi.r > c + 1e-9) throw new Error(`${ime} i ugao ${drugi.ugao}: zajedno ${u.r + drugi.r} > ${c}`);
    }
  }
}

/** Granice zraka duz ose osa (x ili y) kroz tacku p: gde zrak ulazi u odseceni deo ugla ili izlazi iz njega. */
function graniceUglova(U, osa, p) {
  const h = osa === 'x' ? 'y' : 'x', out = [];
  for (const u of U) {
    const C0 = osa === 'x' ? u.X0 : u.Y0, s = osa === 'x' ? u.sx : u.sy;
    const H0 = h === 'x' ? u.X0 : u.Y0, sh = h === 'x' ? u.sx : u.sy;
    const b = (p[h] - H0) * sh;
    out.push(C0 + s * u.r);
    if (b < 0 || b >= u.r) continue;
    const a = u.tip === 'zakosi' ? u.r - b : u.r - Math.sqrt(Math.max(0, u.r * u.r - (u.r - b) ** 2));
    out.push(C0 + s * a);
  }
  return out;
}

function proveriValjke(t, K) {
  const Zc = zbir(t.dz), ima = Zc > 0, D = 0.01;
  const uglovi = Array.from({ length: 64 }, (_, i) => (i + 0.5) * Math.PI / 32);
  for (const c of t.valjci) {
    const ime = `${c.tip} (${c.x},${c.y}) r=${c.r}`;
    if (!['valjak', 'rupa'].includes(c.tip)) throw new Error('nepoznat tip valjka: ' + c.tip);
    for (const k of ['x', 'y', 'r', 'z0', 'z1']) if (typeof c[k] !== 'number' || !isFinite(c[k])) throw new Error(`${ime}: ${k} nije broj`);
    if (!(c.r > 0) || !(c.z1 > c.z0) || c.z0 < 0) throw new Error(`${ime}: mora biti r > 0 i 0 <= z0 < z1`);
    if (ima && (c.x - c.r < -1e-9 || c.y - c.r < -1e-9 || c.x + c.r > zbir(t.dx) + 1e-9 || c.y + c.r > zbir(t.dy) + 1e-9)) throw new Error(`${ime}: izlazi iz osnove tela`);
    if (c.tip === 'valjak') {
      if (ima ? Math.abs(c.z0 - Zc) > 1e-9 : c.z0 !== 0) throw new Error(`${ime}: valjak mora stajati na vrhu tela (z0 = ${Zc})`);
      if (ima) for (const u of [...uglovi, null]) {   // oslonac: ispod cele osnove valjka je materijal
        const x = u === null ? c.x : c.x + 0.98 * c.r * Math.cos(u), y = u === null ? c.y : c.y + 0.98 * c.r * Math.sin(u);
        if (!materijal(t, K, x, y, c.z0 - D, true)) throw new Error(`${ime}: valjak visi u vazduhu`);
      }
    } else {
      const zs = [...new Set([c.z0, c.z1, ...K.z, ...t.valjci.flatMap((q) => [q.z0, q.z1])])].filter((z) => z >= c.z0 && z <= c.z1).sort((a, b) => a - b);
      for (let q = 0; q + 1 < zs.length; q++) for (const u of uglovi) {   // zid rupe je ceo u materijalu
        if (!materijal(t, K, c.x + (c.r + D) * Math.cos(u), c.y + (c.r + D) * Math.sin(u), (zs[q] + zs[q + 1]) / 2, true)) throw new Error(`${ime}: rupa izbija u stranu tela`);
      }
      const presek = [[c.x, c.y], ...[0.5, 0.9].flatMap((f) => Array.from({ length: 8 }, (_, i) => [c.x + f * c.r * Math.cos((i + 0.5) * Math.PI / 4), c.y + f * c.r * Math.sin((i + 0.5) * Math.PI / 4)]))];
      for (const [x, y] of presek) {   // prolazna: iznad i ispod celog preseka nema materijala
        if (materijal(t, K, x, y, c.z1 + D, true) || materijal(t, K, x, y, c.z0 - D, true)) throw new Error(`${ime}: rupa nije prolazna`);
      }
    }
  }
}

/** Najkrace rastojanje tacke od duzi. */
function odDuzi(s, px, py) {
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1, L2 = dx * dx + dy * dy;
  const q = L2 ? Math.max(0, Math.min(1, ((px - s.x1) * dx + (py - s.y1) * dy) / L2)) : 0;
  return Math.hypot(s.x1 + q * dx - px, s.y1 + q * dy - py);
}

/** Spaja kolinearne duzi istim postupkom kao ocenjivac i oduzima deo pokriven listom minus. */
function spojeno(segs, minus) {
  const G = require('./grader');
  return G.nepokriveno(G.normalizuj(segs), G.normalizuj(minus || [])).komadi;
}

function dodajValjke(t, imePogleda, kocke) {
  if (!t.valjci) t = { ...t, valjci: [] };
  const P = POGLEDI[imePogleda];
  const K = { x: kum(t.dx), y: kum(t.dy), z: kum(t.dz) };
  const U = ugloviSvet(t);
  if (U.length) { proveriUglove(t, U); K.U = U; }
  proveriValjke(t, K);
  const E = opseg(t);
  const uV = (o, val) => (o.obrni ? E[o.osa] - val : val);   // svet <-> pogled (refleksija je sama sebi inverzna)
  const svet = (u, v, w) => { const p = {}; p[P.u.osa] = uV(P.u, u); p[P.v.osa] = uV(P.v, v); p[P.w.osa] = uV(P.w, w); return p; };
  const osa = P.w.osa;
  /** Ima li materijala izmedju posmatraca i dubine wf (u pogledu) duz zraka kroz (u, v). */
  const ispred = (u, v, wf) => {
    const p = svet(u, v, 0);
    const granice = [...K[osa]];
    for (const c of t.valjci) {
      if (osa === 'z') granice.push(c.z0, c.z1);
      else {
        const h = osa === 'x' ? 'y' : 'x', d2 = c.r * c.r - (p[h] - c[h]) ** 2;
        granice.push(c[osa] - c.r, c[osa] + c.r);
        if (d2 > 0) granice.push(c[osa] - Math.sqrt(d2), c[osa] + Math.sqrt(d2));
      }
    }
    if (osa !== 'z' && U.length) granice.push(...graniceUglova(U, osa, p));
    const kraj = wf - EPS_W;
    const ws = [...new Set(granice.map((g) => uV(P.w, g)))].filter((w) => w < kraj).sort((a, b) => a - b);
    ws.push(kraj);
    for (let i = 0; i + 1 < ws.length; i++) {
      const q = svet(u, v, (ws[i] + ws[i + 1]) / 2);
      if (materijal(t, K, q.x, q.y, q.z, false)) return true;
    }
    return false;
  };
  const vid = [], nev = [], krugovi = [], lukoviUglova = [];
  if (osa === 'z' && U.length) {
    // tlocrt: spoljna kontura gubi r na obe strane ugla; umesto nje luk (zaobli) ili kosa duz (zakosi)
    const T = (x, y) => ({ u: uV(P.u, x), v: uV(P.v, y) });
    const minus = [];
    for (const u of U) {
      const A = T(u.X0, u.Y0), B = T(u.X0 + u.sx * u.r, u.Y0), C = T(u.X0, u.Y0 + u.sy * u.r);
      minus.push({ x1: A.u, y1: A.v, x2: B.u, y2: B.v }, { x1: A.u, y1: A.v, x2: C.u, y2: C.v });
      if (u.tip === 'zakosi') { vid.push({ x1: B.u, y1: B.v, x2: C.u, y2: C.v }); continue; }
      const c = T(u.X0 + u.sx * u.r, u.Y0 + u.sy * u.r);
      const ug = (q) => normUg(Math.atan2(q.v - c.v, q.u - c.u));
      let a = ug(C), b = ug(B);
      if (Math.abs(normUg(b - a) - Math.PI / 2) > 1e-9) [a, b] = [b, a];   // CCW cetvrtina okrenuta ka uglu
      lukoviUglova.push({ cx: c.u, cy: c.v, r: u.r, a, b });
    }
    kocke = { ...kocke, vidljive: spojeno(kocke.vidljive, minus), nevidljive: spojeno(kocke.nevidljive, minus) };
  }
  if (osa === 'z') {
    // tlocrt: kruznice gornje i donje osnove (u projekciji iste); vidljivost u 48 tacaka po obimu
    for (const c of t.valjci) for (const z of [c.z1, c.z0]) {
      const cx = uV(P.u, c.x), cy = uV(P.v, c.y), wf = uV(P.w, z);
      const st = new Set();
      for (let i = 0; i < 48; i++) {
        const a = (i + 0.5) * Math.PI / 24, sk = (f) => ispred(cx + f * c.r * Math.cos(a), cy + f * c.r * Math.sin(a), wf);
        st.add(sk(1 - EPS_U) && sk(1 + EPS_U));
      }
      if (st.size > 1) throw new Error(`krug (${c.x},${c.y}) r=${c.r}: delimicno zaklonjen, nije podrzano`);
      for (const s of [...kocke.vidljive, ...kocke.nevidljive]) if (odDuzi(s, cx, cy) < c.r - 1e-6) throw new Error(`krug (${c.x},${c.y}) r=${c.r}: ivica tela prolazi ispod kruga, nije podrzano`);
      const vidljiv = !st.has(true);
      const g = krugovi.find((q) => Math.hypot(q.cx - cx, q.cy - cy) < 1e-9 && Math.abs(q.r - c.r) < 1e-9);
      if (g) g.vidljiv = g.vidljiv || vidljiv; else krugovi.push({ cx, cy, r: c.r, vidljiv });
    }
  } else {
    // nacrt i bokocrt: konturne izvodnice (uspravne duzi) i ivice osnova (vodoravne duzi)
    const h = P.u.osa;
    const tackeDuzi = (a, b, gran) => [...new Set([a, b, ...gran.filter((x) => x > a && x < b)])].sort((p, q) => p - q);
    const granU = [...K[h].map((x) => uV(P.u, x)), ...t.valjci.flatMap((c) => [uV(P.u, c[h] - c.r), uV(P.u, c[h] + c.r)]),
      ...U.map((u) => uV(P.u, (h === 'x' ? u.X0 : u.Y0) + (h === 'x' ? u.sx : u.sy) * u.r))];
    const granV = [...K.z, ...t.valjci.flatMap((c) => [c.z0, c.z1])];
    const podeli = (a, b, gran, uspravna, fix, dubina) => {   // deli duz na komade iste vidljivosti
      const tacke = tackeDuzi(a, b, gran);
      for (let i = 0; i + 1 < tacke.length; i++) {
        const st = new Set([0.25, 0.5, 0.75].map((f) => {
          const m = tacke[i] + f * (tacke[i + 1] - tacke[i]), wf = dubina(m);
          return uspravna ? ispred(fix - EPS_U, m, wf) && ispred(fix + EPS_U, m, wf) : ispred(m, fix - EPS_U, wf) && ispred(m, fix + EPS_U, wf);
        }));
        if (st.size > 1) throw new Error(`ivica valjka u pogledu ${imePogleda} je delimicno zaklonjena unutar komada, nije podrzano`);
        (st.has(true) ? nev : vid).push(uspravna ? { x1: fix, y1: tacke[i], x2: fix, y2: tacke[i + 1] } : { x1: tacke[i], y1: fix, x2: tacke[i + 1], y2: fix });
      }
    };
    // zakosenje: prave ivice izmedju kose ravni i dve susedne strane, kroz celu visinu tela
    for (const u of U) if (u.tip === 'zakosi') {
      for (const q of [{ x: u.X0 + u.sx * u.r, y: u.Y0 }, { x: u.X0, y: u.Y0 + u.sy * u.r }]) podeli(0, zbir(t.dz), granV, true, uV(P.u, q[h]), () => uV(P.w, q[osa]));
    }
    for (const c of t.valjci) {
      const u1 = uV(P.u, c[h] - c.r), u2 = uV(P.u, c[h] + c.r), wc = uV(P.w, c[osa]);
      for (const u of [u1, u2]) podeli(c.z0, c.z1, granV, true, u, () => wc);
      // ivica osnove: tacka kruga najbliza posmatracu za dati u
      const prednja = (u) => { const s = Math.sqrt(Math.max(0, c.r * c.r - (uV(P.u, u) - c[h]) ** 2)); return Math.min(uV(P.w, c[osa] - s), uV(P.w, c[osa] + s)); };
      for (const z of [c.z0, c.z1]) podeli(Math.min(u1, u2), Math.max(u1, u2), granU, false, z, prednja);
    }
  }
  const vidljive = spojeno([...kocke.vidljive, ...vid]);
  const samo = (v) => krugovi.filter((q) => q.vidljiv === v).map(({ cx, cy, r }) => ({ cx, cy, r }));
  const out = { vidljive, nevidljive: spojeno([...kocke.nevidljive, ...nev], vidljive), sirina: E[P.u.osa], visina: E[P.v.osa] };
  // telo samo sa zakosenim uglovima je od samih duzi: isti oblik pogleda kao telo od celija
  if (t.valjci.length || U.some((u) => u.tip === 'zaobli')) out.lukovi = { vidljive: [...samo(true), ...lukoviUglova], nevidljive: samo(false) };
  if (t.valjci.length) out.ose = oseValjaka(t, imePogleda, uV);
  return out;
}

/** Ose valjaka u pogledu (lokalne koordinate pogleda): grupe po osi (x, y), raspon visine i najveci poluprecnik. */
function oseValjaka(t, imePogleda, uV) {
  const P = POGLEDI[imePogleda], d = OSA_PREPUST, ose = [];
  for (const c of t.valjci) {
    const g = ose.find((q) => Math.hypot(q.x - c.x, q.y - c.y) < 1e-9);
    if (g) { g.r = Math.max(g.r, c.r); g.z0 = Math.min(g.z0, c.z0); g.z1 = Math.max(g.z1, c.z1); } else ose.push({ x: c.x, y: c.y, r: c.r, z0: c.z0, z1: c.z1 });
  }
  const segs = [];
  for (const o of ose) {
    if (P.w.osa === 'z') {
      const cx = uV(P.u, o.x), cy = uV(P.v, o.y), R = o.r + d;
      segs.push({ x1: cx - R, y1: cy, x2: cx + R, y2: cy }, { x1: cx, y1: cy - R, x2: cx, y2: cy + R });
    } else {
      const u = uV(P.u, o[P.u.osa]);
      segs.push({ x1: u, y1: o.z0 - d, x2: u, y2: o.z1 + d });
    }
  }
  return spojeno(segs);
}

/** Sva tri pogleda + raspored po metodi E (razmak u mm). */
function triProjekcije(t, razmak = 20) {
  const nacrt = projektuj(t, 'nacrt'), tlocrt = projektuj(t, 'tlocrt'), bokocrt = projektuj(t, 'bokocrt');
  return {
    metoda: 'E',
    pogledi: { nacrt, tlocrt, bokocrt },
    raspored: { // donji levi ugao okvira svakog pogleda u koordinatama lista
      nacrt: { x: 0, y: 0 },
      tlocrt: { x: 0, y: -razmak - tlocrt.visina },
      bokocrt: { x: nacrt.sirina + razmak, y: 0 },
    },
  };
}

// ---- parametri po indeksu -------------------------------------------------
function fnv1a(str) {
  let h = 0x811c9dc5;
  for (const ch of String(str)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Zapis indeksa bez razmaka i malim slovima (pravilo do 07.12.2026; ostaje za proveru starih predaja). */
function kljucIndeksaDoslovno(indeks) { return String(indeks == null ? '' : indeks).trim().toLowerCase().replace(/\s+/g, ''); }
/**
 * Kljuc studenta za seme zadatka i za crtez u pregledacu: broj i godina upisa, ne zapis (F41, isto pravilo kao
 * kanonIndeksa na serveru predaja). "91/2026", "091/26", "91-26" i "91/26g" daju "91/26"; godina se ne pogadja,
 * pa "91/25" ostaje drugi student. Oblik bez godine ("91") ili sa godinom napred ("2024/0123") ostaje doslovan.
 */
function kljucIndeksa(indeks) {
  const k = kljucIndeksaDoslovno(indeks);
  const m = /^0*(\d{1,6})[/._-](?:20)?(\d{2})\p{L}{0,4}$/u.exec(k);
  return m ? m[1] + '/' + m[2] : k;
}

/** Bira vrednosti parametara za vezbu i indeks (deterministicki). opcije.doslovno: staro seme (zapis indeksa), samo za proveru predaja pre F41. */
function parametriZa(vezba, indeks, opcije) {
  const rnd = mulberry32(fnv1a(vezba.id + '|' + (opcije && opcije.doslovno ? kljucIndeksaDoslovno(indeks) : kljucIndeksa(indeks))));
  const out = {};
  for (const [ime, opseg] of Object.entries(vezba.parametri)) {
    const [min, max, korak] = opseg;
    const broj = Math.floor((max - min) / korak) + 1;
    out[ime] = min + korak * Math.floor(rnd() * broj);
  }
  return out;
}

/** Instancira telo vezbe sa konkretnim parametrima. Vrednost je broj, ime parametra ili funkcija (p) => broj. */
function teloZa(vezba, p) {
  const vr = (s) => (typeof s === 'number' ? s : typeof s === 'function' ? s(p) : p[s]);
  const r = (lista) => lista.map(vr);
  const t = { dx: r(vezba.telo.dx), dy: r(vezba.telo.dy), dz: r(vezba.telo.dz), slojevi: vezba.telo.slojevi };
  if (vezba.telo.uglovi) t.uglovi = vezba.telo.uglovi.map((u) => ({ ugao: u.ugao, tip: u.tip, r: vr(u.r) }));
  if (vezba.telo.valjci) t.valjci = vezba.telo.valjci.map((c) => ({ tip: c.tip, x: vr(c.x), y: vr(c.y), r: vr(c.d) / 2, z0: vr(c.z0), z1: vr(c.z1) }));
  return t;
}

module.exports = { UGLOVI, ugloviSvet, POGLEDI, NAZIVI_POGLEDA, OSA_PREPUST, projektuj, opseg, triProjekcije, parametriZa, teloZa, kljucIndeksa, kljucIndeksaDoslovno, fnv1a, mulberry32, proveriTelo, pun };

};
  defs["katalog/grader.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / katalog / grader.js
 * Auto-provera precrtanih pogleda. Student moze da crta pogled bilo gde na listu:
 * pogled se poravnava po donjem levom uglu svog okvira (min x, min y svih linija pogleda).
 * Kolinearne i preklopljene duzi se spajaju, pa redosled i deljenje linija nisu bitni.
 * Ocena po pogledu i tipu linije: pokrivena duzina ocekivanih linija i visak.
 * Krugovi i lukovi (pogled.lukovi.vidljive|nevidljive) ocenjuju se isto, po duzini luka:
 * grupisu se po krugu (centar i poluprecnik), uglovni intervali se spajaju, pa krug moze biti
 * nacrtan i iz vise lukova. Okvir pogleda odredjuju linije (lukovi samo u pogledu bez linija).
 * Ose (pogled.ose, sloj OSE, crta-tacka) su treci tip linije: ocekivana osa je najmanji trazeni
 * prepust van konture; osa duza do OSA_SLOBODNO mm na svakom kraju nije visak. Ose ne ulaze u okvir
 * pogleda (prepust je slobodan, pa ne sme da pomera pogled). Krug ili luk na sloju OSE je visak.
 */

const TOL = 0.05; // mm
const OSA_SLOBODNO = 3; // mm: osa sme da bude duza od ocekivane za ovoliko na svakom kraju
const TIPOVI = ['vidljive', 'nevidljive', 'ose'];

/** Grupe sa intervalima produzenim za d na oba kraja (dozvoljen prepust ose). */
const produzi = (grupe, d) => grupe.map((g) => ({ ...g, iv: g.iv.map(([a, b]) => [a - d, b + d]) }));

function kljucPrave(s) {
  let dx = s.x2 - s.x1, dy = s.y2 - s.y1;
  const L = Math.hypot(dx, dy);
  if (L < TOL) return null;
  dx /= L; dy /= L;
  if (dx < -1e-9 || (Math.abs(dx) < 1e-9 && dy < 0)) { dx = -dx; dy = -dy; }
  const off = -dy * s.x1 + dx * s.y1; // rastojanje prave od koordinatnog pocetka
  const t1 = dx * s.x1 + dy * s.y1, t2 = dx * s.x2 + dy * s.y2;
  return { dx, dy, off, a: Math.min(t1, t2), b: Math.max(t1, t2) };
}

/** Grupise duzi po pravoj i spaja intervale. */
function normalizuj(segs) {
  const grupe = [];
  for (const s of segs) {
    const k = kljucPrave(s);
    if (!k) continue;
    let g = grupe.find((q) => Math.abs(q.dx - k.dx) < 1e-6 && Math.abs(q.dy - k.dy) < 1e-6 && Math.abs(q.off - k.off) < TOL);
    if (!g) { g = { dx: k.dx, dy: k.dy, off: k.off, iv: [] }; grupe.push(g); }
    g.iv.push([k.a, k.b]);
  }
  for (const g of grupe) {
    g.iv.sort((p, q) => p[0] - q[0]);
    const m = [];
    for (const iv of g.iv) {
      if (m.length && iv[0] <= m[m.length - 1][1] + TOL) m[m.length - 1][1] = Math.max(m[m.length - 1][1], iv[1]);
      else m.push(iv.slice());
    }
    g.iv = m;
  }
  return grupe;
}

function duzina(grupe) { return grupe.reduce((s, g) => s + g.iv.reduce((t, [a, b]) => t + b - a, 0), 0); }

/** Duzina dela grupa A koja NIJE pokrivena grupama B (+ lista nepokrivenih komada). */
function nepokriveno(A, B) {
  let L = 0; const komadi = [];
  for (const g of A) {
    const h = B.find((q) => Math.abs(q.dx - g.dx) < 1e-6 && Math.abs(q.dy - g.dy) < 1e-6 && Math.abs(q.off - g.off) < TOL);
    for (const [a, b] of g.iv) {
      let ostatak = [[a, b]];
      if (h) for (const [c, d] of h.iv) {
        const n = [];
        for (const [p, q] of ostatak) {
          if (d < p - TOL || c > q + TOL) { n.push([p, q]); continue; }
          if (c > p + TOL) n.push([p, c]);
          if (d < q - TOL) n.push([d, q]);
        }
        ostatak = n;
      }
      for (const [p, q] of ostatak) {
        if (q - p <= TOL) continue;
        L += q - p;
        const x = (t) => ({ x: g.dx * t - g.dy * g.off, y: g.dy * t + g.dx * g.off });
        const P1 = x(p), P2 = x(q);
        komadi.push({ x1: +P1.x.toFixed(3), y1: +P1.y.toFixed(3), x2: +P2.x.toFixed(3), y2: +P2.y.toFixed(3) });
      }
    }
  }
  return { L, komadi };
}

// ------------------------------------------------------------ krugovi i lukovi
// Luk: { cx, cy, r, a, b } u radijanima, CCW od a do b; bez a i b (ili a === b) je pun krug.
const PUN = Math.PI * 2;
const normUgao = (u) => ((u % PUN) + PUN) % PUN;
function raspon(l) {
  if (typeof l.a !== 'number' || typeof l.b !== 'number') return PUN;
  let s = l.b - l.a;
  while (s <= 1e-9) s += PUN;
  return Math.min(s, PUN);
}
/** Uglovni intervali luka unutar [0, 2pi] (luk preko 0 se deli na dva). */
function intervaliLuka(l) {
  const s = raspon(l);
  if (s >= PUN - 1e-9) return [[0, PUN]];
  const a = normUgao(l.a || 0), b = a + s;
  return b <= PUN ? [[a, b]] : [[a, PUN], [0, b - PUN]];
}
/** Grupise lukove po krugu i spaja uglovne intervale (tolerancija TOL po obimu). */
function normalizujLukove(lukovi) {
  const grupe = [];
  for (const l of lukovi || []) {
    if (!l || !(l.r > TOL)) continue;
    let g = grupe.find((q) => Math.hypot(q.cx - l.cx, q.cy - l.cy) < TOL && Math.abs(q.r - l.r) < TOL);
    if (!g) { g = { cx: l.cx, cy: l.cy, r: l.r, iv: [] }; grupe.push(g); }
    g.iv.push(...intervaliLuka(l));
  }
  for (const g of grupe) {
    const tu = TOL / g.r;
    g.iv.sort((p, q) => p[0] - q[0]);
    const m = [];
    for (const iv of g.iv) {
      if (m.length && iv[0] <= m[m.length - 1][1] + tu) m[m.length - 1][1] = Math.max(m[m.length - 1][1], iv[1]);
      else m.push(iv.slice());
    }
    g.iv = m;
  }
  return grupe;
}
const duzinaLukova = (grupe) => grupe.reduce((s, g) => s + g.iv.reduce((t, [a, b]) => t + (b - a) * g.r, 0), 0);
const stepeni = (u) => +(u * 180 / Math.PI).toFixed(2);

/** Duzina lukova A koja NIJE pokrivena lukovima B (+ nepokriveni komadi, uglovi u stepenima). */
function nepokrivenoLukovi(A, B) {
  let L = 0; const komadi = [];
  for (const g of A) {
    const h = B.find((q) => Math.hypot(q.cx - g.cx, q.cy - g.cy) < TOL && Math.abs(q.r - g.r) < TOL);
    const tu = TOL / g.r;
    let ostatak = g.iv.map((iv) => iv.slice());
    if (h) for (const [c, d] of h.iv) {
      const n = [];
      for (const [p, q] of ostatak) {
        if (d < p - tu || c > q + tu) { n.push([p, q]); continue; }
        if (c > p + tu) n.push([p, c]);
        if (d < q - tu) n.push([d, q]);
      }
      ostatak = n;
    }
    ostatak = ostatak.filter(([p, q]) => (q - p) * g.r > TOL);
    // komad koji prelazi ugao 0 prijavljuje se kao jedan luk
    if (ostatak.length > 1 && ostatak[0][0] < tu && ostatak[ostatak.length - 1][1] > PUN - tu) {
      const prvi = ostatak.shift(); ostatak[ostatak.length - 1] = [ostatak[ostatak.length - 1][0], prvi[1] + PUN];
    }
    for (const [p, q] of ostatak) {
      L += (q - p) * g.r;
      komadi.push({ cx: +g.cx.toFixed(3), cy: +g.cy.toFixed(3), r: +g.r.toFixed(3), od: stepeni(normUgao(p)), do: stepeni(q - p >= PUN - tu ? PUN : normUgao(q) || PUN) });
    }
  }
  return { L, komadi };
}

/** Tacke koje odredjuju okvir luka: krajevi i kvadranti koji leze na luku. */
function tackeLuka(l) {
  const out = [];
  for (const [a, b] of intervaliLuka(l)) {
    for (const u of [a, b, Math.PI / 2, Math.PI, 1.5 * Math.PI]) if (u >= a - 1e-12 && u <= b + 1e-12) out.push({ x: l.cx + l.r * Math.cos(u), y: l.cy + l.r * Math.sin(u) });
  }
  return out;
}

/**
 * Donji levi ugao pogleda. Okvir odredjuju linije; lukovi samo kad pogled nema nijednu liniju
 * (npr. pogled valjka odozgo je sam krug). Tako suvisan krug van pogleda kosta svoju duzinu,
 * a ne pomera ceo pogled. Isto pravilo vazi za ocekivani i predati pogled.
 */
function okvirMin(segs, lukovi) {
  let mx = Infinity, my = Infinity;
  for (const s of segs) { mx = Math.min(mx, s.x1, s.x2); my = Math.min(my, s.y1, s.y2); }
  if (!segs.length) for (const l of lukovi || []) for (const p of tackeLuka(l)) { mx = Math.min(mx, p.x); my = Math.min(my, p.y); }
  return { x: isFinite(mx) ? mx : 0, y: isFinite(my) ? my : 0 };
}
/** Spoljne mere pogleda (sirina i visina u mm): vidljive i nevidljive linije i lukovi; ose ne ulaze (slobodan prepust). */
function merePogleda(pogled) {
  if (!pogled) return null;
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  const dodaj = (x, y) => { if (x < minx) minx = x; if (y < miny) miny = y; if (x > maxx) maxx = x; if (y > maxy) maxy = y; };
  for (const s of [...(pogled.vidljive || []), ...(pogled.nevidljive || [])]) { dodaj(s.x1, s.y1); dodaj(s.x2, s.y2); }
  for (const l of sviLukovi(pogled)) for (const p of tackeLuka(l)) dodaj(p.x, p.y);
  if (!isFinite(minx)) return null;
  return { sirina: +(maxx - minx).toFixed(1), visina: +(maxy - miny).toFixed(1) };
}
const pomeri = (segs, o) => segs.map((s) => ({ x1: s.x1 - o.x, y1: s.y1 - o.y, x2: s.x2 - o.x, y2: s.y2 - o.y }));
const pomeriLukove = (lukovi, o) => (lukovi || []).map((l) => ({ ...l, cx: l.cx - o.x, cy: l.cy - o.y }));
const lukoviTipa = (pogled, tip) => (pogled && pogled.lukovi && pogled.lukovi[tip]) || [];
const sviLukovi = (pogled) => [...lukoviTipa(pogled, 'vidljive'), ...lukoviTipa(pogled, 'nevidljive')];

/**
 * ocekivano: { nacrt:{vidljive,nevidljive,ose?,lukovi?:{vidljive,nevidljive,ose?}}, tlocrt:{...}, bokocrt:{...} }
 * predato:   isti oblik, koordinate bilo gde. I ocekivani i predati pogled se poravnavaju po svom okviru
 *            (za pogled iz samih linija sa okvirom u 0,0 to je isto kao ranije).
 * Komadi lukova u nedostaje/suvisno imaju oblik { cx, cy, r, od, do } (stepeni, CCW).
 */
function oceni(ocekivano, predato) {
  const pogledi = {};
  let ukupno = 0, pogodjeno = 0, visak = 0;
  for (const ime of ['nacrt', 'tlocrt', 'bokocrt']) {
    const e = ocekivano[ime], p = predato[ime] || { vidljive: [], nevidljive: [] };
    const o = okvirMin([...(p.vidljive || []), ...(p.nevidljive || [])], sviLukovi(p));
    const oe = okvirMin([...(e.vidljive || []), ...(e.nevidljive || [])], sviLukovi(e));
    const r = {};
    for (const tip of TIPOVI) {
      const E = normalizuj(pomeri(e[tip] || [], oe)), S = normalizuj(pomeri(p[tip] || [], o));
      const EL = normalizujLukove(pomeriLukove(lukoviTipa(e, tip), oe)), SL = normalizujLukove(pomeriLukove(lukoviTipa(p, tip), o));
      const nedostaje = nepokriveno(E, S), suvisno = nepokriveno(S, tip === 'ose' ? produzi(E, OSA_SLOBODNO) : E);
      const nedostajeL = nepokrivenoLukovi(EL, SL), suvisnoL = nepokrivenoLukovi(SL, EL);
      const LE = duzina(E) + duzinaLukova(EL);
      r[tip] = { ocekivano: +LE.toFixed(2), nedostaje: [...nedostaje.komadi, ...nedostajeL.komadi], suvisno: [...suvisno.komadi, ...suvisnoL.komadi] };
      ukupno += LE; pogodjeno += LE - nedostaje.L - nedostajeL.L; visak += suvisno.L + suvisnoL.L;
    }
    r.tacno = TIPOVI.every((tip) => !r[tip].nedostaje.length && !r[tip].suvisno.length);
    // pomak: donji levi ugao PREDATOG pogleda; komad + pomak = mesto na crtezu studenta (pregled razlike)
    r.pomak = { x: o.x, y: o.y };
    r.prazan = !TIPOVI.some((tip) => (p[tip] || []).length || lukoviTipa(p, tip).length);
    r.mere = { ocekivano: merePogleda(e), predato: merePogleda(p) };
    pogledi[ime] = r;
  }
  const pokrivenost = ukupno ? pogodjeno / ukupno : 1;
  const kazna = ukupno ? Math.min(1, visak / ukupno) : 0;
  const poeni = Math.max(0, Math.round(100 * (pokrivenost - kazna)));
  return { tacno: Object.values(pogledi).every((v) => v.tacno), poeni, pokrivenost: +pokrivenost.toFixed(4), visak: +visak.toFixed(2), pogledi };
}

/**
 * Razlika ocene na crtezu studenta: komadi nedostaje/suvisno vraceni iz poravnatog okvira u koordinate crteza.
 * Duz: { pogled, tip, vrsta, x1, y1, x2, y2 }; luk: { pogled, tip, vrsta, cx, cy, r, od, do } (stepeni, CCW).
 * vrsta: 'nedostaje' | 'visak'. Pogled koji student nije ni poceo (prazan) nema mesto na crtezu:
 * njegovi komadi se ne vracaju, a ime ide u `prazni` (pregled pise "ceo pogled nedostaje").
 */
function razlikaNaCrtezu(rez) {
  const komadi = [], prazni = [];
  const r3 = (v) => +v.toFixed(3);
  for (const ime of ['nacrt', 'tlocrt', 'bokocrt']) {
    const q = rez && rez.pogledi && rez.pogledi[ime];
    if (!q) continue;
    if (q.prazan) { if (!q.tacno) prazni.push(ime); continue; }
    const o = q.pomak || { x: 0, y: 0 };
    for (const tip of TIPOVI) {
      for (const [vrsta, niz] of [['nedostaje', q[tip].nedostaje], ['visak', q[tip].suvisno]]) for (const k of niz) {
        komadi.push('cx' in k ? { pogled: ime, tip, vrsta, cx: r3(k.cx + o.x), cy: r3(k.cy + o.y), r: k.r, od: k.od, do: k.do }
          : { pogled: ime, tip, vrsta, x1: r3(k.x1 + o.x), y1: r3(k.y1 + o.y), x2: r3(k.x2 + o.x), y2: r3(k.y2 + o.y) });
      }
    }
  }
  return { komadi, prazni };
}

// ------------------------------------------------------------ F50: tacan oblik na pogresnom sloju, koraci vezbe
/** Komad luka iz ocene ({ cx, cy, r, od, do } u stepenima) nazad u luk za normalizujLukove (radijani). */
const lukIzKomada = (k) => ({ cx: k.cx, cy: k.cy, r: k.r, a: k.od * Math.PI / 180, b: k.do * Math.PI / 180 });
/** Deo grupa A koji JESTE pokriven grupama B: { L, komadi }. */
function pokriveno(A, B) {
  const van = nepokriveno(A, B);
  const unutra = nepokriveno(A, normalizuj(van.komadi));
  return { L: duzina(A) - van.L, komadi: unutra.komadi };
}
function pokrivenoLukovi(A, B) {
  const van = nepokrivenoLukovi(A, B);
  const unutra = nepokrivenoLukovi(A, normalizujLukove(van.komadi.map(lukIzKomada)));
  return { L: duzinaLukova(A) - van.L, komadi: unutra.komadi };
}
const PRAG_SLOJA = 0.5; // jedinica crteza: kraci komad se ne prijavljuje kao pogresan sloj

/**
 * Ono sto je nacrtano na pravom mestu, a na pogresnom sloju (vidljive / nevidljive / ose).
 * Ocena (oceni) se ne menja: ovo je samo objasnjenje za studenta i oznaka na platnu.
 * Kad pogled nema nijednu konturnu liniju ni luk (sve je, recimo, na sloju OSE), oceni ga poravnava u 0,0;
 * ovde se tada poravnava po okviru svih linija pogleda, pa se oblik ipak prepozna (redovnoPoravnanje = false).
 * Vraca { ima, pogledi: { ime: { pomak, redovnoPoravnanje, samoSloj, stavke: [{ treba, jeste, duzina, komadi }] } } }.
 * Komadi su u poravnatom okviru (komad + pomak = mesto na crtezu studenta), lukovi kao { cx, cy, r, od, do }.
 * samoSloj: posle prebacivanja na pravi sloj u tom pogledu vise nista ne nedostaje.
 */
function pogresanSloj(ocekivano, predato) {
  const pogledi = {};
  for (const ime of ['nacrt', 'tlocrt', 'bokocrt']) {
    const e = ocekivano && ocekivano[ime], p = predato && predato[ime];
    if (!e || !p) continue;
    const sveLinije = TIPOVI.flatMap((t) => p[t] || []), sviL = TIPOVI.flatMap((t) => lukoviTipa(p, t));
    if (!sveLinije.length && !sviL.length) continue;
    const kontura = [...(p.vidljive || []), ...(p.nevidljive || [])];
    const redovno = kontura.length > 0 || sviLukovi(p).length > 0;
    const o = redovno ? okvirMin(kontura, sviLukovi(p)) : okvirMin(sveLinije, sviL);
    const oe = okvirMin([...(e.vidljive || []), ...(e.nevidljive || [])], sviLukovi(e));
    const stavke = [];
    let fali = 0, objasnjeno = 0;
    for (const treba of TIPOVI) {
      const E = normalizuj(pomeri(e[treba] || [], oe)), EL = normalizujLukove(pomeriLukove(lukoviTipa(e, treba), oe));
      // ocekivano na sloju "treba" koje student na tom sloju nema
      const F = normalizuj(nepokriveno(E, normalizuj(pomeri(p[treba] || [], o))).komadi);
      const FL = normalizujLukove(nepokrivenoLukovi(EL, normalizujLukove(pomeriLukove(lukoviTipa(p, treba), o))).komadi.map(lukIzKomada));
      fali += duzina(F) + duzinaLukova(FL);
      for (const jeste of TIPOVI) {
        if (jeste === treba) continue;
        const a = pokriveno(F, normalizuj(pomeri(p[jeste] || [], o)));
        const b = pokrivenoLukovi(FL, normalizujLukove(pomeriLukove(lukoviTipa(p, jeste), o)));
        const L = a.L + b.L;
        if (L < PRAG_SLOJA) continue;
        objasnjeno += L;
        stavke.push({ treba, jeste, duzina: +L.toFixed(2), komadi: [...a.komadi, ...b.komadi] });
      }
    }
    if (stavke.length) pogledi[ime] = { pomak: { x: o.x, y: o.y }, redovnoPoravnanje: redovno, samoSloj: fali - objasnjeno < PRAG_SLOJA, stavke };
  }
  return { ima: Object.keys(pogledi).length > 0, pogledi };
}

/**
 * Da li je deo ocekivanog pogleda nacrtan (kvacica uz korak vezbe u panelu Zadatak).
 * e: ocekivani pogled; q: rez.pogledi[ime] iz oceni(); deo: { tip?: 'vidljive', linije: [indeksi u e[tip]], lukovi: [indeksi u e.lukovi[tip]] }.
 */
function deoNacrtan(e, q, deo) {
  if (!e || !q || q.prazan || !deo) return false;
  const tip = deo.tip || 'vidljive';
  const oe = okvirMin([...(e.vidljive || []), ...(e.nevidljive || [])], sviLukovi(e));
  const fali = (q[tip] && q[tip].nedostaje) || [];
  const D = normalizuj(pomeri((deo.linije || []).map((i) => (e[tip] || [])[i]).filter(Boolean), oe));
  if (pokriveno(D, normalizuj(fali.filter((k) => !('cx' in k)))).L > TOL) return false;
  const DL = normalizujLukove(pomeriLukove((deo.lukovi || []).map((i) => lukoviTipa(e, tip)[i]).filter(Boolean), oe));
  return pokrivenoLukovi(DL, normalizujLukove(fali.filter((k) => 'cx' in k).map(lukIzKomada))).L <= TOL;
}

/** Broj ocekivanih komada tipa u pogledu posle spajanja kolinearnih duzi (za opis koraka): { linija, krugova, lukova }. */
function brojKomada(e, tip) {
  const linija = normalizuj((e && e[tip]) || []).reduce((n, g) => n + g.iv.length, 0);
  const L = lukoviTipa(e, tip), krugova = L.filter((l) => raspon(l) >= PUN - 1e-9).length;
  return { linija, krugova, lukova: L.length - krugova };
}

module.exports = { oceni, razlikaNaCrtezu, merePogleda, normalizuj, nepokriveno, normalizujLukove, nepokrivenoLukovi, pogresanSloj, deoNacrtan, brojKomada, TOL, OSA_SLOBODNO, TIPOVI };

};
  defs["katalog/koraci.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / katalog / koraci.js
 * Koraci vezbe za panel Zadatak: sta se radi, kako se radi, kako je isto u AutoCAD-u, i kvacica kad je taj deo nacrtan.
 * Kvacice dolaze iz iste ocene kao dugme Proveri (grader.oceni): korak ne moze biti gotov a da ocena kaze drugacije.
 *
 * Vezbe tri projekcije: koraci se izvode iz ocekivanih pogleda (mere okvira, broj ivica po sloju, krugovi, ose).
 * Ravne vezbe (V00, V20): koraci su u podacima vezbe (katalog/vezbe-ravne.js, polje `koraci`); svaki kaze koji deo
 * ocekivanog crteza donosi (`deo`), a `unos` je tacno ono sto se kuca u komandnu liniju (isti niz izvodi test).
 *
 * Tekst koraka je obican tekst; `ovako` oznacava ono sto se kuca (stranica to prikazuje kao kod).
 */

const G = require('./grader');
const P = require('./projekcije');

const POGLEDI = ['nacrt', 'tlocrt', 'bokocrt'];
const SLOJEVI = { vidljive: 'Vidljive', nevidljive: 'Nevidljive', ose: 'Ose' };

/** 1 linija, 2 linije, 5 linija. */
function mnozina(n, [jedan, dva, pet]) {
  const d = n % 10, s = n % 100;
  return d === 1 && s !== 11 ? jedan : d >= 2 && d <= 4 && (s < 12 || s > 14) ? dva : pet;
}
const linija = (n) => `${n} ${mnozina(n, ['linija', 'linije', 'linija'])}`;
/** Akuzativ: nacrtaj 1 liniju, 2 linije, 5 linija. */
const liniju = (n) => `${n} ${mnozina(n, ['liniju', 'linije', 'linija'])}`;
const krugova = (n) => `${n} ${mnozina(n, ['krug', 'kruga', 'krugova'])}`;
const lukova = (n) => `${n} ${mnozina(n, ['luk', 'luka', 'lukova'])}`;
const broj = (v) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : String(+v.toFixed(1)));

/** Niz unosa u komandnu liniju kao tekst koraka: ['L', '0,0', ''] -> "`L` ↵ `0,0` ↵ ↵". */
const tekstUnosa = (unos) => unos.map((u) => (u === '' ? '↵' : '`' + u + '` ↵')).join(' ');

/** Da li je spoljna kontura pogleda pun pravougaonik okvira (tada se pocinje komandom RECTANG). */
function konturaJePravougaonik(e) {
  const m = G.merePogleda({ vidljive: e.vidljive, nevidljive: [], lukovi: { vidljive: [], nevidljive: [] } });
  if (!m || !e.vidljive.length) return false;
  let x0 = Infinity, y0 = Infinity;
  for (const s of e.vidljive) { x0 = Math.min(x0, s.x1, s.x2); y0 = Math.min(y0, s.y1, s.y2); }
  const x1 = x0 + m.sirina, y1 = y0 + m.visina;
  const okvir = [{ x1: x0, y1: y0, x2: x1, y2: y0 }, { x1, y1: y0, x2: x1, y2: y1 }, { x1, y1, x2: x0, y2: y1 }, { x1: x0, y1, x2: x0, y2: y0 }];
  return G.nepokriveno(G.normalizuj(okvir), G.normalizuj(e.vidljive)).L < G.TOL;
}

const GDE = {
  nacrt: '',
  tlocrt: ' Crta se ispod prednjeg izgleda, levom ivicom ispod njegove leve ivice.',
  bokocrt: ' Crta se desno od prednjeg izgleda, na istoj visini.',
};

/** Koraci jednog pogleda vezbe tri projekcije. */
function koraciPogleda(ime, e, q, jed) {
  const naziv = P.NAZIVI_POGLEDA[ime], out = [];
  const mere = G.merePogleda(e), v = G.brojKomada(e, 'vidljive'), n = G.brojKomada(e, 'nevidljive'), o = G.brojKomada(e, 'ose');
  const nacrtano = !!q && !q.prazan;
  const gotov = (tip) => (q ? nacrtano && q[tip].nedostaje.length === 0 : null);
  if (v.linija || v.krugova || v.lukova) {
    const okvir = mere ? `${broj(mere.sirina)} × ${broj(mere.visina)} ${jed}` : '';
    let kako = `Dugme pogleda „${naziv}“ i sloj „Vidljive“.${GDE[ime]} `;
    if (v.linija && konturaJePravougaonik(e)) {
      kako += `Spoljna kontura je pravougaonik ${okvir}: \`REC\` ↵, klik za prvi ugao, pa \`@${broj(mere.sirina)},${broj(mere.visina)}\` ↵.`;
      if (v.linija > 4) kako += ` Unutra još ${linija(v.linija - 4)}: \`L\` ↵ od temena do temena, mere su na zadatku.`;
    } else if (v.linija) {
      kako += `Pogled staje u okvir ${okvir}, a kontura nije pun pravougaonik: \`L\` ↵, pa ivicu po ivicu (\`@${broj(mere.sirina)},0\` je ${broj(mere.sirina)} udesno, \`@0,${broj(mere.visina)}\` naviše), \`C\` ↵ zatvara. Ukupno ${linija(v.linija)}.`;
    } else kako += `Pogled staje u okvir ${okvir} i nema pravih ivica.`;
    if (v.krugova) kako += ` ${v.linija ? 'Zatim ' : ''}${krugova(v.krugova)}: \`C\` ↵, centar, pa poluprečnik (ili \`D\` ↵ i prečnik).`;
    if (v.lukova) kako += ` ${lukova(v.lukova)}: \`A\` ↵, tri tačke ili opcija Centar.`;
    out.push({ id: `${ime}-vidljive`, naslov: `${naziv}: vidljive ivice`, kako: kako.trim(),
      autocad: ime === 'nacrt' ? 'Komande i unos su isti. Dugmeta pogleda nema: sva tri pogleda su na istom crtežu, u istom rasporedu.' : '', gotovo: gotov('vidljive') });
  }
  if (n.linija || n.krugova || n.lukova) {
    const sta = [n.linija ? liniju(n.linija) : '', n.krugova ? krugova(n.krugova) : '', n.lukova ? lukova(n.lukova) : ''].filter(Boolean).join(' i ');
    out.push({ id: `${ime}-nevidljive`, naslov: `${naziv}: nevidljive ivice`,
      kako: `Izaberi sloj „Nevidljive“ i nacrtaj ${sta}: to su ivice koje su na zadatku isprekidane. Posle vrati sloj „Vidljive“.`,
      autocad: 'Sloj biraš u listi slojeva (Home → Layers). Sloj za nevidljive ivice ima tip linije HIDDEN; slojeve pravi komanda `LA` ↵.', gotovo: gotov('nevidljive') });
  }
  if (o.linija) {
    out.push({ id: `${ime}-ose`, naslov: `${naziv}: ose`,
      kako: `${linija(o.linija)} na sloju „Ose“: dugme Centar (\`CM\`) pa klik na krug, ili Osa (\`CL\`) pa dve paralelne ivice. Osa prelazi konturu 2–5 mm.`,
      autocad: 'Iste komande: CENTERMARK i CENTERLINE. Ručno: sloj sa tipom linije CENTER.', gotovo: gotov('ose') });
  }
  return out;
}

/* F53: vezba izbora (V18). Brisanje se prati po dogadjajima dnevnika poteza (studio/komande.js):
 * 'prozor' (okvir, sa oznakama koje je izabrao), 'izbor' (izbor bez komande), 'komanda', 'brisanje'.
 * Brisanje je "jednim okvirom" kad je pre njega bila tacno jedna radnja izbora, i to okvir koji je izabrao bas obrisane objekte. */
const novoPracenje = () => ({ akcije: 0, okvir: null, izProzora: false, brisanja: [] });
const istiSkup = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
/** Upisuje dogadjaj u stanje pracenja st (menja ga) i vraca ga. Ostali dogadjaji se ne gledaju. */
function pratiBrisanja(st, ev, d) {
  const p = d || {};
  if (ev === 'prozor') {
    st.okvir = { ids: (p.ids || []).slice(), presecanje: !!p.presecanje }; st.akcije += 1; st.izProzora = true;
  } else if (ev === 'izbor') {
    const izOkvira = st.izProzora, ids = p.ids || [];
    st.izProzora = false;
    if (!p.skinuto && p.ukupno === ids.length) { st.akcije = 1; if (!izOkvira) st.okvir = null; }   // izbor je poceo iz pocetka
    else if (!izOkvira) st.akcije += 1;
  } else if (ev === 'komanda') {
    if (!p.izabrano) { st.akcije = 0; st.okvir = null; st.izProzora = false; }
  } else if (ev === 'brisanje') {
    const ids = p.ids || (p.id ? [p.id] : []);
    const jednim = st.akcije === 1 && !!st.okvir && istiSkup(st.okvir.ids, ids);
    st.brisanja.push({ ids, okvir: jednim ? (st.okvir.presecanje ? 'crossing' : 'window') : null });
    if (st.brisanja.length > 60) st.brisanja.splice(0, st.brisanja.length - 60);
    st.akcije = 0; st.okvir = null; st.izProzora = false;
  }
  return st;
}
const NAZIV_SMERA = { window: 'Window', crossing: 'Crossing' };
const VRATI = '↶ (`U` ↵) vraća';
/**
 * Stanje koraka vezbe izbora: { gotovo, upozorenje, smer? }. ok: { visak, ostaje }; prisutni: Set oznaka objekata na crtezu;
 * pracenje: stanje iz pratiBrisanja. Gotov je kad viska vise nema na crtezu, sve sto ostaje jeste, a poslednje brisanje
 * koje je dotaklo visak bilo je jedan okvir koji je izabrao tacno visak.
 */
function stanjeOkvira(ok, prisutni, pracenje) {
  const obrisano = ok.visak.filter((id) => !prisutni.has(id)).length;
  const fali = ok.ostaje.filter((id) => !prisutni.has(id)).length;
  const poslednje = [...((pracenje && pracenje.brisanja) || [])].reverse().find((b) => b.ids.some((id) => ok.visak.includes(id)));
  const jednim = !!poslednje && !!poslednje.okvir && istiSkup(poslednje.ids, ok.visak);
  if (obrisano === ok.visak.length && !fali && jednim) return { gotovo: true, upozorenje: '', smer: poslednje.okvir };
  let upozorenje = '';
  if (fali) upozorenje = `Obrisano je i ono što treba da ostane: okvir je bio u pogrešnom smeru ili prevelik. ${VRATI}, pa probaj drugi smer.`;
  else if (obrisano === ok.visak.length) upozorenje = `Višak je obrisan, ali ne jednim okvirom. ${VRATI} (ili dugme Vrati početni crtež), pa probaj jednim okvirom.`;
  else if (obrisano) upozorenje = `Obrisano je ${obrisano} od ${ok.visak.length}. Zadatak traži jedan okvir za sve: ${VRATI}, pa probaj ponovo.`;
  return { gotovo: false, upozorenje };
}

/** Korak ravne vezbe iz podataka vezbe. st: { prisutni, pracenje } za korake vezbe izbora (k.okvir). */
function korakRavne(k, i, e, q, st) {
  let gotovo = null, upozorenje = '';
  if (k.okvir && q && st && st.prisutni) ({ gotovo, upozorenje } = stanjeOkvira(k.okvir, st.prisutni, st.pracenje));
  if (k.deo) {
    gotovo = q ? G.deoNacrtan(e, q, k.deo) : null;
    if (gotovo && k.bezViskaU) {
      const [ax, ay, bx, by] = k.bezViskaU, t = 0.5;
      const u = (x, y) => x >= ax - t && x <= bx + t && y >= ay - t && y <= by + t;
      gotovo = !q.vidljive.suvisno.some((s) => !('cx' in s) && u(s.x1, s.y1) && u(s.x2, s.y2));
    }
  }
  const kako = [k.unos ? tekstUnosa(k.unos) : '', k.kako || ''].filter(Boolean).join(' ');
  return { id: `k${i + 1}`, naslov: k.naslov, kako, posle: k.posle || '', autocad: k.autocad || '', gotovo, vezbanje: !!k.vezbanje, ...(upozorenje ? { upozorenje } : {}) };
}

/**
 * Koraci vezbe sa stanjem.
 * v: vezba; ocekivano: pogledi (kao za grader.oceni); rez: rezultat grader.oceni za sadasnji crtez (ili null: bez kvacica);
 * stanje: { jedinica?: 'mm', poslato?: boolean (ovaj crtez je kod profesora), ent?: objekti crteza, pracenje?: stanje iz
 *   pratiBrisanja; ent i pracenje daju kvacicu "jednim okvirom" u vezbi izbora V18 }.
 * Vraca [{ id, naslov, kako, posle?, autocad, gotovo: true | false | null, vezbanje?, upozorenje? }]; gotovo = null: korak nema proveru.
 */
function koraciVezbe(v, ocekivano, rez, stanje) {
  const st = stanje || {}, jed = st.jedinica || (v && v.jedinica) || 'mm';
  const q = (ime) => (rez && rez.pogledi ? rez.pogledi[ime] : null);
  const out = [];
  const okv = { prisutni: st.ent ? new Set(st.ent.map((x) => x.id)) : null, pracenje: st.pracenje };
  if (v && v.ravna) (v.koraci || []).forEach((k, i) => out.push(korakRavne(k, i, ocekivano.nacrt, q('nacrt'), okv)));
  else for (const ime of POGLEDI) out.push(...koraciPogleda(ime, ocekivano[ime], q(ime), jed));
  const nacrtano = !!rez && POGLEDI.some((ime) => q(ime) && !q(ime).prazan);
  const bezViska = !!rez && POGLEDI.every((ime) => !q(ime) || G.TIPOVI.every((t) => q(ime)[t].suvisno.length === 0));
  out.push({ id: 'visak', naslov: 'Bez viška',
    kako: 'Duple, predugačke i probne linije su višak i skidaju poene. Izaberi ih klikom ili okvirom (nadesno Window, nalevo Crossing), pa `E` ↵ ili taster Delete. Pomoćne prave (`XL`) se ne ocenjuju.',
    autocad: 'Isto: izbor klikom ili okvirom, pa `E` ↵ ili Delete.', gotovo: rez ? nacrtano && bezViska : null });
  out.push({ id: 'proveri', naslov: 'Proveri: 100 / 100',
    kako: 'Dugme Proveri gore. Crveno isprekidano nedostaje, narandžasto je višak, ljubičasto je na pogrešnom sloju. Popravi, pa ponovo Proveri.',
    autocad: 'Dugmeta Proveri nema: meru proveravaš komandom `DI` ↵ (DIST) i klikom na dva temena.', gotovo: rez ? !!rez.tacno : null });
  out.push({ id: 'predaja', naslov: 'Pošalji profesoru',
    kako: 'Predaja → Pošalji profesoru, pa sačekaj „✓ Primljeno“. Možeš slati više puta; važi poslednja predaja.',
    autocad: '', gotovo: st.poslato == null ? null : !!st.poslato });
  return out;
}

module.exports = { koraciVezbe, novoPracenje, pratiBrisanja, stanjeOkvira, NAZIV_SMERA, tekstUnosa, konturaJePravougaonik, mnozina, SLOJEVI };

};
  defs["katalog/objasnjenja.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / katalog / objasnjenja.js — F57: „O vežbi“ za svaku vežbu Studija.
 *
 * Semir (09.12.2026): svaka lekcija treba da ima zaokruženo šta student uči, smisao i kako se vežba radi,
 * jasno i jednostavno, „kao detetu“. Zato svaka vežba ima tri dela:
 *   uci   — šta student uči (jedna do tri kratke rečenice),
 *   zasto — zašto je to važno, smisao u pravom crtanju,
 *   kako  — plan rada u 3–5 kratkih tačaka (tačan unos za svaki deo ostaje u koracima, katalog/koraci.js).
 * Vežbe tri projekcije dobijaju i zajednički podsetnik TRI_POGLEDA.
 *
 * Činjenice o skrivenim ivicama i osnovi proverene su na modulu projekcija (sesija F57, pogledi.cjs):
 * npr. V08/V13 imaju po 2 nevidljive linije u prednjem i bočnom izgledu, V09 po 3, osnova V10 su 8 pravih
 * (dva pravougaonika koja se seku). Komande i odgovori (`MI`, `CHA`, `D`, `F`, `R` ...) su iz studio/komande.js;
 * test tests/f57-objasnjenja.test.js proverava da svaka ukucana komanda postoji u Studiju.
 * Tekst je običan; `ovako` je ono što se kuca (stranica ga prikazuje kao kod).
 */

const TRI_POGLEDA = Object.freeze({
  naslov: 'Podsetnik: tri pogleda',
  tekst: [
    'Zamisli da predmet držiš u ruci i gledaš ga iz tri pravca.',
    'Spreda vidiš **prednji izgled**. Odozgo vidiš **osnovu**, i ona se crta ispod prednjeg izgleda. Sa strane vidiš **bočni izgled**, i on se crta desno od prednjeg.',
    'Pogledi stoje u redu. Predmet je u osnovi širok isto koliko i u prednjem izgledu. U bočnom izgledu je visok isto koliko i u prednjem.',
    'Ivica koju vidiš crta se punom linijom. Ivica skrivena iza nečeg crta se isprekidano, na sloju „Nevidljive“.',
    'Mere zavise od tvog indeksa, pa svako crta svoj predmet.',
  ],
});

const PROVERI = 'Kad su koraci ispod zeleni, pritisni Proveri, pa Pošalji profesoru.';

const OBJASNJENJA = Object.freeze({
  V00: {
    uci: 'Prve komande AutoCAD-a: liniju tačno po meri, paralelnu liniju (OFFSET), sečenje viška (TRIM), krug i luk.',
    zasto: 'U AutoCAD-u se ne crta „od oka“. Svaka linija ima tačnu dužinu koju ukucaš. Sa ovih pet komandi nacrtaš skoro svaki ravan predmet. Ovo je proba: mere su iste za sve, a greška ništa ne košta.',
    kako: [
      'Pogledaj crtež: pločica 100 × 60, unutra okvir, tri otvora i ručka na vrhu.',
      'Radi korake ispod redom. U svakom piše tačno šta kucaš, a ↵ znači Enter.',
      'Pogrešio si? ↶ ili `U` ↵ vraća jedan korak nazad. Ništa se ne kvari.',
      PROVERI,
    ],
  },
  V01: {
    uci: 'Kako se predmet prenosi na papir iz tri pravca. Kvadar je obična kutija, pa je svaki njegov pogled pravougaonik. Usput učiš da kucaš meru umesto da klikćeš: `@50,0` znači „50 udesno od poslednje tačke“.',
    zasto: 'Svaki tehnički crtež, od šrafa do kuće, sastoji se od ovakvih pogleda. Iz njih majstor zna kako predmet izgleda i koliki je, iako ga nikad nije video. Kutija je prva stepenica: ostali predmeti su kutije sa dodacima i izrezima.',
    kako: [
      'Na zadatku pročitaj tri mere: širinu, dubinu i visinu.',
      'Prednji izgled je pravougaonik širina × visina. Osnova ispod njega je širina × dubina. Bočni izgled desno je dubina × visina.',
      'Pre svakog pogleda pritisni dugme tog pogleda, pa crtaj sa `REC` ↵, klik, i `@širina,visina` ↵.',
      PROVERI,
    ],
  },
  V02: {
    uci: 'Predmet koji nije kutija. Spreda izgleda kao slovo L, pa se crta liniju po liniju. Učiš i da držiš poglede u redu: ista ivica stoji tačno ispod sebe u osnovi.',
    zasto: 'Tri pogleda su jedan predmet. Ako osnova „pobegne“ ulevo ili udesno, crtež laže i majstor ne može da ga pročita. ORTHO crta samo vodoravno i uspravno, a OSNAP kači klik za teme. Tako ne možeš da promašiš.',
    kako: [
      'Uključi ORTHO (F8) i OSNAP (F3).',
      'Prednji izgled: oblik slova L, sa `L` ↵ ivicu po ivicu, a `C` ↵ zatvara oblik.',
      'Osnova ide ispod, bočni izgled desno. Svaka ivica stepena mora da se poklopi sa istom ivicom u susednom pogledu.',
      'U bočnom izgledu ivica stepena je skrivena iza visokog dela, pa ide isprekidano, na sloj „Nevidljive“. ' + PROVERI,
    ],
  },
  V03: {
    uci: 'Skrivenu ivicu u prednjem izgledu. Deo predmeta stoji iza drugog i spreda se ne vidi. Crtež ipak mora da kaže da je tu, pa se njegova ivica crta isprekidano, na sloju „Nevidljive“.',
    zasto: 'Bez isprekidane linije dva različita predmeta mogu da imaju isti crtež. Isprekidana linija kaže: „iza ovoga ima još nešto“. To je jedno od najvažnijih pravila tehničkog crtanja.',
    kako: [
      'Zamisli stepenik okrenut od tebe: napred je visok, pozadi nizak. Spreda se niski deo ne vidi, jer ga visoki zaklanja.',
      'Prednji izgled crtaj punom linijom, na sloju „Vidljive“.',
      'Za skrivenu ivicu izaberi sloj „Nevidljive“: linija se sama crta isprekidano. Posle vrati sloj „Vidljive“.',
      'U osnovi i bočnom izgledu stepenik se vidi, pa su tu sve linije pune. ' + PROVERI,
    ],
  },
  V04: {
    uci: 'Simetriju. Leva i desna polovina ovog predmeta su iste, kao krila leptira. Nacrtaš jednu polovinu, a drugu dobiješ komandom MIRROR (ogledalo).',
    zasto: 'Mnogi predmeti su simetrični. Crtaš upola manje, a druga strana ne može da ispadne pogrešna, jer je ona slika prve u ogledalu.',
    kako: [
      'Spreda predmet izgleda kao slovo T okrenuto naopako: široka ploča dole, uži deo gore u sredini.',
      'Nacrtaj levu polovinu prednjeg izgleda, do zamišljene ose u sredini.',
      '`MI` ↵ (MIRROR): izaberi tu polovinu, ↵, pa klikni dve tačke na osi u sredini. Na pitanje da li da obriše original pritisni ↵ (Ne).',
      'Isto možeš i u osnovi. ' + PROVERI,
    ],
  },
  V05: {
    uci: 'Kako se crta žleb (kanal) komandama OFFSET i TRIM. Umesto da računaš svaku tačku, napraviš paralelnu liniju na tačnoj udaljenosti i odsečeš ono što štrči.',
    zasto: 'U pravom crtanju retko se kuca svaka koordinata. Brže je i sigurnije „pomeriti“ postojeću ivicu za meru (OFFSET) i očistiti višak (TRIM). Tako se crta većina delova.',
    kako: [
      'Spreda predmet izgleda kao slovo U: dva zida, a između njih kanal kroz celu dubinu.',
      'Nacrtaj spoljnu konturu prednjeg izgleda kao pravougaonik.',
      '`O` ↵ (OFFSET): odmakni ivice za debljinu zida i za dubinu kanala. `TR` ↵ (TRIM): odseci krajeve koji štrče.',
      'U bočnom izgledu dno kanala je skriveno iza zida, pa je ta linija isprekidana. ' + PROVERI,
    ],
  },
  V06: {
    uci: 'Ponavljanje. Tri stepenika su ista, pa jedan nacrtaš, a ostale dobiješ komandom COPY (kopiraj).',
    zasto: 'Kad se nešto ponavlja (stepenice, rupe, prozori, stubovi), crta se jednom i kopira. Svi primerci su sigurno isti, a izmena je brza.',
    kako: [
      'Spreda stepenice izgledaju kao tri stepenika koji se penju udesno. Svi su jednako široki i jednako visoki.',
      'Nacrtaj prvi stepenik: gazište i čelo.',
      '`CO` ↵ (COPY): izaberi ga, ↵, klikni baznu tačku, pa tačku jedan stepenik udesno i naviše. Ponovi za treći, pa ↵.',
      'Osnova i bočni izgled dobijaju linije na istim mestima kao ivice stepenika. ' + PROVERI,
    ],
  },
  V07: {
    uci: 'Kako jedna ista ivica izgleda u tri pogleda. Iz ugla predmeta izrezan je komad, kao ugao odgrižen sa kocke šećera. Izrez se vidi u svakom pogledu, ali svaki put drugačije.',
    zasto: 'Ovde učiš da „čitaš“ crtež: da tri slike u glavi spojiš u jedan predmet. Pomoćne prave (XLINE) prenose meru iz pogleda u pogled, pa ne moraš da računaš.',
    kako: [
      'Izrezan je prednji desni gornji ugao. Prvo nacrtaj prednji izgled sa izrezom.',
      '`XL` ↵ (XLINE): iz temena prednjeg izgleda povuci uspravne pomoćne prave nadole. One pokazuju gde su ivice u osnovi. Vodoravne prave prenose visine u bočni izgled.',
      'U bočnom izgledu deo izreza je skriven, pa su dve linije isprekidane.',
      'Pomoćne prave se ne ocenjuju. ' + PROVERI,
    ],
  },
  V08: {
    uci: 'Otvor koji ide skroz kroz ploču, kao prozor kroz zid. Odozgo ga vidiš, pa je u osnovi puna linija. Spreda i sa strane je skriven u ploči, pa je isprekidan.',
    zasto: 'Isti otvor je u jednom pogledu vidljiv, a u drugom skriven. Kad ovo razumeš, za svaki predmet znaš kad je linija puna, a kad isprekidana.',
    kako: [
      'Osnova: pravougaonik ploče, a unutra pravougaoni otvor. Dva puta `REC`, ili `O` ↵ od ivica ploče.',
      'Prednji izgled: pravougaonik ploče. Zidovi otvora su u ploči, pa su to dve uspravne linije na sloju „Nevidljive“.',
      'Bočni izgled: isto, ploča i dve isprekidane linije.',
      PROVERI,
    ],
  },
  V09: {
    uci: 'Udubljenje koje ne ide do dna, kao kutija bez poklopca utisnuta u ploču. Odozgo izgleda isto kao prolazni otvor. Koliko je duboko, kažu isprekidane linije u drugim pogledima.',
    zasto: 'Osnova sama ne kaže da li otvor ide kroz ceo predmet ili samo do pola. To kažu prednji i bočni izgled. Zato se crtaju sva tri pogleda.',
    kako: [
      'Osnova: ploča i unutra pravougaonik džepa, punom linijom.',
      'Prednji izgled: ploča, a džep isprekidano. To su dve uspravne linije od vrha do dna džepa i jedna vodoravna na dnu džepa.',
      'Bočni izgled: isto, tri isprekidane linije.',
      'Uporedi sa V08: tamo isprekidane linije idu do dna ploče. ' + PROVERI,
    ],
  },
  V10: {
    uci: 'Simetriju na dve strane. Osnova je krst, kao znak plus, a u sredini krsta stoji stub. Predmet je isti levo i desno, ali i napred i pozadi.',
    zasto: 'Simetričan predmet se lakše crta i lakše proverava: ako jedna strana ne liči na drugu, negde je greška. OSNAP (F3) pomaže da klikneš tačno na teme.',
    kako: [
      'Osnova je trik: krst su dva pravougaonika koji se seku. Nacrtaj oba sa `REC`. Kvadrat koji nastane u sredini je baš ivica stuba.',
      'Prednji izgled: ploča krsta, a na njoj stub u sredini. Bočni izgled je istog oblika, sa merama iz dubine.',
      'Posle svakog pogleda uporedi broj linija sa koracima ispod.',
      PROVERI,
    ],
  },
  V11: {
    uci: 'Predmet čiji su delovi jedan iza drugog. Napred je visok deo, a iza njega dva niža kraka, kao zupci viljuške. Spreda se krakovi ne vide, pa su njihove ivice isprekidane.',
    zasto: 'Prednji izgled ne pokazuje sve. Tek osnova otkriva da su pozadi dva kraka sa prorezom. Zato se uvek čitaju sva tri pogleda zajedno.',
    kako: [
      'Počni od osnove, jer se odozgo vidi sve: napred pun pravougaonik, pozadi dva kraka i prorez između njih.',
      'Prednji izgled: visok deo je pravougaonik. Krakovi i prorez su iza njega, pa njihove ivice idu na sloj „Nevidljive“.',
      'Bočni izgled: profil kao slovo L, visok napred, nizak pozadi.',
      PROVERI,
    ],
  },
  V12: {
    uci: 'Da sklopiš sve što si naučio na predmetu sa tri visine i dva reda u dubinu: vidljive i skrivene ivice, poglede u redu, OFFSET, TRIM i MIRROR.',
    zasto: 'Pravi delovi su retko jednostavni. Ovo je proba za ispit: složen predmet se crta mirno, deo po deo, i proverava pogled po pogled.',
    kako: [
      'Pre crtanja pogledaj zadatak i u glavi sastavi predmet: šta je dole, šta je u sredini, šta je na vrhu.',
      'Crtaj pogled po pogled, odozdo nagore: prvo postolje, pa srednji deo, pa vrh.',
      'Pomoćne prave (`XL` ↵) prenose mere iz pogleda u pogled. U bočnom izgledu dve ivice su skrivene.',
      'Posle svakog pogleda uporedi sa koracima ispod: koliko linija ima i koje su isprekidane. ' + PROVERI,
    ],
  },
  V17: {
    uci: 'Kako se ugao odseče koso, komandom CHAMFER. Dva prednja ugla ploče su zakošena pod 45°, kao odsečen ugao kartice.',
    zasto: 'Oštri uglovi se u praksi skoro uvek zakose ili zaoble: ne seku ruku i lakše se sklapaju. CHAMFER to uradi jednim potezom, bez crtanja kose linije i brisanja ostatka.',
    kako: [
      'Osnova: `REC` za ploču.',
      '`CHA` ↵ (CHAMFER), `D` ↵, dužina reza ↵, i još jednom ↵ da druga dužina bude ista. Iste dužine daju 45°. Klikni dve ivice koje se sustižu u uglu, pa ponovi za drugi prednji ugao.',
      'Spreda se kosa ploha vidi kao uzan pravougaonik, pa prednji izgled dobija dve uspravne linije. Bočni izgled dobija jednu.',
      'Oznaka zakošenja: na crtežu zadatka piše npr. `2×15×45°`. To znači dva ugla, rez od 15 i ugao 45°. Kotiraj kosu liniju sa `DLI` ↵, oba kraja uhvati sa OSNAP i kotu postavi vodoravno. Izmeriće 15. Pre postavljanja izaberi Tekst i upiši `2x<>x45%%d`. Studio zameni `<>` merom, a `%%d` je znak za stepen. Ne crtaj liniju i natpis rukom, jer se linija računa kao višak.',
      PROVERI,
    ],
  },
  V13: {
    uci: 'Okruglu rupu. Odozgo je rupa krug. Spreda i sa strane je skrivena u ploči, pa se vide samo njene dve ivice, isprekidano. Kroz sredinu rupe ide osa, tanka crta-tačka linija.',
    zasto: 'Rupe su svuda: za šrafove, cevi i osovine. Osa kaže majstoru gde je tačno centar, da bi znao gde da buši.',
    kako: [
      'Osnova: `REC` za ploču, pa `C` ↵ krug u sredini. Posle centra kucaš poluprečnik, ili `D` ↵ pa prečnik.',
      'Prednji i bočni izgled: ploča, a rupa kao dve isprekidane uspravne linije, razmaknute koliko je rupa široka.',
      'Ose na sloju „Ose“: na krugu `CM` ↵ (krst centra), a u druga dva pogleda `CL` ↵ i klik na dve ivice rupe.',
      PROVERI,
    ],
  },
  V14: {
    uci: 'Valjak koji stoji na ploči, kao konzerva na stolu. Odozgo je krug, a spreda i sa strane pravougaonik.',
    zasto: 'Valjci su delovi svake mašine: osovine, čepovi, nosači. Kad naučiš da je krug odozgo isto što i pravougaonik spreda, čitaš i složene mašinske crteže.',
    kako: [
      'Osnova: pravougaonik postolja i krug valjka. Centar kruga je na pola širine i pola dubine ploče; kucaj ga kao koordinatu ili ga nađi pomoćnim pravama iz sredina ivica.',
      'Prednji i bočni izgled: ploča, a na njoj uspravan pravougaonik valjka, širok koliko je prečnik.',
      'Osa valjka na sloju „Ose“ u sva tri pogleda: `CM` ↵ na krugu, `CL` ↵ između ivica valjka.',
      PROVERI,
    ],
  },
  V15: {
    uci: 'Cev: valjak sa rupom kroz sredinu, kao kolut. Odozgo su to dva kruga sa istim centrom, bez ijedne prave linije.',
    zasto: 'Čaura je jedan od najčešćih mašinskih delova. Valjak i rupa moraju da imaju isti centar i istu osu, inače se deo ne može izraditi.',
    kako: [
      'Osnova: dva kruga iz istog centra. Za drugi krug klikni centar prvog (OSNAP Center).',
      'Prednji i bočni izgled: pravougaonik valjka, a rupa u njemu kao dve isprekidane uspravne linije.',
      'Jedna osa za oba: krst na krugovima i uspravna osa u ostala dva pogleda, na sloju „Ose“.',
      PROVERI,
    ],
  },
  V16: {
    uci: 'Zaobljene uglove (FILLET) i rupe u njihovim centrima. Ploča ima sva četiri ugla zaobljena, a u svakom uglu je rupa, kao za šraf.',
    zasto: 'Zaobljen ugao je jači i bezbedniji od oštrog. Rupa u centru zaobljenja je uobičajena u praksi: šraf je tada svuda jednako udaljen od ivice.',
    kako: [
      'Osnova: `REC` za ploču, pa `F` ↵ (FILLET), `R` ↵ i poluprečnik. Za svaki ugao klikni dve ivice koje se tu sustižu.',
      'Rupe: `C` ↵, a za centar klikni centar luka (OSNAP Center).',
      'Spreda i sa strane zaobljenje nema liniju, jer je prelaz gladak. Rupe su isprekidane, a ose idu na sloj „Ose“.',
      PROVERI,
    ],
  },
  V18: {
    uci: 'Kako se bira više objekata odjednom, okvirom. Smer okvira menja šta se bira. Sleva nadesno (Window, plav) bira samo ono što je celo unutra. Zdesna nalevo (Crossing, zelen) bira i ono što okvir samo dodirne.',
    zasto: 'Pravi crtež ima hiljade linija i niko ih ne bira jednu po jednu. Ko zna oba okvira, za sekund izabere baš ono što treba i ne obriše slučajno nešto drugo.',
    kako: [
      'Crtež je već na platnu. Crveno na slici je višak koji brišeš.',
      'Window (sleva nadesno) uzima samo ono što je celo u okviru. Koristi ga kad okvir mora da preseče nešto što ostaje.',
      'Crossing (zdesna nalevo) uzima i ono što okvir dodirne. Koristi ga kad višak ne možeš da obuhvatiš ceo, a da ne uzmeš i ono što ostaje.',
      'Svaki zadatak rešavaš jednim okvirom, pa `E` ↵ ili Delete. Pogrešio si? ↶ ili dugme „Vrati početni crtež“.',
    ],
  },
  V20: {
    uci: 'Kako se crta zgrada: u centimetrima i u pravoj veličini. Crtaš osnovu male kuće 8 × 5 m, sa zidom, vratima i prozorom.',
    zasto: 'U AutoCAD-u se uvek crta u pravoj veličini. Zid od 8 m kucaš kao 800, jer je jedna jedinica jedan centimetar. Razmera, na primer 1:100, dolazi tek kad crtež ide na papir. Ovo je vežba pred domaći sa vikendicom.',
    kako: [
      'Spoljna ivica zida je pravougaonik 800 × 500. Unutrašnja ivica je 30 unutra, jer je zid debeo 30 cm.',
      'Vrata: dve kratke linije kroz zid, 90 razmaka, pa `TR` ↵ otvori zid između njih. Krilo i luk pokazuju kuda se vrata otvaraju.',
      'Prozor: dve kratke linije kroz zid i linija stakla po sredini zida.',
      PROVERI + ' Kako crtež ide na papir, piše u lekcijama (Razmera i Štampa).',
    ],
  },
});

/** Objašnjenje vežbe ili null. */
const objasnjenjeVezbe = (id) => OBJASNJENJA[String(id || '').toUpperCase()] || null;

module.exports = { OBJASNJENJA, TRI_POGLEDA, objasnjenjeVezbe };

};
  defs["katalog/svg.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / katalog / svg.js
 * List zadatka: tri pogleda (metoda E) sa lancima kota + izometrijska skica tela.
 * Bez zavisnosti; izlaz je samostalan SVG (mm koordinate, viewBox).
 */
const { triProjekcije, opseg, OSA_PREPUST, ugloviSvet } = require('./projekcije');
const { OSA_SLOBODNO } = require('./grader');

const f = (n) => +n.toFixed(2);

function linije(segs, ox, oy, klasa) {
  return segs.map((s) => `<line class="${klasa}" x1="${f(ox + s.x1)}" y1="${f(oy - s.y1)}" x2="${f(ox + s.x2)}" y2="${f(oy - s.y2)}"/>`).join('');
}

/** Ose (crta-tacka): na listu produzene za 1 mm preko najmanjeg prepusta, pa prepust ispada 3 mm (sredina dozvoljenog 2-5). */
const OSA_NA_LISTU = 1;
function ose(segs, ox, oy) {
  return linije((segs || []).map((s) => {
    const L = Math.hypot(s.x2 - s.x1, s.y2 - s.y1), ux = (s.x2 - s.x1) / L, uy = (s.y2 - s.y1) / L, d = OSA_NA_LISTU;
    return { x1: s.x1 - ux * d, y1: s.y1 - uy * d, x2: s.x2 + ux * d, y2: s.y2 + uy * d };
  }), ox, oy, 'osa');
}

/** Krug ili luk (a, b u radijanima, CCW u koordinatama crteza; na ekranu je y obrnut, pa sweep-flag 0). */
function krugovi(lukovi, ox, oy, klasa) {
  return (lukovi || []).map((l) => {
    if (!('a' in l)) return `<circle class="${klasa}" fill="none" cx="${f(ox + l.cx)}" cy="${f(oy - l.cy)}" r="${f(l.r)}"/>`;
    const ugao = (((l.b - l.a) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const t = (u) => `${f(ox + l.cx + l.r * Math.cos(u))} ${f(oy - l.cy - l.r * Math.sin(u))}`;
    return `<path class="${klasa}" fill="none" d="M${t(l.a)}A${f(l.r)} ${f(l.r)} 0 ${ugao > Math.PI ? 1 : 0} 0 ${t(l.b)}"/>`;
  }).join('');
}

/** Oznaka zaobljenja i zakosenja u tlocrtu: jednom po vrsti i meri ("4×R8", "2×10×45°"), kod prvog takvog ugla. */
function oznakeUglova(telo, ox, oy) {
  const grupe = [];
  for (const u of ugloviSvet(telo)) {
    const g = grupe.find((q) => q.tip === u.tip && q.r === u.r);
    if (g) g.n++; else grupe.push({ ...u, n: 1 });
  }
  return grupe.map((u) => {
    const m = u.tip === 'zaobli' ? 1 - Math.SQRT1_2 : 0.5;   // tacka na sredini luka ili kose duzi
    const px = ox + u.X0 + u.sx * u.r * m, py = oy - (u.Y0 + u.sy * u.r * m);
    const qx = px - u.sx * 6, qy = py + u.sy * 6;            // pomocna linija koso van tela
    const tekst = (u.n > 1 ? u.n + '×' : '') + (u.tip === 'zaobli' ? 'R' + f(u.r) : f(u.r) + '×45°');
    return `<line class="kl" x1="${f(px)}" y1="${f(py)}" x2="${f(qx)}" y2="${f(qy)}"/><text class="kota" x="${f(qx - u.sx * 5)}" y="${f(qy + (u.sy > 0 ? 3 : -0.8))}">${tekst}</text>`;
  }).join('');
}

/** Oznaka precnika: kosa pomocna linija od kruga do van najveceg kruga istog centra, pa tekst. */
function precnici(lukovi, ox, oy) {
  let out = '';
  const centri = [];
  for (const l of lukovi) {
    if ('a' in l) continue;   // luk zaobljenja nosi oznaku R (oznakeUglova), ne precnik
    let g = centri.find((c) => Math.hypot(c.cx - l.cx, c.cy - l.cy) < 1e-9);
    if (!g) { g = { cx: l.cx, cy: l.cy, r: [] }; centri.push(g); }
    if (!g.r.includes(l.r)) g.r.push(l.r);
  }
  for (const g of centri) {
    const rmax = Math.max(...g.r);
    g.r.sort((a, b) => b - a).forEach((r, i) => {
      const u = Math.PI / 4 + i * Math.PI, c = Math.cos(u), sn = Math.sin(u);
      const x1 = ox + g.cx + r * c, y1 = oy - g.cy - r * sn, x2 = ox + g.cx + (rmax + 6) * c, y2 = oy - g.cy - (rmax + 6) * sn;
      out += `<line class="kl" x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"/><text class="kota" x="${f(x2 + (c > 0 ? 4 : -4))}" y="${f(y2 + (sn > 0 ? -0.8 : 3))}">Ø${f(2 * r)}</text>`;
    });
  }
  return out;
}

/** Lanac kota: koraci duz ose; horizontalno (ispod) ili vertikalno (levo/desno). */
function lanac(koraci, x0, y0, horiz, odmak) {
  let out = '', t = 0;
  const T = (x, y, tekst, rot) => `<text class="kota" x="${f(x)}" y="${f(y)}"${rot ? ` transform="rotate(-90 ${f(x)} ${f(y)})"` : ''}>${tekst}</text>`;
  const pts = [0]; koraci.forEach((d) => { t += d; pts.push(t); });
  if (horiz) {
    const y = y0 + odmak;
    out += `<line class="kl" x1="${f(x0)}" y1="${f(y)}" x2="${f(x0 + t)}" y2="${f(y)}"/>`;
    pts.forEach((p) => { out += `<line class="pom" x1="${f(x0 + p)}" y1="${f(y0 + 1)}" x2="${f(x0 + p)}" y2="${f(y + 2)}"/><line class="kv" x1="${f(x0 + p - 1)}" y1="${f(y + 1)}" x2="${f(x0 + p + 1)}" y2="${f(y - 1)}"/>`; });
    koraci.forEach((d, i) => { out += T(x0 + pts[i] + d / 2, y - 1.2, f(d)); });
  } else {
    const x = x0 - odmak;
    out += `<line class="kl" x1="${f(x)}" y1="${f(y0)}" x2="${f(x)}" y2="${f(y0 - t)}"/>`;
    pts.forEach((p) => { out += `<line class="pom" x1="${f(x0 - 1)}" y1="${f(y0 - p)}" x2="${f(x - 2)}" y2="${f(y0 - p)}"/><line class="kv" x1="${f(x - 1)}" y1="${f(y0 - p + 1)}" x2="${f(x + 1)}" y2="${f(y0 - p - 1)}"/>`; });
    koraci.forEach((d, i) => { out += T(x - 1.2, y0 - pts[i] - d / 2, f(d), true); });
  }
  return out;
}

/** Izometrijska skica: izlozene stranice celija, slikarski redosled. */
function izometrija(telo, ox, oy, mera) {
  const X = [0], Y = [0], Z = [0];
  telo.dx.forEach((d) => X.push(X[X.length - 1] + d));
  telo.dy.forEach((d) => Y.push(Y[Y.length - 1] + d));
  telo.dz.forEach((d) => Z.push(Z[Z.length - 1] + d));
  const c30 = Math.cos(Math.PI / 6) * mera, s30 = 0.5 * mera;
  // x ide udesno-dole (ka posmatracu), y udesno-gore (u dubinu): vide se lica +x, -y, +z
  const P = (x, y, z) => [ox + (x + y) * c30, oy - z * mera - (y - x) * s30];
  const pun = (i, j, k) => k >= 0 && k < telo.slojevi.length && j >= 0 && j < telo.slojevi[k].length && i >= 0 && i < telo.slojevi[k][j].length && telo.slojevi[k][j][i] === '#';
  // zaobljeni i zakoseni uglovi: tacke konture ugla od strane x (B) do strane y (C)
  const U = ugloviSvet(telo);
  const kontura = (u) => {
    if (u.tip === 'zakosi') return [[u.X0 + u.sx * u.r, u.Y0], [u.X0, u.Y0 + u.sy * u.r]];
    const cx = u.X0 + u.sx * u.r, cy = u.Y0 + u.sy * u.r;
    return Array.from({ length: 13 }, (_, n) => { const t = (n / 12) * Math.PI / 2; return [cx - u.sx * u.r * Math.sin(t), cy - u.sy * u.r * Math.cos(t)]; });
  };
  const uglaCelije = (i, j) => U.filter((u) => u.i === i && u.j === j);
  const lica = [];
  for (let k = 0; k < telo.dz.length; k++) for (let j = 0; j < telo.dy.length; j++) for (let i = 0; i < telo.dx.length; i++) {
    if (!pun(i, j, k)) continue;
    const [x0, x1, y0, y1, z0, z1] = [X[i], X[i + 1], Y[j], Y[j + 1], Z[k], Z[k + 1]];
    const red = i - j + k; // blize posmatracu = veci x, manji y, veci z; dalje se crta prvo
    const uc = uglaCelije(i, j), ug = (ime) => uc.find((u) => u.ugao === ime);
    const r = (ime) => (ug(ime) ? ug(ime).r : 0);
    if (!pun(i, j, k + 1)) {
      // gornja stranica: teme ugla tela zamenjuje kontura ugla
      const gore = [];
      for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) {
        const u = uc.find((q) => q.X0 === x && q.Y0 === y);
        if (!u) { gore.push([x, y]); continue; }
        const kt = kontura(u), pre = gore.length ? gore[gore.length - 1] : [x0, y1];
        const d = (q) => Math.hypot(q[0] - pre[0], q[1] - pre[1]);
        gore.push(...(d(kt[0]) <= d(kt[kt.length - 1]) ? kt : kt.slice().reverse()));
      }
      lica.push({ r: red + 0.3, c: 'gore', p: gore.map(([x, y]) => P(x, y, z1)) });
    }
    if (!pun(i, j - 1, k)) { const a = x0 + r('PL'), b = x1 - r('PD'); lica.push({ r: red + 0.2, c: 'spreda', p: [P(a, y0, z0), P(b, y0, z0), P(b, y0, z1), P(a, y0, z1)] }); }
    if (!pun(i + 1, j, k)) { const a = y0 + r('PD'), b = y1 - r('ZD'); lica.push({ r: red + 0.1, c: 'desno', p: [P(x1, a, z0), P(x1, b, z0), P(x1, b, z1), P(x1, a, z1)] }); }
    // povrs ugla (vidljive su PL, PD i ZD): traka izmedju konture na z0 i z1
    for (const u of uc) if (u.ugao !== 'ZL') {
      // samo deo povrsi okrenut posmatracu (normala . (1, -1) >= 0); zadnji deo luka bi izasao van obrisa tela
      const cx = u.X0 + u.sx * u.r, cy = u.Y0 + u.sy * u.r;
      const kt = u.tip === 'zakosi' ? kontura(u) : kontura(u).filter(([x, y]) => (x - cx) - (y - cy) >= -1e-9);
      if (kt.length < 2) continue;
      lica.push({ r: red + 0.15, c: u.ugao === 'PL' ? 'spreda' : 'desno', p: [...kt.map(([x, y]) => P(x, y, z1)), ...kt.slice().reverse().map(([x, y]) => P(x, y, z0))] });
    }
  }
  lica.sort((a, b) => a.r - b.r);
  const poli = (klasa, pts) => `<polygon class="iso-${klasa}" points="${pts.map((q) => q.map(f).join(',')).join(' ')}"/>`;
  let out = lica.map((l) => poli(l.c, l.p)).join('');
  const kr = (c, z) => Array.from({ length: 48 }, (_, i) => P(c.x + c.r * Math.cos(i * Math.PI / 24), c.y + c.r * Math.sin(i * Math.PI / 24), z));
  const Zc = Z[Z.length - 1];
  const rupe = (gore) => (telo.valjci || []).filter((c) => c.tip === 'rupa' && (c.z1 > Zc + 1e-9) === gore).map((c) => poli('rupa', kr(c, c.z1))).join('');
  out += rupe(false);
  for (const c of telo.valjci || []) if (c.tip === 'valjak') out += poli('desno', omotac([...kr(c, c.z0), ...kr(c, c.z1)])) + poli('gore', kr(c, c.z1));
  return out + rupe(true);
}

/** Konveksni omotac tacaka (monotoni lanac). */
function omotac(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const x = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const d = [], g = [];
  for (const q of p) { while (d.length > 1 && x(d[d.length - 2], d[d.length - 1], q) <= 0) d.pop(); d.push(q); }
  for (const q of p.reverse()) { while (g.length > 1 && x(g[g.length - 2], g[g.length - 1], q) <= 0) g.pop(); g.push(q); }
  return d.slice(0, -1).concat(g.slice(0, -1));
}

function listZadatka(vezba, telo, opts = {}) {
  const raz = opts.razmak || 20;
  const T = triProjekcije(telo, raz);
  const { nacrt, tlocrt, bokocrt } = T.pogledi;
  const marg = 22;
  const W = nacrt.sirina + raz + bokocrt.sirina + 2 * marg + 70;
  const H = nacrt.visina + raz + tlocrt.visina + 2 * marg + 14;
  // sidro nacrta (donji levi ugao) u SVG koordinatama
  const ax = marg, ay = marg + 14 + nacrt.visina;
  const tl = { x: ax + T.raspored.tlocrt.x, y: ay - T.raspored.tlocrt.y }; // donji levi ugao tlocrta
  const bk = { x: ax + T.raspored.bokocrt.x, y: ay };
  const crtaj = (v, o) => linije(v.vidljive, o.x, o.y, 'vid') + linije(v.nevidljive, o.x, o.y, 'nev')
    + (v.lukovi ? krugovi(v.lukovi.vidljive, o.x, o.y, 'vid') + krugovi(v.lukovi.nevidljive, o.x, o.y, 'nev') : '') + ose(v.ose, o.x, o.y);
  const imaOse = [nacrt, tlocrt, bokocrt].some((v) => v.ose && v.ose.length);
  // kote: celije, a za telo sa valjcima jos visina valjka iznad celija, polozaj centara i precnici
  const E = opseg(telo), V = telo.valjci || [], Zc = telo.dz.reduce((a, b) => a + b, 0);
  const kx = telo.dx.length ? telo.dx : [E.x], ky = telo.dy.length ? telo.dy : [E.y];
  const kz = telo.dz.length ? telo.dz.slice() : [E.z];
  if (telo.dz.length && E.z > Zc) kz.push(E.z - Zc);
  const centri = (osa, ukupno) => { const t = [...new Set(V.map((c) => c[osa]))].filter((x) => x > 0 && x < ukupno).sort((a, b) => a - b); return [...t, ukupno].map((x, i, a) => x - (i ? a[i - 1] : 0)); };
  const poCentru = V.length && telo.dx.length ? lanac(centri('x', E.x), tl.x, tl.y, true, 14) + lanac(centri('y', E.y), tl.x, tl.y, false, 7) : '';
  const fi = V.length ? precnici(tlocrt.lukovi.vidljive.concat(tlocrt.lukovi.nevidljive), tl.x, tl.y) : '';
  const naslov = `${vezba.id} · ${vezba.naziv}${opts.indeks ? ' · indeks ' + String(opts.indeks).replace(/[<&>"]/g, '') : ''}`;
  const isoMera = Math.min(1, 55 / (E.x + E.y));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(W)} ${f(H)}" width="${f(W * 4)}" height="${f(H * 4)}" font-family="sans-serif">
<style>.vid{stroke:#111;stroke-width:.5;stroke-linecap:round}.nev{stroke:#111;stroke-width:.3;stroke-dasharray:2.4 1.2}.kl,.pom,.kv{stroke:#2a6fb0;stroke-width:.18}${imaOse ? '.osa{stroke:#111;stroke-width:.2;stroke-dasharray:6 1 .5 1}' : ''}.kota{font-size:2.8px;fill:#2a6fb0;text-anchor:middle}.nas{font-size:4px;fill:#111}.mal{font-size:2.6px;fill:#555}.iso-gore{fill:#e8eef6;stroke:#444;stroke-width:.25}.iso-spreda{fill:#c9d6e6;stroke:#444;stroke-width:.25}.iso-desno{fill:#a9bcd3;stroke:#444;stroke-width:.25}${V.some((c) => c.tip === 'rupa') ? '.iso-rupa{fill:#4a5566;stroke:#444;stroke-width:.25}' : ''}</style>
<rect x="0" y="0" width="${f(W)}" height="${f(H)}" fill="#fff"/>
<text class="nas" x="${marg}" y="9">${naslov}</text>
<text class="mal" x="${marg}" y="13">Metoda E (ISO 5456-2): osnova ispod prednjeg izgleda, bočni izgled (pogled s leva) desno. Mere u mm.${imaOse ? ` Ose: crta-tačka, sloj OSE, prelaze konturu ${OSA_PREPUST}–${OSA_PREPUST + OSA_SLOBODNO} mm.` : ''}</text>
${crtaj(nacrt, { x: ax, y: ay })}${crtaj(tlocrt, tl)}${crtaj(bokocrt, bk)}
${oznakeUglova(telo, tl.x, tl.y)}${lanac(kx, tl.x, tl.y, true, 7)}${lanac(kz, ax, ay, false, 7)}${lanac(ky.slice().reverse(), bk.x, bk.y, true, 7)}${poCentru}${fi}
<g>${izometrija(telo, bk.x + bokocrt.sirina + 12, ay + raz + tlocrt.visina * 0.6, isoMera)}</g>
</svg>`;
}

module.exports = { listZadatka, izometrija, lanac };

};
  defs["studio/unos.js"] = function (module, exports, require) {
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

};
  defs["studio/mere.js"] = function (module, exports, require) {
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

};
  defs["studio/slojevi.js"] = function (module, exports, require) {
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

};
  defs["studio/podloga.js"] = function (module, exports, require) {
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

};
  defs["studio/komande.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / studio / komande.js
 * Komande studija kao tabela stanja (bez DOM-a — testira se u Node-u).
 *
 * Svaka komanda je jedan unos u KOMANDE:
 *   alijasi   — sta student kuca (pored punog imena)
 *   upit(k)   — [tekst upita, [[natpis dugmeta, vrednost], ...]]
 *   tacka(k, p, c, izvor) — klik, dodir ili otkucana tacka
 *   tekst(k, T, c, sirovo) — otkucan tekst (T = velikim slovima, sirovo = kako je otkucan); undefined = nije obradjen, pa se cita kao tacka
 *   enter(k, c)    — Enter; vraca true ako ga je komanda obradila, inace se komanda zavrsava
 *   oslonac(k)     — tacka od koje se racunaju @dx,dy i direktna duzina
 *   ortho          — da li ORTHO vazi od oslonca
 *   pregled(k, kursor, ent) — duzi gumene linije [[a, b], ...]
 *   odmah(c)       — komanda bez koraka (UNDO)
 *   bira           — komanda pocinje izborom objekata (klik na objekat ili prozor, Enter zavrsava izbor);
 *                    taj korak vodi motor, pa upit/tacka/enter/pregled komande vaze tek posle izbora
 * tacka/tekst vracaju KRAJ (komanda zavrsena uz poruku) ili TIHO (zavrsena bez poruke).
 *
 * motor(S, spolja) vezuje tabelu za stanje studija S; spolja daje ono sto zavisi od stranice:
 *   { zapisi(ev, podaci), poruka(tekst), sacuvaj(), zum('E'|'V'), tolerancija() -> mm }
 */

const CMD = require('../core/commands');
const DOC = require('../core/doc');
const GEOM = require('../core/geom');
const U = require('./unos');
const KOTA = require('../core/kota');
const OSE = require('../core/ose');
const SR = require('../core/srafura');
const SLJ = require('./slojevi');
const PODL = require('./podloga');

/** Kote idu na svoj sloj, kao DIMLAYER u AutoCAD-u: ne mesaju se sa konturom i ne ocenjuju se kao crtez. */
const SLOJ_KOTA = 'KOTE';

/** Ose idu na sloj OSE (crta-tacka), kao CENTERLAYER u AutoCAD-u postavljen na sloj osa. */
const SLOJ_OSA = 'OSE';

const KRAJ = 'kraj', TIHO = 'tiho';
const nadji = (S, id) => S.ent.find((x) => x.id === id);

/**
 * DIMDIAMETER (vrsta 3) i DIMRADIUS (vrsta 4) kao u AutoCAD-u: izbor kruga ili luka, pa polozaj kote (pravac od centra
 * i mesto teksta); opcija Tekst (<> = izmerena mera sa Ø ili R). Kota ide na sloj KOTE; tacka 15 je uvek na krugu ili luku.
 */
function radijalnaKomanda(vrsta, alijasi) {
  const ime = vrsta === 3 ? 'DIMDIAMETER' : 'DIMRADIUS';
  const krugOd = (k, c) => nadji(c.S, k.krug);
  return {
    alijasi,
    pocetak: (k, S) => { k.razmera = razmeraNapomena(S); k.stil = S.dimstil; },
    upit(k) {
      if (!k.krug) return ['Izaberi krug ili luk', []];
      if (k.cekaTekst) return ['Tekst kote (<> = izmerena mera)', []];
      return ['Položaj kote ili [Tekst]', [['Tekst', 'T']]];
    },
    tacka(k, p, c, izvor) {
      if (!k.krug) {
        const e = c.najblizi(p);
        if (!e || (e.type !== 'CIRCLE' && e.type !== 'ARC')) return c.poruka('Izaberi krug ili luk.');
        k.krug = e.id; k.izbor = [e.id];
        c.zapisi('tacka', { k: ime, p, izvor, objekat: e.id });
        return undefined;
      }
      const kr = krugOd(k, c);
      if (!kr) { k.krug = null; k.izbor = []; return c.poruka('Krug više ne postoji; izaberi ponovo.'); }
      const n = KOTA.radijalna(kr, p, vrsta, k.razmera, k.stil);
      c.snimak();
      const e = { id: c.novId(), type: 'DIMENSION', p1: U.zaokruzi(n.p1), p2: U.zaokruzi(n.p2),
        kota: { ...n.kota, d15: U.zaokruzi(n.kota.d15) }, text: k.tekst || '', layer: SLOJ_KOTA, pogled: c.S.pogled };
      c.S.ent.push(e);
      const m = KOTA.mera(n);   // mera pre zaokruzivanja tacaka na 1e-6 mm
      c.posle('kota', { id: e.id, vrsta, mera: +m.toFixed(6), p1: e.p1, d15: e.kota.d15, od: kr.id, ...(e.text ? { tekst: e.text } : {}), izvor });
      c.poruka(`Kota = ${KOTA.tekstKote(e)}`);
      return TIHO;
    },
    tekst(k, T, c) {
      if (!k.krug) return undefined;
      if (k.cekaTekst) { k.tekst = T === '<>' ? '' : T; k.cekaTekst = false; return true; }
      if (/^(T|TEKST|TEXT)$/.test(T)) { k.cekaTekst = true; return true; }
      return undefined;
    },
    enter(k) { if (k.cekaTekst) { k.cekaTekst = false; return true; } return false; },
    ortho: false,
    pregled(k, kur, ent, okvir) {
      const kr = k.krug && ent.find((x) => x.id === k.krug);
      if (!kr) return [];
      return DOC.segmentiUOkviru({ ...KOTA.radijalna(kr, kur, vrsta, k.razmera, k.stil), text: k.tekst || '' }, okvir);
    },
  };
}

/** TEXT (F67): tekst ide na svoj sloj, kao kote; podrazumevana visina je TEXTSIZE iz acadiso.dwt (2.5),
 *  dugmad nude cesce visine (ISO 3098: 2.5, 3.5, 5, 7). Sledeci red ide RAZMAK_REDOVA visina ispod (kao DTEXT).
 *  RAZMAK_REDOVA je izmeren u AutoCAD-u 2025 (11.12, stil Standard = arial.ttf): red ispod je 4.0160 za visinu 2.5
 *  i 8.0321 za visinu 5, i vodoravno i uspravno (tests/acad2025/text_2025.txt). */
const SLOJ_TEKSTA = 'TEKST';
const VISINA_TEKSTA = 2.5;
const VISINE_TEKSTA = Object.freeze([2.5, 3.5, 5, 7]);
/**
 * F78: razmera napomena (teksta i kota) crteza, ista kao razmera zaglavlja vezbe: 10 u crtezu u cm (V20, V21, slobodan
 * u cm), 1 u crtezu u mm. Crtez u cm se stampa 1:100, gde je 1 jedinica 0,1 mm na listu: tekst visine 2,5 mm na listu
 * je 25 jedinica, pa su ponudjene visine 25, 35, 50 i 70, a kota dobija razmeru 10 (kao DIMSCALE).
 */
const razmeraNapomena = (S) => { const r = S && S.v && S.v.razmeraZaglavlja; return Number.isFinite(r) && r > 1 ? r : 1; };
const MM_PO_JEDINICI = Object.freeze({ mm: 1, cm: 10, m: 1000 });
/** Dodatak upitu visine u crtezu sa razmerom napomena: koliko je visina h (jedinice crteza) u mm na listu 1:100. */
const naListu = (k, h) => (k.r > 1 ? ` (${String(+((h * k.mm) / 100).toFixed(2)).replace('.', ',')} mm na listu 1:100)` : '');
/** Poslednja visina teksta se pamti uz razmeru napomena: visina iz crteza u mm ne prelazi u crtez u cm. */
const zapamtiVisinu = (k, S, v) => { k.visina = v; S.poslednjaVisina = v; S.poslednjaVisinaRazmera = k.r || 1; };
const RAZMAK_REDOVA = 1.60642;
/** HATCH: srafura ide na svoj sloj (kao HPLAYER), ne mesa se sa konturom i ne ocenjuje se. */
const SLOJ_SRAFURE = 'SRAFURA';
/** Povrsina za ispis: dve decimale, decimalni zarez. */
const povrsinaTekst = (m2) => m2.toFixed(2).replace('.', ',');
const MAX_TEKST = 200;
const fmtBroj = (v) => String(+(+v).toFixed(4));

/** OFFSET: rastojanja (mm) ponuđena dugmadima uz upit, da kucanje na telefonu ne bude obavezno. */
const OFFSET_RASTOJANJA = Object.freeze([5, 10, 15, 20, 25]);

const KOMANDE = {
  LINE: {
    alijasi: ['L'],
    upit: (k) => (k.poslednja
      ? ['Sledeća tačka', k.broj >= 2 ? [['Zatvori', 'C'], ['Poništi', 'U']] : [['Poništi', 'U']]]
      : ['Prva tačka', []]),
    tacka(k, p, c, izvor) {
      if (!k.poslednja) { k.prva = p; k.poslednja = p; c.zapisi('tacka', { k: 'LINE', p, izvor }); return; }
      c.snimak();
      const e = c.dodajLiniju(k.poslednja, p);
      if (!e) return;
      k.broj++; k.poslednja = p;
      c.posle('linija', { id: e.id, p1: e.p1, p2: e.p2, sloj: e.layer, pogled: e.pogled, izvor });
    },
    tekst(k, T, c) {
      if (!k.poslednja || (T !== 'C' && T !== 'U')) return undefined;
      if (T === 'C') {
        if (k.broj >= 2) { KOMANDE.LINE.tacka(k, k.prva, c, 'unos'); return KRAJ; }
        c.poruka('Zatvori traži bar dve linije.');
        return true;
      }
      if (k.broj === 0) { c.poruka('Nema linije za poništavanje.'); return true; }
      c.ponisti(); k.broj--;
      const e = c.S.ent[c.S.ent.length - 1];
      k.poslednja = k.broj && e ? e.p2 : k.prva;
      return true;
    },
    oslonac: (k) => k.poslednja,
    ortho: true,
    mere: (k) => (k.poslednja ? { vrsta: 'polarno', od: k.poslednja } : null),
    pregled: (k, kur) => (k.poslednja ? [[k.poslednja, kur]] : []),
  },

  /**
   * F87: PLINE (PL): polilinija kao u AutoCAD-u, jedan objekat od vise pravih stranica. Svaka tacka dodaje stranicu,
   * Zatvori (C) spaja kraj sa pocetkom, Poništi (U) skida poslednju stranicu, Enter ili Esc zavrsavaju (nacrtano ostaje).
   * Posle komande jedan U (Ctrl+Z) skida celu poliliniju.
   * Granica: bez lukova i sirine (Arc/Halfwidth/Width). Za ocenu i DXF polilinija se razlaze na linije.
   */
  PLINE: {
    alijasi: ['PL'],
    upit: (k) => (!k.tacke.length ? ['Početna tačka', []]
      : ['Sledeća tačka', k.tacke.length >= 3 ? [['Zatvori', 'C'], ['Poništi', 'U']] : k.tacke.length >= 2 ? [['Poništi', 'U']] : []]),
    tacka(k, p, c, izvor) {
      const t = k.tacke;
      if (!t.length) { t.push(p); c.zapisi('tacka', { k: 'PLINE', p, izvor }); return undefined; }
      const posl = t[t.length - 1];
      if (Math.hypot(p.x - posl.x, p.y - posl.y) < 1e-6) return c.poruka('Tačka je ista kao prethodna.');
      t.push(p);
      upisiPoliliniju(k, c, false, izvor);
      return undefined;
    },
    tekst(k, T, c) {
      if (!k.tacke.length) return undefined;
      const zatvori = /^(C|Z|CLOSE|ZATVORI)$/.test(T), ponisti = /^(U|UNDO|PONISTI|PONIŠTI)$/.test(T);
      if (!zatvori && !ponisti) return undefined;
      if (zatvori) {
        if (k.tacke.length >= 3) { upisiPoliliniju(k, c, true, 'unos'); return KRAJ; }
        c.poruka('Zatvori traži bar tri tačke.');
        return true;
      }
      if (k.tacke.length < 2) { c.poruka('Nema stranice za poništavanje.'); return true; }
      k.tacke.pop();
      if (k.tacke.length >= 2) upisiPoliliniju(k, c, false, 'unos');
      else {   // nijedna stranica: polilinije vise nema, a ni njenog snimka za U
        c.S.ent = c.S.ent.filter((x) => x.id !== k.id); k.id = null; c.S.undo.pop();
        c.zabelezi('polilinija', { id: null, temena: 1, izvor: 'unos' });
      }
      return true;
    },
    oslonac: (k) => k.tacke[k.tacke.length - 1] || null,
    ortho: true,
    mere: (k) => (k.tacke.length ? { vrsta: 'polarno', od: k.tacke[k.tacke.length - 1] } : null),
    pregled: (k, kur) => (k.tacke.length ? [[k.tacke[k.tacke.length - 1], kur]] : []),
  },

  RECTANG: {
    alijasi: ['REC'],
    upit: (k) => (k.p1 ? ['Drugi ugao (ili @širina,visina)', []] : ['Prvi ugao', []]),
    tacka(k, p, c, izvor) {
      if (!k.p1) { k.p1 = p; c.zapisi('tacka', { k: 'RECTANG', p, izvor }); return undefined; }
      c.snimak();
      const ids = uglovi(k.p1, p).map(([a, b]) => c.dodajLiniju(a, b)).filter(Boolean).map((e) => e.id);
      c.posle('pravougaonik', { p1: k.p1, p2: p, ids, sloj: c.S.sloj, pogled: c.S.pogled, izvor });
      return TIHO;
    },
    oslonac: (k) => k.p1,
    ortho: false,
    mere: (k) => (k.p1 ? { vrsta: 'pravougaono', od: k.p1 } : null),
    pregled: (k, kur) => (k.p1 ? uglovi(k.p1, kur) : []),
  },

  ERASE: {
    alijasi: ['E'],
    upit: (k) => (k.prozor ? UPIT_PROZORA : ['Izaberi objekat za brisanje ili ugao prozora (↵ kraj)', []]),
    /** Klik na objekat brise taj objekat; klik u prazno otvara prozor i brise sve sto prozor izabere. */
    tacka(k, p, c) {
      const ids = klikIzbora(k, p, c);
      if (!ids.length) return undefined;
      c.snimak();
      c.S.ent = c.S.ent.filter((x) => !ids.includes(x.id));
      c.posle('brisanje', ids.length === 1 ? { id: ids[0] } : { ids });
      return undefined;
    },
  },

  OFFSET: {
    alijasi: ['O'],
    pocetak: (k, S) => { k.posl = S.poslednjiOffset; },
    // rastojanje se bira dugmetom (telefon: bez tastature) ili se kuca; „↵ 10“ ponavlja poslednje
    upit: (k) => (k.dist == null
      ? [`Rastojanje${k.posl != null ? ' <' + k.posl + '>' : ''}`,
        [...(k.posl != null ? [['↵ ' + k.posl, '']] : []), ...OFFSET_RASTOJANJA.filter((d) => d !== k.posl).map((d) => [String(d), String(d)])]]
      : k.cilj ? ['Strana na koju se pomera', []] : ['Izaberi objekat (↵ kraj)', []]),
    tacka(k, p, c) {
      if (k.dist == null) return c.poruka('Prvo izaberi rastojanje dugmetom ili ga upiši.');
      if (!k.cilj) {
        const e = c.najblizi(p);
        if (!e) return c.poruka('Nema objekta ispod kursora.');
        if (e.type === 'HATCH' || (!DOC.jePrava(e) && e.type !== 'LWPOLYLINE' && !(e.center && e.r > 0))) return c.poruka('OFFSET radi sa linijama, polilinijama, krugovima i lukovima.');   // F67: tekst i kote nemaju offset
        k.cilj = e.id; k.izbor = [e.id];
        return undefined;
      }
      const e = nadji(c.S, k.cilj);
      const strana = stranaOffseta(e, p);
      const oblik = e.type === 'LWPOLYLINE' ? [CMD.offsetPolilinija(e, strana * k.dist)].filter(Boolean) : CMD.offsetEntity(e, strana * k.dist);   // F87: polilinija ostaje jedna
      k.cilj = null; k.izbor = [];
      if (!oblik.length) return c.poruka('Rastojanje je veće od poluprečnika; na tu stranu nema offseta.');
      c.snimak();
      const nove = oblik.map((n) => c.uCrtez(n, e));
      c.posle('offset', { od: e.id, dist: k.dist, strana, ids: nove.map((n) => n.id) });
      return undefined;
    },
    tekst(k, T, c) {
      if (k.dist != null) return undefined;
      const d = U.broj(T);
      if (d == null || d <= 0) { c.poruka('Rastojanje mora biti pozitivan broj.'); return true; }
      k.dist = d; c.S.poslednjiOffset = d;
      return true;
    },
    enter(k) {
      if (k.dist != null || k.posl == null) return false;
      k.dist = k.posl;
      return true;
    },
  },

  TRIM: {
    alijasi: ['TR'],
    upit: () => ['Klikni deo linije koji se odseca (↵ kraj)', []],
    tacka(k, p, c) {
      const r = CMD.trimAt(c.S.ent.filter((e) => SLJ.vidljiv(c.S, e.layer)), p);   // F87: iskljucen sloj se ne vidi, pa ni ne sece
      if (r.error) return c.poruka(r.error);
      const stari = nadji(c.S, r.remove[0]);
      if (stari && SLJ.zakljucan(c.S, stari.layer)) return c.poruka(`Sloj ${stari.layer} je zaključan (Lock): objekat se ne menja.`);
      c.snimak();
      c.S.ent = c.S.ent.filter((x) => !r.remove.includes(x.id));
      const nove = r.replace.map((n) => c.uCrtez(n, stari));
      c.posle('trim', { ukloni: r.remove, ids: nove.map((n) => n.id), p });
      return undefined;
    },
  },

  MOVE: {
    alijasi: ['M'],
    bira: true,
    upit: (k) => (!k.baza ? ['Bazna tačka', []] : ['Druga tačka', []]),
    mere: (k) => (k.baza ? { vrsta: 'polarno', od: k.baza } : null),
    tacka(k, p, c) {
      if (!k.baza) { k.baza = p; return undefined; }
      const dx = p.x - k.baza.x, dy = p.y - k.baza.y;
      c.snimak();
      const pomereni = new Map(CMD.moveEntities(izabrani(k, c.S.ent), dx, dy).map((e) => [e.id, e]));
      c.S.ent = c.S.ent.map((e) => (pomereni.has(e.id) ? zaokruziObjekat(pomereni.get(e.id)) : e));
      c.posle('pomeranje', { ids: k.izbor, dx, dy });
      return TIHO;
    },
    oslonac: (k) => k.baza,
    ortho: true,
    pregled: pregledPomaka,
  },

  COPY: {
    alijasi: ['CO', 'CP'],
    bira: true,
    upit: (k) => (!k.baza ? ['Bazna tačka', []] : ['Druga tačka (↵ kraj)', []]),
    mere: (k) => (k.baza ? { vrsta: 'polarno', od: k.baza } : null),
    /** Kao u AutoCAD-u: posle bazne tacke svaka sledeca tacka daje jos jednu kopiju, dok se ne pritisne Enter. */
    tacka(k, p, c) {
      if (!k.baza) { k.baza = p; return undefined; }
      const dx = p.x - k.baza.x, dy = p.y - k.baza.y;
      c.snimak();
      const izvor = izabrani(k, c.S.ent);
      const ids = CMD.moveEntities(izvor, dx, dy).map((n, i) => c.uCrtez(n, izvor[i]).id);
      c.posle('kopija', { od: k.izbor.slice(), dx, dy, ids });
      return undefined;
    },
    oslonac: (k) => k.baza,
    ortho: true,
    pregled: pregledPomaka,
  },

  MIRROR: {
    alijasi: ['MI'],
    bira: true,
    upit: (k) => (!k.osa1 ? ['Prva tačka ose ogledanja', []]
      : !k.osa2 ? ['Druga tačka ose ogledanja', []]
        : ['Obrisati izvorne objekte? <Ne>', [['Da', 'D'], ['Ne', 'N']]]),
    tacka(k, p, c) {
      if (!k.osa1) { k.osa1 = p; return undefined; }
      if (k.osa2) return c.poruka('Odgovori Da ili Ne (↵ = Ne).');
      if (Math.hypot(p.x - k.osa1.x, p.y - k.osa1.y) < 1e-6) return c.poruka('Druga tačka ose mora se razlikovati od prve.');
      k.osa2 = p;
      return undefined;
    },
    tekst(k, T, c) {
      if (!k.osa2) return undefined;
      if (/^(D|DA|Y|YES)$/.test(T)) return ogledaj(k, c, true);
      if (/^(N|NE|NO)$/.test(T)) return ogledaj(k, c, false);
      c.poruka('Odgovori Da ili Ne (↵ = Ne).');
      return true;
    },
    enter(k, c) {
      if (k.osa2) ogledaj(k, c, false);   // Enter = podrazumevano Ne; komanda se zatim zavrsava
      return false;
    },
    oslonac: (k) => k.osa1,
    ortho: true,
    pregled: (k, kur, ent, okvir) => {
      if (!k.osa1) return [];
      const osa2 = k.osa2 || kur;
      const slika = CMD.mirrorEntities(izabrani(k, ent), k.osa1, { x: osa2.x - k.osa1.x, y: osa2.y - k.osa1.y });
      return [[k.osa1, osa2], ...delovi(slika, okvir)];
    },
  },

  ARRAY: {
    alijasi: ['AR'],
    bira: true,
    upit(k) {
      if (!k.tip) return ['Tip niza <Pravougaoni>', [['Pravougaoni', 'R'], ['Polarni', 'PO']]];
      const q = pitanjeNiza(k);
      return [q.upit + (q.pod != null ? ` <${q.pod}>` : ''), []];
    },
    tacka(k, p, c) {
      if (!k.tip) return c.poruka('Izaberi tip niza: Pravougaoni ili Polarni.');
      const q = pitanjeNiza(k);
      if (!q.tacka) return c.poruka(`${q.upit}: upiši broj.`);
      k[q.kljuc] = p;
      return undefined;
    },
    tekst(k, T, c) {
      if (!k.tip) {
        const tip = TIP_NIZA[T];
        if (!tip) { c.poruka('Tip niza: R (pravougaoni) ili PO (polarni).'); return true; }
        k.tip = tip;
        return true;
      }
      const q = pitanjeNiza(k);
      if (q.tacka) return undefined;   // centar se cita kao tacka
      const v = U.broj(T);
      const greska = v == null ? 'upiši broj.' : q.provera(v, k);
      if (greska) { c.poruka(`${q.upit}: ${greska}`); return true; }
      return odgovorNiza(k, q, v, c);
    },
    enter(k, c) {
      if (!k.tip) { k.tip = 'R'; return true; }
      const q = pitanjeNiza(k);
      if (q.pod == null) { c.poruka(`${q.upit}: nema podrazumevane vrednosti, upiši je.`); return true; }
      const greska = q.provera(q.pod, k);
      if (greska) { c.poruka(`${q.upit}: ${greska}`); return true; }
      return odgovorNiza(k, q, q.pod, c) !== KRAJ;   // false = niz je napravljen, komanda se zavrsava
    },
  },

  XLINE: {
    alijasi: ['XL'],
    upit(k) {
      if (k.trazeUgao) return ['Ugao prave u stepenima', []];
      if (k.smer || k.p) return [`Kroz tačku${k.smerIme ? ' (' + k.smerIme + ')' : ''} (↵ kraj)`, []];
      return ['Tačka ili [Hor/Ver/Ugao]', [['Hor', 'H'], ['Ver', 'V'], ['Ugao', 'A']]];
    },
    /** Kao u AutoCAD-u: prva tacka pa svaka tacka "kroz" daje novu pravu kroz prvu tacku;
     *  posle Hor, Ver ili Ugao svaka tacka daje pravu tog pravca kroz sebe. Enter zavrsava. */
    tacka(k, p, c, izvor) {
      if (k.trazeUgao) return c.poruka('Upiši ugao u stepenima (npr. 30).');
      if (!k.smer && !k.p) { k.p = p; c.zapisi('tacka', { k: 'XLINE', p, izvor }); return undefined; }
      const [a, b] = pravaKroz(k, p);
      if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-6) return c.poruka('Tačka kroz koju prolazi prava mora se razlikovati od prve.');
      c.snimak();
      const e = c.dodaj({ type: 'XLINE', p1: a, p2: b });
      c.posle('xlinija', { id: e.id, p1: e.p1, p2: e.p2, sloj: e.layer, pogled: e.pogled, izvor });
      return undefined;
    },
    tekst(k, T, c) {
      if (k.trazeUgao) {
        const v = U.broj(T);
        if (v == null) { c.poruka('Ugao prave: upiši broj stepeni.'); return true; }
        const r = (v * Math.PI) / 180;
        k.trazeUgao = false; k.smer = { x: 1000 * Math.cos(r), y: 1000 * Math.sin(r) }; k.smerIme = `${v}°`;
        return true;
      }
      if (k.smer || k.p) return undefined;   // tacka "kroz"
      const smer = SMER_PRAVE[T];
      if (!smer) return undefined;            // prva tacka
      if (smer === 'A') k.trazeUgao = true;
      else { k.smer = smer.v; k.smerIme = smer.ime; }
      return true;
    },
    oslonac: (k) => k.p,
    ortho: true,
    pregled(k, kur, ent, okvir) {
      if (k.trazeUgao || (!k.smer && !k.p)) return [];
      const [a, b] = pravaKroz(k, kur);
      return Math.hypot(b.x - a.x, b.y - a.y) < 1e-6 ? [] : DOC.segmentiUOkviru({ type: 'XLINE', p1: a, p2: b }, okvir);
    },
  },

  CIRCLE: {
    alijasi: ['C'],
    upit(k) {
      if (k.nacin) return [KRUG_NACIN[k.nacin].upiti[k.tacke.length], []];
      if (!k.centar) return ['Centar kruga ili [3T/2T]', [['3T', '3P'], ['2T', '2P']]];
      return k.precnik ? ['Prečnik', []] : ['Poluprečnik ili [Prečnik]', [['Prečnik', 'D']]];
    },
    /** Kao u AutoCAD-u: centar pa poluprecnik (tacka ili broj), opcija Precnik; 3T kroz tri tacke, 2T krajevi precnika. */
    tacka(k, p, c, izvor) {
      if (k.nacin) {
        k.tacke.push(p);
        if (k.tacke.length < KRUG_NACIN[k.nacin].upiti.length) return undefined;
        const kr = KRUG_NACIN[k.nacin].krug(k.tacke);
        if (!kr) { k.tacke.pop(); return c.poruka('Tačke su na istoj pravoj; izaberi drugu.'); }
        return napraviKrug(kr.center, kr.r, c, izvor);
      }
      if (!k.centar) { k.centar = p; c.zapisi('tacka', { k: 'CIRCLE', p, izvor }); return undefined; }
      const d = Math.hypot(p.x - k.centar.x, p.y - k.centar.y);
      return napraviKrug(k.centar, k.precnik ? d / 2 : d, c, izvor);
    },
    tekst(k, T, c) {
      if (k.nacin) return undefined;
      if (!k.centar) {
        const nacin = { '3P': '3P', '3T': '3P', '2P': '2P', '2T': '2P' }[T];
        if (!nacin) return undefined;   // centar
        k.nacin = nacin; k.tacke = [];
        return true;
      }
      if (!k.precnik && /^(D|P|PRECNIK|PREČNIK|DIAMETER)$/.test(T)) { k.precnik = true; return true; }
      const v = U.broj(T);
      if (v == null) return undefined;   // tacka, npr. @25,0
      if (v <= 0) { c.poruka((k.precnik ? 'Prečnik' : 'Poluprečnik') + ' mora biti pozitivan broj.'); return true; }
      return napraviKrug(k.centar, k.precnik ? v / 2 : v, c, 'unos');
    },
    oslonac: (k) => (k.nacin ? k.tacke[k.tacke.length - 1] : k.centar),
    ortho: false,
    mere: (k) => (!k.nacin && k.centar ? { vrsta: 'krug', od: k.centar, precnik: !!k.precnik } : null),
    pregled(k, kur, ent, okvir) {
      if (k.nacin) {
        if (!k.tacke.length) return [];
        const kr = KRUG_NACIN[k.nacin].krug([...k.tacke, kur]);
        return [[k.tacke[k.tacke.length - 1], kur], ...(kr ? DOC.segmentiUOkviru({ type: 'CIRCLE', ...kr }, okvir) : [])];
      }
      if (!k.centar) return [];
      const d = Math.hypot(kur.x - k.centar.x, kur.y - k.centar.y);
      return [[k.centar, kur], ...DOC.segmentiUOkviru({ type: 'CIRCLE', center: k.centar, r: k.precnik ? d / 2 : d }, okvir)];
    },
  },

  ARC: {
    alijasi: ['A'],
    upit(k) {
      if (k.poCentru) return [!k.centar ? 'Centar luka' : !k.pocetak ? 'Početna tačka luka' : 'Krajnja tačka luka (luk ide suprotno kazaljci)', []];
      return [['Početna tačka luka ili [Centar]', 'Druga tačka luka', 'Krajnja tačka luka'][k.tacke.length], k.tacke.length ? [] : [['Centar', 'C']]];
    },
    /** Kao u AutoCAD-u: tri tacke (pocetak, tacka na luku, kraj) ili Centar, pocetak, kraj (CCW). */
    tacka(k, p, c, izvor) {
      if (k.poCentru) {
        if (!k.centar) { k.centar = p; c.zapisi('tacka', { k: 'ARC', p, izvor }); return undefined; }
        if (!k.pocetak) {
          if (Math.hypot(p.x - k.centar.x, p.y - k.centar.y) < 1e-6) return c.poruka('Početna tačka mora se razlikovati od centra.');
          k.pocetak = p;
          return undefined;
        }
        const luk = DOC.lukOdCentra(k.centar, k.pocetak, p);
        return luk ? napraviLuk(luk, c, izvor) : c.poruka('Krajnja tačka mora dati drugi ugao od početne.');
      }
      if (p && p._luk) return napraviLuk(p._luk, c, izvor);
      if (!k.tacke.length) c.zapisi('tacka', { k: 'ARC', p, izvor });
      k.tacke.push(p);
      if (k.tacke.length < 3) return undefined;
      const luk = DOC.lukKrozTriTacke(...k.tacke);
      if (!luk) { k.tacke.pop(); return c.poruka('Tačke su na istoj pravoj; izaberi drugu krajnju tačku.'); }
      return napraviLuk(luk, c, izvor);
    },
    tekst(k, T) {
      if (k.poCentru || k.tacke.length || !/^(C|CE|CENTAR|CENTER)$/.test(T)) return undefined;
      k.poCentru = true;
      return true;
    },
    oslonac: (k) => (k.poCentru ? k.pocetak || k.centar : k.tacke[k.tacke.length - 1]),
    mere: (k) => (!k.poCentru && k.tacke.length === 1 ? { vrsta: 'luk', od: k.tacke[0] } : null),
    ortho: false,
    pregled(k, kur, ent, okvir) {
      const luk = (e) => (e ? DOC.segmentiUOkviru(e, okvir) : []);
      if (k.poCentru) return !k.centar ? [] : !k.pocetak ? [[k.centar, kur]] : [[k.centar, kur], ...luk(DOC.lukOdCentra(k.centar, k.pocetak, kur))];
      if (k.tacke.length === 1 && kur && kur._luk) return luk(kur._luk);
      if (k.tacke.length === 1) return [[k.tacke[0], kur]];
      if (k.tacke.length === 2) return luk(DOC.lukKrozTriTacke(k.tacke[0], k.tacke[1], kur));
      return [];
    },
  },

  FILLET: {
    alijasi: ['F'],
    pocetak: (k, S) => { k.r = S.poslednjiRadijus || 0; },
    upit(k) {
      if (k.trazi) return [`Poluprečnik zaobljenja <${k.r}>`, []];
      return k.prva ? ['Druga linija', []] : [`Prva linija ili [Poluprečnik] (R = ${k.r})`, [['Poluprečnik', 'R']]];
    },
    /** Kao u AutoCAD-u: dve linije, ostaju delovi na koje je kliknuto; R = 0 spaja ih u oštar ugao. */
    tacka(k, p, c) {
      if (k.trazi) return c.poruka('Upiši poluprečnik (0 = oštar ugao).');
      return biraUgao(k, p, c, (A, pa, B, pb) => CMD.filletLinije(A, pa, B, pb, k.r), 'arc', 'zaobljenje', { r: k.r });
    },
    tekst(k, T, c) {
      if (k.trazi) {
        const v = U.broj(T);
        if (v == null || v < 0) { c.poruka('Poluprečnik mora biti broj 0 ili veći.'); return true; }
        k.r = v; c.S.poslednjiRadijus = v; k.trazi = false;
        return true;
      }
      if (k.prva || !/^(R|P|POLUPRECNIK|POLUPREČNIK|RADIUS)$/.test(T)) return undefined;
      k.trazi = true;
      return true;
    },
    enter(k) {
      if (!k.trazi) return false;
      k.trazi = false;   // Enter zadrzava poluprecnik
      return true;
    },
  },

  CHAMFER: {
    alijasi: ['CHA'],
    pocetak: (k, S) => { const d = S.poslednjiRez || [0, 0]; k.d1 = d[0]; k.d2 = d[1]; },
    upit(k) {
      if (k.trazi === 'd1') return [`Prva dužina reza <${k.d1}>`, []];
      if (k.trazi === 'd2') return [`Druga dužina reza <${k.nova}>`, []];
      return k.prva ? ['Druga linija', []] : [`Prva linija ili [Dužine] (D1 = ${k.d1}, D2 = ${k.d2})`, [['Dužine', 'D']]];
    },
    /** Kao u AutoCAD-u: prva dužina se odseca od prve linije, druga od druge (meri se od ugla). */
    tacka(k, p, c) {
      if (k.trazi) return c.poruka('Upiši dužinu reza (0 = oštar ugao).');
      return biraUgao(k, p, c, (A, pa, B, pb) => CMD.chamferLinije(A, pa, B, pb, k.d1, k.d2), 'extra', 'zakosenje', { d1: k.d1, d2: k.d2 });
    },
    tekst(k, T, c) {
      if (k.trazi) {
        const v = U.broj(T);
        if (v == null || v < 0) { c.poruka('Dužina reza mora biti broj 0 ili veći.'); return true; }
        return duzinaReza(k, v, c);
      }
      if (k.prva || !/^(D|DUZINE|DUŽINE|DISTANCE)$/.test(T)) return undefined;
      k.trazi = 'd1';
      return true;
    },
    enter(k, c) {
      if (!k.trazi) return false;
      return duzinaReza(k, k.trazi === 'd1' ? k.d1 : k.nova, c);   // Enter prihvata ponudjenu duzinu
    },
  },

  DIMLINEAR: {
    alijasi: ['DLI', 'DIMLIN', 'DIM'],   // DIM je u AutoCAD-u opsta komanda kotiranja (traka Annotation); ovde vodi na linearnu kotu
    pocetak: (k, S) => { k.razmera = razmeraNapomena(S); k.stil = S.dimstil; },
    upit(k) {
      if (!k.a) return ['Početak prve pomoćne linije (OSNAP na teme, ivicu ili centar)', []];
      if (!k.b) return ['Početak druge pomoćne linije', []];
      if (k.cekaTekst) return ['Tekst kote (<> = izmerena mera, npr. (<>) za pomoćnu)', []];
      return ['Položaj kotne linije (klik ili rastojanje, npr. 10) ili [Tekst/Hor/Ver]', [['Tekst', 'T'], ['Hor', 'H'], ['Ver', 'V']]];
    },
    /** F86: posle druge tacke DYN nudi rastojanje kotne linije od objekta (otkucano 10 = kotna linija 10 od ivice). */
    mere: (k) => (k.a && k.b && !k.cekaTekst ? { vrsta: 'odmak', od: k.b, osnova: (kur) => KOTA.osnovaOdmaka(k.a, k.b, kur, 0, k.smer) } : null),
    /** Kao u AutoCAD-u: dve tacke pocetka pomocnih linija, pa polozaj kotne linije; iznad/ispod = horizontalna, levo/desno = vertikalna. */
    tacka(k, p, c, izvor) {
      if (!k.a) { k.a = p; c.zapisi('tacka', { k: 'DIMLINEAR', p, izvor }); return undefined; }
      if (!k.b) {
        if (Math.hypot(p.x - k.a.x, p.y - k.a.y) < 1e-6) return c.poruka('Druga tačka je ista kao prva.');
        k.b = p; c.zapisi('tacka', { k: 'DIMLINEAR', p, izvor }); return undefined;
      }
      const n = KOTA.linearna(k.a, k.b, p, k.smer, k.razmera, k.stil);
      const m = KOTA.mera(n);
      if (!(m >= 1e-6)) { c.poruka('Tačke se ne razlikuju u tom pravcu: kota bi bila 0. Izaberi Hor ili Ver.'); return undefined; }
      c.snimak();
      const e = { id: c.novId(), ...zaokruziObjekat(n), kota: { ...n.kota, d13: U.zaokruzi(n.kota.d13), d14: U.zaokruzi(n.kota.d14) },
        text: k.tekst || '', layer: SLOJ_KOTA, pogled: c.S.pogled };
      c.S.ent.push(e);
      c.posle('kota', { id: e.id, mera: +m.toFixed(6), d13: e.kota.d13, d14: e.kota.d14, ugao: e.kota.ugao === KOTA.VER ? 90 : 0, ...(e.text ? { tekst: e.text } : {}), izvor });
      c.poruka(`Kota = ${KOTA.tekstKote(e)}`);
      return TIHO;
    },
    tekst(k, T, c) {
      if (!k.b) return undefined;
      if (k.cekaTekst) { k.tekst = T === '<>' ? '' : T; k.cekaTekst = false; return true; }
      if (/^(H|HOR|HORIZONTAL)$/.test(T)) { k.smer = 'H'; return true; }
      if (/^(V|VER|VERTICAL)$/.test(T)) { k.smer = 'V'; return true; }
      if (/^(T|TEKST|TEXT)$/.test(T)) { k.cekaTekst = true; return true; }
      return undefined;
    },
    enter(k) { if (k.cekaTekst) { k.cekaTekst = false; return true; } return false; },
    oslonac: (k) => k.b || k.a,
    ortho: false,
    pregled(k, kur, ent, okvir) {
      if (!k.a) return [];
      if (!k.b) return [[k.a, kur]];
      return DOC.segmentiUOkviru(KOTA.linearna(k.a, k.b, kur, k.smer, k.razmera, k.stil), okvir);
    },
  },

  /**
   * F86: DIMALIGNED (DAL): kota paralelna sa kosom ivicom, kao u AutoCAD-u. Dve tacke pocetka pomocnih linija, pa
   * polozaj kotne linije (klik ili otkucano rastojanje od ivice); meri se stvarna duzina, ne vodoravni ili uspravni deo.
   */
  DIMALIGNED: {
    alijasi: ['DAL', 'DIMALI'],
    pocetak: (k, S) => { k.razmera = razmeraNapomena(S); k.stil = S.dimstil; },
    upit(k) {
      if (!k.a) return ['Početak prve pomoćne linije (OSNAP na teme)', []];
      if (!k.b) return ['Početak druge pomoćne linije', []];
      if (k.cekaTekst) return ['Tekst kote (<> = izmerena mera)', []];
      return ['Položaj kotne linije, paralelno sa ivicom (klik ili rastojanje, npr. 10) ili [Tekst]', [['Tekst', 'T']]];
    },
    mere: (k) => (k.a && k.b && !k.cekaTekst ? { vrsta: 'odmak', od: k.b, osnova: (kur) => KOTA.osnovaOdmaka(k.a, k.b, kur, 1) } : null),
    tacka(k, p, c, izvor) {
      if (!k.a) { k.a = p; c.zapisi('tacka', { k: 'DIMALIGNED', p, izvor }); return undefined; }
      if (!k.b) {
        if (Math.hypot(p.x - k.a.x, p.y - k.a.y) < 1e-6) return c.poruka('Druga tačka je ista kao prva.');
        k.b = p; c.zapisi('tacka', { k: 'DIMALIGNED', p, izvor }); return undefined;
      }
      const n = KOTA.poravnata(k.a, k.b, p, k.razmera, k.stil);
      if (!n) return c.poruka('Tačke se ne razlikuju: kota bi bila 0.');
      const m = KOTA.mera(n);
      c.snimak();
      const e = { id: c.novId(), ...zaokruziObjekat(n), kota: { ...n.kota, d13: U.zaokruzi(n.kota.d13), d14: U.zaokruzi(n.kota.d14) },
        text: k.tekst || '', layer: SLOJ_KOTA, pogled: c.S.pogled };
      c.S.ent.push(e);
      c.posle('kota', { id: e.id, vrsta: 1, mera: +m.toFixed(6), d13: e.kota.d13, d14: e.kota.d14, ...(e.text ? { tekst: e.text } : {}), izvor });
      c.poruka(`Kota = ${KOTA.tekstKote(e)} (poravnata: stvarna dužina kose ivice)`);
      return TIHO;
    },
    tekst(k, T) {
      if (!k.b) return undefined;
      if (k.cekaTekst) { k.tekst = T === '<>' ? '' : T; k.cekaTekst = false; return true; }
      if (/^(T|TEKST|TEXT)$/.test(T)) { k.cekaTekst = true; return true; }
      return undefined;
    },
    enter(k) { if (k.cekaTekst) { k.cekaTekst = false; return true; } return false; },
    oslonac: (k) => k.b || k.a,
    ortho: false,
    pregled(k, kur, ent, okvir) {
      if (!k.a) return [];
      if (!k.b) return [[k.a, kur]];
      const n = KOTA.poravnata(k.a, k.b, kur, k.razmera, k.stil);
      return n ? DOC.segmentiUOkviru(n, okvir) : [];
    },
  },

  /**
   * F86: DIMSTYLE (D): stil kota ISO-25 kao Modify Dimension Style u AutoCAD-u, u komandnoj liniji:
   * odmak pomocne linije od objekta (DIMEXO), prepust (DIMEXE), razmak teksta (DIMGAP), visina teksta (DIMTXT),
   * strelica (DIMASZ). Kao u AutoCAD-u, izmena stila menja i kote koje su vec nacrtane (jedan U je vraca).
   * Vrednosti su na papiru (mm); u crtezu u cm mnozi ih razmera napomena (kao DIMSCALE).
   */
  DIMSTYLE: {
    alijasi: ['D', 'DST', 'DIMSTY', 'DDIM'],
    pocetak: (k, S) => { k.stil = { ...KOTA.STIL, ...KOTA.ociscenStil(S.dimstil) }; },
    upit(k) {
      if (k.trazi) {
        const st = STIL_KOTE.find((x) => x.k === k.trazi);
        return [`${st.natpis} (${KOTA.PROMENLJIVE_STILA[st.k]}) <${fmtBroj(k.stil[st.k])}>`, [['↵ ' + fmtBroj(k.stil[st.k]), ''], ...st.ponuda.filter((v) => v !== k.stil[st.k]).map((v) => [String(v), String(v)])]];
      }
      const opis = STIL_KOTE.map((x) => `${x.kratko} ${fmtBroj(k.stil[x.k])}`).join(' · ');
      return [`Stil kota ISO-25: ${opis} · izaberi šta menjaš (↵ kraj)`, [...STIL_KOTE.map((x) => [x.dugme, x.opcija]), ['ISO-25', 'ISO']]];
    },
    tacka(k, p, c) { return c.poruka('DIMSTYLE: izaberi veličinu dugmetom ili je upiši (npr. O za odmak), ↵ završava.'); },
    tekst(k, T, c) {
      if (k.trazi) {
        const v = U.broj(T), st = STIL_KOTE.find((x) => x.k === k.trazi);
        if (v == null || v < 0 || (st.pozitivno && v === 0)) { c.poruka(`${st.natpis}: upiši broj${st.pozitivno ? ' veći od 0' : ' 0 ili veći'} (mm na papiru).`); return true; }
        k.stil[k.trazi] = v; k.trazi = null;
        return primeniStilKota(k, c);
      }
      if (T === 'ISO' || T === 'ISO-25' || T === 'ISO25') { k.stil = { ...KOTA.STIL }; return primeniStilKota(k, c); }
      const st = STIL_KOTE.find((x) => x.opcija === T || x.reci.includes(T));
      if (!st) { c.poruka('DIMSTYLE: O odmak, P prepust, R razmak teksta, V visina teksta, S strelica, ISO vraća ISO-25.'); return true; }
      k.trazi = st.k;
      return true;
    },
    enter(k) {
      if (!k.trazi) return false;
      k.trazi = null;   // Enter zadrzava vrednost
      return true;
    },
  },

  DIMDIAMETER: radijalnaKomanda(3, ['DDI', 'DIMDIA']),
  DIMRADIUS: radijalnaKomanda(4, ['DRA', 'DIMRAD']),

  /** CENTERMARK (CM): krst kroz centar kruga ili luka na sloju OSE, prepust CENTEREXE; ponavlja se do Enter, kao u AutoCAD-u. */
  CENTERMARK: {
    alijasi: ['CM'],
    upit: () => ['Izaberi krug ili luk za oznaku centra', []],
    tacka(k, p, c, izvor) {
      const e = c.najblizi(p);
      if (!e || (e.type !== 'CIRCLE' && e.type !== 'ARC')) return c.poruka('Izaberi krug ili luk.');
      c.snimak();
      const ids = OSE.oznakaCentra(e).map(([a, b]) => c.uCrtez({ type: 'LINE', p1: a, p2: b }, { pogled: e.pogled, layer: SLOJ_OSA }).id);
      k.broj++;
      c.posle('oznaka-centra', { ids, od: e.id, centar: e.center, r: e.r, izvor });
      return undefined;
    },
    ortho: false,
  },

  /** CENTERLINE (CL): osa na sredini izmedju dve paralelne ivice (valjak ili rupa u nacrtu i bokocrtu), prepust CENTEREXE. */
  CENTERLINE: {
    alijasi: ['CL'],
    upit: (k) => [k.prva ? 'Izaberi drugu liniju' : 'Izaberi prvu liniju', []],
    tacka(k, p, c, izvor) {
      const e = c.najblizi(p);
      if (!e || e.type !== 'LINE') return c.poruka('Izaberi liniju.');
      const a = k.prva && nadji(c.S, k.prva);
      if (!a) { k.prva = e.id; k.izbor = [e.id]; c.zapisi('tacka', { k: 'CENTERLINE', p, izvor, objekat: e.id }); return undefined; }
      if (a.id === e.id) return c.poruka('Izaberi drugu liniju.');
      const s = OSE.srednjaLinija(a, e);
      if (!s) return c.poruka('Linije nisu paralelne (ili leže na istoj pravoj): osa ide između paralelnih ivica.');
      c.snimak();
      const n = c.uCrtez({ type: 'LINE', p1: s[0], p2: s[1] }, { pogled: a.pogled, layer: SLOJ_OSA });
      c.posle('osa', { id: n.id, p1: n.p1, p2: n.p2, od: [a.id, e.id], izvor });
      return TIHO;
    },
    ortho: false,
  },

  /**
   * TEXT (DT, DTEXT), F67: jedan red teksta kao DTEXT u AutoCAD-u: pocetna tacka (levo, na osnovnoj liniji), visina,
   * ugao, pa redovi teksta; svaki Enter daje sledeci red ispod, Enter u praznom redu zavrsava. Klik dok se kuca
   * pocinje novi tekst na tom mestu. Visina i ugao mogu i tackom (rastojanje i pravac od pocetne tacke).
   * Tekst ide na sloj TEKST (kao kote na KOTE), ne ocenjuje se, a ulazi u DXF i na list Štampe A4.
   */
  TEXT: {
    alijasi: ['DT', 'DTEXT'],
    pocetak: (k, S) => {
      k.r = razmeraNapomena(S);
      k.visine = VISINE_TEKSTA.map((v) => +(v * k.r).toFixed(6));
      k.podV = S.poslednjaVisina > 0 && (S.poslednjaVisinaRazmera || 1) === k.r ? S.poslednjaVisina : k.visine[0];
      k.podU = S.poslednjiUgaoTeksta || 0;
      k.mm = MM_PO_JEDINICI[S.v && S.v.jedinica] || 1;
    },
    upit(k) {
      if (!k.p) return ['Početna tačka teksta', []];
      if (k.visina == null) return [`Visina <${fmtBroj(k.podV)}>${naListu(k, k.podV)}`, [['↵ ' + fmtBroj(k.podV), ''], ...k.visine.filter((v) => v !== k.podV).map((v) => [fmtBroj(v), String(v)])]];
      if (k.ugao == null) return [`Ugao teksta <${fmtBroj(k.podU)}>`, [['↵ ' + fmtBroj(k.podU), ''], ...[0, 90].filter((u) => u !== k.podU).map((u) => [String(u), String(u)])]];
      return ['Upiši tekst (↵ u praznom redu završava)', []];
    },
    tacka(k, p, c, izvor) {
      if (!k.p || (k.visina != null && k.ugao != null)) {   // pocetak, ili klik dok se kuca: nov tekst na tom mestu
        k.p = p; k.red = 0;
        c.zapisi('tacka', { k: 'TEXT', p, izvor });
        return undefined;
      }
      const d = Math.hypot(p.x - k.p.x, p.y - k.p.y);
      if (k.visina == null) {
        if (!(d >= 1e-6)) return c.poruka('Visina mora biti veća od 0.');
        zapamtiVisinu(k, c.S, +d.toFixed(6));
        // F78: klik na ovom upitu zadaje visinu rastojanjem od pocetne tacke (kao u AutoCAD-u); student to mora da vidi
        c.poruka(`Visina teksta je ${fmtBroj(k.visina)}${naListu(k, k.visina)}: klik je zadao rastojanje od početne tačke. Za tačnu visinu otkucaj broj, npr. ${fmtBroj(k.visine[0])} (Esc, pa DT ponovo).`);
        return undefined;
      }
      k.ugao = d < 1e-6 ? 0 : +((Math.atan2(p.y - k.p.y, p.x - k.p.x) * 180) / Math.PI).toFixed(6);
      if (k.ugao < 0) k.ugao += 360;
      c.S.poslednjiUgaoTeksta = k.ugao;
      return undefined;
    },
    tekst(k, T, c, sirovo) {
      if (!k.p) return undefined;   // pocetna tacka se cita kao tacka (10,20 · @5,0)
      if (k.visina == null) {
        const v = U.broj(T);
        if (v == null || v <= 0) { c.poruka(`Visina mora biti pozitivan broj (npr. ${fmtBroj(k.visine[0])}).`); return true; }
        zapamtiVisinu(k, c.S, v);
        return true;
      }
      if (k.ugao == null) {
        const u = U.broj(T);
        if (u == null) { c.poruka('Ugao teksta je broj u stepenima (0 vodoravno, 90 uspravno).'); return true; }
        k.ugao = ((u % 360) + 360) % 360; c.S.poslednjiUgaoTeksta = k.ugao;
        return true;
      }
      const s = String(sirovo == null ? T : sirovo).trim().slice(0, MAX_TEKST);
      const ug = (k.ugao * Math.PI) / 180, pomak = k.red * RAZMAK_REDOVA * k.visina;
      const p1 = U.zaokruzi({ x: k.p.x + pomak * Math.sin(ug), y: k.p.y - pomak * Math.cos(ug) });
      c.snimak();
      const e = { id: c.novId(), type: 'TEXT', p1, height: k.visina, rotation: ug ? +ug.toFixed(9) : 0, text: s, layer: SLOJ_TEKSTA, pogled: c.S.pogled };
      c.S.ent.push(e);
      k.red++; k.izbor = [];
      c.posle('tekst', { id: e.id, p1, visina: k.visina, ugao: k.ugao, tekst: s });
      return true;
    },
    enter(k, c) {
      if (!k.p) return false;
      if (k.visina == null) { zapamtiVisinu(k, c.S, k.podV); return true; }
      if (k.ugao == null) { k.ugao = k.podU; c.S.poslednjiUgaoTeksta = k.ugao; return true; }
      return false;   // Enter u praznom redu: kraj
    },
    oslonac: (k) => (k.p && (k.visina == null || k.ugao == null) ? k.p : null),
    ortho: false,
    pregled: (k, kur) => (k.p && (k.visina == null || k.ugao == null) ? [[k.p, kur]] : []),
  },

  /**
   * HATCH (H, BH): srafura kao u AutoCAD-u. Klik unutar zatvorene oblasti (Pick internal point) ili izbor zatvorenog
   * objekta (Objekat). Uzorak SOLID, ANSI31 ili ANSI37, skala (HPSCALE) i ugao (HPANG) se pamte. Srafura ide na sloj
   * SRAFURA, ne ocenjuje se; posle svake srafure komandna linija ispisuje povrsinu (kao Area u Properties srafure).
   */
  HATCH: {
    alijasi: ['H', 'BH', 'BHATCH'],
    pocetak: (k, S) => {
      const z = S.poslednjaSrafura || {};
      k.obrazac = SR.UZORCI[z.obrazac] ? z.obrazac : 'ANSI31';
      k.skala = z.skala > 0 ? z.skala : SR.podrazumevanaSkala(S.v && S.v.jedinica);
      k.ugao = Number.isFinite(z.ugao) ? z.ugao : 0;
    },
    upit(k) {
      if (k.trazi === 'S') return [`Skala uzorka <${fmtBroj(k.skala)}>`, [['↵ ' + fmtBroj(k.skala), ''], ...[1, 5, 10, 20, 50].filter((v) => v !== k.skala).map((v) => [String(v), String(v)])]];
      if (k.trazi === 'A') return [`Ugao uzorka <${fmtBroj(k.ugao)}>`, [['↵ ' + fmtBroj(k.ugao), ''], ...[0, 45, 90].filter((v) => v !== k.ugao).map((v) => [String(v), String(v)])]];
      const opis = `${k.obrazac}${k.obrazac === 'SOLID' ? '' : `, skala ${fmtBroj(k.skala)}, ugao ${fmtBroj(k.ugao)}°`}`;
      return [k.objekat ? `Izaberi zatvorenu poliliniju ili krug (${opis}) ↵ kraj` : `Klikni unutar zatvorene oblasti (${opis}) ↵ kraj`,
        [['Puna', 'SOLID'], ['ANSI31', 'ANSI31'], ['ANSI37', 'ANSI37'], ['Skala', 'S'], ['Ugao', 'A'], k.objekat ? ['Unutrašnja tačka', 'P'] : ['Objekat', 'O']]];
    },
    tacka(k, p, c, izvor) {
      if (k.trazi) return c.poruka(k.trazi === 'S' ? 'Upiši skalu uzorka (npr. 10).' : 'Upiši ugao u stepenima (npr. 0).');
      let g;
      if (k.objekat) {
        const e = c.najblizi(p);
        g = SR.granicaOdObjekta(e && e.type !== 'HATCH' ? e : null);
      } else {
        g = SR.granicaOdTacke(c.S.ent.filter((e) => e.type !== 'HATCH' && !DOC.beskonacan(e)), p);
      }
      if (g.greska) return c.poruka(g.greska);
      const h = { id: c.novId(), type: 'HATCH', obrazac: k.obrazac, skala: k.skala, ugao: +((k.ugao * Math.PI) / 180).toFixed(12),
        petlje: g.petlje.map((pe) => pe.map((z) => ({ x: +z.x.toFixed(6), y: +z.y.toFixed(6) }))), layer: SLOJ_SRAFURE, pogled: c.S.pogled };
      h.povrsina = +SR.povrsina(h.petlje).toFixed(6);
      if (h.obrazac !== 'SOLID') {
        const lu = SR.linijeUzorka(h);
        if (lu.greska) return c.poruka(lu.greska);
      }
      c.snimak();
      c.S.ent.push(h);
      c.S.poslednjaSrafura = { obrazac: k.obrazac, skala: k.skala, ugao: k.ugao };
      const jed = (c.S.v && c.S.v.jedinica) || 'mm';
      const m2 = SR.uKvadratneMetre(h.povrsina, jed);
      // spoljna kontura (bez oduzimanja ostrva): srafura zida daje i bruto povrsinu osnove
      const spolja = SR.uKvadratneMetre(Math.abs(SR.povrsinaSa(h.petlje[0])), jed);
      c.posle('srafura', { id: h.id, p, izvor, obrazac: h.obrazac, skala: h.skala, ugao: k.ugao, petlje: h.petlje.length, povrsina: h.povrsina, m2: +m2.toFixed(4), spoljna_m2: +spolja.toFixed(4) });
      c.poruka(`Šrafura ${h.obrazac}: površina ${povrsinaTekst(m2)} m²${h.petlje.length > 1 ? `; spoljna kontura ${povrsinaTekst(spolja)} m² (bez ${h.petlje.length - 1} ostrva)` : ''}. Klikni sledeću oblast ili ↵.`);
      return undefined;
    },
    tekst(k, T, c) {
      if (k.trazi) {
        const v = U.broj(T);
        if (k.trazi === 'S') { if (v == null || v <= 0) { c.poruka('Skala mora biti pozitivan broj.'); return true; } k.skala = v; }
        else { if (v == null) { c.poruka('Ugao je broj u stepenima.'); return true; } k.ugao = ((v % 360) + 360) % 360; }
        k.trazi = null;
        return true;
      }
      const ime = T === 'PUNA' || T === 'SOLID' || T === 'SO' ? 'SOLID' : T;
      if (SR.UZORCI[ime]) { k.obrazac = ime; return true; }
      if (T === 'S' || T === 'SKALA') { k.trazi = 'S'; return true; }
      if (T === 'A' || T === 'U' || T === 'UGAO') { k.trazi = 'A'; return true; }
      if (T === 'O' || T === 'OBJEKAT') { k.objekat = true; return true; }
      if (T === 'P' || T === 'K') { k.objekat = false; return true; }
      return undefined;
    },
    enter(k) {
      if (k.trazi) { k.trazi = null; return true; }
      return false;
    },
    ortho: false,
  },

  /**
   * F91: Iz Zadatka 1 (Z1), samo u Zadatku 2 (V22). Tvoj crtez iz V21 se pokaze kao podloga (S.podloga, samo za
   * gledanje), a okvir bira sta se kopira u ovaj crtez: nadesno Window (celi objekti), nalevo Crossing; Enter bez okvira
   * kopira ceo crtez. Kopije idu na iste koordinate (kao Paste to Original Coordinates), izabrane su, pa ih M pomera.
   * Crtez V21 se ne menja: podloga se samo cita. Jedan U vraca celu kopiju (i sloj koji je kopija napravila).
   */
  ZADATAK1: {
    alijasi: ['Z1', 'IZ1'],
    pocetak: (k, S) => { k.nema = !(S.v && S.v.podloga); k.prazna = !k.nema && !(S.podloga && S.podloga.length); if (!k.nema) S.podlogaVidi = true; },
    upit(k) {
      if (k.nema) return ['Z1 radi u Zadatku 2 (V22). Izaberi V22 u listi vežbi (↵ kraj)', []];
      if (k.prazna) return ['U ovom pregledaču nema tvog crteža iz Zadatka 1 pod ovim indeksom (↵ kraj)', []];
      return k.p1 ? ['Suprotan ugao okvira: nadesno Window (samo celi objekti), nalevo Crossing (i presečeni)', []]
        : ['Iz Zadatka 1: prvi ugao okvira oko onoga što kopiraš, ili ↵ za ceo crtež', []];
    },
    tacka(k, p, c) {
      if (k.nema || k.prazna) return c.poruka(k.nema ? 'Z1 radi u Zadatku 2 (V22).' : 'Nema crteža iz Zadatka 1 za ovaj indeks.');
      if (!k.p1) { k.p1 = p; return undefined; }
      const objekti = PODL.uOkviru(c.S.podloga, k.p1, p);
      if (!objekti.length) { c.poruka('Okvir nije obuhvatio nijedan objekat iz Zadatka 1. Probaj opet (nalevo je Crossing).'); k.p1 = null; return undefined; }
      kopirajIzPodloge(c, objekti, { okvir: [k.p1, p] });
      return TIHO;
    },
    enter(k, c) {
      if (k.nema || k.prazna) return false;
      if (k.p1) { k.p1 = null; return true; }   // Enter na pola okvira: prvi ugao otpada
      kopirajIzPodloge(c, c.S.podloga, { ceo: true });
      c.S.kom = null;
      return true;
    },
    ortho: false,
    pregled: (k, kur) => (k.p1 ? uglovi(k.p1, kur) : []),
  },

  /**
   * F91: LAYDEL kao u AutoCAD-u: brise sloj i sve objekte na njemu, posle potvrde (Da/Ne). Ne brise tekuci sloj, slojeve
   * vezbe i napomena (VIDLJIVE, NEVIDLJIVE, OSE, KOTE, TEKST, SRAFURA) ni zakljucan sloj sa objektima. Jedan U vraca sve.
   */
  LAYDEL: {
    alijasi: ['LAYDEL'],
    upit: (k) => (k.sloj ? [`Obrisati sloj ${k.sloj} i objekata na njemu: ${k.n} [Da/Ne]`, [['Da', 'D'], ['Ne', 'N']]] : ['Ime sloja za brisanje (sa svim objektima na njemu)', []]),
    tacka: (k, p, c) => c.poruka('LAYDEL: otkucaj ime sloja.'),
    tekst(k, T, c) {
      if (k.sloj) {
        if (T === 'D' || T === 'DA' || T === 'Y' || T === 'YES') {
          const r = c.obrisiSloj(k.sloj, true);
          c.poruka(r.ok ? `Sloj ${k.sloj} je obrisan zajedno sa objektima: ${r.ids.length}. U ga vraća.` : r.greska);
          return TIHO;
        }
        return T === 'N' || T === 'NE' || T === 'NO' ? KRAJ : (c.poruka('Odgovori Da ili Ne.'), true);
      }
      const ime = SLJ.kljucImena(T);
      const r = SLJ.proveriBrisanje(c.S, ime, c.S.ent, { saObjektima: true });
      if (!r.ok) { c.poruka(r.greska); return TIHO; }
      k.sloj = ime; k.n = r.ids.length;
      return true;
    },
  },

  ZOOM: {
    alijasi: ['Z'],
    upit: () => ['Zum', [['Sve', 'E'], ['Vežba', 'V']]],
    tekst(k, T, c) { c.zum(T === 'V' ? 'V' : 'E'); return TIHO; },
  },

  UNDO: {
    alijasi: ['U'],
    odmah: (c) => c.ponisti(),
  },

  /** F85: REDO (Ctrl+Y) vraca ono sto je poslednji U ponistio; nova izmena crteza brise sta se moze vratiti. */
  REDO: {
    alijasi: ['MREDO'],
    odmah: (c) => c.ponovi(),
  },

  /** F87: EXPLODE (X): izabrane polilinije postaju linije (svaka stranica jedna LINE, isti sloj i pogled). */
  EXPLODE: {
    alijasi: ['X'],
    bira: true,
    upit: () => ['Izaberi objekte', []],
    tacka: () => undefined,
    posleIzbora(k, c) {
      const pl = izabrani(k, c.S.ent).filter((e) => e.type === 'LWPOLYLINE' && !SLJ.zakljucan(c.S, e.layer));
      if (!pl.length) { c.poruka('EXPLODE razlaže poliliniju na linije; među izabranim objektima nema polilinije.'); return TIHO; }
      c.snimak();
      const ids = new Set(pl.map((e) => e.id));
      c.S.ent = c.S.ent.filter((e) => !ids.has(e.id));
      const nove = pl.flatMap((e) => CMD.razloziPoliliniju(e).map((n) => c.uCrtez(n, e).id));
      c.posle('razlaganje', { od: [...ids], ids: nove });
      c.poruka(`Razloženo polilinija: ${pl.length} → linija: ${nove.length}.`);
      return TIHO;
    },
  },

  /** F87: LAYER (LA) otvara Layer Manager (dijalog u Studiju); bez dijaloga (Node) samo javlja tekuci sloj. */
  LAYER: {
    alijasi: ['LA', 'LAYERS'],
    odmah: (c) => (c.slojevi ? c.slojevi() : c.poruka(`Tekući sloj: ${c.S.sloj}.`)),
  },

  /**
   * F87: LINETYPE (LT): tip linije tekuceg sloja, kao u AutoCAD-u gde tip ide sa slojem (ByLayer). Slojevi vezbe imaju
   * zadat tip (Nevidljive HIDDEN, Ose CENTER); tip se menja na sopstvenom sloju iz Layer Manager-a (LA).
   */
  LINETYPE: {
    alijasi: ['LT', 'LTYPE'],
    pocetak: (k, S) => { k.sloj = S.sloj; k.tip = SLJ.sloj(S, S.sloj).linetype; },
    upit: (k) => [`Tip linije sloja ${k.sloj} <${k.tip}>`, Object.keys(SLJ.TIPOVI).map((t) => [t[0] + t.slice(1).toLowerCase(), t])],
    tacka(k, p, c) { return c.poruka('LINETYPE: izaberi tip linije dugmetom ili ga upiši (Continuous, Hidden, Center, Dashed).'); },
    tekst(k, T, c) {
      const tip = Object.keys(SLJ.TIPOVI).find((t) => t === T || t.startsWith(T));
      if (!tip) { c.poruka('Tipovi linija: Continuous, Hidden, Center, Dashed.'); return true; }
      const r = SLJ.izmeni(c.S, k.sloj, { linetype: tip });
      if (r.greska) { c.poruka(r.greska); return TIHO; }
      c.zabelezi('tip-linije', { sloj: k.sloj, tip });
      c.poruka(`Sloj ${k.sloj}: tip linije ${tip}. LTSCALE menja dužinu crtica.`);
      return TIHO;
    },
  },

  /** F87: LTSCALE (LTS): faktor duzine crtica za ceo crtez (u crtezu u cm podrazumevano 10, kao za list 1:100). */
  LTSCALE: {
    alijasi: ['LTS'],
    pocetak: (k, S) => { k.sad = SLJ.ltscale(S, razmeraNapomena(S)); },
    upit: (k) => [`Faktor skale tipa linije <${fmtBroj(k.sad)}>`, [['↵ ' + fmtBroj(k.sad), ''], ...[0.5, 1, 2, 5, 10, 20].filter((v) => v !== k.sad).map((v) => [String(v), String(v)])]],
    tacka(k, p, c) { return c.poruka('LTSCALE: upiši broj (npr. 1 za crtež u mm, 10 za crtež u cm).'); },
    tekst(k, T, c) {
      const v = U.broj(T);
      if (v == null || v <= 0) { c.poruka('LTSCALE mora biti pozitivan broj.'); return true; }
      c.S.ltscale = v;
      c.zabelezi('ltscale', { vr: v });
      c.poruka(`LTSCALE = ${fmtBroj(v)}: crtice isprekidanih i osnih linija su ${v > k.sad ? 'duže' : v < k.sad ? 'kraće' : 'iste'}.`);
      return TIHO;
    },
  },
};

/** F86: velicine stila kote koje DIMSTYLE menja (mm na papiru) i ponudjene vrednosti na dugmadima. */
const STIL_KOTE = Object.freeze([
  { k: 'odmak', natpis: 'Odmak pomoćne linije od objekta', kratko: 'odmak', dugme: 'Odmak', opcija: 'O', reci: ['ODMAK', 'DIMEXO', 'EXO'], ponuda: [0.625, 1, 2, 3] },
  { k: 'preko', natpis: 'Prepust pomoćne linije preko kotne', kratko: 'prepust', dugme: 'Prepust', opcija: 'P', reci: ['PREPUST', 'DIMEXE', 'EXE'], ponuda: [1.25, 2, 3] },
  { k: 'razmak', natpis: 'Razmak teksta od kotne linije', kratko: 'razmak', dugme: 'Razmak', opcija: 'R', reci: ['RAZMAK', 'DIMGAP', 'GAP'], ponuda: [0.625, 1, 1.5] },
  { k: 'tekst', natpis: 'Visina teksta kote', kratko: 'tekst', dugme: 'Visina', opcija: 'V', reci: ['VISINA', 'DIMTXT', 'TXT', 'TEKST'], ponuda: [2.5, 3.5, 5], pozitivno: true },
  { k: 'strelica', natpis: 'Veličina strelice', kratko: 'strelica', dugme: 'Strelica', opcija: 'S', reci: ['STRELICA', 'DIMASZ', 'ASZ'], ponuda: [2.5, 3.5, 5], pozitivno: true },
]);
/** Nov stil vazi za sledece kote i (kao u AutoCAD-u) za sve kote vec nacrtane u crtezu; jedan U vraca prethodne. */
function primeniStilKota(k, c) {
  const st = KOTA.ociscenStil(k.stil), S = c.S;
  const isti = JSON.stringify(st) === JSON.stringify(KOTA.ociscenStil(S.dimstil));
  S.dimstil = Object.keys(st).length ? st : null;
  const kote = S.ent.filter((e) => e.type === 'DIMENSION' && e.kota && JSON.stringify(KOTA.ociscenStil(e.kota.stil)) !== JSON.stringify(st));
  if (kote.length) {
    c.snimak();
    const ids = new Set(kote.map((e) => e.id));
    S.ent = S.ent.map((e) => {
      if (!ids.has(e.id)) return e;
      const kota = { ...e.kota };
      if (Object.keys(st).length) kota.stil = st; else delete kota.stil;
      return { ...e, kota };
    });
  }
  if (kote.length) c.posle('stil-kota', { stil: st, kote: kote.length });
  else if (!isti) c.zabelezi('stil-kota', { stil: st, kote: 0 });
  c.poruka(`Stil kota: ${STIL_KOTE.map((x) => `${x.kratko} ${fmtBroj(k.stil[x.k])}`).join(', ')} mm${kote.length ? `; promenjeno kota u crtežu: ${kote.length}` : ''}.`);
  return true;
}

/** F87: polilinija komande PLINE u crtezu: prva stranica je pravi, svaka sledeca menja temena.
 *  Jedan snimak za U po celoj komandi (kao u AutoCAD-u: U posle PLINE skida celu poliliniju); opcija Poništi u komandi skida stranicu. */
function upisiPoliliniju(k, c, zatvori, izvor) {
  const vertices = k.tacke.map((t) => U.zaokruzi(t));
  const stara = k.id && nadji(c.S, k.id);
  if (!stara) c.snimak();
  let e;
  if (stara) { e = { ...stara, vertices, closed: !!zatvori }; c.S.ent = c.S.ent.map((x) => (x.id === stara.id ? e : x)); }
  else { e = { id: c.novId(), type: 'LWPOLYLINE', vertices, closed: !!zatvori, layer: c.S.sloj, pogled: c.S.pogled }; c.S.ent.push(e); k.id = e.id; }
  c.posle('polilinija', { id: e.id, temena: vertices.length, zatvorena: !!zatvori, sloj: e.layer, pogled: e.pogled, izvor });
}

/** F91: objekti podloge (V21) ulaze u crtez kao kopije na iste koordinate; jedan snimak za U (nosi i slojeve). */
function kopirajIzPodloge(c, objekti, opis) {
  c.snimak(true);
  const r = PODL.kopiraj(c.S, objekti, c.S.podlogaSlojevi, c.novId);
  c.S.ent.push(...r.ent);
  c.S.izbor = r.ent.map((e) => e.id);
  c.zabelezi('iz-zadatka1', { od: c.S.v.podloga, n: r.ent.length, ids: r.ent.map((e) => e.id), noviSlojevi: r.noviSlojevi, ...opis });
  if (r.noviSlojevi.length && c.slojeviPromenjeni) c.slojeviPromenjeni();
  c.poruka(`Iz Zadatka 1 kopirano objekata: ${r.ent.length}, na iste koordinate, izabrani su: pomeri ih sa M ili poništi sa U. Tvoj crtež iz Zadatka 1 se ne menja.`);
}

/** Cetiri stranice pravougaonika sa dijagonalom a-b. */
function uglovi(a, b) {
  const c = { x: b.x, y: a.y }, d = { x: a.x, y: b.y };
  return [[a, c], [c, b], [b, d], [d, a]];
}
/** Objekat zaokruzen na preciznost crteza (tacke i poluprecnik na 1e-6 mm; uglovi ostaju). */
function zaokruziObjekat(e) {
  const z = { ...e };
  for (const k of ['p1', 'p2', 'center']) if (e[k]) z[k] = U.zaokruzi(e[k]);
  if (typeof e.r === 'number') z.r = +e.r.toFixed(6);
  if (Array.isArray(e.vertices)) z.vertices = e.vertices.map((v) => ({ ...v, ...U.zaokruzi(v) }));   // F87: polilinija
  return z;
}
/** Da li objekat ima velicinu (prava: dve razlicite tacke; krug i luk: poluprecnik > 0). */
const imaVelicinu = (e) => (DOC.jePrava(e) ? Math.hypot(e.p2.x - e.p1.x, e.p2.y - e.p1.y) >= 1e-6 : e.r >= 1e-6);

/** OFFSET: +1 levo od smera prave (p1 -> p2) ili spolja kod kruga i luka, -1 na drugu stranu. */
function stranaOffseta(e, p) {
  if (e.type === 'LWPOLYLINE') {   // F87: strana najblize stranice polilinije
    let best = null, bd = Infinity;
    for (const [a, b] of DOC.segmenti(e)) { const q = GEOM.najblizaNaDuzi(p, a, b), d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = [a, b]; } }
    if (!best) return 1;
    const [a, b] = best;
    return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0 ? 1 : -1;
  }
  if (!DOC.jePrava(e)) return Math.hypot(p.x - e.center.x, p.y - e.center.y) >= e.r ? 1 : -1;
  const d = { x: e.p2.x - e.p1.x, y: e.p2.y - e.p1.y }, v = { x: p.x - e.p1.x, y: p.y - e.p1.y };
  return d.x * v.y - d.y * v.x >= 0 ? 1 : -1;
}

/* CIRCLE: nacini 3T (kroz tri tacke) i 2T (dve krajnje tacke precnika). */
const KRUG_NACIN = {
  '3P': { upiti: ['Prva tačka na krugu', 'Druga tačka na krugu', 'Treća tačka na krugu'], krug: (t) => (t.length === 3 ? GEOM.krugKrozTriTacke(...t) : null) },
  '2P': {
    upiti: ['Prva krajnja tačka prečnika', 'Druga krajnja tačka prečnika'],
    krug: ([a, b]) => ({ center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, r: Math.hypot(b.x - a.x, b.y - a.y) / 2 }),
  },
};
/** Nov krug ili luk ulazi u crtez (jedan UNDO); objekat bez velicine ne ulazi i komanda ceka dalje. */
function napravi(n, c, izvor, opis, podaci) {
  c.snimak();
  const e = c.dodaj(n);
  if (!e) { c.S.undo.pop(); return c.poruka('Poluprečnik mora biti veći od nule.'); }
  c.posle(opis, { id: e.id, ...podaci(e), sloj: e.layer, pogled: e.pogled, izvor });
  return TIHO;
}
const napraviKrug = (center, r, c, izvor) => napravi({ type: 'CIRCLE', center, r }, c, izvor, 'krug', (e) => ({ centar: e.center, r: e.r }));
const napraviLuk = (luk, c, izvor) => napravi(luk, c, izvor, 'luk', (e) => ({ centar: e.center, r: e.r, od: e.startAngle, do: e.endAngle }));

/* FILLET i CHAMFER: klik na prvu pa na drugu liniju; tacka klika kaze koji deo linije ostaje.
 * Uspeh menja obe linije (zadrzavaju oznake) i dodaje luk ili rez; komanda se zavrsava.
 * Greska (paralelne, prevelik poluprecnik ili rez) ponistava izbor i komanda ceka novu prvu liniju. */
function biraUgao(k, p, c, racunaj, novKljuc, opis, podaci) {
  const e = c.najblizi(p);
  if (!e) return c.poruka('Nema objekta ispod kursora.');
  if (e.type !== 'LINE') return c.poruka(`${opis === 'zaobljenje' ? 'FILLET' : 'CHAMFER'} u studiju radi samo sa linijama${e.type === 'LWPOLYLINE' ? ': poliliniju prvo razloži (EXPLODE, X)' : ''}.`);
  if (!k.prva) { k.prva = e.id; k.pa = p; k.izbor = [e.id]; return undefined; }
  if (e.id === k.prva) return c.poruka('Izaberi drugu liniju.');
  const A = nadji(c.S, k.prva), pa = k.pa;
  k.prva = null; k.izbor = [];
  const r = racunaj(A, pa, e, p);
  if (r.greska) return c.poruka(r.greska);
  c.snimak();
  const izmene = new Map([[A.id, r.lineA], [e.id, r.lineB]]);
  c.S.ent = c.S.ent.map((x) => (izmene.has(x.id) ? zaokruziObjekat(izmene.get(x.id)) : x));
  // AutoCAD: luk/rez je na sloju linija ako dele sloj, inace na tekucem sloju
  const nov = r[novKljuc] && c.uCrtez(r[novKljuc], { pogled: A.pogled, layer: A.layer === e.layer ? A.layer : c.S.sloj });
  c.posle(opis, { linije: [A.id, e.id], ...podaci, id: nov ? nov.id : null });
  return TIHO;
}
/** CHAMFER > Duzine: prva duzina, pa druga (podrazumevano jednaka prvoj), kao CHAMFERA i CHAMFERB. */
function duzinaReza(k, v, c) {
  if (k.trazi === 'd1') { k.nova = v; k.trazi = 'd2'; return true; }
  k.d1 = k.nova; k.d2 = v; k.trazi = null; c.S.poslednjiRez = [k.d1, k.d2];
  return true;
}

/* Izbor objekata (prvi korak MOVE, COPY, MIRROR i ARRAY; ERASE bira i brise odmah), kao u AutoCAD-u:
 * klik na objekat ga bira; klik u prazno je prvi ugao prozora, sledeci klik suprotan ugao.
 * Prozor vucen sleva nadesno bira objekte koji su celi u njemu, zdesna nalevo i one koje sece.
 * Enter zavrsava izbor (Enter bez ijednog izabranog objekta zavrsava komandu). */
const IZBOR = ['Izaberi objekte ili ugao prozora (↵ kad završiš)', []];
const UPIT_OKVIRA = 'Suprotan ugao okvira: nadesno Window (samo celi objekti), nalevo Crossing (i presečeni)';
const UPIT_PROZORA = ['Suprotan ugao prozora', []];
/** Dugmad uz upit kad su objekti izabrani bez komande (F50). */
const OPCIJE_IZBORA = [['Briši', 'E'], ['Pomeri', 'M'], ['Kopiraj', 'CO'], ['Ogledalo', 'MI']];
/** Klik u izboru -> oznake izabranih objekata ([] dok prozor ceka suprotan ugao). */
function klikIzbora(k, p, c) {
  if (!k.prozor) {
    const e = c.najblizi(p);
    if (e) return [e.id];
    k.prozor = p;
    return [];
  }
  const a = k.prozor, presecanje = p.x < a.x;
  k.prozor = null;
  const ids = c.S.ent.filter((e) => dostupan(c.S, e) && DOC.uProzoru(e, a, p, presecanje)).map((e) => e.id);
  c.zapisi('prozor', { a, b: p, presecanje, ids });
  if (!ids.length) c.poruka(`${presecanje ? 'Presecanje' : 'Prozor'}: nijedan objekat.`);
  return ids;
}
function izaberi(k, p, c) {
  const ids = klikIzbora(k, p, c).filter((id) => !k.izbor.includes(id));
  k.izbor.push(...ids);
  if (ids.length && k.izbor.length > 1) c.poruka(`Izabrano objekata: ${k.izbor.length}.`);
}
function zavrsiIzbor(k) {
  if (!k.izbor.length) return false;
  k.izabrano = true; k.prozor = null;
  return true;
}
const izabrani = (k, ent) => ent.filter((e) => k.izbor.includes(e.id));
/** F87: objekat se bira samo kad mu je sloj ukljucen (On) i otkljucan (Lock off), kao u AutoCAD-u. */
const dostupan = (S, e) => SLJ.vidljiv(S, e.layer) && !SLJ.zakljucan(S, e.layer);
const uIzboru = (d, k) => !!(d && d.bira && !k.izabrano);
/** Duzi za crtanje objekata (beskonacni odseceni okvirom pogleda). */
const delovi = (ent, okvir) => ent.flatMap((e) => DOC.segmentiUOkviru(e, okvir));

/** Gumena linija MOVE i COPY: izabrani objekti pomereni od bazne tacke do kursora. */
function pregledPomaka(k, kur, ent, okvir) {
  if (!k.baza) return [];
  return delovi(CMD.moveEntities(izabrani(k, ent), kur.x - k.baza.x, kur.y - k.baza.y), okvir);
}

/* XLINE: smer posle opcije (duzina 1000 drzi pravac tacnim i posle zaokruzivanja na 1e-6 mm). */
const SMER_PRAVE = {
  H: { v: { x: 1000, y: 0 }, ime: 'Hor' }, HOR: { v: { x: 1000, y: 0 }, ime: 'Hor' },
  V: { v: { x: 0, y: 1000 }, ime: 'Ver' }, VER: { v: { x: 0, y: 1000 }, ime: 'Ver' },
  A: 'A', ANG: 'A', UG: 'A', UGAO: 'A',
};
/** Dve tacke prave: kroz prvu tacku i p, ili kroz p u zadatom smeru. */
const pravaKroz = (k, p) => (k.smer ? [p, { x: p.x + k.smer.x, y: p.y + k.smer.y }] : [k.p, p]);

/** MIRROR: slike izabranih objekata preko ose osa1-osa2 ulaze u crtez; izvorni se brisu ako je trazeno. */
function ogledaj(k, c, brisi) {
  const izvor = izabrani(k, c.S.ent);
  const smer = { x: k.osa2.x - k.osa1.x, y: k.osa2.y - k.osa1.y };
  c.snimak();
  const ids = CMD.mirrorEntities(izvor, k.osa1, smer).map((n, i) => c.uCrtez(n, izvor[i]).id);
  if (brisi) c.S.ent = c.S.ent.filter((e) => !k.izbor.includes(e.id));
  c.posle('ogledalo', { od: k.izbor.slice(), osa: [k.osa1, k.osa2], obrisano: brisi, ids });
  return KRAJ;
}

/* ARRAY: posle izbora i tipa komanda postavlja pitanja redom; preskace ona koja ne vaze
 * (razmak kolona kad je kolona 1). Podrazumevane vrednosti su AutoCAD-ove (4 x 3, 6 elemenata, 360°). */
const MAX_NIZ = 400;
const TIP_NIZA = { R: 'R', RECTANGULAR: 'R', PRAVOUGAONI: 'R', P: 'PO', PO: 'PO', POLAR: 'PO', POLARNI: 'PO' };   // P: kljucna rec iz upita AutoCAD-a [Rectangular/Polar] (F51)
const ceo = (min) => (v) => (!Number.isInteger(v) || v < min ? `mora biti ceo broj, najmanje ${min}.` : null);
const nijeNula = (v) => (v === 0 ? 'ne sme biti 0.' : null);
const PITANJA_NIZA = {
  R: [
    { kljuc: 'kol', upit: 'Broj kolona', pod: 4, provera: ceo(1) },
    {
      kljuc: 'red', upit: 'Broj redova', pod: 3,
      provera: (v, k) => ceo(1)(v) || (v * k.kol < 2 ? 'niz mora imati bar 2 elementa.' : v * k.kol > MAX_NIZ ? `najviše ${MAX_NIZ} elemenata.` : null),
    },
    { kljuc: 'dk', upit: 'Razmak kolona', provera: nijeNula, vazi: (k) => k.kol > 1 },
    { kljuc: 'dr', upit: 'Razmak redova', provera: nijeNula, vazi: (k) => k.red > 1 },
  ],
  PO: [
    { kljuc: 'centar', upit: 'Centar niza', tacka: true },
    { kljuc: 'n', upit: 'Broj elemenata', pod: 6, provera: (v) => ceo(2)(v) || (v > MAX_NIZ ? `najviše ${MAX_NIZ} elemenata.` : null) },
    { kljuc: 'ug', upit: 'Ugao popunjavanja', pod: 360, provera: (v) => nijeNula(v) || (Math.abs(v) > 360 ? 'najviše 360°.' : null) },
  ],
};
const pitanjeNiza = (k) => PITANJA_NIZA[k.tip].find((q) => k[q.kljuc] == null && (!q.vazi || q.vazi(k)));

/** Upisuje odgovor; kad vise nema pitanja, pravi niz (KRAJ), inace true (komanda ceka sledece pitanje). */
function odgovorNiza(k, q, v, c) {
  k[q.kljuc] = v;
  if (pitanjeNiza(k)) return true;
  const izvor = izabrani(k, c.S.ent);
  let nove;
  if (k.tip === 'R') {
    nove = CMD.arrayRect(izvor, k.kol, k.red, k.dk || 0, k.dr || 0);
  } else {
    // AutoCAD: pun krug deli 360° na n jednakih koraka; deo kruga stavlja prvi i poslednji element na krajeve ugla.
    const ug = (k.ug * Math.PI) / 180;
    nove = CMD.arrayPolar(izvor, k.centar, k.n, Math.abs(k.ug) === 360 ? ug : (ug * k.n) / (k.n - 1));
  }
  c.snimak();
  // prvi blok niza je sam izvor (pomak 0, ugao 0) — on vec postoji u crtezu
  const ids = nove.slice(izvor.length).map((n, i) => c.uCrtez(n, izvor[i % izvor.length]).id);
  const podaci = k.tip === 'R' ? { kol: k.kol, red: k.red, dk: k.dk || 0, dr: k.dr || 0 } : { centar: k.centar, n: k.n, ug: k.ug };
  c.posle('niz', { od: k.izbor.slice(), tip: k.tip, ...podaci, ids });
  return KRAJ;
}

/** Alijas -> puno ime, izvedeno iz tabele (jedini spisak komandi). */
const ALIJASI = Object.freeze(Object.fromEntries(Object.entries(KOMANDE).flatMap(([ime, d]) => [[ime, ime], ...d.alijasi.map((a) => [a, ime])])));

/** "l", "_rec", ".tr" -> puno ime komande ili null. */
function komanda(tekst) {
  const k = String(tekst || '').trim().toUpperCase().replace(/^[_.-]+/, '');
  return ALIJASI[k] || null;
}

/**
 * Motor komandi nad stanjem studija.
 * S: { ent, undo, nextId, sloj, pogled, kursor, ortho, kom, poslednjaKom, poslednjiOffset, poslednjiRadijus, poslednjiRez }
 */
function motor(S, spolja) {
  /**
   * Snimak za U i REDO: objekti i brojac oznaka. F91: snimak koji je pravila izmena slojeva (brisanje sloja, kopiranje sa
   * novim slojem) nosi i definicije slojeva i tekuci sloj; samo takav snimak ih vraca, pa U posle obicnog crtanja ne
   * dira slojeve (On/Off, Lock i boje se ne vracaju unazad).
   */
  const snimi = (sa) => JSON.stringify({ ent: S.ent, nextId: S.nextId, ...(sa ? { slojevi: S.slojevi || SLJ.prazno(), sloj: S.sloj } : {}) });
  const vratiSnimak = (d) => {
    S.ent = d.ent; S.nextId = d.nextId;
    if (d.slojevi) { S.slojevi = SLJ.procitaj(d.slojevi); if (d.sloj) S.sloj = d.sloj; }
  };
  /** F85: stanje pre U ide na REDO stek (Ctrl+Y ga vraca). */
  const uRedo = (sa) => (S.redo || (S.redo = [])).push(snimi(sa));
  const c = {
    S,
    zapisi: spolja.zapisi,
    poruka: spolja.poruka,
    zum: spolja.zum,
    slojevi: spolja.slojevi,   // F87: Layer Manager (dijalog u Studiju)
    novId: () => 'S' + (S.nextId++),
    slojeviPromenjeni: () => { if (spolja.slojeviPromenjeni) spolja.slojeviPromenjeni(); },
    /**
     * F91: brisanje sopstvenog sloja (Layer Properties > Delete) ili sloja sa objektima (LAYDEL, saObjektima): jedan
     * snimak za U sa slojevima. Vraca { ok, ids } ili { greska, kod } (SLJ.proveriBrisanje), bez izmene kad je greska.
     */
    obrisiSloj(ime, saObjektima) {
      const p = SLJ.proveriBrisanje(S, ime, S.ent, { saObjektima });
      if (!p.ok) return p;
      c.snimak(true);
      SLJ.obrisi(S, ime, S.ent, { saObjektima });
      if (p.ids.length) { const skup = new Set(p.ids); S.ent = S.ent.filter((e) => !skup.has(e.id)); S.izbor = (S.izbor || []).filter((id) => !skup.has(id)); }
      c.zabelezi('sloj-obrisan', { ime, objekata: p.ids.length });
      return p;
    },
    snimak(sa) {
      S.undo.push(snimi(sa));
      if (S.undo.length > 200) S.undo.shift();
      S.redo = [];   // F85: nova izmena: ponisteno se vise ne vraca (kao REDO u AutoCAD-u)
    },
    ponisti() {
      if (!S.undo.length) return spolja.poruka('Nema šta da se poništi.');
      const d = JSON.parse(S.undo.pop()); uRedo(!!d.slojevi); vratiSnimak(d);
      if (d.slojevi && spolja.slojeviPromenjeni) spolja.slojeviPromenjeni();
      S.izbor = (S.izbor || []).filter((id) => nadji(S, id));
      spolja.sacuvaj(); spolja.zapisi('undo', { n: S.ent.length }); spolja.poruka('Poništeno. REDO (↷, Ctrl+Y) vraća.');
      return undefined;
    },
    ponovi() {
      if (!S.redo || !S.redo.length) return spolja.poruka('Nema šta da se vrati (REDO).');
      const d = JSON.parse(S.redo.pop());
      S.undo.push(snimi(!!d.slojevi)); vratiSnimak(d);
      if (d.slojevi && spolja.slojeviPromenjeni) spolja.slojeviPromenjeni();
      S.izbor = (S.izbor || []).filter((id) => nadji(S, id));
      spolja.sacuvaj(); spolja.zapisi('redo', { n: S.ent.length }); spolja.poruka('Vraćeno (REDO).');
      return undefined;
    },
    posle(opis, podaci) { spolja.sacuvaj(); spolja.zapisi(opis, podaci); },
    /** F87: izmena stanja crteza bez snimka za U (tip linije sloja, LTSCALE): cuva crtez i pise dnevnik. */
    zabelezi(opis, podaci) { spolja.sacuvaj(); spolja.zapisi(opis, podaci); },
    /** Nov objekat (LINE, XLINE, CIRCLE, ARC) na tekucem sloju i pogledu; objekat bez velicine se odbija (null). */
    dodaj(n) {
      const z = zaokruziObjekat(n);
      if (!imaVelicinu(z)) return null;
      const e = { id: c.novId(), ...z, layer: S.sloj, pogled: S.pogled };
      S.ent.push(e);
      return e;
    },
    dodajLiniju: (a, b) => c.dodaj({ type: 'LINE', p1: a, p2: b }),
    /** Nov objekat iz jezgra (OFFSET, TRIM) ulazi u crtez sa sopstvenom oznakom, slojem i pogledom uzora. */
    uCrtez(n, uzor) {
      const e = zaokruziObjekat({ ...n, id: c.novId(), pogled: uzor.pogled, layer: uzor.layer });
      S.ent.push(e);
      return e;
    },
    najblizi(p) {
      const tol = spolja.tolerancija();
      let best = null, bd = tol;
      for (const e of S.ent) {
        if (!dostupan(S, e)) continue;   // F87: iskljucen ili zakljucan sloj
        const q = DOC.closestPointOn(e, p);
        if (!q) continue;
        let d = Math.hypot(q.x - p.x, q.y - p.y);
        if (e.type === 'HATCH' && d < 1e-12) d = tol * 0.99;   // klik unutar srafure: linija u toleranciji ima prednost
        if (d < bd) { bd = d; best = e; }
      }
      return best;
    },
  };

  const def = () => (S.kom ? KOMANDE[S.kom.ime] : null);

  // ---- F50: izbor bez komande (kao PICKFIRST u AutoCAD-u): prvo objekti, pa komanda, sloj ili Delete
  S.izbor = S.izbor || []; S.prozorIzbora = S.prozorIzbora || null;
  /** Izbor bez objekata koji vise ne postoje (UNDO, brisanje). */
  const zivIzbor = () => { S.izbor = (S.izbor || []).filter((id) => nadji(S, id)); return S.izbor; };
  const ocistiIzbor = () => { S.izbor = []; S.prozorIzbora = null; };

  /**
   * Klik bez komande: na objekat ga bira; u prazno je prvi ugao okvira, sledeci klik suprotan ugao
   * (nadesno Window: samo celi objekti; nalevo Crossing: i preseceni). opcije.ukloni (Shift): skida iz izbora;
   * opcije.prebaci (dodir): klik na vec izabran objekat ga skida. Vraca oznake koje je klik zahvatio.
   */
  function izborKlik(p, opcije) {
    if (S.kom) return [];
    const o = opcije || {}, drzac = { prozor: S.prozorIzbora };
    const ids = klikIzbora(drzac, U.zaokruzi(p), c);
    S.prozorIzbora = drzac.prozor;
    if (!ids.length) return ids;
    zivIzbor();
    const jedan = ids.length === 1 && S.izbor.includes(ids[0]);
    if (o.ukloni || (o.prebaci && jedan)) S.izbor = S.izbor.filter((id) => !ids.includes(id));
    else S.izbor.push(...ids.filter((id) => !S.izbor.includes(id)));
    spolja.zapisi('izbor', { ids, ukupno: S.izbor.length, ...(o.ukloni || (o.prebaci && jedan) ? { skinuto: true } : {}) });
    return ids;
  }
  /** Da li bi klik sada birao objekte (bez komande, u koraku izbora komande, ili u ERASE). */
  const biraSada = () => !S.kom || uIzboru(def(), S.kom) || S.kom.ime === 'ERASE';
  /** Prevlacenje misem: prvi ugao okvira je mesto gde je taster pritisnut. Vraca false kad se sada ne bira ili okvir vec ceka. */
  function pocniProzor(a) {
    if (!biraSada()) return false;
    const p = U.zaokruzi(a);
    if (S.kom) { if (S.kom.prozor) return false; S.kom.prozor = p; return true; }
    if (S.prozorIzbora) return false;
    S.prozorIzbora = p;
    return true;
  }
  /** Izabrani objekti prelaze na sloj ili u pogled (kao izbor sloja u listi dok su objekti izabrani). Kote i tekst ostaju na svom sloju. */
  function dodeli(sta) {
    const ids = new Set(zivIzbor());
    const meta = S.ent.filter((e) => ids.has(e.id) && (sta.pogled || (e.type !== 'DIMENSION' && e.type !== 'TEXT' && e.type !== 'HATCH')));
    if (!meta.length) return 0;
    const skup = new Set(meta.map((e) => e.id));
    c.snimak();
    S.ent = S.ent.map((e) => (skup.has(e.id) ? { ...e, ...(sta.sloj ? { layer: sta.sloj } : {}), ...(sta.pogled ? { pogled: sta.pogled } : {}) } : e));
    c.posle(sta.sloj ? 'sloj-objekata' : 'pogled-objekata', { ids: [...skup], ...(sta.sloj ? { sloj: sta.sloj } : {}), ...(sta.pogled ? { pogled: sta.pogled } : {}) });
    ocistiIzbor();
    return skup.size;
  }

  function prekini(tiho) {
    if (S.kom && !tiho) spolja.poruka(`${S.kom.ime} završen.`);
    if (!S.kom) ocistiIzbor();   // Esc bez komande skida izbor
    S.kom = null;
  }
  function zavrsi(r) { if (r === KRAJ || r === TIHO) prekini(r === TIHO); }

  function pokreni(ime) {
    const d = KOMANDE[ime];
    if (!d) return spolja.poruka(`Nepoznata komanda: ${ime}`);
    if (d.odmah) return d.odmah(c);
    const unapred = S.kom ? [] : zivIzbor().slice();   // objekti izabrani pre komande
    prekini(true);
    ocistiIzbor();
    S.kom = { ime, izbor: [], broj: 0, tacke: [] };
    if (d.pocetak) d.pocetak(S.kom, S);
    S.poslednjaKom = ime;
    spolja.zapisi('komanda', { k: ime, ...(unapred.length && (d.bira || ime === 'ERASE') ? { izabrano: unapred.length } : {}) });
    if (unapred.length && ime === 'ERASE') {   // kao u AutoCAD-u: izabrano pa E ili Delete brise odmah
      c.snimak();
      S.ent = S.ent.filter((x) => !unapred.includes(x.id));
      c.posle('brisanje', unapred.length === 1 ? { id: unapred[0] } : { ids: unapred });
      S.kom = null;
      spolja.poruka(`Obrisano objekata: ${unapred.length}.`);
    } else if (unapred.length && d.bira) {
      S.kom.izbor = unapred; S.kom.izabrano = true;
      if (d.posleIzbora) zavrsi(d.posleIzbora(S.kom, c));   // F87: EXPLODE radi odmah posle izbora
    }
    return undefined;
  }

  /** Tacka iz klika/dodira ili otkucana — jedini ulaz za sve komande. */
  function tacka(p, izvor) {
    const d = def();
    if (!d || !d.tacka) return;
    const luk = p && p._luk;
    p = U.zaokruzi(p);
    if (luk) p._luk = luk;
    if (uIzboru(d, S.kom)) { izaberi(S.kom, p, c); return; }
    zavrsi(d.tacka(S.kom, p, c, izvor));
  }

  /** Enter / otkucan tekst iz komandne linije. */
  function predaj(tekst) {
    const t = String(tekst || '').trim();
    const k = S.kom, d = def();
    if (!t) {   // Enter: zavrsi korak ili ponovi poslednju komandu
      if (!k) { if (S.poslednjaKom) pokreni(S.poslednjaKom); return; }
      if (uIzboru(d, k)) {
        if (zavrsiIzbor(k)) { if (d.posleIzbora) zavrsi(d.posleIzbora(k, c)); return; }   // F87: EXPLODE posle izbora
      } else if (d.enter && d.enter(k, c)) return;
      prekini();
      return;
    }
    spolja.zapisi('unos', { tekst: t, k: k ? k.ime : null });
    if (!k) {
      const ime = komanda(t);
      if (!ime) { spolja.poruka(`Nepoznata komanda: ${t}`); return; }
      pokreni(ime);
      return;
    }
    const r = d.tekst && !uIzboru(d, k) ? d.tekst(k, t.toUpperCase(), c, t) : undefined;   // u izboru tekst je tacka; TEXT dobija i otkucano kako jeste
    if (r !== undefined) { zavrsi(r); return; }
    const p = U.tacka(t, { poslednja: oslonac(), kursor: S.kursor, ortho: S.ortho });
    if (p) { tacka(p, 'unos'); return; }
    const ime = komanda(t);
    if (ime) { pokreni(ime); return; }
    spolja.poruka(`Ne razumem „${t}“. Primeri: 10,20 · @30,0 · @25<90 · 40`);
  }

  const oslonac = () => { const d = def(); return (d && d.oslonac && d.oslonac(S.kom)) || null; };

  /** Prozor izbora koji se vuce do kursora: { a, b, presecanje } ili null (u komandi ili bez nje). */
  const prozor = (kursor) => {
    const a = S.kom ? S.kom.prozor : S.prozorIzbora;
    return a ? { a, b: kursor, presecanje: kursor.x < a.x } : null;
  };

  return {
    pokreni, tacka, predaj, prekini,
    ponisti: c.ponisti, ponovi: c.ponovi, snimak: c.snimak, posle: c.posle,
    izborKlik, biraSada, pocniProzor, dodeli, najblizi: c.najblizi, obrisiSloj: c.obrisiSloj,
    /**
     * F92: Ctrl+C (COPYCLIP) bez komande: zapis ostave za izabrane objekte (PODL.zapisOstave) ili null kad nista nije
     * izabrano. Crtez se ne menja; upis u skladiste radi pozivalac.
     */
    uOstavu() {
      if (S.kom) return null;
      const ids = zivIzbor();
      if (!ids.length) return null;
      const d = PODL.zapisOstave(S, ids);
      spolja.zapisi('ostava-kopija', { n: d.ent.length });
      return d;
    },
    /**
     * F92: Ctrl+V: objekti iz ostave (PODL.citajOstavu) ulaze u crtez kao kopije na iste koordinate (kao Paste to Original
     * Coordinates), sa novim oznakama; sopstveni sloj koji ne postoji se pravi. Jedan U vraca sve (i slojeve). U ravnoj
     * vezbi sve ide u pogled nacrt, inace kopija zadrzava pogled iz kog je kopirana. Vraca broj ubacenih objekata.
     */
    izOstave(d) {
      if (!d || !d.ent || !d.ent.length) { spolja.poruka('Ostava je prazna: u drugom prozoru izaberi objekte i pritisni Ctrl+C.'); return 0; }
      if (S.kom) prekini();
      c.snimak(true);
      const r = PODL.kopiraj(S, d.ent, d.slojevi, c.novId);
      if (!(S.v && S.v.ravna)) r.ent.forEach((e, i) => { e.pogled = d.ent[i].pogled || S.pogled || 'nacrt'; });
      S.ent.push(...r.ent);
      S.izbor = r.ent.map((e) => e.id);
      c.zabelezi('ostava-ubaci', { od: d.od, n: r.ent.length, ids: S.izbor.slice(), noviSlojevi: r.noviSlojevi });
      if (r.noviSlojevi.length) c.slojeviPromenjeni();
      spolja.poruka(`Ubačeno objekata: ${r.ent.length}${d.od ? ' iz ' + d.od : ''}, na iste koordinate. Izabrani su: pomeri ih sa M ili poništi sa U.${d.od && d.od !== S.vezba ? ' Crtež ' + d.od + ' se ne menja.' : ''}`);
      return r.ent.length;
    },
    /** Oznake objekata koje bi okvir do kursora sada izabrao (zivo isticanje dok se okvir vuce). */
    uProzoruSada(kursor) {
      const pr = prozor(kursor);
      return pr ? S.ent.filter((e) => dostupan(S, e) && DOC.uProzoru(e, pr.a, pr.b, pr.presecanje)).map((e) => e.id) : [];
    },
    /** [tekst upita, opcije] za trenutno stanje. */
    upit() {
      const k = S.kom, d = def();
      if (!k && S.prozorIzbora) return [UPIT_OKVIRA, []];
      if (!k && zivIzbor().length) return [`Izabrano: ${S.izbor.length} · komanda, sloj, Delete ili Esc`, OPCIJE_IZBORA];
      if (!k) return ['Komanda', []];
      if (uIzboru(d, k)) return k.prozor ? UPIT_PROZORA : IZBOR;
      return d.upit(k);
    },
    oslonac,
    /** Opis mera koje korak prima (studio/mere.js) ili null: polja dinamickog unosa na platnu. */
    mere: () => { const d = def(); return d && d.mere && S.kom && !uIzboru(d, S.kom) ? d.mere(S.kom) : null; },
    /** Oslonac za ORTHO (pravougaonik ga nema). */
    orthoOd: () => { const d = def(); return d && d.ortho ? oslonac() : null; },
    /** Duzi gumene linije za kursor (okvir pogleda odseca beskonacne prave). */
    pregled: (kursor, okvir) => { const d = def(); return d && d.pregled && !uIzboru(d, S.kom) ? d.pregled(S.kom, kursor, S.ent, okvir) : []; },
    prozor,
  };
}

module.exports = { STIL_KOTE, dostupan, KOMANDE, ALIJASI, KRAJ, TIHO, SLOJ_KOTA, SLOJ_OSA, SLOJ_TEKSTA, SLOJ_SRAFURE, VISINA_TEKSTA, VISINE_TEKSTA, razmeraNapomena, RAZMAK_REDOVA, OFFSET_RASTOJANJA, komanda, motor };

};
  defs["studio/jezik.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / studio / jezik.js — F51: prekidac jezika interfejsa SR / SR+EN / EN (bez DOM-a, testira se u Node-u).
 *
 * AutoCAD nema srpsko izdanje: studenti na casu i na ispitu rade u engleskom AutoCAD-u 2025. Zato se prevodi samo
 * povrsina interfejsa koju vide i u AutoCAD-u: dugmad alata, slojevi, pogledi, upiti komandne linije i opcije upita.
 * Objasnjenja (panel Zadatak, Proveri, poruke, lekcije, uputstvo) ostaju na srpskom.
 *
 * Izvori engleskog teksta:
 *   - upiti: AutoCAD 2025 accoreconsole V.72.0.0, /l en-US, acadiso.dwt, izmereno 2026-12-08
 *     (tests/acad2025/upiti_2025.txt). Upit Studija je pocetak AutoCAD-ovog upita, a u [ ] su samo opcije koje
 *     Studio ume; opcije koje Studio nema (Ttr, Bisect, Mtext ...) su izostavljene, da student ne kuca ono sto ne radi.
 *   - nazivi alata: acad.cuix AutoCAD-a 2025 (MenuGroup.cui, ime makroa), za kote natpis sa trake Annotate
 *     (tests/acad2025/cuix_imena_2025.json).
 *   - pogledi: opcije -VIEW > Orthographic (Top/Front/Left), izmereno u istom jezgru.
 *   - slojevi: imena slojeva u AutoCAD-u bira korisnik; Hidden i Center prate imena tipova linija HIDDEN i CENTER
 *     iz acadiso.lin, Visible je opisno ime za punu liniju (Continuous).
 */

const JEZICI = Object.freeze(['sr', 'sren', 'en']);
const PODRAZUMEVANI = 'sren';
const KLJUC = 'cadlab.jezik';
const NATPISI_JEZIKA = Object.freeze({ sr: 'SR', sren: 'SR+EN', en: 'EN' });
const OPIS_JEZIKA = Object.freeze({
  sr: 'Interfejs na srpskom',
  sren: 'Engleski kao u AutoCAD-u, srpski ispod (za učenje)',
  en: 'Samo engleski, kao u AutoCAD-u 2025',
});

const jezik = (j) => (JEZICI.includes(j) ? j : PODRAZUMEVANI);

/** Dugmad alata: naziv u AutoCAD-u 2025 (acad.cuix) i ono sto se kuca (ispod srpskog natpisa u SR+EN). */
const ALATI = Object.freeze({
  LINE: ['Line', 'LINE'],
  PLINE: ['Polyline', 'PLINE'],
  XLINE: ['Construction Line', 'XLINE'],
  RECTANG: ['Rectangle', 'RECTANG'],
  CIRCLE: ['Circle', 'CIRCLE'],
  ARC: ['Arc', 'ARC'],
  CENTERMARK: ['Center Mark', 'CENTERMARK'],
  CENTERLINE: ['Centerline', 'CENTERLINE'],
  OFFSET: ['Offset', 'OFFSET'],
  TRIM: ['Trim', 'TRIM'],
  FILLET: ['Fillet', 'FILLET'],
  CHAMFER: ['Chamfer', 'CHAMFER'],
  DIMLINEAR: ['Linear', 'DIMLINEAR'],
  DIMALIGNED: ['Aligned', 'DIMALIGNED'],
  DIMDIAMETER: ['Diameter', 'DIMDIAMETER'],
  DIMRADIUS: ['Radius', 'DIMRADIUS'],
  TEXT: ['Single Line Text', 'TEXT'],
  HATCH: ['Hatch', 'HATCH'],
  ERASE: ['Erase', 'ERASE'],
  EXPLODE: ['Explode', 'EXPLODE'],
  MOVE: ['Move', 'MOVE'],
  COPY: ['Copy', 'COPY'],
  MIRROR: ['Mirror', 'MIRROR'],
  ARRAY: ['Array', 'ARRAY'],
  UNDO: ['Undo', 'U'],
  REDO: ['Redo', 'REDO'],
  ZOOM: ['Zoom Extents', 'ZOOM E'],
});
/** Dugmad koja ostaju ista u svim polozajima (znak, ne rec). */
const BEZ_PREVODA = Object.freeze(['ENTER', 'ESC']);

// Kratka nastavna pomoć ostaje na srpskom u sva tri prikaza trake.
const OPISI_ALATA = Object.freeze({
  UNDO: 'Poništava poslednju izmenu crteža.',
  REDO: 'Vraća ono što je U poništio (Ctrl+Y), dok ne nacrtaš nešto novo.',
  ZOOM: 'Prilagođava prikaz tako da ceo crtež stane u prozor.',
  ENTER: 'Potvrđuje unos ili završava trenutni korak.',
  ESC: 'Prekida aktivnu komandu.',
  LINE: 'Crta prave duži između tačaka koje redom izabereš.',
  PLINE: 'Crta poliliniju: više stranica koje su jedan objekat, otvorena ili zatvorena.',
  EXPLODE: 'Razlaže poliliniju na zasebne linije, da bi se svaka menjala posebno.',
  DIMALIGNED: 'Kotira stvarnu dužinu kose ivice, sa kotnom linijom paralelnom ivici.',
  CIRCLE: 'Crta krug kada odrediš centar i poluprečnik.',
  ARC: 'Crta kružni luk kroz tri izabrane tačke.',
  RECTANG: 'Crta pravougaonik iz dva suprotna ugla.',
  HATCH: 'Šrafira ili popunjava zatvorenu površinu.',
  XLINE: 'Crta beskonačnu pomoćnu pravu za poravnanje delova crteža.',
  MOVE: 'Pomera izabrane objekte na novo mesto.',
  COPY: 'Pravi kopiju izabranih objekata i ostavlja originale na mestu.',
  MIRROR: 'Preslikava izabrane objekte kao u ogledalu preko ose koju zadaš.',
  TRIM: 'Uklanja deo linije koji prelazi preko izabrane granice.',
  FILLET: 'Spaja dve linije zaobljenim uglom zadatog poluprečnika.',
  CHAMFER: 'Spaja dve linije kosom ivicom umesto oštrog ugla.',
  ARRAY: 'Raspoređuje više kopija objekta po pravilnom obrascu.',
  ERASE: 'Briše izabrane objekte sa crteža.',
  OFFSET: 'Pravi paralelnu kopiju linije na zadatom rastojanju, recimo za drugu ivicu zida.',
  TEXT: 'Dodaje tekst na izabrano mesto na crtežu.',
  DIMLINEAR: 'Upisuje horizontalno ili vertikalno rastojanje između dve tačke.',
  DIMRADIUS: 'Obeležava poluprečnik kruga ili luka slovom R i merom.',
  DIMDIAMETER: 'Obeležava prečnik kruga ili luka znakom Ø i merom.',
  CENTERMARK: 'Obeležava centar kruga ili luka ukrštenim osama.',
  CENTERLINE: 'Crta osu tačno na sredini između dve paralelne ivice.',
});

// F80: oblačić i za ostale opcije Studija (dugo držanje na telefonu, miš na računaru): [naslov, objašnjenje].
// Ključ je id dugmeta, 'prek:<ime>' za prekidač ili 'tab:<panel>' za jezičak. Dugme bez ključa koristi svoj opis (title).
const OPISI_UI = Object.freeze({
  btnMeni: ['Meni', 'Indeks, Zadatak 1, jezik, uputstva, štampa i prijava.'],
  mobiIndeks: ['Indeks', 'Tvoj broj indeksa. Od njega zavise mere zadatka i pod njim se čuva crtež. Dodir otvara meni da ga upišeš.'],
  btnZadatak: ['Zadatak', 'Otvara ili sklapa panel sa crtežom zadatka, koracima i opisom vežbe.'],
  btnProveri: ['Proveri', 'Poredi tvoj crtež sa zadatkom i označava šta nedostaje ili nije tačno.'],
  btnDnevnik: ['Predaja', 'Šalje crtež profesoru. Za Zadatak 1 ovde šalješ i fajl iz svog CAD-a.'],
  btnTastatura: ['Tastatura', 'Otvara komandnu liniju za kucanje komandi i koordinata, npr. L, 10,20 ili @30,0.'],
  btnPuno: ['Celo platno', 'Sklanja zaglavlje i jezičke, pa platno zauzima skoro ceo ekran. Ponovni dodir vraća sve.'],
  'prek:osnap': ['OSNAP (F3)', 'Kursor se lepi za krajeve, sredine i preseke linija, pa tačka pada tačno na mesto.'],
  'prek:ortho': ['ORTHO (F8)', 'Linije idu samo vodoravno ili uspravno.'],
  'prek:grid': ['GRID', 'Prikazuje mrežu tačaka na platnu, kao pomoć za orijentaciju.'],
  'prek:dyn': ['DYN (F12)', 'Polja za mere na platnu dok crtaš: upiši dužinu, pa izaberi smer ili ugao.'],
  'tab:crtanje': ['Draw · Crtanje', 'Linija, krug, luk, pravougaonik, šrafura i pomoćna prava.'],
  'tab:izmena': ['Modify · Izmena', 'Pomeri, kopiraj, ogledalo, trim, zaobli, zakosi, niz, briši i offset.'],
  'tab:napomene': ['Annotation · Napomene', 'Tekst i kote: linearna, poluprečnik i prečnik.'],
  'tab:ose': ['Centerlines · Osne linije', 'Oznaka centra kruga i osa između dve paralelne ivice.'],
  'tab:slojevi': ['Layers · Slojevi', 'Sloj na kome crtaš: vidljive ivice, nevidljive ivice, ose ili tvoj sloj (Layer Properties, LA).'],
  btnSlojevi: ['Layer Properties · Svojstva lejera (LA)', 'Lista slojeva kao u AutoCAD-u: nov sloj, brisanje sloja, boja, tip linije, debljina, uključi, zaključaj, LTSCALE.'],
  tekuciSloj: ['Tekući sloj', 'Sloj na koji ide novo crtanje. Dok su objekti izabrani, izbor ih prebacuje na taj sloj.'],
  btnAlati: ['Alati: Učenje ili Svi', 'Učenje: na traci su samo komande uvedene do ove vežbe, nove su označene. Svi: cela traka. Kucati se može svaka komanda.'],
  trakaAlati: ['Učenje ili Svi alati', 'Učenje: na traci su samo komande uvedene do ove vežbe, nove imaju žutu tačku. Svi: cela traka. Kucati se može svaka komanda.'],
  trakaDril: ['Trening komandi', 'Vežba kucanja: piše se radnja, a ti kucaš komandu ili alijas (L, PL, REC, O, TR...).'],
  btnDril: ['Trening komandi', 'Vežba kucanja: piše se radnja, a ti kucaš komandu ili alijas (L, PL, REC, O, TR...).'],
  btnProjekti: ['Crteži i fajlovi', 'Otvara spisak crteža, izbor jedinice (mm/cm), čuvanje .cadlab.json i otvaranje .dxf fajla.'],
  btnSnapPodes: ['Podešavanje hvatanja', 'Bira kojih 8 OSNAP modova radi (uključujući PER, TAN i NEA), jednokratni snap i korak mreže.'],
  'prek:gridSnap': ['SNAP (F9)', 'Lepi slobodne tačke na izabrani korak mreže (1–100) dok MREŽA može ostati nezavisno uključena ili isključena.'],
  btnBeleska: ['Beleška na crtežu', 'Dodirni mesto ili objekat na crtežu da ostaviš žutu belešku (Feedback iglu).'],
  btnFb: ['Feedback paket', 'Pregled svih beleški na crtežu, slanje Svemiru ili preuzimanje .json paketa.'],
  btnFbPrikazi: ['Prikaz beleški', 'Uključuje ili skriva dugmad žutih beleški kad želiš sasvim čist CAD alat.'],
  btnUcenje: ['Studentske vežbe', 'Prelaz na vežbe tehničkog crtanja V01–V22, zadatke i predaju profesoru.'],
});

const SLOJEVI = Object.freeze({ VIDLJIVE: 'Visible', NEVIDLJIVE: 'Hidden', OSE: 'Center' });
const POGLEDI = Object.freeze({ nacrt: 'Front', tlocrt: 'Top', bokocrt: 'Left' });
/**
 * F69: paneli trake, kao kartica Home u AutoCAD-u 2025 (acad.cuix, RibbonRoot.cui: ID_TabHome = Draw, Modify,
 * Annotation, Layers; Center Mark i Centerline su na kartici Annotate, panel Centerlines). Redosled alata u panelu je
 * redosled iz acad.cuix (bez alata koje Studio nema). Dokaz: tests/acad2025/traka_2025.json.
 */
const PANELI = Object.freeze({
  crtanje: Object.freeze({ en: 'Draw', kartica: 'Home', alati: ['LINE', 'PLINE', 'CIRCLE', 'ARC', 'RECTANG', 'HATCH', 'XLINE'] }),
  izmena: Object.freeze({ en: 'Modify', kartica: 'Home', alati: ['MOVE', 'COPY', 'MIRROR', 'TRIM', 'FILLET', 'CHAMFER', 'ARRAY', 'ERASE', 'EXPLODE', 'OFFSET'] }),
  napomene: Object.freeze({ en: 'Annotation', kartica: 'Home', alati: ['TEXT', 'DIMLINEAR', 'DIMALIGNED', 'DIMRADIUS', 'DIMDIAMETER'] }),
  ose: Object.freeze({ en: 'Centerlines', kartica: 'Annotate', alati: ['CENTERMARK', 'CENTERLINE'] }),
  slojevi: Object.freeze({ en: 'Layers', kartica: 'Home', slojevi: ['VIDLJIVE', 'NEVIDLJIVE', 'OSE'] }),
});
/** Dugmad van panela (uz komandnu liniju): Undo je u AutoCAD-u na traci za brz pristup, ostalo su tasteri. */
const UPRAVLJANJE = Object.freeze(['UNDO', 'REDO', 'ZOOM', 'ENTER', 'ESC']);
/** Panel u kome je alat (data-k) ili null. */
const panelAlata = (k) => Object.keys(PANELI).find((p) => (PANELI[p].alati || []).includes(k)) || null;

/**
 * Opcije upita po komandi: vrednost Studija -> [natpis u AutoCAD-u, vrednost koja se salje].
 * Kljuc '' su opcije bez komande (objekti izabrani unapred).
 */
const OPCIJE = Object.freeze({
  LINE: { C: ['Close', 'C'], U: ['Undo', 'U'] },
  PLINE: { C: ['Close', 'C'], U: ['Undo', 'U'] },
  DIMALIGNED: { T: ['Text', 'T'] },
  CIRCLE: { '3P': ['3P', '3P'], '2P': ['2P', '2P'], D: ['Diameter', 'D'] },
  ARC: { C: ['Center', 'C'] },
  XLINE: { H: ['Hor', 'H'], V: ['Ver', 'V'], A: ['Ang', 'A'] },
  FILLET: { R: ['Radius', 'R'] },
  CHAMFER: { D: ['Distance', 'D'] },
  MIRROR: { D: ['Yes', 'Y'], N: ['No', 'N'] },
  ARRAY: { R: ['Rectangular', 'R'], PO: ['Polar', 'P'] },
  DIMLINEAR: { T: ['Text', 'T'], H: ['Horizontal', 'H'], V: ['Vertical', 'V'] },
  DIMDIAMETER: { T: ['Text', 'T'] },
  DIMRADIUS: { T: ['Text', 'T'] },
  ZOOM: { E: ['Extents', 'E'], V: ['Exercise', 'V'] },
  HATCH: { SOLID: ['Solid', 'SOLID'], ANSI31: ['ANSI31', 'ANSI31'], ANSI37: ['ANSI37', 'ANSI37'], S: ['Scale', 'S'], A: ['Angle', 'A'], O: ['Select objects', 'O'], P: ['Pick internal point', 'P'] },
  '': { E: ['Erase', 'E'], M: ['Move', 'M'], CO: ['Copy', 'CO'], MI: ['Mirror', 'MI'] },
});

/** Opcija sa recju (ne broj rastojanja i ne „↵ 10“) ulazi u [ ] upita. */
const jeRec = (natpis) => /[A-Za-z]/.test(natpis) && !/^↵/.test(natpis);

/**
 * Upiti: [regularni izraz nad srpskim upitom, (pogodak, z) -> engleski upit]. z(t) dodaje ' or [Opcije]' pre t
 * (t je podrazumevana vrednost '<...>' ili ''), a z.zag daje samo '[Opcije]'. Komanda je kljuc kad isti srpski upit
 * znaci razlicito u dve komande (Druga linija: FILLET „object", CHAMFER „line").
 */
const UPITI = [
  [/^Komanda$/, () => 'Command'],
  [/^Izabrano: \d+ · /, () => 'Command'],
  // LINE, RECTANG
  [/^Prva tačka$/, () => 'Specify first point'],
  [/^Sledeća tačka$/, (m, z) => 'Specify next point' + z('')],
  [/^Prvi ugao$/, () => 'Specify first corner point'],
  [/^Drugi ugao \(ili @širina,visina\)$/, () => 'Specify other corner point'],
  // izbor objekata
  [/^Izaberi objekat za brisanje ili ugao prozora \(↵ kraj\)$/, () => 'Select objects'],
  [/^Izaberi objekte ili ugao prozora \(↵ kad završiš\)$/, () => 'Select objects'],
  [/^Suprotan ugao (prozora|okvira)\b/, () => 'Specify opposite corner'],
  // OFFSET, TRIM
  [/^Rastojanje(?: <(.+)>)?$/, (m) => 'Specify offset distance' + (m[1] != null ? ` <${m[1]}>` : '')],
  [/^Izaberi objekat \(↵ kraj\)$/, () => 'Select object to offset <Exit>'],
  [/^Strana na koju se pomera$/, () => 'Specify point on side to offset'],
  [/^Klikni deo linije koji se odseca \(↵ kraj\)$/, () => 'Select object to trim'],
  // MOVE, COPY, MIRROR
  [/^Bazna tačka$/, () => 'Specify base point'],
  [/^Druga tačka$/, () => 'Specify second point'],
  [/^Druga tačka \(↵ kraj\)$/, () => 'Specify second point <Exit>'],
  [/^Prva tačka ose ogledanja$/, () => 'Specify first point of mirror line'],
  [/^Druga tačka ose ogledanja$/, () => 'Specify second point of mirror line'],
  [/^Obrisati izvorne objekte\? <Ne>$/, (m, z) => `Erase source objects? ${z.zag} <No>`],
  // ARRAY
  [/^Tip niza <Pravougaoni>$/, (m, z) => `Enter the type of array ${z.zag} <R>`],
  [/^Broj kolona(?: <(.+)>)?$/, (m) => 'Enter the number of columns' + (m[1] != null ? ` <${m[1]}>` : '')],
  [/^Broj redova(?: <(.+)>)?$/, (m) => 'Enter the number of rows' + (m[1] != null ? ` <${m[1]}>` : '')],
  [/^Razmak kolona$/, () => 'Specify the distance between columns'],
  [/^Razmak redova$/, () => 'Specify the distance between rows'],
  [/^Centar niza$/, () => 'Specify center point of array'],
  [/^Broj elemenata(?: <(.+)>)?$/, (m) => 'Enter number of items' + (m[1] != null ? ` <${m[1]}>` : '')],
  [/^Ugao popunjavanja(?: <(.+)>)?$/, (m) => 'Specify the angle to fill (+=ccw, -=cw)' + (m[1] != null ? ` <${m[1]}>` : '')],
  // XLINE
  [/^Tačka ili \[Hor\/Ver\/Ugao\]$/, (m, z) => 'Specify a point' + z('')],
  [/^Kroz tačku\b/, () => 'Specify through point'],
  [/^Ugao prave u stepenima$/, () => 'Enter angle of xline (0)'],
  // CIRCLE
  [/^Centar kruga ili \[3T\/2T\]$/, (m, z) => 'Specify center point for circle' + z('')],
  [/^Poluprečnik ili \[Prečnik\]$/, (m, z) => 'Specify radius of circle' + z('')],
  [/^Prečnik$/, () => 'Specify diameter of circle'],
  [/^Prva tačka na krugu$/, () => 'Specify first point on circle'],
  [/^Druga tačka na krugu$/, () => 'Specify second point on circle'],
  [/^Treća tačka na krugu$/, () => 'Specify third point on circle'],
  [/^Prva krajnja tačka prečnika$/, () => "Specify first end point of circle's diameter"],
  [/^Druga krajnja tačka prečnika$/, () => "Specify second end point of circle's diameter"],
  // ARC
  [/^Početna tačka luka ili \[Centar\]$/, (m, z) => 'Specify start point of arc' + z('')],
  [/^Druga tačka luka$/, () => 'Specify second point of arc'],
  [/^Krajnja tačka luka(?: \(luk ide suprotno kazaljci\))?$/, () => 'Specify end point of arc'],
  [/^Centar luka$/, () => 'Specify center point of arc'],
  [/^Početna tačka luka$/, () => 'Specify start point of arc'],
  // FILLET, CHAMFER
  [/^Poluprečnik zaobljenja <(.+)>$/, (m) => `Specify fillet radius <${m[1]}>`],
  [/^Prva linija ili \[Poluprečnik\] \(R = (.+)\)$/, (m, z) => `Select first object${z('')} (Radius = ${m[1]})`],
  [/^Prva dužina reza <(.+)>$/, (m) => `Specify first chamfer distance <${m[1]}>`],
  [/^Druga dužina reza <(.+)>$/, (m) => `Specify second chamfer distance <${m[1]}>`],
  [/^Prva linija ili \[Dužine\] \(D1 = (.+), D2 = (.+)\)$/, (m, z) => `Select first line${z('')} (Dist1 = ${m[1]}, Dist2 = ${m[2]})`],
  [/^Druga linija$/, (m, z, ime) => (ime === 'CHAMFER' ? 'Select second line' : 'Select second object')],
  // kote
  [/^Početak prve pomoćne linije\b/, () => 'Specify first extension line origin'],
  [/^Početak druge pomoćne linije$/, () => 'Specify second extension line origin'],
  [/^Tekst kote\b/, () => 'Enter dimension text'],
  [/^Položaj kotne linije(?: \([^)]*\))? ili \[Tekst\/Hor\/Ver\]$/, (m, z) => 'Specify dimension line location' + z('')],
  [/^Položaj kotne linije, paralelno sa ivicom\b/, (m, z) => 'Specify dimension line location' + z('')],   // F86: DIMALIGNED
  // F87: PLINE, EXPLODE, LTSCALE
  [/^Početna tačka$/, () => 'Specify start point'],
  [/^Izaberi objekte$/, () => 'Select objects'],
  [/^Faktor skale tipa linije <(.+)>$/, (m) => `Enter new linetype scale factor <${m[1]}>`],
  [/^Položaj kote ili \[Tekst\]$/, (m, z) => 'Specify dimension line location' + z('')],
  [/^Izaberi krug ili luk$/, () => 'Select arc or circle'],
  // ose
  [/^Izaberi krug ili luk za oznaku centra$/, () => 'Select circle or arc to add center mark'],
  [/^Izaberi prvu liniju$/, () => 'Select first line'],
  [/^Izaberi drugu liniju$/, () => 'Select second line'],
  // TEXT (F67, izmereno u AutoCAD-u 2025 11.12): Justify/Style Studio nema, pa se ne nude
  [/^Početna tačka teksta$/, () => 'Specify start point of text'],
  // F78: u crtezu u cm upit nosi i visinu na listu, npr. "Visina <25> (2,5 mm na listu 1:100)"
  [/^Visina <([^>]+)>(?: \((.+) mm na listu 1:(\d+)\))?$/, (m) => `Specify height <${m[1]}>${m[2] ? ` (${m[2].replace(',', '.')} mm on the sheet at 1:${m[3]})` : ''}`],
  [/^Ugao teksta <(.+)>$/, (m) => `Specify rotation angle of text <${m[1]}>`],
  [/^Upiši tekst\b/, () => 'Enter text'],
  // HATCH (prema -HATCH u AutoCAD-u; nije izmereno u AutoCAD-u 2025)
  [/^Klikni unutar zatvorene oblasti /, (m, z) => 'Pick internal point' + z('')],
  [/^Izaberi zatvorenu poliliniju ili krug /, (m, z) => 'Select objects' + z('')],
  [/^Skala uzorka <(.+)>$/, (m) => `Specify a scale for the pattern <${m[1]}>`],
  [/^Ugao uzorka <(.+)>$/, (m) => `Specify an angle for the pattern <${m[1]}>`],
  // ZOOM
  [/^Zum$/, (m, z) => `Enter an option ${z.zag}`],
];

/** Opcije upita u trazenom jeziku: [[natpis, vrednost, srpski natpis]]. */
function opcije(ime, opc, j) {
  j = jezik(j);
  const mapa = OPCIJE[ime || ''] || {};
  return (opc || []).map(([natpis, vr]) => {
    const en = mapa[vr];
    if (j === 'sr' || !en || !jeRec(natpis)) return [natpis, vr, null];
    return [en[0], en[1], natpis];
  });
}

/** Engleski upit za srpski (ili null kad ga tabela nema). ime = komanda koja pita (null bez komande). */
function upitEn(ime, sr, opc) {
  const reci = opcije(ime, opc, 'en').filter((o) => jeRec(o[0])).map((o) => o[0]);
  const zag = reci.length ? `[${reci.join('/')}]` : '';
  const z = (t) => (zag ? ` or ${zag}` : '') + t;
  z.zag = zag;
  for (const [re, fn] of UPITI) {
    const m = re.exec(sr);
    if (m) return fn(m, z, ime).replace(/\s+/g, ' ').trim();
  }
  return null;
}

/**
 * Sta komandna linija pokazuje: { glavni, sporedni, opcije }.
 *   sr   — „LINE · Prva tačka:" (kao do sada)
 *   en   — „LINE Specify first point:" (kao komandna linija AutoCAD-a 2025: ime komande, pa upit)
 *   sren — engleski upit, a ispod njega srpski; opcije engleske, uz srpski natpis
 * Kad engleskog upita nema, ostaje srpski (glavni) i nema sporednog reda.
 */
function upit(j, ime, sr, opc) {
  j = jezik(j);
  const srTekst = (ime ? ime + ' · ' : '') + sr + ':';
  const en = j === 'sr' ? null : upitEn(ime, sr, opc);
  if (!en) return { glavni: srTekst, sporedni: null, opcije: opcije(ime, opc, 'sr'), preveden: j === 'sr' };
  return { glavni: (ime ? ime + ' ' : '') + en + ':', sporedni: j === 'sren' ? sr : null, opcije: opcije(ime, opc, j), preveden: true };
}

/** Natpis dugmeta: { glavni, sporedni, naslov } za alat (data-k), sloj (data-sloj), pogled (data-pogled) ili panel trake (F69). */
function natpis(j, vrsta, kljuc, sr) {
  j = jezik(j);
  if (vrsta === 'alat') {
    const a = ALATI[kljuc];
    if (!a || BEZ_PREVODA.includes(kljuc)) return { glavni: sr, sporedni: null, naslov: null };
    if (j === 'sr') return { glavni: sr, sporedni: null, naslov: null };
    if (j === 'en') return { glavni: a[0], sporedni: null, naslov: `${a[0]} (${a[1]}) · ${sr}` };
    return { glavni: sr, sporedni: a[1], naslov: `${a[0]} (${a[1]})` };
  }
  const en = vrsta === 'panel' ? (PANELI[kljuc] || {}).en : (vrsta === 'sloj' ? SLOJEVI : POGLEDI)[kljuc];
  if (!en || j === 'sr') return { glavni: sr, sporedni: null, naslov: null };
  if (j === 'en') return { glavni: en, sporedni: null, naslov: sr };
  return { glavni: sr, sporedni: en, naslov: null };
}

module.exports = {
  JEZICI, PODRAZUMEVANI, KLJUC, NATPISI_JEZIKA, OPIS_JEZIKA, ALATI, BEZ_PREVODA, SLOJEVI, POGLEDI, PANELI, UPRAVLJANJE, panelAlata, OPCIJE, UPITI,
  OPISI_ALATA, OPISI_UI, jezik, upit, upitEn, opcije, natpis,
};

};
  defs["studio/dril.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / studio / dril.js — F88 (ideja 16.12.2026): trening kucanja komandi, bez DOM-a.
 * Pitanje je radnja („Nacrtaj pravougaonik iz dva ugla“), odgovor je ono sto se kuca u komandnu liniju AutoCAD-a:
 * puno ime ili alijas (REC, RECTANG). Tacno je svaki zapis koji komandna linija Studija prepoznaje kao tu komandu,
 * a povratna poruka uvek pokazuje najkraci alijas i puno ime, jer se u AutoCAD-u radi brze sa alijasom.
 * Postepeno: u rezimu Ucenje pitanja su samo iz komandi koje su do te vezbe uvedene (studio/app.js pita kurikulum).
 */
const K = require('./komande');
const J = require('./jezik');

/** Radnje za komande koje nisu dugmad trake (opis dugmeta je u jezik.js OPISI_ALATA). */
const RADNJE = Object.freeze({
  REDO: 'Vraća potez koji je Undo upravo poništio.',
  LAYER: 'Otvara listu slojeva: nov sloj, boja, tip linije, uključi i zaključaj.',
  LINETYPE: 'Menja tip linije tekućeg sloja (puna, isprekidana, crta-tačka).',
  LTSCALE: 'Menja dužinu crtica isprekidanih i osnih linija u celom crtežu.',
  DIMSTYLE: 'Podešava stil kota: odmak od objekta, prepust, razmak i visinu teksta.',
  ZOOM: 'Prikazuje ceo crtež u prozoru (opcija Extents).',
  UNDO: 'Poništava poslednju izmenu crteža.',
  ZADATAK1: 'Zadatak 2: kopira u crtež izabrane objekte iz tvog crteža iz Zadatka 1 (okvirom).',
  LAYDEL: 'Briše sloj i sve objekte na njemu (posle potvrde).',
});
/** Opis radnje za komandu (tekst pitanja). */
const radnja = (ime) => RADNJE[ime] || J.OPISI_ALATA[ime] || null;

/** Najkraci zapis komande (alijas), pa puno ime: „REC (RECTANG)“; bez alijasa samo ime. */
function zapis(ime) {
  const d = K.KOMANDE[ime];
  const a = d ? [ime, ...d.alijasi].sort((x, y) => x.length - y.length)[0] : null;   // puno ime kad je krace (REDO, ne MREDO)
  return a && a !== ime ? `${a} (${ime})` : ime;
}

/** Da li je otkucano (bez obzira na velika slova, _ i . ispred) ta komanda. */
const tacno = (odgovor, ime) => K.komanda(odgovor) === ime;

/** Komande o kojima moze da se pita (ima radnju), iz date liste ili svih komandi Studija. */
function moguce(lista) {
  const imena = (lista && lista.length ? lista : Object.keys(K.KOMANDE)).filter((k, i, a) => K.KOMANDE[k] && a.indexOf(k) === i);
  return imena.filter((k) => radnja(k));
}

/** Krug od n pitanja (bez ponavljanja dok ima komandi; rng() u [0, 1) za probu). Novo uvedene komande idu ranije. */
function krug(lista, n, rng, nove) {
  const r = rng || Math.random, sve = moguce(lista);
  if (!sve.length) return [];
  const mes = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const prve = mes(sve.filter((k) => (nove || []).includes(k))), ostale = mes(sve.filter((k) => !(nove || []).includes(k)));
  const red = [...prve, ...ostale];
  const out = [];
  for (let i = 0; i < (n || 10); i++) out.push(red[i % red.length]);
  return out.map((ime) => ({ ime, radnja: radnja(ime), zapis: zapis(ime) }));
}

/** Ocena odgovora: { tacno, poruka }. */
function oceni(pitanje, odgovor) {
  const t = String(odgovor || '').trim();
  if (!t) return { tacno: false, poruka: `Kuca se: ${pitanje.zapis}` };
  if (tacno(t, pitanje.ime)) return { tacno: true, poruka: `✓ ${pitanje.zapis}` };
  const drugo = K.komanda(t);
  return { tacno: false, poruka: drugo ? `✗ ${t.toUpperCase()} je ${zapis(drugo)}. Ovde se kuca: ${pitanje.zapis}` : `✗ ${t.toUpperCase()} nije komanda. Kuca se: ${pitanje.zapis}` };
}

module.exports = { RADNJE, radnja, zapis, tacno, moguce, krug, oceni };

};
  defs["studio/panel.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / studio / panel.js — F58: sirina panela Zadatak i uvecan prikaz crteza (bez DOM-a, testira se u Node-u).
 *
 * Povod (Semir, 09.12.2026, snimak ekrana 1920x1080): brojevi kota u crtezu zadatka bili su visoki 5–6,5 px, a
 * student mora da ih prepise. Zato: (1) panel se siri i suzava rucicom na levoj ivici, sirina se pamti;
 * (2) crtez se otvara preko celog ekrana, sa zumom tockicem, dva prsta ili dugmadima i pomeranjem povlacenjem.
 * Mera: data/sessions/c1796496986655rajw/f58-predlog/MERA.md (u Svemiru).
 */

/** Kljuc u localStorage za sirinu panela (px). Bez kljuca panel ima podrazumevanu sirinu iz studio.css. */
const KLJUC = 'cadlab.panelSirina';
/** Najuzi panel (px): ispod toga se ne vide ni koraci ni crtez. */
const MIN = 280;
/** Najsiri panel je ovaj deo radnog prostora... */
const MAX_UDEO = 0.7;
/** ...i platnu uvek ostaje bar ovoliko piksela za crtanje. */
const PLATNO_MIN = 320;
/** Korak strelicama na rucici (tastatura), px. */
const KORAK = 20;

/** Najsiri dozvoljen panel za radni prostor sirok W px. */
function maks(W) { return Math.max(MIN, Math.min(Math.floor(W * MAX_UDEO), Math.floor(W - PLATNO_MIN))); }

/** Zeljena sirina svedena u granice [MIN, maks(W)], cele piksele. Neispravan broj daje null (podrazumevana sirina). */
function sirina(zeljena, W) {
  const z = Number(zeljena);
  if (!Number.isFinite(z) || !(W > 0)) return null;
  return Math.min(maks(W), Math.max(MIN, Math.round(z)));
}

/** Zapamcena vrednost iz localStorage (tekst ili null) za radni prostor W. Prazno ili neispravno: null. */
function procitaj(tekst, W) {
  if (tekst == null || String(tekst).trim() === '') return null;
  return sirina(Number(tekst), W);
}

/** Povlacenje rucice: panel je desno, pa pomeranje ulevo (manji x) siri panel. */
function prevuci(pocetnaSirina, pocetniX, x, W) { return sirina(pocetnaSirina + (pocetniX - x), W); }

// ------------------------------------------------------------------ uvecan prikaz crteza
// Prozor je W x H px. Crtez (SVG sa viewBox-om) se postavlja kao slika velicine cw x ch: najveca koja ceo staje u prozor.
// Stanje { s, x, y } je CSS transformacija te slike: translate(x, y) scale(s), poreklo u gornjem levom uglu slike.
// Okvir o = { W, H, cw, ch } (vidi okvir()).

/** Zum uvecanja: 1 = ceo crtez staje u prozor, najvise 8 puta. */
const ZUM_MIN = 1, ZUM_MAX = 8;
/** Korak dugmadi + i − (i tastera + i −). */
const ZUM_KORAK = 1.5;
/** Ako je prozor bar ovoliko puta visi od celog crteza (uspravan telefon, polozen crtez), uvecanje pocinje od pune visine. */
const PRAG_VISINE = 1.6;

/** Okvir prozora i slike: crtez viewBox-a vbw x vbh smesten ceo u prozor W x H (kao preserveAspectRatio meet). */
function okvir(W, H, vbw, vbh) {
  if (!(vbw > 0 && vbh > 0)) return { W, H, cw: W, ch: H };
  const k = Math.min(W / vbw, H / vbh);
  return { W, H, cw: vbw * k, ch: vbh * k };
}

/** Po svakoj osi: slika manja od prozora stoji na sredini, veca pokriva prozor (nema praznine uz ivicu prozora). */
function ogranici(st, o) {
  const s = Math.min(ZUM_MAX, Math.max(ZUM_MIN, st.s));
  const osa = (v, prozor, slika) => (slika * s <= prozor ? (prozor - slika * s) / 2 : Math.min(0, Math.max(prozor - slika * s, v)));
  return { s, x: osa(st.x, o.W, o.cw) || 0, y: osa(st.y, o.H, o.ch) || 0 };
}

/** Ceo crtez na sredini prozora. */
const ceo = (o) => ogranici({ s: 1, x: 0, y: 0 }, o);

/**
 * Pocetak uvecanja. Na uspravnom telefonu polozen crtez staje u sirinu, pa bi ostao sitan kao u panelu:
 * tada crtez ispunjava visinu prozora, od leve ivice (prednji izgled i osnova), a bocni izgled je udesno.
 */
function pocetak(o) {
  if (!(o.ch > 0) || o.H / o.ch < PRAG_VISINE) return ceo(o);
  return ogranici({ s: o.H / o.ch, x: 0, y: 0 }, o);
}

/** Zum za faktor oko tacke (px, py) u prozoru: tacka ispod prsta ili kursora ostaje na mestu (osim uz ivicu). */
function zum(st, faktor, px, py, o) {
  const s = Math.min(ZUM_MAX, Math.max(ZUM_MIN, st.s * faktor)), k = s / st.s;
  return ogranici({ s, x: px - (px - st.x) * k, y: py - (py - st.y) * k }, o);
}

/** Pomeranje povlacenjem za (dx, dy) px. */
function pomeri(st, dx, dy, o) { return ogranici({ s: st.s, x: st.x + dx, y: st.y + dy }, o); }

/** Dva prsta: odnos rastojanja prstiju daje zum, pomak sredine daje pomeranje. */
function stipanje(st, pre, posle, o) {
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) || 1;
  const sr = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const m0 = sr(pre[0], pre[1]), m1 = sr(posle[0], posle[1]);
  const z = zum(st, d(posle[0], posle[1]) / d(pre[0], pre[1]), m0.x, m0.y, o);
  return pomeri(z, m1.x - m0.x, m1.y - m0.y, o);
}

/** CSS transformacija za stanje. */
const transformacija = (st) => `translate(${+st.x.toFixed(2)}px, ${+st.y.toFixed(2)}px) scale(${+st.s.toFixed(4)})`;

module.exports = {
  KLJUC, MIN, MAX_UDEO, PLATNO_MIN, KORAK, maks, sirina, procitaj, prevuci,
  ZUM_MIN, ZUM_MAX, ZUM_KORAK, PRAG_VISINE, okvir, ceo, pocetak, ogranici, zum, pomeri, stipanje, transformacija,
};

};
  defs["studio/mobi-jezgro.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / studio / mobi-jezgro.js — F59 Mobi CAD: cista logika bez DOM-a (testira se u Node-u, ide u bundle).
 *
 * Povod (Semir, 09.12.2026): „hocu da pravim mobi CAD u okviru laba, ja cu da crtam tu i da feedback dajem“.
 * Mobi CAD je slobodno crtanje prvo za dodir, nad istim jezgrom (core/) kao Studio, sa beleskama zakacenim
 * za mesto na crtezu. Ovde su: citanje unosa koordinata, orto, pogodak objekta, obuhvat, mreza i paket povratne
 * informacije. Ekran i dodir su u studio/mobi.js.
 */

const { V, rectPolyline } = require('../core/geom');
const { closestPointOn, tackeObuhvata, lukKrozTriTacke, lukSE, uProzoru } = require('../core/doc');

/** Kljuc u localStorage za ceo Mobi CAD (crtez, pogled, prekidaci, beleske, dnevnik). */
const KLJUC = 'cadlab.mobi.v1';
/** Koliko poslednjih poteza ide u paket povratne informacije. */
const DNEVNIK_MAX = 400;
/** Koliko koraka unazad pamti „Vrati“. */
const ISTORIJA_MAX = 200;

const broj = (s) => { const t = String(s).trim(); if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return NaN; return Number(t); };

/**
 * Unos iz polja, kao u AutoCAD-u:
 *   "50"        -> { tip: 'broj', n: 50 }            (duzina u smeru kursora, poluprecnik kruga...)
 *   "120,40"    -> { tip: 'tacka', p, apsolutno }    (apsolutne koordinate)
 *   "@30,-10"   -> { tip: 'tacka', p }               (relativno od poslednje tacke)
 *   "@50<30" ili "50<30" -> polarno od poslednje tacke (duzina, ugao u stepenima, 0 = desno, CCW)
 * Decimalni separator je tacka; zarez deli koordinate (kao u AutoCAD-u). Razmak ili ';' takodje dele koordinate.
 * Vraca { greska } kad unos nije ispravan ili trazi poslednju tacku, a nje nema.
 */
function procitajUnos(tekst, zadnja) {
  let t = String(tekst || '').trim().replace(/\s*([,;<@])\s*/g, '$1');
  if (!t) return { greska: 'prazno' };
  const rel = t.startsWith('@');
  if (rel) t = t.slice(1);
  if (t.includes('<')) {
    const [d, u] = t.split('<').map(broj);
    if (!Number.isFinite(d) || !Number.isFinite(u)) return { greska: 'polarno se pise duzina<ugao, npr. 50<30' };
    if (!zadnja) return { greska: 'polarni unos trazi prethodnu tacku' };
    const a = (u * Math.PI) / 180;
    return { tip: 'tacka', p: { x: zadnja.x + d * Math.cos(a), y: zadnja.y + d * Math.sin(a) } };
  }
  const delovi = t.split(/[,; ]+/).filter(Boolean).map(broj);
  if (delovi.length === 1 && !rel) {
    if (!Number.isFinite(delovi[0])) return { greska: 'nije broj' };
    return { tip: 'broj', n: delovi[0] };
  }
  if (delovi.length !== 2 || !delovi.every(Number.isFinite)) return { greska: 'tacka se pise x,y ili @dx,dy' };
  if (rel) {
    if (!zadnja) return { greska: 'relativni unos (@) trazi prethodnu tacku' };
    return { tip: 'tacka', p: { x: zadnja.x + delovi[0], y: zadnja.y + delovi[1] } };
  }
  return { tip: 'tacka', p: { x: delovi[0], y: delovi[1] }, apsolutno: true };
}

/** Tacka na rastojanju d od a, u smeru ka kursoru k (direktan unos duzine). null kad smer nije odredjen. */
function uSmeru(a, k, d) {
  const s = V.norm(V.sub(k, a));
  if (!s.x && !s.y) return null;
  return V.add(a, V.mul(s, d));
}

/** ORTO: kursor se svodi na vodoravnu ili uspravnu pravu kroz a (koja je bliza). */
function orto(a, k) {
  return Math.abs(k.x - a.x) >= Math.abs(k.y - a.y) ? { x: k.x, y: a.y } : { x: a.x, y: k.y };
}

/** Duzina i ugao (stepeni, 0..360, CCW od desno) od a do b, za ispis uz kursor. */
function merenje(a, b) {
  const d = V.dist(a, b);
  let u = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  if (u < 0) u += 360;
  return { d, u: d ? u : 0 };
}

/** Najblizi objekat tacki p, ako je na tol (jedinice crteza). Vraca { e, d } ili null. */
function pogodak(entities, p, tol) {
  let best = null;
  for (const e of entities) {
    const q = closestPointOn(e, p);
    if (!q) continue;
    const d = V.dist(q, p);
    if (d <= tol && (!best || d < best.d)) best = { e, d };
  }
  return best;
}

/**
 * F62 izbor okvirom kao u AutoCAD-u: a je mesto gde je prst/mis pritisnut, b gde je sada (oba u jedinicama crteza).
 * Nadesno (b.x >= a.x) Window: samo objekti celi u okviru; nalevo Crossing: i objekti koje ivica okvira sece.
 * Vraca { presecanje, ids }.
 */
function okvirIzbora(entities, a, b) {
  const presecanje = b.x < a.x;
  return { presecanje, ids: entities.filter((e) => uProzoru(e, a, b, presecanje)).map((e) => e.id) };
}

/** Obuhvat objekata { x0, y0, x1, y1 } ili null za prazan crtez. */
function obuhvat(entities) {
  let o = null;
  for (const e of entities) for (const q of tackeObuhvata(e) || []) {
    if (!o) o = { x0: q.x, y0: q.y, x1: q.x, y1: q.y };
    else { o.x0 = Math.min(o.x0, q.x); o.y0 = Math.min(o.y0, q.y); o.x1 = Math.max(o.x1, q.x); o.y1 = Math.max(o.y1, q.y); }
  }
  return o;
}

/** Korak mreze 1, 2, 5 x 10^n tako da je na ekranu bar minPx piksela (s = piksela po jedinici). */
function korakMreze(s, minPx = 24) {
  const sirov = minPx / s;
  const st = Math.pow(10, Math.floor(Math.log10(sirov)));
  for (const k of [1, 2, 5, 10]) if (k * st >= sirov) return k * st;
  return 10 * st;
}

/**
 * F61 (Semir, 09.12.2026: „posebno mreza, posebno snap, vise komandi za snap: grid, mid, end i to sto ima u AC“).
 * Kao u AutoCAD-u, tri odvojena prekidaca:
 *   mreza (F7, GRIDMODE) - samo prikaz tacaka/linija mreze, ne hvata nista;
 *   snap  (F9, SNAPMODE) - grid snap: tacka pada na cvor koraka `korak` i kad je mreza skrivena;
 *   osnap (F3, OSMODE)   - objektne tacke iz liste `modovi` (END, MID, CEN...).
 * Jednokratni override (upise se `mid`, `end`, `per`... pa tacka) vazi samo za sledecu tacku.
 */
/** Objektne tacke koje Mobi CAD nudi, redom kao u AutoCAD-ovom Object Snap dijalogu (oznaka -> naziv). */
const OSNAP_MODOVI = { END: 'kraj', MID: 'sredina', CEN: 'centar', QUAD: 'kvadrant', INT: 'presek', PER: 'normala', TAN: 'tangenta', NEA: 'najbliža' };
/** Podrazumevani OSNAP: isto sto je Mobi CAD hvatao do F61. */
const OSNAP_PODRAZUMEVANI = ['END', 'MID', 'CEN', 'QUAD', 'INT'];
/** Komandni nazivi jednokratnog override-a, kao u AutoCAD komandnoj liniji (prva tri slova i puna rec). */
const PREPIS = { end: 'END', endp: 'END', endpoint: 'END', mid: 'MID', midpoint: 'MID', cen: 'CEN', center: 'CEN', qua: 'QUAD', quad: 'QUAD', quadrant: 'QUAD', int: 'INT', inter: 'INT', intersection: 'INT', per: 'PER', perp: 'PER', perpendicular: 'PER', tan: 'TAN', tangent: 'TAN', nea: 'NEA', near: 'NEA', nearest: 'NEA', non: 'NON', none: 'NON' };
/** Jednokratni override iz unosa: 'MID'..., 'NON' (bez hvatanja jednom) ili null kad tekst nije naziv moda. */
function prepisSnapa(tekst) { return PREPIS[String(tekst || '').trim().toLowerCase().replace(/^_/, '')] || null; }

/** Koraci mreze koje Semir bira (jedinice crteza, kao mm u AutoCAD-u); podrazumevan je 10. */
const KORACI = [1, 2, 5, 10, 20, 50, 100];
const KORAK_PODRAZUMEVAN = 10;

/** Grid snap: najblizi cvor mreze koraka k (bez -0 i bez repova zareza). */
function naMrezu(p, k) {
  const r = (v) => { const n = Number((Math.round(v / k) * k).toFixed(9)); return n === 0 ? 0 : n; };
  return { x: r(p.x), y: r(p.y) };
}

/** Razmak linija koje se CRTAJU: korak k puta 1, 2, 5, 10... dok na ekranu nije bar minPx (snap ostaje na k). */
function korakCrtanja(k, s, minPx = 12) {
  for (let m = 1; m < 1e9; m *= 10) for (const f of [1, 2, 5]) if (k * m * f * s >= minPx) return k * m * f;
  return k;
}

/** Zaokruzen broj za ispis (do 3 decimale, bez suvisnih nula). */
const fmt = (n) => String(Number((+n).toFixed(3)));

/** Novi objekti iz tacaka alata (kad ih je dovoljno), bez id; [] kad objekat nije odredjen. */
function napravi(alat, t) {
  if (alat === 'pravougaonik' && t.length === 2) {
    if (Math.abs(t[0].x - t[1].x) < 1e-9 || Math.abs(t[0].y - t[1].y) < 1e-9) return [];
    return [{ type: 'LWPOLYLINE', closed: true, vertices: rectPolyline(t[0].x, t[0].y, t[1].x, t[1].y).slice(0, 4) }];
  }
  if (alat === 'krug' && t.length === 2) {
    const r = V.dist(t[0], t[1]);
    return r > 1e-9 ? [{ type: 'CIRCLE', center: { ...t[0] }, r }] : [];
  }
  if (alat === 'luk' && t.length === 3) { const l = lukKrozTriTacke(t[0], t[1], t[2]); return l ? [l] : []; }
  if (alat === 'linija' && t.length === 2) return V.dist(t[0], t[1]) > 1e-9 ? [{ type: 'LINE', p1: { ...t[0] }, p2: { ...t[1] } }] : [];
  return [];
}

/** Kratak opis objekta za belesku i izvestaj. */
function opisObjekta(e) {
  if (!e) return '';
  switch (e.type) {
    case 'LINE': return `linija ${fmt(V.dist(e.p1, e.p2))} (${fmt(e.p1.x)},${fmt(e.p1.y)} -> ${fmt(e.p2.x)},${fmt(e.p2.y)})`;
    case 'CIRCLE': return `krug r=${fmt(e.r)} centar ${fmt(e.center.x)},${fmt(e.center.y)}`;
    case 'ARC': return `luk r=${fmt(e.r)} centar ${fmt(e.center.x)},${fmt(e.center.y)}`;
    case 'LWPOLYLINE': return `${e.closed && e.vertices.length === 4 ? 'pravougaonik' : 'polilinija'} (${e.vertices.length} temena)`;
    default: return e.type.toLowerCase();
  }
}

/** Prebrojani objekti po vrsti: { LINE: 3, CIRCLE: 1 }. */
function prebroj(entities) {
  const o = {};
  for (const e of entities) o[e.type] = (o[e.type] || 0) + 1;
  return o;
}

const NAZIV = { LINE: 'linija', CIRCLE: 'krug', ARC: 'luk', LWPOLYLINE: 'polilinija' };

/**
 * Paket povratne informacije: sve sto Svemiru treba da razume belesku (gde je, uz koji alat, sta je crtez,
 * sta je bilo pre nje i na kom uredjaju). Cist JSON, bez licnih podataka osim onoga sto Semir sam napise.
 */
function paket(st, uredjaj = {}) {
  return {
    vrsta: 'cadlab-mobi-feedback/v1',
    vreme: new Date(st.sada || Date.now()).toISOString(),
    verzija: st.verzija || '',
    utisak: st.utisak || '',
    beleske: (st.beleske || []).map((b) => ({ n: b.n, tekst: b.tekst, tacka: b.p ? { x: +fmt(b.p.x), y: +fmt(b.p.y) } : null, alat: b.alat || '', objekat: b.objekat || '', vreme: b.vreme })),
    crtez: { objekata: (st.entities || []).length, poVrsti: prebroj(st.entities || []), entities: st.entities || [] },
    prekidaci: st.prekidaci || {},
    uredjaj,
    dnevnik: (st.dnevnik || []).slice(-DNEVNIK_MAX),
  };
}

/** Isti paket kao citljiv tekst (za „Kopiraj“ i deljenje u razgovor sa Svemirom). */
function tekstPaketa(pk) {
  const red = [];
  red.push(`Mobi CAD feedback · ${pk.vreme.slice(0, 16).replace('T', ' ')} · verzija ${pk.verzija || '?'}`);
  const vrste = Object.entries(pk.crtez.poVrsti).map(([k, n]) => `${n} ${NAZIV[k] || k.toLowerCase()}`).join(', ');
  red.push(`Crtez: ${pk.crtez.objekata} objekata${vrste ? ' (' + vrste + ')' : ''}`);
  const u = pk.uredjaj || {};
  if (u.ekran) red.push(`Uredjaj: ${u.ekran}${u.dodir ? ', dodir' : ''}${u.pregledac ? ' · ' + u.pregledac : ''}`);
  if (pk.utisak) red.push('', 'Utisak: ' + pk.utisak);
  if (pk.beleske.length) {
    red.push('', `Beleske (${pk.beleske.length}):`);
    for (const b of pk.beleske) {
      const gde = b.tacka ? ` @${fmt(b.tacka.x)},${fmt(b.tacka.y)}` : '';
      const uz = [b.alat && 'alat ' + b.alat, b.objekat && 'kod: ' + b.objekat].filter(Boolean).join('; ');
      red.push(`${b.n}.${gde}${uz ? ' [' + uz + ']' : ''} ${b.tekst}`);
    }
  }
  return red.join('\n');
}


/**
 * F63 dinamicki unos (Semir, 10.12.2026: „kad tapnem prvu tacku hocu da vidim nesto da se orijentisem … i da imam
 * dinamicni unos duzine ili sta vec za koji oblik“). Kao DYNMODE u AutoCAD-u: posle prve tacke uz nju stoje polja
 * po alatu; upisana vrednost zakljucava tu meru, a ono sto nije upisano daje prst (ili mis).
 */
const POLJA_DIN = {
  linija: [{ k: 'duz', naziv: 'Dužina' }, { k: 'ugao', naziv: 'Ugao' }],
  mera: [{ k: 'duz', naziv: 'Dužina' }, { k: 'ugao', naziv: 'Ugao' }],
  pomeri: [{ k: 'duz', naziv: 'Rastojanje' }, { k: 'ugao', naziv: 'Ugao' }],
  kopiraj: [{ k: 'duz', naziv: 'Rastojanje' }, { k: 'ugao', naziv: 'Ugao' }],
  krug: [{ k: 'r', naziv: 'Poluprečnik', drugi: 'Prečnik' }],
  pravougaonik: [{ k: 'sir', naziv: 'Širina' }, { k: 'vis', naziv: 'Visina' }],
  luk: [{ k: 'r', naziv: 'Poluprečnik' }, { k: 'ugao', naziv: 'Ugao luka' }],
};
/** Polja dinamickog unosa za alat posle n zadatih tacaka ([] kad ih nema: pre prve tacke i u drugom koraku luka). */
function poljaDin(alat, n) { return n === 1 && POLJA_DIN[alat] ? POLJA_DIN[alat] : []; }

/** Broj iz polja dinamickog unosa: prazno -> null; prihvata i decimalni zarez (tastatura telefona); NaN kad nije broj. */
function brojDin(t) {
  const s = String(t == null ? '' : t).trim().replace(',', '.');
  return s ? broj(s) : null;
}

const RAD = Math.PI / 180;
const smerOd = (a, k) => { if (!k) return null; const s = V.norm(V.sub(k, a)); return s.x || s.y ? s : null; };

/**
 * Rezultat dinamickog unosa. a = poslednja zadata tacka, k = tacka prsta/kursora (posle snapa i orta; moze null),
 * v = { duz, ugao, r, precnik, sir, vis } (brojevi ili null). Vraca:
 *   { p, gotovo }            p = sledeca tacka alata; gotovo = sve mere upisane, prst nije potreban (↵ potvrdjuje)
 *   { p, luk, gotovo }       za luk sa upisanom merom: p je kraj, luk je gotov objekat
 *   { greska }               mere su nemoguce (npr. poluprecnik manji od pola tetive)
 *   { treba }                nedostaje smer ili tacka: prst ga daje
 * Bez ijedne upisane mere vraca { p: k } (obicno crtanje prstom).
 */
function primeniDin(alat, a, k, v = {}) {
  const r = primeniDinSirovo(alat, a, k, v);
  if (r.p) r.p = cistaTacka(r.p);
  if (r.luk) r.luk.center = cistaTacka(r.luk.center);
  return r;
}
/** Tacka bez repova zareza i bez -0 (3e-15 -> 0), da upisana mera ostane tacna u .dxf i u ispisu. */
const cistaTacka = (p) => { const c = (n) => { const x = Number(n.toFixed(9)); return x === 0 ? 0 : x; }; return { x: c(p.x), y: c(p.y) }; };
function primeniDinSirovo(alat, a, k, v) {
  const ima = (x) => Number.isFinite(x);
  const polja = POLJA_DIN[alat] || [];
  if (!polja.some((f) => ima(v[f.k]))) return k ? { p: k, gotovo: false } : { treba: 'tacka' };
  if (alat === 'krug') {
    const r = v.precnik ? v.r / 2 : v.r;
    if (!(r > 0)) return { greska: (v.precnik ? 'Prečnik' : 'Poluprečnik') + ' mora biti veći od 0.' };
    const s = smerOd(a, k) || { x: 1, y: 0 };
    return { p: V.add(a, V.mul(s, r)), gotovo: true };
  }
  if (alat === 'pravougaonik') {
    const zn = (t) => (t < 0 ? -1 : 1);
    const dx = ima(v.sir) ? (v.sir < 0 ? v.sir : v.sir * zn(k ? k.x - a.x : 1)) : k ? k.x - a.x : null;
    const dy = ima(v.vis) ? (v.vis < 0 ? v.vis : v.vis * zn(k ? k.y - a.y : 1)) : k ? k.y - a.y : null;
    if (dx === null || dy === null) return { treba: 'tacka' };
    if (ima(v.sir) && !v.sir) return { greska: 'Širina mora biti različita od 0.' };
    if (ima(v.vis) && !v.vis) return { greska: 'Visina mora biti različita od 0.' };
    return { p: { x: a.x + dx, y: a.y + dy }, gotovo: ima(v.sir) && ima(v.vis) };
  }
  if (alat === 'luk') {
    const T0 = ima(v.ugao) ? v.ugao * RAD : null;
    if (T0 !== null && (Math.abs(T0) < 1e-9 || Math.abs(T0) >= 2 * Math.PI)) return { greska: 'Ugao luka je između 0 i 360°.' };
    if (ima(v.r) && !(v.r > 0)) return { greska: 'Poluprečnik mora biti veći od 0.' };
    const ccw = T0 === null || T0 > 0, T1 = T0 === null ? null : Math.abs(T0);
    if (ima(v.r) && T1 !== null) {   // oba upisana: prst daje samo smer tetive (bez prsta: desno)
      const s = smerOd(a, k) || { x: 1, y: 0 }, E = V.add(a, V.mul(s, 2 * v.r * Math.sin(T1 / 2)));
      const luk = lukSE(a, E, v.r, T1, ccw);
      return luk ? { p: E, luk, gotovo: true } : { greska: 'Luk nije određen.' };
    }
    if (!smerOd(a, k)) return { treba: 'kraj' };
    const c = V.dist(a, k);
    if (ima(v.r)) {
      if (c > 2 * v.r + 1e-9) return { greska: `Poluprečnik ${fmt(v.r)} je manji od pola tetive (${fmt(c / 2)}): kraj je predaleko.` };
      const luk = lukSE(a, k, v.r, 2 * Math.asin(Math.min(1, c / (2 * v.r))), true);
      return luk ? { p: k, luk, gotovo: false } : { greska: 'Luk nije određen.' };
    }
    const luk = lukSE(a, k, c / (2 * Math.sin(T1 / 2)), T1, ccw);
    return luk ? { p: k, luk, gotovo: false } : { greska: 'Luk nije određen.' };
  }
  // linija, mera, pomeri, kopiraj: duzina i ugao (0 = desno, suprotno kazaljci), kao duzina<ugao u AutoCAD-u
  if (ima(v.ugao)) {
    const u = { x: Math.cos(v.ugao * RAD), y: Math.sin(v.ugao * RAD) };
    if (ima(v.duz)) return { p: V.add(a, V.mul(u, v.duz)), gotovo: true };
    if (!k) return { treba: 'duzina' };
    return { p: V.add(a, V.mul(u, V.dot(V.sub(k, a), u))), gotovo: false };   // ugao zakljucan, duzina iz prsta (projekcija)
  }
  const s = smerOd(a, k);
  if (!s) return { treba: 'smer' };
  return { p: V.add(a, V.mul(s, v.duz)), gotovo: false };
}

/** Ispravno ucitano stanje iz localStorage (ili podrazumevano kad je prazno ili ostecneno). */
function ucitajStanje(json) {
  const p = { entities: [], beleske: [], utisak: '', dnevnik: [], prekidaci: { osnap: true, orto: false, mreza: true, snap: true, korak: KORAK_PODRAZUMEVAN, modovi: OSNAP_PODRAZUMEVANI.slice() }, pogled: null };
  let s;
  try { s = JSON.parse(json || 'null'); } catch (_) { return p; }
  if (!s || typeof s !== 'object') return p;
  if (Array.isArray(s.entities)) p.entities = s.entities.filter((e) => e && typeof e.type === 'string');
  if (Array.isArray(s.beleske)) p.beleske = s.beleske.filter((b) => b && typeof b.tekst === 'string');
  if (typeof s.utisak === 'string') p.utisak = s.utisak;
  if (Array.isArray(s.dnevnik)) p.dnevnik = s.dnevnik.slice(-DNEVNIK_MAX);
  const sp = s.prekidaci && typeof s.prekidaci === 'object' ? s.prekidaci : null;
  if (sp && !('osnap' in sp)) {   // zapis pre F61: snap = objektne tacke, mreza = prikaz i grid snap zajedno
    if (typeof sp.snap === 'boolean') p.prekidaci.osnap = sp.snap;
    if (typeof sp.mreza === 'boolean') p.prekidaci.mreza = p.prekidaci.snap = sp.mreza;
    if (typeof sp.orto === 'boolean') p.prekidaci.orto = sp.orto;
  } else if (sp) for (const k of ['osnap', 'orto', 'mreza', 'snap']) if (typeof sp[k] === 'boolean') p.prekidaci[k] = sp[k];
  if (sp && KORACI.includes(sp.korak)) p.prekidaci.korak = sp.korak;
  if (sp && Array.isArray(sp.modovi)) p.prekidaci.modovi = Object.keys(OSNAP_MODOVI).filter((k) => sp.modovi.includes(k));
  if (s.pogled && [s.pogled.cx, s.pogled.cy, s.pogled.s].every(Number.isFinite) && s.pogled.s > 0) p.pogled = s.pogled;
  return p;
}

module.exports = { KLJUC, DNEVNIK_MAX, ISTORIJA_MAX, procitajUnos, uSmeru, orto, merenje, pogodak, okvirIzbora, obuhvat, korakMreze, KORACI, KORAK_PODRAZUMEVAN, OSNAP_MODOVI, OSNAP_PODRAZUMEVANI, prepisSnapa, naMrezu, korakCrtanja, fmt, napravi, opisObjekta, prebroj, paket, tekstPaketa, ucitajStanje, POLJA_DIN, poljaDin, brojDin, primeniDin, lukSE };

};
  defs["katalog/slobodno.js"] = function (module, exports, require) {
'use strict';
/**
 * cadlab / katalog / slobodno.js — F65: slobodan crtež u studiju (bez zadatka i bez ocene).
 *
 * Za studente koji jos nemaju AutoCAD licencu: crtaju istim komandama kao u vezbama, pa list
 * stampaju (Štampa A4) ili ga nose u AutoCAD kao DXF (Preuzmi DXF). Slobodan crtez se ne predaje
 * profesoru i ne ocenjuje: server predaje prima samo vezbe V + dve cifre.
 * Dva crteza, po jedinici: u mm (masinski delovi) i u cm (zgrade, kao V20); svaki ima svoj sacuvan crtez.
 */

const KOMANDE = ['LINE', 'RECTANG', 'CIRCLE', 'ARC', 'OFFSET', 'TRIM', 'FILLET', 'CHAMFER', 'MIRROR', 'ARRAY', 'COPY', 'MOVE', 'ERASE', 'DIMLINEAR', 'TEXT', 'HATCH', 'UNDO', 'ZOOM'];

const SLOBODNI = Object.freeze([
  Object.freeze({
    id: 'SLOBODNO', naziv: 'Slobodan crtež u mm (bez ocene)', slobodan: true, ravna: true, jedinica: 'mm', razmeraZaglavlja: 1, nivo: 0,
    cilj: 'Crtaš šta hoćeš, bez zadatka i bez ocene. 1 jedinica = 1 mm: deo od 100 mm kucaš kao 100. Kad završiš: Štampa (list A4 ili A3 u razmeri, za štampač ili PDF) ili Predaja → Preuzmi DXF (za AutoCAD).',
    komande: KOMANDE, prikaz: [-20, -60, 230, 170],
    poruka: 'Slobodan crtež u mm: bez zadatka i bez ocene. Gotov list: dugme Štampa (A4 ili A3).',
  }),
  Object.freeze({
    id: 'SLOBODNO-CM', naziv: 'Slobodan crtež u cm (bez ocene)', slobodan: true, ravna: true, jedinica: 'cm', razmeraZaglavlja: 10, nivo: 0,
    cilj: 'Crtaš šta hoćeš, bez zadatka i bez ocene. 1 jedinica = 1 cm: zid od 8 m kucaš kao 800. Kad završiš: Štampa, list A4 ili A3 (najčešće 1:50 ili 1:100) ili Predaja → Preuzmi DXF (za AutoCAD).',
    komande: KOMANDE, prikaz: [-100, -400, 1100, 800],
    poruka: 'Slobodan crtež u cm: bez zadatka i bez ocene. Gotov list: dugme Štampa (A4 ili A3).',
  }),
]);

/**
 * F70: zadaci koji se predaju profesoru, a ne ocenjuju se automatski (idejno resenje nema jedno tacno resenje).
 * Predaja ide istim putem kao vezbe (.cadpack, server Urbanog zurnala): crtez iz Studija ili fajl iz svog CAD-a
 * (PDF, DWG, DXF) kao prilog. Tekst zadatka je Semirov (mejl studentima i nalog 11.12.2026), bez dodatih pravila.
 */
const ZADACI = Object.freeze([
  Object.freeze({
    id: 'V21', naziv: 'Zadatak 1 · Vikendica: tri varijante osnove (predaja do 14.12.)', slobodan: true, predaja: true, ravna: true,
    jedinica: 'cm', razmeraZaglavlja: 10, nivo: 1, rok: '2026-12-14', list: 'A3', razmeraLista: 100,
    cilj: 'Zadatak 1, predaja do ponedeljka 14.12.2026. u ponoć: na listu A3 tri varijante osnove vikendice, tri idejna rešenja pre razrade, u razmeri 1:100. '
      + 'Vikendica ima 40 m² unutrašnjeg prostora; trem, terasa i slično mogu se dodati po slobodnom izboru. Lokaciju biraš sam. Vikendica može biti višespratna. '
      + 'Poenta je da savladaš rad u AutoCAD-u: koristi što više alata i komandi, neka se na crtežima vidi da si koristio veći broj alata. '
      + 'Crtaš u cm (zid od 8 m kucaš kao 800). Površinu možeš da proveriš šrafurom (HATCH): klik u zid ispiše i površinu spoljne konture. '
      + 'Predaja: Pošalji profesoru (crtež iz Studija) ili Predaj fajl iz svog CAD-a (PDF, DWG ili DXF). U Studiju: Štampa → A3 (bira se sama za ovaj zadatak).',
    komande: KOMANDE, prikaz: [-100, -700, 2800, 1300],
    poruka: 'Zadatak 1 · Vikendica, tri varijante: crtaš u cm, list A3 u 1:100, predaja do 14.12. u ponoć. Rad pregleda profesor; automatske ocene nema.',
  }),
  /**
   * F91: Zadatak 2. F92 (nalog 18.12.2026, Semirov odgovor studentkinji): "Radi se kao novi zadatak, tj. koristite gotovu
   * osnovu iz prvog zadatka i nastavljate - na jednom A3 listu treba da se nadju osnove, preseci, izgledi"; pitanje je bilo
   * "dva izgleda i dva preseka". List A3 je zadat; razmera 1:100 je preuzeta iz Zadatka 1 (pretpostavka, nije izgovorena).
   * Rok nije zadat. Student gleda i kopira iz svog rada iz Zadatka 1 (V21), koji se pri tome nikad ne menja: Z1 (podloga)
   * ili Zadatak 1 u drugom prozoru pa Ctrl+C / Ctrl+V. Jedinica je cm kao u Zadatku 1, da kopije staju bez preracunavanja.
   */
  Object.freeze({
    id: 'V22', naziv: 'Zadatak 2 · Osnova iz Zadatka 1: osnova, 2 preseka i 2 izgleda na A3', slobodan: true, predaja: true, ravna: true,
    jedinica: 'cm', razmeraZaglavlja: 10, nivo: 1, podloga: 'V21', list: 'A3', razmeraLista: 100,
    cilj: 'Zadatak 2 radi se kao novi zadatak: uzmi gotovu osnovu iz Zadatka 1 (jednu od tri) i nastavi. Na jednom listu A3 u razmeri 1:100 treba da budu osnova, dva preseka i dva izgleda. '
      + 'Osnovu ne crtaš ponovo, nego je kopiraš iz svog rada iz Zadatka 1, na jedan od dva načina: '
      + '(1) dugme „Iz Zadatka 1“ (komanda Z1) pokaže tvoj crtež iz V21 kao podlogu, okvirom izabereš osnovu i ona se kopira u ovaj crtež; '
      + '(2) dugme „Zadatak 1 u novom prozoru“ otvori V21 u drugom prozoru, pored ovog: tamo izabereš osnovu okvirom i pritisneš Ctrl+C, pa ovde Ctrl+V. '
      + 'Kopija ide na iste koordinate, a crtež iz Zadatka 1 se pri tome ne menja. Crtaš u cm (zid od 8 m kucaš kao 800). '
      + 'Predaja: Pošalji profesoru (crtež iz Studija) ili Predaj fajl iz svog CAD-a (PDF, DWG ili DXF). U Studiju: Štampa → A3 (bira se sama za ovaj zadatak).',
    komande: KOMANDE, prikaz: [-100, -700, 2800, 1300],
    poruka: 'Zadatak 2: osnova iz Zadatka 1, dva preseka i dva izgleda na jednom A3 u 1:100. Osnovu kopiraš dugmetom „Iz Zadatka 1“ ili iz Zadatka 1 u drugom prozoru (Ctrl+C, pa ovde Ctrl+V). Rok nije određen. Rad pregleda profesor; automatske ocene nema.',
  }),
]);

const nadjiSlobodan = (id) => [...SLOBODNI, ...ZADACI].find((v) => v.id === String(id || '').toUpperCase()) || null;
/** Zadatak koji se predaje bez automatske ocene (V21). */
const jeZadatakBezOcene = (id) => { const v = nadjiSlobodan(id); return !!(v && v.predaja); };

module.exports = { SLOBODNI, ZADACI, nadjiSlobodan, jeZadatakBezOcene };

};
  defs["studio/stampa.js"] = function (module, exports, require) {
'use strict';
/**
 * cadlab / studio / stampa.js — F65: "Štampa A4" (PLOT) iz studija.
 *
 * List A4 kao vektorski SVG u milimetrima papira (viewBox = mm, width/height u mm), crno na belom
 * (kao monochrome.ctb), debljine po sloju i crtice merene na papiru. Pregledac ga stampa ili cuva kao PDF;
 * stranu odredjuje @page (stilStrane). Polja i pojmovi su isti kao u AutoCAD-ovom dijalogu PLOT:
 * Paper size ISO A4, orijentacija, Plot area Extents (samo crtez), Center the plot, Plot scale.
 * F67: tekst (TEXT/DT) ide na list u razmeri crteza, kao tekst u Model prostoru AutoCAD-a: visina slova na papiru = visina * k.
 *
 * F66: zaglavlje pripada listu, ne crtezu (kao u AutoCAD Layout-u: zaglavlje u paper space, crtez u viewportu).
 * Uvek je iste velicine na papiru (90 mm, redovi 6 mm, tekst 2,5 mm) u donjem desnom uglu okvira, naslonjeno na traku,
 * sa poljem RAZMERA koje se popunjava samo. Student ga moze iskljuciti. Razmeru bira samo crtez;
 * crtez se centrira u delu lista koji zaglavlje ne zauzima (iznad zaglavlja ili levo od njega).
 *
 * Razmera vodi racuna o jedinici crteza: list 1:N znaci 1 mm papira = N mm stvarnosti.
 * Crtez u mm: 1 jedinica = 1 mm, pa je na papiru 1/N mm. Crtez u cm (V20): 1 jedinica = 10 mm, pa 10/N mm.
 * U AutoCAD-u isti list je "1 mm = N/10 units" kad je crtez u cm (jedinicaPoMm), sto lekcija o razmeri objasnjava.
 *
 * Okvir lista po ISO 5457: 20 mm levo (povez), 10 mm ostale ivice. Na dnu okvira je traka sa razmerom
 * i kontrolnom duzi od 50 mm: student je meri lenjirom i tako proverava da je stampao u stvarnoj velicini.
 */

const DOC = require('../core/doc.js');
const KOTA = require('../core/kota.js');
const SR = require('../core/srafura.js');

const PAPIR = Object.freeze({ uspravno: { sirina: 210, visina: 297 }, polozeno: { sirina: 297, visina: 210 } });
/** Formati lista (ISO 216): A4 i A3, oba sa istim okvirom (ISO 5457), zaglavljem i trakom; A3 je dvostruki A4. */
const FORMATI = Object.freeze({
  A4: PAPIR,
  A3: Object.freeze({ uspravno: { sirina: 297, visina: 420 }, polozeno: { sirina: 420, visina: 297 } }),
});
const formatLista = (f) => (FORMATI[f] ? f : 'A4');
const papirZa = (orijentacija, format) => FORMATI[formatLista(format)][orijentacija] || FORMATI[formatLista(format)].uspravno;
/** Okvir lista (ISO 5457): rastojanje od ivice papira u mm. */
const OKVIR = Object.freeze({ levo: 20, desno: 10, gore: 10, dole: 10 });
/** Traka na dnu okvira (razmera, kontrolna duz) i razmak crteza od okvira, mm. */
const TRAKA = 10, RAZMAK = 5;
/** Kontrolna duz na listu, mm papira. */
const KONTROLNA = 50;
/** F91: granica oblasti stampe u pregledu (mm od ivice papira): okvir lista (10 i 20 mm) je unutar nje na svakom stampacu. */
const OBLAST_STAMPE = 5;
/** Razmere u listi (kao AutoCAD-ova lista, bez 1:4 i 1:8 kojih nema u ISO 5455). */
const RAZMERE = Object.freeze([1, 2, 5, 10, 20, 50, 100]);
const MM_PO_JEDINICI = Object.freeze({ mm: 1, cm: 10, m: 1000 });
/** Debljine linija na papiru (mm), ISO 128 grupa 0,5: debela 0,50 (vidljive ivice), tanka 0,25 (nevidljive, ose, zaglavlje), kote 0,18. */
const DEBLJINE = Object.freeze({ VIDLJIVE: 0.5, NEVIDLJIVE: 0.25, OSE: 0.25, KOTE: 0.18, SRAFURA: 0.18, ZAGLAVLJE: 0.25, OKVIR: 0.5, TRAKA: 0.35 });
/** Crtice na papiru (mm): nevidljive crtkano, ose crta-tacka. Iste su u svakoj razmeri (kao LTSCALE = N u AutoCAD-u). */
const CRTICE = Object.freeze({ NEVIDLJIVE: [3, 1.5], OSE: [8, 1.5, 0.5, 1.5] });
/** F98: obrasci tipova linija (mm papira, dasharray) za izmenjen osnovni sloj; isti kao CRTICE za HIDDEN i CENTER. */
const OBRASCI = Object.freeze({ CONTINUOUS: [], HIDDEN: [3, 1.5], CENTER: [8, 1.5, 0.5, 1.5], DASHED: [6, 1.5] });
const FONT = 'Arial, Helvetica, sans-serif';
/** Zaglavlje lista (F66), mm papira, isto u svakoj razmeri: sirina i kolone kao blok ZAGLAVLJE (core/dxf.js ZAG). */
const ZAGLAVLJE = Object.freeze({ sirina: 90, red: 6, tekst: 2.5, kolona: 22, uvlaka: 1.5 });
/** Polja zaglavlja na listu kad pozivalac ne da svoja. */
const POLJA_LISTA = Object.freeze(['IME I PREZIME', 'INDEKS', 'VEZBA']);

const fmt = (n) => (Math.abs(n) < 5e-4 ? '0' : String(+n.toFixed(3)));
const bezXml = (t) => String(t).replace(/[<>&"]/g, (z) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[z]);

/** mm papira po jedinici crteza za razmeru 1:n. */
function mmNaPapiru(jedinica, n) { return (MM_PO_JEDINICI[jedinica] || 1) / n; }
/** Isti list kako ga pise AutoCAD-ov PLOT: "1 mm = X units". */
function jedinicaPoMm(jedinica, n) { return n / (MM_PO_JEDINICI[jedinica] || 1); }

/** Visina zaglavlja lista (mm papira): IME, INDEKS, VEZBA i RAZMERA, po jedan red. */
const visinaZaglavlja = (brojPolja = POLJA_LISTA.length + 1) => brojPolja * ZAGLAVLJE.red;

/** Pravougaonik zaglavlja na listu (mm papira, y nadole): donji desni ugao okvira, na traci. */
function mestoZaglavlja(orijentacija, brojPolja, format) {
  const p = papirZa(orijentacija, format), h = visinaZaglavlja(brojPolja);
  const x1 = p.sirina - OKVIR.desno, y1 = p.visina - OKVIR.dole - TRAKA;
  return { x0: x1 - ZAGLAVLJE.sirina, y0: y1 - h, x1, y1, sirina: ZAGLAVLJE.sirina, visina: h };
}

/**
 * Delovi lista na kojima crtez moze da stoji (mm papira, y nadole): unutar okvira, iznad trake, sa razmakom.
 * Bez zaglavlja to je jedan pravougaonik. Sa zaglavljem dva: pun sirine iznad zaglavlja i pun visine levo od njega;
 * crtez staje ako staje u bar jedan.
 */
function poljaCrteza(orijentacija, saZaglavljem, format) {
  const p = papirZa(orijentacija, format);
  const ceo = { x0: OKVIR.levo + RAZMAK, y0: OKVIR.gore + RAZMAK, x1: p.sirina - OKVIR.desno - RAZMAK, y1: p.visina - OKVIR.dole - TRAKA - RAZMAK };
  if (!saZaglavljem) return [ceo];
  const z = mestoZaglavlja(orijentacija, undefined, format);
  return [{ ...ceo, y1: z.y0 - RAZMAK }, { ...ceo, x1: z.x0 - RAZMAK }];
}
/** Glavni deo lista za crtez (prvi iz poljaCrteza). */
function poljeCrteza(orijentacija, saZaglavljem, format) { return poljaCrteza(orijentacija, saZaglavljem, format)[0]; }
const staneU = (ob, k, q) => ob.sirina * k <= q.x1 - q.x0 + 1e-9 && ob.visina * k <= q.y1 - q.y0 + 1e-9;

/** Sta se stampa: konacni objekti (pomocne prave XLINE i RAY nemaju kraj i ne stampaju se). */
const zaStampu = (e) => !!e && !DOC.beskonacan(e) && ['LINE', 'CIRCLE', 'ARC', 'LWPOLYLINE', 'DIMENSION', 'TEXT', 'HATCH'].includes(e.type);

/** Plot area Extents: obuhvat crteza u jedinicama crteza. Od F66 studio ne daje zg (zaglavlje je na listu, ne u crtezu);
 *  zg (core/dxf.js zaglavljeGeometrija) dodaje zaglavlje kakvo je na platnu, kad to pozivalac izricito trazi. */
function obuhvat(ent, zg) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  const dodaj = (p) => { if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); } };
  for (const e of (ent || []).filter(zaStampu)) {
    if (e.type === 'DIMENSION') {
      const k = KOTA.crtez(e);
      if (!k) continue;
      k.duzi.flat().forEach(dodaj);
      if (k.tekst && k.tekst.p) dodaj(k.tekst.p);
      continue;
    }
    if (e.type === 'TEXT') { if (e.p1 && String(e.text || '').trim()) DOC.okvirTeksta(e).forEach(dodaj); continue; }   // F67: ceo okvir teksta
    if (e.type === 'HATCH') { (e.petlje || []).forEach((pe) => pe.forEach(dodaj)); continue; }
    (DOC.tackeObuhvata(e) || []).forEach(dodaj);
  }
  if (zg) { dodaj(zg.baza); dodaj({ x: zg.baza.x + zg.sirina, y: zg.baza.y + zg.visina }); }
  return a <= c ? { minx: a, miny: b, maxx: c, maxy: d, sirina: c - a, visina: d - b } : null;
}

/** Da li obuhvat staje na list u razmeri 1:n (sa zaglavljem: u deo iznad ili levo od zaglavlja). */
function staje(ob, jedinica, n, orijentacija, saZaglavljem, format) {
  if (!ob) return true;
  const k = mmNaPapiru(jedinica, n);
  return poljaCrteza(orijentacija, saZaglavljem, format).some((q) => staneU(ob, k, q));
}

/**
 * F91: Plot scale > Fit to paper (kao u AutoCAD-u): razmera 1:n u kojoj crtez (Extents) popunjava najveci deo lista
 * koji mu pripada. n nije iz liste (npr. 1:137,42), zaokruzen navise na 0,01 da crtez sigurno staje.
 * null kad je crtez prazan ili nema velicinu.
 */
function uklopi(ob, jedinica, orijentacija, saZaglavljem, format) {
  if (!ob || !(ob.sirina > 0 || ob.visina > 0)) return null;
  let kMax = 0;
  for (const q of poljaCrteza(orijentacija, saZaglavljem, format)) {
    const kx = ob.sirina > 0 ? (q.x1 - q.x0) / ob.sirina : Infinity, ky = ob.visina > 0 ? (q.y1 - q.y0) / ob.visina : Infinity;
    kMax = Math.max(kMax, Math.min(kx, ky));
  }
  if (!(kMax > 0) || !Number.isFinite(kMax)) return null;
  return Math.ceil(((MM_PO_JEDINICI[jedinica] || 1) / kMax) * 100 - 1e-9) / 100;
}
/** Razmera za natpis: 1:100 ili 1:137,42 (decimalni zarez). */
const tekstRazmere = (n) => '1:' + String(+(+n).toFixed(2)).replace('.', ',');

/** Najkrupnija razmera iz liste koja staje na list date orijentacije (null: ne staje ni u 1:100). */
function najvecaRazmera(ob, jedinica, orijentacija, saZaglavljem, format) {
  return RAZMERE.find((n) => staje(ob, jedinica, n, orijentacija, saZaglavljem, format)) || null;
}

/**
 * Predlog za dijalog: orijentacija i razmera u kojoj je crtez najkrupniji. Kad obe orijentacije daju istu razmeru,
 * sirok crtez ide na polozen list, visok na uspravan.
 * @returns {{orijentacija:'uspravno'|'polozeno', n:number|null}}
 */
function predlog(ob, jedinica, saZaglavljem, format) {
  const u = najvecaRazmera(ob, jedinica, 'uspravno', saZaglavljem, format), p = najvecaRazmera(ob, jedinica, 'polozeno', saZaglavljem, format);
  if (u == null && p == null) return { orijentacija: 'polozeno', n: null };
  if (u == null) return { orijentacija: 'polozeno', n: p };
  if (p == null) return { orijentacija: 'uspravno', n: u };
  if (u !== p) return u < p ? { orijentacija: 'uspravno', n: u } : { orijentacija: 'polozeno', n: p };
  return { orijentacija: ob && ob.sirina > ob.visina ? 'polozeno' : 'uspravno', n: u };
}

/** @page za list: velicina A4 ili A3 u orijentaciji, bez margina pregledaca (okvir je na samom listu). */
function stilStrane(orijentacija, format) {
  return `@page { size: ${formatLista(format)} ${orijentacija === 'polozeno' ? 'landscape' : 'portrait'}; margin: 0; }`;
}

/**
 * List A4 kao SVG.
 * @param {{ent:object[], zaglavlje?:object|boolean, jedinica?:string, n:number, orijentacija?:string, oznaka?:string}} o
 *   zaglavlje: polja zaglavlja ({polja:[{natpis, vrednost}]}, npr. core/dxf.js zaglavljeGeometrija sa platna) ili true
 *   za prazna polja; false/izostavljeno: list bez zaglavlja. Na listu se crta u svojoj stalnoj velicini (ZAGLAVLJE),
 *   ne u velicini sa platna, uz polje RAZMERA. oznaka: npr. "V20".
 *   F91: pomak {x, y} (mm papira): Plot offset bez Center the plot; fit: razmera je iz Fit to paper (natpis);
 *   pregled: granica oblasti stampe (samo u dijalogu, ne na papiru).
 * @returns {{svg:string, sirina:number, visina:number, staje:boolean, k:number, prazan:boolean, zaglavlje:object|null,
 *   mera:{sirina:number, visina:number}|null}}
 */
function list(o) {
  const orijentacija = o.orijentacija === 'polozeno' ? 'polozeno' : 'uspravno';
  const format = formatLista(o.format);
  const jedinica = MM_PO_JEDINICI[o.jedinica] ? o.jedinica : 'mm';
  const n = Number(o.n) > 0 ? Number(o.n) : 1;
  const papir = papirZa(orijentacija, format);
  const ent = (o.ent || []).filter(zaStampu);
  const polja = !o.zaglavlje ? null : [
    ...((o.zaglavlje.polja && o.zaglavlje.polja.length) ? o.zaglavlje.polja.map((p) => ({ natpis: p.natpis || p.oznaka || '', vrednost: p.vrednost || '' }))
      : POLJA_LISTA.map((natpis) => ({ natpis, vrednost: '' }))),
    { natpis: 'RAZMERA', vrednost: tekstRazmere(n) },
  ];
  const saZaglavljem = !!polja, ob = obuhvat(ent), k = mmNaPapiru(jedinica, n);
  // deo lista za crtez: prvi u koji crtez staje (iznad zaglavlja, pa levo od njega); ako ne staje nigde, prvi
  const kandidati = poljaCrteza(orijentacija, saZaglavljem, format);
  const polje = (ob && kandidati.find((q) => staneU(ob, k, q))) || kandidati[0];
  // Center the plot: sredina obuhvata pada u sredinu polja crteza. F91: bez centriranja Plot offset X, Y (mm papira)
  // pomera donji levi ugao crteza od donjeg levog ugla polja crteza (u AutoCAD-u od ugla oblasti stampe)
  const pomak = o.pomak && Number.isFinite(+o.pomak.x) && Number.isFinite(+o.pomak.y) ? { x: +o.pomak.x, y: +o.pomak.y } : null;
  let X, Y;
  if (pomak && ob) {
    X = (x) => polje.x0 + pomak.x + (x - ob.minx) * k; Y = (y) => polje.y1 - pomak.y - (y - ob.miny) * k;
  } else {
    const cx = ob ? (ob.minx + ob.maxx) / 2 : 0, cy = ob ? (ob.miny + ob.maxy) / 2 : 0;
    const px = (polje.x0 + polje.x1) / 2, py = (polje.y0 + polje.y1) / 2;
    X = (x) => px + (x - cx) * k; Y = (y) => py - (y - cy) * k;
  }
  const T = (p) => `${fmt(X(p.x))} ${fmt(Y(p.y))}`;
  const out = [];
  const sloj = (e) => (e.type === 'DIMENSION' ? 'KOTE' : DEBLJINE[e.layer] ? e.layer : 'VIDLJIVE');
  // F98: izmenjen osnovni sloj (pun CAD) nosi svoju debljinu (stoti delovi mm) i tip linije (obrazac u mm papira)
  const stil = o.slojevi || {};
  const crteSloja = (s) => (stil[s] && stil[s].linetype ? (OBRASCI[stil[s].linetype] || []) : CRTICE[s]);
  const debljinaSloja = (s) => (stil[s] && stil[s].lineweight ? stil[s].lineweight / 100 : DEBLJINE[s]);
  const crtica = (s) => { const c = crteSloja(s); return c && c.length ? ` stroke-dasharray="${c.join(' ')}"` : ''; };

  // --- srafure (HATCH) ispod linija: puna popuna crna (even-odd, ostrva ostaju bela), uzorak tankim linijama
  const srafure = ent.filter((e) => e.type === 'HATCH' && e.petlje && e.petlje.length);
  if (srafure.length) {
    out.push(`<g class="sloj-srafura" stroke-width="${DEBLJINE.SRAFURA}">`);
    for (const h of srafure) {
      if (h.obrazac === 'SOLID') {
        out.push(`<path fill="#000" fill-rule="evenodd" stroke="none" d="${h.petlje.map((pe) => 'M' + pe.map(T).join(' L') + ' Z').join(' ')}"/>`);
        continue;
      }
      const lu = SR.linijeUzorka(h).duzi;
      if (lu.length) out.push(`<path d="${lu.map(([a, b]) => `M${T(a)} L${T(b)}`).join(' ')}"/>`);
    }
    out.push('</g>');
  }
  // --- objekti crteza, po slojevima (svaki objekat svoja putanja: crtice pocinju na pocetku objekta, kao u AutoCAD-u)
  for (const s of ['VIDLJIVE', 'NEVIDLJIVE', 'OSE']) {
    const grupa = ent.filter((e) => e.type !== 'DIMENSION' && e.type !== 'TEXT' && sloj(e) === s);   // F67: tekst ide posebno (ne njegov okvir)
    if (!grupa.length) continue;
    out.push(`<g class="sloj-${s.toLowerCase()}" stroke-width="${debljinaSloja(s)}"${crtica(s)}>`);
    for (const e of grupa) {
      if (e.type === 'LINE') out.push(`<path d="M${T(e.p1)} L${T(e.p2)}"/>`);
      else if (e.type === 'CIRCLE') out.push(`<circle cx="${fmt(X(e.center.x))}" cy="${fmt(Y(e.center.y))}" r="${fmt(e.r * k)}"/>`);
      else if (e.type === 'ARC') {
        const sw = DOC.arcSweep(e), a = DOC.arcPoint(e, e.startAngle), b = DOC.arcPoint(e, e.startAngle + sw), r = fmt(e.r * k);
        // svet: luk ide suprotno kazaljci (y nagore); na papiru je y nadole, pa je sweep-flag 0
        out.push(`<path d="M${T(a)} A${r} ${r} 0 ${sw > Math.PI ? 1 : 0} 0 ${T(b)}"/>`);
      } else {
        const seg = DOC.segmentiUOkviru(e);
        if (seg.length) out.push(`<path d="${seg.map(([p, q], i) => (i && seg[i - 1][1].x === p.x && seg[i - 1][1].y === p.y ? '' : `M${T(p)} `) + `L${T(q)}`).join(' ')}"/>`);
      }
    }
    out.push('</g>');
  }
  // --- kote: tanke linije, pune strelice, tekst
  const kote = ent.filter((e) => e.type === 'DIMENSION').map((e) => KOTA.crtez(e)).filter(Boolean);
  if (kote.length) {
    out.push(`<g class="sloj-kote" stroke-width="${DEBLJINE.KOTE}">`);
    for (const c of kote) {
      if (c.duzi.length) out.push(`<path d="${c.duzi.map(([p, q]) => `M${T(p)} L${T(q)}`).join(' ')}"/>`);
      for (const t of c.strelice) out.push(`<path fill="#000" stroke="none" d="M${t.map(T).join(' L')} Z"/>`);
      if (c.tekst && c.tekst.s) out.push(tekst(X(c.tekst.p.x), Y(c.tekst.p.y), c.tekst.s, c.tekst.visina * k, c.tekst.ugao, 'middle'));
    }
    out.push('</g>');
  }
  // --- tekst (F67, TEXT/DT): visina je visina velikog slova u jedinicama crteza, pa je na papiru height * k mm
  //     (Arial: font-size = visina / ARIAL_VELIKO); levo poravnanje na osnovnoj liniji, ugao kao u crtezu
  const tekstovi = ent.filter((e) => e.type === 'TEXT' && e.p1 && String(e.text || '').trim());
  if (tekstovi.length) {
    out.push('<g class="sloj-tekst">');
    for (const e of tekstovi) out.push(tekst(X(e.p1.x), Y(e.p1.y), String(e.text).trim(), ((e.height > 0 ? e.height : 2.5) * k) / DOC.ARIAL_VELIKO, e.rotation || 0, 'start', 'tekst-crteza'));
    out.push('</g>');
  }
  // --- okvir lista i traka sa razmerom i kontrolnom duzi
  const fx0 = OKVIR.levo, fy0 = OKVIR.gore, fx1 = papir.sirina - OKVIR.desno, fy1 = papir.visina - OKVIR.dole, ty = fy1 - TRAKA;
  const okvir = [`<rect class="okvir-lista" x="${fx0}" y="${fy0}" width="${fx1 - fx0}" height="${fy1 - fy0}" stroke-width="${DEBLJINE.OKVIR}"/>`,
    `<path d="M${fx0} ${ty} H${fx1}" stroke-width="${DEBLJINE.TRAKA}"/>`];
  const opis = `${format} · Razmera ${tekstRazmere(n)}${o.fit ? ' (Fit to paper)' : ''} · crtež u ${jedinica}${o.oznaka ? ' · ' + o.oznaka : ''}`;
  okvir.push(tekst(fx0 + 3, fy1 - 3.8, opis, 2.5, 0, 'start'));
  const kx1 = fx1 - 5, kx0 = kx1 - KONTROLNA, ky = fy1 - 4;
  const kockice = [];
  for (let i = 0; i < KONTROLNA / 10; i++) kockice.push(`<rect x="${kx0 + i * 10}" y="${ky}" width="10" height="1.5"${i % 2 ? '' : ' fill="#000"'}/>`);
  okvir.push(`<g class="kontrolna" stroke-width="0.18" data-mm="${KONTROLNA}">${kockice.join('')}</g>`);
  okvir.push(tekst(kx0, ky - 1.4, `Kontrolna duž ${KONTROLNA} mm: izmeri lenjirom`, 1.8, 0, 'start'));

  // --- zaglavlje lista (F66): stalna velicina na papiru, donji desni ugao okvira, na traci;
  //     belo polje ga cuva od crteza koji ne staje (tada je poruka u dijalogu crvena)
  let zaglavlje = null;
  if (polja) {
    const z = mestoZaglavlja(orijentacija, polja.length, format), d = [];
    for (let i = 1; i < polja.length; i++) d.push(`M${fmt(z.x0)} ${fmt(z.y0 + i * ZAGLAVLJE.red)} H${fmt(z.x1)}`);
    d.push(`M${fmt(z.x0 + ZAGLAVLJE.kolona - ZAGLAVLJE.uvlaka)} ${fmt(z.y0)} V${fmt(z.y1)}`);
    const g = [`<g class="zaglavlje-lista" data-sirina="${fmt(z.sirina)}" data-visina="${fmt(z.visina)}">`,
      `<rect x="${fmt(z.x0)}" y="${fmt(z.y0)}" width="${fmt(z.sirina)}" height="${fmt(z.visina)}" fill="#fff" stroke-width="${DEBLJINE.OKVIR}"/>`,
      `<path d="${d.join(' ')}" stroke-width="${DEBLJINE.ZAGLAVLJE}"/>`];
    polja.forEach((p, i) => {
      const y = z.y0 + (i + 1) * ZAGLAVLJE.red - (ZAGLAVLJE.red - ZAGLAVLJE.tekst) / 2;
      g.push(tekst(z.x0 + ZAGLAVLJE.uvlaka, y, p.natpis, ZAGLAVLJE.tekst, 0, 'start'));
      if (p.vrednost) g.push(tekst(z.x0 + ZAGLAVLJE.kolona, y, p.vrednost, ZAGLAVLJE.tekst, 0, 'start'));
    });
    g.push('</g>');
    okvir.push(g.join(''));
    zaglavlje = { x: z.x0, y: z.y0, sirina: z.sirina, visina: z.visina, polja };
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="list-a4 list-${format.toLowerCase()}" width="${papir.sirina}mm" height="${papir.visina}mm" viewBox="0 0 ${papir.sirina} ${papir.visina}"`
    + ` data-razmera="${n}" data-orijentacija="${orijentacija}" data-jedinica="${jedinica}" data-format="${format}">`
    + `<rect width="${papir.sirina}" height="${papir.visina}" fill="#fff"/>`
    + `<defs><clipPath id="poljeLista"><rect x="${fx0}" y="${fy0}" width="${fx1 - fx0}" height="${ty - fy0}"/></clipPath></defs>`
    + `<g fill="none" stroke="#000" stroke-linecap="butt" stroke-linejoin="miter">`
    + `<g clip-path="url(#poljeLista)">${out.join('')}</g>${okvir.join('')}</g>`
    // F91: samo u pregledu dijaloga, kao Layout u AutoCAD-u: isprekidana granica oblasti stampe (OBLAST_STAMPE od ivice)
    + (o.pregled ? `<rect class="oblast-stampe" x="${OBLAST_STAMPE}" y="${OBLAST_STAMPE}" width="${papir.sirina - 2 * OBLAST_STAMPE}" height="${papir.visina - 2 * OBLAST_STAMPE}" fill="none" stroke="#6a6a6a" stroke-width="0.35" stroke-dasharray="2 1.5"/>` : '')
    + '</svg>';
  return { svg, format, sirina: papir.sirina, visina: papir.visina, staje: staje(ob, jedinica, n, orijentacija, saZaglavljem, format), k, n, pomak, prazan: !ob, zaglavlje,
    mera: ob ? { sirina: ob.sirina * k, visina: ob.visina * k } : null };
}

/** Tekst na listu: (x, y) je levi ili srednji kraj osnovne linije u mm papira, visina u mm, ugao u radijanima (svet, nagore). */
function tekst(x, y, s, visina, ugao, sidro, klasa) {
  const rot = ugao ? ` transform="rotate(${fmt(-ugao * 180 / Math.PI)} ${fmt(x)} ${fmt(y)})"` : '';
  return `<text${klasa ? ` class="${klasa}"` : ''} x="${fmt(x)}" y="${fmt(y)}" font-family="${FONT}" font-size="${fmt(visina)}" text-anchor="${sidro}" fill="#000" stroke="none"${rot}>${bezXml(s)}</text>`;
}

module.exports = { PAPIR, FORMATI, formatLista, papirZa, OKVIR, TRAKA, RAZMAK, KONTROLNA, OBLAST_STAMPE, RAZMERE, uklopi, tekstRazmere, MM_PO_JEDINICI, DEBLJINE, CRTICE, ZAGLAVLJE, mmNaPapiru, jedinicaPoMm, poljeCrteza, poljaCrteza, mestoZaglavlja, zaStampu, obuhvat, staje, najvecaRazmera, predlog, stilStrane, list };

};
  defs["core/kota.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / core / kota.js
 * Linearna kota (DIMLINEAR) u studiju: isti oblik objekta kao kota procitana iz AutoCAD DXF-a (core/dxf.js),
 * pa je predaja/kote.js ocenjuje bez prevodjenja:
 *   { type: 'DIMENSION', p1: tacka na kotnoj liniji (DXF kod 10), text: '' (prazno ili "<>" = izmerena mera),
 *     kota: { vrsta: 0 (rotirana), ugao: 0 horizontalna | pi/2 vertikalna, d13, d14: pocetak pomocnih linija } }
 * Izgled po stilu ISO-25 (AutoCAD acadiso.dwt): strelica 2,5, tekst 2,5 iznad kotne linije, decimalni zarez,
 * pomocna linija pocinje 0,625 od tacke i prelazi kotnu liniju 1,25.
 * Granica: samo rotirana kota pod 0 ili 90 stepeni; strelice su uvek unutra (kratka kota ih ne izbacuje napolje).
 *
 * Radijalna kota (DIMDIAMETER, DIMRADIUS), isti oblik kao u R12 DXF-u iz AutoCAD-a 2025 (tests/acad2025/v16_kote_R12.dxf):
 *   precnik (vrsta 3): p1 (kod 10) i kota.d15 (kod 15) su suprotne tacke na krugu, d15 je na strani teksta;
 *   poluprecnik (vrsta 4): p1 je centar, kota.d15 tacka na krugu ili luku; p2 (kod 11) je sredina teksta.
 * Izgled po ISO-25 (DIMTOFL uklj., DIMTAD 1, tekst poravnat sa kotnom linijom): kotna linija kroz centar (Ø) ili od
 * centra (R), strelice iznutra vrhom na krugu, tekst Ø/R + mera iznad linije; tekst van kruga produzava liniju ispod sebe.
 * Granica: bez oznake centra (DIMCEN; osa je na sloju OSE) i bez lomljene kote (JOG); sirina teksta je procena (0,7 visine po znaku).
 *
 * Razmera kote (F78), kao DIMSCALE u AutoCAD-u: kota.razmera > 1 mnozi sve velicine stila (tekst, strelice, odmak,
 * prepust, razmak). Crtez u cm koji se stampa 1:100 ima razmeru 10: tekst kote je 25 jedinica = 2,5 mm na listu.
 * Kota bez polja razmera crta se stilom ISO-25 kakav jeste (crtezi u mm i kote procitane iz DXF-a).
 */

const STIL = Object.freeze({ strelica: 2.5, tekst: 2.5, odmak: 0.625, preko: 1.25, razmak: 0.625 });
/**
 * F86: podesiv stil kote (DIMSTYLE). Promenljive AutoCAD-a: DIMASZ strelica, DIMTXT tekst, DIMEXO odmak pomocne linije
 * od objekta, DIMEXE prepust preko kotne linije, DIMGAP razmak teksta od kotne linije. Kota cuva samo ono sto se
 * razlikuje od ISO-25 (kota.stil), pa kota bez izmene ostaje bajt-ista u DXF-u i predaji.
 */
const PROMENLJIVE_STILA = Object.freeze({ strelica: 'DIMASZ', tekst: 'DIMTXT', odmak: 'DIMEXO', preko: 'DIMEXE', razmak: 'DIMGAP' });
/** Ispravan deo stila: samo poznate velicine, svaka broj >= 0 (strelica i tekst > 0) i razlicita od ISO-25. */
function ociscenStil(st) {
  const o = {};
  for (const ime of Object.keys(STIL)) {
    const v = st && st[ime];
    if (!Number.isFinite(v) || v < 0 || ((ime === 'strelica' || ime === 'tekst') && v <= 0)) continue;
    if (Math.abs(v - STIL[ime]) > 1e-12) o[ime] = +v.toFixed(6);
  }
  return o;
}
/** Razmera kote (kota.razmera, kao DIMSCALE): broj > 0, inace 1. */
const razmeraKote = (e) => { const r = e && e.kota && e.kota.razmera; return Number.isFinite(r) && r > 0 ? r : 1; };
const STILOVI = new Map([['1|{}', STIL]]);
/** Stil ISO-25 (ili ISO-25 sa izmenama iz DIMSTYLE) pomnozen razmerom r (r = 1 bez izmena: sam STIL). */
function stilZa(r, izmene) {
  const k = Number.isFinite(r) && r > 0 ? r : 1, iz = ociscenStil(izmene), kljuc = k + '|' + JSON.stringify(iz);
  if (!STILOVI.has(kljuc)) STILOVI.set(kljuc, Object.freeze(Object.fromEntries(Object.entries({ ...STIL, ...iz }).map(([ime, v]) => [ime, +(v * k).toFixed(9)]))));
  return STILOVI.get(kljuc);
}
/** Stil kojim se crta ova kota. */
const stilKote = (e) => stilZa(razmeraKote(e), e && e.kota && e.kota.stil);
/** Polje stila za novu kotu: samo kad se razlikuje od ISO-25. */
const poljeStila = (st) => { const o = ociscenStil(st); return Object.keys(o).length ? { stil: o } : {}; };
/** Polje razmere za novu kotu: upisuje se samo kad nije 1, pa kota u mm crtezu ostaje ista kao pre F78. */
const poljeRazmere = (r) => (Number.isFinite(r) && r > 0 && r !== 1 ? { razmera: r } : {});
const HOR = 0, VER = Math.PI / 2;
/** Znak ispred izmerene mere: AutoCAD ga sam dodaje kotama precnika i poluprecnika. */
const ZNAK = Object.freeze({ 3: 'Ø', 4: 'R' });
const SIRINA_ZNAKA = 0.7;   // procena sirine znaka u visinama teksta (produzetak kotne linije ispod teksta van kruga)
const jeRadijalna = (k) => !!(k && (k.vrsta === 3 || k.vrsta === 4));
/** Kota koju studio, DXF pisac i predaja razumeju: linearna sa 13/14 ili radijalna sa 15. */
const ispravna = (e) => !!(e && e.type === 'DIMENSION' && e.p1 && e.kota
  && ((e.kota.vrsta === 0 || e.kota.vrsta === 1) ? e.kota.d13 && e.kota.d14 : jeRadijalna(e.kota) && e.kota.d15));

/** Ugao citljivog teksta: (-90, 90] stepeni, kao tekst kote u AutoCAD-u. */
function citljiv(ug) {
  let tu = ug;
  while (tu > Math.PI / 2 + 1e-9) tu -= Math.PI;
  while (tu <= -Math.PI / 2 + 1e-9) tu += Math.PI;
  return tu;
}
const D2 = 2 * Math.PI, norm = (a) => ((a % D2) + D2) % D2;
/** Ugao a na luku (od startAngle do endAngle, suprotno kazaljci); van luka -> blizi kraj luka. */
function naLukUgao(luk, a) {
  const s = norm(luk.endAngle - luk.startAngle) || D2, u = norm(a - luk.startAngle);
  if (u <= s) return a;
  return u - s < D2 - u ? luk.endAngle : luk.startAngle;
}

/** Pravac merenja: 'H', 'V' ili po polozaju kotne linije kao u AutoCAD-u (iznad/ispod = horizontalna, levo/desno = vertikalna). */
function smerKote(a, b, mesto, smer) {
  if (smer === 'H') return HOR;
  if (smer === 'V') return VER;
  const izvanX = Math.max(Math.min(a.x, b.x) - mesto.x, mesto.x - Math.max(a.x, b.x), 0);
  const izvanY = Math.max(Math.min(a.y, b.y) - mesto.y, mesto.y - Math.max(a.y, b.y), 0);
  if (izvanY > 0 && izvanX === 0) return HOR;
  if (izvanX > 0 && izvanY === 0) return VER;
  if (izvanX === 0 && izvanY === 0) return Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) ? HOR : VER;
  return izvanY >= izvanX ? HOR : VER;
}

/** Nova linearna kota od tacaka a, b (pocetak pomocnih linija) sa kotnom linijom kroz tacku mesto; razmera kao DIMSCALE. */
function linearna(a, b, mesto, smer, razmera, stil) {
  const ugao = smerKote(a, b, mesto, smer);
  const p1 = ugao === HOR ? { x: b.x, y: mesto.y } : { x: mesto.x, y: b.y };
  return { type: 'DIMENSION', p1, text: '', kota: { vrsta: 0, ugao, d13: { x: a.x, y: a.y }, d14: { x: b.x, y: b.y }, ...poljeRazmere(razmera), ...poljeStila(stil) } };
}

/**
 * F86: poravnata kota (DIMALIGNED, vrsta 1): kotna linija je paralelna sa duzi a-b, kroz tacku mesto.
 * Kao u AutoCAD-u, tacka 10 (p1) je na kotnoj liniji naspram druge tacke (d14). null kad su a i b ista tacka.
 */
function poravnata(a, b, mesto, razmera, stil) {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  if (!(L > 1e-9)) return null;
  const n = { x: -(b.y - a.y) / L, y: (b.x - a.x) / L }, d = (mesto.x - a.x) * n.x + (mesto.y - a.y) * n.y;
  return { type: 'DIMENSION', p1: { x: b.x + n.x * d, y: b.y + n.y * d }, text: '',
    kota: { vrsta: 1, d13: { x: a.x, y: a.y }, d14: { x: b.x, y: b.y }, ...poljeRazmere(razmera), ...poljeStila(stil) } };
}

/**
 * F86: osnova za otkucano rastojanje kotne linije od objekta (DYN polje Rastojanje): tacka od koje se meri i
 * jedinicni pravac ka kursoru. Linearna kota meri od krajnje tacke u tom pravcu (kotna linija ne sece objekat),
 * poravnata od same duzi a-b. vrsta: 0 (smer: 'H' | 'V' | undefined) ili 1.
 */
function osnovaOdmaka(a, b, kursor, vrsta, smer) {
  const k = kursor || { x: (a.x + b.x) / 2, y: Math.max(a.y, b.y) + 1 };
  if (vrsta === 1) {
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (!(L > 1e-9)) return null;
    let n = { x: -(b.y - a.y) / L, y: (b.x - a.x) / L };
    if ((k.x - a.x) * n.x + (k.y - a.y) * n.y < 0) n = { x: -n.x, y: -n.y };
    return { p: { x: a.x, y: a.y }, n };
  }
  const ug = smerKote(a, b, k, smer);
  if (ug === HOR) {
    const gore = k.y >= (a.y + b.y) / 2;
    return { p: { x: (a.x + b.x) / 2, y: gore ? Math.max(a.y, b.y) : Math.min(a.y, b.y) }, n: { x: 0, y: gore ? 1 : -1 } };
  }
  const desno = k.x >= (a.x + b.x) / 2;
  return { p: { x: desno ? Math.max(a.x, b.x) : Math.min(a.x, b.x), y: (a.y + b.y) / 2 }, n: { x: desno ? 1 : -1, y: 0 } };
}

/**
 * Nova kota precnika (vrsta 3) ili poluprecnika (vrsta 4) kruga ili luka {type, center, r[, startAngle, endAngle]},
 * sa tekstom u pravcu od centra ka tacki mesto (kao DIMDIAMETER/DIMRADIUS: izbor kruga, pa polozaj kote).
 * Na luku pravac ostaje na luku (blizi kraj), jer ocena trazi tacku 15 na samom luku.
 */
function radijalna(krug, mesto, vrsta, razmera, stil) {
  const c = krug.center, r = krug.r;
  let a = Math.hypot(mesto.x - c.x, mesto.y - c.y) > 1e-9 ? Math.atan2(mesto.y - c.y, mesto.x - c.x) : 0;
  if (krug.type === 'ARC') a = naLukUgao(krug, a);
  const u = { x: Math.cos(a), y: Math.sin(a) };
  const d15 = { x: c.x + r * u.x, y: c.y + r * u.y };
  const p1 = vrsta === 3 ? { x: c.x - r * u.x, y: c.y - r * u.y } : { x: c.x, y: c.y };
  const d = Math.max(0, (mesto.x - c.x) * u.x + (mesto.y - c.y) * u.y);
  const st = stilZa(razmera, stil), tu = citljiv(a), h = st.razmak + st.tekst / 2;
  const p2 = { x: c.x + u.x * d - Math.sin(tu) * h, y: c.y + u.y * d + Math.cos(tu) * h };
  return { type: 'DIMENSION', p1, p2, text: '', kota: { vrsta, d15, ...poljeRazmere(razmera), ...poljeStila(stil) } };
}

/** Izmerena vrednost: projekcija d13 -> d14 na pravac kote (rotirana), rastojanje (poravnata), |10 -> 15| (Ø, R). */
function mera(e) {
  const k = e.kota || {};
  if (jeRadijalna(k)) return k.d15 && e.p1 ? Math.hypot(k.d15.x - e.p1.x, k.d15.y - e.p1.y) : null;
  if (!k.d13 || !k.d14) return null;
  if (k.vrsta === 1) return Math.hypot(k.d14.x - k.d13.x, k.d14.y - k.d13.y);
  if (k.vrsta !== 0) return null;
  return Math.abs((k.d14.x - k.d13.x) * Math.cos(k.ugao || 0) + (k.d14.y - k.d13.y) * Math.sin(k.ugao || 0));
}

/** Broj kao na kotama ISO-25: najvise dve decimale, bez nula na kraju, decimalni zarez. */
const format = (m) => String(+m.toFixed(2)).replace('.', ',');

/** Tekst koji se vidi: prazno ili "<>" = izmerena mera (Ø ili R ispred kod radijalne kote); inace zamenjen tekst. */
function tekstKote(e) {
  const m = mera(e);
  const t = String(e.text || '');
  const izm = m === null ? '' : (ZNAK[(e.kota || {}).vrsta] || '') + format(m);
  if (!t) return izm;
  const s = t.includes('<>') ? t.split('<>').join(izm) : t;
  return s.replace(/%%c/gi, 'Ø').replace(/%%d/gi, '°').replace(/%%p/gi, '±');   // kontrolni kodovi AutoCAD-a
}

/**
 * Sta se crta: pomocne linije i kotna linija kao duzi, strelice kao trouglovi, tekst sa polozajem i uglom.
 * @returns {{duzi:[{x,y},{x,y}][], strelice:{x,y}[][], tekst:{p:{x,y}, ugao:number, s:string, visina:number}}|null}
 */
function crtez(e) {
  const k = e.kota;
  if (jeRadijalna(k)) return ispravna(e) ? crtezRadijalne(e) : null;
  if (!k || !k.d13 || !k.d14 || !e.p1 || (k.vrsta !== 0 && k.vrsta !== 1)) return null;
  const STIL = stilKote(e);   // stil ove kote (ISO-25 puta razmera)
  const ug = k.vrsta === 1 ? Math.atan2(k.d14.y - k.d13.y, k.d14.x - k.d13.x) : k.ugao || 0;
  const u = { x: Math.cos(ug), y: Math.sin(ug) }, n = { x: -u.y, y: u.x };
  const na = (p, v, s) => ({ x: p.x + v.x * s, y: p.y + v.y * s });
  const dot = (p, v) => p.x * v.x + p.y * v.y;
  const naLiniji = (d) => na(d, n, dot({ x: e.p1.x - d.x, y: e.p1.y - d.y }, n));
  const q13 = naLiniji(k.d13), q14 = naLiniji(k.d14);
  const duzi = [];
  for (const [d, q] of [[k.d13, q13], [k.d14, q14]]) {
    const L = dot({ x: q.x - d.x, y: q.y - d.y }, n), s = Math.sign(L);
    if (Math.abs(L) > STIL.odmak) duzi.push([na(d, n, s * STIL.odmak), na(q, n, s * STIL.preko)]);
  }
  duzi.push([q13, q14]);
  const strelice = [];
  const duz = Math.hypot(q14.x - q13.x, q14.y - q13.y);
  if (duz > 1e-9) {
    const v = { x: (q14.x - q13.x) / duz, y: (q14.y - q13.y) / duz }, w = STIL.strelica / 6;
    for (const [vrh, s] of [[q13, 1], [q14, -1]]) {
      const baza = na(vrh, v, s * STIL.strelica);
      strelice.push([vrh, na(baza, n, w), na(baza, n, -w)]);
    }
  }
  // tekst iznad kotne linije, citljiv odozdo ili zdesna (ugao u (-90, 90])
  const tu = citljiv(ug);
  const gore = { x: -Math.sin(tu), y: Math.cos(tu) };
  const sred = { x: (q13.x + q14.x) / 2, y: (q13.y + q14.y) / 2 };
  return { duzi, strelice, tekst: { p: na(sred, gore, STIL.razmak), ugao: tu, s: tekstKote(e), visina: STIL.tekst } };
}

/** Radijalna kota: kotna linija kroz centar (Ø) ili od centra (R), strelice iznutra vrhom na krugu, tekst iznad
 *  linije na mestu sredine teksta p2 projektovane na pravac kote (bez p2: Ø u centru, R na polovini poluprecnika). */
function crtezRadijalne(e) {
  const k = e.kota, A = k.d15, STIL = stilKote(e);   // stil ove kote (ISO-25 puta razmera)
  const c = k.vrsta === 3 ? { x: (e.p1.x + A.x) / 2, y: (e.p1.y + A.y) / 2 } : e.p1;
  const r = Math.hypot(A.x - c.x, A.y - c.y);
  if (!(r > 1e-9)) return null;
  const u = { x: (A.x - c.x) / r, y: (A.y - c.y) / r }, n = { x: -u.y, y: u.x };
  const na = (p, v, s) => ({ x: p.x + v.x * s, y: p.y + v.y * s });
  const tu = citljiv(Math.atan2(u.y, u.x)), gore = { x: -Math.sin(tu), y: Math.cos(tu) };
  const d = e.p2 ? (e.p2.x - c.x) * u.x + (e.p2.y - c.y) * u.y : (k.vrsta === 3 ? 0 : r / 2);
  const s = tekstKote(e), w = SIRINA_ZNAKA * STIL.tekst * s.length;
  let lo = k.vrsta === 3 ? -r : 0, hi = r;
  if (d > r) hi = d + w / 2;
  if (d < lo) lo = d - w / 2;
  // strelica: vrh na krugu, baza prema centru (iznutra)
  const strela = (V, smer) => { const b = na(V, u, smer * STIL.strelica), w6 = STIL.strelica / 6; return [V, na(b, n, w6), na(b, n, -w6)]; };
  const strelice = k.vrsta === 3 ? [strela(A, -1), strela(e.p1, 1)] : [strela(A, -1)];
  return { duzi: [[na(c, u, lo), na(c, u, hi)]], strelice, tekst: { p: na(na(c, u, d), gore, STIL.razmak), ugao: tu, s, visina: STIL.tekst } };
}

/** Kota kroz preslikavanje (MOVE, COPY, MIRROR, ROTATE, ARRAY): tacke se preslikavaju, ugao prati pravac. */
function preslikajKotu(e, f) {
  const k = JSON.parse(JSON.stringify(e)), STIL = stilKote(e);
  k.p1 = f(e.p1);
  for (const t of ['d13', 'd14', 'd15']) if (e.kota[t]) k.kota[t] = f(e.kota[t]);
  if (jeRadijalna(e.kota)) {
    // sredina teksta opet iznad linije (MIRROR bi je spustio ispod): ista udaljenost duz kote, citljiv ugao
    const c = crtezRadijalne({ ...k, p2: e.p2 ? f(e.p2) : undefined });
    if (c) k.p2 = { x: c.tekst.p.x - Math.sin(c.tekst.ugao) * STIL.tekst / 2, y: c.tekst.p.y + Math.cos(c.tekst.ugao) * STIL.tekst / 2 };
    return k;
  }
  if (e.p2) k.p2 = f(e.p2);
  if (e.kota.vrsta === 0) {
    const o = f({ x: 0, y: 0 }), t = f({ x: Math.cos(e.kota.ugao || 0), y: Math.sin(e.kota.ugao || 0) });
    let ug = Math.atan2(t.y - o.y, t.x - o.x);
    if (ug < 0) ug += Math.PI;   // pravac kote nema smer: [0, pi)
    if (ug >= Math.PI - 1e-9) ug = 0;
    k.kota.ugao = Math.abs(ug - VER) < 1e-9 ? VER : Math.abs(ug) < 1e-9 ? HOR : ug;
  }
  return k;
}

module.exports = { STIL, PROMENLJIVE_STILA, ociscenStil, poljeStila, stilZa, stilKote, razmeraKote, HOR, VER, ZNAK, smerKote, linearna, poravnata, osnovaOdmaka, radijalna, jeRadijalna, ispravna, mera, format, tekstKote, crtez, preslikajKotu };

};
  defs["core/ose.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / core / ose.js
 * Osne linije iz komandi, kao u AutoCAD-u od 2017: CENTERMARK (oznaka centra kruga ili luka) i CENTERLINE (osa izmedju
 * dve ivice). Prepust preko kruga ili preko krajeva ivica je CENTEREXE; u acadiso.dwt je 3,5 mm, sto je u dozvoljenom
 * prepustu ocene (2 do 5 mm, katalog/projekcije.js OSA_PREPUST i katalog/grader.js OSA_SLOBODNO).
 *
 * Granica (namerna): rezultat su obicne duzi na sloju OSE, kao CENTERMARK/CENTERLINE posle EXPLODE, bez procepa krsta
 * (CENTERCROSSGAP) i bez asocijativnosti: pomeren krug ne vuce osu. CENTERLINE crta osu samo izmedju paralelnih ivica
 * (osa valjka ili rupe u nacrtu i bokocrtu); AutoCAD za neparalelne crta simetralu ugla, studio to odbija porukom.
 */

/** CENTEREXE u acadiso.dwt (mm). */
const CENTEREXE = 3.5;
const EPS = 1e-9;

/** Krst kroz centar kruga ili luka: dve duzi [a, b], vodoravna pa uspravna, svaka prelazi krug za ext. */
function oznakaCentra(krug, ext = CENTEREXE) {
  if (!krug || !krug.center || !(krug.r > 0)) return null;
  const { x, y } = krug.center, d = krug.r + ext;
  return [[{ x: x - d, y }, { x: x + d, y }], [{ x, y: y - d }, { x, y: y + d }]];
}

/**
 * Osa izmedju dve paralelne duzi: prava na sredini razmaka, od najnize do najvise projekcije krajeva obe duzi,
 * produzena za ext na oba kraja. null kad duzi nisu paralelne, kad se poklapaju (razmak 0) ili kad nemaju duzinu.
 */
function srednjaLinija(l1, l2, ext = CENTEREXE) {
  const dx = l1.p2.x - l1.p1.x, dy = l1.p2.y - l1.p1.y, L = Math.hypot(dx, dy);
  const ex = l2.p2.x - l2.p1.x, ey = l2.p2.y - l2.p1.y, M = Math.hypot(ex, ey);
  if (L < EPS || M < EPS) return null;
  const ux = dx / L, uy = dy / L;
  if (Math.abs(ux * ey - uy * ex) / M > 1e-9) return null;            // nisu paralelne
  const nx = -uy, ny = ux;
  const o1 = nx * l1.p1.x + ny * l1.p1.y, o2 = nx * l2.p1.x + ny * l2.p1.y;
  if (Math.abs(o1 - o2) < EPS) return null;                             // ista prava
  const o = (o1 + o2) / 2;
  const t = [l1.p1, l1.p2, l2.p1, l2.p2].map((p) => ux * p.x + uy * p.y);
  const a = Math.min(...t) - ext, b = Math.max(...t) + ext;
  const tacka = (s) => ({ x: ux * s + nx * o, y: uy * s + ny * o });
  return [tacka(a), tacka(b)];
}

module.exports = { CENTEREXE, oznakaCentra, srednjaLinija };

};
  defs["katalog/kurikulum.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / katalog / kurikulum.js
 * Jedan redosled AutoCAD bloka: nedelja 0 (PSVT:R screening + remedijalna radionica, F33) i
 * nedelje 1-5 — teme, komande koje se uvode i vezbe iz kataloga.
 *
 * Polaziste je radni nacrt "kicme" (sesija c1796079100542mk99, 20_KURIKULUM_PRESEK.md), uskladjen sa
 * vezbama koje postoje: nedelja n dobija vezbe nivoa n, a komanda se uvodi najkasnije u nedelji prve
 * vezbe koja je trazi. Zato OFFSET, TRIM i LAYER idu u 1. nedelju: vec V02 ima nevidljivu ivicu i
 * trazi OFFSET/TRIM. Anotacija (4.) i list (5.) postoje samo u pravom AutoCAD-u; studio ih nema.
 * Ovo je predlog za odluku profesora, ne potvrdjen raspored predmeta.
 */
const { VEZBE } = require('./vezbe');
const PSVT = require('./psvt');

/** Kako se komanda radi u studiju kad nije komanda iz komandne linije. */
const STUDIO_PUT = Object.freeze({
  OSNAP: 'taster F3 ili dugme OSNAP',
  ORTHO: 'taster F8 ili dugme ORTHO',
  LAYER: 'dugme sloja (Vidljive, Nevidljive, Ose) ili LA: Layer Manager sa sopstvenim slojevima (F87)',
  LINETYPE: 'tip linije ide sa slojem: Nevidljive HIDDEN, Ose CENTER; LT menja tip sopstvenog sloja (F87)',
});

const NEDELJE = Object.freeze([
  {
    n: 1, tema: 'Prostor, preciznost i prve izmene',
    ishod: 'Student crta tacno po merama (koordinate, ORTHO, OSNAP), nevidljivu ivicu stavlja na njen sloj i cita tri pogleda kvadra.',
    uvodi: ['LINE', 'PLINE', 'RECTANG', 'ORTHO', 'OSNAP', 'ZOOM', 'ERASE', 'UNDO', 'REDO', 'OFFSET', 'TRIM', 'LAYER', 'LAYDEL', 'LINETYPE'],
    samoAutocad: ['UNITS', 'interfejs i radni prostor', 'cuvanje .dwg i izvoz .dxf'],
  },
  {
    n: 2, tema: 'Izmene i ponavljanje',
    ishod: 'Student gradi simetrican i ponovljen oblik izmenom postojecih linija umesto crtanja iz pocetka.',
    uvodi: ['MOVE', 'COPY', 'MIRROR', 'ARRAY', 'FILLET', 'CHAMFER', 'EXPLODE', 'ZADATAK1'],
    samoAutocad: ['ROTATE', 'EXTEND'],
  },
  {
    n: 3, tema: 'Organizacija i citanje crteza',
    ishod: 'Student prenosi mere izmedju pogleda konstrukcionim linijama i razlikuje vidljivo od skrivenog u sva tri pogleda.',
    uvodi: ['XLINE', 'LTSCALE'],
    samoAutocad: ['svojstva objekta u Properties (boja, debljina po objektu)'],
  },
  {
    n: 4, tema: 'Anotacija',
    ishod: 'Student kotira i oznacava crtez tako da ga drugi moze izraditi bez pitanja.',
    uvodi: ['DIMLINEAR', 'DIMALIGNED', 'DIMSTYLE', 'TEXT', 'HATCH'],
    samoAutocad: ['BLOCK', 'INSERT'],
  },
  {
    n: 5, tema: 'Kruzni oblici, list i predaja',
    ishod: 'Student crta krug i luk sa osama, stavlja crtez na list u razmeri i predaje PDF i .dxf.',
    uvodi: ['CIRCLE', 'ARC', 'CENTERMARK', 'CENTERLINE', 'DIMDIAMETER', 'DIMRADIUS'],
    samoAutocad: ['LAYOUT', 'viewport u razmeri', 'PLOT u PDF'],
  },
].map((x) => Object.freeze({ ...x, vezbe: VEZBE.filter((v) => v.nivo === x.n).map((v) => v.id) })));

/**
 * Nedelja 0 (pre bloka): PSVT:R screening prostorne vizuelizacije + remedijalna radionica (F33,
 * iz literature 10.18260/1-2--31736 ugrađene u proizvod). Nije deo NEDELJE: vezbe postoje samo
 * u nedeljama 1-5, a nedelja 0 ne uvodi nijednu komandu studija.
 */
const NEDELJA_0 = Object.freeze({
  n: 0,
  tema: 'Provera prostorne vizuelizacije (PSVT:R) i remedijalna radionica',
  ishod: 'Svaki student radi PSVT:R u prvoj nedelji kursa; skor ispod 70% poziva u 4-nedeljnu radionicu prostorne vizuelizacije (Sorby), ucesce u radionici nosi 5% ocene kursa, uz ponovni PSVT:R posle svake faze. Upitnik se radi kao GUI u studiju (dugme "Nedelja 0", F34): skor se cuva u stanje studenta i ulazi u .cadpack manifest (polje nedelja0).',
  izvor: PSVT.IZVOR,
});

/** Nedelja u kojoj se komanda uvodi (0 ako nigde). */
const nedeljaKomande = (k) => (NEDELJE.find((x) => x.uvodi.includes(k)) || { n: 0 }).n;
/** Nedelja vezbe (po nivou). */
const nedeljaVezbe = (id) => (NEDELJE.find((x) => x.vezbe.includes(id)) || { n: 0 }).n;

/**
 * Nesklad kurikuluma: vezba koja trazi komandu uvedenu kasnije ili nigde, komanda bez puta u studiju,
 * komanda studija koja nije uvedena, vezba van nedelja. Prazan niz znaci da je redosled uskladjen.
 * @param {string[]} komandeStudija imena iz studio/komande.js KOMANDE
 */
function nesklad(komandeStudija) {
  const out = [];
  for (const v of VEZBE) {
    const n = nedeljaVezbe(v.id);
    if (!n) out.push(`${v.id}: nije ni u jednoj nedelji`);
    for (const k of v.komande) {
      const m = nedeljaKomande(k);
      if (!m) out.push(`${v.id}: komanda ${k} se nigde ne uvodi`);
      else if (m > n) out.push(`${v.id} (${n}. nedelja): komanda ${k} se uvodi tek u ${m}. nedelji`);
    }
  }
  const studio = new Set(komandeStudija);
  for (const x of NEDELJE) for (const k of x.uvodi) if (!studio.has(k) && !STUDIO_PUT[k]) out.push(`${k} (${x.n}. nedelja): nema je u studiju`);
  for (const k of studio) if (!nedeljaKomande(k)) out.push(`${k}: studio je ima, kurikulum je ne uvodi`);
  return out;
}

/** Komande studija koje nijedna vezba ne trazi (uvedene, ali se ne vezbaju u ocenjenoj vezbi). */
function bezVezbe(komandeStudija) {
  const trazene = new Set(VEZBE.flatMap((v) => v.komande));
  return komandeStudija.filter((k) => !trazene.has(k));
}

/** KURIKULUM.md: jedna tabela po nedeljama + napomene, iz istih podataka koje proverava test. */
function uMarkdown(komandeStudija) {
  const ime = Object.fromEntries(VEZBE.map((v) => [v.id, v.naziv]));
  const red = (x) => {
    const st = x.uvodi.map((k) => (STUDIO_PUT[k] ? `${k} (${STUDIO_PUT[k]})` : k)).join(', ') || '—';
    const vz = x.vezbe.map((id) => `${id} ${ime[id]}`).join('; ') || '—';
    return `| ${x.n} | **${x.tema}**<br>${x.ishod} | ${st} | ${x.samoAutocad.join(', ') || '—'} | ${vz} |`;
  };
  const nes = nesklad(komandeStudija), bv = bezVezbe(komandeStudija);
  return [
    '# Kurikulum AutoCAD bloka: nedelje 0-5',
    '',
    '> Generisano iz `katalog/kurikulum.js` (`npm run kurikulum`, tj. `node tools/gen-kurikulum.js`); testovi `tests/kurikulum.test.js` i `tests/f33-nedelja0.test.js` proveravaju isti sadrzaj. Predlog za odluku profesora, ne potvrdjen raspored predmeta.',
    '',
    '## Nedelja 0 — PSVT:R screening i remedijalna radionica (pre svih vezbi, F33)',
    '',
    `- **${NEDELJA_0.tema}:** ${NEDELJA_0.ishod}`,
    `- Prag poziva u radionicu: PSVT:R skor strogo ispod ${PSVT.PRAG_RADIONICE * 100}%. Radionica nosi ${PSVT.UDIO_U_OCENI * 100}% ocene kursa (max ${PSVT.MAX_BODOVA} bodova — Workshop A = ${PSVT.BODOVI_WORKSHOP_A}, oba workshopa = ${PSVT.MAX_BODOVA}), uz ponovni PSVT:R posle svake radionice.`,
    `- Izvor: ${PSVT.IZVOR} — ${PSVT.CITAT_EFEKTA}.`,
    '',
    'Pravilo za nedelje 1-5: nedelja n dobija vezbe nivoa n; komanda se uvodi najkasnije u nedelji prve vezbe koja je trazi. Komanda koja nije u komandnoj liniji studija ima opisan put (taster ili dugme).',
    '',
    '| Ned. | Tema i ishod | Uvodi se (studio) | Samo u AutoCAD-u | Vezbe u studiju |',
    '|---|---|---|---|---|',
    ...NEDELJE.map(red),
    '',
    `Nesklad: ${nes.length ? nes.join('; ') : 'nema (svaka vezba trazi samo vec uvedene komande, svaka komanda studija je uvedena)'}.`,
    '',
    `Uvedeno u studiju, a nijedna ocenjena vezba ga ne trazi: ${bv.join(', ') || 'nista'}.`,
    '',
  ].join('\n');
}

module.exports = { NEDELJE, NEDELJA_0, STUDIO_PUT, nedeljaKomande, nedeljaVezbe, nesklad, bezVezbe, uMarkdown };

};
  defs["katalog/psvt.js"] = function (module, exports, require) {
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

};
  defs["katalog/upitnik.js"] = function (module, exports, require) {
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

};
  defs["predaja/kote.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / predaja / kote.js
 * Ocena kota (DIMENSION) u .dxf predaji iz AutoCAD-a, odvojeno od ocene geometrije.
 *
 *  - Mera kote se racuna iz tacaka definicije, ne iz bloka *D ni iz koda 42 (R12 ga nema):
 *    rotirana (DIMLINEAR) = projekcija 13->14 na pravac ugla 50; poravnata (DIMALIGNED) = |13->14|;
 *    precnik (DIMDIAMETER) = |10->15|; poluprecnik (DIMRADIUS) = |10->15|, 10 je centar.
 *  - Vezana kota: tacke definicije leze na konturi crteza (duz, luk, krug ili centar kruga/luka),
 *    kao kad se hvataju sa OSNAP END/INT/CEN/QUA. Kota "u vazduhu" ne meri crtez.
 *  - Lazna kota: tekst je zamenjen brojem koji nije izmerena vrednost (tekst sa <> prikazuje meru).
 *  - Potrebne kote za telo: gabariti (sirina, dubina, visina), Ø za svaku razlicitu rupu ili valjak,
 *    R za svako razlicito zaobljenje, krak za svako razlicito zakosenje. Jedna kota ispunjava jednu potrebu.
 *  - Rasturena kota (EXPLODE, predaja/rasturene.js) nije kota: ne ispunjava potrebu i broji se kao losa.
 *  - Poeni = ispunjene / (potrebne + nevezane + lazne + rasturene) * 100: visak losih kota obara ocenu kao visak linija.
 *  - Lanac unutrasnjih mera (preporuka, ne menja poene): kota se preslikava iz crteza u koordinate tela
 *    (pogled iz rasporeda, horizontalna = osa u pogleda, vertikalna = osa v). Po svakoj osi cvorovi su
 *    ivice tela, granice stepenika (celije se tu menjaju) i centri rupa/valjaka (z: dno i vrh valjka).
 *    Cvor je odredjen kad ga lanac kota vezuje za ivicu 0 ili E; centar koncentrican sa zaobljenjem
 *    odredjuje R, centar u simetrali simetricnog tela odredjuje simetrija. Neodredjen cvor, zatvoren
 *    lanac (kota koja sledi iz ostalih) i dvostruka kota su preporuke. Kota u zagradi "(<>)" je pomocna.
 *  Granica: lanac vidi samo horizontalne i vertikalne linearne kote cije su obe tacke na cvoru tela;
 *  kota do kraja zakosenja ili kosa poravnata kota se ne povezuje.
 */
const P = require('../katalog/projekcije');

const TOL = 0.01;   // mm
const VRSTE = ['rotirana', 'poravnata', 'ugaona', 'precnik', 'poluprecnik', 'ugaona 3 tacke', 'ordinata'];
const zaok = (x) => +x.toFixed(3);
const rast = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

/** Izmerena vrednost kote iz tacaka definicije; null za vrste koje se ne mere (ugaona, ordinata) ili nepotpune. */
function meraKote(e) {
  const k = e.kota || {};
  if ((k.vrsta === 0 || k.vrsta === 1) && k.d13 && k.d14) {
    if (k.vrsta === 1) return rast(k.d13, k.d14);
    return Math.abs((k.d14.x - k.d13.x) * Math.cos(k.ugao || 0) + (k.d14.y - k.d13.y) * Math.sin(k.ugao || 0));
  }
  if ((k.vrsta === 3 || k.vrsta === 4) && k.d15 && e.p1) return rast(e.p1, k.d15);
  return null;
}

/**
 * Tekst kote: null kad prikazuje samo izmerenu meru ("" ili <> bez znaka precnika);
 * { broj: null, precnik: true } za "%%c<>": izmerena mera sa znakom precnika, kako se u AutoCAD-u rupa kotira
 * linearnom kotom (pre 03.12.2026 vracano null, pa takva kota nije ispunjavala Ø, a prepisan "%%c15" jeste);
 * inace { broj, precnik } iz zamenjenog teksta.
 */
function zamenaTeksta(tekst) {
  const t = String(tekst || '');
  if (!t.trim()) return null;
  const cist = t.replace(/\\[A-Za-z][^;\\]*;/g, '').replace(/[{}]/g, '');
  const precnik = /%%c|Ø|∅|\\U\+2205/i.test(cist);   // ∅ = \U+2205 posle citanja DXF-a (core/dxf.js izUnicodeKoda)
  if (t.includes('<>')) return precnik ? { broj: null, precnik: true, tekst: t } : null;
  const m = meraIzOznake(cist);
  return { broj: m === null ? null : parseFloat(m.replace(',', '.')), precnik, tekst: t };
}

const BR = '\\d+(?:[.,]\\d+)?', PUTA = '\\s*[x×*]\\s*';
/** [n×]a×ugao°: grupa 1 je krak a (broj komada n i ugao se ne porede). */
const ZAKOS = new RegExp(`^(?:\\d+${PUTA})?(${BR})${PUTA}${BR}\\s*°$`, 'i');
/** Znakovi AutoCAD-a u citljiv oblik: \U+XXXX, %%c -> Ø, %%d -> °, %%p -> ±. */
const znakovi = (t) => String(t).replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/%%c/gi, 'Ø').replace(/%%d/gi, '°').replace(/%%p/gi, '±').trim();
/** Tekst kote je oznaka zakosenja ("2x15x45°", "2x<>x45%%d", "15X45°"): takva kota prvo ispunjava krak zakosenja (F77). */
function oznakaZakosenja(tekst) {
  const cist = String(tekst || '').replace(/\\[A-Za-z][^;\\]*;/g, '').replace(/[{}]/g, '').replace(/<>/g, '1');
  return ZAKOS.test(znakovi(cist));
}

/**
 * Broj iz prepisanog teksta koji treba da bude jednak izmerenoj meri (F77, 12.12.2026).
 * Oznake sa crteza zadatka (katalog/svg.js) pocinju brojem komada, a zakosenje ima i ugao:
 *   "2×15×45°", "2X15X45%%d", "15x45°" -> 15 (krak zakosenja; ugao i broj komada se ne porede),
 *   "4×R8" -> 8, "2×Ø10" / "2x%%c10" -> 10 (broj komada ispred R ili Ø se preskace).
 * Pre F77 uzet je prvi broj ("2×15×45°" -> 2), pa je tacna oznaka proglasavana laznom kotom.
 * Ostalo kao ranije: prvi broj u tekstu ("40x20" -> 40).
 */
function meraIzOznake(cist) {
  const s = znakovi(cist);
  const zakos = s.match(ZAKOS);
  if (zakos) return zakos[1];
  const m = s.replace(new RegExp(`^\\d+${PUTA}(?=[RØ∅])`, 'i'), '').match(/-?\d+(?:[.,]\d+)?/);
  return m ? m[0] : null;
}

const naDuzi = (p, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
  const u = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
  return Math.hypot(a.x + u * dx - p.x, a.y + u * dy - p.y) <= TOL;
};
const uLuku = (e, p) => {
  if (e.type === 'CIRCLE') return true;
  const D = 2 * Math.PI, n = (x) => ((x % D) + D) % D;
  const u = n(Math.atan2(p.y - e.center.y, p.x - e.center.x) - e.startAngle), s = n(e.endAngle - e.startAngle) || D;
  return u <= s + TOL / e.r || u >= D - TOL / e.r;
};
/** Tacka lezi na konturi: na duzi, na luku/krugu ili u centru kruga/luka. */
function naGeometriji(p, ent) {
  return ent.some((e) => (e.type === 'LINE' ? naDuzi(p, e.p1, e.p2)
    : (Math.abs(rast(e.center, p) - e.r) <= TOL && uLuku(e, p)) || rast(e.center, p) <= TOL));
}
const naKrugu = (p, ent, centar) => ent.some((e) => e.type !== 'LINE' && Math.abs(rast(e.center, p) - e.r) <= TOL && uLuku(e, p)
  && (!centar || rast(e.center, centar) <= TOL));

function vezana(e, ent) {
  const k = e.kota;
  if (k.vrsta === 0 || k.vrsta === 1) return naGeometriji(k.d13, ent) && naGeometriji(k.d14, ent);
  if (k.vrsta === 3) return naKrugu(k.d15, ent) && naKrugu(e.p1, ent);
  if (k.vrsta === 4) return naKrugu(k.d15, ent, e.p1);
  return false;
}

// ---- lanac unutrasnjih mera ---------------------------------------------------------------
const OSE = ['x', 'y', 'z'];
const kum = (a) => { const o = [0]; for (const d of a) o.push(o[o.length - 1] + d); return o; };
const blizu = (a, b) => Math.abs(a - b) <= TOL;
const MIR = { x: { PL: 'PD', PD: 'PL', ZL: 'ZD', ZD: 'ZL' }, y: { PL: 'ZL', ZL: 'PL', PD: 'ZD', ZD: 'PD' } };

/** Granica celija na indeksu g ose je stepenik kad se neka celija sa dve strane razlikuje. */
function stepenik(t, osa, g) {
  const n = [t.dx.length, t.dy.length, t.dz.length], a = OSE.indexOf(osa);
  const [o1, o2] = [0, 1, 2].filter((q) => q !== a);
  for (let p = 0; p < n[o1]; p++) for (let q = 0; q < n[o2]; q++) {
    const c = [0, 0, 0], d = [0, 0, 0];
    c[a] = g - 1; d[a] = g; c[o1] = d[o1] = p; c[o2] = d[o2] = q;
    if (P.pun(t, ...c) !== P.pun(t, ...d)) return true;
  }
  return false;
}

/** Telo je ogledalno simetricno po osi x ili y (celije, valjci i uglovi). */
function simetricno(t, osa) {
  const d = t['d' + osa], n = d.length, E = P.opseg(t)[osa];
  if (d.some((v, i) => !blizu(v, d[n - 1 - i]))) return false;
  for (let k = 0; k < t.dz.length; k++) for (let j = 0; j < t.dy.length; j++) for (let i = 0; i < t.dx.length; i++) {
    const m = osa === 'x' ? [t.dx.length - 1 - i, j, k] : [i, t.dy.length - 1 - j, k];
    if (P.pun(t, i, j, k) !== P.pun(t, ...m)) return false;
  }
  const druga = osa === 'x' ? 'y' : 'x', V = t.valjci || [];
  if (!V.every((c) => V.some((q) => q.tip === c.tip && blizu(q.r, c.r) && blizu(q.z0, c.z0) && blizu(q.z1, c.z1)
    && blizu(q[osa], E - c[osa]) && blizu(q[druga], c[druga])))) return false;
  const U = t.uglovi || [];
  return U.every((u) => U.some((q) => q.ugao === MIR[osa][u.ugao] && q.tip === u.tip && blizu(q.r, u.r)));
}

/** Cvorovi ose: [{ v, sta }] sortirano, bez duplikata (prvi opis ostaje). */
function cvoroviOse(t, osa) {
  const E = P.opseg(t)[osa], d = t['d' + osa] || [], B = kum(d), out = [];
  const dodaj = (v, sta) => { if (!out.some((c) => blizu(c.v, v))) out.push({ v: zaok(v), sta }); };
  dodaj(0, 'ivica'); dodaj(E, 'ivica');
  for (let g = 1; g < d.length; g++) if (stepenik(t, osa, g)) dodaj(B[g], 'stepenik');
  if (d.length) dodaj(B[d.length], 'stepenik');
  for (const c of t.valjci || []) {
    const ime = c.tip === 'rupa' ? 'rupe' : 'valjka';
    if (osa === 'z') { dodaj(c.z0, 'dno ' + ime); dodaj(c.z1, 'vrh ' + ime); } else dodaj(c[osa], 'centar ' + ime);
  }
  return out.sort((a, b) => a.v - b.v);
}

/** Kota u koordinatama tela: { osa, pogled, a, b } ili null kad nije horizontalna/vertikalna ili nije ni u jednom pogledu. */
function kotaUTelu(e, raspored, E) {
  const k = e.kota;
  const ug = k.vrsta === 1 ? Math.atan2(k.d14.y - k.d13.y, k.d14.x - k.d13.x) : (k.ugao || 0);
  const hor = Math.abs(Math.sin(ug)) < 1e-6, ver = Math.abs(Math.cos(ug)) < 1e-6;
  if (!hor && !ver) return null;
  for (const [ime, o] of Object.entries(raspored || {})) {
    const PG = P.POGLEDI[ime];
    if (!PG) continue;
    const W = E[PG.u.osa], H = E[PG.v.osa];
    const unutra = (p) => p.x >= o.x - TOL && p.x <= o.x + W + TOL && p.y >= o.y - TOL && p.y <= o.y + H + TOL;
    if (!unutra(k.d13) || !unutra(k.d14)) continue;
    const S = hor ? PG.u : PG.v, L = hor ? W : H;
    const u = (p) => { const r = hor ? p.x - o.x : p.y - o.y; return S.obrni ? L - r : r; };
    return { osa: S.osa, pogled: ime, a: u(k.d13), b: u(k.d14) };
  }
  return null;
}

/**
 * Lanac unutrasnjih mera po osama.
 * @param {object} telo
 * @param {{osa,a,b,mera,pomocna}[]} ivice kote preslikane u telo
 * @returns {{neodredjeni:{osa,mesto,sta}[], zatvoreni:{osa,mera}[], dvostruke:{osa,mera}[]}}
 */
function lanacMera(telo, ivice) {
  const E = P.opseg(telo), out = { neodredjeni: [], zatvoreni: [], dvostruke: [] };
  const UG = P.ugloviSvet(telo).filter((u) => u.tip === 'zaobli');
  for (const osa of OSE) {
    const C = cvoroviOse(telo, osa), roditelj = C.map((_, i) => i);
    const nadji = (i) => (roditelj[i] === i ? i : (roditelj[i] = nadji(roditelj[i])));
    const spoji = (i, j) => { if (i < 0 || j < 0) return true; const a = nadji(i), b = nadji(j); if (a === b) return false; roditelj[a] = b; return true; };
    const ind = (v) => C.findIndex((c) => blizu(c.v, v));
    const vidjene = [];
    for (const iv of ivice.filter((x) => x.osa === osa && !x.pomocna)) {
      const i = ind(iv.a), j = ind(iv.b);
      if (i < 0 || j < 0 || i === j) continue;
      const par = [Math.min(i, j), Math.max(i, j)].join();
      if (vidjene.includes(par)) out.dvostruke.push({ osa, mera: zaok(iv.mera) });
      else if (!spoji(i, j)) out.zatvoreni.push({ osa, mera: zaok(iv.mera) });
      vidjene.push(par);
    }
    // podrazumevano odredjeni (posle kota, da ne prave zatvoren lanac):
    // centar koncentrican sa zaobljenjem (R tangentno na ivice odredjuje centar), centar u simetrali simetricnog tela
    if (osa !== 'z') {
      for (const c of telo.valjci || []) for (const u of UG) {
        if (blizu(c.x, u.X0 + u.sx * u.r) && blizu(c.y, u.Y0 + u.sy * u.r)) spoji(ind(osa === 'x' ? u.X0 : u.Y0), ind(c[osa]));
      }
      const s = ind(E[osa] / 2);
      if (s > 0 && simetricno(telo, osa)) spoji(0, s);
    }
    const kraj = ind(E[osa]);
    C.forEach((c, i) => {
      if (i === 0 || i === kraj) return;
      if (nadji(i) !== nadji(0) && nadji(i) !== nadji(kraj)) out.neodredjeni.push({ osa, mesto: c.v, sta: c.sta });
    });
  }
  return out;
}

/** Kota u zagradi, "(<>)" ili "(35)", je pomocna: ne ulazi u lanac. */
const pomocnaKota = (tekst) => /^\s*\(.*\)\s*$/.test(String(tekst || '').replace(/\\[A-Za-z][^;\\]*;/g, '').replace(/[{}]/g, ''));

/** Potrebne kote za telo vezbe. */
function potrebneKote(telo) {
  const E = P.opseg(telo);
  const out = [
    { oznaka: 'sirina', vrednost: E.x, vrste: [0, 1] },
    { oznaka: 'dubina', vrednost: E.y, vrste: [0, 1] },
    { oznaka: 'visina', vrednost: E.z, vrste: [0, 1] },
  ];
  const jednom = (lista, kljuc, napravi) => {
    const vidjeno = new Map();
    for (const x of lista) { const v = zaok(kljuc(x)); vidjeno.set(v, (vidjeno.get(v) || 0) + 1); }
    for (const [v, n] of vidjeno) out.push(napravi(v, n));
  };
  jednom(telo.valjci || [], (c) => 2 * c.r, (v, n) => ({ oznaka: `${n > 1 ? n + 'x' : ''}Ø${v}`, vrednost: v, vrste: [3], precnik: true }));
  jednom((telo.uglovi || []).filter((u) => u.tip === 'zaobli'), (u) => u.r, (v, n) => ({ oznaka: `${n > 1 ? n + 'x' : ''}R${v}`, vrednost: v, vrste: [4] }));
  jednom((telo.uglovi || []).filter((u) => u.tip === 'zakosi'), (u) => u.r, (v, n) => ({ oznaka: `${n > 1 ? n + 'x' : ''}${v}x45°`, vrednost: v, vrste: [0, 1] }));
  return out;
}

/**
 * Ocena kota.
 * @param {object[]} entiteti svi entiteti DXF-a (uzimaju se DIMENSION u modelu)
 * @param {object[]} kontura LINE/ARC/CIRCLE koji se ocenjuju (bez okvira lista), u koordinatama crteza
 * @param {object} telo telo vezbe (projekcije.teloZa)
 * @param {{obavezne?:boolean, rasturene?:{mera:number|null}[], raspored?:object}} [o] obavezne: vezba je iz nedelje anotacije ili kasnije,
 *   pa crtez bez kota dobija 0; rasturene: kote razbijene sa EXPLODE (predaja/rasturene.js);
 *   raspored: { nacrt:{x,y}, tlocrt, bokocrt } donji levi ugao pogleda, za lanac unutrasnjih mera (preporuke)
 * @returns {null|{poeni, kota, potrebne[], nevezane[], lazne[], rasturene[], neocenjene, greske[], preporuke[], lanac}}
 */
function oceniKote(entiteti, kontura, telo, o = {}) {
  const kote = entiteti.filter((e) => e.type === 'DIMENSION' && e.kota && !e.papir);
  const rasturene = o.rasturene || [];
  if (!kote.length && !rasturene.length && !o.obavezne) return null;
  const potrebne = potrebneKote(telo).map((p) => ({ ...p, ispunjeno: false }));
  const nevezane = [], lazne = [], dobre = [];
  let neocenjene = 0;
  for (const e of kote) {
    const m = meraKote(e);
    if (m === null) { neocenjene++; continue; }
    const z = zamenaTeksta(e.text);
    const opis = { vrsta: VRSTE[e.kota.vrsta], mera: zaok(m), sloj: e.layer, ...(z ? { tekst: z.tekst } : {}) };
    if (!vezana(e, kontura)) { nevezane.push(opis); continue; }
    if (z && z.broj !== null && Math.abs(z.broj - m) > TOL) { lazne.push(opis); continue; }
    dobre.push({ vrsta: e.kota.vrsta, mera: m, precnik: !!(z && z.precnik), zakos: oznakaZakosenja(e.text), e });
  }
  const linijske = dobre.filter((d) => d.vrsta <= 1 && !d.precnik);
  // svaka dobra kota ispunjava najvise jednu potrebu; Ø se prihvata i kao linearna kota sa znakom precnika.
  // F77: prvi prolaz vezuje kotu sa oznakom zakosenja (…x45°) za krak zakosenja, a ostale kote za ostale potrebe;
  // drugi prolaz je slobodan. Bez toga kota "2x15x45°" popuni visinu 15 kad su krak i visina iste mere.
  const zakosP = (p) => /x45°$/.test(p.oznaka);
  for (const strogo of [true, false]) for (const p of potrebne) {
    if (p.ispunjeno) continue;
    const i = dobre.findIndex((d) => Math.abs(d.mera - p.vrednost) <= TOL && (p.vrste.includes(d.vrsta) || (p.precnik && d.precnik && d.vrsta <= 1))
      && (!strogo || d.zakos === zakosP(p)));
    if (i >= 0) { p.ispunjeno = true; dobre.splice(i, 1); }
  }
  const ispunjeno = potrebne.filter((p) => p.ispunjeno).length;
  const greske = [];
  const nema = potrebne.filter((p) => !p.ispunjeno).map((p) => (p.vrste.includes(0) && !/x45°$/.test(p.oznaka) ? `${p.oznaka} ${p.vrednost}` : p.oznaka));
  if (nema.length) greske.push('nedostaje kota: ' + nema.join(', '));
  for (const n of nevezane) greske.push(`kota ${n.mera} (${n.vrsta}) nije vezana za crtez: pocetak pomocne linije nije na ivici, temenu ni centru (OSNAP)`);
  for (const l of lazne) greske.push(`kota ${l.mera} ima prepisan tekst "${l.tekst}" koji nije izmerena vrednost`);
  if (rasturene.length) greske.push(`${rasturene.length} kota je rasturena (EXPLODE): to su linije i tekst, ne kota; vrati UNDO ili kotiraj ponovo`);
  // lanac unutrasnjih mera: preporuke, poeni ostaju isti
  const preporuke = [];
  let lanac = null;
  if (o.raspored && kote.length) {
    const E = P.opseg(telo);
    const ivice = linijske.map((d) => { const k = kotaUTelu(d.e, o.raspored, E); return k && { ...k, mera: d.mera, pomocna: pomocnaKota(d.e.text) }; }).filter(Boolean);
    lanac = lanacMera(telo, ivice);
    const poOsi = (lista, f) => OSE.map((osa) => lista.filter((x) => x.osa === osa)).filter((l) => l.length).forEach(f);
    if (lanac.neodredjeni.length) preporuke.push('odredi polozaj: ' + lanac.neodredjeni.map((n) => `${n.osa} ${n.mesto} (${n.sta})`).join(', ')
      + ': nijedna kota ga ne vezuje za ivicu ni za drugu kotiranu meru (kotiraj u lancu ili od baze)');
    poOsi(lanac.zatvoreni, (l) => preporuke.push(`zatvoren lanac po ${l[0].osa}: kota ${l.map((x) => x.mera).join(', ')} sledi iz ostalih; izostavi je ili je stavi u zagradu kao pomocnu`));
    poOsi(lanac.dvostruke, (l) => preporuke.push(`dvostruka kota po ${l[0].osa}: ${l.map((x) => x.mera).join(', ')} je vec kotirana; svaka mera se kotira jednom`));
  }
  if (neocenjene) greske.push(`${neocenjene} kota (ugaona ili ordinata) se ne ocenjuje`);
  return {
    poeni: Math.round((100 * ispunjeno) / (potrebne.length + nevezane.length + lazne.length + rasturene.length)),
    kota: kote.length,
    potrebne: potrebne.map(({ oznaka, vrednost, ispunjeno: i }) => ({ oznaka, vrednost: zaok(vrednost), ispunjeno: i })),
    nevezane, lazne, rasturene: rasturene.map((k) => ({ mera: k.mera })), neocenjene, greske, preporuke, lanac,
  };
}

module.exports = { oceniKote, potrebneKote, meraKote, zamenaTeksta, oznakaZakosenja, naGeometriji, cvoroviOse, kotaUTelu, lanacMera, simetricno, pomocnaKota, TOL };

};
  defs["predaja/cadpack.js"] = function (module, exports, require) {
'use strict';
/* cad-lab · .cadpack — predaja crteza kao jedan JSON fajl.
 *
 * Sadrzaj: crtez.json (entiteti), crtez.dxf (R12, otvara se u AutoCAD-u), dnevnik.jsonl (svaki potez).
 * Manifest nosi indeks, vezbu, parametre, ocenu studija i za svaki deo broj bajtova + SHA-256 (UTF-8).
 * manifest_sha256 je hes kanonskog JSON-a manifesta (kljucevi sortirani).
 *
 * Granica (tacno izgovorena): hes dokazuje da paket nije menjan POSLE sastavljanja i da delovi odgovaraju
 * manifestu. Ne dokazuje autorstvo: paket se sastavlja u pregledacu studenta. Zato proveri() uvek
 * PONOVO racuna ocenu iz crteza i parametara indeksa, i ne veruje upisanoj oceni.
 *
 * Isti modul radi u Node-u (tools/cadpack-proveri.js, testovi) i u pregledacu (bundle). Bez zavisnosti.
 */
const P = require('../katalog/projekcije');
const G = require('../katalog/grader');
const { VEZBE } = require('../katalog/vezbe');
const RV = require('../katalog/vezbe-ravne');
const DXF = require('../core/dxf');
const KT = require('./kote');
const KOTA = require('../core/kota');
const KUR = require('../katalog/kurikulum');
const PSVT = require('../katalog/psvt.js');
const SR = require('../core/srafura');
const SLB = require('../katalog/slobodno');

const FORMAT = 'cadpack/1';

// ------------------------------------------------------------ SHA-256 (FIPS 180-4), cist JS
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function utf8(str) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
  return Uint8Array.from(Buffer.from(str, 'utf8'));
}

function sha256(input) {
  const msg = typeof input === 'string' ? utf8(input) : input;
  const n = msg.length, blokova = ((n + 9 + 63) >> 6);
  const buf = new Uint8Array(blokova * 64);
  buf.set(msg); buf[n] = 0x80;
  const bitHi = Math.floor(n / 0x20000000), bitLo = (n << 3) >>> 0;
  const dv = new DataView(buf.buffer);
  dv.setUint32(buf.length - 8, bitHi); dv.setUint32(buf.length - 4, bitLo);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x, r) => (x >>> r) | (x << (32 - r));
  for (let off = 0; off < buf.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  return Array.from(H, (x) => x.toString(16).padStart(8, '0')).join('');
}

// ------------------------------------------------------------ pomocno
function kanonski(v) {
  if (Array.isArray(v)) return '[' + v.map(kanonski).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + kanonski(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}

/** entiteti studija -> { nacrt|tlocrt|bokocrt: { vidljive:[seg], nevidljive:[seg], ose:[seg], lukovi:{ vidljive:[luk], nevidljive:[luk], ose?:[luk] } } }
 *  LINE -> duz; CIRCLE -> pun krug { cx, cy, r }; ARC -> { cx, cy, r, a, b } (radijani, CCW). XLINE/RAY se ne ocenjuju.
 *  Sloj NEVIDLJIVE -> nevidljive, OSE -> ose (krug ili luk na sloju OSE dobija lukovi.ose i ocenjuje se kao visak), ostalo -> vidljive. */
const TIP_SLOJA = { NEVIDLJIVE: 'nevidljive', OSE: 'ose' };
function predatoIzEntiteta(ent) {
  const out = {};
  for (const p of ['nacrt', 'tlocrt', 'bokocrt']) out[p] = { vidljive: [], nevidljive: [], ose: [], lukovi: { vidljive: [], nevidljive: [] } };
  for (const e of ent || []) {
    if (!e || !out[e.pogled]) continue;
    const tip = TIP_SLOJA[e.layer] || 'vidljive';
    if (e.type === 'LINE' && e.p1 && e.p2) out[e.pogled][tip].push({ x1: e.p1.x, y1: e.p1.y, x2: e.p2.x, y2: e.p2.y });
    else if ((e.type === 'CIRCLE' || e.type === 'ARC') && e.center && typeof e.r === 'number') {
      const l = { cx: e.center.x, cy: e.center.y, r: e.r };
      if (e.type === 'ARC') { l.a = e.startAngle; l.b = e.endAngle; }
      (out[e.pogled].lukovi[tip] || (out[e.pogled].lukovi[tip] = [])).push(l);
    }
  }
  return out;
}

function ocekivanoZa(vezbaId, indeks, opcije) {
  // ravna vezba (V00): stalne mere, bez tela i parametara; isti grader, crtez je pogled nacrt
  const rv = RV.nadjiRavnu(vezbaId);
  if (rv && rv.id === vezbaId) { const O = RV.ocekivanoRavne(rv); return { v: rv, parametri: {}, telo: null, pogledi: O.pogledi, raspored: O.raspored }; }
  const v = VEZBE.find((x) => x.id === vezbaId);
  if (!v) return null;
  const parametri = P.parametriZa(v, indeks, opcije);
  const telo = P.teloZa(v, parametri), T = P.triProjekcije(telo);
  return { v, parametri, telo, pogledi: T.pogledi, raspored: T.raspored };
}

/** Kota iz studija (core/kota.js: DIMLINEAR, DIMDIAMETER, DIMRADIUS): isti oblik kao DIMENSION iz AutoCAD DXF-a. */
const jeKota = KOTA.ispravna;
/** Od ove nedelje crtez bez kota je nepotpun (isto pravilo kao za .dxf iz AutoCAD-a, predaja/acad.js). */
const NEDELJA_KOTA = KUR.nedeljaKomande('DIMLINEAR') || Infinity;

/**
 * Ocena kota crteza iz studija: kote se vezuju za konturu (LINE, CIRCLE, ARC na svim slojevima, kao OSNAP),
 * potrebne kote i lanac mera po rasporedu metode E. null kad crtez nema kota.
 * Kote u studiju nisu obavezne (za razliku od .dxf iz AutoCAD-a od nedelje kotiranja). Ø se ispunjava kotom
 * precnika (DIMDIAMETER) ili linearnom kotom sa tekstom %%c<>; R kotom poluprecnika (DIMRADIUS, od 04.12.2026).
 * @returns {null|{poeni:number, kota:number, greske:string[], preporuke:string[], potrebne:object[]}}
 */
function oceniKoteStudija(ent, vezbaId, indeks, opcije) {
  const oc = ocekivanoZa(vezbaId, indeks, opcije);
  if (!oc || !oc.telo) return null;   // ravna vezba nema telo: kote se ne ocenjuju
  const sve = ent || [];
  return KT.oceniKote(sve.filter(jeKota), sve.filter(uCrtezu), oc.telo,
    { obavezne: false, raspored: oc.raspored });
}
const ukratko = (k) => ({ poeni: k.poeni, kota: k.kota });

const SLOJEVI = {
  '0': { name: '0', color: 7, linetype: 'CONTINUOUS', lineweight: 25 },
  VIDLJIVE: { name: 'VIDLJIVE', color: 7, linetype: 'CONTINUOUS', lineweight: 50 },
  NEVIDLJIVE: { name: 'NEVIDLJIVE', color: 8, linetype: 'HIDDEN', lineweight: 25 },   // F87: isprekidana u AutoCAD-u (DXF dobija LTYPE HIDDEN)
  OSE: { name: 'OSE', color: 1, linetype: 'CENTER', lineweight: 18 },   // crvena, crta-tacka (DXF dobija LTYPE tabelu sa CENTER)
  KOTE: { name: 'KOTE', color: 3, linetype: 'CONTINUOUS', lineweight: 18 },   // zelena, kao u tests/acad2025/kote.scr
  TEKST: { name: 'TEKST', color: 7, linetype: 'CONTINUOUS', lineweight: 25 },   // F67: TEXT (DT) iz studija
  SRAFURA: { name: 'SRAFURA', color: 8, linetype: 'CONTINUOUS', lineweight: 18 },   // HATCH iz studija, razlozen (R12)
};

/** Slojevi DXF-a: 0, VIDLJIVE i NEVIDLJIVE uvek; OSE i KOTE samo kad crtez ima nesto na njima
 *  (predaja bez ose i bez kota ostaje bajt-ista). Sloj kote koji nije KOTE dobija podrazumevani stil (R12 to dozvoljava). */
function slojeviZa(ent, sopstveni) {
  const s = { '0': SLOJEVI['0'], VIDLJIVE: SLOJEVI.VIDLJIVE, NEVIDLJIVE: SLOJEVI.NEVIDLJIVE };
  if (ent.some((e) => e.layer === 'OSE')) s.OSE = SLOJEVI.OSE;
  if (ent.some((e) => e.layer === 'KOTE')) s.KOTE = SLOJEVI.KOTE;
  if (ent.some((e) => e.layer === 'TEKST')) s.TEKST = SLOJEVI.TEKST;
  if (ent.some((e) => e.layer === 'SRAFURA')) s.SRAFURA = SLOJEVI.SRAFURA;
  // F87: sopstveni slojevi iz Layer Manager-a (samo oni na kojima ima objekata), sa svojom bojom i tipom linije
  for (const e of ent) if (e && e.layer && !s[e.layer] && sopstveni && sopstveni[e.layer]) s[e.layer] = { ...sopstveni[e.layer], name: e.layer };
  // F98: pun CAD menja boju, tip i debljinu osnovnih slojeva (VIDLJIVE...); bez izmene DXF ostaje bajt-isti
  for (const k of Object.keys(s)) if (k !== '0' && SLOJEVI[k] && sopstveni && sopstveni[k]) s[k] = { ...SLOJEVI[k], ...sopstveni[k], name: k };
  return s;
}

/** Sta ulazi u crtez predaje (crtez.json i DXF). Ocenjuju se LINE, CIRCLE i ARC; pomocne prave (XLINE, RAY) ne ulaze. */
const CRTEZ = { LINE: 'linija', CIRCLE: 'krugova', ARC: 'lukova' };
const uCrtezu = (e) => !!(e && CRTEZ[e.type] && (e.type === 'LINE' ? e.p1 && e.p2 : e.center && typeof e.r === 'number'));
/** F67: tekst (TEXT, DT) ide u DXF i na list za stampu; ne ocenjuje se i ne ulazi u crtez.json. */
const jeTekst = (e) => !!(e && e.type === 'TEXT' && e.p1 && Number.isFinite(e.p1.x) && Number.isFinite(e.p1.y) && String(e.text || '').trim());
/** HATCH: ide u DXF (razlozen) i na list za stampu; ne ocenjuje se i ne ulazi u crtez.json. */
const jeSrafura = (e) => !!(e && e.type === 'HATCH' && Array.isArray(e.petlje) && e.petlje.length && e.petlje.every((pe) => Array.isArray(pe) && pe.length > 2));
/**
 * Srafura za DXF R12 (nema objekta HATCH): kao posle EXPLODE u AutoCAD-u. Puna popuna su SOLID cetvorouglovi
 * (trapezi), uzorak su LINE duzi; sve na sloju SRAFURA. Granica: u AutoCAD-u to nije jedan objekat srafure.
 */
function razlozenaSrafura(h) {
  if (h.obrazac === 'SOLID') return SR.trapezi(h.petlje).map((q) => ({ type: 'SOLID', layer: 'SRAFURA', tacke: [q[0], q[1], q[3], q[2]] }));
  return SR.linijeUzorka(h).duzi.map(([p1, p2]) => ({ type: 'LINE', layer: 'SRAFURA', p1, p2 }));
}
/** Objekat za DXF: samo geometrija i sloj (kota: tacke definicije, vrsta, ugao, tekst i razmera kad nije 1, F78). */
function uDxf(e) {
  if (e.type === 'DIMENSION') {
    const k = e.kota, r = KOTA.razmeraKote(e), raz = { ...(r !== 1 ? { razmera: r } : {}), ...KOTA.poljeStila(k.stil) };   // F86: stil iz DIMSTYLE
    if (KOTA.jeRadijalna(k)) {
      return { type: 'DIMENSION', layer: e.layer, p1: e.p1, ...(e.p2 ? { p2: e.p2 } : {}), text: e.text || '',
        kota: { vrsta: k.vrsta, d15: k.d15, ...raz } };
    }
    return { type: 'DIMENSION', layer: e.layer, p1: e.p1, text: e.text || '',
      kota: { vrsta: k.vrsta, ugao: k.ugao || 0, d13: k.d13, d14: k.d14, ...raz } };
  }
  if (e.type === 'LINE') return { type: 'LINE', layer: e.layer, p1: e.p1, p2: e.p2 };
  if (e.type === 'TEXT') return { type: 'TEXT', layer: e.layer || 'TEKST', p1: e.p1, height: e.height, text: String(e.text), ...(e.rotation ? { rotation: e.rotation } : {}) };
  const k = { type: e.type, layer: e.layer, center: e.center, r: e.r };
  return e.type === 'ARC' ? { ...k, startAngle: e.startAngle, endAngle: e.endAngle } : k;
}
const poTipu = (niz) => niz.reduce((m, e) => { if (CRTEZ[e.type]) m[e.type] = (m[e.type] || 0) + 1; return m; }, {});

function bezbednoIme(s) { return String(s).trim().replace(/[^\w-]+/g, '_') || 'bez-indeksa'; }

/**
 * Zaglavlje crtez.dxf paketa (F20): blok ZAGLAVLJE sa ATTDEF poljima i INSERT+ATTRIB, isto kao AutoCAD 2025 R12.
 * U AutoCAD-u dvoklik na zaglavlje (EATTEDIT) upisuje ime; profesor cita indeks iz atributa INDEKS (acad.js oznake).
 * F23: `ime` (upisano klikom na polje IME u studiju) ide kao vrednost polja IME — i u crtez.json i u ATTRIB IME.
 */
function zaglavljePaketa(indeks, vezbaId, ime) {
  const razmera = RV.razmeraZaglavlja(vezbaId);
  return {
    ...(razmera !== 1 ? { razmera } : {}),   // samo vezba u cm (V20); paketi ostalih vezbi ostaju bajt-isti
    polja: [
      { oznaka: 'IME', natpis: 'IME I PREZIME', upit: 'Ime i prezime', vrednost: ime ? String(ime) : '' },
      { oznaka: 'INDEKS', natpis: 'INDEKS', upit: 'Broj indeksa (npr. 2024/0123)', vrednost: String(indeks) },
      { oznaka: 'VEZBA', natpis: 'VEZBA', upit: 'Oznaka vezbe', vrednost: String(vezbaId) },
    ],
  };
}

/**
 * F65: crtez.dxf iz entiteta studija — isti fajl koji ide u .cadpack i koji student preuzima dugmetom "Preuzmi DXF"
 * (i za slobodan crtez, koji nije vezba: tada se jedinica i uvecanje zaglavlja zadaju izricito).
 * Ulaze LINE, CIRCLE, ARC, kote i tekst (F67, sloj TEKST); pomocne prave (XLINE, RAY) ne ulaze.
 * @param {{ent:object[], indeks:string, vezba:string, ime?:string, jedinice?:string, razmeraZaglavlja?:number}} u
 */
function dxfCrteza(u) {
  const ent = (u.ent || []).filter(uCrtezu), kote = (u.ent || []).filter(jeKota), tekst = (u.ent || []).filter(jeTekst);
  const srafure = (u.ent || []).filter(jeSrafura).flatMap(razlozenaSrafura);
  const zaglavlje = zaglavljePaketa(String(u.indeks || '').trim() || 'primer', u.vezba, u.ime);
  if (u.razmeraZaglavlja > 1) zaglavlje.razmera = u.razmeraZaglavlja;
  return DXF.entitiesToDxf({
    entities: [...srafure, ...[...ent, ...kote, ...tekst].map(uDxf)],
    layers: slojeviZa([...ent, ...kote, ...tekst, ...srafure], u.slojevi),
    zaglavlje,
    jedinice: u.jedinice || RV.jedinicaVezbe(u.vezba),
    ltscale: u.ltscale,   // F87: LTSCALE crteza (samo kad nije 1)
  });
}

/** F65: objekti koji idu u DXF i na list za stampu (isto pravilo kao crtez predaje). */
const zaIzlaz = (ent) => (ent || []).filter((e) => uCrtezu(e) || jeKota(e) || jeTekst(e) || jeSrafura(e));

// ------------------------------------------------------------ sastavi
/**
 * F34: opcionalno polje nedelja0 — rezultat ulaznog PSVT:R upitnika nedelje 0
 * (katalog/upitnik.js rezultatNedelja0, GUI u studiju). Ide u manifest kao dokaz
 * (ne kao ocena vezbe): { skor, procenat, tacno, odgovoreno, ukupno, poziv, datum, izvor }.
 * Baca Error ako skor nije u [0,1] ili poziv nije u skladu sa pragom (psvt.js).
 */
function nedelja0Manifest(n0) {
  if (!n0 || typeof n0 !== 'object') throw new Error('cadpack: nedelja0 mora biti objekat');
  const skor = Number(n0.skor);
  if (!Number.isFinite(skor) || skor < 0 || skor > 1) throw new Error(`cadpack: nedelja0.skor mora biti u [0,1], dobijeno: ${n0.skor}`);
  const poziv = n0.poziv;
  if (poziv !== PSVT.pozivURadionicu(skor)) throw new Error(`cadpack: nedelja0.poziv (${poziv}) nije u skladu sa skorom ${skor} (prag ${PSVT.PRAG_RADIONICE})`);
  return {
    skor, procenat: typeof n0.procenat === 'number' ? n0.procenat : Math.round(skor * 1000) / 10,
    tacno: Number(n0.tacno) || 0, odgovoreno: Number(n0.odgovoreno) || 0, ukupno: Number(n0.ukupno) || 0,
    poziv, datum: typeof n0.datum === 'string' ? n0.datum : null, izvor: PSVT.IZVOR,
  };
}

/**
 * @param {{indeks:string, vezba:string, ime?:string, ent:object[], dnevnik:string, kreirano?:string, sesija?:string, alat?:string, nedelja0?:object}} ulaz
 * @returns {{ime:string, tekst:string, paket:object}}
 */
function sastavi(ulaz) {
  if (SLB.jeZadatakBezOcene(ulaz.vezba)) return sastaviBezOcene(ulaz);
  const indeks = String(ulaz.indeks || '').trim();
  const oc = ocekivanoZa(ulaz.vezba, indeks);
  if (!indeks) throw new Error('cadpack: nema indeksa');
  if (!oc) throw new Error('cadpack: nepoznata vezba ' + ulaz.vezba);
  const ent = (ulaz.ent || []).filter(uCrtezu), kote = (ulaz.ent || []).filter(jeKota);
  const r = G.oceni(oc.pogledi, predatoIzEntiteta(ent));
  const ok = oceniKoteStudija([...ent, ...kote], oc.v.id, indeks);
  const n = poTipu(ent);
  const delovi = {
    // F21: crtez.json nosi i zaglavlje (polja IME/INDEKS/VEZBA), isto kao blok ZAGLAVLJE u crtez.dxf;
    // zaglavlje je izvor indeksa/vezbe, ne crtez — ne ulazi u entiteti i ne ocenjuje se
    'crtez.json': JSON.stringify({ format: 'cadlab-crtez/1', jedinice: RV.jedinicaVezbe(oc.v.id), zaglavlje: zaglavljePaketa(indeks, oc.v.id, ulaz.ime), entiteti: kote.length ? [...ent, ...kote] : ent }),
    // F20: zaglavlje kao blok sa atributima (IME/INDEKS/VEZBA), isto kao AutoCAD 2025: u AutoCAD-u dvoklik
    // na zaglavlje (EATTEDIT) upisuje ime, a profesor cita indeks iz atributa INDEKS (predaja/acad.js oznake)
    'crtez.dxf': dxfCrteza({ ent: ulaz.ent, indeks, vezba: oc.v.id, ime: ulaz.ime }),
    'dnevnik.jsonl': String(ulaz.dnevnik || ''),
  };
  const MIME = { 'crtez.json': 'application/json', 'crtez.dxf': 'image/vnd.dxf', 'dnevnik.jsonl': 'application/x-ndjson' };
  const manifest = {
    format: FORMAT,
    alat: ulaz.alat || 'cad-lab studio 0.1',
    indeks, kljuc_indeksa: P.kljucIndeksa(indeks),
    vezba: oc.v.id, nivo: oc.v.nivo, parametri: oc.parametri,
    kreirano: ulaz.kreirano || new Date().toISOString(),
    sesija: ulaz.sesija || null,
    // krugova i lukova se upisuje samo kad ih ima, pa paket sa samim linijama ostaje isti kao pre 03.12.2026
    ocena_studija: { poeni: r.poeni, tacno: r.tacno, pokrivenost: r.pokrivenost, visak: r.visak, linija: n.LINE || 0,
      ...(n.CIRCLE ? { krugova: n.CIRCLE } : {}), ...(n.ARC ? { lukova: n.ARC } : {}), ...(ok ? { kote: ukratko(ok) } : {}) },
    // F34: nedelja 0 (PSVT:R upitnik u studiju) — samo kad student ima sacuvan rezultat
    ...(ulaz.nedelja0 ? { nedelja0: nedelja0Manifest(ulaz.nedelja0) } : {}),
    delovi: Object.keys(delovi).map((ime) => ({ ime, mime: MIME[ime], bajtova: utf8(delovi[ime]).length, sha256: sha256(delovi[ime]) })),
  };
  const paket = { format: FORMAT, manifest, manifest_sha256: sha256(kanonski(manifest)), delovi };
  return { ime: `cadlab-${bezbednoIme(indeks)}-${oc.v.id}.cadpack`, tekst: JSON.stringify(paket, null, 1), paket };
}


// ------------------------------------------------------------ F70: zadatak bez automatske ocene (V21) i prilog iz svog CAD-a
/** Najveci prilog (bajtova): server prima .cadpack do 4 MB, a base64 uvecava fajl za trecinu. */
const MAKS_PRILOG = 2900000;
/** Fajlovi iz sopstvenog CAD-a: nastavak, MIME i prepoznavanje po prvim bajtovima (ne veruje se samo nastavku). */
const PRILOZI = Object.freeze({
  pdf: { mime: 'application/pdf', opis: 'PDF', prepoznaj: (b) => b.length > 4 && String.fromCharCode(b[0], b[1], b[2], b[3], b[4]) === '%PDF-' },
  dwg: { mime: 'image/vnd.dwg', opis: 'DWG (AutoCAD)', prepoznaj: (b) => b.length > 6 && String.fromCharCode(b[0], b[1], b[2], b[3]) === 'AC10' },
  dxf: { mime: 'image/vnd.dxf', opis: 'DXF', prepoznaj: (b) => /\bSECTION\b/.test(String.fromCharCode.apply(null, Array.from(b.subarray(0, Math.min(b.length, 4096))))) },
});
function uBase64(b) {
  if (typeof Buffer !== 'undefined') return Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString('base64');
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}
function izBase64(t) {
  if (typeof Buffer !== 'undefined') return Uint8Array.from(Buffer.from(String(t), 'base64'));
  const s = atob(String(t)), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}
/**
 * Provera fajla pre pakovanja: nastavak .pdf/.dwg/.dxf, sadrzaj odgovara nastavku, velicina do MAKS_PRILOG.
 * @returns {{ok:true, vrsta:string, mime:string} | {ok:false, poruka:string}}
 */
function proveriPrilog(ime, bajtovi) {
  const vrsta = nastavakPriloga(ime);
  const d = PRILOZI[vrsta];
  if (!d) return { ok: false, poruka: porukaVrste(ime) };
  if (!bajtovi || !bajtovi.length) return { ok: false, poruka: 'Fajl je prazan.' };
  if (bajtovi.length > MAKS_PRILOG) return { ok: false, poruka: porukaVelicine(bajtovi.length) };
  if (!d.prepoznaj(bajtovi)) return { ok: false, poruka: `Fajl nema sadržaj ${d.opis} fajla, iako se tako zove. Sačuvaj ga ponovo iz svog programa.` };
  return { ok: true, vrsta, mime: d.mime };
}

// ------------------------------------------------------------ F84 (14.12.2026): pogresan fajl i pogresan papir, pri izboru
// Studentkinja je crtez sacuvala kao Drawing1.bmp: Mac ga je posivio, iPhone ga nije ni pokazao (accept=".pdf,.dwg,.dxf"),
// bez ijedne reci zasto. Druga je PDF stampala na US Letter umesto A3. Sada se bira bilo koji fajl, a Studio odmah kaze sta ne valja.
const nastavakPriloga = (ime) => { const m = /\.([a-z0-9]+)$/i.exec(String(ime || '')); return m ? m[1].toLowerCase() : ''; };
const SLIKE = Object.freeze({ bmp: 'BMP', jpg: 'JPG', jpeg: 'JPG', png: 'PNG', heic: 'HEIC', heif: 'HEIC', gif: 'GIF', tif: 'TIFF', tiff: 'TIFF', webp: 'WEBP' });
const KAKO_FAJL = 'U AutoCAD-u izaberi File → Save As i sačuvaj crtež kao .dwg, ili ga odštampaj (Plot) u PDF.';
const mbTekst = (b) => (b / 1048576).toFixed(1).replace('.', ',');
/** Poruka za fajl koji nije PDF, DWG ni DXF: slika se imenuje kao slika, uz put do ispravnog fajla. */
function porukaVrste(ime) {
  const v = nastavakPriloga(ime), n = String(ime || 'fajl');
  if (SLIKE[v]) return `„${n}“ je slika (${SLIKE[v]}), a ne crtež. Prima se samo PDF, DWG ili DXF. ${KAKO_FAJL}`;
  return `„${n}“ nije PDF, DWG ni DXF${v ? ` (nastavak .${v})` : ''}. Prima se samo PDF, DWG ili DXF. ${KAKO_FAJL}`;
}
function porukaVelicine(bajtova) {
  return `Fajl ima ${mbTekst(bajtova)} MB, a prima se do ${mbTekst(MAKS_PRILOG)} MB. Sačuvaj PDF bez slika ili pošalji DWG; ako ne ide, pošalji fajl mejlom.`;
}
/** Papiri (kraca × duza strana, mm) koje PDF iz AutoCAD-a najcesce nosi. */
const PAPIRI_PDF = Object.freeze([['A4', 210, 297], ['A3', 297, 420], ['A2', 420, 594], ['A1', 594, 841], ['A0', 841, 1189],
  ['Letter', 215.9, 279.4], ['Legal', 215.9, 355.6], ['Tabloid', 279.4, 431.8]]);
/**
 * Format prve strane PDF-a iz /MediaBox (uz /Rotate 90 ili 270). Tolerancija 3 mm.
 * @returns {{sirina:number, visina:number, papir:string|null, polozeno:boolean}|null} null kad recnik strane nije citljiv
 *   (npr. sabijen u object stream): tada nema upozorenja, jer se papir ne zna.
 */
function formatPdfStrane(bajtovi) {
  if (!bajtovi || !bajtovi.length) return null;
  let s = '';
  for (let i = 0; i < bajtovi.length; i += 0x8000) s += String.fromCharCode.apply(null, bajtovi.subarray(i, i + 0x8000));
  const m = /\/MediaBox\s*\[\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*\]/.exec(s);
  if (!m) return null;
  const pt = 25.4 / 72;
  let w = Math.abs(m[3] - m[1]) * pt, h = Math.abs(m[4] - m[2]) * pt;
  const r = /\/Rotate\s+(-?\d+)/.exec(s);
  if (r && Math.abs(Number(r[1])) % 180 === 90) [w, h] = [h, w];
  if (!(w > 0 && h > 0)) return null;
  const kr = Math.min(w, h), du = Math.max(w, h);
  const p = PAPIRI_PDF.find(([, a, b]) => Math.abs(kr - a) <= 3 && Math.abs(du - b) <= 3);
  return { sirina: Math.round(w), visina: Math.round(h), papir: p ? p[0] : null, polozeno: w > h };
}
/** Upozorenje kad PDF nije na papiru koji zadatak trazi (zadatak = {list:'A3', razmeraLista:100}); '' kad je dobar ili se ne zna. */
function upozorenjePapira(strana, zadatak) {
  const list = zadatak && zadatak.list;
  if (!strana || !list || strana.papir === list) return '';
  const p = PAPIRI_PDF.find((x) => x[0] === list);
  const trazi = p ? `${list} (${p[2]} × ${p[1]} mm)` : list;
  const ima = `${strana.papir || 'nestandardnom papiru'} (${strana.sirina} × ${strana.visina} mm, ${strana.polozeno ? 'položeno' : 'uspravno'})`;
  const r = zadatak.razmeraLista ? `, Plot scale 1:${zadatak.razmeraLista} umesto „Fit to paper“` : '';
  return `⚠ PDF je na papiru ${ima}, a zadatak traži ${trazi}. U AutoCAD-u, u Plot izaberi Paper size „ISO ${list}“, Landscape${r}, pa ponovo sačuvaj PDF. Ovaj fajl možeš i da pošalješ, ali list neće biti po zadatku.`;
}
/**
 * Pregled izabranog fajla pre slanja (poziva se cim student izabere fajl).
 * bajtovi: null kad se fajl ne cita (pogresna vrsta ili prevelik: odluka je po imenu i velicini).
 * @returns {{ok:boolean, nivo:'dobro'|'upozorenje'|'lose', poruka:string, strana?:object|null}}
 */
function pregledPriloga(ime, velicina, bajtovi, zadatak) {
  const vrsta = nastavakPriloga(ime);
  if (!PRILOZI[vrsta]) return { ok: false, nivo: 'lose', poruka: porukaVrste(ime) };
  if (velicina > MAKS_PRILOG) return { ok: false, nivo: 'lose', poruka: porukaVelicine(velicina) };
  if (!bajtovi) return { ok: true, nivo: 'dobro', poruka: '' };
  const pv = proveriPrilog(ime, bajtovi);
  if (!pv.ok) return { ok: false, nivo: 'lose', poruka: pv.poruka };
  const strana = vrsta === 'pdf' ? formatPdfStrane(bajtovi) : null;
  const up = upozorenjePapira(strana, zadatak);
  if (up) return { ok: true, nivo: 'upozorenje', poruka: up, strana };
  const opis = PRILOZI[vrsta].opis + (strana && strana.papir ? `, ${strana.papir} ${strana.polozeno ? 'položeno' : 'uspravno'}` : '');
  return { ok: true, nivo: 'dobro', poruka: `✓ „${ime}“ (${opis}, ${mbTekst(velicina)} MB) je spreman za slanje.`, strana };
}

/**
 * .cadpack zadatka bez automatske ocene (V21). Dva oblika:
 *  - crtez iz Studija: crtez.json (linije, krugovi, lukovi, kote), crtez.dxf (i srafura i tekst), dnevnik.jsonl;
 *    manifest.sadrzaj nosi broj linija i povrsine srafura u m² (pomoc profesoru, ne ocena);
 *  - prilog iz svog CAD-a (ulaz.prilog = {ime, bajtovi}): prilog.b64 + manifest.prilog {ime, vrsta, mime, bajtova, sha256}
 *    gde je sha256 otisak samog fajla (proveri() ga dekodira i ponovo racuna).
 * Server Urbanog zurnala prima ga kao svaki .cadpack (vezba V + dve cifre, indeks, delovi, manifest_sha256).
 */
function sastaviBezOcene(ulaz) {
  const indeks = String(ulaz.indeks || '').trim();
  const v = SLB.nadjiSlobodan(ulaz.vezba);
  if (!indeks) throw new Error('cadpack: nema indeksa');
  if (!v || !v.predaja) throw new Error('cadpack: nije zadatak za predaju ' + ulaz.vezba);
  let delovi, MIME, dodatak;
  if (ulaz.prilog) {
    const b = ulaz.prilog.bajtovi instanceof Uint8Array ? ulaz.prilog.bajtovi : Uint8Array.from(ulaz.prilog.bajtovi || []);
    const pr = proveriPrilog(ulaz.prilog.ime, b);
    if (!pr.ok) throw new Error(pr.poruka);
    const ime = String(ulaz.prilog.ime).split(/[\\/]/).pop().slice(-120);
    delovi = { 'prilog.b64': uBase64(b) };
    MIME = { 'prilog.b64': 'text/plain' };
    dodatak = { prilog: { ime, vrsta: pr.vrsta, mime: pr.mime, bajtova: b.length, sha256: sha256(b) } };
  } else {
    const ent = (ulaz.ent || []).filter(uCrtezu), kote = (ulaz.ent || []).filter(jeKota), srafure = (ulaz.ent || []).filter(jeSrafura);
    const zaglavlje = zaglavljePaketa(indeks, v.id, ulaz.ime);
    if (v.razmeraZaglavlja > 1) zaglavlje.razmera = v.razmeraZaglavlja;
    delovi = {
      'crtez.json': JSON.stringify({ format: 'cadlab-crtez/1', jedinice: v.jedinica, zaglavlje, entiteti: kote.length ? [...ent, ...kote] : ent }),
      'crtez.dxf': dxfCrteza({ ent: ulaz.ent, indeks, vezba: v.id, ime: ulaz.ime, jedinice: v.jedinica, razmeraZaglavlja: v.razmeraZaglavlja }),
      'dnevnik.jsonl': String(ulaz.dnevnik || ''),
    };
    MIME = { 'crtez.json': 'application/json', 'crtez.dxf': 'image/vnd.dxf', 'dnevnik.jsonl': 'application/x-ndjson' };
    const n = poTipu(ent);
    dodatak = { sadrzaj: { linija: n.LINE || 0, ...(n.CIRCLE ? { krugova: n.CIRCLE } : {}), ...(n.ARC ? { lukova: n.ARC } : {}), ...(kote.length ? { kota: kote.length } : {}),
      srafura: srafure.length, srafure_m2: srafure.map((h) => +SR.uKvadratneMetre(SR.povrsina(h.petlje), v.jedinica).toFixed(2)),
      spoljne_konture_m2: srafure.map((h) => +SR.uKvadratneMetre(Math.abs(SR.povrsinaSa(h.petlje[0])), v.jedinica).toFixed(2)) } };
  }
  const manifest = {
    format: FORMAT,
    alat: ulaz.alat || 'cad-lab studio 0.1',
    indeks, kljuc_indeksa: P.kljucIndeksa(indeks),
    vezba: v.id, nivo: v.nivo, parametri: {},
    kreirano: ulaz.kreirano || new Date().toISOString(),
    sesija: ulaz.sesija || null,
    ocena_studija: null,
    bez_ocene: true,
    ...dodatak,
    delovi: Object.keys(delovi).map((ime) => ({ ime, mime: MIME[ime], bajtova: utf8(delovi[ime]).length, sha256: sha256(delovi[ime]) })),
  };
  const paket = { format: FORMAT, manifest, manifest_sha256: sha256(kanonski(manifest)), delovi };
  const sufiks = dodatak.prilog ? '-' + dodatak.prilog.vrsta : '';
  return { ime: `cadlab-${bezbednoIme(indeks)}-${v.id}${sufiks}.cadpack`, tekst: JSON.stringify(paket, null, 1), paket };
}

// ------------------------------------------------------------ proveri
/** Kote iz crtez.json i iz crtez.dxf, istim redom: tacke definicije (13/14 ili 15), tacka 10, vrsta, ugao i tekst
 *  (tekst poreden posle Ø/°/± -> %%c/%%d/%%p, jer R12 DXF je ASCII). Vraca listu razlika. */
function razlikaKota(json, dxf) {
  if (json.length !== dxf.length) return [`DXF ima ${dxf.length} kota, crtez.json ${json.length}`];
  const blizu = (a, b) => !!(a && b && Math.abs(a.x - b.x) < 1e-5 && Math.abs(a.y - b.y) < 1e-5);
  const kod = (t) => String(t || '').replace(/Ø/g, '%%c').replace(/°/g, '%%d').replace(/±/g, '%%p').toLowerCase();
  const r = [];
  json.forEach((j, i) => {
    const d = dxf[i], kj = j.kota, kd = d.kota;
    const ug = kj.vrsta === 0 ? Math.abs((kj.ugao || 0) - (kd.ugao || 0)) < 1e-9 : true;
    const tacke = KOTA.jeRadijalna(kj) ? blizu(kj.d15, kd.d15) : blizu(kj.d13, kd.d13) && blizu(kj.d14, kd.d14);
    if (!blizu(j.p1, d.p1) || !tacke || kj.vrsta !== kd.vrsta || !ug || kod(j.text) !== kod(d.text)) {
      r.push(`kota ${i + 1} u DXF-u se razlikuje od crtez.json`);
    }
  });
  return r;
}

function statistikaDnevnika(tekst, kljucIdx, vezba, greske, upoz) {
  const st = { redova: 0, linija: 0, unosa: 0, undo: 0, provera: 0, najbolji: null, pocetak: null, kraj: null, trajanje_min: 0, sesija: 0 };
  const sesije = new Set();
  let preth = null, losRed = 0, tudj = 0, unazad = 0;
  for (const red of String(tekst).split('\n')) {
    if (!red.trim()) continue;
    let d; try { d = JSON.parse(red); } catch (_) { losRed++; continue; }
    st.redova++;
    if (P.kljucIndeksa(d.indeks || '') !== kljucIdx || d.vezba !== vezba) tudj++;
    if (d.sid) sesije.add(d.sid);
    if (d.ev === 'linija' || d.ev === 'pravougaonik') st.linija++;
    if (d.ev === 'unos') st.unosa++;
    if (d.ev === 'undo') st.undo++;
    if (d.ev === 'proveri') { st.provera++; if (st.najbolji == null || d.poeni > st.najbolji) st.najbolji = d.poeni; }
    const t = Date.parse(d.t);
    if (!Number.isNaN(t)) {
      if (preth != null && t < preth) unazad++;
      preth = t; if (st.pocetak == null) st.pocetak = d.t; st.kraj = d.t;
    }
  }
  st.sesija = sesije.size;
  if (st.pocetak) st.trajanje_min = +((Date.parse(st.kraj) - Date.parse(st.pocetak)) / 60000).toFixed(1);
  if (losRed) greske.push(`dnevnik: ${losRed} red(ova) nije JSON`);
  if (tudj) upoz.push(`dnevnik: ${tudj} red(ova) za drugi indeks/vezbu`);
  if (unazad) upoz.push(`dnevnik: vreme ide unazad ${unazad} put(a)`);
  if (!st.redova) upoz.push('dnevnik je prazan');
  return st;
}

/**
 * Proverava .cadpack tekst: format, SHA-256 svakog dela i manifesta, DXF<->JSON, parametre indeksa,
 * i PONOVO ocenjuje crtez. Ne baca izuzetak; vraca { ispravan, greske[], upozorenja[], ... }.
 */
function proveri(tekst) {
  const greske = [], upozorenja = [];
  const izv = { ispravan: false, greske, upozorenja, indeks: null, vezba: null, ocena: null, prijavljeno: null, dnevnik: null, nedelja0: null };
  let pk;
  try { pk = typeof tekst === 'string' ? JSON.parse(tekst) : tekst; } catch (e) { greske.push('nije JSON: ' + e.message); return izv; }
  if (!pk || pk.format !== FORMAT || !pk.manifest || !pk.delovi) { greske.push('nije ' + FORMAT); return izv; }
  const m = pk.manifest;
  izv.indeks = m.indeks; izv.vezba = m.vezba; izv.prijavljeno = m.ocena_studija || null; izv.kreirano = m.kreirano;
  if (sha256(kanonski(m)) !== pk.manifest_sha256) greske.push('manifest_sha256 se ne slaze (manifest menjan)');
  // F34: manifest.nedelja0 (rezultat ulaznog PSVT:R upitnika, nedelja 0) — dokaz, ne ocena vezbe;
  // proverava se samo saglasnost skora i poziva sa pragom iz katalog/psvt.js
  if (m.nedelja0 !== undefined) {
    const n0 = m.nedelja0;
    if (!n0 || typeof n0.skor !== 'number' || !(n0.skor >= 0 && n0.skor <= 1)) greske.push('nedelja0: skor mora biti broj u [0,1]');
    else if (n0.poziv !== PSVT.pozivURadionicu(n0.skor)) greske.push(`nedelja0: poziv (${n0.poziv}) nije u skladu sa skorom ${n0.skor} (prag ${PSVT.PRAG_RADIONICE})`);
    izv.nedelja0 = n0 || null;
  }
  const imena = new Set((m.delovi || []).map((d) => d.ime));
  for (const ime of Object.keys(pk.delovi)) if (!imena.has(ime)) greske.push(`deo ${ime} nije u manifestu`);
  for (const d of m.delovi || []) {
    const s = pk.delovi[d.ime];
    if (typeof s !== 'string') { greske.push(`nedostaje deo ${d.ime}`); continue; }
    if (sha256(s) !== d.sha256) greske.push(`SHA-256 se ne slaze: ${d.ime}`);
    if (utf8(s).length !== d.bajtova) greske.push(`broj bajtova se ne slaze: ${d.ime}`);
  }
  // F70: zadatak bez automatske ocene (V21): prilog iz svog CAD-a se dekodira i proverava otiskom; crtez iz Studija
  // prolazi iste provere celovitosti kao vezbe, ali se ne ocenjuje
  if (m.bez_ocene || SLB.jeZadatakBezOcene(m.vezba)) {
    izv.bez_ocene = true;
    if (!SLB.jeZadatakBezOcene(m.vezba)) greske.push(`vezba ${m.vezba} nije zadatak bez ocene`);
    if (m.prilog) {
      const p = m.prilog;
      let b = null;
      try { b = izBase64(pk.delovi['prilog.b64'] || ''); } catch (_) { greske.push('prilog.b64 nije citljiv'); }
      if (b) {
        if (b.length !== p.bajtova) greske.push(`prilog: ${b.length} bajtova, manifest kaze ${p.bajtova}`);
        if (sha256(b) !== p.sha256) greske.push('prilog: SHA-256 fajla se ne slaze sa manifestom');
        const pr = proveriPrilog(p.ime, b);
        if (!pr.ok) greske.push('prilog: ' + pr.poruka);
      }
      izv.prilog = { ime: p.ime, vrsta: p.vrsta, bajtova: p.bajtova, sha256: p.sha256 };
      izv.bajtoviPriloga = b;
      upozorenja.push(`zadatak bez automatske ocene: prilog ${p.vrsta ? p.vrsta.toUpperCase() : ''} iz sopstvenog CAD-a (${p.ime}), pregleda profesor`);
      izv.ispravan = greske.length === 0;
      return izv;
    }
    upozorenja.push('zadatak bez automatske ocene: crtez iz Studija, pregleda profesor');
    izv.sadrzaj = m.sadrzaj || null;
  }
  // crtez
  let sve = [], kote = [], zagJson = null;
  try {
    const c = JSON.parse(pk.delovi['crtez.json'] || 'null');
    const svi = c && Array.isArray(c.entiteti) ? c.entiteti : [];
    sve = svi.filter(uCrtezu); kote = svi.filter(jeKota);
    zagJson = c && c.zaglavlje && Array.isArray(c.zaglavlje.polja) ? c.zaglavlje : null;
  } catch (_) { greske.push('crtez.json nije citljiv'); }
  const ent = sve.filter((e) => e.type === 'LINE');
  let koteDxf = null, zagDxf = null;
  try {
    const doc = DXF.parseDxfDoc(pk.delovi['crtez.dxf'] || '');
    const dx = doc.entities;
    koteDxf = dx.filter(jeKota);
    const nDxf = poTipu(dx.filter((e) => e.layer !== 'SRAFURA')), nJson = poTipu(sve);   // F70: razlozena srafura nije crtez
    for (const [tip, ime] of Object.entries(CRTEZ)) {
      if ((nDxf[tip] || 0) !== (nJson[tip] || 0)) greske.push(`DXF ima ${nDxf[tip] || 0} ${ime}, crtez.json ${nJson[tip] || 0}`);
    }
    // F21: zaglavlje = blok ZAGLAVLJE sa ATTRIB poljima u crtez.dxf (INSERT se ne broji kao crtez, vec iznad)
    const ins = dx.find((e) => e.type === 'INSERT' && e.blok === 'ZAGLAVLJE' && e.atributi && e.atributi.length);
    if (ins) zagDxf = Object.fromEntries(ins.atributi.map((a) => [String(a.oznaka), String(a.text || '')]));
  } catch (e) { greske.push('crtez.dxf nije citljiv: ' + e.message); }
  // zaglavlje je izvor indeksa/vezbe, ne crtez: proverava se samo saglasnost (F21) — atributi u DXF-u
  // moraju odgovarati manifestu, a crtez.json (kad ga nosi, od F21) atributima u DXF-u
  // Paket iz studija pre 08.12.2026 nosi slova van ASCII kao "?" (stari R12 pisac): "Natasa ?padijer" je isti
  // tekst kao "Natasa Špadijer" i nije greska studenta (cas 07.12.2026: 16 od 64 predaja).
  const staroAscii = (t) => String(t).replace(/[^\x20-\x7E]/g, '?');
  const istoPolje = (dxf, izvor) => dxf === izvor || dxf === staroAscii(izvor);
  if (zagDxf) {
    if (m.indeks && zagDxf.INDEKS !== undefined && !istoPolje(zagDxf.INDEKS, String(m.indeks))) greske.push(`zaglavlje: atribut INDEKS u crtez.dxf je "${zagDxf.INDEKS}", a manifest kaze "${m.indeks}"`);
    if (m.vezba && zagDxf.VEZBA !== undefined && !istoPolje(zagDxf.VEZBA, String(m.vezba))) greske.push(`zaglavlje: atribut VEZBA u crtez.dxf je "${zagDxf.VEZBA}", a manifest kaze "${m.vezba}"`);
  }
  if (zagJson) {
    if (!zagDxf) greske.push('crtez.json ima zaglavlje, a crtez.dxf nema blok ZAGLAVLJE sa atributima');
    else for (const p of zagJson.polja) {
      if (p && p.oznaka && zagDxf[p.oznaka] !== undefined && !istoPolje(zagDxf[p.oznaka], String(p.vrednost || ''))) {
        greske.push(`zaglavlje: atribut ${p.oznaka} u crtez.dxf je "${zagDxf[p.oznaka]}", u crtez.json "${p.vrednost || ''}"`);
      }
    }
  }
  izv.zaglavlje = zagDxf ? { blok: 'ZAGLAVLJE', polja: zagDxf } : null;
  // parametri i ponovna ocena (ne veruje se upisanoj oceni)
  let oc = ocekivanoZa(m.vezba, m.indeks || ''), staroSeme;
  // F41: do 07.12.2026 seme zadatka je bio zapis indeksa ("91/2026" i "91/26" su davali razlicite mere). Predaja
  // iz tog vremena se ocenjuje po merama koje je student tada dobio, uz upozorenje; ostalo je greska kao i pre.
  if (oc && kanonski(oc.parametri) !== kanonski(m.parametri)) {
    const st = ocekivanoZa(m.vezba, m.indeks || '', { doslovno: true });
    if (st && kanonski(st.parametri) === kanonski(m.parametri)) { oc = st; staroSeme = { doslovno: true }; upozorenja.push('zadatak po zapisu indeksa (predaja pre 07.12.2026): mere su one koje je student tada dobio'); }
  }
  if (izv.bez_ocene) { /* F70: nema automatske ocene */ }
  else if (!oc) greske.push('nepoznata vezba ' + m.vezba);
  else {
    if (kanonski(oc.parametri) !== kanonski(m.parametri)) greske.push('parametri ne odgovaraju indeksu (crtano za drugi indeks?)');
    const r = G.oceni(oc.pogledi, predatoIzEntiteta(sve));   // linije, krugovi i lukovi, kao u studiju
    izv.ocena = { poeni: r.poeni, tacno: r.tacno, pokrivenost: r.pokrivenost, visak: r.visak, linija: ent.length,
      pogledi: Object.fromEntries(Object.entries(r.pogledi).map(([k, q]) => [k, q.tacno])), razlika: G.razlikaNaCrtezu(r) };
    // ose (F20): isti saveti kao u DXF predaji — npr. kratka osa kad student skrati osu (LENGTHEN/TRIM) u studiju
    const A = require('./acad');
    for (const s of A.savetOsa(izv.ocena.razlika, sve)) upozorenja.push('ose, savet: ' + s);
    if (izv.prijavljeno && izv.prijavljeno.poeni !== r.poeni) greske.push(`upisana ocena ${izv.prijavljeno.poeni} != ponovo izracunata ${r.poeni}`);
    // kote: ponovo ocenjene iz crtez.json (ne veruje se upisanim poenima kota)
    const ok = oceniKoteStudija([...sve, ...kote], m.vezba, m.indeks || '', staroSeme);
    izv.kote = ok;
    const upisano = izv.prijavljeno && izv.prijavljeno.kote;
    if (upisano && (!ok || upisano.poeni !== ok.poeni || upisano.kota !== ok.kota)) greske.push(`upisane kote ${upisano.poeni} poena (${upisano.kota} kota) != ponovo izracunato ${ok ? ok.poeni + ' poena (' + ok.kota + ' kota)' : 'bez ocene kota'}`);
    if (!upisano && ok && kote.length) greske.push('crtez ima kote, a manifest nema ocenu kota');
    if (ok) upozorenja.push(`kote: ${ok.poeni} poena (${ok.kota} kota)` + (ok.greske.length ? '; ' + ok.greske.join('; ') : ''));
    if (ok && ok.preporuke.length) upozorenja.push('kote, preporuka: ' + ok.preporuke.join('; '));
    // kote u DXF-u (od 04.12.2026): iste tacke, vrsta, ugao i tekst kao u crtez.json, i ista ocena kota iz DXF-a;
    // predaja pre toga ima kote samo u crtez.json, pa je DXF bez kota samo upozorenje
    if (koteDxf && koteDxf.length) {
      for (const g of razlikaKota(kote, koteDxf)) greske.push(g);
      const od = oceniKoteStudija([...sve, ...koteDxf], m.vezba, m.indeks || '', staroSeme);
      if (ok && od && (od.poeni !== ok.poeni || od.kota !== ok.kota)) greske.push(`kote iz crtez.dxf ${od.poeni} poena (${od.kota} kota) != iz crtez.json ${ok.poeni} poena (${ok.kota} kota)`);
    } else if (kote.length) upozorenja.push(`crtez.dxf ne nosi kote (predaja pre 04.12.2026): ${kote.length} kota je samo u crtez.json`);
    izv.koteDxf = koteDxf ? koteDxf.length : null;
  }
  izv.dnevnik = statistikaDnevnika(pk.delovi['dnevnik.jsonl'] || '', P.kljucIndeksa(m.indeks || ''), m.vezba, greske, upozorenja);
  izv.ispravan = greske.length === 0;
  return izv;
}

module.exports = { dxfCrteza, zaIzlaz, jeTekst, jeSrafura, razlozenaSrafura, MAKS_PRILOG, PRILOZI, proveriPrilog, porukaVrste, formatPdfStrane, upozorenjePapira, pregledPriloga, sastaviBezOcene, uBase64, izBase64, FORMAT, sha256, kanonski, sastavi, proveri, nedelja0Manifest, predatoIzEntiteta, ocekivanoZa, oceniKoteStudija, jeKota, NEDELJA_KOTA, utf8, zaglavljePaketa };

};
  defs["studio/otvori-paket.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / studio / otvori-paket.js — F93: crtez iz .cadpack paketa nazad u Studio (bez DOM-a).
 *
 * Student koji je izgubio crtez u pregledacu (drugi racunar, obrisano skladiste) otvara svoj .cadpack (preuzet dugmetom
 * „Preuzmi .cadpack“ ili dobijen od profesora mejlom) i dobija crtez nazad, kao OPEN u AutoCAD-u. Posle toga radi
 * „Iz Zadatka 1“, Ctrl+C / Ctrl+V i dalje crtanje kao da crtez nikad nije nestao.
 *
 * Odakle se sta vraca (paket se ne menja):
 *  - crtez.json: LINE, CIRCLE, ARC i kote (DIMENSION) tacno kako ih je Studio sacuvao;
 *  - crtez.dxf: tekst (TEXT) i srafure, jer oni ne ulaze u crtez.json. Srafura je u DXF-u R12 razlozena (kao posle
 *    EXPLODE): puna popuna su SOLID trapezi, uzorak su LINE duzi na sloju SRAFURA. Puna popuna se ponovo sastavlja u
 *    HATCH SOLID (spajanjem trapeza u konturu sa ostrvima). Granica srafure sa uzorkom nije u paketu: trazi se ponovo
 *    u crtezu od sredine duzi (kao „Pick internal point“), a obrazac, ugao i skala iz duzi; HATCH se prihvata samo kad
 *    daje tacno duzi iz paketa. Kad granice vise nema (zid pomeren posle srafure), duzi dobijaju uske trake kao granicu:
 *    izgled je isti, povrsina se ne racuna.
 * Granice (tacno izgovorene): sopstveni slojevi su u paketu vec prevedeni u slojeve vezbe, polilinije u linije, dve
 * srafure koje se dodiruju postaju jedna, a dvaput srafirana oblast jednom. Linije uzorka se ne vracaju kao LINE: usle
 * bi u crtez.json, a provera paketa ih u DXF-u ne broji (sloj SRAFURA), pa bi sledeca predaja bila odbijena.
 * Prilog iz svog CAD-a (PDF, DWG, DXF) se ne otvara: to je fajl drugog programa.
 */
const PK = require('../predaja/cadpack');
const DXF = require('../core/dxf');
const SR = require('../core/srafura');

/** Najveci tekst paketa koji se cita (server prima do 4 MB). */
const NAJVECI_PAKET = 6 * 1024 * 1024;
const SLOJ_SRAFURE = 'SRAFURA';

const broj = (v) => typeof v === 'number' && Number.isFinite(v);
const tacka = (p) => !!(p && broj(p.x) && broj(p.y));
const kopija = (o) => JSON.parse(JSON.stringify(o));

/** Objekat iz crtez.json koji Studio ume da prikaze (ostalo se preskace i broji). */
function ispravanObjekat(e) {
  if (!e || typeof e !== 'object') return false;
  if (e.type === 'LINE') return tacka(e.p1) && tacka(e.p2);
  if (e.type === 'CIRCLE') return tacka(e.center) && broj(e.r) && e.r > 0;
  if (e.type === 'ARC') return tacka(e.center) && broj(e.r) && e.r > 0 && broj(e.startAngle) && broj(e.endAngle);
  if (e.type === 'DIMENSION') return tacka(e.p1) && PK.jeKota(e);
  return false;
}

// ------------------------------------------------------------ srafura: SOLID trapezi -> HATCH SOLID
const R6 = (v) => Math.round(v * 1e6) / 1e6;
const kt = (x, y) => R6(x) + ',' + R6(y);
const povrsinaPetlje = (pe) => { let s = 0; for (let i = 0; i < pe.length; i++) { const a = pe[i], b = pe[(i + 1) % pe.length]; s += a.x * b.y - b.x * a.y; } return s / 2; };

/** SOLID iz DXF-a (temena 1,2,3,4 = q0,q1,q3,q2 trapeza iz SR.trapezi) -> trapez sa vodoravnim osnovama, ili null. */
function trapezIzSolida(s) {
  const t = [s.p1, s.p2, s.p3, s.p4];
  if (!t.every(tacka)) return null;
  const ya = R6(s.p1.y), yb = R6(s.p3.y);
  if (R6(s.p2.y) !== ya || R6(s.p4.y) !== yb || !(yb > ya)) return null;
  const xa0 = R6(s.p1.x), xa1 = R6(s.p2.x), xb0 = R6(s.p3.x), xb1 = R6(s.p4.x);
  if (xa1 < xa0 || xb1 < xb0) return null;
  return { ya, yb, xa0, xa1, xb0, xb1 };
}
const povrsinaTrapeza = (t) => ((t.xa1 - t.xa0) + (t.xb1 - t.xb0)) * (t.yb - t.ya) / 2;
const konturaTrapeza = (t) => [{ x: t.xa0, y: t.ya }, { x: t.xa1, y: t.ya }, { x: t.xb1, y: t.yb }, { x: t.xb0, y: t.yb }]
  .filter((z, i, a) => i === 0 || kt(z.x, z.y) !== kt(a[i - 1].x, a[i - 1].y))
  .filter((z, i, a) => !(i === a.length - 1 && kt(z.x, z.y) === kt(a[0].x, a[0].y)));

/** Grupe trapeza koji se dodiruju (zajednicka osnova duzine > 0 ili zajednicka bocna stranica). */
function grupe(tr) {
  const otac = tr.map((_, i) => i);
  const koren = (i) => { while (otac[i] !== i) { otac[i] = otac[otac[i]]; i = otac[i]; } return i; };
  const spoji = (a, b) => { a = koren(a); b = koren(b); if (a !== b) otac[a] = b; };
  const naVisini = new Map();   // y -> { gore: [i] (trapezi cija je donja osnova na y), dole: [i] (gornja osnova na y) }
  const nivo = (y) => { if (!naVisini.has(y)) naVisini.set(y, { gore: [], dole: [] }); return naVisini.get(y); };
  tr.forEach((t, i) => { nivo(t.ya).gore.push(i); nivo(t.yb).dole.push(i); });
  for (const { gore, dole } of naVisini.values()) {
    for (const i of dole) for (const j of gore) {
      const a = tr[i], b = tr[j];
      if (Math.min(a.xb1, b.xa1) - Math.max(a.xb0, b.xa0) > 1e-9) spoji(i, j);
    }
  }
  const strane = new Map();
  tr.forEach((t, i) => {
    for (const k of [kt(t.xa1, t.ya) + '|' + kt(t.xb1, t.yb), kt(t.xa0, t.ya) + '|' + kt(t.xb0, t.yb)]) {
      if (strane.has(k)) spoji(i, strane.get(k)); else strane.set(k, i);
    }
  });
  const m = new Map();
  tr.forEach((_, i) => { const r = koren(i); if (!m.has(r)) m.set(r, []); m.get(r).push(tr[i]); });
  return [...m.values()];
}

/** Izbaci teme koje lezi na pravoj izmedju suseda (strana trapeza podeljena na vise traka). */
function bezSuvisnih(pe) {
  let t = pe.slice(), promena = true;
  while (promena && t.length > 3) {
    promena = false;
    for (let i = 0; i < t.length && t.length > 3; i++) {
      const a = t[(i - 1 + t.length) % t.length], b = t[i], c = t[(i + 1) % t.length];
      const cr = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      const duz = Math.hypot(c.x - a.x, c.y - a.y) || 1;
      if (Math.abs(cr) / duz < 1e-7 && ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)) >= 0) { t.splice(i, 1); i--; promena = true; }
    }
  }
  return t;
}

function uPoligonu(p, pe) {
  let u = false;
  for (let i = 0, j = pe.length - 1; i < pe.length; j = i++) {
    const a = pe[i], b = pe[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) u = !u;
  }
  return u;
}

/**
 * Kontura grupe trapeza: ivice koje nisu zajednicke dvama trapezima, spojene u petlje. Spoljne petlje idu suprotno
 * kazaljci (povrsina > 0), ostrva u smeru kazaljke. Vraca [[spoljna, ...ostrva], ...] ili null kad se povrsina ne slaze.
 */
function konturaGrupe(tr) {
  const ivice = new Map();   // "od|do" -> [od, do]
  const dodaj = (a, b) => {
    const ka = kt(a.x, a.y), kb = kt(b.x, b.y);
    if (ka === kb) return;
    const obrnuto = kb + '|' + ka;
    if (ivice.has(obrnuto)) { ivice.delete(obrnuto); return; }
    ivice.set(ka + '|' + kb, [a, b]);
  };
  // bocne stranice (suprotno kazaljci: desna nagore, leva nadole)
  for (const t of tr) { dodaj({ x: t.xa1, y: t.ya }, { x: t.xb1, y: t.yb }); dodaj({ x: t.xb0, y: t.yb }, { x: t.xa0, y: t.ya }); }
  // vodoravne osnove: na svakoj visini deo pokriven samo odozdo (gornja osnova, ide nalevo) ili samo odozgo (donja, nadesno)
  const nivoi = new Map();
  const nivo = (y) => { if (!nivoi.has(y)) nivoi.set(y, { odozdo: [], odozgo: [] }); return nivoi.get(y); };
  for (const t of tr) { if (t.xb1 > t.xb0) nivo(t.yb).odozdo.push([t.xb0, t.xb1]); if (t.xa1 > t.xa0) nivo(t.ya).odozgo.push([t.xa0, t.xa1]); }
  for (const [y, { odozdo, odozgo }] of nivoi) {
    const xs = [...new Set([...odozdo, ...odozgo].flat())].sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i++) {
      const x0 = xs[i], x1 = xs[i + 1], xm = (x0 + x1) / 2;
      const d = odozdo.some(([a, b]) => a <= xm && xm <= b), g = odozgo.some(([a, b]) => a <= xm && xm <= b);
      if (d && !g) dodaj({ x: x1, y }, { x: x0, y });
      else if (g && !d) dodaj({ x: x0, y }, { x: x1, y });
    }
  }
  // spajanje u petlje
  const izlazi = new Map();
  for (const [k, [a, b]] of ivice) { const ka = kt(a.x, a.y); if (!izlazi.has(ka)) izlazi.set(ka, []); izlazi.get(ka).push({ k, a, b }); }
  const iskorisceno = new Set(), petlje = [];
  for (const [k0] of ivice) {
    if (iskorisceno.has(k0)) continue;
    const pe = [];
    let iv = ivice.get(k0), kljuc = k0;
    for (let korak = 0; korak <= ivice.size; korak++) {
      iskorisceno.add(kljuc); pe.push(iv[0]);
      const sledece = (izlazi.get(kt(iv[1].x, iv[1].y)) || []).find((x) => !iskorisceno.has(x.k));
      if (!sledece) break;
      kljuc = sledece.k; iv = [sledece.a, sledece.b];
    }
    if (pe.length >= 3) petlje.push(bezSuvisnih(pe));
  }
  const spoljne = petlje.filter((pe) => povrsinaPetlje(pe) > 0).map((pe) => ({ pe, A: povrsinaPetlje(pe), ostrva: [] }));
  const ostrva = petlje.filter((pe) => povrsinaPetlje(pe) < 0);
  for (const o of ostrva) {
    const p = { x: (o[0].x + o[1].x) / 2, y: (o[0].y + o[1].y) / 2 };
    const okvir = spoljne.filter((s) => uPoligonu(p, s.pe)).sort((a, b) => a.A - b.A)[0];
    if (!okvir) return null;
    okvir.ostrva.push(o);
  }
  const ukupno = tr.reduce((s, t) => s + povrsinaTrapeza(t), 0);
  const dobijeno = spoljne.reduce((s, x) => s + x.A + x.ostrva.reduce((z, o) => z + povrsinaPetlje(o), 0), 0);
  if (Math.abs(ukupno - dobijeno) > 1e-6 * Math.max(1, ukupno) + 1e-6) return null;
  return spoljne.map((s) => [s.pe, ...s.ostrva]);
}

/** HATCH SOLID iz SOLID trapeza crtez.dxf. Grupa cija se kontura ne slozi ostaje kao trapezi (svaki svoj HATCH): isti izgled. */
function srafureIzSolida(solidi) {
  const trapezi = [], ostali = [];
  const vidjeni = new Set();   // ista oblast srafirana dva puta: isti trapezi bi se po pravilu parnosti ponistili
  for (const s of solidi) { const t = trapezIzSolida(s); const k = t && [t.ya, t.yb, t.xa0, t.xa1, t.xb0, t.xb1].join(); if (t && vidjeni.has(k)) continue; if (t) { vidjeni.add(k); trapezi.push(t); } else if ([s.p1, s.p2, s.p3, s.p4].every(tacka)) ostali.push([s.p1, s.p2, s.p4, s.p3]); }
  const petlje = [];
  let rastavljeno = 0;
  for (const g of grupe(trapezi)) {
    const k = konturaGrupe(g);
    if (k) petlje.push(...k);
    else { rastavljeno += g.length; for (const t of g) petlje.push([konturaTrapeza(t)]); }
  }
  for (const q of ostali) petlje.push([q.map((z) => ({ x: R6(z.x), y: R6(z.y) }))]);
  const hatch = petlje.filter((pe) => pe[0].length >= 3).map((pe) => {
    const p = pe.map((l) => l.map((z) => ({ x: R6(z.x), y: R6(z.y) })));
    return { type: 'HATCH', obrazac: 'SOLID', skala: 1, ugao: 0, petlje: p, layer: SLOJ_SRAFURE, povrsina: +SR.povrsina(p).toFixed(6) };
  });
  return { hatch, rastavljeno: rastavljeno + ostali.length };
}

// ------------------------------------------------------------ srafura sa uzorkom: LINE duzi -> HATCH ANSI31 / ANSI37
// Granica nije u paketu, ali je srafura nastala iz granice crteza („Pick internal point“, SR.granicaOdTacke). Zato se
// granica ponovo trazi od sredine duzi uzorka u vracenom crtezu, a obrazac, ugao i skala iz pravca i razmaka duzi.
// Srafura se prihvata samo kad SR.linijeUzorka za tu granicu daje TACNO duzi iz paketa (sve nadjene, nijedna visak).
const TOL_DUZI = 1e-3;
const ugaoDuzi = (a, b) => { let t = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI; t = ((t % 180) + 180) % 180; return t > 180 - 1e-7 ? 0 : t; };
const ISTI_PRAVAC = (t1, t2) => { const d = Math.abs(t1 - t2) % 180; return Math.min(d, 180 - d) < 1e-3; };
const zaokruzi = (v, korak) => Math.round(v / korak) * korak;
/** Broj kakav je student verovatno upisao (ceo, pa hiljaditi deo), ako je dovoljno blizu. */
function upisaniBroj(v) {
  const c = Math.round(v); if (Math.abs(v - c) < 1e-3 * Math.max(1, Math.abs(v))) return c;
  const h = zaokruzi(v, 1e-3); if (Math.abs(v - h) < 1e-5 * Math.max(1, Math.abs(v))) return +h.toFixed(3);
  return v;
}
const SKALE = [1, 2, 5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 0.5, 0.25, 0.2, 0.1, 3, 4, 6, 8, 12, 2.5, 7.5, 150, 200];

/** Grupe duzi (union-find): isti pravac, susedne linije uzorka (razmak <= 1,5 najmanjeg u pravcu) koje se preklapaju po duzini ili su razmaknute najvise dva razmaka. */
function grupeDuzi(L) {
  const razmak = {}, otac = L.map((l) => l.i), koren = (i) => { while (otac[i] !== i) { otac[i] = otac[otac[i]]; i = otac[i]; } return i; };
  const spoji = (a, b) => { a = koren(a); b = koren(b); if (a !== b) otac[a] = b; };
  const porodice = new Map();
  for (const l of L) { const k = zaokruzi(l.t, 1e-3).toFixed(3); if (!porodice.has(k)) porodice.set(k, []); porodice.get(k).push(l); }
  for (const niz of porodice.values()) {
    const th = (niz[0].t * Math.PI) / 180, c = Math.cos(th), s = Math.sin(th);
    const r = niz.map((l) => { const xa = l.a.x * c + l.a.y * s, xb = l.b.x * c + l.b.y * s; return { i: l.i, y: -l.m.x * s + l.m.y * c, x0: Math.min(xa, xb), x1: Math.max(xa, xb) }; });
    const ys = [...new Set(r.map((q) => zaokruzi(q.y, 1e-3)))].sort((a, b) => a - b);
    let d = Infinity;
    for (let k = 1; k < ys.length; k++) if (ys[k] - ys[k - 1] > 1e-3) d = Math.min(d, ys[k] - ys[k - 1]);
    if (!Number.isFinite(d)) d = 1;
    for (const l of niz) razmak[l.i] = d;
    const korpe = new Map();
    for (const q of r) { const k = Math.round(q.y / d); if (!korpe.has(k)) korpe.set(k, []); korpe.get(k).push(q); }
    for (const [k, niz2] of korpe) {
      for (const susedna of [niz2, korpe.get(k + 1) || [], korpe.get(k + 2) || []]) {
        for (const a of niz2) for (const b of susedna) {
          if (a === b || Math.abs(a.y - b.y) > 1.5 * d) continue;
          if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > -2 * d) spoji(a.i, b.i);   // i zid pod uglom: susedna linija je pomerena za razmak
        }
      }
    }
  }
  const grupa = {};
  for (const l of L) grupa[l.i] = koren(l.i);
  return { grupa, razmak };
}

function srafureIzLinija(linije, crtez) {
  const L = linije.map((l, i) => ({ i, a: l.p1, b: l.p2, m: { x: (l.p1.x + l.p2.x) / 2, y: (l.p1.y + l.p2.y) / 2 }, t: ugaoDuzi(l.p1, l.p2) }));
  const ziva = new Set(L.map((l) => l.i)), neuspeh = new Set();
  const mreza = new Map(), kg = (x, y) => Math.round(x * 10) + ',' + Math.round(y * 10);
  for (const l of L) { const k = kg(l.m.x, l.m.y); if (!mreza.has(k)) mreza.set(k, []); mreza.get(k).push(l.i); }
  const blizu = (p, q) => Math.abs(p.x - q.x) < TOL_DUZI && Math.abs(p.y - q.y) < TOL_DUZI;
  function nadji(a, b) {
    const mx = Math.round(((a.x + b.x) / 2) * 10), my = Math.round(((a.y + b.y) / 2) * 10);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const j of mreza.get((mx + dx) + ',' + (my + dy)) || []) {
        if (!ziva.has(j)) continue;
        const l = L[j];
        if ((blizu(l.a, a) && blizu(l.b, b)) || (blizu(l.a, b) && blizu(l.b, a))) return j;
      }
    }
    return -1;
  }
  const granica = crtez.filter((e) => e.type === 'LINE' || e.type === 'ARC' || e.type === 'CIRCLE');
  // grupe susednih duzi istog pravca (susedne linije uzorka koje se preklapaju po duzini): jedna oblast srafure.
  // Oblast koja vise nije zatvorena ne trazi se iznova za svaku svoju duz: neuspeh iskljucuje i susedne duzi iste grupe
  // (do tri razmaka), a posle 6 neuspeha cela grupa ide u trake.
  const { grupa, razmak: razmakDuzi } = grupeDuzi(L), neuspesi = new Map();
  const odustani = (s) => {
    const g = grupa[s.i], n = (neuspesi.get(g) || 0) + 1, r = 3 * razmakDuzi[s.i] + Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) / 2;
    neuspesi.set(g, n); neuspeh.add(s.i);
    for (const j of ziva) if (grupa[j] === g && (n >= 6 || Math.hypot(L[j].m.x - s.m.x, L[j].m.y - s.m.y) <= r)) neuspeh.add(j);
  };
  // granica se trazi samo medju objektima oko grupe duzi (okvir grupe uvecan za pola i dva razmaka): oblast srafure
  // obuhvata sve svoje duzi; ako je granica ipak veca, uzorak se nece poklopiti i grupa ide u trake (ne gresi se)
  const okviri = new Map();
  for (const l of L) {
    const o = okviri.get(grupa[l.i]) || { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, d: razmakDuzi[l.i] };
    for (const z of [l.a, l.b]) { o.x0 = Math.min(o.x0, z.x); o.x1 = Math.max(o.x1, z.x); o.y0 = Math.min(o.y0, z.y); o.y1 = Math.max(o.y1, z.y); }
    okviri.set(grupa[l.i], o);
  }
  const okvirObjekta = (e) => (e.type === 'LINE' ? { x0: Math.min(e.p1.x, e.p2.x), x1: Math.max(e.p1.x, e.p2.x), y0: Math.min(e.p1.y, e.p2.y), y1: Math.max(e.p1.y, e.p2.y) }
    : { x0: e.center.x - e.r, x1: e.center.x + e.r, y0: e.center.y - e.r, y1: e.center.y + e.r });
  const granicaOkviri = granica.map(okvirObjekta);
  function okolina(s) {
    const o = okviri.get(grupa[s.i]), w = o.x1 - o.x0, h = o.y1 - o.y0, m = 2 * o.d + 0.5 * Math.max(w, h);
    return granica.filter((_, k) => { const b = granicaOkviri[k]; return b.x1 >= o.x0 - m && b.x0 <= o.x1 + m && b.y1 >= o.y0 - m && b.y0 <= o.y1 + m; });
  }
  const out = [];
  let pokusaja = 0;
  const pokusajiGrupe = new Map();
  /** Probni HATCH: vraca indekse duzi ako uzorak tacno pokriva duzi iz paketa, inace null. */
  function probaj(h) {
    const lu = SR.linijeUzorka(h);
    if (lu.greska || !lu.duzi.length) return null;
    const nadjene = new Set();
    for (const [a, b] of lu.duzi) {
      if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-6) continue;
      const j = nadji(a, b);
      if (j < 0 || nadjene.has(j)) return null;
      nadjene.add(j);
    }
    return nadjene.size ? nadjene : null;
  }
  for (const s of L) {
    if (!ziva.has(s.i) || neuspeh.has(s.i)) continue;
    // K13 N87+N88: prag po grupi (24) + siri ukupni bezbednosni prag (600) da rane guste grupe ne odseku ostale
    const gId = grupa[s.i], pg = (pokusajiGrupe.get(gId) || 0) + 1;
    if (pg > 24) { neuspeh.add(s.i); continue; }
    if (++pokusaja > 600) break;
    pokusajiGrupe.set(gId, pg);
    const g = SR.granicaOdTacke(okolina(s), s.m);
    if (g.greska) { odustani(s); continue; }
    const petlje = g.petlje.map((pe) => pe.map((z) => ({ x: R6(z.x), y: R6(z.y) })));
    const okv = SR.iviceOd(petlje).flat().reduce((o, z) => ({ x0: Math.min(o.x0, z.x), x1: Math.max(o.x1, z.x), y0: Math.min(o.y0, z.y), y1: Math.max(o.y1, z.y) }), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });
    const unutra = [...ziva].filter((j) => { const p = L[j].m; return p.x >= okv.x0 && p.x <= okv.x1 && p.y >= okv.y0 && p.y <= okv.y1 && SR.uSrafuri({ petlje }, p); });
    const paralelne = unutra.filter((j) => ISTI_PRAVAC(L[j].t, s.t));
    const druga = unutra.some((j) => ISTI_PRAVAC(L[j].t, s.t + 90));
    const th = (s.t * Math.PI) / 180, pomak = (p) => -p.x * Math.sin(th) + p.y * Math.cos(th);
    const pomaci = [...new Set(paralelne.map((j) => zaokruzi(pomak(L[j].m), 1e-4)))].sort((x, y) => x - y);
    let razmak = Infinity;
    for (let k = 1; k < pomaci.length; k++) if (pomaci[k] - pomaci[k - 1] > 1e-3) razmak = Math.min(razmak, pomaci[k] - pomaci[k - 1]);
    const skale = [...new Set([...(Number.isFinite(razmak) ? [upisaniBroj(razmak / 3.175)] : []), ...SKALE])];
    const ugaoSt = upisaniBroj((((s.t - 45) % 180) + 180) % 180) % 180;
    let uspeh = null;
    for (const obrazac of druga ? ['ANSI37', 'ANSI31'] : ['ANSI31']) {
      for (const skala of skale) {
        const k = pomak(s.m) / (3.175 * skala);
        if (Math.abs(k - Math.round(k)) > 1e-3) continue;   // ishodiste uzorka je 0,0: linija lezi na celom broju razmaka
        const h = { type: 'HATCH', obrazac, skala, ugao: +((ugaoSt * Math.PI) / 180).toFixed(12), petlje, layer: SLOJ_SRAFURE };
        const n = probaj(h);
        if (n) { uspeh = { h, n }; break; }
      }
      if (uspeh) break;
    }
    if (!uspeh) { for (const j of paralelne) neuspeh.add(j); odustani(s); continue; }
    for (const j of uspeh.n) ziva.delete(j);
    uspeh.h.povrsina = +SR.povrsina(uspeh.h.petlje).toFixed(6);
    out.push(uspeh.h);
  }
  const ostale = [...ziva].map((j) => L[j]);
  const trake = srafureOdTraka(ostale);
  return { hatch: out, trake: trake.hatch, ostale: trake.ostale.map((l) => linije[l.i]) };
}

/** Duzi na istoj liniji uzorka koje se preklapaju (ista oblast srafirana dva puta) postaju jedna: trake se ne smeju
 *  preklapati, jer bi se po pravilu parnosti ponistile. */
function bezPreklopa(red, d) {
  const redovi = new Map();
  for (const r of red) { const k = Math.round(r.y / d); if (!redovi.has(k)) redovi.set(k, []); redovi.get(k).push({ ...r }); }
  const out = [];
  for (const niz of redovi.values()) {
    niz.sort((a, b) => a.x0 - b.x0);
    let tek = null;
    for (const r of niz) {
      if (tek && r.x0 < tek.x1 - 1e-6) tek.x1 = Math.max(tek.x1, r.x1);
      else { if (tek) out.push(tek); tek = r; }
    }
    if (tek) out.push(tek);
  }
  return out;
}

/**
 * Linije uzorka cija se granica vise ne nalazi u crtezu (student je posle srafure pomerio ili obrisao zid): svaka duz
 * dobija traku oko sebe (do pola razmaka na obe strane), pa HATCH ANSI31 sa tim trakama kao petljama daje tacno tu duz.
 * Izgled je isti; granica srafure je priblizna (trake), a povrsina se ne racuna (0). Jedna srafura po pravcu i razmaku.
 */
function srafureOdTraka(L) {
  const porodice = new Map();
  for (const l of L) {
    const k = zaokruzi(l.t, 1e-3).toFixed(3);
    if (!porodice.has(k)) porodice.set(k, []);
    porodice.get(k).push(l);
  }
  const hatch = [], ostale = [];
  for (const grupa of porodice.values()) {
    const t = grupa[0].t, th = (t * Math.PI) / 180, c = Math.cos(th), s = Math.sin(th);
    const rot = (p) => ({ x: p.x * c + p.y * s, y: -p.x * s + p.y * c }), nazad = (p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c });
    const red = grupa.map((l) => { const a = rot(l.a), b = rot(l.b); return { l, y: (a.y + b.y) / 2, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x) }; });
    const ys = [...new Set(red.map((r) => zaokruzi(r.y, 1e-4)))].sort((a, b) => a - b);
    let d = Infinity;
    for (let k = 1; k < ys.length; k++) if (ys[k] - ys[k - 1] > 1e-3) d = Math.min(d, ys[k] - ys[k - 1]);
    // skala: razmak susednih linija, inace uobicajena skala za koju linija lezi na celom broju razmaka
    const naCelom = (sk) => red.every((r) => { const k = r.y / (3.175 * sk); return Math.abs(k - Math.round(k)) < 1e-3; });
    let skala = Number.isFinite(d) && naCelom(upisaniBroj(d / 3.175)) ? upisaniBroj(d / 3.175) : SKALE.find(naCelom);
    if (!skala && red.length === 1) { const k = Math.max(1, Math.round(Math.abs(red[0].y) / (3.175 * 10))); skala = Math.abs(red[0].y) / (3.175 * k); }
    if (!skala || !(skala > 0)) { ostale.push(...grupa); continue; }
    // traka do pola razmaka: i posle MOVE (ishodiste uzorka ostaje 0,0) svaka traka i dalje sece tacno jednu liniju uzorka
    const e = 0.4999 * Math.min(3.175 * skala, Number.isFinite(d) ? d : Infinity);
    const spojeno = bezPreklopa(red, 3.175 * skala);
    const petlje = spojeno.map((r) => [{ x: r.x0, y: r.y - e }, { x: r.x1, y: r.y - e }, { x: r.x1, y: r.y + e }, { x: r.x0, y: r.y + e }]
      .map(nazad).map((z) => ({ x: R6(z.x), y: R6(z.y) })));
    // K13 N87+N88: povrsina ostaje 0 (tacna kontura nepoznata, F93 ugovor), procenjenaPovrsina nosi zbir nepreklapajucih traka
    const procenjenaPovrsina = +spojeno.reduce((s, r) => s + Math.max(0, r.x1 - r.x0) * (2 * e), 0).toFixed(6);
    const ugaoSt = upisaniBroj((((t - 45) % 180) + 180) % 180) % 180;
    hatch.push({ type: 'HATCH', obrazac: 'ANSI31', skala, ugao: +((ugaoSt * Math.PI) / 180).toFixed(12), petlje, layer: SLOJ_SRAFURE, povrsina: 0, procenjenaPovrsina, trake: true });
  }
  return { hatch, ostale };
}

// ------------------------------------------------------------ paket -> crtez
const kljucLinije = (e) => [kt(e.p1.x, e.p1.y), kt(e.p2.x, e.p2.y)].sort().join('|');

/**
 * Procita .cadpack tekst i vrati crtez za Studio. Ne baca izuzetak.
 * Vraca { greska } ili { indeks, vezba, ime, ent (bez id), dnevnik, ispravan, greskeProvere[], manifestSha, kreirano,
 *   broj: { linija, krugova, lukova, kota, tekstova, srafura, linijaSrafure, preskoceno } }.
 */
function crtezIzPaketa(tekst) {
  if (typeof tekst !== 'string' || !tekst.trim()) return { greska: 'Fajl je prazan.' };
  if (tekst.length > NAJVECI_PAKET) return { greska: 'Fajl je prevelik za .cadpack.' };
  let pk;
  try { pk = JSON.parse(tekst); } catch (_) { return { greska: 'Ovo nije .cadpack fajl (nije čitljiv kao paket Studija).' }; }
  if (!pk || pk.format !== PK.FORMAT || !pk.manifest || !pk.delovi) return { greska: 'Ovo nije .cadpack fajl iz Studija.' };
  const m = pk.manifest;
  if (m.prilog) return { greska: `Ovaj paket nosi fajl „${m.prilog.ime}“ iz tvog CAD programa, ne crtež iz Studija. Otvori taj fajl u programu u kom si ga napravio.` };
  if (typeof pk.delovi['crtez.json'] !== 'string') return { greska: 'U paketu nema crteža (crtez.json).' };
  let c;
  try { c = JSON.parse(pk.delovi['crtez.json']); } catch (_) { return { greska: 'Crtež u paketu je oštećen (crtez.json nije čitljiv).' }; }
  const sirovi = c && Array.isArray(c.entiteti) ? c.entiteti : [];
  const n = { linija: 0, krugova: 0, lukova: 0, kota: 0, tekstova: 0, srafura: 0, linijaSrafure: 0, preskoceno: 0 };
  const ent = [];
  for (const e of sirovi) {
    if (!ispravanObjekat(e)) { n.preskoceno++; continue; }
    const k = kopija(e); delete k.id;
    ent.push(k);
    if (e.type === 'LINE') n.linija++; else if (e.type === 'CIRCLE') n.krugova++; else if (e.type === 'ARC') n.lukova++; else n.kota++;
  }
  // tekst i srafure su samo u crtez.dxf
  let dxf = null;
  if (typeof pk.delovi['crtez.dxf'] === 'string') { try { dxf = DXF.parseDxfDoc(pk.delovi['crtez.dxf']); } catch (_) { dxf = null; } }
  let rastavljeno = 0;
  if (dxf && Array.isArray(dxf.entities)) {
    const linijeJson = new Set(ent.filter((e) => e.type === 'LINE' && e.layer === SLOJ_SRAFURE).map(kljucLinije));
    const solidi = [], uzorak = [], tekstovi = [];
    for (const e of dxf.entities) {
      if (e.type === 'TEXT' && tacka(e.p1) && String(e.text || '').trim()) {
        tekstovi.push({ type: 'TEXT', p1: { x: e.p1.x, y: e.p1.y }, height: broj(e.height) && e.height > 0 ? e.height : 2.5, rotation: broj(e.rotation) ? e.rotation : 0, text: String(e.text), layer: e.layer || 'TEKST' });
      } else if (e.type === 'SOLID' && e.layer === SLOJ_SRAFURE) solidi.push(e);
      else if (e.type === 'LINE' && e.layer === SLOJ_SRAFURE && tacka(e.p1) && tacka(e.p2) && !linijeJson.has(kljucLinije(e))) uzorak.push(e);
    }
    const s = srafureIzSolida(solidi), u = srafureIzLinija(uzorak, ent);
    ent.push(...s.hatch, ...u.hatch, ...u.trake, ...tekstovi);
    n.tekstova = tekstovi.length; n.srafura = s.hatch.length + u.hatch.length + u.trake.length; n.srafuraTrake = u.trake.length; rastavljeno = s.rastavljeno;
    // linije uzorka bez nadjene granice se ne vracaju: kao LINE bi usle u crtez.json, a server ih u DXF-u ne broji (sloj SRAFURA)
    n.linijaSrafure = u.ostale.length;
  }
  for (const e of ent) if (!e.pogled) e.pogled = 'nacrt';
  const polja = (c && c.zaglavlje && Array.isArray(c.zaglavlje.polja)) ? c.zaglavlje.polja : [];
  const ime = String((polja.find((p) => p && p.oznaka === 'IME') || {}).vrednost || '').trim();
  const pr = PK.proveri(pk);
  return {
    indeks: String(m.indeks || '').trim(), vezba: String(m.vezba || ''), ime, ent, broj: n,
    dnevnik: typeof pk.delovi['dnevnik.jsonl'] === 'string' ? pk.delovi['dnevnik.jsonl'] : '',
    ispravan: !!pr.ispravan, greskeProvere: pr.greske || [], manifestSha: pk.manifest_sha256 || null, kreirano: m.kreirano || null,
    bezDxf: !dxf, rastavljeno,
  };
}

/** Kratak opis vracenog crteza za poruku studentu. */
function opis(r) {
  const b = r.broj, d = [];
  if (b.linija) d.push(`${b.linija} linija`);
  if (b.lukova) d.push(`${b.lukova} lukova`);
  if (b.krugova) d.push(`${b.krugova} krugova`);
  if (b.kota) d.push(`${b.kota} kota`);
  if (b.tekstova) d.push(`${b.tekstova} tekstova`);
  if (b.srafura) d.push(`${b.srafura} šrafura`);
  return d.join(', ') || 'prazan crtež';
}

module.exports = { crtezIzPaketa, opis, srafureIzSolida, srafureIzLinija, konturaGrupe, trapezIzSolida, NAJVECI_PAKET };

};
  defs["predaja/rasturene.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / predaja / rasturene.js
 * Rasturene kote (EXPLODE) u .dxf predaji: prepoznaje ih da ne bi usle u konturu crteza.
 *
 * Kota razbijena sa EXPLODE u AutoCAD-u 2025 ostaje na sloju same kote (KOTE, 0 ili VIDLJIVE) kao:
 *  - SOLID strelice: teme 1 i 2 su osnova, teme 3 = 4 je vrh;
 *  - kotna linija: LINE koja pocinje u sredini osnove (ili u vrhu) strelice, na osi strelice;
 *  - pomocne linije: LINE normalne na osu strelice koje prolaze kroz njen vrh (linearna kota);
 *  - polica: kratka LINE nastavljena na slobodan kraj kotne linije (Ø i R sa tekstom napolju);
 *  - krstic centra: dve kratke normalne LINE sa sredinom u centru kruga/luka na osi strelice;
 *  - MTEXT (u R12 INSERT) sa tekstom mere: ne ocenjuje se ni ovako ni onako.
 * Dokaz: tests/acad2025/rasturene.scr (V01 sa tri DIMLINEAR i V16 sa DIMLINEAR, DIMDIAMETER, DIMRADIUS).
 *
 * Pravilo sloja: sve LINE/ARC/CIRCLE/LWPOLYLINE na sloju cije ime kaze "kota" (KOTE, KOTA, KOTIRANJE,
 * DIM, DIMENSION...) ne ulaze u konturu, bez obzira na oblik.
 * Strelice drugog oblika (kosa crtica, tacka, otvorena, prazna) ostaju posle EXPLODE kao INSERT standardnog bloka
 * (_Oblique, _ArchTick, _Dot, _Open, _ClosedBlank...) i prepoznaju se i van sloja kota.
 * Granica: blok strelice sa korisnickim imenom (DIMBLK = MOJA) se ne prepoznaje van sloja kota.
 */

const SLOJ_KOTA = /^(KOT[AEI]?|KOTIRANJE|KOTE?_.*|DIM.*|DIMENSIONS?|MERE|MJERE)$/i;
const EPS = 1e-3;

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const duz = (v) => Math.hypot(v.x, v.y);
const rast = (a, b) => duz(sub(a, b));
const vek = (a, b) => a.x * b.y - a.y * b.x;
const skal = (a, b) => a.x * b.x + a.y * b.y;

/**
 * Standardni blokovi strelica AutoCAD-a (DIMBLK, DIMBLK1/2, DIMLDRBLK). Posle EXPLODE kota sa takvom strelicom
 * ostavlja INSERT bloka: tacka umetanja je vrh, osa X bloka (ugao 50) pokazuje od kote ka vrhu, razmera (41) je
 * velicina strelice (DIMASZ x DIMSCALE). Dokaz: tests/acad2025/strelice.scr (_Oblique, _ArchTick, _Dot, _Open,
 * _ClosedBlank; 2018 i R12). Blok sa korisnickim imenom se ne prepoznaje.
 */
const BLOK_STRELICE = /^_?(CLOSEDFILLED|CLOSEDBLANK|CLOSED|DOT|DOTSMALL|DOTBLANK|ARCHTICK|OBLIQUE|OPEN|OPEN30|OPEN90|ORIGIN|ORIGIN2|SMALL|BOXBLANK|BOXFILLED|DATUMBLANK|DATUMFILLED|INTEGRAL|NONE)$/i;

/** Strelica iz SOLID trougla ili INSERT bloka strelice: { vrh, osnova (sredina), osa (jedinicni, od osnove ka vrhu), L } ili null. */
function strelica(e) {
  if (e.type === 'INSERT') {
    if (!e.p1 || !BLOK_STRELICE.test(e.blok || '')) return null;
    const L = Math.abs(e.razmera === undefined ? 1 : e.razmera), a = e.startAngle || 0;
    if (L < EPS) return null;
    const osa = { x: Math.cos(a), y: Math.sin(a) };
    return { vrh: e.p1, osnova: { x: e.p1.x - L * osa.x, y: e.p1.y - L * osa.y }, osa, L, e, blok: e.blok };
  }
  if (e.type !== 'SOLID' || !e.p1 || !e.p2 || !e.p3) return null;
  const p4 = e.p4 || e.p3;
  if (rast(e.p3, p4) > EPS) return null;            // cetvorougao, nije strelica
  const vrh = e.p3, osnova = { x: (e.p1.x + e.p2.x) / 2, y: (e.p1.y + e.p2.y) / 2 };
  const L = rast(vrh, osnova), sirina = rast(e.p1, e.p2);
  if (L < EPS || sirina >= L * 1.5) return null;    // vrh mora biti dalje od osnove nego sto je osnova siroka
  const d = sub(vrh, osnova);
  return { vrh, osnova, osa: { x: d.x / L, y: d.y / L }, L, e };
}

/** Rastojanje tacke p od prave kroz tacku a sa jedinicnim pravcem u. */
const odPrave = (p, a, u) => Math.abs(vek(u, sub(p, a)));
/** Tacka p lezi na duzi a-b (tolerancija t). */
function naDuzi(p, a, b, t) {
  const d = sub(b, a), L2 = skal(d, d);
  const u = L2 ? Math.max(0, Math.min(1, skal(sub(p, a), d) / L2)) : 0;
  return Math.hypot(a.x + u * d.x - p.x, a.y + u * d.y - p.y) <= t;
}
const pravac = (e) => { const d = sub(e.p2, e.p1), L = duz(d); return L ? { x: d.x / L, y: d.y / L } : null; };

/**
 * Pronalazi rasturene kote medju entitetima modela.
 * @param {object[]} entiteti entiteti DXF-a (parseDxfDoc)
 * @returns {{ izuzeti: Set<object>, kote: {vrsta:string, mera:number|null, sloj:string}[], linija:number }}
 *   izuzeti: entiteti koji ne ulaze u konturu; kote: jedna stavka po rasturenoj koti (mera = rastojanje vrhova
 *   para strelica, null za Ø/R sa jednom strelicom); linija: broj izuzetih LINE.
 */
function nadjiRasturene(entiteti) {
  const model = entiteti.filter((e) => !e.papir);
  const strelice = model.map(strelica).filter(Boolean);
  const izuzeti = new Set();
  if (!strelice.length) return { izuzeti, kote: [], linija: 0 };
  const linije = model.filter((e) => e.type === 'LINE' && e.p1 && e.p2 && rast(e.p1, e.p2) > EPS);
  const kotne = new Map();   // LINE -> strelica
  for (const s of strelice) {
    izuzeti.add(s.e);
    const t = Math.max(EPS, s.L * 0.01);
    for (const l of linije) {
      const u = pravac(l);
      // kotna linija: na osi strelice, jedan kraj u osnovi ili vrhu
      if (Math.abs(vek(u, s.osa)) <= 1e-3 && odPrave(l.p1, s.vrh, s.osa) <= t
        && [l.p1, l.p2].some((p) => rast(p, s.osnova) <= t || rast(p, s.vrh) <= t)) { kotne.set(l, s); izuzeti.add(l); continue; }
      // pomocna linija: normalna na osu, prolazi kroz vrh
      if (Math.abs(skal(u, s.osa)) <= 1e-3 && naDuzi(s.vrh, l.p1, l.p2, t)) { izuzeti.add(l); s.pomocna = true; }
    }
  }
  // polica: kratka linija nastavljena na slobodan kraj kotne linije (jedan korak, ne lanac)
  for (const [k, s] of kotne) {
    const slobodan = [k.p1, k.p2].find((p) => rast(p, s.osnova) > s.L * 0.01 + EPS && rast(p, s.vrh) > s.L * 0.01 + EPS);
    if (!slobodan) continue;
    for (const l of linije) {
      if (izuzeti.has(l) || rast(l.p1, l.p2) > 1.5 * s.L + EPS) continue;
      if (rast(l.p1, slobodan) <= EPS || rast(l.p2, slobodan) <= EPS) izuzeti.add(l);
    }
  }
  // krstic centra: dve kratke normalne linije sa istom sredinom, na osi neke strelice, u centru kruga/luka
  const centri = model.filter((e) => (e.type === 'CIRCLE' || e.type === 'ARC') && e.center).map((e) => e.center);
  const sredina = (l) => ({ x: (l.p1.x + l.p2.x) / 2, y: (l.p1.y + l.p2.y) / 2 });
  for (const s of strelice) {
    const t = Math.max(EPS, s.L * 0.01);
    const kratke = linije.filter((l) => !izuzeti.has(l) && rast(l.p1, l.p2) <= 2 * s.L + EPS);
    for (const c of centri) {
      if (odPrave(c, s.vrh, s.osa) > t) continue;
      const tu = kratke.filter((l) => rast(sredina(l), c) <= t);
      const ima = (f) => tu.some((l) => f(Math.abs(pravac(l).x)));
      if (ima((x) => x > 1 - 1e-3) && ima((x) => x < 1e-3)) tu.forEach((l) => izuzeti.add(l));
    }
  }
  // kote: par suprotnih strelica na istoj pravoj = linearna kota ako oba vrha imaju pomocnu liniju,
  // ili Ø unutar kruga ako je sredina izmedju vrhova centar kruga; sama strelica = Ø ili R sa tekstom napolju.
  // (Ø i R na istom pravcu kroz centar nisu par: nemaju pomocne linije, a sredina im nije centar.)
  const krugovi = model.filter((e) => (e.type === 'CIRCLE' || e.type === 'ARC') && e.center && e.r > 0);
  const upar = (a, b) => (a.pomocna && b.pomocna) || krugovi.some((c) => rast(c.center, { x: (a.vrh.x + b.vrh.x) / 2, y: (a.vrh.y + b.vrh.y) / 2 }) <= Math.max(EPS, a.L * 0.01)
    && Math.abs(rast(a.vrh, b.vrh) - 2 * c.r) <= Math.max(EPS, a.L * 0.01));
  const kote = [], uzete = new Set();
  for (const a of strelice) {
    if (uzete.has(a)) continue;
    uzete.add(a);
    const t = Math.max(EPS, a.L * 0.01);
    // druga strana iste kote: najbliza suprotno okrenuta strelica na istoj pravoj (strelice unutra ili spolja)
    const b = strelice.filter((x) => !uzete.has(x) && skal(x.osa, a.osa) < -1 + 1e-3 && odPrave(x.vrh, a.vrh, a.osa) <= t && upar(a, x))
      .sort((x, y) => rast(x.vrh, a.vrh) - rast(y.vrh, a.vrh))[0];
    if (b) kote.push({ vrsta: a.pomocna ? 'linearna' : 'precnik', mera: +rast(a.vrh, b.vrh).toFixed(3), sloj: a.e.layer || '0' });
    else kote.push({ vrsta: 'Ø ili R', mera: null, sloj: a.e.layer || '0' });
    if (b) uzete.add(b);
  }
  return { izuzeti, kote, linija: [...izuzeti].filter((e) => e.type === 'LINE').length };
}

module.exports = { nadjiRasturene, strelica, SLOJ_KOTA, BLOK_STRELICE };

};
  defs["predaja/acad.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / predaja / acad.js
 * Predaja nacrtana u pravom AutoCAD-u (.dxf) ocenjuje se istim ocenjivacem kao predaja iz studija.
 *
 *  1. Citanje: core/dxf.parseDxfDoc (DXF 2018 i R12, tabele LAYER/LTYPE, OCS -> WCS).
 *  2. Razlaganje: LWPOLYLINE (i R12 POLYLINE) -> LINE i ARC; ispupcenje (bulge) b u temenu je luk
 *     od tog temena do sledeceg, ugao 4*atan(b), b > 0 u smeru suprotnom kazaljci.
 *  3. Tip linije: sloj VIDLJIVE / NEVIDLJIVE / OSE po imenu (kao u studiju). Drugi sloj se tumaci po
 *     tipu linije (entiteta, pa sloja): HIDDEN/DASHED -> NEVIDLJIVE, CENTER/DASHDOT -> OSE, inace
 *     VIDLJIVE, uz upozorenje. Iskljucen ili zamrznut sloj se ne vidi, pa se ne ocenjuje.
 *  4. Pogledi: konturne linije (bez osa) se grupisu po dodiru okvira; tri grupe su tri pogleda po
 *     metodi E: najdesnija je bokocrt, od preostale dve visa je nacrt, niza tlocrt. Ose idu pogledu
 *     u cijem su okviru (sa prepustom), inace najblizem. Ako bi zamena pogleda dala vise poena,
 *     ocena ostaje po rasporedu, a upozorenje to kaze (pogrešan raspored je greska crteza).
 *  4a. Okvir lista (pravougaonik po spoljnim granicama svega, i rub papira oko njega) i zaglavlje
 *     (grupe koje dodiruju okvir iznutra) se izuzimaju iz ocene, uz upozorenje.
 *  4b. Kote (DIMENSION) se ocenjuju odvojeno (predaja/kote.js): izv.kote, ne menja ocenu geometrije.
 *      Lanac unutrasnjih mera (polozaj stepenika i rupa, zatvoren lanac, dvostruka kota) je preporuka: izv.kote.preporuke.
 *  4c. Rasturene kote (EXPLODE: strelice SOLID, kotne i pomocne linije) i sve na sloju kota (KOTE, DIM...)
 *      ne ulaze u konturu (predaja/rasturene.js); rasturena kota obara ocenu kota, ne crteza.
 *  4d. Blok samo sa LINE/ARC/CIRCLE/LWPOLYLINE (i ugnezdenim takvim blokom) se razvija u svetske koordinate
 *      (tacka umetanja, razmera, ugao): anonimni *U (AutoCAD CENTERMARK i CENTERLINE, F15) i korisnicki blok
 *      (RUPA: krug + ose, F17). Deo na sloju 0 dobija sloj umetanja, BYBLOCK tip linije umetanja. Strelica kote,
 *      *D/*X i blok sa tekstom (zaglavlje) ostaju neocenjeni INSERT; razmera X != Y sa krugom se ne razvija, uz upozorenje.
 *  5. Indeks i vezba: opcije, pa atribut bloka zaglavlja (ATTRIB sa tagom INDEKS/VEZBA, i na listu; F19),
 *     pa tekst u crtezu ("INDEKS 2024/0123", "V01"), pa ime fajla (samo vezba). ATTDEF nije vrednost.
 *     Blok sa atributima je zaglavlje: ne ocenjuje se kao crtez i ne broji se u "ne ocenjuje se".
 */
const DXF = require('../core/dxf');
const C = require('./cadpack');
const G = require('../katalog/grader');
const P = require('../katalog/projekcije');
const K = require('./kote');
const RAS = require('./rasturene');
const KUR = require('../katalog/kurikulum');

/** Nedelja kurikuluma koja uvodi kotiranje (DIMLINEAR): od nje je crtez bez kota nepotpun. */
const NEDELJA_KOTA = C.NEDELJA_KOTA;   // nedelja u kojoj kurikulum uvodi DIMLINEAR

const DODIR = 0.5;      // mm: okviri blizi od ovoga pripadaju istom pogledu
// mm: kolinearni komadi ose sa ovolikim procepom su jedna osa. AutoCAD CENTERMARK pravi procep krsta
// CENTERCROSSGAP = 0,05x precnika (0,75 mm za Ø15, 3 mm za Ø60); izmereno u AutoCAD 2025 (F15).
const PROCEP_OSE = 3;
const POGLEDI = ['nacrt', 'tlocrt', 'bokocrt'];
const DVA_PI = 2 * Math.PI;
const ugao = (a) => ((a % DVA_PI) + DVA_PI) % DVA_PI;
const SLOJ_TIP = { VIDLJIVE: 'VIDLJIVE', NEVIDLJIVE: 'NEVIDLJIVE', OSE: 'OSE' };
const OBRADJENO = new Set(['LINE', 'CIRCLE', 'ARC', 'LWPOLYLINE']);

/** Segment polilinije od a do b sa ispupcenjem -> LINE ili ARC (null kad je duzina 0). */
function segment(a, b, bulge, layer) {
  const dx = b.x - a.x, dy = b.y - a.y, c = Math.hypot(dx, dy);
  if (c < 1e-9) return null;
  if (!bulge) return { type: 'LINE', layer, p1: { x: a.x, y: a.y }, p2: { x: b.x, y: b.y } };
  // centar je na simetrali tetive, levo od smera a->b za b > 0, na rastojanju c/2 * (1 - b^2) / (2b)
  const k = (c / 2) * (1 - bulge * bulge) / (2 * bulge);
  const cx = (a.x + b.x) / 2 - (dy / c) * k, cy = (a.y + b.y) / 2 + (dx / c) * k;
  const r = (c / 2) * (1 + bulge * bulge) / (2 * Math.abs(bulge));
  const ua = ugao(Math.atan2(a.y - cy, a.x - cx)), ub = ugao(Math.atan2(b.y - cy, b.x - cx));
  return { type: 'ARC', layer, center: { x: cx, y: cy }, r, startAngle: bulge > 0 ? ua : ub, endAngle: bulge > 0 ? ub : ua };
}

/** LWPOLYLINE -> niz LINE/ARC. */
function razloziPoliliniju(e) {
  const v = e.vertices || [], out = [];
  const n = e.closed ? v.length : v.length - 1;
  for (let i = 0; i < n; i++) {
    const s = segment(v[i], v[(i + 1) % v.length], v[i].bulge || 0, e.layer);
    if (s) out.push(s);
  }
  return out;
}

const RAZVIJA = new Set(['LINE', 'ARC', 'CIRCLE', 'LWPOLYLINE']);
const DUBINA_BLOKA = 4;   // ugnezdeni blok (blok u bloku) se razvija do ove dubine

/**
 * Blok koji se razvija u entitete: anonimni *U (AutoCAD CENTERMARK/CENTERLINE, F15) i korisnicki imenovani blok
 * (npr. RUPA: krug + ose, F17). Ne razvija se: drugi anonimni (*D kota, *X srafura, *T tabela, *Model_Space),
 * strelica kote (_Oblique, _Dot...; predaja/rasturene.js), sistemski (_..., ACAD_...).
 */
function blokZaRazvoj(ime) {
  const s = String(ime || '');
  if (/^\*U/i.test(s)) return 'anonimni';
  if (!s || /^[*_$]/.test(s) || /^ACAD_/i.test(s) || RAS.BLOK_STRELICE.test(s)) return null;
  return 'imenovani';
}

/**
 * INSERT bloka za razvoj (blokZaRazvoj) -> entiteti u svetu:
 * svet = umetanje + R(ugao) * (sx * (x - bx), sy * (y - by)); ekstruzija (0,0,-1) (`ogledalo`) okrece sy.
 * Blok sme da sadrzi samo LINE/ARC/CIRCLE/LWPOLYLINE i INSERT drugog takvog bloka (do DUBINA_BLOKA).
 * Krug i luk traze |sx| = |sy| (inace bi bili elipsa); takav INSERT se ne razvija.
 * Deo na sloju 0 dobija sloj umetanja, BYBLOCK tip linije tip umetanja (pravilo AutoCAD-a).
 * @param {object} [razlog] popunjava se kad se blok za razvoj ipak ne razvije: { ime, zasto }
 * @returns {object[]|null} null = ne razvija se (ostaje INSERT)
 */
function razvijBlok(e, blokovi, razlog, dubina = 0) {
  const vrsta = e.p1 && blokovi ? blokZaRazvoj(e.blok) : null;
  const b = vrsta && blokovi[String(e.blok).toUpperCase()];
  const odbij = (zasto) => { if (razlog && vrsta) { razlog.ime = e.blok; razlog.zasto = zasto; } return null; };
  if (!b || !b.entities.length) return odbij('blok nema sadrzaj');
  const tudji = b.entities.find((x) => !RAZVIJA.has(x.type) && !(x.type === 'INSERT' && blokZaRazvoj(x.blok)));
  if (tudji) return odbij(`blok sadrzi ${tudji.type}`);
  if (dubina >= DUBINA_BLOKA) return odbij(`blok je ugnezden dublje od ${DUBINA_BLOKA}`);
  // ugnezdeni blok se prvo razvije u koordinate ovog bloka, pa se preslikava kao obicni entiteti
  const sadrzaj = [];
  for (const x of b.entities) {
    if (x.type !== 'INSERT') { sadrzaj.push(x); continue; }
    const r = razvijBlok(x, blokovi, razlog, dubina + 1);
    if (!r) return odbij(razlog && razlog.zasto ? razlog.zasto : `ugnezden blok ${x.blok} se ne razvija`);
    sadrzaj.push(...r);
  }
  const sx = e.razmera || 1, sy = (e.razmeraY || 1) * (e.ogledalo ? -1 : 1), a = e.startAngle || 0;
  const ca = Math.cos(a), sa = Math.sin(a), obrnut = sx * sy < 0;
  if (Math.abs(Math.abs(sx) - Math.abs(sy)) > 1e-9 && sadrzaj.some((x) => x.type !== 'LINE' && x.type !== 'LWPOLYLINE')) {
    const r = (v) => String(+Math.abs(v).toFixed(4)).replace('.', ',');
    return odbij(`razmera X ${r(sx)} i Y ${r(sy)} pretvara krug u elipsu`);
  }
  const T = (p) => { const u = sx * (p.x - b.baza.x), v = sy * (p.y - b.baza.y); return { x: e.p1.x + ca * u - sa * v, y: e.p1.y + sa * u + ca * v }; };
  const out = [];
  for (const x of sadrzaj) {
    const layer = !x.layer || x.layer === '0' ? e.layer : x.layer;
    const linetype = !x.linetype || x.linetype === 'BYBLOCK' ? e.linetype : x.linetype;
    const delovi = x.type === 'LWPOLYLINE' ? razloziPoliliniju(x) : [x];
    for (const d of delovi) {
      const n = { type: d.type, layer, linetype, izBloka: e.blok };
      if (x.layer === '0' || !x.layer) n.saSloja0 = true;
      if (d.type === 'LINE') { n.p1 = T(d.p1); n.p2 = T(d.p2); out.push(n); continue; }
      n.center = T(d.center); n.r = d.r * Math.abs(sx);
      if (d.type === 'ARC') {   // krajevi luka se preslikaju; obrnut smer (ogledalo) menja pocetak i kraj
        const k = (t) => { const p = T({ x: d.center.x + d.r * Math.cos(t), y: d.center.y + d.r * Math.sin(t) }); return ugao(Math.atan2(p.y - n.center.y, p.x - n.center.x)); };
        const p = k(d.startAngle), q = k(d.endAngle);
        n.startAngle = obrnut ? q : p; n.endAngle = obrnut ? p : q;
      }
      out.push(n);
    }
  }
  return out;
}

/**
 * Saveti za korisnicki blok rupe (krug + ose kroz centar), F17; poeni se ne menjaju, greska je vec u oceni:
 *  - osa iz bloka na sloju 0 preuzima sloj umetanja, isti kao krug -> ose su nacrtane kao kontura;
 *  - umetanje pod uglom koji nije umnozak 90° okrece ose rupe ukoso od ivica.
 */
function saveteBloka(r, e) {
  const krugovi = r.filter((x) => x.type === 'CIRCLE'), out = [];
  const kroz = (l, c) => {
    const dx = l.p2.x - l.p1.x, dy = l.p2.y - l.p1.y, L = Math.hypot(dx, dy);
    return L > 1e-9 && Math.abs(dx * (c.center.y - l.p1.y) - dy * (c.center.x - l.p1.x)) / L < 1e-6;
  };
  const ose = r.filter((x) => x.type === 'LINE' && krugovi.some((c) => kroz(x, c)));
  if (!ose.length) return out;
  if (ose.some((l) => l.saSloja0 && krugovi.some((c) => kroz(l, c) && c.layer === l.layer)))
    out.push(`ose rupe su u bloku na sloju 0 pa uzimaju sloj umetanja ${e.layer} kao i krug; u bloku (BEDIT) stavi ose na sloj OSE`);
  const nagib = (l) => { const t = Math.atan2(l.p2.y - l.p1.y, l.p2.x - l.p1.x) * 180 / Math.PI; return ((t % 90) + 90) % 90; };
  const kos = ose.map(nagib).find((t) => t > 1e-6 && t < 90 - 1e-6);
  if (kos !== undefined) out.push(`umetnut pod uglom ${String(+((e.startAngle || 0) * 180 / Math.PI).toFixed(2)).replace('.', ',')}°, pa ose rupe idu ukoso (${String(+kos.toFixed(2)).replace('.', ',')}°); ose idu uz ivice: ugao umetanja 0 ili 90`);
  return out;
}

/**
 * Entiteti crteza sa razvijenim blokovima.
 * @returns {{ ent: object[], n: number, anonimni: number, imenovani: object, nerazvijeni: object }}
 *   imenovani: ime -> broj razvijenih umetanja; saveti: ime -> Set saveta (saveteBloka); nerazvijeni: ime -> { n, zasto } za blok koji bi se razvio, ali ne moze
 */
function razvijeno(doc) {
  const ent = [], imenovani = {}, nerazvijeni = {}, saveti = {}, zaglavlja = {};
  let n = 0, anonimni = 0;
  for (const e of doc.entities) {
    // blok sa atributima (ATTRIB u umetanju ili ATTDEF u definiciji) je zaglavlje: izvor indeksa (oznake), ne crtez
    const def = e.type === 'INSERT' && doc.blokovi ? doc.blokovi[String(e.blok || '').toUpperCase()] : null;
    if (e.type === 'INSERT' && ((e.atributi && e.atributi.length) || (def && def.entities.some((x) => x.type === 'ATTDEF')))) {
      const z = (zaglavlja[e.blok] = zaglavlja[e.blok] || { n: 0, oznake: new Set() });
      z.n++;
      for (const a of e.atributi || []) if (a.oznaka) z.oznake.add(a.oznaka);
      continue;
    }
    const razlog = {};
    const r = e.type === 'INSERT' && !e.papir ? razvijBlok(e, doc.blokovi, razlog) : null;
    if (r) {
      ent.push(...r); n++;
      if (blokZaRazvoj(e.blok) === 'anonimni') { anonimni++; continue; }
      imenovani[e.blok] = (imenovani[e.blok] || 0) + 1;
      for (const k of saveteBloka(r, e)) (saveti[e.blok] = saveti[e.blok] || new Set()).add(k);
    } else {
      ent.push(e);
      if (razlog.ime) { const k = (nerazvijeni[e.blok] = nerazvijeni[e.blok] || { n: 0, zasto: razlog.zasto }); k.n++; }
    }
  }
  return { ent, n, anonimni, imenovani, nerazvijeni, saveti, zaglavlja };
}

/**
 * Spaja kolinearne LINE ose ciji je procep (ili preklop) najvise PROCEP_OSE: krst i produzeci CENTERMARK-a
 * postaju jedna osa. Luk ose (podeoni krug) ostaje kakav jeste.
 * @returns {{ ose: object[], procepi: number, izvor: Map }} izvor: nova osa -> prvi komad
 */
function spojiOse(ose) {
  const linije = ose.filter((e) => e.type === 'LINE'), ostalo = ose.filter((e) => e.type !== 'LINE');
  const grupe = [];
  for (const e of linije) {
    let dx = e.p2.x - e.p1.x, dy = e.p2.y - e.p1.y;
    const L = Math.hypot(dx, dy); dx /= L; dy /= L;
    if (dx < -1e-9 || (Math.abs(dx) <= 1e-9 && dy < 0)) { dx = -dx; dy = -dy; }
    const d = -dy * e.p1.x + dx * e.p1.y;   // rastojanje prave od koordinatnog pocetka
    let g = grupe.find((q) => Math.abs(q.dx * dy - q.dy * dx) < 1e-6 && Math.abs(q.d - d) < 0.01);
    if (!g) grupe.push((g = { dx, dy, d, komadi: [] }));
    const t1 = e.p1.x * dx + e.p1.y * dy, t2 = e.p2.x * dx + e.p2.y * dy;
    g.komadi.push({ a: Math.min(t1, t2), b: Math.max(t1, t2), e });
  }
  const out = [...ostalo], izvor = new Map();
  let procepi = 0;
  for (const g of grupe) {
    g.komadi.sort((p, q) => p.a - q.a);
    let cur = null;
    const zatvori = () => {
      if (!cur) return;
      if (cur.n === 1) { out.push(cur.e); return; }
      const P = (t) => ({ x: g.dx * t - g.dy * g.d, y: g.dy * t + g.dx * g.d });
      const n = { ...cur.e, p1: P(cur.a), p2: P(cur.b) };
      out.push(n); izvor.set(n, cur.e);
    };
    for (const k of g.komadi) {
      if (cur && k.a - cur.b <= PROCEP_OSE) { if (k.a - cur.b > 1e-6) procepi++; cur.b = Math.max(cur.b, k.b); cur.n++; continue; }
      zatvori(); cur = { a: k.a, b: k.b, e: k.e, n: 1 };
    }
    zatvori();
  }
  return { ose: out, procepi, izvor };
}

/** Tip linije po sloju: ime, pa tip linije entiteta ili sloja. */
function tipZa(e, layers) {
  const ime = String(e.layer || '0').toUpperCase();
  if (SLOJ_TIP[ime]) return { tip: SLOJ_TIP[ime], poImenu: true };
  const lt = String((e.linetype && e.linetype !== 'BYBLOCK' && e.linetype) || (layers[e.layer] || {}).linetype || '').toUpperCase();
  if (/HIDDEN|DASHED|ISPREK/.test(lt)) return { tip: 'NEVIDLJIVE', lt };
  if (/CENTER|DASHDOT|CRTA.?TACKA/.test(lt)) return { tip: 'OSE', lt };
  return { tip: 'VIDLJIVE', lt: lt || 'CONTINUOUS' };
}

/** Okvir entiteta { a, b, c, d } = min x, min y, max x, max y (luk tacno, po kvadrantima u rasponu). */
function okvir(e) {
  if (e.type === 'LINE') return { a: Math.min(e.p1.x, e.p2.x), b: Math.min(e.p1.y, e.p2.y), c: Math.max(e.p1.x, e.p2.x), d: Math.max(e.p1.y, e.p2.y) };
  const { x, y } = e.center, r = e.r;
  if (e.type === 'CIRCLE') return { a: x - r, b: y - r, c: x + r, d: y + r };
  const s = ugao(e.startAngle), sw = ugao(e.endAngle - s) || DVA_PI;
  const u = [s, s + sw];
  for (let k = 0; k < 4; k++) { const q = (k * Math.PI) / 2; if (ugao(q - s) < sw) u.push(q); }
  const xs = u.map((t) => x + r * Math.cos(t)), ys = u.map((t) => y + r * Math.sin(t));
  return { a: Math.min(...xs), b: Math.min(...ys), c: Math.max(...xs), d: Math.max(...ys) };
}
const spoji = (p, q) => ({ a: Math.min(p.a, q.a), b: Math.min(p.b, q.b), c: Math.max(p.c, q.c), d: Math.max(p.d, q.d) });
const dodiruju = (p, q, t) => p.a <= q.c + t && q.a <= p.c + t && p.b <= q.d + t && q.b <= p.d + t;
const rastojanje = (o, x, y) => Math.hypot(Math.max(o.a - x, 0, x - o.c), Math.max(o.b - y, 0, y - o.d));
const duzinaEnt = (e) => (e.type === 'LINE' ? Math.hypot(e.p2.x - e.p1.x, e.p2.y - e.p1.y)
  : e.r * (e.type === 'CIRCLE' ? DVA_PI : ugao(e.endAngle - e.startAngle) || DVA_PI));

const RUB = 0.01;       // mm: duz lezi na ivici okvira lista ako je od nje bliza od ovoga
const okvirSvih = (ent) => ent.map(okvir).reduce(spoji);

/**
 * Duzi koje cine sve cetiri ivice pravougaonika ok (horizontalne na b i d, vertikalne na a i c,
 * zajedno pokrivaju celu ivicu); null ako ijedna ivica nije cela.
 */
function iviceOkvira(ent, ok) {
  const strane = [[true, ok.b, ok.a, ok.c], [true, ok.d, ok.a, ok.c], [false, ok.a, ok.b, ok.d], [false, ok.c, ok.b, ok.d]];
  const uzete = new Set();
  for (const [hor, k, od, doK] of strane) {
    const iv = [];
    for (const e of ent) {
      if (e.type !== 'LINE') continue;
      const [u1, v1, u2, v2] = hor ? [e.p1.x, e.p1.y, e.p2.x, e.p2.y] : [e.p1.y, e.p1.x, e.p2.y, e.p2.x];
      if (Math.abs(v1 - k) <= RUB && Math.abs(v2 - k) <= RUB) iv.push([Math.min(u1, u2), Math.max(u1, u2), e]);
    }
    iv.sort((p, q) => p[0] - q[0]);
    let dokle = od;
    for (const [a, b] of iv) { if (a > dokle + RUB) break; dokle = Math.max(dokle, b); }
    if (dokle < doK - RUB) return null;
    for (const x of iv) uzete.add(x[2]);
  }
  return uzete;
}

/**
 * Okvir lista i zaglavlje. Okvir je pravougaonik cije ivice su cele nacrtane po spoljnim granicama
 * svega nacrtanog (RECTANG, zatvorena polilinija ili cetiri duzi); ljusti se spolja ka unutra (rub
 * papira, pa okvir). Zaglavlje su grupe koje dodiruju neki okvir iznutra. Okvir se prihvata samo ako
 * unutra ostanu bar dve odvojene grupe: pogled nacrtan kao pravougaonik sa necim unutra nije okvir.
 * @returns {{ kontura: object[], okviri: object[], ivice: object[], zaglavlje: object[] }}
 */
function izdvojiOkvir(kontura) {
  let ostatak = kontura;
  const okviri = [], ivice = [];
  while (ostatak.length && okviri.length < 3) {
    const ok = okvirSvih(ostatak), uzete = iviceOkvira(ostatak, ok);
    if (!uzete) break;
    okviri.push(ok); ivice.push(...uzete);
    ostatak = ostatak.filter((e) => !uzete.has(e));
  }
  const nista = { kontura, okviri: [], ivice: [], zaglavlje: [] };
  if (!okviri.length || !ostatak.length) return nista;
  const uzOkvir = (g) => okviri.some((f) => g.ok.a <= f.a + DODIR || g.ok.c >= f.c - DODIR || g.ok.b <= f.b + DODIR || g.ok.d >= f.d - DODIR);
  const grupe = grupisi(ostatak);
  const unutra = grupe.filter((g) => !uzOkvir(g));
  if (unutra.length < 2) return nista;
  return { kontura: unutra.flatMap((g) => g.ent), okviri, ivice, zaglavlje: grupe.filter(uzOkvir).flatMap((g) => g.ent) };
}

/** Grupe entiteta ciji se okviri dodiruju (spajanje dok ima promena). */
function grupisi(ent) {
  let gr = ent.map((e) => ({ ok: okvir(e), ent: [e] }));
  for (let promena = true; promena;) {
    promena = false;
    for (let i = 0; i < gr.length; i++) {
      for (let j = i + 1; j < gr.length; j++) {
        if (!dodiruju(gr[i].ok, gr[j].ok, DODIR)) continue;
        gr[i] = { ok: spoji(gr[i].ok, gr[j].ok), ent: gr[i].ent.concat(gr[j].ent) };
        gr.splice(j, 1); j = i; promena = true;
      }
    }
  }
  for (const g of gr) g.L = g.ent.reduce((s, e) => s + duzinaEnt(e), 0);
  return gr;
}

/** Sve dodele k grupa pogledima (bez ponavljanja), kao nizovi imena pogleda. */
function dodele(k, slobodni = POGLEDI) {
  if (!k) return [[]];
  const out = [];
  for (const p of slobodni) for (const ostatak of dodele(k - 1, slobodni.filter((q) => q !== p))) out.push([p, ...ostatak]);
  return out;
}

/** Entiteti sa pogledom za izabranu dodelu grupa; ose idu pogledu u cijem su dosegu, inace najblizem. */
function saPogledima(grupe, imena, ose) {
  const out = [];
  grupe.forEach((g, i) => { for (const e of g.ent) out.push({ ...e, pogled: imena[i] }); });
  for (const e of ose) {
    const o = okvir(e), x = (o.a + o.c) / 2, y = (o.b + o.d) / 2;
    let naj = -1, dmin = Infinity;
    grupe.forEach((g, i) => { const d = rastojanje(g.ok, x, y); if (d < dmin) { dmin = d; naj = i; } });
    if (naj >= 0) out.push({ ...e, pogled: imena[naj] });
  }
  return out;
}

const TAG_INDEKS = /INDEKS|INDEX/i;
const TAG_VEZBA = /VE[ZŽ]B|VJE[ZŽ]B|ZADATAK/i;
const VREDNOST_INDEKSA = /^(?:indeks\s*[:=]?\s*)?([0-9][0-9A-Za-z/-]*)$/i;
const prazanIndeks = (v) => !/[1-9]/.test(v);   // "", "0000/0000", "xxxx/xxxx": nije upisan
const vezbaIz = (v) => { const m = String(v).trim().match(/^V?\s*(\d{1,2})$/i); return m ? 'V' + m[1].padStart(2, '0') : null; };

/**
 * Indeks i vezba. Redosled: opcije, pa atribut bloka zaglavlja (ATTRIB sa tagom INDEKS / VEZBA, i na listu),
 * pa tekst u crtezu ("INDEKS 2024/0123", "V01": TEXT/MTEXT i vrednosti svih atributa), pa ime fajla (samo vezba).
 * ATTDEF nije vrednost: u definiciji bloka je predlozak, a van bloka AutoCAD prikazuje tag, ne broj.
 * @returns {{ indeks, vezba, greske: string[], upozorenja: string[] }} greske = zasto indeks/vezba nedostaju (savet)
 */
function oznake(doc, ime, opcije) {
  const greske = [], upozorenja = [];
  const insert = [...doc.entities, ...(doc.papir || [])].filter((e) => e.type === 'INSERT' && e.atributi);
  const naListu = new Set(doc.papir || []);
  const atributi = insert.flatMap((e) => e.atributi.map((a) => ({ blok: e.blok, list: naListu.has(e), oznaka: String(a.oznaka || ''), v: String(a.text || '').trim() })));
  const tekstovi = [...doc.entities, ...(doc.papir || [])].filter((e) => e.type !== 'ATTDEF' && e.type !== 'INSERT' && typeof e.text === 'string').map((e) => e.text);
  const tekst = [...tekstovi, ...atributi.map((a) => a.v)].map((s) => s.replace(/\\P/g, ' ')).join('\n');
  const mi = tekst.match(/indeks\s*[:=]?\s*([0-9][0-9A-Za-z/-]*)/i);
  const mv = tekst.match(/\b(V\d{2})\b/i) || String(ime || '').match(/(?:^|[^A-Za-z0-9])(V\d{2})(?![0-9])/i);
  const izTeksta = mi ? mi[1] : null;

  let indeks = null;
  const ai = atributi.filter((a) => TAG_INDEKS.test(a.oznaka));
  const upisan = ai.map((a) => ({ a, m: a.v.match(VREDNOST_INDEKSA) })).find((x) => x.m && !prazanIndeks(x.m[1]));
  if (upisan) {
    indeks = upisan.m[1];
    if (upisan.a.list) upozorenja.push(`zaglavlje ${upisan.a.blok} je na listu (papirni prostor): indeks ${indeks} uzet iz atributa ${upisan.a.oznaka}`);
    if (izTeksta && izTeksta !== indeks) upozorenja.push(`indeks u atributu ${upisan.a.oznaka} bloka ${upisan.a.blok} (${indeks}) i u tekstu crteza (${izTeksta}) se razlikuju: vazi atribut`);
  } else {
    indeks = izTeksta;
    const a = ai[0];
    if (a && !indeks) {
      greske.push(a.v
        ? `nema indeksa: atribut ${a.oznaka} u bloku ${a.blok} ima vrednost "${a.v}", a ne broj indeksa: dvoklik na zaglavlje (EATTEDIT) i upisi svoj indeks`
        : `nema indeksa: atribut ${a.oznaka} u bloku ${a.blok} je prazan: dvoklik na zaglavlje (EATTEDIT) i upisi svoj indeks`);
    } else if (a) upozorenja.push(`atribut ${a.oznaka} u bloku ${a.blok} nije upisan (${a.v ? '"' + a.v + '"' : 'prazan'}): indeks ${indeks} uzet iz teksta crteza`);
  }
  const defVan = doc.entities.filter((e) => e.type === 'ATTDEF' && TAG_INDEKS.test(String(e.oznaka || '')));
  if (!indeks && !ai.length && defVan.length) {
    greske.push(`nema indeksa: ${defVan[0].oznaka} je samo definicija atributa (ATTDEF) van bloka, AutoCAD tu prikazuje oznaku, ne broj: ` +
      'od zaglavlja i definicija napravi blok (BLOCK), umetni ga (INSERT) i upisi indeks');
  }

  const av = atributi.find((a) => TAG_VEZBA.test(a.oznaka) && vezbaIz(a.v));
  const vezba = av ? vezbaIz(av.v) : mv ? mv[1].toUpperCase() : null;
  return {
    indeks: (opcije.indeks || indeks || '').trim() || null,
    vezba: (opcije.vezba || vezba || '').trim() || null,
    greske: opcije.indeks ? [] : greske,
    upozorenja: opcije.indeks ? [] : upozorenja,
  };
}

/**
 * DXF iz AutoCAD-a -> entiteti studija sa slojem i pogledom.
 * @returns {{ ent: object[], grupa: number, preskoceno: object, upozorenja: string[], tumacenje: object }}
 */
function uEntitete(doc) {
  const upozorenja = [...(doc.upozorenja || [])];
  const preskoceno = {}, tumacenje = {}, skriveno = {};
  const kontura = [], ose = [], izvor = new Map();   // izvor: entitet studija -> ime sloja u AutoCAD-u
  const raz = razvijeno(doc);
  if (raz.anonimni) upozorenja.push(`${raz.anonimni} anonimnih blokova (*U, npr. CENTERMARK/CENTERLINE) razvijeno u linije i ocenjeno`);
  for (const [ime, k] of Object.entries(raz.imenovani)) upozorenja.push(`blok ${ime}: ${k} umetanja razvijeno u linije i ocenjeno`);
  for (const [ime, k] of Object.entries(raz.nerazvijeni)) upozorenja.push(`blok ${ime}: ${k.n} umetanja se ne ocenjuje jer ${k.zasto}`);
  for (const [ime, sv] of Object.entries(raz.saveti)) for (const t of sv) upozorenja.push(`blok, savet: ${ime} ${t}`);
  for (const [ime, z] of Object.entries(raz.zaglavlja)) {
    const o = [...z.oznake].join(', ');
    upozorenja.push(`blok ${ime} je zaglavlje sa atributima${o ? ' (' + o + ')' : ''}: izvor indeksa i vezbe, ne ocenjuje se kao crtez`);
  }
  const ras = RAS.nadjiRasturene(raz.ent), naSlojuKota = {};
  for (const e of raz.ent) {
    if (e.papir || e.mreza) continue;   // citac je vec upozorio
    if (e.type === 'DIMENSION') continue;   // kote ocenjuje predaja/kote.js
    if (ras.izuzeti.has(e)) continue;   // deo rasturene kote
    if (RAS.SLOJ_KOTA.test(e.layer || '')) {
      if (OBRADJENO.has(e.type)) naSlojuKota[e.layer] = (naSlojuKota[e.layer] || 0) + 1;
      continue;
    }
    if (!OBRADJENO.has(e.type)) { preskoceno[e.type] = (preskoceno[e.type] || 0) + 1; continue; }
    const sl = doc.layers[e.layer] || {};
    if (sl.iskljucen || sl.zamrznut) { skriveno[e.layer] = (skriveno[e.layer] || 0) + 1; continue; }
    const delovi = e.type === 'LWPOLYLINE' ? razloziPoliliniju(e) : [e];
    for (const d of delovi) {
      if (d.type === 'LINE' ? !(d.p1 && d.p2) || Math.hypot(d.p2.x - d.p1.x, d.p2.y - d.p1.y) < 1e-9 : !(d.center && d.r > 0)) continue;
      const t = tipZa(e, doc.layers);
      if (!t.poImenu) tumacenje[e.layer] = t;
      const n = d.type === 'LINE' ? { type: 'LINE', layer: t.tip, p1: d.p1, p2: d.p2 } : { type: d.type, layer: t.tip, center: d.center, r: d.r };
      if (d.type === 'ARC') { n.startAngle = ugao(d.startAngle); n.endAngle = ugao(d.endAngle); }
      (t.tip === 'OSE' ? ose : kontura).push(n);
      izvor.set(n, e.layer);
    }
  }
  const lst = izdvojiOkvir(kontura);
  if (lst.okviri.length) {
    const f = lst.okviri[lst.okviri.length - 1], mere = `${+(f.c - f.a).toFixed(1)} x ${+(f.d - f.b).toFixed(1)} mm`;
    const zag = lst.zaglavlje.length;
    upozorenja.push(`okvir lista ${mere}${lst.okviri.length > 1 ? ` (i ${lst.okviri.length - 1} spoljni)` : ''}`
      + `${zag ? ' i zaglavlje' : ''} izuzeti iz ocene: ${lst.ivice.length + zag} linija se ne ocenjuje`);
  }
  // tumacenje sloja se pominje samo ako na tom sloju ostaje nesto sto se ocenjuje (sloj OKVIR ne)
  const sp = spojiOse(ose);
  for (const [n, e] of sp.izvor) izvor.set(n, izvor.get(e));
  if (sp.procepi) upozorenja.push(`${sp.procepi} procepa u osi (do ${PROCEP_OSE} mm, npr. procep krsta CENTERMARK) spojeno: kolinearni komadi su jedna osa`);
  const ocenjeni = new Set([...lst.kontura, ...sp.ose].map((n) => izvor.get(n)));
  for (const ime of Object.keys(tumacenje)) if (!ocenjeni.has(ime)) delete tumacenje[ime];
  for (const [ime, t] of Object.entries(tumacenje)) upozorenja.push(`sloj "${ime}" (tip linije ${t.lt}) ocenjen kao ${t.tip}; slojevi predaje su VIDLJIVE, NEVIDLJIVE i OSE`);
  for (const [ime, n] of Object.entries(skriveno)) upozorenja.push(`sloj "${ime}" je iskljucen ili zamrznut: ${n} objekata se ne vidi i ne ocenjuje`);
  if (ras.kote.length) {
    const mere = ras.kote.map((k) => (k.mera === null ? k.vrsta : (k.vrsta === 'precnik' ? 'Ø' : '') + k.mera)).join(', ');
    upozorenja.push(`${ras.kote.length} rasturenih kota (EXPLODE; mere ${mere}): ${ras.linija} linija i strelice nisu ni crtez ni kota i ne ocenjuju se kao crtez`);
  }
  for (const [ime, n] of Object.entries(naSlojuKota)) upozorenja.push(`sloj "${ime}": ${n} objekata koji nisu kota (DIMENSION) ne ocenjuje se kao crtez`);
  const tipovi = Object.entries(preskoceno).map(([t, n]) => `${n} ${t}`).join(', ');
  if (tipovi) upozorenja.push('ne ocenjuje se: ' + tipovi);
  return { kontura: lst.kontura, ose: sp.ose, upozorenja, okviri: lst.okviri, rasturene: ras.kote };
}

/**
 * Ocena .dxf predaje.
 * @param {string} tekst sadrzaj DXF-a
 * @param {{indeks?:string, vezba?:string, ime?:string}} [opcije]
 * @returns {{ ispravan, greske[], upozorenja[], indeks, vezba, ocena, prijavljeno:null, dnevnik:null, izvor:'dxf', raspored, ent[], okviri[] }}
 */
function proveriDxf(tekst, opcije = {}) {
  const greske = [], upozorenja = [];
  const izv = { ispravan: false, greske, upozorenja, indeks: null, vezba: null, ocena: null, prijavljeno: null, dnevnik: null, izvor: 'dxf', raspored: null, ent: [] };
  let doc;
  try { doc = DXF.parseDxfDoc(tekst); } catch (e) { greske.push('DXF nije citljiv: ' + e.message); return izv; }
  const oz = oznake(doc, opcije.ime, opcije);
  izv.indeks = oz.indeks; izv.vezba = oz.vezba;
  const r = uEntitete(doc);
  upozorenja.push(...oz.upozorenja, ...r.upozorenja);
  if (!oz.indeks) greske.push(...(oz.greske.length ? oz.greske : ['nema indeksa: upisi tekst "INDEKS 2024/0123" u crtez, atribut INDEKS u blok zaglavlja ili zadaj --indeks']));
  if (!oz.vezba) greske.push('nema vezbe: upisi tekst "V01" u crtez, u ime fajla ili zadaj --vezba');
  const oc = oz.indeks && oz.vezba ? C.ocekivanoZa(oz.vezba, oz.indeks) : null;
  if (oz.vezba && oz.indeks && !oc) greske.push('nepoznata vezba ' + oz.vezba);

  let grupe = grupisi(r.kontura).sort((p, q) => q.L - p.L);
  if (!grupe.length) greske.push('nema konturnih linija (LINE, LWPOLYLINE, CIRCLE, ARC) na vidljivim slojevima');
  else if (grupe.length < 3) greske.push(`nadjeno ${grupe.length} odvojenih pogleda, ocekivana 3 (nacrt, tlocrt, bokocrt)`);
  else if (grupe.length > 3) {
    // visak grupa (zalutale linije) ide najblizem od tri najveca pogleda i ocenjuje se kao visak u njemu
    const glavne = grupe.slice(0, 3);
    for (const g of grupe.slice(3)) {
      const x = (g.ok.a + g.ok.c) / 2, y = (g.ok.b + g.ok.d) / 2;
      const m = glavne.reduce((naj, h) => (rastojanje(h.ok, x, y) < rastojanje(naj.ok, x, y) ? h : naj));
      m.ent.push(...g.ent); m.ok = spoji(m.ok, g.ok);
    }
    upozorenja.push(`${grupe.length - 3} odvojenih grupa linija van tri pogleda pridruzeno najblizem pogledu (ocenjuju se kao visak)`);
    grupe = glavne;
  }
  // raspored po metodi E: najdesniji je bokocrt, od preostalih visi nacrt, nizi tlocrt
  const cx = (g) => (g.ok.a + g.ok.c) / 2, cy = (g) => (g.ok.b + g.ok.d) / 2;
  let poRasporedu = null;
  if (grupe.length === 3) {
    const bok = grupe.reduce((m, g) => (cx(g) > cx(m) ? g : m));
    const [p, q] = grupe.filter((g) => g !== bok);
    const nac = cy(p) >= cy(q) ? p : q, tlo = nac === p ? q : p;
    poRasporedu = grupe.map((g) => (g === bok ? 'bokocrt' : g === nac ? 'nacrt' : 'tlocrt'));
    if (!(bok.ok.a > nac.ok.c) || !(tlo.ok.d < nac.ok.b)) upozorenja.push('raspored nije metoda E (tlocrt ispod nacrta, bokocrt desno od nacrta)');
  }
  if (oc && grupe.length) {
    const ocena = (imena) => G.oceni(oc.pogledi, C.predatoIzEntiteta(saPogledima(grupe, imena, r.ose)));
    const sve = dodele(grupe.length).map((imena) => ({ imena, r: ocena(imena) }));
    const naj = sve.reduce((m, x) => (x.r.poeni > m.r.poeni ? x : m));
    const izbor = poRasporedu ? sve.find((x) => x.imena.join() === poRasporedu.join()) : naj;
    if (poRasporedu && naj.r.poeni > izbor.r.poeni) {
      upozorenja.push(`pogledi su zamenjeni: kao ${naj.imena.join('/')} crtez bi imao ${naj.r.poeni} poena; ocena ostaje po rasporedu metode E`);
    }
    izv.raspored = Object.fromEntries(grupe.map((g, i) => [izbor.imena[i], { x: +g.ok.a.toFixed(3), y: +g.ok.b.toFixed(3) }]));
    izv.ent = saPogledima(grupe, izbor.imena, r.ose);
    const q = izbor.r;
    izv.ocena = { poeni: q.poeni, tacno: q.tacno, pokrivenost: q.pokrivenost, visak: q.visak,
      linija: izv.ent.filter((e) => e.type === 'LINE').length,
      pogledi: Object.fromEntries(Object.entries(q.pogledi).map(([k, v]) => [k, v.tacno])), razlika: G.razlikaNaCrtezu(q) };
  } else izv.ent = [...r.kontura, ...r.ose];
  // kote: odvojena ocena; crtez bez kota je nepotpun tek od nedelje kotiranja
  izv.kote = oc ? K.oceniKote(doc.entities, [...r.kontura, ...r.ose], P.teloZa(oc.v, oc.parametri),
    { obavezne: KUR.nedeljaVezbe(oc.v.id) >= NEDELJA_KOTA, rasturene: r.rasturene, raspored: izv.raspored }) : null;
  if (izv.kote) upozorenja.push(`kote: ${izv.kote.poeni} poena (${izv.kote.kota} kota)` + (izv.kote.greske.length ? '; ' + izv.kote.greske.join('; ') : ''));
  if (izv.kote && izv.kote.preporuke.length) upozorenja.push('kote, preporuka: ' + izv.kote.preporuke.join('; '));
  if (izv.ocena) for (const s of savetOsa(izv.ocena.razlika, izv.ent)) upozorenja.push('ose, savet: ' + s);
  izv.okviri = r.okviri.map((o) => ({ a: +o.a.toFixed(3), b: +o.b.toFixed(3), c: +o.c.toFixed(3), d: +o.d.toFixed(3) }));
  upozorenja.push('DXF iz AutoCAD-a nema dnevnik rada ni otisak: ocena je samo iz crteza');
  izv.ispravan = greske.length === 0;
  return izv;
}

/**
 * Savet uz predugu osu kruga (poeni se ne menjaju; visak ose vec obara ocenu).
 * Osa kroz centar kruga sme da prelazi krug za OSA_PREPUST do OSA_PREPUST + 3 mm. Ako je preduga a prepust
 * odgovara koncentricnom luku (V16: rupa u centru zaobljenja R), AutoCAD-ov CENTERMARK je kliknut na luk, ne na rupu:
 * CENTERMARK pravi osu r + CENTEREXE od kruga ili luka koji izaberes (proba AutoCAD 2025, F16).
 */
function savetOsa(razlika, ent) {
  const komadi = (razlika && razlika.komadi) || [];
  const visak = komadi.filter((k) => k.tip === 'ose' && k.vrsta === 'visak');
  const MIN = P.OSA_PREPUST, MAX = P.OSA_PREPUST + 3, E = 0.05, mm = (v) => String(+v.toFixed(2)).replace('.', ',');
  const kratke = savetKratkaOsa(komadi, ent, MIN, MAX, E, mm);
  if (!visak.length) return kratke;
  const rupe = ent.filter((e) => e.type === 'CIRCLE' && e.layer !== 'OSE');
  const lukovi = ent.filter((e) => (e.type === 'ARC' || e.type === 'CIRCLE') && e.layer !== 'OSE');
  const ose = ent.filter((e) => e.type === 'LINE' && e.layer === 'OSE');
  const naOsi = (k, c) => (Math.abs(k.x1 - c.x) < E && Math.abs(k.x2 - c.x) < E) || (Math.abs(k.y1 - c.y) < E && Math.abs(k.y2 - c.y) < E);
  const grupe = new Map();
  for (const rupa of rupe) {
    const c = rupa.center;
    if (!visak.some((k) => naOsi(k, c) && Math.hypot((k.x1 + k.x2) / 2 - c.x, (k.y1 + k.y2) / 2 - c.y) < rupa.r + 30)) continue;
    // najveci domet ose od centra (komad ose kroz centar, ne susedna osa na istoj pravoj)
    let L = 0;
    for (const o of ose) {
      const k = { x1: o.p1.x, y1: o.p1.y, x2: o.p2.x, y2: o.p2.y };
      if (!naOsi(k, c)) continue;
      const d1 = Math.hypot(o.p1.x - c.x, o.p1.y - c.y), d2 = Math.hypot(o.p2.x - c.x, o.p2.y - c.y);
      const prolazi = (o.p1.x - c.x) * (o.p2.x - c.x) + (o.p1.y - c.y) * (o.p2.y - c.y) <= E;
      if (prolazi) L = Math.max(L, d1, d2);
    }
    if (L - rupa.r <= MAX + E) continue;
    const luk = lukovi.filter((e) => e !== rupa && e.r > rupa.r + E && Math.hypot(e.center.x - c.x, e.center.y - c.y) < E)
      .find((e) => L - e.r > 0 && L - e.r <= MAX + E);
    const tekst = luk
      ? `osa rupe Ø${mm(2 * rupa.r)} prelazi rupu za ${mm(L - rupa.r)} mm (dozvoljeno ${MIN}-${MAX} mm) jer prati luk R${mm(luk.r)}: oznaka centra je postavljena na luk; CENTERMARK klikni na rupu Ø${mm(2 * rupa.r)}`
      : `osa kruga Ø${mm(2 * rupa.r)} prelazi krug za ${mm(L - rupa.r)} mm (dozvoljeno ${MIN}-${MAX} mm)`;
    grupe.set(tekst, (grupe.get(tekst) || 0) + 1);
  }
  return [...kratke, ...[...grupe].map(([t, n]) => (n > 1 ? `${n}x ` : '') + t)];
}

/** CENTEREXE bez sablona (acad.dwt), izmereno u AutoCAD 2025 (F15). */
const CENTEREXE_ACAD = 0.12;

/**
 * Savet uz prekratku osu (F18; poeni se ne menjaju, nedostajuci kraj ose vec obara ocenu).
 * Komad ose "nedostaje" koji se nastavlja na kraj postojece ose na sloju OSE znaci da osa postoji,
 * ali prelazi konturu manje od OSA_PREPUST: prepust studenta = OSA_PREPUST - duzina komada.
 * Ako je prepust svuda CENTEREXE 0,12 (acad.dwt), uzrok je sablon: imenuje se CENTEREXE 3,5. AutoCAD 2025 (F18,
 * 63_F18_kratka_osa/f18.scr): postojeca oznaka zadrzava 0,12 i posle SETVAR 3,5, REGEN i promene r kruga; samo nova uzima 3,5.
 */
function savetKratkaOsa(komadi, ent, MIN, MAX, E, mm) {
  const ose = ent.filter((e) => e.type === 'LINE' && e.layer === 'OSE');
  const prepusti = [];
  for (const k of komadi) {
    if (k.tip !== 'ose' || k.vrsta !== 'nedostaje') continue;
    const dk = Math.hypot(k.x2 - k.x1, k.y2 - k.y1);
    if (dk < E || dk > MIN + E) continue;
    const ux = (k.x2 - k.x1) / dk, uy = (k.y2 - k.y1) / dk;
    const nastavlja = ose.some((o) => {
      const dx = o.p2.x - o.p1.x, dy = o.p2.y - o.p1.y, L = Math.hypot(dx, dy);
      if (L < E || Math.abs(dx * uy - dy * ux) / L > 0.01) return false;   // nije paralelna
      const kraj = [o.p1, o.p2], dalji = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
      return kraj.some((p, i) => {
        const drugi = kraj[1 - i];
        const [bliz, dal] = dalji({ x: k.x1, y: k.y1 }, p) < E ? [{ x: k.x1, y: k.y1 }, { x: k.x2, y: k.y2 }]
          : dalji({ x: k.x2, y: k.y2 }, p) < E ? [{ x: k.x2, y: k.y2 }, { x: k.x1, y: k.y1 }] : [null, null];
        return bliz && dalji(dal, drugi) > L + dk - E;   // komad ide van ose, ne preko nje
      });
    });
    if (nastavlja) prepusti.push(MIN - dk);
  }
  if (!prepusti.length) return [];
  const n = prepusti.length, j = n % 10, d = n % 100;
  const kraj = `${n} ${j === 1 && d !== 11 ? 'kraju' : j >= 2 && j <= 4 && (d < 12 || d > 14) ? 'kraja' : 'krajeva'}`;
  if (prepusti.every((p) => Math.abs(p - CENTEREXE_ACAD) < 0.02)) {
    return [`osa prelazi konturu samo za ${mm(CENTEREXE_ACAD)} mm na ${kraj} (dozvoljeno ${MIN}-${MAX} mm): to je CENTEREXE ${mm(CENTEREXE_ACAD)} iz sablona acad.dwt; postavi CENTEREXE 3,5 (ili crtaj iz acadiso.dwt), pa postojece ose obrisi i ponovo postavi CENTERMARK/CENTERLINE: nova vrednost vazi samo za nove oznake`];
  }
  const najm = Math.min(...prepusti), najv = Math.max(...prepusti);
  const raspon = najv - najm < 0.01 ? mm(najm) : `${mm(najm)}-${mm(najv)}`;
  return [`osa prelazi konturu samo za ${raspon} mm na ${kraj} (dozvoljeno ${MIN}-${MAX} mm): produzi ose (LENGTHEN) ili postavi CENTEREXE 3,5`];
}

module.exports = { NEDELJA_KOTA, PROCEP_OSE, proveriDxf, savetOsa, savetKratkaOsa, CENTEREXE_ACAD, uEntitete, razvijBlok, blokZaRazvoj, razvijeno, saveteBloka, spojiOse, izdvojiOkvir, iviceOkvira, razloziPoliliniju, segment, grupisi, oznake, tipZa, DODIR };

};
  defs["predaja/qr.js"] = function (module, exports, require) {
'use strict';
/* cad-lab · QR kod (ISO/IEC 18004), cist JS, bez zavisnosti.
 *
 * Obim (namerno uzak): bajt-rezim (UTF-8), nivoi zastite L i M, verzije 1–10 (do 213 bajtova na M).
 * To pokriva link do studija sa indeksom i vezbom (~60–120 znakova). Maska se bira po cetiri
 * kaznena pravila standarda.
 *
 * Proveravano u tests/qr.test.js: Reed–Solomon prema poznatom primeru "HELLO WORLD" 1-M,
 * format i verzija prema poznatim konstantama, i povratno citanje nezavisnim dekoderom.
 * Granica: citanje pravom kamerom telefona nije automatski provereno na ovom telu.
 *
 * Radi u Node-u (tools/qr-listic.js) i u pregledacu (bundle).
 */

// [ecPoBloku, blokovaG1, podatakaG1, blokovaG2, podatakaG2] po verziji 1..10
const TABELA = {
  L: [null, [7, 1, 19, 0, 0], [10, 1, 34, 0, 0], [15, 1, 55, 0, 0], [20, 1, 80, 0, 0], [26, 1, 108, 0, 0],
    [18, 2, 68, 0, 0], [20, 2, 78, 0, 0], [24, 2, 97, 0, 0], [30, 2, 116, 0, 0], [18, 2, 68, 2, 69]],
  M: [null, [10, 1, 16, 0, 0], [16, 1, 28, 0, 0], [26, 1, 44, 0, 0], [18, 2, 32, 0, 0], [24, 2, 43, 0, 0],
    [16, 4, 27, 0, 0], [18, 4, 31, 0, 0], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44]],
};
const EC_BITI = { L: 1, M: 0 };
const PORAVNANJE = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const MAX_VERZIJA = 10;

// ------------------------------------------------------------ GF(256), polinom 0x11D
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
(function () { let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; })();
const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

function generator(n) { // (x - a^0)(x - a^1)...(x - a^(n-1)), koeficijenti od najviseg stepena
  let g = [1];
  for (let i = 0; i < n; i++) {
    const r = new Array(g.length + 1).fill(0);
    for (let j = 0; j < g.length; j++) { r[j] ^= g[j]; r[j + 1] ^= gfMul(g[j], EXP[i]); }
    g = r;
  }
  return g;
}
function rsOstatak(podaci, n) {
  const g = generator(n), r = new Array(n).fill(0);
  for (const b of podaci) {
    const f = b ^ r.shift(); r.push(0);
    if (f) for (let j = 0; j < n; j++) r[j] ^= gfMul(g[j + 1], f);
  }
  return r;
}

// ------------------------------------------------------------ kapacitet
function sirovihBita(v) { // broj modula za podatke+EC posle svih funkcijskih sara
  let r = (16 * v + 128) * v + 64;
  if (v >= 2) { const na = Math.floor(v / 7) + 2; r -= (25 * na - 10) * na - 55; if (v >= 7) r -= 36; }
  return r;
}
function podatakaKodnih(v, nivo) { const t = TABELA[nivo][v]; return t[1] * t[2] + t[3] * t[4]; }
function kapacitetBajtova(v, nivo) { return Math.floor((podatakaKodnih(v, nivo) * 8 - 4 - (v < 10 ? 8 : 16)) / 8); }

function utf8(s) {
  if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(s));
  return Array.from(Buffer.from(s, 'utf8'));
}

// ------------------------------------------------------------ kodne reci
function kodneReci(bajtovi, v, nivo) {
  const biti = [];
  const dodaj = (val, n) => { for (let i = n - 1; i >= 0; i--) biti.push((val >>> i) & 1); };
  dodaj(4, 4); dodaj(bajtovi.length, v < 10 ? 8 : 16);
  for (const b of bajtovi) dodaj(b, 8);
  const kap = podatakaKodnih(v, nivo) * 8;
  dodaj(0, Math.min(4, kap - biti.length));
  while (biti.length % 8) biti.push(0);
  const podaci = [];
  for (let i = 0; i < biti.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | biti[i + j]; podaci.push(b); }
  for (let p = 0xec; podaci.length < kap / 8; p ^= 0xec ^ 0x11) podaci.push(p);
  return podaci;
}
function prepleti(podaci, v, nivo) {
  const [ec, b1, d1, b2, d2] = TABELA[nivo][v];
  const blokovi = []; let k = 0;
  for (let i = 0; i < b1 + b2; i++) { const n = i < b1 ? d1 : d2; const d = podaci.slice(k, k + n); k += n; blokovi.push({ d, e: rsOstatak(d, ec) }); }
  const out = [], maxD = Math.max(d1, d2);
  for (let i = 0; i < maxD; i++) for (const b of blokovi) if (i < b.d.length) out.push(b.d[i]);
  for (let i = 0; i < ec; i++) for (const b of blokovi) out.push(b.e[i]);
  return out;
}

// ------------------------------------------------------------ BCH format i verzija
function formatBiti(nivo, maska) {
  const d = (EC_BITI[nivo] << 3) | maska; let r = d;
  for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
  return ((d << 10) | r) ^ 0x5412;
}
function verzijaBiti(v) {
  let r = v;
  for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
  return (v << 12) | r;
}

const MASKE = [
  (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

// ------------------------------------------------------------ matrica
function osnovnaMatrica(v) {
  const n = 17 + 4 * v;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const fn = Array.from({ length: n }, () => new Array(n).fill(false));
  const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < n && y < n) { m[y][x] = c; fn[y][x] = true; } };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); } // tajming
  const trazilo = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4); } };
  trazilo(3, 3); trazilo(n - 4, 3); trazilo(3, n - 4);
  const pa = PORAVNANJE[v];
  for (const ay of pa) for (const ax of pa) {
    if ((ax === 6 && ay === 6) || (ax === 6 && ay === pa[pa.length - 1]) || (ay === 6 && ax === pa[pa.length - 1])) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  upisiFormat(m, fn, n, 0, 'M'); // rezervacija; prava vrednost posle izbora maske
  if (v >= 7) { const b = verzijaBiti(v); for (let i = 0; i < 18; i++) { const c = ((b >>> i) & 1) === 1, a = n - 11 + (i % 3), bb = Math.floor(i / 3); set(a, bb, c); set(bb, a, c); } }
  return { n, m, fn };
}
function upisiFormat(m, fn, n, maska, nivo) {
  const b = formatBiti(nivo, maska), bit = (i) => ((b >>> i) & 1) === 1;
  const set = (x, y, c) => { m[y][x] = c; fn[y][x] = true; };
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
  set(8, n - 8, true); // tamni modul
}
function upisiPodatke(m, fn, n, reci) {
  let i = 0; const ukupno = reci.length * 8;
  for (let desno = n - 1; desno >= 1; desno -= 2) {
    if (desno === 6) desno = 5;
    const nagore = ((desno + 1) & 2) === 0;
    for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) {
      const x = desno - j, y = nagore ? n - 1 - k : k;
      if (fn[y][x]) continue;
      m[y][x] = i < ukupno ? ((reci[i >>> 3] >>> (7 - (i & 7))) & 1) === 1 : false;
      i++;
    }
  }
}
function primeniMasku(m, fn, n, maska) {
  const f = MASKE[maska];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fn[y][x] && f(x, y)) m[y][x] = !m[y][x];
}
function kazna(m, n) {
  let p = 0;
  const linija = (get) => {
    let run = 1;
    for (let i = 1; i <= n; i++) {
      if (i < n && get(i) === get(i - 1)) run++;
      else { if (run >= 5) p += 3 + (run - 5); run = 1; }
    }
    const s = Array.from({ length: n }, (_, i) => (get(i) ? '1' : '0')).join('');
    const pad = '0000' + s + '0000';
    for (const uzorak of ['00001011101', '10111010000']) { let k = pad.indexOf(uzorak); while (k !== -1) { p += 40; k = pad.indexOf(uzorak, k + 1); } }
  };
  for (let y = 0; y < n; y++) linija((x) => m[y][x]);
  for (let x = 0; x < n; x++) linija((y) => m[y][x]);
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const c = m[y][x]; if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3; }
  let tamnih = 0; for (const r of m) for (const c of r) if (c) tamnih++;
  const uk = n * n;
  p += (Math.ceil(Math.abs(tamnih * 20 - uk * 10) / uk) - 1) * 10;
  return p;
}

/** napravi(tekst, {nivo:'M', verzija?, maska?}) -> {verzija, nivo, maska, n, moduli: boolean[y][x]} */
function napravi(tekst, opts = {}) {
  const nivo = opts.nivo || 'M';
  if (!TABELA[nivo]) throw new Error(`qr: nivo ${nivo} nije podrzan (L, M)`);
  const bajtovi = utf8(String(tekst));
  let v = opts.verzija || 1;
  while (v <= MAX_VERZIJA && kapacitetBajtova(v, nivo) < bajtovi.length) { if (opts.verzija) break; v++; }
  if (v > MAX_VERZIJA || kapacitetBajtova(v, nivo) < bajtovi.length) throw new Error(`qr: ${bajtovi.length} B ne staje u verziju <= ${MAX_VERZIJA}-${nivo}`);
  const reci = prepleti(kodneReci(bajtovi, v, nivo), v, nivo);
  let naj = null;
  for (let maska = 0; maska < 8; maska++) {
    if (opts.maska !== undefined && opts.maska !== maska) continue;
    const { n, m, fn } = osnovnaMatrica(v);
    upisiPodatke(m, fn, n, reci); primeniMasku(m, fn, n, maska); upisiFormat(m, fn, n, maska, nivo);
    const k = kazna(m, n);
    if (!naj || k < naj.kazna) naj = { verzija: v, nivo, maska, n, moduli: m, kazna: k };
  }
  return naj;
}

/** uSvg(qr, {modul:4, tiha:4, boja}) -> SVG tekst; tiha zona od 4 modula po standardu */
function uSvg(qr, opts = {}) {
  const tiha = opts.tiha === undefined ? 4 : opts.tiha, uk = qr.n + 2 * tiha, mod = opts.modul || 4;
  let d = '';
  for (let y = 0; y < qr.n; y++) for (let x = 0; x < qr.n; x++) if (qr.moduli[y][x]) d += `M${x + tiha},${y + tiha}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${uk} ${uk}" width="${uk * mod}" height="${uk * mod}" shape-rendering="crispEdges" role="img"${opts.naslov ? ` aria-label="${String(opts.naslov).replace(/"/g, '&quot;')}"` : ''}>` +
    `<rect width="${uk}" height="${uk}" fill="#fff"/><path d="${d}" fill="${opts.boja || '#000'}"/></svg>`;
}

module.exports = { napravi, uSvg, kapacitetBajtova, sirovihBita, podatakaKodnih, rsOstatak, formatBiti, verzijaBiti, kodneReci, prepleti, TABELA, PORAVNANJE, MAX_VERZIJA };

};
  defs["predaja/slanje.js"] = function (module, exports, require) {
'use strict';
/* cad-lab · slanje predaje profesoru preko servera Urbanog zurnala (Computing Studio, FGM).
 *
 * Tok: stranica ulaza (studio/ulaz.html) procita QR kod tima (isti QR kao za Urbani zurnal) i indeks,
 * server izda token Studija; Studio tim tokenom salje .cadpack i dobija potvrdu prijema (broj, vreme, SHA-256).
 * Adresa servera se menja (quick tunel), pa se cita iz endpoint.json koji Urbani zurnal objavljuje na Pages.
 *
 * Granica (tacno izgovorena): prijava dokazuje „ima vazeci QR svog tima i upisao je indeks“, ne licni nalog.
 * Ocena se i dalje racuna kod profesora (tools/cadpack-proveri.js), ne veruje se poenima iz pregledaca.
 *
 * Bez zavisnosti; fetch se prosledjuje (pregledac: window.fetch, testovi: lazni fetch).
 */

const ENDPOINT_URL = 'https://3esign.github.io/computing-studio-cartography/endpoint.json';
const KLJUC_PRIJAVE = 'cadlab.prijava';
const KLJUC_POTVRDA = 'cadlab.potvrde';
const KLJUC_REDA = 'cadlab.zaSlanje';
/** F90: paketi iz reda koje je server odbio sa razlogom (npr. VEZBA_ZATVORENA). Ne brisu se bez traga: student ih vidi
 *  u Predaji i moze da preuzme .cadpack za mejl. Najvise MAKS_ODBIJENIH, najnoviji ostaju. */
const KLJUC_ODBIJENO = 'cadlab.odbijeno';
const MAKS_ODBIJENIH = 5;

/** QR tima: "T05-KOD", ".../#T05-KOD" ili "#t=T05&k=KOD" (isti oblici kao u Urbanom zurnalu). */
function izvuciQr(sirovo) {
  const s = String(sirovo || '').trim();
  if (!s) return null;
  const m = /(?:^|#|\s)(T\d{2})-([A-Za-z0-9]{4,28})\b/i.exec(s);
  if (m) return { tim: m[1].toUpperCase(), kod: m[2].toUpperCase() };
  const hp = s.indexOf('#');
  if (hp >= 0) {
    const p = new URLSearchParams(s.slice(hp + 1));
    const pt = p.get('t') || p.get('tim');
    const pk = p.get('k') || p.get('kod');
    if (pt && pk && /^T\d{2}$/i.test(pt.trim()) && /^[A-Za-z0-9]{4,28}$/.test(pk.trim())) return { tim: pt.trim().toUpperCase(), kod: pk.trim().toUpperCase() };
  }
  return null;
}

/** Prihvata samo https adresu (ili http na localhost-u za lokalnu probu); bez kose crte na kraju. */
function cistaAdresa(a) {
  const s = String(a || '').trim().replace(/\/+$/, '');
  if (/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(s)) return s;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(s)) return s;
  return '';
}

/** Zapis indeksa (bez razmaka, mala slova). */
function kljucIndeksa(indeks) { return String(indeks || '').trim().toLowerCase().replace(/\s+/g, ''); }
/** Kljuc studenta: broj/godina bez obzira na zapis ("91/2026", "091/26", "91/26g" -> "91/26"); indeks bez tog oblika
 *  ostaje doslovan. Isto pravilo kao kljucIndeksa u katalog/projekcije.js i kljucStudenta na serveru predaja. */
function kljucStudenta(indeks) {
  const k = kljucIndeksa(indeks), m = /^0*(\d{1,6})[/._-](?:20)?(\d{2})\p{L}{0,4}$/u.exec(k);
  return m ? m[1] + '/' + m[2] : k;
}
/** Isti student bez obzira na zapis ("91/2026" = "91/26"). Server od F44 po istom pravilu poredi indeks paketa sa prijavom. */
function istiStudent(a, b) { return kljucStudenta(a) === kljucStudenta(b); }

/** Red za slanje je objekat { "<zapis indeksa>|<vezba>": {tekst, vezba, vreme, potpis} }. Paket ostaje pod zapisom pod
 *  kojim je sacuvan, a pripada studentu bez obzira na zapis: posle ponovne prijave kao "91/2026" salje se i paket
 *  sacuvan pod "91/26". */
function indeksIzKljucaReda(kljuc) { const s = String(kljuc || ''), i = s.lastIndexOf('|'); return i < 0 ? s : s.slice(0, i); }
/** Paketi jednog studenta u redu: [{kljuc, tekst, vezba, vreme, potpis}], najstariji prvi. */
function stavkeStudenta(red, indeks) {
  return Object.keys(red || {}).filter((k) => red[k] && red[k].tekst && istiStudent(indeksIzKljucaReda(k), indeks))
    .map((k) => ({ kljuc: k, ...red[k] })).sort((a, b) => String(a.vreme || '').localeCompare(String(b.vreme || '')));
}
/** Kljucevi reda jednog studenta za jednu vezbu (pod svim zapisima indeksa). */
function kljuceviStudenta(red, indeks, vezba) {
  return Object.keys(red || {}).filter((k) => k.endsWith('|' + vezba) && istiStudent(indeksIzKljucaReda(k), indeks));
}

/** Adresa servera. `api` iz linka (?api=) vazi samo kad je Studio otvoren lokalno (proba). */
async function adresaServera(fetchFn, { api = '', lokalno = false } = {}) {
  if (lokalno && cistaAdresa(api)) return cistaAdresa(api);
  // F42: bez mreze fetch baca sirovu gresku pregledaca ("Failed to fetch"); ide kroz mreza() kao i ostali pozivi
  const r = await mreza(fetchFn, ENDPOINT_URL + '?t=' + Date.now(), { cache: 'no-store' }, ROK_ADRESE_MS);
  if (!r.ok) throw greska('BEZ_ADRESE', 'Adresa servera nije dostupna. Proveri internet i pokušaj ponovo.');
  const j = await citajJson(r);
  const a = cistaAdresa(j && j.api);
  if (!a) throw greska('BEZ_ADRESE', 'Server za predaju trenutno nije objavljen. Javi se profesoru.');
  return a;
}

function greska(kod, poruka, status = 0) { return Object.assign(new Error(poruka), { kod, status }); }

async function citajJson(r) {
  try { return await r.json(); } catch { return null; }
}

/** Pretvara odgovor servera u rezultat ili baca gresku sa porukom za studenta. */
async function odgovor(r) {
  const j = await citajJson(r);
  if (r.ok && j && j.ok) return j;
  const kod = (j && j.kod_greske) || ('HTTP_' + r.status);
  const poruka = (j && j.poruka) || (r.status === 413 ? 'Crtež je prevelik za slanje.' : `Server je odbio zahtev (HTTP ${r.status}).`);
  throw greska(kod, poruka, r.status);
}

/** Rok za odgovor: na slaboj vezi zahtev ne sme da visi bez kraja (dugme „Pošalji profesoru“ je za to vreme zakljucano). */
const ROK_MS = 45000, ROK_ADRESE_MS = 15000;

/** Mrezni poziv sa rokom. Svaki neuspeh veze (nema interneta, server ugasen, istek roka) je greska MREZA sa porukom za studenta. */
async function mreza(fetchFn, url, opcije, rokMs = ROK_MS) {
  const prekid = typeof AbortController === 'function' && rokMs > 0 ? new AbortController() : null;
  const sat = prekid ? setTimeout(() => prekid.abort(), rokMs) : null;
  try {
    return await fetchFn(url, prekid ? { ...opcije, signal: prekid.signal } : opcije);
  } catch {
    throw greska('MREZA', 'Server nije dostupan (nema interneta ili je računar profesora ugašen).');
  } finally { if (sat) clearTimeout(sat); }
}

/** Privremena smetnja: paket ostaje u redu i salje se kasnije. To su greske veze (MREZA), adresa servera koja se ne
 *  moze procitati (BEZ_ADRESE), odgovor prolaza umesto servera (HTTP 502/503/504/52x: racunar profesora ne radi) i
 *  greska bez koda (neocekivana: crtez se ne baca). Odbijanje servera sa kodom (drugi indeks, istekla prijava...) nije. */
function privremena(e) {
  if (!e || !e.kod) return true;
  if (e.kod === 'MREZA' || e.kod === 'BEZ_ADRESE') return true;
  const st = Number(e.status) || 0;
  return e.kod === 'HTTP_' + st && (st === 502 || st === 503 || st === 504 || (st >= 520 && st <= 530));
}

/** Poruka studentu kad paket ostane u redu. naMrezi === false: pregledac zna da nema veze; inace je verovatno do servera. */
function porukaCekanja(naMrezi, sacuvano = true) {
  const uzrok = naMrezi === false ? 'Nema interneta.' : 'Server profesora trenutno nije dostupan.';
  return sacuvano
    ? uzrok + ' Crtež je sačuvan na ovom uređaju i čeka slanje: Studio ga šalje sam čim veza proradi, a potvrda stiže ovde. Rezerva: Preuzmi .cadpack i pošalji ga mejlom.'
    : uzrok + ' Crtež nije mogao da se sačuva za kasnije slanje. Preuzmi .cadpack i pošalji ga mejlom.';
}

/** Poruka studentu kad server pri rucnom slanju javi da je prijava istekla. sacuvano: paket je u redu i salje se sam posle prijave. */
function porukaIsteklePrijave(sacuvano = true) {
  return sacuvano
    ? 'Prijava je istekla. Crtež je sačuvan na ovom uređaju i čeka slanje: prijavi se ponovo i predaja se šalje sama, ne moraš je slati ponovo.'
    : 'Prijava je istekla, a crtež nije mogao da se sačuva za kasnije slanje. Prijavi se ponovo, pa dodirni „Pošalji profesoru“.';
}

/** Salje pakete iz reda jedan po jedan: stavke = [{kljuc, tekst}]. Posle svake stavke zove naIshod:
 *  {kljuc, potvrda} (primljeno, stavka izlazi iz reda) ili {kljuc, greska} (server je odbio paket, stavka izlazi iz reda).
 *  Privremena smetnja i istekla prijava prekidaju slanje: ta i preostale stavke OSTAJU u redu. Vraca {prekid: greska|null}. */
async function posaljiRed(fetchFn, api, token, stavke, naIshod) {
  for (const st of stavke) {
    try {
      const potvrda = await posalji(fetchFn, api, token, st.tekst);
      naIshod({ kljuc: st.kljuc, potvrda });
    } catch (e) {
      if (privremena(e) || e.kod === 'NEVAZECA_PRIJAVA') return { prekid: e };
      naIshod({ kljuc: st.kljuc, greska: e });
    }
  }
  return { prekid: null };
}

/** F90: zapamti paket koji je server odbio: odb = { kljuc: {tekst, vezba, vreme, odbijeno, kod, poruka} }. Vraca nov objekat. */
function zadrziOdbijeno(odb, st, greska, sad = new Date().toISOString()) {
  const novo = { ...(odb || {}) };
  if (!st || !st.tekst) return novo;
  novo[st.kljuc] = { tekst: st.tekst, vezba: st.vezba, vreme: st.vreme || '', odbijeno: sad, kod: (greska && greska.kod) || '', poruka: (greska && greska.message) || '' };
  const kljucevi = Object.keys(novo).sort((a, b) => String(novo[b].odbijeno).localeCompare(String(novo[a].odbijeno)));
  for (const k of kljucevi.slice(MAKS_ODBIJENIH)) delete novo[k];
  return novo;
}

/** POST /api/cad/ulaz -> {tim, indeks, u_timu, token} */
async function ulaz(fetchFn, api, { tim, kod, indeks }) {
  const r = await mreza(fetchFn, api + '/api/cad/ulaz', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tim, kod, indeks }),
  });
  return odgovor(r);
}

/** POST /api/cad/predaja (telo = tekst .cadpack) -> potvrda {broj, vreme, sha256, vezba, ...} */
async function posalji(fetchFn, api, token, tekst) {
  const r = await mreza(fetchFn, api + '/api/cad/predaja', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: tekst,
  });
  return odgovor(r);
}

/** GET /api/cad/ja -> {tim, indeks, u_timu, predaje[]} */
async function ja(fetchFn, api, token) {
  const r = await mreza(fetchFn, api + '/api/cad/ja', { headers: { Authorization: 'Bearer ' + token } });
  return odgovor(r);
}

/** F94: GET /api/cad/paket/<broj> -> tekst SOPSTVENOG .cadpack paketa (vracanje crteza u Studio sa servera).
 *  Tudji ili nepostojeci broj: greska NEMA_PAKETA; istekla prijava: NEVAZECA_PRIJAVA. */
async function paket(fetchFn, api, token, broj) {
  const r = await mreza(fetchFn, api + '/api/cad/paket/' + encodeURIComponent(String(broj)), { headers: { Authorization: 'Bearer ' + token } });
  if (r.ok) return r.text();
  return odgovor(r);
}

/** F94: predaje sa /api/cad/ja koje mogu da se vrate u Studio za vezbu (ili sve kad vezba nije data), najnovije prve. */
function paketiZaVracanje(predaje, vezba) {
  return (Array.isArray(predaje) ? predaje : [])
    .filter((p) => p && Number.isInteger(p.broj) && (!vezba || p.vezba === vezba))
    .sort((a, b) => String(b.vreme || '').localeCompare(String(a.vreme || '')) || b.broj - a.broj);
}

/** F94: kratak opis predaje u spisku „Moji radovi sa servera“: „V21 · br. 269 · 14.12. u 21:25“. */
function opisPredaje(p) {
  const d = new Date(p.vreme);
  const dva = (n) => String(n).padStart(2, '0');
  const kad = isNaN(d) ? String(p.vreme || '') : `${dva(d.getDate())}.${dva(d.getMonth() + 1)}. u ${dva(d.getHours())}:${dva(d.getMinutes())}`;
  return `${p.vezba} · br. ${p.broj} · ${kad}` + (p.kasno === true ? ' · posle roka' : '');
}

/** Kratak tekst potvrde za studenta. */
function tekstPotvrde(p) {
  const d = new Date(p.vreme);
  const dva = (n) => String(n).padStart(2, '0');
  const kad = isNaN(d) ? String(p.vreme || '') : `${dva(d.getDate())}.${dva(d.getMonth() + 1)}. u ${dva(d.getHours())}:${dva(d.getMinutes())}`;
  return `Primljeno: predaja br. ${p.broj} · ${p.vezba} · ${kad} · otisak ${String(p.sha256 || '').slice(0, 10)}` +
    (p.ponovljeno ? ' (isti crtež je već bio primljen)' : '') +
    (p.kasno === true ? ' · primljeno posle roka' : '') +
    (p.u_timu === false ? ' · indeks nije na spisku tima, profesor će proveriti' : '');
}

module.exports = { ENDPOINT_URL, KLJUC_PRIJAVE, KLJUC_POTVRDA, KLJUC_REDA, KLJUC_ODBIJENO, MAKS_ODBIJENIH, zadrziOdbijeno, ROK_MS, ROK_ADRESE_MS, izvuciQr, cistaAdresa, kljucIndeksa, kljucStudenta, istiStudent, indeksIzKljucaReda, stavkeStudenta, kljuceviStudenta, adresaServera, mreza, privremena, porukaCekanja, porukaIsteklePrijave, ulaz, posalji, posaljiRed, ja, paket, paketiZaVracanje, opisPredaje, tekstPotvrde };

};
  defs["studio/projekti.js"] = function (module, exports, require) {
'use strict';
/**
 * cad-lab / studio / projekti.js — K2: lossless cuvanje (.cadlab.json), vise crteza u pregledacu i uvoz .dxf / .cadpack (bez DOM-a).
 *
 * Cuva ceo crtez bez razlaganja polilinija, srafura, slojeva, LTSCALE, stila kota i beleski povratne informacije.
 * Uvoz .dxf cita zaglavlje ($INSUNITS, $LTSCALE), slojeve iz TABLES, razvija imenovane blokove (ACAD.razvijBlok),
 * cuva ravne polilinije kao LWPOLYLINE, polilinije sa lukovima (bulge) razlaze u LINE/ARC i sastavlja srafure (OTV).
 */

const DXF = require('../core/dxf');
const DOC = require('../core/doc');
const SR = require('../core/srafura');
const KOTA = require('../core/kota');
const PK = require('../predaja/cadpack');
const SLJ = require('./slojevi');
const OTV = require('./otvori-paket');
const ACAD = require('../predaja/acad');
const MJ = require('./mobi-jezgro');

const FORMAT = 'cadlab/crtez/v1';
const KLJUC_SPISKA = 'cadlab.projekti.v1';
const PREFIKS = 'cadlab.projekat.';
const NAJVECI_FAJL = 8 * 1024 * 1024;

const broj = (v) => typeof v === 'number' && Number.isFinite(v);
const tacka = (p) => !!(p && broj(p.x) && broj(p.y));
const kopija = (o) => JSON.parse(JSON.stringify(o));
const normJedinica = (j) => (j === 'mm' ? 'mm' : 'cm');

/** Normalizuje tip entiteta u oblik koji CadLab studio crta i cuva bez gubitka polilinija i srafura. */
function ocistiEntitet(e) {
  if (!e || typeof e !== 'object' || typeof e.type !== 'string') return null;
  const k = kopija(e);
  if (k.type === 'LINE') { if (!tacka(k.p1) || !tacka(k.p2)) return null; }
  else if (k.type === 'XLINE' || k.type === 'RAY') { if (!tacka(k.p1) || !tacka(k.p2) || Math.hypot(k.p2.x - k.p1.x, k.p2.y - k.p1.y) < 1e-9) return null; }
  else if (k.type === 'CIRCLE') { if (!tacka(k.center) || !broj(k.r) || !(k.r > 0)) return null; }
  else if (k.type === 'ARC') { if (!tacka(k.center) || !broj(k.r) || !(k.r > 0) || !broj(k.startAngle) || !broj(k.endAngle)) return null; }
  else if (k.type === 'LWPOLYLINE') {
    if (!Array.isArray(k.vertices) || k.vertices.length < 2) return null;
    k.vertices = k.vertices.filter(tacka).map((t) => ({ x: t.x, y: t.y }));
    if (k.vertices.length < 2) return null;
    k.closed = !!k.closed;
  } else if (k.type === 'HATCH') {
    if (!Array.isArray(k.petlje) || !k.petlje.length) return null;
    k.petlje = k.petlje.map((pe) => (Array.isArray(pe) ? pe.filter(tacka).map((t) => ({ x: t.x, y: t.y })) : [])).filter((pe) => pe.length >= 3);
    if (!k.petlje.length) return null;
    if (!SR.UZORCI[k.obrazac]) k.obrazac = 'SOLID';
    if (!broj(k.skala) || !(k.skala > 0)) k.skala = 1;
    if (!broj(k.ugao)) k.ugao = 0;
  } else if (k.type === 'TEXT') {
    if (!tacka(k.p1) || typeof k.text !== 'string' || !k.text.trim()) return null;
    if (!broj(k.height) || !(k.height > 0)) k.height = 2.5;
    if (!broj(k.rotation)) k.rotation = 0;
  } else if (k.type === 'DIMENSION') {
    if (!tacka(k.p1) || !PK.jeKota(k)) return null;
  } else {
    return null;
  }
  k.pogled = k.pogled === 'tlocrt' || k.pogled === 'bokocrt' ? k.pogled : 'nacrt';
  if (!k.layer) k.layer = k.type === 'DIMENSION' ? 'KOTE' : k.type === 'TEXT' ? 'TEKST' : k.type === 'HATCH' ? 'SRAFURA' : 'VIDLJIVE';
  return k;
}

/** Dodeli uzastopne ID-eve i poravnaj nextId da Undo/Red/novi entiteti nemaju sudare. */
function dodeliIdove(ent) {
  let maxId = 0;
  const out = [];
  for (const raw of ent || []) {
    const e = ocistiEntitet(raw);
    if (!e) continue;
    e.id = Number.isInteger(e.id) && e.id > 0 && !out.some((x) => x.id === e.id) ? e.id : ++maxId;
    if (e.id > maxId) maxId = e.id;
    out.push(e);
  }
  return { ent: out, nextId: maxId + 1 };
}

function ocistiBeleske(lista) {
  if (!Array.isArray(lista)) return [];
  return lista.filter((b) => b && typeof b.tekst === 'string' && tacka(b)).map((b, i) => ({
    id: b.id || 'b' + (i + 1), x: b.x, y: b.y, tekst: b.tekst.slice(0, 500),
    ...(b.kontekst ? { kontekst: String(b.kontekst).slice(0, 200) } : {}),
    ...(b.vreme ? { vreme: String(b.vreme) } : {}),
  }));
}

/** Lossless JSON serijalizacija za .cadlab.json fajl i za skladiste u pregledacu. */
function serijalizuj(podaci, saFormatom = true) {
  const { ent, nextId } = dodeliIdove(podaci && podaci.ent);
  const sl = SLJ.procitaj(podaci && podaci.slojevi);
  const imaSlojeva = Object.keys(sl.korisnicki).length || Object.keys(sl.stanje).length || Object.keys(sl.osnovni).length;
  const beleske = ocistiBeleske(podaci && podaci.beleske);
  const utisak = typeof (podaci && podaci.utisak) === 'string' ? podaci.utisak.slice(0, 500) : '';
  const o = {
    ...(saFormatom ? { format: FORMAT } : {}),
    naziv: String((podaci && podaci.naziv) || 'Slobodan crtež').trim().slice(0, 60) || 'Slobodan crtež',
    jedinica: normJedinica(podaci && podaci.jedinica),
    ent,
    nextId: Math.max(nextId, (podaci && podaci.nextId) || 1),
    ...(podaci && podaci.ime ? { ime: String(podaci.ime).slice(0, 60) } : {}),
    ...(imaSlojeva ? { slojevi: sl } : {}),
    ...(podaci && broj(podaci.ltscale) && podaci.ltscale > 0 ? { ltscale: podaci.ltscale } : {}),
    ...(podaci && podaci.dimstil && Object.keys(KOTA.ociscenStil(podaci.dimstil)).length ? { dimstil: KOTA.ociscenStil(podaci.dimstil) } : {}),
    ...(beleske.length ? { beleske } : {}),
    ...(utisak ? { utisak } : {}),
    sacuvano: new Date().toISOString(),
  };
  return JSON.stringify(o, null, saFormatom ? 2 : 0);
}

/** Cita .cadlab.json, .cadpack ili cadlab.mobi.v1 / feedback JSON bez bacanja izuzetka. */
function procitajJson(tekst, imeFajla = '') {
  if (typeof tekst !== 'string' || !tekst.trim()) return { ok: false, greska: 'Fajl je prazan.' };
  if (tekst.length > NAJVECI_FAJL) return { ok: false, greska: 'Fajl je prevelik za otvaranje u pregledaču.' };
  let d;
  try { d = JSON.parse(tekst); } catch (_) { return { ok: false, greska: 'Fajl nije ispravan JSON.' }; }
  if (!d || typeof d !== 'object') return { ok: false, greska: 'Neispravan sadržaj fajla.' };

  // .cadpack paket
  if (d.format === PK.FORMAT) {
    const r = OTV.crtezIzPaketa(tekst);
    if (r.greska) return { ok: false, greska: r.greska };
    const { ent, nextId } = dodeliIdove(r.ent);
    const naziv = imeFajla ? imeFajla.replace(/\.(cadpack|json)$/i, '') : `${r.vezba || 'Paket'}`;
    return {
      ok: true,
      podaci: {
        naziv: naziv.slice(0, 60) || 'Crtež iz paketa',
        jedinica: r.vezba === 'SLOBODNO-CM' || r.vezba === 'V20' || r.vezba === 'V21' || r.vezba === 'V22' ? 'cm' : 'mm',
        ent, nextId, ime: r.ime || '', slojevi: SLJ.prazno(), ltscale: null, dimstil: null, beleske: [], utisak: '',
      },
      upozorenja: r.broj.preskoceno ? [`Preskočeno nepoznatih objekata: ${r.broj.preskoceno}`] : [],
    };
  }

  // cadlab/crtez/v1 (.cadlab.json) ili sirov zapis stanja
  if (d.format === FORMAT || Array.isArray(d.ent)) {
    const { ent, nextId } = dodeliIdove(d.ent);
    return {
      ok: true,
      podaci: {
        naziv: String(d.naziv || (imeFajla ? imeFajla.replace(/\.cadlab\.json$/i, '').replace(/\.json$/i, '') : 'Uvezen crtež')).slice(0, 60),
        jedinica: normJedinica(d.jedinica),
        ent, nextId, ime: typeof d.ime === 'string' ? d.ime.slice(0, 60) : '',
        slojevi: SLJ.procitaj(d.slojevi),
        ltscale: broj(d.ltscale) && d.ltscale > 0 ? d.ltscale : null,
        dimstil: d.dimstil ? KOTA.ociscenStil(d.dimstil) : null,
        beleske: ocistiBeleske(d.beleske),
        utisak: typeof d.utisak === 'string' ? d.utisak.slice(0, 500) : '',
      },
      upozorenja: [],
    };
  }

  // stari Mobi CAD JSON (cadlab.mobi.v1 ili cadlab-mobi-feedback/v1)
  const mobiEnt = Array.isArray(d.entities) ? d.entities : (d.crtez && Array.isArray(d.crtez.entities) ? d.crtez.entities : null);
  if (mobiEnt) {
    const { ent, nextId } = dodeliIdove(mobiEnt);
    return {
      ok: true,
      podaci: {
        naziv: (imeFajla ? imeFajla.replace(/\.json$/i, '') : 'Mobi CAD crtež').slice(0, 60),
        jedinica: 'mm', ent, nextId, ime: '', slojevi: SLJ.prazno(), ltscale: null, dimstil: null,
        beleske: ocistiBeleske(d.beleske), utisak: typeof d.utisak === 'string' ? d.utisak.slice(0, 500) : '',
      },
      upozorenja: [],
    };
  }
  return { ok: false, greska: 'Nepoznat JSON format (očekuje se .cadlab.json ili .cadpack).' };
}

const mapTipLinije = (tip) => {
  const s = String(tip || '').toUpperCase();
  if (s.includes('CENTER')) return 'CENTER';
  if (s.includes('HIDDEN')) return 'HIDDEN';
  if (s.includes('DASH')) return 'DASHED';
  return 'CONTINUOUS';
};
const najblizaDebljina = (lw) => {
  if (!(lw > 0)) return 25;
  return SLJ.DEBLJINE.reduce((best, x) => (Math.abs(x - lw) < Math.abs(best - lw) ? x : best), SLJ.DEBLJINE[0]);
};

/**
 * Lossless DXF uvoz za cist CAD: cita $INSUNITS ($LTSCALE), slojeve, blokove, polilinije (ravne kao LWPOLYLINE,
 * sa bulge kao LINE/ARC), SOLID/LINE srafure (OTV.srafureIzSolida / srafureIzLinija), TEXT i DIMENSION.
 */
function uveziDxf(tekst, imeFajla = '') {
  if (typeof tekst !== 'string' || !tekst.trim()) return { ok: false, greska: 'DXF fajl je prazan.' };
  if (tekst.length > NAJVECI_FAJL) return { ok: false, greska: 'DXF fajl je prevelik za otvaranje u pregledaču.' };
  let doc;
  try { doc = DXF.parseDxfDoc(tekst); } catch (e) { return { ok: false, greska: 'DXF nije čitljiv: ' + ((e && e.message) || 'greška') }; }
  if (!doc || !Array.isArray(doc.entities)) return { ok: false, greska: 'DXF nema sekciju ENTITIES.' };

  const upozorenja = [...(doc.upozorenja || [])];
  let faktor = 1;
  let jedinica = 'cm';
  if (doc.insunits === 4) jedinica = 'mm';
  else if (doc.insunits === 5) jedinica = 'cm';
  else if (doc.insunits === 6) {
    jedinica = 'cm'; faktor = 100;
    upozorenja.push('DXF je bio u metrima ($INSUNITS 6): mere su prevedene u cm (×100).');
  }

  const normSlojIme = (ime) => {
    const k = SLJ.kljucImena(ime);
    return !k || k === '0' ? 'VIDLJIVE' : k;
  };
  const sl = SLJ.prazno();
  for (const l of Object.values(doc.layers || {})) {
    const k = SLJ.kljucImena(l.name);
    if (!k || k === '0' || k === 'DEFPOINTS') continue;
    const c = Math.abs(l.color || 7);
    const props = {
      name: k,
      color: SLJ.BOJE[c] ? c : 7,
      linetype: mapTipLinije(l.linetype),
      lineweight: l.lineweight > 0 ? najblizaDebljina(l.lineweight) : (SLJ.OSNOVNI[k] ? SLJ.OSNOVNI[k].lineweight : 25),
    };
    if (SLJ.OSNOVNI[k]) {
      const osn = SLJ.OSNOVNI[k], iz = {};
      if (props.color !== osn.color) iz.color = props.color;
      if (props.linetype !== osn.linetype) iz.linetype = props.linetype;
      if (props.lineweight !== osn.lineweight) iz.lineweight = props.lineweight;
      if (Object.keys(iz).length) sl.osnovni[k] = iz;
    } else if (SLJ.ispravnoIme(k)) {
      sl.korisnicki[k] = props;
    }
    if (l.iskljucen || l.zamrznut) sl.stanje[k] = { on: !l.iskljucen, lock: !!l.zamrznut };
  }

  const skaliraj = (p) => (p && broj(p.x) && broj(p.y) ? { x: p.x * faktor, y: p.y * faktor } : p);
  const skalirajEntitet = (raw) => {
    const e = kopija(raw);
    e.layer = normSlojIme(e.layer);
    if (faktor === 1) return e;
    if (e.p1) e.p1 = skaliraj(e.p1);
    if (e.p2) e.p2 = skaliraj(e.p2);
    if (e.p3) e.p3 = skaliraj(e.p3);
    if (e.p4) e.p4 = skaliraj(e.p4);
    if (e.center) e.center = skaliraj(e.center);
    if (broj(e.r)) e.r *= faktor;
    if (broj(e.height)) e.height *= faktor;
    if (Array.isArray(e.vertices)) e.vertices = e.vertices.map((t) => ({ ...t, x: t.x * faktor, y: t.y * faktor }));
    if (e.kota) {
      if (e.kota.d13) e.kota.d13 = skaliraj(e.kota.d13);
      if (e.kota.d14) e.kota.d14 = skaliraj(e.kota.d14);
      if (e.kota.d15) e.kota.d15 = skaliraj(e.kota.d15);
    }
    return e;
  };

  const sirovi = [];
  for (const e of doc.entities) {
    if (e.type === 'INSERT') {
      if (String(e.blok || '').toUpperCase() === 'ZAGLAVLJE') continue;
      const razlog = {};
      const razv = ACAD.razvijBlok(e, doc.blokovi, razlog);
      if (razv) for (const r of razv) sirovi.push(skalirajEntitet(r));
      else if (razlog.ime) upozorenja.push(`Blok ${razlog.ime} nije razvijen (${razlog.zasto}).`);
    } else {
      sirovi.push(skalirajEntitet(e));
    }
  }

  const out = [], solidi = [], uzorak = [];
  let preskoceno = 0;
  for (const e of sirovi) {
    if (e.type === 'LWPOLYLINE') {
      const imaBulge = Array.isArray(e.vertices) && e.vertices.some((v) => v && v.bulge);
      if (imaBulge) {
        const seg = ACAD.razloziPoliliniju(e);
        for (const s of seg) out.push(s);
      } else {
        out.push({ type: 'LWPOLYLINE', vertices: e.vertices.map((t) => ({ x: t.x, y: t.y })), closed: !!e.closed, layer: e.layer });
      }
      continue;
    }
    if (e.type === 'SOLID' && tacka(e.p1) && tacka(e.p2) && tacka(e.p3) && tacka(e.p4)) {
      solidi.push(e);
      continue;
    }
    if (e.type === 'LINE' && e.layer === 'SRAFURA' && tacka(e.p1) && tacka(e.p2)) {
      uzorak.push(e);
      continue;
    }
    const c = ocistiEntitet(e);
    if (c) out.push(c);
    else preskoceno++;
  }
  if (solidi.length) {
    const s = OTV.srafureIzSolida(solidi);
    for (const h of s.hatch) out.push(h);
  }
  if (uzorak.length) {
    const u = OTV.srafureIzLinija(uzorak, out);
    for (const h of [...u.hatch, ...u.trake]) out.push(h);
    for (const l of u.ostale) out.push({ type: 'LINE', p1: l.p1, p2: l.p2, layer: l.layer });
  }

  for (const e of out) {
    if (!SLJ.OSNOVNI[e.layer] && !sl.korisnicki[e.layer] && SLJ.ispravnoIme(e.layer)) {
      sl.korisnicki[e.layer] = { name: e.layer, color: 7, linetype: 'CONTINUOUS', lineweight: 25 };
    }
  }
  if (preskoceno) upozorenja.push(`Preskočeno nepodržanih entiteta: ${preskoceno}`);
  const { ent, nextId } = dodeliIdove(out);
  const naziv = (imeFajla ? imeFajla.replace(/\.dxf$/i, '') : 'Uvezeni DXF').trim().slice(0, 60) || 'Uvezeni DXF';
  return {
    ok: true,
    podaci: {
      naziv, jedinica, ent, nextId, ime: '', slojevi: sl,
      ltscale: broj(doc.ltscale) && doc.ltscale > 0 ? doc.ltscale * faktor : null,
      dimstil: null, beleske: [], utisak: '',
    },
    upozorenja,
  };
}

/** Otvara .cadlab.json, .cadpack, mobi .json ili .dxf po imenu/sadrzaju fajla. */
function otvoriFajl(imeFajla, tekst) {
  if (typeof tekst !== 'string' || !tekst.trim()) return { ok: false, greska: 'Fajl je prazan.' };
  const s = tekst.trimStart();
  if (/\.dxf$/i.test(imeFajla || '') || (!s.startsWith('{') && /\bSECTION\b[\s\S]*\bENTITIES\b/.test(tekst.slice(0, 8192)))) {
    return uveziDxf(tekst, imeFajla);
  }
  return procitajJson(tekst, imeFajla);
}

// ------------------------------------------------------------ vise projekata u pregledacu
const citajJsonSkladista = (st, k) => { try { return JSON.parse(st.getItem(k) || 'null'); } catch (_) { return null; } };
const upisiSkladiste = (st, k, v) => { try { st.setItem(k, v); return true; } catch (_) { return false; } };
const genId = () => 'p-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);

function podatakZaStavku(id, naziv, jedinica, ent) {
  return { id, naziv, jedinica: normJedinica(jedinica), brObjekata: Array.isArray(ent) ? ent.length : 0, izmenjen: new Date().toISOString() };
}

function migrirajStare(st) {
  const vec = citajJsonSkladista(st, KLJUC_SPISKA);
  if (vec && Array.isArray(vec.spisak) && vec.spisak.length) return vec;
  const reg = { aktivan: null, spisak: [] };
  const dodaj = (naziv, jed, raw) => {
    const id = genId();
    const pod = { naziv, jedinica: jed, ent: raw.ent || [], nextId: raw.nextId || 1, ime: raw.ime || '', slojevi: raw.slojevi, ltscale: raw.ltscale, dimstil: raw.dimstil, beleske: raw.beleske || [], utisak: raw.utisak || '' };
    if (!upisiSkladiste(st, PREFIKS + id, serijalizuj(pod, false))) return null;
    reg.spisak.push(podatakZaStavku(id, naziv, jed, pod.ent));
    if (!reg.aktivan) reg.aktivan = id;
    return id;
  };
  const cm = citajJsonSkladista(st, 'cadlab.crtez.primer.SLOBODNO-CM');
  if (cm && Array.isArray(cm.ent) && cm.ent.length) dodaj('Slobodan crtež (cm)', 'cm', cm);
  const mm = citajJsonSkladista(st, 'cadlab.crtez.primer.SLOBODNO');
  if (mm && Array.isArray(mm.ent) && mm.ent.length) dodaj('Slobodan crtež (mm)', 'mm', mm);
  const mobi = MJ.ucitajStanje(st.getItem(MJ.KLJUC));
  if (mobi.entities.length || mobi.beleske.length) {
    const ent = mobi.entities.map((e) => ({ ...e, layer: 'VIDLJIVE', pogled: 'nacrt' }));
    dodaj('Mobi CAD crtež', 'mm', { ent, beleske: mobi.beleske, utisak: mobi.utisak });
  }
  if (!reg.spisak.length) {
    const podrazumJed = normJedinica(st.getItem('cadlab.cad.jedinica'));
    dodaj('Crtež 1', podrazumJed, { ent: [] });
  }
  upisiSkladiste(st, KLJUC_SPISKA, JSON.stringify(reg));
  return reg;
}

const spisak = (st) => migrirajStare(st);

function ucitajProjekat(st, id) {
  const reg = migrirajStare(st);
  const cilj = reg.spisak.find((x) => x.id === id) || reg.spisak[0];
  const raw = citajJsonSkladista(st, PREFIKS + cilj.id);
  const { ent, nextId } = dodeliIdove(raw && raw.ent);
  return {
    id: cilj.id,
    naziv: (raw && raw.naziv) || cilj.naziv,
    jedinica: normJedinica((raw && raw.jedinica) || cilj.jedinica),
    ent, nextId,
    ime: (raw && raw.ime) || '',
    slojevi: SLJ.procitaj(raw && raw.slojevi),
    ltscale: raw && broj(raw.ltscale) && raw.ltscale > 0 ? raw.ltscale : null,
    dimstil: raw && raw.dimstil ? KOTA.ociscenStil(raw.dimstil) : null,
    beleske: ocistiBeleske(raw && raw.beleske),
    utisak: typeof (raw && raw.utisak) === 'string' ? raw.utisak : '',
  };
}

function sacuvajProjekat(st, id, podaci) {
  const reg = migrirajStare(st);
  const i = reg.spisak.findIndex((x) => x.id === id);
  const naziv = String((podaci && podaci.naziv) || (i >= 0 ? reg.spisak[i].naziv : 'Crtež')).trim().slice(0, 60) || 'Crtež';
  const jed = normJedinica((podaci && podaci.jedinica) || (i >= 0 ? reg.spisak[i].jedinica : 'cm'));
  const json = serijalizuj({ ...podaci, naziv, jedinica: jed }, false);
  if (!upisiSkladiste(st, PREFIKS + id, json)) return false;
  const stavka = podatakZaStavku(id, naziv, jed, podaci && podaci.ent);
  if (i >= 0) reg.spisak[i] = stavka; else reg.spisak.unshift(stavka);
  reg.aktivan = id;
  return upisiSkladiste(st, KLJUC_SPISKA, JSON.stringify(reg));
}

function postaviAktivni(st, id) {
  const reg = migrirajStare(st);
  if (!reg.spisak.some((x) => x.id === id)) return null;
  reg.aktivan = id;
  upisiSkladiste(st, KLJUC_SPISKA, JSON.stringify(reg));
  return ucitajProjekat(st, id);
}

function noviProjekat(st, podaci = {}) {
  const reg = migrirajStare(st);
  const id = genId();
  const naziv = String(podaci.naziv || `Crtež ${reg.spisak.length + 1}`).trim().slice(0, 60) || 'Crtež';
  const jed = normJedinica(podaci.jedinica || 'cm');
  const p = { ...podaci, id, naziv, jedinica: jed, ent: podaci.ent || [] };
  reg.spisak.unshift(podatakZaStavku(id, naziv, jed, p.ent));
  reg.aktivan = id;
  upisiSkladiste(st, PREFIKS + id, serijalizuj(p, false));
  upisiSkladiste(st, KLJUC_SPISKA, JSON.stringify(reg));
  return ucitajProjekat(st, id);
}

function duplirajProjekat(st, id) {
  const src = ucitajProjekat(st, id);
  return noviProjekat(st, { ...src, naziv: `${src.naziv} (kopija)`.slice(0, 60) });
}

function preimenujProjekat(st, id, naziv) {
  const reg = migrirajStare(st);
  const s = reg.spisak.find((x) => x.id === id);
  if (!s) return null;
  const ime = String(naziv || '').trim().slice(0, 60) || s.naziv;
  const p = ucitajProjekat(st, id);
  p.naziv = ime;
  sacuvajProjekat(st, id, p);
  return ime;
}

function obrisiProjekat(st, id) {
  const reg = migrirajStare(st);
  if (reg.spisak.length <= 1) return { ok: false, razlog: 'poslednji' };
  const n = reg.spisak.filter((x) => x.id !== id);
  if (n.length === reg.spisak.length) return { ok: false, razlog: 'nema' };
  reg.spisak = n;
  if (reg.aktivan === id) reg.aktivan = n[0].id;
  try { st.removeItem(PREFIKS + id); } catch (_) {}
  upisiSkladiste(st, KLJUC_SPISKA, JSON.stringify(reg));
  return { ok: true, aktivan: reg.aktivan };
}

module.exports = {
  FORMAT, KLJUC_SPISKA, PREFIKS, NAJVECI_FAJL,
  serijalizuj, procitajJson, uveziDxf, otvoriFajl,
  spisak, ucitajProjekat, sacuvajProjekat, postaviAktivni,
  noviProjekat, duplirajProjekat, preimenujProjekat, obrisiProjekat,
};

};
  g.cadlab = { require: function (id) { return load(id); } };
})(typeof window !== "undefined" ? window : globalThis);
