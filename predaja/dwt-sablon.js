'use strict';
/* cad-lab / predaja / dwt-sablon.js — F30: .dwt sablon prave sale (headless deo, accoreconsole).
 *
 * Profesor pripremi jedan .dwt sablon sale (blok ZAGLAVLJE sa ATTDEF poljima, slojevi, CENTEREXE 3,5,
 * LOGFILEON 1 — videti 06_PLAN §4 "prepisivanje, tri sloja odbrane"). Student radi QNEW iz tog sablona
 * u punom AutoCAD-u; FINGERPRINTGUID sablona tada ulazi u .dwg (dokaz F28b — samo na telu sa ekranom).
 *
 * Ovaj modul radi i bez ekrana (accoreconsole, isti motor kao F24-F29): napravi .dwt iz baznog .dwg
 * (OPEN + setvar + SAVEAS "2018" privremeni .dwg, pa Node kopira .dwg u .dwt — .dwt je isti fajl
 * format kao .dwg, ekstenzija bira tip "Drawing Template"; dokaz: SAVEAS direktno na .dwt u
 * accoreconsole ceka dijalog i umire na ETIMEDOUT, zato se .dwt pravi kopiranjem),
 * napravi novi .dwg iz sablona (OPEN .dwt + SAVEAS "2018" .dwg) i uporedi poreklo (TDCREATE /
 * FINGERPRINTGUID / LOGFILEON) sablona i novog .dwg uporedo, preko predaja/dwg.js proveriPorekloDwg.
 *
 * Poznata granica (dokaz F28a): accoreconsole core NE kopira FINGERPRINTGUID iz .dwt u novi .dwg
 * (cita se kao nil) — zato uporediPoreklo prijavljuje istoFingerprint=null kad je FP nil, a pravi
 * dokaz istog otiska ostaje F28b na telu sa ekranom (3esign). TDCREATE se cita tacno i ovde.
 *
 * pokreni se moze zameniti u testovima (ne zove pravi AutoCAD). Kad accoreconsole nije dostupan ili
 * fajl nije napravljen — jasna greska, bez tihog preskakanja (kao dwg.js / dwg-student.js).
 */
const fs = require('fs'), path = require('path'), cp = require('child_process');

const DWG = require('./dwg');

const w = (p) => String(p).replace(/\\/g, '/');

/** Podrazumevane sistemske promenljive koje sablon sale nosi: F18 (CENTEREXE 3,5 iz acad.dwt) i
 *  plan §4 (studenti ukljucuju LOGFILEON — uz .dwg predaju ide i .log kao dokaz rada). */
const PODRAZUMEVANE_VAR = { CENTEREXE: '3.5', LOGFILEON: '1' };

/**
 * .scr skripta za izradu .dwt sablona iz baznog .dwg: OPEN baza, setvar po varPostavke,
 * SAVEAS "2018" na privremeni .dwg (direktno na .dwt accoreconsole ceka dijalog — ETIMEDOUT dokaz),
 * QUIT. Node zatim kopira privremeni .dwg na .dwt izlaz (isti format, ekstenzija bira template tip).
 * Cista funkcija (testabilna).
 */
function skriptaZaDwt(bazaDwg, privremeniDwg, varPostavke) {
  varPostavke = Object.assign({}, PODRAZUMEVANE_VAR, varPostavke || {});
  const L = [];
  L.push('(setvar "CMDECHO" 0) (setvar "FILEDIA" 0) (setvar "ATTDIA" 0) (setvar "OSMODE" 0)');
  L.push('(defun rez (s) (princ (strcat "\\nREZ " s)) (princ))');
  L.push('(command "_.OPEN" "' + w(bazaDwg) + '")');
  L.push('(rez (strcat "otvorena baza " "' + w(bazaDwg) + '"))');
  for (const ime of Object.keys(varPostavke)) {
    const vrednost = String(varPostavke[ime]);
    L.push('(setvar "' + ime + '" ' + vrednost + ')');
    L.push('(rez (strcat "setvar ' + ime + '=" ' + vrednost + '))');
  }
  L.push('(command "_.SAVEAS" "2018" "' + w(privremeniDwg) + '")');
  L.push('(rez (strcat "sacuvan privremeni dwg " "' + w(privremeniDwg) + '"))');
  L.push('_.QUIT _Y');
  L.push('');
  return L.join('\n');
}

/**
 * .scr skripta za novi .dwg iz sablona: OPEN .dwt (kao QNEW iz sablona), SAVEAS "2018" .dwg, QUIT.
 * Cista funkcija (testabilna).
 */
function skriptaZaNoviIzSablona(dwtPutanja, noviDwg) {
  const L = [];
  L.push('(setvar "CMDECHO" 0) (setvar "FILEDIA" 0) (setvar "ATTDIA" 0) (setvar "OSMODE" 0)');
  L.push('(defun rez (s) (princ (strcat "\\nREZ " s)) (princ))');
  L.push('(command "_.OPEN" "' + w(dwtPutanja) + '")');
  L.push('(rez (strcat "otvoren sablon " "' + w(dwtPutanja) + '"))');
  L.push('(command "_.SAVEAS" "2018" "' + w(noviDwg) + '")');
  L.push('(rez (strcat "sacuvan novi dwg " "' + w(noviDwg) + '"))');
  L.push('_.QUIT _Y');
  L.push('');
  return L.join('\n');
}

/** Podrazumevani pokretac accoreconsole-a (isti princip kao dwg.js / dwg-student.js: spawnSync,
 *  /isolate sa userData folderom, jedinstveno ime izolacije po pozivu — pid). */
function podrazumevaniPokreni(cmd, args, env, timeout) {
  const r = cp.spawnSync(cmd, args, { env: { ...process.env, ...env }, timeout: timeout || 300000, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' });
  if (r.error) throw r.error;
  return String(r.stdout || '') + String(r.stderr || '');
}

/** Pokreni accoreconsole nad .scr fajlom; vrati log. Baca kad accoreconsole nije nadjen. */
function pokreniSkriptu(scrPutanja, radni, o) {
  const accore = o.accoreconsole !== undefined ? o.accoreconsole : DWG.nadjiAccoreconsole();
  if (!accore || !fs.existsSync(accore)) throw new Error('accoreconsole nije nadjen (C:/Program Files/Autodesk/AutoCAD */accoreconsole.exe ili env CADLAB_ACCORECONSOLE) — .dwt sablon se pravi pravim AutoCAD-om');
  const pokreni = o.pokreni || podrazumevaniPokreni;
  return String(pokreni(accore, ['/s', w(scrPutanja), '/l', 'en-US', '/isolate', 'svemir-dwt-' + process.pid, w(path.join(radni, 'acad-user'))], { MSYS2_ARG_CONV_EXCL: '*' }, o.timeout));
}

/**
 * Pravi .dwt sablon sale iz baznog .dwg preko accoreconsole-a.
 * @param {{baza:string, izlaz:string, radniFolder?:string, varPostavke?:object,
 *   accoreconsole?:string, pokreni?:Function, timeout?:number}} o
 * @returns {{dwtPutanja:string, scrPutanja:string, log:string, varPostavke:object}}
 *   baca kad .dwt nije napravljen (bez tihog preskakanja)
 */
function napraviDwtSablon(o) {
  const baza = path.resolve(o.baza);
  const izlaz = path.resolve(o.izlaz);
  if (!fs.existsSync(baza)) throw new Error('dwt-sablon: nema baznog fajla ' + baza);
  const radni = path.resolve(o.radniFolder || path.join(path.dirname(izlaz), 'radni'));
  fs.mkdirSync(radni, { recursive: true });
  const varPostavke = Object.assign({}, PODRAZUMEVANE_VAR, o.varPostavke || {});
  const privremeni = path.join(radni, path.basename(izlaz).replace(/\.dwt$/i, '') + '.privremeni.dwg');
  const scrPutanja = path.join(radni, path.basename(izlaz) + '.dwt.scr');
  fs.writeFileSync(scrPutanja, skriptaZaDwt(baza, privremeni, varPostavke));
  const log = pokreniSkriptu(scrPutanja, radni, o);
  if (!fs.existsSync(privremeni) || fs.statSync(privremeni).size < 100) {
    throw new Error('AutoCAD nije napravio privremeni .dwg za sablon ' + privremeni + '\n--- log ---\n' + log.slice(-2000));
  }
  // .dwt je isti fajl format kao .dwg — ekstenzija bira "Drawing Template"; kopiramo umesto SAVEAS na .dwt
  fs.copyFileSync(privremeni, izlaz);
  return { dwtPutanja: izlaz, scrPutanja, log, varPostavke, privremeniDwg: privremeni };
}

/**
 * Pravi novi .dwg iz .dwt sablona (OPEN .dwt + SAVEAS 2018) — headless verzija QNEW iz sablona.
 * @param {{sablon:string, izlaz:string, radniFolder?:string, accoreconsole?:string, pokreni?:Function, timeout?:number}} o
 * @returns {{dwgPutanja:string, scrPutanja:string, log:string}}
 */
function napraviDwgIzSablona(o) {
  const sablon = path.resolve(o.sablon);
  const izlaz = path.resolve(o.izlaz);
  if (!fs.existsSync(sablon)) throw new Error('dwt-sablon: nema sablona ' + sablon);
  const radni = path.resolve(o.radniFolder || path.join(path.dirname(izlaz), 'radni'));
  fs.mkdirSync(radni, { recursive: true });
  const scrPutanja = path.join(radni, path.basename(izlaz) + '.iz-sablona.scr');
  fs.writeFileSync(scrPutanja, skriptaZaNoviIzSablona(sablon, izlaz));
  const log = pokreniSkriptu(scrPutanja, radni, o);
  if (!fs.existsSync(izlaz) || fs.statSync(izlaz).size < 100) {
    throw new Error('AutoCAD nije napravio .dwg iz sablona ' + izlaz + '\n--- log ---\n' + log.slice(-2000));
  }
  return { dwgPutanja: izlaz, scrPutanja, log };
}

/**
 * F30: poreklo sablona i novog .dwg UPOREDO (TDCREATE/FINGERPRINTGUID/LOGFILEON preko
 * proveriPorekloDwg). Nikad ne baca — kad citanje ne uspe, greske idu u polje, kao F28/F29.
 * istoFingerprint: true/false kad su oba FP citljiva, null kad je ijedan nil (headless granica F28a).
 */
function uporediPoreklo(sablonPutanja, noviPutanja, opcije = {}) {
  const cita = (p) => {
    const r = DWG.proveriPorekloDwg(p, opcije);
    return { putanja: p, tdcreate: r.tdcreate, datum: DWG.tdcreateDatum(r.tdcreate), fingerprint: r.fingerprint, logfileon: r.logfileon, opis: DWG.opisPorekla(r), greske: r.greske };
  };
  const sablon = cita(sablonPutanja);
  const novi = cita(noviPutanja);
  // AutoCAD getvar stampa nepostojecu vrednost kao string "nil" (dokaz F28a) — tretirati kao null
  const norm = (v) => (v == null || v === 'nil' || v === '') ? null : v;
  const fpS = norm(sablon.fingerprint), fpN = norm(novi.fingerprint);
  const istoFP = (fpS == null || fpN == null) ? null : (fpS === fpN);
  const napomena = istoFP === null
    ? 'FINGERPRINTGUID je nil bar u jednom fajlu — accoreconsole core ne kopira fingerprint iz .dwt (F28a); pravi dokaz istog otiska je F28b na telu sa ekranom'
    : (istoFP ? 'isti FINGERPRINTGUID — novi .dwg vodi poreklo iz sablona sale' : 'razliciti FINGERPRINTGUID — novi .dwg nije iz ovog sablona');
  return { sablon, novi, istoFingerprint: istoFP, napomena };
}

module.exports = { PODRAZUMEVANE_VAR, skriptaZaDwt, skriptaZaNoviIzSablona, podrazumevaniPokreni, napraviDwtSablon, napraviDwgIzSablona, uporediPoreklo };
