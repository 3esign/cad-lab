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
