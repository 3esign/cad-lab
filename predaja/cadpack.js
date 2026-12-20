'use strict';
/* cad-lab · .cadpack — predaja crteza kao jedan JSON fajl.
 *
 * Sadrzaj: crtez.json (entiteti), crtez.dxf (R12, otvara se u AutoCAD-u), dnevnik.jsonl (svaki potez).
 * Manifest nosi indeks, vezbu, parametre, ocenu studija i za svaki deo broj bajtova + SHA-256 (UTF-8).
 * manifest_sha256 je hes kanonskog JSON-a manifesta (kljucevi sortirani).
 *
 * Granica (tacno izgovorena): hes dokazuje da paket nije menjan POSLE sastavljanja i da delovi odgovaraju
 * manifestu. Ne dokazuje autorstvo: paket se sastavlja u pregledacu studenta. Zato proveri() uvek
 * PONOVO racuna ocenu iz crteza i parametara indeksa, i ne veruje upisanoj oceni.
 *
 * Isti modul radi u Node-u (tools/cadpack-proveri.js, testovi) i u pregledacu (bundle). Bez zavisnosti.
 */
const P = require('../katalog/projekcije');
const G = require('../katalog/grader');
const { VEZBE } = require('../katalog/vezbe');
const RV = require('../katalog/vezbe-ravne');
const DXF = require('../core/dxf');
const KT = require('./kote');
const KOTA = require('../core/kota');
const KUR = require('../katalog/kurikulum');
const PSVT = require('../katalog/psvt.js');
const SR = require('../core/srafura');
const SLB = require('../katalog/slobodno');

const FORMAT = 'cadpack/1';

// ------------------------------------------------------------ SHA-256 (FIPS 180-4), cist JS
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function utf8(str) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
  return Uint8Array.from(Buffer.from(str, 'utf8'));
}

function sha256(input) {
  const msg = typeof input === 'string' ? utf8(input) : input;
  const n = msg.length, blokova = ((n + 9 + 63) >> 6);
  const buf = new Uint8Array(blokova * 64);
  buf.set(msg); buf[n] = 0x80;
  const bitHi = Math.floor(n / 0x20000000), bitLo = (n << 3) >>> 0;
  const dv = new DataView(buf.buffer);
  dv.setUint32(buf.length - 8, bitHi); dv.setUint32(buf.length - 4, bitLo);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x, r) => (x >>> r) | (x << (32 - r));
  for (let off = 0; off < buf.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  return Array.from(H, (x) => x.toString(16).padStart(8, '0')).join('');
}

// ------------------------------------------------------------ pomocno
function kanonski(v) {
  if (Array.isArray(v)) return '[' + v.map(kanonski).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + kanonski(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}

/** entiteti studija -> { nacrt|tlocrt|bokocrt: { vidljive:[seg], nevidljive:[seg], ose:[seg], lukovi:{ vidljive:[luk], nevidljive:[luk], ose?:[luk] } } }
 *  LINE -> duz; CIRCLE -> pun krug { cx, cy, r }; ARC -> { cx, cy, r, a, b } (radijani, CCW). XLINE/RAY se ne ocenjuju.
 *  Sloj NEVIDLJIVE -> nevidljive, OSE -> ose (krug ili luk na sloju OSE dobija lukovi.ose i ocenjuje se kao visak), ostalo -> vidljive. */
const TIP_SLOJA = { NEVIDLJIVE: 'nevidljive', OSE: 'ose' };
function predatoIzEntiteta(ent) {
  const out = {};
  for (const p of ['nacrt', 'tlocrt', 'bokocrt']) out[p] = { vidljive: [], nevidljive: [], ose: [], lukovi: { vidljive: [], nevidljive: [] } };
  for (const e of ent || []) {
    if (!e || !out[e.pogled]) continue;
    const tip = TIP_SLOJA[e.layer] || 'vidljive';
    if (e.type === 'LINE' && e.p1 && e.p2) out[e.pogled][tip].push({ x1: e.p1.x, y1: e.p1.y, x2: e.p2.x, y2: e.p2.y });
    else if ((e.type === 'CIRCLE' || e.type === 'ARC') && e.center && typeof e.r === 'number') {
      const l = { cx: e.center.x, cy: e.center.y, r: e.r };
      if (e.type === 'ARC') { l.a = e.startAngle; l.b = e.endAngle; }
      (out[e.pogled].lukovi[tip] || (out[e.pogled].lukovi[tip] = [])).push(l);
    }
  }
  return out;
}

function ocekivanoZa(vezbaId, indeks, opcije) {
  // ravna vezba (V00): stalne mere, bez tela i parametara; isti grader, crtez je pogled nacrt
  const rv = RV.nadjiRavnu(vezbaId);
  if (rv && rv.id === vezbaId) { const O = RV.ocekivanoRavne(rv); return { v: rv, parametri: {}, telo: null, pogledi: O.pogledi, raspored: O.raspored }; }
  const v = VEZBE.find((x) => x.id === vezbaId);
  if (!v) return null;
  const parametri = P.parametriZa(v, indeks, opcije);
  const telo = P.teloZa(v, parametri), T = P.triProjekcije(telo);
  return { v, parametri, telo, pogledi: T.pogledi, raspored: T.raspored };
}

/** Kota iz studija (core/kota.js: DIMLINEAR, DIMDIAMETER, DIMRADIUS): isti oblik kao DIMENSION iz AutoCAD DXF-a. */
const jeKota = KOTA.ispravna;
/** Od ove nedelje crtez bez kota je nepotpun (isto pravilo kao za .dxf iz AutoCAD-a, predaja/acad.js). */
const NEDELJA_KOTA = KUR.nedeljaKomande('DIMLINEAR') || Infinity;

/**
 * Ocena kota crteza iz studija: kote se vezuju za konturu (LINE, CIRCLE, ARC na svim slojevima, kao OSNAP),
 * potrebne kote i lanac mera po rasporedu metode E. null kad crtez nema kota.
 * Kote u studiju nisu obavezne (za razliku od .dxf iz AutoCAD-a od nedelje kotiranja). Ø se ispunjava kotom
 * precnika (DIMDIAMETER) ili linearnom kotom sa tekstom %%c<>; R kotom poluprecnika (DIMRADIUS, od 04.12.2026).
 * @returns {null|{poeni:number, kota:number, greske:string[], preporuke:string[], potrebne:object[]}}
 */
function oceniKoteStudija(ent, vezbaId, indeks, opcije) {
  const oc = ocekivanoZa(vezbaId, indeks, opcije);
  if (!oc || !oc.telo) return null;   // ravna vezba nema telo: kote se ne ocenjuju
  const sve = ent || [];
  return KT.oceniKote(sve.filter(jeKota), sve.filter(uCrtezu), oc.telo,
    { obavezne: false, raspored: oc.raspored });
}
const ukratko = (k) => ({ poeni: k.poeni, kota: k.kota });

const SLOJEVI = {
  '0': { name: '0', color: 7, linetype: 'CONTINUOUS', lineweight: 25 },
  VIDLJIVE: { name: 'VIDLJIVE', color: 7, linetype: 'CONTINUOUS', lineweight: 50 },
  NEVIDLJIVE: { name: 'NEVIDLJIVE', color: 8, linetype: 'HIDDEN', lineweight: 25 },   // F87: isprekidana u AutoCAD-u (DXF dobija LTYPE HIDDEN)
  OSE: { name: 'OSE', color: 1, linetype: 'CENTER', lineweight: 18 },   // crvena, crta-tacka (DXF dobija LTYPE tabelu sa CENTER)
  KOTE: { name: 'KOTE', color: 3, linetype: 'CONTINUOUS', lineweight: 18 },   // zelena, kao u tests/acad2025/kote.scr
  TEKST: { name: 'TEKST', color: 7, linetype: 'CONTINUOUS', lineweight: 25 },   // F67: TEXT (DT) iz studija
  SRAFURA: { name: 'SRAFURA', color: 8, linetype: 'CONTINUOUS', lineweight: 18 },   // HATCH iz studija, razlozen (R12)
};

/** Slojevi DXF-a: 0, VIDLJIVE i NEVIDLJIVE uvek; OSE i KOTE samo kad crtez ima nesto na njima
 *  (predaja bez ose i bez kota ostaje bajt-ista). Sloj kote koji nije KOTE dobija podrazumevani stil (R12 to dozvoljava). */
function slojeviZa(ent, sopstveni) {
  const s = { '0': SLOJEVI['0'], VIDLJIVE: SLOJEVI.VIDLJIVE, NEVIDLJIVE: SLOJEVI.NEVIDLJIVE };
  if (ent.some((e) => e.layer === 'OSE')) s.OSE = SLOJEVI.OSE;
  if (ent.some((e) => e.layer === 'KOTE')) s.KOTE = SLOJEVI.KOTE;
  if (ent.some((e) => e.layer === 'TEKST')) s.TEKST = SLOJEVI.TEKST;
  if (ent.some((e) => e.layer === 'SRAFURA')) s.SRAFURA = SLOJEVI.SRAFURA;
  // F87: sopstveni slojevi iz Layer Manager-a (samo oni na kojima ima objekata), sa svojom bojom i tipom linije
  for (const e of ent) if (e && e.layer && !s[e.layer] && sopstveni && sopstveni[e.layer]) s[e.layer] = { ...sopstveni[e.layer], name: e.layer };
  // F98: pun CAD menja boju, tip i debljinu osnovnih slojeva (VIDLJIVE...); bez izmene DXF ostaje bajt-isti
  for (const k of Object.keys(s)) if (k !== '0' && SLOJEVI[k] && sopstveni && sopstveni[k]) s[k] = { ...SLOJEVI[k], ...sopstveni[k], name: k };
  return s;
}

/** Sta ulazi u crtez predaje (crtez.json i DXF). Ocenjuju se LINE, CIRCLE i ARC; pomocne prave (XLINE, RAY) ne ulaze. */
const CRTEZ = { LINE: 'linija', CIRCLE: 'krugova', ARC: 'lukova' };
const uCrtezu = (e) => !!(e && CRTEZ[e.type] && (e.type === 'LINE' ? e.p1 && e.p2 : e.center && typeof e.r === 'number'));
/** F67: tekst (TEXT, DT) ide u DXF i na list za stampu; ne ocenjuje se i ne ulazi u crtez.json. */
const jeTekst = (e) => !!(e && e.type === 'TEXT' && e.p1 && Number.isFinite(e.p1.x) && Number.isFinite(e.p1.y) && String(e.text || '').trim());
/** HATCH: ide u DXF (razlozen) i na list za stampu; ne ocenjuje se i ne ulazi u crtez.json. */
const jeSrafura = (e) => !!(e && e.type === 'HATCH' && Array.isArray(e.petlje) && e.petlje.length && e.petlje.every((pe) => Array.isArray(pe) && pe.length > 2));
/**
 * Srafura za DXF R12 (nema objekta HATCH): kao posle EXPLODE u AutoCAD-u. Puna popuna su SOLID cetvorouglovi
 * (trapezi), uzorak su LINE duzi; sve na sloju SRAFURA. Granica: u AutoCAD-u to nije jedan objekat srafure.
 */
function razlozenaSrafura(h) {
  if (h.obrazac === 'SOLID') return SR.trapezi(h.petlje).map((q) => ({ type: 'SOLID', layer: 'SRAFURA', tacke: [q[0], q[1], q[3], q[2]] }));
  return SR.linijeUzorka(h).duzi.map(([p1, p2]) => ({ type: 'LINE', layer: 'SRAFURA', p1, p2 }));
}
/** Objekat za DXF: samo geometrija i sloj (kota: tacke definicije, vrsta, ugao, tekst i razmera kad nije 1, F78). */
function uDxf(e) {
  if (e.type === 'DIMENSION') {
    const k = e.kota, r = KOTA.razmeraKote(e), raz = { ...(r !== 1 ? { razmera: r } : {}), ...KOTA.poljeStila(k.stil) };   // F86: stil iz DIMSTYLE
    if (KOTA.jeRadijalna(k)) {
      return { type: 'DIMENSION', layer: e.layer, p1: e.p1, ...(e.p2 ? { p2: e.p2 } : {}), text: e.text || '',
        kota: { vrsta: k.vrsta, d15: k.d15, ...raz } };
    }
    return { type: 'DIMENSION', layer: e.layer, p1: e.p1, text: e.text || '',
      kota: { vrsta: k.vrsta, ugao: k.ugao || 0, d13: k.d13, d14: k.d14, ...raz } };
  }
  if (e.type === 'LINE') return { type: 'LINE', layer: e.layer, p1: e.p1, p2: e.p2 };
  if (e.type === 'TEXT') return { type: 'TEXT', layer: e.layer || 'TEKST', p1: e.p1, height: e.height, text: String(e.text), ...(e.rotation ? { rotation: e.rotation } : {}) };
  const k = { type: e.type, layer: e.layer, center: e.center, r: e.r };
  return e.type === 'ARC' ? { ...k, startAngle: e.startAngle, endAngle: e.endAngle } : k;
}
const poTipu = (niz) => niz.reduce((m, e) => { if (CRTEZ[e.type]) m[e.type] = (m[e.type] || 0) + 1; return m; }, {});

function bezbednoIme(s) { return String(s).trim().replace(/[^\w-]+/g, '_') || 'bez-indeksa'; }

/**
 * Zaglavlje crtez.dxf paketa (F20): blok ZAGLAVLJE sa ATTDEF poljima i INSERT+ATTRIB, isto kao AutoCAD 2025 R12.
 * U AutoCAD-u dvoklik na zaglavlje (EATTEDIT) upisuje ime; profesor cita indeks iz atributa INDEKS (acad.js oznake).
 * F23: `ime` (upisano klikom na polje IME u studiju) ide kao vrednost polja IME — i u crtez.json i u ATTRIB IME.
 */
function zaglavljePaketa(indeks, vezbaId, ime) {
  const razmera = RV.razmeraZaglavlja(vezbaId);
  return {
    ...(razmera !== 1 ? { razmera } : {}),   // samo vezba u cm (V20); paketi ostalih vezbi ostaju bajt-isti
    polja: [
      { oznaka: 'IME', natpis: 'IME I PREZIME', upit: 'Ime i prezime', vrednost: ime ? String(ime) : '' },
      { oznaka: 'INDEKS', natpis: 'INDEKS', upit: 'Broj indeksa (npr. 2024/0123)', vrednost: String(indeks) },
      { oznaka: 'VEZBA', natpis: 'VEZBA', upit: 'Oznaka vezbe', vrednost: String(vezbaId) },
    ],
  };
}

/**
 * F65: crtez.dxf iz entiteta studija — isti fajl koji ide u .cadpack i koji student preuzima dugmetom "Preuzmi DXF"
 * (i za slobodan crtez, koji nije vezba: tada se jedinica i uvecanje zaglavlja zadaju izricito).
 * Ulaze LINE, CIRCLE, ARC, kote i tekst (F67, sloj TEKST); pomocne prave (XLINE, RAY) ne ulaze.
 * @param {{ent:object[], indeks:string, vezba:string, ime?:string, jedinice?:string, razmeraZaglavlja?:number}} u
 */
function dxfCrteza(u) {
  const ent = (u.ent || []).filter(uCrtezu), kote = (u.ent || []).filter(jeKota), tekst = (u.ent || []).filter(jeTekst);
  const srafure = (u.ent || []).filter(jeSrafura).flatMap(razlozenaSrafura);
  const zaglavlje = zaglavljePaketa(String(u.indeks || '').trim() || 'primer', u.vezba, u.ime);
  if (u.razmeraZaglavlja > 1) zaglavlje.razmera = u.razmeraZaglavlja;
  return DXF.entitiesToDxf({
    entities: [...srafure, ...[...ent, ...kote, ...tekst].map(uDxf)],
    layers: slojeviZa([...ent, ...kote, ...tekst, ...srafure], u.slojevi),
    zaglavlje,
    jedinice: u.jedinice || RV.jedinicaVezbe(u.vezba),
    ltscale: u.ltscale,   // F87: LTSCALE crteza (samo kad nije 1)
  });
}

/** F65: objekti koji idu u DXF i na list za stampu (isto pravilo kao crtez predaje). */
const zaIzlaz = (ent) => (ent || []).filter((e) => uCrtezu(e) || jeKota(e) || jeTekst(e) || jeSrafura(e));

// ------------------------------------------------------------ sastavi
/**
 * F34: opcionalno polje nedelja0 — rezultat ulaznog PSVT:R upitnika nedelje 0
 * (katalog/upitnik.js rezultatNedelja0, GUI u studiju). Ide u manifest kao dokaz
 * (ne kao ocena vezbe): { skor, procenat, tacno, odgovoreno, ukupno, poziv, datum, izvor }.
 * Baca Error ako skor nije u [0,1] ili poziv nije u skladu sa pragom (psvt.js).
 */
function nedelja0Manifest(n0) {
  if (!n0 || typeof n0 !== 'object') throw new Error('cadpack: nedelja0 mora biti objekat');
  const skor = Number(n0.skor);
  if (!Number.isFinite(skor) || skor < 0 || skor > 1) throw new Error(`cadpack: nedelja0.skor mora biti u [0,1], dobijeno: ${n0.skor}`);
  const poziv = n0.poziv;
  if (poziv !== PSVT.pozivURadionicu(skor)) throw new Error(`cadpack: nedelja0.poziv (${poziv}) nije u skladu sa skorom ${skor} (prag ${PSVT.PRAG_RADIONICE})`);
  return {
    skor, procenat: typeof n0.procenat === 'number' ? n0.procenat : Math.round(skor * 1000) / 10,
    tacno: Number(n0.tacno) || 0, odgovoreno: Number(n0.odgovoreno) || 0, ukupno: Number(n0.ukupno) || 0,
    poziv, datum: typeof n0.datum === 'string' ? n0.datum : null, izvor: PSVT.IZVOR,
  };
}

/**
 * @param {{indeks:string, vezba:string, ime?:string, ent:object[], dnevnik:string, kreirano?:string, sesija?:string, alat?:string, nedelja0?:object}} ulaz
 * @returns {{ime:string, tekst:string, paket:object}}
 */
function sastavi(ulaz) {
  if (SLB.jeZadatakBezOcene(ulaz.vezba)) return sastaviBezOcene(ulaz);
  const indeks = String(ulaz.indeks || '').trim();
  const oc = ocekivanoZa(ulaz.vezba, indeks);
  if (!indeks) throw new Error('cadpack: nema indeksa');
  if (!oc) throw new Error('cadpack: nepoznata vezba ' + ulaz.vezba);
  const ent = (ulaz.ent || []).filter(uCrtezu), kote = (ulaz.ent || []).filter(jeKota);
  const r = G.oceni(oc.pogledi, predatoIzEntiteta(ent));
  const ok = oceniKoteStudija([...ent, ...kote], oc.v.id, indeks);
  const n = poTipu(ent);
  const delovi = {
    // F21: crtez.json nosi i zaglavlje (polja IME/INDEKS/VEZBA), isto kao blok ZAGLAVLJE u crtez.dxf;
    // zaglavlje je izvor indeksa/vezbe, ne crtez — ne ulazi u entiteti i ne ocenjuje se
    'crtez.json': JSON.stringify({ format: 'cadlab-crtez/1', jedinice: RV.jedinicaVezbe(oc.v.id), zaglavlje: zaglavljePaketa(indeks, oc.v.id, ulaz.ime), entiteti: kote.length ? [...ent, ...kote] : ent }),
    // F20: zaglavlje kao blok sa atributima (IME/INDEKS/VEZBA), isto kao AutoCAD 2025: u AutoCAD-u dvoklik
    // na zaglavlje (EATTEDIT) upisuje ime, a profesor cita indeks iz atributa INDEKS (predaja/acad.js oznake)
    'crtez.dxf': dxfCrteza({ ent: ulaz.ent, indeks, vezba: oc.v.id, ime: ulaz.ime }),
    'dnevnik.jsonl': String(ulaz.dnevnik || ''),
  };
  const MIME = { 'crtez.json': 'application/json', 'crtez.dxf': 'image/vnd.dxf', 'dnevnik.jsonl': 'application/x-ndjson' };
  const manifest = {
    format: FORMAT,
    alat: ulaz.alat || 'cad-lab studio 0.1',
    indeks, kljuc_indeksa: P.kljucIndeksa(indeks),
    vezba: oc.v.id, nivo: oc.v.nivo, parametri: oc.parametri,
    kreirano: ulaz.kreirano || new Date().toISOString(),
    sesija: ulaz.sesija || null,
    // krugova i lukova se upisuje samo kad ih ima, pa paket sa samim linijama ostaje isti kao pre 03.12.2026
    ocena_studija: { poeni: r.poeni, tacno: r.tacno, pokrivenost: r.pokrivenost, visak: r.visak, linija: n.LINE || 0,
      ...(n.CIRCLE ? { krugova: n.CIRCLE } : {}), ...(n.ARC ? { lukova: n.ARC } : {}), ...(ok ? { kote: ukratko(ok) } : {}) },
    // F34: nedelja 0 (PSVT:R upitnik u studiju) — samo kad student ima sacuvan rezultat
    ...(ulaz.nedelja0 ? { nedelja0: nedelja0Manifest(ulaz.nedelja0) } : {}),
    delovi: Object.keys(delovi).map((ime) => ({ ime, mime: MIME[ime], bajtova: utf8(delovi[ime]).length, sha256: sha256(delovi[ime]) })),
  };
  const paket = { format: FORMAT, manifest, manifest_sha256: sha256(kanonski(manifest)), delovi };
  return { ime: `cadlab-${bezbednoIme(indeks)}-${oc.v.id}.cadpack`, tekst: JSON.stringify(paket, null, 1), paket };
}


// ------------------------------------------------------------ F70: zadatak bez automatske ocene (V21) i prilog iz svog CAD-a
/** Najveci prilog (bajtova): server prima .cadpack do 4 MB, a base64 uvecava fajl za trecinu. */
const MAKS_PRILOG = 2900000;
/** Fajlovi iz sopstvenog CAD-a: nastavak, MIME i prepoznavanje po prvim bajtovima (ne veruje se samo nastavku). */
const PRILOZI = Object.freeze({
  pdf: { mime: 'application/pdf', opis: 'PDF', prepoznaj: (b) => b.length > 4 && String.fromCharCode(b[0], b[1], b[2], b[3], b[4]) === '%PDF-' },
  dwg: { mime: 'image/vnd.dwg', opis: 'DWG (AutoCAD)', prepoznaj: (b) => b.length > 6 && String.fromCharCode(b[0], b[1], b[2], b[3]) === 'AC10' },
  dxf: { mime: 'image/vnd.dxf', opis: 'DXF', prepoznaj: (b) => /\bSECTION\b/.test(String.fromCharCode.apply(null, Array.from(b.subarray(0, Math.min(b.length, 4096))))) },
});
function uBase64(b) {
  if (typeof Buffer !== 'undefined') return Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString('base64');
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}
function izBase64(t) {
  if (typeof Buffer !== 'undefined') return Uint8Array.from(Buffer.from(String(t), 'base64'));
  const s = atob(String(t)), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}
/**
 * Provera fajla pre pakovanja: nastavak .pdf/.dwg/.dxf, sadrzaj odgovara nastavku, velicina do MAKS_PRILOG.
 * @returns {{ok:true, vrsta:string, mime:string} | {ok:false, poruka:string}}
 */
function proveriPrilog(ime, bajtovi) {
  const vrsta = nastavakPriloga(ime);
  const d = PRILOZI[vrsta];
  if (!d) return { ok: false, poruka: porukaVrste(ime) };
  if (!bajtovi || !bajtovi.length) return { ok: false, poruka: 'Fajl je prazan.' };
  if (bajtovi.length > MAKS_PRILOG) return { ok: false, poruka: porukaVelicine(bajtovi.length) };
  if (!d.prepoznaj(bajtovi)) return { ok: false, poruka: `Fajl nema sadržaj ${d.opis} fajla, iako se tako zove. Sačuvaj ga ponovo iz svog programa.` };
  return { ok: true, vrsta, mime: d.mime };
}

// ------------------------------------------------------------ F84 (14.12.2026): pogresan fajl i pogresan papir, pri izboru
// Studentkinja je crtez sacuvala kao Drawing1.bmp: Mac ga je posivio, iPhone ga nije ni pokazao (accept=".pdf,.dwg,.dxf"),
// bez ijedne reci zasto. Druga je PDF stampala na US Letter umesto A3. Sada se bira bilo koji fajl, a Studio odmah kaze sta ne valja.
const nastavakPriloga = (ime) => { const m = /\.([a-z0-9]+)$/i.exec(String(ime || '')); return m ? m[1].toLowerCase() : ''; };
const SLIKE = Object.freeze({ bmp: 'BMP', jpg: 'JPG', jpeg: 'JPG', png: 'PNG', heic: 'HEIC', heif: 'HEIC', gif: 'GIF', tif: 'TIFF', tiff: 'TIFF', webp: 'WEBP' });
const KAKO_FAJL = 'U AutoCAD-u izaberi File → Save As i sačuvaj crtež kao .dwg, ili ga odštampaj (Plot) u PDF.';
const mbTekst = (b) => (b / 1048576).toFixed(1).replace('.', ',');
/** Poruka za fajl koji nije PDF, DWG ni DXF: slika se imenuje kao slika, uz put do ispravnog fajla. */
function porukaVrste(ime) {
  const v = nastavakPriloga(ime), n = String(ime || 'fajl');
  if (SLIKE[v]) return `„${n}“ je slika (${SLIKE[v]}), a ne crtež. Prima se samo PDF, DWG ili DXF. ${KAKO_FAJL}`;
  return `„${n}“ nije PDF, DWG ni DXF${v ? ` (nastavak .${v})` : ''}. Prima se samo PDF, DWG ili DXF. ${KAKO_FAJL}`;
}
function porukaVelicine(bajtova) {
  return `Fajl ima ${mbTekst(bajtova)} MB, a prima se do ${mbTekst(MAKS_PRILOG)} MB. Sačuvaj PDF bez slika ili pošalji DWG; ako ne ide, pošalji fajl mejlom.`;
}
/** Papiri (kraca × duza strana, mm) koje PDF iz AutoCAD-a najcesce nosi. */
const PAPIRI_PDF = Object.freeze([['A4', 210, 297], ['A3', 297, 420], ['A2', 420, 594], ['A1', 594, 841], ['A0', 841, 1189],
  ['Letter', 215.9, 279.4], ['Legal', 215.9, 355.6], ['Tabloid', 279.4, 431.8]]);
/**
 * Format prve strane PDF-a iz /MediaBox (uz /Rotate 90 ili 270). Tolerancija 3 mm.
 * @returns {{sirina:number, visina:number, papir:string|null, polozeno:boolean}|null} null kad recnik strane nije citljiv
 *   (npr. sabijen u object stream): tada nema upozorenja, jer se papir ne zna.
 */
function formatPdfStrane(bajtovi) {
  if (!bajtovi || !bajtovi.length) return null;
  let s = '';
  for (let i = 0; i < bajtovi.length; i += 0x8000) s += String.fromCharCode.apply(null, bajtovi.subarray(i, i + 0x8000));
  const m = /\/MediaBox\s*\[\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*\]/.exec(s);
  if (!m) return null;
  const pt = 25.4 / 72;
  let w = Math.abs(m[3] - m[1]) * pt, h = Math.abs(m[4] - m[2]) * pt;
  const r = /\/Rotate\s+(-?\d+)/.exec(s);
  if (r && Math.abs(Number(r[1])) % 180 === 90) [w, h] = [h, w];
  if (!(w > 0 && h > 0)) return null;
  const kr = Math.min(w, h), du = Math.max(w, h);
  const p = PAPIRI_PDF.find(([, a, b]) => Math.abs(kr - a) <= 3 && Math.abs(du - b) <= 3);
  return { sirina: Math.round(w), visina: Math.round(h), papir: p ? p[0] : null, polozeno: w > h };
}
/** Upozorenje kad PDF nije na papiru koji zadatak trazi (zadatak = {list:'A3', razmeraLista:100}); '' kad je dobar ili se ne zna. */
function upozorenjePapira(strana, zadatak) {
  const list = zadatak && zadatak.list;
  if (!strana || !list || strana.papir === list) return '';
  const p = PAPIRI_PDF.find((x) => x[0] === list);
  const trazi = p ? `${list} (${p[2]} × ${p[1]} mm)` : list;
  const ima = `${strana.papir || 'nestandardnom papiru'} (${strana.sirina} × ${strana.visina} mm, ${strana.polozeno ? 'položeno' : 'uspravno'})`;
  const r = zadatak.razmeraLista ? `, Plot scale 1:${zadatak.razmeraLista} umesto „Fit to paper“` : '';
  return `⚠ PDF je na papiru ${ima}, a zadatak traži ${trazi}. U AutoCAD-u, u Plot izaberi Paper size „ISO ${list}“, Landscape${r}, pa ponovo sačuvaj PDF. Ovaj fajl možeš i da pošalješ, ali list neće biti po zadatku.`;
}
/**
 * Pregled izabranog fajla pre slanja (poziva se cim student izabere fajl).
 * bajtovi: null kad se fajl ne cita (pogresna vrsta ili prevelik: odluka je po imenu i velicini).
 * @returns {{ok:boolean, nivo:'dobro'|'upozorenje'|'lose', poruka:string, strana?:object|null}}
 */
function pregledPriloga(ime, velicina, bajtovi, zadatak) {
  const vrsta = nastavakPriloga(ime);
  if (!PRILOZI[vrsta]) return { ok: false, nivo: 'lose', poruka: porukaVrste(ime) };
  if (velicina > MAKS_PRILOG) return { ok: false, nivo: 'lose', poruka: porukaVelicine(velicina) };
  if (!bajtovi) return { ok: true, nivo: 'dobro', poruka: '' };
  const pv = proveriPrilog(ime, bajtovi);
  if (!pv.ok) return { ok: false, nivo: 'lose', poruka: pv.poruka };
  const strana = vrsta === 'pdf' ? formatPdfStrane(bajtovi) : null;
  const up = upozorenjePapira(strana, zadatak);
  if (up) return { ok: true, nivo: 'upozorenje', poruka: up, strana };
  const opis = PRILOZI[vrsta].opis + (strana && strana.papir ? `, ${strana.papir} ${strana.polozeno ? 'položeno' : 'uspravno'}` : '');
  return { ok: true, nivo: 'dobro', poruka: `✓ „${ime}“ (${opis}, ${mbTekst(velicina)} MB) je spreman za slanje.`, strana };
}

/**
 * .cadpack zadatka bez automatske ocene (V21). Dva oblika:
 *  - crtez iz Studija: crtez.json (linije, krugovi, lukovi, kote), crtez.dxf (i srafura i tekst), dnevnik.jsonl;
 *    manifest.sadrzaj nosi broj linija i povrsine srafura u m² (pomoc profesoru, ne ocena);
 *  - prilog iz svog CAD-a (ulaz.prilog = {ime, bajtovi}): prilog.b64 + manifest.prilog {ime, vrsta, mime, bajtova, sha256}
 *    gde je sha256 otisak samog fajla (proveri() ga dekodira i ponovo racuna).
 * Server Urbanog zurnala prima ga kao svaki .cadpack (vezba V + dve cifre, indeks, delovi, manifest_sha256).
 */
function sastaviBezOcene(ulaz) {
  const indeks = String(ulaz.indeks || '').trim();
  const v = SLB.nadjiSlobodan(ulaz.vezba);
  if (!indeks) throw new Error('cadpack: nema indeksa');
  if (!v || !v.predaja) throw new Error('cadpack: nije zadatak za predaju ' + ulaz.vezba);
  let delovi, MIME, dodatak;
  if (ulaz.prilog) {
    const b = ulaz.prilog.bajtovi instanceof Uint8Array ? ulaz.prilog.bajtovi : Uint8Array.from(ulaz.prilog.bajtovi || []);
    const pr = proveriPrilog(ulaz.prilog.ime, b);
    if (!pr.ok) throw new Error(pr.poruka);
    const ime = String(ulaz.prilog.ime).split(/[\\/]/).pop().slice(-120);
    delovi = { 'prilog.b64': uBase64(b) };
    MIME = { 'prilog.b64': 'text/plain' };
    dodatak = { prilog: { ime, vrsta: pr.vrsta, mime: pr.mime, bajtova: b.length, sha256: sha256(b) } };
  } else {
    const ent = (ulaz.ent || []).filter(uCrtezu), kote = (ulaz.ent || []).filter(jeKota), srafure = (ulaz.ent || []).filter(jeSrafura);
    const zaglavlje = zaglavljePaketa(indeks, v.id, ulaz.ime);
    if (v.razmeraZaglavlja > 1) zaglavlje.razmera = v.razmeraZaglavlja;
    delovi = {
      'crtez.json': JSON.stringify({ format: 'cadlab-crtez/1', jedinice: v.jedinica, zaglavlje, entiteti: kote.length ? [...ent, ...kote] : ent }),
      'crtez.dxf': dxfCrteza({ ent: ulaz.ent, indeks, vezba: v.id, ime: ulaz.ime, jedinice: v.jedinica, razmeraZaglavlja: v.razmeraZaglavlja }),
      'dnevnik.jsonl': String(ulaz.dnevnik || ''),
    };
    MIME = { 'crtez.json': 'application/json', 'crtez.dxf': 'image/vnd.dxf', 'dnevnik.jsonl': 'application/x-ndjson' };
    const n = poTipu(ent);
    dodatak = { sadrzaj: { linija: n.LINE || 0, ...(n.CIRCLE ? { krugova: n.CIRCLE } : {}), ...(n.ARC ? { lukova: n.ARC } : {}), ...(kote.length ? { kota: kote.length } : {}),
      srafura: srafure.length, srafure_m2: srafure.map((h) => +SR.uKvadratneMetre(SR.povrsina(h.petlje), v.jedinica).toFixed(2)),
      spoljne_konture_m2: srafure.map((h) => +SR.uKvadratneMetre(Math.abs(SR.povrsinaSa(h.petlje[0])), v.jedinica).toFixed(2)) } };
  }
  const manifest = {
    format: FORMAT,
    alat: ulaz.alat || 'cad-lab studio 0.1',
    indeks, kljuc_indeksa: P.kljucIndeksa(indeks),
    vezba: v.id, nivo: v.nivo, parametri: {},
    kreirano: ulaz.kreirano || new Date().toISOString(),
    sesija: ulaz.sesija || null,
    ocena_studija: null,
    bez_ocene: true,
    ...dodatak,
    delovi: Object.keys(delovi).map((ime) => ({ ime, mime: MIME[ime], bajtova: utf8(delovi[ime]).length, sha256: sha256(delovi[ime]) })),
  };
  const paket = { format: FORMAT, manifest, manifest_sha256: sha256(kanonski(manifest)), delovi };
  const sufiks = dodatak.prilog ? '-' + dodatak.prilog.vrsta : '';
  return { ime: `cadlab-${bezbednoIme(indeks)}-${v.id}${sufiks}.cadpack`, tekst: JSON.stringify(paket, null, 1), paket };
}

// ------------------------------------------------------------ proveri
/** Kote iz crtez.json i iz crtez.dxf, istim redom: tacke definicije (13/14 ili 15), tacka 10, vrsta, ugao i tekst
 *  (tekst poreden posle Ø/°/± -> %%c/%%d/%%p, jer R12 DXF je ASCII). Vraca listu razlika. */
function razlikaKota(json, dxf) {
  if (json.length !== dxf.length) return [`DXF ima ${dxf.length} kota, crtez.json ${json.length}`];
  const blizu = (a, b) => !!(a && b && Math.abs(a.x - b.x) < 1e-5 && Math.abs(a.y - b.y) < 1e-5);
  const kod = (t) => String(t || '').replace(/Ø/g, '%%c').replace(/°/g, '%%d').replace(/±/g, '%%p').toLowerCase();
  const r = [];
  json.forEach((j, i) => {
    const d = dxf[i], kj = j.kota, kd = d.kota;
    const ug = kj.vrsta === 0 ? Math.abs((kj.ugao || 0) - (kd.ugao || 0)) < 1e-9 : true;
    const tacke = KOTA.jeRadijalna(kj) ? blizu(kj.d15, kd.d15) : blizu(kj.d13, kd.d13) && blizu(kj.d14, kd.d14);
    if (!blizu(j.p1, d.p1) || !tacke || kj.vrsta !== kd.vrsta || !ug || kod(j.text) !== kod(d.text)) {
      r.push(`kota ${i + 1} u DXF-u se razlikuje od crtez.json`);
    }
  });
  return r;
}

function statistikaDnevnika(tekst, kljucIdx, vezba, greske, upoz) {
  const st = { redova: 0, linija: 0, unosa: 0, undo: 0, provera: 0, najbolji: null, pocetak: null, kraj: null, trajanje_min: 0, sesija: 0 };
  const sesije = new Set();
  let preth = null, losRed = 0, tudj = 0, unazad = 0;
  for (const red of String(tekst).split('\n')) {
    if (!red.trim()) continue;
    let d; try { d = JSON.parse(red); } catch (_) { losRed++; continue; }
    st.redova++;
    if (P.kljucIndeksa(d.indeks || '') !== kljucIdx || d.vezba !== vezba) tudj++;
    if (d.sid) sesije.add(d.sid);
    if (d.ev === 'linija' || d.ev === 'pravougaonik') st.linija++;
    if (d.ev === 'unos') st.unosa++;
    if (d.ev === 'undo') st.undo++;
    if (d.ev === 'proveri') { st.provera++; if (st.najbolji == null || d.poeni > st.najbolji) st.najbolji = d.poeni; }
    const t = Date.parse(d.t);
    if (!Number.isNaN(t)) {
      if (preth != null && t < preth) unazad++;
      preth = t; if (st.pocetak == null) st.pocetak = d.t; st.kraj = d.t;
    }
  }
  st.sesija = sesije.size;
  if (st.pocetak) st.trajanje_min = +((Date.parse(st.kraj) - Date.parse(st.pocetak)) / 60000).toFixed(1);
  if (losRed) greske.push(`dnevnik: ${losRed} red(ova) nije JSON`);
  if (tudj) upoz.push(`dnevnik: ${tudj} red(ova) za drugi indeks/vezbu`);
  if (unazad) upoz.push(`dnevnik: vreme ide unazad ${unazad} put(a)`);
  if (!st.redova) upoz.push('dnevnik je prazan');
  return st;
}

/**
 * Proverava .cadpack tekst: format, SHA-256 svakog dela i manifesta, DXF<->JSON, parametre indeksa,
 * i PONOVO ocenjuje crtez. Ne baca izuzetak; vraca { ispravan, greske[], upozorenja[], ... }.
 */
function proveri(tekst) {
  const greske = [], upozorenja = [];
  const izv = { ispravan: false, greske, upozorenja, indeks: null, vezba: null, ocena: null, prijavljeno: null, dnevnik: null, nedelja0: null };
  let pk;
  try { pk = typeof tekst === 'string' ? JSON.parse(tekst) : tekst; } catch (e) { greske.push('nije JSON: ' + e.message); return izv; }
  if (!pk || pk.format !== FORMAT || !pk.manifest || !pk.delovi) { greske.push('nije ' + FORMAT); return izv; }
  const m = pk.manifest;
  izv.indeks = m.indeks; izv.vezba = m.vezba; izv.prijavljeno = m.ocena_studija || null; izv.kreirano = m.kreirano;
  if (sha256(kanonski(m)) !== pk.manifest_sha256) greske.push('manifest_sha256 se ne slaze (manifest menjan)');
  // F34: manifest.nedelja0 (rezultat ulaznog PSVT:R upitnika, nedelja 0) — dokaz, ne ocena vezbe;
  // proverava se samo saglasnost skora i poziva sa pragom iz katalog/psvt.js
  if (m.nedelja0 !== undefined) {
    const n0 = m.nedelja0;
    if (!n0 || typeof n0.skor !== 'number' || !(n0.skor >= 0 && n0.skor <= 1)) greske.push('nedelja0: skor mora biti broj u [0,1]');
    else if (n0.poziv !== PSVT.pozivURadionicu(n0.skor)) greske.push(`nedelja0: poziv (${n0.poziv}) nije u skladu sa skorom ${n0.skor} (prag ${PSVT.PRAG_RADIONICE})`);
    izv.nedelja0 = n0 || null;
  }
  const imena = new Set((m.delovi || []).map((d) => d.ime));
  for (const ime of Object.keys(pk.delovi)) if (!imena.has(ime)) greske.push(`deo ${ime} nije u manifestu`);
  for (const d of m.delovi || []) {
    const s = pk.delovi[d.ime];
    if (typeof s !== 'string') { greske.push(`nedostaje deo ${d.ime}`); continue; }
    if (sha256(s) !== d.sha256) greske.push(`SHA-256 se ne slaze: ${d.ime}`);
    if (utf8(s).length !== d.bajtova) greske.push(`broj bajtova se ne slaze: ${d.ime}`);
  }
  // F70: zadatak bez automatske ocene (V21): prilog iz svog CAD-a se dekodira i proverava otiskom; crtez iz Studija
  // prolazi iste provere celovitosti kao vezbe, ali se ne ocenjuje
  if (m.bez_ocene || SLB.jeZadatakBezOcene(m.vezba)) {
    izv.bez_ocene = true;
    if (!SLB.jeZadatakBezOcene(m.vezba)) greske.push(`vezba ${m.vezba} nije zadatak bez ocene`);
    if (m.prilog) {
      const p = m.prilog;
      let b = null;
      try { b = izBase64(pk.delovi['prilog.b64'] || ''); } catch (_) { greske.push('prilog.b64 nije citljiv'); }
      if (b) {
        if (b.length !== p.bajtova) greske.push(`prilog: ${b.length} bajtova, manifest kaze ${p.bajtova}`);
        if (sha256(b) !== p.sha256) greske.push('prilog: SHA-256 fajla se ne slaze sa manifestom');
        const pr = proveriPrilog(p.ime, b);
        if (!pr.ok) greske.push('prilog: ' + pr.poruka);
      }
      izv.prilog = { ime: p.ime, vrsta: p.vrsta, bajtova: p.bajtova, sha256: p.sha256 };
      izv.bajtoviPriloga = b;
      upozorenja.push(`zadatak bez automatske ocene: prilog ${p.vrsta ? p.vrsta.toUpperCase() : ''} iz sopstvenog CAD-a (${p.ime}), pregleda profesor`);
      izv.ispravan = greske.length === 0;
      return izv;
    }
    upozorenja.push('zadatak bez automatske ocene: crtez iz Studija, pregleda profesor');
    izv.sadrzaj = m.sadrzaj || null;
  }
  // crtez
  let sve = [], kote = [], zagJson = null;
  try {
    const c = JSON.parse(pk.delovi['crtez.json'] || 'null');
    const svi = c && Array.isArray(c.entiteti) ? c.entiteti : [];
    sve = svi.filter(uCrtezu); kote = svi.filter(jeKota);
    zagJson = c && c.zaglavlje && Array.isArray(c.zaglavlje.polja) ? c.zaglavlje : null;
  } catch (_) { greske.push('crtez.json nije citljiv'); }
  const ent = sve.filter((e) => e.type === 'LINE');
  let koteDxf = null, zagDxf = null;
  try {
    const doc = DXF.parseDxfDoc(pk.delovi['crtez.dxf'] || '');
    const dx = doc.entities;
    koteDxf = dx.filter(jeKota);
    const nDxf = poTipu(dx.filter((e) => e.layer !== 'SRAFURA')), nJson = poTipu(sve);   // F70: razlozena srafura nije crtez
    for (const [tip, ime] of Object.entries(CRTEZ)) {
      if ((nDxf[tip] || 0) !== (nJson[tip] || 0)) greske.push(`DXF ima ${nDxf[tip] || 0} ${ime}, crtez.json ${nJson[tip] || 0}`);
    }
    // F21: zaglavlje = blok ZAGLAVLJE sa ATTRIB poljima u crtez.dxf (INSERT se ne broji kao crtez, vec iznad)
    const ins = dx.find((e) => e.type === 'INSERT' && e.blok === 'ZAGLAVLJE' && e.atributi && e.atributi.length);
    if (ins) zagDxf = Object.fromEntries(ins.atributi.map((a) => [String(a.oznaka), String(a.text || '')]));
  } catch (e) { greske.push('crtez.dxf nije citljiv: ' + e.message); }
  // zaglavlje je izvor indeksa/vezbe, ne crtez: proverava se samo saglasnost (F21) — atributi u DXF-u
  // moraju odgovarati manifestu, a crtez.json (kad ga nosi, od F21) atributima u DXF-u
  // Paket iz studija pre 08.12.2026 nosi slova van ASCII kao "?" (stari R12 pisac): "Natasa ?padijer" je isti
  // tekst kao "Natasa Špadijer" i nije greska studenta (cas 07.12.2026: 16 od 64 predaja).
  const staroAscii = (t) => String(t).replace(/[^\x20-\x7E]/g, '?');
  const istoPolje = (dxf, izvor) => dxf === izvor || dxf === staroAscii(izvor);
  if (zagDxf) {
    if (m.indeks && zagDxf.INDEKS !== undefined && !istoPolje(zagDxf.INDEKS, String(m.indeks))) greske.push(`zaglavlje: atribut INDEKS u crtez.dxf je "${zagDxf.INDEKS}", a manifest kaze "${m.indeks}"`);
    if (m.vezba && zagDxf.VEZBA !== undefined && !istoPolje(zagDxf.VEZBA, String(m.vezba))) greske.push(`zaglavlje: atribut VEZBA u crtez.dxf je "${zagDxf.VEZBA}", a manifest kaze "${m.vezba}"`);
  }
  if (zagJson) {
    if (!zagDxf) greske.push('crtez.json ima zaglavlje, a crtez.dxf nema blok ZAGLAVLJE sa atributima');
    else for (const p of zagJson.polja) {
      if (p && p.oznaka && zagDxf[p.oznaka] !== undefined && !istoPolje(zagDxf[p.oznaka], String(p.vrednost || ''))) {
        greske.push(`zaglavlje: atribut ${p.oznaka} u crtez.dxf je "${zagDxf[p.oznaka]}", u crtez.json "${p.vrednost || ''}"`);
      }
    }
  }
  izv.zaglavlje = zagDxf ? { blok: 'ZAGLAVLJE', polja: zagDxf } : null;
  // parametri i ponovna ocena (ne veruje se upisanoj oceni)
  let oc = ocekivanoZa(m.vezba, m.indeks || ''), staroSeme;
  // F41: do 07.12.2026 seme zadatka je bio zapis indeksa ("91/2026" i "91/26" su davali razlicite mere). Predaja
  // iz tog vremena se ocenjuje po merama koje je student tada dobio, uz upozorenje; ostalo je greska kao i pre.
  if (oc && kanonski(oc.parametri) !== kanonski(m.parametri)) {
    const st = ocekivanoZa(m.vezba, m.indeks || '', { doslovno: true });
    if (st && kanonski(st.parametri) === kanonski(m.parametri)) { oc = st; staroSeme = { doslovno: true }; upozorenja.push('zadatak po zapisu indeksa (predaja pre 07.12.2026): mere su one koje je student tada dobio'); }
  }
  if (izv.bez_ocene) { /* F70: nema automatske ocene */ }
  else if (!oc) greske.push('nepoznata vezba ' + m.vezba);
  else {
    if (kanonski(oc.parametri) !== kanonski(m.parametri)) greske.push('parametri ne odgovaraju indeksu (crtano za drugi indeks?)');
    const r = G.oceni(oc.pogledi, predatoIzEntiteta(sve));   // linije, krugovi i lukovi, kao u studiju
    izv.ocena = { poeni: r.poeni, tacno: r.tacno, pokrivenost: r.pokrivenost, visak: r.visak, linija: ent.length,
      pogledi: Object.fromEntries(Object.entries(r.pogledi).map(([k, q]) => [k, q.tacno])), razlika: G.razlikaNaCrtezu(r) };
    // ose (F20): isti saveti kao u DXF predaji — npr. kratka osa kad student skrati osu (LENGTHEN/TRIM) u studiju
    const A = require('./acad');
    for (const s of A.savetOsa(izv.ocena.razlika, sve)) upozorenja.push('ose, savet: ' + s);
    if (izv.prijavljeno && izv.prijavljeno.poeni !== r.poeni) greske.push(`upisana ocena ${izv.prijavljeno.poeni} != ponovo izracunata ${r.poeni}`);
    // kote: ponovo ocenjene iz crtez.json (ne veruje se upisanim poenima kota)
    const ok = oceniKoteStudija([...sve, ...kote], m.vezba, m.indeks || '', staroSeme);
    izv.kote = ok;
    const upisano = izv.prijavljeno && izv.prijavljeno.kote;
    if (upisano && (!ok || upisano.poeni !== ok.poeni || upisano.kota !== ok.kota)) greske.push(`upisane kote ${upisano.poeni} poena (${upisano.kota} kota) != ponovo izracunato ${ok ? ok.poeni + ' poena (' + ok.kota + ' kota)' : 'bez ocene kota'}`);
    if (!upisano && ok && kote.length) greske.push('crtez ima kote, a manifest nema ocenu kota');
    if (ok) upozorenja.push(`kote: ${ok.poeni} poena (${ok.kota} kota)` + (ok.greske.length ? '; ' + ok.greske.join('; ') : ''));
    if (ok && ok.preporuke.length) upozorenja.push('kote, preporuka: ' + ok.preporuke.join('; '));
    // kote u DXF-u (od 04.12.2026): iste tacke, vrsta, ugao i tekst kao u crtez.json, i ista ocena kota iz DXF-a;
    // predaja pre toga ima kote samo u crtez.json, pa je DXF bez kota samo upozorenje
    if (koteDxf && koteDxf.length) {
      for (const g of razlikaKota(kote, koteDxf)) greske.push(g);
      const od = oceniKoteStudija([...sve, ...koteDxf], m.vezba, m.indeks || '', staroSeme);
      if (ok && od && (od.poeni !== ok.poeni || od.kota !== ok.kota)) greske.push(`kote iz crtez.dxf ${od.poeni} poena (${od.kota} kota) != iz crtez.json ${ok.poeni} poena (${ok.kota} kota)`);
    } else if (kote.length) upozorenja.push(`crtez.dxf ne nosi kote (predaja pre 04.12.2026): ${kote.length} kota je samo u crtez.json`);
    izv.koteDxf = koteDxf ? koteDxf.length : null;
  }
  izv.dnevnik = statistikaDnevnika(pk.delovi['dnevnik.jsonl'] || '', P.kljucIndeksa(m.indeks || ''), m.vezba, greske, upozorenja);
  izv.ispravan = greske.length === 0;
  return izv;
}

module.exports = { dxfCrteza, zaIzlaz, jeTekst, jeSrafura, razlozenaSrafura, MAKS_PRILOG, PRILOZI, proveriPrilog, porukaVrste, formatPdfStrane, upozorenjePapira, pregledPriloga, sastaviBezOcene, uBase64, izBase64, FORMAT, sha256, kanonski, sastavi, proveri, nedelja0Manifest, predatoIzEntiteta, ocekivanoZa, oceniKoteStudija, jeKota, NEDELJA_KOTA, utf8, zaglavljePaketa };
