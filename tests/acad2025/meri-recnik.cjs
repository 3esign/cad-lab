'use strict';
// F52: dokazi za Recnik AutoCAD pojmova (studio/recnik.js) nad pravim AutoCAD-om 2025 (en-US).
// Upotreba: node tests/acad2025/meri-recnik.cjs <radni-folder>
//   - acad.cuix se raspakuje u <radni-folder>/cuix (tar), pa se traze natpisi i precice (AcceleratorRoot.cui)
//   - accoreconsole (acadiso.dwt, /l en-US, izolovan profil) izvrsava skriptu: komande (getcname), sistemske
//     promenljive (getvar), merenja u crtezu i upite komandne linije; izlaz ide u <radni-folder>/recnik.txt
//   - komande prozora (RIBBON, COMMANDLINE, PROPERTIES, UNITS) konzolno jezgro nema: za njih je dokaz makro u acad.cuix
//   - acad.pgp (skracenice) se cita sa putanje koju vrati (findfile "acad.pgp")
// Rezultat: tests/acad2025/recnik_2025.json — za svaki dokaz { ok, nadjeno }.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const root = path.join(__dirname, '..', '..');
const DWG = require(path.join(root, 'predaja', 'dwg.js'));
const RECNIK = require(path.join(root, 'studio', 'recnik.js'));
const CER = require('./cer.cjs');

const radni = process.argv[2];
if (!radni) { console.error('upotreba: node tests/acad2025/meri-recnik.cjs <radni-folder>'); process.exit(2); }
fs.mkdirSync(radni, { recursive: true });
const win = (p) => path.resolve(p).split('/').join(path.sep);
const PF = 'C:/Program Files/Autodesk/AutoCAD 2025';
const CUIX = PF + '/UserDataCache/en-US/Support/acad.cuix';
const sablon = path.join(process.env.LOCALAPPDATA || '', 'Autodesk/AutoCAD 2025/R25.0/enu/Template/acadiso.dwt');
const A4 = 'ISO full bleed A4 (297.00 x 210.00 MM)';

// ---------- acad.cuix ----------
const cuixDir = path.join(radni, 'cuix');
fs.mkdirSync(cuixDir, { recursive: true });
cp.execFileSync(path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'tar.exe'), ['-xf', win(CUIX), '-C', win(cuixDir)]);
const cui = Object.fromEntries(fs.readdirSync(cuixDir).filter((f) => /\.cui$/.test(f)).map((f) => [f, fs.readFileSync(path.join(cuixDir, f), 'utf8')]));
const sveCui = Object.values(cui).join('\n');
const makroi = {};
for (const m of cui['MenuGroup.cui'].matchAll(/<MenuMacro UID="([^"]+)"[\s\S]*?<\/MenuMacro>/g)) makroi[m[1]] = ((/<Command>([^<]*)<\/Command>/.exec(m[0]) || [])[1] || '');
const precice = [];
for (const m of cui['AcceleratorRoot.cui'].matchAll(/<Accelerator>([\s\S]*?)<\/Accelerator>/g)) {
  const k = /<KeyCombo accKeys="([^"]*)" AccelChar="([^"]*)"/.exec(m[1]), id = (/MenuMacroID="([^"]+)"/.exec(m[1]) || [])[1];
  if (k && id) precice.push({ tasteri: (k[1] ? k[1].split(/[ ,|]+/).join('+') + '+' : '') + k[2], komanda: makroi[id] || '' });
}

// ---------- accoreconsole ----------
const dokazi = [];
for (const p of RECNIK.POJMOVI) for (const d of p.dokaz) dokazi.push(d);
const komande = [...new Set(dokazi.filter((d) => d[0] === 'komanda').map((d) => d[1]))];
const prom = [...new Set(dokazi.filter((d) => d[0] === 'prom').map((d) => d[1]))];
const L = [];   // redovi .scr: LISP u jednom redu ili odgovori na upite (prazan red = Enter)
L.push('(setvar "FILEDIA" 0) (setvar "OSMODE" 0)');
L.push('(defun s (x) (cond ((null x) "nil") ((= (type x) (quote STR)) x) ((= (type x) (quote INT)) (itoa x)) ((= (type x) (quote REAL)) (rtos x 2 6)) (T "?")))');
L.push('(defun rez (a) (princ (strcat "\\nREZ " a)) (princ))');
L.push('(defun kraj (e / d) (setq d (entget e)) (strcat (rtos (car (cdr (assoc 11 d))) 2 4) "," (rtos (cadr (cdr (assoc 11 d))) 2 4)))');
// promenljive se citaju pre crtanja: vrednosti su iz acadiso.dwt
for (const v of prom) L.push(`(rez (strcat "prom ${v} " (s (getvar "${v}"))))`);
for (const k of komande) L.push(`(rez (strcat "komanda ${k} " (s (getcname "_${k}"))))`);
L.push('(rez (strcat "fajl acad.pgp " (s (findfile "acad.pgp"))))');
L.push('(rez (strcat "meri ctab-model " (getvar "CTAB")))');
// konzolno jezgro nema (layoutlist): imena listova su u recniku ACAD_LAYOUT (grupa 3)
L.push('(setq lay "") (foreach x (dictsearch (namedobjdict) "ACAD_LAYOUT") (if (= (car x) 3) (setq lay (strcat lay (cdr x) ";"))))');
L.push('(rez (strcat "meri layout1 " lay))');
// koordinate: apsolutne, relativne (@x,y), polarne (@d<ugao) — kraj nacrtane linije
L.push('_.LINE', '0,0', '500,300', '', '(rez (strcat "meri apsolutne " (kraj (entlast))))');
L.push('_.LINE', '1000,0', '@500,0', '', '(rez (strcat "meri relativne " (kraj (entlast))))');
L.push('_.LINE', '2000,0', '@300<90', '', '(rez (strcat "meri polarne " (kraj (entlast))))');
// upiti: LINE sa [Close/Undo], CIRCLE pa Enter ponavlja CIRCLE, a Enter na <10.0000> prihvata poluprecnik
L.push('_.LINE', '0,500', '100,500', '100,600', '_C');
L.push('_.CIRCLE', '6000,0', '10', '', '7000,0', '');
L.push('(rez (strcat "meri enter-ponavlja " (itoa (sslength (ssget "_X" (list (cons 0 "CIRCLE") (cons 40 10.0)))))))');
L.push('_.RECTANG', '0,1000', '100,1100', '(rez (strcat "meri rectang-polilinija " (cdr (assoc 0 (entget (entlast))))))');
L.push('_.-LINETYPE', '_L', 'HIDDEN', 'acadiso.lin', '', '_.-LINETYPE', '_L', 'CENTER', 'acadiso.lin', '');
L.push('(rez (strcat "meri lin-hidden-center " (if (tblsearch "LTYPE" "HIDDEN") "HIDDEN" "-") "," (if (tblsearch "LTYPE" "CENTER") "CENTER" "-")))');
L.push('_.MOVE', '_L', '', '0,0', '0,0');
L.push('_.DIMLINEAR', '0,0', '100,0', '50,-20');
L.push('_.ZOOM', '_E');
L.push('_.-PLOT', '_Y', 'Model', 'DWG To PDF.pc3', A4, '_M', '_L', '_N', '_W', '0,0', '2970,2100', '1=10', '_C', '_Y', '?', 'monochrome.ctb', '_Y', '_A', win(path.join(radni, 'recnik.pdf')), '_N', '_Y');
L.push('_.QUIT', '_Y');
const accore = DWG.nadjiAccoreconsole();
// F56: stdin ostaje otvoren. Kad skripti nestane redova dok komanda ceka unos, accoreconsole sa zatvorenim stdin-om
// padne (F55: 0xE0000001 u KERNELBASE.dll, pa CER drzi proces). Sa otvorenim stdin-om on samo ceka; posle `zastoj` ms
// bez novog izlaza saljemo Esc + _.QUIT _Y i proces izlazi cisto. `rok` je poslednja kocnica (kill), a
// CER.pospremiPad ostaje osigurac ako ipak padne.
const ESC_QUIT = '\x1b\r\n_.QUIT\r\n_Y\r\n';
function pokreni(ime, redovi, { zastoj = 5000, rok = 180000 } = {}) {
  DWG.kapijaAccoreconsole();   // 2026-12-10: noćni prozor 01-05 h i slobodan commit; async spawn ide mimo brave (sinhrona je)
  const scr = path.join(radni, ime + '.scr');
  fs.writeFileSync(scr, redovi.join('\n') + '\n');
  return new Promise((resolve) => {
    const t0 = Date.now(), sek = () => +((Date.now() - t0) / 1000).toFixed(1);
    const p = cp.spawn(accore, ['/i', win(sablon), '/s', win(scr), '/l', 'en-US', '/isolate', 'svemir-f52', win(path.join(radni, 'acad-user'))],
      { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, MSYS2_ARG_CONV_EXCL: '*' }, cwd: radni, windowsHide: true });
    const delovi = [];
    let poslednji = Date.now(), najduzaTisina = 0, esc = null, ubijen = false;
    const vreme = [];   // <ime>.vreme.txt: sekunda svakog dela izlaza, da se vidi gde je tisina
    p.stdout.on('data', (d) => { const t = Date.now(); najduzaTisina = Math.max(najduzaTisina, t - poslednji); poslednji = t; delovi.push(d); vreme.push(sek().toFixed(1) + '\t' + d.toString('utf16le').replace(/\0/g, '').replace(/\s+/g, ' ').trim().slice(0, 120)); });
    p.stderr.on('data', () => {});
    p.stdin.on('error', () => {});   // proces moze izaci pre upisa
    const nadzor = setInterval(() => {
      if (esc == null && Date.now() - poslednji >= zastoj) { esc = sek(); vreme.push(esc.toFixed(1) + '\t>>> zastoj: saljem Esc + _.QUIT _Y'); try { p.stdin.write(ESC_QUIT); } catch {} }
      if (!ubijen && Date.now() - t0 >= rok) { ubijen = true; try { p.kill(); } catch {} }
    }, 250);
    p.on('close', (status) => {
      clearInterval(nadzor);
      const out = Buffer.concat(delovi).toString('utf16le').replace(/\r/g, '').replace(/\0/g, '');
      fs.writeFileSync(path.join(radni, ime + '.txt'), out);
      fs.writeFileSync(path.join(radni, ime + '.vreme.txt'), vreme.join('\n') + '\n');
      const pad = CER.pospremiPad(p.pid);   // osigurac: ako je ipak palo, zabelezi i zatvori prozor prijave
      resolve({ status, out, pad, sekundi: sek(), escQuitPosle_s: esc, ubijenRokom: ubijen, najduzaTisina_s: +(najduzaTisina / 1000).toFixed(1) });
    });
  });
}
(async () => {
// glavna skripta se zavrsava svojim QUIT-om; najduza zakonita tisina je u -PLOT (ucitavanje velicina papira za
// DWG To PDF.pc3, izmereno do 22 s 09.12.2026), pa je prag 60 s. Ako joj ipak zatreba Esc + QUIT, mera nije uspela.
const r = await pokreni('recnik', L, { zastoj: 60000 });
// "?" u izboru objekata ispisuje sve nacine izbora; neispravan unos zaustavlja skriptu, pa zastoj zavrsava Esc + QUIT
const izbor = await pokreni('recnik-izbor', ['_.LINE', '0,0', '100,0', '', '_.SELECT', '?'], { zastoj: 3000, rok: 60000 });
const izlaz = r.out + '\n' + izbor.out;
const REZ = {};
for (const l of izlaz.split('\n')) { const m = /^REZ (\S+ \S+) ?(.*)$/.exec(l.trim()); if (m) REZ[m[1]] = m[2]; }

// ---------- acad.pgp ----------
const pgpPut = REZ['fajl acad.pgp'];
const pgp = pgpPut && pgpPut !== 'nil' ? fs.readFileSync(pgpPut, 'latin1') : '';
const alijas = (a) => { const m = new RegExp(`^${a}\\s*,\\s*\\*(\\S+)`, 'mi').exec(pgp); return m ? m[1].toUpperCase() : null; };

// ---------- ocena dokaza ----------
const OCEKIVANO = { apsolutne: '500,300', relativne: '1500,0', polarne: '2000,300', 'enter-ponavlja': '2', 'rectang-polilinija': 'LWPOLYLINE', 'lin-hidden-center': 'HIDDEN,CENTER', 'ctab-model': 'Model' };
const isto = (a, b) => (isFinite(Number(a)) && isFinite(Number(b)) && String(b).trim() !== '' ? Number(a) === Number(b) : String(a).toUpperCase() === String(b).toUpperCase());
function oceni(d) {
  const [vrsta, a, b] = d;
  if (vrsta === 'cuix') { const n = sveCui.split(a).length - 1; return { ok: n > 0, nadjeno: n + ' puta' }; }
  if (vrsta === 'makro') { const re = new RegExp("(\\^C\\^C|')_" + a + '(?![a-z])', 'i'); const m = Object.values(makroi).filter((c) => re.test(c)); return { ok: m.length > 0, nadjeno: m.slice(0, 2).map((c) => c.trim()).join(' | ') }; }
  if (vrsta === 'komanda') { const v = REZ['komanda ' + a]; return { ok: !!v && v !== 'nil', nadjeno: v }; }
  if (vrsta === 'prom') { const v = REZ['prom ' + a]; return { ok: v != null && v !== 'nil' && (b == null || isto(v, b)), nadjeno: v }; }
  if (vrsta === 'alias') { const v = alijas(a); return { ok: v === b, nadjeno: v }; }
  if (vrsta === 'precica') { const p = precice.filter((x) => x.tasteri.toUpperCase() === a.toUpperCase()); const ok = p.some((x) => new RegExp(`_${b}\\b`, 'i').test(x.komanda)); return { ok, nadjeno: p.map((x) => x.komanda.trim()).join(' | ') }; }
  if (vrsta === 'upit') { const ok = izlaz.includes(a); return { ok, nadjeno: ok ? (izlaz.split('\n').find((l) => l.includes(a)) || '').trim().slice(0, 160) : null }; }
  if (vrsta === 'meri') { const v = a === 'layout1' ? REZ['meri layout1'] : REZ['meri ' + a]; const ok = a === 'layout1' ? /(^|;)Layout1;/.test(v || '') : v != null && isto(v, OCEKIVANO[a]); return { ok, nadjeno: v }; }
  return { ok: false, nadjeno: 'nepoznata vrsta dokaza' };
}
const kljuc = (d) => d.join('|');
const rez = {};
for (const d of dokazi) rez[kljuc(d)] = oceni(d);
const verzija = (/AutoCAD Core Engine Console - ([^\n]+)/.exec(izlaz) || /Version Number: ([^\n]+)/.exec(izlaz) || [])[1] || null;
const o = {
  izvor: 'AutoCAD 2025 en-US: acad.cuix (UserDataCache/en-US/Support), accoreconsole sa acadiso.dwt, acad.pgp; tests/acad2025/meri-recnik.cjs',
  accoreconsole: verzija,
  pokretanja: Object.fromEntries([['recnik', r], ['recnik-izbor', izbor]].map(([k, v]) => [k, { status: v.status, sekundi: v.sekundi, escQuitPosle_s: v.escQuitPosle_s, ubijenRokom: v.ubijenRokom, pad: v.pad.pao, prijavaZatvorena: v.pad.ugaseno.length === v.pad.senddmp.length && !v.pad.greska }])), izmereno: new Date().toISOString().slice(0, 10), izlaz: izlaz.length + ' znakova',
  pojmova: RECNIK.POJMOVI.length, dokaza: Object.keys(rez).length, palo: Object.entries(rez).filter(([, v]) => !v.ok).map(([k]) => k),
  dokazi: rez,
};
fs.writeFileSync(path.join(__dirname, 'recnik_2025.json'), JSON.stringify(o, null, 1) + '\n');
console.log(`accoreconsole status ${r.status} · ${o.dokaza} dokaza · palo ${o.palo.length}`);
for (const [k, v] of [['recnik', r], ['recnik-izbor', izbor]]) {
  console.log(`  ${k}: status ${v.status}, ${v.sekundi} s${v.escQuitPosle_s != null ? `, zastoj: Esc + QUIT posle ${v.escQuitPosle_s} s` : ''}${v.ubijenRokom ? ', UBIJEN ROKOM' : ''}, najduza tisina u izlazu ${v.najduzaTisina_s} s`);
  if (v.pad.pao) console.log(`  PAD ${k} (status ${v.status}): AutoCAD je pao i pokrenuo prijavu pada (senddmp ${v.pad.senddmp.join(',')}); prozor prijave zatvoren: ${v.pad.ugaseno.join(',') || 'NE'}`);
  if (v.pad.greska) console.log(`  PAD ${k}: ${v.pad.greska}`);
  if (v.pad.pao || v.ubijenRokom || v.status !== 0) process.exitCode = 1;
  if (k === 'recnik' && v.escQuitPosle_s != null) { console.log('  GRESKA recnik: skripta nije stigla do svog QUIT (zastoj)'); process.exitCode = 1; }   // pad, rok ili los izlaz vise nisu "uspesna mera"
}
for (const k of o.palo) console.log('  PALO', k, JSON.stringify(rez[k].nadjeno));
if (o.palo.length) process.exitCode = 1;
})();
