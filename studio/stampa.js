'use strict';
/**
 * cadlab / studio / stampa.js — F65: "Štampa A4" (PLOT) iz studija.
 *
 * List A4 kao vektorski SVG u milimetrima papira (viewBox = mm, width/height u mm), crno na belom
 * (kao monochrome.ctb), debljine po sloju i crtice merene na papiru. Pregledac ga stampa ili cuva kao PDF;
 * stranu odredjuje @page (stilStrane). Polja i pojmovi su isti kao u AutoCAD-ovom dijalogu PLOT:
 * Paper size ISO A4, orijentacija, Plot area Extents (ceo crtez sa zaglavljem), Center the plot, Plot scale.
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

const PAPIR = Object.freeze({ uspravno: { sirina: 210, visina: 297 }, polozeno: { sirina: 297, visina: 210 } });
/** Okvir lista (ISO 5457): rastojanje od ivice papira u mm. */
const OKVIR = Object.freeze({ levo: 20, desno: 10, gore: 10, dole: 10 });
/** Traka na dnu okvira (razmera, kontrolna duz) i razmak crteza od okvira, mm. */
const TRAKA = 10, RAZMAK = 5;
/** Kontrolna duz na listu, mm papira. */
const KONTROLNA = 50;
/** Razmere u listi (kao AutoCAD-ova lista, bez 1:4 i 1:8 kojih nema u ISO 5455). */
const RAZMERE = Object.freeze([1, 2, 5, 10, 20, 50, 100]);
const MM_PO_JEDINICI = Object.freeze({ mm: 1, cm: 10, m: 1000 });
/** Debljine linija na papiru (mm), ISO 128 grupa 0,5: debela 0,50 (vidljive ivice), tanka 0,25 (nevidljive, ose, zaglavlje), kote 0,18. */
const DEBLJINE = Object.freeze({ VIDLJIVE: 0.5, NEVIDLJIVE: 0.25, OSE: 0.25, KOTE: 0.18, ZAGLAVLJE: 0.25, OKVIR: 0.5, TRAKA: 0.35 });
/** Crtice na papiru (mm): nevidljive crtkano, ose crta-tacka. Iste su u svakoj razmeri (kao LTSCALE = N u AutoCAD-u). */
const CRTICE = Object.freeze({ NEVIDLJIVE: [3, 1.5], OSE: [8, 1.5, 0.5, 1.5] });
const FONT = 'Arial, Helvetica, sans-serif';

const fmt = (n) => (Math.abs(n) < 5e-4 ? '0' : String(+n.toFixed(3)));
const bezXml = (t) => String(t).replace(/[<>&"]/g, (z) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[z]);

/** mm papira po jedinici crteza za razmeru 1:n. */
function mmNaPapiru(jedinica, n) { return (MM_PO_JEDINICI[jedinica] || 1) / n; }
/** Isti list kako ga pise AutoCAD-ov PLOT: "1 mm = X units". */
function jedinicaPoMm(jedinica, n) { return n / (MM_PO_JEDINICI[jedinica] || 1); }

/** Deo lista na kome stoji crtez (mm papira, y nadole): unutar okvira, iznad trake, sa razmakom. */
function poljeCrteza(orijentacija) {
  const p = PAPIR[orijentacija] || PAPIR.uspravno;
  return { x0: OKVIR.levo + RAZMAK, y0: OKVIR.gore + RAZMAK, x1: p.sirina - OKVIR.desno - RAZMAK, y1: p.visina - OKVIR.dole - TRAKA - RAZMAK };
}

/** Sta se stampa: konacni objekti (pomocne prave XLINE i RAY nemaju kraj i ne stampaju se). */
const zaStampu = (e) => !!e && !DOC.beskonacan(e) && ['LINE', 'CIRCLE', 'ARC', 'LWPOLYLINE', 'DIMENSION'].includes(e.type);

/** Plot area Extents: obuhvat crteza i zaglavlja (zg iz core/dxf.js zaglavljeGeometrija), u jedinicama crteza. */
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
    (DOC.tackeObuhvata(e) || []).forEach(dodaj);
  }
  if (zg) { dodaj(zg.baza); dodaj({ x: zg.baza.x + zg.sirina, y: zg.baza.y + zg.visina }); }
  return a <= c ? { minx: a, miny: b, maxx: c, maxy: d, sirina: c - a, visina: d - b } : null;
}

/** Da li obuhvat staje u polje crteza lista u razmeri 1:n. */
function staje(ob, jedinica, n, orijentacija) {
  if (!ob) return true;
  const k = mmNaPapiru(jedinica, n), p = poljeCrteza(orijentacija);
  return ob.sirina * k <= p.x1 - p.x0 + 1e-9 && ob.visina * k <= p.y1 - p.y0 + 1e-9;
}

/** Najkrupnija razmera iz liste koja staje na list date orijentacije (null: ne staje ni u 1:100). */
function najvecaRazmera(ob, jedinica, orijentacija) {
  return RAZMERE.find((n) => staje(ob, jedinica, n, orijentacija)) || null;
}

/**
 * Predlog za dijalog: orijentacija i razmera u kojoj je crtez najkrupniji. Kad obe orijentacije daju istu razmeru,
 * sirok crtez ide na polozen list, visok na uspravan.
 * @returns {{orijentacija:'uspravno'|'polozeno', n:number|null}}
 */
function predlog(ob, jedinica) {
  const u = najvecaRazmera(ob, jedinica, 'uspravno'), p = najvecaRazmera(ob, jedinica, 'polozeno');
  if (u == null && p == null) return { orijentacija: 'polozeno', n: null };
  if (u == null) return { orijentacija: 'polozeno', n: p };
  if (p == null) return { orijentacija: 'uspravno', n: u };
  if (u !== p) return u < p ? { orijentacija: 'uspravno', n: u } : { orijentacija: 'polozeno', n: p };
  return { orijentacija: ob && ob.sirina > ob.visina ? 'polozeno' : 'uspravno', n: u };
}

/** @page za list: velicina A4 u orijentaciji, bez margina pregledaca (okvir je na samom listu). */
function stilStrane(orijentacija) {
  return `@page { size: A4 ${orijentacija === 'polozeno' ? 'landscape' : 'portrait'}; margin: 0; }`;
}

/**
 * List A4 kao SVG.
 * @param {{ent:object[], zaglavlje?:object, jedinica?:string, n:number, orijentacija?:string, oznaka?:string}} o
 *   zaglavlje: geometrija iz core/dxf.js zaglavljeGeometrija (ista kao na platnu i u DXF-u); oznaka: npr. "V20".
 * @returns {{svg:string, sirina:number, visina:number, staje:boolean, k:number, mera:{sirina:number, visina:number}|null}}
 */
function list(o) {
  const orijentacija = o.orijentacija === 'polozeno' ? 'polozeno' : 'uspravno';
  const jedinica = MM_PO_JEDINICI[o.jedinica] ? o.jedinica : 'mm';
  const n = Number(o.n) > 0 ? Number(o.n) : 1;
  const papir = PAPIR[orijentacija], polje = poljeCrteza(orijentacija);
  const ent = (o.ent || []).filter(zaStampu), zg = o.zaglavlje || null;
  const ob = obuhvat(ent, zg), k = mmNaPapiru(jedinica, n);
  // Center the plot: sredina obuhvata pada u sredinu polja crteza
  const cx = ob ? (ob.minx + ob.maxx) / 2 : 0, cy = ob ? (ob.miny + ob.maxy) / 2 : 0;
  const px = (polje.x0 + polje.x1) / 2, py = (polje.y0 + polje.y1) / 2;
  const X = (x) => px + (x - cx) * k, Y = (y) => py - (y - cy) * k;
  const T = (p) => `${fmt(X(p.x))} ${fmt(Y(p.y))}`;
  const out = [];
  const sloj = (e) => (e.type === 'DIMENSION' ? 'KOTE' : DEBLJINE[e.layer] ? e.layer : 'VIDLJIVE');
  const crtica = (s) => (CRTICE[s] ? ` stroke-dasharray="${CRTICE[s].join(' ')}"` : '');

  // --- objekti crteza, po slojevima (svaki objekat svoja putanja: crtice pocinju na pocetku objekta, kao u AutoCAD-u)
  for (const s of ['VIDLJIVE', 'NEVIDLJIVE', 'OSE']) {
    const grupa = ent.filter((e) => e.type !== 'DIMENSION' && sloj(e) === s);
    if (!grupa.length) continue;
    out.push(`<g class="sloj-${s.toLowerCase()}" stroke-width="${DEBLJINE[s]}"${crtica(s)}>`);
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
  // --- zaglavlje (ista geometrija kao na platnu i u bloku ZAGLAVLJE u DXF-u)
  if (zg) {
    const bx = zg.baza.x, by = zg.baza.y, d = [];
    d.push(`M${T({ x: bx, y: by })} L${T({ x: bx + zg.sirina, y: by })} L${T({ x: bx + zg.sirina, y: by + zg.visina })} L${T({ x: bx, y: by + zg.visina })} Z`);
    for (let i = 1; i < zg.polja.length; i++) d.push(`M${T({ x: bx, y: by + zg.visina - i * zg.red })} L${T({ x: bx + zg.sirina, y: by + zg.visina - i * zg.red })}`);
    out.push(`<g class="zaglavlje" stroke-width="${DEBLJINE.ZAGLAVLJE}"><path d="${d.join(' ')}"/>`);
    for (const p of zg.polja) {
      out.push(tekst(X(bx + zg.uvlaka), Y(by + p.y), p.natpis, zg.visinaTeksta * k, 0, 'start'));
      if (p.vrednost) out.push(tekst(X(bx + zg.kolona), Y(by + p.y), p.vrednost, zg.visinaTeksta * k, 0, 'start'));
    }
    out.push('</g>');
  }

  // --- okvir lista i traka sa razmerom i kontrolnom duzi
  const fx0 = OKVIR.levo, fy0 = OKVIR.gore, fx1 = papir.sirina - OKVIR.desno, fy1 = papir.visina - OKVIR.dole, ty = fy1 - TRAKA;
  const okvir = [`<rect class="okvir-lista" x="${fx0}" y="${fy0}" width="${fx1 - fx0}" height="${fy1 - fy0}" stroke-width="${DEBLJINE.OKVIR}"/>`,
    `<path d="M${fx0} ${ty} H${fx1}" stroke-width="${DEBLJINE.TRAKA}"/>`];
  const opis = `A4 · Razmera 1:${n} · crtež u ${jedinica}${o.oznaka ? ' · ' + o.oznaka : ''}`;
  okvir.push(tekst(fx0 + 3, fy1 - 3.8, opis, 2.5, 0, 'start'));
  const kx1 = fx1 - 5, kx0 = kx1 - KONTROLNA, ky = fy1 - 4;
  const polja = [];
  for (let i = 0; i < KONTROLNA / 10; i++) polja.push(`<rect x="${kx0 + i * 10}" y="${ky}" width="10" height="1.5"${i % 2 ? '' : ' fill="#000"'}/>`);
  okvir.push(`<g class="kontrolna" stroke-width="0.18" data-mm="${KONTROLNA}">${polja.join('')}</g>`);
  okvir.push(tekst(kx0, ky - 1.4, `Kontrolna duž ${KONTROLNA} mm: izmeri lenjirom`, 1.8, 0, 'start'));

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="list-a4" width="${papir.sirina}mm" height="${papir.visina}mm" viewBox="0 0 ${papir.sirina} ${papir.visina}"`
    + ` data-razmera="${n}" data-orijentacija="${orijentacija}" data-jedinica="${jedinica}">`
    + `<rect width="${papir.sirina}" height="${papir.visina}" fill="#fff"/>`
    + `<defs><clipPath id="poljeLista"><rect x="${fx0}" y="${fy0}" width="${fx1 - fx0}" height="${ty - fy0}"/></clipPath></defs>`
    + `<g fill="none" stroke="#000" stroke-linecap="butt" stroke-linejoin="miter">`
    + `<g clip-path="url(#poljeLista)">${out.join('')}</g>${okvir.join('')}</g></svg>`;
  return { svg, sirina: papir.sirina, visina: papir.visina, staje: staje(ob, jedinica, n, orijentacija), k, mera: ob ? { sirina: ob.sirina * k, visina: ob.visina * k } : null };
}

/** Tekst na listu: (x, y) je levi ili srednji kraj osnovne linije u mm papira, visina u mm, ugao u radijanima (svet, nagore). */
function tekst(x, y, s, visina, ugao, sidro) {
  const rot = ugao ? ` transform="rotate(${fmt(-ugao * 180 / Math.PI)} ${fmt(x)} ${fmt(y)})"` : '';
  return `<text x="${fmt(x)}" y="${fmt(y)}" font-family="${FONT}" font-size="${fmt(visina)}" text-anchor="${sidro}" fill="#000" stroke="none"${rot}>${bezXml(s)}</text>`;
}

module.exports = { PAPIR, OKVIR, TRAKA, RAZMAK, KONTROLNA, RAZMERE, MM_PO_JEDINICI, DEBLJINE, CRTICE, mmNaPapiru, jedinicaPoMm, poljeCrteza, zaStampu, obuhvat, staje, najvecaRazmera, predlog, stilStrane, list };
