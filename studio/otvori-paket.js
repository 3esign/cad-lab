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
