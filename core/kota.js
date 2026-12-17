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
