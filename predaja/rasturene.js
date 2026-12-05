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
