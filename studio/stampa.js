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
