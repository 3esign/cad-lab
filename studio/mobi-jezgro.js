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
const { closestPointOn, tackeObuhvata, lukKrozTriTacke, uProzoru } = require('../core/doc');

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
const normUgao = (u) => { const d = 2 * Math.PI; return ((u % d) + d) % d; };

/** Luk od S do E: poluprecnik r, ugao luka T (rad, 0 < T < 2pi), ccw = true kad ide suprotno kazaljci. */
function lukSE(S, E, r, T, ccw) {
  const c = V.dist(S, E);
  if (!(c > 1e-9 && r > 1e-9 && T > 1e-9 && T < 2 * Math.PI - 1e-9)) return null;
  const sgn = ccw ? 1 : -1, d = V.mul(V.sub(E, S), 1 / c), n = { x: -d.y * sgn, y: d.x * sgn };
  const C = V.add(V.mul(V.add(S, E), 0.5), V.mul(n, r * Math.cos(T / 2)));
  const ug = (p) => normUgao(Math.atan2(p.y - C.y, p.x - C.x));
  const [od, ka] = ccw ? [S, E] : [E, S];
  return { type: 'ARC', center: C, r, startAngle: ug(od), endAngle: ug(ka) };
}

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
