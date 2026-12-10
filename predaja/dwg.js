'use strict';
/* cad-lab / predaja / dwg.js — F24: DWG uvoz pored DXF u predaji.
 *
 * .dwg je binarni format i ODA konvertor nije instaliran, pa se .dwg ne cita direktno nego se
 * konvertuje u DXF pravim AutoCAD-om (accoreconsole — isti motor kao pun prozor; na ovom telu GUI
 * acad.exe nema ekrana, kao u F22): _.OPEN dwg + _.DXFOUT dxf (2018). Rezultujuci DXF ide kroz isti
 * proveriDxf kao DXF predaja (predaja/acad.js), pa je ocena DWG predaje ista kao ocena DXF predaje.
 *
 * Ako accoreconsole nije dostupan na telu, prijavljuje se jasna greska (nema tihog preskakanja):
 * DWG uvoz zahteva instaliran AutoCAD na masini koja proverava.
 *
 * Konverzija je skupa (start AutoCAD-a), pa se privremeni DXF pise u radni folder (podrazumevano
 * <cwd>/artifacts/dwg); pozivalac moze zadati svoj --dwg-radni (npr. sesijski folder).
 */
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const A = require('./acad');

const w = (p) => String(p).replace(/\\/g, '/');

const BRAVA_ACCORECONSOLE = path.join(os.tmpdir(), 'cadlab-accoreconsole.lock');
const PAUZA_NIZ = new Int32Array(new SharedArrayBuffer(4));
const pauzaMs = (ms) => { if (ms > 0) Atomics.wait(PAUZA_NIZ, 0, 0, ms); };

function pidZiv(pid) {
  const n = Number(pid);
  if (!Number.isSafeInteger(n) || n <= 0) return false;
  try { process.kill(n, 0); return true; }
  catch (e) { return e && e.code === 'EPERM'; }
}

/**
 * Gasi celo procesno podstablo zadatog PID-a na Windowsu:
 *  1) taskkill /F /T /PID <pid> — ako je koren (accoreconsole.exe) jos ziv;
 *  2) ciscenje sirocadi sa ParentProcessId=<pid> (npr. senddmp.exe CER dijalog koji prezivi
 *     pad ili ETIMEDOUT kad spawnSync vec ubije samo direktnog potomka).
 */
function ugasiPodstablo(pid, opcije = {}) {
  const n = Number(pid);
  if (!Number.isSafeInteger(n) || n <= 0) return;
  const plat = opcije.platform || process.platform;
  const izvrsi = opcije.izvrsi || ((cmd, args, opts) => cp.spawnSync(cmd, args, opts));
  if (plat === 'win32') {
    try { izvrsi('taskkill', ['/F', '/T', '/PID', String(n)], { windowsHide: true, timeout: 10000, stdio: 'ignore' }); } catch (_) {}
    try {
      izvrsi('powershell', ['-NoProfile', '-Command',
        'Get-CimInstance Win32_Process -Filter "ParentProcessId=' + n + '" -ErrorAction SilentlyContinue | ForEach-Object { taskkill /F /T /PID $_.ProcessId 2>$null | Out-Null }'],
        { windowsHide: true, timeout: 10000, stdio: 'ignore' });
    } catch (_) {}
    return;
  }
  try { process.kill(n, 'SIGKILL'); } catch (_) {}
}

/**
 * Medjuprocesna brava: na masini sme da radi najvise JEDAN accoreconsole.exe istovremeno.
 * Paralelni testovi (node --test f45/f48/f49) i alati cekaju red umesto da otvore 3 AutoCAD-a
 * odjednom (~14 GB virtuelne memorije -> OOM na 8 GB RAM). Mrtav PID u bravi se oslobadja sam.
 */
function saBravomAccoreconsole(fn, opcije = {}) {
  const brava = opcije.brava || BRAVA_ACCORECONSOLE;
  const cekanjeMs = opcije.cekanjeMs !== undefined ? opcije.cekanjeMs : 10 * 60 * 1000;
  const korakMs = opcije.korakMs !== undefined ? opcije.korakMs : 150;
  const maxStarostMs = opcije.maxStarostMs !== undefined ? opcije.maxStarostMs : 15 * 60 * 1000;
  const proveriZiv = opcije.pidZiv || pidZiv;
  const pocetak = Date.now();
  let zakljucao = false;
  fs.mkdirSync(path.dirname(brava), { recursive: true });
  while (!zakljucao) {
    try {
      const fd = fs.openSync(brava, 'wx');
      try { fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, at: Date.now() })); } finally { fs.closeSync(fd); }
      zakljucao = true;
      break;
    } catch (e) {
      if (!e || e.code !== 'EEXIST') throw e;
      let ukloni = false;
      try {
        const tekst = fs.readFileSync(brava, 'utf8');
        const info = JSON.parse(tekst);
        const starost = Date.now() - Number(info && info.at || 0);
        if (!proveriZiv(info && info.pid) || starost > maxStarostMs) ukloni = true;
      } catch (_) {
        try { if (Date.now() - fs.statSync(brava).mtimeMs > 5000) ukloni = true; } catch (__) { ukloni = true; }
      }
      if (ukloni) {
        try { fs.unlinkSync(brava); } catch (_) {}
        continue;
      }
      if (Date.now() - pocetak >= cekanjeMs) {
        throw new Error('accoreconsole brava zauzeta preko ' + Math.round(cekanjeMs / 1000) + ' s (' + brava + ')');
      }
      pauzaMs(korakMs);
    }
  }
  try {
    return fn();
  } finally {
    try {
      const info = JSON.parse(fs.readFileSync(brava, 'utf8'));
      if (info && Number(info.pid) === process.pid) fs.unlinkSync(brava);
    } catch (_) {}
  }
}

/**
 * Kapija pre svakog accoreconsole.exe (2026-12-10). Brava iznad drzi najvise jednu instancu, ali
 * 08. i 09.12. telo (8 GB RAM) se dva puta zamrzlo nocu: Windows je prijavio iscrpljen commit
 * (Resource-Exhaustion-Detector 2004) dok su 2-3 accoreconsole drzala po 4-7 GB, a pale su nocne
 * zetve sesija i BEOPS pakovanje. Zato:
 *  - nocni prozor 01-05 h po lokalnom vremenu tela: ne pokrece se (zetva 02:10, pakovanje 04:10);
 *    izricito odobrenje: CADLAB_ACCORE_NOC=1;
 *  - slobodan commit (Win32_OperatingSystem.FreeVirtualMemory) mora biti bar MIN_COMMIT_MB
 *    (jedna instanca do ~7 GB + 1 GB rezerve); prag: CADLAB_ACCORE_MIN_COMMIT_MB.
 * Neizmerena memorija (nije Windows ili CIM ne odgovori) ne zabranjuje: brava i dalje drzi 1 instancu.
 */
const NOC_OD_H = 1;
const NOC_DO_H = 5;
const MIN_COMMIT_MB = 8192;

function slobodnaMemorijaMB(opcije = {}) {
  const plat = opcije.platform || process.platform;
  if (plat !== 'win32') return null;
  const izvrsi = opcije.izvrsi || ((cmd, args, opts) => cp.spawnSync(cmd, args, opts));
  try {
    const r = izvrsi('powershell', ['-NoProfile', '-NonInteractive', '-Command',
      '$o = Get-CimInstance Win32_OperatingSystem; "$($o.FreeVirtualMemory) $($o.FreePhysicalMemory)"'],
      { windowsHide: true, timeout: 20000, encoding: 'utf8' });
    const [commitKB, fizickaKB] = String(r && r.stdout || '').trim().split(/\s+/).map(Number);
    if (!Number.isFinite(commitKB) || commitKB <= 0) return null;
    return { commitMB: Math.round(commitKB / 1024), fizickaMB: Number.isFinite(fizickaKB) ? Math.round(fizickaKB / 1024) : null };
  } catch (_) { return null; }
}

/** Razlog zabrane (string) ili false. Testovi sa pravim AutoCAD-om ga koriste kao razlog za skip. */
function razlogZabraneAccore(opcije = {}) {
  const env = opcije.env || process.env;
  const sada = opcije.sada || new Date();
  if (env.CADLAB_ACCORE_NOC !== '1') {
    const h = sada.getHours();
    if (h >= NOC_OD_H && h < NOC_DO_H) {
      return 'accoreconsole se ne pokrece u nocnom prozoru 0' + NOC_OD_H + '-0' + NOC_DO_H + ' h (sada ' + h + ' h; zetva i pakovanje tela); izricito: CADLAB_ACCORE_NOC=1';
    }
  }
  const minMB = Number(env.CADLAB_ACCORE_MIN_COMMIT_MB) > 0 ? Number(env.CADLAB_ACCORE_MIN_COMMIT_MB) : MIN_COMMIT_MB;
  const m = (opcije.memorija || slobodnaMemorijaMB)();
  if (m && Number.isFinite(m.commitMB) && m.commitMB < minMB) {
    return 'accoreconsole odbijen: slobodan commit ' + m.commitMB + ' MB < ' + minMB + ' MB (jedna instanca drzi do ~7 GB; telo se 08-09.12 zamrzlo na iscrpljenom commitu)';
  }
  return false;
}

function kapijaAccoreconsole(opcije = {}) {
  const razlog = razlogZabraneAccore(opcije);
  if (razlog) { const e = new Error(razlog); e.code = 'CADLAB_ACCORE_KAPIJA'; throw e; }
}

/**
 * Jedini bezbedan pokretac accoreconsole.exe u cad-lab-u:
 *  - serijski kroz saBravomAccoreconsole (najvise 1 instanca istovremeno);
 *  - posle brave, pre pokretanja: kapijaAccoreconsole (nocni prozor i slobodan commit);
 *  - pri timeoutu ili padu (r.error ili r.status !== 0) gasi celo procesno podstablo (ukljucujuci senddmp.exe).
 */
function pokreniAccoreconsole(cmd, args, opcije = {}) {
  const izvrsi = opcije.spawnSync || cp.spawnSync;
  const ugasi = opcije.ugasiPodstablo || ugasiPodstablo;
  const kapija = opcije.kapija || kapijaAccoreconsole;
  // kapija vidi isto okruzenje koje dobija proces (process.env + dodaci pozivaoca); ranije je videla samo
  // dodatke (npr. MSYS2_ARG_CONV_EXCL), pa CADLAB_ACCORE_NOC i CADLAB_ACCORE_MIN_COMMIT_MB pri pokretanju nisu vazili
  const env = { ...process.env, ...(opcije.env || {}) };
  return saBravomAccoreconsole(() => {
    kapija({ ...opcije, env });
    const spawnOpts = {
      env,
      timeout: opcije.timeout || 200000,
      maxBuffer: opcije.maxBuffer || 64 * 1024 * 1024,
      windowsHide: true,
    };
    if (opcije.encoding !== undefined) spawnOpts.encoding = opcije.encoding;
    if (opcije.cwd !== undefined) spawnOpts.cwd = opcije.cwd;
    const r = izvrsi(cmd, args, spawnOpts);
    if (r && r.pid && (r.error || r.status !== 0)) ugasi(r.pid);
    return r;
  }, opcije);
}

/** Putanja do accoreconsole.exe: env CADLAB_ACCORECONSOLE, pa pod "C:/Program Files/Autodesk" svaka
 *  "AutoCAD <verzija>" sa accoreconsole.exe (novije verzije prve). Testovi koriste parametar koren da ne
 *  zavise od ovog tela. Vraca null kad ga nema. */
function nadjiAccoreconsole(koren) {
  if (process.env.CADLAB_ACCORECONSOLE && fs.existsSync(process.env.CADLAB_ACCORECONSOLE)) return w(process.env.CADLAB_ACCORECONSOLE);
  const baza = koren ? path.join(koren, 'Autodesk') : 'C:/Program Files/Autodesk';
  let stavke = [];
  try { stavke = fs.readdirSync(baza).sort().reverse(); } catch (_) { return null; }
  for (const s of stavke) {
    const p = path.join(baza, s, 'accoreconsole.exe');
    if (fs.existsSync(p)) return w(p);
  }
  return null;
}

/** .scr skripta za konverziju: otvori DWG, DXFOUT 2018 (isto kao F22: "16" = preciznost), QUIT.
 *  Cista funkcija (testabilna bez AutoCAD-a). */
function skriptaZaKonverziju(dwgPutanja, dxfIzlaz) {
  return [
    '(setvar "CMDECHO" 0) (setvar "FILEDIA" 0) (setvar "ATTDIA" 0) (setvar "OSMODE" 0)',
    '(defun rez (s) (princ (strcat "\\nREZ " s)) (princ))',
    '(defun dwg2dxf (dwg dxf / ) (command "_.OPEN" dwg) (rez (strcat "otvoren " dwg)) (command "_.DXFOUT" dxf "16") (rez (strcat "dxfout " dxf)))',
    `(dwg2dxf "${w(dwgPutanja)}" "${w(dxfIzlaz)}")`,
    '_.QUIT _Y',
    '',
  ].join('\n');
}

/**
 * Konvertuje .dwg u DXF preko accoreconsole-a.
 * @param {string} dwgPutanja apsolutna putanja do .dwg
 * @param {string} radniFolder folder za privremeni .scr i .dxf
 * @param {{accoreconsole?:string, timeout?:number, pokreni?:(cmd:string,args:string[],env:object)=>string}} opcije
 *   pokreni se moze zameniti u testovima (ne zove pravi AutoCAD).
 * @returns {{dxf:string, dxfPutanja:string, scrPutanja:string, log:string}}
 */
function dwgDoDxf(dwgPutanja, radniFolder, opcije = {}) {
  const accore = opcije.accoreconsole !== undefined ? opcije.accoreconsole : nadjiAccoreconsole();
  if (!accore || !fs.existsSync(accore)) {
    throw new Error('accoreconsole nije nadjen (C:/Program Files/Autodesk/AutoCAD */accoreconsole.exe ili env CADLAB_ACCORECONSOLE) — .dwg se konvertuje pravim AutoCAD-om');
  }
  // F25: uvek apsolutne putanje — accoreconsole relativnu putanju .scr prijavljuje kao "Can't find file"
  radniFolder = path.resolve(radniFolder);
  dwgPutanja = path.resolve(dwgPutanja);
  fs.mkdirSync(radniFolder, { recursive: true });
  const ime = path.basename(dwgPutanja).replace(/\.dwg$/i, '');
  const dxfIzlaz = path.join(radniFolder, ime + '.dwg.dxf');
  const scrPutanja = path.join(radniFolder, ime + '.dwg.scr');
  fs.writeFileSync(scrPutanja, skriptaZaKonverziju(dwgPutanja, dxfIzlaz));
  // spawnSync kroz zajednicki pokretac: max 1 accoreconsole + gasenje podstabla pri timeoutu/padu;
  // uspeh se sudi po tome da li je DXF napravljen, ne po izlaznom kodu
  const pokreni = opcije.pokreni || ((cmd, args, env) => {
    const r = pokreniAccoreconsole(cmd, args, { env, timeout: opcije.timeout || 200000, encoding: 'utf8' });
    if (r.error) throw r.error;
    return String(r.stdout || '') + String(r.stderr || '');
  });
  // /isolate zahteva i userDataFolder (drugi argument) — bez njega accoreconsole stampa usage i izlazi 127
  // ime izolacije jedinstveno po pozivu (pid): zakljucan profil prethodnog ubijenog poziva ne blokira sledeci
  const log = pokreni(accore, ['/s', w(scrPutanja), '/l', 'en-US', '/isolate', 'svemir-dwg-' + process.pid, w(path.join(radniFolder, 'acad-user'))], { MSYS2_ARG_CONV_EXCL: '*' });
  if (!fs.existsSync(dxfIzlaz)) throw new Error('AutoCAD nije napravio DXF ' + dxfIzlaz + '\n--- log ---\n' + String(log).slice(-2000));
  return { dxf: fs.readFileSync(dxfIzlaz, 'utf8'), dxfPutanja: dxfIzlaz, scrPutanja, log: String(log) };
}

/**
 * Ocenjuje .dwg predaju: konvertuje u DXF (dwgDoDxf) pa proveriDxf (predaja/acad.js).
 * Vraca isti oblik rezultata kao A.proveriDxf, uz izvor='dwg' i upozorenje o konverziji.
 * Nikad ne baca — kad konverzija ne uspe, vraca neispravan rezultat sa greskom.
 */
function proveriDwg(dwgPutanja, opcije = {}) {
  const radniFolder = opcije.radniFolder || path.join(process.cwd(), 'artifacts', 'dwg');
  const prazan = { ispravan: false, greske: [], upozorenja: [], indeks: opcije.indeks || null, vezba: opcije.vezba || null,
    ocena: null, prijavljeno: null, dnevnik: null, izvor: 'dwg', raspored: null, ent: [] };
  try {
    const { dxf } = dwgDoDxf(dwgPutanja, radniFolder, opcije);
    const r = A.proveriDxf(dxf, { ime: path.basename(dwgPutanja), indeks: opcije.indeks, vezba: opcije.vezba });
    r.izvor = 'dwg';
    r.dwg = { putanja: dwgPutanja, konvertovano: true };
    r.upozorenja.push('DWG konvertovan u DXF preko AutoCAD accoreconsole (' + (opcije.accoreconsole || nadjiAccoreconsole() || '?') + '); ocena je iz konvertovanog DXF-a, bez dnevnika rada');
    return r;
  } catch (e) {
    prazan.greske.push('DWG uvoz nije uspeo: ' + e.message);
    return prazan;
  }
}

/** F28: .scr skripta koja cita sistemske promenljive iz .dwg (npr. FINGERPRINTGUID, LOGFILEON,
 *  TDCREATE iz .dwt sablona sale) i pise ih kao "IME=vrednost" redove u tekstualni fajl. */
function skriptaZaVar(dwgPutanja, varImena, txtIzlaz) {
  const L = [
    '(setvar "CMDECHO" 0) (setvar "FILEDIA" 0) (setvar "ATTDIA" 0) (setvar "OSMODE" 0)',
    `(command "_.OPEN" "${w(dwgPutanja)}")`,
    `(setq f (open "${w(txtIzlaz)}" "w"))`,
  ];
  for (const v of varImena) L.push(`(write-line (strcat "${v}=" (vl-princ-to-string (getvar "${v}"))) f)`);
  L.push('(close f)', '_.QUIT _Y', '');
  return L.join('\n');
}

/**
 * F28: cita sistemske promenljive iz .dwg preko accoreconsole-a (OPEN + getvar + write-line u txt).
 * @param {string} dwgPutanja apsolutna putanja do .dwg
 * @param {string[]} varImena npr. ['FINGERPRINTGUID','LOGFILEON','TDCREATE']
 * @param {{accoreconsole?:string, timeout?:number, radniFolder?:string, pokreni?:Function}} opcije
 * @returns {{var:{[ime:string]:string}, txtPutanja:string, scrPutanja:string, log:string}}
 *   baca kad AutoCAD nije napravio txt fajl (kao dwgDoDxf — bez tihog preskakanja)
 */
function citajVarDwg(dwgPutanja, varImena, opcije = {}) {
  const accore = opcije.accoreconsole !== undefined ? opcije.accoreconsole : nadjiAccoreconsole();
  if (!accore || !fs.existsSync(accore)) {
    throw new Error('accoreconsole nije nadjen (C:/Program Files/Autodesk/AutoCAD */accoreconsole.exe ili env CADLAB_ACCORECONSOLE) — sistemske varijable .dwg se citaju pravim AutoCAD-om');
  }
  const radniFolder = path.resolve(opcije.radniFolder || path.join(process.cwd(), 'artifacts', 'dwg'));
  dwgPutanja = path.resolve(dwgPutanja);
  fs.mkdirSync(radniFolder, { recursive: true });
  const ime = path.basename(dwgPutanja).replace(/\.dwg$/i, '');
  const txtIzlaz = path.join(radniFolder, ime + '.var.txt');
  const scrPutanja = path.join(radniFolder, ime + '.var.scr');
  fs.writeFileSync(scrPutanja, skriptaZaVar(dwgPutanja, varImena, txtIzlaz));
  const pokreni = opcije.pokreni || ((cmd, args, env) => {
    const r = pokreniAccoreconsole(cmd, args, { env, timeout: opcije.timeout || 200000, encoding: 'utf8' });
    if (r.error) throw r.error;
    return String(r.stdout || '') + String(r.stderr || '');
  });
  const log = pokreni(accore, ['/s', w(scrPutanja), '/l', 'en-US', '/isolate', 'svemir-dwg-' + process.pid, w(path.join(radniFolder, 'acad-user'))], { MSYS2_ARG_CONV_EXCL: '*' });
  if (!fs.existsSync(txtIzlaz)) throw new Error('AutoCAD nije napravio ' + txtIzlaz + '\n--- log ---\n' + String(log).slice(-2000));
  const var_ = {};
  for (const red of fs.readFileSync(txtIzlaz, 'utf8').split(/\r?\n/)) {
    const i = red.indexOf('=');
    if (i > 0) var_[red.slice(0, i)] = red.slice(i + 1);
  }
  return { var: var_, txtPutanja: txtIzlaz, scrPutanja, log: String(log) };
}

/**
 * F28: provera porekla studentskog .dwg — cita FINGERPRINTGUID / LOGFILEON / TDCREATE iz .dwt sablona
 * sale koji je usao u .dwg. Nikad ne baca: kad citanje ne uspe, vraca greske i null vrednosti.
 * @returns {{fingerprint:string|null, logfileon:string|null, tdcreate:string|null, greske:string[], izvor:'dwg'}}
 */
function proveriPorekloDwg(dwgPutanja, opcije = {}) {
  const prazan = { fingerprint: null, logfileon: null, tdcreate: null, greske: [], izvor: 'dwg' };
  try {
    const { var: v } = citajVarDwg(dwgPutanja, ['FINGERPRINTGUID', 'LOGFILEON', 'TDCREATE'], opcije);
    prazan.fingerprint = v.FINGERPRINTGUID || null;
    prazan.logfileon = v.LOGFILEON || null;
    prazan.tdcreate = v.TDCREATE || null;
    return prazan;
  } catch (e) {
    prazan.greske.push('citajVarDwg nije uspeo: ' + e.message);
    return prazan;
  }
}

/**
 * F29: TDCREATE (AutoCAD zulijanski dan, npr. 2.46138e+06) -> ISO datum (UTC) za izvestaj.
 * JD 2440587.5 = 1970-01-01T00:00:00Z. 'nil' / neispravno -> null.
 */
function tdcreateDatum(td) {
  const n = parseFloat(td);
  if (!Number.isFinite(n)) return null;
  const d = new Date((n - 2440587.5) * 86400000);
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/**
 * F29: kratak opis porekla za tabelu/HTML izvestaj:
 * "TD 2026-12-04 · FP {GUID} · LO 1", ili "nije provereno" kad citanje nije uspelo.
 */
function opisPorekla(p) {
  if (!p || (p.greske && p.greske.length)) return 'nije provereno';
  const td = tdcreateDatum(p.tdcreate);
  return 'TD ' + (td || p.tdcreate || 'nil') + ' · FP ' + (p.fingerprint || 'nil') + ' · LO ' + (p.logfileon || 'nil');
}

/**
 * F29: spaja proveriPorekloDwg u rezultat provere .dwg (izvestaj cadpack-proveri).
 * Poreklo je dokaz, ne ocena: kad citanje ne uspe, dodaje se samo upozorenje —
 * ispravnost i ocena paketa ostaju netaknute.
 */
function dodajPoreklo(rezultat, dwgPutanja, opcije = {}) {
  const p = proveriPorekloDwg(dwgPutanja, opcije);
  const r = Object.assign({}, rezultat, { poreklo: p });
  if (p.greske.length) r.upozorenja = [...(rezultat.upozorenja || []), 'poreklo .dwg nije provereno: ' + p.greske[0]];
  return r;
}

module.exports = { nadjiAccoreconsole, ugasiPodstablo, saBravomAccoreconsole, pokreniAccoreconsole, slobodnaMemorijaMB, razlogZabraneAccore, kapijaAccoreconsole, MIN_COMMIT_MB, skriptaZaKonverziju, dwgDoDxf, proveriDwg, skriptaZaVar, citajVarDwg, proveriPorekloDwg, tdcreateDatum, opisPorekla, dodajPoreklo };
