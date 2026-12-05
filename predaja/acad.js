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
