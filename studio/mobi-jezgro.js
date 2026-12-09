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
const { closestPointOn, tackeObuhvata, lukKrozTriTacke } = require('../core/doc');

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

/** Ispravno ucitano stanje iz localStorage (ili podrazumevano kad je prazno ili ostecneno). */
function ucitajStanje(json) {
  const p = { entities: [], beleske: [], utisak: '', dnevnik: [], prekidaci: { snap: true, orto: false, mreza: true }, pogled: null };
  let s;
  try { s = JSON.parse(json || 'null'); } catch (_) { return p; }
  if (!s || typeof s !== 'object') return p;
  if (Array.isArray(s.entities)) p.entities = s.entities.filter((e) => e && typeof e.type === 'string');
  if (Array.isArray(s.beleske)) p.beleske = s.beleske.filter((b) => b && typeof b.tekst === 'string');
  if (typeof s.utisak === 'string') p.utisak = s.utisak;
  if (Array.isArray(s.dnevnik)) p.dnevnik = s.dnevnik.slice(-DNEVNIK_MAX);
  if (s.prekidaci && typeof s.prekidaci === 'object') for (const k of Object.keys(p.prekidaci)) if (typeof s.prekidaci[k] === 'boolean') p.prekidaci[k] = s.prekidaci[k];
  if (s.pogled && [s.pogled.cx, s.pogled.cy, s.pogled.s].every(Number.isFinite) && s.pogled.s > 0) p.pogled = s.pogled;
  return p;
}

module.exports = { KLJUC, DNEVNIK_MAX, ISTORIJA_MAX, procitajUnos, uSmeru, orto, merenje, pogodak, obuhvat, korakMreze, fmt, napravi, opisObjekta, prebroj, paket, tekstPaketa, ucitajStanje };
