'use strict';
/* cad-lab / predaja / dwg-student.js — F25: nativni studentski .dwg "iz AutoCAD Edu sale".
 *
 * F24 je dokazala .dwg koji NASTAJE iz naseg DXF-a (SAVEAS/DXFIN roundtrip). F25 ide dalje: .dwg koji
 * student PRAVI crtanjem u AutoCAD-u — geometrija ulazi preko _.LINE komandi (kao u Edu sali), list
 * je profesorov prazan sablon (blok ZAGLAVLJE sa ATTDEF poljima IME/INDEKS/VEZBA, kao .dwt), a
 * .dwg nastaje jedino SAVEAS "2018". Taj .dwg ide kroz istu .dwg putanju predaje (predaja/dwg.js:
 * accoreconsole OPEN+DXFOUT, pa proveriDxf) i mora imati istu ocenu kao .cadpack/.dxf predaja.
 *
 * F27: isto za vezbe sa krugovima i lukovima (valjci/rupe V13-V15, zaobljeni uglovi V16) — geometrija
 * ulazi kao _.CIRCLE / _.ARC "_C" (centar + start/kraj tacka iz uglova a,b) uz iste slojeve, a
 * nevidljive ivice (V03) kao _.LINE na sloju NEVIDLJIVE. Ose valjaka (pogled.ose) se crtaju kao
 * _.LINE na sloju OSE (šablon ima CENTER linetype) — ocenjivač ih za vezbe sa valjcima ocenjuje.
 *
 * Pokretanje pravog AutoCAD-a ide preko accoreconsole-a (isto kao F24); pokreni se moze zameniti
 * u testovima, pa testovi ne zavise od tela.
 */
const fs = require('fs'), path = require('path'), cp = require('child_process');
const DXF = require('../core/dxf');
const P = require('../katalog/projekcije');
const { VEZBE } = require('../katalog/vezbe');
const C = require('./cadpack');
const DWG = require('./dwg');

const w = (p) => String(p).replace(/\\/g, '/');

/** Slojevi profesorovog praznog lista (isto kao predaja/cadpack.js SLOJEVI). */
const SLOJEVI_LIST = {
  '0': { name: '0', color: 7, linetype: 'CONTINUOUS', lineweight: 25 },
  VIDLJIVE: { name: 'VIDLJIVE', color: 7, linetype: 'CONTINUOUS', lineweight: 50 },
  NEVIDLJIVE: { name: 'NEVIDLJIVE', color: 8, linetype: 'CONTINUOUS', lineweight: 25 },
  OSE: { name: 'OSE', color: 1, linetype: 'CENTER', lineweight: 18 },
  KOTE: { name: 'KOTE', color: 3, linetype: 'CONTINUOUS', lineweight: 18 },
};

/**
 * Cela geometrija tacnog resenja vezbe u koordinatama lista (metoda E, pocetak u donjem levom uglu
 * nacrta): linijski segmenti, pune kruznice (krugovi), lukovi sa uglovima a,b u radijanima (CCW) i
 * osne linije valjaka (ose, sloj OSE). F25 je pokrivala samo linije; F27 dodaje krugove/lukove
 * (valjci i rupe V13-V15, zaobljeni uglovi V16), nevidljive ivice (V03, sloj NEVIDLJIVE) i ose.
 * @returns {{segmenti:{layer:string,p1:{x,y},p2:{x,y}}[], krugovi:{layer,cx,cy,r}[], lukovi:{layer,cx,cy,r,a,b}[], ose:{layer:'OSE',p1:{x,y},p2:{x,y}}[]}}
 */
function geometrijaZaVezbu(vezbaId, indeks) {
  const v = VEZBE.find((x) => x.id === vezbaId);
  if (!v) throw new Error('dwg-student: nepoznata vezba ' + vezbaId);
  const T = P.triProjekcije(P.teloZa(v, P.parametriZa(v, indeks)));
  const sloj = { vidljive: 'VIDLJIVE', nevidljive: 'NEVIDLJIVE' };
  const segmenti = [], krugovi = [], lukovi = [], ose = [];
  for (const p of ['nacrt', 'tlocrt', 'bokocrt']) {
    const o = T.raspored[p];
    const pg = T.pogledi[p];
    for (const tip of ['vidljive', 'nevidljive']) for (const s of pg[tip] || []) {
      segmenti.push({ layer: sloj[tip], p1: { x: s.x1 + o.x, y: s.y1 + o.y }, p2: { x: s.x2 + o.x, y: s.y2 + o.y } });
    }
    for (const tip of ['vidljive', 'nevidljive']) for (const l of (pg.lukovi && pg.lukovi[tip]) || []) {
      if (l.a === undefined) krugovi.push({ layer: sloj[tip], cx: l.cx + o.x, cy: l.cy + o.y, r: l.r });
      else lukovi.push({ layer: sloj[tip], cx: l.cx + o.x, cy: l.cy + o.y, r: l.r, a: l.a, b: l.b });
    }
    for (const s of pg.ose || []) {
      ose.push({ layer: 'OSE', p1: { x: s.x1 + o.x, y: s.y1 + o.y }, p2: { x: s.x2 + o.x, y: s.y2 + o.y } });
    }
  }
  return { segmenti, krugovi, lukovi, ose };
}

/** F25 kompatibilnost: samo linijski segmenti tacnog resenja. */
function segmentiZaVezbu(vezbaId, indeks) {
  return geometrijaZaVezbu(vezbaId, indeks).segmenti;
}

/**
 * Profesorov prazan list kao DXF (ekvivalent .dwt sablona u Edu sali): bez geometrije, sa svim
 * slojevima i blokom ZAGLAVLJE (INSERT + ATTRIB polja IME/INDEKS/VEZBA). Student otvara ovaj
 * list u AutoCAD-u, crta preko njega i cuva kao .dwg.
 */
function prazanListDxf(vezbaId, indeks, ime) {
  return DXF.entitiesToDxf({
    entities: [],
    layers: SLOJEVI_LIST,
    zaglavlje: C.zaglavljePaketa(indeks, vezbaId, ime || ''),
  });
}

const fmt = (n) => String(Math.round(n * 10000) / 10000);
const tacka = (p) => fmt(p.x) + ',' + fmt(p.y);

/**
 * .scr skripta kojom "student" crta u AutoCAD-u: OPEN prazan list, po sloju CLAYER + _.LINE za
 * svaki segment tacnog resenja, upis IME u ATTRIB bloka ZAGLAVLJE (isti entmod kao F22 — ono sto
 * EATTEDIT dijalog radi nad izabranim blokom), SAVEAS 2018, QUIT. Cista funkcija (testabilna).
 */
function skriptaZaStudentskiDwg(o) {
  const seg = o.segmenti || [];
  const krugovi = o.krugovi || [];
  const lukovi = o.lukovi || [];
  const ose = o.ose || [];
  const L = [];
  L.push('(setvar "CMDECHO" 0) (setvar "FILEDIA" 0) (setvar "ATTDIA" 0) (setvar "OSMODE" 0)');
  L.push('(defun rez (s) (princ (strcat "\\nREZ " s)) (princ))');
  // isto upisivanje koje EATTEDIT dijalog radi nad izabranim blokom (F22): entmod nad grupom 1 ATTRIB + entupd
  L.push('(defun upis-ime (nova / ss i e en d)');
  L.push('  (setq ss (ssget "_X" (quote ((0 . "INSERT") (2 . "ZAGLAVLJE")))))');
  L.push('  (if (not ss) (rez "upis-ime: NEMA INSERT ZAGLAVLJE"))');
  L.push('  (setq i 0)');
  L.push('  (while (and ss (< i (sslength ss)))');
  L.push('    (setq e (ssname ss i) en (entnext e))');
  L.push('    (while (and en (= "ATTRIB" (cdr (assoc 0 (setq d (entget en))))))');
  L.push('      (if (= (cdr (assoc 2 d)) "IME")');
  L.push('        (progn');
  L.push('          (entmod (subst (cons 1 nova) (assoc 1 d) d))');
  L.push('          (entupd e)');
  L.push('          (rez (strcat "IME upisano: [" nova "]"))))');
  L.push('      (setq en (entnext en)))');
  L.push('    (setq i (1+ i))))');
  L.push('(command "_.OPEN" "' + w(o.listDxf) + '")');
  L.push('(rez (strcat "otvoren list " "' + w(o.listDxf) + '"))');
  let tekuci = null;
  for (const s of seg) {
    if (s.layer !== tekuci) { tekuci = s.layer; L.push('(setvar "CLAYER" "' + s.layer + '")'); }
    L.push('(command "_.LINE" "' + tacka(s.p1) + '" "' + tacka(s.p2) + '" "")');
  }
  // F27: pune kruznice (valjci/rupe) — _.CIRCLE centar, poluprecnik
  for (const k of krugovi) {
    if (k.layer !== tekuci) { tekuci = k.layer; L.push('(setvar "CLAYER" "' + k.layer + '")'); }
    L.push('(command "_.CIRCLE" "' + fmt(k.cx) + ',' + fmt(k.cy) + '" "' + fmt(k.r) + '")');
  }
  // F27: lukovi (zaobljeni uglovi) — _.ARC "_C" centar, start tacka (ugao a), kraj tacka (ugao b), CCW kao u katalogu
  for (const l of lukovi) {
    if (l.layer !== tekuci) { tekuci = l.layer; L.push('(setvar "CLAYER" "' + l.layer + '")'); }
    const sa = { x: l.cx + l.r * Math.cos(l.a), y: l.cy + l.r * Math.sin(l.a) };
    const sb = { x: l.cx + l.r * Math.cos(l.b), y: l.cy + l.r * Math.sin(l.b) };
    L.push('(command "_.ARC" "_C" "' + fmt(l.cx) + ',' + fmt(l.cy) + '" "' + tacka(sa) + '" "' + tacka(sb) + '")');
  }
  // osne linije valjaka: _.LINE na sloju OSE (šablon ima CENTER linetype)
  for (const s of ose) {
    if (s.layer !== tekuci) { tekuci = s.layer; L.push('(setvar "CLAYER" "' + s.layer + '")'); }
    L.push('(command "_.LINE" "' + tacka(s.p1) + '" "' + tacka(s.p2) + '" "")');
  }
  L.push('(rez (strcat "nacrtano linija: " (itoa ' + (seg.length + ose.length) + ') ", krugova: " (itoa ' + krugovi.length + ') ", lukova: " (itoa ' + lukovi.length + ') ", osa: " (itoa ' + ose.length + ')))');
  if (o.ime) L.push('(upis-ime "' + String(o.ime).replace(/"/g, "'") + '")');
  L.push('(command "_.SAVEAS" "2018" "' + w(o.dwgIzlaz) + '")');
  L.push('(rez (strcat "sacuvan dwg " "' + w(o.dwgIzlaz) + '"))');
  L.push('_.QUIT _Y');
  L.push('');
  return L.join('\n');
}

/** Podrazumevani pokretac accoreconsole-a (isti princip kao predaja/dwg.js: spawnSync, /isolate sa userData folderom). */
function podrazumevaniPokreni(cmd, args, env, timeout) {
  const r = cp.spawnSync(cmd, args, { env: { ...process.env, ...env }, timeout: timeout || 300000, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' });
  if (r.error) throw r.error;
  return String(r.stdout || '') + String(r.stderr || '');
}

/**
 * Pravi nativni studentski .dwg za vezbu: pise prazan list + .scr u radni folder, pokrece
 * accoreconsole (pravi AutoCAD), vraca putanju do .dwg. Baca gresku kad .dwg nije nastao.
 * @param {{vezba:string, indeks:string, ime?:string, izlaz:string, radniFolder?:string,
 *   accoreconsole?:string, pokreni?:Function, timeout?:number}} o
 */
function napraviStudentskiDwg(o) {
  const v = VEZBE.find((x) => x.id === o.vezba);
  if (!v) throw new Error('dwg-student: nepoznata vezba ' + o.vezba);
  const indeks = String(o.indeks || '').trim();
  if (!indeks) throw new Error('dwg-student: nema indeksa');
  const izlaz = path.resolve(o.izlaz);
  const radni = path.resolve(o.radniFolder || path.join(path.dirname(izlaz), 'radni'));
  fs.mkdirSync(radni, { recursive: true });
  const geom = geometrijaZaVezbu(o.vezba, indeks);
  const listPutanja = path.join(radni, v.id + '_' + P.kljucIndeksa(indeks).replace(/[^\w-]+/g, '_') + '_prazan-list.dxf');
  const dwgIme = path.basename(izlaz);
  const scrPutanja = path.join(radni, dwgIme + '.student.scr');
  fs.writeFileSync(listPutanja, prazanListDxf(o.vezba, indeks, o.ime || ''));
  fs.writeFileSync(scrPutanja, skriptaZaStudentskiDwg({ listDxf: listPutanja, dwgIzlaz: izlaz, segmenti: geom.segmenti, krugovi: geom.krugovi, lukovi: geom.lukovi, ose: geom.ose, ime: o.ime }));
  const accore = o.accoreconsole !== undefined ? o.accoreconsole : DWG.nadjiAccoreconsole();
  if (!accore || !fs.existsSync(accore)) throw new Error('accoreconsole nije nadjen — studentski .dwg se pravi pravim AutoCAD-om');
  const pokreni = o.pokreni || podrazumevaniPokreni;
  const log = pokreni(accore, ['/s', w(scrPutanja), '/l', 'en-US', '/isolate', 'svemir-dwg-student', w(path.join(radni, 'acad-user'))], { MSYS2_ARG_CONV_EXCL: '*' }, o.timeout);
  if (!fs.existsSync(izlaz) || fs.statSync(izlaz).size < 100) {
    throw new Error('AutoCAD nije napravio .dwg ' + izlaz + '\n--- log ---\n' + String(log).slice(-2000));
  }
  return { dwgPutanja: izlaz, scrPutanja, listPutanja, log: String(log), segmenti: geom.segmenti, krugovi: geom.krugovi, lukovi: geom.lukovi, ose: geom.ose, vezba: o.vezba, indeks };
}

module.exports = { SLOJEVI_LIST, segmentiZaVezbu, geometrijaZaVezbu, prazanListDxf, skriptaZaStudentskiDwg, napraviStudentskiDwg, podrazumevaniPokreni };
