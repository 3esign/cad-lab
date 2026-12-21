'use strict';
/**
 * cadlab / core / dxf.js
 * Minimalan DXF R12 pisac; citac za R12 i AutoCAD 2018 (AC1032) DXF (v. parseDxfDoc).
 *
 * R12 je najjednostavniji format: ASCII, sekcije HEADER/TABLES/ENTITIES, bez handlera.
 * Pise: LINE, CIRCLE, ARC, LWPOLYLINE, TEXT, POINT, slojeve (LAYER tabela) i tipove linija
 * (LTYPE tabela, samo kad neki sloj nije CONTINUOUS; sloj OSE je CENTER).
 * DIMENSION (linearna kota iz studija, core/kota.js) ide kao u R12 DXF-u koji pise AutoCAD 2025
 * (tests/acad2025/v01_kote_R12.dxf): entitet sa tackama definicije 10/13/14, ugao 50 i imenom bloka 2 = *Dn,
 * a ono sto se vidi (pomocne i kotna linija LINE, strelice SOLID, tekst TEXT) je u anonimnom bloku *Dn
 * u sekciji BLOCKS. Sekcija BLOCKS i promenljive kota u HEADER-u se pisu samo kad crtez ima kotu,
 * pa DXF bez kota ostaje bajt-isti kao pre.
 *
 * Proveren u AutoCAD 2025 (23_AUTOCAD_PROBA, 03.12.2026): LINE i slojevi se otvaraju
 * bez greske. LWPOLYLINE ne postoji u R12 (tamo je POLYLINE/VERTEX), pa AutoCAD
 * odbacuje ceo crtez koji je sadrzi. $EXTMIN/$EXTMAX se ne racunaju (uvek 0).
 */

const { deg, normAngle } = require('./geom');
const { makeDoc, addEntity, noviSloj } = require('./doc');
const KOTA = require('./kota');

/* ------------------------------------------------------------------ WRITE */

/** R12 DXF je ASCII: slovo van ASCII (š, ć, č, ž, đ...) ide kao \U+XXXX, kako ga AutoCAD pise i cita u DXF-u
 *  pre 2007 (do 08.12.2026 pisano je "?", pa je "Špadijer" u zaglavlju postajao "?padijer"). Kontrolni znak ostaje "?". */
function dxfEscape(s) {
  return String(s).replace(/\r?\n/g, ' ').replace(/[^\x20-\x7E]/g, (c) => {
    const k = c.charCodeAt(0);
    return k < 0x20 || k === 0x7F ? '?' : '\\U+' + k.toString(16).toUpperCase().padStart(4, '0');
  });
}
/** Tekst iz DXF-a: \U+XXXX -> slovo (obrnuto od dxfEscape; isto pise i AutoCAD u R12 DXF-u). */
const izUnicodeKoda = (t) => String(t).replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

/** $INSUNITS po jedinici crteza (vezba V20 se crta u cm; sve ostalo u mm). */
const INSUNITS = { mm: 4, cm: 5, m: 6 };

/** Pair helper: {code, value} */
const P = (code, value) => ({ code, value });

/**
 * entitiesToDxf(doc) -> string
 */
function entitiesToDxf(input) {
  const doc = normalizeInput(input);
  const out = [];
  out.push(P(0, 'SECTION'), P(2, 'HEADER'));
  out.push(P(9, '$ACADVER'), P(1, 'AC1009'));
  out.push(P(9, '$INSUNITS'), P(70, INSUNITS[doc.jedinice] || INSUNITS.mm)); // 4 = millimeters, 5 = centimeters, 6 = meters
  out.push(P(9, '$EXTMIN'), P(10, 0.0), P(20, 0.0), P(30, 0.0));
  out.push(P(9, '$EXTMAX'), P(10, 0.0), P(20, 0.0), P(30, 0.0));
  if (doc.ltscale) out.push(P(9, '$LTSCALE'), P(40, fmt(doc.ltscale)));   // F87: LTSCALE crteza (samo kad nije 1)
  const kote = doc.entities.filter(jeKotaZaDxf);
  // stil kota kao u studiju (ISO-25): AutoCAD ga koristi kad kotu ponovo sracuna (pomeranje tacke, DIMREGEN).
  // F78: velicine su vec pomnozene razmerom kota (crtez u cm: 25 umesto 2,5), pa i nova kota u AutoCAD-u ispadne ista.
  if (kote.length) {
    // F86: stil kote sa najvecom razmerom (sa izmenama iz DIMSTYLE, ako ih ima)
    const st = KOTA.stilKote(kote.reduce((m, e) => (KOTA.razmeraKote(e) > KOTA.razmeraKote(m) ? e : m), kote[0]));
    out.push(P(9, '$DIMASZ'), P(40, st.strelica), P(9, '$DIMTXT'), P(40, st.tekst), P(9, '$DIMEXO'), P(40, st.odmak),
      P(9, '$DIMEXE'), P(40, st.preko), P(9, '$DIMGAP'), P(40, st.razmak), P(9, '$DIMTAD'), P(70, 1),
      P(9, '$DIMTIH'), P(70, 0), P(9, '$DIMTOH'), P(70, 0), P(9, '$DIMZIN'), P(70, 8),
      // R12 nema DIMDSEP u stilu, ali AutoCAD 2025 ga cita iz HEADER-a kao tekucu promenljivu (nova kota dobija zarez)
      P(9, '$DIMDSEP'), P(70, 44));
  }
  out.push(P(0, 'ENDSEC'));

  // --- TABLES: LTYPE (samo kad neki sloj nije pun), pa LAYER
  out.push(P(0, 'SECTION'), P(2, 'TABLES'));
  const tipovi = tipoviLinija(doc.layers);
  if (tipovi.length > 1) {
    out.push(P(0, 'TABLE'), P(2, 'LTYPE'), P(70, tipovi.length));
    for (const ime of tipovi) out.push(...ltypeToDxf(ime));
    out.push(P(0, 'ENDTAB'));
  }
  out.push(P(0, 'TABLE'), P(2, 'LAYER'), P(70, Object.keys(doc.layers).length));
  for (const l of Object.values(doc.layers)) {
    out.push(P(0, 'LAYER'), P(2, l.name), P(70, 0), P(62, colorIndex(l.color)), P(6, l.linetype || 'CONTINUOUS'));
  }
  out.push(P(0, 'ENDTAB'));
  out.push(P(0, 'ENDSEC'));

  // --- BLOCKS: izgled svake kote kao anonimni blok *D1, *D2... (samo kad ima kota) i zaglavlje (samo kad je zadato)
  const blokovi = new Map();
  const zag = doc.zaglavlje ? zaglavljeZa(doc.zaglavlje, doc.entities) : null;
  if (kote.length || zag) {
    out.push(P(0, 'SECTION'), P(2, 'BLOCKS'));
    kote.forEach((e, i) => { const ime = `*D${i + 1}`; blokovi.set(e, ime); out.push(...blokKote(e, ime)); });
    if (zag) out.push(...zag.blok);
    out.push(P(0, 'ENDSEC'));
  }

  // --- ENTITIES
  out.push(P(0, 'SECTION'), P(2, 'ENTITIES'));
  for (const e of doc.entities) {
    out.push(...(blokovi.has(e) ? kotaToDxf(e, blokovi.get(e)) : entityToDxf(e)));
  }
  if (zag) out.push(...zag.umetanje);
  out.push(P(0, 'ENDSEC'));
  out.push(P(0, 'EOF'));

  return toText(out);
}

/**
 * Tipovi linija koje pisac zna. Obrazac je u mm (crtez je u mm, $INSUNITS 4): pozitivno = crta,
 * negativno = razmak. CENTER (crta-tacka, ose) je isti kao na listu zadatka
 * (katalog/svg.js, stroke-dasharray 6 1 .5 1), pa u AutoCAD-u pri LTSCALE 1 izgleda kao na listu.
 * CONTINUOUS je ugradjen u AutoCAD, ali se upisuje u tabelu cim tabela postoji.
 */
const TIPOVI_LINIJA = {
  CONTINUOUS: { opis: 'Solid line', obrazac: [] },
  CENTER: { opis: 'Center ____ . ____ . ____', obrazac: [6, -1, 0.5, -1] },
  // F87: nevidljive ivice (sloj NEVIDLJIVE) i sopstveni slojevi iz Layer Manager-a; obrazac kao na listu Štampe (studio/stampa.js CRTICE)
  HIDDEN: { opis: 'Hidden __ __ __ __', obrazac: [3, -1.5] },
  DASHED: { opis: 'Dashed __ __ __ __', obrazac: [6, -1.5] },
};

/** Tipovi linija koje slojevi koriste: CONTINUOUS prvi, ostali po redu pojavljivanja. Nepoznat tip je greska
 *  (AutoCAD ne bi znao kako da ga nacrta). */
function tipoviLinija(layers) {
  const imena = ['CONTINUOUS'];
  for (const l of Object.values(layers || {})) {
    const t = String(l.linetype || 'CONTINUOUS').toUpperCase();
    if (!TIPOVI_LINIJA[t]) throw new Error(`dxf: nepoznat tip linije ${t} na sloju ${l.name}`);
    if (!imena.includes(t)) imena.push(t);
  }
  return imena;
}

/** Jedan zapis LTYPE tabele (R12): 72 = 65 ('A', poravnanje), 73 = broj elemenata, 40 = ukupna duzina, 49 = elementi. */
function ltypeToDxf(ime) {
  const { opis, obrazac } = TIPOVI_LINIJA[ime];
  const o = [P(0, 'LTYPE'), P(2, ime), P(70, 0), P(3, opis), P(72, 65), P(73, obrazac.length),
    P(40, fmt(obrazac.reduce((z, x) => z + Math.abs(x), 0)))];
  for (const x of obrazac) o.push(P(49, fmt(x)));
  return o;
}

/** AutoCAD ACI boje: 1-7 = crvena, zuta, zelena, cijan, plava, magenta, bela/crna (po pozadini); 8 = tamnosiva. */
function colorIndex(c) {
  if (typeof c === 'number') return c;
  const map = { red: 1, yellow: 2, green: 3, cyan: 4, blue: 5, magenta: 6, white: 7, black: 8 };
  return map[String(c).toLowerCase()] ?? 7;
}

function entityToDxf(e) {
  const o = [P(0, e.type)];
  if (e.layer) o.push(P(8, e.layer));
  switch (e.type) {
    case 'LINE':
      o.push(P(10, fmt(e.p1.x)), P(20, fmt(e.p1.y)), P(30, 0.0));
      o.push(P(11, fmt(e.p2.x)), P(21, fmt(e.p2.y)), P(31, 0.0));
      break;
    case 'CIRCLE':
      o.push(P(10, fmt(e.center.x)), P(20, fmt(e.center.y)), P(30, 0.0), P(40, fmt(e.r)));
      break;
    case 'ARC':
      o.push(P(10, fmt(e.center.x)), P(20, fmt(e.center.y)), P(30, 0.0), P(40, fmt(e.r)),
        P(50, fmt(deg(normAngle(e.startAngle)))), P(51, fmt(deg(normAngle(e.endAngle)))));
      break;
    case 'LWPOLYLINE': {
      o.push(P(100, 'AcDbPolyline'), P(90, e.vertices.length), P(70, e.closed ? 1 : 0));
      for (const v of e.vertices) { o.push(P(10, fmt(v.x)), P(20, fmt(v.y)), P(30, 0.0)); if (v.bulge) o.push(P(42, fmt(v.bulge))); }
      break;
    }
    case 'TEXT':   // F67: 50 = ugao u stepenima (samo kad nije 0, kao sto pise AutoCAD), 72 = 0 poravnanje Left
      o.push(P(10, fmt(e.p1.x)), P(20, fmt(e.p1.y)), P(30, 0.0),
        P(40, fmt(e.height || 2.5)), P(1, dxfEscape(e.text || '')));
      if (e.rotation) o.push(P(50, fmt(deg(normAngle(e.rotation)))));
      o.push(P(72, 0));
      break;
    case 'POINT':
      o.push(P(10, fmt(e.p1.x)), P(20, fmt(e.p1.y)), P(30, 0.0));
      break;
    case 'SOLID':   // razlozena puna srafura (R12 nema HATCH): cetvorougao 1-2-4-3, kao SOLID u AutoCAD-u
      e.tacke.forEach((t, i) => o.push(P(10 + i, fmt(t.x)), P(20 + i, fmt(t.y)), P(30 + i, 0.0)));
      break;
    default:
      break;
  }
  return o;
}

/** Kota koju pisac zna: linearna (13/14) ili precnik/poluprecnik (15) sa tackama definicije; ostale DIMENSION se ne pisu. */
const jeKotaZaDxf = KOTA.ispravna;

/** Znakovi koje studio prikazuje (Ø ° ±) nazad u kontrolne kodove AutoCAD-a, jer R12 DXF je ASCII. */
const uKodove = (t) => String(t || '').replace(/Ø/g, '%%c').replace(/°/g, '%%d').replace(/±/g, '%%p');

/** DIMENSION (R12): 2 = blok, 10 = tacka na kotnoj liniji, 11 = sredina teksta, 70 = vrsta, 1 = tekst, 13/14, 50 = ugao.
 *  Precnik i poluprecnik kao AutoCAD 2025 (v16_kote_R12.dxf): 70 = vrsta + 128 (tekst postavljen na 11), 15 = tacka
 *  na krugu, 40 = 0 (duzina vodjice; AutoCAD je pise 0 kad je polozaj teksta zadat), 10 = suprotna tacka (Ø) ili centar (R). */
function kotaToDxf(e, blok) {
  const k = e.kota, c = KOTA.crtez(e);
  const o = [P(0, 'DIMENSION')];
  if (e.layer) o.push(P(8, e.layer));
  o.push(P(2, blok), P(10, fmt(e.p1.x)), P(20, fmt(e.p1.y)), P(30, 0.0));
  if (c) {
    const t = c.tekst, sr = { x: t.p.x - Math.sin(t.ugao) * t.visina / 2, y: t.p.y + Math.cos(t.ugao) * t.visina / 2 };
    o.push(P(11, fmt(sr.x)), P(21, fmt(sr.y)), P(31, 0.0));
  }
  const radijalna = KOTA.jeRadijalna(k);
  o.push(P(70, radijalna ? k.vrsta + 128 : k.vrsta));
  if (e.text) o.push(P(1, dxfEscape(uKodove(e.text))));
  if (radijalna) o.push(P(15, fmt(k.d15.x)), P(25, fmt(k.d15.y)), P(35, 0.0), P(40, 0.0));
  else o.push(P(13, fmt(k.d13.x)), P(23, fmt(k.d13.y)), P(33, 0.0), P(14, fmt(k.d14.x)), P(24, fmt(k.d14.y)), P(34, 0.0));
  if (k.vrsta === 0 && k.ugao) o.push(P(50, fmt(deg(k.ugao))));
  o.push(...dopunaStila(e));
  return o;
}

/**
 * Dopuna stila na samoj koti (XDATA ACAD/DSTYLE), kao sto AutoCAD 2025 pise R12 kotu ciji se stil razlikuje od STANDARD.
 * Bez nje AutoCAD kotu koju ponovo nacrta (pomeranje tacke, hvataljka) crta stilom STANDARD: tacka i 4 decimale
 * (12.5000), jer $DIM u HEADER-u menja samo tekuce promenljive, a DIMDSEP/DIMDEC ne postoje u R12 tabeli DIMSTYLE.
 * Kod promenljive (1070) pa vrednost: 1040 za realne, 1070 za cele. 278 DIMDSEP = 44 (','), 271 DIMDEC = 2, 78 DIMZIN = 8.
 * F78: realne velicine su stil te kote (ISO-25 puta kota.razmera), istim kodovima kao i do sada; DIMSCALE se ne pise.
 */
function dopunaStila(e) {
  const st = KOTA.stilKote(e), o = [P(1001, 'ACAD'), P(1000, 'DSTYLE'), P(1002, '{')];
  const realne = [[41, st.strelica], [42, st.odmak], [44, st.preko], [140, st.tekst], [147, st.razmak]];
  const cele = [[73, 0], [74, 0], [77, 1], [78, 8], [271, 2], [278, 44]];
  for (const [kod, v] of realne) o.push(P(1070, kod), P(1040, v));
  for (const [kod, v] of cele) o.push(P(1070, kod), P(1070, v));
  o.push(P(1002, '}'));
  return o;
}

/** Anonimni blok kote: isto sto studio crta (core/kota.js crtez): LINE, SOLID (trougao: teme 4 = teme 3), TEXT centriran.
 *  Boja 0 = BYBLOCK, kao u bloku koji pise AutoCAD. */
function blokKote(e, ime) {
  const sloj = e.layer || '0', c = KOTA.crtez(e);
  const o = [P(0, 'BLOCK'), P(8, '0'), P(2, ime), P(70, 1), P(10, 0.0), P(20, 0.0), P(30, 0.0), P(3, ime)];
  const T = (p, kx, ky) => [P(kx, fmt(p.x)), P(ky, fmt(p.y)), P(kx + 20, 0.0)];
  if (c) {
    for (const [a, b] of c.duzi) o.push(P(0, 'LINE'), P(8, sloj), P(62, 0), ...T(a, 10, 20), ...T(b, 11, 21));
    for (const [v, b1, b2] of c.strelice) o.push(P(0, 'SOLID'), P(8, sloj), P(62, 0), ...T(v, 10, 20), ...T(b1, 11, 21), ...T(b2, 12, 22), ...T(b2, 13, 23));
    const t = c.tekst;
    o.push(P(0, 'TEXT'), P(8, sloj), P(62, 0), ...T(t.p, 10, 20), P(40, fmt(t.visina)), P(1, dxfEscape(uKodove(t.s))));
    if (t.ugao) o.push(P(50, fmt(deg(t.ugao))));
    o.push(P(72, 1), ...T(t.p, 11, 21));
  }
  o.push(P(0, 'ENDBLK'), P(8, '0'));
  return o;
}

const fmt = (n) => (typeof n === 'number' ? Number(n.toFixed(6)).toString() : '0.0');

/**
 * Zaglavlje kao blok sa atributima (F20), isto kao sto AutoCAD 2025 pise R12 (tests/acad2025/v01_attr_attrib_R12.dxf):
 * BLOCK ZAGLAVLJE (70 = 2: blok ima atribute) sa okvirom (LINE), natpisima (TEXT) i ATTDEF (2 oznaka, 3 upit,
 * 1 podrazumevana vrednost), pa u ENTITIES INSERT sa 66 = 1, ATTRIB za svako polje (1 vrednost, 2 oznaka) i SEQEND.
 * Tako student u AutoCAD-u dvoklikom (EATTEDIT) upise ime, a predaja indeks cita iz atributa INDEKS (predaja/acad.js oznake).
 * Zaglavlje ide ispod crteza (levo poravnato), da ne preklapa poglede; sve je na sloju 0.
 * @param {{polja:{oznaka:string, upit?:string, natpis?:string, vrednost?:string}[], ime?:string, polozaj?:{x:number,y:number}}} z
 */
const ZAG = { sirina: 90, red: 6, visina: 2.5, kolona: 22 };
/**
 * Geometrija zaglavlja u mm — jedan izvor i za platno studija (F21) i za DXF blok (zaglavljeZa):
 * okvir sirine ZAG.sirina i visine redova ZAG.red, donji levi ugao u `baza` (ispod najnize tacke
 * crteza, levo poravnato); svaki red ima natpis (x = 1.5) i polje vrednosti (x = ZAG.kolona).
 * @returns {{ime:string, baza:{x:number,y:number}, sirina:number, visina:number, red:number,
 *   kolona:number, visinaTeksta:number, polja:{oznaka:string,natpis:string,upit:string,vrednost:string,y:number}[]}}
 */
function zaglavljeGeometrija(z, entities) {
  const polja = (z.polja || []).filter((p) => p && /^[A-Z][A-Z0-9_-]*$/.test(String(p.oznaka || '')));
  if (!polja.length) throw new Error('dxf: zaglavlje bez polja (oznaka velikim slovima)');
  // razmera: crtez u cm ima 10 puta vece brojeve, pa je i zaglavlje 10 puta vece (inace bi bilo tacka ispod kuce)
  const k = z.razmera > 0 ? Number(z.razmera) : 1, red = ZAG.red * k;
  const ime = String(z.ime || 'ZAGLAVLJE').toUpperCase(), h = polja.length * red;
  const baza = z.polozaj || ispodCrteza(entities, h, 15 * k);
  return {
    ime, baza, razmera: k, sirina: ZAG.sirina * k, visina: h, red, kolona: ZAG.kolona * k, visinaTeksta: ZAG.visina * k, uvlaka: 1.5 * k,
    polja: polja.map((p, i) => ({
      oznaka: p.oznaka, natpis: p.natpis || p.oznaka, upit: p.upit || p.oznaka, vrednost: p.vrednost || '',
      y: h - (i + 1) * red + (red - ZAG.visina * k) / 2,
    })),
  };
}

/**
 * Pravougaonik jednog polja zaglavlja u svetskim koordinatama (mm) — za klik na platnu (F23):
 * redovi idu od vrha okvira nadole (polja[0] je najvise), vrednost polja je u koloni `kolona`.
 * @returns {{oznaka:string, x:number, y:number, sirina:number, visina:number}|null}
 */
function poljeZaglavlja(zg, oznaka) {
  const i = zg.polja.findIndex((p) => p.oznaka === oznaka);
  if (i < 0) return null;
  const vrhY = zg.baza.y + zg.visina - i * zg.red;
  return { oznaka, x: zg.baza.x, y: vrhY - zg.red, sirina: zg.sirina, visina: zg.red };
}

function zaglavljeZa(z, entities) {
  const g = zaglavljeGeometrija(z, entities);
  const h = g.visina, baza = g.baza;
  const T = (x, y) => [P(10, fmt(x)), P(20, fmt(y)), P(30, 0.0)];
  const L = (a, b, c, d) => [P(0, 'LINE'), P(8, '0'), ...T(a, b), P(11, fmt(c)), P(21, fmt(d)), P(31, 0.0)];
  const blok = [P(0, 'BLOCK'), P(8, '0'), P(2, g.ime), P(70, 2), P(10, 0.0), P(20, 0.0), P(30, 0.0), P(3, g.ime)];
  blok.push(...L(0, 0, g.sirina, 0), ...L(g.sirina, 0, g.sirina, h), ...L(g.sirina, h, 0, h), ...L(0, h, 0, 0));
  const umetanje = [P(0, 'INSERT'), P(8, '0'), P(66, 1), P(2, g.ime), ...T(baza.x, baza.y)];
  g.polja.forEach((p, i) => {
    if (i) blok.push(...L(0, h - i * g.red, g.sirina, h - i * g.red));
    blok.push(P(0, 'TEXT'), P(8, '0'), ...T(g.uvlaka, p.y), P(40, fmt(g.visinaTeksta)), P(1, dxfEscape(p.natpis)));
    blok.push(P(0, 'ATTDEF'), P(8, '0'), ...T(g.kolona, p.y), P(40, fmt(g.visinaTeksta)), P(1, ''),
      P(3, dxfEscape(p.upit)), P(2, p.oznaka), P(70, 0));
    umetanje.push(P(0, 'ATTRIB'), P(8, '0'), ...T(baza.x + g.kolona, baza.y + p.y), P(40, fmt(g.visinaTeksta)),
      P(1, dxfEscape(p.vrednost)), P(2, p.oznaka), P(70, 0));
  });
  blok.push(P(0, 'ENDBLK'), P(8, '0'));
  umetanje.push(P(0, 'SEQEND'), P(8, '0'));
  return { blok, umetanje, baza };
}

/** Donji levi ugao zaglavlja: 15 mm ispod najnize tacke crteza, poravnato sa levom ivicom (prazan crtez: 0, -visina). */
function ispodCrteza(entities, h, razmak = 15) {
  let minX = Infinity, minY = Infinity;
  const dodaj = (p, r = 0) => {
    if (!p) return;
    const x = p.x - r, y = p.y - r;
    if (Number.isFinite(x) && Number.isFinite(y)) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
    }
  };
  for (const e of entities || []) {
    if (e.center) dodaj(e.center, e.r || 0);
    for (const k of ['p1', 'p2']) dodaj(e[k]);
    for (const v of e.vertices || []) dodaj(v);
    if (e.kota) for (const k of ['d13', 'd14', 'd15']) dodaj(e.kota[k]);
  }
  return Number.isFinite(minX) ? { x: minX, y: minY - razmak - h } : { x: 0, y: -h };
}

function toText(pairs) {
  return pairs.map((p) => `${p.code}\n${p.value}`).join('\n') + '\n';
}

/* ------------------------------------------------------------------- READ */

/**
 * parseDxfDoc(text) -> { entities, layers, ltypes, upozorenja, ...makeDoc }
 *
 * Cita ASCII DXF koji pise ovaj modul (R12) i DXF koji pise AutoCAD (R12 i 2018/AC1032),
 * provereno na probi 46_f2_tabele (AutoCAD 2025, 03.12.2026):
 * - TABLES/LAYER: ime, boja (62; negativna = sloj iskljucen), tip linije (6, velikim slovima),
 *   debljina (370 u stotim delovima mm; negativna = podrazumevana), zamrznut (70 bit 1).
 *   Sloj koji entitet koristi, a nema ga u tabeli (R12 to dozvoljava), dobija podrazumevani stil.
 * - TABLES/LTYPE: ime -> { opis, obrazac } (49: crta > 0, razmak < 0), isti oblik kao TIPOVI_LINIJA.
 * - Entitet: boja (62, osim BYLAYER 256) i tip linije (6, osim BYLAYER) samo kad su upisani.
 * - LWPOLYLINE i R12 POLYLINE/VERTEX/SEQEND -> { type: 'LWPOLYLINE', vertices, closed };
 *   ispupcenje segmenta (42) ide u teme kao `bulge`, samo kad nije 0.
 * - OCS: CIRCLE/ARC/LWPOLYLINE/TEXT sa ekstruzijom (0,0,-1) prevode se u WCS (x -> -x; luk menja
 *   smer: [s,e] -> [pi-e, pi-s]; bulge menja znak). LINE i POINT su vec u WCS.
 *   Kosa ekstruzija nije 2D crtez: entitet se preskace uz upozorenje.
 * - Papirni prostor (67 = 1) i 3D mreze (POLYLINE 70 & 16|64) se preskacu uz upozorenje.
 * - BLOCKS (F15): svaki blok -> doc.blokovi[IME] = { baza, entities } istim citanjem kao ENTITIES
 *   (OCS, bulge, POLYLINE), bez upozorenja i bez papirnog prostora. INSERT nosi blok (2), razmeru
 *   X/Y (41/42), ugao (50) i `ogledalo` kad je ekstruzija (0,0,-1) (lokalna osa Y bloka tada ide u -Y).
 *   Razvijanje bloka u svetske koordinate radi predaja/acad.js (samo anonimni *U, npr. CENTERMARK).
 */
function parseDxfDoc(text) {
  const lines = String(text).split(/\r?\n/);
  const pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = parseInt(lines[i].trim(), 10);
    if (Number.isNaN(code)) continue;
    pairs.push({ code, value: lines[i + 1].trim() });
  }
  const doc = makeDoc();
  doc.ltypes = {};
  doc.upozorenja = [];
  doc.blokovi = {};
  let blok = null;   // tekuci blok u sekciji BLOCKS
  const broj = (v) => parseFloat(v);
  const ceo = (v) => parseInt(v, 10);
  let section = null;
  let headerVar = null;
  let tabela = null; // ime tabele u TABLES (LAYER, LTYPE, ...)
  let zapis = null;  // tekuci zapis tabele
  let cur = null;    // tekuci entitet
  let teme = null;   // temena R12 POLYLINE (VERTEX ... SEQEND)
  let nosilac = null; // poslednji INSERT: ATTRIB-i koji slede (do SEQEND) su vrednosti njegovih atributa
  doc.papir = [];     // tekst i INSERT sa atributima iz papirnog prostora (zaglavlje na listu)

  const zatvoriZapis = () => {
    const z = zapis; zapis = null;
    if (!z || z.name === undefined) return;
    if (z.vrsta === 'LAYER') {
      const l = noviSloj(z.name);
      if (z.color !== undefined) { l.color = Math.abs(z.color); if (z.color < 0) l.iskljucen = true; }
      if (z.linetype) l.linetype = z.linetype.toUpperCase();
      if (z.lineweight !== undefined && z.lineweight >= 0) l.lineweight = z.lineweight;
      if (z.flags & 1) l.zamrznut = true;
      doc.layers[l.name] = l;
    } else {
      const ime = z.name.toUpperCase();
      // BYBLOCK i BYLAYER (AutoCAD 2018 ih upisuje u tabelu) nisu tipovi koji se crtaju, vec upucivanja
      if (ime !== 'BYBLOCK' && ime !== 'BYLAYER') doc.ltypes[ime] = { opis: z.opis || '', obrazac: z.obrazac };
    }
  };

  /** OCS -> WCS; false = entitet nije u ravni crteza. */
  const uWcs = (e, upozorenja = doc.upozorenja) => {
    const n = e.ocs; delete e.ocs;
    if (!n) return true;
    const uOsiZ = Math.abs(n.x) < 1e-9 && Math.abs(n.y) < 1e-9;
    if (uOsiZ && n.z > 0) return true;
    if (!uOsiZ || !(n.z < 0)) {
      upozorenja.push(`${e.type} na sloju ${e.layer || '0'}: ekstruzija (${n.x}, ${n.y}, ${n.z}) nije ravan crteza, preskocen`);
      return false;
    }
    // ekstruzija (0,0,-1): osa X objekta = -X sveta, Y = Y sveta
    if (e.type === 'LINE' || e.type === 'POINT') return true;
    // DIMENSION: tacke 10/13/14/15 su vec u WCS, samo sredina teksta (11) je u OCS
    if (e.type === 'DIMENSION') { if (e.p2) e.p2.x = -e.p2.x; return true; }
    if (e.center) e.center.x = -e.center.x;
    if ((e.type === 'TEXT' || e.type === 'ATTRIB' || e.type === 'ATTDEF') && e.p1) e.p1.x = -e.p1.x;
    if (e.type === 'SOLID' || e.type === 'TRACE') for (const t of [e.p1, e.p2, e.p3, e.p4]) if (t) t.x = -t.x;
    // INSERT: tacka umetanja se ogleda, osa X bloka ide u -X sveta (ugao a -> pi - a)
    if (e.type === 'INSERT') { if (e.p1) e.p1.x = -e.p1.x; e.startAngle = normAngle(Math.PI - (e.startAngle || 0)); e.ogledalo = true; }
    if (e.type === 'ARC') {
      const s = e.startAngle, k = e.endAngle;
      e.startAngle = normAngle(Math.PI - k);
      e.endAngle = normAngle(Math.PI - s);
    }
    if (e.vertices) for (const v of e.vertices) { v.x = -v.x; if (v.bulge) v.bulge = -v.bulge; }
    return true;
  };

  const flush = () => {
    const e = cur; cur = null; teme = null;
    if (!e) return;
    if (e.type === 'BLOCK') { blok = { baza: e.p1 || { x: 0, y: 0 }, entities: [] }; doc.blokovi[String(e.blokIme || '').toUpperCase()] = blok; return; }
    if (e.type === 'ENDBLK') { blok = null; return; }
    // ATTRIB nije samostalan objekat: vrednost atributa INSERT-a koji mu prethodi (i u papirnom prostoru)
    if (e.type === 'ATTRIB' && nosilac) { delete e.papir; uWcs(e, []); (nosilac.atributi = nosilac.atributi || []).push(e); return; }
    nosilac = null;
    const { papir, mreza } = e;
    delete e.papir; delete e.mreza; delete e.r12;
    if (section === 'BLOCKS') {   // sadrzaj bloka: bez upozorenja (ne crta se dok ga INSERT ne umetne)
      if (blok && !papir && !mreza && uWcs(e, [])) { blok.entities.push(e); if (e.type === 'INSERT') nosilac = e; }
      return;
    }
    // zaglavlje na listu (layout): tekst i INSERT sa atributima su izvor indeksa, ne crtez
    if (papir && (e.type === 'INSERT' || typeof e.text === 'string') && uWcs(e, [])) { doc.papir.push(e); if (e.type === 'INSERT') nosilac = e; }
    if (papir) { doc.upozorenja.push(`${e.type} na sloju ${e.layer || '0'}: papirni prostor, preskocen`); return; }
    if (mreza) { doc.upozorenja.push(`POLYLINE na sloju ${e.layer || '0'}: 3D mreza, preskocena`); return; }
    if (!uWcs(e)) return;
    const u = addEntity(doc, e);
    if (u.type === 'INSERT') nosilac = u;
  };

  const uEnt = () => section === 'ENTITIES' || section === 'BLOCKS';
  for (let i = 0; i < pairs.length; i++) {
    const { code, value } = pairs[i];
    if (code === 0) {
      if (value === 'SECTION') { section = pairs[i + 1] ? pairs[i + 1].value : null; i++; continue; }
      if (section === 'TABLES') {
        zatvoriZapis();
        if (value === 'TABLE') {
          tabela = pairs[i + 1] && pairs[i + 1].code === 2 ? pairs[i + 1].value : null;
          i++;
          continue;
        }
        if (value === 'ENDTAB') { tabela = null; continue; }
        if (value === tabela && (value === 'LAYER' || value === 'LTYPE')) { zapis = { vrsta: value, obrazac: [] }; continue; }
      }
      if (uEnt()) {
        if (value === 'VERTEX' && teme) { teme.push({ x: 0, y: 0 }); continue; }
        if (value === 'SEQEND' && teme) { flush(); continue; }
        flush();
        if (value === 'SEQEND') { nosilac = null; continue; }   // kraj atributa INSERT-a: nije objekat
      }
      if (value === 'ENDSEC') { section = null; tabela = null; headerVar = null; continue; }
      if (value === 'EOF') break;
      if (uEnt()) {
        if (value === 'LWPOLYLINE' || value === 'POLYLINE') {
          cur = { type: 'LWPOLYLINE', vertices: [], closed: false };
          if (value === 'POLYLINE') { cur.r12 = true; teme = cur.vertices; }
        } else cur = { type: value };
      }
      continue;
    }
    if (section === 'HEADER') {
      if (code === 9) { headerVar = String(value || '').toUpperCase(); continue; }
      if (headerVar === '$INSUNITS' && code === 70) doc.insunits = ceo(value);
      else if (headerVar === '$LTSCALE' && code === 40) { const v = broj(value); if (Number.isFinite(v) && v > 0) doc.ltscale = v; }
      continue;
    }
    if (section === 'TABLES') {
      if (!zapis) continue;
      switch (code) {
        case 2: zapis.name = value; break;
        case 3: zapis.opis = value; break;
        case 6: zapis.linetype = value; break;
        case 62: zapis.color = ceo(value); break;
        case 70: zapis.flags = ceo(value); break;
        case 370: zapis.lineweight = ceo(value); break;
        case 49: zapis.obrazac.push(broj(value)); break;
        default: break;
      }
      continue;
    }
    if (!uEnt() || !cur) continue;
    // R12 POLYLINE: posle prvog VERTEX-a kodovi 10/20/42 pripadaju temenu, ostalo se zanemaruje
    if (teme && teme.length) {
      const t = teme[teme.length - 1];
      if (code === 10) t.x = broj(value);
      else if (code === 20) t.y = broj(value);
      else if (code === 42) { const b = broj(value); if (b) t.bulge = b; }
      continue;
    }
    const kruzni = cur.type === 'CIRCLE' || cur.type === 'ARC';
    const ocs = () => (cur.ocs = cur.ocs || { x: 0, y: 0, z: 1 });
    // DIMENSION: tacke definicije 13/14 (pocetak pomocnih linija), 15 (tacka na krugu), 10 (linija kote ili centar),
    // vrsta = 70 & 7 (0 rotirana, 1 poravnata, 2 ugaona, 3 precnik, 4 poluprecnik, 5 ugaona 3 tacke, 6 ordinata), 50 ugao rotirane
    if (cur.type === 'DIMENSION') {
      const k = (cur.kota = cur.kota || { vrsta: 0, ugao: 0 });
      const t = (ime) => (k[ime] = k[ime] || { x: 0, y: 0 });
      switch (code) {
        case 13: t('d13').x = broj(value); continue;
        case 23: t('d13').y = broj(value); continue;
        case 14: t('d14').x = broj(value); continue;
        case 24: t('d14').y = broj(value); continue;
        case 15: t('d15').x = broj(value); continue;
        case 25: t('d15').y = broj(value); continue;
        case 70: k.vrsta = ceo(value) & 7; continue;
        case 50: k.ugao = (broj(value) * Math.PI) / 180; continue;
        case 42: k.mera = broj(value); continue;
        case 3: k.stil = value; continue;
        default: break;
      }
    }
    switch (code) {
      case 8: cur.layer = value; break;
      case 6: if (value.toUpperCase() !== 'BYLAYER') cur.linetype = value.toUpperCase(); break;
      case 62: if (ceo(value) !== 256) cur.color = ceo(value); break;
      case 67: if (ceo(value) === 1) cur.papir = true; break;
      case 10:
        if (cur.r12) break; // tacka zaglavlja POLYLINE (uvek 0,0) nije teme
        if (cur.vertices) cur.vertices.push({ x: broj(value), y: 0 });
        else if (kruzni) cur.center = { x: broj(value), y: 0 };
        else cur.p1 = { x: broj(value), y: 0 };
        break;
      case 20: {
        if (cur.r12) break;
        const t = cur.vertices ? cur.vertices[cur.vertices.length - 1] : kruzni ? cur.center : cur.p1;
        if (t) t.y = broj(value);
        break;
      }
      case 11: cur.p2 = { x: broj(value), y: 0 }; break;
      case 21: if (cur.p2) cur.p2.y = broj(value); break;
      // SOLID/TRACE (strelica rasturene kote): trece i cetvrto teme
      case 12: if (cur.type === 'SOLID' || cur.type === 'TRACE') cur.p3 = { x: broj(value), y: 0 }; break;
      case 22: if (cur.p3) cur.p3.y = broj(value); break;
      case 13: if (cur.type === 'SOLID' || cur.type === 'TRACE') cur.p4 = { x: broj(value), y: 0 }; break;
      case 23: if (cur.p4) cur.p4.y = broj(value); break;
      case 40: if (kruzni) cur.r = broj(value); else if (!cur.vertices) cur.height = broj(value); break;
      case 42:
        if (cur.type === 'INSERT') { cur.razmeraY = broj(value); break; }
        if (cur.vertices && cur.vertices.length) {
          const b = broj(value);
          if (b) cur.vertices[cur.vertices.length - 1].bulge = b;
        }
        break;
      // INSERT (strelica rasturene kote je blok _Oblique, _Dot...): ime bloka i razmera po X
      case 2:
        if (cur.type === 'INSERT') cur.blok = value;
        else if (cur.type === 'BLOCK') cur.blokIme = value;
        else if (cur.type === 'ATTRIB' || cur.type === 'ATTDEF') cur.oznaka = value;   // tag atributa (INDEKS, VEZBA...)
        break;
      case 3: if (cur.type === 'ATTDEF') cur.upit = value; break;
      case 41: if (cur.type === 'INSERT') cur.razmera = broj(value); break;
      case 50: if (cur.type === 'TEXT') cur.rotation = (broj(value) * Math.PI) / 180; else cur.startAngle = (broj(value) * Math.PI) / 180; break;
      case 51: cur.endAngle = (broj(value) * Math.PI) / 180; break;
      case 70:
        // ATTRIB/ATTDEF: 1 nevidljiv, 2 konstantan, 4 provera, 8 unapred zadat
        if (cur.type === 'ATTRIB' || cur.type === 'ATTDEF') { cur.zastavice = ceo(value); break; }
        if (cur.vertices) {
          const f = ceo(value);
          cur.closed = (f & 1) === 1;
          if (cur.r12 && (f & (16 | 64))) cur.mreza = true;
        }
        break;
      case 210: ocs().x = broj(value); break;
      case 220: ocs().y = broj(value); break;
      case 230: ocs().z = broj(value); break;
      case 1: cur.text = izUnicodeKoda(value); break;
      default: break;
    }
  }
  flush();
  zatvoriZapis();
  for (const e of doc.entities) if (!doc.layers[e.layer]) doc.layers[e.layer] = noviSloj(e.layer);
  return doc;
}

/**
 * parseDxf(text) -> niz entiteta (praktican API za nastavne zadatke).
 * parseDxfDoc(text) -> { entities, layers, ... } (puni model dokumenta).
 */
function parseDxf(text) {
  return parseDxfDoc(text).entities;
}

/**
 * entitiesToDxf prihvati i niz entiteta i doc objekat.
 * layers se izvode iz entiteta ako nisu dati (svaki sloj dobija podrazumevani stil).
 */
function normalizeInput(input) {
  if (Array.isArray(input)) {
    const layers = {};
    for (const name of ['0', ...input.map((e) => e.layer || '0')]) if (!layers[name]) layers[name] = noviSloj(name);
    return { entities: input, layers };
  }
  if (input && Array.isArray(input.entities)) {
    return { entities: input.entities, layers: input.layers || { '0': noviSloj('0') }, zaglavlje: input.zaglavlje || null, jedinice: input.jedinice || 'mm',
      ltscale: Number.isFinite(input.ltscale) && input.ltscale > 0 && input.ltscale !== 1 ? input.ltscale : null };
  }
  return { entities: [], layers: {} };
}

module.exports = { entitiesToDxf, parseDxf, parseDxfDoc, colorIndex, TIPOVI_LINIJA, zaglavljeZa, zaglavljeGeometrija, poljeZaglavlja };
