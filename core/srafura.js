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
